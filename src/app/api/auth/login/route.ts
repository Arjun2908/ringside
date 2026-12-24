import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { randomToken } from "@/lib/crypto";
import { baseUrl, env } from "@/lib/env";
import { authorizeUrl } from "@/lib/oura/client";

export async function GET(req: Request) {
  const base = baseUrl(req);
  if (!env.ouraConfigured) return NextResponse.redirect(`${base}/signin?error=not-configured`);
  const state = randomToken();
  const jar = await cookies();
  jar.set("rs_oauth", state, { httpOnly: true, secure: env.isProd, sameSite: "lax", path: "/", maxAge: 600 });
  const invite = new URL(req.url).searchParams.get("invite");
  if (invite) jar.set("rs_invite", invite.slice(0, 64), { httpOnly: true, secure: env.isProd, sameSite: "lax", path: "/", maxAge: 3600 });
  return NextResponse.redirect(authorizeUrl(`${base}/api/auth/callback`, state));
}
