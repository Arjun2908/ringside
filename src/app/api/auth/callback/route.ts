import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { safeEqual } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import { syncState, users } from "@/lib/db/schema";
import { baseUrl, env } from "@/lib/env";
import { joinHousehold } from "@/lib/household";
import { OuraClient, exchangeCode } from "@/lib/oura/client";
import { saveTokens } from "@/lib/oura/tokens";
import { createSession } from "@/lib/session";

/** With no allow-list configured, the app is closed after this many real accounts. */
const OPEN_SEATS = 2;

export async function GET(req: Request) {
  const base = baseUrl(req);
  const url = new URL(req.url);
  const fail = (code: string) => NextResponse.redirect(`${base}/signin?error=${code}`);
  const jar = await cookies();
  const expected = jar.get("rs_oauth")?.value;
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  jar.delete("rs_oauth");
  if (url.searchParams.get("error")) return fail("denied");
  if (!code || !state || !expected || !safeEqual(state, expected)) return fail("state");

  let tokens, info;
  try {
    tokens = await exchangeCode(code, `${base}/api/auth/callback`);
    info = await new OuraClient(tokens.access_token).personalInfo();
  } catch {
    return fail("oura");
  }
  const email = info.email?.toLowerCase() ?? null;
  const db = await getDb();
  const [existing] = await db.select().from(users).where(eq(users.ouraUserId, info.id));

  if (env.allowedEmails.length) {
    if (!email || !env.allowedEmails.includes(email)) return fail("not-allowed");
  } else if (!existing) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(eq(users.isDemo, false));
    if (n >= OPEN_SEATS) return fail("not-allowed");
  }

  const profile = { age: info.age, weight: info.weight, height: info.height, biological_sex: info.biological_sex };
  let user = existing;
  if (user) {
    await db.update(users).set({ email, profile }).where(eq(users.id, user.id));
  } else {
    const name = email ? email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "You";
    [user] = await db.insert(users).values({ ouraUserId: info.id, email, name, profile, settings: { units: "us" } }).returning();
  }
  await saveTokens(db, user.id, tokens);
  // A fresh grant may include scopes that were refused before, so forget old refusals and errors.
  await db.insert(syncState).values({ userId: user.id }).onConflictDoUpdate({ target: syncState.userId, set: { skipped: {}, lastError: null, lockUntil: null } });
  await createSession(user.id);

  const invite = jar.get("rs_invite")?.value;
  if (invite) {
    jar.delete("rs_invite");
    await joinHousehold(db, user, invite);
  }
  return NextResponse.redirect(`${base}/`);
}
