-- Account growth after steady results, and money for inviting traders.
begin;

alter table public.settings
  add column grow_percent numeric not null default 15,      -- added to a funded account each time
  add column grow_profit numeric not null default 10,       -- % profit needed since funding or the last growth
  add column grow_months int not null default 3,
  add column grow_payouts int not null default 2,
  add column invite_percent numeric not null default 15,    -- of what an invited trader pays (the client chose 15 on 1 January 2027)
  add column min_invite_payout numeric not null default 50;

-- size can now grow, so the offer an account was bought as is its base.
alter table public.accounts
  add column grown numeric not null default 0,              -- money added by growth, included in size
  add column grown_at timestamptz,
  add column grown_from numeric not null default 0;         -- total profit at the last growth
alter table public.accounts add column base numeric generated always as (size - grown) stored;
alter table public.accounts drop constraint accounts_plan_size_fkey, add foreign key (plan, base) references public.offers (plan, size);

alter table public.traders
  add column invite_code text not null unique default left(md5(gen_random_uuid()::text), 10),
  add column invited_by uuid references public.traders (id);
create index on public.traders (invited_by);

drop view public.account_list;
create view public.account_list with (security_invoker = true) as
select a.*, p.name as plan_name, t.email, t.full_name, t.country, t.identity_ok,
  public.fail_at(a) as fail_at, public.target_of(a) as target,
  case when a.status = 'failed' and (a.funded or a.activation is null)
    and not exists (select 1 from public.accounts r where r.retry_of = a.id)
    and not (a.funded and exists (select 1 from public.accounts o where o.id = a.retry_of and o.funded))
    then round(o.price * (1 - case when a.funded then g.replace_discount else g.retry_discount end / 100), 2) end as retry_price,
  w.since + make_interval(months => (w.r ->> 'grow_months')::int) as grow_from, w.paid as grow_payouts, round(w.made / a.size * 100, 2) as grow_profit, w.made as grow_made,
  w.since + make_interval(months => (w.r ->> 'grow_months')::int) <= now() and w.paid >= (w.r ->> 'grow_payouts')::int and w.made / a.size * 100 >= (w.r ->> 'grow_profit')::numeric as grow_ready
from public.accounts a
join public.plans p using (plan) join public.offers o on o.plan = a.plan and o.size = a.base
join public.traders t on t.id = a.trader cross join public.settings g
-- Progress since funding, or since the last growth. Empty for every other account.
left join lateral (
  select s.since, to_jsonb(g) || a.rules as r,
    (select count(*) from public.payouts y where y.account = a.id and y.status = 'paid' and y.decided_at >= s.since) as paid,
    a.balance - a.size - a.grown_from + coalesce((select sum(y.profit) from public.payouts y where y.account = a.id and y.status <> 'refused'), 0) as made
  from (select coalesce(a.grown_at, a.started_at) as since) s
) w on a.funded and a.status = 'active';
revoke all on public.account_list from anon, authenticated;
grant select on public.account_list to authenticated;

-- Staff look at the trades first, so growth is never automatic.
create function public.staff_grow(p_account uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare a public.accounts; l public.account_list; g public.settings; v_add numeric;
begin
  perform public.need_staff();
  select * into g from public.settings;
  -- Trader before account: the order every function locks in.
  perform 1 from public.traders where id = (select trader from public.accounts where id = p_account) for update;
  a := public.lock_account(p_account);
  select * into l from public.account_list where id = p_account;
  if l.grow_ready is not true then raise exception 'This account is not ready to grow.'; end if;
  v_add := least(round(a.size * coalesce((a.rules ->> 'grow_percent')::numeric, g.grow_percent) / 100),
    g.max_total - (select sum(size) from public.accounts where trader = a.trader and status in ('payment', 'active', 'passed')));
  if v_add <= 0 then raise exception 'This trader already has the most money one trader can have.'; end if;
  update public.accounts set size = size + v_add, grown = grown + v_add, balance = balance + v_add, equity = equity + v_add, peak = peak + v_add, day_start = day_start + v_add,
    grown_at = now(), grown_from = grown_from + l.grow_made where id = a.id;
  insert into public.events (account, trader, what) values (a.id, a.trader, format('Account grew by $%s to $%s', v_add, a.size + v_add));
end $$;

create table public.invite_earnings (
  id bigint generated always as identity primary key,
  trader uuid not null references public.traders (id),     -- who invited
  account uuid not null references public.accounts (id),   -- what the invited trader bought
  amount numeric not null check (amount > 0),
  at timestamptz not null default now()
);
create index on public.invite_earnings (trader);
create table public.invite_payouts (
  id uuid primary key default gen_random_uuid(),
  trader uuid not null references public.traders (id),
  amount numeric not null, wallet text not null,
  status text not null default 'requested' check (status in ('requested', 'paid', 'refused')),
  tx text unique, reason text,
  created_at timestamptz not null default now(), decided_at timestamptz
);
create unique index invite_payouts_open on public.invite_payouts (trader) where status = 'requested';
create index on public.invite_payouts (trader);
alter table public.invite_earnings enable row level security;
alter table public.invite_payouts enable row level security;
-- The account id stays hidden from the inviter: my_invites() gives the totals.
create policy read on public.invite_earnings for select to authenticated using ((select public.is_firm_staff()));
create policy read on public.invite_payouts for select to authenticated using (trader = (select auth.uid()) or (select public.is_firm_staff()));
create view public.invite_payout_list with (security_invoker = true) as
select y.*, t.email, t.full_name, t.identity_ok, (select count(*) from public.traders f where f.invited_by = t.id) as friends
from public.invite_payouts y join public.traders t on t.id = y.trader;
revoke all on public.invite_earnings, public.invite_payouts, public.invite_payout_list from anon, authenticated;
grant select on public.invite_earnings, public.invite_payouts, public.invite_payout_list to authenticated;

create or replace function public.add_trader() returns trigger language plpgsql security definer set search_path = ''
as $$ begin
  -- PropFirmEmerge staff invitations carry no country and are not traders.
  if new.raw_user_meta_data ->> 'country' is not null then
    insert into public.traders (id, email, full_name, country, invited_by)
    values (new.id, new.email, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'country',
      (select id from public.traders where invite_code = new.raw_user_meta_data ->> 'invite'));
  end if;
  return new;
end $$;

-- Called once for every payment that has arrived.
create function public.pay_inviter(p_account uuid, p_paid numeric) returns void language plpgsql set search_path = ''
as $$
declare v_by uuid; v_amount numeric;
begin
  select t.invited_by, round(p_paid * g.invite_percent / 100, 2) into v_by, v_amount
    from public.accounts a join public.traders t on t.id = a.trader cross join public.settings g where a.id = p_account;
  if v_by is null or v_amount <= 0 then return; end if;
  insert into public.invite_earnings (trader, account, amount) values (v_by, p_account, v_amount);
  insert into public.events (trader, what) values (v_by, format('Earned $%s from an invited trader', v_amount));
end $$;

create function public.my_invites() returns json language sql stable security definer set search_path = ''
as $$
  select json_build_object('friends', (select count(*) from public.traders where invited_by = auth.uid()),
    'purchases', (select count(*) from public.invite_earnings where trader = auth.uid()),
    'earned', e.v, 'left', e.v - (select coalesce(sum(amount), 0) from public.invite_payouts where trader = auth.uid() and status <> 'refused'))
  from (select coalesce(sum(amount), 0) v from public.invite_earnings where trader = auth.uid()) e
$$;

create function public.request_invite_payout(p_wallet text) returns void
language plpgsql security definer set search_path = ''
as $$
declare t public.traders; v_left numeric; v_min numeric := (select min_invite_payout from public.settings);
begin
  select * into t from public.traders where id = auth.uid() for update;
  if t.id is null then raise exception 'Sign in first.'; end if;
  if length(trim(coalesce(p_wallet, ''))) < 10 then raise exception 'Enter the wallet address to pay.'; end if;
  if exists (select 1 from public.invite_payouts where trader = t.id and status = 'requested') then raise exception 'Your last request is still being checked.'; end if;
  v_left := (public.my_invites() ->> 'left')::numeric;
  if v_left < v_min then raise exception 'You can ask from $%. You have $% now.', v_min, v_left; end if;
  insert into public.invite_payouts (trader, amount, wallet) values (t.id, v_left, trim(p_wallet));
  insert into public.events (trader, what) values (t.id, format('Requested $%s of invite money to %s', v_left, trim(p_wallet)));
end $$;

create function public.staff_invite_payout(p_payout uuid, p_tx text default null, p_reason text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare y public.invite_payouts; v_pay boolean := p_tx is not null;
begin
  perform public.need_staff();
  if v_pay and length(trim(p_tx)) < 10 then raise exception 'Enter the transaction ID of the payout.'; end if;
  if not v_pay and coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason.'; end if;
  update public.invite_payouts set status = case when v_pay then 'paid' else 'refused' end, tx = trim(p_tx), reason = trim(p_reason), decided_at = now()
    where id = p_payout and status = 'requested' returning * into y;
  if y.id is null then raise exception 'This payout is already decided.'; end if;
  insert into public.events (trader, what) values (y.trader, case when v_pay then format('Paid $%s of invite money, transaction %s', y.amount, y.tx) else format('Invite payout of $%s refused: %s', y.amount, y.reason) end);
end $$;

-- The same as before, plus the inviter's share. A replacement is the size first bought, not the grown one.
create or replace function public.buy(p_plan text default null, p_size numeric default null, p_tx text default null, p_retry_of uuid default null, p_code text default null, p_later text default '') returns uuid
language plpgsql security definer set search_path = ''
as $$
declare g public.settings; p public.plans; old public.account_list; c public.codes; l public.later_offers; v_price numeric; v_id uuid;
begin
  -- One purchase at a time per trader, so the limits below cannot be raced.
  perform 1 from public.traders where id = auth.uid() for update;
  if not found then raise exception 'Sign in first.'; end if;
  select * into g from public.settings;
  if g.demo_pay then
    if (select count(*) from public.accounts where trader = auth.uid() and status = 'active') >= 10 then raise exception 'You can have 10 active demo accounts.'; end if;
    p_tx := 'demo-' || gen_random_uuid();
  end if;
  if g.pay_to = '' and not g.demo_pay then raise exception 'Sales are not open yet.'; end if;
  if length(trim(coalesce(p_tx, ''))) < 10 then raise exception 'Enter the transaction ID of your payment.'; end if;
  if p_retry_of is not null then
    if trim(coalesce(p_code, '')) <> '' then raise exception 'A code cannot be added to this offer.'; end if;
    select * into old from public.account_list where id = p_retry_of and trader = auth.uid();
    if old.retry_price is null then raise exception 'This offer is no longer available.'; end if;
    p_plan := old.plan; p_size := old.base; v_price := old.retry_price;
  else
    select price into v_price from public.offers where plan = p_plan and size = p_size;
  end if;
  select * into p from public.plans where plan = p_plan;
  if p.plan is null or v_price is null then raise exception 'Choose a challenge and a size.'; end if;
  if p_size + coalesce((select sum(size) from public.accounts where trader = auth.uid() and status in ('payment', 'active', 'passed')), 0) > g.max_total then
    raise exception 'Your open accounts can be $% together at most.', to_char(g.max_total, 'FM999,999,999');
  end if;
  if p_later = 'yes' and p_retry_of is null then
    if trim(coalesce(p_code, '')) <> '' then raise exception 'A code cannot be used with Pay After Pass.'; end if;
    select * into l from public.later_offers where size = p_size;
    if l.size is null or not p.pay_later then raise exception 'Pay After Pass is not offered for this challenge.'; end if;
    v_price := l.entry;
  elsif trim(coalesce(p_code, '')) <> '' then
    c := public.use_code(p_code);
    v_price := round(v_price * (1 - c.percent / 100), 2);
  end if;
  insert into public.accounts (trader, plan, size, price, tx, retry_of, rules, phase, code, activation)
  values (auth.uid(), p.plan, p_size, v_price, trim(p_tx), p_retry_of, to_jsonb(g) || to_jsonb(p),
    case when old.funded then cardinality(p.targets) else 0 end, c.code, l.activation)
  returning id into v_id;
  insert into public.events (account, trader, what) values (v_id, auth.uid(), format('Bought for $%s%s%s, payment %s', v_price, ' with code ' || c.code, ', $' || l.activation || ' due after passing', trim(p_tx)));
  if not g.demo_pay then return null; end if;
  perform public.begin_step(v_id);
  perform public.pay_inviter(v_id, v_price);
  return v_id;
end $$;

create or replace function public.pay_activation(p_account uuid, p_tx text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare a public.accounts; v_demo boolean := (select demo_pay from public.settings);
begin
  select * into a from public.accounts where id = p_account and trader = auth.uid() for update;
  if a.id is null or a.status <> 'passed' or a.activation is null or a.activation_paid then raise exception 'There is nothing to pay on this account.'; end if;
  if a.activation_tx is not null then raise exception 'We are already checking your payment.'; end if;
  if v_demo then p_tx := 'demo-' || gen_random_uuid(); end if;
  if length(trim(coalesce(p_tx, ''))) < 10 then raise exception 'Enter the transaction ID of your payment.'; end if;
  update public.accounts set activation_tx = trim(p_tx), activation_paid = v_demo where id = a.id;
  insert into public.events (account, trader, what) values (a.id, a.trader, format('Activation fee $%s, payment %s', a.activation, trim(p_tx)));
  if v_demo then perform public.pay_inviter(a.id, a.activation); end if;
  perform public.fund_if_ready(a.id);
end $$;

create or replace function public.staff_activation(p_account uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare a public.accounts;
begin
  perform public.need_staff();
  select * into a from public.accounts where id = p_account and status = 'passed' and activation_tx is not null and not activation_paid for update;
  if a.id is null then raise exception 'This payment is already decided.'; end if;
  update public.accounts set activation_paid = p_ok, activation_tx = case when p_ok then activation_tx end where id = a.id;
  insert into public.events (account, trader, what) values (a.id, a.trader, format(case when p_ok then 'Activation fee received, %s' else 'Activation payment %s not found. Send it again.' end, a.activation_tx));
  if p_ok then perform public.pay_inviter(a.id, a.activation); end if;
  perform public.fund_if_ready(a.id);
end $$;

create or replace function public.staff_start(p_account uuid) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  perform 1 from public.accounts where id = p_account and status = 'payment' for update;
  if not found then raise exception 'This payment is already decided.'; end if;
  perform public.begin_step(p_account);
  perform public.pay_inviter(p_account, (select price from public.accounts where id = p_account));
end $$;

revoke execute on function public.staff_grow(uuid), public.pay_inviter(uuid, numeric), public.my_invites(), public.request_invite_payout(text), public.staff_invite_payout(uuid, text, text) from public, anon, authenticated;
grant execute on function public.staff_grow(uuid), public.my_invites(), public.request_invite_payout(text), public.staff_invite_payout(uuid, text, text) to authenticated;
commit;
