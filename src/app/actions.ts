"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { batteryDays, daily, deviceTokens, documents, experiments, heartDays, oauthTokens, syncState, users, type SharingKey, type UserSettings } from "@/lib/db/schema";
import { ensureInvite, joinHousehold, leaveHousehold, SHARING } from "@/lib/household";
import { clearSession, requireUser } from "@/lib/session";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function patchSettings(patch: (s: UserSettings) => UserSettings) {
  const user = await requireUser();
  const db = await getDb();
  await db.update(users).set({ settings: patch(user.settings ?? {}) }).where(eq(users.id, user.id));
  revalidatePath("/", "layout");
}

export async function saveProfile(form: FormData) {
  const user = await requireUser();
  const name = String(form.get("name") ?? "").trim().slice(0, 40);
  const units = form.get("units") === "metric" ? "metric" : "us";
  const sleepH = Number(form.get("sleepHours"));
  const steps = Number(form.get("stepGoal"));
  const db = await getDb();
  await db
    .update(users)
    .set({
      name: name || user.name,
      settings: {
        ...(user.settings ?? {}),
        units,
        sleepTargetMin: form.get("sleepAuto") === "on" || !Number.isFinite(sleepH) || sleepH < 5 || sleepH > 11 ? undefined : Math.round(sleepH * 60),
        stepGoal: Number.isFinite(steps) && steps >= 1000 && steps <= 50000 ? Math.round(steps) : undefined,
      },
    })
    .where(eq(users.id, user.id));
  revalidatePath("/", "layout");
}

/** Sharing is opt-in per category, and only the owner of the data can change it. */
export async function saveSharing(form: FormData) {
  const sharing = Object.fromEntries(SHARING.map((s) => [s.key, form.get(s.key) === "on"])) as Record<SharingKey, boolean>;
  await patchSettings((s) => ({ ...s, sharing }));
}

export async function createInvite() {
  const user = await requireUser();
  await ensureInvite(await getDb(), user);
  revalidatePath("/together");
}

export async function acceptInvite(form: FormData) {
  const user = await requireUser();
  const result = await joinHousehold(await getDb(), user, String(form.get("code") ?? ""));
  revalidatePath("/", "layout");
  redirect(result === "joined" ? "/together" : `/together?invite=${result}`);
}

export async function leaveTogether() {
  const user = await requireUser();
  await leaveHousehold(await getDb(), user);
  revalidatePath("/", "layout");
}

export async function addExperiment(form: FormData) {
  const user = await requireUser();
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  const startDay = String(form.get("startDay") ?? "");
  const endDay = String(form.get("endDay") ?? "");
  if (!name || !DAY.test(startDay)) return;
  await (await getDb()).insert(experiments).values({ userId: user.id, name, startDay, endDay: DAY.test(endDay) && endDay >= startDay ? endDay : null, note: String(form.get("note") ?? "").trim().slice(0, 300) });
  revalidatePath("/experiments");
}

export async function removeExperiment(form: FormData) {
  const user = await requireUser();
  await (await getDb()).delete(experiments).where(and(eq(experiments.id, String(form.get("id"))), eq(experiments.userId, user.id)));
  revalidatePath("/experiments");
}

/** Disconnect from Oura and erase everything stored about this person here. */
export async function deleteEverything(form: FormData) {
  const user = await requireUser();
  if (user.isDemo) redirect("/settings");
  if (String(form.get("confirm") ?? "").trim().toLowerCase() !== "delete") redirect("/settings?delete=unconfirmed");
  const db = await getDb();
  for (const t of [documents, daily, heartDays, batteryDays, experiments, syncState, oauthTokens, deviceTokens]) await db.delete(t).where(eq(t.userId, user.id));
  await db.delete(users).where(eq(users.id, user.id));
  await clearSession();
  redirect("/signin?deleted=1");
}

export async function setTheme(form: FormData) {
  const t = String(form.get("theme"));
  (await cookies()).set("rs_theme", t === "light" || t === "auto" ? t : "dark", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}
