// The firm's numbers, finding a trader, and changing prices and rules.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w;
before(async () => { w = await createWorld(); });
const rules = (values, who = w.staff) => w.call(who, "staff_rules", { p_values: JSON.stringify(values) });
const prices = (values, who = w.staff) => w.call(who, "staff_prices", { p_values: JSON.stringify(values) });
const numbers = async (who = w.staff) => Object.fromEntries(Object.entries((await w.as(who, "select * from firm_numbers"))[0]).map(([k, v]) => [k, Number(v)]));

test("new rules are for new accounts only, and each change is written down", async () => {
  const old = await w.open("1-step");
  await rules({ daily: "4", overall: "10.5", "target 1-step 1": "9", share: "80" });
  const fresh = await w.open("1-step");
  const [a, b] = [await w.account(old), await w.account(fresh)];
  assert.deepEqual([a.fail_at, a.target, b.fail_at, b.target], [97000, 108000, 96000, 109000]);
  const said = (await w.db.query("select what from events where trader = $1 order by id", [w.staff])).rows.map((r) => r.what).filter((x) => x.startsWith("Changed"));
  assert.deepEqual(said, ['Changed One step, target of step 1: 8% to 9%', 'Changed "Most a trader can lose in a day": 3 to 4', 'Changed "Most a trader can lose overall": 8 to 10.5'].sort((x, y) => said.indexOf(x) - said.indexOf(y)));
  assert.equal(said.length, 3);
  await rules({ daily: 3, overall: 8, "target 1-step 1": 8 });
});

test("bad rules change nothing", async () => {
  const before = await w.one("select to_jsonb(s) s, (select jsonb_agg(p order by plan) from plans p) p from settings s");
  for (const [values, why] of [
    [{ daily: "" }, /enter a number/], [{ daily: "-1" }, /enter a number/], [{ daily: "NaN" }, /enter a number/], [{ min_days: "2.5" }, /whole number/], [{ share: "101" }, /from 1 to 100/],
    [{ share: 70, daily: 9 }, /higher than the overall/], [{ "target 1-step 2": 5 }, /does not exist/], [{ "target nope 1": 5 }, /does not exist/],
    [{ pay_to: "my wallet" }, /cannot be changed here/], [{ demo_pay: "true" }, /cannot be changed here/], [{ "id = false; --": 1 }, /cannot be changed here/],
  ]) await assert.rejects(rules(values), why, JSON.stringify(values));
  await assert.rejects(rules({ daily: 5 }, w.sam), /Only staff/);
  assert.deepEqual(await w.one("select to_jsonb(s) s, (select jsonb_agg(p order by plan) from plans p) p from settings s"), before);
});

test("every rule staff can change is a real setting inside its own limits", async () => {
  const fields = (await w.as(w.staff, "select key from rule_fields")).map((r) => r.key), s = (await w.one("select to_jsonb(s) s from settings s")).s;
  assert.equal(fields.length, 20);
  await rules(Object.fromEntries(fields.map((k) => [k, k === "max_total" ? 500000 : s[k]])));
  await w.db.exec("update settings set max_total = 1e9");
  assert.equal((await w.as(w.sam, "select * from rule_fields")).length, 0);
});

test("prices: a new price is charged at once, and nobody else can set one", async () => {
  await prices({ "2-step 100000": "259.50", "entry 5000": "7", "activation 5000": 50 });
  assert.equal((await w.account(await w.buyPlan("2-step"))).price, 259.5);
  assert.deepEqual(await w.one("select entry::float8, activation::float8 from later_offers where size = 5000"), { entry: 7, activation: 50 });
  for (const values of [{ "2-step 100000": "0" }, { "2-step 100000": "" }, { "2-step 7": 10 }, { "nope 5000": 10 }, { "instant 20000": 10 }, { "2-step": 10 }]) await assert.rejects(prices(values), /enter a number|does not exist/, JSON.stringify(values));
  await assert.rejects(prices({ "2-step 100000": 1 }, w.sam), /Only staff/);
  await assert.rejects(prices({ "2-step 100000": 1, "2-step 50000": "x" }), /enter a number/); // all or nothing
  assert.equal(Number((await w.one("select price from offers where plan = '2-step' and size = 100000")).price), 259.5);
});

test("the firm's numbers leave out demo, waiting and refused payments", async () => {
  const start = await numbers();
  const id = await w.buyPlan("1-step");
  assert.equal((await numbers()).sales, start.sales);
  await w.start(id);
  const refused = await w.buyPlan("1-step");
  await w.call(w.staff, "staff_refuse", { p_account: refused, p_reason: "No payment" });
  await w.db.exec("update settings set demo_pay = true");
  await w.call(w.sam, "buy", { p_plan: "1-step", p_size: 100000 });
  await w.db.exec("update settings set demo_pay = false");
  const end = await numbers();
  assert.deepEqual([end.sales - start.sales, end.sales_month - start.sales_month, end.demo_sales - start.demo_sales, end.trading - start.trading, end.traders], [299, 299, 1, 2, 3]);
  await w.db.query("update accounts set created_at = now() - interval '40 days' where id = $1", [id]);
  assert.equal((await numbers()).sales_month, start.sales_month);
  assert.equal((await numbers(w.eve)).sales, 0); // a trader sees only their own
});

test("finding a trader by name, email or account number", async () => {
  const id = await w.open("2-step");
  const find = async (q, who = w.staff) => (await w.as(who, "select id from trader_list where search like $1", [`%${q}%`])).map((r) => r.id);
  assert.deepEqual(await find("sam@x"), [w.sam]);
  assert.deepEqual(await find(`#${id.slice(0, 6)}`), [w.sam]);
  assert.deepEqual(await find("sam@x", w.eve), []);
});

test("a changed news rule does not judge an account bought under the old one", async () => {
  const id = await w.open("instant");
  await w.trade1(id);
  await w.db.exec("insert into news (at, currency, title, by_staff) values (now() + interval '8 minutes', 'USD', 'Test news', true)");
  await rules({ news_minutes: 10 });
  assert.equal((await w.as(w.staff, "select * from news_trades where account = $1", [id])).length, 0);
  const fresh = await w.open("instant");
  await w.trade1(fresh);
  assert.equal((await w.as(w.staff, "select * from news_trades where account = $1", [fresh])).length, 1);
});
