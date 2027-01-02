import type { Metadata } from "next";
import { codeOf, nameOf } from "@/components/AccountParts";
import { Results } from "@/components/Results";
import { Shell } from "@/components/ui";
import { getTrades, requireMe, rows, type Account } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My stats" };

export default async function StatsPage({ searchParams }: PageProps<"/stats">) {
  const [me, query, db] = await Promise.all([requireMe(), searchParams, createClient()]);
  const mine = await rows<Account>(db.from("account_list").select("*").eq("trader", me.id).order("started_at", { ascending: false }));
  return (
    <Shell me={me}>
      <div>
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">My stats</h1>
        <p className="mt-1 text-[0.92rem] text-muted">See what works in your trading. Days are in UTC.</p>
      </div>
      <Results trades={await getTrades(mine.map((a) => a.id))} query={query} path="/stats" accounts={mine.map((a) => [a.id, `${nameOf(a)} ${codeOf(a.id)}`])} />
    </Shell>
  );
}
