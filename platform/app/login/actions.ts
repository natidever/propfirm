"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type LoginState = { error?: string; sent?: string } | null;
export type Mode = "signin" | "signup" | "reset";

// Only ever to our own challenge page, so a link cannot send people to another site.
const after = (form: FormData) => { const next = String(form.get("next") ?? ""); return /^\/challenge\?[\w&=.-]*$/.test(next) ? next : "/dashboard"; };

export async function submit(mode: Mode, _prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;
  const { auth } = await createClient();

  if (mode === "reset") {
    await auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/confirm?next=/password` });
    // Same answer whether or not the account exists.
    return { sent: "If that address has an account, a link to choose a new password is on its way." };
  }
  if (mode === "signup") {
    const full_name = String(form.get("full_name") ?? "").trim();
    const country = String(form.get("country") ?? "");
    if (full_name.length < 2 || !country) return { error: "Enter your full name and country." };
    if (!form.get("agree")) return { error: "Confirm your age and location." };
    const invite = (await cookies()).get("invite")?.value;
    const { data, error } = await auth.signUp({ email, password, options: { data: { full_name, country, invite }, emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(after(form))}` } });
    if (error) return { error: error.code === "weak_password" || error.code === "over_email_send_rate_limit" ? error.message : "We could not create that account. Check your details, or sign in if you already have one." };
    if (!data.session) return { sent: "Check your email and open the link to finish joining. If it is not there, look in your spam folder." };
  } else if ((await auth.signInWithPassword({ email, password })).error) {
    return { error: "That email and password do not match, or the email is not confirmed yet." };
  }
  redirect(after(form));
}

/** Asks for the current password, so an unlocked computer is not enough to take over an account. */
export async function changePassword(_prev: LoginState, form: FormData): Promise<LoginState> {
  const { auth } = await createClient();
  const email = (await auth.getUser()).data.user?.email;
  if (!email) redirect("/login");
  if ((await auth.signInWithPassword({ email, password: String(form.get("current") ?? "") })).error) return { error: "Your current password is not right." };
  const { error } = await auth.updateUser({ password: String(form.get("password") ?? "") });
  return error ? { error: error.message } : { sent: "Your password is changed." };
}

export async function setPassword(_prev: LoginState, form: FormData): Promise<LoginState> {
  const { error } = await (await createClient()).auth.updateUser({ password: String(form.get("password") ?? "") });
  if (error) return { error: error.message };
  redirect("/dashboard");
}
