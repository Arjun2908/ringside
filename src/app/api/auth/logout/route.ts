import { NextResponse } from "next/server";
import { baseUrl } from "@/lib/env";
import { clearSession } from "@/lib/session";

export async function POST(req: Request) {
  await clearSession();
  return NextResponse.redirect(`${baseUrl(req)}/signin`, 303);
}
