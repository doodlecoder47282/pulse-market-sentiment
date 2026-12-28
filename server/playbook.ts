// server/playbook.ts
// Gamma Squeeze Indicator + AI-style Daily Playbook narrative.
//
// These are rules-based (transparent and auditable), not ML. The scoring is
// derived from well-known dealer-positioning heuristics:
//
//   Squeeze UP fuel:
//     - Spot approaching a dominant CALL WALL from below
//     - Net GEX turning from negative to positive (gamma flip crossed upward)
//     - Low/declining VIX + backwardation easing (vol crush -> vanna adds to
//       delta exposure -> dealers buy stock)
//     - High call OI concentration at 0-5 DTE strikes just above spot
//     - Low PCR (call-heavy speculation)
//
//   Squeeze DOWN fuel:
//     - Spot below zero-gamma with negative net GEX (dealers short gamma ->
//       amplify selling)
//     - VIX rising into backwardation (9D/30D > 1)
//     - High put OI concentration just below spot (dealers short puts ->
//       hedge by selling as price falls)
//     - Elevated SKEW (tail hedging active)
//
// The indicator outputs:
//   score: -100..+100 (positive = upside squeeze risk, negative = downside crash risk)
//   probability: 0..100 intensity (sum of hand-set rule points; NOT a probability, field name is historical)
//   direction: "up" | "down" | "neutral"
//   triggers: string[]  (the rules that actually fired)

import { levelCalcName } from "../shared/levelPlainName";
import type { GammaStructure, TermStructure, VolMetric } from "@shared/schema";
import type { PivotBundle } from "./pivots";
import { proximityAnalysis } from "./pivots";
import { levelCalcWord } from "../shared/levelPlainName";

/** The turning point's name inside a sentence, from the one table. */
const TURN = levelCalcWord("net-zero");
const CALL_WALL = levelCalcWord("call-side-above");
const PUT_WALL = levelCalcWord("put-side-below");

/** One rule that fired and the points it added to each side (hand-set). */
export type SqueezeCondition = { text: string; up: number; down: number };

export type SqueezeIndicator = {
  score: number;            // -100..+100
  probability: number;      // 0..100
  direction: "up" | "down" | "neutral";
  label: string;
  triggers: string[];       // bullet reasons
  riskFactors: string[];    // cautions
  conditions: SqueezeCondition[]; // every rule that fired, with its points
  timeHorizon: string;      // e.g. "0-3 sessions"
};

export type GammaMap = {
  zeroGamma: number | null;
  distanceToFlip: number | null;        // spot - zeroGamma (negative = below flip)
  distanceToFlipPct: number | null;
  hedgeZones: Array<{
    strike: number;
    gex: number;
    zone: "call-wall" | "put-wall" | "secondary-resistance" | "secondary-support" | "local-extreme";
    note: string;
  }>;
  regime: "positive" | "negative" | "neutral";
  netGex: number;
  narrative: string;
};

export type TradeSide = "long" | "short" | "either";

export type TradeLevels = {
  side: TradeSide;
  /** Specific entry price (tick-precise). null if conditional/wait. */
  entry: number | null;
  /** Hard stop. */
  stop: number | null;
  /** First profit target. */
  target1: number | null;
  /** Stretch target. */
  target2: number | null;
  /** Risk:reward at T1 (computed). */
  rr1: number | null;
  /** One-line trade instruction — "buy 7128, stop 7124, T1 7144 / T2 7158". */
  instruction: string;
};

export type DailyPlaybook = {
  headline: string;
  bias: "bullish" | "bearish" | "neutral" | "volatile";
  conviction: "high" | "moderate" | "low";
  summary: string;
  scenarios: Array<{
    name: string;
    /** Conditional framing — "If breaks 7165 with vol…". */
    trigger: string;
    /** Outcome description — "…expect 7180 then 7195". */
    target: string;
    /** What kills the thesis. */
    invalidation: string;
    odds: "primary" | "secondary" | "tail";
    /** NEW: explicit tick-precise levels. */
    levels: TradeLevels;
    /** NEW: news catalysts that drive this scenario, if any. */
    catalysts?: Array<{ label: string; impact: "bull" | "bear" | "both" }>;
  }>;
  keyLevels: {
    resistance: Array<{ level: number; label: string }>;
    support: Array<{ level: number; label: string }>;
  };
  gameplan: string[];        // descriptive context bullets (no trade, structure or size advice)
  /** Inputs that were unavailable and added no points (never read as 0 / 1.00). */
  unavailableInputs?: string[];
  /** Today's scheduled releases, each with the option map's two walls as context. No reaction, no direction. */
  newsPlaybook?: Array<{
    event: string;            // e.g. "FOMC · 2:00 PM ET"
    callWall: string;         // "call wall 5850 (+50 pts, +0.86% from spot 5800)" or "call wall unavailable"
    putWall: string;
    /** "context-levels": levels are context, not entries / stops / targets. */
    kind?: "context-levels";
  }>;
};

// ---- Gamma Squeeze Indicator ------------------------------------------------

type SqueezeInputs = {
  spot: number;
  gamma: GammaStructure;
  term: TermStructure;
  vix: VolMetric;
  vvix: VolMetric;
  skew: VolMetric;
};

export function computeSqueezeIndicator(inp: SqueezeInputs): SqueezeIndicator {
  const { spot, gamma, term, vix, vvix, skew } = inp;
  const triggers: string[] = [];
  const risks: string[] = [];
  let upFuel = 0, downFuel = 0;
  // Every rule that fired, with its points: the score is the sum of `up` less the sum of `down`, held to -100..+100.
  const conditions: SqueezeCondition[] = [];
  const fire = (up: number, down: number, text: string, list: string[] = triggers) => { upFuel += up; downFuel += down; list.push(text); conditions.push({ text, up, down }); };

  // The words say what was read; a hedging claim is made only as the model's, and only when its gamma sign supports it
  // (master list T1). The points are unchanged.
  // 1. Distance to walls (nearness boosts fuel)
  const distToCallWall = gamma.callWall - spot;
  const distToPutWall = spot - gamma.putWall;
  const callWallPct = spot ? (distToCallWall / spot) * 100 : 0;
  const putWallPct = spot ? (distToPutWall / spot) * 100 : 0;
  if (distToCallWall > 0 && callWallPct < 1.5) {
    fire(25, 0, `Spot within ${callWallPct.toFixed(2)}% of ${CALL_WALL} ${gamma.callWall.toFixed(0)}, ${gamma.regime === "positive" ? "where in the model dealer hedging leans against a rise" : "the heaviest call-side strike"}`);
  }
  if (distToPutWall > 0 && putWallPct < 1.5) {
    fire(0, 25, `Spot within ${putWallPct.toFixed(2)}% of ${PUT_WALL} ${gamma.putWall.toFixed(0)}, ${gamma.regime === "negative" ? "where in the model dealer hedging leans with a fall" : "the heaviest put-side strike"}`);
  }

  // 2. Gamma regime & zero-gamma proximity
  if (gamma.regime === "negative") {
    fire(0, 20, `Net negative gamma (${(gamma.totalGex / 1e9).toFixed(2)}B/1%): in the model, dealer hedging leans with moves (bigger swings)`);
  } else if (gamma.regime === "positive") {
    fire(10, 0, `Net positive gamma (${(gamma.totalGex / 1e9).toFixed(2)}B/1%): in the model, dealer hedging leans against moves (smaller swings)`);
  }
  if (gamma.zeroGamma != null) {
    const distToFlip = spot - gamma.zeroGamma;
    const flipPct = spot ? (distToFlip / spot) * 100 : 0;
    if (Math.abs(flipPct) < 0.5) {
      // Near gamma flip — both directions become explosive
      fire(15, 15, `Spot within ${Math.abs(flipPct).toFixed(2)}% of the ${TURN} (${gamma.zeroGamma.toFixed(1)}), where the modelled hedging changes sign`);
      risks.push(`Near the ${TURN}: a small move either way changes the sign of the modelled hedging`);
    } else if (distToFlip < 0) {
      // Below flip — negative gamma territory
      fire(0, 10, `Spot ${Math.abs(flipPct).toFixed(2)}% below the ${TURN} (${gamma.zeroGamma.toFixed(1)}), the negative-gamma side`);
    } else {
      fire(5, 0, `Spot ${flipPct.toFixed(2)}% above the ${TURN} (${gamma.zeroGamma.toFixed(1)}), the positive-gamma side`);
    }
  }

  // 3. Term structure (vol regime)
  const termRatio = term.ratio9dOver30d;
  if (termRatio == null || !Number.isFinite(termRatio)) {
    risks.push("VIX 9D/30D term ratio unavailable: the term-structure rule did not run");
  } else {
    if (termRatio > 1.05) {
      fire(0, 15, `9-day VIX above the 30-day (ratio ${termRatio.toFixed(3)}): options price more movement soon than later`);
    } else if (termRatio < 0.90) {
      fire(10, 0, `9-day VIX well under the 30-day (ratio ${termRatio.toFixed(3)}): options price less movement soon than later`);
    }
  }

  // 4. VIX level dynamics
  // Missing VIX (or its change) is unavailable, not 0: no VIX rule fires.
  const v = vix.value != null && Number.isFinite(vix.value) ? vix.value : null;
  const vc = vix.changePct != null && Number.isFinite(vix.changePct) ? vix.changePct : null;
  if (v == null || vc == null) {
    risks.push("VIX level or change unavailable from Schwab: the VIX rules did not run");
  } else if (v > 25 && vc > 5) {
    fire(0, 12, `VIX ${v.toFixed(1)}, up ${vc.toFixed(1)}% today${gamma.regime === "negative" ? "; in the model, negative gamma adds to moves" : ""}`);
  } else if (v < 16 && vc < -3) {
    fire(10, 0, `VIX ${v.toFixed(1)}, down ${Math.abs(vc).toFixed(1)}% today`);
  }

  // 5. PCR skew
  if (gamma.pcrOi < 0.85) {
    fire(8, 0, `PCR OI ${gamma.pcrOi.toFixed(2)} (more calls than puts open)`);
  } else if (gamma.pcrOi > 1.8) {
    fire(0, 8, `PCR OI ${gamma.pcrOi.toFixed(2)} (more puts than calls open)`);
  }

  // 6. SKEW (tail risk)
  if (skew.value != null && skew.value > 150) {
    fire(0, 6, `SKEW at ${skew.value.toFixed(0)}, over 150: options charge more than usual for a large drop`, risks);
  }

  // 7. VVIX (vol-of-vol) — explosive material
  if (vvix.value != null && vvix.value > 120) {
    fire(0, 5, `VVIX ${vvix.value.toFixed(0)}, over 120: options on the VIX price large swings in it`, risks);
  }

  // Score = signed net fuel, clamped
  const rawScore = upFuel - downFuel;
  const score = Math.max(-100, Math.min(100, rawScore));

  // Probability = intensity regardless of direction
  const intensity = Math.min(100, upFuel + downFuel);

  let direction: "up" | "down" | "neutral";
  if (score > 15) direction = "up";
  else if (score < -15) direction = "down";
  else direction = "neutral";

  const label =
    score > 60 ? "High Upside Squeeze Risk"
    : score > 25 ? "Moderate Upside Pressure"
    : score > -25 ? "Balanced / Choppy"
    : score > -60 ? "Moderate Downside Pressure"
    : "High Downside Squeeze Risk";

  const timeHorizon =
    intensity > 60 ? "0-2 sessions"
    : intensity > 35 ? "1-3 sessions"
    : "3-5 sessions";

  return { score, probability: intensity, direction, label, triggers, riskFactors: risks, conditions, timeHorizon };
}

// ---- Gamma Map (for the UI) -------------------------------------------------

export function buildGammaMap(gamma: GammaStructure, spot: number): GammaMap {
  const zones: GammaMap["hedgeZones"] = [];

  zones.push({
    strike: gamma.callWall,
    gex: gamma.callWallGex,
    zone: "call-wall",
    note: "Dominant positive-GEX strike. Dealers long calls here. Dealer hedging tends to push against rallies here, so price often stalls into this level.",
  });

  zones.push({
    strike: gamma.putWall,
    gex: gamma.putWallGex,
    zone: "put-wall",
    note: "Dominant negative-GEX strike. Dealers short puts here. Price often finds support; a break below tends to speed the move down.",
  });

  // Find secondary walls: next-largest positive & negative GEX strikes (excluding primary)
  const profile = [...gamma.profile].sort((a, b) => Math.abs(b.gex) - Math.abs(a.gex));
  for (const p of profile.slice(0, 6)) {
    if (p.strike === gamma.callWall || p.strike === gamma.putWall) continue;
    if (p.gex > 0 && zones.filter(z => z.zone === "secondary-resistance").length < 2) {
      zones.push({
        strike: p.strike,
        gex: p.gex,
        zone: "secondary-resistance",
        note: "Positive GEX cluster — minor dealer-driven resistance.",
      });
    } else if (p.gex < 0 && zones.filter(z => z.zone === "secondary-support").length < 2) {
      zones.push({
        strike: p.strike,
        gex: p.gex,
        zone: "secondary-support",
        note: "Negative GEX cluster — minor dealer-driven support.",
      });
    }
  }
  // sort by strike ascending for display
  zones.sort((a, b) => a.strike - b.strike);

  const distanceToFlip = gamma.zeroGamma != null ? spot - gamma.zeroGamma : null;
  const distanceToFlipPct = distanceToFlip != null && spot ? (distanceToFlip / spot) * 100 : null;

  const narrative =
    gamma.regime === "positive"
      ? `Dealers are NET LONG gamma ($${(gamma.totalGex / 1e9).toFixed(2)}B/1%). Hedging goes against the move (model). ${gamma.maxPain != null ? `Max pain of the nearest expiry ${gamma.maxPain.toFixed(0)}, ` : ""}largest positive exposure at ${gamma.callWall.toFixed(0)} (${CALL_WALL}); largest negative at ${gamma.putWall.toFixed(0)} (${PUT_WALL}).`
      : gamma.regime === "negative"
      ? `Dealers are NET SHORT gamma ($${(gamma.totalGex / 1e9).toFixed(2)}B/1%). Hedging goes with the move (model). Largest positive exposure at ${gamma.callWall.toFixed(0)} (${CALL_WALL}); largest negative at ${gamma.putWall.toFixed(0)} (${PUT_WALL}).`
      : `Dealer gamma is near zero (${(gamma.totalGex / 1e9).toFixed(2)}B/1%). Unstable regime — a small spot move in either direction flips dealer hedging behavior. Key flip level: ${gamma.zeroGamma?.toFixed(1) ?? "n/a"}.`;

  return {
    zeroGamma: gamma.zeroGamma,
    distanceToFlip,
    distanceToFlipPct,
    hedgeZones: zones,
    regime: gamma.regime,
    netGex: gamma.totalGex,
    narrative,
  };
}

// ---- Daily Playbook ---------------------------------------------------------

type PlaybookInputs = {
  spot: number;
  gamma: GammaStructure;
  pivots: PivotBundle | null;
  term: TermStructure;
  vix: VolMetric;
  /**
   * Market-only composite (0..100): the implied-vol and options-positioning
   * gauges of composite.ts (Schwab price/options inputs). null when no market
   * gauge was available. The full composite (which blends sentiment, news and
   * COT context) and the StockTwits/Reddit voices bias are NOT inputs: non-price
   * context never feeds the bias (user rule 2; R3-2 item 6).
   */
  marketScore: number | null;
  squeeze: SqueezeIndicator;
  /** Optional: today's catalyst events from the news calendar (FOMC/CPI/PCE/NFP/earnings). */
  todaysEvents?: Array<{ kind: string; label: string; timeLabel?: string }>;
};

// ---- helpers for tick-precise level synthesis ------------------------------

function tick(spot: number): number {
  // SPX-scale uses 5-pt tick increments for clean human levels;
  // SPY uses 0.50; default to a fraction of spot.
  if (spot > 1000) return 5;
  if (spot > 100) return 0.5;
  return 0.05;
}

function roundToTick(price: number, t: number): number {
  return Math.round(price / t) * t;
}

function fmtPrice(p: number | null, t: number): string {
  if (p == null || !isFinite(p)) return "—";
  if (t >= 1) return p.toFixed(0);
  if (t >= 0.5) return p.toFixed(1);
  return p.toFixed(2);
}

export function buildLevels(
  side: TradeSide,
  entry: number | null,
  stop: number | null,
  target1: number | null,
  target2: number | null,
  spot: number,
): TradeLevels {
  const t = tick(spot);
  const e = entry != null ? roundToTick(entry, t) : null;
  const s = stop != null ? roundToTick(stop, t) : null;
  // A target must lie BEYOND the entry in the scenario's direction (above for a long, below for a short).
  // The flip often sits between the put wall and spot, so "short below the put wall, first level the flip"
  // put the level above the entry and still printed a positive R:R from the absolute distance. Such a
  // level is dropped (the next one takes its place) and R:R is read on the signed distance.
  // Direction of the levels: the scenario's side, or for an "either" scenario the side the stop implies
  // (a stop above the entry is a short's stop).
  const dir: "long" | "short" | null = side === "long" || side === "short" ? side : e != null && s != null && s !== e ? (s > e ? "short" : "long") : null;
  const beyond = (x: number | null): number | null => {
    if (x == null || e == null || dir == null) return x;
    return dir === "long" ? (x > e ? x : null) : (x < e ? x : null);
  };
  const r1 = beyond(target1 != null ? roundToTick(target1, t) : null);
  const r2 = beyond(target2 != null ? roundToTick(target2, t) : null);
  const t1 = r1 ?? r2;
  const t2 = r1 != null ? r2 : null;
  let rr1: number | null = null;
  if (e != null && s != null && t1 != null) {
    const risk = dir === "short" ? s - e : e - s;
    const reward = dir === "short" ? e - t1 : t1 - e;
    rr1 = risk > 0 && reward > 0 ? +(reward / risk).toFixed(2) : null;
  }
  const verb = side === "long" ? "BUY" : side === "short" ? "SELL" : "WAIT";
  let instruction = "";
  if (e == null) {
    instruction = `${verb} — wait for confirmation`;
  } else {
    const parts = [`${verb} ${fmtPrice(e, t)}`];
    if (s != null) parts.push(`stop ${fmtPrice(s, t)}`);
    if (t1 != null) parts.push(`T1 ${fmtPrice(t1, t)}`);
    if (t2 != null) parts.push(`T2 ${fmtPrice(t2, t)}`);
    if (rr1 != null) parts.push(`R:R ${rr1}`);
    instruction = parts.join(" · ");
  }
  return { side, entry: e, stop: s, target1: t1, target2: t2, rr1, instruction };
}

function noLevels(side: TradeSide = "either"): TradeLevels {
  return { side, entry: null, stop: null, target1: null, target2: null, rr1: null, instruction: "WAIT — conditional setup, no entry yet" };
}

// Per-event news context from today's catalysts + the gamma walls.
//
// Round 4: this used to print "BUY x · stop · T1 · T2" for every release,
// with stops and targets at hand-set fractions of the wall spread (0.15,
// 0.4, 0.8). Nothing validated those fractions and an order line for an
// unscored event is not desk practice, so the lines are now DESCRIPTIVE:
// the reaction being described and where the nearest dealer-gamma levels sit
// relative to spot (points and percent). No entries, stops, targets or verbs.
export function buildNewsPlaybook(
  events: Array<{ kind: string; label: string; timeLabel?: string }>,
  spot: number,
  cw: number,
  pw: number,
): DailyPlaybook["newsPlaybook"] {
  if (!events?.length) return undefined;
  const t = tick(spot);
  const out: NonNullable<DailyPlaybook["newsPlaybook"]> = [];
  const okLvl = (x: number) => Number.isFinite(x) && x > 0;
  const dist = (lvl: number) => {
    const d = lvl - spot;
    const pct = (d / spot) * 100;
    return `${d >= 0 ? "+" : "-"}${fmtPrice(Math.abs(d), t === 5 ? 1 : t)} pts, ${pct >= 0 ? "+" : "-"}${Math.abs(pct).toFixed(2)}%`;
  };
  // The walls are stated with their signed distance, wherever they sit: a call wall can be below the price.
  // No reaction is named. The card used to pair each release with a direction ("Hot print" under a red BEAR
  // box, "Weak jobs (recession fear)"): nothing here has measured which way a print moves the index.
  const callWall = okLvl(cw) ? `${CALL_WALL} ${fmtPrice(cw, t)} (${dist(cw)} from spot ${fmtPrice(spot, t)})` : `${CALL_WALL} unavailable`;
  const putWall = okLvl(pw) ? `${PUT_WALL} ${fmtPrice(pw, t)} (${dist(pw)} from spot ${fmtPrice(spot, t)})` : `${PUT_WALL} unavailable`;
  for (const ev of events) {
    out.push({ event: `${ev.label}${ev.timeLabel ? " · " + ev.timeLabel : ""}`, callWall, putWall, kind: "context-levels" });
  }

  return out;
}

/**
 * Bias points (hand-set heuristic, not fitted). Inputs: the market-only
 * composite, the estimated gamma regime, the squeeze direction, the VIX
 * 9D/30D ratio and the VIX level. A missing input adds no points to either
 * side (unavailable, never read as VIX 0 or a flat 1.00 term ratio).
 */
export function playbookBiasPoints(inp: Pick<PlaybookInputs, "marketScore" | "gamma" | "squeeze" | "term" | "vix">): {
  bullPts: number; bearPts: number; marketScore: number | null; v: number | null; vChg: number | null; termRatio: number | null;
  unavailable: string[];
} {
  const fin = (x: number | null | undefined): number | null => (x != null && Number.isFinite(x) ? x : null);
  const marketScore = fin(inp.marketScore);
  const v = fin(inp.vix.value);
  const vChg = fin(inp.vix.changePct);
  const termRatio = fin(inp.term.ratio9dOver30d);
  const unavailable: string[] = [];
  if (marketScore == null) unavailable.push("market composite");
  if (v == null) unavailable.push("VIX");
  if (termRatio == null) unavailable.push("VIX 9D/30D ratio");
  const bullPts =
    (marketScore == null ? 0 : marketScore > 60 ? 2 : marketScore > 50 ? 1 : 0) +
    (inp.gamma.regime === "positive" ? 2 : 0) +
    (inp.squeeze.direction === "up" ? 2 : 0) +
    (termRatio != null && termRatio < 0.95 ? 1 : 0);
  const bearPts =
    (marketScore == null ? 0 : marketScore < 40 ? 2 : marketScore < 50 ? 1 : 0) +
    (inp.gamma.regime === "negative" ? 2 : 0) +
    (inp.squeeze.direction === "down" ? 2 : 0) +
    (termRatio != null && termRatio > 1.05 ? 1 : 0) +
    (v != null && v > 25 ? 1 : 0);
  return { bullPts, bearPts, marketScore, v, vChg, termRatio, unavailable };
}

/** A scenario level may sit at most this many VIX-implied one-sigma daily moves from the price; beyond it the level is not a level of today. */
export const DAY_REACH_SIGMAS = 1.5;
/** Distance of the stand-in bound when there is no VIX and no level on that side of the price. Hand-set. */
export const NO_READ_BOUND_PCT = 0.01;
export interface DayBound { price: number; label: string; /** true: the day's reach was not known (no VIX) and this is an all-expiry wall or a hand-set stand-in. */ far: boolean }
/**
 * The upper and lower level the day's scenarios are built on. The "call wall" and "put wall" are the strikes
 * with the most estimated dealer gamma over every expiry in the chain window; on an index ETF those are
 * usually big round strikes many percent away (seen live: 700 and 775 with the price at 709), and scenarios
 * built on them describe moves that are not day moves. sigma is the VIX-implied one-sigma daily move
 * (spot x VIX / 100 / sqrt(252)): an implied figure, not a forecast.
 *   - With VIX: a wall on its own side of the price and within DAY_REACH_SIGMAS sigma is used; otherwise the
 *     nearest of Camarilla H4 / classic R1 (above) or L4 / S1 (below) inside that reach; otherwise one sigma.
 *   - Without VIX: the nearest of those pivots on its side of the price; with no pivot either, the wall is
 *     kept and marked far (the day's reach is not known).
 */
export function playbookDayBounds(
  spot: number, callWall: number, putWall: number, vix: number | null,
  piv: { h4: number; l4: number; r1: number; s1: number } | null, tk: number = 0,
): { upper: DayBound; lower: DayBound; sigma: number | null } {
  const sigma = vix != null && Number.isFinite(vix) && vix > 0 ? spot * (vix / 100) / Math.sqrt(252) : null;
  const reach = sigma != null ? DAY_REACH_SIGMAS * sigma : null;
  const snap = (x: number) => (tk > 0 ? Math.round(x / tk) * tk : x);
  const pick = (wall: number, wallLabel: string, cands: Array<[number | undefined, string]>, dir: 1 | -1): DayBound => {
    const onSide = (x: number | undefined): x is number => typeof x === "number" && Number.isFinite(x) && (x - spot) * dir > 0;
    const inReach = (x: number | undefined): x is number => onSide(x) && (reach == null || Math.abs(x - spot) <= reach);
    if (reach != null && inReach(wall)) return { price: wall, label: wallLabel, far: false };
    // With VIX the wall was just ruled out (beyond the reach, or on the other side). Without VIX there is no reach
    // to rule it out, so the wall stands beside the pivots and the nearest on its side is taken.
    const pool: Array<[number | undefined, string]> = reach == null ? [[wall, wallLabel], ...cands] : cands;
    const near = pool.filter((c): c is [number, string] => inReach(c[0])).sort((a, b) => Math.abs(a[0] - spot) - Math.abs(b[0] - spot))[0];
    if (near) return { price: near[0], label: near[1], far: reach == null && near[1] === wallLabel };
    if (sigma != null) return { price: snap(spot + dir * sigma), label: `one-sigma daily move ${dir > 0 ? "up" : "down"}, from VIX`, far: false };
    // No VIX, and nothing on this side of the price (the wall itself is on the other side or at the price): a
    // hand-set 1% from the price stands in, and says so.
    return { price: snap(spot * (1 + dir * NO_READ_BOUND_PCT)), label: `${(NO_READ_BOUND_PCT * 100).toFixed(0)}% ${dir > 0 ? "above" : "below"} the price, hand-set (no VIX, no level on this side)`, far: true };
  };
  return {
    sigma,
    upper: pick(callWall, `${CALL_WALL}`, [[piv?.h4, "Camarilla H4"], [piv?.r1, "classic R1"]], 1),
    lower: pick(putWall, `${PUT_WALL}`, [[piv?.l4, "Camarilla L4"], [piv?.s1, "classic S1"]], -1),
  };
}

export function buildDailyPlaybook(inp: PlaybookInputs): DailyPlaybook {
  const { spot, gamma, pivots, squeeze } = inp;
  const { bullPts, bearPts, marketScore, v, vChg, termRatio, unavailable } = playbookBiasPoints(inp);

  // Determine bias
  let bias: DailyPlaybook["bias"] = "neutral";
  let conviction: DailyPlaybook["conviction"] = "moderate";

  if (bullPts - bearPts >= 4) { bias = "bullish"; conviction = "high"; }
  else if (bullPts - bearPts >= 2) { bias = "bullish"; conviction = "moderate"; }
  else if (bearPts - bullPts >= 4) { bias = "bearish"; conviction = "high"; }
  else if (bearPts - bullPts >= 2) { bias = "bearish"; conviction = "moderate"; }
  else if (Math.abs(squeeze.score) > 50 || (v != null && v > 30)) { bias = "volatile"; conviction = "moderate"; }
  else { bias = "neutral"; conviction = "low"; }

  // Build scenarios: one description per place the price can be relative to the day's two levels. Conditions
  // and what the levels beyond are; no entries, no verbs of action.
  const scenarios: DailyPlaybook["scenarios"] = [];
  const tk = tick(spot);
  const day = playbookDayBounds(spot, gamma.callWall, gamma.putWall, v, pivots ? { h4: pivots.camarilla.h4, l4: pivots.camarilla.l4, r1: pivots.classic.r1, s1: pivots.classic.s1 } : null, tk);
  const cw = day.upper.price, pw = day.lower.price;
  const upL = day.upper.label, loL = day.lower.label;
  const U = `${fmtPrice(cw, tk)} (${upL})`, L = `${fmtPrice(pw, tk)} (${loL})`;
  const reach = day.sigma != null ? DAY_REACH_SIGMAS * day.sigma : null;
  // The gamma flip is a level of the day inside the same reach (or, with no VIX, between the two levels).
  const zgRaw = gamma.zeroGamma;
  const zg = zgRaw != null && (reach != null ? Math.abs(zgRaw - spot) <= reach : zgRaw > pw && zgRaw < cw) ? zgRaw : null;
  const step = day.sigma ?? (cw - pw);

  // The two nearest named levels beyond a bound, else half and one step beyond it.
  const named: Array<[number, string]> = [];
  if (pivots) {
    const c = pivots.classic, m = pivots.camarilla;
    for (const [x, n] of [[c.r1, "classic R1"], [c.r2, "classic R2"], [c.r3, "classic R3"], [c.s1, "classic S1"], [c.s2, "classic S2"], [c.s3, "classic S3"], [m.h4, "Camarilla H4"], [m.h5, "Camarilla H5"], [m.l4, "Camarilla L4"], [m.l5, "Camarilla L5"]] as Array<[number, string]>) {
      if (typeof x === "number" && Number.isFinite(x)) named.push([x, n]);
    }
  }
  if (zg != null) named.push([zg, TURN]);
  const unit = day.sigma != null ? "one-sigma daily move" : "range width";
  const beyond = (bound: number, dir: 1 | -1): { t1: number; t2: number; text: string } => {
    const outer = named.filter(([x]) => (x - bound) * dir >= tk && Math.abs(x - bound) <= 2 * step).sort((a, b) => Math.abs(a[0] - bound) - Math.abs(b[0] - bound)).slice(0, 2);
    if (outer.length === 2) return { t1: outer[0][0], t2: outer[1][0], text: `The next levels ${dir > 0 ? "above" : "below"} are ${fmtPrice(outer[0][0], tk)} (${outer[0][1]}) and ${fmtPrice(outer[1][0], tk)} (${outer[1][1]})` };
    const h = roundToTick(bound + dir * step * 0.5, tk), f = roundToTick(bound + dir * step, tk);
    if (outer.length === 1) {
      // The second level is measured from the first, so it always lies past it.
      const next = roundToTick(outer[0][0] + dir * Math.max(step * 0.5, tk), tk);
      return { t1: outer[0][0], t2: next, text: `The next level ${dir > 0 ? "above" : "below"} is ${fmtPrice(outer[0][0], tk)} (${outer[0][1]}); half a ${unit} past it is ${fmtPrice(next, tk)}` };
    }
    return { t1: h, t2: f, text: `No named level ${dir > 0 ? "above" : "below"} within two ${unit}s; half a ${unit} and a full ${unit} past it are ${fmtPrice(h, tk)} and ${fmtPrice(f, tk)}` };
  };
  const back = Math.max(2 * tk, roundToTick(step * 0.25, tk));
  const up = beyond(cw, 1), dn = beyond(pw, -1);
  const tendency = gamma.regime === "positive" ? "Estimated dealer gamma is positive: hedging flow tends to lean against moves toward either level (model)"
    : gamma.regime === "negative" ? "Estimated dealer gamma is negative: hedging flow tends to add to moves, so a move toward either level can run on (model)"
    : "Estimated dealer gamma is near zero: neither tendency is read";
  const inside = {
    name: `Inside — between ${fmtPrice(pw, tk)} and ${fmtPrice(cw, tk)}`,
    trigger: `Price stays between ${L} and ${U}`,
    target: tendency,
    invalidation: `A 15-min close above ${fmtPrice(cw, tk)} or below ${fmtPrice(pw, tk)}`,
    // No level box for this one: it has no reference level, and an empty instruction keeps the card from drawing a box.
    levels: { ...noLevels("either"), instruction: "" },
  };
  const above = {
    name: `Above ${fmtPrice(cw, tk)}`,
    trigger: `A 15-min close above ${U}`,
    target: up.text,
    invalidation: `A 15-min close back below ${fmtPrice(cw, tk)}`,
    levels: buildLevels("long", roundToTick(cw + tk, tk), roundToTick(cw - back, tk), up.t1, up.t2, spot),
  };
  const below = {
    name: `Below ${fmtPrice(pw, tk)}`,
    trigger: `A 15-min close below ${L}`,
    target: dn.text,
    invalidation: `A 15-min close back above ${fmtPrice(pw, tk)}`,
    levels: buildLevels("short", roundToTick(pw - tk, tk), roundToTick(pw + back, tk), dn.t1, dn.t2, spot),
  };
  // Order (the card's "largest / second / smallest weight"): hand-set from the gamma sign and the bias, not a probability.
  const nearUp = cw - spot <= spot - pw;
  const firstBreak = bias === "bullish" ? above : bias === "bearish" ? below : nearUp ? above : below;
  const otherBreak = firstBreak === above ? below : above;
  const ordered = gamma.regime === "positive" ? [inside, firstBreak, otherBreak] : [firstBreak, otherBreak, inside];
  (["primary", "secondary", "tail"] as const).forEach((odds, k) => scenarios.push({ ...ordered[k], odds }));

  // Gameplan bullets
  const gameplan: string[] = [];
  // Descriptive context only (R3-2 item 6): no structure (condors, spreads,
  // hedges) and no sizing advice. The gamma regime is a model estimate from
  // OI with an assumed dealer sign, not observed dealer positions.
  if (gamma.regime === "positive") {
    gameplan.push(`Estimated dealer gamma is positive: hedging flow tends to lean against moves (model). The day's two levels are ${L} and ${U}.`);
  } else if (gamma.regime === "negative") {
    gameplan.push(`Estimated dealer gamma is negative: hedging flow tends to add to moves (model), so a move through ${L} or ${U} can run on further than in a positive-gamma tape.`);
  } else {
    gameplan.push(`Estimated dealer gamma is near zero. ${zgRaw == null ? `The ${TURN} is unavailable.` : zg == null ? `The ${TURN} ${fmtPrice(zgRaw, tk)} lies beyond the day's reach.` : `Which side of the ${TURN} ${fmtPrice(zg, tk)} the price holds after the first 30 minutes shows which tendency applies.`}`);
  }
  if (day.sigma != null) {
    gameplan.push(`VIX-implied one-sigma daily move (VIX / sqrt(252)): about ${fmtPrice(roundToTick(day.sigma, tk), tk)} either way. An implied figure, not a forecast; real days often move further.`);
  }
  if (day.upper.far || day.lower.far) {
    gameplan.push(`No VIX read, so the day's reach is not known: ${[day.lower.far ? L : null, day.upper.far ? U : null].filter(Boolean).join(" and ")} ${day.upper.far && day.lower.far ? "are not sized to the day and may be" : "is not sized to the day and may be"} far from where the price trades today.`);
  }
  // The gamma levels that are not scenario levels today, each with its side, distance and reason.
  const farPct = (x: number) => `${(Math.abs(x - spot) / spot * 100).toFixed(1)}% ${x >= spot ? "above" : "below"}`;
  const why = (x: number, wantDir: 1 | -1 | 0) =>
    wantDir !== 0 && (x - spot) * wantDir <= 0 ? "on the other side of the price"
      : reach != null && Math.abs(x - spot) > reach ? `beyond ${DAY_REACH_SIGMAS} one-sigma daily moves`
      : "further than the nearest pivot on its side";
  const unused: string[] = [];
  if (gamma.putWall !== pw) unused.push(`${PUT_WALL} ${fmtPrice(gamma.putWall, tk)} (${farPct(gamma.putWall)}; ${why(gamma.putWall, -1)})`);
  if (gamma.callWall !== cw) unused.push(`${CALL_WALL} ${fmtPrice(gamma.callWall, tk)} (${farPct(gamma.callWall)}; ${why(gamma.callWall, 1)})`);
  if (zgRaw != null && zg == null) unused.push(`${TURN} ${fmtPrice(zgRaw, tk)} (${farPct(zgRaw)}; ${reach != null ? `beyond ${DAY_REACH_SIGMAS} one-sigma daily moves` : "outside the day's two levels"})`);
  if (unused.length) {
    gameplan.push(`Gamma levels over all expiries that are not scenario levels today: ${unused.join("; ")}. The walls are the strikes with the largest estimated dealer gamma, not day levels.`);
  }

  if (pivots) {
    const prox = proximityAnalysis(spot, pivots);
    if (prox.nearest) {
      // The pivot table's names carry a role in brackets ("L3 (fade)"); only the level's name is used here.
      gameplan.push(`Spot ${spot.toFixed(2)} is ${Math.abs(prox.nearest.value - spot).toFixed(2)} from the nearest pivot level, ${prox.nearest.name.replace(/\s*\(.*\)\s*$/, "")} at ${prox.nearest.value.toFixed(2)}.`);
    }
    gameplan.push(`Camarilla pivots around the price: H3 ${pivots.camarilla.h3.toFixed(1)} and L3 ${pivots.camarilla.l3.toFixed(1)} inside, H4 ${pivots.camarilla.h4.toFixed(1)} and L4 ${pivots.camarilla.l4.toFixed(1)} outside them.`);
  }

  if (squeeze.direction === "up" && squeeze.probability > 50) {
    gameplan.push(`Gamma-squeeze read skewed UP (score ${squeeze.score}, intensity ${squeeze.probability}/100, hand-set heuristic, not a probability); the ${gamma.callWall.toFixed(0)} ${CALL_WALL} (all expiries) is the level it refers to.`);
  } else if (squeeze.direction === "down" && squeeze.probability > 50) {
    gameplan.push(`Gamma-squeeze read skewed DOWN (score ${squeeze.score}, intensity ${squeeze.probability}/100, hand-set heuristic, not a probability); the ${gamma.putWall.toFixed(0)} ${PUT_WALL} (all expiries) is the level it refers to.`);
  }

  if (v != null && v > 25) {
    gameplan.push(`VIX ${v.toFixed(1)}${vChg != null ? ` (${vChg > 0 ? "+" : ""}${vChg.toFixed(1)}%)` : ""}: above 25, a stressed implied-vol level; ranges are wider than in calm tape.`);
  }

  // Summary narrative
  const summary = (() => {
    const parts: string[] = [];
    parts.push(`Dealer gamma is ${gamma.regime === "positive" ? "NET LONG" : gamma.regime === "negative" ? "NET SHORT" : "NEAR ZERO"} (${(gamma.totalGex / 1e9).toFixed(2)}B/1%).`);
    parts.push(`${gamma.regime === "positive" ? "Hedging flow tends to lean against moves (model)." : gamma.regime === "negative" ? "Hedging flow tends to add to moves (model)." : "Near the flip: neither tendency is read."}`);
    parts.push(v != null
      ? `VIX at ${v.toFixed(2)}${vChg != null ? ` (${vChg > 0 ? "+" : ""}${vChg.toFixed(1)}% d/d)` : " (change unavailable)"}.`
      : "VIX unavailable from Schwab.");
    parts.push(termRatio != null
      ? `VIX 9D/30D ratio ${termRatio.toFixed(3)} ${termRatio > 1 ? "(backwardation = near-term stress)" : "(contango = calm front-end)"}.`
      : "VIX 9D/30D term ratio unavailable.");
    parts.push(marketScore != null
      ? `Market-only composite ${marketScore}/100 (implied-vol and options-positioning gauges; ${bias === "bullish" ? "tilted up" : bias === "bearish" ? "tilted down" : "mixed"}).`
      : "Market-only composite unavailable.");
    if (squeeze.probability > 40) {
      parts.push(`Gamma-squeeze intensity ${squeeze.probability}/100 (heuristic) with a ${squeeze.direction.toUpperCase()} skew.`);
    }
    return parts.join(" ");
  })();

  const headline = (() => {
    // Descriptive headlines: what the inputs read, not what to trade.
    if (bias === "bullish" && conviction === "high") return "Inputs lean up: strong agreement";
    if (bias === "bullish") return "Inputs lean up: partial agreement";
    if (bias === "bearish" && conviction === "high") return "Inputs lean down: strong agreement";
    if (bias === "bearish") return "Inputs lean down: partial agreement";
    if (bias === "volatile") return "Unstable: near the turning point, or the VIX is elevated";
    return "Balanced inputs: no lean either way";
  })();

  // Key levels for the header
  // Gamma levels by their own names and side of the price; a one-sigma bound, when it is a scenario level, by its name.
  const resistance: { level: number; label: string }[] = [];
  const support: { level: number; label: string }[] = [];
  const side = (level: number, label: string) => { if (Number.isFinite(level) && level !== spot) (level > spot ? resistance : support).push({ level, label }); };
  side(gamma.callWall, levelCalcName("call-side-above"));
  side(gamma.putWall, levelCalcName("put-side-below"));
  if (zgRaw != null) side(zgRaw, levelCalcName("net-zero"));
  if (/one-sigma/.test(upL)) side(cw, "+1σ daily move (VIX)");
  if (/one-sigma/.test(loL)) side(pw, "−1σ daily move (VIX)");
  if (pivots) {
    // By side of spot, not by name: with spot above H3/H4/R1 those levels are below price and were
    // still listed under Resistance.
    const place = (level: number, label: string) => {
      if (!Number.isFinite(level)) return;
      (level > spot ? resistance : support).push({ level, label });
    };
    place(pivots.camarilla.h3, "Cam H3");
    place(pivots.camarilla.h4, "Cam H4");
    place(pivots.camarilla.l3, "Cam L3");
    place(pivots.camarilla.l4, "Cam L4");
    place(pivots.classic.r1, "Classic R1");
    place(pivots.classic.s1, "Classic S1");
  }
  resistance.sort((a, b) => a.level - b.level);
  support.sort((a, b) => b.level - a.level);

  // News playbook: per-event reaction map for today's catalysts
  // The news playbook describes the gamma walls themselves, so it is given the walls, not the day's levels.
  const newsPlaybook = buildNewsPlaybook(inp.todaysEvents ?? [], spot, gamma.callWall, gamma.putWall);

  return {
    headline,
    bias,
    conviction,
    summary,
    scenarios,
    newsPlaybook,
    keyLevels: { resistance, support },
    gameplan,
    unavailableInputs: unavailable,
  };
}
