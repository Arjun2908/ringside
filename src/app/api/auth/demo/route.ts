import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { demoEmail, ensureDemo } from "@/lib/demo/seed";
import { baseUrl, env } from "@/lib/env";
import { createSession } from "@/lib/session";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!env.demoEnabled) return new NextResponse("Not found", { status: 404 });
  const db = await getDb();
  let id = await ensureDemo(db);
  if (new URL(req.url).searchParams.get("as") === "b") {
    const [b] = await db.select({ id: users.id }).from(users).where(eq(users.email, demoEmail("b")));
    if (b) id = b.id;
  }
  await createSession(id);
  return NextResponse.redirect(`${baseUrl(req)}/`, 303);
}
