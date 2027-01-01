// A firm with staff and two traders, and prices the test controls.
import { createDb } from "./db.mjs";

export async function createWorld() {
  const { db, as, join } = await createDb();
  const [staff, sam, eve] = [await join("staff@x.test"), await join("sam@x.test"), await join("eve@x.test")];
  await db.query("update traders set is_staff = true where id = $1", [staff]);
  await db.exec("update settings set pay_to = 'test wallet', max_total = 1e9");
  let n = 0;
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const numbers = (row) => row && Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v]));
  const w = {
    db, as, join, staff, sam, eve, one,
    tx: () => `transaction-${++n}`,
    account: async (id) => numbers(await one("select * from account_list where id = $1", [id])),
    trade: async (ticket) => numbers(await one("select * from positions where ticket = $1", [ticket])),
    lastTrade: async (id) => numbers(await one("select * from positions where account = $1 order by ticket desc limit 1", [id])),
    order: async (id) => numbers(await one("select * from orders where account = $1 order by ticket desc limit 1", [id])),
    /** Sets a price without running the engine. */
    price: (symbol, bid) => db.query("update symbols set bid = round($2::numeric, digits), ask = round($2::numeric, digits) + spread, mid = $2::float8 where symbol = $1", [symbol, bid]),
    fresh: () => db.exec("update symbols set at = now()"),
    engine: () => db.exec("select run_engine()"),
    move: async (symbol, bid) => { await w.price(symbol, bid); await w.fresh(); await w.engine(); },
    reset: async () => { for (const [s, b] of [["EURUSD", 1.1], ["GBPUSD", 1.28], ["USDJPY", 150], ["EURGBP", 0.859]]) await w.price(s, b); await w.fresh(); },
    /** Calls a function by argument name, as the website does. */
    call: async (who, fn, args) => {
      const keys = Object.keys(args);
      return (await as(who, `select ${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) v`, Object.values(args)))[0].v;
    },
    buyPlan: async (plan, size = 100000) => {
      await w.call(sam, "buy", { p_plan: plan, p_size: size, p_tx: w.tx() });
      return (await one("select id from accounts order by created_at desc limit 1")).id;
    },
    start: (id) => w.call(staff, "staff_start", { p_account: id }),
    open: async (plan, size) => { await w.reset(); const id = await w.buyPlan(plan, size); await w.start(id); return id; },
    trade1: (id, side = 1, lots = 1, symbol = "EURUSD", more = {}) => w.call(sam, "open_trade", { p_account: id, p_symbol: symbol, p_side: side, p_lots: lots, ...more }),
    /** Makes or loses an exact amount with one closed EUR/USD trade. */
    earn: async (id, usd) => {
      await w.reset();
      await w.trade1(id);
      await w.price("EURUSD", 1.1001 + usd / 100000);
      const { ticket } = await w.lastTrade(id);
      await w.call(sam, "close_trade", { p_ticket: ticket });
      await w.reset();
    },
    /** Lets days pass for one account. */
    age: (id, days) => db.query("update accounts set started_at = started_at - make_interval(days => $2), day = day - $2::int, traded_on = traded_on - $2::int where id = $1", [id, days]),
    identity: (ok) => w.call(staff, "staff_identity", { p_trader: sam, p_ok: ok }),
  };
  await db.exec("select tick()"); // starts the current candle
  await w.reset();
  return w;
}
