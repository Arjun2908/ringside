import { eq } from "drizzle-orm";
import type { DB } from "../db";
import { oauthTokens } from "../db/schema";
import { seal, unseal } from "../crypto";
import { OuraAuthError, refreshTokens, type Fetcher, type TokenResponse } from "./client";

const REFRESH_MARGIN_MS = 10 * 60 * 1000;

export async function saveTokens(db: Pick<DB, "insert">, userId: string, t: TokenResponse): Promise<void> {
  const values = {
    userId,
    accessEnc: seal(t.access_token),
    refreshEnc: t.refresh_token ? seal(t.refresh_token) : null,
    expiresAt: new Date(Date.now() + (t.expires_in ?? 86400) * 1000),
    scope: t.scope ?? "",
    updatedAt: new Date(),
  };
  await db.insert(oauthTokens).values(values).onConflictDoUpdate({ target: oauthTokens.userId, set: values });
}

/**
 * A usable access token for this person, refreshing it first if it is about to expire.
 * Oura's refresh tokens are single-use, so the refresh happens under a row lock:
 * two requests racing each other would otherwise burn the token and sign the person out.
 */
export async function getAccessToken(db: DB, userId: string, f?: Fetcher): Promise<string> {
  const [row] = await db.select().from(oauthTokens).where(eq(oauthTokens.userId, userId));
  if (!row) throw new OuraAuthError(401, "Not connected to Oura");
  if (row.expiresAt.getTime() - Date.now() > REFRESH_MARGIN_MS) return unseal(row.accessEnc);

  return db.transaction(async (tx) => {
    const [locked] = await tx.select().from(oauthTokens).where(eq(oauthTokens.userId, userId)).for("update");
    if (!locked) throw new OuraAuthError(401, "Not connected to Oura");
    if (locked.expiresAt.getTime() - Date.now() > REFRESH_MARGIN_MS) return unseal(locked.accessEnc); // someone else refreshed
    if (!locked.refreshEnc) throw new OuraAuthError(401, "Oura session expired");
    let fresh: TokenResponse;
    try {
      fresh = await refreshTokens(unseal(locked.refreshEnc), f);
    } catch (e) {
      throw new OuraAuthError(401, `Could not refresh the Oura session: ${(e as Error).message}`);
    }
    // Keep the old refresh token only if Oura did not rotate it.
    await saveTokens(tx as unknown as DB, userId, { ...fresh, refresh_token: fresh.refresh_token ?? unseal(locked.refreshEnc) });
    return fresh.access_token;
  });
}
