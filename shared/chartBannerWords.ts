// Words for the chart's gamma strip and the level lines drawn on the chart.
// The reader knows how to buy and sell a call but not the Greeks, so each label
// is a plain name, and the note beside it says what the number is.
// These levels come from /api/gamma-levels (the chart's own chain read). Other
// cards measure a ceiling and floor their own way and carry their own labels.

export type ChartGammaRegime = "positive" | "negative" | "neutral" | "unknown";

/** One line for the strip's badge. A model reading of dealer hedging, said as one. */
export function chartRegimeLabel(regime: ChartGammaRegime): string {
  switch (regime) {
    case "positive":
      return "Positive gamma · model: dealer hedging leans against moves";
    case "negative":
      return "Negative gamma · model: dealer hedging adds to moves";
    case "neutral":
      return "Net gamma near zero · no read either way";
    default:
      return "Gamma sign unknown";
  }
}

export const CHART_LEVEL_WORDS = {
  callWall: { label: "Ceiling", line: "CEILING", note: "strike with the most positive gamma" },
  putWall: { label: "Floor", line: "FLOOR", note: "strike with the most negative gamma" },
  zeroGamma: { label: "Turning point", line: "TURNING PT", note: "where net gamma changes sign" },
  maxPain: { label: "Max pain", line: "MAX PAIN", note: "strike where expiring options pay out least" },
} as const;

/** "112M gamma" from the model's gamma figure (no currency sign: the unit is the model's own); null when there is none. */
export function gammaSizeNote(gex: number | null | undefined): string | null {
  if (gex == null || !Number.isFinite(gex) || gex === 0) return null;
  const m = Math.abs(gex) / 1e6;
  return m >= 1000 ? `${(m / 1000).toFixed(1)}B gamma` : m >= 1 ? `${m.toFixed(0)}M gamma` : `under 1M gamma`;
}
