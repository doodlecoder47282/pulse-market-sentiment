// shared/processControl.ts
//
// The regime alarm of the price physics engine (spec section 3.1 as revised after review, PR #331): has the
// SIZE of the daily swings changed, and since when? Only the size chart restarts the measurement. The
// first draft's "two outlier days within 10 days restart it" rule is removed (review item 11): outlier days
// are shown as a note and never restart anything.
//
// Calculation, each day t, using only changes before t:
//   - Baseline: the daily log changes from the baseline start b to yesterday, at most the last 250 and at
//     least 30.
//   - sigma_0 = 1.4826 x median(|r - median(r)|) over the baseline (robust swing size); the root mean
//     square is kept beside it.
//   - z_t = r_t / sigma_0; q_t = sqrt(|z_t|); y_t = (q_t - mean q) / sd q, mean and sd measured on the
//     baseline (about 0.82 and 0.35 for bell-curve data; measured so fat tails do not bias the chart).
//   - Two running sums: Up = max(0, Up + y - k), Down = max(0, Down - y - k), k = 0.5, decision level 5.
//     A signal is Up > 5 ("swings got bigger") or Down > 5 ("swings got smaller").
//   - Change date: the day after the last day on which the signalling sum was 0. The new baseline starts
//     there and both sums restart at 0.
//   - Until the new baseline holds 30 changes it is provisional: the swing size handed on is the larger of
//     the old one and the new stretch's root mean square (a range is never made narrower on thin evidence),
//     and the sums do not run (they restart at 0 once 30 changes exist). That last part is this build's
//     reading of the spec, which does not say what the sums compare against while the new baseline is thin.
//
// One day alone crosses the line when it is beyond about 7.5 robust swing sizes: on the square-root scale
// such a day adds more than 5.5 to the upper sum ((0.82 + 0.35 x 5.5)^2 is about 7.5). That is the size
// chart's own arithmetic, kept as the spec writes it; a crash day of that size does restart the baseline.
//
// Expected false alarms (textbook, bell-curve data, independent days): a two-sided CUSUM with k = 0.5 and
// decision level 5 signals about once in 465 days; on the square root of size it is about once in 540
// (review). Real daily changes cluster, so the measured rates on real and on shuffled history are reported
// by the replay (shared/replayGate.ts) and stated on screen. Pure, no I/O.

import { quantileSorted, rms } from "./engineMath";

/** Hand-set in the spec (section 3.1), not fitted. */
export const REGIME_RULES = {
  k: 0.5,
  decision: 5,
  baselineMax: 250,
  baselineMin: 30,
  madScale: 1.4826,
  outlierZ: 3,
} as const;

/** Mean and standard deviation of sqrt(|Z|) for a bell-curve Z: 2^(1/4) Gamma(3/4) / sqrt(pi), and sqrt(sqrt(2/pi) - mean^2). */
export const SQRT_ABS_Z_MEAN = 0.8221824;
export const SQRT_ABS_Z_SD = Math.sqrt(Math.sqrt(2 / Math.PI) - SQRT_ABS_Z_MEAN ** 2);

export interface CusumState { up: number; down: number }
/** One step of the two running sums. Returns which side signalled, if any. */
export function cusumStep(s: CusumState, y: number, k: number = REGIME_RULES.k, decision: number = REGIME_RULES.decision): "up" | "down" | null {
  s.up = Math.max(0, s.up + y - k);
  s.down = Math.max(0, s.down - y - k);
  if (s.up > decision) return "up";
  if (s.down > decision) return "down";
  return null;
}

/**
 * Signals on an already standardised series with the sums restarted after each signal. Used to measure the
 * false-alarm rate with the in-control values known (days per signal = ys.length / signals).
 */
export function countCusumSignals(ys: ArrayLike<number>, k: number = REGIME_RULES.k, decision: number = REGIME_RULES.decision): number {
  const s: CusumState = { up: 0, down: 0 };
  let n = 0;
  for (let i = 0; i < ys.length; i++) {
    if (cusumStep(s, ys[i], k, decision)) { n++; s.up = 0; s.down = 0; }
  }
  return n;
}

export interface RegimeEvent {
  /** Index of the day the signal was raised. */
  signalIdx: number;
  /** Index of the estimated first day of the new behaviour. */
  changeIdx: number;
  direction: "grew" | "shrank";
  /** Root mean square of the baseline before the change, per day. */
  sigmaBefore: number;
}

export interface RegimeTrack {
  /**
   * The swing size (root mean square per day) handed to forecasts made at the close of day t, from the
   * baseline including day t. NaN before 30 changes exist.
   */
  sigma: Float64Array;
  /** Robust swing size (1.4826 x median absolute deviation) of the same baseline; NaN before 30 changes. */
  sigmaRobust: Float64Array;
  /** Baseline start index for forecasts made at the close of day t. */
  baselineStart: Int32Array;
  /** 1 while the baseline after a change is still under 30 changes. */
  provisional: Uint8Array;
  /** |z| above 3 on day t (an outlier day), judged against the baseline before t. */
  outlier: Uint8Array;
  events: RegimeEvent[];
  /** Days on which the sums ran (for the false-alarm rate: daysMonitored / events). */
  daysMonitored: number;
}

function robustStats(r: ArrayLike<number>, lo: number, hi: number): { sigma0: number; mq: number; dq: number; rmsv: number } {
  const n = hi - lo + 1;
  const a = new Float64Array(n);
  for (let i = 0; i < n; i++) a[i] = r[lo + i];
  a.sort();
  const med = quantileSorted(a, 0.5);
  const dev = new Float64Array(n);
  for (let i = 0; i < n; i++) dev[i] = Math.abs(a[i] - med);
  dev.sort();
  const sigma0 = REGIME_RULES.madScale * quantileSorted(dev, 0.5);
  let sq = 0, sq2 = 0, s2 = 0;
  for (let i = lo; i <= hi; i++) {
    const q = sigma0 > 0 ? Math.sqrt(Math.abs(r[i]) / sigma0) : 0;
    sq += q; sq2 += q * q; s2 += r[i] * r[i];
  }
  const mq = sq / n;
  const dq = Math.sqrt(Math.max(0, sq2 / n - mq * mq));
  return { sigma0, mq, dq, rmsv: Math.sqrt(s2 / n) };
}

/**
 * Walk forward through daily log changes `r` (index 0 is the first change) and keep the regime state each
 * day, each day seeing only changes up to that day. O(n x 250 log 250).
 */
export function regimeTrack(r: ArrayLike<number>): RegimeTrack {
  const it = regimeTrackSteps(r, Infinity);
  for (;;) { const s = it.next(); if (s.done) return s.value; }
}

/** The same walk, pausing every `every` days so a server can let other work run. */
export function* regimeTrackSteps(r: ArrayLike<number>, every: number): Generator<void, RegimeTrack> {
  const n = r.length;
  const R = REGIME_RULES;
  const sigma = new Float64Array(n).fill(NaN);
  const sigmaRobust = new Float64Array(n).fill(NaN);
  const baselineStart = new Int32Array(n);
  const provisional = new Uint8Array(n);
  const outlier = new Uint8Array(n);
  const events: RegimeEvent[] = [];
  let b = 0;
  let oldSigma: number | null = null;
  const s: CusumState = { up: 0, down: 0 };
  let running = false;
  let lastZeroUp = -1, lastZeroDown = -1;
  let daysMonitored = 0;
  for (let t = 0; t < n; t++) {
    if (t > 0 && t % every === 0) yield;
    // 1. Judge day t against the baseline before it.
    const lo = Math.max(b, t - R.baselineMax);
    const nb = t - lo;
    if (nb >= R.baselineMin) {
      const st = robustStats(r, lo, t - 1);
      if (st.sigma0 > 0 && st.dq > 0) {
        const z = r[t] / st.sigma0;
        if (Math.abs(z) > R.outlierZ) outlier[t] = 1;
        if (!running) { running = true; s.up = 0; s.down = 0; lastZeroUp = t - 1; lastZeroDown = t - 1; }
        daysMonitored++;
        const y = (Math.sqrt(Math.abs(z)) - st.mq) / st.dq;
        const sig = cusumStep(s, y);
        if (s.up === 0) lastZeroUp = t;
        if (s.down === 0) lastZeroDown = t;
        if (sig) {
          const changeIdx = Math.min(t, (sig === "up" ? lastZeroUp : lastZeroDown) + 1);
          events.push({ signalIdx: t, changeIdx, direction: sig === "up" ? "grew" : "shrank", sigmaBefore: st.rmsv });
          oldSigma = st.rmsv;
          b = changeIdx;
          running = false;
        }
      }
    }
    // 2. The swing size handed to forecasts made at this close: the baseline including day t.
    const lo2 = Math.max(b, t - R.baselineMax + 1);
    const nNew = t - b + 1;
    baselineStart[t] = lo2;
    if (t - lo2 + 1 >= R.baselineMin) {
      const st2 = robustStats(r, lo2, t);
      sigma[t] = st2.rmsv;
      sigmaRobust[t] = st2.sigma0;
      if (nNew >= R.baselineMin) oldSigma = null;
    } else if (oldSigma != null) {
      // Provisional: never narrower than before on thin evidence.
      const seg = new Float64Array(nNew);
      for (let i = 0; i < nNew; i++) seg[i] = r[b + i];
      sigma[t] = Math.max(oldSigma, rms(seg));
      sigmaRobust[t] = NaN;
      provisional[t] = 1;
    }
  }
  return { sigma, sigmaRobust, baselineStart, provisional, outlier, events, daysMonitored };
}
