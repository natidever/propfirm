-- Trade engine. Every price, fill and profit is decided here; a browser only says what it wants to do.
-- Run after 20261230000000_init.sql.
begin;

create table public.symbols (
  symbol text primary key,
  base text not null,
  quote text not null,
  digits int not null,
  spread numeric not null,
  volatility float8 not null,       -- demo prices: typical move per second; 0 = calculated from two other pairs
  anchor numeric not null,          -- demo prices: level they drift back to
  mid float8 not null,
  bid numeric not null,
  ask numeric not null,
  at timestamptz not null default now(),
  sort int not null
);
insert into public.symbols (sort, symbol, base, quote, digits, spread, volatility, anchor, mid, bid, ask)
select n, b || q, b, q, d, sp, v, m, m, round(m - sp / 2, d), round(m - sp / 2, d) + sp
from (values
  (1, 'EUR', 'USD', 5, 0.00010, 0.0000200, 1.10000),
  (2, 'GBP', 'USD', 5, 0.00014, 0.0000220, 1.28000),
  (3, 'USD', 'JPY', 3, 0.012,   0.0000230, 150.000),
  (4, 'USD', 'CHF', 5, 0.00014, 0.0000200, 0.88000),
  (5, 'AUD', 'USD', 5, 0.00012, 0.0000250, 0.66000),
  (6, 'USD', 'CAD', 5, 0.00016, 0.0000170, 1.36000),
  (7, 'NZD', 'USD', 5, 0.00016, 0.0000250, 0.61000),
  (8, 'EUR', 'GBP', 5, 0.00012, 0,         0.859375)
) x (n, b, q, d, sp, v, m);

-- One-minute (tf 1) and one-hour (tf 60) candles of the bid price. Longer ones are built from these.
create table public.candles (
  symbol text not null references public.symbols (symbol),
  tf int not null check (tf in (1, 60)),
  at timestamptz not null,
  o numeric not null, h numeric not null, l numeric not null, c numeric not null,
  primary key (symbol, tf, at)
);

create table public.positions (
  ticket bigint generated always as identity (start with 100001) primary key,
  account uuid not null references public.accounts (id),
  phase int not null,
  symbol text not null references public.symbols (symbol),
  side int not null check (side in (1, -1)),   -- 1 buy, -1 sell
  lots numeric not null check (lots > 0),
  margin numeric not null,
  open_price numeric not null,
  opened_at timestamptz not null default now(),
  sl numeric, tp numeric,
  close_price numeric, closed_at timestamptz, profit numeric,
  why text                                     -- what closed it
);
create index positions_open on public.positions (account) where closed_at is null;
create index positions_closed on public.positions (account, closed_at desc) where closed_at is not null;

create table public.orders (
  ticket bigint generated always as identity (start with 500001) primary key,
  account uuid not null references public.accounts (id),
  symbol text not null references public.symbols (symbol),
  side int not null check (side in (1, -1)),
  kind text not null check (kind in ('limit', 'stop')),
  lots numeric not null check (lots > 0),
  price numeric not null,
  sl numeric, tp numeric,
  status text not null default 'waiting' check (status in ('waiting', 'filled', 'cancelled', 'rejected')),
  reason text,
  created_at timestamptz not null default now()
);
create index orders_waiting on public.orders (account) where status = 'waiting';

-- ---------- money ----------

-- What one unit of a currency is worth in dollars now.
create function public.usd_rate(p_currency text) returns numeric language sql stable set search_path = ''
as $$ select case when p_currency = 'USD' then 1 else coalesce(
  (select (bid + ask) / 2 from public.symbols where symbol = p_currency || 'USD'),
  (select 2 / (bid + ask) from public.symbols where symbol = 'USD' || p_currency)) end $$;

-- Profit in dollars if p_lots of this trade closed now: buys close at the bid, sells at the ask.
create function public.profit_now(p public.positions, p_lots numeric) returns numeric language sql stable set search_path = ''
as $$ select round((case p.side when 1 then s.bid else s.ask end - p.open_price) * p.side * p_lots * 100000 * public.usd_rate(s.quote), 2)
  from public.symbols s where s.symbol = p.symbol $$;

create function public.margin_for(s public.symbols, p_lots numeric, p_leverage numeric) returns numeric language sql stable set search_path = ''
as $$ select round(p_lots * 100000 * public.usd_rate(s.base) / p_leverage, 2) $$;

-- ---------- engine parts; each expects its caller to hold the account lock ----------

-- Locks an account for this transaction and starts a new UTC day when one has begun.
create function public.lock_account(p_account uuid) returns public.accounts language plpgsql set search_path = ''
as $$
declare a public.accounts;
begin
  select * into a from public.accounts where id = p_account for update;
  if a.status = 'active' and a.day < public.today() then
    update public.accounts set day = public.today(), day_start = balance where id = a.id returning * into a;
  end if;
  return a;
end $$;

create function public.own_account(p_account uuid) returns public.accounts language plpgsql set search_path = ''
as $$
declare a public.accounts;
begin
  a := public.lock_account(p_account);
  if a.id is null or a.trader is distinct from auth.uid() then raise exception 'Account not found.'; end if;
  if a.status <> 'active' then raise exception 'This account is not active.'; end if;
  return a;
end $$;

create function public.close_position(p_ticket bigint, p_lots numeric, p_why text) returns numeric language plpgsql set search_path = ''
as $$
declare p public.positions; v_price numeric; v_profit numeric; v_margin numeric;
begin
  select * into p from public.positions where ticket = p_ticket and closed_at is null for update;
  select case p.side when 1 then bid else ask end into v_price from public.symbols where symbol = p.symbol;
  v_profit := public.profit_now(p, p_lots);
  if p_lots < p.lots then
    v_margin := round(p.margin * p_lots / p.lots, 2);
    insert into public.positions (account, phase, symbol, side, lots, margin, open_price, opened_at, sl, tp, close_price, closed_at, profit, why)
    values (p.account, p.phase, p.symbol, p.side, p_lots, v_margin, p.open_price, p.opened_at, p.sl, p.tp, v_price, now(), v_profit, p_why);
    update public.positions set lots = lots - p_lots, margin = margin - v_margin where ticket = p.ticket;
  else
    update public.positions set close_price = v_price, closed_at = now(), profit = v_profit, why = p_why where ticket = p.ticket;
  end if;
  update public.accounts set balance = balance + v_profit where id = p.account;
  return v_profit;
end $$;

-- Opens at the current price: buys at the ask, sells at the bid. Returns why not, or null when done.
create function public.open_position(a public.accounts, s public.symbols, p_side int, p_lots numeric, p_sl numeric, p_tp numeric) returns text
language plpgsql set search_path = ''
as $$
declare v_margin numeric := public.margin_for(s, p_lots, (a.rules ->> 'leverage')::numeric); v_free numeric;
begin
  select a.balance + coalesce(sum(public.profit_now(p, p.lots) - p.margin), 0) into v_free from public.positions p where p.account = a.id and p.closed_at is null;
  if v_margin > v_free then return format('Not enough free margin. This trade needs $%s and you have $%s.', v_margin, greatest(v_free, 0)); end if;
  insert into public.positions (account, phase, symbol, side, lots, margin, open_price, sl, tp)
  values (a.id, a.phase, s.symbol, p_side, p_lots, v_margin, case p_side when 1 then s.ask else s.bid end, p_sl, p_tp);
  update public.accounts set traded_days = traded_days + 1, traded_on = public.today() where id = a.id and traded_on is distinct from public.today();
  return null;
end $$;

-- Closes everything and stops the account for good.
create function public.stop_account(p_account uuid, p_status text, p_reason text) returns void language plpgsql set search_path = ''
as $$
declare a public.accounts;
begin
  perform public.close_position(ticket, lots, case p_status when 'failed' then 'Account failed' else 'Account ended' end) from public.positions where account = p_account and closed_at is null;
  update public.orders set status = 'cancelled', reason = 'Account stopped' where account = p_account and status = 'waiting';
  update public.accounts set status = p_status, reason = p_reason, equity = balance where id = p_account returning * into a;
  insert into public.events (account, trader, what) values (a.id, a.trader, format('%s: %s', initcap(p_status), p_reason));
end $$;

-- Applies the firm's rules to an account at the current prices.
create function public.check_account(p_account uuid) returns void language plpgsql set search_path = ''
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
    if a.phase >= jsonb_array_length(a.rules -> 'targets') and not (select identity_ok from public.traders where id = a.trader) then
      update public.accounts set status = 'passed' where id = a.id;
    else
      perform public.begin_step(a.id);
    end if;
  elsif not a.funded and now() > a.started_at + make_interval(days => (a.rules ->> 'limit_days')::int) then
    perform public.stop_account(a.id, 'failed', 'Time ran out');
  end if;
end $$;

create function public.order_hit(o public.orders, s public.symbols) returns boolean language sql immutable set search_path = ''
as $$ select case when o.side = 1 then case o.kind when 'limit' then s.ask <= o.price else s.ask >= o.price end
  else case o.kind when 'limit' then s.bid >= o.price else s.bid <= o.price end end $$;

-- One account, one price change: stops and targets, then the rules, then waiting orders.
create function public.run_account(p_account uuid) returns void language plpgsql set search_path = ''
as $$
declare a public.accounts := public.lock_account(p_account); o record; v_error text;
begin
  if a.status <> 'active' then return; end if;
  perform public.close_position(p.ticket, p.lots, case when (case p.side when 1 then s.bid else s.ask end - p.sl) * p.side <= 0 then 'Stop loss' else 'Take profit' end)
  from public.positions p join public.symbols s using (symbol)
  where p.account = a.id and p.closed_at is null
    and ((case p.side when 1 then s.bid else s.ask end - p.sl) * p.side <= 0 or (case p.side when 1 then s.bid else s.ask end - p.tp) * p.side >= 0);
  perform public.check_account(a.id);
  for o in select w.ticket, w.side, w.lots, w.sl, w.tp, s as sym from public.orders w join public.symbols s using (symbol)
    where w.account = a.id and w.status = 'waiting' and public.order_hit(w, s) order by w.ticket
  loop
    select * into a from public.accounts where id = p_account;
    exit when a.status <> 'active';
    v_error := public.open_position(a, o.sym, o.side, o.lots, o.sl, o.tp);
    update public.orders set status = case when v_error is null then 'filled' else 'rejected' end, reason = v_error where ticket = o.ticket and status = 'waiting';
  end loop;
end $$;

-- One query prices every open trade and finds the accounts where something happens; only those are locked and run.
create function public.run_engine() returns void language plpgsql set search_path = ''
as $$
declare v_ids uuid[]; v_id uuid;
begin
  begin
    -- The same sum as profit_now, for all trades at once. run_account checks again before it acts.
    with q as materialized (select symbol, bid, ask, 100000 * public.usd_rate(quote) as value from public.symbols),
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

-- ---------- prices ----------

create function public.gauss() returns float8 language sql volatile set search_path = ''
as $$ select sqrt(-2 * ln(1 - random())) * cos(2 * pi() * random()) $$;

-- Made-up prices: small random steps, a rare jump, and a slow pull back to the anchor.
create function public.move_demo_prices() returns void language sql set search_path = ''
as $$
  update public.symbols set mid = mid * exp(volatility * public.gauss() * case when random() < 0.004 then 5 else 1 end + 0.000001 * ln(anchor / mid)) where volatility > 0;
  update public.symbols set mid = (select mid from public.symbols where symbol = 'EURUSD') / (select mid from public.symbols where symbol = 'GBPUSD') where symbol = 'EURGBP';
  update public.symbols set bid = round(mid::numeric - spread / 2, digits), ask = round(mid::numeric - spread / 2, digits) + spread, at = clock_timestamp();
$$;

create function public.save_candles() returns void language sql set search_path = ''
as $$
  insert into public.candles as k (symbol, tf, at, o, h, l, c)
  select symbol, tf, date_trunc(unit, at), bid, bid, bid, bid from public.symbols, (values (1, 'minute'), (60, 'hour')) t (tf, unit)
  on conflict (symbol, tf, at) do update set h = greatest(k.h, excluded.h), l = least(k.l, excluded.l), c = excluded.c;
$$;

-- Runs once a second.
create function public.tick() returns void language plpgsql set search_path = ''
as $$ begin
  if not pg_try_advisory_xact_lock(715001) then return; end if;
  if (select demo_prices from public.settings) then perform public.move_demo_prices(); end if;
  perform public.save_candles();
  perform public.run_engine();
end $$;

create function public.clean_up() returns void language plpgsql set search_path = ''
as $$ begin
  delete from public.candles where tf = 1 and at < now() - interval '14 days';
  if to_regclass('cron.job_run_details') is not null then execute 'delete from cron.job_run_details where end_time < now() - interval ''1 hour'''; end if;
end $$;

-- ---------- what a trader can do ----------

create function public.live_symbol(p_symbol text) returns public.symbols language plpgsql stable set search_path = ''
as $$
declare s public.symbols;
begin
  select * into s from public.symbols where symbol = p_symbol;
  if s.symbol is null then raise exception 'Choose a currency pair.'; end if;
  if s.at < clock_timestamp() - interval '10 seconds' then raise exception 'There is no live price right now. Nothing was changed.'; end if;
  return s;
end $$;

create function public.check_lots(p_lots numeric) returns void language plpgsql immutable set search_path = ''
as $$ begin
  if p_lots is null or p_lots not between 0.01 and 100 or p_lots <> round(p_lots, 2) then raise exception 'Lots must be from 0.01 to 100, in steps of 0.01.'; end if;
end $$;

-- p_price is what the trade would close at now, or the entry price of a waiting order.
create function public.check_stops(p_side int, p_price numeric, p_sl numeric, p_tp numeric) returns void language plpgsql immutable set search_path = ''
as $$ begin
  if not (coalesce(p_sl, 1) > 0 and coalesce(p_sl, 1) < 1000000 and coalesce(p_tp, 1) > 0 and coalesce(p_tp, 1) < 1000000) then raise exception 'Enter a valid stop loss and take profit.'; end if;
  if (p_price - p_sl) * p_side <= 0 then raise exception 'The stop loss of a % must be % %.', case p_side when 1 then 'buy' else 'sell' end, case p_side when 1 then 'below' else 'above' end, p_price; end if;
  if (p_tp - p_price) * p_side <= 0 then raise exception 'The take profit of a % must be % %.', case p_side when 1 then 'buy' else 'sell' end, case p_side when 1 then 'above' else 'below' end, p_price; end if;
end $$;

create function public.check_room(p_account uuid) returns void language plpgsql stable set search_path = ''
as $$ begin
  if (select count(*) from public.positions where account = p_account and closed_at is null) + (select count(*) from public.orders where account = p_account and status = 'waiting') >= 100 then
    raise exception 'You can have at most 100 open trades and waiting orders.';
  end if;
end $$;

create function public.open_trade(p_account uuid, p_symbol text, p_side int, p_lots numeric, p_sl numeric default null, p_tp numeric default null) returns text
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
  return format('%s %s %s/%s at %s', case p_side when 1 then 'Bought' else 'Sold' end, p_lots, s.base, s.quote, case p_side when 1 then s.ask else s.bid end);
end $$;

create function public.own_position(p_ticket bigint) returns public.positions language plpgsql set search_path = ''
as $$
declare p public.positions; v_account uuid;
begin
  select account into v_account from public.positions where ticket = p_ticket;
  perform public.own_account(v_account);
  select * into p from public.positions where ticket = p_ticket and closed_at is null;
  if p.ticket is null then raise exception 'This trade is already closed.'; end if;
  return p;
end $$;

create function public.close_trade(p_ticket bigint, p_lots numeric default null) returns text
language plpgsql security definer set search_path = ''
as $$
declare p public.positions := public.own_position(p_ticket); s public.symbols := public.live_symbol(p.symbol); v_profit numeric;
begin
  p_lots := coalesce(p_lots, p.lots);
  perform public.check_lots(p_lots);
  if p_lots > p.lots then raise exception 'This trade has only % lots.', p.lots; end if;
  v_profit := public.close_position(p.ticket, p_lots, 'You');
  perform public.check_account(p.account);
  return format('Closed %s %s/%s: %s$%s', p_lots, s.base, s.quote, case when v_profit < 0 then '-' else '+' end, abs(v_profit));
end $$;

create function public.set_stops(p_ticket bigint, p_sl numeric, p_tp numeric) returns text
language plpgsql security definer set search_path = ''
as $$
declare p public.positions := public.own_position(p_ticket); s public.symbols := public.live_symbol(p.symbol);
begin
  p_sl := round(p_sl, s.digits); p_tp := round(p_tp, s.digits);
  perform public.check_stops(p.side, case p.side when 1 then s.bid else s.ask end, p_sl, p_tp);
  update public.positions set sl = p_sl, tp = p_tp where ticket = p.ticket;
  return 'Stop loss and take profit saved';
end $$;

create function public.place_order(p_account uuid, p_symbol text, p_side int, p_kind text, p_lots numeric, p_price numeric, p_sl numeric default null, p_tp numeric default null) returns text
language plpgsql security definer set search_path = ''
as $$
declare a public.accounts := public.own_account(p_account); s public.symbols := public.live_symbol(p_symbol); o public.orders;
begin
  if p_side is null or p_side not in (1, -1) or p_kind is null or p_kind not in ('limit', 'stop') then raise exception 'Choose buy or sell, and limit or stop.'; end if;
  perform public.check_lots(p_lots);
  perform public.check_room(a.id);
  p_price := round(p_price, s.digits); p_sl := round(p_sl, s.digits); p_tp := round(p_tp, s.digits);
  if p_price is null or not (p_price > 0 and p_price < 1000000) then raise exception 'Enter the price of the order.'; end if;
  insert into public.orders (account, symbol, side, kind, lots, price, sl, tp) values (a.id, s.symbol, p_side, p_kind, p_lots, p_price, p_sl, p_tp) returning * into o;
  if public.order_hit(o, s) then
    raise exception 'A % % must be % the current price of %.', case p_side when 1 then 'buy' else 'sell' end, p_kind,
      case when (p_side = 1) = (p_kind = 'limit') then 'below' else 'above' end, case p_side when 1 then s.ask else s.bid end;
  end if;
  perform public.check_stops(p_side, p_price, p_sl, p_tp);
  return format('%s %s order placed at %s', case p_side when 1 then 'Buy' else 'Sell' end, p_kind, p_price);
end $$;

create function public.cancel_order(p_ticket bigint) returns text
language plpgsql security definer set search_path = ''
as $$ begin
  perform public.own_account((select account from public.orders where ticket = p_ticket));
  update public.orders set status = 'cancelled', reason = 'You' where ticket = p_ticket and status = 'waiting';
  if not found then raise exception 'This order is no longer waiting.'; end if;
  return 'Order cancelled';
end $$;

-- ---------- what the trading screen reads ----------

-- Candles as [time, open, high, low, close], oldest first, ending before p_before.
create function public.bars(p_symbol text, p_minutes int, p_before timestamptz default null, p_limit int default 500) returns json
language plpgsql stable security definer set search_path = ''
as $$
declare v_tf int := case when p_minutes < 60 then 1 else 60 end; v_step interval := make_interval(mins => p_minutes); v_from timestamptz; v json;
begin
  if p_minutes is null or p_minutes not in (1, 5, 15, 60, 240, 1440) then raise exception 'Unknown chart period.'; end if;
  select at into v_from from public.candles where symbol = p_symbol and tf = v_tf and at < coalesce(p_before, 'infinity')
    order by at desc offset least(greatest(p_limit, 1), 1000) * p_minutes / v_tf - 1 limit 1;
  select coalesce(json_agg(json_build_array(extract(epoch from t)::bigint * 1000, o, h, l, c) order by t), '[]') into v from (
    select date_bin(v_step, at, '2000-01-01Z') t, (array_agg(k.o order by at))[1] o, max(k.h) h, min(k.l) l, (array_agg(k.c order by at desc))[1] c
    from public.candles k where symbol = p_symbol and tf = v_tf and at < coalesce(p_before, 'infinity')
      and at >= coalesce(date_bin(v_step, v_from, '2000-01-01Z'), '-infinity') group by 1) b;
  return v;
end $$;

-- Everything that changes each second, in one answer.
create function public.trading_state(p_account uuid, p_symbol text, p_minutes int) returns json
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
    'live', (select max(at) > clock_timestamp() - interval '10 seconds' from public.symbols),
    -- margin: dollars to open one lot. value: dollars that one lot gains per 1.0 of price.
    'symbols', (select json_agg(json_build_object('symbol', s.symbol, 'digits', s.digits, 'bid', s.bid, 'ask', s.ask,
      'margin', public.margin_for(s, 1, v_leverage), 'value', round(100000 * public.usd_rate(s.quote), 4)) order by s.sort) from public.symbols s),
    'positions', (select coalesce(json_agg(json_build_object('ticket', p.ticket, 'symbol', p.symbol, 'side', p.side, 'lots', p.lots, 'open_price', p.open_price, 'opened_at', p.opened_at,
      'sl', p.sl, 'tp', p.tp, 'profit', public.profit_now(p, p.lots)) order by p.ticket desc), '[]') from public.positions p where p.account = a.id and p.closed_at is null),
    'orders', (select coalesce(json_agg(json_build_object('ticket', o.ticket, 'symbol', o.symbol, 'side', o.side, 'kind', o.kind, 'lots', o.lots, 'price', o.price, 'sl', o.sl, 'tp', o.tp) order by o.ticket desc), '[]')
      from public.orders o where o.account = a.id and o.status = 'waiting'),
    'closed', (select count(*) from public.positions where account = a.id and closed_at is not null),
    'bars', public.bars(p_symbol, p_minutes, null, 2));
end $$;

-- ---------- access ----------

alter table public.symbols enable row level security;
alter table public.candles enable row level security;
alter table public.positions enable row level security;
alter table public.orders enable row level security;
create policy read on public.positions for select to authenticated
  using (exists (select 1 from public.accounts a where a.id = account and a.trader = (select auth.uid())) or (select public.is_firm_staff()));
revoke all on public.symbols, public.candles, public.positions, public.orders from anon, authenticated;
grant select on public.positions to authenticated;

revoke execute on function public.usd_rate(text), public.profit_now(public.positions, numeric), public.margin_for(public.symbols, numeric, numeric),
  public.lock_account(uuid), public.own_account(uuid), public.close_position(bigint, numeric, text), public.open_position(public.accounts, public.symbols, int, numeric, numeric, numeric),
  public.stop_account(uuid, text, text), public.check_account(uuid), public.order_hit(public.orders, public.symbols), public.run_account(uuid), public.run_engine(),
  public.gauss(), public.move_demo_prices(), public.save_candles(), public.tick(), public.clean_up(), public.live_symbol(text), public.check_lots(numeric),
  public.check_stops(int, numeric, numeric, numeric), public.check_room(uuid), public.own_position(bigint),
  public.open_trade(uuid, text, int, numeric, numeric, numeric), public.close_trade(bigint, numeric), public.set_stops(bigint, numeric, numeric),
  public.place_order(uuid, text, int, text, numeric, numeric, numeric, numeric), public.cancel_order(bigint),
  public.bars(text, int, timestamptz, int), public.trading_state(uuid, text, int)
from public, anon, authenticated;
grant execute on function public.open_trade(uuid, text, int, numeric, numeric, numeric), public.close_trade(bigint, numeric), public.set_stops(bigint, numeric, numeric),
  public.place_order(uuid, text, int, text, numeric, numeric, numeric, numeric), public.cancel_order(bigint),
  public.bars(text, int, timestamptz, int), public.trading_state(uuid, text, int)
to authenticated;

-- ---------- demo chart history: one-minute candles for 3 days, hourly for a year, both ending at the current price ----------

insert into public.candles
select symbol, 1, at, round((c * exp(-g))::numeric, digits), round((greatest(c, c * exp(-g)) * exp(abs(public.gauss()) * v / 2))::numeric, digits),
  round((least(c, c * exp(-g)) * exp(-abs(public.gauss()) * v / 2))::numeric, digits), round(c::numeric, digits)
from (select symbol, digits, at, g, v, bid * exp(-coalesce(sum(g) over (partition by symbol order by at desc rows between unbounded preceding and 1 preceding), 0)) c
  from (select symbol, digits, bid, ts at, volatility * sqrt(60) v, volatility * sqrt(60) * public.gauss() g from public.symbols,
    generate_series(date_trunc('hour', now()) - interval '3 days', date_trunc('minute', now()) - interval '1 minute', interval '1 minute') ts where volatility > 0) x) y;

insert into public.candles
select symbol, 60, date_trunc('hour', at), (array_agg(o order by at))[1], max(h), min(l), (array_agg(c order by at desc))[1] from public.candles group by 1, 3;

insert into public.candles
select symbol, 60, at, round((c * exp(-g))::numeric, digits), round((greatest(c, c * exp(-g)) * exp(abs(public.gauss()) * v / 2))::numeric, digits),
  round((least(c, c * exp(-g)) * exp(-abs(public.gauss()) * v / 2))::numeric, digits), round(c::numeric, digits)
from (select symbol, digits, at, g, v, first_open * exp(-coalesce(sum(g) over (partition by symbol order by at desc rows between unbounded preceding and 1 preceding), 0)) c
  from (select s.symbol, digits, ts at, volatility * 60 v, volatility * 60 * public.gauss() g, k.o first_open
    from public.symbols s join public.candles k on k.symbol = s.symbol and k.tf = 1 and k.at = date_trunc('hour', now()) - interval '3 days',
    generate_series(date_trunc('hour', now()) - interval '365 days', date_trunc('hour', now()) - interval '73 hours', interval '1 hour') ts) x) y;

insert into public.candles
select 'EURGBP', e.tf, e.at, round(e.o / g.o, 5), greatest(round(e.o / g.o, 5), round(e.c / g.c, 5)) + 0.00004 * random()::numeric * sqrt(e.tf)::numeric, least(round(e.o / g.o, 5), round(e.c / g.c, 5)) - 0.00004 * random()::numeric * sqrt(e.tf)::numeric, round(e.c / g.c, 5)
from public.candles e join public.candles g on g.symbol = 'GBPUSD' and g.tf = e.tf and g.at = e.at where e.symbol = 'EURUSD';
update public.candles set h = round(h, 5), l = round(l, 5) where symbol = 'EURGBP';

-- ---------- clock ----------

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('trade-tick', '1 seconds', 'select public.tick()');
    perform cron.schedule('trade-clean-up', '7 * * * *', 'select public.clean_up()');
  end if;
end $$;
commit;
