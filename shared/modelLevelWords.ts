// The words for every level line on the Models chart (owner, 2026-11-25, pointing at "TURN PT" on the live
// chart: a tag nobody explains is no use to a reader). One table: the tag drawn on the line, written out in
// full, and one sentence on what the line means. The chart, the ladder under it and the legend all read it.

import { fractalTag } from "./fractalLevels";
import { levelCalcTag, levelCalcWord, levelSetLabel, type LevelCalcId, type LevelSetId } from "./levelPlainName";

/** The side counts' names inside a sentence, from the one table. */
const CALL_WALL = levelCalcWord("call-side-above");
const PUT_WALL = levelCalcWord("put-side-below");

export interface LevelWords { tag: string; means: string }

export const MODEL_LEVEL_WORDS: Record<string, LevelWords> = {
  zeroGamma:     { tag: levelCalcTag("net-zero"),   means: "Above this price swings tend to be smaller; below it they tend to be bigger." },
  callWall:      { tag: levelCalcTag("call-side-above"),         means: "The strike above the price with the most call positioning in this view's expiries. In this model rallies tend to stall here." },
  putWall:       { tag: levelCalcTag("put-side-below"),           means: "The strike below the price with the most put positioning in this view's expiries. In this model drops tend to slow here." },
  dominantMag:   { tag: levelCalcTag("model-strongest-pin"),   means: "The price with the most calming positioning. Modelled dealer hedging damps moves most near it; how often the price stays there is not counted here." },
  strongMag:     { tag: levelCalcTag("model-second-pin"),      means: "The next strongest such price; a common resting point on the way to the strongest pin." },
  upsidePivot:   { tag: levelCalcTag("model-above-ceiling"),   means: `The next level the model marks past the ceiling or ${CALL_WALL}: where the up route runs once that one gives way.` },
  downsidePivot: { tag: levelCalcTag("model-below-floor"),     means: `The next level the model marks past the floor or ${PUT_WALL}: where the down route runs once that one gives way.` },
  extremeVac: { tag: levelCalcTag("model-fast-move"), means: "The heaviest positioning of the kind that adds to moves; price tends to move through here quickly." },
  zommaBridge: { tag: levelCalcTag("model-shelf-below"), means: "The point below the price where calming positioning builds fastest; a place a dip may pause." },
  // 2026-12-07: it said "above this price the positioning stops calming moves", which is untrue when the price is
  // already under the turning point (seen live: FASTER ABOVE 7,306 under TURNING POINT 7,330). "Above" is right:
  // the level is only ever searched for upward from the price (server/models.ts). What it counts is said plainly.
  negGammaEntry: { tag: levelCalcTag("model-faster-above"),    means: "Counting up from the current price, the first strike where the positioning tips to the kind that adds to moves. A rally through it can speed up." },
  vannaFlip:     { tag: levelCalcTag("model-volatility-flip"), means: "Where the effect of rising or falling volatility on hedging switches direction. Matters most when the VIX is moving." },
  charmTarget:   { tag: levelCalcTag("model-top-above"), means: "The largest level just over the current price." },
  upperVomma:    { tag: levelCalcTag("model-far-above"), means: "The largest level well above the price: a marker for an outsized up day, not a usual stopping point." },
  lowerVomma:    { tag: levelCalcTag("model-far-below"), means: "The largest level well below the price: a marker for an outsized down day, not a usual stopping point." },
  mopexMaxPain: { tag: levelCalcTag("max-pain"), means: "The price at which the options in this window would be worth the least at expiry." },
  t1Up: { tag: "STRETCH 1 UP", means: "The current price plus 0.8 times the distance between this view's level below and level above." },
  t2Up: { tag: "STRETCH 2 UP", means: "The current price plus 1.6 times the distance between this view's level below and level above." },
  t1Down: { tag: "STRETCH 1 DOWN", means: "The current price minus 0.8 times the distance between this view's level below and level above." },
  t2Down: { tag: "STRETCH 2 DOWN", means: "The current price minus 1.6 times the distance between this view's level below and level above." },
};

// ── Which calculation a view's ceiling, floor and turning point come from ────────────────────────────────
// The SPX Today and Week views read three levels from the Signals card's map (server/sharedLevels.ts): those are the
// calming kind, "Ceiling" and "Floor". When that map names none, and on every other view (Month, 3 Months, another
// ticker), the strike is the model's own count of the call side or the put side: "Call wall" and "Put wall". So the
// name follows the source, and a caller that does not say the source gets the count's name, never "ceiling".

/** The tag beside a count that stands in for a level the Signals map did not name. */
export const MODEL_OWN_TAG = "model's own count";
/** The short mark where there is no room for the tag (a chart's right-edge label). */
export const MODEL_OWN_MARK = "OWN";

const OWN_NAME: Record<string, "ceiling" | "floor"> = { callWall: "ceiling", putWall: "floor" };
const SHARED_CALC: Record<string, LevelCalcId> = { callWall: "net-calming-above", putWall: "net-calming-below" };
const COUNT_CALC: Record<string, LevelCalcId> = { callWall: "call-side-above", putWall: "put-side-below" };

/** Where a view's three levels come from: the names read from the shared map, and those it kept as its own (server LevelSource). */
export interface LevelSourceLike { own: readonly string[]; shared?: readonly string[]; view?: string }

/** True when the view reads this ceiling or floor from the Signals map (or the opening re-read of it). */
export function modelLevelIsShared(kind: string, source: LevelSourceLike | null | undefined): boolean {
  const name = OWN_NAME[kind];
  return !!name && !!source && (Array.isArray(source.shared) ? source.shared.includes(name) : Array.isArray(source.own) && !source.own.includes(name));
}

/**
 * True when this view reads its levels from the Signals card and this one is the stand-in, the model's own count. False
 * for every other level, and for a view with no level source (its header already says every level is its own).
 */
export function modelLevelIsOwn(kind: string, source: LevelSourceLike | null | undefined): boolean {
  const name = OWN_NAME[kind];
  return !!name && !!source && Array.isArray(source.own) && source.own.includes(name);
}

/** The calculation behind a view's call-side or put-side slot, by its source. Null for any other kind. */
export function modelWallCalc(kind: string, source: LevelSourceLike | null | undefined): LevelCalcId | null {
  return kind in OWN_NAME ? (modelLevelIsShared(kind, source) ? SHARED_CALC : COUNT_CALC)[kind] : null;
}

/** The tag on a level line. `source` is the view's level source; without one the two walls carry the count's names. */
export function modelLevelTag(kind: string, source?: LevelSourceLike | null): string {
  const calc = modelWallCalc(kind, source);
  if (calc) return levelCalcTag(calc);
  // Pivots, recent highs and lows, and unusual-volume areas on the nested-horizon chart (shared/fractalLevels.ts).
  return MODEL_LEVEL_WORDS[kind]?.tag ?? fractalTag(kind) ?? kind.toUpperCase();
}

/** The same name inside a sentence: "ceiling", "call wall". */
export const modelWallWord = (kind: "callWall" | "putWall", source: LevelSourceLike | null | undefined): string => levelCalcWord(modelWallCalc(kind, source)!);

/** The tag for a level row: "CEILING", or "CALL WALL · model's own count" where the Signals map named none. */
export function modelLevelTagFor(kind: string, source: LevelSourceLike | null | undefined): string {
  const tag = modelLevelTag(kind, source);
  return modelLevelIsOwn(kind, source) ? `${tag} · ${MODEL_OWN_TAG}` : tag;
}

/** What the two calming levels mean; SNIPR reads its clause from here. */
export const SHARED_MEANS: Readonly<Record<"callWall" | "putWall", string>> = {
  callWall: "The strike above the price where hedging calms moves most. Rallies tend to stall here; a break above it opens the second level above.",
  putWall: "The strike below the price where hedging calms moves most. Drops tend to slow here; a break below it opens the second level below.",
};
/** One sentence on what a level line means, by its source. */
export function modelLevelMeans(kind: string, source?: LevelSourceLike | null): string | null {
  return (modelLevelIsShared(kind, source) ? SHARED_MEANS[kind as "callWall" | "putWall"] : null) ?? MODEL_LEVEL_WORDS[kind]?.means ?? null;
}

/** One group of a card's levels under one chip: the set, when that set was read, and the levels in it. */
export interface LevelSetGroup {
  set: LevelSetId;
  takenAtMs: number | null;
  /** The levels, in the table's words ("ceiling", "turning point"). Empty: every other level on the card. */
  names: string[];
  /** Whose options, when they are not the ticker on screen's own. */
  from?: string | null;
}

const SHARED_WORD: Record<string, string> = { callWall: "ceiling", putWall: "floor", zeroGamma: "turning point" };

/**
 * The set ONE level of a Models view belongs to. Never the view as a whole: when the Signals map names a floor and no
 * ceiling, the floor is the map's and the call wall beside it is the model's own count, over other expiries.
 */
export function modelLevelSet(horizon: string, kind: string, source: LevelSourceLike | null | undefined): LevelSetId {
  if (horizon === "monthly") return "viewMonth";
  if (horizon === "quarterly") return "viewQuarter";
  const word = SHARED_WORD[kind];
  const shared = !!word && !!source && (Array.isArray(source.shared) ? source.shared.includes(word) : Array.isArray(source.own) && !source.own.includes(word));
  return shared ? (horizon === "weekly" ? "week" : "session") : "viewOwn";
}

/** A level's name inside a sentence, by its source: "ceiling", "call wall", "strongest pin", "stretch 2 up". */
export const modelLevelWord = (kind: string, source?: LevelSourceLike | null): string => modelLevelTag(kind, source).toLowerCase();

/** Levels gathered under their sets, first met first: one chip for each set and read time. */
export function groupLevelSets(rows: ReadonlyArray<{ set: LevelSetId; takenAtMs: number | null; name: string; from?: string | null }>): LevelSetGroup[] {
  const out: LevelSetGroup[] = [];
  for (const r of rows) {
    const g = out.find((x) => x.set === r.set && x.takenAtMs === r.takenAtMs && (x.from ?? null) === (r.from ?? null));
    if (!g) out.push({ set: r.set, takenAtMs: r.takenAtMs, names: [r.name], ...(r.from ? { from: r.from } : {}) });
    else if (!g.names.includes(r.name)) g.names.push(r.name);
  }
  return out;
}

/** A level's name on a row: "Ceiling", "Call wall", "Second level above", "Stretch 2 up", "Max pain". */
export const modelLevelName = (kind: string, source?: LevelSourceLike | null): string => { const w = modelLevelWord(kind, source); return w.charAt(0).toUpperCase() + w.slice(1); };

/** The levels the Trade Desk's boxes take from the Models week view, by the box's group. */
export const DESK_BOX_KINDS = { positioning: ["callWall", "putWall", "zeroGamma", "dominantMag"], weekly: ["upsidePivot", "downsidePivot", "t2Up", "t2Down", "mopexMaxPain"] } as const;
type DeskView = { horizon?: string; levels?: ReadonlyArray<{ kind: string; price: number | null }>; levelSource?: (LevelSourceLike & { readAtMs?: number | null }) | null; chainAsOfMs?: number | null } | null;
type DeskSnap = { gammaAsOf?: number | null; gamma?: { callWall?: number | null; putWall?: number | null; zeroGamma?: number | null } | null } | null;

/**
 * The Trade Desk's boxes: the names of the two walls and the chips over each group of boxes. A box the week view did not
 * fill is SPY's 45-day read (the walls and the turning point only), so one group can hold three sets.
 */
export function deskBoxSets(view: DeskView, snap: DeskSnap): { up: string; down: string; positioning: LevelSetGroup[]; weekly: LevelSetGroup[] } {
  const src = view?.levelSource ?? null, h = String(view?.horizon ?? "weekly");
  const has = (k: string) => (view?.levels ?? []).some((l) => l.kind === k && l.price != null);
  const g = snap?.gamma ?? null, back: Record<string, number | null | undefined> = { callWall: g?.callWall, putWall: g?.putWall, zeroGamma: g?.zeroGamma };
  const rowsOf = (kinds: readonly string[]) => kinds.flatMap((k) => {
    if (has(k)) {
      const set = modelLevelSet(h, k, src);
      return [{ set, takenAtMs: set === "session" || set === "week" ? src?.readAtMs ?? null : view?.chainAsOfMs ?? null, name: modelLevelWord(k, src) }];
    }
    return back[k] != null ? [{ set: "month45" as const, takenAtMs: snap?.gammaAsOf ?? null, name: modelLevelWord(k), from: "SPY" }] : [];
  });
  return { up: modelLevelName("callWall", has("callWall") ? src : null), down: modelLevelName("putWall", has("putWall") ? src : null), positioning: groupLevelSets(rowsOf(DESK_BOX_KINDS.positioning)), weekly: groupLevelSets(rowsOf(DESK_BOX_KINDS.weekly)) };
}

/** Edge Lab's three levels by where each was read: the walls from SPY's options, the turning point from its own chain. */
export function briefingSetGroups(symbol: string, l: { callWall: number | null; putWall: number | null; zeroGamma: number | null; readAtMs?: number | null; zeroGammaFrom?: { symbol: string; readAtMs: number | null } | null }): LevelSetGroup[] {
  const from = /^(\$?SPX|\^GSPC)/i.test(symbol) ? "SPY" : null, z = l.zeroGammaFrom ?? null;
  const walls = (["callWall", "putWall"] as const).filter((k) => l[k] != null).map((k) => ({ set: "month45" as const, takenAtMs: l.readAtMs ?? null, name: modelLevelWord(k), from }));
  return groupLevelSets([...walls, ...(l.zeroGamma != null ? [{ set: "month45" as const, takenAtMs: z ? z.readAtMs : l.readAtMs ?? null, name: levelCalcWord("net-zero"), from: z ? (from ? z.symbol : null) : from }] : [])]);
}

/** On a face short of words the first chip stands bare, the map's before the model's own count, and each other chip names its levels. */
export const faceSetGroups = (groups: readonly LevelSetGroup[]): LevelSetGroup[] => [...groups].sort((a, b) => Number(a.set === "viewOwn") - Number(b.set === "viewOwn"));
/** The words the chips add to a face, as client/src/components/levels/LevelSetChips.tsx draws them with `nameOnly`. */
export const setGroupsText = (groups: readonly LevelSetGroup[] | null | undefined): string =>
  faceSetGroups(groups ?? []).map((g, i) => `${i > 0 ? `${g.names.length ? g.names.join(", ") : "other levels"} ` : ""}${g.from ? `${g.from} ` : ""}${levelSetLabel(g.set)}`).join(" ");

/**
 * A view's chips: the Signals map's levels under the map's set and the map's read time, the model's own under its own set
 * and its own chain's time. `others`: the card also lists levels only the model counts (the strongest pin, the stretch
 * levels), so the own-count chip is there even when the map names all three.
 */
export function modelSetGroups(horizon: string, kinds: readonly string[], source: LevelSourceLike | null | undefined, at: { sharedAtMs: number | null; ownAtMs: number | null }, others = false): LevelSetGroup[] {
  const groups = groupLevelSets(kinds.map((k) => {
    const set = modelLevelSet(horizon, k, source);
    return { set, takenAtMs: set === "session" || set === "week" ? at.sharedAtMs : at.ownAtMs, name: modelLevelWord(k, source) };
  }));
  if (others && !groups.some((g) => g.set !== "session" && g.set !== "week")) groups.push({ set: modelLevelSet(horizon, "dominantMag", source), takenAtMs: at.ownAtMs, names: [] });
  return groups;
}

/** Which expiries the model's own count covers, by the Signals view it stands in for (server/models.ts DTE_MAX: daily 2, weekly 7). */
export function modelOwnWindowWords(view: "today" | "week"): string {
  return view === "today" ? "the expiries up to 2 days out" : "the expiries up to 7 days out";
}
