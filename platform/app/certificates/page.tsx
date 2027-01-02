import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Empty, Section, Shell } from "@/components/ui";
import { day, getCertificates, type Certificate, type KindRow } from "@/lib/certificates";
import { requireMe, rows } from "@/lib/data";
import { usd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Certificates" };
/** When each one is given. The same rules as issue_certificates in the database. */
const WHEN: Record<Certificate["kind"], string> = {
  phase: "When you pass a phase of a two-step or three-step challenge", challenge: "When you pass the last phase", funded: "When your funded account opens", instant: "When your instant account opens",
  first_payout: "When we pay your first payout", payout: "When we pay each later payout", milestone: "When your payouts together reach", growth: "When your funded account grows",
};

export default async function CertificatesPage() {
  const [me, db] = await Promise.all([requireMe(), createClient()]);
  const [list, kinds, [{ certificate_milestones: steps }]] = await Promise.all([getCertificates(me.id), rows<KindRow>(db.from("certificate_kinds").select("*").order("sort")), rows<{ certificate_milestones: number[] }>(db.from("settings").select("certificate_milestones"))]);
  const offered = kinds.filter((k) => k.from_at), amounts = new Intl.ListFormat("en-GB", { type: "disjunction" }).format(steps.map((n) => usd(Number(n))));
  return (
    <Shell me={me}>
      <div className="space-y-6">
        <div>
          <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">Certificates</h1>
          <p className="mt-1 max-w-[65ch] text-[0.92rem] text-muted">They appear here by themselves, about a minute after you earn them. Anyone can scan the code on a certificate to check that it is real.</p>
        </div>
        {list.length ? (
          <ul className="grid gap-x-6 gap-y-10 md:grid-cols-2">
            {list.map((c) => (
              <li key={c.id} className="space-y-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- made for this trader only, so it must not be cached by the image server */}
                <a href={`/certificates/${c.id}`} target="_blank" className="block"><img src={`/certificates/${c.id}`} alt={`${c.title}, ${c.account_type}. Opens the full picture.`} width={1414} height={1000} loading="lazy" className={`h-auto w-full rounded-[16px] border border-line bg-navy ${c.revoked_at ? "opacity-50" : ""}`} /></a>
                <div className="flex items-start justify-between gap-3">
                  <div><h2 className="font-semibold">{c.title}</h2><p className="text-[0.88rem] text-muted">{c.account_type}, {day(c.at)}</p></div>
                  {c.revoked_at ? <Badge tone="danger">{c.replaced_by ? "Replaced" : "Revoked"}</Badge> : c.demo ? <Badge tone="caution">Demo</Badge> : <Badge tone="ok">Valid</Badge>}
                </div>
                {c.revoked_at ? <p className="text-[0.88rem] text-muted">{c.reason}</p> : (
                  <div className="flex flex-wrap gap-2"><a href={`/certificates/${c.id}?pdf`} className="btn btn-sm btn-primary">Download PDF</a><a href={`/certificates/${c.id}`} download={`${c.id}.png`} className="btn btn-sm btn-outline">Download picture</a><Link href={`/verify/${c.id}`} className="btn btn-sm btn-outline">Public page to share</Link></div>
                )}
              </li>
            ))}
          </ul>
        ) : <Empty>You have no certificates yet. Below you can see what earns one.</Empty>}
      </div>
      <Section title="What you can earn">
        <dl className="divide-y divide-line rounded-[16px] border border-line px-5">{offered.map((k) => <div key={k.kind} className="gap-6 py-3.5 text-[0.92rem] sm:grid sm:grid-cols-[220px_minmax(0,1fr)]"><dt className="font-semibold">{k.title.replace(" {phase}", "")}</dt><dd className="text-muted">{WHEN[k.kind]}{k.kind === "milestone" && ` ${amounts}`}</dd></div>)}</dl>
        <p className="text-[0.88rem] text-muted">Did someone give you a certificate? <Link href="/verify" className="font-semibold text-link hover:text-link-hover">Check if it is real</Link></p>
      </Section>
    </Shell>
  );
}
