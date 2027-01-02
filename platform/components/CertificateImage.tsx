import qrcode from "qrcode-generator";
import { FIRM } from "@/components/ui";
import { day, type Certificate, type Kind } from "@/lib/certificates";
import { usd } from "@/lib/format";
import { COMPANY } from "@/lib/legal";

/** A4 on its side. */
export const WIDTH = 1414, HEIGHT = 1000;
export type Signer = { name: string; job: string; signature: string; box: string } | null;

// One look for each kind of achievement: passing on paper, funding at dawn, money on blue, milestones at night.
type Look = { back: string; image?: string; text: string; soft: string; line: string; mark: string };
const DAWN = "radial-gradient(circle at 78% 112%, #2f7bff 0%, #0a3fb4 32%, #08225c 62%, #061533 92%)";
const LOOKS: Record<"passed" | "funded" | "paid" | "milestone", Look> = {
  passed: { back: "#f4f8ff", text: "#061533", soft: "#3d5076", line: "#b9cbee", mark: "#0a5cff" },
  funded: { back: "#061533", image: DAWN, text: "#ffffff", soft: "#c3d9ff", line: "#5f8be0", mark: "#ffffff" },
  paid: { back: "#0a50e6", image: "linear-gradient(115deg, #0a50e6 0%, #0a50e6 55%, #0a3fb4 100%)", text: "#ffffff", soft: "#dbe7ff", line: "#7ea8ff", mark: "#ffffff" },
  milestone: { back: "#050b18", text: "#ffffff", soft: "#b4c8ee", line: "#2c4472", mark: "#82adff" },
};
const LOOK_OF: Record<Kind, keyof typeof LOOKS> = { phase: "passed", challenge: "passed", funded: "funded", instant: "funded", first_payout: "paid", payout: "paid", milestone: "milestone", growth: "milestone" };
const LOGO = "M7 21l6-7 5 4 7-9";

/** The picture behind the words, on the right. Plain shapes: Satori does not run components inside an svg. */
function art(c: Certificate, look: Look) {
  const kind = LOOK_OF[c.kind];
  // Steps climbed: filled up to the phase that was passed.
  if (kind === "passed") {
    const steps = c.kind === "challenge" ? 3 : (c.facts.phases ?? 3), reached = c.kind === "challenge" ? 3 : (c.facts.phase ?? 1), wide = 534 / steps;
    return Array.from({ length: steps }, (_, i) => <rect key={i} x={880 + i * wide} y={700 - (i * 380) / (steps - 1)} width={wide} height={HEIGHT} fill={i < reached ? look.mark : "#e3ecff"} opacity={i < reached ? 1 - (steps - 1 - i) * 0.225 : 1} />);
  }
  if (kind === "milestone") return [...Array.from({ length: 9 }, (_, i) => <circle key={i} cx={1230} cy={400} r={110 + i * 78} fill="none" stroke={look.mark} strokeWidth={i < 2 ? 5 : 2} opacity={0.85 - i * 0.085} />), <circle key="sun" cx={1230} cy={400} r={46} fill={look.mark} />];
  // Our own mark, climbing off the page.
  return <path d={LOGO} transform={kind === "paid" ? "translate(560 -210) scale(36)" : "translate(520 -130) scale(36)"} fill="none" stroke={look.mark} strokeWidth={kind === "paid" ? 3 : 1.2} strokeLinecap="round" strokeLinejoin="round" opacity={kind === "paid" ? 0.13 : 0.5} />;
}

export function code(text: string, size: number) {
  const q = qrcode(0, "M");
  q.addData(text); q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`;
  return <svg width={size} height={size} viewBox={`0 0 ${n + 6} ${n + 6}`}><rect width={n + 6} height={n + 6} rx="2" fill="#fff" /><path d={d} fill="#061533" /></svg>;
}

/** Drawn by Satori, which knows only flex boxes. `k` is the scale, so print gets more dots from the same drawing. */
export function CertificateImage({ c, signer, site, k }: { c: Certificate; signer: Signer; site: string; k: number }) {
  const look = LOOKS[LOOK_OF[c.kind]], money = ["first_payout", "payout", "milestone", "growth"].includes(c.kind);
  const px = (n: number) => n * k, lead = money ? usd(c.amount) : c.name, leadSize = Math.min(money ? 150 : 104, 1400 / Math.max(8, lead.length));
  const [, , w, h] = (signer?.box ?? "0 0 1 1").split(" ").map(Number);
  const small = { fontSize: px(21), color: look.soft };
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", fontFamily: "Onest", color: look.text, backgroundColor: look.back, ...(look.image && { backgroundImage: look.image }) }}>
      <svg width={px(WIDTH)} height={px(HEIGHT)} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} style={{ position: "absolute", left: 0, top: 0 }}>{art(c, look)}</svg>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", padding: px(72) }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: px(36), fontWeight: 600, letterSpacing: px(-1) }}>
          <svg width={px(52)} height={px(52)} viewBox="0 0 32 32" style={{ marginRight: px(15) }}><rect width="32" height="32" rx="9" fill={look.back === "#0a50e6" ? "#061533" : "#0a5cff"} /><path d={LOGO} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {FIRM}
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: px(800) }}>
          <div style={{ fontSize: px(44), fontWeight: 600, letterSpacing: px(-1) }}>{c.title}</div>
          <div style={{ display: "flex", marginTop: px(10), fontSize: px(leadSize), lineHeight: 1.08, fontWeight: 600, letterSpacing: px(-leadSize * 0.04) }}>{lead}</div>
          {money && <div style={{ marginTop: px(8), fontSize: px(Math.min(50, 1300 / c.name.length)), fontWeight: 600, letterSpacing: px(-1) }}>{c.name}</div>}
          <div style={{ marginTop: px(24), fontSize: px(28), lineHeight: 1.45, color: look.soft, width: px(700) }}>{c.body}</div>
          <div style={{ marginTop: px(14), fontSize: px(28), fontWeight: 600 }}>{c.account_type}</div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "flex-end" }}>
            {signer && (
              <div style={{ display: "flex", flexDirection: "column", width: px(270), marginRight: px(44) }}>
                <svg width={px((118 * w) / h)} height={px(118)} viewBox={signer.box} style={{ marginLeft: px(20), marginBottom: px(-6) }}><path d={signer.signature} fill={look.text} fillRule="evenodd" /></svg>
                <div style={{ height: px(2), backgroundColor: look.line }} />
                <div style={{ marginTop: px(12), fontSize: px(24), fontWeight: 600 }}>{signer.name}</div>
                <div style={small}>{signer.job}</div>
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", width: px(340) }}>
              <div style={{ height: px(2), backgroundColor: look.line }} />
              <div style={{ marginTop: px(12), fontSize: px(24), fontWeight: 600 }}>{day(c.at)}</div>
              <div style={small}>{`${COMPANY}, simulated trading`}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", padding: px(14), paddingRight: px(24), borderRadius: px(18), backgroundColor: "#ffffff", color: "#061533" }}>
            {code(`${site}/verify/${c.id}`, px(124))}
            <div style={{ display: "flex", flexDirection: "column", marginLeft: px(12) }}>
              <div style={{ fontSize: px(20), color: "#3d5076" }}>Scan to check</div>
              <div style={{ marginTop: px(4), fontSize: px(23), fontWeight: 600 }}>{c.id}</div>
            </div>
          </div>
        </div>
      </div>
      {(c.demo || c.revoked_at) && <div style={{ position: "absolute", right: px(72), top: px(72), display: "flex", padding: `${px(12)}px ${px(22)}px`, borderRadius: px(12), fontSize: px(26), fontWeight: 600, color: "#ffffff", backgroundColor: c.revoked_at ? "#b3261e" : "#061533", border: `${px(2)}px solid #ffffff` }}>{c.revoked_at ? "Revoked" : "Demo account"}</div>}
    </div>
  );
}
