// shared/levelDerivation.ts
//
// "How these levels are found" (owner, 2026-12-07: "the model's thinking: how do we get all of those areas
// in the first place, that exact framework"). One row per kind of level or area on the Models chart: the
// inputs (which chain, which expiries, open interest or volume, which bars), the rule, and whether any number
// in it is hand-set. The numbers are read from the modules that build the levels (shared/modelLevelRules.ts,
// shared/volumeAreas.ts, shared/modelFractal.ts, shared/horizonExpectedMove.ts, shared/levelRecord.ts), so a
// change there changes the words here. The read time and the record (where one is kept) are added by the
// panel from the live replies. Pure.

import { levelCalcTag } from "./levelPlainName";
import {
  CHARM_TARGET_SIGMAS, DOWNSIDE_TARGET_X, FAR_LEVEL_SIGMAS, MODEL_DTE_MAX, SEARCH_SIGMAS, SIGMA_DAYS, SIGMA_VIX_CLAMP,
  STRETCH_X, UPSIDE_TARGET_X, VANNA_FLIP_SIGMAS, WALL_BAND_PCT,
} from "./modelLevelRules";
import { AREAS_RULES_VERSION, CLEAR_PCT, JOIN_SHARE, MAX_AREA_PCT, MIN_OTHER_SESSIONS, STEP_PCT, UNUSUAL_MULTIPLE } from "./volumeAreas";
import { AT_PRICE_SHARE, MIDDLE_HALF_Z, ROUTE_MAX_STOPS, ROUTE_MIN_GAP_SHARE } from "./modelFractal";
import { QUARTERLY_MEAN_REVERSION_DAMP, RESIDUAL_SESSION_FACTOR } from "./horizonExpectedMove";
import { LEVEL_RECORD_RULES } from "./levelRecord";
import { levelCalcWord } from "./levelPlainName";

/** The side counts' names inside a sentence, from the one table. */
const CALL_WALL = levelCalcWord("call-side-above");
const PUT_WALL = levelCalcWord("put-side-below");

export type DerivationSource = "chain" | "daily" | "areas" | "terms" | "none";
export type DerivationRecord = "levels" | "options" | "areas" | null;
export interface Derivation {
  id: string;
  /** The names as drawn (the definition sheet's names). */
  names: string[];
  group: "option levels" | "pivots and highs" | "areas" | "ranges and routes";
  inputs: string;
  rule: string;
  /** Hand-set numbers in the rule, said plainly; null when there are none. */
  handSet: string | null;
  /** Which reply's read time applies. */
  readFrom: DerivationSource;
  /** Which record counts it, and the record's keys for these names. */
  record: DerivationRecord;
  recordKeys?: string[];
}

const pct = (x: number) => `${+(x * 100).toFixed(2)}%`;
const win = `${MODEL_DTE_MAX.daily} days out on the Today view, ${MODEL_DTE_MAX.weekly} on Week, ${MODEL_DTE_MAX.monthly} on Month and ${MODEL_DTE_MAX.quarterly} on 3 months`;
const CHAIN = `Schwab's option chain for every expiry up to ${win}. The SPX Month and 3 Months views count S&P 500 options in index points; the model's own count on the SPX Today and Week views is SPY's chain, its strikes scaled to SPX points by the SPX to SPY price ratio read at the same time; the SPY views use SPY's own. Each contract is weighted by its open interest, not the day's volume, times how strongly it makes a dealer hedge (its gamma).`;
const SIGMA = `"Sigma" here is the VIX turned into an at-the-money volatility and scaled to the view (${SIGMA_DAYS.daily}, ${SIGMA_DAYS.weekly}, ${SIGMA_DAYS.monthly} or ${SIGMA_DAYS.quarterly} trading days), with the VIX held between ${SIGMA_VIX_CLAMP[0]} and ${SIGMA_VIX_CLAMP[1]}; with no VIX read, these levels are not named`;

export const DERIVATIONS: Derivation[] = [
  {
    id: "ceiling-floor", names: (["net-calming-above", "net-calming-below", "call-side-above", "put-side-below"] as const).map(levelCalcTag), group: "option levels",
    inputs: `Today and Week on SPX: the Signals card's option map for one expiry (the nearest, or the week's last). Month and 3 months, and any view where the Signals card names none: ${CHAIN}`,
    rule: `Signals map: the strike above the price where calls set against puts lean hardest against moves (ceiling), and the same below (floor), within 2% of the price. The model's own count (tagged "model's own count"): among strikes within ${pct(WALL_BAND_PCT)} of the price, the strike at or above the price with the largest call hedging figure, and at or below it with the largest put figure.`,
    handSet: `The ${pct(WALL_BAND_PCT)} strike window is hand-set.`,
    readFrom: "chain", record: "options", recordKeys: ["ceiling", "floor"],
  },
  {
    id: "turning-point", names: [levelCalcTag("net-zero")], group: "option levels",
    inputs: "Today and Week on SPX: the Signals card's map. Otherwise the model's own curve from the same chain.",
    rule: "The price at which the modelled dealer gamma of all the counted contracts, worked out again at each trial price, changes sign. Above it the model has hedging calming moves; below it, adding to them.",
    handSet: null, readFrom: "chain", record: "options", recordKeys: ["turning_point"],
  },
  {
    id: "pins", names: [levelCalcTag("model-strongest-pin"), levelCalcTag("model-second-pin")], group: "option levels",
    inputs: CHAIN,
    rule: `Among strikes within ${pct(WALL_BAND_PCT)} of the price, the two with the largest positive net hedging figure (calls minus puts).`,
    handSet: `The ${pct(WALL_BAND_PCT)} window is hand-set.`, readFrom: "chain", record: null,
  },
  {
    id: "fast-move", names: [levelCalcTag("model-fast-move"), levelCalcTag("model-faster-above")], group: "option levels",
    inputs: CHAIN,
    rule: `Fast-move zone: the strike with the most negative net hedging figure within ${SEARCH_SIGMAS} sigma of the price. Faster above: walking up from the price, the first strike where the running sum of net hedging figures drops below zero, within ${SEARCH_SIGMAS} sigma. ${SIGMA}.`,
    handSet: `The ${SEARCH_SIGMAS}-sigma window and the VIX handling are hand-set.`, readFrom: "chain", record: null,
  },
  {
    id: "past-walls", names: [levelCalcTag("model-above-ceiling"), levelCalcTag("model-below-floor")], group: "option levels",
    inputs: `The level above and the level below (ceiling and floor, or ${CALL_WALL} and ${PUT_WALL}), and the model's volatility flip and time-decay flip from the same chain.`,
    rule: `Second level above: the volatility flip when it sits above the ceiling or ${CALL_WALL}, else that level times ${UPSIDE_TARGET_X.pastFlip}; with no volatility flip, that level times ${UPSIDE_TARGET_X.noFlip}. Second level below: the time-decay flip when it sits below the floor or ${PUT_WALL}, else that level times ${DOWNSIDE_TARGET_X.pastFlip}; with no flip, the floor times ${DOWNSIDE_TARGET_X.noFlip}; never lower than ${SEARCH_SIGMAS} sigma under the price.`,
    handSet: `The multipliers ${UPSIDE_TARGET_X.pastFlip}, ${UPSIDE_TARGET_X.noFlip}, ${DOWNSIDE_TARGET_X.pastFlip} and ${DOWNSIDE_TARGET_X.noFlip} are hand-set: these two levels are arithmetic on the first level each way more than a reading of positioning.`,
    readFrom: "chain", record: null,
  },
  {
    id: "max-pain", names: [levelCalcTag("max-pain")], group: "option levels",
    inputs: `Open interest of every expiry up to ${win}.`,
    rule: "For each listed strike taken as the closing price, add up what every open option in the window would pay; the strike where that total is smallest. Only listed strikes are tested, so the answer is always a strike, never a price between two.",
    handSet: null, readFrom: "chain", record: null,
  },
  {
    id: "dealer-map", names: [levelCalcTag("model-volatility-flip"), levelCalcTag("model-top-above"), levelCalcTag("model-shelf-below"), levelCalcTag("model-far-above"), levelCalcTag("model-far-below")], group: "option levels",
    inputs: CHAIN,
    rule: `Volatility flip: where the modelled sensitivity of hedging to volatility changes sign, shown within ${VANNA_FLIP_SIGMAS} sigma. Top level above: the strike above the price, within ${CHARM_TARGET_SIGMAS} sigma, with the largest positive net hedging figure (calls minus puts). Shelf below: the point under the price where the modelled gamma curve climbs fastest, within ${SEARCH_SIGMAS} sigma. Far levels: the strike between ${FAR_LEVEL_SIGMAS[0]} and ${FAR_LEVEL_SIGMAS[1]} sigma above or below with the largest net hedging figure by size, positive or negative (its absolute value).`,
    handSet: "Every sigma window here is hand-set.", readFrom: "chain", record: null,
  },
  {
    id: "stretch", names: ["STRETCH 1 UP", "STRETCH 2 UP", "STRETCH 1 DOWN", "STRETCH 2 DOWN"], group: "option levels",
    inputs: "The level above and the level below.",
    rule: `The price plus or minus ${STRETCH_X.t1} and ${STRETCH_X.t2} times the distance between the level below and the level above; none is listed when either is missing. Listed under the chart, not drawn as lines.`,
    handSet: `${STRETCH_X.t1} and ${STRETCH_X.t2} are hand-set.`, readFrom: "chain", record: null,
  },
  {
    id: "floor-pivots", names: ["DAY PIVOT", "DAY R1", "DAY S1", "DAY R2", "DAY S2", "WEEK PIVOT", "WEEK R1", "WEEK S1", "WEEK R2", "WEEK S2", "MONTH PIVOT", "MONTH R1", "MONTH S1", "MONTH R2", "MONTH S2"], group: "pivots and highs",
    inputs: "Schwab's completed daily bars for the index (one year read). \"Prior\" is counted from the session the chart projects (after the 4 PM close and at weekends, the next session): the session before it for Today, the Monday-to-Friday week before its week for Week, the calendar month before its month for Month and 3 months. When the daily bars do not hold the session that just closed, its high, low and close are built from its 5-minute bars, and the chart says so.",
    rule: "Classic floor-trader pivots from that period's high (H), low (L) and close (C): pivot P = (H + L + C) / 3; R1 = 2P - L; S1 = 2P - H; R2 = P + (H - L); S2 = P - (H - L). The prior session must have its own bar (an older one is never used in its place), and a week or month is used only when every trading day in it has a bar.",
    handSet: "The formulas are the standard ones, not fitted; which period each view uses is a choice.",
    readFrom: "daily", record: "levels", recordKeys: ["pp", "r1", "s1"],
  },
  {
    id: "recent", names: ["PRIOR-DAY HIGH", "PRIOR-DAY LOW", "PRIOR-WEEK HIGH", "PRIOR-WEEK LOW", "PRIOR-MONTH HIGH", "PRIOR-MONTH LOW", "20-SESSION HIGH", "20-SESSION LOW"], group: "pivots and highs",
    inputs: "Schwab's completed daily bars for the index, \"prior\" counted from the session the chart projects, as for the pivots.",
    rule: "The highest high and lowest low of the prior session, the prior Monday-to-Friday week, the prior calendar month (each only when complete), or the last 20 completed sessions up to the prior session. Prices the index actually traded at.",
    handSet: "20 sessions is a hand-set window.",
    readFrom: "daily", record: "levels", recordKeys: ["pdh", "pdl", "pwh", "pwl", "pmh", "pml"],
  },
  {
    id: "areas", names: ["UNUSUAL-VOLUME AREA"], group: "areas",
    inputs: `SPY's one-minute bars (five-minute when the minutes come back short) for the last 10 regular sessions, from Schwab. The index has no volume, so on the SPX view SPY's areas are converted at each day's SPX/SPY close ratio: the two regular-session closes from Schwab's daily bars (a session without a daily close yet: the two 5-minute bars ending at the same time). An area built on days with different ratios, such as across an ex-dividend day, covers each day's conversion. What was used is printed beside them.`,
    rule: `A five-minute bar is unusual at ${UNUSUAL_MULTIPLE} times or more the median volume of the same five minutes on the other sessions (at least ${MIN_OTHER_SESSIONS} of them). Its dollars are spread over the prices it traded through, in steps of ${pct(STEP_PCT)} of the price. Areas grow from the heaviest step while a neighbour holds at least ${pct(JOIN_SHARE)} of it, up to ${pct(MAX_AREA_PCT)} of the price wide, with ${pct(CLEAR_PCT)} either side kept clear. Rules version ${AREAS_RULES_VERSION}.`,
    handSet: `${UNUSUAL_MULTIPLE} times, ${pct(MAX_AREA_PCT)}, ${pct(JOIN_SHARE)} and ${pct(CLEAR_PCT)} are hand-set. Volume says where trading was heavy, not who traded or which way.`,
    readFrom: "areas", record: "areas",
  },
  {
    id: "envelopes", names: ["PRICED RANGE"], group: "ranges and routes",
    inputs: "Each view's own option expiry, from Schwab: the same-day at-the-money call and put for Today; the SVI-smoothed implied distribution of the view's expiry for Week, Month and 3 months.",
    rule: `One expected move either side of the price: the move the bull and bear paths end on. Each edge opens from the price by the square root of trading time, where every session counts as one (a half day with a 1:00 PM close included). When the options cannot be read, a VIX estimate stands in (Today: times ${RESIDUAL_SESSION_FACTOR}; 3 months: times ${QUARTERLY_MEAN_REVERSION_DAMP}), and that envelope's line in the legend under the chart says "estimate from the VIX". One expected move either way holds about 68% of outcomes if moves are normal; that share is printed with the envelopes.`,
    handSet: `The fallback factors ${RESIDUAL_SESSION_FACTOR} and ${QUARTERLY_MEAN_REVERSION_DAMP} are hand-set; the option-priced figure has none.`,
    readFrom: "chain", record: null,
  },
  {
    id: "candles", names: ["PROJECTED RANGE BOX"], group: "ranges and routes",
    inputs: "Every expiry in the 3-month chain window: its at-the-money straddle, inverted for one standard deviation of the close on that date.",
    rule: `Each step's own priced swing: the variance priced to the step's end less the variance priced to its start (from the expiries on those dates). Wick: one expected move either side of the price; body: the middle half (${MIDDLE_HALF_Z} of it). A step with no expiry on its date is scaled from the nearest expiry by the square root of trading time and marked "scaled". Trading time counts sessions, and a half day (1:00 PM close) counts as one whole session. Centred on the price: no direction is assumed.`,
    handSet: "Centring on the price, the square-root-of-time scaling and counting a half day as a whole session are assumptions, stated on the chart.",
    readFrom: "terms", record: null,
  },
  {
    id: "routes", names: ["BULL ROUTE", "BASE ROUTE", "BEAR ROUTE", "MIDDLE RANGE"], group: "ranges and routes",
    inputs: "The levels above (option levels, pivots, recent highs and lows, unusual-volume areas) and the view's priced move.",
    rule: `Bull: from the price to the nearest level above, then to levels at least ${pct(ROUTE_MIN_GAP_SHARE).replace("%", "")} percent of the move further on (at most ${ROUTE_MAX_STOPS}), then to the top of the priced move. Bear: the same downward. Base: to the nearest level above, the nearest level below, and back to the price; the box between those two is the middle range, with the chance of a close inside it that option prices imply, read from the same distribution as the view's odds (never above the base odds; not read when the view's odds are not priced by options). Every level drawn is used, so the routes are the same on every screen; an unusual-volume area is turned at its edge nearest the price. A level within ${pct(AT_PRICE_SHARE)} of the move from the price counts as at the price and is skipped. A drawn route through the model's levels, not a forecast: the spacing in time says nothing about when.`,
    handSet: `The ${pct(ROUTE_MIN_GAP_SHARE)} spacing, the ${pct(AT_PRICE_SHARE)} "at the price" distance and the ${ROUTE_MAX_STOPS}-stop limit are hand-set.`,
    readFrom: "none", record: null,
  },
];

/** How the levels record counts a touch, for the record lines. */
export const LEVEL_RECORD_RULE_LINE = `A touch counts as held when a 1-minute close comes back ${LEVEL_RECORD_RULES.awayPts} points on the side price came from first, broke when one closes ${LEVEL_RECORD_RULES.throughPts} points through first, neither within ${LEVEL_RECORD_RULES.horizonMin} minutes.`;

export interface LevelDefinitionLike { name: string; means: string; from: string; not: string }
const PIVOT_NOT = "A standard chart reader's mark, not a reading of positioning and not a forecast. Where the price turned at it before is counted in the level record, where one is kept.";
const pivotDef = (per: "DAY" | "WEEK" | "MONTH", k: string): LevelDefinitionLike => {
  const period = per === "DAY" ? "prior session" : per === "WEEK" ? "prior Monday-to-Friday week" : "prior calendar month";
  const f = k === "PIVOT" ? "(H + L + C) / 3" : k === "R1" ? "2P - L" : k === "S1" ? "2P - H" : k === "R2" ? "P + (H - L)" : "P - (H - L)";
  return {
    name: `${per} ${k}`,
    means: k === "PIVOT" ? `The ${period}'s middle price: a level chart readers watch.` : `A classic floor-trader level ${k.startsWith("R") ? "above" : "below"} the ${period}'s pivot.`,
    from: `${f}, from the ${period}'s high (H), low (L) and close (C) in Schwab's completed daily bars${k === "PIVOT" ? "" : "; P is the pivot"}.`,
    not: PIVOT_NOT,
  };
};
export const FLOOR_PIVOT_DEFS: LevelDefinitionLike[] = (["DAY", "WEEK", "MONTH"] as const).flatMap((per) => ["PIVOT", "R1", "S1", "R2", "S2"].map((k) => pivotDef(per, k)));
export const RECENT_LEVEL_DEFS: LevelDefinitionLike[] = [
  ["PRIOR-DAY HIGH", "highest high of the prior session"], ["PRIOR-DAY LOW", "lowest low of the prior session"],
  ["PRIOR-WEEK HIGH", "highest high of the prior Monday-to-Friday week"], ["PRIOR-WEEK LOW", "lowest low of the prior Monday-to-Friday week"],
  ["PRIOR-MONTH HIGH", "highest high of the prior calendar month"], ["PRIOR-MONTH LOW", "lowest low of the prior calendar month"],
  ["20-SESSION HIGH", "highest high of the last 20 completed sessions"], ["20-SESSION LOW", "lowest low of the last 20 completed sessions"],
].map(([name, what]) => ({ name, means: `A price the index actually traded at: the ${what}.`, from: `The ${what}, from Schwab's completed daily bars.`, not: "A reference mark, not a forecast that price turns there." }));
