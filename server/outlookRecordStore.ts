// server/outlookRecordStore.ts
//
// Keeps the lean at the first read of a ticker's outlook in each regular session, and grades it against the
// next trading day's close (rules in shared/outlookRecord.ts). Read-only data: no message, no order. Off in
// the demo edition (its prices are made up). Never throws into the outlook build.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isRegularSessionOpen } from "../shared/exchangeCalendar";
import { tickerSpelling, hasListedOptions } from "../shared/tickerFlow";
import {
  closeToGradeAgainst, leanRecordOff, liveReadPrice, summarizeLeanRecord, validLeanRead,
  type DailyBar, type LeanDirection, type LeanRecordView, type LeanRow,
} from "../shared/outlookRecord";

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS outlook_leans (
    ticker TEXT NOT NULL,
    day TEXT NOT NULL,
    read_ms INTEGER NOT NULL,
    direction TEXT NOT NULL,
    score REAL NOT NULL,
    spot REAL NOT NULL,
    graded_day TEXT,
    graded_close REAL,
    PRIMARY KEY (ticker, day)
  );
`);

const KEY_OK = /^\$?[A-Z][A-Z0-9.\/]{0,9}$/;

/** One key per instrument however it was typed: "$SPX" for the index, "BRK/B" for BRK.B and BRK-B. */
export function leanRecordKey(ticker: string): string {
  return tickerSpelling(ticker);
}

export function leanRecordState(key: string): "ok" | "demo" | "unsupported" {
  if (editionFromEnv() === "demo") return "demo";
  return KEY_OK.test(key) && hasListedOptions(key) ? "ok" : "unsupported";
}

/** True when this read would be the session's first for the key, so a live price is worth asking for. */
export function needsLeanRead(key: string, nowMs: number = Date.now()): boolean {
  try {
    if (leanRecordState(key) !== "ok" || !isRegularSessionOpen(nowMs)) return false;
    return sqlite.prepare("SELECT 1 FROM outlook_leans WHERE ticker = ? AND day = ?").get(key, etDate(nowMs)) == null;
  } catch {
    return false;
  }
}

/** Records the session's first read. The price must be a live in-session quote (never a cached or bar price). */
export function recordLean(
  key: string,
  read: { direction: LeanDirection; score: number; price: number | null | undefined; quoteMs: number | null | undefined },
  nowMs: number = Date.now(),
): boolean {
  try {
    if (leanRecordState(key) !== "ok") return false;
    if (!liveReadPrice(read.price, read.quoteMs, nowMs)) return false;
    if (!validLeanRead({ direction: read.direction, score: read.score, spot: read.price })) return false;
    const r = sqlite.prepare("INSERT OR IGNORE INTO outlook_leans (ticker, day, read_ms, direction, score, spot) VALUES (?, ?, ?, ?, ?, ?)")
      .run(key, etDate(nowMs), nowMs, read.direction, read.score, read.price as number);
    return r.changes > 0;
  } catch {
    return false;
  }
}

/** Grades any earlier row the bars now cover (bars fetched after that close settled) and returns the record. */
export function gradeAndSummarizeLean(key: string, bars: readonly DailyBar[], barsFetchedAtMs: number, nowMs: number = Date.now()): LeanRecordView {
  const state = leanRecordState(key);
  if (state !== "ok") return leanRecordOff(state);
  try {
    const open = sqlite.prepare("SELECT day FROM outlook_leans WHERE ticker = ? AND graded_close IS NULL AND direction != 'NEUTRAL'").all(key) as { day: string }[];
    const grade = sqlite.prepare("UPDATE outlook_leans SET graded_day = ?, graded_close = ? WHERE ticker = ? AND day = ? AND graded_close IS NULL");
    for (const o of open) {
      const c = closeToGradeAgainst(o.day, bars, barsFetchedAtMs);
      if (c) grade.run(c.day, c.close, key, o.day);
    }
    const rows = sqlite.prepare(
      "SELECT ticker, day, read_ms AS readMs, direction, score, spot, graded_day AS gradedDay, graded_close AS gradedClose FROM outlook_leans WHERE ticker = ? ORDER BY day",
    ).all(key) as LeanRow[];
    return { state: "ok", ...summarizeLeanRecord(key, rows, nowMs) };
  } catch {
    return leanRecordOff("unavailable");
  }
}
