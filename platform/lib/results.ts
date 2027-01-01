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
