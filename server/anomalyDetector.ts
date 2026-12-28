// The stored rows behind the Edge Lab anomaly panel; the scoring is server/anomalyMath.ts (pure).
import { sqlite } from "./storage";
import { OUTCOME_ON_OPTION_MARKS_SQL } from "./validationMath";
import { settledThrough } from "./dailyBarsSettled";
import { driftOf, scoreAnomaly, storeProblem, type AnomalyResult, type DriftResult, type SnapHistoryRow } from "./anomalyMath";
export type { AnomalyResult, DriftResult };

function loadHistory(limit = 257): SnapHistoryRow[] {
  return sqlite.prepare(
    `SELECT date, spy_close, composite, vix, net_gex, pcr_oi
     FROM snapshot_history ORDER BY date DESC LIMIT ?`
  ).all(limit) as SnapHistoryRow[];
}

export function scoreAnomalyToday(): AnomalyResult | { error: string } {
  const rows = loadHistory();
  const why = storeProblem(rows[0]?.date ?? null, settledThrough(Date.now()));
  return why ? { error: why } : scoreAnomaly(rows);
}

export function computeDrift(): DriftResult {
  const rows = sqlite.prepare(
    `SELECT pct_return, hit_50, captured_at FROM prediction_outcomes
     WHERE graded = 1 AND pct_return IS NOT NULL AND ${OUTCOME_ON_OPTION_MARKS_SQL} ORDER BY captured_at DESC LIMIT 200`
  ).all() as { pct_return: number | null; hit_50: number | null; captured_at: number }[];
  return driftOf(rows);
}

