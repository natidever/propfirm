import type { Metadata } from "next";
import { headers } from "next/headers";
import { ActionForm } from "@/components/ActionForm";
import { CopyLink } from "@/components/CopyLink";
import { Badge, Card, Empty, Facts, Field, PAYOUT_STATUS, Section, Shell } from "@/components/ui";
import { getOffer, requireMe, rows, type InvitePayout } from "@/lib/data";
import { usd, when } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { WALLET_FORMAT } from "@/lib/wallets";

export const metadata: Metadata = { title: "Invite friends" };

export default async function InvitePage() {
  const [me, db, { settings: s }, h] = await Promise.all([requireMe(), createClient(), getOffer(), headers()]);
  const [{ data, error }, payouts] = await Promise.all([
    db.rpc("my_invites"),
    rows<InvitePayout>(db.from("invite_payouts").select("*").eq("trader", me.id).order("created_at", { ascending: false })),
  ]);
  if (error) throw new Error(error.message);
  const i = data as { friends: number; purchases: number; earned: number; left: number };
  const waiting = payouts.some((p) => p.status === "requested");
  return (
    <Shell me={me}>
      <div className="space-y-6">
        <div>
          <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">Invite friends</h1>
          <p className="mt-1 max-w-[65ch] text-[0.92rem] text-muted">When someone joins with your link, you earn {s.invite_percent}% of what they pay for every challenge.</p>
        </div>
        <Card>
          <CopyLink link={`${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/i/${me.invite_code}`} />
          <Facts items={[["People joined", i.friends], ["Payments they made", i.purchases], ["Earned in total", usd(i.earned)], ["Ready to take out", usd(i.left)]]} />
        </Card>
      </div>
      <Section title="Take out your money">
        {waiting ? <Empty>We are checking your last request.</Empty>
          : i.left >= s.min_invite_payout ? <Card><ActionForm fn="request_invite_payout" label={`Request ${usd(i.left)}`}><Field label="Your USDT wallet, on Tron or BNB Chain" name="p_wallet" {...WALLET_FORMAT} /></ActionForm></Card>
          : <Empty>You can ask for your money once you have {usd(s.min_invite_payout)}.</Empty>}
        {payouts.map((p) => (
          <Card key={p.id}>
            <div className="flex items-start justify-between gap-3"><h3 className="text-[1.15rem] font-semibold">{usd(p.amount)}</h3><Badge tone={PAYOUT_STATUS[p.status][1]}>{PAYOUT_STATUS[p.status][0]}</Badge></div>
            <Facts items={[["Requested", when(p.created_at)], ["Wallet", p.wallet], ...((p.tx ? [["Transaction", p.tx]] : p.reason ? [["Reason", p.reason]] : []) as [string, string][])]} />
          </Card>
        ))}
      </Section>
    </Shell>
  );
}
