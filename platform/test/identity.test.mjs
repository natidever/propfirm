// Identity documents, names and messages to the team.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { createWorld } from "./world.mjs";

let w;
before(async () => { w = await createWorld(); });
const upload = async (who, folder = who, name = randomUUID()) => { await w.as(who, "insert into storage.objects values ('identity', $1)", [`${folder}/${name}`]); return `${folder}/${name}`; };
const send = (who, files) => w.call(who, "send_identity", { p_values: JSON.stringify(files) });
const trader = (id) => w.one("select full_name, identity_ok, identity_sent is not null as waiting, identity_reason from traders where id = $1", [id]);

test("only the owner can add documents, and only staff can open them", async () => {
  const front = await upload(w.sam), selfie = await upload(w.sam);
  await assert.rejects(upload(w.eve, w.sam), /row-level security/);
  await assert.rejects(upload(w.sam, w.sam, "../x"), /row-level security/);
  await assert.rejects(upload(null, w.sam), /row-level security/);
  for (const [who, n] of [[w.staff, 2], [w.sam, 0], [w.eve, 0], [null, 0]]) assert.equal((await w.as(who, "select * from storage.objects")).length, n);
  await assert.rejects(send(w.eve, { front, selfie }), /did not arrive/);
  await assert.rejects(send(w.sam, { front }), /did not arrive/);
  await assert.rejects(send(w.sam, { front, selfie: `${w.sam}/${randomUUID()}` }), /did not arrive/);
  await send(w.sam, { front, back: "", selfie });
  assert.equal((await trader(w.sam)).waiting, true);
  await assert.rejects(send(w.sam, { front, selfie }), /already checking/);
  await assert.rejects(upload(w.sam), /row-level security/); // nothing can be added while staff look
});

test("staff refuse with a reason, the trader sends again, and staff approve", async () => {
  await assert.rejects(w.call(w.sam, "staff_refuse_identity", { p_trader: w.sam, p_reason: "It is fine" }), /Only staff/);
  await assert.rejects(w.call(w.staff, "staff_refuse_identity", { p_trader: w.sam, p_reason: " " }), /Write a reason/);
  await w.call(w.staff, "staff_refuse_identity", { p_trader: w.sam, p_reason: "The photo is not clear." });
  assert.deepEqual(await trader(w.sam), { full_name: "Sam Test", identity_ok: false, waiting: false, identity_reason: "The photo is not clear." });
  await w.call(w.sam, "set_name", { p_name: "  Samuel   Test " });
  await send(w.sam, { front: await upload(w.sam), selfie: await upload(w.sam) });
  await assert.rejects(w.call(w.sam, "set_name", { p_name: "Someone Else" }), /cannot change/);
  await w.identity(true);
  assert.deepEqual(await trader(w.sam), { full_name: "Samuel Test", identity_ok: true, waiting: false, identity_reason: null });
  await assert.rejects(w.call(w.sam, "set_name", { p_name: "Someone Else" }), /cannot change/);
  await assert.rejects(send(w.sam, {}), /already checked/);
  await assert.rejects(w.call(w.staff, "staff_refuse_identity", { p_trader: w.sam, p_reason: "Too late" }), /no documents/);
});

test("one person cannot fill the storage", async () => {
  for (let i = 0; i < 30; i++) await upload(w.eve);
  await assert.rejects(upload(w.eve), /row-level security/);
});

test("messages: from visitors and traders, read by staff only, with a daily limit", async () => {
  const write = (who, args) => w.call(who, "send_message", { p_body: "When do payouts arrive?", ...args });
  await write(null, { p_email: " Visitor@X.test " });
  await write(w.sam, { p_email: "someone-else@x.test" }); // a trader's own address is used
  assert.deepEqual((await w.as(w.staff, "select email, trader from messages order by id")), [{ email: "visitor@x.test", trader: null }, { email: "sam@x.test", trader: w.sam }]);
  await assert.rejects(write(null, { p_email: "nope" }), /email address/);
  await assert.rejects(write(null, {}), /email address/);
  await assert.rejects(write(w.sam, { p_body: "Hi" }), /a little more/);
  assert.equal((await w.as(w.sam, "select * from messages")).length, 0);
  await assert.rejects(w.as(null, "select * from messages"), /permission denied/);
  for (let i = 0; i < 4; i++) await write(w.sam, {});
  await assert.rejects(write(w.sam, {}), /several messages/);
  await write(w.eve, {});
  await w.db.exec("insert into messages (email, body) select 'robot' || n || '@x.test', 'Buy my product' from generate_series(1, 200) n");
  await assert.rejects(write(null, { p_email: "new@x.test" }), /several messages/);
  await write(w.eve, {}); // visitors never block traders
  const { id } = await w.one("select min(id) id from messages");
  await assert.rejects(w.call(w.sam, "staff_message_done", { p_id: id }), /Only staff/);
  await w.call(w.staff, "staff_message_done", { p_id: id });
  assert.equal((await w.one("select done from messages where id = $1", [id])).done, true);
});
