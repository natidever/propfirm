import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { H2, PublicPage } from "@/components/PublicPage";

export const metadata: Metadata = { title: "Check a certificate" };

export default async function VerifyPage({ searchParams }: PageProps<"/verify">) {
  const { id } = await searchParams;
  if (typeof id === "string" && id.trim()) redirect(`/verify/${encodeURIComponent(id.trim().toUpperCase().slice(0, 40))}`);
  return (
    <PublicPage>
      <section className="px-4 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-[720px]">
          <h1 className={H2}>Check a certificate</h1>
          <p className="mt-5 max-w-[56ch] text-[1.05rem] leading-relaxed text-muted">Scan the code on the certificate with your phone, or enter its number here. We tell you if it is real.</p>
          <form className="mt-8 flex flex-wrap items-end gap-3">
            <label className="min-w-[240px] flex-1"><span className="label">Certificate number</span><input required name="id" maxLength={40} placeholder="TO-1A2B-3C4D-5E6F" autoCapitalize="characters" autoComplete="off" className="field" /></label>
            <button className="btn btn-primary">Check</button>
          </form>
        </div>
      </section>
    </PublicPage>
  );
}
