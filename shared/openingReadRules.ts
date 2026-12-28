// shared/openingReadRules.ts
//
// The 0DTE opening re-read (owner, Saturday, December 12, 2026, 6:40 PM ET): "make the models tab able to update
// put and call wall for 0DTE ... when we open up at 9:30, say it's 9:35 to maybe 10 o'clock in the morning Eastern,
// like our pivots and our levels will be readjusted per supply demand and the gamma levels around the map plus the
// VIX where it's at with yields, bonds, and all of that."
//
// Every number the re-read uses is here, hand-set and named, and every rule is written out in plain words
// (OPENING_READ_RULES) for the card's Details and its Copy for AI text. Nothing here was fitted to data: the
// numbers are starting points, said to be hand-set wherever they are shown. The levels themselves are the 0DTE
// map's own (shared/odteMap.ts, the chain gamma Heatseeker and the Signals card read); the re-read never moves or
// recomputes them. The supply-and-demand and VIX/10-year rules only raise named flags beside them. There is no
// score: nothing is weighted, added or turned into odds. Change a number here and bump the version.

/** Bumped whenever a number or a rule below changes; every stored read carries the version it was taken under. */
import { levelCalcWord } from "./levelPlainName";
export const OPENING_READ_RULES_VERSION = "1 (2026-12-12)";

/** The marks, in Eastern minutes after midnight: 9:35, 9:40, 9:45, 9:50, 9:55, 10:00. */
export const READ_MARKS_MIN: readonly number[] = [575, 580, 585, 590, 595, 600];
/** 10:00 AM Eastern: the read at this mark is locked as the day's map. */
export const LOCK_MIN = 600;
/** A mark's read is taken at the first tick within this many minutes after it; after that the mark is missed. */
export const MARK_GRACE_MIN = 4;
/** Before the open the pre-market map is kept every 5 minutes from 9:00 to 9:29 AM Eastern (the last one stands). */
export const PREMARKET_FROM_MIN = 9 * 60;
export const PREMARKET_TO_MIN = 9 * 60 + 29;
/** After the lock the map is read again every this many minutes, to the close. */
export const WATCH_EVERY_MIN = 5;

/**
 * The wall-move threshold, after the lock: the ceiling or the floor must move at least the larger of this many
 * strikes and this share of the price at the lock before the map is shown as moved. Hand-set: 2 strikes alone is
 * 10 points on SPX, which a wall crosses on ordinary noise; 0.3% is about 21 points at 7,000.
 */
export const WALL_MOVE_AFTER_LOCK = { strikes: 2, pctOfPrice: 0.003 } as const;
/** Strike width used when the chain's own spacing cannot be read (SPX lists 5-point strikes near the money). */
export const DEFAULT_STRIKE_STEP = 5;

/**
 * Contested wall: heavy opposite-side volume since the open at the wall's own strike. For the ceiling (call wall)
 * that is puts, for the floor (put wall) calls: at least `oppositeOverSame` times the wall side's own volume there,
 * and at least `minOppositeVolume` contracts. Hand-set.
 */
export const CONTESTED = { oppositeOverSame: 1, minOppositeVolume: 1000 } as const;

/**
 * Flow level: the strike within `withinPct` of the price with the most premium since the open (calls plus puts,
 * volume times last price times 100, the measure the flow code uses), named when it holds at least
 * `minPremiumUsd` and at least `minShare` of all premium within that band. Hand-set.
 */
export const FLOW_LEVEL = { withinPct: 0.02, minPremiumUsd: 1_000_000, minShare: 0.1 } as const;

/** VIX context flags: a move of at least this many points since the prior close. Hand-set. */
export const VIX_MOVE_POINTS = 1;
/** 10-year yield context flags: a move of at least this many basis points since the prior close. Hand-set. */
export const YIELD_MOVE_BP = 5;
/**
 * Schwab's $TNX, by range (its units are not confirmed live): a figure above 0 and at most TNX_YIELD_MAX is the yield
 * in percent; above that and at most TNX_TIMES_TEN_MAX it is ten times the yield (the exchange's quoting) and is
 * divided by 10; anything else is not read.
 */
export const TNX_YIELD_MAX = 15;
export const TNX_TIMES_TEN_MAX = 150;
/** A VIX or 10-year quote older than this when read is "not current": shown with its time, no flag raised from it. */
export const QUOTE_CURRENT_MS = 15 * 60_000;

/** A read whose chain was older than this when read (or that Schwab re-served after a failed refresh) is stale. */
export const STALE_CHAIN_MS = 5 * 60_000;
/** In the re-read window, the card is stale when the newest read is older than this (two marks and a minute). */
export const STALE_VIEW_MS = 11 * 60_000;

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const pct = (x: number) => `${+(x * 100).toFixed(2)}%`;

/** One rule, in plain words, as the card's Details and its Copy for AI text show it. */
export interface OpeningRule { id: string; name: string; text: string }

export const OPENING_READ_RULES: readonly OpeningRule[] = [
  { id: "levels", name: "Levels", text: `The ceiling, floor, turning point and ${levelCalcWord("pin-near-price")} are the 0DTE map's own, from the same SPX chain gamma Heatseeker and the Signals card read. The re-read uses them as they are; it never moves or recomputes them.` },
  { id: "marks", name: "Marks", text: `The map is read at 9:35, 9:40, 9:45, 9:50, 9:55 and 10:00 AM Eastern on trading days (half days too). A mark not read within ${MARK_GRACE_MIN} minutes is missed and said so.` },
  { id: "lock", name: "Lock", text: "The 10:00 AM read is locked as the day's map. When 10:00 was not read, the last good read before it is locked and the card says which." },
  { id: "after-lock", name: "Wall-move threshold", text: `After the lock the map is read every ${WATCH_EVERY_MIN} minutes and is shown as moved only when the ceiling or the floor moves at least the wall-move threshold: the larger of ${WALL_MOVE_AFTER_LOCK.strikes} strikes and ${pct(WALL_MOVE_AFTER_LOCK.pctOfPrice)} of the price at the lock. Hand-set. A wall that appears or disappears also counts as moved. The moved read is then the map later reads are compared with.` },
  { id: "contested-ceiling", name: "Ceiling contested", text: `Ceiling contested: put volume since the open at the ceiling's strike is at least ${CONTESTED.oppositeOverSame} times its call volume there and at least ${CONTESTED.minOppositeVolume.toLocaleString("en-US")} contracts. Hand-set.` },
  { id: "contested-floor", name: "Floor contested", text: `Floor contested: call volume since the open at the floor's strike is at least ${CONTESTED.oppositeOverSame} times its put volume there and at least ${CONTESTED.minOppositeVolume.toLocaleString("en-US")} contracts. Hand-set.` },
  { id: "flow-level", name: "Flow level", text: `Flow level: the strike within ${pct(FLOW_LEVEL.withinPct)} of the price with the most option premium since the open in today's expiry (calls plus puts, volume times last price times 100, the flow code's measure), named when it holds at least ${usd(FLOW_LEVEL.minPremiumUsd)} and at least ${pct(FLOW_LEVEL.minShare)} of the premium within that band. Hand-set.` },
  { id: "vix-up", name: "VIX up", text: `VIX up ${VIX_MOVE_POINTS} point or more since the prior close: wider ranges. Context only.` },
  { id: "vix-down", name: "VIX down", text: `VIX down ${VIX_MOVE_POINTS} point or more since the prior close: narrower ranges. Context only.` },
  { id: "yield-up", name: "10-year up", text: `10-year yield up ${YIELD_MOVE_BP} basis points or more since the prior close: rates rising. Context only.` },
  { id: "yield-down", name: "10-year down", text: `10-year yield down ${YIELD_MOVE_BP} basis points or more since the prior close: rates falling. Context only.` },
  { id: "quotes", name: "VIX and 10-year", text: `VIX is Schwab's $VIX quote and the 10-year yield Schwab's $TNX quote read by range: above 0 and up to ${TNX_YIELD_MAX} it is the yield in percent, above ${TNX_YIELD_MAX} and up to ${TNX_TIMES_TEN_MAX} it is ten times the yield and is divided by 10, and any other figure is not read. Each is shown with its quote time; a quote older than ${QUOTE_CURRENT_MS / 60_000} minutes is shown as not current, and a quote with no time is shown as "time not stated"; neither raises a flag. Schwab is the only source.` },
  { id: "stale", name: "Stale", text: `A read is stale when its chain was more than ${STALE_CHAIN_MS / 60_000} minutes old when read or Schwab re-served it after a failed refresh. In the re-read window the card is stale when the newest read is more than ${STALE_VIEW_MS / 60_000} minutes old.` },
  { id: "no-score", name: "No score", text: "No score: the flags are context beside the map's levels. Nothing is weighted, added together or turned into odds, and none of it says where the price goes." },
  { id: "record", name: "Record", text: "Every read is kept with its time, levels, flags and inputs. The locked 10:00 levels are graded by the option-level record's touch rule against stored 1-minute bars; the re-read is in testing until that record has touches, and n is always shown." },
];

/** The rule with this id (throws on an unknown id, so a flag can never cite a rule that is not written out). */
export function ruleText(id: string): string {
  const r = OPENING_READ_RULES.find((x) => x.id === id);
  if (!r) throw new Error(`no opening-read rule "${id}"`);
  return r.text;
}
