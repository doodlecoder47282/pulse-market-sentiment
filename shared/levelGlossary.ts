// What each level on the desk is, for the tap-to-define sheet (owner, 2026-12-06: "ability to define each
// level"). Pure. One entry per level name the reader can see: what it is, how it is found, and what it is
// not. The one-sentence meanings for the Models chart come from shared/modelLevelWords.ts so the sheet and
// the chart legend can never disagree.

import { MODEL_LEVEL_WORDS } from "./modelLevelWords";

export interface LevelDefinition {
  /** The name as the desk writes it. */
  name: string;
  /** One sentence: what the level means for the price. */
  means: string;
  /** One sentence: where the number comes from. */
  from: string;
  /** One sentence: the limit. */
  not: string;
}

const POSITIONING = "Read from the open option contracts at each strike, weighted by how strongly each one makes dealers hedge.";
const MODEL = "A model: it assumes dealers hold the other side of the open contracts, and a level is a tendency, not a wall the price must respect.";

const FROM: Record<string, string> = {
  zeroGamma: "The price where the modelled dealer hedging switches from working against moves to adding to them.",
  callWall: "The heaviest strike above the price on the option map being read.",
  putWall: "The heaviest strike below the price on the option map being read.",
  dominantMag: "The strike with the largest calming total on the map.",
  strongMag: "The strike with the second largest calming total on the map.",
  mopexMaxPain: "For each possible closing price, add up what every open option would pay out; this is the price where that sum is smallest.",
  t1Up: "Arithmetic on the floor and ceiling (2% of the price stands in when either is missing), not a separate reading of positioning.",
  t2Up: "Arithmetic on the floor and ceiling (2% of the price stands in when either is missing), not a separate reading of positioning.",
  t1Down: "Arithmetic on the floor and ceiling (2% of the price stands in when either is missing), not a separate reading of positioning.",
  t2Down: "Arithmetic on the floor and ceiling (2% of the price stands in when either is missing), not a separate reading of positioning.",
};

const EXTRA: LevelDefinition[] = [
  { name: "TIME-DECAY FLIP", means: "Where the pull that comes from options losing value as the day passes switches direction.", from: POSITIONING, not: MODEL },
  { name: "DECAY PULL ZONE", means: "The band of prices where that time-decay pull is strongest; price can drift toward it late in the day.", from: POSITIONING, not: MODEL },
  { name: "FLIP ZONE", means: "The band between the turning point and the time-decay flip: inside it the two effects on hedging are switching over, so behaviour is least settled.", from: "The two prices are found separately from the open option contracts; the band is the stretch between them.", not: MODEL },
  { name: "MAIN PIVOT", means: "The middle price the day's bull and bear paths are measured from.", from: "The turning point, or the strongest pin when no turning point is found.", not: MODEL },
  { name: "MAGNET", means: "A price where three or more separate readings land together.", from: "Counted from monthly pivots, quarterly retracement levels, option walls, moving averages, heavy-volume prices and momentum extremes that fall within half a percent of each other.", not: "Agreement between readings is not a forecast; it marks where to watch." },
  { name: "KEY LEVEL", means: "A price where two separate readings land together.", from: "Counted the same way as a magnet (readings within half a percent of each other), with two in place of three.", not: "Agreement between readings is not a forecast; it marks where to watch." },
  { name: "UNUSUAL-VOLUME AREA", means: "A price band where far more shares than usual changed hands.", from: "Five-minute stretches that traded at least three times what the same five minutes of the day usually trade on the other recent sessions, placed by price.", not: "Heavy volume says the price mattered to someone; it does not say who traded or which way they lean." },
  { name: "TOP OF THE PRICED MOVE", means: "The upper edge of the move options were pricing for the session.", from: "The price plus the cost of the at-the-money call and put together.", not: "About two sessions in five end outside a move priced this way (the two options together cost about 0.8 of one typical move); it is a yardstick, not a limit." },
  { name: "BOTTOM OF THE PRICED MOVE", means: "The lower edge of the move options were pricing for the session.", from: "The price minus the cost of the at-the-money call and put together.", not: "About two sessions in five end outside a move priced this way (the two options together cost about 0.8 of one typical move); it is a yardstick, not a limit." },
];

const ALIASES: Record<string, string> = {
  "CEILING ABOVE": "CEILING", "FLOOR BELOW": "FLOOR", "PIN LEVEL": "STRONGEST PIN", "KEY": "KEY LEVEL",
  "TURNING POINT TO TIME-DECAY FLIP": "FLIP ZONE", "TURNING POINT (NO TIME-DECAY FLIP FOUND)": "TURNING POINT",
};

const TABLE: Map<string, LevelDefinition> = (() => {
  const m = new Map<string, LevelDefinition>();
  for (const [kind, w] of Object.entries(MODEL_LEVEL_WORDS)) m.set(w.tag, { name: w.tag, means: w.means, from: FROM[kind] ?? POSITIONING, not: MODEL });
  for (const e of EXTRA) m.set(e.name, e);
  return m;
})();

const norm = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");

/** The definition for a level name as drawn anywhere on the desk, or null when the desk has none. */
export function defineLevel(label: string | null | undefined): LevelDefinition | null {
  if (!label) return null;
  const k = norm(label);
  return TABLE.get(k) ?? TABLE.get(ALIASES[k] ?? "") ?? null;
}

export const definedLevelNames = (): string[] => [...TABLE.keys()];
