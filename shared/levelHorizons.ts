// Option levels by horizon for one ticker (owner review, Dec 20, 2026, R-C6: "why a 45-day floor and ceiling? Levels
// for the same day, one week, one month, one year"). Pure words and shapes; the server (server/levelHorizons.ts) does
// the counting with the one function every tab's dealer-gamma levels use (server/gammaProfile.ts gexByStrikeFromChain),
// over each horizon's own set of expiries. The same definitions at every horizon, so only the set changes:
//   call wall (`ceiling`): the strike at or above the price whose calls carry the most modelled dealer gamma;
//   put wall (`floor`): the strike below the price whose puts carry the most;
//   turning point: the price where the modelled total changes sign.
import { fullDate } from "./fullDate";
import { levelCalcName } from "./levelPlainName";

export type HorizonKey = "day" | "week" | "month" | "year";
export const HORIZON_KEYS: readonly HorizonKey[] = ["day", "week", "month", "year"];
export const HORIZON_LABEL: Readonly<Record<HorizonKey, string>> = { day: "Same day", week: "1 week", month: "1 month", year: "1 year" };
/** Calendar days of expiries each horizon counts; the same-day set is the nearest expiry with time left, alone. */
export const HORIZON_DTE: Readonly<Record<HorizonKey, number>> = { day: 0, week: 7, month: 45, year: 365 };

export interface HorizonLevels {
  key: HorizonKey;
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
}

export interface LevelHorizonsResponse {
  symbol: string;
  state: "ok" | "not_read";
  reason: string | null;
  spot: number | null;
  /** When Schwab produced the chain behind day, week and month; the year set has its own read. */
  readAtMs: number | null;
  horizons: HorizonLevels[];
}

/** The basis of one horizon in a line, under 20 words: "Nearest expiry only, Dec 21, 2026 (n=412 contracts)." */
export function horizonBasis(h: Pick<HorizonLevels, "key" | "state" | "reason" | "expiries" | "firstExpiry" | "lastExpiry" | "contracts">): string {
  if (h.state !== "ok") return `Not read: ${h.reason ?? "no option chain"}.`;
  const n = `(n=${h.contracts.toLocaleString("en-US")} contracts)`;
  if (h.key === "day" || h.expiries === 1) return `${h.key === "day" ? "Nearest expiry only" : "One expiry"}, ${h.firstExpiry ? fullDate(h.firstExpiry) : "date not read"} ${n}.`;
  return `${h.expiries} expiries within ${HORIZON_DTE[h.key]} days, ${fullDate(h.firstExpiry!)} to ${fullDate(h.lastExpiry!)} ${n}.`;
}

/** Why the year set is weaker, said once in Details. */
export const HORIZON_NOTES = [
  `The same three definitions at every horizon; only the set of expiries changes. ${levelCalcName("call-side-above")}: the strike at or above the price whose calls carry the most modelled dealer gamma. ${levelCalcName("put-side-below")}: the strike below the price whose puts carry the most. ${levelCalcName("net-zero")}: the price where the modelled total changes sign. Neither wall is the Signals card's ceiling or floor: that count sets calls against puts at each strike.`,
  "Why 45 days elsewhere on this tab: every ticker's option read asks Schwab for expiries within 45 days, so the pivot magnets and the gamma map are the 1 month set.",
  "The 1 year set is read only when you pick it (up to six requests to Schwab, one for each stretch of expiries). Open interest a year out is thin and far-dated options carry little gamma, so near expiries still dominate it; it is the weakest of the four.",
  "Open interest only, as posted for the last session; who holds each contract is not known, so the signs assume dealers are long calls and short puts. A map of positioning, not a forecast, with no record of its own yet.",
];
