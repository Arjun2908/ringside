import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { bearer, createDeviceToken, revokeDeviceToken } from "@/lib/device";
import { baseUrl } from "@/lib/env";
import { currentUser } from "@/lib/session";

/**
 * POST: the signed-in app asks for a read-only key its widgets can use.
 * Called from inside the phone app's web view, so it rides on the session cookie.
 * The custom header and origin check stop another site from minting a key through
 * a logged-in browser (a plain cross-site form cannot set either).
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const origin = req.headers.get("origin");
  if (req.headers.get("x-ringside-app") !== "1" || (origin && origin !== baseUrl(req))) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { name?: string };
  const token = await createDeviceToken(await getDb(), user.id, typeof body.name === "string" ? body.name : "");
  return NextResponse.json({ token }, { headers: { "Cache-Control": "no-store" } });
}

/** DELETE with the key itself: the phone app gives its key back when you sign out. */
export async function DELETE(req: Request) {
  const ok = await revokeDeviceToken(await getDb(), bearer(req));
  return NextResponse.json({ revoked: ok }, { status: ok ? 200 : 404 });
}
