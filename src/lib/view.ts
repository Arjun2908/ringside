import { cache } from "react";
import { getDb } from "./db";
import { addDays, todayFor, toDay, type Day } from "./dates";
import { estimateSleepNeed, makeSeries, type Series } from "./analytics";
import type { Units } from "./metrics";
import type { User } from "./session";
import { loadDaily, type DayRow } from "./store";

export type View = {
  series: Series;
  /** Most recent day with any data. */
  latest: Day | null;
  /** The user's calendar "today", from the time zone of their last sync. */
  today: Day;
  units: Units;
  need: { minutes: number; basis: "data" | "default" | "set"; nights: number };
  stepGoal: number;
  tz: number;
};

/** Everything a page needs about one person, loaded once per request. */
export const loadView = cache(async (user: User): Promise<View> => {
  const db = await getDb();
  const rows = await loadDaily(db, user.id);
  let tz = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i].tz != null) {
      tz = rows[i].tz!;
      break;
    }
  }
  const today = todayFor(tz);
  const latest = rows.length ? rows[rows.length - 1].day : null;
  // Run the series through to whichever is later so "today" exists even before it has data.
  const series = makeSeries(rows, rows[0]?.day, latest && latest > today ? latest : rows.length ? today : undefined);
  const est = estimateSleepNeed(series);
  const set = user.settings?.sleepTargetMin;
  return {
    series,
    latest,
    today,
    units: user.settings?.units ?? "us",
    need: set ? { minutes: set, basis: "set", nights: est.nights } : est,
    stepGoal: user.settings?.stepGoal ?? 8000,
    tz,
  };
});

export const RANGES = [
  { id: "14", label: "2 weeks", days: 14 },
  { id: "30", label: "30 days", days: 30 },
  { id: "90", label: "90 days", days: 90 },
  { id: "180", label: "6 months", days: 180 },
  { id: "365", label: "1 year", days: 365 },
  { id: "all", label: "All", days: 0 },
] as const;

export type RangeId = (typeof RANGES)[number]["id"];

export function parseRange(v: string | string[] | undefined, fallback: RangeId = "30"): (typeof RANGES)[number] {
  const id = Array.isArray(v) ? v[0] : v;
  return RANGES.find((r) => r.id === id) ?? RANGES.find((r) => r.id === fallback)!;
}

/** Index window [from, to] into the series for a range ending at the latest day. */
export function windowFor(view: View, range: (typeof RANGES)[number]): { from: number; to: number; days: Day[] } {
  const to = view.series.days.length - 1;
  const from = range.days ? Math.max(0, to - range.days + 1) : 0;
  return { from, to, days: view.series.days.slice(from, to + 1) };
}

export const sliceCol = <T,>(col: T[], w: { from: number; to: number }): T[] => col.slice(w.from, w.to + 1);

/** A standalone series covering just the window, for analyses that should only see that period. */
export function windowSeries(view: View, w: { from: number; to: number }): Series {
  const s = view.series;
  return makeSeries(s.rows.slice(w.from, w.to + 1).filter((r): r is DayRow => r != null), s.days[w.from], s.days[w.to]);
}

export { addDays, toDay };

// --- single-day detail --------------------------------------------------------

import { mainSleep } from "./derive";
import { minutesFromDay } from "./dates";
import type { DailyActivityDoc, SleepDoc, WorkoutDoc } from "./oura/types";
import { loadDocs, loadHeart } from "./store";

export type NightDetail = { startMin: number; phases: string; hr: (number | null)[]; hrv: (number | null)[] } | null;

export async function loadNight(userId: string, day: Day): Promise<NightDetail> {
  const db = await getDb();
  const main = mainSleep(await loadDocs<SleepDoc>(db, userId, "sleep", day, day));
  const start = main ? minutesFromDay(main.bedtime_start, day) : null;
  if (!main || start == null || !main.sleep_phase_5_min) return null;
  return { startMin: Math.round(start), phases: main.sleep_phase_5_min, hr: main.heart_rate?.items ?? [], hrv: main.hrv?.items ?? [] };
}

export async function loadDayDetail(userId: string, day: Day) {
  const db = await getDb();
  const [night, act, heart, workouts] = await Promise.all([
    loadNight(userId, day),
    loadDocs<DailyActivityDoc>(db, userId, "daily_activity", day, day),
    loadHeart(db, userId, day, day),
    loadDocs<WorkoutDoc>(db, userId, "workout", day, day),
  ]);
  return { night, activity: act[0]?.class_5_min ?? null, heart: heart[0]?.samples ?? null, workouts };
}

// --- partner data, filtered by what they chose to share ------------------------

import type { SharingKey } from "./db/schema";
import { METRIC, type MetricKey } from "./metrics";

const GROUP_SHARE: Record<string, SharingKey> = { Sleep: "sleep", Recovery: "recovery", Stress: "stress", Activity: "activity", Heart: "heart" };
export const shareKeyFor = (key: MetricKey): SharingKey => GROUP_SHARE[METRIC[key].group];

/**
 * A partner's days with every metric they have not shared removed. The filter runs here,
 * on the server, before anything reaches a page, so unshared values never leave the database layer.
 * Tags and contributor breakdowns are never shared.
 */
export async function loadSharedRows(owner: User, shared: Record<SharingKey, boolean>): Promise<DayRow[]> {
  const rows = await loadDaily(await getDb(), owner.id);
  return rows.map((r) => {
    const out: DayRow = { day: r.day };
    for (const k of Object.keys(METRIC) as MetricKey[]) {
      if (r[k] != null && shared[shareKeyFor(k)]) (out as Record<string, unknown>)[k] = r[k];
    }
    return out;
  });
}
