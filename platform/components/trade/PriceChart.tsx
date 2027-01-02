"use client";

import type { Chart, KLineData } from "klinecharts";
import { useEffect, useRef, useState } from "react";
import { loadDesk, PERIODS, saveDesk } from "@/lib/desk";
import { rpc, type Bar } from "@/lib/trading";

export type Line = { price: number; label: string; color: string };
type Lib = typeof import("klinecharts");

const UP = "#0b9a55", DOWN = "#e03a2d", LINE = "#1a2539", FAINT = "#8d9cb5";
const FONT = "ui-sans-serif, system-ui, sans-serif";
const INDICATORS = [
  { name: "MA", label: "Moving average", main: true }, { name: "EMA", label: "EMA", main: true }, { name: "BOLL", label: "Bollinger bands", main: true },
  { name: "RSI", label: "RSI", main: false }, { name: "MACD", label: "MACD", main: false },
];
const DRAWINGS = [
  { name: "segment", label: "Trend line" }, { name: "horizontalStraightLine", label: "Horizontal line" },
  { name: "fibonacciLine", label: "Fibonacci" }, { name: "parallelStraightLine", label: "Channel" },
];
const toBar = ([timestamp, open, high, low, close]: Bar): KLineData => ({ timestamp, open, high, low, close });
const toPeriod = (m: number) => (m < 60 ? { type: "minute" as const, span: m } : m < 1440 ? { type: "hour" as const, span: m / 60 } : { type: "day" as const, span: 1 });
const minutesOf = (p: { type: string; span: number }) => p.span * (p.type === "minute" ? 1 : p.type === "hour" ? 60 : 1440);

const addIndicator = (chart: Chart, name: string) => chart.createIndicator({ name, ...(INDICATORS.find((i) => i.name === name)?.main && { paneId: "candle_pane" }) }, true);

/** Remembers the finished drawings of this market. */
function keep(chart: Chart, symbol: string) {
  if (chart.getSymbol()?.ticker !== symbol) return; // the trader already went to another market
  const list = chart.getOverlays({ groupId: "drawings" }).filter((o) => o.currentStep === -1).map((o) => ({ name: o.name, points: o.points.map((p) => ({ timestamp: p.timestamp, value: p.value })) }));
  saveDesk({ drawings: { ...loadDesk().drawings, [symbol]: list } });
}

/** Without points, the trader places it by hand. A right click removes one. */
function draw(chart: Chart, symbol: string, name: string, points?: { timestamp?: number; value?: number }[]) {
  const save = () => { setTimeout(() => keep(chart, symbol)); }; // after the chart has finished the change
  chart.createOverlay({ name, groupId: "drawings", ...(points && { points }), onDrawEnd: save, onPressedMoveEnd: save, onRightClick: save });
}

let registered = false;
/** A full-width level with a name on the chart and its price on the axis. */
function registerLine(lib: Lib) {
  if (registered) return;
  registered = true;
  lib.registerOverlay<Line>({
    name: "level",
    totalStep: 2,
    createPointFigures: ({ coordinates: [c], bounding, overlay: { extendData: d } }) => [
      { type: "line", ignoreEvent: true, attrs: { coordinates: [{ x: 0, y: c.y }, { x: bounding.width, y: c.y }] }, styles: { style: "dashed", color: d.color, dashedValue: [4, 4] } },
      { type: "text", ignoreEvent: true, attrs: { x: 8, y: c.y - 2, text: d.label, baseline: "bottom" }, styles: { color: d.color, backgroundColor: "transparent", size: 11, family: FONT, paddingLeft: 0, paddingTop: 0, paddingBottom: 0 } },
    ],
    createYAxisFigures: ({ coordinates: [c], bounding, chart, overlay: { extendData: d } }) => ({
      type: "text", ignoreEvent: true, attrs: { x: bounding.width, y: c.y, text: d.price.toFixed(chart.getSymbol()?.pricePrecision ?? 5), align: "right", baseline: "middle" },
      styles: { color: "#ffffff", backgroundColor: d.color, size: 11, family: FONT },
    }),
  });
}

export function PriceChart({ symbol, digits, minutes, pickMinutes, bars, lines }: { symbol: string; digits: number; minutes: number; pickMinutes: (minutes: number) => void; bars: Bar[]; lines: Line[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [chart, setChart] = useState<Chart | null>(null);
  const push = useRef<((bar: KLineData) => void) | null>(null);
  const [indicators, setIndicators] = useState<string[]>(() => loadDesk().indicators.filter((n) => INDICATORS.some((i) => i.name === n)));
  const firstIndicators = useRef(indicators);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = box.current!;
    let dead = false, lib: Lib, made: Chart | null = null, request = 0;
    const resize = new ResizeObserver(() => made?.resize());
    void import("klinecharts").then((loaded) => {
      if (dead) return;
      lib = loaded;
      registerLine(lib);
      made = lib.init(element, {
        styles: {
          grid: { horizontal: { color: LINE }, vertical: { color: LINE } },
          candle: {
            bar: { upColor: UP, downColor: DOWN, noChangeColor: FAINT, upBorderColor: UP, downBorderColor: DOWN, upWickColor: UP, downWickColor: DOWN },
            priceMark: { last: { upColor: UP, downColor: DOWN, text: { family: FONT } }, high: { color: FAINT, textFamily: FONT }, low: { color: FAINT, textFamily: FONT } },
            tooltip: { title: { show: false }, legend: { color: FAINT, family: FONT, template: ["open", "high", "low", "close"].map((k) => ({ title: k[0].toUpperCase() + " ", value: `{${k}}` })) } },
          },
          indicator: { tooltip: { title: { family: FONT }, legend: { family: FONT } } },
          xAxis: { axisLine: { color: LINE }, tickLine: { show: false }, tickText: { color: FAINT, family: FONT } },
          yAxis: { axisLine: { color: LINE }, tickLine: { show: false }, tickText: { color: FAINT, family: FONT } },
          separator: { color: "#3a4c6c" },
          crosshair: { horizontal: { line: { color: FAINT }, text: { backgroundColor: "#3a4c6c", borderColor: "#3a4c6c", family: FONT } }, vertical: { line: { color: FAINT }, text: { backgroundColor: "#3a4c6c", borderColor: "#3a4c6c", family: FONT } } },
        },
      });
      if (!made) return;
      made.setDataLoader({
        getBars: async ({ type, timestamp, symbol: s, period, callback }) => {
          const mine = ++request;
          try {
            const list = await rpc<Bar[]>("bars", { p_symbol: s.ticker, p_minutes: minutesOf(period), p_before: type === "init" ? null : new Date(timestamp!).toISOString() });
            // A slow answer for a pair or period the trader already left must not reach the chart.
            if (dead || mine !== request) return;
            setFailed(false);
            callback(list.map(toBar), { forward: list.length > 0, backward: false });
          } catch {
            if (!dead && mine === request) setFailed(true);
          }
        },
        subscribeBar: ({ callback }) => { push.current = callback; },
        unsubscribeBar: () => { push.current = null; },
      });
      for (const name of firstIndicators.current) addIndicator(made, name);
      resize.observe(element);
      setChart(made);
    }, () => setFailed(true));
    return () => {
      dead = true;
      push.current = null;
      resize.disconnect();
      if (made) lib.dispose(element);
    };
  }, []);

  useEffect(() => { chart?.setSymbol({ ticker: symbol, pricePrecision: digits, volumePrecision: 0 }); }, [chart, symbol, digits]);
  useEffect(() => { chart?.setPeriod(toPeriod(minutes)); }, [chart, minutes]);
  // Each market has its own drawings.
  useEffect(() => {
    if (!chart) return;
    chart.removeOverlay({ groupId: "drawings" });
    for (const { name, points } of loadDesk().drawings[symbol] ?? []) if (DRAWINGS.some((d) => d.name === name)) draw(chart, symbol, name, points);
  }, [chart, symbol]);

  useEffect(() => {
    const last = chart?.getDataList().at(-1)?.timestamp;
    if (!chart || !push.current || !bars.length || last === undefined) return;
    // The screen slept through more than one candle: load them all again.
    if (bars[0][0] > last) return chart.resetData();
    for (const bar of bars) if (bar[0] >= last) push.current(toBar(bar));
  }, [chart, bars]);

  const key = JSON.stringify(lines);
  useEffect(() => {
    if (!chart) return;
    chart.removeOverlay({ groupId: "levels" });
    for (const line of JSON.parse(key) as Line[]) chart.createOverlay({ name: "level", groupId: "levels", lock: true, points: [{ value: line.price }], extendData: line });
  }, [chart, key]);

  const toggle = (name: string) => {
    if (!chart) return;
    if (indicators.includes(name)) chart.removeIndicator({ name });
    else addIndicator(chart, name);
    const next = indicators.includes(name) ? indicators.filter((n) => n !== name) : [...indicators, name];
    setIndicators(next);
    saveDesk({ indicators: next });
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-1.5">
        <div role="group" aria-label="Chart period" className="flex gap-1">
          {PERIODS.map((p) => <button key={p.minutes} type="button" aria-pressed={minutes === p.minutes} onClick={() => pickMinutes(p.minutes)} className={`cursor-pointer rounded-[8px] px-2.5 py-1.5 text-[0.8rem] font-semibold ${minutes === p.minutes ? "bg-blue-soft text-link" : "text-muted hover:text-text"}`}>{p.label}</button>)}
        </div>
        <Menu label={indicators.length ? `Indicators (${indicators.length})` : "Indicators"}>
          {INDICATORS.map((i) => (
            <label key={i.name} className="flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-hover">
              <input type="checkbox" className="check" checked={indicators.includes(i.name)} onChange={() => toggle(i.name)} />{i.label}
            </label>
          ))}
        </Menu>
        <Menu label="Draw">
          {DRAWINGS.map((d) => <button key={d.name} type="button" className="block w-full cursor-pointer px-3 py-2 text-left hover:bg-hover" onClick={(e) => { if (chart) draw(chart, symbol, d.name); close(e.currentTarget); }}>{d.label}</button>)}
          <button type="button" className="block w-full cursor-pointer border-t border-line px-3 py-2 text-left hover:bg-hover" onClick={(e) => { const last = chart?.getOverlays({ groupId: "drawings" }).at(-1); if (chart && last) { chart.removeOverlay({ id: last.id }); keep(chart, symbol); } close(e.currentTarget); }}>Remove last drawing</button>
          <button type="button" className="block w-full cursor-pointer px-3 py-2 text-left text-danger hover:bg-hover" onClick={(e) => { if (chart) { chart.removeOverlay({ groupId: "drawings" }); keep(chart, symbol); } close(e.currentTarget); }}>Remove all drawings</button>
        </Menu>
      </div>
      <div ref={box} className="min-h-0 flex-1" role="img" aria-label={`${symbol} price chart`} />
      {failed && (
        <div className="absolute inset-x-0 top-1/2 text-center text-[0.88rem] text-muted">
          <p className="mb-2">The chart could not load.</p>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setFailed(false); chart?.resetData(); }}>Try again</button>
        </div>
      )}
    </div>
  );
}

const close = (element: HTMLElement) => element.closest("details")?.removeAttribute("open");

function Menu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="relative text-[0.82rem]" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.removeAttribute("open"); }}>
      <summary className="btn btn-ghost btn-sm list-none">{label}</summary>
      <div tabIndex={-1} className="absolute left-0 z-20 mt-1 w-48 rounded-[10px] border border-line bg-ground py-1 shadow-[0_12px_32px_rgb(6_21_51/0.16)]">{children}</div>
    </details>
  );
}
