// Words for the chart's gamma strip and the level lines drawn on the chart.
// The reader knows how to buy and sell a call but not the Greeks, so each label
// is a plain name, and the note beside it says what the number is.
// These levels come from /api/gamma-levels (the chart's own chain read). Other
// cards measure a ceiling and floor their own way and carry their own labels.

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
  callWall: { label: "Ceiling", line: "CEILING", note: "the strike at or above the price with the most call gamma" },
  putWall: { label: "Floor", line: "FLOOR", note: "the strike below the price with the most put gamma" },
  zeroGamma: { label: "Turning point", line: "TURNING PT", note: "the price where the model's net gamma changes sign" },
  maxPain: { label: "Max pain", line: "MAX PAIN", note: "the strike where the options counted would pay out least at expiry" },
} as const;

/** "$112M per 1% move": the model's dollars of dealer hedging per 1% move at that strike; null when there is none. */
export function gammaSizeNote(gex: number | null | undefined): string | null {
  if (gex == null || !Number.isFinite(gex) || gex === 0) return null;
  const m = Math.abs(gex) / 1e6;
  const size = m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : m >= 1 ? `$${m.toFixed(0)}M` : "under $1M";
  return `${size} per 1% move`;
}

/** The model's convention, said once under the pills. */
export const CHART_LEVELS_CONVENTION = "Model: calls are counted as dealer-long and puts as dealer-short. Sizes are dollars of hedging per 1% move.";
