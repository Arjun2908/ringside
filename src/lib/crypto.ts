import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "./env";

function key(purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", env.appSecret, "ringside", purpose, 32));
}

/** AES-256-GCM. Output: base64url(iv | tag | ciphertext). */
export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key("token-encryption"), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64url");
}

export function unseal(sealed: string): string {
  const buf = Buffer.from(sealed, "base64url");
  const d = createDecipheriv("aes-256-gcm", key("token-encryption"), buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8");
}

export function sessionKey(): Uint8Array {
  return new Uint8Array(key("session-signing"));
}

/** Stable secret we hand to Oura when subscribing to webhooks, derived so it needs no extra env var. */
export function webhookVerificationToken(): string {
  return createHmac("sha256", key("webhook-verification")).update("oura-webhook").digest("hex").slice(0, 40);
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Oura signs webhook deliveries: HMAC-SHA256(client_secret, timestamp + body), hex, uppercase. */
export function ouraSignature(clientSecret: string, timestamp: string, body: string): string {
  return createHmac("sha256", clientSecret).update(timestamp + body).digest("hex").toUpperCase();
}

export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}
