/**
 * Volatility-band backtest (review item 8.1).
 *
 * WHAT THIS IS: a 5-year test of VOLATILITY BANDS and MOVING AVERAGES around
 * the SPX close. It contains NO options data. The "levels" it scores are
 * analytic stand-ins named after the dealer levels they imitate:
 *
 *     - zeroGamma     = trailing 20D EMA
 *     - callWall      = close + k1 * ATR20 * (VIX/20)
 *     - putWall       = close - k1 * ATR20 * (VIX/20)
 *     - upsidePivot   = close + σ * sqrt(DTE/252) * k2
 *     - downsidePivot = close - σ * sqrt(DTE/252) * k2, clamped by maxDropPct
 *     - mopexMaxPain  = nearest round-25 strike to close
 *     - dominantMag   = larger of |callWall-S|, |putWall-S| from S
 *     - extremeVac    = 2σ band
 *     - vommaPocket   = 1.5σ band
 *
 *   Its hit rates say how often price reaches an ATR/VIX band or an EMA. They
 *   say nothing about the gamma structure the live terminal trades, and every
 *   API response says so (label, levelSource, dealerLevelsFromChains = false).
 *
 *   For each historical date D and each horizon H:
 *     predict level at D, then walk [D+1, D+H] and check:
 *       touched  = price came within 0.25 x ATR20 of the level (one rule for
 *                  every level and baseline: backtestMath.TOUCH_RULE)
 *       held     = touched AND reversed ≥50% back into range within horizon
 *       absDist  = |closeAtHorizonEnd - predictedLevel| in bps
 *       breach1% = realized went >1% past level
 *
 * PLUGGABLE SOURCE: real dealer levels need historical option chains (open
 * interest and greeks per strike per day), which only paid feeds provide
 * (ORATS, Polygon/Massive flat files, Cboe DataShop). None is connected and
 * none may be bought without the owner's approval. registerHistoricalChainProvider()
 * plugs one in: runBackfill() then scores chain-derived call wall, put wall
 * and max pain (levelsFromChainSnapshot), the label switches to
 * "dealer-level backtest (historical chains: <provider>)", and the
 * volatility-band stand-ins are not mixed in.
 */

import { db } from "./storage";
import { backtestLevels, backtestObservations } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { levelsFromChainSnapshot, type HistoricalChainSnapshot } from "./validationMath";
import {
  scoreLevelObservation, nonOverlappingDates, nonOverlappingStats, TOUCH_RULE, HOLD_NOTE, DEALER_LEVEL_DATA_STATE, randomBaselineAtr,
  type NonOverlapStats,
} from "./backtestMath";

// Stored per row. v2 = one ATR-scaled touch rule for every level kind (round-2
// item 6); v1 rows (per-kind 20-50 bps bands) are reported as legacy until rebuilt.
// v3 = the random baseline draws its size and its side apart (backtestMath.randomBaselineAtr).
const METHODOLOGY = "proxy-vol-regime-v3";
export const VOL_BAND_LABEL = "Volatility-band backtest (ATR/VIX bands and a 20-day EMA, no options data)";

// ─── Pluggable historical chain source ──────────────────────────────────────

/** One end-of-day historical chain: per-strike open interest (contracts) and per-share gamma. */
export type { HistoricalChainSnapshot };

export interface HistoricalChainProvider {
  /** Short name shown in labels, e.g. "orats". */
  id: string;
  /** End-of-day chain for `symbol` on `date` (YYYY-MM-DD), or null when the vendor has none. */
  getChain(symbol: string, date: string): Promise<HistoricalChainSnapshot | null>;
}

let _chainProvider: HistoricalChainProvider | null = null;

/** Plug in a historical chain vendor. Pass null to go back to the volatility-band stand-ins. */
export function registerHistoricalChainProvider(p: HistoricalChainProvider | null): void {
  _chainProvider = p;
}

export function currentLevelSource(): { levelSource: "volatility_band_proxy" | "historical_chain"; label: string; dealerLevelsFromChains: boolean; provider: string | null } {
  return _chainProvider
    ? { levelSource: "historical_chain", label: `Dealer-level backtest (historical chains: ${_chainProvider.id})`, dealerLevelsFromChains: true, provider: _chainProvider.id }
    : { levelSource: "volatility_band_proxy", label: VOL_BAND_LABEL, dealerLevelsFromChains: false, provider: null };
}

export type BacktestHorizon = "daily" | "weekly" | "monthly" | "quarterly";
export type LevelKind =
  | "callWall"
  | "putWall"
  | "zeroGamma"
  | "dominantMag"
  | "upsidePivot"
  | "downsidePivot"
  | "mopexMaxPain"
  | "extremeVac"
  | "vommaPocket"
  // MISSION FIX #8 — baseline reality checks: pseudo-levels every real level
  // must beat. baselineSpot = today's close projected forward (persistence);
  // baselineRandom = close +/- a random 0.5-1.5 ATR offset (deterministic
  // seed per date so reruns are reproducible).
  | "baselineSpot"
  | "baselineRandom";

const HORIZON_DAYS: Record<BacktestHorizon, number> = {
  daily: 1,
  weekly: 5,
  monthly: 21,
  quarterly: 63,
};

const MAX_DROP_PCT: Record<BacktestHorizon, number> = {
  daily: 0.03,
  weekly: 0.05,
  monthly: 0.07,
  quarterly: 0.12,
};

// Deterministic per-date pseudo-random in [0,1) — keeps baselineRandom stable
// across reruns so the comparison table doesn't wobble.
function seededRand(date: string): number {
  let hsh = 2166136261;
  for (let i = 0; i < date.length; i++) { hsh ^= date.charCodeAt(i); hsh = Math.imul(hsh, 16777619); }
  return ((hsh >>> 0) % 100000) / 100000;
}

interface Bar { date: string; t: number; o: number; h: number; l: number; c: number; }

function toYmd(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  // Use UTC for Yahoo timestamps (they're already normalized to trade-date UTC)
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// TODO: Schwab-only mode — Yahoo source removed, using Schwab getPriceHistory.
async function fetchDailyBars(symbol: string, years: number): Promise<Bar[]> {
  try {
    const { getPriceHistory } = await import("./schwab");
    // Schwab cash indexes use "$" prefix WITHOUT ".X" suffix.
    const schwabSymMap: Record<string, string> = {
      "^GSPC": "$SPX", "^SPX": "$SPX", "^VIX": "$VIX",
      "SPY": "SPY", "QQQ": "QQQ",
    };
    const schwabSym = schwabSymMap[symbol] ?? symbol;
    const period = Math.min(years, 10);
    // The self-throttle starves one-shot calls when background pollers have
    // the per-minute budget saturated (returns empty, not an error). A rebuild
    // is a patient admin task — retry with breathing room instead of dying.
    let resp = await getPriceHistory(schwabSym, "year", period, "daily", 1);
    for (let attempt = 0; attempt < 4 && resp.candles.length === 0; attempt++) {
      await new Promise((r) => setTimeout(r, 15_000));
      resp = await getPriceHistory(schwabSym, "year", period, "daily", 1);
    }
    return resp.candles
      .filter((c) => c.open != null && c.close != null && c.open > 0 && c.close > 0)
      .map((c) => ({
        date: toYmd(Math.floor(c.datetime / 1000)),
        t: Math.floor(c.datetime / 1000),
        o: c.open, h: c.high, l: c.low, c: c.close,
      }));
  } catch {
    return [];
  }
}

// ---- indicator helpers ----

function rollingAtr(bars: Bar[], period: number): number[] {
  // True Range
  const tr: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    if (i === 0) { tr.push(bars[i].h - bars[i].l); continue; }
    const prev = bars[i - 1].c;
    tr.push(Math.max(
      bars[i].h - bars[i].l,
      Math.abs(bars[i].h - prev),
      Math.abs(bars[i].l - prev)
    ));
  }
  // SMA of TR (classic Wilder is EMA, SMA is close enough for proxy + simpler)
  const out: number[] = new Array(bars.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += tr[i];
    if (i >= period) sum -= tr[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function rollingEma(series: number[], period: number): number[] {
  const alpha = 2 / (period + 1);
  const out: number[] = new Array(series.length).fill(NaN);
  let ema = NaN;
  for (let i = 0; i < series.length; i++) {
    if (isNaN(ema)) {
      if (i >= period - 1) {
        let sum = 0;
        for (let j = i - period + 1; j <= i; j++) sum += series[j];
        ema = sum / period;
        out[i] = ema;
      }
    } else {
      ema = series[i] * alpha + ema * (1 - alpha);
      out[i] = ema;
    }
  }
  return out;
}

function realizedVol(bars: Bar[], period: number): number[] {
  // Annualized σ of log returns over trailing `period` bars
  const logs: number[] = new Array(bars.length).fill(NaN);
  for (let i = 1; i < bars.length; i++) logs[i] = Math.log(bars[i].c / bars[i - 1].c);
  const out: number[] = new Array(bars.length).fill(NaN);
  for (let i = period; i < bars.length; i++) {
    const slice = logs.slice(i - period + 1, i + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / (slice.length - 1);
    out[i] = Math.sqrt(variance * 252);
  }
  return out;
}

// ---- level proxies for a given date D ----

interface DateLevels {
  close: number;
  callWall: number;
  putWall: number;
  zeroGamma: number;
  dominantMag: number;
  upsidePivot: Record<BacktestHorizon, number>;
  downsidePivot: Record<BacktestHorizon, number>;
  mopexMaxPain: number;
  extremeVac: { up: number; dn: number };
  vommaPocket: { up: number; dn: number };
}

function computeLevels(
  idx: number,
  bars: Bar[],
  atr20: number[],
  ema20: number[],
  vix: number,      // vix close at date
  rv20: number[],   // realized vol array
): DateLevels | null {
  const c = bars[idx].c;
  const a = atr20[idx];
  const e = ema20[idx];
  const rv = rv20[idx];
  if (!isFinite(a) || !isFinite(e) || !isFinite(rv) || !isFinite(vix)) return null;

  const volMult = vix / 20;                  // vol regime multiplier
  const sigmaDaily = rv / Math.sqrt(252);    // daily σ as fraction
  const k1 = 1.5;                            // walls: 1.5 ATR at VIX=20
  const k2 = 1.15;                           // pivots: ~1.15 σ band (matches spec scenarios)

  const callWall = c + k1 * a * volMult;
  const putWall  = c - k1 * a * volMult;
  const domUp = callWall - c, domDn = c - putWall;
  const dominantMag = domUp >= domDn ? callWall : putWall;

  const upsidePivot: Record<BacktestHorizon, number> = {} as any;
  const downsidePivot: Record<BacktestHorizon, number> = {} as any;
  (Object.keys(HORIZON_DAYS) as BacktestHorizon[]).forEach(h => {
    const dte = HORIZON_DAYS[h];
    const band = c * sigmaDaily * Math.sqrt(dte) * k2;
    upsidePivot[h] = c + band;
    const unclamped = c - band;
    const floor = c * (1 - MAX_DROP_PCT[h]);
    downsidePivot[h] = Math.max(unclamped, floor);
  });

  // Max-pain proxy: nearest 25-point cluster (SPX) or 5-point (lower priced)
  const step = c >= 1000 ? 25 : 5;
  const mopexMaxPain = Math.round(c / step) * step;

  const extremeVac = {
    up: c + 2 * c * sigmaDaily * Math.sqrt(HORIZON_DAYS.weekly),
    dn: c - 2 * c * sigmaDaily * Math.sqrt(HORIZON_DAYS.weekly),
  };
  const vommaPocket = {
    up: c + 1.5 * c * sigmaDaily * Math.sqrt(HORIZON_DAYS.weekly),
    dn: c - 1.5 * c * sigmaDaily * Math.sqrt(HORIZON_DAYS.weekly),
  };

  return { close: c, callWall, putWall, zeroGamma: e, dominantMag,
           upsidePivot, downsidePivot, mopexMaxPain, extremeVac, vommaPocket };
}

// ---- forward-walk scoring ----

interface Observation {
  date: string;
  horizon: BacktestHorizon;
  levelKind: LevelKind;
  predictedPrice: number;
  realizedClose: number;
  realizedHigh: number;
  realizedLow: number;
  touched: number;
  held: number;
  absDistBps: number;
  breachBeyondPct: number;
}

function scoreLevel(
  date: string,
  horizon: BacktestHorizon,
  kind: LevelKind,
  predicted: number,
  startClose: number,
  forwardBars: Bar[],
  atr: number,
): Observation | null {
  // One touch rule for every kind (backtestMath.scoreLevelObservation).
  return scoreLevelObservation(date, horizon, kind, predicted, startClose, forwardBars, atr) as Observation | null;
}

// ---- aggregation ----

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ---- main entrypoint ----

let runningBackfill = false;

export async function runBackfill(yearsLookback = 5): Promise<{
  status: string;
  datesProcessed: number;
  observations: number;
  aggregates: number;
}> {
  if (runningBackfill) return { status: "already-running", datesProcessed: 0, observations: 0, aggregates: 0 };
  runningBackfill = true;
  try {
    // 1. Fetch price history — SPX (^GSPC) for levels, ^VIX for vol regime
    const [spx, vix] = await Promise.all([
      fetchDailyBars("^GSPC", yearsLookback),
      fetchDailyBars("^VIX",  yearsLookback),
    ]);
    if (spx.length < 100) throw new Error(`SPX history too short: ${spx.length} bars`);

    // Align VIX to SPX by date
    const vixByDate = new Map(vix.map(b => [b.date, b.c]));

    // 2. Precompute indicators
    const atr20  = rollingAtr(spx, 20);
    const closes = spx.map(b => b.c);
    const ema20  = rollingEma(closes, 20);
    const rv20   = realizedVol(spx, 20);

    // 3. Walk each date, compute levels (volatility-band stand-ins, or the
    //    plugged-in historical chain), score forward
    const chainProvider = _chainProvider;
    const methodology = chainProvider ? `historical-chain:${chainProvider.id}:v3` : METHODOLOGY;
    const observations: Observation[] = [];
    const maxHorizon = HORIZON_DAYS.quarterly;

    for (let i = 30; i < spx.length - maxHorizon; i++) {
      const date = spx[i].date;
      const vixClose = vixByDate.get(date);
      if (vixClose == null) continue;

      if (chainProvider) {
        // Historical-chain path: only levels that the chain defines are scored.
        let snap: HistoricalChainSnapshot | null = null;
        try { snap = await chainProvider.getChain("SPX", date); } catch { snap = null; }
        if (!snap) continue;
        const cl = levelsFromChainSnapshot(snap);
        (Object.keys(HORIZON_DAYS) as BacktestHorizon[]).forEach(h => {
          const fwd = spx.slice(i + 1, i + 1 + HORIZON_DAYS[h]);
          if (fwd.length === 0) return;
          const pushObs = (kind: LevelKind, pred: number | null) => {
            if (pred == null || !isFinite(pred)) return;
            const o = scoreLevel(date, h, kind, pred, spx[i].c, fwd, atr20[i] ?? 0);
            if (o) observations.push(o);
          };
          pushObs("callWall", cl.callWall);
          pushObs("putWall", cl.putWall);
          pushObs("mopexMaxPain", cl.maxPain);
          const r = seededRand(date + h);
          const off = randomBaselineAtr(r, seededRand(`${h}|side|${date}`)) * atr20[i];
          pushObs("baselineSpot", spx[i].c);
          pushObs("baselineRandom", spx[i].c + off);
        });
        continue;
      }

      const lv = computeLevels(i, spx, atr20, ema20, vixClose, rv20);
      if (!lv) continue;

      // For each horizon, score every level
      (Object.keys(HORIZON_DAYS) as BacktestHorizon[]).forEach(h => {
        const fwd = spx.slice(i + 1, i + 1 + HORIZON_DAYS[h]);
        if (fwd.length === 0) return;

        const pushObs = (kind: LevelKind, pred: number) => {
          const o = scoreLevel(date, h, kind, pred, lv.close, fwd, atr20[i] ?? 0);
          if (o) observations.push(o);
        };

        pushObs("callWall",      lv.callWall);
        pushObs("putWall",       lv.putWall);
        pushObs("zeroGamma",     lv.zeroGamma);
        pushObs("dominantMag",   lv.dominantMag);
        pushObs("upsidePivot",   lv.upsidePivot[h]);
        pushObs("downsidePivot", lv.downsidePivot[h]);
        pushObs("mopexMaxPain",  lv.mopexMaxPain);
        // extremeVac / vommaPocket: score the nearer side to spot
        pushObs("extremeVac",    lv.extremeVac.dn);  // downside vacuum tested more
        pushObs("vommaPocket",   lv.vommaPocket.dn);
        // MISSION FIX #8 — baselines scored through the IDENTICAL pipeline.
        // If a real level's touch/hold rates don't beat these, it carries no
        // information — it's just "price is near price".
        const r = seededRand(date + h);
        const off = randomBaselineAtr(r, seededRand(`${h}|side|${date}`)) * atr20[i];
        pushObs("baselineSpot",   lv.close);
        pushObs("baselineRandom", lv.close + off);
      });
    }

    // 4. Wipe + insert observations
    db.delete(backtestObservations).run();
    // SQLite has a parameter limit (~32k). Chunk inserts.
    const CHUNK = 500;
    for (let i = 0; i < observations.length; i += CHUNK) {
      db.insert(backtestObservations).values(observations.slice(i, i + CHUNK)).run();
    }

    // 5. Aggregate → backtest_levels
    db.delete(backtestLevels).run();
    const now = Math.floor(Date.now() / 1000);
    const agg = new Map<string, Observation[]>();
    for (const o of observations) {
      const k = `${o.horizon}|${o.levelKind}`;
      if (!agg.has(k)) agg.set(k, []);
      agg.get(k)!.push(o);
    }
    let aggCount = 0;
    for (const [k, arr] of agg) {
      const [horizon, levelKind] = k.split("|") as [BacktestHorizon, LevelKind];
      const n = arr.length;
      const touchRate = arr.reduce((a, b) => a + b.touched, 0) / n;
      const holdRate  = arr.reduce((a, b) => a + b.held, 0) / n;
      const avgAbsDist = arr.reduce((a, b) => a + b.absDistBps, 0) / n;
      const medAbsDist = median(arr.map(a => a.absDistBps));
      const breachPct  = arr.reduce((a, b) => a + b.breachBeyondPct, 0) / n;
      db.insert(backtestLevels).values({
        horizon, levelKind, sampleSize: n,
        touchRate, holdRate,
        avgAbsDistBps: avgAbsDist,
        medianAbsDistBps: medAbsDist,
        breachBeyondPct: breachPct,
        computedAt: now,
        methodology,
      }).run();
      aggCount++;
    }

    return {
      status: "ok",
      datesProcessed: spx.length - 30 - maxHorizon,
      observations: observations.length,
      aggregates: aggCount,
    };
  } finally {
    runningBackfill = false;
  }
}

export interface BacktestSummary {
  methodology: string;
  /** What the numbers measure, for every screen that shows them. */
  label: string;
  levelSource: "volatility_band_proxy" | "historical_chain";
  /** False: the levels are ATR/VIX bands and an EMA, not dealer levels from option chains. */
  dealerLevelsFromChains: boolean;
  /** Round-2 item 9: "proxy_no_options_data" until a historical chain provider is plugged in. */
  dataState: "proxy_no_options_data" | "historical_chains";
  dealerLevelsTested: boolean;
  blockedOn: string | null;
  /** The touch rule the stored rows were scored with. */
  touchRule: string;
  /** True when the stored rows predate the uniform touch rule (rebuild to apply it). */
  legacyTolerance: boolean;
  computedAt: number | null;
  byLevel: Record<string, {
    /** Non-overlapping forecast windows (every Nth date, N = horizon days): the honest sample. */
    nonOverlapping?: NonOverlapStats;
    horizon: BacktestHorizon;
    levelKind: LevelKind;
    sampleSize: number;
    touchRate: number;
    holdRate: number;
    avgAbsDistBps: number;
    medianAbsDistBps: number;
    breachBeyondPct: number;
  }>;
}

export function getBacktestSummary(): BacktestSummary {
  const rows = db.select().from(backtestLevels).all();
  const byLevel: BacktestSummary["byLevel"] = {};
  let maxComputed = 0;
  let storedMethodology: string | null = null;
  for (const r of rows) {
    if (r.methodology) storedMethodology = String(r.methodology);
    const key = `${r.horizon}|${r.levelKind}`;
    byLevel[key] = {
      horizon: r.horizon as BacktestHorizon,
      levelKind: r.levelKind as LevelKind,
      sampleSize: r.sampleSize,
      touchRate: r.touchRate,
      holdRate: r.holdRate,
      avgAbsDistBps: r.avgAbsDistBps,
      medianAbsDistBps: r.medianAbsDistBps,
      breachBeyondPct: r.breachBeyondPct,
    };
    if (r.computedAt > maxComputed) maxComputed = r.computedAt;
  }
  const fromChains = storedMethodology != null && storedMethodology.startsWith("historical-chain:");
  const legacyTolerance = storedMethodology != null && !/v[23]$/.test(storedMethodology);
  // Non-overlapping counts per row, from the stored observations (cached with the walk-forward summary).
  const no = nonOverlapByKey();
  for (const k of Object.keys(byLevel)) byLevel[k].nonOverlapping = no.get(k);
  return {
    methodology: storedMethodology ?? METHODOLOGY,
    label: fromChains ? `Dealer-level backtest (${storedMethodology})` : VOL_BAND_LABEL,
    levelSource: fromChains ? "historical_chain" : "volatility_band_proxy",
    dealerLevelsFromChains: fromChains,
    dataState: fromChains ? "historical_chains" : DEALER_LEVEL_DATA_STATE.dataState,
    dealerLevelsTested: fromChains,
    blockedOn: fromChains ? null : DEALER_LEVEL_DATA_STATE.blockedOn,
    touchRule: legacyTolerance ? "legacy per-kind bands (20-50 bps); rebuild to apply the uniform ATR rule" : TOUCH_RULE,
    legacyTolerance,
    computedAt: maxComputed || null,
    byLevel,
  };
}

let _noCache: { at: number; byKey: Map<string, NonOverlapStats> } | null = null;
function nonOverlapByKey(): Map<string, NonOverlapStats> {
  const now = Date.now();
  if (_noCache && now - _noCache.at < 10 * 60_000) return _noCache.byKey;
  const byKey = new Map<string, NonOverlapStats>();
  try {
    const obs = db.select().from(backtestObservations).all() as Array<{ date: string; horizon: string; levelKind: string; touched: number; held: number; absDistBps: number }>;
    for (const h of Object.keys(HORIZON_DAYS) as BacktestHorizon[]) {
      const hObs = obs.filter((o) => o.horizon === h);
      if (hObs.length === 0) continue;
      const kept = nonOverlappingDates(hObs.map((o) => o.date), HORIZON_DAYS[h]);
      for (const k of Array.from(new Set(hObs.map((o) => o.levelKind)))) {
        byKey.set(`${h}|${k}`, nonOverlappingStats(hObs.filter((o) => o.levelKind === k), kept));
      }
    }
  } catch { /* table missing: no non-overlap stats */ }
  _noCache = { at: now, byKey };
  return byKey;
}

// ─── MISSION FIX #4 — walk-forward (non-overlapping) summary ─────────────────
//
// The pooled numbers above score EVERY trading day with multi-day forward
// windows, so consecutive observations share most of their bars. One trending
// month becomes ~21 highly-correlated "samples" — effective sample size is far
// smaller than reported, and touch rates are flattered by autocorrelation.
//
// This summary re-aggregates the SAME observations but strides the calendar:
// for each horizon it keeps every Nth distinct date (N = horizon days), so no
// two kept observations share forward bars. Sample sizes drop hard — that's
// the honest number.

export interface WalkForwardRow {
  horizon: BacktestHorizon;
  levelKind: LevelKind;
  pooledN: number;
  pooledTouchRate: number;
  wfN: number;
  wfTouchRate: number | null;
  wfTouchWilsonLo: number | null;
  wfTouchWilsonHi: number | null;
  wfHoldRate: number | null;
  wfMedianAbsDistBps: number | null;
  wfTouches: number;
  /** Of the windows that touched the level, the share that turned back, with its 95% range. */
  wfHoldOfTouched: number | null;
  wfHoldOfTouchedLo: number | null;
  wfHoldOfTouchedHi: number | null;
}

export interface WalkForwardSummary {
  computedAt: number;
  methodology: string;
  label: string;
  dealerLevelsFromChains: boolean;
  dataState: BacktestSummary["dataState"];
  dealerLevelsTested: boolean;
  blockedOn: string | null;
  touchRule: string;
  rows: WalkForwardRow[];
  note: string;
}

let _wfCache: { at: number; data: WalkForwardSummary } | null = null;

export function getWalkForwardSummary(force = false): WalkForwardSummary {
  const now = Date.now();
  if (!force && _wfCache && now - _wfCache.at < 10 * 60_000) return _wfCache.data;

  const obs = db.select().from(backtestObservations).all() as Array<{
    date: string; horizon: string; levelKind: string;
    touched: number; held: number; absDistBps: number;
  }>;

  const rows: WalkForwardRow[] = [];
  const horizons: BacktestHorizon[] = ["daily", "weekly", "monthly", "quarterly"];

  for (const h of horizons) {
    const stride = HORIZON_DAYS[h];
    const hObs = obs.filter((o) => o.horizon === h);
    if (hObs.length === 0) continue;

    // Distinct sorted dates for this horizon; keep every `stride`-th date.
    const kept = nonOverlappingDates(hObs.map((o) => o.date), stride);

    const kinds = Array.from(new Set(hObs.map((o) => o.levelKind)));
    for (const k of kinds) {
      const pooled = hObs.filter((o) => o.levelKind === k);
      const st = nonOverlappingStats(pooled, kept);
      const pooledTouch = pooled.reduce((s, o) => s + o.touched, 0) / pooled.length;
      const r3 = (x: number | null) => (x == null ? null : Number(x.toFixed(3)));
      rows.push({
        horizon: h,
        levelKind: k as LevelKind,
        pooledN: pooled.length,
        pooledTouchRate: Number(pooledTouch.toFixed(3)),
        wfN: st.n,
        wfTouchRate: r3(st.touchRate),
        wfTouchWilsonLo: r3(st.touchWilsonLo),
        wfTouchWilsonHi: r3(st.touchWilsonHi),
        wfHoldRate: r3(st.holdRate),
        wfMedianAbsDistBps: st.medianAbsDistBps == null ? null : Number(st.medianAbsDistBps.toFixed(1)),
        wfTouches: st.touches,
        wfHoldOfTouched: r3(st.holdOfTouched), wfHoldOfTouchedLo: r3(st.holdOfTouchedLo), wfHoldOfTouchedHi: r3(st.holdOfTouchedHi),
      });
    }
  }

  const src = getBacktestSummary();
  const data: WalkForwardSummary = {
    computedAt: now,
    label: src.label,
    dealerLevelsFromChains: src.dealerLevelsFromChains,
    dataState: src.dataState,
    dealerLevelsTested: src.dealerLevelsTested,
    blockedOn: src.blockedOn,
    touchRule: src.touchRule,
    methodology: "stride-sampled walk-forward: every Nth distinct date per horizon (N = horizon days) so forward windows never overlap. Pooled numbers shown for contrast are autocorrelated and overstate effective sample size — treat them as deprecated.",
    rows,
    note: "How often a level is touched mostly says how near it was to the price, so a higher touch share is no evidence for a level. Compare the hold share of the windows that touched with the two baseline rows at the same horizon: a level adds something only when its range sits above both. " + `${HOLD_NOTE}. ` +
      (src.methodology.endsWith("v2") ? "These rows were stored before the random baseline was corrected (its lower levels were always the nearer ones): run the backtest rebuild before comparing with it. " : "") +
      (src.dealerLevelsTested ? "" : "These are volatility bands and an EMA, not dealer levels: no options data is tested (blocked on historical option chains)."),
  };
  _wfCache = { at: now, data };
  return data;
}
