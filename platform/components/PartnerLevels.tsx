import type { PartnerLevel } from "@/lib/data";
import { usd } from "@/lib/format";

/** The four levels side by side, each climbing higher than the one before. `mine` is the reader's own level. */
export function PartnerLevels({ levels, mine }: { levels: PartnerLevel[]; mine?: number | null }) {
  return (
    <ol className="grid gap-4 lg:grid-cols-4 lg:items-end lg:gap-0">
      {levels.map((l, i) => {
        const facts: [string, string][] = [["You need", l.needs ? `${l.needs} paying traders` : "An accepted application"], ["Commission", `${l.percent}%`], ...((l.monthly ? [["Every month", usd(l.monthly)]] : []) as [string, string][]), ...((l.free_size ? [["Free challenge", `${usd(l.free_size)}${l.free_monthly ? " every month" : ", once"}`]] : []) as [string, string][])];
        return (
          <li key={l.level} style={{ "--lift": `${i * 44}px` } as React.CSSProperties} className={`flex flex-col rounded-[16px] p-5 text-white sm:p-6 lg:min-h-[calc(500px+var(--lift))] lg:rounded-none lg:rounded-t-[16px] ${["bg-[#0d2046]", "bg-[#0c2f78]", "bg-[#0b40b4]", "bg-[#0f52e6]"][i]}`}>
            <h3 className="text-[1.3rem] font-semibold tracking-[-0.025em]">{l.name}</h3>
            {mine === l.level && <p className="mt-1 font-semibold">This is your level</p>}
            <p className="mt-2 text-[0.92rem] text-white/85">{l.who}</p>
            <dl className="mt-5 space-y-3">{facts.map(([name, value]) => <div key={name}><dt className="text-[0.82rem] text-white/80">{name}</dt><dd className="text-[1.12rem] font-semibold tracking-[-0.01em]">{value}</dd></div>)}</dl>
            <ul className="mt-5 list-disc space-y-1.5 pl-4 text-[0.9rem] text-white/90">{i > 0 && <li>Everything from {levels[i - 1].name}</li>}{l.benefits.map((b) => <li key={b}>{b}</li>)}</ul>
          </li>
        );
      })}
    </ol>
  );
}
