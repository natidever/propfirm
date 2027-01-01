-- Discount codes made by staff, and the leaderboard.
begin;

create table public.codes (
  code text primary key check (code ~ '^[A-Z0-9]{3,20}$'),
  percent numeric not null check (percent between 1 and 90),
  max_uses int check (max_uses > 0),            -- null = no limit
  ends_on date,                                 -- last day it works, UTC; null = no end
  stopped boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.accounts add column code text references public.codes (code);
create index on public.accounts (code) where code is not null;

-- The discount of a code that works now. Locks it, so two buyers cannot both take the last use.
create function public.use_code(p_code text) returns public.codes language plpgsql set search_path = ''
as $$
declare c public.codes;
begin
  select * into c from public.codes where code = upper(trim(p_code)) for update;
  if c.code is null or c.stopped then raise exception 'This code does not work.'; end if;
  if c.ends_on < public.today() then raise exception 'This code has ended.'; end if;
  if c.max_uses <= (select count(*) from public.accounts where code = c.code and status <> 'refused') then raise exception 'This code has been used up.'; end if;
  return c;
end $$;

/* Shown to a buyer before paying; buy() checks it again. */
create function public.check_code(p_code text) returns numeric language plpgsql security definer set search_path = ''
as $$ begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  return (public.use_code(p_code)).percent;
end $$;

drop function public.buy(text, numeric, text, uuid);
-- Returns the account when it can be traded straight away, otherwise null.
create function public.buy(p_plan text default null, p_size numeric default null, p_tx text default null, p_retry_of uuid default null, p_code text default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare g public.settings; p public.plans; old public.account_list; c public.codes; v_price numeric; v_id uuid;
begin
  -- One purchase at a time per trader, so the demo limit below cannot be raced.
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
  if trim(coalesce(p_code, '')) <> '' then
    c := public.use_code(p_code);
    v_price := round(v_price * (1 - c.percent / 100), 2);
  end if;
  insert into public.accounts (trader, plan, size, price, tx, retry_of, rules, phase, code)
  values (auth.uid(), p.plan, p_size, v_price, trim(p_tx), p_retry_of, to_jsonb(g) || to_jsonb(p),
    case when old.funded then cardinality(p.targets) else 0 end, c.code)
  returning id into v_id;
  insert into public.events (account, trader, what) values (v_id, auth.uid(), format('Bought for $%s%s, payment %s', v_price, ' with code ' || c.code, trim(p_tx)));
  if not g.demo_pay then return null; end if;
  perform public.begin_step(v_id);
  return v_id;
end $$;

create function public.staff_code(p_code text, p_percent numeric, p_max_uses text default '', p_ends_on text default '') returns void
language plpgsql security definer set search_path = ''
as $$
declare v_code text := upper(trim(p_code));
begin
  perform public.need_staff();
  if v_code !~ '^[A-Z0-9]{3,20}$' then raise exception 'Use 3 to 20 letters and numbers, without spaces.'; end if;
  if p_percent is null or p_percent not between 1 and 90 then raise exception 'The discount must be between 1%% and 90%%.'; end if;
  if nullif(p_ends_on, '')::date < public.today() then raise exception 'The last day has already passed.'; end if;
  insert into public.codes (code, percent, max_uses, ends_on) values (v_code, p_percent, nullif(p_max_uses, '')::int, nullif(p_ends_on, '')::date)
  on conflict do nothing;
  if not found then raise exception 'This code already exists.'; end if;
  insert into public.events (trader, what) values (auth.uid(), format('Made code %s, %s%% off', v_code, p_percent));
end $$;

create function public.staff_stop_code(p_code text) returns void language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  update public.codes set stopped = true where code = p_code and not stopped;
  if not found then raise exception 'This code is already stopped.'; end if;
  insert into public.events (trader, what) values (auth.uid(), format('Stopped code %s', p_code));
end $$;

create view public.code_list with (security_invoker = true) as
select c.*, count(a.id)::int as used, coalesce(sum(a.price), 0) as sales
from public.codes c left join public.accounts a on a.code = c.code and a.status <> 'refused' group by c.code;

-- The best account of each trader, by profit in percent. Shows a first name and one letter, never an email.
-- Staff accounts count only while payments are in demo mode.
create function public.leaderboard() returns table (place bigint, name text, country text, size numeric, plan_name text, funded boolean, profit numeric, percent numeric, me boolean)
language sql stable security definer set search_path = ''
as $$
  with best as (
    select distinct on (a.trader) a.trader, a.size, p.name as plan_name, a.funded, g.gain, g.gain / a.size * 100 as pct
    from public.accounts a join public.plans p using (plan)
    cross join lateral (select a.balance - a.size + coalesce((select sum(o.profit) from public.payouts o where o.account = a.id and o.status <> 'refused'), 0) as gain) g
    where a.status = 'active' and a.traded_days > 0 and g.gain > 0
    order by a.trader, g.gain / a.size desc
  )
  select rank() over (order by b.pct desc), split_part(trim(t.full_name), ' ', 1) || coalesce(' ' || left(substring(trim(t.full_name) from '\s(\S+)$'), 1) || '.', ''),
    t.country, b.size, b.plan_name, b.funded, round(b.gain, 2), round(b.pct, 2), t.id = auth.uid()
  from best b join public.traders t on t.id = b.trader cross join public.settings s
  where auth.uid() is not null and (not t.is_staff or s.demo_pay)
  order by 1, b.gain desc limit 50
$$;

alter table public.codes enable row level security;
create policy read on public.codes for select to authenticated using ((select public.is_firm_staff()));
revoke all on public.codes, public.code_list from anon, authenticated;
grant select on public.codes, public.code_list to authenticated;
revoke execute on function public.use_code(text), public.check_code(text), public.buy(text, numeric, text, uuid, text), public.staff_code(text, numeric, text, text),
  public.staff_stop_code(text), public.leaderboard() from public, anon, authenticated;
grant execute on function public.check_code(text), public.buy(text, numeric, text, uuid, text), public.staff_code(text, numeric, text, text),
  public.staff_stop_code(text), public.leaderboard() to authenticated;
commit;
