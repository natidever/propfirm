"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// Icon shapes from Lucide (ISC licence).
const ICONS = {
  accounts: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
  payouts: "M2 6h20v12H2zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4M6 12h.01M18 12h.01",
  stats: "M3 3v18h18M7 15l4-5 4 3 5-7",
  offers: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8M7.5 7.5h.01",
  certificates: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12M8.5 14 7 22l5-3 5 3-1.5-8",
  leaderboard: "M8 21V11H3v10zM15 21V3H9v18M21 21v-7h-5v7z",
  invite: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6",
  rules: "M4 19.5V5a2 2 0 0 1 2-2h14v18H6a2 2 0 0 1 0-4h14M9 8h7",
  settings: "M4 6h10M18 6h2M16 4v4M4 12h2M10 12h10M8 10v4M4 18h8M16 18h4M14 16v4",
  staff: "M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3zM9 12l2 2 4-4",
};

/** `exact` leaves it unmarked on the pages below it. */
export function NavLink({ href, icon, exact, children }: { href: string; icon?: keyof typeof ICONS; exact?: boolean; children: string }) {
  const path = usePathname(), here = path === href || (!exact && path.startsWith(`${href}/`));
  const link = useRef<HTMLAnchorElement>(null);
  // On a phone the menu scrolls sideways: bring the current page into view.
  useEffect(() => { if (here) link.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" }); }, [here]);
  return (
    <Link ref={link} href={href} aria-current={here ? "page" : undefined} className="nav-link">
      {icon && <svg viewBox="0 0 24 24" className="size-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICONS[icon]} /></svg>}
      {children}
    </Link>
  );
}
