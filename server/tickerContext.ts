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
import { chartLevels, changeOver, type DayBar, type SourcedLevel, type StrengthRow } from "../shared/tickerRead";
import { getPriceHistory, getQuotes } from "./schwab";

const KEY_OK = /^\$?[A-Z][A-Z0-9.\/]{0,9}$/;
const MARKET = "SPY";
const TTL_MS = 60_000;
const _cache = new Map<string, { ts: number; body: TickerContextResponse }>();

export interface TickerContextResponse {
  state: "ok" | "demo" | "unavailable";
  symbol: string; reason: string | null;
  spot: number | null; priceTimeMs: number | null;
  /** The session the price belongs to, and the last settled session before it. */
  priceDay: string | null; priorDay: string | null;
  chartLevels: SourcedLevel[];
  strength: StrengthRow[];
  market: string;
}

async function dailyBars(symbol: string): Promise<DayBar[]> {
  const resp: any = await getPriceHistory(symbol, "month", 3, "daily", 1);
  const out: DayBar[] = [];
  for (const c of resp?.candles ?? []) {
    const high = Number(c?.high), low = Number(c?.low), close = Number(c?.close), t = Number(c?.datetime);
    if (![high, low, close, t].every(Number.isFinite) || !(close > 0)) continue;
    const b = { day: barDay(Math.floor(t / 1000)), high, low, close };
    if (out.length && out[out.length - 1].day === b.day) out[out.length - 1] = b; else out.push(b);
  }
  return out;
}

const off = (symbol: string, state: TickerContextResponse["state"], reason: string): TickerContextResponse =>
  ({ state, symbol, reason, spot: null, priceTimeMs: null, priceDay: null, priorDay: null, chartLevels: [], strength: [], market: MARKET });

export async function buildTickerContext(raw: string, nowMs: number = Date.now()): Promise<TickerContextResponse> {
  const key = tickerSpelling(raw);
  if (editionFromEnv() === "demo") return off(key, "demo", "the demo edition's prices are made up");
  if (!KEY_OK.test(key)) return off(key, "unavailable", "not a ticker this can read");
  const hit = _cache.get(key);
  if (hit && nowMs - hit.ts < TTL_MS) return hit.body;

  const quotes = await getQuotes(key === MARKET ? [key] : [key, MARKET]);
  const find = (k: string) => quotes.find((x: any) => tickerSpelling(String(x?.symbol ?? "")) === k);
  const read = (q: any) => {
    const price = q ? (q.regularMarketLast ?? q.last) : null;
    const when = q ? (q.regularMarketTradeTimeMs ?? q.quoteTimeMs ?? null) : null;
    return typeof price === "number" && price > 0 && typeof when === "number" && Number.isFinite(when) ? { price, when, day: etDate(when) } : null;
  };
  const mine = read(find(key));
  if (!mine) return off(key, "unavailable", "no timed price for the ticker just now");
  const bars = (await dailyBars(key)).filter((b) => b.day < mine.day);
  if (!bars.length) return off(key, "unavailable", "no settled daily bars before the price's session");

  const strength: StrengthRow[] = [];
  try {
    const mkt = key === MARKET ? mine : read(find(MARKET));
    if (mkt && mkt.day === mine.day) {
      const mBars = key === MARKET ? bars : (await dailyBars(MARKET)).filter((b) => b.day < mkt.day);
      // Same settled sessions on both sides, or the comparison is of different spans.
      if (mBars.length && mBars[mBars.length - 1].day === bars[bars.length - 1].day) {
        const a = bars.map((b) => b.close), m = mBars.map((b) => b.close);
        for (const [label, back] of [["today", 1], ["5 sessions", 5], ["20 sessions", 20]] as const) {
          strength.push({ label, ticker: changeOver(a, mine.price, back), market: changeOver(m, mkt.price, back) });
        }
      }
    }
  } catch { /* no market side: the read goes without the comparison */ }

  const body: TickerContextResponse = {
    state: "ok", symbol: key, reason: null, spot: mine.price, priceTimeMs: mine.when, priceDay: mine.day, priorDay: bars[bars.length - 1].day,
    chartLevels: chartLevels(bars), strength: key === MARKET ? [] : strength, market: MARKET,
  };
  _cache.set(key, { ts: nowMs, body });
  if (_cache.size > 200) _cache.delete(_cache.keys().next().value as string);
  return body;
}
