import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { H2, PublicPage } from "@/components/PublicPage";
import { getOffer } from "@/lib/data";
import { DRAFT, legal, LEGAL_PAGES } from "@/lib/legal";

export async function generateMetadata({ params }: PageProps<"/legal/[page]">): Promise<Metadata> {
  const { page } = await params;
  return { title: LEGAL_PAGES.find(([id]) => id === page)?.[1], robots: { index: !DRAFT } };
}

export default async function LegalPage({ params }: PageProps<"/legal/[page]">) {
  const [{ page }, { settings, plans }] = await Promise.all([params, getOffer()]);
  const text = legal(page, settings, plans);
  if (!text) notFound();
  return (
    <PublicPage>
      <section className="px-4 py-16 sm:px-8 sm:py-24">
        <div className="mx-auto grid max-w-[1176px] items-start gap-x-16 gap-y-10 lg:grid-cols-[220px_minmax(0,1fr)]">
          <nav aria-label="Legal pages" className="flex flex-wrap gap-1 lg:sticky lg:top-24 lg:flex-col">
            {LEGAL_PAGES.map(([id, name]) => <Link key={id} href={`/legal/${id}`} aria-current={id === page ? "page" : undefined} className="nav-link">{name}</Link>)}
          </nav>
          <div>
            {DRAFT && <p className="mb-8 max-w-[70ch] rounded-[12px] bg-caution-soft px-4 py-3 text-[0.92rem] text-caution">This is a draft. It is not in force yet and will change before we open for sales.</p>}
            <h1 className={H2}>{text.title}</h1>
            <p className="mt-5 max-w-[65ch] text-[1.05rem] leading-relaxed text-muted">{text.intro}</p>
            {text.parts.map(([title, paragraphs]) => (
              <section key={title} className="mt-10 max-w-[65ch]">
                <h2 className="text-[1.25rem] font-semibold tracking-[-0.02em]">{title}</h2>
                {paragraphs.map((p) => <p key={p} className="mt-3 leading-relaxed text-muted">{p}</p>)}
              </section>
            ))}
          </div>
        </div>
      </section>
    </PublicPage>
  );
}
