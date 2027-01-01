// Pay After Pass, and the most one trader can hold.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w;
before(async () => { w = await createWorld(); });
const buy = (plan, size, more = {}) => w.call(w.sam, "buy", { p_plan: plan, p_size: size, p_tx: w.tx(), p_later: "yes", ...more });
const last = async () => (await w.one("select id from accounts order by created_at desc limit 1")).id;
const pass = async (id) => { for (let i = 0; i < 2; i++) { await w.earn(id, 0); await w.age(id, 1); } await w.earn(id, 8000); };
const clear = () => w.db.exec("update accounts set status = 'ended' where status in ('payment', 'active', 'passed')");

test("$5 to start, and funding waits for both the fee and the identity check", async () => {
  await buy("1-step", 100000);
  const id = await last();
  assert.deepEqual([(await w.account(id)).price, (await w.account(id)).activation], [5, 429]);
  await assert.rejects(w.call(w.sam, "pay_activation", { p_account: id, p_tx: w.tx() }), /nothing to pay/);
  await w.start(id);
  await pass(id);
  assert.equal((await w.account(id)).status, "passed");
  await w.identity(true);
  assert.equal((await w.account(id)).status, "passed"); // the fee is still missing
  await assert.rejects(w.call(w.eve, "pay_activation", { p_account: id, p_tx: w.tx() }), /nothing to pay/);
  await w.call(w.sam, "pay_activation", { p_account: id, p_tx: w.tx() });
  await assert.rejects(w.call(w.sam, "pay_activation", { p_account: id, p_tx: w.tx() }), /already checking/);
  assert.equal((await w.account(id)).funded, false); // staff have not seen the money yet
  await assert.rejects(w.call(w.sam, "staff_activation", { p_account: id, p_ok: true }), /Only staff/);
  await w.call(w.staff, "staff_activation", { p_account: id, p_ok: false });
  await w.call(w.sam, "pay_activation", { p_account: id, p_tx: w.tx() });
  await w.call(w.staff, "staff_activation", { p_account: id, p_ok: true });
  const a = await w.account(id);
  assert.deepEqual([a.status, a.funded, a.balance], ["active", true, 100000]);
  await clear();
});

test("the fee can come before the identity check", async () => {
  await w.identity(false);
  await buy("1-step", 100000);
  const id = await last();
  await w.start(id); await pass(id);
  await w.call(w.sam, "pay_activation", { p_account: id, p_tx: w.tx() });
  await w.call(w.staff, "staff_activation", { p_account: id, p_ok: true });
  assert.equal((await w.account(id)).status, "passed");
  await w.identity(true);
  assert.equal((await w.account(id)).funded, true);
  await clear();
});

test("not for three steps or instant, not with a code, and no retry discount", async () => {
  await assert.rejects(buy("3-step", 5000), /not offered/);
  await assert.rejects(buy("instant", 5000), /not offered/);
  await assert.rejects(buy("2-step", 5000, { p_code: "ANY" }), /cannot be used with Pay After Pass/);
  await buy("2-step", 100000);
  const id = await last();
  await w.start(id); await w.earn(id, -3100);
  assert.deepEqual([(await w.account(id)).status, (await w.account(id)).retry_price], ["failed", null]);
  await clear();
});

test("one trader can hold $500,000 in open accounts", async () => {
  await w.db.exec("update settings set max_total = 500000");
  for (const size of [200000, 200000, 50000]) await w.buyPlan("2-step", size);
  await assert.rejects(w.buyPlan("2-step", 100000), /\$500,000 together at most/);
  await w.buyPlan("2-step", 50000);
  await assert.rejects(w.buyPlan("2-step", 5000), /at most/);
  await w.call(w.eve, "buy", { p_plan: "2-step", p_size: 200000, p_tx: w.tx() });
});
