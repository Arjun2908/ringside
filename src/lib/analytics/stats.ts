/** Small, dependency-free statistics. Every function ignores null/NaN unless noted. */

export type Num = number | null | undefined;
const ok = (v: Num): v is number => typeof v === "number" && Number.isFinite(v);

export const present = (xs: Num[]): number[] => xs.filter(ok);

export function mean(xs: Num[]): number | null {
  const v = present(xs);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
export function sum(xs: Num[]): number {
  return present(xs).reduce((a, b) => a + b, 0);
}
export function sd(xs: Num[]): number | null {
  const v = present(xs);
  if (v.length < 2) return null;
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
}
export function quantile(xs: Num[], q: number): number | null {
  const v = present(xs).sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (v.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}
export const median = (xs: Num[]) => quantile(xs, 0.5);

/** Trailing mean over `window` points ending at each index. Null until `minCount` valid points exist. */
export function rolling(xs: Num[], window: number, minCount = Math.ceil(window / 2)): (number | null)[] {
  const out: (number | null)[] = [];
  let s = 0;
  let n = 0;
  for (let i = 0; i < xs.length; i++) {
    const a = xs[i];
    if (ok(a)) {
      s += a;
      n++;
    }
    if (i >= window) {
      const b = xs[i - window];
      if (ok(b)) {
        s -= b;
        n--;
      }
    }
    out.push(n >= minCount ? s / n : null);
  }
  return out;
}

export type Baseline = { mean: number; sd: number; n: number };

/** Mean and spread of the `window` points BEFORE index i (today never counts toward its own baseline). */
export function baselineAt(xs: Num[], i: number, window = 30, minCount = 10): Baseline | null {
  const v = present(xs.slice(Math.max(0, i - window), i));
  if (v.length < minCount) return null;
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  const s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length - 1));
  return { mean: m, sd: s, n: v.length };
}

export function zAt(xs: Num[], i: number, window = 30): number | null {
  const b = baselineAt(xs, i, window);
  const x = xs[i];
  if (!b || !ok(x) || b.sd === 0) return null;
  return (x - b.mean) / b.sd;
}

// --- distributions ----------------------------------------------------------

/** Regularized incomplete beta function via continued fraction (Numerical Recipes). */
function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200, EPS = 3e-12, FPMIN = 1e-300;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}
function lgamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const cj of c) ser += cj / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}
function ibeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
/** Two-sided p-value for a t statistic with `df` degrees of freedom. */
export function tTestP(t: number, df: number): number {
  if (!Number.isFinite(t) || df <= 0) return 1;
  return ibeta(df / 2, 0.5, df / (df + t * t));
}

// --- relationships ----------------------------------------------------------

export type Correlation = { r: number; n: number; p: number; slope: number; intercept: number };

/** Pearson correlation and least-squares line over the pairs where both values exist. */
export function correlate(xs: Num[], ys: Num[]): Correlation | null {
  const px: number[] = [];
  const py: number[] = [];
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    const a = xs[i], b = ys[i];
    if (ok(a) && ok(b)) {
      px.push(a);
      py.push(b);
    }
  }
  const n = px.length;
  if (n < 5) return null;
  const mx = px.reduce((a, b) => a + b, 0) / n;
  const my = py.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (px[i] - mx) ** 2;
    syy += (py[i] - my) ** 2;
    sxy += (px[i] - mx) * (py[i] - my);
  }
  if (sxx === 0 || syy === 0) return null;
  const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
  const t = r * Math.sqrt((n - 2) / Math.max(1e-12, 1 - r * r));
  const slope = sxy / sxx;
  return { r, n, p: tTestP(t, n - 2), slope, intercept: my - slope * mx };
}

function ranks(v: number[]): number[] {
  const idx = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(v.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[idx[k][1]] = rank;
    i = j + 1;
  }
  return out;
}
/** Spearman rank correlation: robust to outliers and to curved-but-monotonic relationships. */
export function spearman(xs: Num[], ys: Num[]): Correlation | null {
  const px: number[] = [];
  const py: number[] = [];
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    const a = xs[i], b = ys[i];
    if (ok(a) && ok(b)) {
      px.push(a);
      py.push(b);
    }
  }
  if (px.length < 5) return null;
  return correlate(ranks(px), ranks(py));
}

/** Shift so that result[i] = xs[i - lag]: "the value `lag` days earlier". */
export function lagged<T>(xs: T[], lag: number): (T | null)[] {
  return xs.map((_, i) => (i - lag >= 0 && i - lag < xs.length ? xs[i - lag] : null));
}

/** Least-squares trend of a series against its index. Slope is per step. */
export function trend(ys: Num[]): (Correlation & { perStep: number }) | null {
  const c = correlate(ys.map((_, i) => i), ys);
  return c ? { ...c, perStep: c.slope } : null;
}

// --- group comparisons ------------------------------------------------------

/** Small seeded generator so resampling results are identical on every render. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Comparison = {
  a: { mean: number; n: number; sd: number };
  b: { mean: number; n: number; sd: number };
  /** b − a */
  diff: number;
  /** Cohen's d using the pooled spread. ~0.2 small, ~0.5 medium, ~0.8 large. */
  d: number;
  /** Two-sided permutation p-value: how often a random split shows a gap this large. */
  p: number;
  /** 90% bootstrap interval for the difference. */
  ci: [number, number];
};

export function compare(aRaw: Num[], bRaw: Num[], opts: { iterations?: number; seed?: number } = {}): Comparison | null {
  const a = present(aRaw);
  const b = present(bRaw);
  if (a.length < 3 || b.length < 3) return null;
  const avg = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
  const ma = avg(a), mb = avg(b);
  const sa = sd(a) ?? 0, sb = sd(b) ?? 0;
  const pooled = Math.sqrt(((a.length - 1) * sa * sa + (b.length - 1) * sb * sb) / Math.max(1, a.length + b.length - 2));
  const diff = mb - ma;
  const iters = opts.iterations ?? 2000;
  const rand = rng(opts.seed ?? 1234567);
  const all = a.concat(b);
  let extreme = 0;
  const work = all.slice();
  for (let it = 0; it < iters; it++) {
    // partial Fisher–Yates: only the first a.length slots need to be random
    let s = 0;
    for (let i = 0; i < a.length; i++) {
      const j = i + Math.floor(rand() * (work.length - i));
      const tmp = work[i];
      work[i] = work[j];
      work[j] = tmp;
      s += work[i];
    }
    const pa = s / a.length;
    const pb = (all.reduce((x, y) => x + y, 0) - s) / b.length;
    if (Math.abs(pb - pa) >= Math.abs(diff) - 1e-12) extreme++;
  }
  const boots: number[] = [];
  for (let it = 0; it < 600; it++) {
    let x = 0, y = 0;
    for (let i = 0; i < a.length; i++) x += a[Math.floor(rand() * a.length)];
    for (let i = 0; i < b.length; i++) y += b[Math.floor(rand() * b.length)];
    boots.push(y / b.length - x / a.length);
  }
  boots.sort((x, y) => x - y);
  return {
    a: { mean: ma, n: a.length, sd: sa },
    b: { mean: mb, n: b.length, sd: sb },
    diff,
    d: pooled > 0 ? diff / pooled : 0,
    p: (extreme + 1) / (iters + 1),
    ci: [boots[Math.floor(boots.length * 0.05)], boots[Math.floor(boots.length * 0.95)]],
  };
}

// --- change points ----------------------------------------------------------

export type ChangePoint = { index: number; before: number; after: number; shift: number; z: number };

/**
 * Find sustained level shifts by recursive CUSUM splitting.
 * A split is kept when the two sides differ by at least `minZ` pooled standard errors
 * and each side has `minSegment` points, so one odd week does not count as a new normal.
 */
export function changePoints(ys: Num[], opts: { minSegment?: number; minZ?: number; maxPoints?: number } = {}): ChangePoint[] {
  const minSeg = opts.minSegment ?? 14;
  const minZ = opts.minZ ?? 4;
  const pts = ys.map((y, i) => ({ y, i })).filter((p): p is { y: number; i: number } => ok(p.y));
  const found: ChangePoint[] = [];
  const split = (lo: number, hi: number) => {
    if (hi - lo < minSeg * 2) return;
    const seg = pts.slice(lo, hi);
    const m = seg.reduce((a, p) => a + p.y, 0) / seg.length;
    let s = 0, best = 0, at = -1;
    for (let k = 0; k < seg.length - 1; k++) {
      s += seg[k].y - m;
      if (k + 1 >= minSeg && seg.length - (k + 1) >= minSeg && Math.abs(s) > best) {
        best = Math.abs(s);
        at = k + 1;
      }
    }
    if (at < 0) return;
    const left = seg.slice(0, at).map((p) => p.y);
    const right = seg.slice(at).map((p) => p.y);
    const ml = mean(left)!, mr = mean(right)!;
    const sl = sd(left) ?? 0, sr = sd(right) ?? 0;
    const se = Math.sqrt((sl * sl) / left.length + (sr * sr) / right.length);
    const z = se > 0 ? (mr - ml) / se : 0;
    if (Math.abs(z) < minZ) return;
    found.push({ index: seg[at].i, before: ml, after: mr, shift: mr - ml, z });
    split(lo, lo + at);
    split(lo + at, hi);
  };
  split(0, pts.length);
  return found.sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, opts.maxPoints ?? 4).sort((a, b) => a.index - b.index);
}

// --- circular (time-of-day) helpers ----------------------------------------

/** Mean and spread of clock times in minutes, correct across midnight. */
export function circularStats(minutes: Num[]): { mean: number; sd: number; n: number } | null {
  const v = present(minutes);
  if (v.length < 2) return null;
  let sx = 0, sy = 0;
  for (const m of v) {
    const a = (m / 1440) * 2 * Math.PI;
    sx += Math.cos(a);
    sy += Math.sin(a);
  }
  const r = Math.sqrt(sx * sx + sy * sy) / v.length;
  const ang = Math.atan2(sy, sx);
  const meanMin = ((ang / (2 * Math.PI)) * 1440 + 1440) % 1440;
  const sdMin = r >= 1 ? 0 : (Math.sqrt(-2 * Math.log(Math.max(r, 1e-9))) / (2 * Math.PI)) * 1440;
  return { mean: meanMin, sd: sdMin, n: v.length };
}

export function histogram(xs: Num[], bins: number): { x0: number; x1: number; n: number }[] {
  const v = present(xs);
  if (!v.length) return [];
  const lo = Math.min(...v), hi = Math.max(...v);
  const w = (hi - lo) / bins || 1;
  const out = Array.from({ length: bins }, (_, i) => ({ x0: lo + i * w, x1: lo + (i + 1) * w, n: 0 }));
  for (const x of v) out[Math.min(bins - 1, Math.floor((x - lo) / w))].n++;
  return out;
}
