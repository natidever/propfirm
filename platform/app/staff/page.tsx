import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Card, Empty, EventList, Facts, Field, Section, Shell } from "@/components/ui";
import { countryName } from "@/lib/countries";
import { getNews, getOffer, requireMe, rows, type Account, type Code, type Event, type InvitePayout, type NewsTrade, type Payout } from "@/lib/data";
import { usd, when } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { networkOf, TX_FORMAT, txLink } from "@/lib/wallets";

export const metadata: Metadata = { title: "Staff" };

/** A payment, with a link to see it on its network. */
function Tx({ id }: { id: string | null }) {
  const link = id && txLink(id);
  return link ? <a href={link} target="_blank" rel="noreferrer" className="break-all text-blue hover:text-blue-hover">{id}</a> : id;
}

function Row({ a, facts, children }: { a: Account; facts: [string, ReactNode][]; children: ReactNode }) {
  return (
    <Card>
      <div>
        <h3 className="text-[1.05rem] font-semibold tracking-[-0.01em]">{a.full_name} · {usd(a.size)} · {a.plan_name}{a.phase > 0 && (a.funded ? " · Funded" : ` · Step ${a.phase}`)}</h3>
        <p className="text-[0.85rem] break-words text-muted">{a.email}{a.country && ` · ${countryName(a.country)}`}</p>
      </div>
      <Facts items={facts} />
      {children}
      <details>
        <summary className="cursor-pointer text-[0.85rem] font-semibold text-muted">{a.status === "payment" ? "Refuse this payment" : "End this account"}</summary>
        <div className="mt-3"><ActionForm fn="staff_refuse" args={{ p_account: a.id }} label={a.status === "payment" ? "Refuse" : "End account"} tone="danger"><Field label="Reason, shown to the trader" name="p_reason" /></ActionForm></div>
      </details>
    </Card>
  );
}

export default async function StaffPage() {
  const me = await requireMe();
  if (!me.is_staff) notFound();
  const [db, { settings }] = await Promise.all([createClient(), getOffer()]);
  const [open, payouts, events, codes, invites, news, newsTrades] = await Promise.all([
    rows<Account>(db.from("account_list").select("*").in("status", ["payment", "passed", "active"]).order("created_at")),
    rows<Payout>(db.from("payout_list").select("*").eq("status", "requested").order("created_at")),
    rows<Event>(db.from("events").select("*").order("id", { ascending: false }).limit(50)),
    rows<Code>(db.from("code_list").select("*").order("stopped").order("created_at", { ascending: false })),
    rows<InvitePayout>(db.from("invite_payout_list").select("*").eq("status", "requested").order("created_at")),
    getNews(),
    rows<NewsTrade>(db.from("news_trades").select("*").order("at")),
  ]);
  const by = (status: Account["status"]) => open.filter((a) => a.status === status);
  const fees = by("passed").filter((a) => a.activation_tx && !a.activation_paid);
  const growing = open.filter((a) => a.grow_ready);
  const unchecked = open.filter((a) => !a.identity_ok && (a.status === "passed" || (a.status === "active" && a.funded)));
  const names = Object.fromEntries(open.map((a) => [a.trader, a.full_name]));
  return (
    <Shell me={me}>
      <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">Staff</h1>
      <Section title={`Payments to check (${by("payment").length})`}>
        {by("payment").map((a) => (
          <Row key={a.id} a={a} facts={[["Should have paid", usd(a.price)], ["Transaction", <Tx key="tx" id={a.tx} />], ["Type", a.retry_of ? "Discounted retry" : a.activation !== null ? "Pay After Pass, entry fee" : "New"]]}>
            <ActionForm fn="staff_start" args={{ p_account: a.id }} label="Payment received, start account" />
          </Row>
        ))}
        {!by("payment").length && <Empty>No payments are waiting.</Empty>}
      </Section>
      {fees.length > 0 && (
        <Section title={`Activation fees to check (${fees.length})`}>
          {fees.map((a) => (
            <Row key={a.id} a={a} facts={[["Should have paid", usd(a.activation!)], ["Transaction", <Tx key="tx" id={a.activation_tx} />]]}>
              <div className="flex flex-wrap gap-3">
                <ActionForm fn="staff_activation" args={{ p_account: a.id, p_ok: "true" }} label="Fee received" />
                <ActionForm fn="staff_activation" args={{ p_account: a.id, p_ok: "false" }} label="Not found, ask again" tone="outline" />
              </div>
            </Row>
          ))}
        </Section>
      )}
      <Section title={`Identity to check (${unchecked.length})`}>
        {unchecked.map((a) => (
          <Row key={a.id} a={a} facts={[["Why", a.status === "passed" ? "Passed, waiting for a funded account" : "Instant account, needed before the first payout"]]}>
            <ActionForm fn="staff_identity" args={{ p_trader: a.trader, p_ok: "true" }} label="Identity is checked" tone="outline">
              <p className="w-full text-[0.9rem] text-caution">Ask this trader for their identity document and check it first.</p>
            </ActionForm>
          </Row>
        ))}
        {!unchecked.length && <Empty>Nobody is waiting.</Empty>}
      </Section>
      <Section title={`Payouts to decide (${payouts.length})`}>
        {payouts.map((p) => (
          <Card key={p.id}>
            <h3 className="text-[1.05rem] font-semibold tracking-[-0.01em]">{p.full_name} · {usd(p.amount)}</h3>
            <Facts items={[["Account", usd(p.size)], ["Account status", p.account_status], ["Profit taken out", usd(p.profit)], ["Pay USDT to", p.wallet], ["Network", networkOf(p.wallet)], ["Requested", when(p.created_at)]]} />
            <Link href={`/trade/${p.account}`} className="inline-block text-[0.9rem] font-semibold text-blue hover:text-blue-hover">Check this trader’s trades first</Link>
            {newsTrades.some((n) => n.account === p.account) ? (
              <div className="rounded-[12px] bg-danger-soft px-4 py-3 text-[0.9rem] text-danger">
                <p className="font-semibold">Traded within {settings.news_minutes} minutes of big news. Your rule is to refuse the whole payout.</p>
                <ul className="mt-2 space-y-1">{newsTrades.filter((n) => n.account === p.account).map((n) => <li key={`${n.ticket} ${n.did} ${n.news_at} ${n.title}`}>{n.did} {n.symbol} {when(n.at)}, trade {n.ticket}. {n.title} was {when(n.news_at)}.</li>)}</ul>
              </div>
            ) : <p className="text-[0.9rem] text-muted">No trades were found near listed news.</p>}
            <ActionForm fn="staff_pay" args={{ p_payout: p.id }} label="Mark as paid"><Field label="Transaction ID" name="p_tx" {...TX_FORMAT} /></ActionForm>
            <ActionForm fn="staff_refuse_payout" args={{ p_payout: p.id }} label="Refuse payout" tone="danger"><Field label="Reason, shown to the trader" name="p_reason" /></ActionForm>
          </Card>
        ))}
        {!payouts.length && <Empty>No payouts are waiting.</Empty>}
      </Section>
      {invites.length > 0 && (
        <Section title={`Invite money to pay (${invites.length})`}>
          {invites.map((p) => (
            <Card key={p.id}>
              <div><h3 className="text-[1.05rem] font-semibold tracking-[-0.01em]">{p.full_name} · {usd(p.amount)}</h3><p className="text-[0.85rem] break-words text-muted">{p.email}</p></div>
              <Facts items={[["People invited", p.friends], ["Identity", p.identity_ok ? "Checked" : "Not checked"], ["Pay USDT to", p.wallet], ["Network", networkOf(p.wallet)], ["Requested", when(p.created_at)]]} />
              <ActionForm fn="staff_invite_payout" args={{ p_payout: p.id }} label="Mark as paid"><Field label="Transaction ID" name="p_tx" {...TX_FORMAT} /></ActionForm>
              <ActionForm fn="staff_invite_payout" args={{ p_payout: p.id }} label="Refuse" tone="danger"><Field label="Reason, shown to the trader" name="p_reason" /></ActionForm>
            </Card>
          ))}
        </Section>
      )}
      {growing.length > 0 && (
        <Section title={`Ready to grow (${growing.length})`}>
          {growing.map((a) => (
            <Row key={a.id} a={a} facts={[["Profit", `${a.grow_profit}%`], ["Paid payouts", a.grow_payouts], ["Balance", usd(a.balance!)]]}>
              <Link href={`/trade/${a.id}`} className="inline-block text-[0.9rem] font-semibold text-blue hover:text-blue-hover">Check this trader’s trades first</Link>
              <ActionForm fn="staff_grow" args={{ p_account: a.id }} label={`Grow by ${a.rules.grow_percent ?? settings.grow_percent}%`} />
            </Row>
          ))}
        </Section>
      )}
      <Section title={`Trading now (${by("active").length})`}>
        {by("active").map((a) => (
          <Row key={a.id} a={a} facts={[["Balance", usd(a.balance!)], ["Equity", usd(a.equity!)], ["Fails at", usd(a.fail_at!)], ["Target", a.target ? usd(a.target) : "None"], ["Trading days", a.traded_days]]}>
            <Link href={`/trade/${a.id}`} className="btn btn-outline">See trades</Link>
          </Row>
        ))}
        {!by("active").length && <Empty>No accounts are trading.</Empty>}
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
      <Section title="Promo codes">
        <Card>
          <ActionForm fn="staff_code" label="Make code">
            <Field label="Code, like NEWYEAR20" name="p_code" minLength={3} maxLength={20} pattern="[A-Za-z0-9]+" autoComplete="off" />
            <Field label="Discount in %" name="p_percent" type="number" min={1} max={90} />
            <Field label="How many uses (empty: no limit)" name="p_max_uses" type="number" min={1} required={false} />
            <Field label="Last day (empty: no end)" name="p_ends_on" type="date" required={false} />
          </ActionForm>
        </Card>
        {codes.map((c) => (
          <Card key={c.code}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Facts items={[["Code", c.code], ["Discount", `${c.percent}%`], ["Used", c.max_uses ? `${c.used} of ${c.max_uses}` : c.used], ["Sales", usd(c.sales)], ["Last day", c.ends_on ?? "No end"]]} />
              {c.stopped ? <span className="text-[0.9rem] text-muted">Stopped</span> : <ActionForm fn="staff_stop_code" args={{ p_code: c.code }} label="Stop" tone="danger" />}
            </div>
          </Card>
        ))}
      </Section>
      <Section title="Latest activity">
        <EventList events={events} names={names} />
      </Section>
    </Shell>
  );
}
