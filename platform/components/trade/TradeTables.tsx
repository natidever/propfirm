"use client";

import { Fragment, useEffect, useState } from "react";
import { signed, when } from "@/lib/format";
import { getBrowserClient } from "@/lib/supabase/client";
import { closePrice, pairName, sideName, type ClosedTrade, type Order, type Position, type Quote, type TradingState } from "@/lib/trading";
import { Level, optional } from "./OrderTicket";

type Act = (fn: string, args: Record<string, unknown>) => Promise<boolean>;
const tone = (n: number) => (n < 0 ? "text-danger" : "text-ok");
const Side = ({ side, extra = "" }: { side: number; extra?: string }) => <span className={`font-semibold ${side === 1 ? "text-ok" : "text-danger"}`}>{sideName(side)}{extra}</span>;

export function TradeTables({ id, state, busy, act, pick }: { id: string; state: TradingState; busy: boolean; act: Act; pick: (symbol: string) => void }) {
  const [tab, setTab] = useState<"open" | "orders" | "history">("open");
  const quotes = Object.fromEntries(state.symbols.map((q) => [q.symbol, q]));
  const tabs = { open: `Open trades (${state.positions.length})`, orders: `Waiting orders (${state.orders.length})`, history: `History (${state.closed})` };
  return (
    <section className="flex h-full min-h-0 flex-col">
      <div role="tablist" className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-2">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`cursor-pointer border-b-2 px-3 py-2.5 text-[0.82rem] font-semibold whitespace-nowrap ${tab === k ? "border-blue text-text" : "border-transparent text-muted hover:text-text"}`}>{tabs[k]}</button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-auto">
        {tab === "open" && <OpenTrades positions={state.positions} quotes={quotes} busy={busy} act={act} pick={pick} />}
        {tab === "orders" && <Orders orders={state.orders} quotes={quotes} busy={busy} act={act} />}
        {tab === "history" && <History id={id} count={state.closed} quotes={quotes} />}
      </div>
    </section>
  );
}

const Nothing = ({ children }: { children: string }) => <p className="p-5 text-[0.88rem] text-muted">{children}</p>;

function OpenTrades({ positions, quotes, busy, act, pick }: { positions: Position[]; quotes: Record<string, Quote>; busy: boolean; act: Act; pick: (symbol: string) => void }) {
  const [editing, setEditing] = useState<number | null>(null);
  if (!positions.length) return <Nothing>No open trades. Choose a pair, set your lots, then buy or sell.</Nothing>;
  return (
    <table className="data-table">
      <thead><tr><th>Trade</th><th>Profit</th><th><span className="sr-only">Actions</span></th><th>Opened at</th><th>Now</th><th>Stop loss</th><th>Take profit</th><th>Time</th><th>Ticket</th></tr></thead>
      <tbody>
        {positions.map((p) => {
          const q = quotes[p.symbol];
          return (
            <Fragment key={p.ticket}>
              <tr>
                <td className="whitespace-nowrap"><button className="cursor-pointer font-semibold hover:underline" onClick={() => pick(p.symbol)}>{pairName(p.symbol)}</button> <Side side={p.side} extra={` ${p.lots.toFixed(2)}`} /></td>
                <td className={`font-semibold ${tone(p.profit)}`}>{signed(p.profit)}</td>
                <td className="whitespace-nowrap">
                  <button className="btn btn-outline btn-sm mr-2" disabled={busy} onClick={() => act("close_trade", { p_ticket: p.ticket })}>Close</button>
                  <button className="btn btn-ghost btn-sm" aria-expanded={editing === p.ticket} onClick={() => setEditing(editing === p.ticket ? null : p.ticket)}>Edit</button>
                </td>
                <td>{p.open_price.toFixed(q.digits)}</td>
                <td>{closePrice(p.side, q).toFixed(q.digits)}</td>
                <td>{p.sl?.toFixed(q.digits) ?? "None"}</td>
                <td>{p.tp?.toFixed(q.digits) ?? "None"}</td>
                <td className="whitespace-nowrap text-muted">{when(p.opened_at)}</td>
                <td className="text-muted">{p.ticket}</td>
              </tr>
              {editing === p.ticket && <tr><td colSpan={9}><EditTrade p={p} q={q} busy={busy} act={act} done={() => setEditing(null)} /></td></tr>}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function EditTrade({ p, q, busy, act, done }: { p: Position; q: Quote; busy: boolean; act: Act; done: () => void }) {
  const [sl, setSl] = useState(p.sl?.toFixed(q.digits) ?? "");
  const [tp, setTp] = useState(p.tp?.toFixed(q.digits) ?? "");
  const [lots, setLots] = useState((p.lots / 2).toFixed(2));
  const step = 1 / 10 ** q.digits, now = closePrice(p.side, q);
  const then = async (work: Promise<boolean>) => { if (await work) done(); };
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void then(act("set_stops", { p_ticket: p.ticket, p_sl: optional(sl), p_tp: optional(tp) })); }}>
        <Level id="edit-sl" label="Stop loss" value={sl} set={setSl} step={step} start={now} />
        <Level id="edit-tp" label="Take profit" value={tp} set={setTp} step={step} start={now} />
        <button className="btn btn-primary" disabled={busy}>Save</button>
      </form>
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void then(act("close_trade", { p_ticket: p.ticket, p_lots: Number(lots) })); }}>
        <div><label htmlFor="part" className="label">Lots to close</label><input id="part" className="field" type="number" required min="0.01" max={p.lots} step="0.01" value={lots} onChange={(e) => setLots(e.target.value)} /></div>
        <button className="btn btn-outline" disabled={busy}>Close part</button>
      </form>
    </div>
  );
}

function Orders({ orders, quotes, busy, act }: { orders: Order[]; quotes: Record<string, Quote>; busy: boolean; act: Act }) {
  if (!orders.length) return <Nothing>No waiting orders. Use Limit or Stop to trade at a price you choose.</Nothing>;
  return (
    <table className="data-table">
      <thead><tr><th>Order</th><th>At</th><th><span className="sr-only">Actions</span></th><th>Now</th><th>Stop loss</th><th>Take profit</th><th>Ticket</th></tr></thead>
      <tbody>
        {orders.map((o) => {
          const q = quotes[o.symbol];
          return (
            <tr key={o.ticket}>
              <td className="whitespace-nowrap"><b>{pairName(o.symbol)}</b> <Side side={o.side} extra={` ${o.kind} ${o.lots.toFixed(2)}`} /></td>
              <td>{o.price.toFixed(q.digits)}</td>
              <td><button className="btn btn-outline btn-sm" disabled={busy} onClick={() => act("cancel_order", { p_ticket: o.ticket })}>Cancel</button></td>
              <td>{closePrice(-o.side, q).toFixed(q.digits)}</td>
              <td>{o.sl?.toFixed(q.digits) ?? "None"}</td>
              <td>{o.tp?.toFixed(q.digits) ?? "None"}</td>
              <td className="text-muted">{o.ticket}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function History({ id, count, quotes }: { id: string; count: number; quotes: Record<string, Quote> }) {
  const [trades, setTrades] = useState<ClosedTrade[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let dead = false;
    void getBrowserClient().from("positions").select("*").eq("account", id).not("closed_at", "is", null).order("closed_at", { ascending: false }).limit(200)
      .then(({ data, error }) => { if (!dead) { setFailed(!!error); if (data) setTrades(data as ClosedTrade[]); } });
    return () => { dead = true; };
  }, [id, count]);
  if (failed) return <Nothing>Your history could not load. Open this tab again to retry.</Nothing>;
  if (!trades) return <Nothing>Loading…</Nothing>;
  if (!trades.length) return <Nothing>No closed trades yet.</Nothing>;
  return (
    <table className="data-table">
      <thead><tr><th>Trade</th><th>Profit</th><th>Opened at</th><th>Closed at</th><th>Closed by</th><th>Closed</th><th>Ticket</th></tr></thead>
      <tbody>
        {trades.map((t) => {
          const { digits } = quotes[t.symbol];
          return (
            <tr key={t.ticket}>
              <td className="whitespace-nowrap"><b>{pairName(t.symbol)}</b> <Side side={t.side} extra={` ${t.lots.toFixed(2)}`} /></td>
              <td className={`font-semibold ${tone(t.profit)}`}>{signed(t.profit)}</td>
              <td>{t.open_price.toFixed(digits)}</td>
              <td>{t.close_price.toFixed(digits)}</td>
              <td>{t.why}</td>
              <td className="whitespace-nowrap text-muted">{when(t.closed_at)}</td>
              <td className="text-muted">{t.ticket}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
