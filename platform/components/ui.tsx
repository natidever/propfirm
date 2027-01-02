import Link from "next/link";
import type { InputHTMLAttributes, ReactNode } from "react";
import type { Event, Trader } from "@/lib/data";
import { when } from "@/lib/format";
import { NavLink } from "./NavLink";

/** The firm's name. */
export const FIRM = "TradeOriix";

export const Logo = () => (
  <Link href="/" className="flex w-fit items-center gap-2.5 text-[1.2rem] font-bold tracking-[-0.03em] text-text">
    <svg viewBox="0 0 32 32" className="size-7" aria-hidden><rect width="32" height="32" rx="9" fill="var(--blue)" /><path d="M7 21l6-7 5 4 7-9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
    {FIRM}
  </Link>
);

/** Signed-in pages: menu at the side, or across the top on a phone. */
export function Shell({ me, children }: { me: Trader; children: ReactNode }) {
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[248px_minmax(0,1fr)]">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-3 border-b border-line bg-raised px-4 py-3 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:border-r lg:border-b-0 lg:p-5">
        <div className="mr-auto lg:mr-0 lg:mb-5"><Logo /></div>
        <Link href="/challenge" className="btn btn-primary max-lg:h-9 max-lg:px-3 lg:mb-3">New challenge</Link>
        <nav aria-label="Main" className="-mx-1 flex w-full gap-1 overflow-x-auto px-1 lg:mx-0 lg:flex-col lg:px-0">
          <NavLink href="/dashboard" icon="accounts">My accounts</NavLink>
          <NavLink href="/stats" icon="stats">My stats</NavLink>
          <NavLink href="/payouts" icon="payouts">Payouts</NavLink>
          <NavLink href="/certificates" icon="certificates">Certificates</NavLink>
          <NavLink href="/leaderboard" icon="leaderboard">Leaderboard</NavLink>
          <NavLink href="/offers" icon="offers">My offers</NavLink>
          <NavLink href="/invite" icon="invite">Partner program</NavLink>
          <NavLink href="/rules" icon="rules">Rules and FAQ</NavLink>
          <NavLink href="/settings" icon="settings">Settings</NavLink>
          {me.is_staff && <NavLink href="/staff" icon="staff">Staff</NavLink>}
          <form action="/auth/signout" method="post" className="shrink-0 lg:hidden"><button className="nav-link">Sign out</button></form>
        </nav>
        <div className="mt-auto hidden border-t border-line pt-4 lg:block">
          <p className="truncate text-[0.88rem] font-semibold">{me.full_name}</p>
          <p className="truncate text-[0.8rem] text-faint">{me.email}</p>
          <form action="/auth/signout" method="post"><button className="mt-2 cursor-pointer text-[0.82rem] font-semibold text-muted hover:text-text">Sign out</button></form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1080px] space-y-12 px-4 py-8 sm:px-8 lg:py-10">{children}</main>
    </div>
  );
}

export function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 space-y-4">
      <h2 className="text-[1.25rem] font-semibold tracking-[-0.02em]">{title}</h2>
      {children}
    </section>
  );
}

export const Card = ({ children }: { children: ReactNode }) => <article className="space-y-5 rounded-[16px] border border-line p-5 sm:p-6">{children}</article>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-[16px] bg-raised px-5 py-6 text-[0.92rem] text-muted">{children}</p>;

const TONES = { ok: "bg-ok-soft text-ok", caution: "bg-caution-soft text-caution", danger: "bg-danger-soft text-danger" };
export type Tone = keyof typeof TONES;
export const Badge = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`inline-block rounded-[7px] px-2.5 py-1 text-[0.78rem] font-semibold whitespace-nowrap ${TONES[tone]}`}>{children}</span>;

export const PAYOUT_STATUS = { requested: ["Being checked", "caution"], paid: ["Paid", "ok"], refused: ["Refused", "danger"] } as const;

/** How much of a limit is left, or of a target is done. */
export function Gauge({ label, value, share, color, hint }: { label: string; value: string; share: number; color: string; hint: string }) {
  return (
    <div className="min-w-0 text-[0.8rem]">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="text-muted">{label}</span><span className="text-[0.95rem] font-semibold">{value}</span></p>
      <div className="meter my-2"><div className={color} style={{ width: `${Math.min(1, Math.max(0, share)) * 100}%` }} /></div>
      <p className="text-faint">{hint}</p>
    </div>
  );
}
/** Blue while there is room, then amber, then red. */
export const roomColor = (share: number) => (share < 0.25 ? "bg-danger" : share < 0.5 ? "bg-caution" : "bg-link");

export function Field({ label, className = "min-w-[180px] flex-1", ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={className}>
      <span className="label">{label}</span>
      <input required className="field" {...input} />
    </label>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-4">
      {items.map(([name, value]) => (
        <div key={name} className="min-w-0">
          <dt className="text-[0.8rem] text-faint">{name}</dt>
          <dd className="text-[1.05rem] font-semibold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The main numbers of a page, side by side. */
export function Numbers({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-line bg-line lg:flex">
      {items.map(([name, value]) => <div key={name} className="bg-raised px-5 py-4 max-lg:last:odd:col-span-2 lg:flex-1"><dt className="text-[0.82rem] text-muted">{name}</dt><dd className="mt-0.5 text-[1.5rem] font-semibold tracking-[-0.02em]">{value}</dd></div>)}
    </dl>
  );
}

export function EventList({ events, names }: { events: Event[]; names?: Record<string, string> }) {
  return <ul className="divide-y divide-line text-[0.88rem]">{events.map((e) => <li key={e.id} className="gap-6 py-2.5 break-words sm:grid sm:grid-cols-[190px_minmax(0,1fr)]"><span className="block text-faint">{when(e.at)}</span><span>{names?.[e.trader] && <b>{names[e.trader]}: </b>}{e.what}</span></li>)}</ul>;
}
