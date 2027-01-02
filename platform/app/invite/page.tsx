import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { CopyLink } from "@/components/CopyLink";
import { Badge, Card, Empty, Facts, Field, Numbers, PAYOUT_STATUS, Section } from "@/components/ui";
import { countryName } from "@/lib/countries";
import { getOffer, requireMe, rows, siteUrl, type InvitePayout, type InviteReport } from "@/lib/data";
import { usd, when } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { WALLET_FORMAT } from "@/lib/wallets";

export const metadata: Metadata = { title: "Partner program" };
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const SHAPES = [["square", "Square, for a post"], ["wide", "Wide, for X and Facebook"], ["story", "Tall, for a story"]];

export default async function InvitePage() {
  const [me, db, { settings: s }, site] = await Promise.all([requireMe(), createClient(), getOffer(), siteUrl()]);
  const [totals, details, payouts] = await Promise.all([
    db.rpc("my_invites"), db.rpc("invite_report"),
    rows<InvitePayout>(db.from("invite_payouts").select("*").eq("trader", me.id).order("created_at", { ascending: false })),
  ]);
  if (totals.error || details.error) throw new Error((totals.error ?? details.error)!.message);
  const i = totals.data as { friends: number; purchases: number; earned: number; left: number }, r = details.data as InviteReport;
  const waiting = payouts.some((p) => p.status === "requested"), most = Math.max(1, ...r.months.map((m) => Number(m.earned)));
  return (
    <>
      <div className="space-y-6">
        <p className="max-w-[65ch] text-[0.92rem] text-muted">When someone joins with your link, you earn {r.percent}% of what they pay for every challenge.</p>
        <CopyLink link={`${site}/i/${me.invite_code}`} />
        <Numbers items={[["Link opened", r.visits], ["People joined", i.friends], ["Payments they made", i.purchases], ["Earned in total", usd(i.earned)], ["Ready to take out", usd(i.left)]]} />
      </div>
      <Section title="Last six months">
        <div className="overflow-x-auto rounded-[16px] border border-line">
          <table className="data-table">
            <thead><tr><th>Month</th><th className="text-right!">Link opened</th><th className="text-right!">Joined</th><th className="text-right!">Payments</th><th className="w-[30%]"><span className="sr-only">Earned, as a bar</span></th><th className="text-right!">Earned</th></tr></thead>
            <tbody>{r.months.map((m) => <tr key={m.month} className="whitespace-nowrap"><td className="font-semibold">{monthName(m.month)}</td><td className="text-right">{m.visits}</td><td className="text-right">{m.joined}</td><td className="text-right">{m.purchases}</td><td aria-hidden><div className="h-4 rounded-r-[4px] bg-link" style={{ width: `${(Number(m.earned) / most) * 100}%` }} /></td><td className="text-right font-semibold">{usd(Number(m.earned))}</td></tr>)}</tbody>
          </table>
        </div>
      </Section>
      <Section title="People who joined">
        {r.people.length ? (
          <>
            <div className="overflow-x-auto rounded-[16px] border border-line">
              <table className="data-table">
                <thead><tr><th>Name</th><th>Country</th><th>Joined</th><th className="text-right!">Payments</th><th className="text-right!">You earned</th></tr></thead>
                <tbody>{r.people.map((p, k) => <tr key={k} className="whitespace-nowrap"><td className="font-semibold">{p.name}</td><td className="text-muted">{p.country && countryName(p.country)}</td><td className="text-muted">{when(p.joined).split(",")[0]}</td><td className="text-right">{p.purchases}</td><td className="text-right font-semibold">{usd(Number(p.earned))}</td></tr>)}</tbody>
              </table>
            </div>
            {i.friends > r.people.length && <p className="text-[0.88rem] text-muted">The newest {r.people.length} of {i.friends} people.</p>}
          </>
        ) : <Empty>Nobody has joined with your link yet. Share it, or use one of the pictures below.</Empty>}
      </Section>
      <Section title="Your discount codes">
        {r.codes.length ? <ul className="divide-y divide-line rounded-[16px] border border-line px-5">{r.codes.map((c) => <li key={c.code} className="flex flex-wrap items-center gap-x-8 gap-y-2 py-4"><Facts items={[["Code", c.code], ["Discount", `${c.percent}%`], ["Used", c.max_uses ? `${c.used} of ${c.max_uses}` : c.used], ["Last day", c.ends_on ?? "No end"]]} />{c.stopped && <span className="ml-auto"><Badge tone="danger">Stopped</Badge></span>}</li>)}</ul>
          : <Empty>A new buyer who uses your code is connected to you, even without your link. <Link href="/contact" className="font-semibold text-link hover:text-link-hover">Ask us for a code</Link> with the name you want.</Empty>}
      </Section>
      <Section title="Pictures to share">
        <p className="max-w-[65ch] text-[0.92rem] text-muted">The code on each picture opens your link.</p>
        <ul className="flex flex-wrap items-end gap-6">{SHAPES.map(([shape, name]) => (
          <li key={shape} className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- made for this person only, so it must not be cached by the image server */}
            <img src={`/invite/picture/${shape}`} alt={`Advert with your link. ${name}`} loading="lazy" className="h-[240px] w-auto rounded-[16px] border border-line bg-navy" />
            <a href={`/invite/picture/${shape}`} download={`tradeoriix-${shape}.png`} className="btn btn-sm btn-outline">{name}</a>
          </li>
        ))}</ul>
      </Section>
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
    </>
  );
}
