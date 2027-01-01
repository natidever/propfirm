// The figures on the account and stats pages.
import assert from "node:assert/strict";
import { test } from "node:test";
import { floors, results } from "../lib/results.ts";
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
