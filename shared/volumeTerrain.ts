// shared/volumeTerrain.ts
//
// The terrain of the price physics engine (spec section 3.4): does price move faster through prices where
// little has traded and slower where a lot has? If so, the spread should run faster in thin areas. This file
// builds the volume-by-price profile, the speed multiplier m(x) and the test that decides whether the
// exponent eta may leave 0.
//
// Volume by price, at the close of day t, from the 180 sessions before t (hand-set, from the spec): each
// day's volume is spread evenly over the log prices between its low and its high (the same even spread
// shared/volumeAreas.ts gives an unusual bar's dollars), weighted by exp(-age in sessions / 90), and smoothed
// with a bell-shaped kernel of width 0.5% of price. Done in closed form: an even spread from a to b smoothed
// by a kernel of width k has density (N((x - a) / k) - N((x - b) / k)) / (b - a) at x.
//
// Differences from the spec, stated: the spec reads 180 days of HOURLY bars; this first SPX build reads
// DAILY bars (the only bars Schwab gives over ten years), so the profile is coarser. The index itself has
// no volume, so the volume is SPY's on the same date, spread over the index's own low-to-high range that day.
//
// Speed multiplier: m_raw(x) = (V_typ / (V(x) + 0.05 x V_typ))^eta, clipped to 1/2 .. 2, with V_typ the median
// of V at the closes of the window; m(x) = m_raw(x) / (average m_raw at the last 59 closes), so the swing
// size measured while price walked this terrain is kept on average. eta starts at 0, where m = 1 everywhere.
// Pure, no I/O.

import { normCdf } from "./engineMath";

/** Hand-set in the spec (section 3.4), not fitted. */
export const TERRAIN_RULES = {
  windowSessions: 180,
  decaySessions: 90,
  kernel: 0.005,
  floorShare: 0.05,
  clipLo: 0.5,
  clipHi: 2,
  normCloses: 59,
  etaCandidates: [0.25, 0.5] as readonly number[],
  /** Controls in the terrain test: the swing size of the last 5 and the last 20 changes (hand-set). */
  controlWindows: [5, 20] as readonly [number, number],
} as const;

export interface TerrainBar { low: number; high: number; close: number; volume: number }

/** V(x): weighted volume per unit of log price at log price x, from `bars[from..to]` seen at session `asOf`. */
export function volumeAt(bars: readonly TerrainBar[], from: number, to: number, asOf: number, x: number): number {
  const k = TERRAIN_RULES.kernel, reach = 7 * k;
  let v = 0;
  for (let i = from; i <= to; i++) {
    const b = bars[i];
    if (!(b.volume > 0)) continue;
    const a = Math.log(b.low), c = Math.log(b.high);
    if (x < a - reach || x > c + reach) continue;
    const w = b.volume * Math.exp(-(asOf - i) / TERRAIN_RULES.decaySessions);
    const width = c - a;
    if (width < 1e-6) v += (w * Math.exp(-0.5 * ((x - a) / k) ** 2)) / (k * Math.sqrt(2 * Math.PI));
    else v += (w * (normCdf((x - a) / k) - normCdf((x - c) / k))) / width;
  }
  return v;
}

/** m_raw at a profile value relative to typical: (1 / (Vrel + 0.05))^eta, clipped. eta = 0 gives 1. */
export function speedRaw(vRel: number, eta: number): number {
  if (eta === 0) return 1;
  const m = Math.pow(1 / (Math.max(0, vRel) + TERRAIN_RULES.floorShare), eta);
  return Math.min(TERRAIN_RULES.clipHi, Math.max(TERRAIN_RULES.clipLo, m));
}

export interface TerrainPoint {
  /** ln(V(x_t) / V_typ), from the sessions before t. */
  lnRel: number;
  /** V(x_t) / V_typ. */
  rel: number;
  /** V / V_typ at the last 59 closes (t-58 .. t), for the normalisation of m. */
  recentRel: Float64Array;
}

/** The terrain read at the close of day t (sessions t-180 .. t-1); null without 180 sessions of volume before t. */
export function terrainAt(bars: readonly TerrainBar[], t: number): TerrainPoint | null {
  const W = TERRAIN_RULES.windowSessions;
  const from = t - W, to = t - 1;
  if (from < 0) return null;
  let withVol = 0;
  for (let i = from; i <= to; i++) if (bars[i].volume > 0) withVol++;
  if (withVol < W * 0.9) return null;
  const vals = new Float64Array(W);
  for (let i = 0; i < W; i++) vals[i] = volumeAt(bars, from, to, t, Math.log(bars[from + i].close));
  const sorted = Float64Array.from(vals).sort();
  const typ = (sorted[(W - 1) >> 1] + sorted[W >> 1]) / 2;
  if (!(typ > 0)) return null;
  const rel = volumeAt(bars, from, to, t, Math.log(bars[t].close)) / typ;
  const N = TERRAIN_RULES.normCloses;
  const recentRel = new Float64Array(N);
  for (let j = 0; j < N - 1; j++) recentRel[j] = vals[W - (N - 1) + j] / typ;
  recentRel[N - 1] = rel;
  return { lnRel: Math.log(Math.max(rel, 1e-12)), rel, recentRel };
}

/** m(x_t) for exponent eta: m_raw at today's price over the average m_raw at the last 59 closes. 1 when eta = 0. */
export function speedAt(p: TerrainPoint, eta: number): number {
  if (eta === 0) return 1;
  let s = 0;
  for (let i = 0; i < p.recentRel.length; i++) s += speedRaw(p.recentRel[i], eta);
  return speedRaw(p.rel, eta) / (s / p.recentRel.length);
}

/**
 * The target of the terrain test (spec 3.4): ln((r_(t+1)^2 + eps) / sigma_t^2), eps = (0.1 x sigma_t)^2 so a
 * day with no change does not give the log of zero. The recent swing size is already in the target, so a
 * slope on ln(V / V_typ) is an effect beyond "quiet follows quiet".
 */
export function terrainTarget(rNext: number, sigma: number): number {
  const eps = (0.1 * sigma) ** 2;
  return Math.log((rNext * rNext + eps) / (sigma * sigma));
}
