-- Real prices and candles from BiQuote instead of Kraken, whose thin trading gave false candles. No key.
-- Run only while no trade is open and no order is waiting: the price jumps a little at the switch.
-- Then, if settings.demo_prices = false, run load_history once per pair. Trading side only: nothing here touches the firm's rules.
begin;

-- The last Kraken price is marked old, so it cannot be traded on or start a BiQuote candle.
update public.symbols set feed = symbol, at = least(at, clock_timestamp() - interval '2 minutes');

-- When the candle that holds this moment starts. Four-hour candles follow the forex day, which starts at 17:00 in New York (21:00 or 22:00 UTC).
-- Daily candles are UTC days, as BiQuote gives them, with Sunday evening counted in Monday.
create function public.candle_start(p_at timestamptz, p_tf int) returns timestamptz language sql stable set search_path = ''
as $$
  select case p_tf
    when 240 then date_bin('4 hours', p_at at time zone 'America/New_York', '2000-01-01 17:00') at time zone 'America/New_York'
    when 1440 then date_bin('1 day', case when extract(dow from p_at at time zone 'UTC') = 0 then p_at + interval '1 day' else p_at end, '2000-01-01Z')
    else date_bin(make_interval(mins => p_tf), p_at, '2000-01-01Z') end;
$$;

create or replace function public.save_candles() returns void language sql set search_path = ''
as $$
  insert into public.candles as k (symbol, tf, at, o, h, l, c)
  select symbol, tf, public.candle_start(at, tf), bid, bid, bid, bid from public.symbols, unnest('{1,5,15,60,240,1440}'::int[]) tf
  where at > clock_timestamp() - interval '10 seconds'
  on conflict (symbol, tf, at) do update set h = greatest(k.h, excluded.h), l = least(k.l, excluded.l), c = excluded.c;
$$;

-- BiQuote's own bid and ask. A pair whose quote is old, closed or looks wrong keeps its old price, and stops trading after 10 seconds.
create or replace function public.fetch_live_prices() returns void language plpgsql set search_path = ''
as $$
declare v jsonb;
begin
  -- Both limits are needed: connecting has its own limit of 1 second. While one run waits, the next ones leave at once (see tick).
  perform extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS', '5000');
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '5000');
  select content::jsonb into v
  from extensions.http_get('https://biquote.io/api/latest?symbols=' || (select string_agg(feed, '&symbols=' order by sort) from public.symbols where feed is not null)) where status = 200;
  update public.symbols s set mid = (q.bid + q.ask) / 2, bid = q.bid, ask = q.ask, at = clock_timestamp()
  from public.symbols t cross join lateral (
    select round((v -> t.feed ->> 'bid')::numeric, t.digits) as bid, round((v -> t.feed ->> 'ask')::numeric, t.digits) as ask,
      v -> t.feed ->> 'marketState' = 'open' and not (v -> t.feed ->> 'stale')::boolean and (v -> t.feed ->> 'lastQuoteAt')::timestamptz > clock_timestamp() - interval '30 seconds' as fresh) q
  where t.symbol = s.symbol and q.fresh and q.bid > 0 and q.ask >= q.bid and q.ask - q.bid < q.bid * 0.002
    and (abs(q.bid - s.bid) < s.bid * 0.02 or s.at < clock_timestamp() - interval '1 minute');  -- a 2% jump in a second is an error, unless prices were off
end $$;

-- Replaces a pair's chart with BiQuote's history (roughly 170 to 500 candles per period). Run by hand, one pair at a time.
create or replace function public.load_history(p_symbol text) returns int language plpgsql set search_path = ''
as $$
declare s public.symbols; v_tf int; v jsonb; v_n int; n int := 0;
begin
  select * into s from public.symbols where symbol = p_symbol and feed is not null;
  if s.symbol is null then raise exception 'No live feed for %', p_symbol; end if;
  perform extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS', '15000');
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000');
  foreach v_tf in array '{1,5,15,60,240,1440}'::int[] loop
    if v_tf <> 240 then  -- BiQuote's own four-hour candles start at other hours, so ours are added up from the one-hour ones just read
      select content::jsonb -> 'bars' into v from extensions.http_get(format('https://biquote.io/api/%s/ohlc?interval=%s&limit=1000', s.feed,
        case v_tf when 60 then '1h' when 1440 then '1d' else v_tf || 'm' end)) where status = 200;
      if v is null or jsonb_array_length(v) < 100 then raise exception 'No history for % %', p_symbol, v_tf; end if;
    end if;
    delete from public.candles where symbol = s.symbol and tf = v_tf;
    with b as (
      select (k ->> 'openTime')::timestamptz as t, round((k ->> 'open')::numeric, s.digits) as o, round((k ->> 'high')::numeric, s.digits) as h,
        round((k ->> 'low')::numeric, s.digits) as l, round((k ->> 'close')::numeric, s.digits) as c from jsonb_array_elements(v) k)
    insert into public.candles
    select s.symbol, v_tf, public.candle_start(t, v_tf) as start, (array_agg(o order by t))[1], max(h), min(l), (array_agg(c order by t desc))[1]
    from b where v_tf <> 240 or public.candle_start(t, 240) >= (select min(t) from b)  -- no half candle at the far end
    group by start;
    get diagnostics v_n = row_count;
    n := n + v_n;
  end loop;
  return n;
end $$;

-- Kraken's candles, and practice candles of pairs that had no live price, must not mix with BiQuote's.
delete from public.candles where not (select demo_prices from public.settings);
-- Practice charts get the same four-hour candles.
delete from public.candles where tf = 240;
insert into public.candles
select symbol, 240, public.candle_start(at, 240) as start, (array_agg(o order by at))[1], max(h), min(l), (array_agg(c order by at desc))[1]
from public.candles where tf = 60 group by symbol, start;

revoke execute on function public.candle_start(timestamptz, int) from public, anon, authenticated;
commit;
