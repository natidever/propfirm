"use client";

import { useState } from "react";
import { cash } from "@/lib/format";
import { closePrice, pairName, sideName, type Quote } from "@/lib/trading";

type Kind = "market" | "limit" | "stop";
/** "" means not set. */
export const optional = (text: string) => (text.trim() === "" ? null : Number(text));

export function OrderTicket({ quote, free, disabled, act }: { quote: Quote; free: number; disabled: boolean; act: (fn: string, args: Record<string, unknown>) => Promise<boolean> }) {
  const [kind, setKind] = useState<Kind>("market");
  const [lots, setLots] = useState("0.10");
  const [price, setPrice] = useState("");
  const [sl, setSl] = useState("");
  const [tp, setTp] = useState("");
  const size = Number(lots) || 0, step = 1 / 10 ** quote.digits, margin = size * quote.margin;

  const send = async (side: 1 | -1) => {
    const common = { p_symbol: quote.symbol, p_side: side, p_lots: Number(lots), p_sl: optional(sl), p_tp: optional(tp) };
    const done = kind === "market" ? await act("open_trade", common) : await act("place_order", { ...common, p_kind: kind, p_price: optional(price) });
    if (done) { setSl(""); setTp(""); setPrice(""); }
  };
  // The stop loss tells us which way the trader means to go.
  const side = sl ? (Number(sl) < (optional(price) ?? quote.bid) ? 1 : -1) : tp ? (Number(tp) > (optional(price) ?? quote.bid) ? 1 : -1) : null;
  const entry = side && (kind === "market" ? (side === 1 ? quote.ask : quote.bid) : optional(price));
  const result = (level: string) => (side && entry && level ? (Number(level) - entry) * side * size * quote.value : null);
  const risk = result(sl), reward = result(tp);

  return (
    <form className="space-y-3 p-4" onSubmit={(e) => e.preventDefault()}>
      <h2 className="text-[1.05rem] font-semibold">{pairName(quote.symbol)}</h2>
      <div role="group" aria-label="Order type" className="grid grid-cols-3 gap-1 rounded-[10px] bg-raised p-1">
        {(["market", "limit", "stop"] as Kind[]).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`cursor-pointer rounded-[8px] py-1.5 text-[0.82rem] font-semibold capitalize ${kind === k ? "bg-ground text-text shadow-[0_1px_3px_rgb(6_21_51/0.16)]" : "text-muted hover:text-text"}`}>{k}</button>
        ))}
      </div>
      <div>
        <label htmlFor="lots" className="label">Lots</label>
        <div className="flex gap-1">
          <button type="button" aria-label="Fewer lots" className="btn btn-outline px-3" onClick={() => setLots(Math.max(0.01, size - (size > 1 ? 0.1 : 0.01)).toFixed(2))}>−</button>
          <input id="lots" className="field text-center" type="number" inputMode="decimal" min="0.01" max="100" step="0.01" value={lots} onChange={(e) => setLots(e.target.value)} />
          <button type="button" aria-label="More lots" className="btn btn-outline px-3" onClick={() => setLots(Math.min(100, size + (size >= 1 ? 0.1 : 0.01)).toFixed(2))}>+</button>
        </div>
      </div>
      {kind !== "market" && <Level id="price" label={`Price for the ${kind} order`} value={price} set={setPrice} step={step} start={quote.bid} />}
      <div className="grid grid-cols-2 gap-3">
        <Level id="sl" label="Stop loss" value={sl} set={setSl} step={step} start={quote.bid} />
        <Level id="tp" label="Take profit" value={tp} set={setTp} step={step} start={quote.bid} />
      </div>
      <dl className="space-y-1 text-[0.8rem] [&>div]:flex [&>div]:justify-between [&_dt]:text-faint">
        <div><dt>Margin needed</dt><dd className={margin > free ? "text-danger" : ""}>{cash(margin)}</dd></div>
        <div><dt>Free margin</dt><dd>{cash(free)}</dd></div>
        {quote.kind === "forex" ? <div><dt>One pip</dt><dd>{cash(size * quote.value * step * 10)}</dd></div> : <div><dt>If the price moves by 1</dt><dd>{cash(size * quote.value)}</dd></div>}
        {risk !== null && <div><dt>At stop loss</dt><dd className={risk < 0 ? "text-danger" : "text-ok"}>about {cash(risk)}</dd></div>}
        {reward !== null && <div><dt>At take profit</dt><dd className={reward < 0 ? "text-danger" : "text-ok"}>about {cash(reward)}</dd></div>}
      </dl>
      {/* Always in sight, also on a short laptop screen. */}
      <div className="grid grid-cols-2 gap-2 bg-ground py-1 lg:sticky lg:bottom-0">
        {([-1, 1] as const).map((s) => (
          <button key={s} type="button" disabled={disabled || !quote.live} onClick={() => send(s)}
            className={`cursor-pointer rounded-[10px] px-3 py-2.5 text-left text-white disabled:cursor-not-allowed disabled:opacity-40 ${s === 1 ? "bg-up hover:brightness-110" : "bg-down hover:brightness-110"}`}>
            <span className="block text-[0.8rem] font-medium">{sideName(s)}{kind !== "market" && ` ${kind}`}</span>
            <span className="block text-[1.05rem] font-semibold">{kind === "market" ? closePrice(-s, quote).toFixed(quote.digits) : optional(price)?.toFixed(quote.digits) ?? "Set a price"}</span>
          </button>
        ))}
      </div>
      <p className="text-center text-[0.75rem] text-faint">{quote.live ? `Spread ${quote.kind === "forex" ? `${((quote.ask - quote.bid) / step / 10).toFixed(1)} pips` : (quote.ask - quote.bid).toFixed(quote.digits)}` : "This market is closed now."}</p>
    </form>
  );
}

export function Level({ id, label, value, set, step, start }: { id: string; label: string; value: string; set: (v: string) => void; step: number; start: number }) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {/* An empty box starts at the current price, so the arrows do not begin at zero. */}
      <input id={id} className="field" type="number" inputMode="decimal" step={step} placeholder="Not set" value={value}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => { if (!value && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); set(String(start)); } }} />
    </div>
  );
}
