// The firm's rules: buying, passing, failing, funding and payouts.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w;
before(async () => { w = await createWorld(); });
const status = async (id) => (await w.account(id)).status;
const tradeDays = async (id, days, usd = 0) => { for (let i = 0; i < days; i++) { await w.earn(id, usd); await w.age(id, 1); } };

test("blocked countries cannot join", async () => {
  await assert.rejects(w.join("us@x.test", "US"));
  const id = await w.join("none@x.test", null);
  assert.equal((await w.db.query("select * from traders where id = $1", [id])).rows.length, 0);
});

test("nobody can skip the functions, and traders see only their own accounts", async () => {
  const id = await w.buyPlan("1-step");
  assert.equal((await w.as(w.sam, "select * from account_list where id=$1", [id])).length, 1);
  assert.equal((await w.as(w.eve, "select * from account_list")).length, 0);
  assert.equal((await w.as(w.eve, "select * from traders")).length, 1);
  await assert.rejects(w.as(null, "select * from accounts"), /permission denied/);
  await assert.rejects(w.as(w.sam, "update traders set is_staff = true"), /permission denied/);
  await assert.rejects(w.as(w.sam, "update accounts set status = 'active'"), /permission denied/);
  await assert.rejects(w.as(w.sam, "select begin_step($1)", [id]), /permission denied/);
  for (const q of ["staff_start($1)", "staff_refuse($1,'x')", "staff_identity($1,true)", "staff_pay($1,'transaction-xx')", "staff_refuse_payout($1,'x')"])
    await assert.rejects(w.as(w.sam, `select ${q}`, [id]), /Only staff/);
});

test("each challenge has its own price; a payment works once; refusing it frees the ID", async () => {
  assert.equal((await w.account(await w.buyPlan("1-step"))).price, 299);
  assert.equal((await w.account(await w.buyPlan("2-step"))).price, 249);
  assert.equal((await w.account(await w.buyPlan("3-step", 20000))).price, 49);
  await assert.rejects(w.buyPlan("instant", 20000), /Choose a challenge/);
  await w.call(w.sam, "buy", { p_plan: "1-step", p_size: 5000, p_tx: "same-payment-id" });
  const again = () => w.call(w.eve, "buy", { p_plan: "1-step", p_size: 5000, p_tx: "same-payment-id" });
  await assert.rejects(again(), /unique/);
  const { id } = await w.one("select id from accounts where tx = 'same-payment-id'");
  await w.call(w.staff, "staff_refuse", { p_account: id, p_reason: "not received" });
  assert.equal(await status(id), "refused");
  await again();
});

test("daily limit counts open losses and fails exactly at 3%", async () => {
  const id = await w.open("2-step");
  await w.trade1(id); // bought at 1.10010
  await w.move("EURUSD", 1.07011);
  assert.equal(await status(id), "active"); // -$2,999
  await w.move("EURUSD", 1.0701);
  const a = await w.account(id);
  assert.deepEqual([a.status, a.balance, a.equity], ["failed", 97000, 97000]);
  assert.match(a.reason, /daily loss limit of \$97000/);
  assert.equal((await w.lastTrade(id)).why, "Account failed");
  await assert.rejects(w.trade1(id), /not active/);
});

test("the daily limit restarts from the new day's balance, before any trade; the overall limit stays", async () => {
  const id = await w.open("2-step");
  await w.earn(id, -2900);
  assert.equal((await w.account(id)).fail_at, 97000);
  await w.age(id, 1);
  assert.equal((await w.account(id)).fail_at, 94100);
  await w.earn(id, -2900); await w.age(id, 1);
  assert.equal((await w.account(id)).fail_at, 92000);
  await w.earn(id, -2200);
  assert.deepEqual([await status(id), (await w.account(id)).reason], ["failed", "Equity $92000.00 reached the overall loss limit of $92000.00"]);
});

test("passing needs the target, three trading days and no open trades", async () => {
  const id = await w.open("2-step");
  await w.earn(id, 4000);
  await w.earn(id, 1000);
  assert.deepEqual([(await w.account(id)).phase, (await w.account(id)).traded_days], [1, 1]);
  await w.age(id, 1); await w.earn(id, 0); await w.age(id, 1);
  await w.trade1(id); await w.move("EURUSD", 1.11);
  assert.equal((await w.account(id)).phase, 1);
  await w.reset();
  await w.price("EURUSD", 1.1001);
  await w.call(w.sam, "close_trade", { p_ticket: (await w.lastTrade(id)).ticket });
  const a = await w.account(id);
  assert.deepEqual([a.status, a.phase, a.balance, a.target, a.traded_days], ["active", 2, 100000, 108000, 0]);
});

test("there is no time limit; if the firm sets one, time runs out and open trades close", async () => {
  const free = await w.open("2-step");
  await w.age(free, 400); await w.engine();
  assert.equal(await status(free), "active");
  await w.db.exec("update settings set limit_days = 30");
  const id = await w.open("2-step");
  await w.db.exec("update settings set limit_days = null");
  await w.trade1(id);
  await w.age(id, 29); await w.engine();
  assert.equal(await status(id), "active");
  await w.age(id, 2); await w.engine();
  assert.deepEqual([await status(id), (await w.account(id)).reason], ["failed", "Time ran out"]);
  assert.ok((await w.lastTrade(id)).closed_at);
});

test("identity check before funding, then payout with the 3% buffer, refusal and repeat", async () => {
  await w.identity(false);
  const id = await w.open("1-step");
  await tradeDays(id, 2);
  await w.earn(id, 8000);
  assert.equal(await status(id), "passed");
  await assert.rejects(w.trade1(id), /not active/);
  await w.identity(true);
  let a = await w.account(id);
  assert.deepEqual([a.status, a.funded, a.balance], ["active", true, 100000]);

  const ask = (who = w.sam) => w.call(who, "request_payout", { p_account: id, p_wallet: "my-wallet-address" });
  await assert.rejects(ask(w.eve), /not found/);
  await tradeDays(id, 4, 1500);
  await assert.rejects(ask(), /Trade on 5 days/);
  await tradeDays(id, 1, 1000);
  await assert.rejects(ask(), /from/);
  await w.age(id, 11);
  await w.trade1(id);
  await assert.rejects(ask(), /Close your open trades/);
  await w.price("EURUSD", 1.1001);
  await w.call(w.sam, "close_trade", { p_ticket: (await w.lastTrade(id)).ticket });
  await ask(); // $7,000 profit, $3,000 stays, 80% of $4,000
  let p = await w.one("select * from payouts where account = $1", [id]);
  assert.deepEqual([Number(p.profit), Number(p.amount)], [4000, 3200]);
  a = await w.account(id);
  assert.deepEqual([a.balance, a.fail_at], [103000, 100000]);
  await w.engine();
  assert.equal(await status(id), "active");
  await assert.rejects(ask(), /still being checked/);

  await w.call(w.staff, "staff_refuse_payout", { p_payout: p.id, p_reason: "news trade" });
  assert.equal((await w.account(id)).balance, 107000);
  await ask();
  p = await w.one("select * from payouts where account = $1 and status = 'requested'", [id]);
  await w.call(w.staff, "staff_pay", { p_payout: p.id, p_tx: w.tx() });
  await assert.rejects(w.call(w.staff, "staff_pay", { p_payout: p.id, p_tx: w.tx() }), /already decided/);
  await w.earn(id, 1000);
  await assert.rejects(ask(), /from/);
  await w.db.query("update payouts set created_at = created_at - interval '15 days' where account = $1", [id]);
  await ask();
});

test("a small profit is not paid", async () => {
  const id = await w.open("instant");
  await tradeDays(id, 5, 640); await w.age(id, 10);
  await assert.rejects(w.call(w.sam, "request_payout", { p_account: id, p_wallet: "my-wallet-address" }), /smallest payout is \$200. Yours would be \$160/);
});

test("instant: funded at once, but no payout without an identity check", async () => {
  await w.identity(false);
  const id = await w.open("instant");
  assert.ok((await w.account(id)).funded);
  await assert.rejects(w.call(w.sam, "request_payout", { p_account: id, p_wallet: "my-wallet-address" }), /identity/);
  await w.identity(true);
});

test("the moving limit follows open profit, never falls, and stops at the starting balance", async () => {
  const id = await w.open("instant");
  const floor = async () => Number((await w.one("select overall_floor(a) v from accounts a where id = $1", [id])).v);
  await w.trade1(id);
  await w.move("EURUSD", 1.1501);
  assert.equal(await floor(), 97000);
  await w.move("EURUSD", 1.1301);
  assert.equal(await floor(), 97000);
  await w.move("EURUSD", 1.2201);
  assert.equal(await floor(), 100000);
  await w.move("EURUSD", 1.1001);
  assert.deepEqual([await status(id), (await w.account(id)).balance], ["failed", 100000]);
});

test("the overall limit does not move during a challenge", async () => {
  const id = await w.open("1-step");
  await w.earn(id, 6000); await w.age(id, 3);
  assert.equal((await w.account(id)).fail_at, 103000);
  assert.equal(Number((await w.one("select overall_floor(a) v from accounts a where id = $1", [id])).v), 92000);
});

test("failed challenge: 15% off once. Failed funded: half price and funded again, one time only", async () => {
  const retry = async (id, who = w.sam) => {
    await w.call(who, "buy", { p_retry_of: id, p_tx: w.tx() });
    return (await w.one("select id from accounts where retry_of = $1", [id])).id;
  };
  const id = await w.open("2-step");
  await w.earn(id, -9000);
  assert.equal((await w.account(id)).retry_price, 211.65);
  await assert.rejects(retry(id, w.eve), /no longer/);
  const again = await retry(id);
  assert.deepEqual([(await w.account(again)).price, (await w.account(again)).phase], [211.65, 0]);
  await assert.rejects(retry(id), /no longer/);

  const funded = await w.open("instant");
  await w.earn(funded, -9000);
  const next = await retry(funded);
  assert.equal((await w.account(next)).price, 174.5);
  await w.start(next);
  assert.ok((await w.account(next)).funded);
  await w.earn(next, -9000);
  assert.deepEqual([await status(next), (await w.account(next)).retry_price], ["failed", null]);
});

test("staff-ended accounts close their trades and get no offer; sales stay closed without a wallet", async () => {
  const id = await w.open("2-step");
  await w.trade1(id);
  await w.call(w.staff, "staff_refuse", { p_account: id, p_reason: "copied trades" });
  assert.deepEqual([await status(id), (await w.account(id)).retry_price, (await w.lastTrade(id)).why], ["ended", null, "Account ended"]);
  await w.db.exec("update settings set pay_to = ''");
  await assert.rejects(w.buyPlan("1-step"), /not open/);
  await w.db.exec("update settings set pay_to = 'test wallet'");
});

test("changing the rules does not change accounts already bought", async () => {
  const id = await w.open("2-step");
  await w.db.exec("update settings set daily = 1");
  assert.equal((await w.account(id)).fail_at, 97000);
  await w.db.exec("update settings set daily = 3");
});

test("a demo payment takes no transaction ID, starts the account at once and can be retried", async () => {
  await w.db.exec("update settings set demo_pay = true, pay_to = ''");
  const id = await w.call(w.eve, "buy", { p_plan: "2-step", p_size: 100000 });
  const a = await w.account(id);
  assert.deepEqual([a.status, a.phase, a.balance, a.price], ["active", 1, 100000, 249]);
  await assert.rejects(w.as(null, "select buy('2-step', 100000)"), /permission denied/);
  await w.db.query("update accounts set status = 'failed' where id = $1", [id]);
  assert.equal((await w.account(await w.call(w.eve, "buy", { p_retry_of: id }))).status, "active");
  for (let i = 0; i < 9; i++) await w.call(w.eve, "buy", { p_plan: "1-step", p_size: 5000 });
  await assert.rejects(w.call(w.eve, "buy", { p_plan: "1-step", p_size: 5000 }), /10 active demo accounts/);
  await w.db.exec("update settings set demo_pay = false, pay_to = 'test wallet'");
  assert.equal(await w.call(w.sam, "buy", { p_plan: "1-step", p_size: 5000, p_tx: w.tx() }), null);
});
