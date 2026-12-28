// What each level on the desk is, for the tap-to-define sheet (owner, 2026-12-06: "ability to define each
// level"). Pure. One entry per level name the reader can see: what it is, how it is found, and what it is
// not. The one-sentence meanings for the Models chart come from shared/modelLevelWords.ts so the sheet and
// the chart legend can never disagree.

import { MODEL_LEVEL_WORDS, MODEL_OWN_TAG } from "./modelLevelWords";
import { levelCalcTag, levelCalcWord, levelCalcName } from "./levelPlainName";
import { plainLevelName } from "./plainLevelName";
import { FLOOR_PIVOT_DEFS, RECENT_LEVEL_DEFS } from "./levelDerivation";

/**
 * The limit of the priced move, said the same way everywhere it appears (these rows, and the SNIPR card through
 * shared/snipr.ts). It is implied by option prices at the current price, not a count of past sessions, so it
 * carries no n: the at-the-money call and put together are about 0.8 of one typical move.
 */
export const PRICED_MOVE_LIMIT = "Priced, not counted: at this price options imply about a 2 in 5 chance of the session ending outside that move.";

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
  callWall: "The strike at or above the price with the largest call hedging figure, over the expiries named on the set chip. Puts at that strike are not set against it.",
  putWall: "The strike below the price with the largest put hedging figure, over the expiries named on the set chip. Calls at that strike are not set against it.",
  dominantMag: "The strike with the largest calming total on the map.",
  strongMag: "The strike with the second largest calming total on the map.",
  negGammaEntry: "Start at the current price and add up each strike's net hedging figure going up; this is the first strike where the running total drops below zero. It is a separate count from the turning point, which is read from the whole map, so it can sit under the turning point.",
  mopexMaxPain: "For each possible closing price, add up what every open option would pay out; this is the price where that sum is smallest.",
  t1Up: "Arithmetic on the floor and ceiling (none when either is missing), not a separate reading of positioning.",
  t2Up: "Arithmetic on the floor and ceiling (none when either is missing), not a separate reading of positioning.",
  t1Down: "Arithmetic on the floor and ceiling (none when either is missing), not a separate reading of positioning.",
  t2Down: "Arithmetic on the floor and ceiling (none when either is missing), not a separate reading of positioning.",
};

// Heatseeker (server/heatseeker.ts): one expiry, its own strike window and its own band finder.
// The two strikes every option map marks: Heatseeker (one expiry), the 12-expiry map, Killbox (30 days). The rule is one; the expiries are the chip's.
const MAP_NET = "At each strike the calls are set against the puts, each weighted by how strongly it makes dealers hedge, over every expiry the map counts.";
const MAP_SET = "Which expiries are counted, and when they were read, is on the chip beside the levels: another set counts other expiries, so its number can differ.";
const HS_BAND_FROM = "Heatseeker scores each strike of the expiry shown out of 100 (hedging size 45, today's volume 25, open contracts 15, time-decay pull 15) and keeps a strike that scores at least 22 and no lower than the strike on either side. The band's centre is an average of that strike and its two neighbours, weighted by the score and by today's volume.";
const HS_BAND_NOT = "A model, and a tendency rather than a wall. When the option readings are offline the bands are found from volume alone, and the page says so.";

// The Models tab's fallback ceiling and floor (shared/modelLevelWords.ts, modelLevelTagFor): a different count
// from the Signals card's, so it has its own name and its own sheet.
const OWN_WINDOW = "counted across the expiries in this view's window (up to 2 days out on the daily view, up to 7 on the weekly), among strikes within 15% of the price";
const OWN_NOT = (kind: "ceiling" | "floor") => `${MODEL} It is not the Signals ${kind}. That one counts a single expiry, sets calls against puts at each strike, and names a strike only where the result leans against moves, within 2% of the price. This one is drawn when the Signals card names no ${kind}, so the two tabs can differ. It is picked again from the current price on every read: a strike that was this view's put wall can be its call wall once the price has fallen through it.`;

const NET_FROM = (side: "above" | "below") => `For one expiry, each strike's calls are set against its puts and weighted by how strongly each makes dealers hedge. This is the strike ${side} the price, within 2% of it, with the largest calming total.`;
const NET_NOT = (wall: string) => `${MODEL} It is not the ${wall}, which counts one side of the chain alone and does not set the other against it.`;

const EXTRA: LevelDefinition[] = [
  { name: levelCalcTag("net-calming-above"), means: "The strike above the price where hedging calms moves most. Rallies tend to stall here; a break above it opens the level past it.", from: NET_FROM("above"), not: NET_NOT("call wall") },
  { name: levelCalcTag("net-calming-below"), means: "The strike below the price where hedging calms moves most. Drops tend to slow here; a break below it opens the level past it.", from: NET_FROM("below"), not: NET_NOT("put wall") },
  { name: levelCalcTag("max-pain-expiry"), means: "The price at which one expiry's options would be worth the least at that expiry.", from: FROM.mopexMaxPain, not: `${MODEL} It counts one expiry; the plain ${levelCalcName("max-pain")} counts every expiry of the set on its chip (45 days on most cards, 100 on the 3 Months view), added together, so the two can differ.` },
  { name: levelCalcTag("strongest-calming"), means: "The strike on the nearest expiry where hedging calms moves most, on either side of the price.", from: "Each strike's calls set against its puts; the largest total above zero.", not: `${MODEL} It is not the ceiling, which has to sit above the price.` },
  { name: levelCalcTag("strongest-swing"), means: "The strike on the nearest expiry where hedging adds to moves most, on either side of the price.", from: "Each strike's calls set against its puts; the total furthest below zero.", not: `${MODEL} It is the opposite kind of level to a floor.` },
  { name: levelCalcTag("running-total-flip"), means: "Where the running total of hedging, added up strike by strike, changes sign.", from: "A cruder count than the turning point, which prices the whole chain again at each level.", not: MODEL },
  { name: `${levelCalcTag("call-side-above")} · ${MODEL_OWN_TAG}`.toUpperCase(), means: `The Models tab's own ${levelCalcWord("call-side-above")}, drawn where a ceiling would be when the Signals card names none. In this model rallies tend to stall here.`, from: `The strike at or above the price with the largest call hedging figure, ${OWN_WINDOW}. Puts at that strike are not set against it.`, not: OWN_NOT("ceiling") },
  { name: `${levelCalcTag("put-side-below")} · ${MODEL_OWN_TAG}`.toUpperCase(), means: `The Models tab's own ${levelCalcWord("put-side-below")}, drawn where a floor would be when the Signals card names none. In this model drops tend to slow here.`, from: `The strike at or below the price with the largest put hedging figure, ${OWN_WINDOW}. Calls at that strike are not set against it.`, not: OWN_NOT("floor") },
  { name: levelCalcTag("map-calming-above"), means: "The strike at or above the price where the positioning in the expiries counted calms moves the most; a rally can slow there.", from: `${MAP_NET} This is the strike at or above the price where the total is largest and above zero. ${MAP_SET}`, not: `${MODEL} It is not the ceiling on the Signals card, which is read from a different map.` },
  { name: levelCalcTag("map-swing-below"), means: "The strike at or below the price where the positioning in the expiries counted adds to moves the most; a drop into it can speed up.", from: `${MAP_NET} This is the strike at or below the price where the total is furthest below zero. ${MAP_SET}`, not: `${MODEL} It is not the floor on the Signals card: the floor is a calming level, and this is the opposite kind.` },
  { name: levelCalcTag("band-pin"), means: "A narrow band right at the price (its centre is within 0.05% of it) where the positioning does not add to moves; the price can stick here.", from: HS_BAND_FROM, not: `${HS_BAND_NOT} It is not the ${levelCalcWord("pin-near-price")}, which is one strike for the whole session.` },
  { name: levelCalcTag("band-exhaust"), means: "A narrow band above or below the price where the positioning does not add to moves; a move toward it tends to slow there.", from: HS_BAND_FROM, not: HS_BAND_NOT },
  { name: levelCalcTag("band-accel"), means: "A narrow band where the positioning adds to moves; the price tends to travel through it quickly.", from: HS_BAND_FROM, not: HS_BAND_NOT },
  { name: levelCalcTag("band-flip"), means: "A narrow band at this expiry's turning point: on one side of it hedging calms moves, on the other it adds to them.", from: `${HS_BAND_FROM} It is named a flip band when that strike and the turning point are less than 0.1% of the price apart.`, not: HS_BAND_NOT },
  { name: levelCalcTag("model-time-decay-flip"), means: "Where the pull that comes from options losing value as the day passes switches direction.", from: POSITIONING, not: MODEL },
  { name: levelCalcTag("model-decay-pull"), means: "The band of prices where that time-decay pull is strongest; price can drift toward it late in the day.", from: POSITIONING, not: MODEL },
  { name: "FLIP ZONE", means: "The band between the turning point and the time-decay flip: inside it the two effects on hedging point different ways.", from: "The two prices are found separately from the open option contracts; the band is the stretch between them.", not: MODEL },
  { name: "MAIN PIVOT", means: "The middle price the day's bull and bear paths are measured from.", from: "The turning point, or the strongest pin when no turning point is found.", not: MODEL },
  { name: levelCalcTag("stacked-readings"), means: "A price where three or more separate readings land together.", from: "Counted from monthly pivots, quarterly retracement levels, option walls, moving averages, heavy-volume prices and momentum extremes that fall within half a percent of each other.", not: "Agreement between readings is not a forecast; it marks where to watch." },
  { name: levelCalcTag("pin-near-price"), means: "The strike in today's expiry where the modelled dealer hedging calms moves the most, among strikes within 1.5% of the price. This desk is counting how often the close ends near it; no rate is given until 30 sessions are counted.", from: "For today's expiry alone, each strike's call contracts are set against its put contracts and weighted by how strongly each makes dealers hedge. This is the strike with the largest calming total within 1.5% of the price.", not: `${MODEL} It is not the closing price and not a forecast of it. It is not the ${levelCalcName("band-pin")} on Heatseeker, which is only the band the price is sitting in. It is not a stacked level, which marks where three separate readings land together.` },
  { name: levelCalcTag("paired-readings"), means: "A price where two separate readings land together.", from: "Counted the same way as a stacked level (readings within half a percent of each other), with two in place of three.", not: "Agreement between readings is not a forecast; it marks where to watch." },
  { name: "UNUSUAL-VOLUME AREA", means: "A price band where far more shares than usual changed hands.", from: "Five-minute stretches that traded at least three times what the same five minutes of the day usually trade on the other recent sessions, placed by price.", not: "Heavy volume says the price mattered to someone; it does not say who traded or which way they lean." },
  { name: "TOP OF THE PRICED MOVE", means: "The upper edge of the move options were pricing for the session.", from: "The price plus the cost of the at-the-money call and put together.", not: `${PRICED_MOVE_LIMIT} The two options together cost about the size of one typical move; it is a yardstick, not a limit.` },
  { name: "BOTTOM OF THE PRICED MOVE", means: "The lower edge of the move options were pricing for the session.", from: "The price minus the cost of the at-the-money call and put together.", not: `${PRICED_MOVE_LIMIT} The two options together cost about the size of one typical move; it is a yardstick, not a limit.` },
];

// The Majors coin chart (shared/coinProjection.ts): a range from the coin's own swings and its recent highs and lows.
const COIN_RANGE_FROM = "The coin's last 60 completed daily closes give the size of a usual day. That size is scaled up by the square root of the number of days ahead, and the edge sits 1.2816 of it from today's price, in percentage terms.";
const COIN_RANGE_NOT = "Not a forecast and not a target. It assumes the days ahead swing like the last 60 did. Large days come more often than this range allows, so it can break more often than the 1 in 5 it assumes. This desk has not yet counted how often.";
const COIN_LEVEL_NOT = "A reference mark only. The desk has not tested whether the price turns there, and today's unfinished day is not counted.";
const COIN: LevelDefinition[] = [
  { name: "HIGH OF RANGE", means: "The top edge of the coin's usual range at each step: day, week, month and 3 months. The range assumes 1 outcome in 10 lands above it; this desk has not yet counted how often that holds.", from: COIN_RANGE_FROM, not: COIN_RANGE_NOT },
  { name: "LOW OF RANGE", means: "The bottom edge of the coin's usual range at each step: day, week, month and 3 months. The range assumes 1 outcome in 10 lands below it; this desk has not yet counted how often that holds.", from: COIN_RANGE_FROM, not: COIN_RANGE_NOT },
  { name: "MIDDLE OF RANGE", means: "The middle of the range. It is today's price at every step, because this model assumes no direction.", from: "The latest trade in today's unfinished daily bar on the exchange named on the card, or the last completed daily close when that bar did not come back.", not: "Not a forecast that the price stays here. It is the starting point the range is measured from." },
  { name: "RECENT HIGH", means: "The highest price the coin traded at over the last 7, 30 or 90 completed days; the label says which.", from: "The highest daily high among those completed daily bars on the exchange named on the card. Levels that share one price share one label.", not: COIN_LEVEL_NOT },
  { name: "RECENT LOW", means: "The lowest price the coin traded at over the last 7, 30 or 90 completed days; the label says which.", from: "The lowest daily low among those completed daily bars on the exchange named on the card. Levels that share one price share one label.", not: COIN_LEVEL_NOT },
  { name: "WHAT-IF LINE", means: "Where the coin's usual link to another market would put it IF that market ends at the top or the bottom of the middle half of its own range.", from: "The coin's daily changes are compared with the other market's over their last 60 shared closes; the card gives the number of changes used. The line is drawn only when the other market explains at least 10% of the coin's daily movement and the link reads the same way on each half of that window.", not: "A what-if, not a forecast. It does not say the other market ends there, and the coin's own news moves it off the line." },
];

const ALIASES: Record<string, string> = {
  "CEILING ABOVE": levelCalcTag("net-calming-above"), "FLOOR BELOW": levelCalcTag("net-calming-below"), "KEY": levelCalcTag("paired-readings"),
  // Earlier names, still the tap key on some cards.
  "LARGEST CALMING LEVEL ABOVE": levelCalcTag("map-calming-above"), "LARGEST BIGGER-SWING LEVEL BELOW": levelCalcTag("map-swing-below"), "MAGNET": levelCalcTag("pin-near-price"), "CLOSE MAGNET": levelCalcTag("pin-near-price"), "PIN LEVEL": levelCalcTag("pin-near-price"),
  "TURNING POINT TO TIME-DECAY FLIP": "FLIP ZONE", "TURNING POINT (NO TIME-DECAY FLIP FOUND)": levelCalcTag("net-zero"),
};

const TABLE: Map<string, LevelDefinition> = (() => {
  const m = new Map<string, LevelDefinition>();
  for (const [kind, w] of Object.entries(MODEL_LEVEL_WORDS)) m.set(w.tag, { name: w.tag, means: w.means, from: FROM[kind] ?? POSITIONING, not: MODEL });
  for (const e of EXTRA) m.set(e.name, e);
  for (const e of COIN) m.set(e.name, e);
  // The nested-horizon chart's pivots and recent highs and lows (shared/levelDerivation.ts states the rules).
  for (const e of [...FLOOR_PIVOT_DEFS, ...RECENT_LEVEL_DEFS]) m.set(e.name, e);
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

export interface LevelLabelPart {
  /** The level's name in the desk's plain words. */
  lead: string;
  /** A price that followed the name in the label (with its leading space), or "". */
  tail: string;
  /** The glossary name when the desk has a definition for this part, else null. */
  name: string | null;
}

/**
 * A level-board label as its parts. The board joins levels that sit together ("pin + wall above", or
 * "pin 7,150 + wall above 7,152"); each part is named on its own so each name can be tapped for its
 * definition. The leads and tails joined with " + " read exactly as plainLevelName(label) does.
 */
export function levelLabelParts(label: string | null | undefined): LevelLabelPart[] {
  if (label == null || !String(label).trim()) return [];
  return String(label).split(" + ").map((raw) => {
    const m = /^(.*\S)(\s+[\d,]+(?:\.\d+)?)$/.exec(raw);
    const lead = plainLevelName(m ? m[1] : raw), tail = m ? m[2] : "";
    return { lead, tail, name: defineLevel(lead)?.name ?? null };
  });
}
