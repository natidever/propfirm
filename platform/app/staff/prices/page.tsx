import type { Metadata } from "next";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Section } from "@/components/ui";
import { getOffer, requireStaff, rows, type RuleField } from "@/lib/data";
import { usd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Prices and rules" };

/** One price in the table. */
function Price({ name, label, value }: { name: string; label: string; value?: number }) {
  return <td>{value === undefined ? <span className="text-faint">Not sold</span> : <input required type="number" name={`v:${name}`} aria-label={label} defaultValue={value} min={1} max={100000} step="0.01" className="field min-w-[92px]" />}</td>;
}

function Rule({ name, label, unit, value, low, high, whole }: { name: string; label: string; unit: string; value: number; low: number; high: number; whole: boolean }) {
  return (
    <label className="flex items-center justify-between gap-4 py-2.5">
      <span className="text-[0.92rem]">{label}</span>
      <span className="flex flex-none items-center gap-2 text-[0.88rem] text-muted">
        {unit === "$" && unit}
        <span className={high > 99999 ? "w-[124px]" : "w-[92px]"}><input required type="number" name={`v:${name}`} defaultValue={value} min={low} max={high} step={whole ? 1 : 0.01} className="field" /></span>
        <span className="w-[58px]">{unit !== "$" && unit}</span>
      </span>
    </label>
  );
}

export default async function PricesPage() {
  await requireStaff();
  const db = await createClient();
  const [{ settings, plans, offers, later }, fields] = await Promise.all([getOffer(), rows<RuleField>(db.from("rule_fields").select("*").order("sort"))]);
  const sizes = [...new Set(offers.map((o) => o.size))].sort((a, b) => a - b), parts = [...new Set(fields.map((f) => f.part))];
  return (
    <>
      <Section title="Prices">
        <p className="max-w-[65ch] text-[0.92rem] text-muted">In US dollars. A new price counts from the moment you save it. Accounts already bought do not change.</p>
        <ActionForm fn="staff_prices" className="space-y-4">
          <div className="overflow-x-auto rounded-[16px] border border-line">
            <table className="data-table">
              <thead><tr><th scope="col" className="left-0 z-2!">Account size</th>{plans.map((p) => <th key={p.plan} scope="col">{p.name}</th>)}<th scope="col">Pay After Pass: to start</th><th scope="col">Pay After Pass: after passing</th></tr></thead>
              <tbody>
                {sizes.map((size) => {
                  const fee = later.find((l) => l.size === size);
                  return (
                    <tr key={size}>
                      <th scope="row" className="left-0">{usd(size)}</th>
                      {plans.map((p) => <Price key={p.plan} name={`${p.plan} ${size}`} label={`${p.name}, ${usd(size)}`} value={offers.find((o) => o.plan === p.plan && o.size === size)?.price} />)}
                      <Price name={`entry ${size}`} label={`Pay After Pass to start, ${usd(size)}`} value={fee?.entry} />
                      <Price name={`activation ${size}`} label={`Pay After Pass after passing, ${usd(size)}`} value={fee?.activation} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Submit className="btn btn-primary">Save prices</Submit>
        </ActionForm>
      </Section>
      <Section title="Rules">
        <p className="max-w-[65ch] text-[0.92rem] text-muted">New rules are for accounts bought after you save. Older accounts keep the rules they were bought with. Invite money and discounts change for everyone at once. The website text changes by itself.</p>
        <ActionForm fn="staff_rules" className="space-y-6">
          <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-2">
            <fieldset>
              <legend className="mb-1 font-semibold">Profit targets</legend>
              <div className="divide-y divide-line">{plans.flatMap((p) => p.targets.map((t, i) => <Rule key={`${p.plan} ${i}`} name={`target ${p.plan} ${i + 1}`} label={p.targets.length > 1 ? `${p.name}, step ${i + 1}` : p.name} unit="%" value={t} low={1} high={100} whole={false} />))}</div>
            </fieldset>
            {parts.map((part) => (
              <fieldset key={part}>
                <legend className="mb-1 font-semibold">{part}</legend>
                <div className="divide-y divide-line">{fields.filter((f) => f.part === part).map((f) => <Rule key={f.key} name={f.key} label={f.label} unit={f.unit} low={f.low} high={f.high} whole={f.whole} value={settings[f.key as "daily"]} />)}</div>
              </fieldset>
            ))}
          </div>
          <Submit className="btn btn-primary">Save rules</Submit>
        </ActionForm>
      </Section>
      <p className="max-w-[65ch] text-[0.92rem] text-muted">The wallets that receive payments cannot be changed here. If someone stole a staff password, they could send your customers’ money to themselves.</p>
    </>
  );
}
