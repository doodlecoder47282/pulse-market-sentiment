// The stored-close side of the Edge Lab backtest: reads the bars, then runs the rule (server/signalRules.ts, pure).
import { sqlite } from "./storage";
import { settledThrough } from "./dailyBarsSettled";
import { DEFAULT_COST_BPS, emptyResult, runSignalOn, specProblem, type BacktestResult, type BacktestSignalSpec } from "./signalRules";

interface DailyBar { symbol: string; date: string; close: number; }

/** Finished sessions only: a row for the session still open holds a price from the middle of the day, not a close. */
function loadBars(symbol: string, n = 1500, nowMs = Date.now()): DailyBar[] {
  const rows = sqlite.prepare(
    `SELECT date, close FROM daily_bars WHERE symbol = ? AND date <= ? AND close > 0 ORDER BY date DESC LIMIT ?`
  ).all(symbol.toUpperCase(), settledThrough(nowMs), n) as { date: string; close: number }[];
  return rows.reverse().map(r => ({ symbol: symbol.toUpperCase(), date: r.date, close: r.close }));
}

export function runSignal(spec: BacktestSignalSpec, costBps = DEFAULT_COST_BPS): BacktestResult {
  const problem = specProblem(spec);
  return problem ? emptyResult(spec, costBps, `Not run: ${problem}.`) : runSignalOn(loadBars(spec.symbol, 1500), spec, costBps);
}

export function listAvailableSymbols(): string[] {
  const rows = sqlite.prepare(
    `SELECT DISTINCT symbol FROM daily_bars ORDER BY symbol`
  ).all() as { symbol: string }[];
  return rows.map(r => r.symbol);
}
