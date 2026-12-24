import { describe, expect, it } from "vitest";
import { makeSeries } from "@/lib/analytics";
import { bedPlan, crossEffects, headToHead, pairCalendar, pairRead, pairRecords, pairStreaks, personState, sharedWorkouts } from "@/lib/analytics/pair";
import { rng } from "@/lib/analytics/stats";
import { addDays } from "@/lib/dates";
import type { WorkoutDoc } from "@/lib/oura/types";
import type { DayRow } from "@/lib/store";

const START = "2026-01-01";
const rows = (n: number, f: (i: number) => Partial<DayRow>): DayRow[] => Array.from({ length: n }, (_, i) => ({ day: addDays(START, i), ...f(i) }) as DayRow);
const gauss = (rand: () => number) => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());

describe("how two people affect each other", () => {
  it("finds a planted effect in the right direction and nothing in pure noise", () => {
    const rand = rng(5);
    const late = Array.from({ length: 220 }, () => gauss(rand) * 40); // b's bedtime, minutes
    const b = makeSeries(rows(220, (i) => ({ bedStart: -40 + late[i], totalSleep: 440 + gauss(rand) * 25, steps: 8000 + gauss(rand) * 1500, stressMin: 100 + gauss(rand) * 30 })));
    const a = makeSeries(rows(220, (i) => ({ totalSleep: 430 - late[i] * 0.5 + gauss(rand) * 12, efficiency: 88 + gauss(rand) * 3, readiness: 78 + gauss(rand) * 6, hrv: 60 + gauss(rand) * 6, stressMin: 110 + gauss(rand) * 30, bedStart: -20 + gauss(rand) * 30 })));
    const found = crossEffects(a, b);
    expect(found.length).toBeGreaterThan(0);
    const top = found[0];
    expect(top).toMatchObject({ from: "b", cause: "bedStart", effect: "totalSleep", lag: 0 });
    expect(top.r).toBeLessThan(-0.5);
    expect(top.diff).toBeLessThan(-20); // later bedtime for b, less sleep for a
    expect(found.length).toBeLessThanOrEqual(3); // the rest is noise and should mostly stay out

    const na = makeSeries(rows(220, () => ({ totalSleep: 430 + gauss(rand) * 20, readiness: 78 + gauss(rand) * 6, hrv: 60 + gauss(rand) * 6, bedStart: gauss(rand) * 30, stressMin: 100 + gauss(rand) * 30, efficiency: 88 + gauss(rand) * 3 })));
    const nb = makeSeries(rows(220, () => ({ totalSleep: 430 + gauss(rand) * 20, steps: 8000 + gauss(rand) * 1500, bedStart: gauss(rand) * 30, stressMin: 100 + gauss(rand) * 30 })));
    expect(crossEffects(na, nb)).toHaveLength(0);
  });

  it("puts a daytime cause before the night it is compared with, and respects what is shared", () => {
    const rand = rng(9);
    const stress = Array.from({ length: 200 }, () => 100 + gauss(rand) * 40);
    const b = makeSeries(rows(200, (i) => ({ stressMin: stress[i] })));
    const a = makeSeries(rows(200, (i) => ({ efficiency: 90 - (i > 0 ? (stress[i - 1] - 100) * 0.08 : 0) + gauss(rand) * 1 })));
    const [top] = crossEffects(a, b);
    expect(top).toMatchObject({ from: "b", cause: "stressMin", effect: "efficiency", lag: 1 });
    expect(crossEffects(a, b, { allow: (who, key) => !(who === "b" && key === "stressMin") })).toHaveLength(0);
  });
});

describe("the day, read for two", () => {
  const steady = (n: number, last: Partial<DayRow>) => makeSeries(rows(n, (i) => (i === n - 1 ? last : { readiness: 80 + (i % 3), hrv: 60 + (i % 5), lowHr: 50 + (i % 2), totalSleep: 450, tempDev: 0 })));
  it("flags whoever is run down and says so plainly", () => {
    const fine = personState(steady(45, { readiness: 84, hrv: 63, lowHr: 50, totalSleep: 455, tempDev: 0 }), 44, 450);
    const rough = personState(steady(45, { readiness: 61, hrv: 40, lowHr: 58, totalSleep: 300, tempDev: 0.7 }), 44, 450);
    expect(fine).toMatchObject({ runDown: false, good: true, shortNight: false });
    expect(rough).toMatchObject({ runDown: true, feverish: true, shortNight: true, good: false });
    expect(pairRead(fine, rough, "Sam")).toMatchObject({ tone: "watch" });
    expect(pairRead(fine, rough, "Sam").plan).toMatch(/^Sam is running low today: temperature is up and HRV/);
    expect(pairRead(rough, fine, "Sam").plan).toMatch(/^You are running low today/);
    expect(pairRead(rough, rough, "Sam").plan).toMatch(/both short on recovery/);
    expect(pairRead(fine, fine, "Sam")).toMatchObject({ tone: "good" });
    expect(pairRead(fine, null, "Sam").plan).toMatch(/ordinary shape/);
  });

  it("works out lights-out from wake time, need and time to fall asleep", () => {
    const s = makeSeries(rows(20, () => ({ bedStart: -30, bedEnd: 420, latency: 15 })));
    expect(bedPlan(s, 450, 19)).toEqual({ lightsOut: 420 - 450 - 15, usual: -30, wake: 420 });
    expect(bedPlan(makeSeries(rows(3, () => ({ bedEnd: 420 }))), 450, 2)).toBeNull();
  });
});

describe("streaks, records, tallies", () => {
  const a = makeSeries(rows(10, (i) => ({ bedStart: -30, bedEnd: 420, steps: i < 8 ? 9000 : 4000, readiness: 70 + i, totalSleep: 420 })));
  const b = makeSeries(rows(10, (i) => ({ bedStart: i === 4 ? 200 : 0, bedEnd: 430, steps: 8500, readiness: 80 - i, totalSleep: 400 + i * 10 })));
  it("counts runs for both people and survives an unsynced last day", () => {
    const st = Object.fromEntries(pairStreaks(a, b, 8000).map((x) => [x.id, x]));
    expect(st.nights).toMatchObject({ best: 5, current: 5 }); // night 4 overlapped under five hours
    expect(st.steps).toMatchObject({ best: 8, current: 0 });
    const gap = makeSeries(rows(10, (i) => (i === 9 ? {} : { bedStart: -30, bedEnd: 420 })));
    const st2 = pairStreaks(gap, makeSeries(rows(10, () => ({ bedStart: 0, bedEnd: 430 }))), 8000);
    expect(st2.find((x) => x.id === "nights")).toMatchObject({ current: 9, best: 9 });
  });
  it("finds the pair's records and tallies who had the better day", () => {
    const rec = Object.fromEntries(pairRecords(a, b).map((x) => [x.id, x]));
    expect(rec.night.value).toBe(420);
    expect(rec.sleep).toMatchObject({ value: 420 + 490, day: addDays(START, 9) });
    const [steps, sleep] = headToHead(a, b, ["steps", "totalSleep"], 0);
    expect(steps).toMatchObject({ a: 8, b: 2, even: 0 });
    expect(sleep.a + sleep.b + sleep.even).toBe(10);
    expect(sleep.even).toBe(3); // within ten minutes on three nights
    const cal = pairCalendar(a, b, 5);
    expect(cal).toHaveLength(5);
    expect(cal.every((d) => d.state === 0 || d.state === 1 || d.state === 2)).toBe(true);
  });
});

describe("workouts at the same time", () => {
  const w = (id: string, day: string, start: string, end: string, activity = "walking"): WorkoutDoc => ({ id, day, activity, intensity: "easy", source: "manual", start_datetime: start, end_datetime: end });
  it("pairs sessions that start together and overlap, once each", () => {
    const mine = [w("a1", "2026-03-01", "2026-03-01T15:00:00-05:00", "2026-03-01T15:45:00-05:00"), w("a2", "2026-03-02", "2026-03-02T07:00:00-05:00", "2026-03-02T07:40:00-05:00", "running")];
    const theirs = [w("b1", "2026-03-01", "2026-03-01T15:04:00-05:00", "2026-03-01T15:50:00-05:00"), w("b2", "2026-03-02", "2026-03-02T18:00:00-05:00", "2026-03-02T18:40:00-05:00", "yoga")];
    expect(sharedWorkouts(mine, theirs)).toEqual([{ day: "2026-03-01", activity: "walking", minutes: 41, same: true }]);
    expect(sharedWorkouts(mine, [])).toEqual([]);
  });
});
