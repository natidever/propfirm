// The figures on the account and stats pages.
import assert from "node:assert/strict";
import { test } from "node:test";
import { analysis, floors, pick, results } from "../lib/results.ts";
import { createWorld } from "./world.mjs";

test("limits shown match the limits the database enforces", async () => {
  const w = await createWorld();
  const check = async (id) => { const a = await w.account(id); a.day = new Date(a.day).toISOString().slice(0, 10); const f = floors(a); assert.equal(Math.max(f.daily, f.overall), a.fail_at); return f; };
  const id = await w.open("2-step");
  assert.deepEqual(await check(id), { start: 100000, daily: 97000, overall: 92000 });
  await w.earn(id, 1500);
  assert.equal((await check(id)).start, 100000); // today's profit does not move today's limit
  await w.age(id, 1);
  assert.equal((await check(id)).start, 101500);
  const plan = (await w.one("select plan from plans where trails and targets = '{}'")).plan, funded = await w.open(plan);
  await w.earn(funded, 2500);
  assert.equal((await check(funded)).overall, 94500); // rises with profit
});

test("win rate, averages and daily profit", () => {
  const t = (profit, closed_at, symbol = "EURUSD") => ({ profit, closed_at, symbol, lots: 0.1 });
  const r = results([t(100, "2027-01-04T10:00:00+00:00"), t(50, "2027-01-04T23:30:00+00:00"), t(-30, "2027-01-05T01:00:00+00:00", "GBPUSD"), t(0, "2027-01-05T02:00:00+00:00")]);
  assert.deepEqual([r.trades, r.lots, r.profit, r.winRate, r.win, r.loss, r.pair], [4, 0.4, 120, 50, 75, -30, "EURUSD"]);
  assert.deepEqual(r.days.get("2027-01-04"), { profit: 150, trades: 2 });
  assert.equal(results([]).winRate, null);
});

test("drawdown, streaks and groups", () => {
  const t = (profit, hour, minutes, more = {}) => ({ profit, symbol: "EURUSD", side: 1, lots: 1, account: "a", opened_at: `2027-01-04T${hour}:00:00+00:00`, closed_at: new Date(Date.parse(`2027-01-04T${hour}:00:00Z`) + minutes * 60000).toISOString(), ...more });
  // Newest first, as the database sends them: 100, -40, -30, 90, -10.
  const list = [t(100, "01", 5), t(-40, "02", 20), t(-30, "03", 90, { side: -1 }), t(90, "09", 300, { symbol: "GBPUSD" }), t(-10, "16", 20)].reverse(), r = analysis(list);
  assert.deepEqual(r.curve.map((p) => p.total), [100, 60, 30, 120, 110]);
  assert.deepEqual([r.drop, r.wins, r.losses, r.best, r.worst, r.each], [70, 1, 2, 100, -40, 22]);
  assert.equal(r.factor, 190 / 80);
  assert.deepEqual(r.pairs.map((g) => [g.name, g.trades, g.winRate, g.profit]), [["GBPUSD", 1, 100, 90], ["EURUSD", 4, 25, 20]]);
  assert.deepEqual(r.sides.map((g) => [g.name, g.profit]), [["Buy", 140], ["Sell", -30]]);
  assert.deepEqual(r.weekdays.map((g) => g.name), ["Monday"]);
  assert.deepEqual(r.hours.map((g) => [g.name, g.trades]), [["00:00 to 04:00", 3], ["08:00 to 12:00", 1], ["16:00 to 20:00", 1]]);
  assert.deepEqual(r.lengths.map((g) => [g.name, g.trades]), [["Under 15 minutes", 1], ["15 minutes to 1 hour", 2], ["1 to 4 hours", 1], ["4 to 24 hours", 1]]);
  assert.equal(analysis([t(5, "01", 1)]).factor, null); // nothing lost yet
  assert.equal(analysis([t(-5, "01", 1)]).drop, 5);
});

test("choosing a period and an account", () => {
  const ago = (days) => new Date(Date.now() - days * 86400000).toISOString(), list = [{ account: "a", closed_at: ago(1) }, { account: "b", closed_at: ago(20) }, { account: "a", closed_at: ago(60) }];
  const n = (q) => pick(list, q).trades.length;
  assert.deepEqual([n({}), n({ days: "7" }), n({ days: "30" }), n({ account: "a" }), n({ account: "a", days: "30" }), n({ account: "x", days: "x" }), n({ days: ["7", "30"] })], [3, 1, 2, 2, 1, 3, 3]);
});
