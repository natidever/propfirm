import type { Metadata } from "next";
import { Empty, Shell } from "@/components/ui";
import { countryName } from "@/lib/countries";
import { requireMe, rows } from "@/lib/data";
import { signed, usd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Leaderboard" };
type Place = { place: number; name: string; country: string | null; size: number; plan_name: string; funded: boolean; profit: number; percent: number; me: boolean };

export default async function LeaderboardPage() {
  const [me, db] = await Promise.all([requireMe(), createClient()]);
  const board = await rows<Place>(db.rpc("leaderboard"));
  return (
    <Shell me={me}>
      <div className="space-y-6">
        <div>
          <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">Leaderboard</h1>
          <p className="mt-1 max-w-[65ch] text-[0.92rem] text-muted">The best open account of each trader, by profit in this step. Other traders see your first name, one letter and your country.</p>
        </div>
        {board.length ? (
          <div className="overflow-x-auto rounded-[16px] border border-line">
            <table className="data-table">
              <thead><tr><th>Place</th><th>Trader</th><th className="text-right!">Profit</th><th className="text-right!">In dollars</th><th>Account</th><th>Country</th></tr></thead>
              <tbody>
                {board.map((b, i) => (
                  <tr key={i} className={`whitespace-nowrap ${b.me ? "bg-blue-soft" : ""}`}>
                    <td className="font-semibold">{b.place}</td><td className="font-semibold">{b.name}{b.me && " (you)"}</td>
                    <td className="text-right font-semibold text-ok">+{b.percent}%</td><td className="text-right">{signed(b.profit)}</td>
                    <td className="text-muted">{usd(b.size)} {b.plan_name}{b.funded && ", funded"}</td><td className="text-muted">{b.country ? countryName(b.country) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>Nobody is in profit yet. The first trader in profit takes first place.</Empty>}
      </div>
    </Shell>
  );
}
