-- Real prices from Kraken's public market data (no key). settings.demo_prices = false turns them on.
-- Turned on 2026-12-31, after the owner received an email reply that they read as permission to use the prices. To go back: update settings set demo_prices = true.
begin;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'http') then create extension if not exists http with schema extensions; end if;
end $$;

alter table public.symbols add column feed text unique;  -- Kraken's name; null = no reliable live price, so only shown with demo prices
insert into public.symbols (sort, symbol, base, quote, digits, spread, volatility, anchor, mid, bid, ask)
values (9, 'EURCHF', 'EUR', 'CHF', 5, 0.00014, 0, 0.968, 0.968, 0.96793, 0.96807);
update public.symbols s set feed = f.feed from (values ('EURUSD', 'ZEURZUSD'), ('GBPUSD', 'ZGBPZUSD'), ('USDCHF', 'USDCHF'), ('AUDUSD', 'AUDUSD'),
  ('USDCAD', 'ZUSDZCAD'), ('EURGBP', 'EURGBP'), ('EURCHF', 'EURCHF')) f (symbol, feed) where f.symbol = s.symbol;

create or replace function public.move_demo_prices() returns void language sql set search_path = ''
as $$
  update public.symbols set mid = mid * exp(volatility * public.gauss() * case when random() < 0.004 then 5 else 1 end + 0.000001 * ln(anchor / mid)) where volatility > 0;
  -- Pairs without dollars follow from the two that have them.
  update public.symbols s set mid = b.mid * case when q.base = 'USD' then q.mid else 1 / q.mid end
  from public.symbols b, public.symbols q where s.volatility = 0 and b.symbol = s.base || 'USD' and q.symbol in (s.quote || 'USD', 'USD' || s.quote);
  update public.symbols set bid = round(mid::numeric - spread / 2, digits), ask = round(mid::numeric - spread / 2, digits) + spread, at = clock_timestamp();
$$;

-- Our fixed spread around Kraken's middle price. A pair whose quote looks wrong keeps its old price, and stops trading after 10 seconds.
create function public.fetch_live_prices() returns void language plpgsql set search_path = ''
as $$
declare v jsonb;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '2500');
  select content::jsonb -> 'result' into v
  from extensions.http_get('https://api.kraken.com/0/public/Ticker?pair=' || (select string_agg(feed, ',') from public.symbols where feed is not null));
  update public.symbols s set mid = q.mid, bid = round(q.mid - s.spread / 2, s.digits), ask = round(q.mid - s.spread / 2, s.digits) + s.spread, at = clock_timestamp()
  from (select key, ((value -> 'b' ->> 0)::numeric + (value -> 'a' ->> 0)::numeric) / 2 as mid, (value -> 'a' ->> 0)::numeric - (value -> 'b' ->> 0)::numeric as gap from jsonb_each(v)) q
  where q.key = s.feed and q.mid > 0 and q.gap >= 0 and q.gap < q.mid * 0.002
    and (abs(q.mid - s.bid) < s.bid * 0.02 or s.at < clock_timestamp() - interval '1 minute');  -- a 2% jump in a second is an error, unless prices were off
end $$;

create or replace function public.tick() returns void language plpgsql set search_path = ''
as $$ begin
  if not pg_try_advisory_xact_lock(715001) then return; end if;
  if (select demo_prices from public.settings) then
    perform public.move_demo_prices();
  else
    begin
      perform public.fetch_live_prices();
    exception when others then
      raise warning 'prices: %', sqlerrm;
    end;
  end if;
  perform public.save_candles();
  perform public.run_engine();
end $$;

-- Every chart period is now stored, because real history arrives per period.
alter table public.candles drop constraint candles_tf_check;
alter table public.candles add check (tf in (1, 5, 15, 60, 240, 1440));
insert into public.candles
select 'EURCHF', e.tf, e.at, round(e.o * q.o, 5), greatest(round(e.o * q.o, 5), round(e.c * q.c, 5)), least(round(e.o * q.o, 5), round(e.c * q.c, 5)), round(e.c * q.c, 5)
from public.candles e join public.candles q on q.symbol = 'USDCHF' and q.tf = e.tf and q.at = e.at where e.symbol = 'EURUSD';
insert into public.candles
select symbol, t.tf, date_bin(make_interval(mins => t.tf), at, '2000-01-01Z') b, (array_agg(o order by at))[1], max(h), min(l), (array_agg(c order by at desc))[1]
from public.candles k join (values (5, 1), (15, 1), (240, 60), (1440, 60)) t (tf, source) on t.source = k.tf group by symbol, t.tf, b;

create or replace function public.save_candles() returns void language sql set search_path = ''
as $$
  insert into public.candles as k (symbol, tf, at, o, h, l, c)
  select symbol, tf, date_bin(make_interval(mins => tf), at, '2000-01-01Z'), bid, bid, bid, bid from public.symbols, unnest('{1,5,15,60,240,1440}'::int[]) tf
  where at > clock_timestamp() - interval '10 seconds'
  on conflict (symbol, tf, at) do update set h = greatest(k.h, excluded.h), l = least(k.l, excluded.l), c = excluded.c;
$$;

create or replace function public.bars(p_symbol text, p_minutes int, p_before timestamptz default null, p_limit int default 500) returns json
language sql stable security definer set search_path = ''
as $$
  select coalesce(json_agg(json_build_array(extract(epoch from at)::bigint * 1000, o, h, l, c) order by at), '[]') from (
    select * from public.candles where symbol = p_symbol and tf = p_minutes and at < coalesce(p_before, 'infinity') order by at desc limit least(greatest(p_limit, 1), 1000)) k;
$$;

create or replace function public.clean_up() returns void language plpgsql set search_path = ''
as $$ begin
  delete from public.candles where (tf = 1 and at < now() - interval '14 days') or (tf in (5, 15) and at < now() - interval '60 days') or (tf = 60 and at < now() - interval '2 years');
  if to_regclass('cron.job_run_details') is not null then execute 'delete from cron.job_run_details where end_time < now() - interval ''1 hour'''; end if;
end $$;

-- Replaces a pair's chart with Kraken's real history: up to 720 candles per period. Run by hand, one pair at a time.
create function public.load_history(p_symbol text) returns int language plpgsql set search_path = ''
as $$
declare s public.symbols; v_tf int; v jsonb; n int := 0;
begin
  select * into s from public.symbols where symbol = p_symbol and feed is not null;
  if s.symbol is null then raise exception 'No live feed for %', p_symbol; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '8000');
  foreach v_tf in array '{1,5,15,60,240,1440}'::int[] loop
    select content::jsonb -> 'result' -> s.feed into v from extensions.http_get(format('https://api.kraken.com/0/public/OHLC?pair=%s&interval=%s', s.feed, v_tf));
    if v is null or jsonb_array_length(v) < 100 then raise exception 'No history for % %', p_symbol, v_tf; end if;
    delete from public.candles where symbol = s.symbol and tf = v_tf;
    insert into public.candles select s.symbol, v_tf, to_timestamp((k ->> 0)::bigint), round((k ->> 1)::numeric, s.digits), round((k ->> 2)::numeric, s.digits), round((k ->> 3)::numeric, s.digits), round((k ->> 4)::numeric, s.digits)
    from jsonb_array_elements(v) k on conflict (symbol, tf, at) do nothing;
    n := n + jsonb_array_length(v);
    perform pg_sleep(1.2);  -- Kraken allows about one request a second
  end loop;
  return n;
end $$;

-- As before, but a pair with no live price is hidden unless the trader has traded it.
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
    'symbols', (select json_agg(json_build_object('symbol', s.symbol, 'digits', s.digits, 'bid', s.bid, 'ask', s.ask,
      'margin', public.margin_for(s, 1, v_leverage), 'value', round(100000 * public.usd_rate(s.quote), 4)) order by s.sort) from public.symbols s where s.feed is not null or (select demo_prices from public.settings)
      or exists (select 1 from public.positions p where p.account = a.id and p.symbol = s.symbol)),
    'positions', (select coalesce(json_agg(json_build_object('ticket', p.ticket, 'symbol', p.symbol, 'side', p.side, 'lots', p.lots, 'open_price', p.open_price, 'opened_at', p.opened_at,
      'sl', p.sl, 'tp', p.tp, 'profit', public.profit_now(p, p.lots)) order by p.ticket desc), '[]') from public.positions p where p.account = a.id and p.closed_at is null),
    'orders', (select coalesce(json_agg(json_build_object('ticket', o.ticket, 'symbol', o.symbol, 'side', o.side, 'kind', o.kind, 'lots', o.lots, 'price', o.price, 'sl', o.sl, 'tp', o.tp) order by o.ticket desc), '[]')
      from public.orders o where o.account = a.id and o.status = 'waiting'),
    'closed', (select count(*) from public.positions where account = a.id and closed_at is not null),
    'bars', public.bars(p_symbol, p_minutes, null, 2));
end $$;

revoke execute on function public.fetch_live_prices(), public.load_history(text) from public, anon, authenticated;
commit;
