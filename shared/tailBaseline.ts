// shared/tailBaseline.ts
//
// Fat-tail ranges and touch shares read from history: filtered historical simulation (spec section 3.3 as
// revised, "Tails over several days: read from history"). For each past day s:
//   sigma_s  = the root mean square of the 59 daily log changes ending on s ("version E0": frozen so the
//              definition never moves when the engine changes);
//   e_s      = ln(C_(s+h) / C_s) / (sigma_s x sqrt(h))                     the outcome, in units of the swing
//   up_s     = max over k = 1..h of ln(H_(s+k) / C_s) / (sigma_s x sqrt(h))  the furthest reach up
//   down_s   = min over k = 1..h of ln(L_(s+k) / C_s) / (sigma_s x sqrt(h))  and down
// Today's range is price x exp(Q_q x sigma_now x sqrt(h)), Q_q the q-quantile of every known e_s. Because each
// outcome is divided by the swing size just before it and multiplied by today's, the clustering and the
// swing-size drift in history are kept with no model of either.
//
// Drift: the ranges keep zero drift in log price (a stated choice, spec 3.5): the outcomes are centred on
// their own average before the quantiles are read, so history's upward drift does not move the middle. The
// touch and finish shares are NOT centred: they are the plain count of how often price reached a level at
// that distance, history's drift included. Pure, no I/O.

import { GrowingSorted } from "./engineMath";
import type { FiveMarks } from "./pathDensity";
import type { EngineBar } from "./engineTypes";

/** Closes behind the E0 swing size: 60 closes, 59 changes (the Majors model's window). */
export const E0_CHANGES = 59;

/** ln(C_i / C_(i-1)); index 0 is NaN. */
export function logChanges(bars: readonly EngineBar[]): Float64Array {
  const r = new Float64Array(bars.length).fill(NaN);
  for (let i = 1; i < bars.length; i++) r[i] = Math.log(bars[i].close / bars[i - 1].close);
  return r;
}

/** E0 swing size at each close: root mean square of the 59 changes ending there; NaN before 60 closes. */
export function e0Sigma(bars: readonly EngineBar[], r: Float64Array = logChanges(bars)): Float64Array {
  const out = new Float64Array(bars.length).fill(NaN);
  let s2 = 0;
  for (let i = 1; i < bars.length; i++) {
    s2 += r[i] * r[i];
    if (i > E0_CHANGES) s2 -= r[i - E0_CHANGES] * r[i - E0_CHANGES];
    if (i >= E0_CHANGES) out[i] = Math.sqrt(Math.max(0, s2) / E0_CHANGES);
  }
  return out;
}

export interface Outcome { e: number; up: number; down: number }
/** The outcome of day u at horizon h, scaled by sigma[u]; null when it is not known or not defined. */
export function outcomeAt(bars: readonly EngineBar[], sigma: ArrayLike<number>, u: number, h: number): Outcome | null {
  const s = sigma[u];
  if (!(s > 0) || u + h >= bars.length) return null;
  const c = bars[u].close, scale = s * Math.sqrt(h);
  let hi = -Infinity, lo = Infinity;
  for (let k = 1; k <= h; k++) { const b = bars[u + k]; if (b.high > hi) hi = b.high; if (b.low < lo) lo = b.low; }
  return { e: Math.log(bars[u + h].close / c) / scale, up: Math.log(hi / c) / scale, down: Math.log(lo / c) / scale };
}

export interface HistoryDistribution {
  h: number;
  /** Count of past days behind it. */
  n: number;
  /** Separate h-day stretches: n / h, whole part (neighbouring days overlap). */
  separate: number;
  e: GrowingSorted;
  up: GrowingSorted;
  down: GrowingSorted;
  firstDate: string | null;
  lastDate: string | null;
}

/** Every outcome known by the close of day `upTo` (u + h <= upTo). */
export function historyDistribution(bars: readonly EngineBar[], sigma: ArrayLike<number>, h: number, upTo: number = bars.length - 1): HistoryDistribution {
  const e = new GrowingSorted(bars.length), up = new GrowingSorted(bars.length), down = new GrowingSorted(bars.length);
  let first: string | null = null, last: string | null = null;
  for (let u = 0; u + h <= upTo; u++) {
    const o = outcomeAt(bars, sigma, u, h);
    if (!o) continue;
    e.add(o.e); up.add(o.up); down.add(o.down);
    if (first == null) first = bars[u].date;
    last = bars[u].date;
  }
  return { h, n: e.n, separate: Math.floor(e.n / h), e, up, down, firstDate: first, lastDate: last };
}

/** Centred quantile offsets in units of sigma x sqrt(h): Q_q minus the sample's average (zero drift in log price). */
export function centredQuantiles(e: GrowingSorted, center = true): FiveMarks {
  const m = center ? e.mean() : 0;
  return { q10: e.quantile(0.1) - m, q25: e.quantile(0.25) - m, q50: e.quantile(0.5) - m, q75: e.quantile(0.75) - m, q90: e.quantile(0.9) - m };
}

/** The history range in prices around `price`. */
export function historyRange(dist: HistoryDistribution, price: number, sigmaNow: number, opts?: { center?: boolean }): FiveMarks {
  const Q = centredQuantiles(dist.e, opts?.center ?? true);
  const s = sigmaNow * Math.sqrt(dist.h);
  return { q10: price * Math.exp(Q.q10 * s), q25: price * Math.exp(Q.q25 * s), q50: price * Math.exp(Q.q50 * s), q75: price * Math.exp(Q.q75 * s), q90: price * Math.exp(Q.q90 * s) };
}

/**
 * Touch and finish shares for a level a log distance d from the price (d > 0 above, d < 0 below): the share
 * of past days whose furthest reach (or close) went at least that many of today's swing units that way.
 */
export function historyTouch(dist: HistoryDistribution, d: number, sigmaNow: number): { touch: number; finish: number } {
  const k = Math.abs(d) / (sigmaNow * Math.sqrt(dist.h));
  if (d >= 0) return { touch: dist.up.shareAtLeast(k), finish: dist.e.shareAtLeast(k) };
  return { touch: dist.down.shareAtMost(-k), finish: dist.e.shareAtMost(-k) };
}
