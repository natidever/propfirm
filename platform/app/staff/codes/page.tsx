import type { Metadata } from "next";
import { ActionForm } from "@/components/ActionForm";
import { Card, Facts, Field, Section } from "@/components/ui";
import { getNews, requireStaff, rows, type Code } from "@/lib/data";
import { usd, when } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Codes and news" };

export default async function CodesPage() {
  await requireStaff();
  const db = await createClient();
  const [codes, news] = await Promise.all([rows<Code>(db.from("code_list").select("*").order("stopped").order("created_at", { ascending: false })), getNews()]);
  return (
    <>
      <Section title="Promo codes">
        <Card>
          <ActionForm fn="staff_code" label="Make code">
            <Field label="Code, like NEWYEAR20" name="p_code" minLength={3} maxLength={20} pattern="[A-Za-z0-9]+" autoComplete="off" />
            <Field label="Discount in %" name="p_percent" type="number" min={1} max={90} />
            <Field label="How many uses (empty: no limit)" name="p_max_uses" type="number" min={1} required={false} />
            <Field label="Last day (empty: no end)" name="p_ends_on" type="date" required={false} />
            <Field label="Affiliate’s email (empty: our own code)" name="p_partner" type="email" required={false} />
          </ActionForm>
        </Card>
        {codes.map((c) => (
          <Card key={c.code}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Facts items={[["Code", c.code], ["Discount", `${c.percent}%`], ["Used", c.max_uses ? `${c.used} of ${c.max_uses}` : c.used], ["Sales", usd(c.sales)], ["Last day", c.ends_on ?? "No end"], ...((c.partner_name ? [["Affiliate", c.partner_name]] : []) as [string, string][])]} />
              {c.stopped ? <span className="text-[0.9rem] text-muted">Stopped</span> : <ActionForm fn="staff_stop_code" args={{ p_code: c.code }} label="Stop" tone="danger" />}
            </div>
          </Card>
        ))}
      </Section>
      <Section title="Big news">
        <Card>
          <p className="text-[0.92rem] text-muted">This week’s big news is added automatically. Add any that is missing. Times are UTC.</p>
          <ActionForm fn="staff_news" label="Add news">
            <Field label="Date and time, UTC" name="p_at" type="datetime-local" />
            <Field label="Currency, like USD" name="p_currency" pattern="[A-Za-z]{3}" maxLength={3} autoComplete="off" />
            <Field label="Name, like Interest rate decision" name="p_title" minLength={2} maxLength={120} autoComplete="off" />
          </ActionForm>
          {news.length > 0 && <ul className="divide-y divide-line text-[0.92rem]">{news.map((n) => <li key={n.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-2.5"><span className="w-[190px] text-faint">{when(n.at)}</span><b className="w-10 font-semibold">{n.currency}</b><span className="mr-auto">{n.title}</span>{n.by_staff && <ActionForm fn="staff_remove_news" args={{ p_id: String(n.id) }} label="Remove" tone="outline" />}</li>)}</ul>}
        </Card>
      </Section>
    </>
  );
}
