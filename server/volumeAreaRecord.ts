// server/volumeAreaRecord.ts
//
// Saves each ticker's unusual-volume areas once a session has closed, and grades what price did the next
// time it came to each one, beside a control band (rules: shared/areaRecord.ts). The bars are the ones the
// areas were just built from, so the record costs no request of its own. A short list of tickers is built
// once after each close so the record grows without anyone opening them. Off in the demo edition.
// Read-only: no message, no order.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isTradingDay, sessionCloseMs } from "../shared/exchangeCalendar";
import { addOutcome, areaRecordLine, emptyCounts, gradeBand, mirrorBand, AREA_RECORD_RULES, type AreaOutcome, type GradeBar } from "../shared/areaRecord";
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

type Row = { day: string; symbol: string; low: number; high: number; side: "above" | "below"; price: number; mirror_low: number | null; mirror_high: number | null; outcome: AreaOutcome | null; mirror_outcome: AreaOutcome | null; final: number };

/**
 * Save the areas of a session that has closed (once per session and ticker) and grade the open rows of this
 * ticker from `bars`. `lastDay` is the session of the last bar read. Never throws.
 */
export function saveAndGradeAreas(symbol: string, areas: readonly VolumeArea[], price: number | null, bars: readonly GradeBar[], lastDay: string, nowMs: number): void {
  if (!ready || editionFromEnv() === "demo") return;
  try {
    const close = sessionCloseMs(lastDay);
    if (price != null && close != null && nowMs >= close) {
      const ins = sqlite.prepare(
        `INSERT OR IGNORE INTO volume_area_log (day, symbol, low, high, rules, side, price, dollars, days, mirror_low, mirror_high, saved_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
      const tx = sqlite.transaction(() => {
        for (const a of areas) {
          if (a.where === "at") continue; // no side to come from: not gradable
          let m = mirrorBand(a, price);
          // A control that overlaps a real area is not a plain band.
          if (m && areas.some((o) => o.low <= m!.high && o.high >= m!.low)) m = null;
          ins.run(lastDay, symbol, a.low, a.high, AREA_RECORD_RULES, a.where, price, a.dollars, a.days, m?.low ?? null, m?.high ?? null, nowMs);
        }
      });
      tx();
    }
    const open = sqlite.prepare(`SELECT day, symbol, low, high, side, price, mirror_low, mirror_high, outcome, mirror_outcome, final FROM volume_area_log WHERE symbol = ? AND rules = ? AND final = 0`).all(symbol, AREA_RECORD_RULES) as Row[];
    if (!open.length) return;
    const set = sqlite.prepare(`UPDATE volume_area_log SET outcome = ?, touch_ms = ?, mirror_outcome = ?, mirror_touch_ms = ?, final = ? WHERE day = ? AND symbol = ? AND low = ? AND rules = ?`);
    for (const r of open) {
      const after = bars.filter((b) => b.day > r.day);
      // Three weeks on, the bars read no longer reach the sessions after the save: the row is closed as it stands.
      const lost = nowMs - Date.parse(`${r.day}T21:00:00Z`) > 21 * 86_400_000;
      const g = gradeBand(r, r.side, after);
      const mirror = r.mirror_low != null && r.mirror_high != null ? gradeBand({ low: r.mirror_low, high: r.mirror_high }, r.side === "above" ? "below" : "above", after) : null;
      const final = lost || (g.final && (mirror == null || mirror.final));
      set.run(g.outcome, g.touchMs, mirror?.outcome ?? null, mirror?.touchMs ?? null, final ? 1 : 0, r.day, r.symbol, r.low, AREA_RECORD_RULES);
    }
    sqlite.prepare(`DELETE FROM volume_area_log WHERE day < ?`).run(new Date(nowMs - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10));
  } catch (e) {
    console.warn("[volumeAreaRecord] save/grade failed:", (e as Error).message);
  }
}

/** The record for one ticker and for every ticker, graded rows only (final). */
export function areaRecord(symbol: string): { ticker: string; all: string } {
  const none = { ticker: areaRecordLine(emptyCounts(), emptyCounts(), symbol), all: areaRecordLine(emptyCounts(), emptyCounts(), "every ticker saved") };
  if (!ready) return none;
  try {
    const rows = sqlite.prepare(`SELECT symbol, outcome, mirror_outcome FROM volume_area_log WHERE rules = ? AND final = 1`).all(AREA_RECORD_RULES) as Array<{ symbol: string; outcome: AreaOutcome | null; mirror_outcome: AreaOutcome | null }>;
    const t = { a: emptyCounts(), c: emptyCounts() }, all = { a: emptyCounts(), c: emptyCounts() };
    for (const r of rows) {
      addOutcome(all.a, r.outcome); addOutcome(all.c, r.mirror_outcome);
      if (r.symbol === symbol) { addOutcome(t.a, r.outcome); addOutcome(t.c, r.mirror_outcome); }
    }
    return { ticker: areaRecordLine(t.a, t.c, symbol), all: areaRecordLine(all.a, all.c, "every ticker saved") };
  } catch { return none; }
}

let timer: ReturnType<typeof setInterval> | null = null;
let passDay = "";
/** Once after each close, build the areas of the short list so they are saved and graded. */
export function startAreaRecord(build: (symbol: string) => Promise<unknown>): void {
  if (timer || editionFromEnv() === "demo") return;
  timer = setInterval(() => {
    const now = Date.now(), day = etDate(now), close = sessionCloseMs(day);
    if (!isTradingDay(day) || close == null || passDay === day || now < close + 10 * 60_000 || now > close + 4 * 3_600_000) return;
    passDay = day;
    void (async () => { for (const s of AREA_RECORD_SYMBOLS) { try { await build(s); } catch { /* the next close tries again */ } } })();
  }, 5 * 60_000);
  timer.unref?.();
}
