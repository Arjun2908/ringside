import { fmtClock, fmtDuration } from "./dates";

/** Everything we know about one person's day, flattened from the raw API documents. Durations are minutes. */
export type DailyMetrics = {
  // sleep (main sleep period ending on this day)
  sleepScore?: number;
  totalSleep?: number;
  timeInBed?: number;
  deep?: number;
  rem?: number;
  light?: number;
  awake?: number;
  efficiency?: number;
  latency?: number;
  restless?: number;
  /** Minutes from this day's local midnight; negative means the evening before. */
  bedStart?: number;
  bedEnd?: number;
  midpoint?: number;
  napMin?: number;
  sleepHr?: number;
  lowHr?: number;
  /** Where in the night the lowest heart rate fell, 0 = start, 1 = end. Earlier usually means better recovery. */
  lowHrAt?: number;
  hrv?: number;
  breath?: number;
  // readiness
  readiness?: number;
  tempDev?: number;
  tempTrend?: number;
  // activity
  activityScore?: number;
  steps?: number;
  activeCal?: number;
  totalCal?: number;
  walkEqKm?: number;
  highMin?: number;
  medMin?: number;
  lowMin?: number;
  sedentaryMin?: number;
  nonWearMin?: number;
  inactivityAlerts?: number;
  workoutMin?: number;
  workoutCount?: number;
  // stress and resilience
  stressMin?: number;
  recoveryMin?: number;
  stressDay?: "restored" | "normal" | "stressful";
  resilience?: number; // 1 limited … 5 exceptional
  // heart and lungs
  dayHr?: number;
  spo2?: number;
  bdi?: number;
  vo2?: number;
  vascAge?: number;
  /** Pulse wave velocity, m/s: how fast the pulse travels along the arteries. */
  pwv?: number;
  /** Guided or unguided moments (meditation, breathing, rest), minutes. */
  momentMin?: number;
  // contributors as returned (1–100)
  sc?: Record<string, number>;
  rc?: Record<string, number>;
  ac?: Record<string, number>;
  resc?: Record<string, number>;
  // context
  tags?: string[];
  restMode?: boolean;
  tz?: number;
};

export type MetricKey = Exclude<keyof DailyMetrics, "stressDay" | "sc" | "rc" | "ac" | "resc" | "tags" | "restMode" | "tz">;

export type Unit = "mps" | "score" | "min" | "bpm" | "ms" | "steps" | "kcal" | "pct" | "degC" | "clock" | "count" | "brpm" | "km" | "ml" | "years" | "level" | "frac";
export type Group = "Sleep" | "Recovery" | "Stress" | "Activity" | "Heart";

export type MetricDef = {
  key: MetricKey;
  label: string;
  unit: Unit;
  group: Group;
  /** Which direction usually reads as "good". "none" = no inherent direction. */
  better: "up" | "down" | "none";
  /** Whether adding the days up makes sense (steps) or not (a score). */
  additive?: boolean;
};

export const METRICS: MetricDef[] = [
  { key: "sleepScore", label: "Sleep score", unit: "score", group: "Sleep", better: "up" },
  { key: "totalSleep", label: "Total sleep", unit: "min", group: "Sleep", better: "up" },
  { key: "timeInBed", label: "Time in bed", unit: "min", group: "Sleep", better: "none" },
  { key: "deep", label: "Deep sleep", unit: "min", group: "Sleep", better: "up" },
  { key: "rem", label: "REM sleep", unit: "min", group: "Sleep", better: "up" },
  { key: "light", label: "Light sleep", unit: "min", group: "Sleep", better: "none" },
  { key: "awake", label: "Awake in bed", unit: "min", group: "Sleep", better: "down" },
  { key: "efficiency", label: "Sleep efficiency", unit: "pct", group: "Sleep", better: "up" },
  { key: "latency", label: "Time to fall asleep", unit: "min", group: "Sleep", better: "down" },
  { key: "restless", label: "Restless periods", unit: "count", group: "Sleep", better: "down" },
  { key: "bedStart", label: "Bedtime", unit: "clock", group: "Sleep", better: "none" },
  { key: "bedEnd", label: "Wake time", unit: "clock", group: "Sleep", better: "none" },
  { key: "midpoint", label: "Sleep midpoint", unit: "clock", group: "Sleep", better: "none" },
  { key: "napMin", label: "Naps", unit: "min", group: "Sleep", better: "none" },
  { key: "readiness", label: "Readiness score", unit: "score", group: "Recovery", better: "up" },
  { key: "hrv", label: "Overnight HRV", unit: "ms", group: "Recovery", better: "up" },
  { key: "lowHr", label: "Lowest overnight HR", unit: "bpm", group: "Recovery", better: "down" },
  { key: "sleepHr", label: "Average overnight HR", unit: "bpm", group: "Recovery", better: "down" },
  { key: "lowHrAt", label: "Timing of lowest HR", unit: "frac", group: "Recovery", better: "down" },
  { key: "breath", label: "Breathing rate", unit: "brpm", group: "Recovery", better: "none" },
  { key: "tempDev", label: "Temperature deviation", unit: "degC", group: "Recovery", better: "none" },
  { key: "tempTrend", label: "Temperature trend", unit: "degC", group: "Recovery", better: "none" },
  { key: "spo2", label: "Blood oxygen", unit: "pct", group: "Recovery", better: "up" },
  { key: "bdi", label: "Breathing disturbance", unit: "count", group: "Recovery", better: "down" },
  { key: "stressMin", label: "Stressed time", unit: "min", group: "Stress", better: "down" },
  { key: "recoveryMin", label: "Restored time", unit: "min", group: "Stress", better: "up" },
  { key: "resilience", label: "Resilience", unit: "level", group: "Stress", better: "up" },
  { key: "activityScore", label: "Activity score", unit: "score", group: "Activity", better: "up" },
  { key: "steps", label: "Steps", unit: "steps", group: "Activity", better: "up", additive: true },
  { key: "activeCal", label: "Active calories", unit: "kcal", group: "Activity", better: "up", additive: true },
  { key: "totalCal", label: "Total calories", unit: "kcal", group: "Activity", better: "none", additive: true },
  { key: "walkEqKm", label: "Walking equivalent", unit: "km", group: "Activity", better: "up", additive: true },
  { key: "highMin", label: "High-intensity time", unit: "min", group: "Activity", better: "up", additive: true },
  { key: "medMin", label: "Medium-intensity time", unit: "min", group: "Activity", better: "up", additive: true },
  { key: "lowMin", label: "Low-intensity time", unit: "min", group: "Activity", better: "up", additive: true },
  { key: "sedentaryMin", label: "Sedentary time", unit: "min", group: "Activity", better: "down", additive: true },
  { key: "inactivityAlerts", label: "Inactivity alerts", unit: "count", group: "Activity", better: "down", additive: true },
  { key: "workoutMin", label: "Workout time", unit: "min", group: "Activity", better: "up", additive: true },
  { key: "workoutCount", label: "Workouts", unit: "count", group: "Activity", better: "up", additive: true },
  { key: "nonWearMin", label: "Ring off", unit: "min", group: "Activity", better: "down", additive: true },
  { key: "dayHr", label: "Daytime heart rate", unit: "bpm", group: "Heart", better: "down" },
  { key: "vo2", label: "VO2 max", unit: "ml", group: "Heart", better: "up" },
  { key: "vascAge", label: "Cardiovascular age", unit: "years", group: "Heart", better: "down" },
  { key: "pwv", label: "Pulse wave velocity", unit: "mps", group: "Heart", better: "down" },
  { key: "momentMin", label: "Moments", unit: "min", group: "Stress", better: "up", additive: true },
];

export const METRIC: Record<MetricKey, MetricDef> = Object.fromEntries(METRICS.map((m) => [m.key, m])) as Record<MetricKey, MetricDef>;
/** Metric label for mid-sentence use: lower-cases the first letter but leaves acronyms (HRV, REM, VO2) alone. */
export const lc = (key: MetricKey): string => METRIC[key].label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
export const isMetricKey = (k: string): k is MetricKey => k in METRIC;

export const RESILIENCE_LEVELS = ["limited", "adequate", "solid", "strong", "exceptional"] as const;

export type Units = "us" | "metric";

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Value with its unit, for labels and tooltips. */
export function fmtMetric(key: MetricKey, v: number | null | undefined, units: Units = "us", opts: { delta?: boolean } = {}): string {
  if (v == null || Number.isNaN(v)) return "–";
  const u = METRIC[key].unit;
  const sign = opts.delta && v > 0 ? "+" : opts.delta && v < 0 ? "−" : "";
  const a = opts.delta ? Math.abs(v) : v;
  switch (u) {
    case "min":
      return opts.delta ? fmtDuration(v, { signed: true }) : fmtDuration(v);
    case "clock":
      return opts.delta ? fmtDuration(v, { signed: true }) : fmtClock(v);
    case "score":
      return `${sign}${nf0.format(a)}`;
    case "bpm":
      return `${sign}${Math.abs(a) < 10 && opts.delta ? nf1.format(a) : nf0.format(a)} bpm`;
    case "ms":
      return `${sign}${nf0.format(a)} ms`;
    case "steps":
      return `${sign}${nf0.format(a)}`;
    case "kcal":
      return `${sign}${nf0.format(a)} kcal`;
    case "pct":
      return `${sign}${Number.isInteger(a) ? nf0.format(a) : nf1.format(a)}%`;
    case "degC":
      return units === "us" ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf2.format(Math.abs(v) * 1.8)} °F` : `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf2.format(Math.abs(v))} °C`;
    case "count":
      return `${sign}${Number.isInteger(a) ? nf0.format(a) : nf1.format(a)}`;
    case "brpm":
      return `${sign}${nf1.format(a)} br/min`;
    case "km":
      return units === "us" ? `${sign}${nf1.format(a * 0.621371)} mi` : `${sign}${nf1.format(a)} km`;
    case "ml":
      return `${sign}${nf0.format(a)} ml/kg/min`;
    case "years":
      return `${sign}${nf0.format(a)} yr`;
    case "mps":
      return `${sign}${nf1.format(a)} m/s`;
    case "level":
      return opts.delta ? `${sign}${nf1.format(a)}` : (RESILIENCE_LEVELS[Math.round(v) - 1] ?? nf1.format(v));
    case "frac":
      return `${sign}${nf0.format(a * 100)}% in`;
  }
}

/** Bare number for axis ticks. */
export function fmtTick(key: MetricKey, v: number, units: Units = "us"): string {
  const u = METRIC[key].unit;
  if (u === "min") {
    const a = Math.abs(v);
    return `${v < 0 ? "−" : ""}${a >= 60 ? `${nf0.format(Math.floor(a / 60))}h${a % 60 ? ` ${Math.round(a % 60)}m` : ""}` : `${nf0.format(a)}m`}`;
  }
  if (u === "clock") return fmtClock(v).replace(":00", "");
  if (u === "degC") return units === "us" ? nf1.format(v * 1.8) : nf1.format(v);
  if (u === "km") return units === "us" ? nf1.format(v * 0.621371) : nf1.format(v);
  if (u === "frac") return `${nf0.format(v * 100)}%`;
  if (u === "steps" || u === "kcal") return v >= 10000 ? `${nf0.format(v / 1000)}K` : nf0.format(v);
  return Number.isInteger(v) ? nf0.format(v) : nf1.format(v);
}

export function unitSuffix(key: MetricKey, units: Units = "us"): string {
  switch (METRIC[key].unit) {
    case "bpm":
      return "bpm";
    case "ms":
      return "ms";
    case "kcal":
      return "kcal";
    case "pct":
      return "%";
    case "degC":
      return units === "us" ? "°F" : "°C";
    case "km":
      return units === "us" ? "mi" : "km";
    case "brpm":
      return "br/min";
    default:
      return "";
  }
}
