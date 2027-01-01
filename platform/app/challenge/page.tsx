import type { Metadata } from "next";
import { Empty, Shell } from "@/components/ui";
import { getOffer, requireMe } from "@/lib/data";
import { BuyForm } from "./BuyForm";

export const metadata: Metadata = { title: "New challenge" };

export default async function ChallengePage({ searchParams }: PageProps<"/challenge">) {
  const { plan, size, pay } = await searchParams;
  const me = await requireMe();
  const { settings, plans, offers, later } = await getOffer();
  const cheapest = offers.reduce((a, b) => (b.price < a.price ? b : a));
  const first = plan ? { plan: String(plan), size: Number(size) || undefined, later: pay === "later" } : cheapest;
  return (
    <Shell me={me}>
      <div className="space-y-6">
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">New challenge</h1>
        {settings.pay_to || settings.demo_pay ? <BuyForm key={`${plan} ${size} ${pay}`} settings={settings} plans={plans} offers={offers} later={later} first={first} /> : <Empty>Sales are not open yet.</Empty>}
      </div>
    </Shell>
  );
}
