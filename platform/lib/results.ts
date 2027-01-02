export type Trade = { ticket: number; account: string; symbol: string; side: 1 | -1; lots: number; open_price: number; opened_at: string; close_price: number; closed_at: string; profit: number; why: string | null };
type Limited = { size: number; balance: number | null; peak: number | null; day_start: number | null; day: string | null; funded: boolean; rules: { daily: number; overall: number; trails: boolean } };

const today = () => new Date().toISOString().slice(0, 10);

/** Where each limit stands now. The same rules as daily_floor and overall_floor in the database, which decides. */
export function floors(a: Limited) {
  const start = a.day! < today() ? a.balance! : a.day_start!;
  const overall = a.funded && a.rules.trails ? Math.min(a.size, a.peak! - (a.size * a.rules.overall) / 100) : a.size * (1 - a.rules.overall / 100);
  return { start, daily: start - (a.size * a.rules.daily) / 100, overall };
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

export function results(trades: Trade[]) {
  const wins = trades.filter((t) => t.profit > 0).map((t) => t.profit), losses = trades.filter((t) => t.profit < 0).map((t) => t.profit);
  const days = new Map<string, { profit: number; trades: number }>(), pairs = new Map<string, number>();
  for (const t of trades) {
    const day = new Date(t.closed_at).toISOString().slice(0, 10), d = days.get(day) ?? { profit: 0, trades: 0 };
    days.set(day, { profit: d.profit + t.profit, trades: d.trades + 1 });
    pairs.set(t.symbol, (pairs.get(t.symbol) ?? 0) + 1);
  }
  return {
    trades: trades.length, lots: Math.round(sum(trades.map((t) => t.lots)) * 100) / 100, profit: Math.round(sum(trades.map((t) => t.profit)) * 100) / 100,
    winRate: trades.length ? (wins.length / trades.length) * 100 : null,
    win: wins.length ? sum(wins) / wins.length : null, loss: losses.length ? sum(losses) / losses.length : null,
    pair: [...pairs].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, days,
  };
}

export type Group = { name: string; trades: number; winRate: number; profit: number };
const round = (n: number) => Math.round(n * 100) / 100;
const HOUR = 3600_000, WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const HELD: [number, string][] = [[HOUR / 4, "Under 15 minutes"], [HOUR, "15 minutes to 1 hour"], [4 * HOUR, "1 to 4 hours"], [24 * HOUR, "4 to 24 hours"], [Infinity, "Over 1 day"]];
const held = (t: Trade) => Date.parse(t.closed_at) - Date.parse(t.opened_at);

/** Trades put in groups by one thing they share. Ordered by `order` if given, else by profit. */
function group(trades: Trade[], by: (t: Trade) => string, order?: string[]): Group[] {
  const map = new Map<string, Trade[]>();
  for (const t of trades) { const k = by(t), g = map.get(k); if (g) g.push(t); else map.set(k, [t]); }
  const list = [...map].map(([name, g]) => ({ name, trades: g.length, winRate: (g.filter((t) => t.profit > 0).length / g.length) * 100, profit: round(sum(g.map((t) => t.profit))) }));
  return list.sort((a, b) => (order ? order.indexOf(a.name) - order.indexOf(b.name) : b.profit - a.profit));
}

/** Everything on the stats page beyond the basic figures. Needs at least one trade. */
export function analysis(newestFirst: Trade[]) {
  const trades = [...newestFirst].reverse(), won = sum(trades.filter((t) => t.profit > 0).map((t) => t.profit)), lost = -sum(trades.filter((t) => t.profit < 0).map((t) => t.profit));
  let total = 0, top = 0, drop = 0, run = 0, wins = 0, losses = 0;
  const curve = trades.map((t) => {
    total = round(total + t.profit); top = Math.max(top, total); drop = Math.max(drop, top - total);
    run = t.profit > 0 ? Math.max(run, 0) + 1 : t.profit < 0 ? Math.min(run, 0) - 1 : 0;
    wins = Math.max(wins, run); losses = Math.max(losses, -run);
    return { at: t.closed_at, total, profit: t.profit };
  });
  const profits = trades.map((t) => t.profit);
  const hours = Array.from({ length: 6 }, (_, i) => `${String(i * 4).padStart(2, "0")}:00 to ${String(i * 4 + 4).padStart(2, "0")}:00`);
  return {
    curve, drop: round(drop), wins, losses, factor: lost ? won / lost : null, each: total / trades.length, best: profits.reduce((a, b) => Math.max(a, b)), worst: profits.reduce((a, b) => Math.min(a, b)),
    held: sum(trades.map(held)) / trades.length,
    pairs: group(trades, (t) => t.symbol), sides: group(trades, (t) => (t.side === 1 ? "Buy" : "Sell"), ["Buy", "Sell"]),
    weekdays: group(trades, (t) => WEEK[new Date(t.opened_at).getUTCDay()], WEEK), hours: group(trades, (t) => hours[Math.floor(new Date(t.opened_at).getUTCHours() / 4)], hours),
    lengths: group(trades, (t) => HELD.find(([most]) => held(t) < most)![1], HELD.map(([, name]) => name)),
  };
}

/** The choices above the figures, read from the address. Anything unknown means everything. */
export const PERIODS: [string, string][] = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["", "All time"]];
export function pick(trades: Trade[], query: { days?: unknown; account?: unknown }) {
  const days = PERIODS.some(([d]) => d && d === query.days) ? String(query.days) : "", account = trades.some((t) => t.account === query.account) ? String(query.account) : "";
  const from = days ? Date.now() - Number(days) * 24 * HOUR : 0;
  return { days, account, trades: trades.filter((t) => (!account || t.account === account) && Date.parse(t.closed_at) >= from) };
}
