// server/outlookWindowRecord.ts
//
// The Outlook tab's week-by-week record (owner's review of 2026-12-20, R-O4), kept in SQLite; the rules are in
// shared/outlookWindowRecord.ts. Once a week, at the first read of a regular session from 9:35 AM ET, it saves each
// window's priced range and the nearest levels the Outlook picture draws, from the same two reads the tab makes (the
// 60-day $SPX chain audit and the level board) and through the same shared functions, so what is saved is what was
// shown. It grades them later from Schwab's settled daily $SPX bars. Read-only data: no message, no order.
// Off in the demo edition (its prices are made up). Never throws into a route.
import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate } from "../shared/exchangeCalendar";
import { dailyBarEtDate } from "../shared/macroCalendar";
import { collarLevels, type OutlookLevelIn } from "../shared/outlook";
import {
  boardReadyToSave, gradeLevel, gradeWindow, nextLookMs, outlookRecordView, saveDue, settledBars, standsAside, weekOf, weekRowsFrom,
  type AuditJson, type BoardJson, type DayBar, type LevelOutcome, type WhyCode, type OutlookRecordView, type WeekRecord,
} from "../shared/outlookWindowRecord";

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS outlook_weeks (
    week TEXT PRIMARY KEY,
    day TEXT NOT NULL,
    saved_ms INTEGER NOT NULL,
    spot REAL NOT NULL
  );
  CREATE TABLE IF NOT EXISTS outlook_week_windows (
    week TEXT NOT NULL,
    from_day TEXT NOT NULL,
    to_day TEXT NOT NULL,
    expiry TEXT NOT NULL,
    lo REAL NOT NULL,
    hi REAL NOT NULL,
    graded_close REAL,
    high REAL, high_day TEXT, low REAL, low_day TEXT,
    PRIMARY KEY (week, expiry)
  );
  CREATE TABLE IF NOT EXISTS outlook_week_levels (
    week TEXT NOT NULL,
    name TEXT NOT NULL,
    level_set TEXT NOT NULL,
    value REAL NOT NULL,
    side TEXT NOT NULL,
    outcome TEXT,
    reached_day TEXT,
    expiry TEXT,
    why TEXT,
    PRIMARY KEY (week, name, value)
  );
`);
// Columns added after the table's first form: added in place, so a table that already holds weeks keeps every row.
{
  const have = new Set((sqlite.prepare("PRAGMA table_info(outlook_week_levels)").all() as { name: string }[]).map((c) => c.name));
  for (const col of ["expiry", "why"]) if (!have.has(col)) sqlite.exec(`ALTER TABLE outlook_week_levels ADD COLUMN ${col} TEXT`);
}

const SYMBOL = "$SPX";
const isDemo = () => editionFromEnv() === "demo";
export const OFF_IN_DEMO = "the sample edition saves nothing";

function savedWeeks(): string[] {
  return (sqlite.prepare("SELECT week FROM outlook_weeks").all() as { week: string }[]).map((r) => r.week);
}

export type SaveTry = "saved" | "not due" | "off" | "engines busy" | "waiting for the option map" | "reads not current" | "failed";
let saving: Promise<SaveTry> | null = null;
/**
 * Saves this week's read when it is due, and says what happened. It stands aside while a flow engine is in a pass
 * (server/enginePasses.ts) until 11:00 AM ET, and waits for the board's option map before it asks for the chain, so neither costs a
 * chain read.
 */
export async function recordOutlookWeek(nowMs: number = Date.now()): Promise<SaveTry> {
  if (isDemo()) return "off";
  try {
    if (!saveDue(nowMs, savedWeeks())) return "not due";
    if (saving) return saving;
    saving = (async (): Promise<SaveTry> => {
      const { enginesInPass } = await import("./enginePasses");
      if (standsAside(enginesInPass(nowMs).length > 0, nowMs)) return "engines busy";
      const { buildDeskBoard } = await import("./deskBoard");
      const board = await buildDeskBoard(nowMs) as unknown as BoardJson;
      if (!board) return "failed";
      if (!boardReadyToSave(board, nowMs)) return "waiting for the option map";
      const { internalJson } = await import("./internalApi");
      const audit = await internalJson<AuditJson>(`/api/chain-audit?symbol=${encodeURIComponent(SYMBOL)}&dte=60`);
      if (!audit) return "failed";
      // The collar's live strikes, as the page lists them; a failed read leaves them out of this week's save.
      let collar: OutlookLevelIn[] = [];
      try { collar = collarLevels((await (await import("./jpmCollar")).buildJPMCollarSnapshot()).current as any).levels; } catch { collar = []; }
      const rows = weekRowsFrom(audit, board, nowMs, collar);
      if (!rows) return "reads not current";
      const day = etDate(nowMs), week = weekOf(day);
      const tx = sqlite.transaction(() => {
        const r = sqlite.prepare("INSERT OR IGNORE INTO outlook_weeks (week, day, saved_ms, spot) VALUES (?, ?, ?, ?)").run(week, day, nowMs, rows.spot);
        if (!r.changes) return false;
        const w = sqlite.prepare("INSERT OR IGNORE INTO outlook_week_windows (week, from_day, to_day, expiry, lo, hi) VALUES (?, ?, ?, ?, ?, ?)");
        for (const x of rows.windows) w.run(week, x.from, x.to, x.expiry, x.lo, x.hi);
        const l = sqlite.prepare("INSERT OR IGNORE INTO outlook_week_levels (week, name, level_set, value, side, expiry) VALUES (?, ?, ?, ?, ?, ?)");
        for (const x of rows.levels) l.run(week, x.name, x.set, x.value, x.side, x.expiry);
        return true;
      });
      return (tx() as boolean) ? "saved" : "not due";
    })().catch((): SaveTry => "failed").finally(() => { saving = null; });
    return saving;
  } catch {
    return "failed";
  }
}

function readWeeks(): WeekRecord[] {
  const weeks = sqlite.prepare("SELECT week, day, saved_ms, spot FROM outlook_weeks ORDER BY week ASC").all() as any[];
  const wins = sqlite.prepare("SELECT * FROM outlook_week_windows ORDER BY expiry ASC").all() as any[];
  const lvls = sqlite.prepare("SELECT * FROM outlook_week_levels ORDER BY value DESC").all() as any[];
  return weeks.map((w) => ({
    save: { week: w.week, day: w.day, savedMs: w.saved_ms, spot: w.spot },
    windows: wins.filter((x) => x.week === w.week).map((x) => ({
      week: x.week, from: x.from_day, to: x.to_day, expiry: x.expiry, lo: x.lo, hi: x.hi,
      grade: x.graded_close == null ? null : { close: x.graded_close, high: x.high, highDay: x.high_day, low: x.low, lowDay: x.low_day },
    })),
    levels: lvls.filter((x) => x.week === w.week).map((x) => ({
      week: x.week, name: x.name, set: x.level_set, value: x.value, side: x.side, expiry: x.expiry ?? null,
      grade: x.outcome == null ? null : { outcome: x.outcome as LevelOutcome, reachedDay: x.reached_day, ...(x.why ? { why: x.why as WhyCode } : {}) },
    })),
  }));
}

/** Grades every open row the settled bars now cover. `bars` were read at `readAtMs`. Returns how many rows it graded. */
export function gradeOutlookWeeks(bars: readonly DayBar[], readAtMs: number): number {
  const settled = settledBars(bars, readAtMs);
  let n = 0;
  const gw = sqlite.prepare("UPDATE outlook_week_windows SET graded_close = ?, high = ?, high_day = ?, low = ?, low_day = ? WHERE week = ? AND expiry = ? AND graded_close IS NULL");
  const gl = sqlite.prepare("UPDATE outlook_week_levels SET outcome = ?, reached_day = ?, why = ? WHERE week = ? AND name = ? AND value = ? AND outcome IS NULL");
  for (const w of readWeeks()) {
    for (const r of w.windows) {
      if (r.grade) continue;
      const g = gradeWindow(r, w.save.day, settled);
      if (g) n += gw.run(g.close, g.high, g.highDay, g.low, g.lowDay, w.save.week, r.expiry).changes;
    }
    for (const l of w.levels) {
      if (l.grade) continue;
      const g = gradeLevel(l, w.save.day, settled);
      if (g) n += gl.run(g.outcome, g.reachedDay, g.why ?? null, w.save.week, l.name, l.value).changes;
    }
  }
  return n;
}

const GRADE_EVERY_MS = 30 * 60_000;
let lastGradeTry = 0;
async function gradeIfDue(nowMs: number): Promise<void> {
  if (nowMs - lastGradeTry < GRADE_EVERY_MS) return;
  const open = sqlite.prepare("SELECT (SELECT COUNT(*) FROM outlook_week_windows WHERE graded_close IS NULL) + (SELECT COUNT(*) FROM outlook_week_levels WHERE outcome IS NULL) AS n").get() as { n: number };
  if (!open.n) return;
  lastGradeTry = nowMs;
  const { getPriceHistory } = await import("./schwab");
  const { settledEndDateMs } = await import("./dailyBarsSettled");
  const ph = await getPriceHistory(SYMBOL, "month", 3, "daily", 1, false, { endDateMs: settledEndDateMs(nowMs) });
  if (!ph.candles?.length || ph.stale) return;
  const bars: DayBar[] = ph.candles.map((c) => ({ date: dailyBarEtDate(c.datetime, etDate), high: c.high, low: c.low, close: c.close }));
  gradeOutlookWeeks(bars, ph.asOfMs ?? nowMs);
}

/** The record for the card. Also the place a due save and a due grading pass start; neither holds the answer up. */
export async function getOutlookRecord(nowMs: number = Date.now()): Promise<OutlookRecordView> {
  if (isDemo()) return outlookRecordView([], OFF_IN_DEMO);
  void recordOutlookWeek(nowMs);
  try { await gradeIfDue(nowMs); } catch { /* graded on a later read */ }
  try { return outlookRecordView(readWeeks()); } catch { return outlookRecordView([], "the record's tables could not be read"); }
}

// One look every 5 minutes while a save is due, so a week is saved even when nobody opens the tab. A look that stands
// aside (a flow engine in a pass, the option map not ready) costs no chain read and is not counted; at most three chain
// reads a session are spent this way (the chain audit is held 30 seconds, the board for its own hold). After a look that
// met a pass the next one comes 37 seconds later, and from 11:00 AM ET the save no longer stands aside.
const TRIES_A_SESSION = 3;
let timer: ReturnType<typeof setTimeout> | null = null;
let tries: { day: string; n: number } = { day: "", n: 0 };
let logged = "";
/** One look: the outcome, with the reason logged once a day for each kind of wait or failure. */
async function look(now: number): Promise<SaveTry> {
  if (!saveDue(now, savedWeeks())) return "not due";
  const day = etDate(now);
  if (tries.day !== day) tries = { day, n: 0 };
  if (tries.n >= TRIES_A_SESSION) return "not due";
  const r = await recordOutlookWeek(now);
  if (r === "reads not current" || r === "failed") tries.n++;
  if (r !== "not due" && logged !== `${day}|${r}`) { logged = `${day}|${r}`; console.log(`[outlookWeekRecord] week of ${weekOf(day)}: ${r}`); }
  return r;
}
export function startOutlookWeekRecorder(): void {
  if (timer || isDemo()) return;
  const next = (ms: number) => {
    timer = setTimeout(() => { look(Date.now()).catch((): SaveTry => "failed").then((r) => next(nextLookMs(r))); }, ms);
    timer.unref?.();
  };
  next(nextLookMs("not due"));
}
