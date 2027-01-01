import type { Metadata } from "next";
import { Empty, Shell } from "@/components/ui";
import { getCertificates } from "@/lib/certificates";
import { requireMe } from "@/lib/data";

export const metadata: Metadata = { title: "Certificates" };

export default async function CertificatesPage() {
  const me = await requireMe(), list = await getCertificates(me.id);
  return (
    <Shell me={me}>
      <div className="space-y-6">
        <div>
          <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">Certificates</h1>
          <p className="mt-1 text-[0.92rem] text-muted">You get one for every step you pass and every payout you receive.</p>
        </div>
        {list.length ? (
          <ul className="grid gap-6 md:grid-cols-2">
            {list.map((c) => (
              <li key={c.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- made for this trader only, so it must not be cached by the image server */}
                <img src={`/certificates/${c.id}`} alt={`${c.title}, ${c.amount}`} width={1200} height={848} loading="lazy" className="h-auto w-full rounded-[16px] bg-navy" />
                <div className="mt-3 flex items-center justify-between gap-3"><p className="font-semibold">{c.title}, {c.amount}</p><a href={`/certificates/${c.id}`} download={`${c.id}.png`} className="btn btn-sm btn-outline">Download</a></div>
              </li>
            ))}
          </ul>
        ) : <Empty>Your first certificate appears here when you pass a step.</Empty>}
      </div>
    </Shell>
  );
}
