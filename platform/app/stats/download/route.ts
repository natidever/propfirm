import { getMe, getTrades, rows } from "@/lib/data";
import { pick } from "@/lib/results";
import { createClient } from "@/lib/supabase/server";
import { pairName } from "@/lib/trading";

/** The chosen closed trades as a table that opens in Excel. Staff can also download one trader's account. */
export async function GET(request: Request) {
  const me = await getMe();
  if (!me) return new Response("Sign in first.", { status: 401 });
  const query = Object.fromEntries(new URL(request.url).searchParams), db = await createClient();
  const ids = /^[0-9a-f-]{36}$/.test(query.account ?? "") ? [query.account] : (await rows<{ id: string }>(db.from("accounts").select("id").eq("trader", me.id))).map((a) => a.id);
  const { trades } = pick(await getTrades(ids), query); // the database only gives trades this person may see
  const lines = trades.map((t) => [t.ticket, t.account.slice(0, 6).toUpperCase(), pairName(t.symbol), t.side === 1 ? "Buy" : "Sell", t.lots, t.opened_at, t.open_price, t.closed_at, t.close_price, t.profit, `"${(t.why ?? "").replaceAll('"', '""')}"`].join(","));
  return new Response(["Ticket,Account,Market,Side,Lots,Opened,Open price,Closed,Close price,Profit in USD,Closed by", ...lines].join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="tradeoriix-trades.csv"', "cache-control": "private, no-store" },
  });
}
