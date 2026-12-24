import { describe, expect, it } from "vitest";
import { addDays, diffDays, fmtClock, fmtDuration, minutesFromDay, parseLocal, todayFor, weekday } from "@/lib/dates";
import { bucketBattery, bucketHeartRate, buildDaily, docDays, mainSleep, met5 } from "@/lib/derive";
import type { SleepDoc } from "@/lib/oura/types";

describe("dates", () => {
  it("reads wall-clock time without converting zones", () => {
    expect(parseLocal("2026-12-23T23:41:07-05:00")).toEqual({ day: "2026-12-23", minute: 23 * 60 + 41 + 7 / 60, offsetMin: -300 });
    expect(parseLocal("2026-06-01T06:30:00+05:30")!.offsetMin).toBe(330);
    expect(parseLocal("nonsense")).toBeNull();
  });
  it("measures bedtime relative to the wake day", () => {
    expect(minutesFromDay("2026-12-23T23:30:00-05:00", "2026-12-24")).toBe(-30);
    expect(minutesFromDay("2026-12-24T00:45:00-05:00", "2026-12-24")).toBe(45);
  });
  it("does calendar math across months, years and DST", () => {
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
    expect(diffDays("2027-01-01", "2026-12-31")).toBe(1);
    expect(weekday("2026-12-24")).toBe(3); // Thursday
  });
  it("formats", () => {
    expect(fmtClock(-30)).toBe("11:30 pm");
    expect(fmtClock(0)).toBe("12:00 am");
    expect(fmtClock(750)).toBe("12:30 pm");
    expect(fmtDuration(445)).toBe("7h 25m");
    expect(fmtDuration(45)).toBe("45m");
    expect(fmtDuration(-65, { signed: true })).toBe("−1h 05m");
  });
  it("knows what day it is somewhere else", () => {
    expect(todayFor(-300, new Date("2026-12-25T03:00:00Z"))).toBe("2026-12-24");
    expect(todayFor(540, new Date("2026-12-24T20:00:00Z"))).toBe("2026-12-25");
  });
});

const sleep = (over: Partial<SleepDoc>): SleepDoc => ({
  id: "s1", day: "2026-12-24", type: "long_sleep", bedtime_start: "2026-12-23T23:10:00-05:00", bedtime_end: "2026-12-24T06:50:00-05:00",
  time_in_bed: 27600, total_sleep_duration: 25200, deep_sleep_duration: 4800, rem_sleep_duration: 5400, light_sleep_duration: 15000, awake_time: 2400,
  efficiency: 91, latency: 600, average_heart_rate: 52.4, lowest_heart_rate: 46, average_hrv: 61, average_breath: 14.6,
  heart_rate: { interval: 300, timestamp: "", items: [58, 55, 52, 49, 47, 46, 47, 48, 50, 52, 54, 55] }, ...over,
});

describe("daily metrics", () => {
  it("flattens a night", () => {
    const m = buildDaily("2026-12-24", { sleep: [sleep({})], daily_sleep: [{ id: "d", day: "2026-12-24", score: 84, timestamp: "", contributors: { deep_sleep: 80, timing: null } }] })!;
    expect(m).toMatchObject({ sleepScore: 84, totalSleep: 420, timeInBed: 460, deep: 80, rem: 90, awake: 40, latency: 10, bedStart: -50, bedEnd: 410, midpoint: 180, hrv: 61, lowHr: 46, tz: -300 });
    expect(m.sc).toEqual({ deep_sleep: 80 });
    expect(m.lowHrAt).toBeCloseTo(5 / 11, 1);
  });
  it("takes the long sleep as the night and counts the rest as naps", () => {
    const nap = sleep({ id: "n", type: "late_nap", total_sleep_duration: 1800, bedtime_start: "2026-12-24T14:00:00-05:00", bedtime_end: "2026-12-24T14:40:00-05:00" });
    const deleted = sleep({ id: "x", type: "deleted", total_sleep_duration: 99999 });
    expect(mainSleep([nap, deleted, sleep({})])!.id).toBe("s1");
    const m = buildDaily("2026-12-24", { sleep: [nap, sleep({}), deleted] })!;
    expect(m.totalSleep).toBe(420);
    expect(m.napMin).toBe(30);
  });
  it("carries stress, resilience, activity and tags", () => {
    const m = buildDaily("2026-12-24", {
      daily_stress: [{ id: "s", day: "2026-12-24", stress_high: 5400, recovery_high: 3600, day_summary: "normal" }],
      daily_resilience: [{ id: "r", day: "2026-12-24", level: "strong", contributors: {} }],
      daily_activity: [{ id: "a", day: "2026-12-24", score: 80, timestamp: "2026-12-24T04:00:00+01:00", steps: 9000, active_calories: 500, total_calories: 2400, equivalent_walking_distance: 8250, high_activity_time: 600, medium_activity_time: 1800, low_activity_time: 14400, sedentary_time: 30000, resting_time: 0, non_wear_time: 0, inactivity_alerts: 2, contributors: {} }],
      enhanced_tag: [{ id: "t", tag_type_code: "tag_generic_alcohol", start_day: "2026-12-24", start_time: "" }, { id: "u", tag_type_code: "custom", custom_name: "Sauna", start_day: "2026-12-24", start_time: "" }],
      workout: [{ id: "w", day: "2026-12-24", activity: "running", intensity: "hard", source: "manual", start_datetime: "2026-12-24T18:00:00-05:00", end_datetime: "2026-12-24T18:45:00-05:00" }],
    })!;
    expect(m).toMatchObject({ stressMin: 90, recoveryMin: 60, stressDay: "normal", resilience: 4, steps: 9000, walkEqKm: 8.25, highMin: 10, workoutMin: 45, workoutCount: 1, tz: 60 });
    expect(m.tags).toEqual(["Sauna", "alcohol"]);
  });
  it("returns null when a day has nothing", () => {
    expect(buildDaily("2026-12-24", {})).toBeNull();
  });
  it("spreads multi-day tags over every day they cover", () => {
    expect(docDays("enhanced_tag", { start_day: "2026-12-22", end_day: "2026-12-24" })).toEqual(["2026-12-22", "2026-12-23", "2026-12-24"]);
    expect(docDays("rest_mode_period", { start_day: "2026-12-22", end_day: null })).toEqual(["2026-12-22"]);
    expect(docDays("sleep", { day: "2026-12-24" })).toEqual(["2026-12-24"]);
  });
});

describe("heart rate", () => {
  it("files samples under the local day and averages 5-minute bins", () => {
    const rows = [
      { timestamp: "2026-12-24T04:58:00.000Z", bpm: 50, source: "sleep" as const }, // 23:58 local on the 23rd
      { timestamp: "2026-12-24T05:01:00.000Z", bpm: 52, source: "sleep" as const }, // 00:01 local on the 24th
      { timestamp: "2026-12-24T05:03:00.000Z", bpm: 54, source: "sleep" as const },
      { timestamp: "2026-12-24T17:00:00.000Z", bpm: 300, source: "awake" as const }, // impossible value is dropped
    ];
    const days = bucketHeartRate(rows, () => -300);
    expect(days.map((d) => d.day)).toEqual(["2026-12-23", "2026-12-24"]);
    expect(days[0].samples).toEqual([[1435, 50, 3]]);
    expect(days[1].samples).toEqual([[0, 53, 3]]);
    expect(days[1].hourly[0]).toBe(53);
    expect(days[1].hourly[12]).toBeNull();
  });
});

describe("ring battery and effort", () => {
  it("files battery readings under the local day in 15-minute bins and marks charging", () => {
    const days = bucketBattery(
      [
        { timestamp: "2026-12-24T04:50:00.000Z", level: 41, charging: false }, // 23:50 local on the 23rd
        { timestamp: "2026-12-24T12:31:00.000Z", level: 30, in_charger: true },
        { timestamp: "2026-12-24T12:40:00.000Z", level: 44, charging: true },
        { timestamp: "2026-12-24T13:00:00.000Z", level: 140 }, // impossible value is dropped
      ],
      () => -300,
    );
    expect(days).toEqual([
      { day: "2026-12-23", samples: [[1425, 41, 0]] },
      { day: "2026-12-24", samples: [[450, 44, 1]] },
    ]);
  });
  it("folds per-minute METs into five-minute means", () => {
    expect(met5([1, 1, 1, 1, 1, 3, 3, 3, null, 3], 60)).toEqual([1, 3]);
    expect(met5([2.04, 4], 300)).toEqual([2, 4]);
    expect(met5(undefined)).toBeUndefined();
  });
});
