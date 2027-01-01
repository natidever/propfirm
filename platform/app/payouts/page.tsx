import type { Metadata } from "next";
import { codeOf, nameOf } from "@/components/AccountParts";
import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, Empty, Facts, Field, Section, Shell } from "@/components/ui";
import { getOffer, requireMe, rows, type Account, type Payout } from "@/lib/data";
import { usd, when } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Payouts" };
const STATUS = { requested: ["Being checked", "caution"], paid: ["Paid", "ok"], refused: ["Refused", "danger"] } as const;

export default async function PayoutsPage() {
  const [me, db, { settings: s }] = await Promise.all([requireMe(), createClient(), getOffer()]);
  const [funded, payouts] = await Promise.all([
    rows<Account>(db.from("account_list").select("*").eq("trader", me.id).eq("status", "active").eq("funded", true).order("created_at", { ascending: false })),
    rows<Payout>(db.from("payout_list").select("*").eq("trader", me.id).order("created_at", { ascending: false })),
  ]);
  return (
    <Shell me={me}>
      <div>
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">Payouts</h1>
        <p className="mt-1 max-w-[65ch] text-[0.92rem] text-muted">The first {s.buffer}% of profit stays in the account, and you get {s.share}% of the rest. You can ask {s.first_payout_days} days after funding, once you have traded on {s.first_payout_traded} days, and then every {s.payout_days} days.</p>
      </div>
      <Section title="Ask for a payout">
        {funded.map((a) => {
          const above = Math.max(0, a.balance! - a.size * (1 + a.rules.buffer / 100));
          return (
            <Card key={a.id}>
              <h3 className="text-[1.15rem] font-semibold tracking-[-0.015em]">{nameOf(a)} <span className="ml-1 text-[0.88rem] font-normal text-faint">{codeOf(a.id)}</span></h3>
              <Facts items={[["Balance", usd(a.balance!)], ["Your share now", usd(Math.round(above * a.rules.share) / 100)], ["Smallest payout", usd(a.rules.min_payout)], ["Trading days", a.traded_days]]} />
              <ActionForm fn="request_payout" args={{ p_account: a.id }} label="Request payout"><Field label="Your crypto wallet address" name="p_wallet" minLength={10} /></ActionForm>
            </Card>
          );
        })}
        {!funded.length && <Empty>Payouts open when you have a funded account.</Empty>}
      </Section>
      <Section title="Your payouts">
        {payouts.map((p) => (
          <Card key={p.id}>
            <div className="flex items-start justify-between gap-3"><h3 className="text-[1.15rem] font-semibold">{usd(p.amount)}</h3><Badge tone={STATUS[p.status][1]}>{STATUS[p.status][0]}</Badge></div>
            <Facts items={[["Account", codeOf(p.account)], ["Requested", when(p.created_at)], ["Wallet", p.wallet], ...((p.tx ? [["Transaction", p.tx]] : p.reason ? [["Reason", p.reason]] : []) as [string, string][])]} />
          </Card>
        ))}
        {!payouts.length && <Empty>You have not asked for a payout yet.</Empty>}
      </Section>
    </Shell>
  );
}
