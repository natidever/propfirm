import type { Metadata } from "next";
import Link from "next/link";
import { H2, PublicPage } from "@/components/PublicPage";
import { getMe, getOffer } from "@/lib/data";
import { usd } from "@/lib/format";

export const metadata: Metadata = { title: "Affiliates" };

export default async function AffiliatesPage() {
  const [me, { settings: s, plans, offers }] = await Promise.all([getMe(), getOffer()]);
  const plan = plans.find((p) => p.plan === "2-step") ?? plans[0], sizes = offers.filter((o) => o.plan === plan.plan);
  const steps = [
    ["Get your link", "Join for free. Your link is on the Invite friends page, ready to copy. You do not need to buy a challenge."],
    ["Share it", "When someone opens your link and joins within 30 days, they are connected to you."],
    ["Get paid", `You earn on every challenge they buy. Ask for your money in crypto once you have ${usd(s.min_invite_payout)}.`],
  ];
  return (
    <PublicPage>
      <section className="navy px-4 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-[1176px]">
          <h1 className={`${H2} max-w-[18ch]`}>Earn {s.invite_percent}% of every challenge your friends buy</h1>
          <p className="mt-5 max-w-[56ch] text-[1.05rem] leading-relaxed text-white/90">Share your link with other traders. You earn from their first challenge and from every one after it.</p>
          <Link href={me ? "/invite" : "/login?mode=signup"} className="btn btn-lg mt-8 bg-white text-navy hover:bg-blue-soft">{me ? "See my link" : "Get my link"}</Link>
        </div>
      </section>
      <section className="px-4 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto grid max-w-[1176px] gap-x-16 gap-y-14 lg:grid-cols-2">
          <div>
            <h2 className="text-[1.75rem] font-semibold tracking-[-0.025em]">How it works</h2>
            <dl className="mt-6 divide-y divide-line">{steps.map(([name, text]) => <div key={name} className="py-5"><dt className="text-[1.05rem] font-semibold">{name}</dt><dd className="mt-1 max-w-[52ch] leading-relaxed text-muted">{text}</dd></div>)}</dl>
          </div>
          <div>
            <h2 className="text-[1.75rem] font-semibold tracking-[-0.025em]">What you earn</h2>
            <table className="mt-6 w-full text-left">
              <caption className="pb-3 text-left text-muted">For each {plan.name.toLowerCase()} challenge a friend buys at full price</caption>
              <thead className="text-[0.88rem] text-muted"><tr className="border-b border-line"><th className="py-3 font-medium">Account</th><th className="py-3 text-right font-medium">Friend pays</th><th className="py-3 text-right font-medium">You earn</th></tr></thead>
              <tbody className="divide-y divide-line">{sizes.map((o) => <tr key={o.size}><td className="py-3">{usd(o.size)}</td><td className="py-3 text-right text-muted">{usd(o.price)}</td><td className="py-3 text-right font-semibold">{usd(Math.round(o.price * s.invite_percent) / 100)}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      </section>
    </PublicPage>
  );
}
