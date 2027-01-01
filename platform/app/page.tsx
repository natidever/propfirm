import Image from "next/image";
import Link from "next/link";
import { ChallengeChart, FailChart } from "@/components/ChallengeChart";
import { ChallengePicker } from "@/components/ChallengePicker";
import { FIRM, Gauge, Logo } from "@/components/ui";
import { NOT_SERVED } from "@/lib/countries";
import { getMe, getOffer } from "@/lib/data";
import { cash, usd } from "@/lib/format";
import desk from "./desk.png";

const LINKS = [["#challenges", "Challenges"], ["#platform", "Platform"], ["#how", "How it works"], ["#rules", "Rules"], ["#questions", "Questions"]];

export default async function Home() {
  const [me, { settings: s, plans, offers }] = await Promise.all([getMe(), getOffer()]);
  const cheapest = offers.reduce((a, b) => (b.price < a.price ? b : a)), largest = Math.max(...offers.map((o) => o.size));
  const shown = plans.find((p) => p.targets.length === 1) ?? plans.find((p) => p.targets.length)!;
  // The example account under the platform picture: up 1.3% today after starting the day at 2%.
  const size = 100000, equity = size * 1.013, dayFails = size * (1.02 - s.daily / 100), fails = size * (1 - s.overall / 100), goal = (size * shown.targets[0]) / 100;
  const steps = [
    ["Today", "Choose an account", s.demo_pay ? "Pick a size and make a demo payment. No money is taken, and your account opens straight away." : "Pick a size and pay in crypto. Your account opens once we have checked the payment."],
    [s.limit_days ? `${s.limit_days} days for each step` : "At your own pace", "Reach the profit target", `Trade on at least ${s.min_days} days, and stay above the ${s.daily}% daily and ${s.overall}% overall loss limits.`],
    [`${s.first_payout_days} days after funding`, "Ask for your first payout", `Once you have traded on ${s.first_payout_traded} days. After that, you can ask every ${s.payout_days} days, from ${usd(s.min_payout)}.`],
  ];
  const rules: [string, string][] = [
    ["Daily loss", `Lose no more than ${s.daily}% of the account size in one day. Each day starts at 00:00 UTC.`],
    ["Overall loss", `Lose no more than ${s.overall}% of the account size in total. On funded ${plans.filter((p) => p.trails).map((p) => p.name.toLowerCase()).join(" and ")} accounts, this limit rises with your highest equity and stops at the starting balance.`],
    ["Open trades count", "A losing trade counts while it is still open, so the limit can end an account before you close it."],
    ["Trading days", `Trade on at least ${s.min_days} days in each step${s.limit_days ? `, and finish it within ${s.limit_days} days` : ""}.`],
    ["Markets", `Major forex pairs, with leverage up to 1:${s.leverage} and no commission.`],
    ["Holding trades", "You can hold trades overnight and over the weekend."],
    ["News", "Trading around major news is allowed in the challenge, but not on a funded account."],
    ["Not allowed", "Trading robots, and copying another person’s trades. You can copy between your own accounts."],
    ["Payouts", `For funded accounts only. The first ${s.buffer}% of profit stays in the account, and you get ${s.share}% of the rest. Close your open trades first. The smallest payout is ${usd(s.min_payout)}.`],
    ["Payout timing", `The first after ${s.first_payout_days} days and ${s.first_payout_traded} trading days, then every ${s.payout_days} days.`],
    ["Identity", "We check your identity before a funded account opens. With an instant account, before your first payout."],
    ["Countries", `We cannot accept traders from these countries: ${new Intl.ListFormat("en-GB").format(NOT_SERVED)}.`],
  ];
  const asks: [string, string][] = [
    ["Do I trade real money?", "No. Every account, funded ones included, is a practice account with virtual money. The rewards paid to funded traders are real and are sent in crypto."],
    ["What happens if I break a loss limit?", `All your trades are closed and the account ends. You can try the challenge again for ${s.retry_discount}% less.`],
    ["How much of the profit do I keep?", `The first ${s.buffer}% of profit stays in the account as a safety cushion. You keep ${s.share}% of everything above it.`],
    ["Do I need to install anything?", `No. You trade in your browser, on a computer or a phone, with the same ${FIRM} login.`],
    ["When do you check my identity?", "After you pass the challenge and before your funded account opens. With an instant account, before your first payout."],
  ];
  const start = <Link href={me ? "/dashboard" : "#challenges"} className="btn btn-primary">{me ? "My accounts" : "Get started"}</Link>;
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line bg-ground">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 px-4 text-[0.92rem] font-medium sm:px-8">
          <div className="mr-auto"><Logo /></div>
          <div className="mr-auto flex gap-7 max-lg:hidden">{LINKS.map(([to, name]) => <a key={to} href={to} className="text-muted hover:text-text">{name}</a>)}</div>
          {!me && <Link href="/login" className="btn btn-ghost max-sm:px-2">Sign in</Link>}
          {start}
        </nav>
      </header>
      <main>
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
            <ChallengePicker plans={plans} offers={offers} settings={s} first={{ plan: cheapest.plan, size: cheapest.size }} link={{ signedIn: !!me, label: me ? "Buy this account" : "Sign in to buy" }} />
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
              <div className="mt-3 grid gap-x-8 gap-y-4 rounded-[18px] bg-ground p-5 text-text sm:grid-cols-3 sm:p-6">
                <Gauge label="Daily loss left" value={cash(equity - dayFails)} share={(equity - dayFails) / ((size * s.daily) / 100)} color="bg-navy" hint={`Fails at ${usd(dayFails)}`} />
                <Gauge label="Overall loss left" value={cash(equity - fails)} share={1} color="bg-navy" hint={`Fails at ${usd(fails)}`} />
                <Gauge label="Profit target" value={`${cash(equity - size)} of ${usd(goal)}`} share={(equity - size) / goal} color="bg-ok" hint={`Example ${usd(size)} account`} />
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-16 px-4 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-[1176px]">
            <h2 className={H2}>From first trade to first payout</h2>
            <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-0">
              {steps.map(([time, title, text], i) => (
                <li key={title} className="relative md:pr-12">
                  <p className={`flex h-12 items-center rounded-[12px] px-4 font-semibold text-white md:-mr-12 md:rounded-none ${["bg-blue md:rounded-l-[12px]", "bg-[#0a3fb4]", "bg-navy md:mr-[-48px] md:rounded-r-[12px]"][i]}`}>{time}</p>
                  <h3 className="mt-6 text-[1.4rem] font-semibold tracking-[-0.02em]">{title}</h3>
                  <p className="mt-2 max-w-[38ch] leading-relaxed text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="rules" className="scroll-mt-16 bg-tint px-4 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-[1176px] gap-16 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <h2 className={H2}>The rules, all of them</h2>
              <p className="mt-4 max-w-[40ch] text-[1.05rem] leading-relaxed text-muted">The same for every trader. The trading screen shows how much room you have left at all times.</p>
              <div className="dawn mt-10 overflow-hidden rounded-[24px] pt-8"><FailChart daily={s.daily} /></div>
            </div>
            <dl className="mt-10 divide-y divide-line-strong lg:mt-0">
              {rules.map(([name, text]) => <div key={name} className="gap-8 py-5 first:pt-0 sm:grid sm:grid-cols-[170px_minmax(0,1fr)]"><dt className="text-[1.05rem] font-semibold">{name}</dt><dd className="mt-1 max-w-[58ch] leading-relaxed text-muted sm:mt-0">{text}</dd></div>)}
            </dl>
          </div>
        </section>

        <section id="questions" className="scroll-mt-16 px-4 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-[820px]">
            <h2 className={`${H2} mb-8`}>Questions</h2>
            <div className="divide-y divide-line border-y border-line">
              {asks.map(([ask, answer]) => (
                <details key={ask} name="ask" className="ask">
                  <summary>{ask}<svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg></summary>
                  <p className="max-w-[65ch] pb-6 leading-relaxed text-muted">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="dawn px-4 pt-20 pb-10 sm:px-8 sm:pt-28">
        <div className="mx-auto max-w-[1176px]">
          <div className="flex flex-wrap items-end justify-between gap-8">
            <h2 className="max-w-[18ch] text-[clamp(2.2rem,4.6vw,3.75rem)] leading-[1.05] font-semibold tracking-[-0.04em] text-balance">Know where you pass and where you fail</h2>
            <a href="#challenges" className="btn btn-lg bg-white text-navy hover:bg-blue-soft">Choose your account</a>
          </div>
          <div className="mt-20 flex flex-wrap gap-x-7 gap-y-3 border-t border-white/25 pt-8 text-[0.92rem] font-medium">
            <b className="mr-auto font-semibold">{FIRM}</b>
            {LINKS.map(([to, name]) => <a key={to} href={to} className="text-white/90 hover:text-white hover:underline">{name}</a>)}
          </div>
          <p className="mt-6 max-w-[90ch] text-[0.85rem] leading-relaxed text-white/85">All accounts are simulated and use virtual money. {FIRM} does not take deposits for trading, place trades in a live market for you, or give investment advice. You may not pass, and the price of a challenge is not a deposit.</p>
        </div>
      </footer>
    </>
  );
}

const H2 = "text-[clamp(2.1rem,4.2vw,3.4rem)] leading-[1.06] font-semibold tracking-[-0.04em] text-balance";
