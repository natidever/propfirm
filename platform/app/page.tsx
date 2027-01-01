import Image from "next/image";
import Link from "next/link";
import { ChallengeChart } from "@/components/ChallengeChart";
import { ChallengePicker } from "@/components/ChallengePicker";
import { H2, PublicPage } from "@/components/PublicPage";
import { getMe, getOffer } from "@/lib/data";
import { usd } from "@/lib/format";
import desk from "./desk.png";

export default async function Home() {
  const [me, { settings: s, plans, offers, later }] = await Promise.all([getMe(), getOffer()]);
  const cheapest = offers.reduce((a, b) => (b.price < a.price ? b : a)), largest = Math.max(...offers.map((o) => o.size));
  const shown = plans.find((p) => p.targets.length === 1) ?? plans.find((p) => p.targets.length)!;
  return (
    <PublicPage>
        <section className="dawn overflow-hidden">
          <div className="mx-auto flex max-w-[1240px] flex-col items-center px-4 pt-14 pb-10 text-center sm:px-8 sm:pt-20 short:pt-9 short:pb-7">
            <h1 className="text-[clamp(2.2rem,5.4vw,4.6rem)] leading-[1.04] font-semibold tracking-[-0.04em] short:text-[3.3rem]">{["Trade Your Strategy.", "Prove Your Skills.", "Earn Your Rewards."].map((line) => <span key={line} className="block">{line} </span>)}</h1>
            <p className="mt-6 text-[1.1rem] leading-relaxed text-balance text-white/90 short:mt-4">Accounts up to {usd(largest)}, from {usd(cheapest.price)}. Keep {s.share}% of the profit above the first {s.buffer}%. Trading is simulated.</p>
            <a href="#challenges" className="btn btn-lg mt-8 bg-white short:mt-5 text-navy hover:bg-blue-soft">Choose your account</a>
          </div>
          <ChallengeChart target={shown.targets[0]} daily={s.daily} overall={s.overall} />
        </section>

        <section id="challenges" className="scroll-mt-16 bg-tint px-4 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-[1176px]">
            <h2 className={`${H2} text-center`}>Choose your account</h2>
            <p className="mx-auto mt-4 mb-12 max-w-[52ch] text-center text-[1.05rem] text-balance text-muted">See the price, the target and the exact point where the account fails before you pay.</p>
            <ChallengePicker plans={plans} offers={offers} later={later} settings={s} first={{ plan: cheapest.plan, size: cheapest.size }} link={{ signedIn: !!me, label: me ? "Buy this account" : "Sign in to buy" }} />
            <p className="mt-8 text-center text-muted">Before you pay, read <Link href="/rules" className="font-semibold text-blue hover:text-blue-hover">all the rules</Link>.</p>
          </div>
        </section>

        <section id="platform" className="navy scroll-mt-16 overflow-hidden">
          <div className="mx-auto max-w-[1240px] px-4 pt-20 sm:px-8 sm:pt-28">
            <div className="grid items-end gap-x-16 gap-y-5 lg:grid-cols-2">
              <h2 className={H2}>We built the trading platform too</h2>
              <p className="max-w-[56ch] text-[1.05rem] leading-relaxed text-white/90">Nothing to download and no second login. Live forex prices, charts with drawing tools, and market, limit and stop orders, all in your browser.</p>
            </div>
            <div className="relative mt-14 pb-16 sm:pb-20">
              <div className="overflow-hidden rounded-[18px] bg-raised p-2 shadow-[0_30px_80px_rgb(0_0_0/0.45)]">
                <Image src={desk} alt="The trading screen: currency pairs with live prices beside an hourly EUR/USD chart" sizes="(min-width: 1240px) 1176px, (min-width: 640px) 100vw, 640px" className="h-[240px] w-full rounded-[12px] object-cover object-right sm:h-auto" />
              </div>
            </div>
          </div>
        </section>
    </PublicPage>
  );
}
