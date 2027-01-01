-- Pay After Pass: a small entry fee to start, and the rest after passing. And the most one trader can hold.
begin;

alter table public.settings add column max_total numeric not null default 500000;  -- all open accounts of one trader together
alter table public.plans add column pay_later boolean not null default false;
update public.plans set pay_later = true where plan in ('1-step', '2-step');       -- the client: not three steps at launch

-- The client chose 5 trading days before the first payout (1 January 2027). Accounts already bought keep 4.
alter table public.settings alter column first_payout_traded set default 5;
update public.settings set first_payout_traded = 5;

create table public.later_offers (size numeric primary key, entry numeric not null check (entry > 0), activation numeric not null check (activation > 0));
insert into public.later_offers values (5000, 5, 49), (10000, 5, 79), (20000, 5, 129), (25000, 5, 149), (50000, 5, 249), (100000, 5, 429), (200000, 5, 749);
alter table public.later_offers enable row level security;
create policy read on public.later_offers for select using (true);
revoke all on public.later_offers from anon, authenticated;
grant select on public.later_offers to anon, authenticated;

alter table public.accounts
  add column activation numeric,                          -- due after passing; null = the full price was paid at the start
  add column activation_tx text unique,
  add column activation_paid boolean not null default false;

-- a.* is fixed when a view is made, so it is made again. A failed Pay After Pass challenge has no discount: a new try is the entry fee.
drop view public.account_list;
create view public.account_list with (security_invoker = true) as
select a.*, p.name as plan_name, t.email, t.full_name, t.country, t.identity_ok,
  public.fail_at(a) as fail_at, public.target_of(a) as target,
  case when a.status = 'failed' and (a.funded or a.activation is null)
    and not exists (select 1 from public.accounts r where r.retry_of = a.id)
    and not (a.funded and exists (select 1 from public.accounts o where o.id = a.retry_of and o.funded))
    then round(o.price * (1 - case when a.funded then g.replace_discount else g.retry_discount end / 100), 2) end as retry_price
from public.accounts a
join public.plans p using (plan) join public.offers o using (plan, size)
join public.traders t on t.id = a.trader cross join public.settings g;
revoke all on public.account_list from anon, authenticated;
grant select on public.account_list to authenticated;

drop function public.buy(text, numeric, text, uuid, text);
-- Returns the account when it can be traded straight away, otherwise null.
create function public.buy(p_plan text default null, p_size numeric default null, p_tx text default null, p_retry_of uuid default null, p_code text default null, p_later text default '') returns uuid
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
    p_plan := old.plan; p_size := old.size; v_price := old.retry_price;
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
  return v_id;
end $$;

-- Funds a passed account once nothing is missing: the activation fee, then the identity check.
create function public.fund_if_ready(p_account uuid) returns void language plpgsql set search_path = ''
as $$ begin
  if exists (select 1 from public.accounts a join public.traders t on t.id = a.trader
    where a.id = p_account and a.status = 'passed' and t.identity_ok and (a.activation is null or a.activation_paid)) then
    perform public.begin_step(p_account);
  end if;
end $$;

create or replace function public.check_account(p_account uuid) returns void language plpgsql set search_path = ''
as $$
declare a public.accounts := public.lock_account(p_account); v_open int;
begin
  if a.status <> 'active' then return; end if;
  select a.balance + coalesce(sum(public.profit_now(p, p.lots)), 0), count(*) into a.equity, v_open from public.positions p where p.account = a.id and p.closed_at is null;
  a.peak := greatest(a.peak, a.equity);
  update public.accounts set equity = a.equity, peak = a.peak where id = a.id;
  if a.equity <= public.fail_at(a) then
    perform public.stop_account(a.id, 'failed', format('Equity $%s reached the %s loss limit of $%s', a.equity,
      case when public.daily_floor(a) >= public.overall_floor(a) then 'daily' else 'overall' end, round(public.fail_at(a), 2)));
  elsif not a.funded and v_open = 0 and a.balance >= public.target_of(a) and a.traded_days >= (a.rules ->> 'min_days')::int then
    update public.orders set status = 'cancelled', reason = 'Step passed' where account = a.id and status = 'waiting';
    insert into public.events (account, trader, what) values (a.id, a.trader, format('Passed step %s with $%s', a.phase, a.balance));
    if a.phase >= jsonb_array_length(a.rules -> 'targets') then
      update public.accounts set status = 'passed' where id = a.id;
      perform public.fund_if_ready(a.id);
    else
      perform public.begin_step(a.id);
    end if;
  elsif not a.funded and now() > a.started_at + make_interval(days => (a.rules ->> 'limit_days')::int) then
    perform public.stop_account(a.id, 'failed', 'Time ran out');
  end if;
end $$;

create function public.pay_activation(p_account uuid, p_tx text default null) returns void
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
  perform public.fund_if_ready(a.id);
end $$;

create function public.staff_activation(p_account uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare a public.accounts;
begin
  perform public.need_staff();
  select * into a from public.accounts where id = p_account and status = 'passed' and activation_tx is not null and not activation_paid for update;
  if a.id is null then raise exception 'This payment is already decided.'; end if;
  update public.accounts set activation_paid = p_ok, activation_tx = case when p_ok then activation_tx end where id = a.id;
  insert into public.events (account, trader, what) values (a.id, a.trader, format(case when p_ok then 'Activation fee received, %s' else 'Activation payment %s not found. Send it again.' end, a.activation_tx));
  perform public.fund_if_ready(a.id);
end $$;

create or replace function public.staff_identity(p_trader uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  update public.traders set identity_ok = p_ok where id = p_trader;
  if not found then raise exception 'Trader not found.'; end if;
  insert into public.events (trader, what) values (p_trader, case when p_ok then 'Identity approved' else 'Identity approval removed' end);
  if p_ok then perform public.fund_if_ready(id) from public.accounts where trader = p_trader and status = 'passed'; end if;
end $$;

revoke execute on function public.buy(text, numeric, text, uuid, text, text), public.fund_if_ready(uuid), public.pay_activation(uuid, text), public.staff_activation(uuid, boolean) from public, anon, authenticated;
grant execute on function public.buy(text, numeric, text, uuid, text, text), public.pay_activation(uuid, text), public.staff_activation(uuid, boolean) to authenticated;
commit;
