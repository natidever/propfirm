import type { Metadata } from "next";
import Link from "next/link";
import { BuyForm } from "@/app/dashboard/BuyForm";
import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, Empty, EventList, Facts, Field, Gauge, roomColor, Section, Shell, type Tone } from "@/components/ui";
import { getOffer, requireMe, rows, type Account, type Event, type Payout } from "@/lib/data";
import { usd, when } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My accounts" };

const STATUS: Record<Account["status"], [string, Tone]> = {
  payment: ["Checking your payment", "caution"],
  refused: ["Payment refused", "danger"],
  active: ["Active", "ok"],
  passed: ["Passed", "ok"],
  failed: ["Failed", "danger"],
  ended: ["Ended", "danger"],
};

function AccountCard({ a, demoPay }: { a: Account; demoPay: boolean }) {
  const [label, tone] = STATUS[a.status];
  const steps = a.rules.targets.length, active = a.status === "active";
  const room = active ? a.equity! - a.fail_at! : 0, most = (a.size * a.rules.daily) / 100;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[1.15rem] font-semibold tracking-[-0.015em]">{usd(a.size)} {a.plan_name}</h3>
          <p className="text-[0.88rem] text-muted">{a.phase > 0 ? (a.funded ? "Funded account" : `Step ${a.phase} of ${steps}`) : `Price ${usd(a.price)}`}</p>
        </div>
        <Badge tone={tone}>{label}</Badge>
      </div>
      {a.reason && <p className="text-[0.9rem] text-muted">{a.reason}</p>}
      {a.status === "passed" && <p className="text-[0.9rem] text-caution">We need to check your identity before funding. Our team will email you.</p>}
      {a.phase > 0 && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <Facts items={[
              ["Balance", usd(a.balance!)],
              ["Equity", usd(a.equity!)],
              ...((a.target && active ? [["Trading days", `${a.traded_days} of ${a.rules.min_days}`]] : []) as [string, string][]),
            ]} />
            <Link href={`/trade/${a.id}`} className={`btn min-w-[120px] ${active ? "btn-primary" : "btn-outline"}`}>{active ? "Trade" : "See trades"}</Link>
          </div>
          {active && (
            <div className="grid gap-x-10 gap-y-5 rounded-[12px] bg-raised p-4 sm:grid-cols-2 sm:p-5">
              <Gauge label="Loss left before the account fails" value={usd(Math.max(0, room))} share={room / most} color={roomColor(room / most)} hint={`Fails at ${usd(a.fail_at!)}`} />
              {a.target && <Gauge label="Profit target" value={`${usd(Math.max(0, a.balance! - a.size))} of ${usd(a.target - a.size)}`} share={(a.balance! - a.size) / (a.target - a.size)} color="bg-ok" hint={`Pass at ${usd(a.target)}`} />}
            </div>
          )}
        </>
      )}
      {a.status === "active" && a.funded && (
        <ActionForm fn="request_payout" args={{ p_account: a.id }} label="Request payout" tone="outline">
          <Field label="Your crypto wallet address" name="p_wallet" minLength={10} />
        </ActionForm>
      )}
      {a.retry_price !== null && (
        <ActionForm fn="buy" args={{ p_retry_of: a.id }} label={demoPay ? "Pay (demo) and start trading" : "Submit payment"} tone="outline">
          <p className="w-full text-[0.9rem]">{a.funded ? "Replace this funded account" : "Try the same challenge again"} for {usd(a.retry_price)}. {demoPay ? "No money is taken." : "Pay first, using the details under “Buy a challenge”."}</p>
          {!demoPay && <Field label="Transaction ID of your payment" name="p_tx" minLength={10} />}
        </ActionForm>
      )}
    </Card>
  );
}

export default async function Dashboard({ searchParams }: PageProps<"/dashboard">) {
  const { plan, size } = await searchParams;
  const first = { plan: String(plan ?? ""), size: Number(size) || undefined };
  const me = await requireMe();
  const db = await createClient();
  const [accounts, payouts, events, { settings, plans, offers }] = await Promise.all([
    rows<Account>(db.from("account_list").select("*").eq("trader", me.id).order("created_at", { ascending: false })),
    rows<Payout>(db.from("payout_list").select("*").eq("trader", me.id).order("created_at", { ascending: false })),
    rows<Event>(db.from("events").select("*").eq("trader", me.id).order("id", { ascending: false }).limit(30)),
    getOffer(),
  ]);
  const totals: [string, string | number][] = [
    ["Accounts", accounts.length],
    ["Trading now", accounts.filter((a) => a.status === "active").length],
    ["Funded", accounts.filter((a) => a.status === "active" && a.funded).length],
    ["Paid to you", usd(payouts.filter((p) => p.status === "paid").reduce((sum, p) => sum + p.amount, 0))],
  ];
  return (
    <Shell me={me}>
      <div className="space-y-6">
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">Welcome back, {me.full_name}</h1>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-line bg-line sm:grid-cols-4">
          {totals.map(([name, value]) => <div key={name} className="bg-raised px-5 py-4"><dt className="text-[0.82rem] text-muted">{name}</dt><dd className="mt-0.5 text-[1.5rem] font-semibold tracking-[-0.02em]">{value}</dd></div>)}
        </dl>
      </div>
      <Section title="My accounts">
        {accounts.length ? accounts.map((a) => <AccountCard key={a.id} a={a} demoPay={settings.demo_pay} />) : <Empty>You have no accounts yet. Buy a challenge below to start.</Empty>}
      </Section>
      <Section id="buy" title="Buy a challenge">
        {settings.pay_to || settings.demo_pay ? <BuyForm key={`${plan} ${size}`} settings={settings} plans={plans} offers={offers} first={first} /> : <Empty>Sales are not open yet.</Empty>}
      </Section>
      <Section id="payouts" title="Payouts">
        {payouts.map((p) => {
          const [label, tone] = ({ requested: ["Being checked", "caution"], paid: ["Paid", "ok"], refused: ["Refused", "danger"] } as const)[p.status];
          return (
            <Card key={p.id}>
              <div className="flex items-start justify-between gap-3"><h3 className="text-[1.15rem] font-semibold">{usd(p.amount)}</h3><Badge tone={tone}>{label}</Badge></div>
              <Facts items={[["Requested", when(p.created_at)], ["Wallet", p.wallet], ...((p.tx ? [["Transaction", p.tx]] : p.reason ? [["Reason", p.reason]] : []) as [string, string][])]} />
            </Card>
          );
        })}
        {!payouts.length && <Empty>No payouts yet. You can ask for one from a funded account after {settings.first_payout_days} days and {settings.first_payout_traded} trading days.</Empty>}
      </Section>
      {events.length > 0 && <Section title="History"><EventList events={events} /></Section>}
    </Shell>
  );
}
