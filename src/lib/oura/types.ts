/** Shapes from the Oura API v2 OpenAPI spec (v1.35+). Only the fields we read are typed. */

export type Sample = { interval: number; items: (number | null)[]; timestamp: string };

export type DailySleepDoc = { id: string; day: string; score?: number | null; timestamp: string; contributors: Record<string, number | null> };

export type SleepDoc = {
  id: string;
  day: string;
  type?: "deleted" | "sleep" | "long_sleep" | "late_nap" | "rest" | null;
  bedtime_start: string;
  bedtime_end: string;
  time_in_bed: number;
  total_sleep_duration?: number | null;
  deep_sleep_duration?: number | null;
  rem_sleep_duration?: number | null;
  light_sleep_duration?: number | null;
  awake_time?: number | null;
  efficiency?: number | null;
  latency?: number | null;
  restless_periods?: number | null;
  average_heart_rate?: number | null;
  lowest_heart_rate?: number | null;
  average_hrv?: number | null;
  average_breath?: number | null;
  heart_rate?: Sample | null;
  hrv?: Sample | null;
  sleep_phase_5_min?: string | null;
  movement_30_sec?: string | null;
};

export type DailyReadinessDoc = {
  id: string;
  day: string;
  score?: number | null;
  temperature_deviation?: number | null;
  temperature_trend_deviation?: number | null;
  timestamp: string;
  contributors: Record<string, number | null>;
};

export type DailyActivityDoc = {
  id: string;
  day: string;
  score?: number | null;
  timestamp: string;
  steps: number;
  active_calories: number;
  total_calories: number;
  equivalent_walking_distance: number;
  high_activity_time: number;
  medium_activity_time: number;
  low_activity_time: number;
  sedentary_time: number;
  resting_time: number;
  non_wear_time: number;
  inactivity_alerts: number;
  target_calories?: number;
  target_meters?: number;
  meters_to_target?: number;
  average_met_minutes?: number;
  class_5_min?: string | null;
  met?: Sample | null;
  /** Added by us at ingest: `met` averaged to 5-minute steps from 4 am. */
  met_5min?: (number | null)[];
  contributors: Record<string, number | null>;
};

export type DailyStressDoc = { id: string; day: string; day_summary?: "restored" | "normal" | "stressful" | null; stress_high?: number | null; recovery_high?: number | null };
export type DailyResilienceDoc = { id: string; day: string; level: string; contributors: Record<string, number | null> };
export type DailySpo2Doc = { id: string; day: string; spo2_percentage?: { average?: number | null } | null; breathing_disturbance_index?: number | null };
export type Vo2Doc = { id: string; day: string; vo2_max?: number | null };
export type CardioAgeDoc = { id: string; day: string; vascular_age?: number | null; pulse_wave_velocity?: number | null };
export type WorkoutDoc = {
  id: string;
  day: string;
  activity: string;
  calories?: number | null;
  distance?: number | null;
  intensity: "easy" | "moderate" | "hard";
  label?: string | null;
  source: string;
  start_datetime: string;
  end_datetime: string;
};
export type SessionDoc = { id: string; day: string; type: string; mood?: string | null; start_datetime: string; end_datetime: string; heart_rate?: Sample | null; heart_rate_variability?: Sample | null; motion_count?: Sample | null };
/** Oura's bedtime guidance. Offsets are seconds from midnight; a negative start means the evening before. */
export type SleepTimeDoc = { id: string; day: string; optimal_bedtime?: { day_tz: number; start_offset: number; end_offset: number } | null; recommendation?: string | null; status?: string | null };
export type BatteryRow = { timestamp: string; level: number; charging?: boolean | null; in_charger?: boolean | null };
export type EnhancedTagDoc = { id: string; tag_type_code?: string | null; custom_name?: string | null; comment?: string | null; start_day: string; end_day?: string | null; start_time: string; end_time?: string | null };
export type RestModeDoc = { id: string; start_day: string; end_day?: string | null };
export type RingConfigDoc = { id: string; hardware_type?: string | null; color?: string | null; design?: string | null; firmware_version?: string | null; set_up_at?: string | null; size?: number | null };
export type PersonalInfo = { id: string; age?: number | null; weight?: number | null; height?: number | null; biological_sex?: string | null; email?: string | null };
export type HeartRateRow = { timestamp: string; bpm: number; source: "awake" | "workout" | "rest" | "sleep" | "live" | "session" };

/** Collection types we sync, keyed by our name. `path` is the API segment; `dated` types take start_date/end_date. */
export const DOC_TYPES = {
  daily_sleep: { path: "daily_sleep", webhook: "daily_sleep" },
  sleep: { path: "sleep", webhook: "sleep" },
  daily_readiness: { path: "daily_readiness", webhook: "daily_readiness" },
  daily_activity: { path: "daily_activity", webhook: "daily_activity" },
  daily_stress: { path: "daily_stress", webhook: "daily_stress" },
  daily_resilience: { path: "daily_resilience", webhook: "daily_resilience" },
  daily_spo2: { path: "daily_spo2", webhook: "daily_spo2" },
  daily_cardiovascular_age: { path: "daily_cardiovascular_age", webhook: "daily_cardiovascular_age" },
  vo2_max: { path: "vO2_max", webhook: "vo2_max" },
  workout: { path: "workout", webhook: "workout" },
  session: { path: "session", webhook: "session" },
  enhanced_tag: { path: "enhanced_tag", webhook: "enhanced_tag" },
  rest_mode_period: { path: "rest_mode_period", webhook: "rest_mode_period" },
  sleep_time: { path: "sleep_time", webhook: "sleep_time" },
} as const;

export type DocType = keyof typeof DOC_TYPES;
export const DOC_TYPE_KEYS = Object.keys(DOC_TYPES) as DocType[];
export const HR_SOURCES = ["awake", "workout", "rest", "sleep", "live", "session"] as const;
