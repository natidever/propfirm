import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, Facts, Field, Section, Shell } from "@/components/ui";
import { countryName } from "@/lib/countries";
import { requireMe } from "@/lib/data";
import { when } from "@/lib/format";
import { IdentityForm } from "./IdentityForm";
import { PasswordForm } from "./PasswordForm";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await requireMe(), fixed = me.identity_ok || !!me.identity_sent;
  return (
    <Shell me={me}>
      <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">Settings</h1>
      <Section title="Your details">
        <Card>
          <Facts items={[...(fixed ? [["Name", me.full_name] as [string, string]] : []), ["Email", me.email], ...(me.country ? [["Country", countryName(me.country)] as [string, string]] : [])]} />
          {!fixed && <ActionForm fn="set_name" label="Save name"><Field key={me.full_name} label="Full name, as on your ID" name="p_name" defaultValue={me.full_name} minLength={2} maxLength={100} autoComplete="name" /></ActionForm>}
          <p className="text-[0.88rem] text-muted">To change {fixed ? "your name, email or country" : "your email or country"}, <Link href="/contact" className="font-semibold text-link hover:text-link-hover">write to us</Link>.</p>
        </Card>
      </Section>
      <Section title="Identity" id="identity">
        <Card>
          {me.identity_ok ? <div className="flex flex-wrap items-center gap-3"><Badge tone="ok">Checked</Badge><p>Your identity is checked. There is nothing more to do.</p></div>
            : me.identity_sent ? <div className="flex flex-wrap items-center gap-3"><Badge tone="caution">Being checked</Badge><p>We received your documents on {when(me.identity_sent)}.</p></div>
            : (
              <>
                {me.identity_reason && <p className="rounded-[12px] bg-danger-soft px-4 py-3 text-[0.92rem] text-danger">We could not accept your documents: {me.identity_reason} Please send them again.</p>}
                <p className="max-w-[65ch] text-[0.92rem] text-muted">We check this before your first payout, and before a funded account opens. Your name above must match the document. Only our team can open these files.</p>
                <IdentityForm trader={me.id} />
              </>
            )}
        </Card>
      </Section>
      <Section title="Password"><Card><PasswordForm /></Card></Section>
    </Shell>
  );
}
