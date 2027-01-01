import Link from "next/link";
import type { ReactNode } from "react";
import { FIRM, Logo } from "@/components/ui";
import { getMe } from "@/lib/data";
import { LEGAL_PAGES } from "@/lib/legal";

const LINKS = [["/#challenges", "Challenges"], ["/#platform", "Platform"], ["/rules", "Rules"], ["/rules#faq", "FAQ"], ["/affiliates", "Affiliates"], ["/contact", "Contact"]];
export const H2 = "text-[clamp(2.1rem,4.2vw,3.4rem)] leading-[1.06] font-semibold tracking-[-0.04em] text-balance";

/** The menu and footer around every public page. */
export async function PublicPage({ children }: { children: ReactNode }) {
  const me = await getMe();
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line bg-ground">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 px-4 text-[0.92rem] font-medium sm:px-8">
          <div className="mr-auto"><Logo /></div>
          <div className="mr-auto flex gap-7 max-lg:hidden">{LINKS.map(([to, name]) => <Link key={to} href={to} className="text-muted hover:text-text">{name}</Link>)}</div>
          {!me && <Link href="/login" className="btn btn-ghost max-sm:px-2">Sign in</Link>}
          <Link href={me ? "/dashboard" : "/#challenges"} className="btn btn-primary">{me ? "My accounts" : "Get started"}</Link>
        </nav>
      </header>
      <main>{children}</main>
      <footer className="bg-navy px-4 pt-10 pb-12 text-white sm:px-8 [&_:focus-visible]:outline-white">
        <div className="mx-auto max-w-[1176px]">
          <div className="flex flex-wrap gap-x-7 gap-y-3 text-[0.92rem] font-medium">
            <b className="mr-auto font-semibold max-sm:w-full">{FIRM}</b>
            {LINKS.map(([to, name]) => <Link key={to} href={to} className="text-white/90 hover:text-white hover:underline">{name}</Link>)}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-7 gap-y-3 text-[0.88rem] sm:justify-end">{LEGAL_PAGES.map(([id, name]) => <Link key={id} href={`/legal/${id}`} className="text-white/85 hover:text-white hover:underline">{name}</Link>)}</div>
          <p className="mt-6 max-w-[90ch] text-[0.85rem] leading-relaxed text-white/85">All accounts are simulated and use virtual money. {FIRM} does not take deposits for trading, place trades in a live market for you, or give investment advice. You may not pass, and the price of a challenge is not a deposit.</p>
        </div>
      </footer>
    </>
  );
}
