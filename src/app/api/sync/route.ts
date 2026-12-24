import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { backfillStep, getStatus, syncRecent } from "@/lib/sync";

export const maxDuration = 60;

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json(await getStatus(await getDb(), user.id));
}

/** POST { mode: "recent" | "backfill", force?: boolean }. The client calls "backfill" in a loop until it reports done. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = await getDb();
  if (user.isDemo) return NextResponse.json(await getStatus(db, user.id));
  const body = (await req.json().catch(() => ({}))) as { mode?: string; force?: boolean };
  const status = body.mode === "backfill" ? await backfillStep(db, user.id, { budgetMs: 35_000 }) : await syncRecent(db, user.id, { force: Boolean(body.force) });
  return NextResponse.json(status);
}
