import { createHash } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { randomToken } from "./crypto";
import type { DB } from "./db";
import { deviceTokens, users } from "./db/schema";
import type { User } from "./session";

/** A person rarely has more than a phone or two; older keys are dropped past this. */
export const MAX_DEVICE_TOKENS = 5;
const PREFIX = "rsd_";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Issue a read-only key for the phone app's widgets. The key itself is returned once
 * and never stored; only its SHA-256 is kept, so a database leak does not expose it.
 */
export async function createDeviceToken(db: DB, userId: string, name = ""): Promise<string> {
  const token = PREFIX + randomToken(32);
  await db.insert(deviceTokens).values({ userId, tokenHash: hash(token), name: name.slice(0, 80) });
  const all = await db.select({ id: deviceTokens.id }).from(deviceTokens).where(eq(deviceTokens.userId, userId)).orderBy(asc(deviceTokens.createdAt));
  for (const old of all.slice(0, Math.max(0, all.length - MAX_DEVICE_TOKENS))) await db.delete(deviceTokens).where(eq(deviceTokens.id, old.id));
  return token;
}

/** "Bearer rsd_…" → the raw key, or null. */
export function bearer(req: Request): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m && m[1].startsWith(PREFIX) ? m[1] : null;
}

export async function userForDeviceToken(db: DB, token: string | null): Promise<User | null> {
  if (!token) return null;
  const [row] = await db.select().from(deviceTokens).where(eq(deviceTokens.tokenHash, hash(token)));
  if (!row) return null;
  const [u] = await db.select().from(users).where(eq(users.id, row.userId));
  if (!u) return null;
  // Last use is for housekeeping only; once an hour is plenty.
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 3_600_000) await db.update(deviceTokens).set({ lastUsedAt: new Date() }).where(eq(deviceTokens.id, row.id));
  return u;
}

export async function revokeDeviceToken(db: DB, token: string | null): Promise<boolean> {
  if (!token) return false;
  const gone = await db.delete(deviceTokens).where(eq(deviceTokens.tokenHash, hash(token))).returning({ id: deviceTokens.id });
  return gone.length > 0;
}
