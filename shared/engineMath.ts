// shared/engineMath.ts
//
// Small numeric helpers for the price physics engine (docs/PHYSICS_ENGINE_SPEC.md): the bell curve and its
// inverse, sorted-sample quantiles, a seeded random number generator, and the two corrected standard errors
// the spec asks for (Newey-West, and a moving-block bootstrap). Pure, no I/O, no clock.

/** Bell-curve cumulative function. Abramowitz and Stegun 7.1.26 via erf (absolute error under 1.5e-7). */
export function normCdf(x: number): number {
  if (!Number.isFinite(x)) return x > 0 ? 1 : 0;
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/**
 * Bell-curve cumulative function to near machine precision (W. J. Cody's rational erfc, as used in most
 * statistics libraries). Used where a test compares to 1e-9; normCdf above is the fast version for loops.
 */
export function normCdfPrecise(x: number): number {
  if (!Number.isFinite(x)) return x > 0 ? 1 : 0;
  // Hart's double-precision algorithm (West 2005, "Better approximations to cumulative normal functions").
  const xa = Math.abs(x);
  let c: number;
  if (xa > 37) c = 0;
  else {
    const e = Math.exp(-xa * xa / 2);
    if (xa < 7.07106781186547) {
      let b = 3.52624965998911e-2 * xa + 0.700383064443688;
      b = b * xa + 6.37396220353165; b = b * xa + 33.912866078383; b = b * xa + 112.079291497871;
      b = b * xa + 221.213596169931; b = b * xa + 220.206867912376;
      c = e * b;
      b = 8.83883476483184e-2 * xa + 1.75566716318264;
      b = b * xa + 16.064177579207; b = b * xa + 86.7807322029461; b = b * xa + 296.564248779674;
      b = b * xa + 637.333633378831; b = b * xa + 793.826512519948; b = b * xa + 440.413735824752;
      c = c / b;
    } else {
      let b = xa + 0.65; b = xa + 4 / b; b = xa + 3 / b; b = xa + 2 / b; b = xa + 1 / b;
      c = e / b / 2.506628274631;
    }
  }
  return x > 0 ? 1 - c : c;
}

/** Inverse of the bell-curve cumulative function (Acklam's algorithm with one Halley refinement step). */
export function normInv(p: number): number {
  if (!(p > 0 && p < 1)) return p <= 0 ? -Infinity : Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let x: number;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - pl) {
    const q = p - 0.5, r = q * q;
    x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  // One Halley step against the precise cumulative function.
  const e = normCdfPrecise(x) - p;
  const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
  return x - u / (1 + (x * u) / 2);
}

/** The q-quantile of an ascending sorted sample, linear between order statistics (Hyndman and Fan type 7). */
export function quantileSorted(sorted: ArrayLike<number>, q: number, n: number = sorted.length): number {
  if (n <= 0) return NaN;
  if (n === 1) return sorted[0];
  const pos = (n - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos), hi = Math.min(n - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Index of the first element >= x in an ascending sorted sample of length n. */
export function lowerBound(sorted: ArrayLike<number>, x: number, n: number = sorted.length): number {
  let lo = 0, hi = n;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (sorted[mid] < x) lo = mid + 1; else hi = mid; }
  return lo;
}

/** Index of the first element > x in an ascending sorted sample of length n. */
export function upperBound(sorted: ArrayLike<number>, x: number, n: number = sorted.length): number {
  let lo = 0, hi = n;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (sorted[mid] <= x) lo = mid + 1; else hi = mid; }
  return lo;
}

/**
 * A sample that only grows, kept sorted, with its running sum: the walk-forward replay adds each past outcome
 * the day it becomes known and reads quantiles and shares from everything known so far.
 */
export class GrowingSorted {
  private a: Float64Array;
  n = 0;
  sum = 0;
  constructor(capacity = 1024) { this.a = new Float64Array(Math.max(16, capacity)); }
  add(x: number): void {
    if (!Number.isFinite(x)) return;
    if (this.n === this.a.length) { const b = new Float64Array(this.a.length * 2); b.set(this.a); this.a = b; }
    const i = upperBound(this.a, x, this.n);
    this.a.copyWithin(i + 1, i, this.n);
    this.a[i] = x;
    this.n++;
    this.sum += x;
  }
  mean(): number { return this.n ? this.sum / this.n : NaN; }
  quantile(q: number): number { return quantileSorted(this.a, q, this.n); }
  /** Share of the sample at or above x. */
  shareAtLeast(x: number): number { return this.n ? (this.n - lowerBound(this.a, x, this.n)) / this.n : NaN; }
  /** Share of the sample at or below x. */
  shareAtMost(x: number): number { return this.n ? upperBound(this.a, x, this.n) / this.n : NaN; }
  values(): Float64Array { return this.a.slice(0, this.n); }
}

export function mean(xs: ArrayLike<number>): number {
  let s = 0; for (let i = 0; i < xs.length; i++) s += xs[i];
  return xs.length ? s / xs.length : NaN;
}
export function rms(xs: ArrayLike<number>): number {
  let s = 0; for (let i = 0; i < xs.length; i++) s += xs[i] * xs[i];
  return xs.length ? Math.sqrt(s / xs.length) : NaN;
}
export function median(xs: ArrayLike<number>): number {
  const s = Float64Array.from(xs as ArrayLike<number>).sort();
  return quantileSorted(s, 0.5);
}

/** Seeded generator (mulberry32): the same seed gives the same numbers, so every simulation can be repeated. */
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
/** Seeded bell-curve draws (Box-Muller). */
export function gaussian(seed: number): () => number {
  const u = rng(seed);
  let spare: number | null = null;
  return () => {
    if (spare != null) { const s = spare; spare = null; return s; }
    let a = u(); while (a <= 1e-300) a = u();
    const b = u();
    const r = Math.sqrt(-2 * Math.log(a));
    spare = r * Math.sin(2 * Math.PI * b);
    return r * Math.cos(2 * Math.PI * b);
  };
}

/** The Newey-West lag the spec fixes (section 3.7): the larger of 2 and the whole part of 4 x (n / 100)^(2/9). */
export function neweyWestLag(n: number): number {
  return Math.max(2, Math.floor(4 * Math.pow(n / 100, 2 / 9)));
}

/**
 * Standard error of the mean of a series whose values lean on their neighbours (Newey-West, Bartlett weights).
 * `lag` defaults to the spec's rule; overlapping h-day outcomes need at least h - 1.
 */
export function neweyWestSeOfMean(xs: ArrayLike<number>, lag: number = neweyWestLag(xs.length)): number {
  const n = xs.length;
  if (n < 3) return NaN;
  const m = mean(xs);
  let lrv = 0;
  for (let i = 0; i < n; i++) lrv += (xs[i] - m) ** 2;
  lrv /= n;
  const L = Math.min(lag, n - 1);
  for (let j = 1; j <= L; j++) {
    let g = 0;
    for (let i = j; i < n; i++) g += (xs[i] - m) * (xs[i - j] - m);
    g /= n;
    lrv += 2 * (1 - j / (L + 1)) * g;
  }
  return Math.sqrt(Math.max(lrv, 0) / n);
}

/** Run a stepped computation straight through (tests, scripts, and the plain forms below). */
export function drain<T>(it: Generator<void, T>): T {
  for (;;) { const s = it.next(); if (s.done) return s.value; }
}

/**
 * Bootstrap work between pauses in the stepped forms: about this many values summed (2,000 resamples of
 * 5,000 days are 10 million, 25 to 30 ms on the server in one go; a step holds about 3 ms of it). Hand-set;
 * it changes when the server pauses, never a number.
 */
export const BOOTSTRAP_VALUES_PER_STEP = 1_000_000;

/** Moving-block bootstrap standard error of the mean: runs of `block` consecutive values resampled, seeded. */
export function blockBootstrapSeOfMean(xs: ArrayLike<number>, block: number, reps: number, seed: number): number {
  return drain(blockBootstrapSeOfMeanSteps(xs, block, reps, seed, Infinity));
}

/** The same, pausing every `valuesPerStep` values summed. The numbers are the same as the plain form's. */
export function* blockBootstrapSeOfMeanSteps(xs: ArrayLike<number>, block: number, reps: number, seed: number, valuesPerStep: number = BOOTSTRAP_VALUES_PER_STEP): Generator<void, number> {
  const n = xs.length;
  if (n < 3) return NaN;
  const b = Math.max(1, Math.min(block, n));
  const starts = n - b + 1;
  const u = rng(seed);
  const repsPerStep = Number.isFinite(valuesPerStep) ? Math.max(1, Math.floor(valuesPerStep / n)) : Infinity;
  let s = 0, s2 = 0;
  for (let r = 0; r < reps; r++) {
    if (r > 0 && r % repsPerStep === 0) yield;
    let tot = 0, cnt = 0;
    while (cnt < n) {
      const st = Math.floor(u() * starts);
      for (let k = 0; k < b && cnt < n; k++, cnt++) tot += xs[st + k];
    }
    const m = tot / n;
    s += m; s2 += m * m;
  }
  const mm = s / reps;
  return Math.sqrt(Math.max(0, s2 / reps - mm * mm));
}

export interface SlopeFit {
  n: number;
  slope: number;
  /** Ordinary t-value (assumes independent rows: too large when input and target persist). */
  tOls: number;
  tNeweyWest: number;
  tBootstrap: number;
  /** The smaller |t| of the two corrected ones, with the slope's sign: the one the spec's rule uses. */
  t: number;
}

/**
 * Slope of y on x with corrected t-values (spec section 3.7, point 3). Both corrections work on the slope's
 * score series (x - mean x)(y - fitted y), so persistence in input and target widens the standard error.
 */
export function slopeTest(x: ArrayLike<number>, y: ArrayLike<number>, opts?: { lag?: number; block?: number; reps?: number; seed?: number }): SlopeFit | null {
  return drain(slopeTestSteps(x, y, opts, Infinity));
}

/** The same, pausing inside the bootstrap (see blockBootstrapSeOfMeanSteps). */
export function* slopeTestSteps(x: ArrayLike<number>, y: ArrayLike<number>, opts?: { lag?: number; block?: number; reps?: number; seed?: number }, valuesPerStep: number = BOOTSTRAP_VALUES_PER_STEP): Generator<void, SlopeFit | null> {
  const n = Math.min(x.length, y.length);
  if (n < 5) return null;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
  mx /= n; my /= n;
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (x[i] - mx) ** 2; sxy += (x[i] - mx) * (y[i] - my); }
  if (!(sxx > 0)) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let sse = 0;
  const score = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const e = y[i] - intercept - slope * x[i];
    sse += e * e;
    score[i] = (x[i] - mx) * e;
  }
  const seOls = Math.sqrt(sse / (n - 2) / sxx);
  // slope - true slope = sum(score) / sxx, so its standard error is n x SE(mean score) / sxx.
  const seNw = (n * neweyWestSeOfMean(score, opts?.lag ?? neweyWestLag(n))) / sxx;
  const seBs = (n * (yield* blockBootstrapSeOfMeanSteps(score, opts?.block ?? 4, opts?.reps ?? 2000, opts?.seed ?? 12345, valuesPerStep))) / sxx;
  const tNeweyWest = slope / seNw, tBootstrap = slope / seBs;
  const t = Math.abs(tNeweyWest) < Math.abs(tBootstrap) ? tNeweyWest : tBootstrap;
  return { n, slope, tOls: slope / seOls, tNeweyWest, tBootstrap, t };
}
