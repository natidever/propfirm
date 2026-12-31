"use client";

import { ActionForm } from "@/components/ActionForm";
import { ChallengePicker } from "@/components/ChallengePicker";
import type { Offer, Plan, Settings } from "@/lib/data";

export function BuyForm({ settings, plans, offers, first }: { settings: Settings; plans: Plan[]; offers: Offer[]; first: { plan?: string; size?: number } }) {
  if (settings.demo_pay) return (
    <ActionForm fn="buy" label="Pay (demo) and start trading" className="buy space-y-5">
      <ChallengePicker plans={plans} offers={offers} settings={settings} first={first}>
        <p className="text-[0.88rem] text-white/80">Demo payment. No money is taken, and your account starts straight away.</p>
      </ChallengePicker>
    </ActionForm>
  );
  return (
    <ActionForm fn="buy" label="Submit payment" className="buy">
      <ChallengePicker plans={plans} offers={offers} settings={settings} first={first}>
        <p className="text-[0.88rem] text-white/80">Send this price in crypto to:</p>
        <p className="mt-2 rounded-[10px] bg-black/25 p-3 font-mono text-[0.82rem] break-all">{settings.pay_to}</p>
      </ChallengePicker>
      <label className="mt-5 block max-w-[560px]"><span className="label">Transaction ID of your payment</span><input required minLength={10} name="p_tx" className="field" /></label>
      <p className="mt-2 mb-4 text-[0.85rem] text-muted">We start your account after checking the payment.</p>
    </ActionForm>
  );
}
