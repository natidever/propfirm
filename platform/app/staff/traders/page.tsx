import type { Metadata } from "next";
import Link from "next/link";
import { codeOf, nameOf, stageOf, StatusBadge } from "@/components/AccountParts";
import { Badge, Card, Empty, Facts } from "@/components/ui";
import { countryName } from "@/lib/countries";
import { requireStaff, rows, type Account, type TraderRow } from "@/lib/data";
import { usd, when } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Traders" };
const MOST = 50;

export default async function TradersPage({ searchParams }: PageProps<"/staff/traders">) {
  const [, { q }, db] = await Promise.all([requireStaff(), searchParams, createClient()]);
  const wanted = typeof q === "string" ? q.trim().slice(0, 100) : "";
  let query = db.from("trader_list").select("*");
  if (wanted) query = query.like("search", `%${wanted.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`);
  const traders = await rows<TraderRow>(query.order("created_at", { ascending: false }).limit(MOST));
  const accounts = traders.length ? await rows<Account>(db.from("account_list").select("*").in("trader", traders.map((t) => t.id)).order("created_at", { ascending: false })) : [];
  return (
    <div className="space-y-4">
      <form role="search" className="flex flex-wrap items-end gap-3">
        <label className="min-w-[220px] flex-1"><span className="label">Name, email or account number</span><input key={wanted} type="search" name="q" defaultValue={wanted} maxLength={100} autoComplete="off" className="field" /></label>
        <button className="btn btn-primary">Search</button>
        {wanted && <Link href="/staff/traders" className="btn btn-outline">Show all</Link>}
      </form>
      {traders.map((t) => {
        const mine = accounts.filter((a) => a.trader === t.id);
        return (
          <Card key={t.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[1.05rem] font-semibold tracking-[-0.01em]">{t.full_name}</h2>
                <p className="text-[0.85rem] break-words text-muted">{t.email}{t.country && ` · ${countryName(t.country)}`}</p>
              </div>
              <Badge tone={t.identity_ok ? "ok" : "caution"}>{t.identity_ok ? "Identity checked" : "Identity not checked"}</Badge>
            </div>
            <Facts items={[["Paid to us", usd(t.paid_in)], ["Paid out", usd(t.paid_out)], ["Joined", when(t.created_at)]]} />
            {mine.length > 0 && (
              <ul className="divide-y divide-line border-t border-line text-[0.92rem]">
                {mine.map((a) => (
                  <li key={a.id} className="last:-mb-3">
                    <Link href={`/account/${a.id}`} className="-mx-2 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-[10px] px-2 py-3 hover:bg-raised">
                      <b className="font-semibold">{nameOf(a)}</b><span className="text-faint">{codeOf(a.id)}</span>
                      <span className="mr-auto text-muted">{stageOf(a)}</span>
                      {a.status === "active" && <span>Equity {usd(a.equity!)}</span>}
                      <StatusBadge a={a} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}
      {!traders.length && <Empty>{wanted ? `Nobody was found for “${wanted}”. Try part of the name or email.` : "Nobody has joined yet."}</Empty>}
      {traders.length === MOST && <p className="text-[0.9rem] text-muted">Only the newest {MOST} are shown. Search to find others.</p>}
    </div>
  );
}
