import { describe, expect, it } from "vitest";
import { definitional, detrend, drivers, estimateSleepNeed, experimentResult, insightFeed, makeSeries, regularity, signalAt, sleepDebt, socialJetLag, streaks, tagImpacts, together, verdictFor } from "@/lib/analytics";
import { rng } from "@/lib/analytics/stats";
import { addDays, weekday } from "@/lib/dates";
import type { DayRow } from "@/lib/store";

const START = "2026-01-01";
const days = (n: number) => Array.from({ length: n }, (_, i) => addDays(START, i));
function rows(n: number, f: (i: number, day: string) => Omit<DayRow, "day">): DayRow[] {
  return days(n).map((day, i) => ({ day, ...f(i, day) }));
}

describe("series", () => {
  it("keeps gaps as nulls so lags stay aligned", () => {
    const s = makeSeries([{ day: "2026-01-01", hrv: 50 }, { day: "2026-01-04", hrv: 60 }]);
    expect(s.days).toHaveLength(4);
    expect(s.col("hrv")).toEqual([50, null, null, 60]);
    expect(s.last("hrv")).toBe(3);
    expect(s.last("steps")).toBe(-1);
  });
});

describe("signals", () => {
  it("judges a value against the days before it, in the metric's own good direction", () => {
    const rand = rng(1);
    const s = makeSeries(rows(40, (i) => ({ hrv: i === 39 ? 30 : 60 + (rand() - 0.5) * 6, lowHr: i === 39 ? 60 : 50 + (rand() - 0.5) * 2 })));
    const h = signalAt(s, "hrv", 39)!;
    expect(h.z).toBeLessThan(-3);
    expect(h.verdict).toBe(-1);
    expect(signalAt(s, "lowHr", 39)!.verdict).toBe(-1); // higher resting HR is the unwelcome direction
    expect(signalAt(s, "hrv", 5)).toBeNull(); // not enough history yet
    expect(insightFeed(s, "us", 450, 39)[0].id).toBe("strain");
  });
});

describe("sleep", () => {
  it("builds debt from short nights and lets it fade", () => {
    const s = makeSeries(rows(30, (i) => ({ totalSleep: i >= 10 && i < 15 ? 360 : 480 })));
    const d = sleepDebt(s, 480).map((p) => p.debt!);
    expect(d[9]).toBe(0);
    expect(d[14]).toBeGreaterThan(350);
    expect(d[14]).toBeLessThan(600);
    expect(d[29]).toBeLessThan(d[14] * 0.15);
  });
  it("caps how much one long night can repay", () => {
    const s = makeSeries(rows(4, (i) => ({ totalSleep: [300, 300, 780, 480][i] })));
    const d = sleepDebt(s, 480).map((p) => p.debt!);
    expect(d[1]).toBeGreaterThan(300);
    expect(d[2]).toBeGreaterThan(d[1] * 0.85 - 91);
    expect(d[2]).toBeGreaterThan(100);
  });
  it("scores identical nights as perfectly regular and scattered ones lower", () => {
    const same = makeSeries(rows(20, () => ({ bedStart: -30, bedEnd: 420, midpoint: 195 })));
    expect(regularity(same).sri).toBe(100);
    expect(regularity(same).bedSd).toBeCloseTo(0, 5);
    const rand = rng(9);
    const messy = makeSeries(rows(20, () => { const b = -120 + rand() * 300; return { bedStart: b, bedEnd: b + 450, midpoint: b + 225 }; }));
    expect(regularity(messy).sri!).toBeLessThan(85);
  });
  it("measures the weekend shift", () => {
    const s = makeSeries(rows(56, (_, day) => ({ midpoint: weekday(day) >= 5 ? 270 : 180 })));
    expect(socialJetLag(s)!.minutes).toBe(90);
  });
  it("falls back to eight hours until there is enough data", () => {
    expect(estimateSleepNeed(makeSeries(rows(10, () => ({ totalSleep: 400, readiness: 80 }))))).toMatchObject({ minutes: 480, basis: "default" });
    const rand = rng(4);
    const est = estimateSleepNeed(makeSeries(rows(200, () => { const t = 400 + rand() * 80; return { totalSleep: t, readiness: 60 + (t - 400) / 2 }; })));
    expect(est.basis).toBe("data");
    expect(est.minutes).toBeGreaterThan(440);
  });
});

describe("drivers", () => {
  const rand = rng(21);
  const gauss = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
  const stepsCol = Array.from({ length: 300 }, () => 8000 + gauss() * 2500);
  const s = makeSeries(rows(300, (i) => ({
    steps: stepsCol[i],
    // sleep responds to YESTERDAY's steps; stress is pure noise; both sleep and "vo2" share a slow upward drift
    totalSleep: 420 + (i > 0 ? (stepsCol[i - 1] - 8000) / 100 : 0) + gauss() * 12 + i * 0.1,
    stressMin: 100 + gauss() * 30,
    vo2: 40 + i * 0.02 + gauss() * 0.3,
  })));
  const found = drivers(s, "totalSleep", ["steps", "stressMin", "vo2"]);
  it("finds the planted next-day relationship", () => {
    const hit = found.find((d) => d.x === "steps" && d.lag === 1)!;
    expect(hit.r).toBeGreaterThan(0.6);
    expect(hit.evidence).toBe("strong");
    expect(hit.effect).toBeGreaterThan(15);
  });
  it("does not promote noise or a shared slow drift", () => {
    expect(found.find((d) => d.x === "steps" && d.lag === 0)!.evidence).toBe("weak");
    expect(found.filter((d) => d.x === "stressMin").every((d) => d.evidence === "weak")).toBe(true);
    expect(found.filter((d) => d.x === "vo2").every((d) => d.evidence === "weak")).toBe(true);
  });
  it("detrending turns a steady drift into a constant, which cannot correlate with anything", () => {
    const d = detrend(Array.from({ length: 100 }, (_, i) => i)).slice(28) as number[];
    expect(Math.max(...d) - Math.min(...d)).toBeLessThan(1e-9);
  });
  it("knows which pairs are related by definition", () => {
    expect(definitional("sleepScore", "totalSleep")).toBe(true);
    expect(definitional("steps", "hrv")).toBe(false);
  });
});

describe("tags and experiments", () => {
  const rand = rng(33);
  it("pairs a tag with the night that follows it", () => {
    const tagged = new Set<number>();
    for (let i = 0; i < 200; i++) if (rand() < 0.2) tagged.add(i);
    const s = makeSeries(rows(200, (i) => ({ hrv: 60 - (tagged.has(i - 1) ? 12 : 0) + (rand() - 0.5) * 8, tags: tagged.has(i) ? ["alcohol"] : undefined })));
    const t = tagImpacts(s, ["hrv"]);
    expect(t).toHaveLength(1);
    expect(t[0].outcomes[0].cmp.diff).toBeLessThan(-9);
    expect(verdictFor("hrv", t[0].outcomes[0].cmp)).toBe("worse");
  });
  it("detects a change at an experiment's start and labels direction correctly", () => {
    const s = makeSeries(rows(120, (i) => ({ latency: (i >= 80 ? 10 : 20) + (rand() - 0.5) * 6, steps: 9000 + (rand() - 0.5) * 3000 })));
    const res = experimentResult(s, addDays(START, 80), null, ["latency", "steps"])!;
    expect(res.after[0]).toBe(addDays(START, 80));
    expect(res.before[1]).toBe(addDays(START, 79));
    const lat = res.outcomes.find((o) => o.key === "latency")!;
    expect(lat.cmp.diff).toBeLessThan(-8);
    expect(verdictFor("latency", lat.cmp)).toBe("better"); // falling asleep faster is the good direction
    expect(verdictFor("steps", res.outcomes.find((o) => o.key === "steps")!.cmp)).toBe("unclear");
  });
  it("returns nothing for a start date in the future", () => {
    expect(experimentResult(makeSeries(rows(10, () => ({ hrv: 50 }))), "2030-01-01", null)).toBeNull();
  });
});

describe("streaks", () => {
  it("finds the longest run and keeps a live one alive while today is still empty", () => {
    const steps = [9000, 9000, 1000, 9000, 9000, 9000, null];
    const s = makeSeries(rows(7, (i) => (steps[i] == null ? {} : { steps: steps[i]! })), START, addDays(START, 6));
    const r = streaks(s, (i) => (s.col("steps")[i] == null ? null : s.col("steps")[i]! >= 8000));
    expect(r.best!.length).toBe(3);
    expect(r.current!.length).toBe(3);
  });
});

describe("together", () => {
  it("measures shared time in bed and who turns in first", () => {
    const a = makeSeries(rows(30, () => ({ bedStart: -60, bedEnd: 420, readiness: 80 })));
    const b = makeSeries(rows(30, () => ({ bedStart: 0, bedEnd: 450, readiness: 70 })));
    const t = together(a, b);
    expect(t.sharedBed).toBe(420);
    expect(t.bedGap).toBe(60);
    expect(t.first).toEqual({ a: 30, b: 0, together: 0 });
    expect(t.nights).toBe(30);
  });
});
