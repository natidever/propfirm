import type { Metadata } from "next";
import Link from "next/link";
import { codeOf, nameOf, Passed, Retry, stageOf, StatusBadge } from "@/components/AccountParts";
import { Card, Empty, Facts, Gauge, roomColor, Section, Shell } from "@/components/ui";
import { getOffer, requireMe, rows, type Account, type Payout } from "@/lib/data";
import { usd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My accounts" };

function AccountCard({ a, demoPay, payTo }: { a: Account; demoPay: boolean; payTo: string }) {
  const active = a.status === "active", room = active ? a.equity! - a.fail_at! : 0, most = (a.size * a.rules.daily) / 100;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[1.15rem] font-semibold tracking-[-0.015em]"><Link href={`/account/${a.id}`} className="hover:text-blue">{nameOf(a)}</Link> <span className="ml-1 text-[0.88rem] font-normal text-faint">{codeOf(a.id)}</span></h3>
          <p className="text-[0.88rem] text-muted">{stageOf(a)}</p>
        </div>
        <StatusBadge a={a} />
      </div>
      {a.reason && <p className="text-[0.9rem] text-muted">{a.reason}</p>}
      {a.status === "passed" && <Passed a={a} demoPay={demoPay} payTo={payTo} />}
      <div className="flex flex-wrap items-end justify-between gap-4">
        {a.phase > 0 && <Facts items={[["Starting balance", usd(a.size)], ["Equity", usd(a.equity!)], ["Balance", usd(a.balance!)]]} />}
        <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
          {active && <Link href={`/trade/${a.id}`} className="btn btn-outline">Trade</Link>}
          <Link href={`/account/${a.id}`} className={`btn ${active ? "btn-primary" : "btn-outline"}`}>View account</Link>
        </div>
      </div>
      {active && (
        <div className={`grid gap-x-10 gap-y-5 rounded-[12px] bg-raised p-4 sm:p-5 ${a.target ? "sm:grid-cols-2" : ""}`}>
          <Gauge label="Loss left before the account fails" value={usd(Math.max(0, room))} share={room / most} color={roomColor(room / most)} hint={`Fails at ${usd(a.fail_at!)}`} />
          {a.target && <Gauge label="Profit target" value={`${usd(Math.max(0, a.balance! - a.size))} of ${usd(a.target - a.size)}`} share={(a.balance! - a.size) / (a.target - a.size)} color="bg-ok" hint={`Pass at ${usd(a.target)}`} />}
        </div>
      )}
      {a.retry_price !== null && <Retry a={a} demoPay={demoPay} />}
    </Card>
  );
}

/** What a new trader sees: what happens, and where to start. */
function FirstVisit({ price }: { price: string }) {
  const steps = [["Choose an account", `Pick a challenge and a size. Prices start at ${price}.`], ["Trade to the target", "Stay inside the daily and overall loss limits."], ["Get funded", "We check your identity, then you keep a share of the profit."]];
  return (
    <section className="rounded-[16px] bg-tint p-6 sm:p-8">
      <h2 className="text-[1.5rem] font-semibold tracking-[-0.025em]">Start your first challenge</h2>
      <ol className="my-7 grid gap-6 sm:grid-cols-3 sm:gap-8">
        {steps.map(([name, text]) => <li key={name}><h3 className="font-semibold">{name}</h3><p className="mt-1 text-[0.92rem] text-muted">{text}</p></li>)}
      </ol>
      <Link href="/challenge" className="btn btn-lg btn-primary">Choose an account</Link>
    </section>
  );
}

export default async function Dashboard() {
  const me = await requireMe();
  const db = await createClient();
  const [accounts, payouts, { settings, offers }] = await Promise.all([
    rows<Account>(db.from("account_list").select("*").eq("trader", me.id).order("created_at", { ascending: false })),
    rows<Payout>(db.from("payout_list").select("*").eq("trader", me.id).order("created_at", { ascending: false })),
    getOffer(),
  ]);
  const open = accounts.filter((a) => ["active", "passed", "payment"].includes(a.status)), done = accounts.filter((a) => !open.includes(a));
  const totals: [string, string | number][] = [
    ["Accounts", accounts.length],
    ["Trading now", accounts.filter((a) => a.status === "active").length],
    ["Funded", accounts.filter((a) => a.status === "active" && a.funded).length],
    ["Paid to you", usd(payouts.filter((p) => p.status === "paid").reduce((sum, p) => sum + p.amount, 0))],
  ];
  return (
    <Shell me={me}>
      <div className="space-y-6">
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">{accounts.length ? "Welcome back" : "Welcome"}, {me.full_name}</h1>
        {accounts.length > 0 && (
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-line bg-line sm:grid-cols-4">
            {totals.map(([name, value]) => <div key={name} className="bg-raised px-5 py-4"><dt className="text-[0.82rem] text-muted">{name}</dt><dd className="mt-0.5 text-[1.5rem] font-semibold tracking-[-0.02em]">{value}</dd></div>)}
          </dl>
        )}
      </div>
      {!accounts.length && <FirstVisit price={usd(Math.min(...offers.map((o) => o.price)))} />}
      {accounts.length > 0 && (
        <Section title="My accounts">
          {open.length ? open.map((a) => <AccountCard key={a.id} a={a} demoPay={settings.demo_pay} payTo={settings.pay_to} />) : <Empty>You have no open accounts. <Link href="/challenge" className="font-semibold text-blue hover:text-blue-hover">Start a new challenge</Link></Empty>}
        </Section>
      )}
      {done.length > 0 && <Section title="Finished accounts">{done.map((a) => <AccountCard key={a.id} a={a} demoPay={settings.demo_pay} payTo={settings.pay_to} />)}</Section>}
    </Shell>
  );
}
