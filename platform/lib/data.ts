import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { Trade } from "./results";
import { createClient } from "./supabase/server";

export type Settings = {
  /** USDT wallets: on Tron, and on BNB Chain. */
  pay_to: string; pay_to_bnb: string; news_minutes: number; demo_pay: boolean; demo_prices: boolean; cfds: boolean; daily: number; overall: number; leverage: number; min_days: number; limit_days: number | null; share: number; buffer: number;
  first_payout_days: number; first_payout_traded: number; payout_days: number; min_payout: number; retry_discount: number; replace_discount: number; max_total: number;
  grow_percent: number; grow_profit: number; grow_months: number; grow_payouts: number; invite_percent: number; min_invite_payout: number;
};
export type Plan = { plan: string; name: string; targets: number[]; trails: boolean; pay_later: boolean };
export type Offer = { plan: string; size: number; price: number };
/** Pay After Pass: `entry` to start, `activation` after passing. */
export type Later = { size: number; entry: number; activation: number };
export type Trader = { id: string; email: string; full_name: string; country: string | null; identity_ok: boolean; is_staff: boolean; invite_code: string;
  /** Storage paths of the documents. `identity_sent` is set while staff still have to look. */
  identity_files: { front: string; back?: string; selfie: string } | null; identity_sent: string | null; identity_reason: string | null };
export type Message = { id: number; trader: string | null; email: string; body: string; at: string };
export type Account = {
  id: string; trader: string; plan_name: string; size: number; price: number; tx: string | null; retry_of: string | null;
  rules: Settings & Plan; status: "payment" | "refused" | "active" | "passed" | "failed" | "ended";
  phase: number; funded: boolean; balance: number | null; equity: number | null; peak: number | null; day_start: number | null; day: string | null; traded_days: number;
  started_at: string | null; reason: string | null; fail_at: number | null; target: number | null;
  retry_price: number | null; activation: number | null; activation_tx: string | null; activation_paid: boolean; email: string; full_name: string; country: string | null; identity_ok: boolean;
  /** Progress to the next growth. Null unless this is an active funded account. */
  grow_from: string | null; grow_payouts: number | null; grow_profit: number | null; grow_ready: boolean | null;
};
export type Payout = {
  id: string; account: string; size: number; profit: number; amount: number; wallet: string; status: "requested" | "paid" | "refused"; tx: string | null;
  reason: string | null; created_at: string; decided_at: string | null; email: string; full_name: string; account_status: string;
};
export type InvitePayout = { id: string; amount: number; wallet: string; status: Payout["status"]; tx: string | null; reason: string | null; created_at: string; email: string; full_name: string; identity_ok: boolean; friends: number };
export type News = { id: number; at: string; currency: string; title: string; by_staff: boolean };
/** A funded trade opened or closed too near big news. */
export type NewsTrade = { account: string; ticket: number; symbol: string; did: "Opened" | "Closed"; at: string; news_at: string; title: string };
export type Code = { code: string; percent: number; max_uses: number | null; ends_on: string | null; stopped: boolean; used: number; sales: number; partner_name: string | null };
export type PartnerLevel = { level: number; name: string; who: string; needs: number; percent: number; monthly: number; free_size: number; free_monthly: boolean; benefits: string[] };
export type Partner = { trader: string; status: "applied" | "active" | "refused" | "stopped"; level: number | null; percent: number | null; channel: string; link: string; audience: string; shown: boolean; reason: string | null; applied_at: string };
export type PartnerRow = Partner & { full_name: string; email: string; country: string | null; identity_ok: boolean; pays: number; paying: number; friends: number; earned: number };
/** Money or a free challenge a partner should get. `period` is a month, or "once". */
export type Benefit = { id: number; trader: string; kind: "money" | "account"; period: string; amount: number; status: "due" | "given" | "skipped"; reason: string | null; account: string | null };
export type BenefitRow = Benefit & { full_name: string; email: string; level: number; channel: string };
export type InviteReport = {
  percent: number; paying: number; visits: number; months: { month: string; visits: number; joined: number; purchases: number; earned: number }[];
  people: { name: string; country: string | null; joined: string; purchases: number; earned: number }[]; codes: { code: string; percent: number; max_uses: number | null; ends_on: string | null; stopped: boolean; used: number }[];
};
export type Event = { id: number; what: string; at: string; trader: string };

/** Money in and out of the whole firm. Demo payments are only counted, never added up. */
export type FirmNumbers = { sales: number; sales_month: number; demo_sales: number; paid_out: number; trading: number; funded: number; traders: number };
export type TraderRow = { id: string; full_name: string; email: string; country: string | null; identity_ok: boolean; created_at: string; paid_in: number; paid_out: number };
/** A rule staff can change. `key` is the name of a setting. */
export type RuleField = { key: string; label: string; unit: string; part: string; low: number; high: number; whole: boolean };

/** This website's address, for links that leave it. */
export async function siteUrl() {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}

/** Unwraps a query, so a failed read shows the error page and not an empty list. */
export async function rows<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as T[];
}

export async function getOffer() {
  const db = await createClient();
  const [[settings], plans, offers, later] = await Promise.all([
    rows<Settings>(db.from("settings").select("*")),
    rows<Plan>(db.from("plans").select("*").order("plan")),
    rows<Offer>(db.from("offers").select("*").order("size")),
    rows<Later>(db.from("later_offers").select("*").order("size")),
  ]);
  return { settings, plans, offers, later };
}

/** Big news that is still ahead or only just happened. */
export async function getNews(): Promise<News[]> {
  const db = await createClient();
  return rows<News>(db.from("news").select("*").gt("at", new Date(Date.now() - 3600_000).toISOString()).order("at").limit(50));
}

/** Every closed trade on these accounts, newest first. The database sends at most 1,000 rows at a time. */
export async function getTrades(accounts: string[]): Promise<Trade[]> {
  const db = await createClient(), all: Trade[] = [];
  if (!accounts.length) return all;
  for (;;) {
    const page = await rows<Trade>(db.from("positions").select("ticket,account,symbol,side,lots,open_price,opened_at,close_price,closed_at,profit,why").in("account", accounts).not("closed_at", "is", null)
      .order("closed_at", { ascending: false }).order("ticket", { ascending: false }).range(all.length, all.length + 999));
    all.push(...page);
    if (page.length < 1000) return all;
  }
}

/** The signed-in person, or null. Cached per request. */
export const getMe = cache(async (): Promise<Trader | null> => {
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) return null;
  return (await rows<Trader>(db.from("traders").select("*").eq("id", id)))[0] ?? null;
});

export async function requireMe() {
  return (await getMe()) ?? redirect("/login");
}

/** Staff pages do not exist for anyone else. */
export async function requireStaff() {
  const me = await requireMe();
  return me.is_staff ? me : notFound();
}
