// Net premium kept by the session, for the 1M, 3M and 1Y views (owner review, Dec 20, 2026, R-C16; rules:
// shared/premiumHistory.ts). The five-minute contract record keeps about ten sessions, so each finished session's sums
// are saved here as one row per ticker, with the underlying's close from Schwab's daily bar. No backfill: the history
// starts with the oldest session the record still held when this shipped. Rows are written when a ticker's history is
// asked for and by the warm pass for the usual tickers; a row is a few dozen bytes.
import { sessionCoveredPct, type PremiumDay } from "../shared/premiumHistory";
import { rollupFromAggs, type CoveragePart, type PremiumAgg } from "../shared/netPremium";
import { SIDE_RULE_VERSION } from "../shared/printSide";
import { etDate, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";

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
  first_ms INTEGER,
  last_ms INTEGER,
  covered_pct REAL NOT NULL,
  saved_ms INTEGER NOT NULL,
  side_rule INTEGER,
  PRIMARY KEY (symbol, day)
)`;

export function initPremiumDaily(db: HistoryDb): boolean {
  try { db.exec(PREMIUM_DAILY_SQL); } catch { return false; }
  // A table made before Dec 27, 2026 has no side_rule: its rows read null, "saved with an earlier side rule".
  try { db.exec("ALTER TABLE premium_daily ADD COLUMN side_rule INTEGER"); } catch { /* the column is there */ }
  return true;
}

/** Save finished sessions (never today's while it runs: the caller passes only finished ones). A kept close is not lost. */
export function savePremiumDays(db: HistoryDb, symbol: string, days: readonly PremiumDay[], nowMs: number): number {
  const ins = db.prepare(`INSERT INTO premium_daily (symbol, day, net_call, net_put, total, classified_pct, steps, close, first_ms, last_ms, covered_pct, saved_ms, side_rule) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(symbol, day) DO UPDATE SET net_call = excluded.net_call, net_put = excluded.net_put, total = excluded.total, classified_pct = excluded.classified_pct,
      steps = excluded.steps, close = COALESCE(excluded.close, premium_daily.close), first_ms = excluded.first_ms, last_ms = excluded.last_ms, covered_pct = excluded.covered_pct, saved_ms = excluded.saved_ms, side_rule = excluded.side_rule`);
  let n = 0;
  for (const d of days) { ins.run(symbol, d.day, d.netCall, d.netPut, d.total, d.classifiedPct, d.steps, d.close, d.firstMs, d.lastMs, d.coveredPct, nowMs, SIDE_RULE_VERSION); n++; }
  return n;
}

/** Put closes on the kept rows that lack one. */
export function setCloses(db: HistoryDb, symbol: string, closes: ReadonlyMap<string, number>): void {
  const up = db.prepare(`UPDATE premium_daily SET close = ? WHERE symbol = ? AND day = ? AND close IS NULL`);
  for (const [day, c] of closes) if (Number.isFinite(c) && c > 0) up.run(c, symbol, day);
}

/** Sessions kept with an earlier side rule that the five-minute record no longer holds: not in the views, never deleted. */
export function earlierRuleDays(db: HistoryDb, symbol: string): string[] {
  return (db.prepare(`SELECT day FROM premium_daily WHERE symbol = ? AND (side_rule IS NULL OR side_rule <> ?) ORDER BY day`).all(symbol, SIDE_RULE_VERSION) as Array<{ day: string }>).map((r) => r.day);
}

/** The kept rows of `symbol` summed with today's side rule, oldest first, at most `limit` of the newest. */
export function readPremiumDays(db: HistoryDb, symbol: string, limit = 260): PremiumDay[] {
  const rows = db.prepare(`SELECT day, net_call AS netCall, net_put AS netPut, total, classified_pct AS classifiedPct, steps, close, first_ms AS firstMs, last_ms AS lastMs, covered_pct AS coveredPct FROM premium_daily WHERE symbol = ? AND side_rule = ? ORDER BY day DESC LIMIT ?`).all(symbol, SIDE_RULE_VERSION, limit) as PremiumDay[];
  return rows.reverse();
}

const DAY_DONE_AFTER_CLOSE_MS = 35 * 60_000;
/** The record stops 30 minutes after the close: a day is finished five minutes later, or once the date has passed. */
export function dayFinished(day: string, nowMs: number): boolean {
  const c = sessionCloseMs(day);
  return day < etDate(nowMs) || (c != null && nowMs > c + DAY_DONE_AFTER_CLOSE_MS);
}

/** One finished session's groups as a day row (no close yet). */
export function premiumDayOf(day: string, part: { aggs: PremiumAgg[]; coverage: CoveragePart }): PremiumDay {
  const t = rollupFromAggs([day], new Map([[day, part]]), "1D");
  const steps = part.aggs.filter((a) => a.day === day).map((a) => a.step);
  const open = sessionOpenMs(day), close = sessionCloseMs(day);
  return { day, netCall: t.netCall, netPut: t.netPut, total: t.total, classifiedPct: t.classifiedPct, steps: t.steps, close: null,
    firstMs: steps.length ? steps.reduce((a, b) => Math.min(a, b)) : null, lastMs: steps.length ? steps.reduce((a, b) => Math.max(a, b)) : null,
    coveredPct: open != null && close != null ? sessionCoveredPct(steps, open, close) : 0 };
}

export interface DayReader { heldDays(symbol: string, nowMs: number): string[]; dayPart(symbol: string, day: string, maxDte: number | null, nowMs: number): { aggs: PremiumAgg[]; coverage: CoveragePart } }

/**
 * Save the finished sessions the five-minute record holds for `symbol` and the table does not. One session at a time
 * with a pause after each, so the server answers other requests in between (ten at once held it for over a second:
 * review of PR #389). A session saved with an earlier side rule is summed again while the five-minute record still holds
 * it (about ten sessions); an older one stays as saved, never deleted. Only finished sessions are ever saved, so a saved one is complete and is not read again.
 */
export async function keepFinishedDays(db: HistoryDb, reader: DayReader, symbol: string, nowMs: number, pauseMs = 50): Promise<number> {
  const have = new Set((db.prepare(`SELECT day FROM premium_daily WHERE symbol = ? AND side_rule = ?`).all(symbol, SIDE_RULE_VERSION) as Array<{ day: string }>).map((r) => r.day));
  let n = 0;
  for (const day of reader.heldDays(symbol, nowMs)) {
    if (have.has(day) || !dayFinished(day, nowMs)) continue;
    n += savePremiumDays(db, symbol, [premiumDayOf(day, reader.dayPart(symbol, day, null, nowMs))], nowMs);
    await new Promise((r) => setTimeout(r, pauseMs));
  }
  return n;
}
