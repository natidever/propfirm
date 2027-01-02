// Certificates: who gets one, for what, and how others check it.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w;
before(async () => { w = await createWorld(); });
const issue = async () => (await w.one("select issue_certificates() n")).n;
const of = async (id) => (await w.db.query("select * from certificates where account = $1 order by issued_at, kind, amount", [id])).rows;
const kinds = async (id) => (await of(id)).map((c) => c.kind).sort();
const pay = (id, amount) => w.db.query("insert into payouts (account, trader, profit, amount, wallet, status, tx, decided_at) select id, trader, 0, $2, 'wallet-address', 'paid', $3, clock_timestamp() from accounts where id = $1", [id, amount, w.tx()]);
const pass = async (id, percent) => { for (let i = 0; i < 5; i++) { await w.earn(id, percent * 200 + 10); await w.age(id, 1); } await w.engine(); };
const check = async (id, who = null) => (await w.as(who, "select check_certificate($1) v", [id]))[0].v;
const save = (values, who = w.staff) => w.call(who, "staff_certificates", { p_values: values });

test("a two-step account: each phase, the challenge, and funding after the identity check", async () => {
  const id = await w.open("2-step");
  assert.equal(await issue(), 0); // nothing for buying
  await pass(id, 5);
  assert.equal((await w.account(id)).phase, 2);
  assert.equal(await issue(), 1);
  await pass(id, 8);
  assert.equal(await issue(), 2);
  assert.deepEqual(await kinds(id), ["challenge", "phase", "phase"]);
  await w.identity(true);
  assert.equal((await w.account(id)).funded, true);
  assert.equal(await issue(), 1);
  assert.equal(await issue(), 0); // never twice
  const list = await of(id), one = list.find((c) => c.title === "Phase 1 Passed");
  assert.match(one.id, /^TO-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal(one.body, "For reaching the profit target of phase 1 and staying within every loss limit.");
  assert.deepEqual([one.name, one.account_type, one.demo], ["Sam Test", "$100,000, Two steps", false]);
  assert.ok(list.every((c) => !/[{}]/.test(c.title + c.body)));
});

test("payouts: the first, later ones, milestones, and growth", async () => {
  const id = await w.open("instant");
  await issue();
  assert.deepEqual(await kinds(id), ["instant"]);
  await pay(id, 600); await pay(id, 500.5); await pay(id, 9000);
  await issue();
  const list = await of(id);
  assert.deepEqual(list.filter((c) => /payout/.test(c.kind)).map((c) => [c.kind, Number(c.amount)]), [["first_payout", 600], ["payout", 500.5], ["payout", 9000]]);
  assert.deepEqual(list.filter((c) => c.kind === "milestone").map((c) => Number(c.amount)), [1000, 5000, 10000]);
  assert.match(list.find((c) => Number(c.amount) === 500.5).body, /\$500\.50/);
  await w.age(id, 100); await w.earn(id, 12000);
  await w.call(w.staff, "staff_grow", { p_account: id });
  await issue();
  assert.equal(Number((await of(id)).find((c) => c.kind === "growth").amount), 115000);
});

test("failed accounts and a bought replacement get nothing", async () => {
  const id = await w.open("1-step");
  await w.earn(id, -9000); await w.engine();
  assert.equal((await w.account(id)).status, "failed");
  await issue();
  assert.deepEqual(await kinds(id), []);
  await w.db.query("insert into events (account, trader, what) select id, trader, 'Started funded account' from accounts where id = $1", [id]);
  await issue();
  assert.deepEqual(await kinds(id), []);
});

test("anyone can check one; only its trader and staff can list it", async () => {
  const [c] = (await w.db.query("select * from certificates where title = 'Phase 1 Passed'")).rows;
  assert.deepEqual([(await check(` ${c.id.toLowerCase()} `)).status, (await check(c.id)).name], ["valid", "Sam Test"]);
  assert.equal(await check("TO-0000-0000-0000"), null);
  assert.ok((await w.as(w.sam, "select * from certificates")).length > 5);
  assert.equal((await w.as(w.eve, "select * from certificates")).length, 0);
  await assert.rejects(w.as(null, "select * from certificates"), /permission denied/);
  await assert.rejects(w.as(w.sam, "select * from certificate_signers"), /permission denied/);
  await assert.rejects(w.as(w.sam, "insert into certificates (source) values ('x')"), /permission denied/);
  await assert.rejects(w.as(w.sam, "select issue_certificates()"), /permission denied/);
  await w.db.exec("insert into certificate_signers (name, job, signature, box) values ('A Boss', 'Manager', 'M0 0L1 1', '0 0 1 1')");
  await w.db.query("update certificates set signer = 1 where id = $1", [c.id]);
  const signer = async (who) => (await w.as(who, "select certificate_signer($1) v", [c.id]))[0].v;
  assert.equal((await signer(w.sam)).name, "A Boss");
  assert.equal(await signer(w.eve), null);
});

test("staff revoke, and correct with a new number", async () => {
  const [a, b] = (await w.db.query("select * from certificates where kind = 'phase' order by at")).rows;
  const revoke = (id, who = w.staff, reason = "Broke the rules") => w.call(who, "staff_revoke_certificate", { p_id: id, p_reason: reason });
  await assert.rejects(revoke(a.id, w.sam), /Only staff/);
  await assert.rejects(revoke(a.id, w.staff, " "), /reason/);
  await revoke(a.id);
  assert.deepEqual(await check(a.id), { status: "revoked", replaced: false });
  await assert.rejects(revoke(a.id), /already revoked/);
  assert.equal(await issue(), 0); // does not come back by itself
  await w.db.query("update traders set full_name = 'Samuel Test' where id = $1", [w.sam]);
  const redo = (id, who = w.staff) => w.call(who, "staff_redo_certificate", { p_id: id, p_reason: "Name was wrong" });
  await assert.rejects(redo(b.id, w.sam), /Only staff/);
  await redo(b.id);
  const { replaced_by } = await w.one("select replaced_by from certificates where id = $1", [b.id]);
  assert.deepEqual(await check(b.id), { status: "revoked", replaced: true });
  assert.deepEqual([(await check(replaced_by)).name, (await check(replaced_by)).title, (await check(replaced_by)).at], ["Samuel Test", "Phase 2 Passed", (await w.one("select to_json(at) v from certificates where id = $1", [b.id])).v]);
  await assert.rejects(redo(b.id), /already replaced/);
  assert.equal(await issue(), 0);
});

test("staff change the texts, the amounts, and what earns one", async () => {
  await assert.rejects(save({ "title payout": "Paid" }, w.sam), /Only staff/);
  await assert.rejects(save({ "title payout": "Hi {name}" }), /\{name\}/);
  await assert.rejects(save({ "title payout": "Phase {phase}" }), /\{phase\}/);
  await assert.rejects(save({ milestones: "1,000" }), /semicolon/);
  const before = (await w.one("select title from certificates where kind = 'payout' limit 1")).title;
  await save({ "title payout": "Payout Received", "on instant": "no", milestones: "$20000; 1000;5000" });
  assert.equal((await w.one("select title from certificates where kind = 'payout' limit 1")).title, before);
  assert.deepEqual((await w.one("select certificate_milestones m from settings")).m.map(Number), [1000, 5000, 20000]);
  const id = await w.open("instant");
  await pay(id, 10000); await issue();
  const list = await of(id);
  assert.deepEqual(list.map((c) => [c.kind, c.title, Number(c.amount)]), [["milestone", "Trading Milestone", 20000], ["payout", "Payout Received", 10000]]);
  await save({ "on instant": "yes" });
  await issue();
  assert.ok(!(await kinds(id)).includes("instant")); // switching on does not reach back
});

test("demo accounts are marked, and do not count with real ones", async () => {
  await w.db.exec("update settings set demo_pay = true; update accounts set status = 'ended' where status = 'active'");
  const id = await w.call(w.sam, "buy", { p_plan: "instant", p_size: 100000 });
  await pay(id, 1200); await issue();
  const list = await of(id);
  assert.ok(list.every((c) => c.demo));
  assert.deepEqual(list.map((c) => c.kind).sort(), ["first_payout", "instant", "milestone"]);
  assert.equal((await check(list[0].id)).demo, true);
});
