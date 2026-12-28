// Option levels by horizon for one ticker (owner review, Dec 20, 2026, R-C6: "why a 45-day floor and ceiling? Levels
// for the same day, one week, one month, one year"). Pure words and shapes; the server (server/levelHorizons.ts) does
// the counting with the one function every tab's dealer-gamma levels use (server/gammaProfile.ts gexByStrikeFromChain),
// over each horizon's own set of expiries. The same definitions at every horizon, so only the set changes:
//   call wall (`ceiling`): the strike at or above the price whose calls carry the most modelled dealer gamma;
//   put wall (`floor`): the strike below the price whose puts carry the most;
//   turning point: the price where the modelled total changes sign.
import { fullDate } from "./fullDate";
import type { LevelBookSet } from "./levelBook";
import { levelCalcName } from "./levelPlainName";

export type HorizonKey = "day" | "week" | "month" | "year";
export const HORIZON_KEYS: readonly HorizonKey[] = ["day", "week", "month", "year"];
export const HORIZON_LABEL: Readonly<Record<HorizonKey, string>> = { day: "Same day", week: "1 week", month: "1 month", year: "1 year" };
/** Calendar days of expiries each horizon counts; the same-day set is the nearest expiry with time left, alone. */
export const HORIZON_DTE: Readonly<Record<HorizonKey, number>> = { day: 0, week: 7, month: 45, year: 365 };

export interface HorizonLevels {
  /** The horizon, or "expiry" for one expiry the reader picked (R-C23). */
  key: HorizonKey | "expiry";
  state: "ok" | "not_read";
  reason: string | null;
  ceiling: number | null;
  floor: number | null;
  turningPoint: number | null;
  /** The expiries counted: how many, the first and the last. */
  expiries: number;
  firstExpiry: string | null;
  lastExpiry: string | null;
  /** Contracts the levels were worked out from (n): open interest, time left and a usable implied volatility. */
  contracts: number;
  /** Open contracts in the set, calls and puts. Absent on an older server. */
  openInterest?: number;
}

export interface LevelHorizonsResponse {
  symbol: string;
  state: "ok" | "not_read";
  reason: string | null;
  spot: number | null;
  /** When Schwab produced the chain behind day, week and month; the year set has its own read. */
  readAtMs: number | null;
  /** That chain's own state when it is not current. */
  readState?: "stale" | "last_session";
  /** The year set's own read: its time, and its state when it is not current. */
  yearReadAtMs?: number | null;
  yearState?: "stale" | "last_session";
  horizons: HorizonLevels[];
  /** The expiries a reader can pick, nearest first: those within 45 days, and the later ones once the year was read. */
  expiries?: string[];
}

/** GET /api/level-book?symbol=&expiry=: the book's set for one expiry the reader picked, and the count behind it. */
export interface PickedExpiryResponse { symbol: string; expiry: string; set: LevelBookSet; levels: HorizonLevels }

/** Under this many open contracts an expiry's levels are called weak. Hand-set. */
export const THIN_OPEN_INTEREST = 2_000;
/** The warning beside the levels of a thin set; null when it is not thin or its open interest is not known. */
export function thinNote(h: Pick<HorizonLevels, "state" | "openInterest">): string | null {
  if (h.state !== "ok" || h.openInterest == null || h.openInterest >= THIN_OPEN_INTEREST) return null;
  return `Few open contracts (${h.openInterest.toLocaleString("en-US")}): read these as weak.`;
}
/** The same warning on the face, where words are few: the full one is in the block's own Details. */
export const THIN_CHIP = "few contracts";
export const LEVELS_NOT_READ = "Levels not read.";
/** The block's own Details. */
export const LEVELS_BASIS = "Basis";
/** A level's distance on its tile: "▲ 5.10", said in full to a screen reader. */
export function tileDistance(level: number | null, spot: number | null, px: (n: number) => string): { text: string; said: string } | null {
  if (level == null || !spot) return null;
  const d = level - spot, far = px(Math.abs(d));
  return Math.abs(d) < 0.005 ? { text: "= 0", said: "at the price" } : { text: `${d > 0 ? "▲" : "▼"} ${far}`, said: `${far} points ${d > 0 ? "above" : "below"} the price` };
}
/** Every word the levels block shows with its Details closed, for the budget of the card that holds it. */
export function levelsBlockText(i: { picked: string | null; state: "ok" | "not_read" | "reading"; values: ReadonlyArray<string>; distances: ReadonlyArray<string>; chip: string; thin: boolean }): string {
  const switches = [...HORIZON_KEYS.map((k) => HORIZON_LABEL[k]), i.picked ? fullDate(i.picked) : PICK_EXPIRY];
  const tiles = i.state === "ok" ? [...TILE_CALCS.map(levelCalcName), ...i.values, ...i.distances, i.chip, i.thin ? THIN_CHIP : ""] : i.state === "not_read" ? [LEVELS_NOT_READ] : [];
  return [...switches, ...tiles, LEVELS_BASIS].filter(Boolean).join(" ");
}
/** The three tiles, left to right as the prices run. */
export const TILE_CALCS = ["put-side-below", "net-zero", "call-side-above"] as const;
/** The picker's words. */
export const PICK_EXPIRY = "Pick expiry";
export const LATER_EXPIRIES = "Later dates, up to a year";

/** The basis of one horizon in a line, under 20 words: "Nearest expiry only, Dec 21, 2026 (n=412 contracts)." */
export function horizonBasis(h: Pick<HorizonLevels, "key" | "state" | "reason" | "expiries" | "firstExpiry" | "lastExpiry" | "contracts">): string {
  if (h.state !== "ok") return `Not read: ${h.reason ?? "no option chain"}.`;
  const n = `(n=${h.contracts.toLocaleString("en-US")} contracts)`;
  if (h.key === "expiry") return `This expiry only, ${h.firstExpiry ? fullDate(h.firstExpiry) : "date not read"} ${n}.`;
  if (h.key === "day" || h.expiries === 1) return `${h.key === "day" ? "Nearest expiry only" : "One expiry"}, ${h.firstExpiry ? fullDate(h.firstExpiry) : "date not read"} ${n}.`;
  return `${h.expiries} expiries within ${HORIZON_DTE[h.key]} days, ${fullDate(h.firstExpiry!)} to ${fullDate(h.lastExpiry!)} ${n}.`;
}

/** Why the year set is weaker, said once in Details. */
export const HORIZON_NOTES = [
  `The same three definitions at every horizon; only the set of expiries changes. ${levelCalcName("call-side-above")}: the strike at or above the price whose calls carry the most modelled dealer gamma. ${levelCalcName("put-side-below")}: the strike below the price whose puts carry the most. ${levelCalcName("net-zero")}: the price where the modelled total changes sign. Neither wall is the Signals card's ceiling or floor: that count sets calls against puts at each strike.`,
  "Why 45 days elsewhere on this tab: every ticker's option read asks Schwab for expiries within 45 days, so the pivots and the gamma map are the 1 month set.",
  "The 1 year set is read only when you pick it (up to six requests to Schwab, one for each stretch of expiries). Open interest a year out is thin and far-dated options carry little gamma, so near expiries still dominate it; it is the weakest of the four.",
  "Open interest only, as posted for the last session; who holds each contract is not known, so the signs assume dealers are long calls and short puts. A map of positioning, not a forecast, with no record of its own yet.",
];
