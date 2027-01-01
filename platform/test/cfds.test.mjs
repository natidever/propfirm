// Gold, silver, oil and indices: lot sizes, margin and currencies.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w, id;
before(async () => { w = await createWorld(); await w.db.exec("update settings set cfds = true"); id = await w.open("2-step"); });
const set = (symbol, bid, ask) => w.db.query("update symbols set bid = $2, ask = $3, at = now() where symbol = $1", [symbol, bid, ask]);
/** Opens at one price, closes at another, and gives the margin and the profit. */
const round = async (symbol, side, lots, from, to) => {
  await set(symbol, ...from);
  await w.trade1(id, side, lots, symbol);
  const { ticket, margin } = await w.lastTrade(id);
  await set(symbol, ...to);
  const said = await w.call(w.sam, "close_trade", { p_ticket: ticket });
  return [margin, (await w.trade(ticket)).profit, said];
};

test("gold: 100 ounces a lot, 1:20", async () => {
  // 0.1 lot = 10 ounces. 10 x 3500 / 20 = 1750. Up $10 less the spread, x 10.
  assert.deepEqual(await round("XAUUSD", 1, 0.1, [3499.9, 3500.1], [3510.1, 3510.3]), [1750, 100, "Closed 0.1 Gold: +$100.00"]);
});
test("oil: 1,000 barrels a lot, 1:10, selling", async () => {
  assert.deepEqual((await round("USOIL", -1, 1, [80, 80.02], [80.48, 80.5])).slice(0, 2), [8001, -500]);
});
test("indices: a dollar a point in the US, pounds and yen turned into dollars", async () => {
  assert.deepEqual((await round("US30", 1, 1, [49999, 50001], [50101, 50103])).slice(0, 2), [5000, 100]);
  const gbp = (await w.one("select usd_rate('GBP')::float8 v")).v, jpy = (await w.one("select usd_rate('JPY')::float8 v")).v;
  const uk = await round("UK100", 1, 1, [10000, 10000], [10100, 10101]);
  assert.deepEqual(uk.slice(0, 2), [+(1000 * gbp).toFixed(2), +(100 * gbp).toFixed(2)]);
  const jp = await round("JP225", 1, 1, [60000, 60000], [60100, 60101]);
  assert.deepEqual(jp.slice(0, 2), [+(600000 * jpy).toFixed(2), +(10000 * jpy).toFixed(2)]);
});
test("the one-second engine counts the same profit and fails the account at its limit", async () => {
  await set("XAUUSD", 3500, 3500);
  await w.trade1(id, 1, 1, "XAUUSD");
  await set("XAUUSD", 3490, 3490.2); await w.engine();
  const a = await w.account(id);
  assert.equal(a.equity, a.balance - 1000);
  await set("XAUUSD", 3465, 3465.2); await w.engine();
  assert.equal((await w.account(id)).status, "failed");
});
test("a closed market is refused while forex trades, and a switched-off one is hidden", async () => {
  id = await w.open("2-step");
  await w.db.exec("update symbols set at = now() - interval '1 minute' where symbol = 'US500'");
  await assert.rejects(w.trade1(id, 1, 0.1, "US500"), /no live price/);
  await w.trade1(id);
  const symbols = async () => (await w.as(w.sam, "select trading_state($1, 'EURUSD', 1) v", [id]))[0].v.symbols;
  assert.deepEqual((await symbols()).filter((q) => q.symbol === "US500").map((q) => [q.kind, q.live]), [["index", false]]);
  await w.db.exec("update settings set cfds = false");
  assert.ok((await symbols()).every((q) => q.kind === "forex"));
  await set("XAUUSD", 3500, 3500);
  await assert.rejects(w.trade1(id, 1, 0.1, "XAUUSD"), /not offered/);
});
test("news about the dollar counts for gold, and about the yen for Japan 225", async () => {
  assert.deepEqual((await w.as(w.sam, "select news_currencies('XAUUSD') a, news_currencies('JP225') b"))[0], { a: ["XAU", "USD"], b: ["JP225", "JPY"] });
});
