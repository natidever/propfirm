import type { Metadata } from "next";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Badge, Card, Empty, Facts, Field, Section } from "@/components/ui";
import { countryName } from "@/lib/countries";
import { requireStaff, rows, type BenefitRow, type PartnerLevel, type PartnerRow } from "@/lib/data";
import { usd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Partners" };

function LevelForm({ p, levels }: { p: PartnerRow; levels: PartnerLevel[] }) {
  return (
    <ActionForm fn="staff_partner" args={{ p_trader: p.trader }} label={p.status === "active" ? "Save level" : "Accept"}>
      <label className="min-w-[200px] flex-1"><span className="label">Level</span><select name="p_level" defaultValue={p.level ?? 1} className="field">{levels.map((l) => <option key={l.level} value={l.level}>{l.level}. {l.name}</option>)}</select></label>
      <Field label="Own commission in % (empty: the level’s)" name="p_percent" type="number" min={0} max={50} step="0.01" defaultValue={p.percent ?? ""} required={false} />
      <label className="flex w-full items-center gap-3 text-[0.92rem]"><input type="checkbox" name="p_agreement" value="yes" className="check" />We have a signed agreement (needed for level 4)</label>
    </ActionForm>
  );
}

const Person = ({ p }: { p: PartnerRow }) => <div><h3 className="text-[1.05rem] font-semibold tracking-[-0.01em]">{p.channel}</h3><p className="text-[0.85rem] break-words text-muted">{p.full_name}, {p.email}{p.country && `, ${countryName(p.country)}`}</p><a href={p.link} target="_blank" rel="noreferrer nofollow" className="text-[0.9rem] font-semibold break-all text-link hover:text-link-hover">{p.link}</a></div>;
const End = ({ p }: { p: PartnerRow }) => <ActionForm fn="staff_end_partner" args={{ p_trader: p.trader }} label={p.status === "active" ? "End partnership" : "Refuse"} tone="danger"><Field label="Reason, shown to the partner" name="p_reason" minLength={3} maxLength={300} /></ActionForm>;

export default async function StaffPartnersPage() {
  await requireStaff();
  const db = await createClient();
  const [levels, partners, dues] = await Promise.all([
    rows<PartnerLevel>(db.from("partner_levels").select("*").order("level")), rows<PartnerRow>(db.from("partner_list").select("*").in("status", ["applied", "active"]).order("applied_at")),
    rows<BenefitRow>(db.from("benefit_list").select("*").eq("status", "due").order("id")),
  ]);
  const applied = partners.filter((p) => p.status === "applied"), active = partners.filter((p) => p.status === "active").sort((a, b) => b.level! - a.level!);
  return (
    <>
      <Section title={`Applications (${applied.length})`}>
        {applied.map((p) => <Card key={p.trader}><Person p={p} /><p className="max-w-[70ch] break-words whitespace-pre-wrap">{p.audience}</p><Facts items={[["People invited", p.friends], ["Paying traders", p.paying]]} /><LevelForm p={p} levels={levels} /><End p={p} /></Card>)}
        {!applied.length && <Empty>No applications are waiting.</Empty>}
      </Section>
      <Section title={`Benefits to approve (${dues.length})`}>
        <p className="max-w-[65ch] text-[0.92rem] text-muted">Nothing is given until you approve it. Money is added to the partner’s balance, and they ask for it like any affiliate. A free challenge opens at once, and its payouts are real if they pass.</p>
        {dues.map((b) => (
          <Card key={b.id}>
            <div><h3 className="text-[1.05rem] font-semibold tracking-[-0.01em]">{b.kind === "money" ? `${usd(b.amount)} payment` : `Free ${usd(b.amount)} challenge`} for {b.channel}</h3><p className="text-[0.85rem] break-words text-muted">{b.full_name}, {b.email}, level {b.level}, {b.period === "once" ? "one time" : `for ${b.period}`}</p></div>
            <div className="grid items-end gap-x-10 gap-y-4 lg:grid-cols-[auto_minmax(0,1fr)]"><ActionForm fn="staff_benefit" args={{ p_id: String(b.id), p_ok: "true" }} label="Approve" /><ActionForm fn="staff_benefit" args={{ p_id: String(b.id), p_ok: "false" }} label="Do not give" tone="danger"><Field label="Reason, shown to the partner" name="p_reason" minLength={3} maxLength={300} /></ActionForm></div>
          </Card>
        ))}
        {!dues.length && <Empty>No benefits are waiting. New ones appear on the first day of each month.</Empty>}
      </Section>
      <Section title={`Partners (${active.length})`}>
        {active.map((p) => (
          <Card key={p.trader}>
            <div className="flex items-start justify-between gap-4"><Person p={p} /><Badge tone="ok">{levels[p.level! - 1].name}</Badge></div>
            <Facts items={[["People invited", p.friends], ["Paying traders", p.paying], ["Commission", `${p.pays}%`], ["Earned in total", usd(p.earned)], ["Identity", p.identity_ok ? "Checked" : "Not checked"]]} />
            <ActionForm fn="staff_show_partner" args={{ p_trader: p.trader, p_show: String(!p.shown) }} label={p.shown ? "Hide from the website" : "Show on the website"} tone="outline" />
            <details><summary className="cursor-pointer text-[0.85rem] font-semibold text-muted">Change level or end</summary><div className="mt-4 space-y-5"><LevelForm p={p} levels={levels} /><End p={p} /></div></details>
          </Card>
        ))}
        {!active.length && <Empty>You have no partners yet.</Empty>}
      </Section>
      <Section title="What each level gives">
        <p className="max-w-[65ch] text-[0.92rem] text-muted">This is public on the Affiliates page. Write 0 for no payment or no free challenge. A new commission counts from the next payment.</p>
        <ActionForm fn="staff_partner_levels" className="space-y-5">
          <div className="divide-y divide-line rounded-[16px] border border-line px-5">
            {levels.map((l) => (
              <fieldset key={l.level} className="grid grid-cols-2 gap-3 py-5 lg:grid-cols-[repeat(4,130px)_minmax(0,1fr)]">
                <legend className="float-left col-span-full mb-1 w-full font-semibold">{l.level}. {l.name}</legend>
                {([["needs", "Paying traders", l.needs, 1], ["percent", "Commission, %", l.percent, 0.01], ["monthly", "Each month, $", l.monthly, 0.01], ["free", "Free challenge, $", l.free_size, 1]] as const).map(([key, name, value, step]) => <label key={key}><span className="label">{name}</span><input required type="number" min={0} step={step} name={`v:${l.level} ${key}`} defaultValue={value} className="field" /></label>)}
                <label className="col-span-full lg:col-auto"><span className="label">Benefits, one on each line</span><textarea name={`v:${l.level} benefits`} defaultValue={l.benefits.join("\n")} rows={4} className="field" /></label>
              </fieldset>
            ))}
          </div>
          <Submit className="btn btn-primary">Save levels</Submit>
        </ActionForm>
      </Section>
    </>
  );
}
