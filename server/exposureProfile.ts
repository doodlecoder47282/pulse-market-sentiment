// server/exposureProfile.ts
//
// Dealer exposure profiles — DEX / GEX / VEX / Charm across a band of spot
// levels. Same methodology as gammaProfile.ts (Perfiliev-style re-evaluation
// at hypothetical spot levels) but extended to the full second-order Greek
// suite that matters for flow analysis.
//
// EzOptions exposure formulas (contract multiplier = 100):
//   DEX   = Δ     × OI × 100 × S              ($ directional exposure)
//   GEX   = Γ     × OI × 100 × S² × 0.01      ($ per 1% spot move)
//   VEX   = Vanna × OI × 100 × S  × 0.01      ($ of dΔ per 1% vol)
//   Charm = [Δ(T−h) − Δ(T)] × OI × 100 × S    ($ of dΔ per calendar day)
//     h = min(1 calendar day, T), spot and IV held. For tenors well over a day
//     this equals charm/365 × OI × 100 × S to first order; inside a day it is
//     the delta left to lose before settlement (charm/365 extrapolated the
//     instantaneous rate past expiry, overstating 0DTE rows; same change as
//     chainAudit.ts and greekExposure.ts).
//
// Sign convention (the naive dealer model of SqueezeMetrics / Perfiliev /
// SpotGamma): customers BUY puts and SELL calls, so dealers are LONG call
// gamma and SHORT put gamma. Calls contribute +, puts -. That is what makes
// "positive GEX = vol-suppressing" work. The model ignores customers who sell
// puts or buy calls; trade-classified open/close data would be needed for that.

import { PRICING_RATE, SP500_YIELD } from "../shared/pricingInputs";
import { computeGreeks, delta as bsDelta, type GreekSet } from "./greeks";
import { buildGammaProfile } from "./gammaProfile";
import { dteYears } from "./chainClock";

export type OptionType = "C" | "P";

export interface ExposureRow {
  type: OptionType;
  strike: number;
  iv: number;     // decimal (0.15 = 15%)
  oi: number;     // open interest (contracts)
  dte: number;    // calendar days to expiry
  expiry?: string;        // "YYYY-MM-DD" when known (more precise than dte)
  style?: "AM" | "PM";    // settlement style when known (SPX root = AM)
}

export interface ExposurePoint {
  spot: number;
  dex: number;
  gex: number;
  vex: number;    // vanna exposure
  charm: number;  // charm exposure (per day)
}

export interface ExposureProfile {
  symbol: string;
  asOf: number;
  currentSpot: number;
  r: number;
  q: number;
  curve: ExposurePoint[];       // spot levels from lowPct·S → highPct·S
  current: ExposurePoint;       // exposures evaluated at actual current spot
  zeroGammaSpot: number | null; // gamma flip: gammaProfile.ts re-priced definition (crossing nearest spot)
  zeroCharmSpot: number | null; // spot where Charm flips sign (primary — nearest to spot)
  zeroCharmSpots: number[];     // ALL charm sign-flips across the curve (Batcave #1 — charm-zero CLUSTER)
  zeroVannaSpot: number | null; // spot where VEX flips sign
  charmSlope: number;           // dCharm/dS at spot — "tightening rate" (Batcave #2)
  // True net-C per Perfiliev Table VIII: Σ charm_strike × OI_strike × 100, NO spot factor,
  // NO /365 normalisation. Signed with dealer convention (calls +, puts −). Units: shares of
  // delta decay per trading year. Used by masterAlpha for standardised charm z-score.
  netCTrue: number;
  ranges: {
    dex:   { min: number; max: number };
    gex:   { min: number; max: number };
    vex:   { min: number; max: number };
    charm: { min: number; max: number };
  };
  contractCount: number;        // how many option rows contributed
}

/**
 * T for a row on the ONE clock (server/timeToExpiry.ts via chainClock):
 * calendar minutes to the settlement instant / 525,600, 15-minute floor,
 * 0 once settled. Replaces the old whole-trading-day rounding (1-day floor),
 * which held 0DTE gamma at a full day all session.
 */
export function rowYears(row: ExposureRow, nowMs: number = Date.now()): number {
  return dteYears(row.dte, { expiry: row.expiry ?? null, style: row.style, nowMs });
}

/** Black-Scholes delta at time-to-expiry T; the terminal delta (1/0, 1/2 at the strike; put = call - 1) when T <= 0. */
function deltaAfter(S: number, K: number, sigma: number, T: number, r: number, q: number, type: OptionType): number {
  if (T > 1e-12) return bsDelta(S, K, sigma, T, r, q, type);
  const call = S > K ? 1 : S < K ? 0 : 0.5;
  return type === "C" ? call : call - 1;
}

/**
 * Evaluate all four exposures at a given spot, summed across the chain.
 * Each row's Greeks are recomputed at that hypothetical spot (same approach
 * as gammaProfile.ts for the zero-gamma curve).
 */
function exposuresAt(
  rows: Array<ExposureRow & { T: number; sign: number }>,
  S: number, r: number, q: number,
): { dex: number; gex: number; vex: number; charm: number } {
  let dex = 0, gex = 0, vex = 0, ch = 0;
  for (const row of rows) {
    const g: GreekSet = computeGreeks(S, row.strike, row.iv, row.T, r, q, row.type);
    const oiMult = row.oi * 100;
    // Sign: calls +1, puts -1 (dealer-hedge convention matches gammaProfile.ts)
    dex += row.sign * g.delta  * oiMult * S;
    gex += row.sign * g.gamma  * oiMult * S * S * 0.01;
    vex += row.sign * g.vanna  * oiMult * S * 0.01;
    // $ delta change over h = min(1 day, T): see the header.
    const h = Math.min(1 / 365, row.T);
    ch  += row.sign * (deltaAfter(S, row.strike, row.iv, row.T - h, r, q, row.type) - g.delta) * oiMult * S;
  }
  return { dex, gex, vex, charm: ch };
}

/**
 * Build the full exposure profile.
 *
 * @param rows    All option rows (IV + OI per contract, 0-45 DTE recommended)
 * @param spot    Current underlying spot price
 * @param opts    Overrides — r, q, nLevels, lowPct, highPct; nowMs = the instant the rows were priced at
 *                (chainPricingClock; the caller holds the chain, this function does not)
 */
export function buildExposureProfile(
  symbol: string,
  rows: ExposureRow[],
  spot: number,
  opts: { r?: number; q?: number; nLevels?: number; lowPct?: number; highPct?: number; nowMs?: number } = {},
): ExposureProfile {
  const r = opts.r ?? PRICING_RATE;
  const q = opts.q ?? SP500_YIELD;
  const nLevels = opts.nLevels ?? 60;
  const lowPct = opts.lowPct ?? 0.9;
  const highPct = opts.highPct ?? 1.1;

  const lo = lowPct * spot;
  const hi = highPct * spot;
  const step = (hi - lo) / (nLevels - 1);

  const nowMs = opts.nowMs ?? Date.now();
  const precomputed = rows
    .filter((row) => row.iv > 0 && row.oi > 0 && row.dte >= 0)
    .map((row) => ({
      ...row,
      T: rowYears(row, nowMs),
      sign: row.type === "C" ? 1 : -1,
    }))
    .filter((row) => row.T > 0); // settled contracts carry no greeks

  const curve: ExposurePoint[] = [];
  for (let i = 0; i < nLevels; i++) {
    const S = lo + i * step;
    const e = exposuresAt(precomputed, S, r, q);
    curve.push({ spot: S, ...e });
  }

  // Gamma flip: ONE definition app-wide -- buildGammaProfile (re-priced,
  // bisection-refined, crossing nearest spot), fed this module's own T per row
  // so the flip and this curve share a clock.
  const zeroGammaSpot = buildGammaProfile(
    precomputed.map((row) => ({ type: row.type, strike: row.strike, iv: row.iv, oi: row.oi, dte: row.dte, T: row.T })),
    spot,
    { r, q, nLevels, lowPct, highPct },
  ).zeroGammaSpot;
  // Zero-crossings for Charm / VEX.
  const charmPts = curve.map((p) => ({ x: p.spot, y: p.charm }));
  // Primary charmZero must be the dealer-relevant root — the crossing NEAREST to spot,
  // restricted to ±1.5% band. Far-out crossings at the wings (±10%) are numerical artifacts,
  // not actionable drift targets. Full cluster (zeroCharmSpots) keeps every crossing for Batcave #1.
  const zeroCharmSpots = findAllZeroCrossings(charmPts);
  const zeroCharmSpot = pickNearestWithin(zeroCharmSpots, spot, 0.015)
                     ?? pickNearestWithin(zeroCharmSpots, spot, 0.03)
                     ?? null;
  const zeroVannaSpot = findZeroCrossing(curve.map((p) => ({ x: p.spot, y: p.vex })));

  // Charm slope at current spot — 1st-order finite difference on the curve window around spot.
  let charmSlope = 0;
  if (curve.length >= 3) {
    let idx = 0;
    for (let i = 1; i < curve.length; i++) {
      if (Math.abs(curve[i].spot - spot) < Math.abs(curve[idx].spot - spot)) idx = i;
    }
    const lo = curve[Math.max(0, idx - 1)];
    const hi = curve[Math.min(curve.length - 1, idx + 1)];
    const dS = hi.spot - lo.spot;
    if (dS !== 0) charmSlope = (hi.charm - lo.charm) / dS;
  }

  // Exposures at actual current spot.
  const currentE = exposuresAt(precomputed, spot, r, q);
  const current: ExposurePoint = { spot, ...currentE };

  // True net-C aggregate per locked formula: Σ charm_strike × OI_strike × 100.
  // No spot factor, no /365 — this matches Perfiliev Table VIII / paper Table IX inputs
  // against which the β_C regression and NETC_SD_M = $80M stdev are calibrated.
  // Dealer sign convention: calls +1, puts -1 (naive model: dealers long call OI, short put OI).
  let netCTrue = 0;
  for (const row of precomputed) {
    const g: GreekSet = computeGreeks(spot, row.strike, row.iv, row.T, r, q, row.type);
    netCTrue += row.sign * g.charm * row.oi * 100;
  }

  const ranges = {
    dex:   rangeOf(curve.map((p) => p.dex)),
    gex:   rangeOf(curve.map((p) => p.gex)),
    vex:   rangeOf(curve.map((p) => p.vex)),
    charm: rangeOf(curve.map((p) => p.charm)),
  };

  return {
    symbol,
    asOf: Math.floor(Date.now() / 1000),
    currentSpot: spot,
    r, q,
    curve,
    current,
    zeroGammaSpot,
    zeroCharmSpot,
    zeroCharmSpots,
    zeroVannaSpot,
    charmSlope,
    netCTrue,
    ranges,
    contractCount: precomputed.length,
  };
}

function findZeroCrossing(points: { x: number; y: number }[]): number | null {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a.y === 0) return a.x;
    if (a.y * b.y < 0) {
      return a.x - a.y * (b.x - a.x) / (b.y - a.y);
    }
  }
  return null;
}

// Pick the root nearest to spot within a percentage band (e.g. 0.015 = ±1.5%).
// Returns null if no root lies inside the band. Used for charmZero to restrict
// selection to the dealer-hedging-relevant region around current spot.
function pickNearestWithin(roots: number[], spot: number, bandPct: number): number | null {
  if (!roots.length || !(spot > 0)) return null;
  const maxDist = spot * bandPct;
  let best: number | null = null;
  let bestDist = Infinity;
  for (const r of roots) {
    const d = Math.abs(r - spot);
    if (d <= maxDist && d < bestDist) {
      best = r;
      bestDist = d;
    }
  }
  return best;
}

// All sign-flips along the curve — used for Batcave #1 charm-zero CLUSTER.
function findAllZeroCrossings(points: { x: number; y: number }[]): number[] {
  const zeros: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a.y === 0) { zeros.push(a.x); continue; }
    if (a.y * b.y < 0) {
      zeros.push(a.x - a.y * (b.x - a.x) / (b.y - a.y));
    }
  }
  return zeros;
}

function rangeOf(xs: number[]): { min: number; max: number } {
  return { min: Math.min(...xs), max: Math.max(...xs) };
}

// ── Per strike (the Models views' own count; moved here from server/models.ts unchanged, so the tests can run it) ──

export interface StrikeBucket {
  strike: number;
  callGex: number;
  putGex: number;
  netGex: number;
  callOi: number;
  putOi: number;
  gamma: number;      // avg gamma (at current spot) across rows in bucket
}

/** Each strike's call-side, put-side and net exposure at the price, over the rows given. */
export function bucketByStrike(rows: ExposureRow[], spot: number, r: number, q: number, nowMs: number = Date.now()): StrikeBucket[] {
  const byStrike = new Map<number, StrikeBucket>();

  for (const row of rows) {
    const T = rowYears(row, nowMs); // ONE clock (timeToExpiry), 0 once settled
    if (!(T > 0)) continue;
    const g = computeGreeks(spot, row.strike, row.iv, T, r, q, row.type);
    const oiMult = row.oi * 100;
    const gex = g.gamma * oiMult * spot * spot * 0.01; // positive magnitude

    let b = byStrike.get(row.strike);
    if (!b) {
      b = { strike: row.strike, callGex: 0, putGex: 0, netGex: 0, callOi: 0, putOi: 0, gamma: 0 };
      byStrike.set(row.strike, b);
    }
    if (row.type === "C") {
      b.callGex += gex;          // calls contribute positive to net GEX
      b.callOi  += row.oi;
    } else {
      b.putGex  += gex;
      b.putOi   += row.oi;
      // puts contribute negative to net GEX (naive model: dealers short put gamma)
    }
    b.netGex = b.callGex - b.putGex;
    b.gamma = Math.max(b.gamma, g.gamma);
  }

  return Array.from(byStrike.values()).sort((a, b) => a.strike - b.strike);
}
