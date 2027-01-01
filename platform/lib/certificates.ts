import "server-only";
import { rows, type Event, type Payout } from "./data";
import { usd } from "./format";
import { createClient } from "./supabase/server";

export type Certificate = { id: string; title: string; amount: string; detail: string; at: string };

/** One for every passed step and every paid payout. Events are written only by the database. */
export async function getCertificates(trader: string): Promise<Certificate[]> {
  const db = await createClient();
  const [passed, paid] = await Promise.all([
    rows<Event & { accounts: { size: number; rules: { name: string; targets: number[] } } }>(db.from("events").select("*, accounts(size, rules)").eq("trader", trader).like("what", "Passed step %")),
    rows<Payout>(db.from("payout_list").select("*").eq("trader", trader).eq("status", "paid")),
  ]);
  return [
    ...passed.map((e) => {
      const step = Number(e.what.match(/^Passed step (\d+)/)?.[1]), { size, rules } = e.accounts;
      return { id: `step-${e.id}`, title: step >= rules.targets.length ? "Challenge passed" : `Step ${step} passed`, amount: usd(size), detail: `Challenge: ${rules.name.toLowerCase()}`, at: e.at };
    }),
    ...paid.map((p) => ({ id: `payout-${p.id}`, title: "Payout received", amount: usd(p.amount), detail: `${usd(p.size)} funded account`, at: p.decided_at! })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}
