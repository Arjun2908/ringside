import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, type DB } from "@/lib/db";
import { deviceTokens, users } from "@/lib/db/schema";
import { ensureDemo } from "@/lib/demo/seed";
import { bearer, createDeviceToken, MAX_DEVICE_TOKENS, revokeDeviceToken, userForDeviceToken } from "@/lib/device";
import { buildSummary } from "@/lib/summary";

let db: DB;
beforeAll(async () => {
  db = await getDb();
});

const req = (auth?: string) => new Request("https://example.test/api/widget/summary", { headers: auth ? { authorization: auth } : {} });

describe("widget keys", () => {
  it("issues a key that resolves to its owner, stores only a hash, and can be given back", async () => {
    const [u] = await db.insert(users).values({ name: "keys", ouraUserId: `oura-keys-${Math.random()}` }).returning();
    const token = await createDeviceToken(db, u.id, "iPhone");
    expect(token).toMatch(/^rsd_[\w-]{40,}$/);
    const [row] = await db.select().from(deviceTokens).where(eq(deviceTokens.userId, u.id));
    expect(row.tokenHash).not.toContain(token.slice(4));
    expect(row.tokenHash).toHaveLength(64);

    expect((await userForDeviceToken(db, bearer(req(`Bearer ${token}`))))?.id).toBe(u.id);
    expect(await userForDeviceToken(db, bearer(req(`Bearer ${token}x`)))).toBeNull();
    expect(bearer(req())).toBeNull();
    expect(bearer(req("Bearer not-one-of-ours"))).toBeNull();
    expect(bearer(req(`Basic ${token}`))).toBeNull();

    expect(await revokeDeviceToken(db, token)).toBe(true);
    expect(await userForDeviceToken(db, token)).toBeNull();
    expect(await revokeDeviceToken(db, token)).toBe(false);
  });

  it("keeps only the newest few keys per person", async () => {
    const [u] = await db.insert(users).values({ name: "cap", ouraUserId: `oura-cap-${Math.random()}` }).returning();
    const made: string[] = [];
    for (let i = 0; i < MAX_DEVICE_TOKENS + 2; i++) made.push(await createDeviceToken(db, u.id, `d${i}`));
    const rows = await db.select().from(deviceTokens).where(eq(deviceTokens.userId, u.id));
    expect(rows).toHaveLength(MAX_DEVICE_TOKENS);
    expect(await userForDeviceToken(db, made[0])).toBeNull();
    expect((await userForDeviceToken(db, made[made.length - 1]))?.id).toBe(u.id);
  });
});

describe("widget summary", () => {
  it("describes the latest day in ready-to-show text", async () => {
    const id = await ensureDemo(db, { days: 120 });
    const [u] = await db.select().from(users).where(eq(users.id, id));
    const s = await buildSummary(u);
    expect(s.v).toBe(1);
    expect(s.empty).toBe(false);
    expect(s.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const k of ["readiness", "sleep", "activity"] as const) {
      expect(s.scores[k].value).toBeGreaterThan(0);
      expect(s.scores[k].value).toBeLessThanOrEqual(100);
      expect([-1, 0, 1]).toContain(s.scores[k].verdict);
    }
    expect(s.sleep.text).toMatch(/^\d+h \d+m$/);
    expect(s.sleep.needMinutes).toBeGreaterThan(300);
    expect(s.headline).toMatch(/^You slept /);
    expect(s.vitals.map((v) => v.key)).toEqual(expect.arrayContaining(["hrv", "lowHr", "steps"]));
    expect(s.vitals.every((v) => v.text && v.text !== "–")).toBe(true);
    expect(s.week.readiness).toHaveLength(7);
    expect(s.week.labels).toHaveLength(7);
    expect(s.battery?.level).toBeGreaterThan(0);
  });

  it("says so plainly when there is no history yet", async () => {
    const [u] = await db.insert(users).values({ name: "new", ouraUserId: `oura-new-${Math.random()}` }).returning();
    const s = await buildSummary(u);
    expect(s.empty).toBe(true);
    expect(s.scores.readiness.value).toBeNull();
    expect(s.vitals).toEqual([]);
  });
});
