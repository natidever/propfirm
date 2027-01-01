import { ActionForm } from "@/components/ActionForm";
import { Badge, Field, type Tone } from "@/components/ui";
import type { Account } from "@/lib/data";
import { usd } from "@/lib/format";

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
export function Passed({ a, demoPay, payTo, mine = true }: { a: Account; demoPay: boolean; payTo: string; mine?: boolean }) {
  const due = a.activation !== null && !a.activation_paid;
  return (
    <div className="space-y-4 rounded-[12px] bg-caution-soft px-4 py-4 text-[0.92rem]">
      {due && a.activation_tx && <p>We are checking your activation payment of {usd(a.activation!)}.</p>}
      {due && !a.activation_tx && mine && (
        <ActionForm fn="pay_activation" args={{ p_account: a.id }} label={demoPay ? `Pay ${usd(a.activation!)} (demo)` : "Submit payment"}>
          <p className="w-full">You passed. Pay the activation fee of <b className="font-semibold">{usd(a.activation!)}</b> to get your funded account. {demoPay ? "No money is taken." : <>Send it in crypto to <span className="font-mono text-[0.85rem] break-all">{payTo}</span></>}</p>
          {!demoPay && <Field label="Transaction ID of your payment" name="p_tx" minLength={10} />}
        </ActionForm>
      )}
      {!a.identity_ok && <p>We need to check your identity before funding. Our team will email you.</p>}
    </div>
  );
}
