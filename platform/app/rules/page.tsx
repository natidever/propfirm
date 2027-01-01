import type { Metadata } from "next";
import { FailChart } from "@/components/ChallengeChart";
import { H2, PublicPage } from "@/components/PublicPage";
import { FIRM } from "@/components/ui";
import { NOT_SERVED } from "@/lib/countries";
import { getOffer } from "@/lib/data";
import { usd } from "@/lib/format";

export const metadata: Metadata = { title: "Rules and FAQ" };

export default async function RulesPage() {
  const { settings: s, plans } = await getOffer();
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
    ["Markets", `Major forex pairs, with leverage up to 1:${s.leverage}${s.cfds ? ". Gold and silver up to 1:20, oil and indices up to 1:10" : ""}. No commission.`],
    ["Holding trades", "You can hold trades overnight and over the weekend."],
    ["News", `You can trade around news in the challenge. On a funded account, do not open or close a trade from ${s.news_minutes} minutes before to ${s.news_minutes} minutes after big news about either currency of the pair. If you do, we can refuse the whole payout. The trading screen warns you an hour before.`],
    ["Not allowed", "Trading robots, and copying another person’s trades. You can copy between your own accounts."],
    ["Account limit", `Your open accounts can be ${usd(s.max_total)} together at most.`],
    ["Payouts", `For funded accounts only. The first ${s.buffer}% of profit stays in the account, and you get ${s.share}% of the rest. Close your open trades first. The smallest payout is ${usd(s.min_payout)}.`],
    ["Account growth", `A funded account grows by ${s.grow_percent}% after ${s.grow_months} months, ${s.grow_payouts} paid payouts and ${s.grow_profit}% profit, once our team has checked the trades. Then the count starts again.`],
    ["Payout timing", `The first after ${s.first_payout_days} days and ${s.first_payout_traded} trading days, then every ${s.payout_days} days.`],
    ["Identity", "We check your identity before a funded account opens. With an instant account, before your first payout."],
    ["Countries", `We cannot accept traders from these countries: ${new Intl.ListFormat("en-GB").format(NOT_SERVED)}.`],
  ];
  const asks: [string, string][] = [
    ["Do I trade real money?", "No. Every account, funded ones included, is a practice account with virtual money. The rewards paid to funded traders are real and are sent in crypto."],
    ["What happens if I break a loss limit?", `All your trades are closed and the account ends. You can try the challenge again for ${s.retry_discount}% less.`],
    ["How much of the profit do I keep?", `The first ${s.buffer}% of profit stays in the account as a safety cushion. You keep ${s.share}% of everything above it.`],
    ["What is Pay After Pass?", `You start with a small entry fee and pay the activation fee only after you pass. If you fail, you pay nothing more. A new try needs a new entry fee. It is offered for ${new Intl.ListFormat("en-GB").format(plans.filter((p) => p.pay_later).map((p) => p.name.toLowerCase()))}.`],
    ["Do I need to install anything?", `No. You trade in your browser, on a computer or a phone, with the same ${FIRM} login.`],
    ["When do you check my identity?", "After you pass the challenge and before your funded account opens. With an instant account, before your first payout."],
  ];
  return (
    <PublicPage>
      <section className="px-4 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-[1176px]">
          <h1 className={H2}>Rules and FAQ</h1>
          <p className="mt-4 max-w-[56ch] text-[1.05rem] leading-relaxed text-muted">What you need to do, from your first trade to your first payout, and every rule that can end an account.</p>
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-0">
            {steps.map(([time, title, text], i) => (
              <li key={title} className="relative md:pr-12">
                <p className={`flex h-12 items-center rounded-[12px] px-4 font-semibold text-white md:-mr-12 md:rounded-none ${["bg-blue md:rounded-l-[12px]", "bg-[#0a3fb4]", "bg-[#08296b] md:mr-[-48px] md:rounded-r-[12px]"][i]}`}>{time}</p>
                <h2 className="mt-6 text-[1.4rem] font-semibold tracking-[-0.02em]">{title}</h2>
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

      <section id="faq" className="scroll-mt-16 px-4 py-20 sm:px-8 sm:py-28">
        <div className="mx-auto max-w-[820px]">
          <h2 className={`${H2} mb-8`}>FAQ</h2>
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
    </PublicPage>
  );
}
