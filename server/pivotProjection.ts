// server/pivotProjection.ts
//
// Pivot Point Projection — replaces the forward "cone" idea with a stacked
// magnet map for the next 1-2 months. Inputs are entirely from our own data:
//
//   • Monthly Classic Pivots (PP, R1-R3, S1-S3) — derived from PRIOR MONTH OHLC
//     These are the floor-trader levels that retail/algos actually fade.
//   • Quarterly Fibonacci Pivots (PP, R1-R3, S1-S3) — from PRIOR QUARTER OHLC
//     Institutional swing levels. Wider spacing, slower drift.
//   • Gamma walls from /api/gamma-levels-enhanced (callWall, putWall, gammaFlip)
//   • SMA stack: 20d / 50d / 200d
//   • Volume nodes (top 3 high-volume price levels from last 90 daily bars)
//
// A pattern is a statement of what the bars did; it carries no score (master list X8: the old ones were set by hand). How
// oversold the market is lives on Regime's washout check, which counts past cases (M6).
//
// Agreement count per level:
//   +1 for each independent system within ±0.5% of the level price band.
//   3+ confluence = high-conviction magnet.
//
// Setup pattern tags (named for memory):
//   • Pivot Reclaim    — close above PP after trading below for ≥3 sessions
//   • Pivot Rejection  — close below PP after touching from below
//   • Magnet Drift     — price grinding toward stacked level (≥3 confluence)
//   • Stack Break      — clean break of 3+ confluence level on >1.5σ volume

import { addDays, etDate, isCovered, nextTradingDay, prevTradingDay } from "../shared/exchangeCalendar";
import { fullDate } from "../shared/fullDate";
import { dailyBarSessionDate } from "./dayChange";

export type PivotSystem = "monthlyClassic" | "quarterlyFib";

/** Local OHLC type for the prior aggregated period (no timestamp needed). */
export type PeriodOHLC = { o: number; h: number; l: number; c: number };

export type PivotLevel = {
  /** Display label (e.g. "M-R1", "Q-PP", "callWall") */
  label: string;
  /** Source: which calc produced it */
  source:
    | "monthlyClassic"
    | "quarterlyFib"
    | "gammaWall"
    | "sma"
    | "volumeNode";
  price: number;
  /** Confluence count — number of other independent sources within ±0.5% */
  confluence: number;
  /** Co-located system labels at this band (for tooltip "stacked with…") */
  stackedWith: string[];
  /** Distance from current spot, % */
  distPct: number;
  /** "above" or "below" current price */
  side: "above" | "below" | "at";
  /** High-conviction tier */
  tier: "magnet" | "key" | "minor";
};

export type PatternTag = {
  setup: "pivot-reclaim" | "pivot-rejection" | "magnet-drift" | "stack-break";
  message: string;
};

export type PivotNotRead = { family: "monthly" | "quarterly"; reason: string };

export type PivotProjectionResponse = {
  symbol: string;
  spot: number;
  asOf: string;
  /** The last finished month and quarter; null when the daily bars do not cover it (`notRead` says why). */
  monthlyPriorOhlc: PeriodOHLC | null;
  quarterlyPriorOhlc: PeriodOHLC | null;
  /** The level families left out, each with its reason. */
  notRead: PivotNotRead[];
  levels: PivotLevel[];
  // Historical reaction markers — for each level, how many times in last 90d
  // did price come within 0.3% of it and reverse 0.5%+ in the next 5 days?
  historicalReactions: Record<string, number>;
  patterns: PatternTag[];
};

function classicPivots(ohlc: PeriodOHLC) {
  const { h, l, c } = ohlc;
  const pp = (h + l + c) / 3;
  const r = h - l;
  return {
    pp,
    r1: 2 * pp - l,
    r2: pp + r,
    r3: h + 2 * (pp - l),
    s1: 2 * pp - h,
    s2: pp - r,
    s3: l - 2 * (h - pp),
  };
}

function fibPivots(ohlc: PeriodOHLC) {
  const { h, l, c } = ohlc;
  const pp = (h + l + c) / 3;
  const r = h - l;
  return {
    pp,
    r1: pp + 0.382 * r,
    r2: pp + 0.618 * r,
    r3: pp + 1.0 * r,
    s1: pp - 0.382 * r,
    s2: pp - 0.618 * r,
    s3: pp - 1.0 * r,
  };
}

function sma(closes: number[], n: number): number {
  if (closes.length < n) return NaN;
  return closes.slice(-n).reduce((a, b) => a + b, 0) / n;
}

/** Top N volume-weighted price clusters from daily bars (volume-by-price proxy). */
function volumeNodes(
  bars: Array<{ close: number; volume?: number }>,
  n: number,
  // 0.05 → ~20 bins across the range; the old 0.005 gave ~200 bins, so the
  // "top volume nodes" were just the 3 single highest-volume days.
  binPct = 0.05,
): number[] {
  const prices = bars.map((b) => b.close);
  if (prices.length === 0) return [];
  const max = Math.max(...prices);
  const min = Math.min(...prices);
  const binSize = (max - min) * binPct;
  if (binSize <= 0) return [];
  const bins = new Map<number, number>(); // binCenter -> volume
  for (const b of bars) {
    const idx = Math.round((b.close - min) / binSize);
    const center = min + idx * binSize;
    const v = b.volume ?? 1;
    bins.set(center, (bins.get(center) ?? 0) + v);
  }
  return Array.from(bins.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([price]) => price);
}

type DailyBar = { t: number; open?: number; high?: number; low?: number; close: number };
/** First and last calendar day (New York) of the last finished month or quarter. */
function priorPeriod(kind: "month" | "quarter", nowMs: number): { from: string; to: string } {
  const [y, m] = etDate(nowMs).split("-").map(Number), span = kind === "month" ? 1 : 3;
  const start = kind === "month" ? m - 1 : Math.floor((m - 1) / 3) * 3; // 0-based month this period began
  const day = (d: Date) => d.toISOString().slice(0, 10);
  return { from: day(new Date(Date.UTC(y, start - span, 1))), to: day(new Date(Date.UTC(y, start, 0))) };
}
/**
 * The open, high, low and close of the last finished month or quarter, from the daily bars alone. The bars must hold
 * every session of it, counted against the exchange calendar: a range with days missing can leave out its high or its
 * low. Otherwise the reason, and no range.
 */
export function priorPeriodOhlc(bars: readonly DailyBar[], kind: "month" | "quarter", nowMs: number = Date.now()): { ohlc: PeriodOHLC; reason: null } | { ohlc: null; reason: string } {
  const { from, to } = priorPeriod(kind, nowMs), dated = bars.map((b) => ({ b, d: dailyBarSessionDate(b.t) }));
  const slice = dated.filter((x) => x.d >= from && x.d <= to).map((x) => x.b);
  const none = (why: string) => ({ ohlc: null, reason: `the ${kind} from ${fullDate(from)} to ${fullDate(to)} is not covered: ${why}` });
  if (!dated.length) return none("no daily bars were read");
  const first = dated[0].d, last = dated[dated.length - 1].d;
  if (first > nextTradingDay(addDays(from, -1))) return none(`the daily bars start on ${fullDate(first)}`);
  if (last < prevTradingDay(addDays(to, 1))) return none(`the daily bars end on ${fullDate(last)}`);
  if (!isCovered(from) || !isCovered(to)) return none("the exchange calendar does not reach it, so its sessions cannot be counted");
  const held = new Set(dated.map((x) => x.d)), missing: string[] = [];
  let sessions = 0;
  for (let d = nextTradingDay(addDays(from, -1)); d <= to; d = nextTradingDay(d)) { sessions++; if (!held.has(d)) missing.push(d); }
  if (missing.length) return none(`${missing.length} of its ${sessions} sessions ${missing.length === 1 ? "has" : "have"} no daily bar, the first ${fullDate(missing[0])}`);
  return { reason: null, ohlc: {
    o: slice[0].open ?? slice[0].close, c: slice[slice.length - 1].close,
    h: Math.max(...slice.map((b) => b.high ?? b.close)), l: Math.min(...slice.map((b) => b.low ?? b.close)),
  } };
}

function computeConfluence(
  candidates: Array<{ label: string; source: PivotLevel["source"]; price: number }>,
  bandPct = 0.005,
): PivotLevel[] {
  const out: PivotLevel[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const me = candidates[i];
    const band = me.price * bandPct;
    const others = candidates
      .filter((_, idx) => idx !== i)
      .filter((c) => Math.abs(c.price - me.price) <= band && c.source !== me.source);
    const stacked = others.map((o) => o.label);
    out.push({
      label: me.label,
      source: me.source,
      price: me.price,
      // +1 per independent SYSTEM agreeing, not per level (two quarterly-fib
      // lines in one band are one system, not two votes)
      confluence: 1 + new Set(others.map((o) => o.source)).size,
      stackedWith: stacked,
      distPct: 0, // filled later
      side: "at",
      tier: "minor",
    });
  }
  return out;
}

function countHistoricalReactions(
  closes: number[],
  levelPrice: number,
  toleranceBps = 30,
  reversalBps = 50,
  lookbackBars = 90,
): number {
  const slice = closes.slice(-lookbackBars);
  let touches = 0;
  for (let i = 0; i < slice.length - 5; i++) {
    const dist = Math.abs(slice[i] - levelPrice) / levelPrice;
    if (dist > toleranceBps / 10000) continue;
    // Look 5 bars forward — did price move AWAY from the level (bounce/reject)?
    // Counting |move| in either direction made every touch a "reaction".
    const future = slice.slice(i + 1, i + 6);
    if (future.length < 3) continue;
    const side = Math.sign(slice[i] - levelPrice) || 1;
    const maxMove = Math.max(...future.map((p) => (side * (p - slice[i])) / slice[i]));
    if (maxMove >= reversalBps / 10000) touches++;
  }
  return touches;
}

export interface PivotProjectionInputs {
  symbol: string;
  spot: number;
  /** The instant the read is for; now when left out. */
  nowMs?: number;
  /** Last ~6 months of daily bars (need at least 130 for quarterly + SMA200) */
  bars: Array<{
    t: number;
    open?: number;
    high?: number;
    low?: number;
    close: number;
    volume?: number;
  }>;
  /** Optional gamma levels from /api/gamma-levels-enhanced (may be null) */
  gammaWalls?: {
    callWall: number | null;
    putWall: number | null;
    gammaFlip: number | null;
    zeroGamma?: number | null;
  } | null;
}

export function buildPivotProjection(
  inp: PivotProjectionInputs,
): PivotProjectionResponse {
  const { symbol, bars } = inp;
  const closes = bars.map((b) => b.close);
  // Use the LIVE spot for distances/sides when available; the last daily close
  // can be a day stale intraday.
  const last =
    Number.isFinite(inp.spot) && inp.spot > 0
      ? inp.spot
      : closes[closes.length - 1] ?? 0;

  // The last finished month and quarter. One the bars do not cover gives no levels, and the reply says why.
  const nowMs = inp.nowMs ?? Date.now();
  const month = priorPeriodOhlc(bars, "month", nowMs), quarter = priorPeriodOhlc(bars, "quarter", nowMs);
  const mc = month.ohlc ? classicPivots(month.ohlc) : null, qf = quarter.ohlc ? fibPivots(quarter.ohlc) : null;
  const notRead: PivotNotRead[] = [
    ...(month.reason != null ? [{ family: "monthly" as const, reason: month.reason }] : []),
    ...(quarter.reason != null ? [{ family: "quarterly" as const, reason: quarter.reason }] : []),
  ];

  // Build raw candidate list
  type Candidate = { label: string; source: PivotLevel["source"]; price: number };
  const candidates: Candidate[] = [];
  if (mc) candidates.push(
    { label: "M-PP", source: "monthlyClassic", price: mc.pp },
    { label: "M-R1", source: "monthlyClassic", price: mc.r1 },
    { label: "M-R2", source: "monthlyClassic", price: mc.r2 },
    { label: "M-R3", source: "monthlyClassic", price: mc.r3 },
    { label: "M-S1", source: "monthlyClassic", price: mc.s1 },
    { label: "M-S2", source: "monthlyClassic", price: mc.s2 },
    { label: "M-S3", source: "monthlyClassic", price: mc.s3 },
  );
  if (qf) candidates.push(
    { label: "Q-PP", source: "quarterlyFib", price: qf.pp },
    { label: "Q-R1", source: "quarterlyFib", price: qf.r1 },
    { label: "Q-R2", source: "quarterlyFib", price: qf.r2 },
    { label: "Q-R3", source: "quarterlyFib", price: qf.r3 },
    { label: "Q-S1", source: "quarterlyFib", price: qf.s1 },
    { label: "Q-S2", source: "quarterlyFib", price: qf.s2 },
    { label: "Q-S3", source: "quarterlyFib", price: qf.s3 },
  );
  // Gamma walls
  if (inp.gammaWalls) {
    if (inp.gammaWalls.callWall)
      candidates.push({ label: "callWall", source: "gammaWall", price: inp.gammaWalls.callWall });
    if (inp.gammaWalls.putWall)
      candidates.push({ label: "putWall", source: "gammaWall", price: inp.gammaWalls.putWall });
    if (inp.gammaWalls.gammaFlip)
      candidates.push({ label: "gammaFlip", source: "gammaWall", price: inp.gammaWalls.gammaFlip });
    if (inp.gammaWalls.zeroGamma)
      candidates.push({ label: "zeroGamma", source: "gammaWall", price: inp.gammaWalls.zeroGamma });
  }
  // SMAs
  const s20 = sma(closes, 20);
  const s50 = sma(closes, 50);
  const s200 = sma(closes, 200);
  if (isFinite(s20)) candidates.push({ label: "SMA20", source: "sma", price: s20 });
  if (isFinite(s50)) candidates.push({ label: "SMA50", source: "sma", price: s50 });
  if (isFinite(s200)) candidates.push({ label: "SMA200", source: "sma", price: s200 });
  // Volume nodes
  const vNodes = volumeNodes(bars, 3);
  vNodes.forEach((v, i) =>
    candidates.push({ label: `VN${i + 1}`, source: "volumeNode", price: v }),
  );

  // Compute confluence
  const levels = computeConfluence(candidates);

  // Fill side, dist, tier
  for (const lv of levels) {
    lv.distPct = ((lv.price - last) / last) * 100;
    lv.side = lv.price > last ? "above" : lv.price < last ? "below" : "at";
    lv.tier =
      lv.confluence >= 3 ? "magnet" : lv.confluence === 2 ? "key" : "minor";
  }

  // Sort by price ascending (chart-friendly)
  levels.sort((a, b) => a.price - b.price);

  // Historical reactions for each level
  const histReactions: Record<string, number> = {};
  for (const lv of levels) {
    histReactions[lv.label] = countHistoricalReactions(closes, lv.price);
  }

  // Pattern detection
  const patterns: PatternTag[] = [];

  // Pivot Reclaim: M-PP — count sessions below in last 5 bars
  const recent5 = closes.slice(-6);
  const mppBelows = mc ? recent5.slice(0, 5).filter((p) => p < mc.pp).length : 0;
  if (mc && mppBelows >= 3 && last > mc.pp) {
    patterns.push({
      setup: "pivot-reclaim",
      message: `M-PP reclaim — closed above ${mc.pp.toFixed(2)} after ${mppBelows} sessions below`,
    });
  }

  // Pivot Rejection: touched M-PP from below in last 3 bars, closed lower
  const recent3 = bars.slice(-3);
  if (
    mc && recent3.length === 3 &&
    last < mc.pp &&
    recent3.some(
      (b) =>
        (b.high ?? b.close) >= mc.pp * 0.998 && (b.high ?? b.close) <= mc.pp * 1.002,
    )
  ) {
    patterns.push({
      setup: "pivot-rejection",
      message: `M-PP rejection — wicked through ${mc.pp.toFixed(2)} and closed lower`,
    });
  }

  // Magnet drift: any level within 1.5% above OR below with confluence ≥ 3
  const magnets = levels.filter((l) => l.tier === "magnet" && Math.abs(l.distPct) <= 1.5);
  if (magnets.length > 0) {
    const m = magnets.reduce((a, b) =>
      Math.abs(a.distPct) < Math.abs(b.distPct) ? a : b,
    );
    patterns.push({
      setup: "magnet-drift",
      message: `Drifting toward ${m.label} (${m.price.toFixed(2)}, ${m.distPct >= 0 ? "+" : ""}${m.distPct.toFixed(2)}%) · stacked with ${m.stackedWith.join(", ")}`,
    });
  }

  // Stack break — find the closest 3+ confluence level we just punched through
  // in the last 3 bars
  const last3High = Math.max(...bars.slice(-3).map((b) => b.high ?? b.close));
  const last3Low = Math.min(...bars.slice(-3).map((b) => b.low ?? b.close));
  const brokenUp = levels.find(
    (l) => l.tier === "magnet" && l.price < last && l.price > last3Low * 1.001,
  );
  const brokenDown = levels.find(
    (l) => l.tier === "magnet" && l.price > last && l.price < last3High * 0.999,
  );
  if (brokenUp) {
    patterns.push({
      setup: "stack-break",
      message: `Broke above stacked level ${brokenUp.label} (${brokenUp.price.toFixed(2)}, ${brokenUp.confluence} kinds of level)`,
    });
  }
  if (brokenDown) {
    patterns.push({
      setup: "stack-break",
      message: `Broke below stacked level ${brokenDown.label} (${brokenDown.price.toFixed(2)}, ${brokenDown.confluence} kinds of level)`,
    });
  }

  return {
    symbol,
    spot: last,
    asOf: new Date().toISOString(),
    monthlyPriorOhlc: month.ohlc,
    quarterlyPriorOhlc: quarter.ohlc,
    notRead,
    levels,
    historicalReactions: histReactions,
    patterns,
  };
}
