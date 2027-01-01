"use client";

import { useActionState } from "react";
import { Field } from "@/components/ui";
import { setPassword, submit, type LoginState, type Mode } from "./actions";

const LABEL = { signin: "Sign in", signup: "Create account", reset: "Send link", password: "Save password" };

export function LoginForm({ mode, next, countries = [] }: { mode: Mode | "password"; next?: string; countries?: { code: string; name: string }[] }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(mode === "password" ? setPassword : submit.bind(null, mode), null);
  if (state?.sent) return <p role="status" className="rounded-[12px] bg-raised px-4 py-4 text-muted">{state.sent}</p>;
  return (
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      {mode === "signup" && (
        <>
          <Field className="block" label="Full name, as on your ID" name="full_name" autoComplete="name" minLength={2} maxLength={100} />
          <label className="block">
            <span className="label">Country where you live</span>
            <select name="country" required defaultValue="" autoComplete="country" className="field">
              <option value="" disabled>Choose</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </label>
        </>
      )}
      {mode !== "password" && <Field className="block" label="Email" name="email" type="email" autoComplete="email" />}
      {mode !== "reset" && <Field className="block" label={mode === "signin" ? "Password" : `${mode === "password" ? "New password" : "Password"}, 8 characters or more`} name="password" type="password" minLength={mode === "signin" ? undefined : 8} autoComplete={mode === "signin" ? "current-password" : "new-password"} />}
      {mode === "signup" && (
        <label className="flex gap-3 text-[0.85rem] text-muted">
          <input type="checkbox" name="agree" required className="check" />
          I am 18 or older, and I do not live in Crimea, Donetsk or Luhansk.
        </label>
      )}
      {state?.error && <p role="alert" className="text-[0.85rem] text-danger">{state.error}</p>}
      <button disabled={pending} className="btn btn-lg btn-primary w-full">{pending ? "One moment…" : LABEL[mode]}</button>
    </form>
  );
}
