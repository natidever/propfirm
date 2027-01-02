import "server-only";
import { headers } from "next/headers";
import { rows } from "./data";
import { createClient } from "./supabase/server";

export type Certificate = {
  id: string; kind: Kind; trader: string; account: string; name: string; title: string; body: string; account_type: string; amount: number;
  facts: { phase?: number; phases?: number }; demo: boolean; at: string; issued_at: string; revoked_at: string | null; reason: string | null; replaced_by: string | null;
};
export type Kind = "phase" | "challenge" | "funded" | "instant" | "first_payout" | "payout" | "milestone" | "growth";
export type KindRow = { kind: Kind; title: string; body: string; from_at: string | null };
/** What anyone can learn from a certificate's number. Null: there is no such certificate. */
export type Checked = { status: "revoked"; replaced: boolean } | { status: "valid"; name: string; title: string; body: string; account_type: string; demo: boolean; at: string; issued_at: string } | null;

export async function getCertificates(trader: string): Promise<Certificate[]> {
  const db = await createClient();
  return rows<Certificate>(db.from("certificates").select("*").eq("trader", trader).order("at", { ascending: false }));
}

export async function checkCertificate(id: string): Promise<Checked> {
  const { data, error } = await (await createClient()).rpc("check_certificate", { p_id: id });
  if (error) throw new Error(error.message);
  return data;
}

/** This website's address, for links that leave it. */
export async function siteUrl() {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}

export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });
