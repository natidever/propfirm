import { getBrowserClient } from "./supabase/client";

export type Bar = [time: number, open: number, high: number, low: number, close: number];
export type Kind = "forex" | "metal" | "oil" | "index";
export type Quote = { symbol: string; kind: Kind; live: boolean; digits: number; bid: number; ask: number; margin: number; value: number };
export type Position = { ticket: number; symbol: string; side: 1 | -1; lots: number; open_price: number; opened_at: string; sl: number | null; tp: number | null; profit: number };
export type Order = { ticket: number; symbol: string; side: 1 | -1; kind: "limit" | "stop"; lots: number; price: number; sl: number | null; tp: number | null };
export type ClosedTrade = Position & { close_price: number; closed_at: string; why: string; phase: number };
export type TradingState = {
  account: {
    status: string; reason: string | null; phase: number; funded: boolean; balance: number; equity: number; margin: number;
    daily_floor: number; overall_floor: number; target: number | null; traded_days: number; ends_at: string | null;
  };
  live: boolean;
  symbols: Quote[];
  positions: Position[];
  orders: Order[];
  closed: number;
  bars: Bar[];
};

export const PERIODS = [
  { minutes: 1, label: "1m" }, { minutes: 5, label: "5m" }, { minutes: 15, label: "15m" },
  { minutes: 60, label: "1h" }, { minutes: 240, label: "4h" }, { minutes: 1440, label: "1D" },
];

export const KINDS: Record<Kind, string> = { forex: "Forex", metal: "Metals", oil: "Oil", index: "Indices" };
// Everything that is not a currency pair. The same names as symbols.name in the database.
const NAMES: Record<string, string> = { XAUUSD: "Gold", XAGUSD: "Silver", USOIL: "US oil", UKOIL: "UK oil", US30: "US 30", US500: "US 500", NAS100: "Nasdaq 100", UK100: "UK 100", JP225: "Japan 225" };
export const pairName = (symbol: string) => NAMES[symbol] ?? `${symbol.slice(0, 3)}/${symbol.slice(3)}`;
export const sideName = (side: number) => (side === 1 ? "Buy" : "Sell");
/** What a trade would close at now. */
export const closePrice = (side: number, q: Quote) => (side === 1 ? q.bid : q.ask);

/** Calls a database function. Throws a sentence the trader can read. */
export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getBrowserClient().rpc(fn, args);
  if (!error) return data as T;
  if (error.code === "P0001") throw new Error(error.message); // a message we wrote
  console.error(fn, error);
  throw new Error("No answer from the server. Check your open trades before trying again.");
}
