// server/projectionRecordStore.ts
//
// Saves each ticker's projection bands once a session (1, 5 and 10 sessions out) and grades each against
// the settled close on its target date (rules: shared/projectionRecord.ts; Models build list P9). Saved
// only from a projection built while the regular session trades, at least 15 minutes after the open, so
// the starting price is a live one. Off in the demo edition. Read-only: no message, no order.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isTradingDay, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { coverageLine, emptyCoverage, gradeHorizon, horizonsToSave, looksLikeSplit, PROJECTION_RECORD_RULES, type BandIn } from "../shared/projectionRecord";

/** Built once each morning whether or not anyone opens them, so the record grows. */
export const PROJECTION_RECORD_SYMBOLS = ["SPY", "QQQ", "IWM", "NVDA", "TSLA", "AAPL"] as const;

let ready = false;
try {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS stock_projection_log (
      day TEXT NOT NULL,            -- the session the projection was built in (New York date)
      symbol TEXT NOT NULL,
      horizon INTEGER NOT NULL,     -- sessions out: 1, 5 or 10
      rules INTEGER NOT NULL,
      target_date TEXT NOT NULL,
      spot REAL NOT NULL,
      width_from TEXT,
      q10 REAL NOT NULL, q25 REAL NOT NULL, q75 REAL NOT NULL, q90 REAL NOT NULL,
      close REAL,
      in80 INTEGER,
      in50 INTEGER,
      saved_ms INTEGER NOT NULL,
      graded_ms INTEGER,
      PRIMARY KEY (day, symbol, horizon, rules)
    );
    CREATE INDEX IF NOT EXISTS idx_stock_projection_log_due ON stock_projection_log(symbol, graded_ms);
  `);
  ready = true;
} catch (e) {
  console.warn("[projectionRecord] init failed:", (e as Error).message);
}

/** Save today's bands for a ticker, once. Only during the regular session, 15 minutes or more after the open. Never throws. */
export function saveProjection(symbol: string, spot: number, widthFrom: string | null, bands: readonly BandIn[], nowMs: number = Date.now()): void {
  if (!ready || editionFromEnv() === "demo") return;
  try {
    const day = etDate(nowMs), open = sessionOpenMs(day), close = sessionCloseMs(day);
    if (!isTradingDay(day) || open == null || close == null || nowMs < open + 15 * 60_000 || nowMs >= close) return;
    if (!(spot > 0)) return;
    const ins = sqlite.prepare(
      `INSERT OR IGNORE INTO stock_projection_log (day, symbol, horizon, rules, target_date, spot, width_from, q10, q25, q75, q90, saved_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
    const tx = sqlite.transaction(() => {
      for (const h of horizonsToSave(bands)) {
        // The first band is this session's own close, still ahead (the save only runs before the close).
        // A target before the save day would be a close already known.
        if (h.targetDate < day) continue;
        ins.run(day, symbol, h.horizon, PROJECTION_RECORD_RULES, h.targetDate, spot, widthFrom, h.q10, h.q25, h.q75, h.q90, nowMs);
      }
    });
    tx();
  } catch (e) {
    console.warn("[projectionRecord] save failed:", (e as Error).message);
  }
}

/** Grade this ticker's rows whose target date has a settled close in `closes` (New York date -> close). Never throws. */
export function gradeProjections(symbol: string, closes: Readonly<Record<string, number>>, nowMs: number = Date.now()): void {
  if (!ready) return;
  try {
    const due = sqlite.prepare(`SELECT day, horizon, target_date, spot, q10, q25, q75, q90 FROM stock_projection_log WHERE symbol = ? AND rules = ? AND graded_ms IS NULL`).all(symbol, PROJECTION_RECORD_RULES) as Array<{ day: string; horizon: number; target_date: string; spot: number; q10: number; q25: number; q75: number; q90: number }>;
    if (!due.length) return;
    const set = sqlite.prepare(`UPDATE stock_projection_log SET close = ?, in80 = ?, in50 = ?, graded_ms = ? WHERE day = ? AND symbol = ? AND horizon = ? AND rules = ?`);
    for (const r of due) {
      const close = closes[r.target_date];
      if (close == null) continue;
      // A split between the save and the target puts the close in different prices: closed, not counted.
      if (looksLikeSplit(r.spot, close)) { set.run(close, null, null, nowMs, r.day, symbol, r.horizon, PROJECTION_RECORD_RULES); continue; }
      const g = gradeHorizon(r, close);
      if (g) set.run(close, g.in80 ? 1 : 0, g.in50 ? 1 : 0, nowMs, r.day, symbol, r.horizon, PROJECTION_RECORD_RULES);
    }
  } catch (e) {
    console.warn("[projectionRecord] grade failed:", (e as Error).message);
  }
}

/** The coverage record for one ticker and for every ticker saved. Null in the demo edition. */
export function projectionRecord(symbol: string): { ticker: string; all: string } | null {
  if (editionFromEnv() === "demo") return null;
  const none = { ticker: coverageLine(emptyCoverage(), symbol), all: coverageLine(emptyCoverage(), "every ticker saved") };
  if (!ready) return none;
  try {
    const rows = sqlite.prepare(`SELECT symbol, horizon, in80, in50 FROM stock_projection_log WHERE rules = ? AND graded_ms IS NOT NULL AND in80 IS NOT NULL`).all(PROJECTION_RECORD_RULES) as Array<{ symbol: string; horizon: number; in80: number; in50: number }>;
    const t = emptyCoverage(), all = emptyCoverage();
    for (const r of rows) {
      for (const c of r.symbol === symbol ? [t, all] : [all]) {
        const x = c[r.horizon]; if (!x) continue;
        x.graded++; if (r.in80) x.in80++; if (r.in50) x.in50++;
      }
    }
    return { ticker: coverageLine(t, symbol), all: coverageLine(all, "every ticker saved") };
  } catch { return none; }
}

let timer: ReturnType<typeof setInterval> | null = null;
let passDay = "";
/** Once each session, from 10:00 AM ET, build the projections of the short list so they are saved and graded. */
export function startProjectionRecord(build: (symbol: string) => Promise<{ state?: string } | null | undefined>): void {
  if (timer || editionFromEnv() === "demo") return;
  let running = false, doneDay = "";
  const done = new Set<string>();
  timer = setInterval(() => {
    const now = Date.now(), day = etDate(now), open = sessionOpenMs(day), close = sessionCloseMs(day);
    if (running || passDay === day || !isTradingDay(day) || open == null || close == null || now < open + 30 * 60_000 || now >= close) return;
    running = true;
    if (doneDay !== day) { doneDay = day; done.clear(); }
    void (async () => {
      try {
        // Only the tickers not yet read today: a ticker that keeps failing does not make the rest re-run.
        for (const s of PROJECTION_RECORD_SYMBOLS) { if (done.has(s)) continue; try { const r = await build(s); if (r && r.state === "ok") done.add(s); } catch { /* next tick */ } }
      } finally {
        if (done.size >= PROJECTION_RECORD_SYMBOLS.length) passDay = day;
        running = false;
      }
    })();
  }, 5 * 60_000);
  timer.unref?.();
}
