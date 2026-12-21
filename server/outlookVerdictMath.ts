// server/outlookVerdictMath.ts
//
// Pure helpers for the single-name Ticker Outlook verdict (server/tickerOutlook.ts).
// No network, no DB, no SDK imports, so they can be unit-tested.
//
// Sizing: the Outlook shows NO position size. Kelly (1956) needs a win
// probability and a payoff ratio estimated from graded outcomes; single-name
// outlooks have neither (the old "quarter-Kelly" was |composite|/100 x 0.25,
// or a number written by a language model). The 0DTE sizer sizes from the
// Wilson lower bound of the win rate in its realized option-mark ledger
// (graded on real option prices); no such graded ledger exists for
// single-name outlooks yet, so sizing.available is always false.
//
// Scenario weights: bull/base/bear weights are heuristic (hand-set or
// LLM-written), not calibrated probabilities. They are only normalized so the
// three integers are each in [0, 100] and sum to exactly 100.

export const NO_SIZE_REASON =
  "No size: single-name outlooks have no fitted win probability. The old figure was the composite score x 0.25 (or an LLM's number), not Kelly.";

export interface OutlookSizing {
  available: boolean;
  reason: string;
}

/** The only sizing state the Outlook can honestly report today. */
export function noOutlookSizing(): OutlookSizing {
  return { available: false, reason: NO_SIZE_REASON };
}

function finiteOr(x: unknown, fallback: number): number {
  const n = typeof x === "number" ? x : Number(x);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Normalizes heuristic bull/bear weights (base is the remainder) to integers
 * in [0, 100] that sum to exactly 100.
 *  - Non-numeric inputs fall back to the given fallback weights.
 *  - Negative inputs clamp to 0.
 *  - If bull + bear > 100 they are scaled down proportionally (base = 0);
 *    previously each was only clamped to 100, so 70 + 60 showed 130 in total.
 */
export function normalizeScenarioWeights(
  bullRaw: unknown,
  bearRaw: unknown,
  fallback: { bull: number; bear: number },
): { bull: number; base: number; bear: number } {
  let bull = Math.max(0, finiteOr(bullRaw, fallback.bull));
  let bear = Math.max(0, finiteOr(bearRaw, fallback.bear));
  const total = bull + bear;
  if (total > 100) {
    bull = (bull / total) * 100;
    bear = (bear / total) * 100;
  }
  const b = Math.min(100, Math.round(bull));
  const x = Math.min(100 - b, Math.round(bear));
  return { bull: b, base: 100 - b - x, bear: x };
}

// ─── The lean (audit 2026-11-30) ─────────────────────────────────────────────
//
// The composite used to include a "positioning bias". Each of its four parts scored something that is not
// evidence of direction:
//   - the gamma sign (+15 / -15): it describes how large moves tend to be, not which way;
//   - put/call open interest above 1.2 or below 0.7 (-20 / +20): an index fund has more puts than calls
//     open as a matter of course (QQQ 1.39, 2026-11-30), so it scored -20 every day;
//   - 25-delta skew above 3 points (+10): puts on an index fund are always priced richer (QQQ 9.3 points
//     the same day), so it scored +10 every day;
//   - which wall is nearer (+8 / -8): a distance, not a direction.
// A rule that fires every day carries no information, and two of them fired in opposite directions. Scoring
// them against the ticker's OWN history would be a real measure; no such history is stored. Until it is,
// positioning is shown as facts and is not part of the lean.
export const POSITIONING_NOT_SCORED =
  "Option positioning is shown as facts and is not part of the lean. The gamma sign says how large moves tend to be, not which way. Put/call and skew were scored against fixed lines an index fund crosses every day, so they added the same numbers daily; scoring them against the ticker's own history needs a history this card does not keep yet.";

/**
 * The lean on a -100..100 scale: headline tone and chatter tone at their former relative weights. With no
 * scored headline there is no lean at all: "no headlines" is missing, not neutral, and chatter tone alone
 * (self-labelled posts, no record) does not set a direction.
 */
export function leanScore(newsBias: number, socialBias: number | null, newsHeavy: boolean, headlines: number): number {
  if (!(headlines > 0)) return 0;
  const n = Number.isFinite(newsBias) ? newsBias : 0;
  const raw = socialBias == null || !Number.isFinite(socialBias)
    ? n
    : newsHeavy ? (0.45 * n + 0.25 * socialBias) / 0.70 : (0.30 * n + 0.30 * socialBias) / 0.60;
  return Math.max(-100, Math.min(100, Math.round(raw)));
}

/** A lean needs this much either way; inside it the read is "no lean". Hand-set, with no record behind it (shared/leanRead.ts). */
import { LEAN_LINE } from "../shared/leanRead";
export { LEAN_LINE };

/** Percent from spot to a level, or null when either is missing (never an invented figure). */
export function pctTo(level: number | null | undefined, spot: number): number | null {
  if (level == null || !Number.isFinite(level) || !(spot > 0)) return null;
  return Number((((level - spot) / spot) * 100).toFixed(2));
}

/** One name for the S&P 500 index however it was typed (^GSPC, SPXW, $SPX): "SPX". Any other ticker unchanged. */
export function outlookTicker(raw: string): string {
  const t = raw.toUpperCase().replace(/^[$^]/, "");
  return t === "GSPC" || t === "SPXW" ? "SPX" : t;
}

/** Cash indexes Schwab answers under a "$" name (the same set the option read uses). */
export const OUTLOOK_CASH_INDEXES: ReadonlySet<string> = new Set(["SPX", "NDX", "RUT", "VIX", "DJX", "OEX", "XSP"]);

/** The symbol Schwab answers price history and quotes under: "$SPX", "$NDX" ... for a cash index, the ticker itself otherwise. */
export function outlookSchwabSymbol(ticker: string): string {
  const t = outlookTicker(ticker);
  return OUTLOOK_CASH_INDEXES.has(t) ? `$${t}` : ticker;
}
