// The partner program: links, partner codes, four levels, monthly money and free accounts.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w, buyer;
const n = (v) => JSON.parse(JSON.stringify(v));
const report = async (who) => (await w.as(who, "select invite_report() v"))[0].v;
const left = async (who) => Number((await w.as(who, "select my_invites() v"))[0].v.left);
const apply = (who, more = {}) => w.call(who, "apply_partner", { p_channel: "Eve Trades", p_link: "https://example.com/eve", p_audience: "12,000 people who trade forex", ...more });
const level = (v, more = {}) => w.call(w.staff, "staff_partner", { p_trader: w.eve, p_level: v, ...more });
const dues = async () => n((await w.as(w.staff, "select * from benefit_list order by id")));
const buy = async (who, code = "") => { await w.call(who, "buy", { p_plan: "2-step", p_size: 50000, p_tx: w.tx(), p_code: code }); const { id } = await w.one("select id from accounts order by created_at desc limit 1"); await w.start(id); return id; };
before(async () => { w = await createWorld(); buyer = await w.join("buyer@x.test"); });

test("a partner's code connects a new buyer, and only a new one", async () => {
  await w.call(w.staff, "staff_code", { p_code: "EVE10", p_percent: 10, p_partner: " EVE@x.test " });
  await assert.rejects(w.call(w.staff, "staff_code", { p_code: "BAD", p_percent: 10, p_partner: "no@x.test" }), /Nobody has joined/);
  await buy(buyer, "EVE10");
  assert.equal((await w.one("select invited_by from traders where id = $1", [buyer])).invited_by, w.eve);
  assert.equal(await left(w.eve), 20.12); // 15% of 149 less 10%
  await buy(w.sam); await buy(w.sam, "EVE10"); // already a customer
  assert.equal((await w.one("select invited_by from traders where id = $1", [w.sam])).invited_by, null);
  await buy(w.eve, "EVE10"); // her own code pays her nothing
  assert.equal(await left(w.eve), 20.12);
  const r = await report(w.eve);
  assert.deepEqual([r.percent, r.paying, r.people.length, r.people[0].name, r.people[0].purchases, r.codes[0].code, r.codes[0].used, r.months.length], [15, 1, 1, "Sam T.", 1, "EVE10", 3, 6]);
  assert.ok(!JSON.stringify(r).includes("@"));
});

test("link visits are counted, without signing in", async () => {
  const { invite_code } = await w.one("select invite_code from traders where id = $1", [w.eve]);
  for (let i = 0; i < 3; i++) await w.as(null, "select count_visit($1)", [invite_code]);
  await w.as(null, "select count_visit('nothing')");
  assert.deepEqual([(await report(w.eve)).visits, (await report(w.eve)).months[0].visits], [3, 3]);
  await assert.rejects(w.as(null, "select * from invite_visits"), /permission denied/);
});

test("applying, and levels given by staff", async () => {
  await assert.rejects(apply(w.eve, { p_link: "javascript:alert(1)" }), /full link/);
  await apply(w.eve);
  await assert.rejects(apply(w.eve), /already have/);
  await assert.rejects(w.call(w.eve, "staff_partner", { p_trader: w.eve, p_level: 4, p_agreement: "yes" }), /Only staff/);
  await assert.rejects(level(4), /signed agreement/);
  await assert.rejects(level(5), /Choose a level/);
  await level(1);
  assert.deepEqual((await dues()).map((d) => [d.kind, d.period, Number(d.amount), d.status]), [["account", "once", 5000, "due"]]);
  await w.db.exec("select partner_dues()");
  assert.equal((await dues()).length, 1);
  assert.equal((await w.as(w.sam, "select * from partner_list")).length, 0);
  assert.equal((await w.as(w.eve, "select * from partner_list")).length, 1);
});

test("a higher level earns more, gets monthly money and a free account, once a month", async () => {
  await level(3);
  const list = await dues(), money = list.find((d) => d.kind === "money"), account = list.find((d) => d.kind === "account" && d.period !== "once");
  assert.deepEqual([Number(money.amount), Number(account.amount)], [300, 25000]);
  const before = await left(w.eve);
  await buy(buyer);
  assert.equal(await left(w.eve), Math.round((before + 29.8) * 100) / 100); // 20% of 149
  const decide = (id, ok, who = w.staff, reason) => w.call(who, "staff_benefit", { p_id: id, p_ok: ok, ...(reason && { p_reason: reason }) });
  await assert.rejects(decide(money.id, true, w.eve), /Only staff/);
  await decide(money.id, true);
  await assert.rejects(decide(money.id, true), /already decided/);
  assert.equal(await left(w.eve), Math.round((before + 329.8) * 100) / 100);
  await decide(account.id, true);
  const a = await w.one("select a.*, b.status as given from accounts a join partner_benefits b on b.account = a.id");
  assert.deepEqual([a.trader, a.status, Number(a.size), Number(a.price), a.phase, a.given], [w.eve, "active", 25000, 0, 1, "given"]);
  await assert.rejects(decide(list[0].id, false), /reason/);
  await decide(list[0].id, false, w.staff, "Not needed now");
  await w.db.exec("select partner_dues()");
  assert.ok((await dues()).every((d) => d.status !== "due"));
  assert.equal((await report(w.eve)).people[0].purchases, 2);
  await w.call(w.eve, "request_invite_payout", { p_wallet: "wallet-address-1" }); // one way to take all of it out
});

test("an agreed commission, the public list, and ending it", async () => {
  await level(4, { p_agreement: "yes", p_percent: "30" });
  assert.equal((await report(w.eve)).percent, 30);
  const shown = () => w.as(null, "select * from shown_partners()");
  assert.equal((await shown()).length, 0);
  await w.call(w.staff, "staff_show_partner", { p_trader: w.eve, p_show: true });
  assert.deepEqual(n(await shown()), [{ channel: "Eve Trades", link: "https://example.com/eve", level: 4 }]);
  await w.call(w.staff, "staff_end_partner", { p_trader: w.eve, p_reason: "Made promises about profit" });
  assert.deepEqual([(await report(w.eve)).percent, (await shown()).length], [15, 0]);
  await w.db.exec("select partner_dues()");
  assert.ok((await dues()).every((d) => d.status !== "due"));
  await apply(w.eve); // may ask again
  await w.call(w.staff, "staff_end_partner", { p_trader: w.eve, p_reason: "Too small" });
  assert.equal((await w.one("select status from partners")).status, "refused");
});

test("staff change what a level gives", async () => {
  const save = (v, who = w.staff) => w.call(who, "staff_partner_levels", { p_values: v });
  await assert.rejects(save({ "1 percent": "40" }, w.eve), /Only staff/);
  await assert.rejects(save({ "1 percent": "90" }), /from 0 to 50/);
  await assert.rejects(save({ "2 free": "7000" }), /no two-step challenge/);
  await save({ "2 percent": "17.5", "2 monthly": "50", "2 free": "0", "2 benefits": "One thing\n\n Another " });
  const l = n((await w.as(null, "select * from partner_levels where level = 2"))[0]);
  assert.deepEqual([Number(l.percent), Number(l.monthly), Number(l.free_size), l.benefits], [17.5, 50, 0, ["One thing", "Another"]]);
});
