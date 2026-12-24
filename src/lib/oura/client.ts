import { env } from "../env";
import { DOC_TYPES, type BatteryRow, type DocType, type HeartRateRow, type PersonalInfo, type RingConfigDoc } from "./types";

export const OURA_AUTHORIZE_URL = "https://cloud.ouraring.com/oauth/authorize";
/** Oura rejects requests with no User-Agent (403), and not every runtime sends one. */
export const USER_AGENT = "Ringside/1.0";
export const OURA_TOKEN_URL = "https://api.ouraring.com/oauth/token";
const API = "https://api.ouraring.com";

export class OuraError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: string,
  ) {
    super(message);
  }
}
/** 401: the token is dead and the person has to sign in again. */
export class OuraAuthError extends OuraError {}
/** 403: usually an expired Oura Membership, or a scope the person did not grant. */
export class OuraForbiddenError extends OuraError {}

export type Fetcher = typeof fetch;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class OuraClient {
  constructor(
    private token: string,
    private opts: { sandbox?: boolean; fetch?: Fetcher; maxRetries?: number } = {},
  ) {}

  private base(): string {
    return `${API}/v2/${(this.opts.sandbox ?? env.ouraSandbox) ? "sandbox/" : ""}usercollection`;
  }

  async get<T>(path: string, params: Record<string, string | undefined> = {}): Promise<T> {
    const url = new URL(`${this.base()}/${path}`);
    for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
    const f = this.opts.fetch ?? fetch;
    const max = this.opts.maxRetries ?? 3;
    for (let attempt = 0; ; attempt++) {
      const res = await f(url, { headers: { Authorization: `Bearer ${this.token}`, "User-Agent": USER_AGENT }, cache: "no-store" });
      if (res.ok) return (await res.json()) as T;
      const body = await res.text().catch(() => "");
      if (res.status === 429 && attempt < max) {
        const wait = Math.min(Number(res.headers.get("retry-after")) || 2 ** attempt, 20);
        await sleep(wait * 1000);
        continue;
      }
      if (res.status >= 500 && attempt < max) {
        await sleep(500 * 2 ** attempt);
        continue;
      }
      if (res.status === 401) throw new OuraAuthError(401, "Oura rejected the access token", body);
      if (res.status === 403) throw new OuraForbiddenError(403, "Oura refused access (membership lapsed or scope not granted)", body);
      throw new OuraError(res.status, `Oura API ${res.status} on ${path}`, body);
    }
  }

  /** All documents of one type whose day falls in [start, end]. Follows next_token to the end. */
  async collection(type: DocType, start: string, end: string): Promise<Record<string, unknown>[]> {
    const out: Record<string, unknown>[] = [];
    let next: string | undefined;
    do {
      const page = await this.get<{ data: Record<string, unknown>[]; next_token?: string | null }>(DOC_TYPES[type].path, {
        start_date: start,
        end_date: end,
        next_token: next,
      });
      out.push(...(page.data ?? []));
      next = page.next_token ?? undefined;
    } while (next);
    return out;
  }

  document(type: DocType, id: string): Promise<Record<string, unknown>> {
    return this.get(`${DOC_TYPES[type].path}/${encodeURIComponent(id)}`);
  }

  async heartRate(startIso: string, endIso: string): Promise<HeartRateRow[]> {
    const out: HeartRateRow[] = [];
    let next: string | undefined;
    do {
      const page = await this.get<{ data: HeartRateRow[]; next_token?: string | null }>("heartrate", {
        start_datetime: startIso,
        end_datetime: endIso,
        next_token: next,
      });
      out.push(...(page.data ?? []));
      next = page.next_token ?? undefined;
    } while (next);
    return out;
  }

  async batteryLevel(startIso: string, endIso: string): Promise<BatteryRow[]> {
    const out: BatteryRow[] = [];
    let next: string | undefined;
    do {
      const page = await this.get<{ data: BatteryRow[]; next_token?: string | null }>("ring_battery_level", { start_datetime: startIso, end_datetime: endIso, next_token: next });
      out.push(...(page.data ?? []));
      next = page.next_token ?? undefined;
    } while (next);
    return out;
  }

  personalInfo(): Promise<PersonalInfo> {
    return this.get("personal_info");
  }

  async ringConfigurations(): Promise<RingConfigDoc[]> {
    const page = await this.get<{ data: RingConfigDoc[] }>("ring_configuration");
    return page.data ?? [];
  }
}

export type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number; scope?: string; token_type: string };

async function tokenRequest(body: Record<string, string>, f: Fetcher = fetch): Promise<TokenResponse> {
  const res = await f(OURA_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
    body: new URLSearchParams({ ...body, client_id: env.ouraClientId ?? "", client_secret: env.ouraClientSecret ?? "" }),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new OuraError(res.status, `Oura token endpoint returned ${res.status}`, text);
  return JSON.parse(text) as TokenResponse;
}

export function authorizeUrl(redirectUri: string, state: string): string {
  const u = new URL(process.env.OURA_AUTHORIZE_URL || OURA_AUTHORIZE_URL);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", env.ouraClientId ?? "");
  u.searchParams.set("redirect_uri", redirectUri);
  // With no scope parameter Oura asks for every scope the application is registered for,
  // which keeps this in step with the portal as Oura adds scopes (stress, heart health, ring).
  if (env.ouraScopes.length) u.searchParams.set("scope", env.ouraScopes.join(" "));
  u.searchParams.set("state", state);
  return u.toString();
}

export const exchangeCode = (code: string, redirectUri: string, f?: Fetcher) =>
  tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri }, f);

export const refreshTokens = (refreshToken: string, f?: Fetcher) => tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken }, f);

// --- Webhook subscriptions (authenticated with the app's client id and secret, not a user token) ---

export type WebhookSub = { id: string; callback_url: string; event_type: "create" | "update" | "delete"; data_type: string; expiration_time: string };

async function webhookRequest<T>(method: string, path: string, body?: unknown, f: Fetcher = fetch): Promise<T> {
  const res = await f(`${API}/v2/webhook/subscription${path}`, {
    method,
    headers: { "x-client-id": env.ouraClientId ?? "", "x-client-secret": env.ouraClientSecret ?? "", "Content-Type": "application/json", "User-Agent": USER_AGENT },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new OuraError(res.status, `Oura webhook API ${res.status}`, text);
  return (text ? JSON.parse(text) : undefined) as T;
}

export const webhooks = {
  list: (f?: Fetcher) => webhookRequest<WebhookSub[]>("GET", "", undefined, f),
  create: (callbackUrl: string, verificationToken: string, eventType: string, dataType: string, f?: Fetcher) =>
    webhookRequest<WebhookSub>("POST", "", { callback_url: callbackUrl, verification_token: verificationToken, event_type: eventType, data_type: dataType }, f),
  renew: (id: string, f?: Fetcher) => webhookRequest<WebhookSub>("PUT", `/renew/${id}`, undefined, f),
  remove: (id: string, f?: Fetcher) => webhookRequest<void>("DELETE", `/${id}`, undefined, f),
};
