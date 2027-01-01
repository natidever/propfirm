"use client";

import { useState } from "react";
import { ActionForm, Submit } from "@/components/ActionForm";
import { ChallengePicker } from "@/components/ChallengePicker";
import { CodeField } from "@/components/CodeField";
import type { Later, Offer, Plan, Settings } from "@/lib/data";

export function BuyForm({ settings, plans, offers, later, first }: { settings: Settings; plans: Plan[]; offers: Offer[]; later: Later[]; first: { plan?: string; size?: number; later?: boolean } }) {
  const [off, setOff] = useState(0), [after, setAfter] = useState(!!first.later && !!plans.find((p) => p.plan === first.plan)?.pay_later);
  const pay = "btn btn-lg w-full bg-white text-navy hover:bg-blue-soft";
  return (
    <ActionForm fn="buy" className="buy space-y-4">
      <ChallengePicker plans={plans} offers={offers} settings={settings} later={later} first={first} off={off} onLater={(v) => { setAfter(v); if (v) setOff(0); }}>
        {!after && <CodeField onDiscount={setOff} />}
        {settings.demo_pay ? (
          <>
            <Submit className={pay}>Pay (demo)</Submit>
            <p className="text-[0.88rem] text-white/85">Demo payment. No money is taken, and your account opens straight away.</p>
          </>
        ) : (
          <>
            <div className="text-[0.88rem] text-white/85">Send this price in crypto to:<p className="mt-2 rounded-[10px] bg-black/25 p-3 font-mono text-[0.82rem] break-all text-white">{settings.pay_to}</p></div>
            <label className="block"><span className="mb-1.5 block text-[0.88rem] text-white/85">Transaction ID of your payment</span><input required minLength={10} name="p_tx" className="field" /></label>
            <Submit className={pay}>Submit payment</Submit>
            <p className="text-[0.88rem] text-white/85">We start your account after checking the payment.</p>
          </>
        )}
      </ChallengePicker>
    </ActionForm>
  );
}
