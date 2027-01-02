// Stand-in for the few Supabase endpoints this app uses, over a temporary database. For the demo and tests only.
import { createServer } from "node:http";
import { createDb } from "./db.mjs";

export async function startFake(port) {
  const { db, as } = await createDb();
  const passwords = new Map();
  const lit = (v) => (v === null ? "null" : typeof v === "object" ? lit(JSON.stringify(v)) : `'${String(v).replaceAll("'", "''")}'`);
  const name = (v) => { if (!/^[a-z_]+$/.test(v)) throw new Error("bad name"); return v; };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const user = (id, email) => ({ id, email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() });
  const session = (id, email) => {
    const exp = Math.floor(Date.now() / 1000) + 86400;
    return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, email, exp, role: "authenticated", aud: "authenticated" })}.${b64("demo")}`, token_type: "bearer", expires_in: 86400, expires_at: exp, refresh_token: id, user: user(id, email) };
  };
  const signUp = async (email, password, data) => {
    const { rows } = await db.query("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [email, data]);
    passwords.set(email, { id: rows[0].id, password });
    return rows[0].id;
  };
  const claims = (req) => { try { return JSON.parse(Buffer.from(req.headers.authorization.split(".")[1], "base64url")); } catch { return {}; } };

  const handle = async (req, body) => {
    const url = new URL(req.url, "http://x"), path = url.pathname, me = claims(req);
    if (path === "/auth/v1/signup") return [200, session(await signUp(body.email, body.password, body.data), body.email)];
    if (path === "/auth/v1/token") {
      const u = passwords.get(body.email);
      return u?.password === body.password ? [200, session(u.id, body.email)] : [400, { error_code: "invalid_credentials", msg: "Invalid login credentials" }];
    }
    if (path === "/auth/v1/user") return me.sub ? [200, user(me.sub, me.email)] : [401, { msg: "no session" }];
    if (path === "/auth/v1/logout") return [204];
    if (path.startsWith("/rest/v1/rpc/")) {
      const args = Object.entries(body).map(([k, v]) => `${name(k)} => ${lit(v)}`).join(", ");
      const fn = `public.${name(path.slice(13))}(${args})`;
      const [{ v }] = await as(me.sub, /^public\.(leaderboard|shown_partners)\(/.test(fn) ? `select coalesce(json_agg(x), '[]') v from ${fn} x` : `select to_json(${fn}) v`);
      return v === null ? [204] : [200, v];
    }
    if (path.startsWith("/rest/v1/")) {
      let where = "true", order = "";
      for (const [k, v] of url.searchParams) {
        if (k === "order") order = " order by " + v.split(",").map((o) => `${name(o.split(".")[0])}${o.endsWith(".desc") ? " desc" : ""}`).join(", ");
        else if (!["select", "limit", "offset"].includes(k)) where += v === "is.null" ? ` and ${name(k)} is null` : v === "not.is.null" ? ` and ${name(k)} is not null` : v.startsWith("ilike.") ? ` and ${name(k)} ilike ${lit(v.slice(6))}` : v.startsWith("like.") ? ` and ${name(k)} like ${lit(v.slice(5))}` : v.startsWith("gt.") ? ` and ${name(k)} > ${lit(v.slice(3))}` : v.startsWith("in.") ? ` and ${name(k)} in (${v.slice(4, -1).split(",").map(lit).join(",")})` : ` and ${name(k)} = ${lit(v.replace(/^eq\./, ""))}`;
      }
      const account = url.searchParams.get("select")?.includes("accounts(") ? ", (select to_json(a) from public.accounts a where a.id = t.account) accounts" : url.searchParams.get("select")?.includes("traders(") ? ", (select to_json(r) from public.traders r where r.id = t.trader) traders" : "";
      const limit = Number(url.searchParams.get("limit")) || 1000;
      const [{ v }] = await as(me.sub, `select coalesce(json_agg(x), '[]') v from (select t.*${account} from public.${name(path.slice(9))} t where ${where}${order} limit ${limit} offset ${Number(url.searchParams.get("offset")) || 0}) x`);
      return [200, v];
    }
    const file = path.match(/^\/storage\/v1\/object\/(sign\/)?identity\/(.+)$/);
    if (file?.[1]) return (await as(me.sub, "select 1 from storage.objects where name = $1", [file[2]])).length ? [200, { signedURL: `/object/file/${file[2]}` }] : [400, { message: "not found" }];
    if (file) { await as(me.sub, "insert into storage.objects values ('identity', $1)", [file[2]]); return [200, { Key: file[2], Id: file[2] }]; }
    return [404, { message: path }];
  };

  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const server = createServer(async (req, res) => {
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const [status, json] = await handle(req, raw && req.headers["content-type"]?.includes("json") ? JSON.parse(raw) : {}).catch((e) => [400, { code: e.code ?? "XX000", message: e.message, msg: e.message }]);
    res.writeHead(status, { "content-type": "application/json", ...cors }).end(json === undefined ? undefined : JSON.stringify(json));
  });
  await new Promise((done) => server.listen(port, "127.0.0.1", done));

  await db.exec("update settings set pay_to = 'DEMO ONLY: no real wallet, do not send money'");
  const staff = await signUp("staff@demo.test", "demo-password", { full_name: "Demo Staff", country: "AE" });
  await db.query("update traders set is_staff = true where id = $1", [staff]);
  const sam = await signUp("sam@demo.test", "demo-password", { full_name: "Sam Demo", country: "AE" });
  await as(sam, "select buy('2-step', 100000, 'demo-payment-0001')");
  await as(staff, "select staff_start(id) from accounts");
  // Supabase Cron does this on the real site.
  const clock = setInterval(() => db.exec("select tick(); select issue_certificates()").catch((e) => console.error(e.message)), 1000);
  return { db, server, clock };
}
