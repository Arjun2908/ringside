import { and, between, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { DB } from "./db";
import { batteryDays, daily, documents, heartDays } from "./db/schema";
import { addDays, type Day } from "./dates";
import { buildDaily, docDays, met5, type DayDocs, type HeartDay } from "./derive";
import type { DailyMetrics } from "./metrics";
import { DOC_TYPE_KEYS, type DocType } from "./oura/types";

const chunk = <T>(a: T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** Fields we never read and that would bloat storage by an order of magnitude. */
function slim(type: DocType, doc: Record<string, unknown>): Record<string, unknown> {
  if (type === "sleep") {
    const rest = { ...doc };
    for (const k of ["sleep_phase_30_sec", "app_sleep_phase_5_min", "readiness"]) delete rest[k];
    return rest;
  }
  if (type === "daily_activity") {
    // The per-minute MET series is 1,440 numbers a day; keep it as 288 five-minute means.
    const rest: Record<string, unknown> = { ...doc };
    const met = doc.met as { interval?: number; items?: (number | null)[] } | null | undefined;
    const compact = met5(met?.items, met?.interval ?? 60);
    if (compact) rest.met_5min = compact;
    delete rest.met;
    return rest;
  }
  return doc;
}

/** Upsert raw documents. Returns every calendar day they touch. */
export async function upsertDocuments(db: DB, userId: string, type: DocType, docs: Record<string, unknown>[]): Promise<Set<Day>> {
  const touched = new Set<Day>();
  const rows = [];
  for (const doc of docs) {
    const id = doc.id as string | undefined;
    const days = docDays(type, doc);
    if (!id || !days.length) continue;
    days.forEach((d) => touched.add(d));
    rows.push({ userId, type, docId: id, day: days[0], data: slim(type, doc) });
  }
  for (const part of chunk(rows, 100)) {
    await db
      .insert(documents)
      .values(part)
      .onConflictDoUpdate({ target: [documents.userId, documents.type, documents.docId], set: { data: sql`excluded.data`, day: sql`excluded.day`, updatedAt: sql`now()` } });
  }
  return touched;
}

export async function deleteDocument(db: DB, userId: string, type: DocType, docId: string): Promise<Day[]> {
  const gone = await db
    .delete(documents)
    .where(and(eq(documents.userId, userId), eq(documents.type, type), eq(documents.docId, docId)))
    .returning({ day: documents.day, data: documents.data });
  return gone.flatMap((g) => docDays(type, g.data));
}

export async function upsertHeartDays(db: DB, userId: string, days: HeartDay[]): Promise<void> {
  for (const part of chunk(days, 30)) {
    await db
      .insert(heartDays)
      .values(part.map((d) => ({ userId, day: d.day, samples: d.samples, hourly: d.hourly })))
      .onConflictDoUpdate({ target: [heartDays.userId, heartDays.day], set: { samples: sql`excluded.samples`, hourly: sql`excluded.hourly` } });
  }
}

/** Recompute the flattened daily rows for the given days from the raw documents. */
export async function rebuildDays(db: DB, userId: string, days: Iterable<Day>): Promise<number> {
  const list = [...new Set(days)].sort();
  if (!list.length) return 0;
  const lo = list[0];
  const hi = list[list.length - 1];
  const want = new Set(list);

  const docs = await db
    .select({ type: documents.type, day: documents.day, data: documents.data })
    .from(documents)
    // Tags and rest mode are stored under their first day but can span later ones, hence the look-back.
    .where(and(eq(documents.userId, userId), between(documents.day, addDays(lo, -60), hi), inArray(documents.type, DOC_TYPE_KEYS as unknown as string[])));
  const hearts = await db
    .select({ day: heartDays.day, hourly: heartDays.hourly, samples: heartDays.samples })
    .from(heartDays)
    .where(and(eq(heartDays.userId, userId), between(heartDays.day, lo, hi)));
  const heartBy = new Map(hearts.map((h) => [h.day, h]));

  const byDay = new Map<Day, DayDocs>();
  for (const d of docs) {
    const type = d.type as DocType;
    const span = type === "enhanced_tag" || type === "rest_mode_period" ? docDays(type, d.data) : [d.day];
    for (const day of span) {
      if (!want.has(day)) continue;
      let bucket = byDay.get(day);
      if (!bucket) byDay.set(day, (bucket = {}));
      ((bucket as Record<string, unknown[]>)[type] ??= []).push(d.data);
    }
  }

  const rows: { userId: string; day: Day; m: DailyMetrics }[] = [];
  const empty: Day[] = [];
  for (const day of list) {
    const h = heartBy.get(day);
    const awake = h?.samples.filter((s) => s[2] === 0 || s[2] === 2) ?? [];
    const awakeAvg = awake.length >= 12 ? awake.reduce((a, s) => a + s[1], 0) / awake.length : null;
    const m = buildDaily(day, byDay.get(day) ?? {}, h?.hourly, awakeAvg);
    if (m) rows.push({ userId, day, m });
    else empty.push(day);
  }
  for (const part of chunk(rows, 200)) {
    await db
      .insert(daily)
      .values(part)
      .onConflictDoUpdate({ target: [daily.userId, daily.day], set: { m: sql`excluded.m` } });
  }
  if (empty.length) await db.delete(daily).where(and(eq(daily.userId, userId), inArray(daily.day, empty)));
  return rows.length;
}

export type DayRow = { day: Day } & DailyMetrics;

/** Flattened metrics for a span of days, oldest first. Days with no data are simply absent. */
export async function loadDaily(db: DB, userId: string, from?: Day, to?: Day): Promise<DayRow[]> {
  const conds = [eq(daily.userId, userId)];
  if (from) conds.push(gte(daily.day, from));
  if (to) conds.push(lte(daily.day, to));
  const rows = await db.select({ day: daily.day, m: daily.m }).from(daily).where(and(...conds)).orderBy(daily.day);
  return rows.map((r) => ({ ...r.m, day: r.day }));
}

export async function loadDocs<T>(db: DB, userId: string, type: DocType, from: Day, to: Day): Promise<T[]> {
  const rows = await db
    .select({ data: documents.data })
    .from(documents)
    .where(and(eq(documents.userId, userId), eq(documents.type, type), between(documents.day, from, to)))
    .orderBy(documents.day);
  return rows.map((r) => r.data as T);
}

export async function loadHeart(db: DB, userId: string, from: Day, to: Day) {
  return db
    .select({ day: heartDays.day, hourly: heartDays.hourly, samples: heartDays.samples })
    .from(heartDays)
    .where(and(eq(heartDays.userId, userId), between(heartDays.day, from, to)))
    .orderBy(heartDays.day);
}

export async function loadHeartHourly(db: DB, userId: string, from: Day, to: Day) {
  return db
    .select({ day: heartDays.day, hourly: heartDays.hourly })
    .from(heartDays)
    .where(and(eq(heartDays.userId, userId), between(heartDays.day, from, to)))
    .orderBy(heartDays.day);
}

export async function upsertBatteryDays(db: DB, userId: string, days: { day: Day; samples: [number, number, number][] }[]): Promise<void> {
  for (const part of chunk(days, 40)) {
    await db
      .insert(batteryDays)
      .values(part.map((d) => ({ userId, day: d.day, samples: d.samples })))
      .onConflictDoUpdate({ target: [batteryDays.userId, batteryDays.day], set: { samples: sql`excluded.samples` } });
  }
}

export async function loadBattery(db: DB, userId: string, from: Day, to: Day) {
  return db.select({ day: batteryDays.day, samples: batteryDays.samples }).from(batteryDays).where(and(eq(batteryDays.userId, userId), between(batteryDays.day, from, to))).orderBy(batteryDays.day);
}

/** Documents that are not tied to a day's metrics (ring hardware). Stored beside the rest, keyed by type. */
export async function upsertRaw(db: DB, userId: string, type: string, docs: Record<string, unknown>[], dayOf: (d: Record<string, unknown>) => string): Promise<void> {
  const rows = docs.filter((d) => typeof d.id === "string").map((d) => ({ userId, type, docId: d.id as string, day: dayOf(d), data: d }));
  if (!rows.length) return;
  await db.insert(documents).values(rows).onConflictDoUpdate({ target: [documents.userId, documents.type, documents.docId], set: { data: sql`excluded.data`, day: sql`excluded.day`, updatedAt: sql`now()` } });
}

export async function loadRaw<T>(db: DB, userId: string, type: string): Promise<T[]> {
  const rows = await db.select({ data: documents.data }).from(documents).where(and(eq(documents.userId, userId), eq(documents.type, type))).orderBy(documents.day);
  return rows.map((r) => r.data as T);
}
