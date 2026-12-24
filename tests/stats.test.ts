import { describe, expect, it } from "vitest";
import { baselineAt, changePoints, circularStats, compare, correlate, lagged, mean, quantile, rng, rolling, sd, spearman, tTestP, trend } from "@/lib/analytics/stats";

describe("basics", () => {
  it("ignores nulls", () => {
    expect(mean([1, null, 3, undefined, NaN])).toBe(2);
    expect(sd([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(mean([])).toBeNull();
  });
  it("rolling mean respects the minimum count", () => {
    expect(rolling([1, 2, 3, 4], 2, 2)).toEqual([null, 1.5, 2.5, 3.5]);
    expect(rolling([1, null, 3], 2, 2)).toEqual([null, null, null]);
  });
  it("a baseline never includes the day it is judging", () => {
    const xs = [...Array(20).fill(10), 100];
    const b = baselineAt(xs, 20, 30)!;
    expect(b.mean).toBe(10);
    expect(b.n).toBe(20);
  });
});

describe("relationships", () => {
  it("finds a perfect line", () => {
    const c = correlate([1, 2, 3, 4, 5, 6], [3, 5, 7, 9, 11, 13])!;
    expect(c.r).toBeCloseTo(1, 10);
    expect(c.slope).toBeCloseTo(2, 10);
    expect(c.intercept).toBeCloseTo(1, 10);
    expect(c.p).toBeLessThan(1e-6);
  });
  it("t-test p-values match the tables", () => {
    expect(tTestP(2.228, 10)).toBeCloseTo(0.05, 3);
    expect(tTestP(0, 10)).toBeCloseTo(1, 6);
    expect(tTestP(-2.228, 10)).toBeCloseTo(0.05, 3);
  });
  it("spearman sees a curved but monotonic relationship as perfect", () => {
    const xs = [1, 2, 3, 4, 5, 6, 7];
    expect(spearman(xs, xs.map((x) => Math.exp(x)))!.r).toBeCloseTo(1, 10);
    expect(correlate(xs, xs.map((x) => Math.exp(x)))!.r).toBeLessThan(0.95);
  });
  it("needs at least five pairs and some variation", () => {
    expect(correlate([1, 2, 3], [1, 2, 3])).toBeNull();
    expect(correlate([1, 1, 1, 1, 1, 1], [1, 2, 3, 4, 5, 6])).toBeNull();
  });
  it("lag shifts values forward in time", () => {
    expect(lagged([1, 2, 3], 1)).toEqual([null, 1, 2]);
  });
  it("trend reports slope per step", () => {
    expect(trend([10, 12, 14, 16, 18, 20])!.perStep).toBeCloseTo(2, 10);
  });
});

describe("group comparison", () => {
  const rand = rng(7);
  const noise = (n: number, shift: number) => Array.from({ length: n }, () => shift + (rand() - 0.5) * 10);
  it("calls a large shift real and gives a sensible interval", () => {
    const c = compare(noise(40, 50), noise(40, 60))!;
    expect(c.diff).toBeGreaterThan(7);
    expect(c.p).toBeLessThan(0.01);
    expect(c.d).toBeGreaterThan(1.5);
    expect(c.ci[0]).toBeGreaterThan(5);
    expect(c.ci[1]).toBeLessThan(15);
  });
  it("does not call noise real", () => {
    expect(compare(noise(40, 50), noise(40, 50))!.p).toBeGreaterThan(0.05);
  });
  it("is deterministic", () => {
    const a = noise(30, 1), b = noise(30, 2);
    expect(compare(a, b)).toEqual(compare(a, b));
  });
  it("refuses tiny groups", () => {
    expect(compare([1, 2], [3, 4, 5])).toBeNull();
  });
});

describe("change points", () => {
  it("finds a sustained level shift near where it happened", () => {
    const rand = rng(3);
    const ys = Array.from({ length: 120 }, (_, i) => (i < 70 ? 50 : 58) + (rand() - 0.5) * 6);
    const cps = changePoints(ys);
    expect(cps).toHaveLength(1);
    expect(Math.abs(cps[0].index - 70)).toBeLessThanOrEqual(3);
    expect(cps[0].shift).toBeGreaterThan(6);
  });
  it("stays quiet on flat noise", () => {
    const rand = rng(5);
    expect(changePoints(Array.from({ length: 150 }, () => 50 + (rand() - 0.5) * 6))).toHaveLength(0);
  });
});

describe("clock times", () => {
  it("averages across midnight", () => {
    const c = circularStats([1430, 10, 1420, 20])!; // 23:50, 00:10, 23:40, 00:20
    expect(Math.min(c.mean, 1440 - c.mean)).toBeLessThan(1);
    expect(c.sd).toBeGreaterThan(10);
    expect(c.sd).toBeLessThan(25);
  });
});
