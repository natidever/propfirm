import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { code } from "@/components/CertificateImage";
import { FIRM } from "@/components/ui";
import { getMe, siteUrl } from "@/lib/data";

const [regular, bold] = await Promise.all([readFile(join(process.cwd(), "assets/Onest-400.ttf")), readFile(join(process.cwd(), "assets/Onest-600.ttf"))]);
const SHAPES: Record<string, [width: number, height: number, title: number]> = { square: [1080, 1080, 112], wide: [1200, 628, 74], story: [1080, 1920, 124] };

/** An advert with the signed-in person's own link in its code. It promises nothing about money. */
export async function GET(_: Request, { params }: { params: Promise<{ shape: string }> }) {
  const [me, { shape }, site] = await Promise.all([getMe(), params, siteUrl()]), size = SHAPES[shape];
  if (!me) return new Response("Sign in first.", { status: 401 });
  if (!size) return new Response("Not found", { status: 404 });
  const [width, height, title] = size;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: shape === "wide" ? 56 : 72, position: "relative", fontFamily: "Onest", color: "#fff", backgroundColor: "#061533", backgroundImage: "radial-gradient(circle at 70% 112%, #2f7bff 0%, #0a3fb4 32%, #08225c 62%, #061533 92%)" }}>
        <svg width={width} height={height} viewBox="0 0 32 32" preserveAspectRatio="xMaxYMid slice" style={{ position: "absolute", left: 0, top: 0 }}><path d={shape === "wide" ? "M19 19l5-6 3 3 7-10" : "M6 23l8-6 6 3 14-14"} fill="none" stroke="#fff" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" opacity="0.16" /></svg>
        <div style={{ display: "flex", alignItems: "center", fontSize: 44, fontWeight: 600, letterSpacing: -1 }}>
          <svg width="60" height="60" viewBox="0 0 32 32" style={{ marginRight: 18 }}><rect width="32" height="32" rx="9" fill="#0a5cff" /><path d="M7 21l6-7 5 4 7-9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>{FIRM}
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: title, lineHeight: 1.04, fontWeight: 600, letterSpacing: -title * 0.04 }}><div>Pass a challenge.</div><div>Trade a funded</div><div>account.</div></div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 28, color: "#dbe7ff" }}><div style={{ color: "#fff", fontWeight: 600, fontSize: 34 }}>Scan to join</div><div style={{ marginTop: 6 }}>Simulated trading. You may not pass.</div></div>
          {code(`${site}/i/${me.invite_code}`, shape === "wide" ? 150 : 210)}
        </div>
      </div>
    ),
    { width, height, fonts: [{ name: "Onest", data: regular, weight: 400, style: "normal" }, { name: "Onest", data: bold, weight: 600, style: "normal" }], headers: { "cache-control": "private, max-age=3600" } },
  );
}
