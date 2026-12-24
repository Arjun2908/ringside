import { and, eq, ne } from "drizzle-orm";
import type { DB } from "./db";
import { households, users, type SharingKey } from "./db/schema";
import { randomToken } from "./crypto";
import type { User } from "./session";

export const SHARING: { key: SharingKey; label: string; detail: string }[] = [
  { key: "sleep", label: "Sleep", detail: "Bedtime, wake time, duration, stages and sleep score" },
  { key: "recovery", label: "Recovery", detail: "Readiness, overnight HRV, resting heart rate, temperature" },
  { key: "stress", label: "Stress", detail: "Stressed and restored time, resilience" },
  { key: "activity", label: "Activity", detail: "Steps, calories, workouts" },
  { key: "heart", label: "Heart rate", detail: "Daytime heart rate and cardio fitness" },
];

/** The other person in this user's household, if there is one. */
export async function getPartner(db: DB, user: User): Promise<User | null> {
  if (!user.householdId) return null;
  const [p] = await db.select().from(users).where(and(eq(users.householdId, user.householdId), ne(users.id, user.id))).limit(1);
  return p ?? null;
}

/** What `owner` has agreed to show their partner. Nothing is shared until they switch it on. */
export function sharedBy(owner: User): Record<SharingKey, boolean> {
  const s = owner.settings?.sharing ?? {};
  return { sleep: !!s.sleep, recovery: !!s.recovery, stress: !!s.stress, activity: !!s.activity, heart: !!s.heart };
}

export async function ensureInvite(db: DB, user: User): Promise<string> {
  if (user.householdId) {
    const [h] = await db.select().from(households).where(eq(households.id, user.householdId));
    if (h) return h.inviteCode;
  }
  const [h] = await db.insert(households).values({ inviteCode: randomToken(12) }).returning();
  await db.update(users).set({ householdId: h.id }).where(eq(users.id, user.id));
  return h.inviteCode;
}

export async function joinHousehold(db: DB, user: User, code: string): Promise<"joined" | "invalid" | "full"> {
  const [h] = await db.select().from(households).where(eq(households.inviteCode, code.trim()));
  if (!h) return "invalid";
  if (user.householdId === h.id) return "joined";
  const members = await db.select({ id: users.id }).from(users).where(eq(users.householdId, h.id));
  if (members.length >= 2) return "full";
  await db.update(users).set({ householdId: h.id }).where(eq(users.id, user.id));
  // An invite works once: rotate it so the old link is dead.
  await db.update(households).set({ inviteCode: randomToken(12) }).where(eq(households.id, h.id));
  return "joined";
}

export async function leaveHousehold(db: DB, user: User): Promise<void> {
  await db.update(users).set({ householdId: null }).where(eq(users.id, user.id));
}
