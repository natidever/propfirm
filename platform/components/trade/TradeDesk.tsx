"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { News } from "@/lib/data";
import { loadDesk, saveDesk } from "@/lib/desk";
import { cash, signed, usd, when } from "@/lib/format";
import { KINDS, pairName, rpc, sideName, type TradingState } from "@/lib/trading";
import { Gauge, roomColor } from "../ui";
import { OrderTicket } from "./OrderTicket";
import { PriceChart, type Line } from "./PriceChart";
import { TradeTables } from "./TradeTables";

type Props = { id: string; name: string; size: number; steps: number; daily: number; overall: number; minDays: number; demo: boolean; mine: boolean; news: News[]; newsMinutes: number };
type View = { symbol: string; minutes: number };
type Snapshot = View & { state: TradingState; before: Record<string, number>; now: number };

export function TradeDesk({ id, name, size, steps, daily, overall, minDays, demo, mine, news, newsMinutes }: Props) {
  const [view, setView] = useState<View>(() => { const { symbol, minutes } = loadDesk(); return { symbol, minutes }; }); // not on screen before the first answer, so the server agrees
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const sent = useRef(0), shown = useRef(0);

  const refresh = useCallback(async () => {
    const mineIs = ++sent.current;
    try {
      const state = await rpc<TradingState>("trading_state", { p_account: id, p_symbol: view.symbol, p_minutes: view.minutes });
      if (mineIs < shown.current) return; // a newer answer is already on screen
      shown.current = mineIs;
      setSnap((old) => ({ ...view, state, now: Date.now(), before: Object.fromEntries(old?.state.symbols.map((q) => [q.symbol, q.bid]) ?? []) }));
      setOffline(false);
      if (!state.symbols.some((q) => q.symbol === view.symbol)) setView((v) => ({ ...v, symbol: state.symbols[0].symbol })); // a remembered market that is no longer offered
    } catch {
      setOffline(true);
    }
  }, [id, view]);

  useEffect(() => {
    let dead = false, timer = 0;
    // The next read waits for the last one, so a slow connection never piles up.
    const loop = async () => {
      if (!document.hidden) await refresh();
      if (!dead) timer = window.setTimeout(loop, 1000);
    };
    void loop();
    const back = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => { dead = true; window.clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, [refresh]);

  const markets = useRef<HTMLElement>(null), ready = !!snap;
  useEffect(() => {
    if (!ready) return;
    saveDesk(view);
    markets.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" });
  }, [view, ready]);

  // News can be added or moved while the screen stays open.
  const router = useRouter();
  useEffect(() => { const timer = window.setInterval(() => router.refresh(), 600_000); return () => window.clearInterval(timer); }, [router]);

  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(null), 6000);
    return () => window.clearTimeout(timer);
  }, [note]);

  const act = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true);
    try {
      setNote({ text: await rpc<string>(fn, fn === "open_trade" || fn === "place_order" ? { p_account: id, ...args } : args), bad: false });
      return true;
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
      return false;
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  const state = snap?.state;
  const lines = useMemo<Line[]>(() => {
    if (!state) return [];
    const at = <T extends { symbol: string }>(list: T[]) => list.filter((x) => x.symbol === view.symbol);
    const stops = (x: { sl: number | null; tp: number | null; ticket: number }) => [
      ...(x.sl ? [{ price: x.sl, label: `Stop loss ${x.ticket}`, color: "#e5483b" }] : []),
      ...(x.tp ? [{ price: x.tp, label: `Take profit ${x.ticket}`, color: "#0f9d58" }] : []),
    ];
    return [
      ...at(state.positions).flatMap((p) => [{ price: p.open_price, label: `${sideName(p.side)} ${p.lots.toFixed(2)}`, color: "#2f74ff" }, ...stops(p)]),
      ...at(state.orders).flatMap((o) => [{ price: o.price, label: `${sideName(o.side)} ${o.kind} ${o.lots.toFixed(2)}`, color: "#c96a12" }, ...stops(o)]),
    ];
  }, [state, view.symbol]);

  if (!snap || !state) return <main className="grid min-h-dvh place-items-center text-muted">{offline ? "No connection. Trying again…" : "Loading your account…"}</main>;

  const a = state.account, quote = state.symbols.find((q) => q.symbol === view.symbol) ?? state.symbols[0]; // a pair can be withdrawn while on screen
  const open = a.equity - a.balance, active = a.status === "active";
  const near = news.map((n) => ({ ...n, left: (Date.parse(n.at) - snap.now) / 60_000 })).filter((n) => n.left > -newsMinutes && n.left < 60);
  const pick = (symbol: string) => setView((v) => ({ ...v, symbol }));

  return (
    <div className="flex min-h-dvh flex-col gap-2 bg-[#050a14] p-2 lg:h-dvh">
      <header className={`${PANEL} flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-2.5 max-sm:justify-between max-sm:gap-x-3`}>
        <div className="mr-auto max-sm:w-full">
          <Link href={`/account/${id}`} className="text-[0.8rem] font-semibold text-link hover:text-link-hover">← Account</Link>
          <h1 className="text-[1.05rem] font-semibold tracking-[-0.015em]">{name} · {a.funded ? "Funded" : `Step ${a.phase} of ${steps}`}</h1>
        </div>
        <Stat label="Balance" value={cash(a.balance)} />
        <Stat label="Equity" value={cash(a.equity)} />
        <Stat label="Open profit" value={signed(open)} tone={open < 0 ? "text-danger" : open > 0 ? "text-ok" : ""} />
        <div className="max-lg:hidden"><Stat label="Free margin" value={cash(a.equity - a.margin)} /></div>
      </header>

      {demo && <p className="rounded-[10px] bg-caution-soft px-4 py-1.5 text-center text-[0.8rem] font-medium text-caution">Practice prices made by a computer. They do not follow the real market.</p>}
      {(offline || !state.live) && <p role="alert" className="rounded-[10px] bg-danger-soft px-4 py-2 text-center text-[0.85rem] font-semibold text-danger">{offline ? "Connection lost. The numbers below are old. Trying again…" : "There is no live price right now. Trading is paused."}</p>}
      {active && near.map((n) => {
        const now = n.left <= newsMinutes, clock = (minutes: number) => new Date(Date.parse(n.at) + minutes * 60_000).toISOString().slice(11, 16);
        return <p key={n.id} role={now ? "alert" : undefined} className={`rounded-[10px] px-4 py-2 text-center text-[0.85rem] font-semibold ${now ? "bg-danger-soft text-danger" : "bg-caution-soft text-caution"}`}>{n.currency} news at {clock(0)} UTC: {n.title}. Do not open or close {n.currency} trades from {clock(-newsMinutes)} to {clock(newsMinutes)} UTC, or your whole payout can be refused.</p>;
      })}
      {!active && <p role="alert" className="rounded-[10px] bg-navy px-4 py-3 text-center text-[0.92rem] font-semibold text-white">{a.status === "passed" ? "You passed. We will check your identity, then start your funded account." : `This account has ${a.status}. ${a.reason ?? ""}`}</p>}

      <main className="grid min-h-0 flex-1 gap-2 lg:grid-cols-[210px_minmax(0,1fr)_290px] lg:grid-rows-[minmax(0,1fr)_minmax(180px,32%)]">
        <nav aria-label="Markets" className={`${PANEL} flex gap-1 overflow-x-auto p-1.5 lg:block lg:overflow-y-auto`} ref={markets}>
          <p className="sticky -top-1.5 z-10 hidden justify-between bg-ground px-3 py-2 text-[0.75rem] text-faint lg:flex"><span>Market</span><span>Sell, buy</span></p>
          {state.symbols.map((q, i) => {
            const move = q.bid - (snap.before[q.symbol] ?? q.bid), first = q.kind !== state.symbols[i - 1]?.kind && state.symbols.some((x) => x.kind !== "forex");
            return (
              <Fragment key={q.symbol}>
              {first && <p className="hidden px-3 pt-3 pb-1 text-[0.75rem] font-semibold text-muted first:pt-1 lg:block">{KINDS[q.kind]}</p>}
              <button aria-pressed={q.symbol === view.symbol} onClick={() => pick(q.symbol)}
                className={`shrink-0 scroll-mt-9 cursor-pointer rounded-[9px] px-3 py-2 text-left lg:flex lg:w-full lg:items-center lg:justify-between ${q.symbol === view.symbol ? "bg-blue-soft" : "hover:bg-raised"}`}>
                <span className="block text-[0.86rem] font-semibold">{pairName(q.symbol)}</span>
                <span className={`block text-[0.82rem] lg:text-right ${move > 0 ? "text-ok" : move < 0 ? "text-danger" : "text-muted"}`}>
                  <span className="block">{q.bid.toFixed(q.digits)}</span><span className="hidden lg:block">{q.ask.toFixed(q.digits)}</span>
                </span>
              </button>
              </Fragment>
            );
          })}
        </nav>
        <section className={`${PANEL} h-[380px] min-w-0 lg:h-auto`}>
          <PriceChart pickMinutes={(minutes) => setView((v) => ({ ...v, minutes }))} symbol={quote.symbol} digits={quote.digits} minutes={view.minutes} lines={lines} bars={snap.symbol === quote.symbol && snap.symbol === view.symbol && snap.minutes === view.minutes ? state.bars : NO_BARS} />
        </section>
        {/* On a phone the limits come before the markets; on a wide screen they stay in sight under the ticket. */}
        <aside className="contents lg:row-span-2 lg:flex lg:min-h-0 lg:flex-col lg:gap-2">
          <div className={`${PANEL} lg:min-h-0 lg:flex-1 lg:overflow-y-auto`}>
            {mine ? <OrderTicket key={quote.symbol} quote={quote} free={a.equity - a.margin} disabled={busy || !active || offline || !state.live} act={act} /> : <p className="p-4 text-[0.88rem] text-muted">You are viewing a trader’s account. Only the trader can trade on it.</p>}
            {!demo && <p className="px-4 pb-4 text-center text-[0.75rem] text-faint">Live prices from BiQuote. Small differences from other apps are normal.</p>}
          </div>
          <div className={`${PANEL} order-first grid grid-cols-3 gap-x-4 gap-y-3 px-4 py-3 lg:order-none lg:shrink-0 lg:grid-cols-1 [&_.meter]:h-2.5 lg:[@media(max-height:820px)]:gap-y-1.5 lg:[@media(max-height:820px)]:[&_.meter]:hidden lg:[@media(max-height:820px)]:[&_.meter+*]:hidden`}>
            <Room label="Daily loss left" left={a.equity - a.daily_floor} of={(size * daily) / 100} hint={`Fails at ${usd(a.daily_floor)}`} />
            <Room label="Overall loss left" left={a.equity - a.overall_floor} of={(size * overall) / 100} hint={`Fails at ${usd(a.overall_floor)}`} />
            {a.target ? (
              <Gauge label="Profit target" value={`${cash(Math.max(0, a.balance - size))} of ${usd(a.target - size)}`} share={(a.balance - size) / (a.target - size)} color="bg-ok"
                hint={`${a.traded_days} of ${minDays} trading days${a.ends_at ? `, ends ${when(a.ends_at)}` : ""}`} />
            ) : <Gauge label="Profit" value={signed(a.balance - size)} share={1} color={a.balance < size ? "bg-danger" : "bg-ok"} hint={`${a.traded_days} trading days`} />}
          </div>
        </aside>
        <div className={`${PANEL} min-h-[220px] min-w-0 overflow-hidden lg:col-span-2 lg:min-h-0`}>
          <TradeTables id={id} state={state} busy={busy || !mine || !active} act={act} pick={pick} />
        </div>
      </main>

      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-30 flex justify-center px-4">
        {note && <p className={`toast rounded-[10px] px-4 py-2.5 text-[0.9rem] font-semibold text-white shadow-[0_12px_32px_rgb(6_21_51/0.25)] ${note.bad ? "bg-down" : "bg-blue"}`}>{note.text}</p>}
      </div>
    </div>
  );
}

const PANEL = "rounded-[14px] border border-line bg-ground";
const NO_BARS: TradingState["bars"] = [];

function Stat({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return <dl><dt className="text-[0.78rem] text-faint">{label}</dt><dd className={`text-[1.05rem] font-semibold ${tone}`}>{value}</dd></dl>;
}

function Room({ label, left, of, hint }: { label: string; left: number; of: number; hint: string }) {
  const share = left / of;
  return <Gauge label={label} value={cash(Math.max(0, left))} share={share} color={roomColor(share)} hint={hint} />;
}
