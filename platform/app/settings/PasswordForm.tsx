"use client";

import { useActionState } from "react";
import { changePassword, type LoginState } from "@/app/login/actions";
import { Submit } from "@/components/ActionForm";
import { Field } from "@/components/ui";

export function PasswordForm() {
  const [state, action] = useActionState<LoginState, FormData>(changePassword, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <Field label="Current password" name="current" type="password" autoComplete="current-password" />
      <Field label="New password, 8 characters or more" name="password" type="password" minLength={8} autoComplete="new-password" />
      <Submit className="btn btn-primary">Change password</Submit>
      <p role="status" className={`w-full text-[0.85rem] empty:hidden ${state?.error ? "text-danger" : "text-ok"}`}>{state?.error ?? state?.sent}</p>
    </form>
  );
}
