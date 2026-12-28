// Words for the chart's gamma strip and the level lines drawn on the chart.
// The reader knows how to buy and sell a call but not the Greeks, so each label
// is a plain name, and the note beside it says what the number is.
// These levels come from /api/gamma-levels (the chart's own chain read). Other
// cards count other expiries or another way; each level's name says its calculation (shared/levelPlainName.ts).

import { fullDate } from "./fullDate";
import { levelCalcName, levelCalcTag, type LevelCalcId } from "./levelPlainName";
export type ChartGammaRegime = "positive" | "negative" | "neutral" | "unknown";

/** Short name for the strip's badge (a badge cannot wrap, so it stays short). */
export function chartRegimeLabel(regime: ChartGammaRegime): string {
  switch (regime) {
    case "positive":
      return "Positive gamma";
    case "negative":
      return "Negative gamma";
    case "neutral":
      return "Net gamma near zero";
    default:
      return "Gamma sign unknown";
  }
}

/** What the badge means, as wrapping text beside it. A model reading of dealer hedging, said as one. */
export function chartRegimeNote(regime: ChartGammaRegime): string {
  switch (regime) {
    case "positive":
      return "model: dealer hedging leans against moves";
    case "negative":
      return "model: dealer hedging adds to moves";
    case "neutral":
      return "no read either way";
    default:
      return "the model could not give a sign";
  }
}

export const CHART_LEVEL_WORDS = {
  callWall: { label: levelCalcName("call-side-above"), line: levelCalcTag("call-side-above"), note: "the strike at or above the price with the most call gamma" },
  putWall: { label: levelCalcName("put-side-below"), line: levelCalcTag("put-side-below"), note: "the strike below the price with the most put gamma" },
  zeroGamma: { label: levelCalcName("net-zero"), line: "TURNING PT", note: "the price where the model's net gamma changes sign" },
  maxPain: { label: levelCalcName("max-pain"), line: levelCalcTag("max-pain"), note: "the strike where the options counted would pay out least at expiry" },
} as const;

/**
 * Which expiries a max pain counts. SPY's comes from its nearest expiry (server/sources.ts); every other ticker's pools
 * 0 to 45 days (server/tickerAlpha.ts). They are different measures, so each says which it is.
 */
export type MaxPainScope = "nearest" | "pooled";
/** The calculation behind a max pain, by the expiries it counts, and its name: one expiry's is not the pooled one. */
/** Said on the tap of a 45-day chip whose card also lists SPY's Expiry max pain. */
export const EXPIRY_PAIN_NOTE = `${levelCalcName("max-pain-expiry")} is not in this set: it counts the nearest expiry alone.`;
export const maxPainCalc = (scope: MaxPainScope | null | undefined): LevelCalcId => (scope === "nearest" ? "max-pain-expiry" : "max-pain");
export const maxPainName = (scope: MaxPainScope | null | undefined): string => levelCalcName(maxPainCalc(scope));
/** Short, for a line on the chart: "nearest expiry" or "0-45 days"; empty when an older server does not say. */
export const maxPainShort = (scope: MaxPainScope | null | undefined): string => (scope === "nearest" ? "nearest expiry" : scope === "pooled" ? "0-45 days" : "");
/** In full, for the banner's list. */
export function maxPainCounts(scope: MaxPainScope | null | undefined, expiry?: string | null): string | null {
  if (scope === "nearest") return expiry ? `Counts one expiry, the nearest: ${fullDate(expiry)}` : "Counts one expiry, the nearest";
  return scope === "pooled" ? "Counts every expiry from 0 to 45 days out, added together" : null;
}

/** "$112M per 1% move": the model's dollars of dealer hedging per 1% move at that strike; null when there is none. */
export function gammaSizeNote(gex: number | null | undefined): string | null {
  if (gex == null || !Number.isFinite(gex) || gex === 0) return null;
  const m = Math.abs(gex) / 1e6;
  const size = m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : m >= 1 ? `$${m.toFixed(0)}M` : "under $1M";
  return `${size} per 1% move`;
}

/** The model's convention, said once under the pills. */
export const CHART_LEVELS_CONVENTION = "Model: calls are counted as dealer-long and puts as dealer-short. Sizes are dollars of hedging per 1% move.";
