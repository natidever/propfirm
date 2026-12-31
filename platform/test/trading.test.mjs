// The trade engine: fills, profit, margin, stops, orders and prices.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w;
before(async () => { w = await createWorld(); });
const close = (ticket, lots, who = w.sam) => w.call(who, "close_trade", lots ? { p_ticket: ticket, p_lots: lots } : { p_ticket: ticket });
const state = (id, symbol = "EURUSD", minutes = 1, who = w.sam) => w.call(who, "trading_state", { p_account: id, p_symbol: symbol, p_minutes: minutes });
const order = (id, side, kind, price, more = {}) => w.call(w.sam, "place_order", { p_account: id, p_symbol: "EURUSD", p_side: side, p_kind: kind, p_lots: 1, p_price: price, ...more });

test("buy opens at the ask and closes at the bid: +$200 on 20 pips", async () => {
  const id = await w.open("2-step");
  assert.equal(await w.trade1(id), "Bought 1 EUR/USD at 1.10010");
  const t = await w.lastTrade(id);
  assert.equal(t.open_price, 1.1001);
  let s = await state(id);
  assert.deepEqual([s.positions[0].profit, s.account.equity, s.account.balance], [-10, 99990, 100000]); // the spread
  await w.move("EURUSD", 1.1021);
  assert.equal(await close(t.ticket), "Closed 1 EUR/USD: +$200.00");
  assert.equal((await w.account(id)).balance, 100200);
});

test("sell opens at the bid and closes at the ask; yen profit is converted to dollars", async () => {
  const id = await w.open("2-step");
  await w.trade1(id, -1, 0.5, "USDJPY");
  const t = await w.lastTrade(id);
  assert.equal(t.open_price, 150);
  await w.move("USDJPY", 150.288); // ask 150.300: -0.3 x 50,000 = -15,000 yen at 150.294
  await close(t.ticket);
  assert.equal((await w.trade(t.ticket)).profit, -99.8);
});

test("a pair without dollars converts through the pound", async () => {
  const id = await w.open("2-step");
  await w.trade1(id, 1, 1, "EURGBP"); // at 0.85912
  await w.move("EURGBP", 0.86012); // +100 pounds at 1.28007
  assert.equal((await state(id)).positions[0].profit, 128.01);
});

test("margin: 1 lot of EUR/USD needs about $1,100 at 1:100, and too much is refused", async () => {
  const id = await w.open("2-step", 10000);
  await w.trade1(id, 1, 1);
  const s = await state(id);
  assert.equal(s.account.margin, 1100.05);
  assert.deepEqual([s.symbols[0].margin, s.symbols[0].value], [1100.05, 100000]);
  await assert.rejects(w.trade1(id, 1, 10), /Not enough free margin. This trade needs \$11000.50 and you have \$8889.95/);
});

test("partial close keeps the rest open", async () => {
  const id = await w.open("2-step");
  await w.trade1(id, 1, 1);
  const { ticket } = await w.lastTrade(id);
  await w.move("EURUSD", 1.1011);
  await close(ticket, 0.3);
  const rest = await w.trade(ticket);
  assert.deepEqual([rest.lots, rest.closed_at, rest.margin], [0.7, null, 770.03]);
  assert.equal((await w.account(id)).balance, 100030);
  await assert.rejects(close(ticket, 0.8), /only 0.7/);
  await close(ticket);
  assert.equal((await w.account(id)).balance, 100100);
  await assert.rejects(close(ticket), /already closed/);
});

test("stop loss and take profit fire on the closing price, and a jump fills past the level", async () => {
  const id = await w.open("2-step");
  await w.trade1(id, 1, 1, "EURUSD", { p_sl: 1.095, p_tp: 1.105 });
  let { ticket } = await w.lastTrade(id);
  await w.move("EURUSD", 1.09501);
  assert.equal((await w.trade(ticket)).closed_at, null);
  await w.move("EURUSD", 1.094);
  let t = await w.trade(ticket);
  assert.deepEqual([t.why, t.close_price, t.profit], ["Stop loss", 1.094, -610]);

  await w.trade1(id, -1, 1, "EURUSD", { p_sl: 1.1, p_tp: 1.09 });
  ({ ticket } = await w.lastTrade(id));
  await w.move("EURUSD", 1.08995); // ask 1.09005
  assert.equal((await w.trade(ticket)).closed_at, null);
  await w.move("EURUSD", 1.0899); // ask 1.09000
  t = await w.trade(ticket);
  assert.deepEqual([t.why, t.close_price, t.profit], ["Take profit", 1.09, 400]);
});

test("a stop loss that saves the account is used before the loss limit is checked", async () => {
  const id = await w.open("2-step");
  await w.trade1(id, 1, 1, "EURUSD", { p_sl: 1.0702 });
  await w.move("EURUSD", 1.0702);
  assert.deepEqual([(await w.account(id)).status, (await w.account(id)).balance], ["active", 97010]);
});

test("stops on the wrong side are refused, and can be changed or removed", async () => {
  const id = await w.open("2-step");
  await assert.rejects(w.trade1(id, 1, 1, "EURUSD", { p_sl: 1.1 }), /stop loss of a buy must be below 1.10000/);
  await assert.rejects(w.trade1(id, -1, 1, "EURUSD", { p_tp: 1.2 }), /take profit of a sell must be below/);
  await assert.rejects(w.trade1(id, 1, 1, "EURUSD", { p_sl: "NaN" }), /valid/);
  await w.trade1(id);
  const { ticket } = await w.lastTrade(id);
  await w.call(w.sam, "set_stops", { p_ticket: ticket, p_sl: 1.09, p_tp: 1.2 });
  assert.equal((await w.trade(ticket)).sl, 1.09);
  await w.call(w.sam, "set_stops", { p_ticket: ticket, p_sl: null, p_tp: null });
  assert.equal((await w.trade(ticket)).sl, null);
});

test("waiting orders: right side, fill at the price then, stops carried over", async () => {
  const id = await w.open("2-step");
  await assert.rejects(order(id, 1, "limit", 1.12), /buy limit must be below the current price of 1.10010/);
  await assert.rejects(order(id, -1, "stop", 1.12), /sell stop must be below/);
  await order(id, 1, "limit", 1.099, { p_sl: 1.09 });
  await w.move("EURUSD", 1.09895); // ask 1.09905
  assert.equal((await w.order(id)).status, "waiting");
  await w.move("EURUSD", 1.0985);
  assert.equal((await w.order(id)).status, "filled");
  let t = await w.lastTrade(id);
  assert.deepEqual([t.open_price, t.sl, t.side], [1.0986, 1.09, 1]);
  await order(id, -1, "stop", 1.097);
  await w.move("EURUSD", 1.096);
  t = await w.lastTrade(id);
  assert.deepEqual([t.open_price, t.side], [1.096, -1]);
});

test("a waiting order can be cancelled, and is refused if margin ran out", async () => {
  const id = await w.open("2-step", 10000);
  await order(id, 1, "limit", 1.09);
  await w.call(w.sam, "cancel_order", { p_ticket: (await w.order(id)).ticket });
  await w.move("EURUSD", 1.08);
  assert.equal(await w.lastTrade(id), undefined);
  await w.reset();
  await order(id, 1, "stop", 1.1003, { p_lots: 5 });
  await w.trade1(id, -1, 5);
  await w.move("EURUSD", 1.1003);
  assert.equal((await w.order(id)).status, "rejected");
  assert.match((await w.order(id)).reason, /free margin/);
});

test("nobody can trade, read or close on someone else's account", async () => {
  const id = await w.open("2-step");
  await w.trade1(id);
  const { ticket } = await w.lastTrade(id);
  await assert.rejects(close(ticket, null, w.eve), /not found/);
  await assert.rejects(state(id, "EURUSD", 1, w.eve), /not found/);
  await assert.rejects(w.call(w.eve, "open_trade", { p_account: id, p_symbol: "EURUSD", p_side: 1, p_lots: 1 }), /not found/);
  assert.equal((await w.as(w.eve, "select * from positions")).length, 0);
  assert.ok((await state(id, "EURUSD", 1, w.staff)).positions.length);
  for (const sql of ["update symbols set bid = 9", "update positions set profit = 9999", "select tick()", "select close_position(1, 1, 'x')", "select * from orders"])
    await assert.rejects(w.as(w.sam, sql), /permission denied/);
  await assert.rejects(w.as(null, "select open_trade(null, 'EURUSD', 1, 1)"), /permission denied/);
});

test("bad sizes, unknown pairs and old prices are refused", async () => {
  const id = await w.open("2-step");
  for (const lots of [0, -1, 0.001, 1.005, 101, "NaN", null]) await assert.rejects(w.trade1(id, 1, lots), /Lots must be/);
  await assert.rejects(w.trade1(id, 1, 1, "US30"), /Choose a currency pair/);
  await assert.rejects(w.trade1(id, 2), /buy or sell/);
  await w.db.exec("update symbols set at = now() - interval '11 seconds'");
  await assert.rejects(w.trade1(id), /no live price/);
  assert.equal((await state(id)).live, false);
});

test("the balance always equals the starting size plus every closed profit", async () => {
  const id = await w.open("2-step");
  for (let i = 0; i < 25; i++) {
    await w.trade1(id, i % 2 ? 1 : -1, (10 + (i % 7)) / 100, ["EURUSD", "USDJPY", "EURGBP"][i % 3]);
    await w.db.exec("select move_demo_prices(); select run_engine()");
    if (i % 3) { const t = await w.lastTrade(id); await close(t.ticket, i % 2 ? 0.05 : undefined); }
  }
  const r = await w.one("select a.balance, a.size + sum(p.profit) as sum from accounts a join positions p on p.account = a.id and p.closed_at is not null where a.id = $1 group by a.id", [id]);
  assert.equal(Number(r.balance), Number(r.sum));
});

test("candles: history joins up, longer periods add up, ticks update the last one", async () => {
  const bars = (minutes, before = null, limit = 300) => w.call(w.sam, "bars", { p_symbol: "EURUSD", p_minutes: minutes, p_before: before, p_limit: limit });
  await w.db.exec("select tick()");
  for (const m of [1, 5, 15, 60, 240, 1440]) {
    const b = await bars(m);
    assert.ok(b.length >= 288, `${m}: ${b.length}`);
    for (const [i, [t, o, h, l, c]] of b.entries()) {
      assert.ok(l <= Math.min(o, c) && h >= Math.max(o, c), "high and low hold the body");
      if (i && i < b.length - 1) assert.equal(t - b[i - 1][0], m * 60000); // the last one is from now, and a slow test run leaves a gap before it
    }
  }
  const five = (await bars(5)).at(-3), ones = (await bars(1)).filter(([t]) => t >= five[0] && t < five[0] + 300000);
  assert.deepEqual(five.slice(1), [ones[0][1], Math.max(...ones.map((b) => b[2])), Math.min(...ones.map((b) => b[3])), ones.at(-1)[4]]);
  const page = await bars(1), older = await bars(1, new Date(page[0][0]).toISOString());
  assert.equal(older.at(-1)[0], page[0][0] - 60000);
  assert.deepEqual(await bars(1, "2000-01-01"), []);
  const { bid } = await w.one("select bid::float8 from symbols where symbol = 'EURUSD'");
  assert.equal((await bars(1)).at(-1)[4], bid);
});

test("demo prices stay realistic and agree with each other", async () => {
  await w.reset();
  await w.db.exec("do $$ begin for i in 1..3600 loop perform public.move_demo_prices(); end loop; end $$");
  const s = Object.fromEntries((await w.db.query("select symbol, bid::float8, ask::float8, spread::float8, digits from symbols")).rows.map((r) => [r.symbol, r]));
  assert.ok(Math.abs(s.EURUSD.bid / 1.1 - 1) < 0.01, "less than 1% in an hour");
  assert.ok(Math.abs(s.EURGBP.bid - s.EURUSD.bid / s.GBPUSD.bid) < 0.0002, "no free money between pairs");
  for (const r of Object.values(s)) assert.ok(Math.abs(r.ask - r.bid - r.spread) < 1e-9);
});

test("one broken account does not stop the others", async () => {
  const bad = await w.open("2-step"), good = await w.open("2-step");
  for (const id of [bad, good]) await w.trade1(id, 1, 1, "EURUSD", { p_sl: 1.09 });
  await w.db.query("update accounts set rules = rules || '{\"daily\": \"broken\"}' where id = $1", [bad]);
  await w.move("EURUSD", 1.08);
  assert.equal((await w.lastTrade(good)).why, "Stop loss");
});

test("live prices: good quotes are used, bad ones ignored, and a dead feed pauses trading", async () => {
  // Stands in for the database's web request.
  await w.db.exec(`create schema extensions; create table extensions.answer (body text);
    create function extensions.http_set_curlopt(text, text) returns boolean language plpgsql as $$ begin
      if $1 <> 'CURLOPT_TIMEOUT_MS' then raise exception 'curl option % is not available', $1; end if; return true; end $$;
    create function extensions.http_get(text) returns table (status int, content text) language plpgsql as $$ begin
      if (select body from extensions.answer) is null then raise exception 'timeout'; end if;
      return query select 200, body from extensions.answer; end $$;
    insert into extensions.answer values (null)`);
  const feed = (quotes) => w.db.query("update extensions.answer set body = $1", [quotes && JSON.stringify({ error: [], result: Object.fromEntries(Object.entries(quotes).map(([k, [b, a]]) => [k, { b: [String(b), "1", "1"], a: [String(a), "1", "1"] }])) })]);
  const bid = async (s) => Number((await w.one("select bid from symbols where symbol = $1", [s])).bid);
  const id = await w.open("2-step");
  await w.trade1(id);
  await w.db.exec("update settings set demo_prices = false");
  try {
    await feed({ ZEURZUSD: [1.10199, 1.10201], ZGBPZUSD: [1.25, 1.3], USDCHF: [0.95, 0.95001] });
    await w.db.exec("select tick()");
    assert.equal(await bid("EURUSD"), 1.10195); // our 1.0 pip spread around 1.10200
    assert.equal(await bid("GBPUSD"), 1.28); // gap far too wide
    assert.ok(await bid("USDCHF") < 0.9); // 8% jump
    let s = await state(id);
    assert.equal(s.positions[0].profit, 185);
    assert.deepEqual([s.live, s.symbols.some((q) => q.symbol === "USDJPY")], [true, false]);
    await feed(null);
    await w.db.exec("update symbols set at = now() - interval '11 seconds'; select tick()");
    s = await state(id);
    assert.deepEqual([s.live, await bid("EURUSD")], [false, 1.10195]);
    await assert.rejects(w.trade1(id), /no live price/);
  } finally {
    await w.db.exec("update settings set demo_prices = true");
  }
});
