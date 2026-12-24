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
  { id: "14", label: "2 weeks", short: "2W", days: 14 },
  { id: "30", label: "30 days", short: "1M", days: 30 },
  { id: "90", label: "90 days", short: "3M", days: 90 },
  { id: "180", label: "6 months", short: "6M", days: 180 },
  { id: "365", label: "1 year", short: "1Y", days: 365 },
  { id: "all", label: "All", short: "All", days: 0 },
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
import { fmtDuration } from "./dates";
import type { DailyActivityDoc, EnhancedTagDoc, RestModeDoc, SessionDoc, SleepDoc, SleepTimeDoc, WorkoutDoc } from "./oura/types";
import { loadBattery, loadDocs, loadHeart } from "./store";

export type NightDetail = { startMin: number; phases: string; hr: (number | null)[]; hrv: (number | null)[]; movement?: number[] } | null;

export async function loadNight(userId: string, day: Day): Promise<NightDetail> {
  const db = await getDb();
  const main = mainSleep(await loadDocs<SleepDoc>(db, userId, "sleep", day, day));
  const start = main ? minutesFromDay(main.bedtime_start, day) : null;
  if (!main || start == null || !main.sleep_phase_5_min) return null;
  return { startMin: Math.round(start), phases: main.sleep_phase_5_min, hr: main.heart_rate?.items ?? [], hrv: main.hrv?.items ?? [], movement: restlessness(main.movement_30_sec) };
}

export type DayEvent = { min: number; kind: "sleep" | "wake" | "nap" | "workout" | "moment" | "tag" | "rest"; title: string; detail?: string };

const pretty = (s: string) => s.replace(/^tag_generic_/, "").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** Everything that happened on one day, for the dial, the timeline and the detail cards. */
export async function loadDayDetail(userId: string, day: Day) {
  const db = await getDb();
  const [sleeps, act, heart, workouts, sessions, tags, rest, sleepTime] = await Promise.all([
    loadDocs<SleepDoc>(db, userId, "sleep", day, day),
    loadDocs<DailyActivityDoc>(db, userId, "daily_activity", day, day),
    loadHeart(db, userId, day, day),
    loadDocs<WorkoutDoc>(db, userId, "workout", day, day),
    loadDocs<SessionDoc>(db, userId, "session", day, day),
    loadDocs<EnhancedTagDoc>(db, userId, "enhanced_tag", day, day),
    loadDocs<RestModeDoc>(db, userId, "rest_mode_period", addDays(day, -30), day),
    loadDocs<SleepTimeDoc>(db, userId, "sleep_time", day, day),
  ]);
  const main = mainSleep(sleeps);
  const start = main ? minutesFromDay(main.bedtime_start, day) : null;
  const night: NightDetail = main && start != null && main.sleep_phase_5_min ? { startMin: Math.round(start), phases: main.sleep_phase_5_min, hr: main.heart_rate?.items ?? [], hrv: main.hrv?.items ?? [], movement: restlessness(main.movement_30_sec) } : null;
  const samples = heart[0]?.samples ?? null;
  const hrBetween = (a: number, b: number) => {
    const v = samples?.filter((x) => x[0] >= a && x[0] <= b).map((x) => x[1]) ?? [];
    return v.length ? { avg: Math.round(v.reduce((p, c) => p + c, 0) / v.length), max: Math.max(...v) } : null;
  };
  const at = (ts: string) => Math.round(minutesFromDay(ts, day) ?? 0);
  const dur = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));

  const events: DayEvent[] = [];
  if (main && start != null) {
    const end = at(main.bedtime_end);
    events.push({ min: Math.round(start), kind: "sleep", title: "Went to bed", detail: main.latency != null ? `Asleep in ${fmtDuration(main.latency / 60)}` : undefined });
    events.push({ min: end, kind: "wake", title: "Got up", detail: `${fmtDuration((main.total_sleep_duration ?? 0) / 60)} asleep${main.efficiency != null ? `, ${main.efficiency}% efficiency` : ""}` });
  }
  for (const n of sleeps) if (main && n.id !== main.id && n.type !== "deleted") events.push({ min: at(n.bedtime_start), kind: "nap", title: n.type === "rest" ? "Rest" : "Nap", detail: fmtDuration((n.total_sleep_duration ?? 0) / 60) });
  for (const w of workouts) {
    const a = at(w.start_datetime), len = dur(w.start_datetime, w.end_datetime);
    const hr = hrBetween(a, a + len);
    events.push({ min: a, kind: "workout", title: pretty(w.label || w.activity), detail: [fmtDuration(len), w.calories != null ? `${Math.round(w.calories)} kcal` : null, hr ? `avg ${hr.avg}, peak ${hr.max} bpm` : null, w.intensity].filter(Boolean).join(", ") });
  }
  for (const x of sessions) {
    const hr = x.heart_rate?.items.filter((v): v is number => v != null) ?? [];
    const drop = hr.length >= 4 ? Math.round(hr[0] - hr[hr.length - 1]) : null;
    events.push({ min: at(x.start_datetime), kind: "moment", title: pretty(x.type), detail: [fmtDuration(dur(x.start_datetime, x.end_datetime)), drop != null && drop > 0 ? `heart rate eased ${drop} bpm` : null, x.mood ? `felt ${x.mood}` : null].filter(Boolean).join(", ") });
  }
  for (const t of tags) events.push({ min: at(t.start_time), kind: "tag", title: pretty(t.custom_name || t.tag_type_code || "Tag"), detail: t.comment ?? undefined });
  if (rest.some((r) => r.start_day <= day && (r.end_day ?? r.start_day) >= day)) events.push({ min: 0, kind: "rest", title: "Rest mode", detail: "Activity goals paused" });
  events.sort((x, y) => x.min - y.min);

  return { night, activity: act[0]?.class_5_min ?? null, activityDoc: act[0] ?? null, heart: samples, workouts, sessions, events, sleepTime: sleepTime[0] ?? null };
}

/** 30-second movement codes (1 still … 4 active) → a 0–1 restlessness value per 5 minutes. */
function restlessness(codes?: string | null): number[] {
  if (!codes) return [];
  const out: number[] = [];
  for (let i = 0; i < codes.length; i += 10) {
    const part = codes.slice(i, i + 10);
    let sum = 0;
    for (const ch of part) sum += Math.max(0, Number(ch) - 1);
    out.push(Math.round((sum / (part.length * 3)) * 100) / 100);
  }
  return out;
}

/** The latest battery reading and a few days of history. */
export async function loadBatteryStatus(userId: string, today: Day) {
  const db = await getDb();
  const days = await loadBattery(db, userId, addDays(today, -60), addDays(today, 1));
  const last = days[days.length - 1];
  const s = last?.samples[last.samples.length - 1];
  return { days, level: s ? s[1] : null, charging: s ? s[2] === 1 : false };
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

/** A partner's workouts, only if they share activity. */
export async function loadSharedWorkouts(owner: User, shared: Record<SharingKey, boolean>, from: Day, to: Day): Promise<WorkoutDoc[]> {
  if (!shared.activity) return [];
  return loadDocs<WorkoutDoc>(await getDb(), owner.id, "workout", from, to);
}
