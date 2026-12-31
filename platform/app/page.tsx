import Image from "next/image";
import Link from "next/link";
import { ChallengePicker } from "@/components/ChallengePicker";
import { Logo } from "@/components/ui";
import { getMe, getOffer } from "@/lib/data";
import { usd } from "@/lib/format";
import desk from "./desk.png";

export default async function Home() {
  const [me, { settings: s, plans, offers }] = await Promise.all([getMe(), getOffer()]);
  const start = me ? "/dashboard#buy" : "/login?mode=signup";
  const steps = [
    ["Choose a challenge", "Pick an account size and pay in crypto. We start your account after checking the payment."],
    ["Reach the profit target", `Trade in your browser. Stay inside the ${s.daily}% daily and ${s.overall}% overall loss limits.`],
    ["Get paid", `We check your identity and fund your account. You keep ${s.share}% of the profit above the first ${s.buffer}%.`],
  ];
  const rules: [string, string][] = [
    ["Loss limits", `Lose no more than ${s.daily}% in one day and ${s.overall}% overall. Open trades count. Each day starts at 00:00 UTC.`],
    ["Trading days", `Trade on at least ${s.min_days} days in each step${s.limit_days ? `, and finish it within ${s.limit_days} days` : ""}.`],
    ["Profit share", `On a funded account, the first ${s.buffer}% of profit stays in the account. You keep ${s.share}% of the profit above that.`],
    ["Payouts", `First payout after ${s.first_payout_days} days and ${s.first_payout_traded} trading days, then every ${s.payout_days} days, from ${usd(s.min_payout)}.`],
    ["Markets", `Major currency pairs, with leverage up to 1:${s.leverage} and no commission.`],
    ["Holding trades", "Overnight and weekend trades are allowed. Trading around major news is allowed in the challenge only."],
    ["Not allowed", "Trading robots and copying another person’s trades."],
  ];
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line bg-ground">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1240px] items-center gap-6 px-4 text-[0.9rem] font-medium sm:px-8">
          <div className="mr-auto"><Logo /></div>
          <a href="#challenges" className="text-muted hover:text-text max-md:hidden">Challenges</a>
          <a href="#rules" className="text-muted hover:text-text max-md:hidden">Rules</a>
          {me ? <Link href="/dashboard" className="btn btn-primary">My accounts</Link> : (
            <>
              <Link href="/login" className="text-muted hover:text-text">Sign in</Link>
              <Link href="/login?mode=signup" className="btn btn-primary">Join</Link>
            </>
          )}
        </nav>
      </header>
      <main>
        <div className="navy overflow-hidden">
          <div className="mx-auto grid max-w-[1240px] items-center gap-12 px-4 pt-16 sm:px-8 lg:min-h-[600px] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:py-16">
            <div className="space-y-6">
              <h1 className="text-[clamp(2.5rem,5vw,4rem)] leading-[1.04] font-semibold tracking-[-0.035em] text-balance">Pass a forex challenge. Get a funded account.</h1>
              <p className="max-w-[48ch] text-[1.08rem] leading-relaxed text-white/80">All trading is on practice accounts with virtual money. Rewards for funded traders are paid in crypto.</p>
              <div className="flex flex-wrap gap-3">
                <a href="#challenges" className="btn bg-white text-navy hover:bg-blue-soft">Choose a challenge</a>
                <a href="#rules" className="btn border border-white/35 text-white hover:border-white">Read the rules</a>
              </div>
            </div>
            <Image src={desk} alt="The trading screen: price chart, order ticket and loss limits" preload sizes="(min-width: 1024px) 980px, 160vw" className="w-[160%] max-w-none rounded-t-[14px] shadow-[0_30px_80px_rgb(0_0_0/0.45)] lg:w-[155%] lg:rounded-[14px]" />
          </div>
        </div>
        <div className="mx-auto max-w-[1240px] space-y-24 px-4 py-20 sm:px-8">
          <section>
            <h2 className={H2}>How it works</h2>
            <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-0">
              {steps.map(([title, text], i) => (
                <li key={title} className="relative md:pr-10">
                  {i < steps.length - 1 && <span aria-hidden className="absolute top-[18px] right-3 left-12 hidden h-px bg-line-strong md:block" />}
                  <span className={`grid size-9 place-items-center rounded-full text-[0.95rem] font-semibold text-white ${i ? "bg-navy" : "bg-blue"}`}>{i + 1}</span>
                  <h3 className="mt-5 text-[1.15rem] font-semibold tracking-[-0.015em]">{title}</h3>
                  <p className="mt-1.5 max-w-[42ch] text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </section>
          <section id="challenges" className="scroll-mt-24 space-y-8">
            <h2 className={H2}>Choose your challenge</h2>
            <ChallengePicker plans={plans} offers={offers} settings={s}><Link href={start} className="btn w-full bg-white text-navy hover:bg-blue-soft">{me ? "Buy this challenge" : "Create an account"}</Link></ChallengePicker>
          </section>
          <section id="rules" className="scroll-mt-24 gap-12 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <h2 className={H2}>Rules</h2>
            <dl className="mt-6 divide-y divide-line lg:mt-0">
              {rules.map(([name, text]) => <div key={name} className="gap-6 py-4 first:pt-0 sm:grid sm:grid-cols-[150px_minmax(0,1fr)]"><dt className="font-semibold">{name}</dt><dd className="max-w-[62ch] text-muted">{text}</dd></div>)}
            </dl>
          </section>
        </div>
      </main>
    </>
  );
}

const H2 = "text-[clamp(1.8rem,3vw,2.4rem)] leading-tight font-semibold tracking-[-0.03em]";
