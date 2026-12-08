// server/tickerContext.ts
//
// TR2: the chart side of the ticker read: the prior session's high, low and close, the 20-session high and
// low, and the ticker's change against SPY today and over 5 and 20 sessions. From three months of daily bars
// and one quote each. "Prior" is relative to the session the price itself belongs to, so the labels stay
// true after the close and at a weekend. Wording and merging: shared/tickerRead.ts. Read-only.

import { editionFromEnv } from "../shared/edition";
import { etDate } from "../shared/exchangeCalendar";
import { tickerSpelling } from "../shared/tickerFlow";
import { barDay } from "../shared/outlookRecord";
import { chartLevels, changeOver, macroTie, priceSession, type DayBar, type MacroFactor, type MacroTie, type SourcedLevel, type StrengthRow } from "../shared/tickerRead";
import { isRegularSessionOpen } from "../shared/exchangeCalendar";
import { averageRange } from "../shared/tickerPlay";
import { getQuotes } from "./schwab";
import { settledDailyHistory } from "./settledHistory";

const KEY_OK = /^\$?[A-Z][A-Z0-9.\/]{0,9}$/;
const MARKET = "SPY";
const TTL_MS = 60_000;
// priceReadMs: when the quote behind the body was fetched (a REST copy's fetch time; a streamed quote is live
// at the read), so a caller that needs a fresher price than the one-minute copy can ask for one.
const _cache = new Map<string, { ts: number; priceReadMs: number; body: TickerContextResponse }>();

export interface TickerContextResponse {
  state: "ok" | "demo" | "unavailable";
  symbol: string; reason: string | null;
  spot: number | null; priceTimeMs: number | null;
  /** The session the price belongs to, and the last settled session before it. */
  priceDay: string | null; priorDay: string | null;
  chartLevels: SourcedLevel[];
  strength: StrengthRow[];
  market: string;
  /** The latest trade outside the regular session, when it differs from the regular-session price. */
  afterHours: { price: number; timeMs: number | null } | null;
  /** Average true range of the last 14 settled sessions, in price units; null with too few bars. */
  averageRange: number | null;
  /** How the ticker has moved with the market, long bonds, the dollar and oil over the last 60 sessions. */
  macro: MacroTie[];
}

/** What each macro factor is, in the reader's words. */
const FACTORS: Array<{ key: string; symbol: string; name: string }> = [
  { key: "market", symbol: "SPY", name: "the market (SPY)" },
  { key: "bonds", symbol: "TLT", name: "long-dated Treasury bonds (TLT, which fall when interest rates rise)" },
  { key: "dollar", symbol: "UUP", name: "the dollar (UUP)" },
  { key: "oil", symbol: "USO", name: "oil (USO)" },
];
const FACTOR_TTL_MS = 30 * 60_000;
let _factors: { ts: number; list: MacroFactor[] } | null = null;
async function macroFactors(nowMs: number): Promise<MacroFactor[]> {
  if (_factors && nowMs - _factors.ts < FACTOR_TTL_MS) return _factors.list;
  const list: MacroFactor[] = [];
  for (const f of FACTORS) {
    try {
      const { bars } = await dailyBars(f.symbol);
      if (bars.length) list.push({ key: f.key, name: f.name, closes: Object.fromEntries(bars.map((b) => [b.day, b.close])) });
    } catch { /* that factor is left out */ }
  }
  // A partial list is not kept: the missing factor is asked for again on the next read.
  if (list.length === FACTORS.length) _factors = { ts: nowMs, list };
  return list;
}

async function dailyBars(symbol: string): Promise<{ bars: DayBar[]; failed: string | null }> {
  const resp: any = await settledDailyHistory(symbol, "month", 3);
  const out: DayBar[] = [];
  for (const c of resp?.candles ?? []) {
    const high = Number(c?.high), low = Number(c?.low), close = Number(c?.close), t = Number(c?.datetime);
    if (![high, low, close, t].every(Number.isFinite) || !(close > 0)) continue;
    const b = { day: barDay(Math.floor(t / 1000)), high, low, close };
    if (out.length && out[out.length - 1].day === b.day) out[out.length - 1] = b; else out.push(b);
  }
  const failed = !out.length && (resp?.dataState === "unavailable" || resp?.error || resp?.reason) ? String(resp?.reason ?? resp?.error ?? "no answer from the data feed") : null;
  return { bars: out, failed };
}

const sessionName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).replace(",", "");

const off = (symbol: string, state: TickerContextResponse["state"], reason: string): TickerContextResponse =>
  ({ state, symbol, reason, spot: null, priceTimeMs: null, priceDay: null, priorDay: null, chartLevels: [], strength: [], market: MARKET, afterHours: null, averageRange: null, macro: [] });

/** `priceMaxAgeMs`: reuse a held copy only when its quote was fetched no longer ago than this, and fetch a quote no
 *  older than this (the direction call's live read: shared/tickerLean.ts LEAN_PRICE_FETCH_MAX_MS). */
export async function buildTickerContext(raw: string, nowMs: number = Date.now(), opts?: { priceMaxAgeMs?: number }): Promise<TickerContextResponse> {
  const key = tickerSpelling(raw);
  if (editionFromEnv() === "demo") return off(key, "demo", "the demo edition's prices are made up");
  if (!KEY_OK.test(key)) return off(key, "unavailable", "not a ticker this can read");
  const maxAge = opts?.priceMaxAgeMs;
  const hit = _cache.get(key);
  if (hit && nowMs - hit.ts < TTL_MS && (maxAge == null || nowMs - hit.priceReadMs <= maxAge)) return hit.body;

  const quotes = await getQuotes(key === MARKET ? [key] : [key, MARKET], maxAge != null ? { maxAgeMs: maxAge } : undefined);
  const find = (k: string) => quotes.find((x: any) => tickerSpelling(String(x?.symbol ?? "")) === k);
  const read = (q: any) => {
    const price = q ? (q.regularMarketLast ?? q.last) : null;
    return priceSession({ price, tradeMs: q?.regularMarketTradeTimeMs, quoteMs: q?.quoteTimeMs });
  };
  const mine = read(find(key));
  if (!mine) return off(key, "unavailable", "no timed price for the ticker just now");
  const hist = await dailyBars(key);
  if (hist.failed != null) return off(key, "unavailable", `the price history could not be read just now (${hist.failed})`);
  const bars = hist.bars.filter((b) => b.day < mine.day);
  if (!bars.length) return off(key, "unavailable", "no settled daily bars before the price's session");

  const strength: StrengthRow[] = [];
  try {
    const mkt = key === MARKET ? mine : read(find(MARKET));
    if (mkt && mkt.day === mine.day) {
      const mBars = key === MARKET ? bars : (await dailyBars(MARKET)).bars.filter((b) => b.day < mkt.day);
      // Same settled sessions on both sides, or the comparison is of different spans.
      if (mBars.length && mBars[mBars.length - 1].day === bars[bars.length - 1].day) {
        const a = bars.map((b) => b.close), m = mBars.map((b) => b.close);
        // "today" only when the price is from today's session; otherwise the session is named.
        const first = mine.day === etDate(nowMs) ? "today" : `the ${sessionName(mine.day)} session`;
        for (const [label, back] of [[first, 1], ["5 sessions", 5], ["20 sessions", 20]] as const) {
          strength.push({ label, ticker: changeOver(a, mine.price, back), market: changeOver(m, mkt.price, back) });
        }
      }
    }
  } catch { /* no market side: the read goes without the comparison */ }

  // Outside the regular session the latest trade can sit well away from the close: said beside it.
  let afterHours: TickerContextResponse["afterHours"] = null;
  try {
    const q: any = find(key);
    const lastAny = typeof q?.last === "number" && q.last > 0 ? q.last : null;
    if (!isRegularSessionOpen(nowMs) && q?.regularMarketLast != null && lastAny != null && Math.abs(lastAny / mine.price - 1) > 0.0005) {
      afterHours = { price: lastAny, timeMs: typeof q.lastTradeTimeMs === "number" ? q.lastTradeTimeMs : typeof q.quoteTimeMs === "number" ? q.quoteTimeMs : null };
    }
  } catch { /* no extended-hours price */ }
  let macro: MacroTie[] = [];
  try {
    const mineByDay = Object.fromEntries(bars.map((b) => [b.day, b.close]));
    macro = (await macroFactors(nowMs)).filter((f) => !(f.key === "market" && (key === MARKET || key === "$SPX"))).filter((f) => !FACTORS.some((x) => x.key === f.key && x.symbol === key)).map((f) => macroTie(mineByDay, f));
  } catch { /* the read goes without the macro line */ }

  // The price's own session is not in the settled bars yet: its high and low (and its close, once the
  // session is over) come from the quote, named for what they are.
  const levels = chartLevels(bars);
  try {
    const q: any = find(key);
    const open = isRegularSessionOpen(nowMs) && mine.day === etDate(nowMs);
    const whose = mine.day === etDate(nowMs) ? "today's" : "last session's";
    const hi = Number(q?.dayHigh), lo = Number(q?.dayLow);
    if (Number.isFinite(hi) && hi > 0) levels.push({ price: hi, name: `${whose} high${open ? " so far" : ""}`, source: "chart" });
    if (Number.isFinite(lo) && lo > 0) levels.push({ price: lo, name: `${whose} low${open ? " so far" : ""}`, source: "chart" });
    if (!open) levels.push({ price: mine.price, name: `${whose} close`, source: "chart" });
  } catch { /* the quote carried no session range */ }

  const body: TickerContextResponse = {
    state: "ok", symbol: key, reason: null, spot: mine.price, priceTimeMs: mine.when, priceDay: mine.day, priorDay: bars[bars.length - 1].day,
    // An index against the fund that tracks it says nothing: no comparison for SPY or the S&P 500 index.
    chartLevels: levels, strength: key === MARKET || key === "$SPX" ? [] : strength, market: MARKET, afterHours, averageRange: averageRange(bars), macro,
  };
  const q0: any = find(key);
  const priceReadMs = q0?.feed === "rest" && typeof q0?.fetchedAtMs === "number" ? q0.fetchedAtMs : nowMs;
  _cache.set(key, { ts: nowMs, priceReadMs, body });
  if (_cache.size > 200) _cache.delete(_cache.keys().next().value as string);
  return body;
}
