import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, type DB } from "@/lib/db";
import { daily, documents, heartDays, oauthTokens, syncState, users } from "@/lib/db/schema";
import { addDays, toDay } from "@/lib/dates";
import { generateDemo } from "@/lib/demo/generate";
import { docDays } from "@/lib/derive";
import { OuraAuthError, OuraForbiddenError } from "@/lib/oura/client";
import { getAccessToken, saveTokens } from "@/lib/oura/tokens";
import type { DocType } from "@/lib/oura/types";
import { sharedBy } from "@/lib/household";
import { loadBattery, loadDaily, loadDocs, loadRaw } from "@/lib/store";
import { applyWebhookEvent, backfillStep, syncRecent, type SyncSource } from "@/lib/sync";
import { loadSharedRows } from "@/lib/view";

const TODAY = toDay(new Date());
const N = 130;
const demo = generateDemo(TODAY, N, N).a;

/** A stand-in for the Oura API serving the generated documents, counting how it is called. */
function fakeOura(opts: { forbid?: string[]; forbidAll?: boolean } = {}): SyncSource & { calls: number; heartSpans: number[] } {
  const src = {
    calls: 0,
    heartSpans: [] as number[],
    async collection(type: DocType, start: string, end: string) {
      src.calls++;
      if (opts.forbidAll || opts.forbid?.includes(type)) throw new OuraForbiddenError(403, "nope");
      return (demo.docs[type] ?? []).filter((d) => {
        const day = docDays(type, d)[0];
        return day >= start && day <= end;
      });
    },
    async heartRate(a: string, b: string) {
      src.heartSpans.push((Date.parse(b) - Date.parse(a)) / 86400000);
      if (opts.forbidAll) throw new OuraForbiddenError(403, "nope");
      return demo.heart.filter((r) => r.timestamp >= new Date(a).toISOString() && r.timestamp < new Date(b).toISOString());
    },
    async batteryLevel(a: string, b: string) {
      if (opts.forbidAll || opts.forbid?.includes("ring_battery_level")) throw new OuraForbiddenError(403, "nope");
      return demo.battery.filter((r) => r.timestamp >= new Date(a).toISOString() && r.timestamp < new Date(b).toISOString());
    },
    async ringConfigurations() {
      return demo.rings;
    },
  };
  return src;
}

let db: DB;
const newUser = async (name: string) => (await db.insert(users).values({ name, ouraUserId: `oura-${name}-${Math.random()}` }).returning())[0];

beforeAll(async () => {
  db = await getDb();
});

describe("backfill", () => {
  it("walks all the way back, resumes across calls, and stops once history runs out", async () => {
    const u = await newUser("backfill");
    const src = fakeOura();
    let status = await backfillStep(db, u.id, { source: src, budgetMs: 1 }); // one window per call
    expect(status.backfillDone).toBe(false);
    expect(status.reachedDay).toBe(addDays(TODAY, 2 - 30));
    let guard = 0;
    while (!status.backfillDone && guard++ < 40) status = await backfillStep(db, u.id, { source: src, budgetMs: 1 });
    expect(status.backfillDone).toBe(true);
    expect(status.lastError).toBeNull();
    expect(status.earliestDay).toBe(addDays(TODAY, -N + 1));

    const rows = await loadDaily(db, u.id);
    expect(rows).toHaveLength(N);
    expect(rows[rows.length - 1].day).toBe(TODAY);
    expect(rows.every((r) => r.totalSleep != null && r.steps != null && r.readiness != null)).toBe(true);
    expect(rows.filter((r) => r.dayHr != null).length).toBeGreaterThan(N - 5);
    const hearts = await db.select({ day: heartDays.day }).from(heartDays).where(eq(heartDays.userId, u.id));
    expect(hearts.length).toBeGreaterThanOrEqual(N - 1);
    expect(Math.max(...src.heartSpans)).toBeLessThanOrEqual(14); // heart rate is always asked for in short slices

    // The extras came along: battery history, ring hardware, bedtime guidance, moments, a compact MET curve.
    const batt = await loadBattery(db, u.id, addDays(TODAY, -200), TODAY);
    expect(batt.length).toBeGreaterThan(60);
    expect(batt.length).toBeLessThanOrEqual(92); // only the recent months are kept
    expect(batt[batt.length - 1].samples[0]).toHaveLength(3);
    expect((await loadRaw<{ hardware_type: string }>(db, u.id, "ring_configuration")).map((r) => r.hardware_type)).toEqual(["gen3", "gen4"]);
    expect(await loadDocs(db, u.id, "sleep_time", addDays(TODAY, -5), TODAY)).toHaveLength(6);
    const [act] = await loadDocs<{ met?: unknown; met_5min?: number[] }>(db, u.id, "daily_activity", TODAY, TODAY);
    expect(act.met).toBeUndefined();
    expect(act.met_5min).toHaveLength(288);
    expect(rows.some((r) => (r.momentMin ?? 0) > 0)).toBe(true);
    expect(rows.some((r) => r.pwv != null)).toBe(true);

    // Calling again is a no-op, and re-syncing recent days creates no duplicates.
    const before = src.calls;
    await backfillStep(db, u.id, { source: src });
    expect(src.calls).toBe(before);
    await syncRecent(db, u.id, { source: src, force: true });
    expect(await loadDaily(db, u.id)).toHaveLength(N);
    const docs = await db.select({ id: documents.docId }).from(documents).where(eq(documents.userId, u.id));
    expect(new Set(docs.map((d) => d.id)).size).toBe(docs.length);
  });

  it("skips a type Oura refuses and carries on with the rest", async () => {
    const u = await newUser("partial");
    const src = fakeOura({ forbid: ["daily_stress", "daily_resilience", "ring_battery_level"] });
    const status = await syncRecent(db, u.id, { source: src, force: true, days: 10 });
    expect(status.lastError).toBeNull();
    expect(status.skipped.sort()).toEqual(["daily_resilience", "daily_stress", "ring_battery_level"]);
    const rows = await loadDaily(db, u.id);
    expect(rows.length).toBeGreaterThan(8);
    expect(rows.every((r) => r.stressMin == null)).toBe(true);
    expect(rows.some((r) => r.hrv != null)).toBe(true);
    // Refused types are not asked for again straight away.
    const calls = src.calls;
    await syncRecent(db, u.id, { source: src, force: true, days: 10 });
    expect(src.calls - calls).toBe(12);
  });

  it("reports a lapsed membership instead of silently storing nothing", async () => {
    const u = await newUser("lapsed");
    const status = await syncRecent(db, u.id, { source: fakeOura({ forbidAll: true }), force: true });
    expect(status.lastError).toMatch(/Membership/);
    expect(await loadDaily(db, u.id)).toHaveLength(0);
  });

  it("throttles repeat syncs and refuses to run two at once", async () => {
    const u = await newUser("throttle");
    const src = fakeOura();
    await syncRecent(db, u.id, { source: src, force: true });
    const calls = src.calls;
    await syncRecent(db, u.id, { source: src });
    expect(src.calls).toBe(calls);
    await db.update(syncState).set({ lockUntil: new Date(Date.now() + 60_000) }).where(eq(syncState.userId, u.id));
    const busy = await syncRecent(db, u.id, { source: src, force: true });
    expect(busy.busy).toBe(true);
    expect(src.calls).toBe(calls);
  });
});

describe("tokens", () => {
  const tokenFetch = (counter: { n: number }, fail = false) =>
    (async () => {
      counter.n++;
      await new Promise((r) => setTimeout(r, 20));
      return new Response(fail ? "{}" : JSON.stringify({ access_token: `fresh-${counter.n}`, refresh_token: `refresh-${counter.n}`, expires_in: 2592000, token_type: "bearer" }), { status: fail ? 400 : 200 });
    }) as unknown as typeof fetch;

  it("stores tokens encrypted and returns them untouched while valid", async () => {
    const u = await newUser("tok");
    await saveTokens(db, u.id, { access_token: "plain-access", refresh_token: "plain-refresh", expires_in: 3600, token_type: "bearer" });
    const [row] = await db.select().from(oauthTokens).where(eq(oauthTokens.userId, u.id));
    expect(row.accessEnc).not.toContain("plain-access");
    expect(row.refreshEnc).not.toContain("plain-refresh");
    const counter = { n: 0 };
    expect(await getAccessToken(db, u.id, tokenFetch(counter))).toBe("plain-access");
    expect(counter.n).toBe(0);
  });

  it("refreshes an expiring token exactly once even when requests race, and keeps the rotated refresh token", async () => {
    const u = await newUser("race");
    await saveTokens(db, u.id, { access_token: "old", refresh_token: "r0", expires_in: 30, token_type: "bearer" });
    const counter = { n: 0 };
    const f = tokenFetch(counter);
    const got = await Promise.all([getAccessToken(db, u.id, f), getAccessToken(db, u.id, f), getAccessToken(db, u.id, f)]);
    expect(counter.n).toBe(1);
    expect(new Set(got)).toEqual(new Set(["fresh-1"]));
    expect(await getAccessToken(db, u.id, f)).toBe("fresh-1");
    expect(counter.n).toBe(1);
  });

  it("asks for a new sign-in when the refresh is rejected or nothing is stored", async () => {
    const u = await newUser("dead");
    await expect(getAccessToken(db, u.id)).rejects.toBeInstanceOf(OuraAuthError);
    await saveTokens(db, u.id, { access_token: "old", refresh_token: "r0", expires_in: 30, token_type: "bearer" });
    await expect(getAccessToken(db, u.id, tokenFetch({ n: 0 }, true))).rejects.toBeInstanceOf(OuraAuthError);
  });
});

describe("webhooks", () => {
  it("fetches the named document, rebuilds that day, and handles deletes", async () => {
    const u = await newUser("hook");
    await saveTokens(db, u.id, { access_token: "tok", refresh_token: "r", expires_in: 86400, token_type: "bearer" });
    const doc = { id: "ds-1", day: "2026-11-03", score: 91, timestamp: "2026-11-03T00:00:00+00:00", contributors: {} };
    const seen: string[] = [];
    const f = (async (url: URL | string, init?: RequestInit) => {
      seen.push(`${String(url)} ${(init?.headers as Record<string, string>).Authorization}`);
      return new Response(JSON.stringify(doc), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await applyWebhookEvent(db, { event_type: "create", data_type: "daily_sleep", object_id: "ds-1", user_id: u.ouraUserId! }, { fetch: f })).toBe("applied");
    expect(seen[0]).toBe("https://api.ouraring.com/v2/usercollection/daily_sleep/ds-1 Bearer tok");
    expect((await loadDaily(db, u.id, "2026-11-03", "2026-11-03"))[0].sleepScore).toBe(91);
    expect(await applyWebhookEvent(db, { event_type: "delete", data_type: "daily_sleep", object_id: "ds-1", user_id: u.ouraUserId! })).toBe("applied");
    expect(await loadDaily(db, u.id, "2026-11-03", "2026-11-03")).toHaveLength(0);
    expect(await applyWebhookEvent(db, { event_type: "create", data_type: "daily_sleep", object_id: "x", user_id: "someone-else" })).toBe("ignored");
    expect(await applyWebhookEvent(db, { event_type: "create", data_type: "meal", object_id: "x", user_id: u.ouraUserId! })).toBe("ignored");
  });
});

describe("partner sharing", () => {
  it("strips every metric the owner has not shared before it leaves the data layer", async () => {
    const [owner] = await db.insert(users).values({ name: "owner", settings: { sharing: { sleep: true } } }).returning();
    await db.insert(daily).values({ userId: owner.id, day: "2026-11-03", m: { totalSleep: 420, sleepScore: 80, hrv: 55, readiness: 77, steps: 9000, stressMin: 100, dayHr: 70, tags: ["alcohol"], rc: { hrv_balance: 60 } } });
    const rows = await loadSharedRows(owner, sharedBy(owner));
    expect(rows).toEqual([{ day: "2026-11-03", totalSleep: 420, sleepScore: 80 }]);
    const [closed] = await db.insert(users).values({ name: "closed" }).returning();
    await db.insert(daily).values({ userId: closed.id, day: "2026-11-03", m: { totalSleep: 420, hrv: 55 } });
    expect(await loadSharedRows(closed, sharedBy(closed))).toEqual([{ day: "2026-11-03" }]);
  });
});
