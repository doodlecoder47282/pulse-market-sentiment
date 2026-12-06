// server/volumeAreaRecord.ts
//
// Saves each ticker's unusual-volume areas once a session has closed, and grades what price did the next
// time it came to each one, beside a control band (rules: shared/areaRecord.ts). The bars are the ones the
// areas were just built from, so the record costs no request of its own. A short list of tickers is built
// once after each close so the record grows without anyone opening them. Off in the demo edition.
// Read-only: no message, no order.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isTradingDay, prevTradingDay, sessionCloseMs } from "../shared/exchangeCalendar";
import { addRow, areaRecordLine, emptyRecord, gradeBand, mirrorBand, AREA_RECORD_RULES, type AreaOutcome, type GradeBar } from "../shared/areaRecord";
import type { VolumeArea } from "../shared/volumeAreas";

/** Built once after each close whether or not anyone opens them. */
export const AREA_RECORD_SYMBOLS = ["SPY", "QQQ", "IWM", "NVDA", "TSLA", "AAPL"] as const;
const KEEP_DAYS = 400;

let ready = false;
try {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS volume_area_log (
      day TEXT NOT NULL,           -- the closed session the areas were built through (New York date)
      symbol TEXT NOT NULL,
      low REAL NOT NULL,
      high REAL NOT NULL,
      rules INTEGER NOT NULL,
      side TEXT NOT NULL,          -- where the area sat against the price at the save: above | below
      price REAL NOT NULL,         -- the last regular-session price at the save
      dollars REAL NOT NULL,
      days INTEGER NOT NULL,
      mirror_low REAL,             -- the control band (null: none could be placed)
      mirror_high REAL,
      outcome TEXT,
      touch_ms INTEGER,
      mirror_outcome TEXT,
      mirror_touch_ms INTEGER,
      final INTEGER NOT NULL DEFAULT 0,
      saved_ms INTEGER NOT NULL,
      PRIMARY KEY (day, symbol, low, rules)
    );
    CREATE INDEX IF NOT EXISTS idx_volume_area_log_open ON volume_area_log(symbol, final);
  `);
  ready = true;
} catch (e) {
  console.warn("[volumeAreaRecord] init failed:", (e as Error).message);
}

type Row = { day: string; symbol: string; low: number; high: number; side: "above" | "below"; price: number; mirror_low: number | null; mirror_high: number | null; outcome: AreaOutcome | "not graded" | null; mirror_outcome: AreaOutcome | "not graded" | null; final: number };

/**
 * Save the areas of a session that has closed (once per session and ticker) and grade the open rows of this
 * ticker from `bars`. `lastDay` is the session of the last bar read. Never throws.
 */
export function saveAndGradeAreas(symbol: string, areas: readonly VolumeArea[], price: number | null, bars: readonly GradeBar[], lastDay: string, nowMs: number): void {
  if (!ready || editionFromEnv() === "demo") return;
  try {
    // Grade first: a row that closes in this call no longer blocks today's save of the same level.
    const open = sqlite.prepare(`SELECT day, symbol, low, high, side, price, mirror_low, mirror_high, outcome, mirror_outcome, final FROM volume_area_log WHERE symbol = ? AND rules = ? AND final = 0`).all(symbol, AREA_RECORD_RULES) as Row[];
    const set = sqlite.prepare(`UPDATE volume_area_log SET outcome = ?, touch_ms = ?, mirror_outcome = ?, mirror_touch_ms = ?, final = ? WHERE day = ? AND symbol = ? AND low = ? AND rules = ?`);
    // Closed sessions only: a session still trading would let "not reached" be called before its close.
    const closedDay = new Map<string, boolean>();
    const isClosed = (day: string) => { let v = closedDay.get(day); if (v == null) { const c = sessionCloseMs(day); v = c != null && nowMs >= c; closedDay.set(day, v); } return v; };
    for (const r of open) {
      const after = bars.filter((b) => b.day > r.day && isClosed(b.day));
      if (!after.length) continue;
      // The bars must start on the first session after the save. When the window has rolled past it (a
      // ticker not built for more than ten sessions), the row cannot be graded honestly: closed, not counted.
      if (prevTradingDay(after[0].day) !== r.day) { set.run("not graded", null, r.mirror_low != null ? "not graded" : null, null, 1, r.day, r.symbol, r.low, AREA_RECORD_RULES); continue; }
      // Three weeks on, the bars read no longer reach the sessions after the save: the row is closed as it stands.
      const lost = nowMs - Date.parse(`${r.day}T21:00:00Z`) > 21 * 86_400_000;
      const g = gradeBand(r, r.side, after);
      const mirror = r.mirror_low != null && r.mirror_high != null ? gradeBand({ low: r.mirror_low, high: r.mirror_high }, r.side === "above" ? "below" : "above", after) : null;
      const final = lost || (g.final && (mirror == null || mirror.final));
      set.run(g.outcome, g.touchMs, mirror?.outcome ?? null, mirror?.touchMs ?? null, final ? 1 : 0, r.day, r.symbol, r.low, AREA_RECORD_RULES);
    }
    const close = sessionCloseMs(lastDay);
    if (price != null && close != null && nowMs >= close) {
      const ins = sqlite.prepare(
        `INSERT OR IGNORE INTO volume_area_log (day, symbol, low, high, rules, side, price, dollars, days, mirror_low, mirror_high, saved_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
      // A level usually comes back the next day as a near-identical area. While an earlier row for the same
      // prices is still being graded it is the same test, so it is not saved again.
      const openBands = sqlite.prepare(`SELECT low, high FROM volume_area_log WHERE symbol = ? AND rules = ? AND final = 0 AND day < ?`).all(symbol, AREA_RECORD_RULES, lastDay) as Array<{ low: number; high: number }>;
      const tx = sqlite.transaction(() => {
        for (const a of areas) {
          if (a.where === "at") continue; // no side to come from: not gradable
          if (openBands.some((o) => o.low <= a.high && o.high >= a.low)) continue;
          let m = mirrorBand(a, price);
          // A control that overlaps a real area is not a plain band.
          if (m && areas.some((o) => o.low <= m!.high && o.high >= m!.low)) m = null;
          ins.run(lastDay, symbol, a.low, a.high, AREA_RECORD_RULES, a.where, price, a.dollars, a.days, m?.low ?? null, m?.high ?? null, nowMs);
        }
      });
      tx();
    }
    sqlite.prepare(`DELETE FROM volume_area_log WHERE day < ?`).run(new Date(nowMs - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10));
  } catch (e) {
    console.warn("[volumeAreaRecord] save/grade failed:", (e as Error).message);
  }
}

/** The record for one ticker and for every ticker: closed rows that have a control, by side. Null in the demo edition. */
export function areaRecord(symbol: string): { ticker: string; all: string } | null {
  if (editionFromEnv() === "demo") return null;
  const none = { ticker: areaRecordLine(emptyRecord(), symbol), all: areaRecordLine(emptyRecord(), "every ticker saved") };
  if (!ready) return none;
  try {
    const rows = sqlite.prepare(`SELECT symbol, side, outcome, mirror_outcome FROM volume_area_log WHERE rules = ? AND final = 1 AND outcome != 'not graded'`).all(AREA_RECORD_RULES) as Array<{ symbol: string; side: "above" | "below"; outcome: AreaOutcome | null; mirror_outcome: AreaOutcome | null }>;
    const t = emptyRecord(), all = emptyRecord();
    for (const r of rows) {
      addRow(all, r.side, r.outcome, r.mirror_outcome);
      if (r.symbol === symbol) addRow(t, r.side, r.outcome, r.mirror_outcome);
    }
    return { ticker: areaRecordLine(t, symbol), all: areaRecordLine(all, "every ticker saved") };
  } catch { return none; }
}

let timer: ReturnType<typeof setInterval> | null = null;
let passDay = "";
/** Once after each close, build the areas of the short list so they are saved and graded. */
export function startAreaRecord(build: (symbol: string) => Promise<{ state?: string } | null | undefined>): void {
  if (timer || editionFromEnv() === "demo") return;
  let running = false;
  timer = setInterval(() => {
    const now = Date.now(), day = etDate(now), close = sessionCloseMs(day);
    if (running || !isTradingDay(day) || close == null || passDay === day || now < close + 10 * 60_000 || now > close + 4 * 3_600_000) return;
    running = true;
    void (async () => {
      let allRead = true;
      for (const s of AREA_RECORD_SYMBOLS) { try { const r = await build(s); if (!r || r.state === "unavailable") allRead = false; } catch { allRead = false; } }
      // Done for the day only when every ticker was read; otherwise the next tick inside the window tries again.
      if (allRead) passDay = day;
      running = false;
    })();
  }, 5 * 60_000);
  timer.unref?.();
}
