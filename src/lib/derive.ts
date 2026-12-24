import { addDays, dayRange, minutesFromDay, parseLocal, type Day } from "./dates";
import type { DailyMetrics } from "./metrics";
import { RESILIENCE_LEVELS } from "./metrics";
import type {
  BatteryRow,
  CardioAgeDoc,
  DailyActivityDoc,
  DailyReadinessDoc,
  DailyResilienceDoc,
  DailySleepDoc,
  DailySpo2Doc,
  DailyStressDoc,
  DocType,
  EnhancedTagDoc,
  HeartRateRow,
  RestModeDoc,
  SessionDoc,
  SleepDoc,
  Vo2Doc,
  WorkoutDoc,
} from "./oura/types";
import { HR_SOURCES } from "./oura/types";

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const mins = (sec: unknown): number | undefined => {
  const n = num(sec);
  return n == null ? undefined : Math.round((n / 60) * 10) / 10;
};
const clean = (o: Record<string, number | null> | undefined): Record<string, number> | undefined => {
  if (!o) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(o)) if (typeof v === "number") out[k] = v;
  return Object.keys(out).length ? out : undefined;
};

/** Which calendar day(s) a raw document belongs to. */
export function docDays(type: DocType, doc: Record<string, unknown>): Day[] {
  if (type === "enhanced_tag" || type === "rest_mode_period") {
    const start = doc.start_day as string | undefined;
    if (!start) return [];
    const end = (doc.end_day as string | null | undefined) ?? start;
    // Cap long ranges so one open-ended rest mode cannot rewrite years of rows.
    return dayRange(start, end < start ? start : end).slice(0, 60);
  }
  const day = doc.day as string | undefined;
  return day ? [day] : [];
}

/** The night's main sleep: the longest "long_sleep" period, falling back to the longest of anything. */
export function mainSleep(sleeps: SleepDoc[]): SleepDoc | undefined {
  const live = sleeps.filter((s) => s.type !== "deleted");
  const pool = live.filter((s) => s.type === "long_sleep");
  const from = pool.length ? pool : live;
  return from.slice().sort((a, b) => (b.total_sleep_duration ?? 0) - (a.total_sleep_duration ?? 0))[0];
}

/** Position (0–1) of the lowest value in a sample series, after light smoothing. */
function argminFraction(items: (number | null)[] | undefined): number | undefined {
  if (!items || items.length < 6) return undefined;
  let best = Infinity;
  let at = -1;
  for (let i = 1; i < items.length - 1; i++) {
    const a = items[i - 1], b = items[i], c = items[i + 1];
    if (a == null || b == null || c == null) continue;
    const v = (a + b + c) / 3;
    if (v < best) {
      best = v;
      at = i;
    }
  }
  return at < 0 ? undefined : Math.round((at / (items.length - 1)) * 100) / 100;
}

export type DayDocs = Partial<{
  daily_sleep: DailySleepDoc[];
  sleep: SleepDoc[];
  daily_readiness: DailyReadinessDoc[];
  daily_activity: DailyActivityDoc[];
  daily_stress: DailyStressDoc[];
  daily_resilience: DailyResilienceDoc[];
  daily_spo2: DailySpo2Doc[];
  daily_cardiovascular_age: CardioAgeDoc[];
  vo2_max: Vo2Doc[];
  workout: WorkoutDoc[];
  session: SessionDoc[];
  enhanced_tag: EnhancedTagDoc[];
  rest_mode_period: RestModeDoc[];
}>;

export function buildDaily(day: Day, docs: DayDocs, heartHourly?: (number | null)[] | null, heartAwakeAvg?: number | null): DailyMetrics | null {
  const m: DailyMetrics = {};

  const ds = docs.daily_sleep?.[0];
  if (ds) {
    m.sleepScore = num(ds.score);
    m.sc = clean(ds.contributors);
  }

  const sleeps = docs.sleep ?? [];
  const main = mainSleep(sleeps);
  if (main) {
    m.totalSleep = mins(main.total_sleep_duration);
    m.timeInBed = mins(main.time_in_bed);
    m.deep = mins(main.deep_sleep_duration);
    m.rem = mins(main.rem_sleep_duration);
    m.light = mins(main.light_sleep_duration);
    m.awake = mins(main.awake_time);
    m.efficiency = num(main.efficiency);
    m.latency = mins(main.latency);
    m.restless = num(main.restless_periods);
    m.sleepHr = num(main.average_heart_rate);
    m.lowHr = num(main.lowest_heart_rate);
    m.hrv = num(main.average_hrv);
    m.breath = num(main.average_breath);
    m.lowHrAt = argminFraction(main.heart_rate?.items);
    const s = minutesFromDay(main.bedtime_start, day);
    const e = minutesFromDay(main.bedtime_end, day);
    if (s != null && e != null && e > s) {
      m.bedStart = Math.round(s);
      m.bedEnd = Math.round(e);
      m.midpoint = Math.round((s + e) / 2);
    }
    const p = parseLocal(main.bedtime_end);
    if (p) m.tz = p.offsetMin;
    const naps = sleeps.filter((x) => x.id !== main.id && x.type !== "deleted").reduce((a, x) => a + (x.total_sleep_duration ?? 0), 0);
    if (naps > 0) m.napMin = mins(naps);
  }

  const dr = docs.daily_readiness?.[0];
  if (dr) {
    m.readiness = num(dr.score);
    m.tempDev = num(dr.temperature_deviation);
    m.tempTrend = num(dr.temperature_trend_deviation);
    m.rc = clean(dr.contributors);
  }

  const da = docs.daily_activity?.[0];
  if (da) {
    m.activityScore = num(da.score);
    m.steps = num(da.steps);
    m.activeCal = num(da.active_calories);
    m.totalCal = num(da.total_calories);
    const eq = num(da.equivalent_walking_distance);
    if (eq != null) m.walkEqKm = Math.round(eq / 10) / 100;
    m.highMin = mins(da.high_activity_time);
    m.medMin = mins(da.medium_activity_time);
    m.lowMin = mins(da.low_activity_time);
    m.sedentaryMin = mins(da.sedentary_time);
    m.nonWearMin = mins(da.non_wear_time);
    m.inactivityAlerts = num(da.inactivity_alerts);
    m.ac = clean(da.contributors);
    if (m.tz == null) {
      const p = parseLocal(da.timestamp);
      if (p) m.tz = p.offsetMin;
    }
  }

  const st = docs.daily_stress?.[0];
  if (st) {
    m.stressMin = mins(st.stress_high);
    m.recoveryMin = mins(st.recovery_high);
    if (st.day_summary) m.stressDay = st.day_summary;
  }

  const rs = docs.daily_resilience?.[0];
  if (rs) {
    const i = RESILIENCE_LEVELS.indexOf(rs.level as (typeof RESILIENCE_LEVELS)[number]);
    if (i >= 0) m.resilience = i + 1;
    m.resc = clean(rs.contributors);
  }

  const sp = docs.daily_spo2?.[0];
  if (sp) {
    m.spo2 = num(sp.spo2_percentage?.average);
    m.bdi = num(sp.breathing_disturbance_index);
  }
  m.vo2 = num(docs.vo2_max?.[0]?.vo2_max);
  m.vascAge = num(docs.daily_cardiovascular_age?.[0]?.vascular_age);
  m.pwv = num(docs.daily_cardiovascular_age?.[0]?.pulse_wave_velocity);
  const moments = (docs.session ?? []).reduce((a, x) => a + Math.max(0, (Date.parse(x.end_datetime) - Date.parse(x.start_datetime)) / 60000), 0);
  if (moments > 0) m.momentMin = Math.round(moments);

  const workouts = docs.workout ?? [];
  if (workouts.length) {
    m.workoutCount = workouts.length;
    m.workoutMin = Math.round(
      workouts.reduce((a, w) => a + Math.max(0, (Date.parse(w.end_datetime) - Date.parse(w.start_datetime)) / 60000), 0),
    );
  }

  const tags = new Set<string>();
  for (const t of docs.enhanced_tag ?? []) {
    const name = (t.custom_name || t.tag_type_code || "").replace(/^tag_generic_/, "").replace(/_/g, " ").trim();
    if (name) tags.add(name);
  }
  if (tags.size) m.tags = [...tags].sort();
  if (docs.rest_mode_period?.length) m.restMode = true;

  if (heartAwakeAvg != null) m.dayHr = Math.round(heartAwakeAvg * 10) / 10;
  else if (heartHourly) {
    const v = heartHourly.slice(9, 21).filter((x): x is number => x != null);
    if (v.length >= 4) m.dayHr = Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10;
  }

  // Drop undefined keys so stored JSON stays small.
  for (const k of Object.keys(m) as (keyof DailyMetrics)[]) if (m[k] === undefined) delete m[k];
  return Object.keys(m).length ? m : null;
}

export type HeartDay = { day: Day; samples: [number, number, number][]; hourly: (number | null)[]; awakeAvg: number | null };

/**
 * Bucket raw heart-rate rows into 5-minute local-time bins per calendar day.
 * `offsetFor(day)` gives minutes ahead of UTC for that day (travel changes it).
 */
export function bucketHeartRate(rows: HeartRateRow[], offsetFor: (utcDay: Day) => number): HeartDay[] {
  const byDay = new Map<Day, Map<number, { sum: number; n: number; src: number[] }>>();
  for (const r of rows) {
    const t = Date.parse(r.timestamp);
    if (!Number.isFinite(t) || !(r.bpm > 20 && r.bpm < 240)) continue;
    const utcDay = new Date(t).toISOString().slice(0, 10);
    const local = new Date(t + offsetFor(utcDay) * 60000);
    const day = local.toISOString().slice(0, 10);
    const bin = Math.floor((local.getUTCHours() * 60 + local.getUTCMinutes()) / 5) * 5;
    let d = byDay.get(day);
    if (!d) byDay.set(day, (d = new Map()));
    let b = d.get(bin);
    if (!b) d.set(bin, (b = { sum: 0, n: 0, src: [0, 0, 0, 0, 0, 0] }));
    b.sum += r.bpm;
    b.n += 1;
    const si = HR_SOURCES.indexOf(r.source);
    if (si >= 0) b.src[si] += 1;
  }
  const out: HeartDay[] = [];
  for (const [day, bins] of byDay) {
    const samples: [number, number, number][] = [...bins.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([min, b]) => [min, Math.round(b.sum / b.n), b.src.indexOf(Math.max(...b.src))]);
    const hourly: (number | null)[] = Array.from({ length: 24 }, (_, h) => {
      const v = samples.filter((s) => Math.floor(s[0] / 60) === h);
      return v.length ? Math.round(v.reduce((a, s) => a + s[1], 0) / v.length) : null;
    });
    const awake = samples.filter((s) => s[2] === 0 || s[2] === 2);
    out.push({ day, samples, hourly, awakeAvg: awake.length >= 12 ? awake.reduce((a, s) => a + s[1], 0) / awake.length : null });
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : 1));
}

export { addDays };

/** Bucket battery readings into 15-minute local-time bins per calendar day: [minute, level, onCharger]. */
export function bucketBattery(rows: BatteryRow[], offsetFor: (utcDay: Day) => number): { day: Day; samples: [number, number, number][] }[] {
  const byDay = new Map<Day, Map<number, [number, number]>>();
  for (const r of rows) {
    const t = Date.parse(r.timestamp);
    if (!Number.isFinite(t) || !(r.level >= 0 && r.level <= 100)) continue;
    const local = new Date(t + offsetFor(new Date(t).toISOString().slice(0, 10)) * 60000);
    const day = local.toISOString().slice(0, 10);
    const bin = Math.floor((local.getUTCHours() * 60 + local.getUTCMinutes()) / 15) * 15;
    let d = byDay.get(day);
    if (!d) byDay.set(day, (d = new Map()));
    d.set(bin, [Math.round(r.level), r.charging || r.in_charger ? 1 : 0]); // last reading in the bin wins
  }
  return [...byDay.entries()]
    .map(([day, bins]) => ({ day, samples: [...bins.entries()].sort((a, b) => a[0] - b[0]).map(([m, [l, c]]) => [m, l, c] as [number, number, number]) }))
    .sort((a, b) => (a.day < b.day ? -1 : 1));
}

/** Per-minute METs → 288 five-minute means, the shape the rest of the day's data already uses. */
export function met5(items: (number | null)[] | undefined, intervalSec = 60): (number | null)[] | undefined {
  if (!items?.length) return undefined;
  const per = Math.max(1, Math.round(300 / intervalSec));
  const out: (number | null)[] = [];
  for (let i = 0; i < items.length; i += per) {
    const v = items.slice(i, i + per).filter((x): x is number => x != null);
    out.push(v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null);
  }
  return out;
}
