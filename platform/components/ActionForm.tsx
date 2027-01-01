"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { call, type Fn, type Result } from "@/lib/actions";

export function Submit({ className, children }: { className: string; children: ReactNode }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className={className}>{pending ? "One moment…" : children}</button>;
}

/** A form that calls one database function and shows its answer. Without a label, put a Submit among the children. */
export function ActionForm({ fn, args, label, tone = "primary", className = "", done = "Saved.", children }: {
  fn: Fn; args?: Record<string, string>; label?: string; tone?: "primary" | "outline" | "danger"; className?: string; done?: string; children?: ReactNode;
}) {
  const [state, action] = useActionState<Result, FormData>(call.bind(null, fn), null);
  return (
    <form action={action} className={className || "flex flex-wrap items-end gap-3"}>
      {Object.entries(args ?? {}).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      {children}
      {label && <Submit className={`btn btn-${tone}`}>{label}</Submit>}
      <p role="status" className={`w-full text-[0.85rem] empty:hidden ${state?.error ? "text-danger" : "text-ok"}`}>{state?.error ?? (state?.done ? done : "")}</p>
    </form>
  );
}
