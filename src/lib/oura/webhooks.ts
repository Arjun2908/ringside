import type { DB } from "../db";
import { webhookSubs } from "../db/schema";
import { webhookVerificationToken } from "../crypto";
import { webhooks, type Fetcher, type WebhookSub } from "./client";
import { DOC_TYPES, DOC_TYPE_KEYS } from "./types";

const EVENTS = ["create", "update", "delete"] as const;

/**
 * Make sure Oura will notify us about every document type, and renew anything close to expiring.
 * Creating a subscription makes Oura call our callback immediately to verify it, so this only
 * works once the app is deployed at a public URL.
 */
export async function ensureWebhooks(db: DB, callbackUrl: string, f?: Fetcher): Promise<{ created: number; renewed: number; total: number; errors: string[] }> {
  const existing = (await webhooks.list(f)) ?? [];
  const mine = existing.filter((s) => s.callback_url === callbackUrl);
  const have = new Map(mine.map((s) => [`${s.data_type}:${s.event_type}`, s]));
  let created = 0, renewed = 0;
  const errors: string[] = [];
  const keep: WebhookSub[] = [];
  for (const key of DOC_TYPE_KEYS) {
    const dataType = DOC_TYPES[key].webhook;
    for (const ev of EVENTS) {
      const cur = have.get(`${dataType}:${ev}`);
      try {
        if (!cur) {
          keep.push(await webhooks.create(callbackUrl, webhookVerificationToken(), ev, dataType, f));
          created++;
        } else if (Date.parse(cur.expiration_time) - Date.now() < 10 * 86400_000) {
          keep.push(await webhooks.renew(cur.id, f));
          renewed++;
        } else keep.push(cur);
      } catch (e) {
        errors.push(`${dataType}/${ev}: ${(e as Error).message}`);
      }
    }
  }
  await db.delete(webhookSubs);
  if (keep.length) {
    await db.insert(webhookSubs).values(keep.map((s) => ({ id: s.id, dataType: s.data_type, eventType: s.event_type, expiresAt: s.expiration_time ? new Date(s.expiration_time) : null })));
  }
  return { created, renewed, total: keep.length, errors: errors.slice(0, 5) };
}
