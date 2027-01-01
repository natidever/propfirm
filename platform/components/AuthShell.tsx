import type { ReactNode } from "react";
import { ChallengeChart } from "@/components/ChallengeChart";
import { Logo } from "@/components/ui";
import { getOffer } from "@/lib/data";
import { usd } from "@/lib/format";

/** Sign in, join and password pages. `next` is where the person was going: if they chose an account, it stays in view. */
export async function AuthShell({ title, next, children }: { title: string; next?: string; children: ReactNode }) {
  const { settings, plans, offers, later } = await getOffer();
  const want = new URLSearchParams(next?.split("?")[1]?.split("#")[0]);
  const offer = offers.find((o) => o.plan === want.get("plan") && o.size === Number(want.get("size"))), plan = plans.find((p) => p.plan === offer?.plan);
  const after = want.get("pay") === "later" && plan?.pay_later ? later.find((l) => l.size === offer?.size) : undefined;
  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-5 py-6 sm:px-10 sm:py-8">
        <Logo />
        <div className="m-auto w-full max-w-[400px] space-y-6 py-10">
          <h1 className="text-[1.9rem] leading-tight font-semibold tracking-[-0.03em]">{title}</h1>
          {offer && plan && (
            <p className="flex items-baseline justify-between gap-4 rounded-[12px] bg-tint px-4 py-3 text-[0.92rem]">
              <span>{usd(offer.size)} account, {plan.name.toLowerCase()}{after && `. Then ${usd(after.activation)} after you pass`}</span><b className="text-[1.15rem] font-semibold">{usd(after?.entry ?? offer.price)}</b>
            </p>
          )}
          {children}
        </div>
      </div>
      <div className="dawn hidden flex-col justify-between gap-10 overflow-hidden pt-16 lg:flex">
        <p className="px-8 text-[clamp(2rem,3.2vw,3rem)] leading-[1.08] font-semibold tracking-[-0.035em]">Trade Your Strategy.<br />Prove Your Skills.<br />Earn Your Rewards.</p>
        <ChallengeChart still target={plans.find((p) => p.targets.length === 1)?.targets[0] ?? 8} daily={settings.daily} overall={settings.overall} />
      </div>
    </main>
  );
}
