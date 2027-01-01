import type { Metadata } from "next";
import { Results } from "@/components/Results";
import { Shell } from "@/components/ui";
import { getTrades, requireMe, rows } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My stats" };

export default async function StatsPage({ searchParams }: PageProps<"/stats">) {
  const [me, { month }, db] = await Promise.all([requireMe(), searchParams, createClient()]);
  const mine = await rows<{ id: string }>(db.from("accounts").select("id").eq("trader", me.id));
  return (
    <Shell me={me}>
      <div>
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">My stats</h1>
        <p className="mt-1 text-[0.92rem] text-muted">All your accounts together. Days are in UTC.</p>
      </div>
      <Results trades={await getTrades(mine.map((a) => a.id))} month={month} path="/stats" />
    </Shell>
  );
}
