import { signalAt, sleepDebt } from "./analytics";
import { fmtDay, fmtDuration, WEEKDAYS, weekday } from "./dates";
import { fmtMetric, type MetricKey } from "./metrics";
import type { User } from "./session";
import { loadBatteryStatus, loadView } from "./view";

type Score = { value: number | null; delta: number | null; verdict: -1 | 0 | 1 };
type Vital = { key: string; label: string; text: string; verdict: -1 | 0 | 1 };

/**
 * A small, already-formatted snapshot of the latest day for the phone's widgets.
 * Text is formatted here so widgets follow the same units and wording as the app.
 */
export type Summary = {
  v: 1;
  empty: boolean;
  name: string;
  day: string | null;
  dayLabel: string;
  generatedAt: string;
  headline: string;
  scores: { readiness: Score; sleep: Score; activity: Score };
  sleep: { minutes: number | null; text: string; needMinutes: number; debtMinutes: number | null };
  vitals: Vital[];
  week: { labels: string[]; readiness: (number | null)[]; sleepMinutes: (number | null)[] };
  battery: { level: number; charging: boolean } | null;
};

const EMPTY_SCORE: Score = { value: null, delta: null, verdict: 0 };

export async function buildSummary(user: User): Promise<Summary> {
  const view = await loadView(user);
  const s = view.series;
  const latest = s.last("totalSleep") >= 0 ? Math.max(s.last("totalSleep"), s.last("readiness")) : s.days.length - 1;
  const base = { v: 1 as const, name: user.name, generatedAt: new Date().toISOString() };
  if (latest < 0 || !view.latest) {
    return {
      ...base,
      empty: true,
      day: null,
      dayLabel: "",
      headline: "Your history is on its way. Open Ringside to see it arrive.",
      scores: { readiness: EMPTY_SCORE, sleep: EMPTY_SCORE, activity: EMPTY_SCORE },
      sleep: { minutes: null, text: "–", needMinutes: view.need.minutes, debtMinutes: null },
      vitals: [],
      week: { labels: [], readiness: [], sleepMinutes: [] },
      battery: null,
    };
  }
  const i = latest;
  const day = s.days[i];
  const row = s.rows[i];
  const units = view.units;
  const need = view.need.minutes;
  const isToday = day === view.today;
  // Activity and stress for "today" are still in progress, so widgets show the last full day.
  const yi = s.col("steps")[i] != null && !isToday ? i : Math.max(0, i - 1);

  const score = (key: MetricKey, at: number): Score => {
    const sig = signalAt(s, key, at);
    const value = s.col(key)[at];
    return { value: value ?? null, delta: sig ? Math.round(sig.delta) : null, verdict: sig?.verdict ?? 0 };
  };
  const vital = (key: MetricKey, label: string, at: number): Vital | null => {
    const value = s.col(key)[at];
    if (value == null) return null;
    return { key, label, text: fmtMetric(key, value, units), verdict: signalAt(s, key, at)?.verdict ?? 0 };
  };

  const total = row?.totalSleep ?? null;
  const bits: string[] = [];
  if (total != null) {
    const gap = total + (row?.napMin ?? 0) - need;
    bits.push(`You slept ${fmtDuration(total)}, ${Math.abs(gap) < 15 ? "right at your need" : `${fmtDuration(Math.abs(gap))} ${gap < 0 ? "under" : "over"} your need`}.`);
  }
  const hrv = signalAt(s, "hrv", i);
  if (hrv?.z != null && hrv.pct != null) bits.push(Math.abs(hrv.z) < 1 ? "HRV is in your normal range." : `HRV is ${Math.abs(Math.round(hrv.pct * 100))}% ${hrv.z < 0 ? "below" : "above"} your normal.`);

  const from = Math.max(0, i - 6);
  const battery = await loadBatteryStatus(user.id, view.today);
  return {
    ...base,
    empty: false,
    day,
    dayLabel: `${WEEKDAYS[weekday(day)]}, ${fmtDay(day)}`,
    headline: bits.join(" ") || "No sleep recorded for the latest night yet.",
    scores: { readiness: score("readiness", i), sleep: score("sleepScore", i), activity: score("activityScore", s.col("activityScore")[i] != null ? i : yi) },
    sleep: { minutes: total, text: total != null ? fmtDuration(total) : "–", needMinutes: need, debtMinutes: sleepDebt(s, need)[i]?.debt ?? null },
    vitals: [
      vital("hrv", "HRV", i),
      vital("lowHr", "Lowest HR", i),
      vital("steps", isToday ? "Steps yesterday" : "Steps", yi),
      vital("stressMin", isToday ? "Stressed yesterday" : "Stressed", yi),
      vital("recoveryMin", isToday ? "Restored yesterday" : "Restored", yi),
      vital("tempDev", "Skin temp", i),
    ].filter((v): v is Vital => v != null),
    week: {
      labels: s.days.slice(from, i + 1).map((d) => WEEKDAYS[weekday(d)]),
      readiness: s.col("readiness").slice(from, i + 1),
      sleepMinutes: s.col("totalSleep").slice(from, i + 1),
    },
    battery: battery.level != null ? { level: battery.level, charging: battery.charging } : null,
  };
}
