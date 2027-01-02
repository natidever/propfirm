import Link from "next/link";
import { ProfitChart } from "@/components/ProfitChart";
import { StatsFilter } from "@/components/StatsFilter";
import { Empty, Section } from "@/components/ui";
import { cash, signed, when } from "@/lib/format";
import { pairName } from "@/lib/trading";
import { analysis, pick, results, type Group, type Trade } from "@/lib/results";

const color = (n: number) => (n > 0 ? "text-ok" : n < 0 ? "text-danger" : "");
const LATEST = 100;

/** Short words for a length of time. */
const length = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${Math.max(1, m)} min` : m < 2880 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${Math.round(m / 1440)} days`; };

/** The whole results page: which trades, profit over time, figures, what works, a month of days, and the trades. `path` is this page. */
export function Results({ trades: all, query, path, accounts = [] }: { trades: Trade[]; query: Record<string, string | string[] | undefined>; path: string; accounts?: [id: string, name: string][] }) {
  if (!all.length) return <Section title="Results"><Empty>Your results appear here after you close your first trade.</Empty></Section>;
  const { trades, days, account } = pick(all, query);
  const only = accounts.length ? account : all[0].account, download = `/stats/download?${new URLSearchParams([["days", days], ["account", only]].filter(([, v]) => v))}`;
  const filter = <StatsFilter path={path} days={days} account={account} accounts={accounts.filter(([id]) => all.some((t) => t.account === id))} download={download} />;
  if (!trades.length) return <div className="space-y-6">{filter}<Empty>No trades were closed in this time.</Empty></div>;
  const r = results(trades), x = analysis(trades), list = [...r.days], best = list.reduce((a, b) => (b[1].profit > a[1].profit ? b : a)), worst = list.reduce((a, b) => (b[1].profit < a[1].profit ? b : a));
  const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const figures: [string, string, string, string?][] = [
    ["Won for each $1 lost", x.factor === null ? "No losses" : cash(x.factor), "Profit factor. Above $1 means you make money"], ["Average per trade", signed(x.each), "All profit, divided by all trades", color(x.each)],
    ["Average win", r.win === null ? "None" : cash(r.win), `Best trade ${signed(x.best)}`], ["Average loss", r.loss === null ? "None" : cash(-r.loss), `Worst trade ${signed(x.worst)}`],
    ["Largest fall", cash(x.drop), "From the highest total down to the lowest after it"], ["Longest runs", `${x.wins} won, ${x.losses} lost`, "Trades in a row"],
    ["Best day", signed(best[1].profit), day(best[0]), color(best[1].profit)], ["Worst day", signed(worst[1].profit), day(worst[0]), color(worst[1].profit)],
    ["Average time open", length(x.held), "From open to close"], ["Lots", String(r.lots), `Over ${list.length} trading ${list.length === 1 ? "day" : "days"}`],
  ];
  // Long histories draw one point a day, so the page stays small.
  const curve = x.curve.length <= 400 ? x.curve : x.curve.filter((p, i, c) => p.at.slice(0, 10) !== c[i + 1]?.at.slice(0, 10)).map((p, i, c) => ({ ...p, profit: p.total - (c[i - 1]?.total ?? 0) }));
  const keep = { ...(days && { days }), ...(account && { account }) };
  return (
    <>
      <div className="space-y-6">
        {filter}
        <section aria-label="Profit" className="rounded-[16px] border border-line p-5 sm:p-7">
          <div className="mb-6 flex flex-wrap items-end gap-x-12 gap-y-4">
            <div><h2 className="text-[0.88rem] text-muted">Profit</h2><p className={`text-[2.5rem] leading-tight font-semibold tracking-[-0.035em] ${color(r.profit)}`}>{signed(r.profit)}</p></div>
            <dl className="flex flex-wrap gap-x-10 gap-y-3">
              {[["Win rate", `${r.winRate!.toFixed(1)}%`], ["Trades", String(r.trades)], ["Most traded", pairName(r.pair!)]].map(([name, value]) => <div key={name}><dt className="text-[0.82rem] text-muted">{name}</dt><dd className="text-[1.2rem] font-semibold tracking-[-0.02em]">{value}</dd></div>)}
            </dl>
          </div>
          <ProfitChart key={`${days} ${account}`} points={curve} daily={curve !== x.curve} />
        </section>
      </div>
      <Section title="In detail">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-line bg-line lg:grid-cols-5">
          {figures.map(([name, value, note, look]) => <div key={name} className="bg-ground px-4 py-4 sm:px-5"><dt className="text-[0.82rem] text-muted">{name}</dt><dd className={`mt-0.5 text-[1.15rem] font-semibold tracking-[-0.02em] ${look ?? ""}`}>{value}</dd><dd className="mt-1 text-[0.78rem] leading-snug text-faint">{note}</dd></div>)}
        </dl>
      </Section>
      <Section title="What makes and loses you money">
        <div className="grid gap-x-12 gap-y-10 rounded-[16px] border border-line p-5 sm:p-7 lg:grid-cols-2">
          <div className="space-y-10"><Groups title="Market" list={x.pairs.map((g) => ({ ...g, name: pairName(g.name) }))} /><Groups title="Day you opened" list={x.weekdays} /></div>
          <div className="space-y-10"><Groups title="Direction" list={x.sides} /><Groups title="Time open" list={x.lengths} /><Groups title="Hour you opened, in UTC" list={x.hours} /></div>
        </div>
      </Section>
      <Calendar days={r.days} month={query.month} path={path} keep={keep} />
      <Section title="Closed trades">
        <div className="overflow-x-auto rounded-[16px] border border-line">
          <table className="data-table">
            <thead><tr><th>Pair</th><th>Side</th><th>Lots</th><th className="text-right!">Profit</th><th>Open price</th><th>Close price</th><th>Closed</th><th>Why</th></tr></thead>
            <tbody>
              {trades.slice(0, LATEST).map((t) => (
                <tr key={t.ticket} className="whitespace-nowrap">
                  <td className="font-semibold">{pairName(t.symbol)}</td><td>{t.side === 1 ? "Buy" : "Sell"}</td><td>{t.lots}</td><td className={`text-right font-semibold ${color(t.profit)}`}>{signed(t.profit)}</td><td>{t.open_price}</td><td>{t.close_price}</td>
                  <td className="text-muted">{when(t.closed_at)}</td><td className="text-muted">{t.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {trades.length > LATEST && <p className="text-[0.88rem] text-muted">The latest {LATEST} of {trades.length} trades. “Download trades” gives you all of them.</p>}
      </Section>
    </>
  );
}

/** Profit of each group, as bars that grow right for profit and left for loss. */
function Groups({ title, list }: { title: string; list: Group[] }) {
  const most = Math.max(...list.map((g) => Math.abs(g.profit))) || 1, both = list.some((g) => g.profit > 0) && list.some((g) => g.profit < 0), zero = both ? 50 : list.some((g) => g.profit < 0) ? 100 : 0;
  return (
    <table className="h-fit w-full text-[0.88rem]">
      <caption className="pb-3 text-left text-[1rem] font-semibold">{title}</caption>
      <thead className="sr-only"><tr><th>{title}</th><th>Profit as a bar</th><th>Profit</th></tr></thead>
      <tbody>
        {list.map((g) => {
          const width = (Math.abs(g.profit) / most) * (both ? 50 : 100);
          return (
            <tr key={g.name} className="border-t border-line">
              <th scope="row" className="w-[42%] py-2.5 pr-3 text-left font-medium">{g.name}<span className="block text-[0.78rem] font-normal text-faint">{g.trades} {g.trades === 1 ? "trade" : "trades"}, {Math.round(g.winRate)}% won</span></th>
              <td aria-hidden><div className="relative h-4"><span className="absolute inset-y-[-6px] w-px bg-line-strong" style={{ left: `${zero}%` }} /><span className={`absolute inset-y-0 ${g.profit < 0 ? "rounded-l-[4px] bg-down" : "rounded-r-[4px] bg-up"}`} style={{ width: `${width}%`, left: `${g.profit < 0 ? zero - width : zero}%` }} /></div></td>
              <td className="w-[1%] py-2.5 pl-4 text-right font-semibold whitespace-nowrap">{signed(g.profit)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Calendar({ days, month, path, keep }: { days: ReturnType<typeof results>["days"]; month?: string | string[]; path: string; keep: Record<string, string> }) {
  const shown = typeof month === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(month) ? month : [...days.keys()].sort().at(-1)!.slice(0, 7);
  const first = new Date(`${shown}-01T00:00:00Z`), y = first.getUTCFullYear(), m = first.getUTCMonth();
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), blank = (first.getUTCDay() + 6) % 7; // weeks start on Monday
  const go = (by: number) => `${path}?${new URLSearchParams({ ...keep, month: new Date(Date.UTC(y, m + by, 1)).toISOString().slice(0, 7) })}`;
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
