import Link from "next/link";
import { Empty, Section } from "@/components/ui";
import { cash, signed, when } from "@/lib/format";
import { results, type Trade } from "@/lib/results";

const pair = (s: string) => `${s.slice(0, 3)}/${s.slice(3)}`, color = (n: number) => (n > 0 ? "text-ok" : n < 0 ? "text-danger" : "");
const LATEST = 100;

/** Figures, a month of daily profit, and the closed trades. `path` is this page, for the month links. */
export function Results({ trades, month, path }: { trades: Trade[]; month?: string | string[]; path: string }) {
  if (!trades.length) return <Section title="Results"><Empty>Your results appear here after you close your first trade.</Empty></Section>;
  const r = results(trades);
  const figures: [string, string, string?][] = [
    ["Profit", signed(r.profit), color(r.profit)], ["Win rate", `${r.winRate!.toFixed(1)}%`], ["Average win", r.win === null ? "None" : cash(r.win)], ["Average loss", r.loss === null ? "None" : cash(-r.loss)],
    ["Trades", String(r.trades)], ["Lots", String(r.lots)], ["Average win to loss", r.win !== null && r.loss !== null ? `${(r.win / -r.loss).toFixed(2)} to 1` : "Not yet"], ["Most traded", pair(r.pair!)],
  ];
  return (
    <>
      <Section title="Results">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-line bg-line sm:grid-cols-4">
          {figures.map(([name, value, look]) => <div key={name} className="bg-ground px-5 py-4"><dt className="text-[0.82rem] text-muted">{name}</dt><dd className={`mt-0.5 text-[1.2rem] font-semibold tracking-[-0.02em] ${look ?? ""}`}>{value}</dd></div>)}
        </dl>
      </Section>
      <Calendar days={r.days} month={month} path={path} />
      <Section title="Closed trades">
        <div className="overflow-x-auto rounded-[16px] border border-line">
          <table className="data-table">
            <thead><tr><th>Pair</th><th>Side</th><th>Lots</th><th className="text-right!">Profit</th><th>Open price</th><th>Close price</th><th>Closed</th><th>Why</th></tr></thead>
            <tbody>
              {trades.slice(0, LATEST).map((t) => (
                <tr key={t.ticket} className="whitespace-nowrap">
                  <td className="font-semibold">{pair(t.symbol)}</td><td>{t.side === 1 ? "Buy" : "Sell"}</td><td>{t.lots}</td><td className={`text-right font-semibold ${color(t.profit)}`}>{signed(t.profit)}</td><td>{t.open_price}</td><td>{t.close_price}</td>
                  <td className="text-muted">{when(t.closed_at)}</td><td className="text-muted">{t.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {trades.length > LATEST && <p className="text-[0.88rem] text-muted">The latest {LATEST} of {trades.length} trades.</p>}
      </Section>
    </>
  );
}

function Calendar({ days, month, path }: { days: ReturnType<typeof results>["days"]; month?: string | string[]; path: string }) {
  const shown = typeof month === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(month) ? month : [...days.keys()].sort().at(-1)!.slice(0, 7);
  const first = new Date(`${shown}-01T00:00:00Z`), y = first.getUTCFullYear(), m = first.getUTCMonth();
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), blank = (first.getUTCDay() + 6) % 7; // weeks start on Monday
  const go = (by: number) => `${path}?month=${new Date(Date.UTC(y, m + by, 1)).toISOString().slice(0, 7)}`;
  const total = [...days].filter(([d]) => d.startsWith(shown)).reduce((a, [, d]) => a + d.profit, 0);
  return (
    <Section title="Daily profit">
      <div className="rounded-[16px] border border-line p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h3 className="mr-auto font-semibold max-sm:w-full">{first.toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })} <span className={`ml-2 ${color(total)}`}>{signed(total)}</span></h3>
          <Link href={go(-1)} scroll={false} className="btn btn-sm btn-outline">Earlier</Link>
          <Link href={go(1)} scroll={false} className="btn btn-sm btn-outline">Later</Link>
        </div>
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <p key={d} className="pb-1 text-center text-[0.75rem] text-faint">{d}</p>)}
          {Array.from({ length: count }, (_, i) => {
            const d = days.get(`${shown}-${String(i + 1).padStart(2, "0")}`);
            return (
              <div key={i} style={i ? undefined : { gridColumnStart: blank + 1 }} className={`min-h-[52px] min-w-0 rounded-[8px] px-1 py-1.5 text-[0.75rem] sm:min-h-[72px] sm:p-2.5 ${!d ? "bg-raised text-faint" : d.profit > 0 ? "bg-ok-soft text-ok" : d.profit < 0 ? "bg-danger-soft text-danger" : "bg-hover"}`}>
                <p>{i + 1}</p>
                {d && <><p className="text-[0.68rem] font-semibold tracking-tight whitespace-nowrap sm:hidden">{d.profit < 0 ? "-" : "+"}{Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 3 }).format(Math.abs(d.profit))}</p><p className="truncate text-[0.88rem] font-semibold max-sm:hidden">{signed(d.profit)}</p><p className="max-sm:hidden">{d.trades} {d.trades === 1 ? "trade" : "trades"}</p></>}
              </div>
            );
          })}
        </div>
      </div>
    </Section>
  );
}
