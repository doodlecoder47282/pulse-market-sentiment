// Net premium kept by the session, for the 1M, 3M and 1Y views (owner review, Dec 20, 2026, R-C16; rules:
// shared/premiumHistory.ts). The five-minute contract record keeps about ten sessions, so each finished session's sums
// are saved here as one row per ticker, with the underlying's close from Schwab's daily bar. No backfill: the history
// starts with the oldest session the record still held when this shipped. Rows are written when a ticker's history is
// asked for and by the warm pass for the usual tickers; a row is a few dozen bytes.
import type { PremiumDay } from "../shared/premiumHistory";

export interface HistoryDb {
  exec(sql: string): unknown;
  prepare(sql: string): { run(...a: unknown[]): unknown; all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown };
}

export const PREMIUM_DAILY_SQL = `CREATE TABLE IF NOT EXISTS premium_daily (
  symbol TEXT NOT NULL,
  day TEXT NOT NULL,
  net_call REAL NOT NULL,
  net_put REAL NOT NULL,
  total REAL NOT NULL,
  classified_pct REAL,
  steps INTEGER NOT NULL,
  close REAL,
  saved_ms INTEGER NOT NULL,
  PRIMARY KEY (symbol, day)
)`;

export function initPremiumDaily(db: HistoryDb): boolean {
  try { db.exec(PREMIUM_DAILY_SQL); return true; } catch { return false; }
}

/** Save finished sessions (never today's while it runs: the caller passes only finished ones). A kept close is not lost. */
export function savePremiumDays(db: HistoryDb, symbol: string, days: readonly PremiumDay[], nowMs: number): number {
  const ins = db.prepare(`INSERT INTO premium_daily (symbol, day, net_call, net_put, total, classified_pct, steps, close, saved_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(symbol, day) DO UPDATE SET net_call = excluded.net_call, net_put = excluded.net_put, total = excluded.total, classified_pct = excluded.classified_pct,
      steps = excluded.steps, close = COALESCE(excluded.close, premium_daily.close), saved_ms = excluded.saved_ms`);
  let n = 0;
  for (const d of days) { ins.run(symbol, d.day, d.netCall, d.netPut, d.total, d.classifiedPct, d.steps, d.close, nowMs); n++; }
  return n;
}

/** Put closes on the kept rows that lack one. */
export function setCloses(db: HistoryDb, symbol: string, closes: ReadonlyMap<string, number>): void {
  const up = db.prepare(`UPDATE premium_daily SET close = ? WHERE symbol = ? AND day = ? AND close IS NULL`);
  for (const [day, c] of closes) if (Number.isFinite(c) && c > 0) up.run(c, symbol, day);
}

/** The kept rows of `symbol`, oldest first, at most `limit` of the newest. */
export function readPremiumDays(db: HistoryDb, symbol: string, limit = 260): PremiumDay[] {
  const rows = db.prepare(`SELECT day, net_call AS netCall, net_put AS netPut, total, classified_pct AS classifiedPct, steps, close FROM premium_daily WHERE symbol = ? ORDER BY day DESC LIMIT ?`).all(symbol, limit) as PremiumDay[];
  return rows.reverse();
}
