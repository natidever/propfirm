import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { codeOf, Growth, nameOf, Passed, Retry, stageOf, StatusBadge } from "@/components/AccountParts";
import { ActionForm } from "@/components/ActionForm";
import { Results } from "@/components/Results";
import { EventList, Field, Gauge, Numbers, roomColor, Section, Shell } from "@/components/ui";
import { getNews, getOffer, getTrades, requireMe, rows, type Account, type Event } from "@/lib/data";
import { usd, when } from "@/lib/format";
import { floors } from "@/lib/results";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({ params, searchParams }: PageProps<"/account/[id]">) {
  const [me, { id }, { month }, db] = await Promise.all([requireMe(), params, searchParams, createClient()]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [[a], events, trades, { settings }, news] = await Promise.all([
    rows<Account>(db.from("account_list").select("*").eq("id", id)),
    rows<Event>(db.from("events").select("*").eq("account", id).order("id", { ascending: false }).limit(50)),
    getTrades([id]),
    getOffer(),
    getNews(),
  ]);
  if (!a) notFound();
  const mine = a.trader === me.id, active = a.status === "active", started = a.phase > 0;
  const f = started ? floors(a) : null, dayMost = (a.size * a.rules.daily) / 100, allMost = (a.size * a.rules.overall) / 100;
  const facts: [string, string][] = started ? [["Balance", usd(a.balance!)], ["Equity", usd(a.equity!)], ...(active ? [["Balance at the start of today", usd(f!.start)] as [string, string]] : []), ...(a.funded ? [] : [["Trading days", `${a.traded_days} of ${a.rules.min_days}`] as [string, string]])] : [];
  const newsGap = a.rules.news_minutes ?? settings.news_minutes;
  const left = (floor: number) => Math.max(0, a.equity! - floor);
  return (
    <Shell me={me}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link href={mine ? "/dashboard" : "/staff/traders"} className="text-[0.88rem] font-semibold text-link hover:text-link-hover">← {mine ? "My accounts" : "Traders"}</Link>
            <div className="mt-2 flex flex-wrap items-center gap-3"><h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">{nameOf(a)}</h1><StatusBadge a={a} /></div>
            <p className="mt-1 text-[0.92rem] text-muted">{!mine && `${a.full_name}, `}{stageOf(a)}, {codeOf(a.id)}{a.started_at && `, started ${when(a.started_at)}`}</p>
          </div>
          {started && <Link href={`/trade/${a.id}`} className={`btn btn-lg max-sm:w-full ${active ? "btn-primary" : "btn-outline"}`}>{active && mine ? "Start trading" : "Open the chart"}</Link>}
        </div>
        {a.reason && <p className="rounded-[12px] bg-danger-soft px-4 py-3 text-[0.92rem] text-danger">{a.reason}</p>}
        {a.status === "payment" && <p className="rounded-[12px] bg-caution-soft px-4 py-3 text-[0.92rem] text-caution">We are checking the payment. The account opens after that.</p>}
        {a.status === "passed" && <Passed a={a} settings={settings} mine={mine} />}
        {mine && a.retry_price !== null && <Retry a={a} demoPay={settings.demo_pay} />}
        {facts.length > 0 && <Numbers items={facts} />}
        {active && (
          <div className={`grid gap-x-10 gap-y-6 rounded-[16px] border border-line p-5 sm:p-6 ${a.target ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
            <Gauge label={`Daily loss left (${a.rules.daily}%)`} value={usd(left(f!.daily))} share={left(f!.daily) / dayMost} color={roomColor(left(f!.daily) / dayMost)} hint={`Fails at ${usd(f!.daily)}`} />
            <Gauge label={`Overall loss left (${a.rules.overall}%)`} value={usd(left(f!.overall))} share={left(f!.overall) / allMost} color={roomColor(left(f!.overall) / allMost)} hint={`Fails at ${usd(f!.overall)}`} />
            {a.target && <Gauge label="Profit target" value={`${usd(Math.max(0, a.balance! - a.size))} of ${usd(a.target - a.size)}`} share={(a.balance! - a.size) / (a.target - a.size)} color="bg-ok" hint={`Pass at ${usd(a.target)}`} />}
          </div>
        )}
      </div>
      {a.grow_from && <Growth a={a} settings={settings} />}
      {active && a.funded && (
        <Section title="Big news ahead">
          <p className="max-w-[65ch] text-[0.92rem] text-muted">Do not open or close a trade in these currencies from {newsGap} minutes before to {newsGap} minutes after the news. If you do, we can refuse the whole payout.</p>
          {news.length ? <ul className="divide-y divide-line text-[0.92rem]">{news.map((n) => <li key={n.id} className="flex flex-wrap gap-x-6 py-2.5"><span className="w-[190px] text-faint">{when(n.at)}</span><b className="w-10 font-semibold">{n.currency}</b><span>{n.title}</span></li>)}</ul> : <p className="text-[0.92rem]">No big news is listed for the rest of this week.</p>}
        </Section>
      )}
      {started && <Results trades={trades} month={month} path={`/account/${a.id}`} />}
      {me.is_staff && active && (
        <Section title="End this account">
          <ActionForm fn="staff_refuse" args={{ p_account: a.id }} label="End account" tone="danger">
            <p className="w-full text-[0.92rem] text-muted">All open trades close and the account stops. This cannot be undone.</p>
            <Field label="Reason, shown to the trader" name="p_reason" />
          </ActionForm>
        </Section>
      )}
      {events.length > 0 && <Section title="History"><EventList events={events} /></Section>}
    </Shell>
  );
}
