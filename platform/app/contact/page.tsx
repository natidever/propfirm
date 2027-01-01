import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { H2, PublicPage } from "@/components/PublicPage";
import { Field } from "@/components/ui";
import { getMe } from "@/lib/data";
import { EMAIL } from "@/lib/legal";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactPage() {
  const me = await getMe();
  return (
    <PublicPage>
      <section className="px-4 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto grid max-w-[1176px] items-start gap-x-16 gap-y-10 lg:grid-cols-2">
          <div>
            <h1 className={H2}>Write to us</h1>
            <p className="mt-5 max-w-[48ch] text-[1.05rem] leading-relaxed text-muted">Use the form, or write to <a href={`mailto:${EMAIL}`} className="font-semibold text-link hover:text-link-hover">{EMAIL}</a>. We answer by email. If your question is about a rule, a payout or a limit, the answer may already be in the <Link href="/rules" className="font-semibold text-link hover:text-link-hover">rules and FAQ</Link>.</p>
            <p className="mt-4 max-w-[48ch] leading-relaxed text-muted">For a question about an account, add its number, like #1A2B3C. Never send us your password.</p>
          </div>
          <ActionForm fn="send_message" label="Send message" done="Sent. We will answer by email." className="space-y-5 rounded-[24px] border border-line p-5 sm:p-8">
            {me ? <p className="text-[0.92rem] text-muted">We will answer to <b className="font-semibold text-text">{me.email}</b>.</p> : <Field className="block" label="Your email" name="p_email" type="email" maxLength={200} autoComplete="email" />}
            <label className="block"><span className="label">Your message</span><textarea required name="p_body" minLength={10} maxLength={4000} rows={7} className="field resize-y" /></label>
          </ActionForm>
        </div>
      </section>
    </PublicPage>
  );
}
