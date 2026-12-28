// Vectorized signal backtest harness.
// Runs a stated rule over the stored daily closes. Entry is at the close that gave the signal and exit at the close
// `holdDays` sessions later, with one round-trip cost taken off. Closes only: no dividends, no intraday price.

import { annualizedSharpe, annualizedSortino, wilsonInterval } from "./validationMath";

export type SignalKind =
  | "price_above_sma"
  | "price_below_sma"
  | "rsi_below"
  | "rsi_above"
  | "bbands_breakout_up"
  | "bbands_breakout_down"
  | "ret_zscore_below"
  | "ret_zscore_above";

export interface BacktestSignalSpec {
  kind: SignalKind;
  symbol: string;
  param1?: number;        // SMA window / RSI window / lookback
  param2?: number;        // RSI threshold / z-score threshold / band stdev
  holdDays?: number;      // default 1
  side?: "long" | "short" | "both";  // default long
}

export interface BacktestTrade {
  entryDate: string;
  exitDate: string;
  side: "long" | "short";
  entry: number;
  exit: number;
  retPct: number;
  retBpsAfterCosts: number;
}

export interface BacktestResult {
  spec: BacktestSignalSpec;
  trades: BacktestTrade[];
  /** Finished trades: held for the full number of sessions. Every figure below is over these. */
  trades_count: number;
  /** Signals whose holding time has not finished in the stored closes: counted, never scored. */
  open_count: number;
  /** Null, not zero, when there is no finished trade. win_rate and its 95% Wilson range are percents. */
  win_rate: number | null;
  win_lo: number | null;
  win_hi: number | null;
  /** The same side, hold and cost entered on EVERY stored day: the share ahead (percent) and its count. What the rule is compared with. */
  any_day_rate: number | null;
  any_day_n: number;
  mean_ret_bps: number | null;
  median_ret_bps: number | null;
  total_ret_pct: number | null;
  max_dd_pct: number | null;
  sharpe: number | null;   // annualized by trades per year; null below 5 trades or zero variance
  sortino: number | null;  // null when there is no downside (undefined, not infinite) or below 5 trades
  best_trade_bps: number | null;
  worst_trade_bps: number | null;
  /** First and last stored close the run used. */
  from: string | null;
  to: string | null;
  notes: string;
  // realistic-frictions assumed:
  costsBps: number;
}

function sma(closes: number[], window: number): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  let acc = 0;
  for (let i = 0; i < closes.length; i++) {
    acc += closes[i];
    if (i >= window) acc -= closes[i - window];
    if (i >= window - 1) out[i] = acc / window;
  }
  return out;
}

function rsi(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length < period + 1) return out;
  let avgG = 0, avgL = 0;
  for (let i = 1; i <= period; i++) {
    const ch = closes[i] - closes[i - 1];
    avgG += Math.max(0, ch); avgL += Math.max(0, -ch);
  }
  avgG /= period; avgL /= period;
  out[period] = avgL === 0 ? 100 : 100 - (100 / (1 + avgG / avgL));
  for (let i = period + 1; i < closes.length; i++) {
    const ch = closes[i] - closes[i - 1];
    const g = Math.max(0, ch), l = Math.max(0, -ch);
    avgG = (avgG * (period - 1) + g) / period;
    avgL = (avgL * (period - 1) + l) / period;
    out[i] = avgL === 0 ? 100 : 100 - (100 / (1 + avgG / avgL));
  }
  return out;
}

function rollingStats(xs: number[], window: number): { mean: (number | null)[]; std: (number | null)[] } {
  const mean: (number | null)[] = new Array(xs.length).fill(null);
  const std: (number | null)[] = new Array(xs.length).fill(null);
  for (let i = 0; i < xs.length; i++) {
    if (i < window - 1) continue;
    let m = 0;
    for (let j = i - window + 1; j <= i; j++) m += xs[j];
    m /= window;
    let v = 0;
    for (let j = i - window + 1; j <= i; j++) v += (xs[j] - m) * (xs[j] - m);
    v /= (window - 1);
    mean[i] = m;
    std[i] = Math.sqrt(v);
  }
  return { mean, std };
}

function maxDrawdown(equity: number[]): number {
  let peak = equity[0] ?? 1, mdd = 0;
  for (const e of equity) {
    if (e > peak) peak = e;
    const dd = (peak - e) / peak;
    if (dd > mdd) mdd = dd;
  }
  return mdd * 100;
}

/** Round-trip cost in bps (entry + exit), deducted ONCE per trade. The input is labelled round-trip; it used to be doubled. */
export const DEFAULT_COST_BPS = 6;

/** The windows and thresholds a rule can be worked out with; null when they are fine, else why not. */
export function specProblem(spec: BacktestSignalSpec): string | null {
  const p1 = spec.param1, p2 = spec.param2, h = spec.holdDays;
  if (p1 != null && (!Number.isInteger(p1) || p1 < 2 || p1 > 400)) return "the window must be a whole number from 2 to 400";
  if (p2 != null && !Number.isFinite(p2)) return "the threshold must be a number";
  if (h != null && (!Number.isInteger(h) || h < 1 || h > 250)) return "hold days must be a whole number from 1 to 250";
  // A day's own return is inside the window its z-score is measured on, so |z| cannot pass (w - 1) / sqrt(w).
  if (spec.kind.startsWith("ret_zscore")) {
    const w = p1 ?? 20, z = Math.abs(p2 ?? 2), max = (w - 1) / Math.sqrt(w);
    if (z >= max) return `a ${w}-day z-score cannot pass ${max.toFixed(2)}, so this rule can never signal`;
  }
  return null;
}

export const emptyResult = (spec: BacktestSignalSpec, costsBps: number, notes: string, open = 0, from: string | null = null, to: string | null = null): BacktestResult => ({
  spec, trades: [], trades_count: 0, open_count: open, win_rate: null, win_lo: null, win_hi: null, any_day_rate: null, any_day_n: 0, mean_ret_bps: null, median_ret_bps: null,
  total_ret_pct: null, max_dd_pct: null, sharpe: null, sortino: null, best_trade_bps: null, worst_trade_bps: null, from, to, notes, costsBps,
});

/** Pure: the rule run on the given closes, oldest first. */
export function runSignalOn(bars: ReadonlyArray<{ date: string; close: number }>, spec: BacktestSignalSpec, costBps = DEFAULT_COST_BPS): BacktestResult {
  if (bars.length < 60) return emptyResult(spec, costBps, `Not run: ${bars.length} finished daily closes stored for ${spec.symbol.toUpperCase()}, and 60 are needed.`);
  const closes = bars.map(b => b.close);
  const dates = bars.map(b => b.date);
  const hold = Math.max(1, spec.holdDays ?? 1);
  const sideDirective = spec.side ?? "long";
  // The selected side applies to EVERY kind (four kinds used to trade long whatever was selected).
  // "both" trades the signal's own direction: up-kinds (above / breakout up) long, down-kinds short.
  const sideFor = (natural: "long" | "short"): "long" | "short" => (sideDirective === "both" ? natural : sideDirective);
  const trades: BacktestTrade[] = [];

  // Build entry signal mask
  const entry: boolean[] = new Array(closes.length).fill(false);
  const sideArr: ("long" | "short")[] = new Array(closes.length).fill("long");

  if (spec.kind === "price_above_sma" || spec.kind === "price_below_sma") {
    const w = spec.param1 ?? 50;
    const m = sma(closes, w);
    for (let i = 1; i < closes.length; i++) {
      if (m[i] == null || m[i - 1] == null) continue;
      if (spec.kind === "price_above_sma") {
        if (closes[i] > (m[i] as number) && closes[i - 1] <= (m[i - 1] as number)) {
          entry[i] = true; sideArr[i] = sideFor("long");
        }
      } else {
        if (closes[i] < (m[i] as number) && closes[i - 1] >= (m[i - 1] as number)) {
          entry[i] = true; sideArr[i] = sideFor("short");
        }
      }
    }
  } else if (spec.kind === "rsi_below" || spec.kind === "rsi_above") {
    const w = spec.param1 ?? 14;
    const t = spec.param2 ?? (spec.kind === "rsi_below" ? 30 : 70);
    const r = rsi(closes, w);
    for (let i = 1; i < closes.length; i++) {
      if (r[i] == null) continue;
      const rv = r[i] as number;
      if (spec.kind === "rsi_below") {
        if (rv < t && (r[i - 1] ?? t) >= t) { entry[i] = true; sideArr[i] = sideFor("long"); }
      } else {
        if (rv > t && (r[i - 1] ?? t) <= t) {
          entry[i] = true; sideArr[i] = sideFor("short");
        }
      }
    }
  } else if (spec.kind === "bbands_breakout_up" || spec.kind === "bbands_breakout_down") {
    const w = spec.param1 ?? 20;
    const k = spec.param2 ?? 2;
    const { mean, std } = rollingStats(closes, w);
    for (let i = 1; i < closes.length; i++) {
      if (mean[i] == null || std[i] == null) continue;
      const upper = (mean[i] as number) + k * (std[i] as number);
      const lower = (mean[i] as number) - k * (std[i] as number);
      const upperPrev = (mean[i - 1] as number) + k * (std[i - 1] as number);
      const lowerPrev = (mean[i - 1] as number) - k * (std[i - 1] as number);
      if (spec.kind === "bbands_breakout_up") {
        if (closes[i] > upper && closes[i - 1] <= upperPrev) { entry[i] = true; sideArr[i] = sideFor("long"); }
      } else {
        if (closes[i] < lower && closes[i - 1] >= lowerPrev) {
          entry[i] = true; sideArr[i] = sideFor("short");
        }
      }
    }
  } else if (spec.kind === "ret_zscore_below" || spec.kind === "ret_zscore_above") {
    const w = spec.param1 ?? 20;
    const z = spec.param2 ?? 2;
    const rets: number[] = [0];
    for (let i = 1; i < closes.length; i++) rets.push((closes[i] - closes[i - 1]) / closes[i - 1]);
    const { mean, std } = rollingStats(rets, w);
    for (let i = 1; i < closes.length; i++) {
      if (mean[i] == null || std[i] == null) continue;
      const zs = ((rets[i] - (mean[i] as number)) / (std[i] as number));
      if (spec.kind === "ret_zscore_below") {
        if (zs < -z) { entry[i] = true; sideArr[i] = sideFor("long"); }
      } else {
        if (zs > z) { entry[i] = true; sideArr[i] = sideFor("short"); }
      }
    }
  }

  // Walk-forward exits — held for `hold` days, no overlapping trades
  let nextEligible = 0, open = 0;
  for (let i = 0; i < closes.length; i++) {
    if (!entry[i]) continue;
    if (i < nextEligible) continue;
    // A signal too near the end has not been held its full time. Closing it at the last stored bar scored a shorter
    // trade (a signal on the last bar was "held" for no time and lost the cost): it is counted as open instead.
    const exitIdx = i + hold;
    if (exitIdx > closes.length - 1) { open++; break; }
    const e0 = closes[i], e1 = closes[exitIdx];
    if (!Number.isFinite(e0) || !Number.isFinite(e1)) continue;
    const dir = sideArr[i] === "short" ? -1 : 1;
    const grossBps = ((e1 - e0) / e0) * 10000 * dir;
    const netBps = grossBps - costBps; // costBps is the round trip
    trades.push({
      entryDate: dates[i], exitDate: dates[exitIdx], side: sideArr[i],
      entry: e0, exit: e1, retPct: grossBps / 100, retBpsAfterCosts: netBps,
    });
    nextEligible = exitIdx + 1;
  }

  if (!trades.length) return emptyResult(spec, costBps, `No finished trade: the rule gave ${open ? "one signal, still inside its holding time" : "no signal"} in ${bars.length} closes.`, open, dates[0], dates[dates.length - 1]);

  // Aggregate
  const rets = trades.map(t => t.retBpsAfterCosts);
  const wins = rets.filter(r => r > 0).length;
  const winRange = wilsonInterval(wins, trades.length);
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const sortedRets = [...rets].sort((a, b) => a - b);
  const midIdx = Math.floor(sortedRets.length / 2);
  const median = sortedRets.length % 2 ? sortedRets[midIdx] : (sortedRets[midIdx - 1] + sortedRets[midIdx]) / 2;

  // Entering on any day at all: stocks rise more often than not, so an even split is not the rate to beat.
  const dirAll = trades[0].side === "short" ? -1 : 1;
  let anyN = 0, anyWins = 0;
  for (let i = 0; i + hold < closes.length; i++) {
    anyN++;
    if (((closes[i + hold] - closes[i]) / closes[i]) * 10000 * dirAll - costBps > 0) anyWins++;
  }
  const anyRate = (anyWins / anyN) * 100;

  // Equity curve
  let eq = 1;
  const equity: number[] = [eq];
  for (const r of rets) {
    eq = eq * (1 + r / 10000);
    equity.push(eq);
  }
  const totalRetPct = (eq - 1) * 100;
  const mdd = maxDrawdown(equity);

  // Annualize per-TRADE ratios by trades per year (Lo 2002), not sqrt(252):
  // trades are sparse and never overlap, so a year holds far fewer than 252 of them.
  const retsPct = rets.map(b => b / 100);
  let tradesPerYear = 0;
  if (trades.length > 0) {
    const spanDays = (Date.parse(trades[trades.length - 1].exitDate) - Date.parse(trades[0].entryDate)) / 86_400_000;
    const spanYears = Math.max(spanDays, hold) / 365.25;
    tradesPerYear = trades.length / spanYears;
  }
  const sh = annualizedSharpe(retsPct, tradesPerYear);
  const so = annualizedSortino(retsPct, tradesPerYear);

  return {
    spec, trades, trades_count: trades.length, open_count: open,
    win_rate: (wins / trades.length) * 100, win_lo: winRange.lo * 100, win_hi: winRange.hi * 100, any_day_rate: anyRate, any_day_n: anyN,
    mean_ret_bps: mean, median_ret_bps: median, total_ret_pct: totalRetPct,
    max_dd_pct: mdd, sharpe: sh, sortino: so,
    best_trade_bps: Math.max(...rets), worst_trade_bps: Math.min(...rets),
    from: dates[0], to: dates[dates.length - 1],
    notes: signalNote(trades.length, winRange.lo * 100, winRange.hi * 100, anyRate, anyN), costsBps: costBps,
  };
}

/** What the count can carry, in two sentences: the rule's 95% range beside the same trade entered on any day. Nothing about the future. */
export function signalNote(n: number, lo: number, hi: number, any: number, anyN: number): string {
  const lead = `Finished ahead after costs: between ${lo.toFixed(0)}% and ${hi.toFixed(0)}% (95% range, n=${n}). The same hold entered on any day: ${any.toFixed(0)}% (n=${anyN}, overlapping).`;
  if (lo > any) return `${lead} The rule's range is above that in this history. It has not been checked on other years.`;
  if (hi < any) return `${lead} The rule's range is below that in this history.`;
  return `${lead} The rule's range includes that rate, so this history does not tell the two apart.`;
}
