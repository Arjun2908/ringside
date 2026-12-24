import { addDays, diffDays, fmtClock, fmtDay, fmtDuration, weekday, type Day } from "../dates";
import { METRIC, METRICS, fmtMetric, type MetricKey, type Units, lc } from "../metrics";
import type { Series } from "./series";
import { isWeekendWake } from "./series";
import { baselineAt, changePoints, circularStats, compare, correlate, lagged, mean, median, present, quantile, rolling, sd, spearman, trend, type Comparison } from "./stats";

export * from "./stats";
export * from "./series";

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// ---------------------------------------------------------------------------
// Signals: where today sits against your own recent normal
// ---------------------------------------------------------------------------

export type Signal = {
  key: MetricKey;
  value: number;
  baseline: number;
  delta: number;
  pct: number | null;
  /** Standard deviations from your trailing baseline. */
  z: number | null;
  /** -1 worse than usual, +1 better than usual, 0 within your normal range or no inherent direction. */
  verdict: -1 | 0 | 1;
};

export function signalAt(s: Series, key: MetricKey, i: number, window = 30): Signal | null {
  const col = s.col(key);
  const value = col[i];
  const b = baselineAt(col, i, window);
  if (value == null || !b) return null;
  const z = b.sd > 0 ? (value - b.mean) / b.sd : null;
  const better = METRIC[key].better;
  const verdict = z == null || Math.abs(z) < 1 || better === "none" ? 0 : (z > 0) === (better === "up") ? 1 : -1;
  return { key, value, baseline: b.mean, delta: value - b.mean, pct: b.mean !== 0 ? (value - b.mean) / Math.abs(b.mean) : null, z, verdict };
}

/** Your normal range through time: trailing mean ± 1 SD at each day (today excluded from its own baseline). */
export function normalBand(col: (number | null)[], window = 30): { lo: (number | null)[]; hi: (number | null)[]; mid: (number | null)[] } {
  const lo: (number | null)[] = [], hi: (number | null)[] = [], mid: (number | null)[] = [];
  for (let i = 0; i < col.length; i++) {
    const b = baselineAt(col, i, window);
    lo.push(b ? b.mean - b.sd : null);
    hi.push(b ? b.mean + b.sd : null);
    mid.push(b ? b.mean : null);
  }
  return { lo, hi, mid };
}

/**
 * Each day's deviation from its own trailing 28-day mean. Two metrics that both drift over
 * months (fitness, seasons) correlate for no interesting reason; comparing deviations asks
 * the useful question instead: on days when X was unusual, was Y unusual too?
 */
export function detrend(col: (number | null)[], window = 28): (number | null)[] {
  return col.map((v, i) => {
    const b = baselineAt(col, i, window, 12);
    return v != null && b ? v - b.mean : null;
  });
}

// ---------------------------------------------------------------------------
// Sleep need, debt, regularity
// ---------------------------------------------------------------------------

/**
 * Estimate how much sleep you personally need: your typical sleep on the nights that
 * preceded your better-recovered days. Bounded to a plausible adult range.
 */
export function estimateSleepNeed(s: Series): { minutes: number; basis: "data" | "default"; nights: number } {
  const total = s.col("totalSleep");
  const ready = s.col("readiness");
  const cut = quantile(ready, 0.6);
  const good = total.filter((t, i) => t != null && cut != null && (ready[i] ?? -1) >= cut) as number[];
  if (good.length < 21) return { minutes: 480, basis: "default", nights: good.length };
  return { minutes: Math.round(clamp(quantile(good, 0.6)!, 420, 555) / 5) * 5, basis: "data", nights: good.length };
}

export type DebtPoint = { day: Day; slept: number | null; balance: number | null; debt: number | null };

/**
 * Rolling sleep ledger. Each night adds (need − slept, naps included) to a running balance.
 * A long night repays at most 90 minutes, and the balance fades 15% a day, because one long
 * lie-in does not erase a bad week and last month's shortfall no longer matters.
 */
export function sleepDebt(s: Series, need: number): DebtPoint[] {
  const total = s.col("totalSleep");
  const naps = s.col("napMin");
  let debt = 0;
  let seen = false;
  return s.days.map((day, i) => {
    const t = total[i];
    if (t == null) {
      debt *= 0.85;
      return { day, slept: null, balance: null, debt: seen ? Math.round(debt) : null };
    }
    seen = true;
    const slept = t + (naps[i] ?? 0);
    const balance = clamp(need - slept, -90, 600);
    debt = Math.max(0, debt * 0.85 + balance);
    return { day, slept, balance: need - slept, debt: Math.round(debt) };
  });
}

export type Regularity = {
  bedSd: number | null;
  wakeSd: number | null;
  midSd: number | null;
  bedMean: number | null;
  wakeMean: number | null;
  /** Sleep Regularity Index, 0–100: chance you are in the same state (asleep/awake) at the same clock time on consecutive days. */
  sri: number | null;
  nights: number;
};

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

export function regularity(s: Series, endIndex = s.days.length - 1, window = 28): Regularity {
  const lo = Math.max(0, endIndex - window + 1);
  const bed = s.col("bedStart").slice(lo, endIndex + 1);
  const wake = s.col("bedEnd").slice(lo, endIndex + 1);
  const mid = s.col("midpoint").slice(lo, endIndex + 1);
  const cb = circularStats(bed), cw = circularStats(wake), cm = circularStats(mid);
  let same = 0, pairs = 0;
  for (let i = 1; i < bed.length; i++) {
    const a0 = bed[i - 1], a1 = wake[i - 1], b0 = bed[i], b1 = wake[i];
    if (a0 == null || a1 == null || b0 == null || b1 == null) continue;
    const both = overlap(a0, a1, b0, b1);
    const either = a1 - a0 + (b1 - b0) - both;
    same += 1440 - (either - both);
    pairs += 1440;
  }
  return {
    bedSd: cb?.sd ?? null,
    wakeSd: cw?.sd ?? null,
    midSd: cm?.sd ?? null,
    bedMean: cb ? (cb.mean > 720 ? cb.mean - 1440 : cb.mean) : null,
    wakeMean: cw?.mean ?? null,
    sri: pairs ? Math.round(clamp(-100 + (200 * same) / pairs, 0, 100)) : null,
    nights: present(bed).length,
  };
}

/** Difference between when you sleep on free days and on work days. Positive = later on weekends. */
export function socialJetLag(s: Series, endIndex = s.days.length - 1, window = 84) {
  const lo = Math.max(0, endIndex - window + 1);
  const mid = s.col("midpoint");
  const free: number[] = [], work: number[] = [];
  for (let i = lo; i <= endIndex; i++) {
    const m = mid[i];
    if (m == null) continue;
    (isWeekendWake(s.days[i]) ? free : work).push(m);
  }
  if (free.length < 3 || work.length < 6) return null;
  return { minutes: Math.round(mean(free)! - mean(work)!), freeMid: mean(free)!, workMid: mean(work)!, freeNights: free.length, workNights: work.length };
}

export type BedtimeBin = { from: number; to: number; n: number; values: Partial<Record<MetricKey, number>> };

/** Group nights by bedtime (30-minute bins) and average how the night and next day went. */
export function bedtimeBins(s: Series, outcomes: MetricKey[] = ["sleepScore", "readiness", "hrv", "totalSleep", "efficiency"], minNights = 6): BedtimeBin[] {
  const bed = s.col("bedStart");
  const groups = new Map<number, number[]>();
  bed.forEach((b, i) => {
    if (b == null) return;
    const bin = Math.floor(b / 30) * 30;
    (groups.get(bin) ?? groups.set(bin, []).get(bin)!).push(i);
  });
  return [...groups.entries()]
    .filter(([, idx]) => idx.length >= minNights)
    .sort((a, b) => a[0] - b[0])
    .map(([from, idx]) => ({
      from,
      to: from + 30,
      n: idx.length,
      values: Object.fromEntries(outcomes.map((k) => [k, mean(idx.map((i) => s.col(k)[i]))]).filter(([, v]) => v != null)),
    }));
}

// ---------------------------------------------------------------------------
// Profiles: weekday, month, load
// ---------------------------------------------------------------------------

export function weekdayProfile(s: Series, key: MetricKey): { weekday: number; mean: number | null; n: number }[] {
  const col = s.col(key);
  return Array.from({ length: 7 }, (_, w) => {
    const v = col.filter((x, i) => x != null && weekday(s.days[i]) === w);
    return { weekday: w, mean: mean(v), n: v.length };
  });
}

export function monthProfile(s: Series, key: MetricKey): { month: number; mean: number | null; n: number }[] {
  const col = s.col(key);
  return Array.from({ length: 12 }, (_, m) => {
    const v = col.filter((x, i) => x != null && Number(s.days[i].slice(5, 7)) - 1 === m);
    return { month: m, mean: mean(v), n: v.length };
  });
}

/** Mean per calendar month across the whole history, for year-over-year lines. */
export function monthlyMeans(s: Series, key: MetricKey): { month: string; mean: number; n: number }[] {
  const col = s.col(key);
  const groups = new Map<string, number[]>();
  col.forEach((v, i) => {
    if (v == null) return;
    const k = s.days[i].slice(0, 7);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(v);
  });
  return [...groups.entries()].map(([month, v]) => ({ month, mean: mean(v)!, n: v.length }));
}

/** Acute (7-day) vs chronic (28-day) activity load. Around 0.8–1.3 is steady; well above is a spike. */
export function loadRatio(s: Series): (number | null)[] {
  const cal = s.col("activeCal");
  const acute = rolling(cal, 7, 5);
  const chronic = rolling(cal, 28, 18);
  return acute.map((a, i) => (a != null && chronic[i] ? a / chronic[i]! : null));
}

/** 7-day coefficient of variation of HRV (%). Lower and steadier usually tracks with better adaptation. */
export function hrvCv(s: Series): (number | null)[] {
  const h = s.col("hrv");
  return h.map((_, i) => {
    const w = present(h.slice(Math.max(0, i - 6), i + 1));
    if (w.length < 5) return null;
    const m = mean(w)!;
    return m > 0 ? ((sd(w) ?? 0) / m) * 100 : null;
  });
}

// ---------------------------------------------------------------------------
// Drivers: what moves with what
// ---------------------------------------------------------------------------

/** Pairs that are related by definition, so a correlation between them teaches nothing. */
const FAMILY: MetricKey[][] = [
  ["sleepScore", "totalSleep", "timeInBed", "deep", "rem", "light", "awake", "efficiency", "latency", "restless"],
  ["bedStart", "bedEnd", "midpoint", "timeInBed", "totalSleep"],
  ["readiness", "hrv", "lowHr", "sleepHr", "tempDev", "tempTrend", "sleepScore"],
  ["hrv", "lowHr", "sleepHr", "lowHrAt", "dayHr", "breath"],
  ["activityScore", "steps", "activeCal", "totalCal", "walkEqKm", "highMin", "medMin", "lowMin", "sedentaryMin", "inactivityAlerts", "workoutMin", "workoutCount"],
  ["stressMin", "recoveryMin", "resilience"],
  ["tempDev", "tempTrend"],
];
export function definitional(a: MetricKey, b: MetricKey): boolean {
  return a === b || FAMILY.some((f) => f.includes(a) && f.includes(b));
}

export type Driver = {
  x: MetricKey;
  y: MetricKey;
  /** 0 = same day, 1 = x is from the day before y. */
  lag: number;
  r: number;
  n: number;
  p: number;
  /** p-value after correcting for how many pairs were tested. */
  pAdj: number;
  evidence: "strong" | "moderate" | "weak";
  definitional: boolean;
  /** Expected change in y for a one-standard-deviation rise in x. */
  effect: number;
};

/**
 * Rank what moves with `target`. Uses rank correlation so one wild day cannot fake a pattern,
 * and corrects p-values for the number of comparisons, since testing forty pairs will always
 * turn up a few "significant" flukes.
 */
export function drivers(s: Series, target: MetricKey, candidates: MetricKey[] = METRICS.map((m) => m.key), lags = [0, 1], minN = 30): Driver[] {
  const y = detrend(s.col(target));
  const out: Omit<Driver, "pAdj" | "evidence">[] = [];
  for (const x of candidates) {
    if (x === target) continue;
    const dx = detrend(s.col(x));
    for (const lag of lags) {
      const xs = lag ? lagged(dx, lag) : dx;
      const c = spearman(xs, y);
      if (!c || c.n < minN) continue;
      const lin = correlate(xs, y);
      const sx = sd(xs);
      out.push({ x, y: target, lag, r: c.r, n: c.n, p: c.p, definitional: lag === 0 && definitional(x, target), effect: lin && sx ? lin.slope * sx : 0 });
    }
  }
  const tests = Math.max(1, out.length);
  return out
    .map((d) => {
      const pAdj = Math.min(1, d.p * tests);
      const evidence: Driver["evidence"] = pAdj < 0.01 && Math.abs(d.r) >= 0.2 ? "strong" : pAdj < 0.05 && Math.abs(d.r) >= 0.15 ? "moderate" : "weak";
      return { ...d, pAdj, evidence };
    })
    .sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
}

export function correlationMatrix(s: Series, keys: MetricKey[], lag = 0): { keys: MetricKey[]; cells: ({ r: number; n: number; p: number } | null)[][] } {
  const cols = keys.map((k) => detrend(s.col(k)));
  return {
    keys,
    cells: keys.map((_, i) =>
      keys.map((__, j) => {
        if (i === j) return { r: 1, n: present(cols[i]).length, p: 0 };
        const c = spearman(lag ? lagged(cols[j], lag) : cols[j], cols[i]);
        return c && c.n >= 20 ? { r: c.r, n: c.n, p: c.p } : null;
      }),
    ),
  };
}

// ---------------------------------------------------------------------------
// Tags and experiments
// ---------------------------------------------------------------------------

export const NIGHT_OUTCOMES: MetricKey[] = ["hrv", "lowHr", "totalSleep", "deep", "rem", "efficiency", "latency", "sleepScore", "readiness", "lowHrAt"];

export type TagImpact = { tag: string; days: number; outcomes: { key: MetricKey; cmp: Comparison }[] };

/**
 * For each tag: how does the night after a tagged day differ from the night after an untagged one?
 * A tag logged on Tuesday is matched to the sleep you woke from on Wednesday.
 */
export function tagImpacts(s: Series, outcomes: MetricKey[] = NIGHT_OUTCOMES, minDays = 5): TagImpact[] {
  const tagged = new Map<string, Set<number>>();
  s.rows.forEach((r, i) => r?.tags?.forEach((t) => (tagged.get(t) ?? tagged.set(t, new Set()).get(t)!).add(i)));
  const res: TagImpact[] = [];
  for (const [tag, idx] of tagged) {
    if (idx.size < minDays) continue;
    const outs = outcomes
      .map((key) => {
        const col = s.col(key);
        const withTag: number[] = [], without: number[] = [];
        for (let i = 0; i < s.days.length - 1; i++) {
          const v = col[i + 1];
          if (v == null || !s.rows[i]) continue;
          (idx.has(i) ? withTag : without).push(v);
        }
        const cmp = compare(without, withTag, { seed: tag.length * 7919 + key.length });
        return cmp ? { key, cmp } : null;
      })
      .filter((x): x is { key: MetricKey; cmp: Comparison } => x != null);
    if (outs.length) res.push({ tag, days: idx.size, outcomes: outs });
  }
  return res.sort((a, b) => b.days - a.days);
}

export const EXPERIMENT_OUTCOMES: MetricKey[] = ["totalSleep", "sleepScore", "efficiency", "latency", "deep", "rem", "bedStart", "hrv", "lowHr", "readiness", "stressMin", "recoveryMin", "steps", "activeCal"];

export type ExperimentResult = { before: [Day, Day]; after: [Day, Day]; outcomes: { key: MetricKey; cmp: Comparison }[] };

/** Before/after around a start date. Equal-length windows; the "after" window stops at `endDay` or today. */
export function experimentResult(s: Series, startDay: Day, endDay: Day | null, outcomes: MetricKey[] = EXPERIMENT_OUTCOMES, maxWindow = 56): ExperimentResult | null {
  const last = s.days[s.days.length - 1];
  if (!last || startDay > last) return null;
  const afterEnd = endDay && endDay < last ? endDay : last;
  const len = clamp(diffDays(afterEnd, startDay) + 1, 1, maxWindow);
  const after: [Day, Day] = [startDay, addDays(startDay, len - 1)];
  const before: [Day, Day] = [addDays(startDay, -Math.max(len, 14)), addDays(startDay, -1)];
  const pick = (key: MetricKey, [a, b]: [Day, Day]) => s.col(key).filter((_, i) => s.days[i] >= a && s.days[i] <= b);
  const outs = outcomes
    .map((key) => {
      const cmp = compare(pick(key, before), pick(key, after), { seed: key.length * 104729 + len });
      return cmp ? { key, cmp } : null;
    })
    .filter((x): x is { key: MetricKey; cmp: Comparison } => x != null);
  return { before, after, outcomes: outs };
}

/** Did the change help? Combines direction of "good" with whether the gap is distinguishable from noise. */
export function verdictFor(key: MetricKey, cmp: Comparison): "better" | "worse" | "unclear" | "changed" {
  if (cmp.p > 0.1 || Math.abs(cmp.d) < 0.2) return "unclear";
  const better = METRIC[key].better;
  if (better === "none") return "changed";
  return cmp.diff > 0 === (better === "up") ? "better" : "worse";
}

// ---------------------------------------------------------------------------
// Period summaries, records, streaks
// ---------------------------------------------------------------------------

export function periodMean(s: Series, key: MetricKey, from: Day, to: Day): { mean: number | null; n: number; total: number } {
  const v = s.col(key).filter((x, i) => x != null && s.days[i] >= from && s.days[i] <= to) as number[];
  return { mean: mean(v), n: v.length, total: v.reduce((a, b) => a + b, 0) };
}

export type RecordEntry = { key: MetricKey; kind: "high" | "low"; value: number; day: Day };

export function records(s: Series, keys: MetricKey[]): RecordEntry[] {
  const out: RecordEntry[] = [];
  for (const key of keys) {
    const col = s.col(key);
    let hi = -1, lo = -1;
    col.forEach((v, i) => {
      if (v == null) return;
      if (hi < 0 || v > col[hi]!) hi = i;
      if (lo < 0 || v < col[lo]!) lo = i;
    });
    if (hi < 0) continue;
    const better = METRIC[key].better;
    if (better !== "down") out.push({ key, kind: "high", value: col[hi]!, day: s.days[hi] });
    if (better !== "up") out.push({ key, kind: "low", value: col[lo]!, day: s.days[lo] });
  }
  return out;
}

export type Streak = { length: number; start: Day; end: Day };

/** Longest and current run of consecutive days satisfying `test`. A missing day breaks the run. */
export function streaks(s: Series, test: (i: number) => boolean | null): { best: Streak | null; current: Streak | null } {
  let best: Streak | null = null;
  let run = 0;
  let start = 0;
  for (let i = 0; i < s.days.length; i++) {
    if (test(i)) {
      if (run === 0) start = i;
      run++;
      if (!best || run > best.length) best = { length: run, start: s.days[start], end: s.days[i] };
    } else run = 0;
  }
  // The newest day may simply not have synced yet; do not let that end a live streak.
  let end = s.days.length - 1;
  if (end >= 0 && test(end) == null) end--;
  let cur = 0;
  for (let i = end; i >= 0 && test(i); i--) cur++;
  return { best, current: cur > 0 ? { length: cur, start: s.days[end - cur + 1], end: s.days[end] } : null };
}

// ---------------------------------------------------------------------------
// The insight feed: plain-language observations, computed by rule
// ---------------------------------------------------------------------------

export type Insight = {
  id: string;
  /** "watch" = worth a look, "good" = going well, "note" = neutral observation. */
  tone: "watch" | "good" | "note";
  title: string;
  body: string;
  href?: string;
  weight: number;
};

const pctText = (p: number) => `${Math.abs(Math.round(p * 100))}%`;

export function insightFeed(s: Series, units: Units, need: number, i = s.days.length - 1): Insight[] {
  const out: Insight[] = [];
  if (i < 0) return out;
  const day = s.days[i];

  const hrv = signalAt(s, "hrv", i);
  const rhr = signalAt(s, "lowHr", i);
  const temp = s.col("tempDev")[i];
  if (hrv?.z != null && rhr?.z != null && hrv.z <= -1.3 && rhr.z >= 1.3) {
    const hot = temp != null && temp >= 0.4;
    out.push({
      id: "strain",
      tone: "watch",
      title: hot ? "Your body is working on something" : "Recovery signals are both off",
      body: `Overnight HRV is ${pctText(hrv.pct ?? 0)} under your 30-day normal and your lowest heart rate is ${fmtMetric("lowHr", rhr.delta, units, { delta: true })} above it${hot ? `, with skin temperature ${fmtMetric("tempDev", temp, units)} from baseline` : ""}. When these move together it usually means strain: a hard day, short sleep, alcohol, or something coming on.`,
      href: "/recovery",
      weight: 95,
    });
  } else if (hrv?.z != null && hrv.z <= -1.5) {
    let run = 0;
    for (let k = i; k >= 0 && (signalAt(s, "hrv", k)?.z ?? 0) <= -1; k--) run++;
    out.push({
      id: "hrv-low",
      tone: "watch",
      title: run >= 3 ? `HRV has been low for ${run} nights` : "HRV dipped last night",
      body: `${fmtMetric("hrv", hrv.value, units)} against a 30-day normal of ${fmtMetric("hrv", hrv.baseline, units)}.`,
      href: "/recovery",
      weight: 70 + run * 3,
    });
  } else if (hrv?.z != null && hrv.z >= 1.5) {
    out.push({ id: "hrv-high", tone: "good", title: "HRV is well above your normal", body: `${fmtMetric("hrv", hrv.value, units)}, ${pctText(hrv.pct ?? 0)} over your 30-day baseline.`, href: "/recovery", weight: 55 });
  }

  if (temp != null && temp >= 0.5 && (s.col("tempDev")[i - 1] ?? 0) >= 0.4 && !out.some((o) => o.id === "strain")) {
    out.push({ id: "temp", tone: "watch", title: "Temperature has run high two nights in a row", body: `${fmtMetric("tempDev", temp, units)} from your baseline last night.`, href: "/recovery", weight: 80 });
  }

  const debt = sleepDebt(s, need)[i]?.debt;
  if (debt != null && debt >= 150) {
    out.push({ id: "debt", tone: "watch", title: `You are carrying about ${fmtDuration(debt)} of sleep debt`, body: `Measured against your need of ${fmtDuration(need)} a night, with older nights fading out.`, href: "/sleep", weight: 60 + Math.min(25, debt / 20) });
  } else if (debt != null && debt <= 20 && i > 14) {
    out.push({ id: "debt-clear", tone: "good", title: "No meaningful sleep debt", body: `You have been meeting your need of ${fmtDuration(need)} a night.`, href: "/sleep", weight: 30 });
  }

  const bed = s.col("bedStart").slice(Math.max(0, i - 13), i + 1);
  const drift = trend(bed);
  if (drift && drift.n >= 9 && drift.p < 0.05 && Math.abs(drift.perStep * 13) >= 25) {
    const later = drift.perStep > 0;
    out.push({
      id: "bed-drift",
      tone: later ? "watch" : "note",
      title: `Bedtime has drifted ${fmtDuration(Math.abs(drift.perStep * 13))} ${later ? "later" : "earlier"} over two weeks`,
      body: `From around ${fmtClock(drift.intercept)} to around ${fmtClock(drift.intercept + drift.perStep * (bed.length - 1))}.`,
      href: "/sleep",
      weight: 50,
    });
  }

  const reg = regularity(s, i, 14);
  if (reg.sri != null && reg.nights >= 10 && reg.sri >= 85) {
    out.push({ id: "regular", tone: "good", title: "Your sleep timing is very consistent", body: `Regularity index ${reg.sri} over the last two weeks; bedtime varies by about ${fmtDuration(reg.bedSd ?? 0)}.`, href: "/sleep", weight: 25 });
  } else if (reg.sri != null && reg.nights >= 10 && reg.sri < 65) {
    out.push({ id: "irregular", tone: "watch", title: "Sleep timing has been all over the place", body: `Regularity index ${reg.sri} over the last two weeks; bedtime swings by about ${fmtDuration(reg.bedSd ?? 0)} night to night.`, href: "/sleep", weight: 45 });
  }

  const stress = s.col("stressMin");
  const rest = s.col("recoveryMin");
  let heavy = 0;
  for (let k = i; k >= 0 && stress[k] != null && rest[k] != null && stress[k]! > rest[k]! * 1.5 && stress[k]! >= 90; k--) heavy++;
  if (heavy >= 3) {
    out.push({ id: "stress-run", tone: "watch", title: `${heavy} days in a row with far more stressed than restored time`, body: `Yesterday: ${fmtDuration(stress[i]!)} stressed, ${fmtDuration(rest[i]!)} restored.`, href: "/stress", weight: 65 });
  }

  const lr = loadRatio(s)[i];
  if (lr != null && lr >= 1.5) {
    out.push({ id: "load", tone: "watch", title: "Activity has spiked against your usual load", body: `This week's active calories are ${lr.toFixed(1)}× your four-week average. Big jumps are where recovery tends to lag.`, href: "/activity", weight: 58 });
  }

  // One learned relationship, picked from the strongest non-obvious driver of sleep or HRV.
  for (const target of ["hrv", "totalSleep"] as MetricKey[]) {
    const top = drivers(s, target, ["steps", "activeCal", "stressMin", "recoveryMin", "bedStart", "workoutMin", "highMin", "sedentaryMin", "latency", "tempDev"], [0, 1]).find(
      (d) => !d.definitional && d.evidence !== "weak",
    );
    if (top) {
      const dir = top.r > 0 ? "higher" : "lower";
      const when = top.lag ? "the day before" : "that day";
      out.push({
        id: `driver-${target}`,
        tone: "note",
        title: `${METRIC[target].label} tends to be ${dir} when ${lc(top.x)} is up ${when}`,
        body: `Across ${top.n} days the two move together (rank correlation ${top.r.toFixed(2)}). A typical swing in ${lc(top.x)} goes with ${fmtMetric(target, top.effect, units, { delta: true })}. A pattern, not proof of cause.`,
        href: `/lab?y=${target}&x=${top.x}&lag=${top.lag}`,
        weight: 35,
      });
      break;
    }
  }

  const cps = changePoints(s.col("hrv").slice(Math.max(0, i - 179), i + 1), { minSegment: 14, minZ: 4.5, maxPoints: 1 });
  if (cps.length) {
    const cp = cps[0];
    const when = s.days[Math.max(0, i - 179) + cp.index];
    if (diffDays(day, when) <= 60) {
      out.push({
        id: "hrv-shift",
        tone: cp.shift > 0 ? "good" : "watch",
        title: `Your HRV settled at a ${cp.shift > 0 ? "higher" : "lower"} level around ${fmtDay(when)}`,
        body: `It averaged ${fmtMetric("hrv", cp.before, units)} before and ${fmtMetric("hrv", cp.after, units)} since. Worth asking what changed then.`,
        href: "/trends?m=hrv&range=180",
        weight: 48,
      });
    }
  }

  return out.sort((a, b) => b.weight - a.weight);
}

// ---------------------------------------------------------------------------
// Together: two people, side by side
// ---------------------------------------------------------------------------

export type Togetherness = {
  nights: number;
  /** Average minutes per night that both were in bed at the same time. */
  sharedBed: number | null;
  /** b's bedtime minus a's. Positive = b goes to bed later. */
  bedGap: number | null;
  wakeGap: number | null;
  /** Share of nights each went to bed first (ties within 10 minutes count as together). */
  first: { a: number; b: number; together: number };
  sync: { key: MetricKey; r: number; n: number; p: number }[];
  /** Days both were at or above their own median readiness. */
  bothGood: number;
  bothRough: number;
  days: number;
};

export function together(a: Series, b: Series): Togetherness {
  const n = Math.min(a.days.length, b.days.length);
  const shared: number[] = [], bedGap: number[] = [], wakeGap: number[] = [];
  const first = { a: 0, b: 0, together: 0 };
  const aS = a.col("bedStart"), aE = a.col("bedEnd"), bS = b.col("bedStart"), bE = b.col("bedEnd");
  for (let i = 0; i < n; i++) {
    if (aS[i] == null || aE[i] == null || bS[i] == null || bE[i] == null) continue;
    shared.push(overlap(aS[i]!, aE[i]!, bS[i]!, bE[i]!));
    const g = bS[i]! - aS[i]!;
    bedGap.push(g);
    wakeGap.push(bE[i]! - aE[i]!);
    if (Math.abs(g) <= 10) first.together++;
    else if (g > 0) first.a++;
    else first.b++;
  }
  const sync = (["sleepScore", "totalSleep", "readiness", "hrv", "stressMin", "steps", "bedStart"] as MetricKey[])
    .map((key) => {
      const c = spearman(a.col(key), b.col(key));
      return c && c.n >= 20 ? { key, r: c.r, n: c.n, p: c.p } : null;
    })
    .filter((x): x is { key: MetricKey; r: number; n: number; p: number } => x != null);
  const ra = a.col("readiness"), rb = b.col("readiness");
  const ma = median(ra), mb = median(rb);
  const qa = quantile(ra, 0.25), qb = quantile(rb, 0.25);
  let bothGood = 0, bothRough = 0, days = 0;
  for (let i = 0; i < n; i++) {
    if (ra[i] == null || rb[i] == null) continue;
    days++;
    if (ra[i]! >= ma! && rb[i]! >= mb!) bothGood++;
    if (ra[i]! <= qa! && rb[i]! <= qb!) bothRough++;
  }
  return { nights: shared.length, sharedBed: mean(shared), bedGap: mean(bedGap), wakeGap: mean(wakeGap), first, sync, bothGood, bothRough, days };
}
