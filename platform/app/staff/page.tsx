import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Card, Empty, EventList, Facts, Field, FIRM, Numbers, Section } from "@/components/ui";
import { countryName } from "@/lib/countries";
import { getOffer, requireStaff, rows, type Account, type Event, type PartnerRow, type BenefitRow, type FirmNumbers, type InvitePayout, type Message, type NewsTrade, type Payout, type Trader } from "@/lib/data";
import { usd, when } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { networkOf, TX_FORMAT, txLink } from "@/lib/wallets";

const DOCUMENT = { front: "Front of the document", back: "Back of the document", selfie: "Selfie with the document" };

export const metadata: Metadata = { title: "Staff" };

/** A payment, with a link to see it on its network. */
function Tx({ id }: { id: string | null }) {
  const link = id && txLink(id);
  return link ? <a href={link} target="_blank" rel="noreferrer" className="break-all text-link hover:text-link-hover">{id}</a> : id;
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
  await requireStaff();
  const [db, { settings }] = await Promise.all([createClient(), getOffer()]);
  const [[n], open, payouts, events, invites, newsTrades, people, messages, applied, dues] = await Promise.all([
    rows<FirmNumbers>(db.from("firm_numbers").select("*")),
    rows<Account>(db.from("account_list").select("*").in("status", ["payment", "passed", "active"]).order("created_at")),
    rows<Payout>(db.from("payout_list").select("*").eq("status", "requested").order("created_at")),
    rows<Event & { traders: { full_name: string } }>(db.from("events").select("*, traders(full_name)").order("id", { ascending: false }).limit(50)),
    rows<InvitePayout>(db.from("invite_payout_list").select("*").eq("status", "requested").order("created_at")),
    rows<NewsTrade>(db.from("news_trades").select("*").order("at")),
    rows<Trader>(db.from("traders").select("*").eq("identity_ok", false).not("identity_sent", "is", null).order("identity_sent")),
    rows<Message>(db.from("messages").select("*").eq("done", false).order("at").limit(100)),
    rows<PartnerRow>(db.from("partner_list").select("*").eq("status", "applied")),
    rows<BenefitRow>(db.from("benefit_list").select("*").eq("status", "due")),
  ]);
  const by = (status: Account["status"]) => open.filter((a) => a.status === status);
  const fees = by("passed").filter((a) => a.activation_tx && !a.activation_paid);
  const growing = open.filter((a) => a.grow_ready);
  // One line for each person, even with several accounts.
  const missing = [...new Map(open.filter((a) => !a.identity_ok && !people.some((t) => t.id === a.trader) && (a.status === "passed" || (a.status === "active" && a.funded))).map((a) => [a.trader, a])).values()];
  const waiting = by("payment").length + fees.length + people.length + messages.length + payouts.length + invites.length + growing.length + applied.length + dues.length;
  return (
    <>
      <div className="space-y-3">
        <Numbers items={[["Waiting for you", waiting], ["Sales, last 30 days", usd(n.sales_month)], ["Sales in total", usd(n.sales)], ["Paid to traders", usd(n.paid_out)], ["Trading now", n.trading], ["Of these, funded", n.funded]]} />
        {n.demo_sales > 0 && <p className="text-[0.88rem] text-muted">{n.demo_sales === 1 ? "One demo payment is" : `${n.demo_sales} demo payments are`} not counted as sales.</p>}
      </div>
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
      <Section title={`Identity to check (${people.length})`}>
        {people.map((t) => (
          <Card key={t.id}>
            <div><h3 className="text-[1.05rem] font-semibold tracking-[-0.01em]">{t.full_name}</h3><p className="text-[0.85rem] break-words text-muted">{t.email}{t.country && ` · ${countryName(t.country)}`} · Sent {when(t.identity_sent!)}</p></div>
            <div className="flex flex-wrap gap-3">{(["front", "back", "selfie"] as const).map((k) => t.identity_files?.[k] && <a key={k} href={`/staff/document/${t.identity_files[k]}`} target="_blank" rel="noreferrer" className="btn btn-outline">{DOCUMENT[k]}</a>)}</div>
            <ActionForm fn="staff_identity" args={{ p_trader: t.id, p_ok: "true" }} label="Identity is right">
              <p className="w-full text-[0.9rem] text-muted">Check that the name and country match, the face is the same in both pictures, the document has not expired, and the person is 18 or older.</p>
            </ActionForm>
            <ActionForm fn="staff_refuse_identity" args={{ p_trader: t.id }} label="Refuse" tone="danger"><Field label="Reason, shown to the trader" name="p_reason" /></ActionForm>
          </Card>
        ))}
        {!people.length && <Empty>No documents are waiting.</Empty>}
        {missing.length > 0 && <p className="text-[0.9rem] text-muted">Still have to send documents: {missing.map((a) => `${a.full_name} (${a.email})`).join(", ")}.</p>}
      </Section>
      {messages.length > 0 && (
        <Section title={`Messages to answer (${messages.length})`}>
          {messages.map((m) => (
            <Card key={m.id}>
              <p className="text-[0.85rem] break-words text-muted">{m.email} · {m.trader ? "Trader" : "Not signed in, so the address is not proven"} · {when(m.at)}</p>
              <p className="max-w-[70ch] break-words whitespace-pre-wrap">{m.body}</p>
              <div className="flex flex-wrap gap-3"><a href={`mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(`Your message to ${FIRM}`)}`} className="btn btn-outline">Answer by email</a><ActionForm fn="staff_message_done" args={{ p_id: String(m.id) }} label="Answered" /></div>
            </Card>
          ))}
        </Section>
      )}
      <Section title={`Payouts to decide (${payouts.length})`}>
        {payouts.map((p) => (
          <Card key={p.id}>
            <h3 className="text-[1.05rem] font-semibold tracking-[-0.01em]">{p.full_name} · {usd(p.amount)}</h3>
            <Facts items={[["Account", usd(p.size)], ["Account status", p.account_status], ["Profit taken out", usd(p.profit)], ["Pay USDT to", p.wallet], ["Network", networkOf(p.wallet)], ["Requested", when(p.created_at)]]} />
            <Link href={`/trade/${p.account}`} className="inline-block text-[0.9rem] font-semibold text-link hover:text-link-hover">Check this trader’s trades first</Link>
            {newsTrades.some((n) => n.account === p.account) ? (
              <div className="rounded-[12px] bg-danger-soft px-4 py-3 text-[0.9rem] text-danger">
                <p className="font-semibold">Traded too close to big news. Your rule is to refuse the whole payout.</p>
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
      {applied.length + dues.length > 0 && <Section title={`Partners (${applied.length + dues.length})`}><p className="text-[0.92rem] text-muted">{applied.length} {applied.length === 1 ? "application" : "applications"} to read, and {dues.length} {dues.length === 1 ? "benefit" : "benefits"} to approve. <Link href="/staff/partners" className="font-semibold text-link hover:text-link-hover">Open partners</Link></p></Section>}
      {growing.length > 0 && (
        <Section title={`Ready to grow (${growing.length})`}>
          {growing.map((a) => (
            <Row key={a.id} a={a} facts={[["Profit", `${a.grow_profit}%`], ["Paid payouts", a.grow_payouts], ["Balance", usd(a.balance!)]]}>
              <Link href={`/trade/${a.id}`} className="inline-block text-[0.9rem] font-semibold text-link hover:text-link-hover">Check this trader’s trades first</Link>
              <ActionForm fn="staff_grow" args={{ p_account: a.id }} label={`Grow by ${a.rules.grow_percent ?? settings.grow_percent}%`} />
            </Row>
          ))}
        </Section>
      )}
      <Section title="Latest activity">
        <EventList events={events} names={Object.fromEntries(events.map((e) => [e.trader, e.traders.full_name]))} />
      </Section>
    </>
  );
}
