import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Badge, Empty, Facts, Field, Section } from "@/components/ui";
import { day, type Certificate, type KindRow } from "@/lib/certificates";
import { requireStaff, rows } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Certificates" };
const MOST = 50;
const EARNED: Record<Certificate["kind"], string> = {
  phase: "A phase is passed (two-step and three-step)", challenge: "The last phase is passed", funded: "The funded account opens after passing", instant: "An instant account opens",
  first_payout: "You mark the first payout as paid", payout: "You mark a later payout as paid", milestone: "Paid payouts together reach an amount below", growth: "You approve account growth",
};

export default async function StaffCertificatesPage({ searchParams }: PageProps<"/staff/certificates">) {
  await requireStaff();
  const [{ find }, db] = await Promise.all([searchParams, createClient()]), wanted = typeof find === "string" ? find.trim().slice(0, 60) : "";
  const all = db.from("certificates").select("*"), number = /^to-[0-9a-f-]+$/i.test(wanted);
  const [kinds, [{ certificate_milestones: steps }], list] = await Promise.all([
    rows<KindRow>(db.from("certificate_kinds").select("*").order("sort")),
    rows<{ certificate_milestones: number[] }>(db.from("settings").select("certificate_milestones")),
    rows<Certificate>((wanted ? (number ? all.eq("id", wanted.toUpperCase()) : all.ilike("name", `%${wanted.replace(/[%_\\]/g, "\\$&")}%`)) : all).order("issued_at", { ascending: false }).limit(MOST)),
  ]);
  return (
    <>
      <Section title="Given certificates">
        <form className="flex flex-wrap items-end gap-3"><Field label="Trader’s name or certificate number" name="find" defaultValue={wanted} required={false} /><button className="btn btn-primary">Find</button></form>
        {list.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-[16px] border border-line">
            {list.map((c) => (
              <li key={c.id}>
                <details className="group">
                  <summary className="flex cursor-pointer flex-wrap items-center gap-x-5 gap-y-1 px-5 py-4 text-[0.92rem] hover:bg-raised"><b className="font-semibold">{c.name}</b><span>{c.title}</span><span className="text-muted">{day(c.at)}</span><span className="ml-auto">{c.revoked_at ? <Badge tone="danger">{c.replaced_by ? "Replaced" : "Revoked"}</Badge> : c.demo ? <Badge tone="caution">Demo</Badge> : <Badge tone="ok">Valid</Badge>}</span></summary>
                  <div className="space-y-5 px-5 pt-2 pb-6">
                    <Facts items={[["Number", c.id], ["Account", <Link key="a" href={`/account/${c.account}`} className="text-link hover:text-link-hover">{c.account_type}</Link>], ...((c.reason ? [["Reason", c.reason]] : []) as [string, string][]), ...((c.replaced_by ? [["New number", c.replaced_by]] : []) as [string, string][])]} />
                    <div className="flex flex-wrap gap-2"><a href={`/certificates/${c.id}`} target="_blank" className="btn btn-sm btn-outline">Open</a><a href={`/certificates/${c.id}?pdf`} className="btn btn-sm btn-outline">Download PDF</a></div>
                    {!c.replaced_by && (
                      <div className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
                        <ActionForm fn="staff_redo_certificate" args={{ p_id: c.id }} label="Make again" tone="outline"><p className="w-full text-[0.88rem] text-muted">Gives a corrected copy with a new number, using the trader’s name as it is now. This one stops being valid.</p><Field label="What was wrong, shown to the trader" name="p_reason" minLength={3} maxLength={300} /></ActionForm>
                        {!c.revoked_at && <ActionForm fn="staff_revoke_certificate" args={{ p_id: c.id }} label="Revoke" tone="danger"><p className="w-full text-[0.88rem] text-muted">Anyone who checks this certificate will see that it is no longer valid.</p><Field label="Reason, shown to the trader" name="p_reason" minLength={3} maxLength={300} /></ActionForm>}
                      </div>
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        ) : <Empty>{wanted ? `Nothing was found for “${wanted}”.` : "No certificates have been given yet."}</Empty>}
        {list.length === MOST && <p className="text-[0.88rem] text-muted">Only the newest {MOST} are shown. Search to find others.</p>}
      </Section>
      <Section title="Texts and conditions">
        <p className="max-w-[65ch] text-[0.92rem] text-muted">Changes are for certificates given after you save. Words in brackets are filled in: {"{size}"} is the account size, {"{model}"} the challenge, {"{amount}"} the money, and {"{phase}"} the phase number. Switching one on does not reach back to earlier results.</p>
        <ActionForm fn="staff_certificates" className="space-y-5">
          <div className="divide-y divide-line rounded-[16px] border border-line px-5">
            {kinds.map((k) => (
              <fieldset key={k.kind} className="grid gap-3 py-5 lg:grid-cols-[200px_210px_minmax(0,1fr)_84px]">
                <legend className="sr-only">{k.title}</legend>
                <p className="text-[0.88rem] text-muted lg:pt-6">{EARNED[k.kind]}</p>
                <label><span className="label">Title</span><input required name={`v:title ${k.kind}`} defaultValue={k.title} minLength={3} maxLength={40} className="field" /></label>
                <label><span className="label">Text</span><textarea required name={`v:body ${k.kind}`} defaultValue={k.body} minLength={10} maxLength={160} rows={2} className="field" /></label>
                <label><span className="label">Given</span><select name={`v:on ${k.kind}`} defaultValue={k.from_at ? "yes" : "no"} className="field"><option value="yes">Yes</option><option value="no">No</option></select></label>
              </fieldset>
            ))}
          </div>
          <label className="block max-w-[520px]"><span className="label">Milestone amounts in dollars, with a semicolon between them</span><input required name="v:milestones" defaultValue={steps.map(Number).join("; ")} className="field" /></label>
          <Submit className="btn btn-primary">Save</Submit>
        </ActionForm>
      </Section>
    </>
  );
}
