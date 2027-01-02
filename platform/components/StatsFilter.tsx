"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PERIODS } from "@/lib/results";

/** Which trades the page is about. The choice lives in the address, so it can be kept or shared. */
export function StatsFilter({ path, days, account, accounts, download }: { path: string; days: string; account: string; accounts: [id: string, name: string][]; download: string }) {
  const router = useRouter();
  const to = (d: string, a: string) => { const q = new URLSearchParams([["days", d], ["account", a]].filter(([, v]) => v)).toString(); return q ? `${path}?${q}` : path; };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <nav aria-label="Time" className="flex gap-1 rounded-[10px] bg-raised p-1">
        {PERIODS.map(([d, name]) => <Link key={d} href={to(d, account)} scroll={false} aria-current={d === days ? "true" : undefined} className="rounded-[7px] px-3 py-1.5 text-[0.82rem] font-semibold whitespace-nowrap text-muted hover:text-text aria-[current]:bg-blue aria-[current]:text-white max-sm:px-2.5">{name}</Link>)}
      </nav>
      {accounts.length > 1 && (
        <select aria-label="Account" value={account} onChange={(e) => router.push(to(days, e.target.value), { scroll: false })} className="field sm:w-auto!">
          <option value="">All accounts</option>
          {accounts.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      )}
      <a href={download} download className="btn btn-sm btn-outline sm:ml-auto">Download trades</a>
    </div>
  );
}
