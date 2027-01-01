-- Gold, silver, oil and indices. Off until their live prices are checked: update settings set cfds = true.
begin;

alter table public.settings add column cfds boolean not null default false;
alter table public.symbols
  add column kind text not null default 'forex' check (kind in ('forex', 'metal', 'oil', 'index')),
  add column name text,
  add column lot numeric not null default 100000,   -- units in one lot: currency, ounces, barrels, or dollars (pounds, 100 yen) per index point
  add column leverage int;                          -- the most for this symbol; null = the account's own (the client chose these on 1 January 2027)
update public.symbols set name = base || '/' || quote;
alter table public.symbols alter column name set not null;
-- Spread, volatility and anchor are for demo prices only.
insert into public.symbols (sort, symbol, name, kind, base, quote, digits, lot, leverage, feed, spread, volatility, anchor, mid, bid, ask, at)
select n, s, t, k, b, q, d, l, v, f, sp, 0.00003, m, m, round(m - sp / 2, d), round(m - sp / 2, d) + sp, now() - interval '1 day'
from (values
  (20, 'XAUUSD', 'Gold',       'metal', 'XAU',    'USD', 2, 100,  20, 'XAUUSD', 0.14,  3576.89),
  (21, 'XAGUSD', 'Silver',     'metal', 'XAG',    'USD', 3, 5000, 20, 'XAGUSD', 0.012, 42.252),
  (30, 'USOIL',  'US oil',     'oil',   'WTI',    'USD', 3, 1000, 10, 'USOIL',  0.010, 80.663),
  (31, 'UKOIL',  'UK oil',     'oil',   'BRENT',  'USD', 3, 1000, 10, 'UKOIL',  0.012, 89.852),
  (40, 'US30',   'US 30',      'index', 'US30',   'USD', 1, 1,    10, 'US30',   0.9,   49451.9),
  (41, 'US500',  'US 500',     'index', 'US500',  'USD', 2, 1,    10, 'US500',  0.28,  7254.57),
  (42, 'NAS100', 'Nasdaq 100', 'index', 'NAS100', 'USD', 1, 1,    10, 'USTEC',  0.6,   27246.6),
  (43, 'UK100',  'UK 100',     'index', 'UK100',  'GBP', 1, 1,    10, 'UK100',  0.7,   10957.8),
  (44, 'JP225',  'Japan 225',  'index', 'JP225',  'JPY', 1, 100,  10, 'JP225',  2.4,   60058.5)
) x (n, s, t, k, b, q, d, l, v, f, sp, m);

create or replace function public.profit_now(p public.positions, p_lots numeric) returns numeric language sql stable set search_path = ''
as $$ select round((case p.side when 1 then s.bid else s.ask end - p.open_price) * p.side * p_lots * s.lot * public.usd_rate(s.quote), 2)
  from public.symbols s where s.symbol = p.symbol $$;

-- Currency pairs by what they are worth in dollars; everything else by its own price.
create or replace function public.margin_for(s public.symbols, p_lots numeric, p_leverage numeric) returns numeric language sql stable set search_path = ''
as $$ select round(p_lots * s.lot * case s.kind when 'forex' then public.usd_rate(s.base) else (s.bid + s.ask) / 2 * public.usd_rate(s.quote) end / least(p_leverage, s.leverage), 2) $$;

create or replace function public.run_engine() returns void language plpgsql set search_path = ''
as $$
declare v_ids uuid[]; v_id uuid;
begin
  begin
    -- The same sum as profit_now, for all trades at once. run_account checks again before it acts.
    with q as materialized (select symbol, bid, ask, lot * public.usd_rate(quote) as value from public.symbols),
    t as (
      select p.account, sum(round((x.now - p.open_price) * p.side * p.lots * q.value, 2)) as profit,
        bool_or(coalesce((x.now - p.sl) * p.side <= 0, false) or coalesce((x.now - p.tp) * p.side >= 0, false)) as hit
      from public.positions p join q using (symbol) cross join lateral (select case p.side when 1 then q.bid else q.ask end as now) x
      where p.closed_at is null group by p.account),
    u as (
      update public.accounts a set equity = a.balance + t.profit, peak = greatest(a.peak, a.balance + t.profit)
      from t where a.id = t.account and a.status = 'active' returning a.id, t.hit or a.equity <= public.fail_at(a) as act)
    select array_agg(id) into v_ids from u where act;
  exception when others then
    raise warning 'engine: %', sqlerrm;
    select array_agg(distinct account) into v_ids from public.positions where closed_at is null;  -- slower, but one bad account cannot stop the rest
  end;
  for v_id in
    select unnest(v_ids)
    union select o.account from public.orders o join public.symbols s using (symbol) where o.status = 'waiting' and public.order_hit(o, s)
    union select id from public.accounts where status = 'active' and not funded and now() > started_at + make_interval(days => (rules ->> 'limit_days')::int)
    order by 1
  loop
    begin
      perform public.run_account(v_id);
    exception when others then
      raise warning 'account %: %', v_id, sqlerrm;
    end;
  end loop;
end $$;

create or replace function public.live_symbol(p_symbol text) returns public.symbols language plpgsql stable set search_path = ''
as $$
declare s public.symbols;
begin
  select * into s from public.symbols where symbol = p_symbol and (kind = 'forex' or (select cfds from public.settings) or exists (select 1 from public.positions p join public.accounts a on a.id = p.account where a.trader = auth.uid() and p.symbol = p_symbol and p.closed_at is null));
  if s.symbol is null then raise exception 'This market is not offered.'; end if;
  if s.at < clock_timestamp() - interval '10 seconds' then raise exception 'There is no live price right now. Nothing was changed.'; end if;
  return s;
end $$;

create or replace function public.open_trade(p_account uuid, p_symbol text, p_side int, p_lots numeric, p_sl numeric default null, p_tp numeric default null) returns text
language plpgsql security definer set search_path = ''
as $$
declare a public.accounts := public.own_account(p_account); s public.symbols := public.live_symbol(p_symbol); v_error text;
begin
  if p_side is null or p_side not in (1, -1) then raise exception 'Choose buy or sell.'; end if;
  perform public.check_lots(p_lots);
  perform public.check_room(a.id);
  p_sl := round(p_sl, s.digits); p_tp := round(p_tp, s.digits);
  perform public.check_stops(p_side, case p_side when 1 then s.bid else s.ask end, p_sl, p_tp);
  v_error := public.open_position(a, s, p_side, p_lots, p_sl, p_tp);
  if v_error is not null then raise exception '%', v_error; end if;
  perform public.check_account(a.id);
  return format('%s %s %s at %s', case p_side when 1 then 'Bought' else 'Sold' end, p_lots, s.name, case p_side when 1 then s.ask else s.bid end);
end $$;

create or replace function public.close_trade(p_ticket bigint, p_lots numeric default null) returns text
language plpgsql security definer set search_path = ''
as $$
declare p public.positions := public.own_position(p_ticket); s public.symbols := public.live_symbol(p.symbol); v_profit numeric;
begin
  p_lots := coalesce(p_lots, p.lots);
  perform public.check_lots(p_lots);
  if p_lots > p.lots then raise exception 'This trade has only % lots.', p.lots; end if;
  v_profit := public.close_position(p.ticket, p_lots, 'You');
  perform public.check_account(p.account);
  return format('Closed %s %s: %s$%s', p_lots, s.name, case when v_profit < 0 then '-' else '+' end, abs(v_profit));
end $$;

create or replace function public.trading_state(p_account uuid, p_symbol text, p_minutes int) returns json
language plpgsql stable security definer set search_path = ''
as $$
declare a public.accounts; v_leverage numeric; v_margin numeric;
begin
  select * into a from public.accounts where id = p_account and (trader = auth.uid() or public.is_firm_staff());
  if a.id is null then raise exception 'Account not found.'; end if;
  v_leverage := (a.rules ->> 'leverage')::numeric;
  select a.balance + coalesce(sum(public.profit_now(p, p.lots)), 0), coalesce(sum(p.margin), 0) into a.equity, v_margin
  from public.positions p where p.account = a.id and p.closed_at is null;
  return json_build_object(
    'account', json_build_object('status', a.status, 'reason', a.reason, 'phase', a.phase, 'funded', a.funded, 'balance', a.balance, 'equity', a.equity, 'margin', v_margin,
      'daily_floor', round(public.daily_floor(a), 2), 'overall_floor', round(public.overall_floor(a), 2), 'target', public.target_of(a), 'traded_days', a.traded_days,
      'ends_at', case when not a.funded then a.started_at + make_interval(days => (a.rules ->> 'limit_days')::int) end),
    'live', (select bool_or(at > clock_timestamp() - interval '10 seconds') from public.symbols where feed is not null or (select demo_prices from public.settings)),
    -- margin: dollars to open one lot. value: dollars that one lot gains per 1.0 of price.
    'symbols', (select json_agg(json_build_object('symbol', s.symbol, 'kind', s.kind, 'live', s.at > clock_timestamp() - interval '10 seconds', 'digits', s.digits, 'bid', s.bid, 'ask', s.ask,
      'margin', public.margin_for(s, 1, v_leverage), 'value', round(s.lot * public.usd_rate(s.quote), 4)) order by s.sort) from public.symbols s where ((s.feed is not null or (select demo_prices from public.settings)) and (s.kind = 'forex' or (select cfds from public.settings)))
      or exists (select 1 from public.positions p where p.account = a.id and p.symbol = s.symbol)),
    'positions', (select coalesce(json_agg(json_build_object('ticket', p.ticket, 'symbol', p.symbol, 'side', p.side, 'lots', p.lots, 'open_price', p.open_price, 'opened_at', p.opened_at,
      'sl', p.sl, 'tp', p.tp, 'profit', public.profit_now(p, p.lots)) order by p.ticket desc), '[]') from public.positions p where p.account = a.id and p.closed_at is null),
    'orders', (select coalesce(json_agg(json_build_object('ticket', o.ticket, 'symbol', o.symbol, 'side', o.side, 'kind', o.kind, 'lots', o.lots, 'price', o.price, 'sl', o.sl, 'tp', o.tp) order by o.ticket desc), '[]')
      from public.orders o where o.account = a.id and o.status = 'waiting'),
    'closed', (select count(*) from public.positions where account = a.id and closed_at is not null),
    'bars', public.bars(p_symbol, p_minutes, null, 2));
end $$;

-- The currencies whose news moves a symbol. Traders cannot read symbols themselves.
create function public.news_currencies(p_symbol text) returns text[] language sql stable security definer set search_path = ''
as $$ select array[base, quote] from public.symbols where symbol = p_symbol $$;
create or replace view public.news_trades with (security_invoker = true) as
select p.account, p.ticket, p.symbol, t.did, t.at, n.at as news_at, n.currency, n.title
from public.positions p join public.accounts a on a.id = p.account cross join public.settings g
cross join lateral (values ('Opened', p.opened_at), ('Closed', case when p.why = 'You' then p.closed_at end)) t (did, at)
join public.news n on n.currency = any (public.news_currencies(p.symbol)) and t.at between n.at - make_interval(mins => g.news_minutes) and n.at + make_interval(mins => g.news_minutes)
where a.funded and p.phase > jsonb_array_length(a.rules -> 'targets')
  and t.at > coalesce((select max(y.created_at) from public.payouts y where y.account = a.id and y.status = 'paid'), a.started_at);

revoke execute on function public.news_currencies(text) from public, anon;
grant execute on function public.news_currencies(text) to authenticated;
commit;
