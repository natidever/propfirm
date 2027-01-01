import type { Metadata } from "next";
import { codeOf, nameOf, Retry } from "@/components/AccountParts";
import { Card, Empty, Shell } from "@/components/ui";
import { getOffer, requireMe, rows, type Account } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My offers" };

export default async function OffersPage() {
  const [me, db, { settings: s }] = await Promise.all([requireMe(), createClient(), getOffer()]);
  const offers = await rows<Account>(db.from("account_list").select("*").eq("trader", me.id).not("retry_price", "is", null).order("created_at", { ascending: false }));
  return (
    <Shell me={me}>
      <div className="space-y-6">
        <div>
          <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">My offers</h1>
          <p className="mt-1 max-w-[65ch] text-[0.92rem] text-muted">If a challenge fails, you can try it again for {s.retry_discount}% less. A failed funded account can be replaced for {s.replace_discount}% less.</p>
        </div>
        {offers.map((a) => <Card key={a.id}><h2 className="text-[1.15rem] font-semibold tracking-[-0.015em]">{nameOf(a)} <span className="ml-1 text-[0.88rem] font-normal text-faint">{codeOf(a.id)}</span></h2><Retry a={a} demoPay={s.demo_pay} /></Card>)}
        {!offers.length && <Empty>You have no offers now.</Empty>}
      </div>
    </Shell>
  );
}
