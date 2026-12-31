import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function signOut(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const to = new URL("/login", request.url);
  const error = request.nextUrl.searchParams.get("error");
  if (error) to.searchParams.set("error", error);
  return NextResponse.redirect(to, { status: 303 });
}

export const GET = signOut;
export const POST = signOut;
