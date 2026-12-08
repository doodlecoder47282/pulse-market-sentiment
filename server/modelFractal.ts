// server/modelFractal.ts
//
// What the nested-horizon Models chart needs beside /api/models (shared/modelFractal.ts draws from it):
//   - completed daily bars (one year) and the latest session's 5-minute bars: real candles left of "now",
//     the classic floor pivots (shared/floorPivots.ts) and the recent highs and lows
//   - every expiry's priced move in the 3-month chain window: one standard deviation of the close on that
//     date from the expiry's at-the-money straddle (server/impliedScenario.ts straddleExpectedMove, the same
//     inversion the daily view's move uses), for the per-period range candles
//   - each view's option-implied distribution as a short CDF grid, for the chance of a close inside the
//     middle range (the same SVI-smoothed fit the odds come from, on the same acceptance rule)
//   - the unusual-volume areas (shared/volumeAreas.ts). The index has no volume, so the SPX view reads SPY's
//     areas and converts them by the SPX to SPY ratio read now from Schwab quotes; the ratio and its read time
//     are returned and printed. Never a fixed 10.
// Schwab only. Each part fails on its own and says why; nothing is filled in. Held 60 seconds per symbol.
// Read-only: nothing here is saved or graded.

import { getPriceHistory, getQuotes, getOptionChainLadder } from "./schwab";
import { chainSpot } from "./schwabChainRows";
import { etDate, isRegularSessionOpen } from "./exchangeCalendar";
import { dailyBarEtDate } from "../shared/macroCalendar";
import { cdfAt } from "./breedenLitzenberger";
import { etNowParts, horizonTargetIso, impliedDistributionForExpiry, pickExpiryKey, quotesFromSchwabExpiry, straddleExpectedMove } from "./impliedScenario";
import { MODEL_DTE_MAX } from "../shared/modelLevelRules";

export type FractalSymbol = "^GSPC" | "SPY";
export interface FractalPart<T> { state: "ok" | "unavailable"; reason: string | null; asOfMs: number | null; value: T }
export interface FractalResp {
  symbol: FractalSymbol; display: "SPX" | "SPY"; asOfMs: number;
  daily: FractalPart<Array<{ date: string; open: number; high: number; low: number; close: number }>>;
  intraday: FractalPart<Array<{ t: number; o: number; h: number; l: number; c: number }>>;
  terms: FractalPart<Array<{ expiry: string; oneSigma: number; strike: number; straddleMid: number }>> & { chain: string };
  cdf: FractalPart<Array<{ horizon: "daily" | "weekly" | "monthly" | "quarterly"; expiry: string; points: Array<{ k: number; p: number }> }>>;
  areas: FractalPart<Array<{ low: number; high: number; dollars: number; days: number; dayList: string[] }>> & { from: string; ratio: number | null; ratioAtMs: number | null; record: string | null; line: string | null };
}

const HOLD_MS = 60_000;
const held = new Map<string, { at: number; value: FractalResp }>();
const none = <T>(value: T, reason: string): FractalPart<T> => ({ state: "unavailable", reason, asOfMs: null, value });

export async function buildModelFractal(symbol: FractalSymbol, nowMs: number = Date.now()): Promise<FractalResp> {
  const hit = held.get(symbol);
  if (hit && nowMs - hit.at < HOLD_MS) return hit.value;
  const bar = symbol === "^GSPC" ? "$SPX" : "SPY";
  const chainSym = symbol === "^GSPC" ? "$SPX" : "SPY";

  const dailyP = (async () => {
    try {
      const ph = await getPriceHistory(bar, "year", 1, "daily", 1);
      const v = (ph.candles ?? []).map((c) => ({ date: dailyBarEtDate(c.datetime, etDate), open: c.open, high: c.high, low: c.low, close: c.close }));
      return v.length ? { state: "ok" as const, reason: null, asOfMs: ph.asOfMs ?? null, value: v } : none(v, ph.reason ?? "Schwab returned no daily bars");
    } catch (e: any) { return none([] as FractalResp["daily"]["value"], String(e?.message ?? e).slice(0, 120)); }
  })();
  const intraP = (async () => {
    try {
      const ph = await getPriceHistory(bar, "day", 1, "minute", 5, false);
      const v = (ph.candles ?? []).map((c) => ({ t: c.datetime, o: c.open, h: c.high, l: c.low, c: c.close }));
      return v.length ? { state: "ok" as const, reason: ph.reason ?? null, asOfMs: ph.asOfMs ?? null, value: v } : none(v, ph.reason ?? "Schwab returned no intraday bars");
    } catch (e: any) { return none([] as FractalResp["intraday"]["value"], String(e?.message ?? e).slice(0, 120)); }
  })();
  const chainP = (async () => {
    const terms: FractalResp["terms"] = { ...none([], "not read"), chain: chainSym };
    const cdf: FractalResp["cdf"] = none([], "not read");
    try {
      const chain = await getOptionChainLadder(chainSym, MODEL_DTE_MAX.quarterly);
      if (!chain || "error" in chain) {
        const why = `Schwab ${chainSym} chain unavailable${(chain as any)?.reason ? `: ${(chain as any).reason}` : ""}`;
        return { terms: { ...terms, reason: why }, cdf: { ...cdf, reason: why } };
      }
      const spot = chainSpot(chain as any);
      if (!spot) return { terms: { ...terms, reason: "no price in the chain" }, cdf: { ...cdf, reason: "no price in the chain" } };
      const calls = (chain as any).callExpDateMap, puts = (chain as any).putExpDateMap;
      const now = new Date(nowMs);
      const et = etNowParts(now);
      const rth = isRegularSessionOpen(nowMs);
      // As server/models.ts impliedContextFor: today's expiry only while the session is open.
      const keys = Array.from(new Set([...Object.keys(calls || {}), ...Object.keys(puts || {})]))
        .filter((k) => k.split(":")[0] > et.iso || (rth && k.split(":")[0] === et.iso)).sort();
      const asOf = (chain as any).asOfMs ?? null;
      const tv: FractalResp["terms"]["value"] = [];
      for (const k of keys) {
        const s = straddleExpectedMove(quotesFromSchwabExpiry(calls, puts, k), spot);
        if (s && Number.isFinite(s.oneSigmaMove) && s.oneSigmaMove > 0) tv.push({ expiry: k.split(":")[0], oneSigma: +s.oneSigmaMove.toFixed(2), strike: s.strike, straddleMid: +s.straddleMid.toFixed(2) });
      }
      const cv: FractalResp["cdf"]["value"] = [];
      for (const h of ["daily", "weekly", "monthly", "quarterly"] as const) {
        const key = pickExpiryKey(keys, horizonTargetIso(h, now));
        if (!key) continue;
        const dist = impliedDistributionForExpiry(calls, puts, key, spot, 0.05);
        // The acceptance rule server/models.ts uses before it reads odds from a fit.
        if (!dist || dist.quotesUsed < 10 || dist.coverage < 0.6) continue;
        const sd = spot * dist.atmTotalVol;
        const points: Array<{ k: number; p: number }> = [];
        for (let i = -40; i <= 40; i++) { const k = spot + (i / 10) * sd; if (k > 0) points.push({ k: +k.toFixed(2), p: +cdfAt(dist, k).toFixed(5) }); }
        cv.push({ horizon: h, expiry: key.split(":")[0], points });
      }
      return {
        terms: tv.length ? { state: "ok" as const, reason: null, asOfMs: asOf, value: tv, chain: chainSym } : { ...terms, reason: "no expiry had a two-sided at-the-money straddle" },
        cdf: cv.length ? { state: "ok" as const, reason: null, asOfMs: asOf, value: cv } : { ...cdf, reason: "no expiry passed the fit's quality rule (10 quotes, 60% of the mass inside the quoted strikes)" },
      };
    } catch (e: any) {
      const why = String(e?.message ?? e).slice(0, 120);
      return { terms: { ...terms, reason: why }, cdf: { ...cdf, reason: why } };
    }
  })();
  const areasP = (async (): Promise<FractalResp["areas"]> => {
    const base = { from: "SPY", ratio: null as number | null, ratioAtMs: null as number | null, record: null as string | null, line: null as string | null };
    try {
      const { buildVolumeAreas } = await import("./volumeAreas");
      const v = await buildVolumeAreas("SPY", nowMs);
      if (v.state !== "ok") return { ...none([], v.reason ?? "SPY areas unavailable"), ...base, line: v.line };
      let ratio = 1, ratioAtMs: number | null = null;
      if (symbol === "^GSPC") {
        const q = await getQuotes(["$SPX", "SPY"]);
        const spx = q.find((x) => /SPX/.test(x.symbol))?.last, spy = q.find((x) => x.symbol === "SPY")?.last;
        if (!(spx && spy && spx > 0 && spy > 0)) return { ...none([], "the SPX and SPY quotes needed to convert SPY's areas were not both read"), ...base, line: v.line };
        ratio = spx / spy; ratioAtMs = nowMs;
      }
      const value = v.areas.map((a) => ({ low: +(a.low * ratio).toFixed(2), high: +(a.high * ratio).toFixed(2), dollars: a.dollars, days: a.days, dayList: a.dayList }));
      return { state: "ok", reason: null, asOfMs: v.asOfMs, value, ...base, ratio: symbol === "^GSPC" ? +ratio.toFixed(4) : null, ratioAtMs, record: v.record?.ticker ?? null, line: v.line };
    } catch (e: any) { return { ...none([], String(e?.message ?? e).slice(0, 120)), ...base }; }
  })();

  const [daily, intraday, ch, areas] = await Promise.all([dailyP, intraP, chainP, areasP]);
  const value: FractalResp = { symbol, display: symbol === "^GSPC" ? "SPX" : "SPY", asOfMs: nowMs, daily, intraday, terms: ch.terms, cdf: ch.cdf, areas };
  held.set(symbol, { at: nowMs, value });
  return value;
}

// ── The outermost zoom: years and decades ─────────────────────────────────────

export interface HistoryResp { symbol: FractalSymbol; display: "SPX" | "SPY"; state: "ok" | "unavailable"; reason: string | null; asOfMs: number | null; dates: string[]; closes: number[]; requested: string }
const HIST_HOLD_MS = 6 * 3_600_000;
const histHeld = new Map<string, { at: number; value: HistoryResp }>();

/** Daily closes as far back as the one Schwab request reaches (20 years is the longest window Schwab offers). */
export async function buildModelHistory(symbol: FractalSymbol, nowMs: number = Date.now()): Promise<HistoryResp> {
  const hit = histHeld.get(symbol);
  if (hit && nowMs - hit.at < HIST_HOLD_MS) return hit.value;
  const bar = symbol === "^GSPC" ? "$SPX" : "SPY";
  const requested = "Schwab daily bars, 20-year window (the longest Schwab offers)";
  const base = { symbol, display: symbol === "^GSPC" ? "SPX" as const : "SPY" as const, requested };
  try {
    const ph = await getPriceHistory(bar, "year", 20, "daily", 1);
    const rows = (ph.candles ?? []).filter((c) => Number.isFinite(c.close) && c.close > 0).map((c) => ({ d: dailyBarEtDate(c.datetime, etDate), c: c.close }));
    if (!rows.length) return { ...base, state: "unavailable", reason: ph.reason ?? "Schwab returned no daily bars", asOfMs: null, dates: [], closes: [] };
    const value: HistoryResp = { ...base, state: "ok", reason: null, asOfMs: ph.asOfMs ?? null, dates: rows.map((r) => r.d), closes: rows.map((r) => +r.c.toFixed(2)) };
    histHeld.set(symbol, { at: nowMs, value });
    return value;
  } catch (e: any) {
    return { ...base, state: "unavailable", reason: String(e?.message ?? e).slice(0, 120), asOfMs: null, dates: [], closes: [] };
  }
}
