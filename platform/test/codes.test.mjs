// Discount codes and the leaderboard.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w;
before(async () => { w = await createWorld(); });
const make = (code, percent, more = {}) => w.call(w.staff, "staff_code", { p_code: code, p_percent: percent, ...more });
const buy = (who, code, more = {}) => w.call(who, "buy", { p_plan: "2-step", p_size: 50000, p_tx: w.tx(), p_code: code, ...more });
const last = () => w.one("select * from accounts order by created_at desc limit 1");

test("a code lowers the price, in any letter case", async () => {
  await make("new20", 20);
  assert.equal(Number(await w.call(w.sam, "check_code", { p_code: " New20 " })), 20);
  await buy(w.sam, "new20");
  const a = await last();
  assert.deepEqual([Number(a.price), a.code], [119.2, "NEW20"]);
  await buy(w.sam, "");
  assert.equal(Number((await last()).price), 149);
});

test("wrong, stopped, ended and used-up codes are refused", async () => {
  await assert.rejects(buy(w.sam, "NOPE"), /does not work/);
  await make("ONCE", 50, { p_max_uses: "1" });
  await buy(w.sam, "ONCE");
  const { id } = await last();
  await assert.rejects(buy(w.eve, "ONCE"), /used up/);
  await w.call(w.staff, "staff_refuse", { p_account: id, p_reason: "not received" });
  await buy(w.eve, "ONCE"); // a refused payment gives the use back
  await make("OLD", 10, { p_ends_on: "2099-01-01" });
  await w.db.exec("update codes set ends_on = today() - 1 where code = 'OLD'");
  await assert.rejects(buy(w.sam, "OLD"), /has ended/);
  await make("STOP", 10);
  await w.call(w.staff, "staff_stop_code", { p_code: "STOP" });
  await assert.rejects(buy(w.sam, "STOP"), /does not work/);
});

test("only staff make or see codes, within limits", async () => {
  await assert.rejects(w.call(w.sam, "staff_code", { p_code: "MINE", p_percent: 90 }), /Only staff/);
  assert.equal((await w.as(w.sam, "select * from code_list")).length, 0);
  assert.equal((await w.as(w.staff, "select used from code_list where code = 'NEW20'"))[0].used, 1);
  await assert.rejects(w.as(w.sam, "select use_code('NEW20')"), /permission denied/);
  await assert.rejects(w.as(null, "select check_code('NEW20')"), /permission denied/);
  await assert.rejects(make("FREE", 100), /between 1% and 90%/);
  await assert.rejects(make("A B", 10), /letters and numbers/);
  await assert.rejects(make("NEW20", 10), /already exists/);
});

test("a code cannot be added to a retry offer", async () => {
  const id = await w.open("2-step");
  await w.earn(id, -3100);
  await assert.rejects(w.call(w.sam, "buy", { p_retry_of: id, p_tx: w.tx(), p_code: "NEW20" }), /cannot be added/);
});

test("leaderboard: best account per trader, by percent, without private details", async () => {
  const board = () => w.as(w.eve, "select * from leaderboard()");
  assert.equal((await board()).length, 0);
  const a = await w.open("2-step"), b = await w.open("2-step", 50000);
  await w.earn(a, 1000); await w.earn(b, 1000);
  const [top, ...rest] = await board();
  assert.equal(rest.length, 0);
  assert.deepEqual([Number(top.place), top.name, Number(top.size), Number(top.percent), top.me], [1, "Sam T.", 50000, 2, false]);
  assert.ok(!JSON.stringify(top).includes("@"));
  await assert.rejects(w.as(null, "select * from leaderboard()"), /permission denied/);
});
