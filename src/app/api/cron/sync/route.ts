import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { oauthTokens } from "@/lib/db/schema";
import { safeEqual } from "@/lib/crypto";
import { baseUrl, env } from "@/lib/env";
import { ensureWebhooks } from "@/lib/oura/webhooks";
import { backfillStep, syncRecent } from "@/lib/sync";

export const maxDuration = 300;

/** Daily safety net: refresh everyone, keep any unfinished backfill moving, keep webhooks alive. */
export async function GET(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  if (env.cronSecret ? !safeEqual(auth, `Bearer ${env.cronSecret}`) : env.isProd) return new NextResponse("Unauthorized", { status: 401 });
  const db = await getDb();
  const started = Date.now();
  const people = await db.select({ userId: oauthTokens.userId }).from(oauthTokens);
  const results: Record<string, unknown>[] = [];
  for (const p of people) {
    const recent = await syncRecent(db, p.userId, { force: true, days: 5 });
    let status = recent;
    const left = 240_000 - (Date.now() - started);
    if (!recent.backfillDone && !recent.lastError && left > 20_000) status = await backfillStep(db, p.userId, { budgetMs: Math.min(60_000, left / people.length) });
    results.push({ backfillDone: status.backfillDone, error: status.lastError });
  }
  let hooks: unknown = "skipped";
  if (env.ouraConfigured && people.length && baseUrl(req).startsWith("https://")) {
    try {
      hooks = await ensureWebhooks(db, `${baseUrl(req)}/api/webhooks/oura`);
    } catch (e) {
      hooks = { error: (e as Error).message };
    }
  }
  return NextResponse.json({ people: results, hooks });
}
