import type { Metadata } from "next";
import { LoginForm } from "@/app/login/LoginForm";
import { AuthShell } from "@/components/AuthShell";
import { requireMe } from "@/lib/data";

export const metadata: Metadata = { title: "New password" };

export default async function PasswordPage() {
  await requireMe();
  return (
    <AuthShell title="Choose a new password">
      <LoginForm mode="password" />
    </AuthShell>
  );
}
