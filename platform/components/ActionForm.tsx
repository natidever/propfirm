"use client";

import { useActionState, type ReactNode } from "react";
import { call, type Fn, type Result } from "@/lib/actions";

/** A form that calls one database function and shows its answer. */
export function ActionForm({ fn, args, label, tone = "primary", className = "", children }: {
  fn: Fn; args?: Record<string, string>; label: string; tone?: "primary" | "outline" | "danger"; className?: string; children?: ReactNode;
}) {
  const [state, action, pending] = useActionState<Result, FormData>(call.bind(null, fn), null);
  return (
    <form action={action} className={className || "flex flex-wrap items-end gap-3"}>
      {Object.entries(args ?? {}).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      {children}
      <button disabled={pending} className={`btn btn-${tone}`}>{pending ? "One moment…" : label}</button>
      <p role="status" className={`w-full text-[0.85rem] empty:hidden ${state?.error ? "text-danger" : "text-ok"}`}>{state?.error ?? (state?.done ? "Saved." : "")}</p>
    </form>
  );
}
