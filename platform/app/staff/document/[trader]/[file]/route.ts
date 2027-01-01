import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

/** Opens an identity document through a link that works for one minute. Storage checks for staff as well. */
export async function GET(_request: Request, { params }: RouteContext<"/staff/document/[trader]/[file]">) {
  await requireStaff();
  const { trader, file } = await params;
  const { data } = await (await createClient()).storage.from("identity").createSignedUrl(`${trader}/${file}`, 60);
  if (!data) notFound();
  redirect(data.signedUrl);
}
