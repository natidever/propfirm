import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Wallets } from "@/components/Wallets";
import { Badge, Field, Gauge, Section, type Tone } from "@/components/ui";
import type { Account, Settings } from "@/lib/data";
import { usd, when } from "@/lib/format";
import { TX_FORMAT } from "@/lib/wallets";

const STATUS: Record<Account["status"], [string, Tone]> = {
  payment: ["Checking your payment", "caution"],
  refused: ["Payment refused", "danger"],
  active: ["Active", "ok"],
  passed: ["Passed", "ok"],
  failed: ["Failed", "danger"],
  ended: ["Ended", "danger"],
};
export const StatusBadge = ({ a }: { a: Account }) => <Badge tone={STATUS[a.status][1]}>{STATUS[a.status][0]}</Badge>;

export const nameOf = (a: Account) => `${usd(a.size)} ${a.plan_name}`;
/** Tells two accounts of the same kind apart. */
export const codeOf = (id: string) => `#${id.slice(0, 6).toUpperCase()}`;
export const stageOf = (a: Account) => (a.phase > 0 ? (a.funded ? "Funded account" : `Step ${a.phase} of ${a.rules.targets.length}`) : `Price ${usd(a.price)}`);

/** Buy a failed account again, at its lower price. */
export function Retry({ a, demoPay }: { a: Account; demoPay: boolean }) {
  return (
    <ActionForm fn="buy" args={{ p_retry_of: a.id }} label={demoPay ? "Pay (demo)" : "Submit payment"} tone="outline">
      <p className="w-full text-[0.9rem]">{a.funded ? "Replace this funded account" : "Try the same challenge again"} for <b className="font-semibold">{usd(a.retry_price!)}</b>. {demoPay ? "No money is taken." : "Pay first, using the details on the “New challenge” page."}</p>
      {!demoPay && <Field label="Transaction ID of your payment" name="p_tx" minLength={10} />}
    </ActionForm>
  );
}

/** What a passed account still waits for. */
export function Passed({ a, settings, mine = true }: { a: Account; settings: Settings; mine?: boolean }) {
  const demoPay = settings.demo_pay, due = a.activation !== null && !a.activation_paid;
  return (
    <div className="space-y-4 rounded-[12px] bg-caution-soft px-4 py-4 text-[0.92rem]">
      {due && a.activation_tx && <p>We are checking your activation payment of {usd(a.activation!)}.</p>}
      {due && !a.activation_tx && mine && (
        <ActionForm fn="pay_activation" args={{ p_account: a.id }} label={demoPay ? `Pay ${usd(a.activation!)} (demo)` : "Submit payment"}>
          <p className="w-full">You passed. Pay the activation fee of <b className="font-semibold">{usd(a.activation!)}</b> to get your funded account. {demoPay ? "No money is taken." : "Send it in USDT to one of these wallets."}</p>
          {!demoPay && <><div className="w-full"><Wallets settings={settings} className="bg-ground" /></div><Field label="Transaction ID of your payment" name="p_tx" {...TX_FORMAT} /></>}
        </ActionForm>
      )}
      {!a.identity_ok && <p>{mine ? <>We need to check your identity before funding. <Link href="/settings#identity" className="font-semibold underline underline-offset-2">Send your documents</Link>, or see where we are with them.</> : "Waiting for the identity check."}</p>}
    </div>
  );
}

/** How close a funded account is to growing. */
export function Growth({ a, settings }: { a: Account; settings: Settings }) {
  const s = { ...settings, ...a.rules }, from = new Date(a.grow_from!), now = new Date();
  const start = new Date(from); start.setUTCMonth(start.getUTCMonth() - s.grow_months);
  const profit = Math.max(0, a.grow_profit!);
  return (
    <Section title="Account growth">
      <div className="space-y-6 rounded-[16px] border border-line p-5 sm:p-6">
        <p className="max-w-[65ch] text-[0.92rem] text-muted">{a.grow_ready ? "You have done all three. Our team checks your trades, then your account grows." : `Your account grows by ${s.grow_percent}% when you have done all three. Then the count starts again.`}</p>
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-3">
          <Gauge label="Time" value={`${s.grow_months} months`} share={(now.getTime() - start.getTime()) / (from.getTime() - start.getTime())} color="bg-ok" hint={from <= now ? "Done" : `Until ${when(a.grow_from!).split(",")[0]}`} />
          <Gauge label="Paid payouts" value={`${a.grow_payouts} of ${s.grow_payouts}`} share={a.grow_payouts! / s.grow_payouts} color="bg-ok" hint={a.grow_payouts! >= s.grow_payouts ? "Done" : "Counted when we pay them"} />
          <Gauge label="Profit" value={`${profit}% of ${s.grow_profit}%`} share={profit / s.grow_profit} color="bg-ok" hint="Payouts you took count too" />
        </div>
      </div>
    </Section>
  );
}
