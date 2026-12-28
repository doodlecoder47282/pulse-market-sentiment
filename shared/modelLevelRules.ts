// shared/modelLevelRules.ts
//
// The numbers the Models tab's own levels are built with (server/models.ts extractLevels). Kept here so the
// code that builds the levels and the "How these levels are found" panel (shared/levelDerivation.ts) read
// the same numbers: when one changes, the words change with it. Every value below is the one the model has
// used; none was changed when it moved here (2026-12-07).

import { levelCalcWord } from "./levelPlainName";
import { vixToAtmPct } from "./vol";

/** Expiries counted by each view, in calendar days to expiry (shared/levelScope.ts; server/models.ts DTE_MAX holds the same). */
export { MODEL_DTE_MAX } from "./levelScope";

/** Ceiling, floor, pins: strikes within this share of the price. Hand-set. */
export const WALL_BAND_PCT = 0.15;
/** Fast-move zone, downside target clamp, faster-above: within this many of the view's VIX-based sigmas. Hand-set. */
export const SEARCH_SIGMAS = 2;
/** The VIX-based sigma (viewSigma): VIX clamped to this range, over these trading days. Hand-set. */
export const SIGMA_VIX_CLAMP = [8, 80] as const;
export const SIGMA_DAYS = { daily: 1, weekly: 5, monthly: 21, quarterly: 63 } as const;
/** Upside target: the volatility flip when it is above the ceiling, else the ceiling times this; with no flip, times the second. Hand-set. */
export const UPSIDE_TARGET_X = { pastFlip: 1.008, noFlip: 1.005 } as const;
/** Downside target: the time-decay flip when it is below the floor, else the floor times this; with no flip, times the second. Hand-set. */
export const DOWNSIDE_TARGET_X = { pastFlip: 0.992, noFlip: 0.995 } as const;
/** Stretch levels: the price plus or minus these multiples of floor-to-ceiling. Hand-set. None when the floor or the ceiling is missing. */
export const STRETCH_X = { t1: 0.8, t2: 1.6 } as const;
/** Volatility flip shown within this many sigmas; top level above searched within this many. Hand-set. */
export const VANNA_FLIP_SIGMAS = 1.5;
export const CHARM_TARGET_SIGMAS = 1.5;
/** Far levels above and below: between these sigma multiples. Hand-set. */
export const FAR_LEVEL_SIGMAS = [1, 2.5] as const;

/** A VIX that can be used: a finite reading above zero. */
export const vixRead = (vix: number | null | undefined): vix is number => typeof vix === "number" && Number.isFinite(vix) && vix > 0;

/**
 * One sigma of the price over a view, from the VIX turned into at-the-money volatility; null when there is no VIX.
 * (A VIX of 18 stood in for a missing one, and the levels searched for within it were named as if it had been read.)
 */
export function viewSigma(spot: number, vix: number | null | undefined, horizon: keyof typeof SIGMA_DAYS): number | null {
  if (!vixRead(vix)) return null;
  const vol = vixToAtmPct(Math.max(SIGMA_VIX_CLAMP[0], Math.min(SIGMA_VIX_CLAMP[1], vix))) / 100;
  return spot * vol * Math.sqrt(SIGMA_DAYS[horizon] / 252);
}

/** Which levels a view leaves out, and why: one sentence each, or null when none is left out for a missing read. */
export function levelsNotRead(i: { vix: number | null | undefined; ceiling: boolean; floor: boolean; /** The dealer-map levels are part of this build (?experimental=0 leaves them out). */ experimental: boolean }): string | null {
  const out: string[] = [];
  // Only levels this build would have shown: the dealer-map ones when it carries them, "below floor" when there is a floor.
  const names = [levelCalcWord("model-fast-move"), ...(i.floor ? [levelCalcWord("model-below-floor")] : []), ...(i.experimental ? [levelCalcWord("model-faster-above"), levelCalcWord("model-volatility-flip"), levelCalcWord("model-shelf-below"), levelCalcWord("model-top-above"), "far levels"] : [])];
  if (!vixRead(i.vix)) out.push(`Not read, because the VIX that sets their search range was not read: ${names.join(", ")}.`);
  if (!i.ceiling || !i.floor) out.push(`Stretch levels: not read, because there is no level ${!i.ceiling && !i.floor ? "above or below the price" : !i.ceiling ? "above the price" : "below the price"} to measure from.`);
  return out.length ? out.join(" ") : null;
}
