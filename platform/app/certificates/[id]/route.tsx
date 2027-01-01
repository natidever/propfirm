import { ImageResponse } from "next/og";
import { FIRM } from "@/components/ui";
import { getCertificates } from "@/lib/certificates";
import { getMe } from "@/lib/data";

/** A certificate as a picture. Only its own trader can open it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const [me, { id }] = await Promise.all([getMe(), params]);
  const c = me && (await getCertificates(me.id)).find((x) => x.id === id);
  if (!c) return new Response("Not found", { status: 404 });
  const date = new Date(c.at).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 84, color: "#fff", backgroundColor: "#061533", backgroundImage: "radial-gradient(circle at 70% 115%, #1766ff 0%, #0a3fb4 30%, #08225c 58%, #061533 90%)" }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 40, fontWeight: 700 }}>
          <svg width="56" height="56" viewBox="0 0 32 32" style={{ marginRight: 18 }}><rect width="32" height="32" rx="9" fill="#0a5cff" /><path d="M7 21l6-7 5 4 7-9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {FIRM}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 46 }}>{c.title}</div>
          <div style={{ fontSize: 168, lineHeight: 1.1, letterSpacing: -7 }}>{c.amount}</div>
          <div style={{ fontSize: 34, color: "#c3d9ff" }}>{c.detail}</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ display: "flex", fontSize: 50, maxWidth: 680 }}>{me.full_name}</div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", fontSize: 28, color: "#c3d9ff" }}><div>{date}</div><div>Simulated trading</div></div>
        </div>
      </div>
    ),
    { width: 1200, height: 848, headers: { "cache-control": "private, max-age=3600" } },
  );
}
