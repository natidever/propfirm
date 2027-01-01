type Line = { at: number; text: string; look: string };

// Made-up accounts, as equity in percent at the end of each candle. Four candles are one day.
const PASS = [
  [0.5, 0.2, 1.1, 0.8], [0.3, -0.7, -1.3, -0.9], [-1.5, -2.2, -2.9, -2.4], [-2.0, -1.1, -1.5, -0.6], [0.2, 1.0, 0.7, 1.6], [1.3, 0.6, 1.2, 2.1],
  [2.9, 2.5, 3.4, 3.9], [3.5, 2.8, 2.2, 2.7], [3.3, 4.2, 4.0, 4.9], [5.5, 5.1, 4.6, 5.3], [6.1, 5.8, 6.7, 6.4], [7.1, 6.8, 7.5, 8.2],
];
const FAIL = [[0.4, 0.1, 0.9, 1.3], [1.0, 1.8, 1.5, 2.2], [2.6, 2.1, 1.4, 1.7], [0.9, 0.2, -0.4, -1.5]];
const WICK = [0.35, 0.6, 0.25, 0.45, 0.3, 0.55, 0.4];

/** Equity as candles above the daily limit, which moves to a new place each day. Examples, not real accounts. */
function Equity({ days, daily, top, range, lines, label, className, children }: { days: number[][]; daily: number; top: number; range: number; lines: Line[]; label: string; className: string; children: (y: (percent: number) => number) => React.ReactNode }) {
  const y = (percent: number) => ((top - percent) / range) * 100, ends = days.flat(), step = 100 / ends.length;
  const stairs = days.map((_, d) => `${d ? "L" : "M"}${d * 4 * step} ${y((d ? days[d - 1][3] : 0) - daily)}H${(d + 1) * 4 * step}`).join("");
  return (
    <figure className={`challenge relative w-full ${className}`} role="img" aria-label={label}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
        {lines.map((l) => <path key={l.text} d={`M0 ${y(l.at)}H100`} className={l.look} strokeDasharray="6 6" />)}
        <g className="draw">
          <path d={`${stairs}V100H0Z`} className="stroke-none" />
          <path d={stairs} className="stroke-[#8db8ff]" />
          {ends.map((end, i) => {
            const open = i ? ends[i - 1] : 0, x = (i + 0.5) * step, high = Math.max(open, end), low = Math.min(open, end);
            return (
              <g key={i} className={end >= open ? "fill-white stroke-white" : "fill-[#4d8dff] stroke-[#4d8dff]"}>
                <path d={`M${x} ${y(high + WICK[i % 7])}V${y(low - WICK[(i + 3) % 7])}`} />
                <rect x={x - step * 0.31} y={y(high)} width={step * 0.62} height={y(low) - y(high)} className="stroke-none" />
              </g>
            );
          })}
        </g>
      </svg>
      {children(y)}
    </figure>
  );
}

const Result = ({ shape, children }: { shape: string; children: string }) => <><svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={shape} /></svg>{children}</>;

/** The challenge as a chart: equity climbs over the daily limit to the target. */
export function ChallengeChart({ target, daily, overall, still }: { target: number; daily: number; overall: number; still?: boolean }) {
  return (
    <Equity days={PASS} daily={daily} top={10} range={20} className={`h-[clamp(250px,42vh,420px)] short:h-[330px] ${still ? "" : "draws"}`}
      lines={[{ at: target, text: "target", look: "stroke-white/70" }, { at: 0, text: "start", look: "stroke-white/30" }, { at: -overall, text: "overall", look: "stroke-white/70" }]}
      label={`Example account: equity rises from the start to the ${target}% profit target and stays above the ${daily}% daily and ${overall}% overall loss limits.`}>
      {(y) => (
        <div className="absolute inset-0 mx-auto max-w-[1240px] text-[0.82rem] font-semibold sm:text-[0.88rem] [&>span]:absolute">
          <span className="left-4 -translate-y-full pb-1.5 sm:left-8" style={{ top: `${y(target)}%` }}>Profit target +{target}%</span>
          <span className={`${still ? "" : "passed"} right-4 flex -translate-y-full items-center gap-2 pb-2 text-[0.95rem] sm:right-8`} style={{ top: `${y(target)}%` }}><Result shape="m4.5 12.5 5 5L19.5 7">Step passed</Result></span>
          <span className="right-4 -translate-y-full pb-1 sm:right-8" style={{ top: `${y(0)}%` }}>Start</span>
          <span className="right-4 max-w-[150px] pt-2 text-right text-[#c3d9ff] sm:right-8 sm:max-w-none" style={{ top: `${y(-0.6)}%` }}>Daily loss limit, {daily}% below each day’s start</span>
          <span className="left-4 -translate-y-full pb-1.5 sm:left-8" style={{ top: `${y(-overall)}%` }}>Overall loss limit -{overall}%</span>
          <span className="right-4 -translate-y-full pb-1.5 font-normal text-white/90 sm:right-8" style={{ top: `${y(-overall)}%` }}>Example account</span>
        </div>
      )}
    </Equity>
  );
}

/** The same account failing: one bad day takes it through the daily limit. */
export function FailChart({ daily }: { daily: number }) {
  return (
    <Equity days={FAIL} daily={daily} top={4} range={10} className="h-[280px]" lines={[{ at: 0, text: "start", look: "stroke-white/30" }]} label={`Example account: one bad day takes equity through the ${daily}% daily loss limit, and the account fails.`}>
      {(y) => (
        <div className="absolute inset-0 text-[0.85rem] font-semibold [&>span]:absolute">
          <span className="left-5 -translate-y-1/2" style={{ top: "4%" }}>One bad day</span>
          <span className="right-5 -translate-y-1/2 font-normal text-white/90" style={{ top: "4%" }}>Example account</span>
          <span className="left-5 text-[#c3d9ff]" style={{ top: `${y(-daily - 0.3)}%` }}>Daily loss limit</span>
          <span className="right-5 flex items-center gap-2 text-[0.95rem]" style={{ top: `${y(-daily - 0.3)}%` }}><Result shape="M6 6l12 12M18 6 6 18">Account failed</Result></span>
        </div>
      )}
    </Equity>
  );
}
