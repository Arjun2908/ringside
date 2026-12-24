import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const isProd = process.env.NODE_ENV === "production";

function devSecret(): string {
  // Local convenience only: a stable secret so sessions survive restarts.
  const dir = path.join(process.cwd(), ".data");
  const file = path.join(dir, "dev-secret");
  try {
    if (existsSync(file)) return readFileSync(file, "utf8").trim();
    mkdirSync(dir, { recursive: true });
    const s = randomBytes(48).toString("base64url");
    writeFileSync(file, s, { mode: 0o600 });
    return s;
  } catch {
    return "dev-only-secret-not-for-production-use-0000000000000000";
  }
}

let cachedSecret: string | null = null;

export const env = {
  get appSecret(): string {
    if (cachedSecret) return cachedSecret;
    const s = process.env.APP_SECRET;
    if (s && s.length >= 32) return (cachedSecret = s);
    if (isProd && process.env.VERCEL) {
      throw new Error("APP_SECRET is missing or shorter than 32 characters. Set it in your environment.");
    }
    return (cachedSecret = devSecret());
  },
  get databaseUrl(): string | undefined {
    return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
  },
  get appUrl(): string | undefined {
    const u = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);
    return u?.replace(/\/+$/, "");
  },
  get ouraClientId(): string | undefined {
    return process.env.OURA_CLIENT_ID || undefined;
  },
  get ouraClientSecret(): string | undefined {
    return process.env.OURA_CLIENT_SECRET || undefined;
  },
  get ouraConfigured(): boolean {
    return Boolean(process.env.OURA_CLIENT_ID && process.env.OURA_CLIENT_SECRET);
  },
  get ouraScopes(): string[] {
    const s = process.env.OURA_SCOPES?.trim();
    return (s ? s.split(/[\s,]+/) : ["email", "personal", "daily", "heartrate", "workout", "tag", "session", "spo2Daily"]).filter(Boolean);
  },
  get ouraSandbox(): boolean {
    return process.env.OURA_SANDBOX === "1";
  },
  get allowedEmails(): string[] {
    return (process.env.ALLOWED_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
  },
  get cronSecret(): string | undefined {
    return process.env.CRON_SECRET || undefined;
  },
  get demoEnabled(): boolean {
    if (process.env.DEMO_MODE === "0") return false;
    if (process.env.DEMO_MODE === "1") return true;
    return !(process.env.OURA_CLIENT_ID && process.env.OURA_CLIENT_SECRET);
  },
  isProd,
};

/** Base URL for building absolute links (OAuth redirect, webhooks). */
export function baseUrl(req?: Request): string {
  if (env.appUrl) return env.appUrl;
  if (req) {
    const u = new URL(req.url);
    const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
    return `${proto}://${host}`;
  }
  return "http://localhost:3000";
}
