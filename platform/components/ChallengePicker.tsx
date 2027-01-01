"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { Later, Offer, Plan, Settings } from "@/lib/data";
import { usd } from "@/lib/format";

/** Choose a challenge and a size, and see its price and terms. The choice is sent with any form around it, or with `link`. */
export function ChallengePicker({ plans, offers, settings: s, later = [], first, link, off = 0, onLater, children }: {
  plans: Plan[]; offers: Offer[]; settings: Settings; later?: Later[]; first?: { plan?: string; size?: number; later?: boolean }; onLater?: (later: boolean) => void; link?: { signedIn: boolean; label: string }; off?: number; children?: ReactNode;
}) {
  const [planId, setPlan] = useState((plans.find((p) => p.plan === first?.plan) ?? plans[0]).plan);
  const [wanted, setSize] = useState(first?.size ?? offers[0].size);
  const [wantLater, setLater] = useState(first?.later ?? false);
  const plan = plans.find((p) => p.plan === planId)!, sizes = offers.filter((o) => o.plan === planId);
  const offer = sizes.find((o) => o.size === wanted) ?? sizes[0]; // not every challenge has every size
  const fee = plan.pay_later ? later.find((l) => l.size === offer.size) : undefined, after = wantLater ? fee : undefined;
  const payWhen = (v: boolean) => { setLater(v); onLater?.(v && !!fee); };
  const part = (percent: number) => (offer.size * percent) / 100;
  const buy = `/challenge?plan=${plan.plan}&size=${offer.size}${after ? "&pay=later" : ""}`;
  const terms: [string, string, string][] = [
    ...(plan.targets.length ? plan.targets.map((t, i): [string, string, string] => [plan.targets.length > 1 ? `Profit target, step ${i + 1}` : "Profit target", usd(part(t)), `${t}%`]) : [["Profit target", "None", "Funded at once"] as [string, string, string]]),
    ["Most you can lose in a day", usd(part(s.daily)), `${s.daily}%`],
    ["Most you can lose overall", usd(part(s.overall)), `${s.overall}%`],
    ["Overall limit once funded", plan.trails ? "Rises with profit" : "Never moves", plan.trails ? "Up to the start" : ""],
    ["Your share of profit", `${s.share}%`, `After the first ${s.buffer}%`],
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
      <input type="hidden" name="p_plan" value={plan.plan} />
      <input type="hidden" name="p_size" value={offer.size} />
      <input type="hidden" name="p_later" value={after ? "yes" : ""} />
      <div className="space-y-8 rounded-[24px] border border-line bg-ground p-5 sm:p-8">
        <div role="group" aria-label="Challenge">
          <p className="mb-3 text-[1.1rem] font-semibold tracking-[-0.015em]">Challenge</p>
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
            {plans.map((p) => <button key={p.plan} type="button" className="pick big" aria-pressed={p === plan} onClick={() => { setPlan(p.plan); onLater?.(wantLater && p.pay_later); }}>{p.name}<span className="block text-[0.82rem] font-normal">{p.targets.length ? `Reach ${p.targets.join("%, ")}%` : "No challenge"}</span></button>)}
          </div>
        </div>
        <div role="group" aria-label="Account size">
          <p className="mb-3 text-[1.1rem] font-semibold tracking-[-0.015em]">Account size</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {sizes.map((o) => <button key={o.size} type="button" className="pick big" aria-pressed={o === offer} onClick={() => setSize(o.size)}>{usd(o.size)}</button>)}
          </div>
        </div>
        {fee && (
          <div role="group" aria-label="When you pay">
            <p className="mb-3 text-[1.1rem] font-semibold tracking-[-0.015em]">When you pay</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="pick big" aria-pressed={!after} onClick={() => payWhen(false)}>Pay now<span className="block text-[0.82rem] font-normal">{usd(offer.price)} in total</span></button>
              <button type="button" className="pick big" aria-pressed={!!after} onClick={() => payWhen(true)}>Pay After Pass<span className="block text-[0.82rem] font-normal">{usd(fee.entry)} now, {usd(fee.activation)} after you pass</span></button>
            </div>
          </div>
        )}
        <dl className="divide-y divide-line">
          {terms.map(([name, value, note]) => <div key={name} className="flex flex-wrap items-baseline justify-between gap-x-6 py-3 last:pb-0"><dt className="text-muted">{name}</dt><dd><b className="font-semibold">{value}</b> <span className="ml-2 inline-block text-[0.85rem] text-faint sm:min-w-[110px] sm:text-right">{note}</span></dd></div>)}
        </dl>
      </div>
      <div className="navy flex flex-col gap-7 rounded-[24px] p-6 sm:p-8">
        <div>
          <p className="text-white/85">{usd(offer.size)} account, {plan.name.toLowerCase()}</p>
          <p className="mt-2 text-[3.5rem] leading-none font-semibold tracking-[-0.04em] proportional-nums">{after ? usd(after.entry) : usd(Math.round(offer.price * (100 - off)) / 100)}{off > 0 && !after && <s className="ml-3 text-[1.5rem] font-normal tracking-normal text-white/75"><span className="sr-only">Before: </span>{usd(offer.price)}</s>}</p>
          <p className="mt-2 text-[0.9rem] text-white/85">{after ? `Then ${usd(after.activation)} only if you pass. No monthly fee.` : "Paid once. No monthly fee."}</p>
        </div>
        <Scale size={offer.size} target={plan.targets[0]} several={plan.targets.length > 1} daily={s.daily} overall={s.overall} />
        <div className="mt-auto space-y-4">
          {link && <Link href={link.signedIn ? buy : `/login?next=${encodeURIComponent(buy)}`} className="btn btn-lg w-full bg-white text-navy hover:bg-[#dbe7ff]">{link.label}</Link>}
          {children}
        </div>
      </div>
    </div>
  );
}

/** Where this account passes, starts and fails, in dollars and to scale. */
function Scale({ size, target, several, daily, overall }: { size: number; target?: number; several: boolean; daily: number; overall: number }) {
  const top = target ?? 0, at = (percent: number) => ((top - percent) / (top + overall)) * 100, money = (percent: number) => usd(size * (1 + percent / 100));
  const marks: [number, string][] = [...(target ? [[target, several ? "Step 1 passes at" : "Passes at"] as [number, string]] : []), [0, "Starts at"], [-daily, "Day one fails at"], [-overall, "Always fails at"]];
  return (
    <div className="relative my-3 min-h-[200px] flex-1 text-[0.9rem]">
      <div aria-hidden className="stripes absolute inset-y-0 left-0 w-10">
        <span className="absolute inset-x-0 top-0 bg-white" style={{ height: `${at(0)}%` }} />
        <span className="absolute inset-x-0 bg-[#8db8ff]" style={{ top: `${at(0)}%`, height: `${at(-daily) - at(0)}%` }} />
        <span className="absolute inset-x-0 bottom-0 bg-white/35" style={{ top: `${at(-daily)}%` }} />
      </div>
      <dl>
        {marks.map(([percent, name]) => <div key={name} className="absolute right-0 left-14 flex -translate-y-1/2 items-baseline justify-between gap-3" style={{ top: `${at(percent)}%` }}><dt className="text-white/90">{name}</dt><dd className="text-[1.05rem] font-semibold">{money(percent)}</dd></div>)}
      </dl>
    </div>
  );
}
