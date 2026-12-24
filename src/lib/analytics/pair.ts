import { METRIC, type MetricKey } from "../metrics";
import type { WorkoutDoc } from "../oura/types";
import { detrend, signalAt, sleepDebt } from "./index";
import type { Series } from "./series";
import { circularStats, mean, median, quantile, spearman } from "./stats";

/**
 * Statistics about two people at once. Everything here takes two Series that the caller
 * has already filtered to what each person agreed to share; nothing reads the database.
 * "a" is the person looking at the screen, "b" is their partner.
 */

type Num = number | null;
export type Who = "a" | "b";

const NIGHT = new Set<MetricKey>(["sleepScore", "totalSleep", "efficiency", "restless", "awake", "bedStart", "bedEnd", "latency", "readiness", "hrv", "lowHr", "deep", "rem"]);
const isNight = (k: MetricKey) => NIGHT.has(k);

// ---------------------------------------------------------------------------------------
// How one person's days go with the other's
// ---------------------------------------------------------------------------------------

export type CrossEffect = {
  /** Whose number is the "when" side. */
  from: Who;
  cause: MetricKey;
  effect: MetricKey;
  /** 1 when the cause is a daytime number and the effect is the night that follows it. */
  lag: 0 | 1;
  r: number;
  n: number;
  /** Bonferroni-adjusted. */
  p: number;
  /** Effect on the other person's raw number: top quarter of the cause minus bottom quarter. */
  diff: number | null;
};

const CAUSES: MetricKey[] = ["bedStart", "totalSleep", "restless", "awake", "stressMin", "workoutMin", "steps"];
const EFFECTS: MetricKey[] = ["totalSleep", "efficiency", "restless", "bedStart", "readiness", "hrv", "stressMin"];

const shift = (col: Num[], lag: number): Num[] => (lag ? [...Array<Num>(lag).fill(null), ...col.slice(0, col.length - lag)] : col);

/**
 * Does one person's day tend to go with the other's night (or the reverse)? Rank correlations
 * on 28-day-detrended series, so two people drifting together over months do not count, with
 * a Bonferroni correction for every pair tried. A pattern, never proof of cause.
 */
export function crossEffects(a: Series, b: Series, opts: { minN?: number; allow?: (who: Who, key: MetricKey) => boolean } = {}): CrossEffect[] {
  const minN = opts.minN ?? 40;
  const allow = opts.allow ?? (() => true);
  const found: CrossEffect[] = [];
  let tests = 0;
  for (const from of ["b", "a"] as Who[]) {
    const src = from === "a" ? a : b;
    const dst = from === "a" ? b : a;
    const to: Who = from === "a" ? "b" : "a";
    for (const cause of CAUSES) {
      if (!allow(from, cause)) continue;
      for (const effect of EFFECTS) {
        if (effect === cause || !allow(to, effect)) continue;
        const lag: 0 | 1 = !isNight(cause) && isNight(effect) ? 1 : 0;
        const x = shift(src.col(cause), lag);
        const y = dst.col(effect);
        const c = spearman(shift(detrend(src.col(cause)), lag), detrend(y));
        if (!c || c.n < minN) continue;
        tests++;
        const hiCut = quantile(x, 0.75), loCut = quantile(x, 0.25);
        const hi: number[] = [], lo: number[] = [];
        for (let i = 0; i < y.length; i++) {
          if (x[i] == null || y[i] == null || hiCut == null || loCut == null) continue;
          if (x[i]! >= hiCut) hi.push(y[i]!);
          else if (x[i]! <= loCut) lo.push(y[i]!);
        }
        const mh = mean(hi), ml = mean(lo);
        found.push({ from, cause, effect, lag, r: c.r, n: c.n, p: c.p, diff: mh != null && ml != null && hi.length >= 8 && lo.length >= 8 ? mh - ml : null });
      }
    }
  }
  return found
    .map((f) => ({ ...f, p: Math.min(1, f.p * Math.max(1, tests)) }))
    .filter((f) => f.p < 0.05 && Math.abs(f.r) >= 0.15)
    .sort((p, q) => Math.abs(q.r) - Math.abs(p.r));
}

// ---------------------------------------------------------------------------------------
// Today, read for two
// ---------------------------------------------------------------------------------------

export type PersonState = {
  readiness: number | null;
  /** Readiness against this person's own 30-day normal. */
  delta: number | null;
  /** HRV well down and resting heart rate well up on the same night. */
  runDown: boolean;
  /** Run down with skin temperature also up by half a degree C or more. */
  feverish: boolean;
  shortNight: boolean;
  debt: number | null;
  good: boolean;
};

export function personState(s: Series, i: number, need: number): PersonState {
  const r = signalAt(s, "readiness", i);
  const hrv = signalAt(s, "hrv", i);
  const rhr = signalAt(s, "lowHr", i);
  const temp = s.col("tempDev")[i];
  const total = s.col("totalSleep")[i];
  const runDown = hrv?.z != null && rhr?.z != null && hrv.z <= -1 && rhr.z >= 1;
  return {
    readiness: s.col("readiness")[i] ?? null,
    delta: r ? r.delta : null,
    runDown,
    feverish: runDown && temp != null && temp >= 0.5,
    shortNight: total != null && total < need - 60,
    debt: sleepDebt(s, need)[i]?.debt ?? null,
    good: r != null && r.delta >= 0 && !runDown,
  };
}

export type PairRead = { tone: "good" | "watch" | "note"; plan: string; notes: string[] };

/** One plain sentence about the day for the two of you, from fixed rules. */
export function pairRead(me: PersonState, them: PersonState | null, name: string): PairRead {
  const low = (p: PersonState) => p.runDown || p.shortNight || (p.delta != null && p.delta <= -8);
  const why = (p: PersonState, subject: "you" | "they") => {
    const bits: string[] = [];
    if (p.feverish) bits.push("temperature is up");
    if (p.runDown) bits.push(subject === "you" ? "HRV is well under your normal with heart rate up" : "HRV is well under normal with heart rate up");
    else if (p.shortNight) bits.push("a short night");
    else if (p.delta != null && p.delta <= -8) bits.push(`readiness is ${Math.abs(Math.round(p.delta))} under normal`);
    return bits.join(" and ");
  };
  const notes: string[] = [];
  if (me.debt != null && me.debt >= 180) notes.push(`You are carrying ${Math.round(me.debt / 60)}h of sleep debt.`);
  if (them?.debt != null && them.debt >= 180) notes.push(`${name} is carrying ${Math.round(them.debt / 60)}h of sleep debt.`);
  if (!them) return { tone: low(me) ? "watch" : "note", plan: low(me) ? `You are running low today: ${why(me, "you")}.` : "You are in ordinary shape today.", notes };
  const ml = low(me), tl = low(them);
  if (ml && tl) return { tone: "watch", plan: "You are both short on recovery. Make tonight an early one.", notes };
  if (tl) return { tone: "watch", plan: `${name} is running low today: ${why(them, "they")}. Take some of the load where you can.`, notes };
  if (ml) return { tone: "watch", plan: `You are running low today: ${why(me, "you")}. Worth saying so to ${name}.`, notes };
  if (me.good && them.good) return { tone: "good", plan: "You are both in good shape. A good day for something demanding together.", notes };
  return { tone: "note", plan: "An ordinary day for both of you.", notes };
}

// ---------------------------------------------------------------------------------------
// A bedtime that works for both
// ---------------------------------------------------------------------------------------

export type BedPlan = { lightsOut: number; usual: number | null; wake: number } | null;

/** When to turn the lights out to get a full night before the usual wake time, from the last two weeks. */
export function bedPlan(s: Series, need: number, upTo: number): BedPlan {
  const from = Math.max(0, upTo - 13);
  const wake = circularStats(s.col("bedEnd").slice(from, upTo + 1));
  if (!wake || wake.n < 5) return null;
  const latency = mean(s.col("latency").slice(from, upTo + 1)) ?? 15;
  const usual = circularStats(s.col("bedStart").slice(from, upTo + 1));
  const norm = (m: number) => (m > 720 ? m - 1440 : m); // minutes relative to midnight
  return { lightsOut: norm(wake.mean) - need - latency, usual: usual ? norm(usual.mean) : null, wake: wake.mean };
}

// ---------------------------------------------------------------------------------------
// Streaks, records, head to head
// ---------------------------------------------------------------------------------------

const overlap = (aS: number, aE: number, bS: number, bE: number) => Math.max(0, Math.min(aE, bE) - Math.max(aS, bS));

function runs(flags: (boolean | null)[]): { current: number; best: number } {
  let best = 0, run = 0;
  for (const f of flags) {
    run = f ? run + 1 : 0;
    best = Math.max(best, run);
  }
  // The latest day may simply not have synced yet; it should not break a live streak.
  let end = flags.length - 1;
  while (end >= 0 && flags[end] == null) end--;
  let current = 0;
  for (let i = end; i >= 0 && flags[i]; i--) current++;
  return { current, best };
}

export type PairStreak = { id: string; label: string; current: number; best: number };

export function pairStreaks(a: Series, b: Series, stepGoal: number): PairStreak[] {
  const n = Math.min(a.days.length, b.days.length);
  const both = (f: (i: number) => boolean | null) => Array.from({ length: n }, (_, i) => f(i));
  const aS = a.col("bedStart"), aE = a.col("bedEnd"), bS = b.col("bedStart"), bE = b.col("bedEnd");
  const ma = median(a.col("readiness")), mb = median(b.col("readiness"));
  const out: PairStreak[] = [];
  const add = (id: string, label: string, flags: (boolean | null)[]) => {
    if (flags.some((f) => f != null)) out.push({ id, label, ...runs(flags) });
  };
  add("nights", "Nights in bed together for 5h or more", both((i) => (aS[i] == null || aE[i] == null || bS[i] == null || bE[i] == null ? null : overlap(aS[i]!, aE[i]!, bS[i]!, bE[i]!) >= 300)));
  add("steps", `Days you both reached ${stepGoal.toLocaleString("en-US")} steps`, both((i) => (a.col("steps")[i] == null || b.col("steps")[i] == null ? null : a.col("steps")[i]! >= stepGoal && b.col("steps")[i]! >= stepGoal)));
  add("ready", "Days you both woke above your own normal", both((i) => (a.col("readiness")[i] == null || b.col("readiness")[i] == null || ma == null || mb == null ? null : a.col("readiness")[i]! >= ma && b.col("readiness")[i]! >= mb)));
  return out;
}

export type PairRecord = { id: string; label: string; value: number; day: string };

export function pairRecords(a: Series, b: Series): PairRecord[] {
  const n = Math.min(a.days.length, b.days.length);
  const best = (id: string, label: string, f: (i: number) => number | null): PairRecord | null => {
    let top: PairRecord | null = null;
    for (let i = 0; i < n; i++) {
      const v = f(i);
      if (v != null && (!top || v > top.value)) top = { id, label, value: v, day: a.days[i] };
    }
    return top;
  };
  const aS = a.col("bedStart"), aE = a.col("bedEnd"), bS = b.col("bedStart"), bE = b.col("bedEnd");
  const sum = (k: MetricKey) => (i: number) => (a.col(k)[i] == null || b.col(k)[i] == null ? null : a.col(k)[i]! + b.col(k)[i]!);
  return [
    best("night", "Longest night together", (i) => (aS[i] == null || aE[i] == null || bS[i] == null || bE[i] == null ? null : overlap(aS[i]!, aE[i]!, bS[i]!, bE[i]!))),
    best("steps", "Most steps between you", sum("steps")),
    best("ready", "Best-rested morning between you", sum("readiness")),
    best("sleep", "Most sleep between you", sum("totalSleep")),
  ].filter((r): r is PairRecord => r != null);
}

export type HeadToHead = { key: MetricKey; a: number; b: number; even: number; meanA: number | null; meanB: number | null };

/** Day-by-day tally over a window: who had the better number. "Better" follows each metric's own direction. */
export function headToHead(a: Series, b: Series, keys: MetricKey[], from: number): HeadToHead[] {
  const n = Math.min(a.days.length, b.days.length);
  return keys
    .map((key) => {
      const ca = a.col(key), cb = b.col(key);
      const up = METRIC[key].better !== "down";
      const tie = key === "steps" ? 250 : key === "totalSleep" ? 10 : 1;
      let wa = 0, wb = 0, even = 0;
      const va: number[] = [], vb: number[] = [];
      for (let i = Math.max(0, from); i < n; i++) {
        if (ca[i] == null || cb[i] == null) continue;
        va.push(ca[i]!);
        vb.push(cb[i]!);
        const d = (ca[i]! - cb[i]!) * (up ? 1 : -1);
        if (Math.abs(d) <= tie) even++;
        else if (d > 0) wa++;
        else wb++;
      }
      return { key, a: wa, b: wb, even, meanA: mean(va), meanB: mean(vb) };
    })
    .filter((h) => h.a + h.b + h.even >= 5);
}

/** 2 = both at or above their own median readiness, 0 = both in their own bottom quarter, 1 = mixed. */
export function pairCalendar(a: Series, b: Series, count: number): { day: string; state: 0 | 1 | 2 | null }[] {
  const n = Math.min(a.days.length, b.days.length);
  const ra = a.col("readiness"), rb = b.col("readiness");
  const ma = median(ra), mb = median(rb), qa = quantile(ra, 0.25), qb = quantile(rb, 0.25);
  const out: { day: string; state: 0 | 1 | 2 | null }[] = [];
  for (let i = Math.max(0, n - count); i < n; i++) {
    let state: 0 | 1 | 2 | null = null;
    if (ra[i] != null && rb[i] != null && ma != null && mb != null && qa != null && qb != null) {
      state = ra[i]! >= ma && rb[i]! >= mb ? 2 : ra[i]! <= qa && rb[i]! <= qb ? 0 : 1;
    }
    out.push({ day: a.days[i], state });
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// Workouts done at the same time
// ---------------------------------------------------------------------------------------

export type SharedWorkout = { day: string; activity: string; minutes: number; same: boolean };

/** Workouts that started within twenty minutes of each other and overlapped: most likely done together. */
export function sharedWorkouts(mine: WorkoutDoc[], theirs: WorkoutDoc[]): SharedWorkout[] {
  const t = (iso: string) => new Date(iso).getTime();
  const out: SharedWorkout[] = [];
  const used = new Set<string>();
  for (const w of mine) {
    const ws = t(w.start_datetime), we = t(w.end_datetime);
    if (!Number.isFinite(ws) || !Number.isFinite(we)) continue;
    for (const o of theirs) {
      if (used.has(o.id)) continue;
      const os = t(o.start_datetime), oe = t(o.end_datetime);
      if (!Number.isFinite(os) || !Number.isFinite(oe)) continue;
      const shared = Math.min(we, oe) - Math.max(ws, os);
      if (Math.abs(ws - os) <= 20 * 60_000 && shared >= 10 * 60_000) {
        used.add(o.id);
        out.push({ day: w.day, activity: w.activity, minutes: Math.round(shared / 60_000), same: w.activity === o.activity });
        break;
      }
    }
  }
  return out.sort((p, q) => (p.day < q.day ? -1 : 1));
}
