"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export type Fn = "buy" | "request_payout" | "staff_start" | "staff_refuse" | "staff_identity" | "staff_pay" | "staff_refuse_payout" | "staff_code" | "pay_activation" | "staff_activation" | "staff_grow" | "staff_news" | "staff_remove_news" | "request_invite_payout" | "staff_invite_payout" | "staff_stop_code";
export type Result = { error?: string; done?: boolean } | null;

/** Calls a database function with the form's fields. The database checks who may do what. */
export async function call(fn: Fn, _prev: Result, form: FormData): Promise<Result> {
  const args = Object.fromEntries([...form].filter(([key]) => key.startsWith("p_")));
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
