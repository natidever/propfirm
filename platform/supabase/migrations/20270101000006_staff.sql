-- Staff can see the firm's numbers, find any trader, and change prices and rules.
-- An account keeps the rules it was bought with: accounts.rules is a copy. Wallets and the demo switches are left out on purpose:
-- a stolen staff password must not be enough to send customers' money somewhere else.
begin;

create table public.rule_fields (
  key text primary key,                          -- a column of settings
  label text not null, unit text not null, part text not null,
  low numeric not null, high numeric not null, whole boolean not null default true,
  sort int generated always as identity
);
insert into public.rule_fields (key, label, unit, part, low, high, whole) values
  ('daily', 'Most a trader can lose in a day', '%', 'Limits', 0.5, 50, false),
  ('overall', 'Most a trader can lose overall', '%', 'Limits', 1, 50, false),
  ('leverage', 'Forex leverage, 1 to', '', 'Limits', 1, 500, true),
  ('min_days', 'Trading days in each step', 'days', 'Limits', 1, 60, true),
  ('max_total', 'Most one trader can have open', '$', 'Limits', 5000, 100000000, true),
  ('news_minutes', 'No trading before and after big news', 'minutes', 'Limits', 1, 60, true),
  ('share', 'Trader''s share of the profit', '%', 'Payouts', 1, 100, false),
  ('buffer', 'First profit that stays in the account', '%', 'Payouts', 0, 50, false),
  ('first_payout_days', 'Wait before the first payout', 'days', 'Payouts', 0, 365, true),
  ('first_payout_traded', 'Trading days before the first payout', 'days', 'Payouts', 0, 60, true),
  ('payout_days', 'Wait between payouts', 'days', 'Payouts', 1, 365, true),
  ('min_payout', 'Smallest payout', '$', 'Payouts', 1, 100000, true),
  ('grow_percent', 'Account grows by', '%', 'Account growth', 1, 100, false),
  ('grow_profit', 'Profit needed to grow', '%', 'Account growth', 1, 100, false),
  ('grow_months', 'Months needed to grow', 'months', 'Account growth', 1, 24, true),
  ('grow_payouts', 'Paid payouts needed to grow', 'payouts', 'Account growth', 0, 24, true),
  ('retry_discount', 'Discount after a failed challenge', '%', 'Discounts and invites', 0, 90, false),
  ('replace_discount', 'Discount after a failed funded account', '%', 'Discounts and invites', 0, 90, false),
  ('invite_percent', 'Paid for inviting a trader', '%', 'Discounts and invites', 0, 50, false),
  ('min_invite_payout', 'Smallest invite payout', '$', 'Discounts and invites', 1, 100000, true);

-- "Number" as people type it. Raises when it is not one, or outside the limits.
create function public.read_number(p_label text, p_value text, p_low numeric, p_high numeric, p_whole boolean) returns numeric language plpgsql immutable set search_path = ''
as $$
begin
  if trim(coalesce(p_value, '')) !~ (case when p_whole then '^\d{1,9}$' else '^\d{1,9}(\.\d{1,2})?$' end) or trim(p_value)::numeric not between p_low and p_high then
    raise exception '%: enter a % from % to %.', p_label, case when p_whole then 'whole number' else 'number' end, trim_scale(p_low), trim_scale(p_high);
  end if;
  return trim(p_value)::numeric;
end $$;

-- Keys: a rule_fields key, or "target <plan> <step>".
create function public.staff_rules(p_values jsonb) returns void language plpgsql security definer set search_path = ''
as $$
declare k text; v text; f public.rule_fields; p public.plans; v_new numeric; v_old numeric; v_step int;
begin
  perform public.need_staff();
  perform 1 from public.settings where id for update;
  for k, v in select * from jsonb_each_text(p_values) loop
    if k like 'target %' then
      select * into p from public.plans where plan = split_part(k, ' ', 2);
      v_step := array_position(array(select n::text from generate_series(1, cardinality(p.targets)) n), split_part(k, ' ', 3));
      if v_step is null then raise exception 'That step does not exist.'; end if;
      v_old := p.targets[v_step];
      v_new := public.read_number(format('%s, target of step %s', p.name, v_step), v, 1, 100, false);
      if v_new <> v_old then
        update public.plans set targets[v_step] = v_new where plan = p.plan;
        insert into public.events (trader, what) values (auth.uid(), format('Changed %s, target of step %s: %s%% to %s%%', p.name, v_step, v_old, v_new));
      end if;
    else
      select * into f from public.rule_fields where key = k;
      if f.key is null then raise exception 'That rule cannot be changed here.'; end if;
      v_new := public.read_number(f.label, v, f.low, f.high, f.whole);
      execute format('select %I from public.settings', f.key) into v_old;
      if v_new <> v_old then
        execute format('update public.settings set %I = $1 where id', f.key) using v_new;
        insert into public.events (trader, what) values (auth.uid(), format('Changed "%s": %s to %s', f.label, trim_scale(v_old), trim_scale(v_new)));
      end if;
    end if;
  end loop;
  if (select daily > overall from public.settings) then raise exception 'The daily limit cannot be higher than the overall limit.'; end if;
end $$;

-- Keys: "<plan> <size>", "entry <size>" or "activation <size>".
create function public.staff_prices(p_values jsonb) returns void language plpgsql security definer set search_path = ''
as $$
declare k text; v text; v_plan text; v_size numeric; v_name text; v_old numeric; v_new numeric;
begin
  perform public.need_staff();
  for k, v in select * from jsonb_each_text(p_values) loop
    if k !~ '^\S+ \d{1,9}$' then raise exception 'That price does not exist.'; end if;
    v_plan := split_part(k, ' ', 1); v_size := split_part(k, ' ', 2)::numeric; v_old := null;
    if v_plan in ('entry', 'activation') then
      select case v_plan when 'entry' then entry else activation end into v_old from public.later_offers where size = v_size for update;
      v_name := 'Pay After Pass ' || v_plan || ' fee';
    else
      select o.price, p.name into v_old, v_name from public.offers o join public.plans p using (plan) where o.plan = v_plan and o.size = v_size for update of o;
    end if;
    if v_old is null then raise exception 'That price does not exist.'; end if;
    v_name := format('%s, $%s', v_name, to_char(v_size, 'FM999,999,999'));
    v_new := public.read_number(v_name, v, 1, 100000, false);
    continue when v_new = v_old;
    if v_plan = 'entry' then update public.later_offers set entry = v_new where size = v_size;
    elsif v_plan = 'activation' then update public.later_offers set activation = v_new where size = v_size;
    else update public.offers set price = v_new where plan = v_plan and size = v_size; end if;
    insert into public.events (trader, what) values (auth.uid(), format('Changed price of %s: $%s to $%s', v_name, trim_scale(v_old), trim_scale(v_new)));
  end loop;
end $$;

-- Every payment for an account. Demo payments are marked, so they never count as sales.
create view public.sales with (security_invoker = true) as
select a.id as account, a.trader, a.price as amount, a.created_at as at, a.tx like 'demo-%' as demo from public.accounts a where a.status not in ('payment', 'refused')
union all
select a.id, a.trader, a.activation, (select max(e.at) from public.events e where e.account = a.id and e.what like 'Activation fee %'), a.activation_tx like 'demo-%' from public.accounts a where a.activation_paid;

create view public.firm_numbers with (security_invoker = true) as
select (select coalesce(sum(amount), 0) from public.sales where not demo) as sales,
  (select coalesce(sum(amount), 0) from public.sales where not demo and at > now() - interval '30 days') as sales_month,
  (select count(*) from public.sales where demo) as demo_sales,
  (select coalesce(sum(amount), 0) from public.payouts where status = 'paid') + (select coalesce(sum(amount), 0) from public.invite_payouts where status = 'paid') as paid_out,
  (select count(*) from public.accounts where status = 'active') as trading,
  (select count(*) from public.accounts where status = 'active' and funded) as funded,
  (select count(*) from public.traders) as traders;

-- `search` holds the name, the email and the short number of each account.
create view public.trader_list with (security_invoker = true) as
select t.id, t.full_name, t.email, t.country, t.identity_ok, t.created_at,
  (select coalesce(sum(s.amount), 0) from public.sales s where s.trader = t.id and not s.demo) as paid_in,
  (select coalesce(sum(p.amount), 0) from public.payouts p where p.trader = t.id and p.status = 'paid') as paid_out,
  lower(concat_ws(' ', t.full_name, t.email, (select string_agg('#' || left(a.id::text, 6), ' ') from public.accounts a where a.trader = t.id))) as search
from public.traders t;

-- A later change of the news rule must not judge accounts that were bought under the old one.
create or replace view public.news_trades with (security_invoker = true) as
select p.account, p.ticket, p.symbol, t.did, t.at, n.at as news_at, n.currency, n.title
from public.positions p join public.accounts a on a.id = p.account cross join public.settings g
cross join lateral (select make_interval(mins => coalesce((a.rules ->> 'news_minutes')::int, g.news_minutes)) as gap) w
cross join lateral (values ('Opened', p.opened_at), ('Closed', case when p.why = 'You' then p.closed_at end)) t (did, at)
join public.news n on n.currency = any (public.news_currencies(p.symbol)) and t.at between n.at - w.gap and n.at + w.gap
where a.funded and p.phase > jsonb_array_length(a.rules -> 'targets')
  and t.at > coalesce((select max(y.created_at) from public.payouts y where y.account = a.id and y.status = 'paid'), a.started_at);

alter table public.rule_fields enable row level security;
create policy read on public.rule_fields for select to authenticated using ((select public.is_firm_staff()));
revoke all on public.rule_fields, public.sales, public.firm_numbers, public.trader_list from anon, authenticated;
grant select on public.rule_fields, public.sales, public.firm_numbers, public.trader_list to authenticated;
revoke execute on function public.read_number(text, text, numeric, numeric, boolean), public.staff_rules(jsonb), public.staff_prices(jsonb) from public, anon, authenticated;
grant execute on function public.staff_rules(jsonb), public.staff_prices(jsonb) to authenticated;
commit;
