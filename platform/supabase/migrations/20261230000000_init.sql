-- Prop firm platform. Traders and staff only read tables; every change goes
-- through a function below, which checks who is calling and records an event.
-- Shares its database with PropFirmEmerge: adds its own objects and changes none of the existing ones.
begin;

-- Firm rules. Edit these rows to change the offer; accounts keep the rules they were bought with.
create table public.settings (
  id boolean primary key default true check (id),
  pay_to text not null default '',              -- crypto network and address shown to buyers; empty = sales closed
  demo_prices boolean not null default true,    -- made-up prices; turn off once a real price feed runs
  daily numeric not null default 3,             -- % of account size
  overall numeric not null default 8,           -- % of account size
  leverage int not null default 100,
  min_days int not null default 3,              -- trading days per step
  limit_days int default 30,                    -- calendar days per step; null = no limit
  share numeric not null default 80,            -- trader's % of profit
  buffer numeric not null default 3,            -- first % of profit that is never paid out
  first_payout_days int not null default 14,
  first_payout_traded int not null default 4,   -- trading days before the first payout
  payout_days int not null default 14,
  min_payout numeric not null default 200,
  retry_discount numeric not null default 15,   -- % off after failing a challenge
  replace_discount numeric not null default 50  -- % off, once, after failing a funded account
);
insert into public.settings default values;

create table public.plans (
  plan text primary key,
  name text not null,
  targets numeric[] not null,                   -- profit % per step; empty = funded at once
  trails boolean not null                       -- funded overall limit follows the highest equity up to the starting balance
);
insert into public.plans values
  ('1-step', 'One step', '{8}', true),
  ('2-step', 'Two steps', '{5,8}', false),
  ('3-step', 'Three steps', '{5,8,5}', false),
  ('instant', 'Instant', '{}', true);

create table public.offers (
  plan text references public.plans (plan),
  size numeric,
  price numeric not null check (price > 0),
  primary key (plan, size)
);
insert into public.offers
select plan, size, price from (values
  ('1-step', '{39,59,89,109,179,299,549}'::numeric[]),
  ('2-step', '{29,49,69,89,149,249,449}'),
  ('3-step', '{19,35,49,59,99,179,329}'),
  ('instant', '{35,59,null,119,199,349,549}')    -- first-round prices; no $20,000 price was given
) o (plan, prices), unnest('{5000,10000,20000,25000,50000,100000,200000}'::numeric[], prices) x (size, price)
where price is not null;

create table public.traders (
  id uuid primary key references auth.users (id) on delete restrict,
  email text not null,
  full_name text not null check (length(trim(full_name)) between 2 and 100),
  -- Same list as BLOCKED in lib/countries.ts.
  country text check (country ~ '^[A-Z]{2}$' and country not in ('BY','CU','IR','KP','MM','RU','SY','US')),
  identity_ok boolean not null default false,
  is_staff boolean not null default false,
  created_at timestamptz not null default now(),
  check (is_staff or country is not null)
);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  trader uuid not null references public.traders (id),
  plan text not null,
  size numeric not null,
  price numeric not null,
  tx text unique,
  retry_of uuid unique references public.accounts (id),
  rules jsonb not null,
  -- payment > active (each step in turn, then funded). passed = waits for the identity check before funding.
  status text not null default 'payment' check (status in ('payment','refused','active','passed','failed','ended')),
  phase int not null default 0,
  funded boolean not null default false,
  balance numeric, equity numeric,
  peak numeric,                             -- highest equity
  day_start numeric,                        -- balance when the UTC day began
  day date, traded_on date, traded_days int not null default 0,
  started_at timestamptz,
  reason text,
  created_at timestamptz not null default now(),
  foreign key (plan, size) references public.offers (plan, size)
);
create index on public.accounts (trader);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references public.accounts (id),
  trader uuid not null references public.traders (id),
  profit numeric not null,
  amount numeric not null,
  wallet text not null,
  status text not null default 'requested' check (status in ('requested','paid','refused')),
  tx text unique,
  reason text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index on public.payouts (trader);
create unique index payouts_open on public.payouts (account) where status = 'requested';

create table public.events (
  id bigint generated always as identity primary key,
  account uuid references public.accounts (id),
  trader uuid not null references public.traders (id),
  by_user uuid default auth.uid(),
  what text not null,
  at timestamptz not null default now()
);
create index on public.events (trader);

-- ---------- helpers ----------

create function public.is_firm_staff() returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select t.is_staff from public.traders t where t.id = auth.uid()), false) $$;

create function public.need_staff() returns void language plpgsql stable set search_path = ''
as $$ begin if not public.is_firm_staff() then raise exception 'Only staff can do this.'; end if; end $$;

create function public.add_trader() returns trigger language plpgsql security definer set search_path = ''
as $$ begin
  -- PropFirmEmerge staff invitations carry no country and are not traders.
  if new.raw_user_meta_data ->> 'country' is not null then
    insert into public.traders (id, email, full_name, country)
    values (new.id, new.email, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'country');
  end if;
  return new;
end $$;
create trigger on_trader_joined after insert on auth.users for each row execute function public.add_trader();

create function public.today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'utc')::date $$;

-- Equity at or below either level fails the account. A new day counts from the current balance even before the first trade.
create function public.daily_floor(a public.accounts) returns numeric language sql stable set search_path = ''
as $$ select case when a.day < public.today() then a.balance else a.day_start end - a.size * (a.rules ->> 'daily')::numeric / 100 $$;

create function public.overall_floor(a public.accounts) returns numeric language sql immutable set search_path = ''
as $$ select case when a.funded and (a.rules ->> 'trails')::boolean then least(a.size, a.peak - a.size * (a.rules ->> 'overall')::numeric / 100)
  else a.size * (1 - (a.rules ->> 'overall')::numeric / 100) end $$;

create function public.fail_at(a public.accounts) returns numeric language sql stable set search_path = ''
as $$ select greatest(public.daily_floor(a), public.overall_floor(a)) $$;

create function public.target_of(a public.accounts) returns numeric language sql immutable set search_path = ''
as $$ select case when not a.funded then a.size * (1 + (a.rules -> 'targets' ->> (a.phase - 1))::numeric / 100) end $$;

create view public.account_list with (security_invoker = true) as
select a.*, p.name as plan_name, t.email, t.full_name, t.country, t.identity_ok,
  public.fail_at(a) as fail_at, public.target_of(a) as target,
  case when a.status = 'failed'
    and not exists (select 1 from public.accounts r where r.retry_of = a.id)
    and not (a.funded and exists (select 1 from public.accounts o where o.id = a.retry_of and o.funded))
    then round(o.price * (1 - case when a.funded then g.replace_discount else g.retry_discount end / 100), 2) end as retry_price
from public.accounts a
join public.plans p using (plan) join public.offers o using (plan, size)
join public.traders t on t.id = a.trader cross join public.settings g;

create view public.payout_list with (security_invoker = true) as
select p.*, a.size, a.status as account_status, t.email, t.full_name, t.identity_ok
from public.payouts p join public.accounts a on a.id = p.account join public.traders t on t.id = p.trader;

-- Moves an account to its next step, or to funded after the last one, at its starting balance.
create function public.begin_step(p_account uuid) returns void language plpgsql set search_path = ''
as $$
declare a public.accounts;
begin
  update public.accounts set phase = phase + 1, funded = phase + 1 > jsonb_array_length(rules -> 'targets'), status = 'active',
    balance = size, equity = size, peak = size, day_start = size, day = public.today(), traded_on = null, traded_days = 0, started_at = now()
  where id = p_account returning * into a;
  insert into public.events (account, trader, what) values (a.id, a.trader, case when a.funded then 'Started funded account' else 'Started step ' || a.phase end);
end $$;

-- ---------- trader actions ----------

create function public.buy(p_plan text default null, p_size numeric default null, p_tx text default null, p_retry_of uuid default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare g public.settings; p public.plans; old public.account_list; v_price numeric; v_id uuid;
begin
  if not exists (select 1 from public.traders where id = auth.uid()) then raise exception 'Sign in first.'; end if;
  select * into g from public.settings;
  if g.pay_to = '' then raise exception 'Sales are not open yet.'; end if;
  if length(trim(coalesce(p_tx, ''))) < 10 then raise exception 'Enter the transaction ID of your payment.'; end if;
  if p_retry_of is not null then
    select * into old from public.account_list where id = p_retry_of and trader = auth.uid();
    if old.retry_price is null then raise exception 'This offer is no longer available.'; end if;
    p_plan := old.plan; p_size := old.size; v_price := old.retry_price;
  else
    select price into v_price from public.offers where plan = p_plan and size = p_size;
  end if;
  select * into p from public.plans where plan = p_plan;
  if p.plan is null or v_price is null then raise exception 'Choose a challenge and a size.'; end if;
  insert into public.accounts (trader, plan, size, price, tx, retry_of, rules, phase)
  values (auth.uid(), p.plan, p_size, v_price, trim(p_tx), p_retry_of, to_jsonb(g) || to_jsonb(p),
    case when old.funded then cardinality(p.targets) else 0 end)
  returning id into v_id;
  insert into public.events (account, trader, what) values (v_id, auth.uid(), format('Bought for $%s, payment %s', v_price, trim(p_tx)));
end $$;

-- The requested profit leaves the balance at once, so it cannot be lost or asked for twice. A refusal puts it back.
create function public.request_payout(p_account uuid, p_wallet text) returns void
language plpgsql security definer set search_path = ''
as $$
declare a public.accounts; v_last timestamptz; v_from timestamptz; v_profit numeric; v_amount numeric;
begin
  a := public.own_account(p_account);
  if not a.funded then raise exception 'Only funded accounts are paid.'; end if;
  if length(trim(coalesce(p_wallet, ''))) < 10 then raise exception 'Enter the wallet address to pay.'; end if;
  if not (select identity_ok from public.traders where id = a.trader) then raise exception 'We need to check your identity before your first payout. Our team will email you.'; end if;
  if exists (select 1 from public.payouts where account = a.id and status = 'requested') then raise exception 'Your last payout request is still being checked.'; end if;
  if exists (select 1 from public.positions where account = a.id and closed_at is null) then raise exception 'Close your open trades first.'; end if;
  select max(created_at) into v_last from public.payouts where account = a.id and status = 'paid';
  if v_last is null and a.traded_days < (a.rules ->> 'first_payout_traded')::int then
    raise exception 'Trade on % days before your first payout. You have traded on %.', a.rules ->> 'first_payout_traded', a.traded_days;
  end if;
  v_from := case when v_last is null then a.started_at + make_interval(days => (a.rules ->> 'first_payout_days')::int)
    else v_last + make_interval(days => (a.rules ->> 'payout_days')::int) end;
  if now() < v_from then raise exception 'You can request a payout from %.', to_char(v_from, 'DD Mon YYYY'); end if;
  v_profit := a.balance - a.size * (1 + (a.rules ->> 'buffer')::numeric / 100);
  v_amount := round(v_profit * (a.rules ->> 'share')::numeric / 100, 2);
  if v_amount < (a.rules ->> 'min_payout')::numeric then
    raise exception 'The smallest payout is $%. Yours would be $%, because the first %%% of profit stays in the account.', a.rules ->> 'min_payout', greatest(v_amount, 0), a.rules ->> 'buffer';
  end if;
  insert into public.payouts (account, trader, profit, amount, wallet) values (a.id, a.trader, v_profit, v_amount, trim(p_wallet));
  update public.accounts set balance = balance - v_profit, equity = balance - v_profit, day_start = day_start - v_profit where id = a.id;
  insert into public.events (account, trader, what) values (a.id, a.trader, format('Requested a payout of $%s to %s', v_amount, trim(p_wallet)));
end $$;

-- ---------- staff actions ----------

create function public.staff_start(p_account uuid) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  perform 1 from public.accounts where id = p_account and status = 'payment' for update;
  if not found then raise exception 'This payment is already decided.'; end if;
  perform public.begin_step(p_account);
end $$;

create function public.staff_refuse(p_account uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare a public.accounts;
begin
  perform public.need_staff();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason.'; end if;
  a := public.lock_account(p_account);
  if a.status = 'payment' then
    -- A refused payment frees its transaction ID and retry offer.
    update public.accounts set status = 'refused', reason = trim(p_reason), tx = null, retry_of = null where id = a.id;
    insert into public.events (account, trader, what) values (a.id, a.trader, format('Payment %s refused: %s', a.tx, trim(p_reason)));
  elsif a.status in ('active', 'passed') then
    perform public.stop_account(a.id, 'ended', trim(p_reason));
  else
    raise exception 'This account cannot be ended now.';
  end if;
end $$;

create function public.staff_identity(p_trader uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  update public.traders set identity_ok = p_ok where id = p_trader;
  if not found then raise exception 'Trader not found.'; end if;
  insert into public.events (trader, what) values (p_trader, case when p_ok then 'Identity approved' else 'Identity approval removed' end);
  if p_ok then perform public.begin_step(id) from public.accounts where trader = p_trader and status = 'passed'; end if;
end $$;

create function public.staff_pay(p_payout uuid, p_tx text) returns void
language plpgsql security definer set search_path = ''
as $$
declare p public.payouts;
begin
  perform public.need_staff();
  if length(trim(coalesce(p_tx, ''))) < 10 then raise exception 'Enter the transaction ID of the payout.'; end if;
  update public.payouts set status = 'paid', tx = trim(p_tx), decided_at = now() where id = p_payout and status = 'requested' returning * into p;
  if p.id is null then raise exception 'This payout is already decided.'; end if;
  insert into public.events (account, trader, what) values (p.account, p.trader, format('Paid $%s, transaction %s', p.amount, trim(p_tx)));
end $$;

create function public.staff_refuse_payout(p_payout uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare p public.payouts;
begin
  perform public.need_staff();
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason.'; end if;
  -- Account before payout: the order every function locks in.
  perform public.lock_account((select account from public.payouts where id = p_payout));
  update public.payouts set status = 'refused', reason = trim(p_reason), decided_at = now() where id = p_payout and status = 'requested' returning * into p;
  if p.id is null then raise exception 'This payout is already decided.'; end if;
  update public.accounts set balance = balance + p.profit, equity = equity + p.profit, day_start = day_start + p.profit where id = p.account and status = 'active';
  insert into public.events (account, trader, what) values (p.account, p.trader, format('Payout of $%s refused: %s', p.amount, trim(p_reason)));
end $$;

-- ---------- access ----------

alter table public.settings enable row level security;
alter table public.plans enable row level security;
alter table public.offers enable row level security;
alter table public.traders enable row level security;
alter table public.accounts enable row level security;
alter table public.payouts enable row level security;
alter table public.events enable row level security;
create policy read on public.settings for select using (true);
create policy read on public.plans for select using (true);
create policy read on public.offers for select using (true);
create policy read on public.traders for select to authenticated using (id = (select auth.uid()) or (select public.is_firm_staff()));
create policy read on public.accounts for select to authenticated using (trader = (select auth.uid()) or (select public.is_firm_staff()));
create policy read on public.payouts for select to authenticated using (trader = (select auth.uid()) or (select public.is_firm_staff()));
create policy read on public.events for select to authenticated using (trader = (select auth.uid()) or (select public.is_firm_staff()));

grant usage on schema public to anon, authenticated;
revoke all on public.settings, public.plans, public.offers, public.traders, public.accounts, public.payouts, public.events,
  public.account_list, public.payout_list from anon, authenticated;
grant select on public.settings, public.plans, public.offers to anon, authenticated;
grant select on public.traders, public.accounts, public.payouts, public.events, public.account_list, public.payout_list to authenticated;
revoke execute on function public.is_firm_staff(), public.need_staff(), public.add_trader(), public.begin_step(uuid), public.today(),
  public.daily_floor(public.accounts), public.overall_floor(public.accounts), public.fail_at(public.accounts), public.target_of(public.accounts),
  public.buy(text, numeric, text, uuid), public.request_payout(uuid, text),
  public.staff_start(uuid), public.staff_refuse(uuid, text), public.staff_identity(uuid, boolean),
  public.staff_pay(uuid, text), public.staff_refuse_payout(uuid, text)
from public, anon, authenticated;
grant execute on function public.is_firm_staff(), public.today(), public.daily_floor(public.accounts), public.overall_floor(public.accounts), public.fail_at(public.accounts), public.target_of(public.accounts),
  public.buy(text, numeric, text, uuid), public.request_payout(uuid, text),
  public.staff_start(uuid), public.staff_refuse(uuid, text), public.staff_identity(uuid, boolean),
  public.staff_pay(uuid, text), public.staff_refuse_payout(uuid, text)
to authenticated;

-- The PropFirmEmerge owner runs this platform too.
do $$ begin
  if to_regclass('public.profiles') is not null then
    insert into public.traders (id, email, full_name, is_staff)
    select id, email, case when length(trim(full_name)) >= 2 then left(full_name, 100) else 'Owner' end, true
    from public.profiles where role = 'owner' and status = 'active';
  end if;
end $$;
commit;
