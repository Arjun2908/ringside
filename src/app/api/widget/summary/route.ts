import { after, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { bearer, userForDeviceToken } from "@/lib/device";
import { buildSummary } from "@/lib/summary";
import { syncRecent } from "@/lib/sync";

export const maxDuration = 60;

/** The latest day in a nutshell, for Home Screen and Lock Screen widgets. Key in the Authorization header. */
export async function GET(req: Request) {
  const db = await getDb();
  const user = await userForDeviceToken(db, bearer(req));
  if (!user) return NextResponse.json({ error: "Unknown or revoked key" }, { status: 401 });
  const summary = await buildSummary(user);
  // Answer from what is stored, then top up from Oura so the next refresh is current.
  if (!user.isDemo) after(() => syncRecent(db, user.id).catch(() => undefined));
  return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
}
