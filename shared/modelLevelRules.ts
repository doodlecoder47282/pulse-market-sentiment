// shared/modelLevelRules.ts
//
// The numbers the Models tab's own levels are built with (server/models.ts extractLevels). Kept here so the
// code that builds the levels and the "How these levels are found" panel (shared/levelDerivation.ts) read
// the same numbers: when one changes, the words change with it. Every value below is the one the model has
// used; none was changed when it moved here (2026-12-07).

/** Expiries counted by each view, in calendar days to expiry (shared/levelScope.ts; server/models.ts DTE_MAX holds the same). */
export { MODEL_DTE_MAX } from "./levelScope";

/** Ceiling, floor, pins: strikes within this share of the price. Hand-set. */
export const WALL_BAND_PCT = 0.15;
/** Fast-move zone, downside target clamp, faster-above: within this many of the view's VIX-based sigmas. Hand-set. */
export const SEARCH_SIGMAS = 2;
/** The VIX-based sigma (sigmaBand): VIX clamped to this range, this value when missing, over these trading days. Hand-set. */
export const SIGMA_VIX_CLAMP = [8, 80] as const;
export const SIGMA_VIX_MISSING = 18;
export const SIGMA_DAYS = { daily: 1, weekly: 5, monthly: 21, quarterly: 63 } as const;
/** Upside target: the volatility flip when it is above the ceiling, else the ceiling times this; with no flip, times the second. Hand-set. */
export const UPSIDE_TARGET_X = { pastFlip: 1.008, noFlip: 1.005 } as const;
/** Downside target: the time-decay flip when it is below the floor, else the floor times this; with no flip, times the second. Hand-set. */
export const DOWNSIDE_TARGET_X = { pastFlip: 0.992, noFlip: 0.995 } as const;
/** Stretch levels: the price plus or minus these multiples of floor-to-ceiling (2% of the price when either is missing). Hand-set. */
export const STRETCH_X = { t1: 0.8, t2: 1.6, missingSpreadPct: 0.02 } as const;
/** Volatility flip shown within this many sigmas; top level above searched within this many. Hand-set. */
export const VANNA_FLIP_SIGMAS = 1.5;
export const CHARM_TARGET_SIGMAS = 1.5;
/** Far levels above and below: between these sigma multiples. Hand-set. */
export const FAR_LEVEL_SIGMAS = [1, 2.5] as const;
