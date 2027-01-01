"use client";

import { useState } from "react";
import { ActionForm, Submit } from "@/components/ActionForm";
import { ChallengePicker } from "@/components/ChallengePicker";
import { CodeField } from "@/components/CodeField";
import { Wallets } from "@/components/Wallets";
import type { Later, Offer, Plan, Settings } from "@/lib/data";
import { TX_FORMAT } from "@/lib/wallets";

export function BuyForm({ settings, plans, offers, later, first }: { settings: Settings; plans: Plan[]; offers: Offer[]; later: Later[]; first: { plan?: string; size?: number; later?: boolean } }) {
  const [off, setOff] = useState(0), [after, setAfter] = useState(!!first.later && !!plans.find((p) => p.plan === first.plan)?.pay_later);
  const pay = "btn btn-lg w-full bg-white text-navy hover:bg-[#dbe7ff]";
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
            <div className="text-[0.88rem] text-white/85"><p className="mb-2">Send this price in USDT to one of these wallets:</p><Wallets settings={settings} className="bg-black/25 text-white" /></div>
            <label className="block"><span className="mb-1.5 block text-[0.88rem] text-white/85">Transaction ID of your payment</span><input required name="p_tx" {...TX_FORMAT} className="field" /></label>
            <Submit className={pay}>Submit payment</Submit>
            <p className="text-[0.88rem] text-white/85">We start your account after checking the payment.</p>
          </>
        )}
      </ChallengePicker>
    </ActionForm>
  );
}
