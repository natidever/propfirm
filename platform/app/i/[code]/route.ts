import { after, NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** A trader's invite link. Remembers who invited this visitor for 30 days, until they join. */
export async function GET(request: NextRequest, { params }: RouteContext<"/i/[code]">) {
  const { code } = await params;
  const db = await createClient();
  after(() => db.rpc("count_visit", { p_code: code }));
  const response = NextResponse.redirect(new URL("/", request.url), { status: 303 });
  if (/^[0-9a-f]{10}$/.test(code)) response.cookies.set("invite", code, { maxAge: 30 * 86400, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  return response;
}
