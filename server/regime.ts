// server/regime.ts
// Regime Rotation Tracker — sector/factor rotation detection across 4 axes:
//   1. Risk-on / Risk-off      (SPY/TLT, HYG/LQD)
//   2. Growth / Value          (IWF/IWD, QQQ/DIA)
//   3. Cyclicals / Defensives  ((XLY+XLF+XLI) vs (XLP+XLU+XLV), Copper/Gold)
//   4. Small / Large           (IWM/SPY)
//
// Scoring: HAC (Newey-West) z of the window's ratio log return, built from
// daily returns over the ~2Y history, tested against a wild-bootstrap "no
// regime" null with 1,999 draws (server/macroStats.ts, finding 5.4):
//   - Direction     = Benjamini-Hochberg q of z <= 0.05 across every reading of
//                     the snapshot, else "no clear rotation" (shared/rotation.ts)
//   - Fresh signal  = |z| beyond the bootstrap 5% critical value (and >= 1.96),
//                     newly breached within the last 5 trading days, AND
//                     Benjamini-Hochberg q <= 0.05 across those readings
//   - Durable trend = same-sign |z| >= 1.5 for 30+ sessions AND the run's
//                     bootstrap p-value has BH q <= 0.05 across them
// Windows: 4W tactical / 13W quarterly / 52W yearly (all toggleable).
// Stage: sessions in a row at |z| >= 1.5 (shared/rotation.ts): 0 not started / 1-10 early / 11-30 mid / 31+ mature

import { SECTOR_FUNDS, readWashout, rsiSeries, type WashoutRead } from "../shared/washout";
import { weekMoveOf, type WeekMove } from "../shared/marketState";
import { prevTradingDay } from "../shared/exchangeCalendar";
import { refreshSettledDailyBars, settledEndDateMs, type FetchedBars, type RefreshResult, settledThrough } from "./dailyBarsSettled";
import { regimeZTest, seedFromString, regimeFdrFlags } from "./macroStats";
import { axisCall, axisWord, namedAxes, readingDirection, rotationHeadline, rotationStage, STAGE_WORD, NO_ROTATION, type RotationStage } from "../shared/rotation";
import { oneSplitScale, commonSessions, equalWeightIndex, refreshedRows } from "../shared/sessionAlign";
import { CATCHUP_CANDIDATE_MIN, catchupInputs, catchupTotal, cohortDescription, constituentNote, type CatchupInput } from "../shared/regimeCopy";

// Null-test thresholds (finding 5.4): two-sided 5% under the bootstrap null.
const REGIME_ALPHA = 0.05;
const PERSIST_BAND = 1.5;      // |z| band whose run length is tested
const DURABLE_MIN_DAYS = 30;   // economic minimum for "durable" (6 weeks)
const FRESH_LOOKBACK = 5;      // sessions
const FRESH_Z_FLOOR = 1.96;    // never call a breach below the normal 5% line

// ----- Universe -----

/** The store, opened when it is first read: the counting below imports without a database. */
const store = async () => (await import("./storage")).storage;

export const REGIME_UNIVERSE = [
  // broad indices
  "SPY", "QQQ", "IWM", "DIA",
  // fixed income / credit
  "TLT", "HYG", "LQD",
  // FX / commodity anchors
  // DX-Y.NYB removed: a Yahoo ticker Schwab does not carry, and no axis used it.
  "GLD", "USO",
  // copper via CPER etf (more reliable than HG=F for daily closes)
  "CPER",
  // style
  "IWF", "IWD",
  // sectors
  "XLK", "XLF", "XLE", "XLY", "XLP", "XLI", "XLU", "XLV", "XLB", "XLRE", "XLC",
  // sub-industries / themes
  "SMH", "XRT", "KRE", "ITB", "XBI",
];

// Axis definitions: each axis computes a ratio on the fly. Numerator/denominator
// are groups of ETFs held in equal weight: each session's change is the average
// of the members' percent changes (it was the average of their share prices, so
// the dearest fund counted most). Single-symbol groups (typical) are that fund.

export type AxisPair = {
  /** Stable id used in the response & UI */
  id: string;
  /** Short label shown in the UI */
  label: string;
  /** Human copy: when z is positive, we're rotating this way */
  positiveNarrative: string;
  /** Human copy: when z is negative */
  negativeNarrative: string;
  /** Numerator symbols (equal weight) */
  num: string[];
  /** Denominator symbols (equal weight) */
  den: string[];
  /** Axis group (for synthesizer) */
  axis: "risk" | "growth" | "cyclical" | "size";
  /** Short descriptor shown as evidence, e.g. "risk appetite" */
  theme: string;
};

// ----- Leaders/Laggards constituent universes -----
// Each axis has a "cohort" of ETFs that share the same thematic driver. We rank
// them by window RoC to find leaders; laggards flagged with RSI<35 + below
// 20DMA are candidates for catch-up trades relative to the axis leader.

export type AxisCohort = {
  axis: AxisPair["axis"];
  label: string;
  /** All ETFs that belong to this cohort */
  symbols: string[];
  /** What the cohort holds, as a plain list; shared/regimeCopy.ts cohortDescription adds how the card reads it. */
  description: string;
};

export const AXIS_COHORTS: AxisCohort[] = [
  {
    axis: "risk",
    label: "Risk proxies",
    symbols: ["SPY", "QQQ", "IWM", "HYG", "LQD", "TLT", "GLD"],
    description: "Stock, credit, long-bond and gold funds",
  },
  {
    axis: "growth",
    label: "Style / factor ETFs",
    symbols: ["IWF", "IWD", "QQQ", "DIA", "XLK", "XLC", "SMH", "XLF", "XLI", "XLE"],
    description: "Growth, value and sector funds",
  },
  {
    axis: "cyclical",
    label: "Sector cohort",
    symbols: ["XLY", "XLF", "XLI", "XLE", "XLB", "XLRE", "XLP", "XLU", "XLV", "XLC", "XLK"],
    description: "The 11 SPDR sector funds",
  },
  {
    axis: "size",
    label: "Size / sub-industry",
    symbols: ["IWM", "SPY", "DIA", "QQQ", "XRT", "KRE", "ITB", "XBI", "SMH"],
    description: "Large-company and small-company funds, with regional banks, home builders, retailers, biotech and chip makers",
  },
];

export const AXIS_PAIRS: AxisPair[] = [
  // AXIS 1 — Risk
  {
    id: "spy_tlt",
    label: "SPY / TLT",
    positiveNarrative: "stocks ahead of long bonds",
    negativeNarrative: "long bonds ahead of stocks",
    num: ["SPY"], den: ["TLT"], axis: "risk", theme: "risk appetite",
  },
  {
    id: "hyg_lqd",
    label: "HYG / LQD",
    positiveNarrative: "high-yield credit ahead of investment grade",
    negativeNarrative: "investment-grade credit ahead of high yield",
    num: ["HYG"], den: ["LQD"], axis: "risk", theme: "credit spreads",
  },
  // AXIS 2 — Growth/Value
  {
    id: "iwf_iwd",
    label: "IWF / IWD",
    positiveNarrative: "large-company growth ahead of value",
    negativeNarrative: "large-company value ahead of growth",
    num: ["IWF"], den: ["IWD"], axis: "growth", theme: "growth vs value",
  },
  {
    id: "qqq_dia",
    label: "QQQ / DIA",
    positiveNarrative: "the Nasdaq 100 ahead of the Dow",
    negativeNarrative: "the Dow ahead of the Nasdaq 100",
    num: ["QQQ"], den: ["DIA"], axis: "growth", theme: "tech vs industrials",
  },
  // AXIS 3 — Cyclicals/Defensives
  {
    id: "cyc_def_sectors",
    label: "(XLY+XLF+XLI) / (XLP+XLU+XLV)",
    positiveNarrative: "cyclical sectors ahead of defensive ones",
    negativeNarrative: "defensive sectors ahead of cyclical ones",
    num: ["XLY", "XLF", "XLI"], den: ["XLP", "XLU", "XLV"],
    axis: "cyclical", theme: "cyclicals vs defensives",
  },
  {
    id: "cper_gld",
    label: "CPER / GLD",
    positiveNarrative: "copper ahead of gold",
    negativeNarrative: "gold ahead of copper",
    num: ["CPER"], den: ["GLD"], axis: "cyclical", theme: "Dr Copper vs Gold",
  },
  // AXIS 4 — Size
  {
    id: "iwm_spy",
    label: "IWM / SPY",
    positiveNarrative: "small companies ahead of large ones",
    negativeNarrative: "large companies ahead of small ones",
    num: ["IWM"], den: ["SPY"], axis: "size", theme: "small vs large",
  },
];

// ----- Fetcher -----

type DailyRow = { date: string; close: number; t: number };


function etDateString(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const et = new Date(d.toLocaleString("en-US", { timeZone: "America/New_York" }));
  const y = et.getFullYear();
  const m = String(et.getMonth() + 1).padStart(2, "0");
  const dd = String(et.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

// MISSION FIX #13 — dead yahoo fetch helper deleted. Schwab-only data policy;
// all history flows through getPriceHistory below.

/**
 * Fetch 2Y of daily closes for one symbol via Schwab. Returns ALL rows
 * (not merged with cache).
 */
const NO_BARS: FetchedBars = { rows: [], asOfMs: null };
async function fetchSymbol2Y(symbol: string, retry = false): Promise<FetchedBars> {
  // Schwab-only mode — all daily history via Schwab getPriceHistory.
  const schwabSymMap: Record<string, string> = {
    "^VIX": "$VIX.X", "^GSPC": "$SPX.X", "^SPX": "$SPX.X",
    "^VIX9D": "$VIX9D.X", "^VIX3M": "$VIX3M.X",
  };
  const schwabSym = schwabSymMap[symbol] ?? symbol;
  try {
    const { getPriceHistory } = await import("./schwab");
    const resp = await getPriceHistory(schwabSym, "year", 2, "daily", 1, false, { endDateMs: settledEndDateMs(Date.now()), skipCache: retry });
    if (!resp.candles.length) return { ...NO_BARS, reason: resp.reason ?? `no candles (${resp.dataState})` };
    const rows: DailyRow[] = resp.candles
      .filter((c) => c.close != null && isFinite(c.close))
      .map((c) => ({ date: etDateString(Math.floor(c.datetime / 1000)), close: c.close, t: Math.floor(c.datetime / 1000) }));
    // Dedupe by date
    const seen = new Set<string>();
    const dedup: DailyRow[] = [];
    for (const r of rows) {
      if (seen.has(r.date)) continue;
      seen.add(r.date);
      dedup.push(r);
    }
    const noClose = resp.candles.slice(-8).filter((c) => !(c.close != null && isFinite(c.close))).map((c) => etDateString(Math.floor(c.datetime / 1000)));
    return { rows: dedup, asOfMs: resp.asOfMs ?? null, stale: resp.stale === true, reason: resp.reason ?? null, noClose };
  } catch {
    return NO_BARS;
  }
}

/**
 * Refresh the cache for the full universe in parallel batches. Uses the most
 * recent cached date to skip symbols that already have today's data, minimizing
 * Schwab calls. Caller should invoke this before computing regime.
 */
export async function ensureUniverseCached(): Promise<RefreshResult> {
  // Completed sessions only, and current only once a post-close fetch returned the session (dailyBarsSettled.ts).
  return refreshSettledDailyBars(REGIME_UNIVERSE, fetchSymbol2Y, await store(), Date.now());
}

// ----- Settled closes for the market state and the washout read -----

/** SPY's last five completed sessions, for the market state (shared/marketState.ts). One symbol, and the same stored closes and request as the rotation read. */
export async function readSpyWeek(nowMs = Date.now()): Promise<WeekMove> {
  const storage = await store();
  const refresh = await refreshSettledDailyBars(["SPY"], fetchSymbol2Y, storage, nowMs);
  return weekMoveOf(storage.getDailyBars("SPY", 10), refresh.expected, prevTradingDay(refresh.expected));
}

/** The washout read (shared/washout.ts): the 11 sector funds and SPY, from the stored completed-session closes. */
export async function buildWashoutRead(nowMs = Date.now()): Promise<WashoutRead & { asOf: number }> {
  const storage = await store();
  const symbols = ["SPY", ...SECTOR_FUNDS];
  const refresh = await refreshSettledDailyBars(symbols, fetchSymbol2Y, storage, nowMs);
  // Rows older than the last refresh keep their old prices: put on one scale where a split explains the step, and said in Details.
  const scaled = symbols.map((s) => [s, oneSplitScale(storage.getDailyBars(s, 5200))] as const);
  const bars = Object.fromEntries(scaled.map(([s, x]) => [s, x.rows]));
  return { ...readWashout(bars, refresh.expected, prevTradingDay(refresh.expected)), scaled: scaled.flatMap(([s, x]) => x.notes.map((n) => `${s}: ${n}`)), asOf: nowMs };
}

// ----- Ratio + stats -----

/** The window tests already run, by the returns they ran on: every window's screen asks for all of them. */
const _tests = new Map<string, NonNullable<ReturnType<typeof regimeZTest>>>();
function testOnce(id: string, logRet: number[], w: number) {
  const key = `${id}|${logRet.length}|${seedFromString(logRet.map((x) => x.toFixed(12)).join())}`;
  const hit = _tests.get(key);
  if (hit) return hit;
  const t = regimeZTest(logRet, w, { band: PERSIST_BAND, seed: seedFromString(id) });
  if (t) { if (_tests.size >= 84) _tests.delete(_tests.keys().next().value as string); _tests.set(key, t); }
  return t;
}

/** Rate-of-change (%) looking back N trading days: (today - N) / N */
function rollingRoC(series: DailyRow[], window: number): { date: string; val: number }[] {
  const out: { date: string; val: number }[] = [];
  for (let i = window; i < series.length; i++) {
    const cur = series[i].close;
    const prev = series[i - window].close;
    if (prev === 0) continue;
    out.push({ date: series[i].date, val: ((cur - prev) / prev) * 100 });
  }
  return out;
}

function mean(xs: number[]): number {
  if (!xs.length) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(v);
}

/** Simple % return between two prices. */
function pct(now: number, then: number): number {
  if (!then) return 0;
  return ((now - then) / then) * 100;
}

/** Wilder's RSI at the last close (the series the washout read uses, shared/washout.ts, so the two always agree). */
function rsi14(closes: number[], period = 14): number | null {
  return rsiSeries(closes, period)[closes.length - 1] ?? null;
}

/** Simple moving average of the last N closes. */
function sma(closes: number[], period: number): number | null {
  if (closes.length < period) return null;
  let s = 0;
  for (let i = closes.length - period; i < closes.length; i++) s += closes[i];
  return s / period;
}

// ----- Per-axis evaluation -----

export type WindowKey = "w4" | "w13" | "w52";
const WINDOW_DAYS: Record<WindowKey, number> = { w4: 20, w13: 65, w52: 252 };

const WINDOW_WORDS: Record<WindowKey, string> = { w4: "4 weeks", w13: "13 weeks", w52: "52 weeks" };

export type AxisReading = {
  id: string;
  label: string;
  axis: AxisPair["axis"];
  theme: string;
  /** Current rate-of-change in percent for this window */
  roc: number;
  /** HAC z of the window log return (daily-return long-run variance, finite-sample scaled) */
  z: number;
  /** Days the |z| has been > 1.5 in the same direction (persistence) */
  persistenceDays: number;
  /** Stage classification */
  stage: RotationStage;
  /** True if |z| newly crossed the bootstrap 5% critical value within the last 5 trading days */
  fresh: boolean;
  /** True if |z|>=1.5 has held 30+ sessions and that run length has bootstrap p <= 0.05 */
  durable: boolean;
  /** +1 numerator ahead, -1 behind, only when the reading passes the corrected test; else 0 (set by applyRegimeFdr) */
  direction: 1 | -1 | 0;
  /** The last session both sides of the pair hold */
  through: string;
  /** Evidence sentence with specific numbers */
  evidence: string;
  /** Window for this reading */
  window: WindowKey;
  /** Conviction 0-100: heuristic rank from the bootstrap p-values of z and persistence */
  conviction: number;
  /** Null-test detail behind z / fresh / durable (finding 5.4) */
  stats: {
    pZ: number;
    pPersist: number;
    /** Benjamini-Hochberg q-values across every axis pair x window in the snapshot */
    qZ: number;
    qPersist: number;
    /** number of readings in each BH family */
    fdrFamily: number;
    freshCandidate: boolean;
    evidenceHead: string;
    zCrit95: number;
    runCrit95: number;
    persistBand: number;
    blockLength: number;
    nwLag: number;
    independentWindows: number;
    sampleDays: number;
    bootstrapReps: number;
    method: string;
  };
};

function evaluateAxis(
  pair: AxisPair,
  rowsBySymbol: Map<string, DailyRow[]>,
  window: WindowKey,
): AxisReading | null {
  // Every fund of both sides on the sessions they all hold, so a missing bar cannot set two different windows beside each other.
  const { dates, closes } = commonSessions([...pair.num, ...pair.den].map((x) => rowsBySymbol.get(x) ?? []));
  const w = WINDOW_DAYS[window], n = dates.length - 1;
  if (dates.length < 300 || dates.length < w + 60) return null; // need meaningful history
  const num = equalWeightIndex(closes.slice(0, pair.num.length)), den = equalWeightIndex(closes.slice(pair.num.length));
  const ratio = num.map((x, i) => x / den[i]);
  const curRoc = pct(ratio[n], ratio[n - w]);

  // z-score and persistence with a no-regime null (review finding 5.4).
  // Overlapping w-day rocs over ~2 years hold only floor(T/w) independent
  // windows (2 for 52W), so their sample sd is not a valid baseline. The z
  // is the HAC (Newey-West) z of the w-day log return built from DAILY
  // returns, and "fresh" / "durable" are judged against a wild bootstrap
  // of the demeaned daily returns that keeps the volatility path (see
  // server/macroStats.ts).
  const logRet = ratio.slice(1).map((x, i) => Math.log(x / ratio[i]));
  const test = testOnce(`${pair.id}:${window}`, logRet, w);
  if (!test) return null;
  const z = test.z;
  const zSeries = test.zSeries;
  const persistence = test.persistence;

  const sign = z >= 0 ? 1 : -1;

  // Fresh: today's |z| is significant against the bootstrap null (two-sided
  // 5%), and it was not significant at some point in the prior 5 sessions.
  const zCrit = Number.isFinite(test.zCrit95) ? Math.max(FRESH_Z_FLOOR, test.zCrit95) : Infinity;
  // freshCandidate: today beyond the bootstrap line and newly so. The final
  // "fresh" flag also needs the BH q-value across every reading in the
  // snapshot (applyRegimeFdr), so it is set there, not here.
  let freshCandidate = false;
  if (Math.abs(z) >= zCrit) {
    const n = zSeries.length;
    for (let i = Math.max(0, n - 1 - FRESH_LOOKBACK); i < n - 1; i++) {
      const zi = zSeries[i];
      const sameSign = (sign > 0 && zi > 0) || (sign < 0 && zi < 0);
      if (!sameSign || Math.abs(zi) < zCrit) { freshCandidate = true; break; }
    }
  }

  // Durable: the run must be economically long (30+ sessions) AND longer
  // than the bootstrap null produces 95% of the time. On a 52W window a
  // 30-day run is close to automatic under the null, which this rejects.
  // durable likewise needs the BH q-value of pPersist (applyRegimeFdr).

  // Build evidence. Show raw component % returns over the same window.
  const numPct = pct(num[n], num[n - w]);
  const denPct = pct(den[n], den[n - w]);
  const windowLabel = window === "w4" ? "4W" : window === "w13" ? "13W" : "52W";
  const numLabel = pair.num.length === 1 ? pair.num[0] : pair.num.join("+");
  const denLabel = pair.den.length === 1 ? pair.den[0] : pair.den.join("+");
  // q-values are filled in by applyRegimeFdr; the evidence string is rebuilt there.
  const evidence = `${numLabel} ${numPct >= 0 ? "+" : ""}${numPct.toFixed(1)}% vs ${denLabel} ${denPct >= 0 ? "+" : ""}${denPct.toFixed(1)}% over ${windowLabel} (ratio RoC ${curRoc >= 0 ? "+" : ""}${curRoc.toFixed(1)}%`;

  return {
    id: pair.id,
    label: pair.label,
    axis: pair.axis,
    theme: pair.theme,
    roc: curRoc,
    z,
    persistenceDays: persistence,
    stage: rotationStage(persistence),
    fresh: false,
    durable: false,
    direction: 0,
    through: dates[n],
    evidence,
    window,
    conviction: 0,
    stats: {
      pZ: test.pZ,
      pPersist: test.pPersist,
      qZ: NaN,
      qPersist: NaN,
      fdrFamily: 0,
      freshCandidate,
      evidenceHead: evidence,
      zCrit95: test.zCrit95,
      runCrit95: test.runCrit95,
      persistBand: PERSIST_BAND,
      blockLength: test.blockLength,
      nwLag: test.nwLag,
      independentWindows: test.independentWindows,
      sampleDays: test.sampleDays,
      bootstrapReps: test.bootstrapReps,
      method: test.method,
    },
  };
}

// ----- Top-level assembly + narrative -----

export type AxisSummary = {
  axis: AxisPair["axis"];
  label: string;
  /** The direction the axis's passing pairs share; 0 = no clear rotation (shared/rotation.ts axisCall) */
  direction: 1 | -1 | 0;
  /** The pair that direction rests on; null without one. (An average of the pairs' z was shown as one sigma: it is not one.) */
  lead: { id: string; label: string; z: number } | null;
  /** That pair's stage; "not_started" without one */
  stage: RotationStage;
  /** conviction 0-100 */
  conviction: number;
  /** narrative copy */
  narrative: string;
  readings: AxisReading[];
};

export type Theme = {
  /** "fresh" for new z2 breaches in last 5d, "durable" for long-standing trends */
  kind: "fresh" | "durable";
  headline: string;
  body: string;
  evidence: string[];
  axis: AxisPair["axis"];
  conviction: number;
};

// ----- Leaders/Laggards engine -----

export type ConstituentRow = {
  symbol: string;
  /** Window rate of return (%) */
  rocPct: number;
  /** Z-score of this RoC vs trailing 1Y of its own rolling RoC */
  rocZ: number;
  /** RSI(14) on daily closes */
  rsi: number | null;
  /** Current close */
  close: number;
  /** % distance from 20-day SMA */
  pctFrom20DMA: number | null;
  /** % distance from the highest close of the last 252 sessions */
  pctFrom52WHigh: number | null;
  /** Role in cohort */
  role: "leader" | "mid" | "laggard";
  /** Cohort rank (1 = best RoC) */
  rank: number;
  /** Catch-up score 0-100 for laggards (hand-set, not checked against outcomes).
   * Score combines: oversold RSI, below 20DMA, deep drawdown, large RoC gap to leader. */
  catchupScore: number;
  /** The measured inputs behind that score with each one's points (laggards only). */
  catchupInputs?: CatchupInput[];
  /** Whether the laggard meets the catch-up rules (score 55 or more). */
  catchupCandidate: boolean;
  /** Evidence sentence describing why */
  note: string;
};

export type LeadersLaggards = {
  axis: AxisPair["axis"];
  cohortLabel: string;
  cohortDescription: string;
  leaders: ConstituentRow[];  // top 3 by RoC
  laggards: ConstituentRow[]; // bottom 3 by RoC
  all: ConstituentRow[];      // full sorted list (best → worst)
  catchupPicks: ConstituentRow[]; // laggards where catchupScore >= 55
};

function buildConstituents(
  cohort: AxisCohort,
  rowsBySymbol: Map<string, DailyRow[]>,
  window: WindowKey,
): ConstituentRow[] {
  const w = WINDOW_DAYS[window];
  const out: ConstituentRow[] = [];
  for (const sym of cohort.symbols) {
    const rows = rowsBySymbol.get(sym);
    if (!rows || rows.length < w + 30) continue;
    const closes = rows.map((r) => r.close);
    const last = closes[closes.length - 1];
    const then = closes[closes.length - 1 - w];
    if (!then) continue;
    const rocPct = pct(last, then);
    const rocSeries = rollingRoC(rows, w).slice(-252); // last ~1Y of rolling RoC
    const vals = rocSeries.map((r) => r.val);
    const mu = mean(vals);
    const sd = stdev(vals);
    const rocZ = sd > 0 ? (rocPct - mu) / sd : 0;
    const rsi = rsi14(closes);
    const s20 = sma(closes, 20);
    const pctFrom20DMA = s20 ? ((last - s20) / s20) * 100 : null;
    // The highest close of the trailing 252 sessions
    const window252 = closes.slice(Math.max(0, closes.length - 252));
    const hi = window252.reduce((a, b) => (b > a ? b : a), -Infinity);
    const pctFrom52WHigh = hi > 0 ? ((last - hi) / hi) * 100 : null;
    out.push({
      symbol: sym,
      rocPct,
      rocZ,
      rsi,
      close: last,
      pctFrom20DMA,
      pctFrom52WHigh,
      role: "mid",
      rank: 0,
      catchupScore: 0,
      catchupCandidate: false,
      note: "",
    });
  }
  // Rank by RoC desc
  out.sort((a, b) => b.rocPct - a.rocPct);
  const n = out.length;
  for (let i = 0; i < n; i++) {
    const r = out[i];
    r.rank = i + 1;
    if (n >= 6 && i < Math.min(3, Math.ceil(n / 3))) r.role = "leader";
    else if (n >= 6 && i >= n - Math.min(3, Math.ceil(n / 3))) r.role = "laggard";
    else r.role = "mid";
  }

  // Catch-up score for laggards. Composite out of 100.
  const leaderRoC = out.length > 0 ? out[0].rocPct : 0;
  for (const r of out) {
    if (r.role !== "laggard") {
      r.note = constituentNote({ ...r, of: n }, window);
      continue;
    }
    // The four measured inputs and the points each adds are one table (shared/regimeCopy.ts), shown with the total.
    const gap = Math.max(0, leaderRoC - r.rocPct);
    r.catchupInputs = catchupInputs({ rsi: r.rsi, pctFrom20DMA: r.pctFrom20DMA, pctFrom52WHigh: r.pctFrom52WHigh, gapToLeader: gap });
    const score = catchupTotal(r.catchupInputs);
    r.catchupScore = score;
    r.catchupCandidate = score >= CATCHUP_CANDIDATE_MIN;
    r.note = constituentNote({ ...r, of: n, gapToLeader: gap }, window);
  }
  return out;
}

function buildLeadersLaggards(
  rowsBySymbol: Map<string, DailyRow[]>,
  window: WindowKey,
): Record<AxisPair["axis"], LeadersLaggards> {
  const out: any = {};
  for (const cohort of AXIS_COHORTS) {
    const rows = buildConstituents(cohort, rowsBySymbol, window);
    const leaders = rows.filter((r) => r.role === "leader");
    const laggards = rows.filter((r) => r.role === "laggard").sort((a, b) => b.catchupScore - a.catchupScore);
    const catchupPicks = laggards.filter((r) => r.catchupCandidate);
    out[cohort.axis] = {
      axis: cohort.axis,
      cohortLabel: cohort.label,
      cohortDescription: cohortDescription(cohort.description, window),
      leaders,
      laggards,
      all: rows,
      catchupPicks,
    } as LeadersLaggards;
  }
  return out;
}

export type RegimeResponse = {
  capturedAt: number;
  window: WindowKey;
  /** Overall headline summarizing the cross-axis narrative */
  headline: string;
  /** Narrative prose — reads like a research note */
  narrative: string;
  axes: AxisSummary[];
  freshThemes: Theme[];
  durableThemes: Theme[];
  /** Per-axis constituent decomposition with leaders/laggards/catch-up picks */
  leadersLaggards: Record<AxisPair["axis"], LeadersLaggards>;
  /** The last session the pairs' closes reach; null when none was read. */
  through: string | null;
  /** How many readings (pairs x windows) the corrected test covers this time. */
  tests: number;
  warnings: string[];
  // Diagnostics
  universeSize: number;
  missingSymbols: string[];
  /** "ok" when every axis has readings, "partial" when some do, "unavailable" when none do. */
  dataState: "ok" | "partial" | "unavailable";
};

const AXIS_LABELS: Record<AxisPair["axis"], string> = {
  risk: "Risk-on / Risk-off",
  growth: "Growth / Value",
  cyclical: "Cyclicals / Defensives",
  size: "Small / Large",
};

function summarizeAxis(axis: AxisPair["axis"], readings: AxisReading[]): AxisSummary {
  const label = AXIS_LABELS[axis];
  if (!readings.length) return { axis, label, direction: 0, lead: null, stage: "not_started", conviction: 0, narrative: "Not read: no price history.", readings: [] };
  const conviction = Math.round(readings.reduce((a, r) => a + r.conviction, 0) / readings.length);
  const call = axisCall(readings.map((r) => ({ ...r, q: r.stats.qZ }))), lead = call.lead;
  if (!lead) {
    const why = call.split ? "its two pairs pass the corrected test but point opposite ways" : readings.length > 1 ? "neither pair passes the corrected test" : "its pair does not pass the corrected test";
    return { axis, label, direction: 0, lead: null, stage: "not_started", conviction, narrative: `${NO_ROTATION}: ${why}.`, readings };
  }
  // The sentence comes from a pair that points the axis's way; a pair that does not agree is named as such.
  const pair = AXIS_PAIRS.find((p) => p.id === lead.id)!;
  const others = readings.filter((r) => r.id !== lead.id).map((r) => r.direction === call.direction ? `${r.label} agrees.` : `${r.label} does not pass the test${r.z * call.direction < 0 ? " and leans the other way" : ""}.`);
  const word = axisWord(axis, call.direction), stage = STAGE_WORD[lead.stage];
  return {
    axis, label, direction: call.direction, lead: { id: lead.id, label: lead.label, z: lead.z }, stage: lead.stage, conviction,
    narrative: [`${capitalize(word)} rotation, ${stage}: ${call.direction > 0 ? pair.positiveNarrative : pair.negativeNarrative} (${pair.label}).`, ...others].join(" "),
    readings,
  };
}

function buildThemes(readings: AxisReading[]): { fresh: Theme[]; durable: Theme[] } {
  const fresh: Theme[] = [];
  const durable: Theme[] = [];
  for (const r of readings) {
    // z is against the pair's own average pace: with a return the other way the sentence about who is ahead would be false.
    if (!(r.z * r.roc > 0)) continue;
    const pair = AXIS_PAIRS.find((p) => p.id === r.id)!;
    const copy = r.z > 0 ? pair.positiveNarrative : pair.negativeNarrative;
    if (r.fresh) {
      fresh.push({
        kind: "fresh",
        headline: `${pair.label}: ${copy}`,
        body: `Over ${WINDOW_WORDS[r.window]} the pair moved ${Math.abs(r.z).toFixed(1)}σ against its own two-year average, newly past the line chance crosses 5% of the time (${r.stats.zCrit95.toFixed(1)}σ), and it still stands once corrected for ${r.stats.fdrFamily} readings (p ${r.stats.pZ.toFixed(4)}, q ${r.stats.qZ.toFixed(3)}). What happened, not a forecast.`,
        evidence: [r.evidence],
        axis: r.axis,
        conviction: r.conviction,
      });
    }
    if (r.durable) {
      durable.push({
        kind: "durable",
        headline: `${pair.label}: ${copy}`,
        body: `${r.persistenceDays} sessions in a row at ${r.stats.persistBand}σ or more one way over ${WINDOW_WORDS[r.window]}: longer than chance gives, once corrected for ${r.stats.fdrFamily} readings (p ${r.stats.pPersist.toFixed(4)}, q ${r.stats.qPersist.toFixed(3)}). What happened, not a forecast.`,
        evidence: [r.evidence],
        axis: r.axis,
        conviction: r.conviction,
      });
    }
  }
  // Dedup by axis+id but prefer higher conviction if both windows trigger
  const dedupeBy = (arr: Theme[]) => {
    const seen = new Map<string, Theme>();
    for (const t of arr) {
      const key = t.headline;
      const existing = seen.get(key);
      if (!existing || t.conviction > existing.conviction) seen.set(key, t);
    }
    return Array.from(seen.values()).sort((a, b) => b.conviction - a.conviction);
  };
  return { fresh: dedupeBy(fresh), durable: dedupeBy(durable) };
}

export function buildNarrative(axes: AxisSummary[], tests: number): { headline: string; narrative: string } {
  // An axis with no readings has no data: it is not "no rotation". Never describe missing data as sitting at baseline.
  const measured = axes.filter((a) => a.readings.length > 0);
  const headline = rotationHeadline(axes);
  if (!measured.length) return { headline, narrative: "No sector or style price history could be loaded from Schwab, so no rotation read is possible." };
  const missing = axes.filter((a) => a.readings.length === 0).map((a) => a.label);
  const notRead = missing.length ? ` Not read (missing price history): ${missing.join(", ")}.` : "";
  const named = namedAxes(axes);
  if (!named.length) return { headline, narrative: `No axis passes the test once it is corrected for the ${tests} readings looked at. What a card shows below is within what chance gives.${notRead}` };
  const rest = measured.filter((a) => a.direction === 0).map((a) => a.label);
  return { headline, narrative: `${named.map((a) => a.narrative).join(" ")}${rest.length ? ` No clear rotation: ${rest.join(", ")}.` : ""}${notRead}` };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ----- Multiple testing across the snapshot -----

/**
 * Benjamini-Hochberg across ALL readings of a snapshot (every axis pair x
 * window that was read, 21 when none is missing): one family for the z p-values (fresh), one
 * for the persistence p-values (durable). fresh = freshCandidate and
 * qZ <= 0.05; durable = 30+ sessions and qPersist <= 0.05. Conviction (a
 * heuristic rank, not a probability) = 60 (1 - qZ) + 40 (1 - qPersist).
 * Mutates and returns the readings. Exported for tests.
 */
export function applyRegimeFdr(readings: AxisReading[]): AxisReading[] {
  const flags = regimeFdrFlags(
    readings.map((r) => ({ pZ: r.stats.pZ, pPersist: r.stats.pPersist, freshCandidate: r.stats.freshCandidate, persistence: r.persistenceDays })),
    REGIME_ALPHA, DURABLE_MIN_DAYS,
  );
  const qz = flags.map((f) => f.qZ);
  const qp = flags.map((f) => f.qPersist);
  readings.forEach((r, i) => {
    r.stats.qZ = qz[i];
    r.stats.qPersist = qp[i];
    r.stats.fdrFamily = readings.length;
    r.direction = readingDirection({ z: r.z, roc: r.roc, q: qz[i] });
    r.fresh = flags[i].fresh;
    r.durable = flags[i].durable;
    const zPoints = 60 * (1 - (Number.isFinite(qz[i]) ? qz[i] : 1));
    const persistencePoints = r.persistenceDays > 0 ? 40 * (1 - (Number.isFinite(qp[i]) ? qp[i] : 1)) : 0;
    r.conviction = Math.max(0, Math.min(100, Math.round(zPoints + persistencePoints)));
    r.evidence = `${r.stats.evidenceHead}, HAC z ${r.z >= 0 ? "+" : ""}${r.z.toFixed(2)}, bootstrap p ${r.stats.pZ.toFixed(3)} (BH q ${qz[i].toFixed(3)} of ${readings.length})` +
      `${r.persistenceDays > 0 ? `, ${r.persistenceDays}d at |z|>=${r.stats.persistBand} (p ${r.stats.pPersist.toFixed(3)}, q ${qp[i].toFixed(3)})` : ""}` +
      `; ${r.stats.independentWindows} non-overlapping windows in ${r.stats.sampleDays}d)`;
  });
  return readings;
}

// ----- Public entry point -----

/** Each test holds the thread for some tens of milliseconds the first time: other requests go between them. */
const breathe = () => new Promise<void>((done) => setImmediate(done));

/** Every reading, the corrected test over all of them, and the read of the shown window. Pure of the store and the network. */
export async function rotationFrom(rowsBySymbol: Map<string, DailyRow[]>, window: WindowKey) {
  // Every pair over every window (fresh and lasting moves are looked for on all three), corrected as one family.
  const allReadings: AxisReading[] = [];
  for (const w of ["w4", "w13", "w52"] as WindowKey[]) for (const pair of AXIS_PAIRS) {
    const r = evaluateAxis(pair, rowsBySymbol, w);
    if (r) allReadings.push(r);
    await breathe();
  }
  applyRegimeFdr(allReadings);
  const readings = allReadings.filter((r) => r.window === window);
  const axes = (["risk", "growth", "cyclical", "size"] as AxisPair["axis"][]).map((axis) => summarizeAxis(axis, readings.filter((r) => r.axis === axis)));
  const { fresh: freshThemes, durable: durableThemes } = buildThemes(allReadings);
  return {
    ...buildNarrative(axes, allReadings.length), axes, freshThemes, durableThemes, tests: allReadings.length,
    // The newest over every window and pair; a pair that stops earlier carries its own date.
    through: allReadings.reduce<string | null>((m, r) => (m == null || r.through > m ? r.through : m), null),
  };
}

export async function buildRegimeSnapshot(window: WindowKey = "w4"): Promise<RegimeResponse> {
  const storage = await store();
  const warnings: string[] = [];
  const refresh = await ensureUniverseCached().catch((e) => {
    warnings.push(`Universe refresh error: ${e?.message ?? e}`);
    return { fetched: [], cached: [], failed: REGIME_UNIVERSE, behind: [] as string[], expected: settledThrough(Date.now()), why: {} as Record<string, string> };
  });
  const notCurrent = [...refresh.failed, ...refresh.behind];
  if (notCurrent.length) {
    const none = notCurrent.filter((s) => !storage.getLatestBarDate(s));
    const old = notCurrent.filter((s) => { const d = storage.getLatestBarDate(s); return !!d && d < refresh.expected; });
    if (none.length) warnings.push(`Symbols with no data: ${none.join(", ")}`);
    if (old.length) warnings.push(`Not refreshed this read (older stored bars used, expected ${refresh.expected}): ${old.map((s) => `${s} ${storage.getLatestBarDate(s)}${refresh.why[s] ? ` [${refresh.why[s]}]` : ""}`).join(", ")}`);
  }

  // Load all cached data into memory
  const rowsBySymbol = new Map<string, DailyRow[]>();
  for (const sym of REGIME_UNIVERSE) {
    // Only the closes the last refresh rewrote: an older row can hold the price from before a split.
    const rows = refreshedRows(storage.getDailyBars(sym, 520));
    if (rows.length > 0) rowsBySymbol.set(sym, rows);
  }

  const { headline, narrative, axes, freshThemes, durableThemes, tests, through } = await rotationFrom(rowsBySymbol, window);
  const leadersLaggards = buildLeadersLaggards(rowsBySymbol, window);

  return {
    capturedAt: Math.floor(Date.now() / 1000),
    window,
    headline,
    narrative,
    axes,
    freshThemes,
    durableThemes,
    leadersLaggards,
    through,
    tests,
    warnings,
    universeSize: REGIME_UNIVERSE.length,
    missingSymbols: REGIME_UNIVERSE.filter((s) => !rowsBySymbol.has(s)),
    dataState: axes.every((a) => a.readings.length > 0)
      ? "ok"
      : axes.some((a) => a.readings.length > 0) ? "partial" : "unavailable",
  };
}
