import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { sessionKey } from "./crypto";
import { getDb } from "./db";
import { users } from "./db/schema";
import { env } from "./env";

const COOKIE = "rs_session";
const MAX_AGE = 60 * 60 * 24 * 60;

export type User = typeof users.$inferSelect;

export async function createSession(userId: string): Promise<void> {
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(sessionKey());
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: env.isProd, sameSite: "lax", path: "/", maxAge: MAX_AGE });
}

export async function clearSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** The signed-in user, or null. Cached for the lifetime of one request. */
export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionKey(), { algorithms: ["HS256"] });
    if (!payload.sub) return null;
    const db = await getDb();
    const [u] = await db.select().from(users).where(eq(users.id, payload.sub));
    return u ?? null;
  } catch {
    return null;
  }
});

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/signin");
  return u;
}
