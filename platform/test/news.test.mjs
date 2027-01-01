// Big news, and funded trades made around it.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w;
before(async () => { w = await createWorld(); });
const feed = (...items) => w.db.query("select save_news($1)", [JSON.stringify(items)]);
const item = (minutes, country, title, impact = "High") => ({ date: new Date(Date.now() + minutes * 60000).toISOString(), country, title, impact });
const titles = async () => (await w.db.query("select title from news order by title")).rows.map((n) => n.title);
const found = async (who, id) => w.as(who, "select did, title from news_trades where account = $1 order by did, title", [id]);

test("the feed keeps only big news, follows changes, and never removes staff news or the past", async () => {
  await feed(item(60, "USD", "Jobs"), item(60, "USD", "Small", "Low"), item(90, "EUR", "Rates"), item(-60, "GBP", "Old"));
  await w.call(w.staff, "staff_news", { p_at: "2099-01-05T13:30", p_currency: "usd", p_title: "Speech" });
  assert.deepEqual(await titles(), ["Jobs", "Old", "Rates", "Speech"]);
  await feed(item(120, "USD", "Jobs moved"));
  assert.deepEqual(await titles(), ["Jobs moved", "Old", "Speech"]);
  assert.equal((await w.one("select at from news where title = 'Speech'")).at.toISOString(), "2099-01-05T13:30:00.000Z");
  await assert.rejects(w.db.query("select save_news('[]')"), /No news/); // an empty answer changes nothing
  assert.equal((await titles()).length, 3);
});

test("only staff add or remove news", async () => {
  await assert.rejects(w.call(w.sam, "staff_news", { p_at: "2099-01-05T13:30", p_currency: "USD", p_title: "Fake" }), /Only staff/);
  await assert.rejects(w.call(w.staff, "staff_news", { p_at: "2099-01-05T13:30", p_currency: "XYZ", p_title: "Fake" }), /currency we trade/);
  const id = async (title) => (await w.one("select id from news where title = $1", [title])).id;
  await assert.rejects(w.call(w.staff, "staff_remove_news", { p_id: await id("Old") }), /added by staff/);
  await w.call(w.staff, "staff_remove_news", { p_id: await id("Speech") });
  await assert.rejects(w.as(w.sam, "select fetch_news()"), /permission denied/);
});

test("funded trades within 5 minutes are found, by currency, and only those the trader made", async () => {
  await w.db.exec("delete from news");
  const id = await w.open("instant");
  await w.earn(id, 100);
  assert.deepEqual(await found(w.staff, id), []);
  await feed(item(4, "USD", "Near"), item(6, "USD", "Far"), item(0, "JPY", "Other"));
  assert.deepEqual(await found(w.staff, id), [{ did: "Closed", title: "Near" }, { did: "Opened", title: "Near" }]);
  assert.deepEqual(await found(w.eve, id), []);
  await w.db.query("update positions set why = 'Stop loss' where account = $1", [id]);
  assert.deepEqual(await found(w.staff, id), [{ did: "Opened", title: "Near" }]);
  const challenge = await w.open("2-step");
  await w.earn(challenge, 100);
  assert.deepEqual(await found(w.staff, challenge), []);
  // What was already paid is not looked at again.
  await w.db.query("insert into payouts (account, trader, profit, amount, wallet, status, tx, created_at) select id, trader, 0, 200, 'wallet-address', 'paid', $2, now() + interval '1 second' from accounts where id = $1", [id, w.tx()]);
  assert.deepEqual(await found(w.staff, id), []);
});
