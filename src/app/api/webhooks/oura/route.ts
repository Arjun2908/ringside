import { NextResponse } from "next/server";
import { ouraSignature, safeEqual, webhookVerificationToken } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { OuraAuthError, OuraForbiddenError } from "@/lib/oura/client";
import { applyWebhookEvent } from "@/lib/sync";

export const maxDuration = 30;

/** Subscription handshake: Oura sends our token back with a challenge to echo. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const token = q.get("verification_token");
  const challenge = q.get("challenge");
  if (!token || !challenge || !safeEqual(token, webhookVerificationToken())) return new NextResponse("Invalid verification token", { status: 401 });
  return NextResponse.json({ challenge });
}

export async function POST(req: Request) {
  const secret = env.ouraClientSecret;
  const sig = req.headers.get("x-oura-signature");
  const ts = req.headers.get("x-oura-timestamp");
  const raw = await req.text();
  if (!secret || !sig || !ts || !safeEqual(sig.toUpperCase(), ouraSignature(secret, ts, raw))) return new NextResponse("Bad signature", { status: 401 });
  // Refuse stale deliveries so a captured request cannot be replayed later.
  const sent = /^\d+$/.test(ts) ? (Number(ts) > 1e12 ? Number(ts) : Number(ts) * 1000) : Date.parse(ts);
  if (Number.isFinite(sent) && Math.abs(Date.now() - sent) > 15 * 60_000) return new NextResponse("Stale timestamp", { status: 401 });

  let evt;
  try {
    evt = JSON.parse(raw);
  } catch {
    return new NextResponse("Bad JSON", { status: 400 });
  }
  if (!evt?.data_type || !evt?.object_id || !evt?.user_id) return NextResponse.json({ ok: true, result: "ignored" });
  try {
    return NextResponse.json({ ok: true, result: await applyWebhookEvent(await getDb(), evt) });
  } catch (e) {
    // A dead grant will not fix itself on retry; anything else is worth Oura trying again.
    if (e instanceof OuraAuthError || e instanceof OuraForbiddenError) return NextResponse.json({ ok: true, result: "ignored" });
    return new NextResponse("Temporary failure", { status: 500 });
  }
}
