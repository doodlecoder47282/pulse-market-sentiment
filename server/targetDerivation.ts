// server/targetDerivation.ts
//
// T1/T2 AUTO-DERIVATION from the walk-forward touch-rate table.
//
// Problem: eod-setup fires landed in odte_alert_audit with t1_target=0 and the
// grader marked them "insufficient_inputs — no t1_target". Every ungradeable
// fire is a wasted sample for BOTH calibration and the hazard-engine refit.
//
// Approach: instead of arbitrary point offsets, targets come from the
// walk-forward backtest (1,162 dates / 51k observations, stride-sampled so
// forward windows never overlap). Each level kind carries an honest daily
// touch rate and a median tag distance. A level's touch probability depends
// on its distance through the reflection principle for driftless Brownian
// motion (Shreve, Stochastic Calculus for Finance II, sec. 3.7.3):
//
//   P(touch at distance d) = 2 (1 - N(d / s)),
//
// with s, the effective 1-day move for that level kind, chosen so the formula
// reproduces the walk-forward rate at the kind's median distance:
//
//   s = medianDistBps / N^-1(1 - wfTouchRate / 2)    (impliedScenario.ts)
//
// so adjProb = wfTouchRate exactly at the median distance and falls off as a
// normal tail away from it. This replaces the old 1/distance scaling
// (wfTouchRate x clamp(median/today, 0.25, 2.5)), which gave far levels too
// much probability: at 3x the median distance with a 50% base rate the old
// rule said 16.7%, the barrier formula says 4.3%. Approximations, disclosed in
// the basis string: one s per kind fitted at the median (not over the whole
// distance distribution), no drift, no intraday vol clustering; still an
// ordering aid, not calibrated odds. Levels with no walk-forward table entry
// (vanna/zomma/charm/negGamma third-order strikes) are EXCLUDED from
// derivation rather than given invented probabilities, and listed in caveats.
//
// Selection:
//   T1 = nearest in-direction level with adjProb >= T1_MIN (0.30);
//        fallback: highest-adjProb candidate; fallback: nearest candidate.
//   T2 = nearest candidate strictly beyond T1 with adjProb >= T2_MIN (0.10).
//
// Read-only, pure w.r.t. inputs; walk-forward summary is cached upstream.

import { getWalkForwardSummary, type LevelKind } from "./backtest";
import { rateAdjustedTouchProb } from "./impliedScenario";

export interface CandidateLevel {
  kind: string;   // caller-facing kind (callWall, hvl, upside, ...)
  name: string;   // display name for briefs/cards
  price: number;
}

export interface DerivedTarget {
  name: string;
  kind: string;
  wfKind: LevelKind;
  price: number;
  distPts: number;
  distBps: number;
  wfTouchRate: number;      // unconditional daily walk-forward touch rate
  wfN: number;              // the observations that rate is counted on (a rate is never shown without its n)
  wfMedianDistBps: number;  // historical median tag distance for this kind
  adjProb: number;          // distance-adjusted touch probability (0-0.95)
  basis: string;            // human-readable provenance
}

export interface DerivedTargets {
  side: "call" | "put";
  spot: number;
  t1: DerivedTarget | null;
  t2: DerivedTarget | null;
  candidatesConsidered: number;
  excluded: string[];       // levels skipped for having no walk-forward stats
  method: string;
  caveats: string[];
}

// Map caller-facing level kinds -> walk-forward table kinds.
// Kinds absent here have NO backtest basis and are excluded (honest > invented).
const WF_KIND_MAP: Record<string, LevelKind> = {
  callWall: "callWall",
  putWall: "putWall",
  zeroGamma: "zeroGamma",
  gammaFlip: "zeroGamma",     // same structural object in our stack
  hvl: "dominantMag",         // HVL is the dominant magnet in the daily model
  dominantMag: "dominantMag",
  upside: "upsidePivot",
  upsidePivot: "upsidePivot",
  t2up: "upsidePivot",
  downside: "downsidePivot",
  downsidePivot: "downsidePivot",
  t2down: "downsidePivot",
  mopex: "mopexMaxPain",
  mopexMaxPain: "mopexMaxPain",
  upperVomma: "vommaPocket",
  lowerVomma: "vommaPocket",
  vommaPocket: "vommaPocket",
};

const T1_MIN_PROB = 0.30;
const T2_MIN_PROB = 0.10;
const MAX_DIST_BPS = 400;        // beyond ~4% on the day is fantasy for 0-1d targets
const MIN_DIST_BPS = 3;          // sitting on top of spot is not a target
const PROB_CAP = 0.95;

const METHOD =
  "walk-forward daily touch rates (stride-sampled, non-overlapping), distance-adjusted by the reflection principle: adjProb = 2(1 - N(todayDistBps / s)), s = medianDistBps / N^-1(1 - wfTouchRate/2)";

/** Distance-adjusted touch probability for one level kind, capped. */
function adjustedTouchProb(wfTouchRate: number, medDistBps: number, distBps: number): number {
  return Math.min(PROB_CAP, rateAdjustedTouchProb(wfTouchRate, Math.max(medDistBps, 1), distBps));
}

export function deriveTargets(args: {
  spot: number;
  side: "call" | "put";
  levels: CandidateLevel[];
}): DerivedTargets {
  const { spot, side, levels } = args;
  const caveats: string[] = [];
  const excluded: string[] = [];

  const empty: DerivedTargets = {
    side, spot, t1: null, t2: null, candidatesConsidered: 0,
    excluded, method: METHOD, caveats,
  };
  if (!Number.isFinite(spot) || spot <= 0) {
    caveats.push("no valid spot — derivation skipped");
    return empty;
  }

  // Walk-forward daily rows keyed by level kind
  let wfRows: Map<LevelKind, { touchRate: number; medDistBps: number; n: number }>;
  try {
    const wf = getWalkForwardSummary();
    wfRows = new Map();
    for (const r of wf.rows) {
      if (r.horizon !== "daily") continue;
      if (r.wfTouchRate == null || r.wfMedianAbsDistBps == null) continue;
      wfRows.set(r.levelKind, {
        touchRate: r.wfTouchRate,
        medDistBps: r.wfMedianAbsDistBps,
        n: r.wfN,
      });
    }
  } catch (e: any) {
    caveats.push(`walk-forward table unavailable (${e?.message ?? e}) — derivation skipped`);
    return empty;
  }
  if (wfRows.size === 0) {
    caveats.push("walk-forward table empty — run POST /api/backtest/rebuild first");
    return empty;
  }

  // Build candidates: strictly in trade direction, mapped to a wf kind, sane distance
  const cands: DerivedTarget[] = [];
  const seenPrices = new Set<number>();
  for (const lv of levels) {
    if (!Number.isFinite(lv.price) || lv.price <= 0) continue;
    const inDirection = side === "call" ? lv.price > spot : lv.price < spot;
    if (!inDirection) continue;

    const wfKind = WF_KIND_MAP[lv.kind];
    if (!wfKind) { excluded.push(`${lv.name} (${lv.kind}): no walk-forward stats`); continue; }
    const stats = wfRows.get(wfKind);
    if (!stats) { excluded.push(`${lv.name} (${lv.kind}): kind ${wfKind} missing from table`); continue; }

    const distPts = Math.abs(lv.price - spot);
    const distBps = (distPts / spot) * 10_000;
    if (distBps < MIN_DIST_BPS) continue;
    if (distBps > MAX_DIST_BPS) { excluded.push(`${lv.name}: ${distBps.toFixed(0)}bps away — beyond daily reach`); continue; }

    // De-dupe identical prices (e.g. zeroGamma == gammaFlip): keep first mapping
    const key = Math.round(lv.price * 100);
    if (seenPrices.has(key)) continue;
    seenPrices.add(key);

    const adjProb = adjustedTouchProb(stats.touchRate, stats.medDistBps, distBps);

    cands.push({
      name: lv.name, kind: lv.kind, wfKind, price: lv.price,
      distPts: Number(distPts.toFixed(1)),
      distBps: Number(distBps.toFixed(1)),
      wfTouchRate: Number(stats.touchRate.toFixed(3)),
      wfN: stats.n,
      wfMedianDistBps: Number(stats.medDistBps.toFixed(1)),
      adjProb: Number(adjProb.toFixed(3)),
      basis: `${wfKind} wf touch ${(stats.touchRate * 100).toFixed(1)}% @ median ${stats.medDistBps.toFixed(0)}bps, today ${distBps.toFixed(0)}bps → barrier-adjusted ${(adjProb * 100).toFixed(0)}%`,
    });
  }

  cands.sort((a, b) => a.distBps - b.distBps);

  // PATH MONOTONICITY: touching a further level requires passing every nearer
  // one first, so P(touch) cannot increase with distance. Different level
  // kinds carry different base rates, which can invert that — clamp each
  // candidate's adjProb to the running minimum along the path.
  let runMin = PROB_CAP;
  for (const c of cands) {
    if (c.adjProb > runMin) {
      c.adjProb = runMin;
      c.basis += ` (capped at ${(runMin * 100).toFixed(0)}% by nearer level — path monotonicity)`;
    } else {
      runMin = c.adjProb;
    }
  }

  if (cands.length === 0) {
    caveats.push(`no in-direction levels with walk-forward basis for ${side} side`);
    return { ...empty, excluded };
  }

  // T1: nearest with adjProb >= T1_MIN; else highest adjProb; else nearest
  let t1 = cands.find((c) => c.adjProb >= T1_MIN_PROB) ?? null;
  if (!t1) {
    t1 = cands.slice().sort((a, b) => b.adjProb - a.adjProb)[0] ?? null;
    if (t1) caveats.push(`no candidate reached ${(T1_MIN_PROB * 100).toFixed(0)}% adjusted touch — T1 is best-available at ${(t1.adjProb * 100).toFixed(0)}%`);
  }

  // T2: nearest strictly beyond T1 with adjProb >= T2_MIN
  let t2: DerivedTarget | null = null;
  if (t1) {
    t2 = cands.find((c) => c.distBps > t1!.distBps && c.adjProb >= T2_MIN_PROB) ?? null;
    if (!t2) caveats.push("no viable T2 beyond T1 — single-target setup");
  }

  caveats.push("adjusted probabilities scale unconditional walk-forward rates by the reflection-principle barrier formula fitted at each kind's median distance; not a fitted conditional model and not calibrated — treat as ordering, not odds");
  caveats.push("historical wall/magnet/flip observations use price-volatility proxies, not historical option-chain reconstruction; matching names do not establish live-level calibration");

  return {
    side, spot, t1, t2,
    candidatesConsidered: cands.length,
    excluded, method: METHOD, caveats,
  };
}

/**
 * Convenience: derive both directions at once for briefs/cards. `dealerLevelsTested` is the walk-forward table's
 * own flag: false when its "wall", "magnet" and "flip" rows were measured on volatility-band stand-ins, not on
 * dealer levels from historical chains; null when the table could not be read.
 */
export function deriveBothSides(spot: number, levels: CandidateLevel[]): {
  up: DerivedTargets; down: DerivedTargets; dealerLevelsTested: boolean | null;
} {
  let dealerLevelsTested: boolean | null = null;
  try { dealerLevelsTested = getWalkForwardSummary().dealerLevelsTested; } catch { /* said as not known */ }
  return {
    up: deriveTargets({ spot, side: "call", levels }),
    down: deriveTargets({ spot, side: "put", levels }),
    dealerLevelsTested,
  };
}
