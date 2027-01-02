export const PERIODS = [
  { minutes: 1, label: "1m" }, { minutes: 5, label: "5m" }, { minutes: 15, label: "15m" },
  { minutes: 60, label: "1h" }, { minutes: 240, label: "4h" }, { minutes: 1440, label: "1D" },
];

export type Drawing = { name: string; points: { timestamp?: number; value?: number }[] };
/** The trader's own screen: last market and period, indicators, and the drawings of each market. */
export type Desk = { symbol: string; minutes: number; indicators: string[]; drawings: Record<string, Drawing[]> };

// Kept in this browser only. To follow the trader to other devices, save it in the database instead.
const KEY = "desk";

/** Anything damaged or unknown is left out, so an old copy can never break the screen. */
export function readDesk(text: string | null): Desk {
  let d: Partial<Desk> | null = null;
  try { d = JSON.parse(text ?? "null"); } catch {}
  const drawings = Object.entries(d?.drawings ?? {}).map(([symbol, list]) => [symbol, (Array.isArray(list) ? list : []).filter((x) => typeof x?.name === "string" && Array.isArray(x.points) && x.points.every((p) => p && Number.isFinite(p.value)))]);
  return {
    symbol: typeof d?.symbol === "string" && /^[A-Z0-9]{3,10}$/.test(d.symbol) ? d.symbol : "EURUSD",
    minutes: PERIODS.some((p) => p.minutes === d?.minutes) ? d!.minutes! : 15,
    indicators: Array.isArray(d?.indicators) ? d.indicators.filter((i) => typeof i === "string") : [],
    drawings: Object.fromEntries(drawings),
  };
}

export function loadDesk(): Desk {
  try { return readDesk(localStorage.getItem(KEY)); } catch { return readDesk(null); } // also on the server, and when storage is blocked
}

export function saveDesk(part: Partial<Desk>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...loadDesk(), ...part })); } catch {}
}
