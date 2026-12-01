// server/outlookRecordStore.ts
//
// Keeps the first lean the chart Outlook card worked out for a ticker in each regular session, and grades it
// against the next completed session's close (rules in shared/outlookRecord.ts). Read-only data: no message,
// no order. Off in the demo edition (its prices are made up). Never throws into the outlook build.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isRegularSessionOpen } from "../shared/exchangeCalendar";
import {
  closeToGradeAgainst, summarizeLeanRecord, validLeanRead,
  type DailyBar, type LeanDirection, type LeanRecordSummary, type LeanRow,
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

const TICKER_OK = /^[A-Z][A-Z0-9.\/]{0,9}$/;

function rowsFor(ticker: string): LeanRow[] {
  const raw = sqlite.prepare(
    "SELECT ticker, day, read_ms AS readMs, direction, score, spot, graded_day AS gradedDay, graded_close AS gradedClose FROM outlook_leans WHERE ticker = ? ORDER BY day",
  ).all(ticker) as LeanRow[];
  return raw;
}

/**
 * Records this read if it is the first of the session for the ticker, grades any earlier row the bars now
 * cover, and returns the record. Returns null when the record cannot be read (the card then says so).
 */
export function recordAndSummarizeLean(
  ticker: string,
  read: { direction: LeanDirection; score: number; spot: number | null; headlines: number },
  bars: readonly DailyBar[],
  nowMs: number = Date.now(),
): LeanRecordSummary | null {
  try {
    if (editionFromEnv() === "demo" || !TICKER_OK.test(ticker)) return null;
    // A read with no scored headline has no lean to record ("no headlines" is missing, not neutral).
    if (read.headlines > 0 && read.spot != null && isRegularSessionOpen(nowMs)
      && validLeanRead({ direction: read.direction, score: read.score, spot: read.spot })) {
      sqlite.prepare("INSERT OR IGNORE INTO outlook_leans (ticker, day, read_ms, direction, score, spot) VALUES (?, ?, ?, ?, ?, ?)")
        .run(ticker, etDate(nowMs), nowMs, read.direction, read.score, read.spot);
    }
    const open = sqlite.prepare("SELECT day FROM outlook_leans WHERE ticker = ? AND graded_close IS NULL AND direction != 'NEUTRAL'").all(ticker) as { day: string }[];
    const grade = sqlite.prepare("UPDATE outlook_leans SET graded_day = ?, graded_close = ? WHERE ticker = ? AND day = ? AND graded_close IS NULL");
    for (const o of open) {
      const c = closeToGradeAgainst(o.day, bars, nowMs);
      if (c) grade.run(c.day, c.close, ticker, o.day);
    }
    return summarizeLeanRecord(ticker, rowsFor(ticker));
  } catch {
    return null;
  }
}
