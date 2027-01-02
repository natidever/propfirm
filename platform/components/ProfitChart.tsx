"use client";

import { useState } from "react";
import { cash, signed, when } from "@/lib/format";

export type Point = { at: string; total: number; profit: number };

/** Total profit after each trade (or each day, for long histories), in even steps. Point at it, or use the arrow keys, to read one trade. */
export function ProfitChart({ points, daily }: { points: Point[]; daily: boolean }) {
  const [at, setAt] = useState<number | null>(null);
  const line = [0, ...points.map((p) => p.total)], low = Math.min(...line), high = Math.max(...line), room = (high - low || 1) * 0.08;
  const x = (i: number) => (i / (line.length - 1)) * 100, y = (v: number) => ((high + room - v) / (high - low + 2 * room || 1)) * 100;
  const path = line.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(3)} ${y(v).toFixed(3)}`).join("");
  const p = at ? points[at - 1] : null, last = points[points.length - 1];
  const marks = [high, low].filter((v, i) => v !== 0 && Math.abs(y(v) - y(0)) > 9 && (i === 0 || v !== high));
  const move = (to: number) => setAt(Math.min(points.length, Math.max(1, to)));
  return (
    <figure>
      <div className="flex gap-3">
        <div tabIndex={0} role="img" aria-label={`Total profit after each of ${points.length} ${daily ? "days" : "trades"}. It ends at ${cash(last.total)}.`} className="relative h-[240px] min-w-0 flex-1 cursor-crosshair touch-pan-y sm:h-[300px]"
          onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); move(Math.round(((e.clientX - r.left) / r.width) * points.length)); }} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          onKeyDown={(e) => { const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (by) { e.preventDefault(); move((at ?? points.length + 1) + by); } else if (e.key === "Escape") setAt(null); }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full [&_path]:[vector-effect:non-scaling-stroke]" aria-hidden>
            {marks.map((v) => <path key={v} d={`M0 ${y(v)}H100`} stroke="var(--line)" />)}
            <path d={`${path}L100 ${y(0)}H0Z`} fill="var(--link)" opacity="0.1" />
            <path d={`M0 ${y(0)}H100`} stroke="var(--line-strong)" />
            <path d={path} fill="none" stroke="var(--link)" strokeWidth="2" strokeLinejoin="round" />
            {p && <path d={`M${x(at!)} 0V100`} stroke="var(--faint)" />}
          </svg>
          <span className="absolute size-2.5 -translate-1/2 rounded-full bg-link ring-2 ring-ground" style={{ left: `${p ? x(at!) : 100}%`, top: `${y((p ?? last).total)}%` }} />
          {p && (
            <div className="pointer-events-none absolute top-2 z-10 rounded-[10px] border border-line-strong bg-raised px-3 py-2 text-[0.8rem] whitespace-nowrap" style={x(at!) > 50 ? { right: `calc(${100 - x(at!)}% + 12px)` } : { left: `calc(${x(at!)}% + 12px)` }}>
              <p className="text-[0.95rem] font-semibold">{signed(p.total)}</p>
              <p className="text-muted">{daily ? "This day" : "This trade"}: {signed(p.profit)}</p>
              <p className="text-faint">{when(p.at)}</p>
            </div>
          )}
        </div>
        <div className="relative w-[4.5rem] text-[0.75rem] text-faint" aria-hidden>
          {[0, ...marks].map((v) => <span key={v} className="absolute left-0 -translate-y-1/2" style={{ top: `${y(v)}%` }}>{Math.round(v).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })}</span>)}
        </div>
      </div>
      <figcaption className="mt-3 flex justify-between gap-4 pr-[5.25rem] text-[0.8rem] text-faint"><span>{when(points[0].at).split(",")[0]}</span>{points.length > 1 && <span>{when(last.at).split(",")[0]}</span>}</figcaption>
    </figure>
  );
}
