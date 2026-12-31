"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { Offer, Plan, Settings } from "@/lib/data";
import { usd } from "@/lib/format";

/** Choose a challenge and a size, and see its price and terms. The choice is sent with any form around it, or with `link`. */
export function ChallengePicker({ plans, offers, settings: s, first, link, children }: {
  plans: Plan[]; offers: Offer[]; settings: Settings; first?: { plan?: string; size?: number }; link?: { signedIn: boolean; label: string }; children?: ReactNode;
}) {
  const [planId, setPlan] = useState((plans.find((p) => p.plan === first?.plan) ?? plans[0]).plan);
  const [wanted, setSize] = useState(first?.size ?? offers[0].size);
  const plan = plans.find((p) => p.plan === planId)!, sizes = offers.filter((o) => o.plan === planId);
  const offer = sizes.find((o) => o.size === wanted) ?? sizes[0]; // not every challenge has every size
  const share = (percent: number) => `${percent}% (${usd((offer.size * percent) / 100)})`;
  const buy = `/dashboard?plan=${plan.plan}&size=${offer.size}#buy`;
  const terms: [string, string][] = [
    ["Profit to pass", plan.targets.length ? plan.targets.map((t) => `${t}%`).join(", then ") : "None: funded at once"],
    ["Daily loss limit", share(s.daily)],
    ["Overall loss limit", share(s.overall)],
    ["Once funded, the overall limit", plan.trails ? "Follows your highest equity up to the starting balance" : "Never moves"],
    ["Your share of profit", `${s.share}% above the first ${s.buffer}%`],
  ];
  return (
    <div className="grid overflow-hidden rounded-[20px] border border-line lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
      <input type="hidden" name="p_plan" value={plan.plan} />
      <input type="hidden" name="p_size" value={offer.size} />
      <div className="space-y-7 p-5 sm:p-8">
        <div role="group" aria-label="Challenge">
          <p className="mb-2.5 font-semibold">Challenge</p>
          <div className="grid gap-2 sm:grid-cols-2">{plans.map((p) => <button key={p.plan} type="button" className="pick" aria-pressed={p === plan} onClick={() => setPlan(p.plan)}>{p.name}</button>)}</div>
        </div>
        <div role="group" aria-label="Account size">
          <p className="mb-2.5 font-semibold">Account size</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {sizes.map((o) => <button key={o.size} type="button" className="pick" aria-pressed={o === offer} onClick={() => setSize(o.size)}>{usd(o.size)} <span className="block text-[0.82rem] font-normal">for {usd(o.price)}</span></button>)}
          </div>
        </div>
      </div>
      <div className="navy flex flex-col gap-6 p-5 sm:p-8">
        <div>
          <p className="text-[0.95rem] text-white/80">{usd(offer.size)} {plan.name}</p>
          <p className="text-[2.75rem] leading-tight font-semibold tracking-[-0.03em]">{usd(offer.price)}</p>
        </div>
        <dl className="divide-y divide-white/15 text-[0.88rem]">
          {terms.map(([name, value]) => <div key={name} className="flex justify-between gap-6 py-2.5"><dt className="text-white/75">{name}</dt><dd className="text-right font-semibold">{value}</dd></div>)}
        </dl>
        <div className="mt-auto">
          {link && <Link href={link.signedIn ? buy : `/login?next=${encodeURIComponent(buy)}`} className="btn w-full bg-white text-navy hover:bg-blue-soft">{link.label}</Link>}
          {children}
        </div>
      </div>
    </div>
  );
}
