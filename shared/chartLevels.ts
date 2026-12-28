// shared/chartLevels.ts
//
// Which chain answers /api/gamma-levels for a chart symbol, and whether a set
// of levels may be drawn on that chart. Levels are only drawn on candles of
// the SAME underlying: a level is a price on its own chain's scale, and no
// fixed ratio converts SPY strikes into SPX points (or the reverse).

/** One name per underlying: SPX, ^GSPC, ^SPX and $SPX are the same index. */
export function chartUnderlying(symbol: string | null | undefined): string {
  const s = String(symbol ?? "").trim().toUpperCase();
  if (s === "^GSPC" || s === "^SPX" || s === "$SPX" || s === "SPX" || s === "$SPX.X") return "SPX";
  return s;
}

export type LevelsSource = "spy_snapshot" | "index_session_set" | "per_ticker";

/**
 * SPY reads the shared SPY snapshot; every other ticker its own chain (the 45-day set). The S&P 500 index is answered
 * with neither: its charts draw the Session set, read from S&P 500 options in index points (GET /api/level-book,
 * shared/bookLines.ts), the same numbers Signals, the Trade Desk and the Models Today view show.
 */
export function levelsSourceFor(symbol: string): LevelsSource {
  const u = chartUnderlying(symbol);
  if (u === "SPY") return "spy_snapshot";
  if (u === "SPX") return "index_session_set";
  return "per_ticker";
}

export const INDEX_LEVELS_REASON =
  "The S&P 500's levels are the Session set, read from S&P 500 options in index points (the level book). This address serves the 45-day set, which is not built for the index; SPY's is never converted.";

/** Levels may be drawn only when they were computed for the chart's own underlying. */
export function levelsMatchChart(levelsSymbol: string | null | undefined, chartSymbol: string | null | undefined): boolean {
  if (!levelsSymbol || !chartSymbol) return false;
  return chartUnderlying(levelsSymbol) === chartUnderlying(chartSymbol);
}
