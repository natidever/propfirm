"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export type Fn = "buy" | "request_payout" | "staff_start" | "staff_refuse" | "staff_identity" | "staff_pay" | "staff_refuse_payout" | "staff_code" | "pay_activation" | "staff_activation" | "staff_grow" | "staff_news" | "staff_remove_news" | "request_invite_payout" | "staff_invite_payout" | "staff_stop_code" | "staff_rules" | "staff_prices" | "send_identity" | "staff_refuse_identity" | "set_name" | "send_message" | "staff_message_done" | "staff_certificates" | "staff_revoke_certificate" | "staff_redo_certificate" | "apply_partner" | "staff_partner" | "staff_end_partner" | "staff_show_partner" | "staff_benefit" | "staff_partner_levels";
export type Result = { error?: string; done?: boolean } | null;

/** Calls a database function with the form's fields. The database checks who may do what. Fields named "v:..." are sent together as p_values. */
export async function call(fn: Fn, _prev: Result, form: FormData): Promise<Result> {
  const args: Record<string, unknown> = Object.fromEntries([...form].filter(([key]) => key.startsWith("p_")));
  const values = [...form].filter(([key]) => key.startsWith("v:")).map(([key, value]) => [key.slice(2), value]);
  if (values.length) args.p_values = Object.fromEntries(values);
  const { data, error } = await (await createClient()).rpc(fn, args);
  if (error) {
    // P0001 is a message we wrote; 23505 is a value that must be unique.
    if (error.code === "P0001") return { error: error.message };
    if (error.code === "23505") return { error: "That transaction ID was already used." };
    console.error(fn, error);
    return { error: "That did not work. Check what you entered and try again." };
  }
  revalidatePath("/", "layout");
  if (fn === "buy" && data) redirect(`/account/${data}`); // a demo payment starts the account at once
  return { done: true };
}

/** What a discount code takes off, before paying. */
export async function checkCode(code: string): Promise<{ percent?: number; error?: string }> {
  const { data, error } = await (await createClient()).rpc("check_code", { p_code: code });
  if (error) return { error: error.code === "P0001" ? error.message : "We could not check this code. Try again." };
  return { percent: Number(data) };
}
