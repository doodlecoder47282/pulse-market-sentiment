// server/offExchangeStore.ts
//
// Keeps the last trade Schwab names in each stock quote the desk reads (price, size, time, venue code), and
// works out off-exchange price levels from them (shared/offExchange.ts). A sample of the tape: one trade per
// quote read. Read-only data, no message, no order. Off in the demo edition (its quotes are made up).
//
// Tickers a reader asks about are kept on a short watch list and read together in ONE quote request every
// 30 seconds during the regular session (the quote read keeps an answer for 30 s, so asking sooner adds nothing), so the sample grows without a page open and without a request per
// ticker.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { isRegularSessionOpen } from "../shared/exchangeCalendar";
import { offExchangeLevels, offExchangeBasis, validPrint, OFF_EXCHANGE_MICS, type OffExchangeLevels, type SampledPrint } from "../shared/offExchange";

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS sampled_prints (
    symbol TEXT NOT NULL,
    trade_ms INTEGER NOT NULL,
    price REAL NOT NULL,
    size INTEGER NOT NULL,
    mic TEXT,
    PRIMARY KEY (symbol, trade_ms, price, size)
  );
  CREATE TABLE IF NOT EXISTS off_exchange_watch (
    symbol TEXT PRIMARY KEY,
    asked_ms INTEGER NOT NULL
  );
`);

export const KEEP_DAYS = 35;
export const WATCH_DAYS = 7;
export const WATCH_MAX = 40;
const DAY = 86_400_000;

const SYMBOL_OK = /^[A-Z][A-Z0-9.\-\/]{0,9}$/; // a stock or ETF ticker (BRK/B included): no index ($SPX), future (/ES starts with a slash) or option symbol (spaces)

/** Called for every fresh Schwab stock quote. Never throws: recording must not break a quote read. */
export function recordSampledPrint(symbol: string, q: { tradeTime?: unknown; lastPrice?: unknown; lastSize?: unknown; lastMICId?: unknown }): void {
  try {
    if (editionFromEnv() === "demo" || !SYMBOL_OK.test(symbol)) return;
    const row = { tradeMs: q.tradeTime, price: q.lastPrice, size: q.lastSize };
    if (!validPrint(row)) return;
    // Regular-session trades only: before the open and after the close nearly every trade reports through
    // these facilities, so they would crowd the levels with a different kind of trading.
    if (!isRegularSessionOpen(row.tradeMs as number)) return;
    const mic = typeof q.lastMICId === "string" && q.lastMICId.trim() ? q.lastMICId.trim().toUpperCase().slice(0, 8) : null;
    sqlite.prepare("INSERT OR IGNORE INTO sampled_prints (symbol, trade_ms, price, size, mic) VALUES (?, ?, ?, ?, ?)")
      .run(symbol, Math.round(row.tradeMs as number), row.price as number, Math.round(row.size as number), mic);
  } catch { /* a sample row lost is not worth a failed quote */ }
}

export interface OffExchangeView extends OffExchangeLevels {
  state: "ok" | "unavailable";
  reason: string | null;
  symbol: string;
  asOfMs: number;
  windowDays: number;
  basis: string;
  facilities: Record<string, string>;
  watching: boolean;
}

export function watch(symbol: string, nowMs: number = Date.now()): boolean {
  if (!SYMBOL_OK.test(symbol)) return false;
  sqlite.prepare("INSERT INTO off_exchange_watch (symbol, asked_ms) VALUES (?, ?) ON CONFLICT(symbol) DO UPDATE SET asked_ms = excluded.asked_ms").run(symbol, nowMs);
  return true;
}

export function watched(nowMs: number = Date.now()): string[] {
  return (sqlite.prepare("SELECT symbol FROM off_exchange_watch WHERE asked_ms >= ? ORDER BY asked_ms DESC LIMIT ?").all(nowMs - WATCH_DAYS * DAY, WATCH_MAX) as any[]).map((r) => r.symbol);
}

export function getOffExchangeView(symbolIn: string, days = 30, nowMs: number = Date.now()): OffExchangeView {
  const symbol = String(symbolIn ?? "").trim().toUpperCase();
  const windowDays = Math.min(KEEP_DAYS, Math.max(1, Math.round(days)));
  const empty = offExchangeLevels([]);
  const base = { symbol, asOfMs: nowMs, windowDays, facilities: OFF_EXCHANGE_MICS };
  if (editionFromEnv() === "demo") return { ...base, ...empty, state: "unavailable", reason: "off in the demo edition: its quotes are made up, so there are no trades to sample", basis: "", watching: false };
  if (!SYMBOL_OK.test(symbol)) return { ...base, ...empty, state: "unavailable", reason: "off-exchange levels are for stocks and ETFs: an index, a future or an option has no off-exchange stock trades", basis: "", watching: false };
  const watching = watch(symbol, nowMs);
  const rows = sqlite.prepare("SELECT trade_ms AS tradeMs, price, size, mic FROM sampled_prints WHERE symbol = ? AND trade_ms >= ? ORDER BY trade_ms ASC").all(symbol, nowMs - windowDays * DAY) as SampledPrint[];
  const r = offExchangeLevels(rows, 3);
  return { ...base, ...r, state: "ok", reason: null, basis: offExchangeBasis(r), watching };
}

let timer: ReturnType<typeof setInterval> | null = null;
let reading = false;
/** One batched REST quote read for the watch list every 30 s in the regular session; old rows pruned hourly. */
export function startOffExchangeSampler(isSessionOpen: () => boolean, getQuotes: (symbols: string[], opts?: { restOnly?: boolean }) => Promise<unknown>, everyMs = 30_000): void {
  if (timer || editionFromEnv() === "demo") return;
  let lastPrune = 0;
  timer = setInterval(() => {
    const now = Date.now();
    if (now - lastPrune > 3_600_000) {
      lastPrune = now;
      try {
        sqlite.prepare("DELETE FROM sampled_prints WHERE trade_ms < ?").run(now - KEEP_DAYS * DAY);
        sqlite.prepare("DELETE FROM off_exchange_watch WHERE asked_ms < ?").run(now - WATCH_DAYS * DAY);
      } catch { /* next hour */ }
    }
    if (reading || !isSessionOpen()) return;
    let list: string[] = [];
    try { list = watched(now); } catch { return; }
    if (!list.length) return;
    reading = true;
    // The quote read itself records each ticker's last trade (server/schwab.ts).
    // REST only: tickers the stream carries (SPY, QQQ and the like) would otherwise never be sampled.
    getQuotes(list, { restOnly: true }).catch(() => {}).finally(() => { reading = false; });
  }, everyMs);
  (timer as any).unref?.();
}
