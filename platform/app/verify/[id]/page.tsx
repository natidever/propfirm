import type { Metadata } from "next";
import Link from "next/link";
import { H2, PublicPage } from "@/components/PublicPage";
import { Facts, FIRM } from "@/components/ui";
import { checkCertificate, day } from "@/lib/certificates";

export const metadata: Metadata = { title: "Check a certificate", robots: { index: false } }; // names of traders stay out of search engines

const Result = ({ title, tone, children }: { title: string; tone: string; children: React.ReactNode }) => <><h1 className={`${H2} ${tone}`}>{title}</h1><div className="mt-5 max-w-[56ch] text-[1.05rem] leading-relaxed text-muted">{children}</div></>;

export default async function CheckedPage({ params }: PageProps<"/verify/[id]">) {
  const id = decodeURIComponent((await params).id).trim().toUpperCase(), c = await checkCertificate(id);
  return (
    <PublicPage>
      <section className="px-4 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-[820px]">
          {c?.status === "valid" ? (
            <>
              {c.demo ? <Result title="This is from a demo account" tone="text-caution">{FIRM} made this certificate, but the account was opened without payment, to try our website.</Result>
                : <Result title="This certificate is real" tone="text-ok">{FIRM} gave it for results in our own records. Compare the details below with the certificate you have.</Result>}
              <div className="mt-10 space-y-6 rounded-[24px] border border-line p-6 sm:p-9">
                <div><p className="text-[1.6rem] font-semibold tracking-[-0.025em] break-words">{c.name}</p><p className="mt-2 max-w-[56ch] text-muted">{c.body}</p></div>
                <Facts items={[["Certificate", c.title], ["Account", c.account_type], ["Earned", day(c.at)], ["Given", day(c.issued_at)], ["Number", id]]} />
                <p className="text-[0.88rem] text-faint">All {FIRM} accounts use simulated money. Payouts are real.</p>
              </div>
            </>
          ) : c ? <Result title={c.replaced ? "This certificate was replaced" : "This certificate was revoked"} tone="text-danger">{c.replaced ? `${FIRM} corrected it and gave the trader a new one. Ask them for the new certificate. Number ${id} is no longer valid.` : `${FIRM} took it back. Number ${id} is no longer valid.`}</Result>
            : <Result title="This certificate is not ours" tone="text-danger">{FIRM} has not given a certificate with the number <span className="break-all">{id}</span>. Check that you entered it correctly.</Result>}
          <Link href="/verify" className="btn btn-outline mt-10">Check another</Link>
        </div>
      </section>
    </PublicPage>
  );
}
