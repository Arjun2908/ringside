import { eq, inArray } from "drizzle-orm";
import type { DB } from "../db";
import { batteryDays, daily, documents, experiments, heartDays, households, syncState, users } from "../db/schema";
import { addDays, toDay } from "../dates";
import { bucketBattery, bucketHeartRate } from "../derive";
import { randomToken } from "../crypto";
import type { DocType } from "../oura/types";
import { rebuildDays, upsertBatteryDays, upsertDocuments, upsertHeartDays, upsertRaw } from "../store";
import { generateDemo, PERSONAS } from "./generate";

const DEMO_DAYS = 760;

export const demoEmail = (key: string) => `demo-${key}@ringside.invalid`;

/** Create (or refresh, if stale) the two demo people. Returns the id of the first. */
export async function ensureDemo(db: DB, opts: { days?: number } = {}): Promise<string> {
  const today = toDay(new Date());
  const existing = await db.select().from(users).where(eq(users.isDemo, true));
  if (existing.length === PERSONAS.length) {
    const first = existing.find((u) => u.email === demoEmail("a")) ?? existing[0];
    const [fresh] = await db.select({ day: daily.day }).from(daily).where(eq(daily.userId, first.id)).orderBy(daily.day).limit(1);
    const [state] = await db.select().from(syncState).where(eq(syncState.userId, first.id));
    // Regenerate once a day so "today" in the demo is always today.
    if (fresh && state?.lastSyncAt && toDay(state.lastSyncAt) === today) return first.id;
  }
  const oldIds = existing.map((u) => u.id);
  if (oldIds.length) {
    for (const t of [documents, daily, heartDays, batteryDays, experiments, syncState]) await db.delete(t).where(inArray(t.userId, oldIds));
    await db.delete(users).where(inArray(users.id, oldIds));
  }

  const [house] = await db.insert(households).values({ inviteCode: randomToken(9) }).returning();
  const data = generateDemo(today, opts.days ?? DEMO_DAYS);
  let firstId = "";
  for (const p of PERSONAS) {
    const [u] = await db
      .insert(users)
      .values({ email: demoEmail(p.key), name: p.name, isDemo: true, householdId: house.id, profile: { age: p.age }, settings: { units: "us", sharing: { sleep: true, recovery: true, stress: true, activity: true, heart: p.key === "a" } } })
      .returning();
    if (p.key === "a") firstId = u.id;
    const touched = new Set<string>();
    const tz = new Map<string, number>();
    for (const [type, docs] of Object.entries(data[p.key].docs)) {
      (await upsertDocuments(db, u.id, type as DocType, docs)).forEach((d) => touched.add(d));
      if (type === "sleep") for (const d of docs) tz.set(d.day as string, Number(String(d.bedtime_end).slice(-6, -3)) * 60);
    }
    const hd = bucketHeartRate(data[p.key].heart, (d) => tz.get(d) ?? tz.get(addDays(d, 1)) ?? -300);
    await upsertHeartDays(db, u.id, hd.slice(1, -1).concat(hd.slice(-1)));
    hd.forEach((h) => touched.add(h.day));
    await upsertBatteryDays(db, u.id, bucketBattery(data[p.key].battery, (d) => tz.get(d) ?? tz.get(addDays(d, 1)) ?? -300).slice(1));
    await upsertRaw(db, u.id, "ring_configuration", data[p.key].rings as unknown as Record<string, unknown>[], (d) => String(d.set_up_at ?? "").slice(0, 10));
    await rebuildDays(db, u.id, touched);
    await db.insert(syncState).values({ userId: u.id, backfillDone: true, earliestDay: addDays(today, -(opts.days ?? DEMO_DAYS) + 1), lastSyncAt: new Date() }).onConflictDoUpdate({ target: syncState.userId, set: { lastSyncAt: new Date(), backfillDone: true } });
    if (p.key === "a") {
      await db.insert(experiments).values({ userId: u.id, name: "Screens off by 10:30", startDay: addDays(today, -95), note: "Phone charges in the kitchen. Reading instead." });
    }
  }
  return firstId;
}
