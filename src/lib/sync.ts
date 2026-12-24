import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { DB } from "./db";
import { oauthTokens, syncState, users } from "./db/schema";
import { addDays, parseLocal, toDay, type Day } from "./dates";
import { bucketBattery, bucketHeartRate } from "./derive";
import { OuraAuthError, OuraClient, OuraForbiddenError, type Fetcher } from "./oura/client";
import { getAccessToken } from "./oura/tokens";
import { DOC_TYPE_KEYS, type DocType } from "./oura/types";
import { deleteDocument, rebuildDays, upsertBatteryDays, upsertDocuments, upsertHeartDays, upsertRaw } from "./store";

const WINDOW_DAYS = 30;
const SKIP_RETRY_DAYS = 7;
const HEART_CHUNK_DAYS = 14;
/** Battery history is only useful recent; older windows skip it to keep the backfill light. */
const BATTERY_KEEP_DAYS = 90;
const HARD_FLOOR: Day = "2015-01-01";
const LOCK_MS = 120_000;

export type SyncStatus = {
  connected: boolean;
  backfillDone: boolean;
  /** Oldest day reached so far while walking backwards. */
  reachedDay: Day | null;
  earliestDay: Day | null;
  lastSyncAt: string | null;
  lastError: string | null;
  skipped: string[];
  busy?: boolean;
};

export interface SyncSource {
  collection(type: DocType, start: Day, end: Day): Promise<Record<string, unknown>[]>;
  heartRate(startIso: string, endIso: string): Promise<import("./oura/types").HeartRateRow[]>;
  batteryLevel?(startIso: string, endIso: string): Promise<import("./oura/types").BatteryRow[]>;
  ringConfigurations?(): Promise<import("./oura/types").RingConfigDoc[]>;
}

/** Run tasks with at most `n` in flight; Oura rate-limits per token, so we stay polite. */
async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

/**
 * Pull every document type for [start, end] (inclusive), store them, and rebuild those days.
 * Types the API refuses are remembered and skipped rather than failing the whole sync.
 */
export async function syncWindow(
  db: DB,
  userId: string,
  src: SyncSource,
  start: Day,
  end: Day,
  skipped: Record<string, string>,
  opts: { heart?: boolean } = {},
): Promise<{ docs: number; days: Set<Day>; firstDay: Day | null; skipped: Record<string, string> }> {
  const touched = new Set<Day>();
  const docDaysSeen: Day[] = [];
  const tz = new Map<Day, number>();
  let docs = 0;
  let forbidden = 0;
  const nextSkipped = { ...skipped };
  const today = toDay(new Date());
  const active = DOC_TYPE_KEYS.filter((t) => !(nextSkipped[t] && addDays(nextSkipped[t], SKIP_RETRY_DAYS) > today));

  await pool(active, 4, async (type) => {
    try {
      // `end_date` is exclusive for some collections (notably sleep), so ask one day past the window.
      const got = await src.collection(type, start, addDays(end, 1));
      delete nextSkipped[type];
      docs += got.length;
      // Only two document types carry the wearer's real UTC offset: a sleep period's bedtime and
      // the activity day's 4 am start. The daily score documents are stamped at UTC midnight.
      if (type === "sleep" || type === "daily_activity") {
        for (const d of got) {
          const p = parseLocal(String((type === "sleep" ? d.bedtime_end : d.timestamp) ?? ""));
          if (p && typeof d.day === "string" && (type === "sleep" || !tz.has(d.day))) tz.set(d.day, p.offsetMin);
        }
      }
      (await upsertDocuments(db, userId, type, got)).forEach((d) => {
        touched.add(d);
        docDaysSeen.push(d);
      });
    } catch (e) {
      if (e instanceof OuraAuthError) throw e;
      if (e instanceof OuraForbiddenError || (e as { status?: number }).status === 404) {
        nextSkipped[type] = today;
        forbidden++;
        return;
      }
      throw e;
    }
  });
  // Every single type refused: that is a lapsed membership or a revoked grant, not a missing scope.
  if (active.length > 0 && forbidden === active.length) {
    throw new OuraForbiddenError(403, "Oura refused every request. An active Oura Membership is required for API access.");
  }

  if (opts.heart !== false && !(nextSkipped.heartrate && addDays(nextSkipped.heartrate, SKIP_RETRY_DAYS) > today)) {
    try {
      // Fetch a day of margin either side, then keep only whole local days inside the window.
      // Asked for in two-week slices: heart rate is the densest data and long ranges can be refused.
      const rows: Awaited<ReturnType<SyncSource["heartRate"]>> = [];
      const last = addDays(end, 2);
      for (let from = addDays(start, -1); from < last; from = addDays(from, HEART_CHUNK_DAYS)) {
        const to = addDays(from, HEART_CHUNK_DAYS) < last ? addDays(from, HEART_CHUNK_DAYS) : last;
        rows.push(...(await src.heartRate(`${from}T00:00:00+00:00`, `${to}T00:00:00+00:00`)));
      }
      delete nextSkipped.heartrate;
      const known = [...tz.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
      const fallback = known.length ? known[known.length - 1][1] : 0;
      const offsetFor = (d: Day) => tz.get(d) ?? tz.get(addDays(d, 1)) ?? tz.get(addDays(d, -1)) ?? fallback;
      const days = bucketHeartRate(rows, offsetFor).filter((h) => h.day >= start && h.day <= end);
      await upsertHeartDays(db, userId, days);
      days.forEach((h) => touched.add(h.day));
    } catch (e) {
      if (e instanceof OuraAuthError) throw e;
      if (e instanceof OuraForbiddenError) nextSkipped.heartrate = today;
      else throw e;
    }
  }

  // Ring battery and hardware: optional extras, never allowed to fail a sync.
  const skipFor = (k: string) => Boolean(nextSkipped[k] && addDays(nextSkipped[k], SKIP_RETRY_DAYS) > today);
  if (src.batteryLevel && end >= addDays(today, -BATTERY_KEEP_DAYS) && !skipFor("ring_battery_level")) {
    try {
      const from = start > addDays(today, -BATTERY_KEEP_DAYS) ? addDays(start, -1) : addDays(today, -BATTERY_KEEP_DAYS);
      const rows: Awaited<ReturnType<NonNullable<SyncSource["batteryLevel"]>>> = [];
      const last = addDays(end, 2);
      for (let a = from; a < last; a = addDays(a, HEART_CHUNK_DAYS)) {
        const b = addDays(a, HEART_CHUNK_DAYS) < last ? addDays(a, HEART_CHUNK_DAYS) : last;
        rows.push(...(await src.batteryLevel(`${a}T00:00:00+00:00`, `${b}T00:00:00+00:00`)));
      }
      delete nextSkipped.ring_battery_level;
      const known = [...tz.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1));
      const fallback = known.length ? known[known.length - 1][1] : 0;
      await upsertBatteryDays(db, userId, bucketBattery(rows, (d) => tz.get(d) ?? tz.get(addDays(d, 1)) ?? tz.get(addDays(d, -1)) ?? fallback).filter((b) => b.day >= start && b.day <= end));
    } catch (e) {
      if (e instanceof OuraAuthError) throw e;
      nextSkipped.ring_battery_level = today;
    }
  }
  if (src.ringConfigurations && end >= addDays(today, -1) && !skipFor("ring_configuration")) {
    try {
      await upsertRaw(db, userId, "ring_configuration", (await src.ringConfigurations()) as unknown as Record<string, unknown>[], (d) => String(d.set_up_at ?? "").slice(0, 10) || "0000-00-00");
      delete nextSkipped.ring_configuration;
    } catch (e) {
      if (e instanceof OuraAuthError) throw e;
      nextSkipped.ring_configuration = today;
    }
  }

  const inWindow = [...touched].filter((d) => d >= addDays(start, -1) && d <= addDays(end, 60));
  await rebuildDays(db, userId, inWindow);
  return { docs, days: touched, firstDay: docDaysSeen.sort()[0] ?? null, skipped: nextSkipped };
}

async function ensureState(db: DB, userId: string) {
  await db.insert(syncState).values({ userId }).onConflictDoNothing();
}

/** Take the per-user sync lock. Returns false when another request already holds it. */
async function lock(db: DB, userId: string): Promise<boolean> {
  await ensureState(db, userId);
  const got = await db
    .update(syncState)
    .set({ lockUntil: new Date(Date.now() + LOCK_MS) })
    .where(and(eq(syncState.userId, userId), or(isNull(syncState.lockUntil), lt(syncState.lockUntil, new Date()))))
    .returning({ userId: syncState.userId });
  return got.length > 0;
}
const unlock = (db: DB, userId: string) => db.update(syncState).set({ lockUntil: null }).where(eq(syncState.userId, userId));

export async function getStatus(db: DB, userId: string, busy = false): Promise<SyncStatus> {
  const [s] = await db.select().from(syncState).where(eq(syncState.userId, userId));
  const [tok] = await db.select({ userId: oauthTokens.userId }).from(oauthTokens).where(eq(oauthTokens.userId, userId));
  return {
    connected: Boolean(tok),
    backfillDone: s?.backfillDone ?? false,
    reachedDay: s?.backfillCursor ?? null,
    earliestDay: s?.earliestDay ?? null,
    lastSyncAt: s?.lastSyncAt?.toISOString() ?? null,
    lastError: s?.lastError ?? null,
    skipped: Object.keys(s?.skipped ?? {}),
    busy,
  };
}

function describe(e: unknown): string {
  if (e instanceof OuraAuthError) return "Your Oura sign-in expired. Sign in again to resume syncing.";
  if (e instanceof OuraForbiddenError) return e.message;
  return `Sync failed: ${(e as Error).message ?? "unknown error"}`.slice(0, 300);
}

async function sourceFor(db: DB, userId: string, f?: Fetcher): Promise<OuraClient> {
  return new OuraClient(await getAccessToken(db, userId, f), { fetch: f });
}

/**
 * Walk backwards through history, one 30-day window at a time, for up to `budgetMs`.
 * Safe to call repeatedly: it resumes from the saved cursor, so a serverless timeout loses nothing.
 */
export async function backfillStep(db: DB, userId: string, opts: { budgetMs?: number; source?: SyncSource; fetch?: Fetcher } = {}): Promise<SyncStatus> {
  if (!(await lock(db, userId))) return getStatus(db, userId, true);
  const deadline = Date.now() + (opts.budgetMs ?? 25_000);
  try {
    const [state] = await db.select().from(syncState).where(eq(syncState.userId, userId));
    if (state.backfillDone) return getStatus(db, userId);
    let src = opts.source;
    let client: OuraClient | null = null;
    if (!src) src = client = await sourceFor(db, userId, opts.fetch);

    let { backfillCursor: cursor, emptyStreak, earliestDay, floorDay } = state;
    let skipped = state.skipped ?? {};
    if (!cursor) {
      cursor = addDays(toDay(new Date()), 2); // exclusive end; a day of slack covers every time zone
      if (client) {
        try {
          const setups = (await client.ringConfigurations()).map((r) => r.set_up_at?.slice(0, 10)).filter((d): d is string => Boolean(d));
          if (setups.length) floorDay = setups.sort()[0];
        } catch (e) {
          if (e instanceof OuraAuthError) throw e; // otherwise optional: we fall back to "stop after a long empty stretch"
        }
      }
    }

    // Always make progress: at least one window per call, however small the budget.
    let done = false;
    do {
      const end = addDays(cursor!, -1);
      const start = addDays(end, -(WINDOW_DAYS - 1));
      const res = await syncWindow(db, userId, src, start, end, skipped);
      skipped = res.skipped;
      if (res.docs === 0) emptyStreak++;
      else {
        emptyStreak = 0;
        if (res.firstDay && (!earliestDay || res.firstDay < earliestDay)) earliestDay = res.firstDay;
      }
      cursor = start;
      // Stop after six empty months, or two empty months once we are past the oldest known ring setup.
      // The setup date alone is not trusted: it may only describe the current ring, not an earlier one.
      done = start <= HARD_FLOOR || emptyStreak >= 6 || (floorDay != null && start <= addDays(floorDay, -WINDOW_DAYS) && emptyStreak >= 2);
      await db
        .update(syncState)
        .set({ backfillCursor: cursor, emptyStreak, earliestDay, floorDay, skipped, backfillDone: done, lastSyncAt: new Date(), lastError: null, lockUntil: new Date(Date.now() + LOCK_MS) })
        .where(eq(syncState.userId, userId));
    } while (!done && Date.now() < deadline);
    return getStatus(db, userId);
  } catch (e) {
    await db.update(syncState).set({ lastError: describe(e) }).where(eq(syncState.userId, userId));
    return getStatus(db, userId);
  } finally {
    await unlock(db, userId);
  }
}

/** Refresh the last few days. Throttled so opening the app repeatedly does not hammer the API. */
export async function syncRecent(db: DB, userId: string, opts: { days?: number; force?: boolean; minIntervalMs?: number; source?: SyncSource; fetch?: Fetcher } = {}): Promise<SyncStatus> {
  await ensureState(db, userId);
  const [state] = await db.select().from(syncState).where(eq(syncState.userId, userId));
  if (!opts.force && state.lastSyncAt && Date.now() - state.lastSyncAt.getTime() < (opts.minIntervalMs ?? 10 * 60_000) && !state.lastError) {
    return getStatus(db, userId);
  }
  if (!(await lock(db, userId))) return getStatus(db, userId, true);
  try {
    const src = opts.source ?? (await sourceFor(db, userId, opts.fetch));
    const end = addDays(toDay(new Date()), 1);
    const res = await syncWindow(db, userId, src, addDays(end, -(opts.days ?? 4)), end, state.skipped ?? {});
    await db.update(syncState).set({ lastSyncAt: new Date(), lastError: null, skipped: res.skipped }).where(eq(syncState.userId, userId));
  } catch (e) {
    await db.update(syncState).set({ lastError: describe(e) }).where(eq(syncState.userId, userId));
  } finally {
    await unlock(db, userId);
  }
  return getStatus(db, userId);
}

const WEBHOOK_TYPE: Record<string, DocType> = Object.fromEntries(DOC_TYPE_KEYS.map((k) => [k, k]));

/** Apply one webhook notification: fetch (or delete) just the document it names. */
export async function applyWebhookEvent(
  db: DB,
  evt: { event_type: string; data_type: string; object_id: string; user_id: string },
  opts: { fetch?: Fetcher } = {},
): Promise<"applied" | "ignored"> {
  const type = WEBHOOK_TYPE[evt.data_type];
  if (!type) return "ignored";
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.ouraUserId, evt.user_id));
  if (!user) return "ignored";
  if (evt.event_type === "delete") {
    await rebuildDays(db, user.id, await deleteDocument(db, user.id, type, evt.object_id));
    return "applied";
  }
  const client = await sourceFor(db, user.id, opts.fetch);
  const doc = await client.document(type, evt.object_id);
  await rebuildDays(db, user.id, await upsertDocuments(db, user.id, type, [doc]));
  await db.update(syncState).set({ lastSyncAt: new Date() }).where(eq(syncState.userId, user.id));
  return "applied";
}
