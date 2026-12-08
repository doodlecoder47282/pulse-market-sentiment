// shared/pathDensity.ts
//
// Closed forms of the price physics engine for flat terrain (spec sections 3.5 and 3.6): no grid is needed
// while the terrain exponent eta is 0 and there is no proven push. Log price after h days is a bell curve
// with variance sigma^2 x h around today's log price (zero drift in log price: a stated choice, spec 3.5,
// "A second choice"). Pure, no I/O.

import { normCdfPrecise, normInv } from "./engineMath";

/** The five marks every range carries (the same five `HorizonBand` uses). */
export const RANGE_QS = [0.1, 0.25, 0.5, 0.75, 0.9] as const;

export interface FiveMarks { q10: number; q25: number; q50: number; q75: number; q90: number }

/** Bell-curve range around `price`: price x exp(z_q x sigma x sqrt(h)). */
export function normalRange(price: number, sigma: number, h: number): FiveMarks {
  const s = sigma * Math.sqrt(h);
  const at = (q: number) => price * Math.exp(normInv(q) * s);
  return { q10: at(0.1), q25: at(0.25), q50: price, q75: at(0.75), q90: at(0.9) };
}

/**
 * Chance of touching a level a log distance d > 0 ABOVE the price at least once within t days, with a push
 * a per day (in log price) and swing size s per square-root day (spec 3.6):
 *   N((a t - d) / (s sqrt t)) + exp(2 a d / s^2) x N((-d - a t) / (s sqrt t)).
 * With a = 0 this is 2 x N(-d / (s sqrt t)): twice the chance of finishing beyond (the mirror-path rule).
 */
export function touchAbove(d: number, a: number, s: number, t: number): number {
  if (!(d > 0)) return 1;
  if (!(s > 0 && t > 0)) return 0;
  const st = s * Math.sqrt(t);
  const p = normCdfPrecise((a * t - d) / st) + Math.exp((2 * a * d) / (s * s)) * normCdfPrecise((-d - a * t) / st);
  return Math.min(1, Math.max(0, p));
}

/** A level a log distance d > 0 BELOW the price: the same formula with -a in place of a (spec 3.6). */
export function touchBelow(d: number, a: number, s: number, t: number): number {
  return touchAbove(d, -a, s, t);
}

/** Chance of finishing beyond a level a log distance d > 0 away, with no push: N(-d / (s sqrt t)). */
export function finishBeyond(d: number, s: number, t: number): number {
  if (!(d > 0)) return 1;
  if (!(s > 0 && t > 0)) return 0;
  return normCdfPrecise(-d / (s * Math.sqrt(t)));
}

/** The plain touch rule the engine uses with flat terrain and no push: twice the finish-beyond chance, at most 1. */
export function reflectionTouch(d: number, s: number, t: number): number {
  return Math.min(1, 2 * finishBeyond(Math.abs(d), s, t));
}
