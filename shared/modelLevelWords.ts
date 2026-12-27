// The words for every level line on the Models chart (owner, 2026-11-25, pointing at "TURN PT" on the live
// chart: a tag nobody explains is no use to a reader). One table: the tag drawn on the line, written out in
// full, and one sentence on what the line means. The chart, the ladder under it and the legend all read it.

import { fractalTag } from "./fractalLevels";

export interface LevelWords { tag: string; means: string }

export const MODEL_LEVEL_WORDS: Record<string, LevelWords> = {
  zeroGamma:     { tag: "TURNING POINT",   means: "Above this price swings tend to be smaller; below it they tend to be bigger." },
  callWall:      { tag: "CEILING",         means: "The heaviest level above the price. Rallies tend to stall here; a break above it opens the level above the ceiling." },
  putWall:       { tag: "FLOOR",           means: "The heaviest level below the price. Drops tend to slow here; a break below it opens the level below the floor." },
  dominantMag:   { tag: "STRONGEST PIN",   means: "The price with the most calming positioning. Modelled dealer hedging damps moves most near it; how often the price stays there is not counted here." },
  strongMag:     { tag: "SECOND PIN",      means: "The next strongest such price; a common resting point on the way to the strongest pin." },
  upsidePivot:   { tag: "ABOVE CEILING",   means: "The next level the model marks above the ceiling: where the up route runs once the ceiling gives way." },
  downsidePivot: { tag: "BELOW FLOOR",     means: "The next level the model marks below the floor: where the down route runs once the floor gives way." },
  extremeVac: { tag: "FAST-MOVE ZONE", means: "The heaviest positioning of the kind that adds to moves; price tends to move through here quickly." },
  zommaBridge: { tag: "SHELF BELOW", means: "The point below the price where calming positioning builds fastest; a place a dip may pause." },
  // 2026-12-07: it said "above this price the positioning stops calming moves", which is untrue when the price is
  // already under the turning point (seen live: FASTER ABOVE 7,306 under TURNING POINT 7,330). "Above" is right:
  // the level is only ever searched for upward from the price (server/models.ts). What it counts is said plainly.
  negGammaEntry: { tag: "FASTER ABOVE",    means: "Counting up from the current price, the first strike where the positioning tips to the kind that adds to moves. A rally through it can speed up." },
  vannaFlip:     { tag: "VOLATILITY FLIP", means: "Where the effect of rising or falling volatility on hedging switches direction. Matters most when the VIX is moving." },
  charmTarget:   { tag: "TOP LEVEL ABOVE", means: "The largest level just over the current price." },
  upperVomma:    { tag: "FAR LEVEL ABOVE", means: "The largest level well above the price: a marker for an outsized up day, not a usual stopping point." },
  lowerVomma:    { tag: "FAR LEVEL BELOW", means: "The largest level well below the price: a marker for an outsized down day, not a usual stopping point." },
  mopexMaxPain: { tag: "MAX PAIN", means: "The price at which the options in this window would be worth the least at expiry." },
  t1Up: { tag: "STRETCH 1 UP", means: "The current price plus 0.8 times the distance from floor to ceiling." },
  t2Up: { tag: "STRETCH 2 UP", means: "The current price plus 1.6 times the distance from floor to ceiling." },
  t1Down: { tag: "STRETCH 1 DOWN", means: "The current price minus 0.8 times the distance from floor to ceiling." },
  t2Down: { tag: "STRETCH 2 DOWN", means: "The current price minus 1.6 times the distance from floor to ceiling." },
};

export function modelLevelTag(kind: string): string {
  // Pivots, recent highs and lows, and unusual-volume areas on the nested-horizon chart (shared/fractalLevels.ts).
  return MODEL_LEVEL_WORDS[kind]?.tag ?? fractalTag(kind) ?? kind.toUpperCase();
}

// ── A ceiling or floor that is the model's own pick, not the Signals level ───────────────────────────────
// The SPX Today and This-week views take ceiling, floor and turning point from the Signals card's map
// (server/sharedLevels.ts). When that map names no ceiling or no floor, the model falls back to its own pick,
// a different count. Seen live at 12:51 PM ET on Monday, December 7, 2026: Signals had neither, Models drew
// CEILING 7,211 and FLOOR 7,161 under the same plain names. The fallback now carries a tag on the level
// itself, and the tap-to-define sheet (shared/levelGlossary.ts) says how the two counts differ.

/** The short tag on a fallback ceiling or floor. */
export const MODEL_OWN_TAG = "model's own count";
/** The short mark where there is no room for the tag (a chart's right-edge label). */
export const MODEL_OWN_MARK = "OWN";

const OWN_NAME: Record<string, "ceiling" | "floor"> = { callWall: "ceiling", putWall: "floor" };

/** Where a view's ceiling, floor and turning point come from: the names it kept as its own (server LevelSource). */
export interface LevelSourceLike { own: readonly string[] }

/**
 * True when this view takes its levels from the Signals card and this ceiling or floor is the fallback, the
 * model's own pick. False for every other level, and for a view with no level source (it never takes the
 * Signals levels, and its header already says every level is its own).
 */
export function modelLevelIsOwn(kind: string, source: LevelSourceLike | null | undefined): boolean {
  const name = OWN_NAME[kind];
  return !!name && !!source && Array.isArray(source.own) && source.own.includes(name);
}

/** The tag for a level row: "CEILING", or "CEILING · model's own count" on the fallback. */
export function modelLevelTagFor(kind: string, source: LevelSourceLike | null | undefined): string {
  const tag = modelLevelTag(kind);
  return modelLevelIsOwn(kind, source) ? `${tag} · ${MODEL_OWN_TAG}` : tag;
}

/** Which expiries the model's own ceiling and floor count, by the Signals view it stands in for (server/models.ts DTE_MAX: daily 2, weekly 7). */
export function modelOwnWindowWords(view: "today" | "week"): string {
  return view === "today" ? "the expiries up to 2 days out" : "the expiries up to 7 days out";
}
