// server/modelFractal.ts
//
// What the nested-horizon Models chart needs beside /api/models (shared/modelFractal.ts draws from it):
//   - completed daily bars (one year; on the evening of a session, asked up to that session's close so the
//     session that just ended is in them when Schwab has posted it) and the latest session's 5-minute bars:
//     real candles left of "now", the classic floor pivots (shared/floorPivots.ts) and the recent highs and lows
//   - every expiry's priced move in the 3-month chain window: one standard deviation of the close on that
//     date from the expiry's at-the-money straddle (server/impliedScenario.ts straddleExpectedMove, the same
//     inversion the daily view's move uses), for the per-period range boxes
//   - the unusual-volume areas (shared/volumeAreas.ts). The index has no volume, so the SPX view reads SPY's
//     areas and converts each at its own day's SPX/SPY ratio from the two regular-session closes (both daily
//     bars; shared/fractalLevels.ts convertAreasByDay), which also handles an ex-dividend day; a session without
//     a daily close yet uses the two 5-minute bars ending at the same time. What was used is returned and
//     printed. Never a fixed 10, never a quote that includes SPY's after-hours trades.
// The chance of a close inside the middle range is not read here: /api/models publishes each view's CDF grid
// from the same accepted distribution its odds come from (audit.impliedCdfGrid).
// Schwab only. Each part fails on its own and says why; nothing is filled in. Held 60 seconds per symbol.
// Read-only: nothing here is saved or graded.

import { getPriceHistory, getOptionChainLadder } from "./schwab";
import { chainSpot } from "./schwabChainRows";
import { etDate, isRegularSessionOpen } from "./exchangeCalendar";
import { dailyBarEtDate } from "../shared/macroCalendar";
import { etNowParts, quotesFromSchwabExpiry, straddleExpectedMove } from "./impliedScenario";
import { MODEL_DTE_MAX } from "../shared/modelLevelRules";
import { settledEndDateMs } from "./dailyBarsSettled";
import { convertAreasByDay, type AreaDayRatio } from "../shared/fractalLevels";

export type FractalSymbol = "^GSPC" | "SPY";
export interface FractalPart<T> { state: "ok" | "unavailable"; reason: string | null; asOfMs: number | null; value: T }
export interface FractalResp {
  symbol: FractalSymbol; display: "SPX" | "SPY"; asOfMs: number;
  daily: FractalPart<Array<{ date: string; open: number; high: number; low: number; close: number }>>;
  intraday: FractalPart<Array<{ t: number; o: number; h: number; l: number; c: number }>>;
  terms: FractalPart<Array<{ expiry: string; oneSigma: number; strike: number; straddleMid: number }>> & { chain: string };
  /**
   * Converted areas (SPX view: low at the smallest of its days' ratios, high at the largest). `conversion` says in
   * words what was used; `ratios` lists each day's ratio and where it came from.
   */
  areas: FractalPart<Array<{ low: number; high: number; dollars: number; days: number; dayList: string[]; ratioLow?: number; ratioHigh?: number }>> & { from: string; ratios: AreaDayRatio[]; conversion: string | null; record: string | null; line: string | null };
}

const HOLD_MS = 60_000;
const held = new Map<string, { at: number; value: FractalResp }>();
const none = <T>(value: T, reason: string): FractalPart<T> => ({ state: "unavailable", reason, asOfMs: null, value });
const intraday = (p: FractalResp["intraday"]) => (p.state === "ok" ? p.value : []);

export async function buildModelFractal(symbol: FractalSymbol, nowMs: number = Date.now()): Promise<FractalResp> {
  const hit = held.get(symbol);
  if (hit && nowMs - hit.at < HOLD_MS) return hit.value;
  const bar = symbol === "^GSPC" ? "$SPX" : "SPY";
  const chainSym = symbol === "^GSPC" ? "$SPX" : "SPY";

  const dailyP = (async () => {
    try {
      const ph = await getPriceHistory(bar, "year", 1, "daily", 1, false, { endDateMs: settledEndDateMs(nowMs) });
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
    try {
      const chain = await getOptionChainLadder(chainSym, MODEL_DTE_MAX.quarterly);
      if (!chain || "error" in chain) return { ...terms, reason: `Schwab ${chainSym} chain unavailable${(chain as any)?.reason ? `: ${(chain as any).reason}` : ""}` };
      const spot = chainSpot(chain as any);
      if (!spot) return { ...terms, reason: "no price in the chain" };
      const calls = (chain as any).callExpDateMap, puts = (chain as any).putExpDateMap;
      const et = etNowParts(new Date(nowMs));
      const rth = isRegularSessionOpen(nowMs);
      // As server/models.ts impliedContextFor: today's expiry only while the session is open.
      const keys = Array.from(new Set([...Object.keys(calls || {}), ...Object.keys(puts || {})]))
        .filter((k) => k.split(":")[0] > et.iso || (rth && k.split(":")[0] === et.iso)).sort();
      const tv: FractalResp["terms"]["value"] = [];
      for (const k of keys) {
        const s = straddleExpectedMove(quotesFromSchwabExpiry(calls, puts, k), spot);
        if (s && Number.isFinite(s.oneSigmaMove) && s.oneSigmaMove > 0) tv.push({ expiry: k.split(":")[0], oneSigma: +s.oneSigmaMove.toFixed(2), strike: s.strike, straddleMid: +s.straddleMid.toFixed(2) });
      }
      return tv.length ? { state: "ok" as const, reason: null, asOfMs: (chain as any).asOfMs ?? null, value: tv, chain: chainSym } : { ...terms, reason: "no expiry had a two-sided at-the-money straddle" };
    } catch (e: any) {
      return { ...terms, reason: String(e?.message ?? e).slice(0, 120) };
    }
  })();
  const areasP = (async (): Promise<FractalResp["areas"]> => {
    const base = { from: "SPY", ratios: [] as AreaDayRatio[], conversion: null as string | null, record: null as string | null, line: null as string | null };
    try {
      const { buildVolumeAreas } = await import("./volumeAreas");
      const v = await buildVolumeAreas("SPY", nowMs);
      if (v.state !== "ok") return { ...none([], v.reason ?? "SPY areas unavailable"), ...base, line: v.line };
      const plain = v.areas.map((a) => ({ low: a.low, high: a.high, dollars: a.dollars, days: a.days, dayList: a.dayList }));
      // No unusual area this read: nothing to convert, and nothing is said to be missing.
      if (symbol !== "^GSPC" || !plain.length) return { state: "ok", reason: null, asOfMs: v.asOfMs, value: plain, ...base, record: v.record?.ticker ?? null, line: v.line };
      // Each day's ratio from the two regular-session closes; a session not yet in the daily bars from the two
      // 5-minute bars that end at the same time.
      const [spxD, spyD, spxI, spyI] = await Promise.all([
        dailyP,
        getPriceHistory("SPY", "month", 1, "daily", 1, false, { endDateMs: settledEndDateMs(nowMs) }).catch(() => null),
        intraP,
        getPriceHistory("SPY", "day", 1, "minute", 5, false).catch(() => null),
      ]);
      const spy = (spyD?.candles ?? []).map((c) => ({ date: dailyBarEtDate(c.datetime, etDate), close: c.close }));
      if (spxD.state !== "ok" || !spy.length) return { ...none([], `the SPX and SPY daily closes needed to convert SPY's areas were not both read${spxD.state !== "ok" ? ` (SPX: ${spxD.reason})` : spyD?.reason ? ` (SPY: ${spyD.reason})` : ""}`), ...base, line: v.line };
      const conv = convertAreasByDay(plain, spxD.value.map((b) => ({ date: b.date, close: b.close })), spy, {
        spx: intraday(spxI).map((b) => ({ t: b.t, c: b.c })), spy: (spyI?.candles ?? []).map((c) => ({ t: c.datetime, c: c.close })),
      });
      if (!conv.areas.length) return { ...none([], `none of SPY's ${plain.length} area${plain.length === 1 ? "" : "s"} could be converted: the days ${plain.length === 1 ? "it was" : "they were"} built on have no SPX and SPY regular-session close in the daily bars and no matching 5-minute bars`), ...base, ratios: conv.ratios, conversion: null, line: v.line };
      return { state: "ok", reason: null, asOfMs: v.asOfMs, value: conv.areas, ...base, ratios: conv.ratios, conversion: conv.line, record: v.record?.ticker ?? null, line: v.line };
    } catch (e: any) { return { ...none([], String(e?.message ?? e).slice(0, 120)), ...base }; }
  })();

  const [daily, intra, terms, areas] = await Promise.all([dailyP, intraP, chainP, areasP]);
  const value: FractalResp = { symbol, display: symbol === "^GSPC" ? "SPX" : "SPY", asOfMs: nowMs, daily, intraday: intra, terms, areas };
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
  const requested = "Schwab's daily bars, 20-year window (the longest Schwab offers)";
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
