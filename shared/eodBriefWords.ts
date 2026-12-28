// shared/eodBriefWords.ts
//
// The level names in the Trade Desk's end-of-day brief, from the one naming table (master list X5): the same words as
// the boxes the brief is built from. The two levels each side of the price are named by where the box read them (the
// week's map: Ceiling and Floor; the model's own count: Call wall and Put wall), so the page sends the two names with the
// prices. The saved plays (server/mocPlayRecord.ts) hold types, directions and prices and no level name, so a change of
// words here changes no record.
import { LEVEL_CALCS, levelCalcName, type LevelCalcId } from "./levelPlainName";
import { modelLevelName } from "./modelLevelWords";

export interface BriefNames { up: string; down: string; turn: string; flip: string; pin: string; upside: string; downside: string; t2up: string; t2down: string; mopex: string; vanna: string; zomma: string; charm: string; negGamma: string; upperVomma: string; lowerVomma: string }

const one = (sent: unknown, ids: readonly [LevelCalcId, LevelCalcId]): string => ids.map(levelCalcName).find((n) => n === sent) ?? levelCalcName(ids[1]);

/** The names, capitalised. `sent`: what the page says its two boxes are; anything that is not a table name is the count's. */
export function briefNames(sent?: { up?: unknown; down?: unknown } | null): BriefNames {
  const turn = levelCalcName("net-zero");
  return {
    up: one(sent?.up, ["net-calming-above", "call-side-above"]), down: one(sent?.down, ["net-calming-below", "put-side-below"]),
    turn, flip: `${turn} (breakout)`, pin: levelCalcName("model-strongest-pin"),
    upside: modelLevelName("upsidePivot"), downside: modelLevelName("downsidePivot"), t2up: modelLevelName("t2Up"), t2down: modelLevelName("t2Down"),
    mopex: modelLevelName("mopexMaxPain"), vanna: modelLevelName("vannaFlip"), zomma: modelLevelName("zommaBridge"), charm: modelLevelName("charmTarget"),
    negGamma: modelLevelName("negGammaEntry"), upperVomma: modelLevelName("upperVomma"), lowerVomma: modelLevelName("lowerVomma"),
  };
}
/** Inside a sentence: "ceiling". */
export const inLine = (name: string): string => name.charAt(0).toLowerCase() + name.slice(1);
/** What each row of the brief's table is, in a few words. */
export const BRIEF_ROLES = {
  up: "level above the price", down: "level below the price", turn: LEVEL_CALCS["net-zero"].basis, pin: "most calming positioning",
  upside: "next level past the one above", downside: "next level past the one below", t2up: "price plus 1.6 times the width", t2down: "price minus 1.6 times the width",
  mopex: "where the options pay out least", typed: "typed in or read from the chain",
} as const;
