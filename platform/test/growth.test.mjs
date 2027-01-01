// Account growth, and money for inviting traders.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w;
before(async () => { w = await createWorld(); });
const invites = async (who) => (await w.as(who, "select my_invites() v"))[0].v;
const grow = (id, who = w.staff) => w.call(who, "staff_grow", { p_account: id });
/** Two paid payouts and the given profit, `days` after funding. */
const results = async (id, usd, days = 100) => {
  await w.age(id, days);
  for (let i = 0; i < 2; i++) await w.db.query("insert into payouts (account, trader, profit, amount, wallet, status, tx, decided_at) select id, trader, 0, 200, 'wallet-address', 'paid', $2, now() from accounts where id = $1", [id, w.tx()]);
  await w.earn(id, usd);
};

test("a funded account grows 15% after 3 months, 2 payouts and 10% profit, when staff agree", async () => {
  const id = await w.open("instant");
  await assert.rejects(grow(id), /not ready/);
  await results(id, 9000);
  await assert.rejects(grow(id), /not ready/); // 9%
  await w.earn(id, 1000);
  assert.deepEqual([(await w.account(id)).grow_ready, (await w.account(id)).grow_profit], [true, 10]);
  await assert.rejects(grow(id, w.sam), /Only staff/);
  await grow(id);
  const a = await w.account(id);
  assert.deepEqual([a.size, a.base, a.balance, a.status], [115000, 100000, 125000, "active"]);
  assert.equal(a.fail_at, 115000); // the moving limit stops at the new starting balance
  assert.deepEqual([a.grow_ready, a.grow_profit, a.grow_payouts], [false, 0, 0]); // counts again from here
  await assert.rejects(grow(id), /not ready/);
  await w.engine();
  assert.equal((await w.account(id)).status, "active");
});

test("not before 3 months, never for a challenge, and never above the most one trader can have", async () => {
  const early = await w.open("instant");
  await results(early, 12000, 20);
  await assert.rejects(grow(early), /not ready/);
  const challenge = await w.open("2-step");
  assert.equal((await w.account(challenge)).grow_ready, null);
  await w.db.exec("update accounts set status = 'ended'");
  const id = await w.open("instant", 200000);
  await results(id, 20000);
  await w.db.exec("update settings set max_total = 210000");
  await grow(id);
  assert.equal((await w.account(id)).size, 210000);
  await w.db.exec("update settings set max_total = 1e9");
});

test("a grown account that fails is replaced at the size first bought", async () => {
  const id = (await w.one("select id from accounts where status = 'active'")).id;
  await w.earn(id, -21000);
  const a = await w.account(id);
  assert.equal(a.status, "failed");
  await w.call(w.sam, "buy", { p_retry_of: id, p_tx: w.tx() });
  assert.equal(Number((await w.one("select size from accounts where retry_of = $1", [id])).size), 200000);
});

test("inviting: 15% of every payment that arrived, and nothing before", async () => {
  const { invite_code } = await w.one("select invite_code from traders where id = $1", [w.eve]);
  const join = async (email, invite) => (await w.db.query("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [email, { full_name: "New Friend", country: "AE", invite }])).rows[0].id;
  const friend = await join("friend@x.test", invite_code);
  assert.equal((await w.one("select invited_by from traders where id = $1", [await join("lost@x.test", "wrong")])).invited_by, null);
  await w.call(friend, "buy", { p_plan: "2-step", p_size: 100000, p_tx: w.tx() }); // $249
  assert.deepEqual(await invites(w.eve), { friends: 1, purchases: 0, earned: 0, left: 0 });
  const id = (await w.one("select id from accounts order by created_at desc limit 1")).id;
  await w.start(id);
  assert.equal((await invites(w.eve)).earned, 37.35);
  // Pay After Pass pays for the entry and for the activation fee.
  await w.call(friend, "buy", { p_plan: "1-step", p_size: 100000, p_tx: w.tx(), p_later: "yes" });
  const later = (await w.one("select id from accounts order by created_at desc limit 1")).id;
  await w.start(later);
  await w.db.query("update accounts set status = 'passed' where id = $1", [later]);
  await w.call(friend, "pay_activation", { p_account: later, p_tx: w.tx() });
  assert.equal((await invites(w.eve)).earned, 38.1);
  await w.call(w.staff, "staff_activation", { p_account: later, p_ok: true });
  assert.equal((await invites(w.eve)).earned, 102.45);
});

test("invite money is asked for once, from $50, and comes back when refused", async () => {
  const ask = (who) => w.call(who, "request_invite_payout", { p_wallet: "my-wallet-address" });
  await assert.rejects(ask(w.sam), /from \$50. You have \$0/);
  await ask(w.eve);
  assert.equal((await invites(w.eve)).left, 0);
  await assert.rejects(ask(w.eve), /still being checked/);
  const open = () => w.one("select * from invite_payouts where status = 'requested'");
  await assert.rejects(w.call(w.eve, "staff_invite_payout", { p_payout: (await open()).id, p_tx: w.tx() }), /Only staff/);
  await w.call(w.staff, "staff_invite_payout", { p_payout: (await open()).id, p_reason: "check" });
  assert.equal((await invites(w.eve)).left, 102.45);
  await ask(w.eve);
  const { id } = await open();
  await w.call(w.staff, "staff_invite_payout", { p_payout: id, p_tx: w.tx() });
  await assert.rejects(w.call(w.staff, "staff_invite_payout", { p_payout: id, p_tx: w.tx() }), /already decided/);
  assert.deepEqual([(await invites(w.eve)).left, (await w.as(w.sam, "select * from invite_payouts")).length, (await w.as(w.eve, "select * from invite_earnings")).length], [0, 0, 0]);
  await assert.rejects(w.as(w.eve, "select pay_inviter(null, 1)"), /permission denied/);
});
