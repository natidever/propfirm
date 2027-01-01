import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/AuthShell";
import { COUNTRIES } from "@/lib/countries";
import { getMe } from "@/lib/data";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };
const TITLE = { signin: "Sign in", signup: "Create your account", reset: "Reset your password" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getMe()) redirect("/dashboard");
  const sp = await searchParams;
  const mode = sp.mode === "signup" || sp.mode === "reset" ? sp.mode : "signin";
  const next = typeof sp.next === "string" ? sp.next : undefined, keep = next ? `next=${encodeURIComponent(next)}` : "";
  return (
    <AuthShell title={TITLE[mode]} next={next}>
        {sp.error && <p className="text-[0.9rem] text-caution">That link has expired or was already used.</p>}
        <LoginForm key={mode} mode={mode} next={next} countries={mode === "signup" ? COUNTRIES : []} />
        <p className="flex justify-between text-[0.85rem] font-semibold text-link">
          {mode === "signin" ? <Link href={`/login?mode=signup&${keep}`}>Create an account</Link> : <Link href={`/login?${keep}`}>Sign in instead</Link>}
          {mode === "signin" && <Link href="/login?mode=reset">Forgot password?</Link>}
        </p>
    </AuthShell>
  );
}
