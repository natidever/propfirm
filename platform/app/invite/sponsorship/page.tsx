import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { PartnerLevels } from "@/components/PartnerLevels";
import { Badge, Card, Empty, Facts, Field, Gauge, Section } from "@/components/ui";
import { requireMe, rows, type Benefit, type InviteReport, type Partner, type PartnerLevel } from "@/lib/data";
import { usd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sponsorship" };
const STATUS = { due: ["Being checked", "caution"], given: ["Given", "ok"], skipped: ["Not given", "danger"] } as const;

export default async function SponsorshipPage() {
  const [me, db] = await Promise.all([requireMe(), createClient()]);
  const [levels, [p], benefits, report] = await Promise.all([
    rows<PartnerLevel>(db.from("partner_levels").select("*").order("level")), rows<Partner>(db.from("partners").select("*").eq("trader", me.id)),
    rows<Benefit>(db.from("partner_benefits").select("*").eq("trader", me.id).order("id", { ascending: false })), db.rpc("invite_report"),
  ]);
  if (report.error) throw new Error(report.error.message);
  const r = report.data as InviteReport, active = p?.status === "active", next = active ? levels.find((l) => l.level === p.level! + 1) : undefined;
  return (
    <>
      {active ? (
        <Section title={`You are ${/^[aeiou]/i.test(levels[p.level! - 1].name) ? "an" : "a"} ${levels[p.level! - 1].name}`}>
          <div className="space-y-6 rounded-[16px] border border-line p-5 sm:p-6">
            <Facts items={[["Channel", p.channel], ["Your commission", `${r.percent}%`], ["Paying traders", r.paying]]} />
            {next && <div className="max-w-[520px]"><Gauge label={`To ${next.name}`} value={`${r.paying} of ${next.needs}`} share={next.needs ? r.paying / next.needs : 1} color="bg-ok" hint={r.paying >= next.needs ? "You have enough. Our team looks at your partnership next." : "Traders who paid for a challenge. Our team decides about the next level."} /></div>}
          </div>
        </Section>
      ) : p?.status === "applied" ? <Empty>We received your application for {p.channel}. We will look at it and show the answer here.</Empty> : null}
      {benefits.length > 0 && (
        <Section title="Your benefits">
          <ul className="divide-y divide-line rounded-[16px] border border-line px-5">{benefits.map((b) => <li key={b.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-4"><span className="font-semibold">{b.kind === "money" ? `Payment of ${usd(b.amount)}` : `Free ${usd(b.amount)} challenge`}</span><span className="text-[0.92rem] text-muted">{b.period === "once" ? "One time" : new Date(`${b.period}-01`).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</span>{b.account && <Link href={`/account/${b.account}`} className="text-[0.92rem] font-semibold text-link hover:text-link-hover">Open account</Link>}<span className="ml-auto"><Badge tone={STATUS[b.status][1]}>{STATUS[b.status][0]}</Badge></span>{b.reason && <p className="w-full text-[0.88rem] text-muted">{b.reason}</p>}</li>)}</ul>
          <p className="text-[0.88rem] text-muted">Payments go to your partner money, on the <Link href="/invite" className="font-semibold text-link hover:text-link-hover">Affiliate</Link> page.</p>
        </Section>
      )}
      <Section title="The four levels"><PartnerLevels levels={levels} mine={active ? p.level : null} /></Section>
      {(!p || p.status === "refused" || p.status === "stopped") && (
        <Section title="Apply">
          {p?.reason && <p className="rounded-[12px] bg-danger-soft px-4 py-3 text-[0.92rem] text-danger">{p.status === "refused" ? "We did not accept your last application: " : "Your partnership ended: "}{p.reason}</p>}
          <Card>
            <p className="max-w-[65ch] text-[0.92rem] text-muted">Tell us about your channel or community. Our team reads every application and chooses partners itself.</p>
            <ActionForm fn="apply_partner" label="Send application" done="Sent.">
              <Field label="Name of your channel or community" name="p_channel" minLength={2} maxLength={60} />
              <Field label="Link to it" name="p_link" type="url" placeholder="https://" maxLength={200} />
              <label className="w-full"><span className="label">Who follows you, how many people, and what you would do with us</span><textarea required name="p_audience" minLength={10} maxLength={1000} rows={4} className="field" /></label>
            </ActionForm>
          </Card>
        </Section>
      )}
    </>
  );
}
