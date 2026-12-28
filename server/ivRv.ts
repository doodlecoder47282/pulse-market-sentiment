// IV vs RV (Implied Vol vs Realized Vol) Engine
// For any symbol with daily_bars history + an option chain on Schwab:
//   - Computes trailing realized vol (close-to-close) at 5/10/20/30/60d windows
//   - Pulls ATM IV at 30/60/90d tenors from the option chain
//   - Computes IV/RV ratios (descriptive only)
//   - Forecasts realized vol over the IV30 tenor with HAR-RV (Corsi 2009,
//     server/harRv.ts) and grades IV30 - forecast as a z-score against its
//     own history (the verdict). Fixed IV/RV cut-offs are no longer used:
//     IV sits above realized on average (variance risk premium), so a fixed
//     ratio mostly measures that premium, not richness.
//   - Persists daily snapshot to iv_rv_daily for percentile rank context
//
// The verdict is a relative-value read, not a tested trading edge.

import { sqlite } from "./storage";
import { isTradingDay } from "./exchangeCalendar";
import { getOptionChain } from "./schwab";
import { atmIv as atmIvAt, CONE_LOOKBACK, realizedVol, rvCone, type RvCone } from "../shared/vol";
import { harVolForecast, spreadVerdict, spreadZScore, SPREAD_MIN_HISTORY, SPREAD_Z_CUT, type SpreadZ } from "./harRv";

// ----- helpers -----
function nyDate(epochMs: number): string {
  return new Date(epochMs).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

function loadCloses(symbol: string, lookbackDays: number): number[] {
  const sym = symbol.toUpperCase();
  const rows = sqlite.prepare(
    `SELECT date, close FROM daily_bars WHERE symbol = ? ORDER BY date DESC LIMIT ?`
  ).all(sym, lookbackDays + 1) as { date: string; close: number }[];
  // newest first → reverse so closes ascend chronologically
  return rows.reverse().map(r => r.close);
}

/** Closes with their dates, oldest first (for no-look-ahead history). */
function loadDatedCloses(symbol: string, lookbackDays: number): { date: string; close: number }[] {
  const rows = sqlite.prepare(
    `SELECT date, close FROM daily_bars WHERE symbol = ? ORDER BY date DESC LIMIT ?`
  ).all(symbol.toUpperCase(), lookbackDays + 1) as { date: string; close: number }[];
  return rows.reverse().filter((r) => Number.isFinite(r.close) && r.close > 0);
}

/** Past IV30 snapshots (before `beforeDate`), oldest first. */
function loadIv30History(symbol: string, beforeDate: string, limit = 252): { date: string; iv30: number }[] {
  try {
    const rows = sqlite.prepare(
      `SELECT date, iv_30 AS iv30 FROM iv_rv_daily WHERE symbol = ? AND iv_30 IS NOT NULL AND date < ? ORDER BY date DESC LIMIT ?`
    ).all(symbol.toUpperCase(), beforeDate, limit) as { date: string; iv30: number }[];
    // Rows written on a weekend or holiday (before 2026-11-16 every GET wrote one) repeat the prior session
    // and are not observations.
    return rows.reverse().filter((r) => Number.isFinite(r.iv30) && r.iv30 > 0 && tradingDate(r.date));
  } catch {
    return [];
  }
}

/** HAR horizon matching a 30-calendar-day IV: ~21 trading sessions. */
const HAR_HORIZON = 21;
const HAR_LOOKBACK = 1300; // ~5 years of daily closes

export interface RealizedVolBreakdown {
  rv5: number | null;
  rv10: number | null;
  rv20: number | null;
  rv30: number | null;
  rv60: number | null;
}

export function computeRealizedVol(symbol: string): RealizedVolBreakdown {
  const closes = loadCloses(symbol, 60);
  const rv = (w: number) => realizedVol(closes, w);
  return { rv5: rv(5), rv10: rv(10), rv20: rv(20), rv30: rv(30), rv60: rv(60) };
}

// ----- ATM IV pull from chain -----
// Schwab chain has volatility per option contract. Pull mid-IV at strikes nearest spot
// across the 30/60/90 DTE expirations.

interface AtmIvResult {
  iv30: number | null;
  iv60: number | null;
  iv90: number | null;
  spotUsed: number | null;
  /** The expiry each figure was read from, and why a missing one is missing. */
  tenors: Array<{ target: 30 | 60 | 90; days: number | null; expiry: string | null; why: string | null }>;
}

/**
 * getOptionChain with an expiration window [fromDte, dte]. r2-a adds the
 * optional third argument ({ fromDte }) so only the needed expiries are
 * requested; typed through this view so the call compiles before and after
 * that merge (without it the extra argument is ignored and the window starts
 * at today, which is still correct, only a larger response).
 */
type ChainWindowFetch = (symbol: string, dte?: number, opts?: { fromDte?: number }) => ReturnType<typeof getOptionChain>;
const getChainWindow = getOptionChain as unknown as ChainWindowFetch;

/** Tenor windows (calendar DTE) requested for the 30/60/90-day ATM IV. */
const TENOR_WINDOWS: Array<{ target: 30 | 60 | 90; from: number; to: number }> = [
  { target: 30, from: 25, to: 35 },
  { target: 60, from: 55, to: 65 },
  { target: 90, from: 85, to: 95 },
];

async function atmIvByTenor(symbol: string): Promise<AtmIvResult> {
  const result: AtmIvResult = { iv30: null, iv60: null, iv90: null, spotUsed: null, tenors: [] };
  for (const w of TENOR_WINDOWS) {
    const row: AtmIvResult["tenors"][number] = { target: w.target, days: null, expiry: null, why: "the option chain did not come back from Schwab" };
    result.tenors.push(row);
    try {
      const chain = await getChainWindow(symbol, w.to, { fromDte: w.from });
      if (!chain || "error" in chain) continue;
      const spot = (chain as any).underlyingPrice as number | undefined;
      if (!Number.isFinite(spot as number)) continue;
      if (result.spotUsed == null) result.spotUsed = spot as number;

      const callMap = (chain as any).callExpDateMap as Record<string, Record<string, any[]>>;
      const putMap = (chain as any).putExpDateMap as Record<string, Record<string, any[]>>;
      if (!callMap || !putMap) continue;

      // Schwab key is `YYYY-MM-DD:DTE`; keep only expiries inside the window
      // (before the r2-a merge the response also holds shorter expiries).
      let best: { key: string; dte: number } | null = null;
      for (const k of Object.keys(callMap)) {
        const dte = parseInt(k.split(":")[1] ?? "", 10);
        if (!Number.isFinite(dte) || dte < w.from || dte > w.to) continue;
        if (!best || Math.abs(dte - w.target) < Math.abs(best.dte - w.target)) best = { key: k, dte };
      }
      if (!best) { row.why = `no expiry is listed between ${w.from} and ${w.to} days`; continue; }
      row.days = best.dte; row.expiry = best.key.split(":")[0];

      // ATM: the call and the put at the listed strike nearest the price (shared/vol.ts). Schwab quotes IV in percent.
      const side = (m: Record<string, any[]>) => Object.entries(m ?? {}).map(([k, v]) => ({ strike: parseFloat(k), iv: Number((v ?? [])[0]?.volatility) / 100 }));
      const iv = atmIvAt(side(callMap[best.key]), side(putMap[best.key]), spot as number);
      if (iv == null) { row.why = "the strike at the price has no quoted call and put volatility"; continue; }
      row.why = null;
      result[`iv${w.target}` as "iv30" | "iv60" | "iv90"] = iv;
    } catch {
      // this tenor unavailable (null), the others still try
    }
  }
  return result;
}

// ----- Combined snapshot + persistence -----
export interface IvRvSnapshot {
  symbol: string;
  asOf: string;
  rv: RealizedVolBreakdown;
  iv: { iv30: number | null; iv60: number | null; iv90: number | null };
  ratio: { iv30_rv20: number | null; iv30_rv30: number | null; iv60_rv60: number | null };
  verdict: "rich" | "fair" | "cheap" | "insufficient";
  /** What the verdict is based on. */
  verdictBasis?: "har-spread-zscore";
  /** HAR-RV forecast of annualized realized vol over the next 21 sessions. */
  forecast?: { harVol21d: number | null; r2: number | null; returnsUsed: number; method: string };
  /** IV30 - HAR forecast (decimal vol) and its z-score vs its own history. */
  spread?: SpreadZ & { minHistory: number; zCut: number };
  notes: string;
  rvCones: RvCone[];
  /** The expiry behind each implied figure, and why a missing one is missing. */
  tenors: AtmIvResult["tenors"];
  spot: number | null;
  source: "schwab" | "no-data";
}

function ratio(iv: number | null, rv: number | null): number | null {
  if (iv == null || rv == null || rv <= 0) return null;
  return iv / rv;
}

function tradingDate(date: string): boolean {
  try { return isTradingDay(date); } catch { return false; }
}

/**
 * One row per symbol per TRADING day. A weekend or holiday request writes nothing (it would store the prior
 * session's numbers again under a date with no session, and every such row entered the percentile cones and
 * the spread history). A later read the same day updates the row, but a value that is missing now never
 * erases one already stored (a failed chain read at 15:00 used to null the 10:00 implied vol).
 */
export const IV_RV_UPSERT_SQL = `
      INSERT INTO iv_rv_daily
        (symbol, date, rv_5, rv_10, rv_20, rv_30, rv_60, iv_30, iv_60, iv_90, captured_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(symbol, date) DO UPDATE SET
        rv_5 = COALESCE(excluded.rv_5, rv_5), rv_10 = COALESCE(excluded.rv_10, rv_10), rv_20 = COALESCE(excluded.rv_20, rv_20),
        rv_30 = COALESCE(excluded.rv_30, rv_30), rv_60 = COALESCE(excluded.rv_60, rv_60),
        iv_30 = COALESCE(excluded.iv_30, iv_30), iv_60 = COALESCE(excluded.iv_60, iv_60), iv_90 = COALESCE(excluded.iv_90, iv_90),
        captured_at = excluded.captured_at
    `;

function persist(symbol: string, snap: IvRvSnapshot): void {
  if (!tradingDate(snap.asOf)) return;
  try {
    sqlite.prepare(IV_RV_UPSERT_SQL).run(
      symbol.toUpperCase(),
      snap.asOf,
      snap.rv.rv5, snap.rv.rv10, snap.rv.rv20, snap.rv.rv30, snap.rv.rv60,
      snap.iv.iv30, snap.iv.iv60, snap.iv.iv90,
      Date.now()
    );
  } catch {}
}

export async function computeIvRvSnapshot(symbol: string): Promise<IvRvSnapshot> {
  const sym = symbol.toUpperCase();
  const rv = computeRealizedVol(sym);
  const ivAtm = await atmIvByTenor(sym);
  const ratio_30_20 = ratio(ivAtm.iv30, rv.rv20);
  const ratio_30_30 = ratio(ivAtm.iv30, rv.rv30);
  const ratio_60_60 = ratio(ivAtm.iv60, rv.rv60);

  const asOf = nyDate(Date.now());

  // HAR-RV forecast now, and the same forecast at each past IV30 snapshot. Both use the closes BEFORE the reading's
  // day: a saved reading was made during its session, when that day's close was not yet known.
  const dated = loadDatedCloses(sym, HAR_LOOKBACK);
  const closesNow = dated.filter((r) => r.date < asOf).map((r) => r.close);
  const har = harVolForecast(closesNow, HAR_HORIZON);
  const pastSpreads: number[] = [];
  if (har) {
    for (const h of loadIv30History(sym, asOf)) {
      const upTo = dated.filter((r) => r.date < h.date).map((r) => r.close);
      const f = harVolForecast(upTo, HAR_HORIZON);
      if (f) pastSpreads.push(h.iv30 - f.annualVol);
    }
  }
  const spreadNow = ivAtm.iv30 != null && har ? ivAtm.iv30 - har.annualVol : NaN;
  const sz = spreadZScore(spreadNow, pastSpreads);
  const verdict: IvRvSnapshot["verdict"] = Number.isFinite(spreadNow) ? spreadVerdict(sz.z) : "insufficient";
  let notes: string;
  if (ivAtm.iv30 == null) notes = `Not read: ${ivAtm.tenors.find((t) => t.target === 30)?.why ?? "no 30-day implied volatility"}.`;
  else if (!har) notes = `Not read: the forecast needs 250 daily returns, and ${Math.max(0, closesNow.length - 1)} are stored.`;
  else if (sz.z == null) notes = `The 30-day implied volatility is ${(spreadNow * 100).toFixed(1)} points from the forecast. No comparison with its own history yet: ${sz.historyN} of ${SPREAD_MIN_HISTORY} saved days.`;
  else notes = `The gap between implied volatility and the forecast is ${Math.abs(sz.z).toFixed(1)} standard deviations ${sz.z >= 0 ? "above" : "below"} its own average (n=${sz.historyN} saved days).`;
  const snap: IvRvSnapshot = {
    symbol: sym,
    asOf,
    rv,
    iv: { iv30: ivAtm.iv30, iv60: ivAtm.iv60, iv90: ivAtm.iv90 },
    ratio: { iv30_rv20: ratio_30_20, iv30_rv30: ratio_30_30, iv60_rv60: ratio_60_60 },
    verdict,
    verdictBasis: "har-spread-zscore",
    forecast: {
      harVol21d: har ? har.annualVol : null,
      r2: har ? har.fit.r2 : null,
      returnsUsed: har ? har.returnsUsed : Math.max(0, closesNow.length - 1),
      method: "HAR-RV (Corsi 2009) on squared daily log returns, direct 21-session forecast, annualized x sqrt(252)",
    },
    spread: { ...sz, minHistory: SPREAD_MIN_HISTORY, zCut: SPREAD_Z_CUT },
    notes,
    // From the stored closes, not from the days somebody opened this panel: the range used to be made of saved readings.
    rvCones: [5, 10, 20, 30, 60].map((w) => rvCone(dated.slice(-(CONE_LOOKBACK + 61)).map((r) => r.close), w)),
    tenors: ivAtm.tenors,
    spot: ivAtm.spotUsed,
    source: ivAtm.spotUsed != null ? "schwab" : "no-data",
  };

  persist(sym, snap);
  return snap;
}
