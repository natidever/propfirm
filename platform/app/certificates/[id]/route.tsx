import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { PDFDocument } from "pdf-lib";
import { CertificateImage, HEIGHT, WIDTH, type Signer } from "@/components/CertificateImage";
import type { Certificate } from "@/lib/certificates";
import { rows, siteUrl } from "@/lib/data";
import { FIRM } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";

const [regular, bold] = await Promise.all([readFile(join(process.cwd(), "assets/Onest-400.ttf")), readFile(join(process.cwd(), "assets/Onest-600.ttf"))]);

/** A certificate as a picture, or with ?pdf as an A4 page. The database opens it only for its own trader and staff. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, db = await createClient(), pdf = new URL(request.url).searchParams.has("pdf");
  if (!(await db.auth.getClaims()).data?.claims?.sub) return new Response("Sign in first.", { status: 401 });
  const [c] = await rows<Certificate>(db.from("certificates").select("*").eq("id", id));
  if (!c) return new Response("Not found", { status: 404 });
  const signer = await db.rpc("certificate_signer", { p_id: id });
  if (signer.error) throw new Error(signer.error.message);
  const k = pdf ? 2 : 1, name = `${FIRM} ${c.title} ${c.id}`.replace(/[^\w .-]/g, "");
  const picture = new ImageResponse(<CertificateImage c={c} signer={signer.data as Signer} site={await siteUrl()} k={k} />, {
    width: WIDTH * k, height: HEIGHT * k,
    fonts: [{ name: "Onest", data: regular, weight: 400, style: "normal" }, { name: "Onest", data: bold, weight: 600, style: "normal" }],
    headers: { "cache-control": "private, no-cache", "content-disposition": `inline; filename="${name}.png"` },
  });
  if (!pdf) return picture;
  const doc = await PDFDocument.create(), image = await doc.embedPng(await picture.arrayBuffer());
  doc.setTitle(`${c.title}, ${c.name}`); doc.setAuthor(FIRM); doc.setCreator(FIRM); doc.setProducer(FIRM);
  const page = doc.addPage([841.89, 595.28]);
  page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  return new Response(Buffer.from(await doc.save()), { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${name}.pdf"`, "cache-control": "private, no-store" } });
}
