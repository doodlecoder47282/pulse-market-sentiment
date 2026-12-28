// server/modelsRecord.ts
//
// The Models tab's saved priced paths and levels (rules: shared/modelsRecord.ts), the only rows the weekly record adds a
// store for. The database is passed in, so the same code runs on an in-memory one in the tests, and it imports no server
// module. It asks for nothing itself: the paths come from the answer the tab was just given, the levels from the model
// build already made. A day nobody opens the tab in the morning has no row, and none is made up for it.
import { etClock, etDate, isTradingDay, nextTradingDay, sessionCloseMs } from "../shared/exchangeCalendar";
import { etTimeLabel } from "../shared/etTime";
import { settledBars, weekOf, type DayBar } from "../shared/outlookWindowRecord";
import { modelLevelTagFor } from "../shared/modelLevelWords";
import { levelLabel } from "../shared/levelPlainName";
import { fullDate } from "../shared/fullDate";
import { MARK_NAME, type PricedPath } from "../shared/pricedPaths";
import { PATH_BARS, SAVE_UNTIL_MIN, WEEKS_SET, saveWindowOpen, weeksRecordLine, weeksToSave, levelRecordSet, gradeLevelTo, gradePath, levelsToSave, pathToSave, readsShared, type ModelsJson, type ModelsView } from "../shared/modelsRecord";
import type { LevelOutcome, RangeOutcome, RangeRow, RecordRow } from "../shared/weeklyRecord";
import type { TrialSession } from "./forecastTrial";

/** What both better-sqlite3 and node:sqlite have. */
export interface RecordDb { exec(sql: string): unknown; prepare(sql: string): { all(...p: any[]): unknown[]; get(...p: any[]): unknown; run(...p: any[]): { changes: number | bigint } } }

const DDL = `
  CREATE TABLE IF NOT EXISTS models_path_record (
    day TEXT NOT NULL,             -- the session saved in (New York date)
    symbol TEXT NOT NULL,          -- SPX, SPY, QQQ, IWM or NDX
    for_day TEXT NOT NULL,         -- the date whose close the lines are about
    saved_ms INTEGER NOT NULL,
    quoted_ms INTEGER NOT NULL,    -- when Schwab quoted the chain
    spot REAL NOT NULL,
    lower REAL NOT NULL, base REAL NOT NULL, upper REAL NOT NULL,
    close REAL, outcome TEXT, why TEXT,
    PRIMARY KEY (day, symbol, for_day)
  );
  CREATE TABLE IF NOT EXISTS models_level_record (
    view TEXT NOT NULL,            -- daily, weekly, monthly or quarterly
    end_day TEXT NOT NULL,         -- the view's end date: one save for each
    kind TEXT NOT NULL,            -- the model's key for the level; its name is looked up when read
    price REAL NOT NULL,
    own INTEGER NOT NULL,          -- 1: the model's own ceiling or floor, not the Signals map's
    side TEXT NOT NULL,
    day TEXT NOT NULL, saved_ms INTEGER NOT NULL, spot REAL NOT NULL,
    outcome TEXT, reached_day TEXT, maybe INTEGER NOT NULL DEFAULT 0, why TEXT,
    PRIMARY KEY (view, end_day, kind, price)
  );
  CREATE TABLE IF NOT EXISTS models_weeks_record (
    week TEXT NOT NULL,            -- the Monday of the week it was saved in: one save a week
    for_day TEXT NOT NULL,         -- the session whose close the range is about
    day TEXT NOT NULL, saved_ms INTEGER NOT NULL,
    chain_ms INTEGER NOT NULL,     -- when the option chain behind the width was read
    spot REAL NOT NULL, lower REAL NOT NULL, upper REAL NOT NULL,
    close REAL, outcome TEXT, why TEXT,
    PRIMARY KEY (week, for_day)
  );
  CREATE TABLE IF NOT EXISTS models_weeks_start (id INTEGER PRIMARY KEY CHECK (id = 1), since TEXT NOT NULL);
`;
interface WeeksDb { week: string; for_day: string; day: string; saved_ms: number; chain_ms: number; spot: number; lower: number; upper: number; close: number | null; outcome: string | null; why: string | null }

interface PathDb { day: string; symbol: string; for_day: string; saved_ms: number; quoted_ms: number; spot: number; lower: number; base: number; upper: number; close: number | null; outcome: string | null; why: string | null }
interface LevelDb { view: ModelsView; end_day: string; kind: string; price: number; own: number; side: "above" | "below" | "at"; day: string; saved_ms: number; spot: number; outcome: string | null; reached_day: string | null; maybe: number; why: string | null; chain: string | null }

/** Points a saved SPX price may sit outside the bars around its quote. */
export const PRICE_SLACK = 1;

export function createModelsRecord(db: RecordDb) {
  db.exec(DDL);
  // The chain a view's levels were counted on; null on every row saved before December 28, 2026 (SPY, converted).
  try { db.exec("ALTER TABLE models_level_record ADD COLUMN chain TEXT"); } catch { /* the column is there */ }
  const all = <T>(sql: string, ...p: any[]) => db.prepare(sql).all(...p) as T[];
  const paths = () => all<PathDb>("SELECT * FROM models_path_record ORDER BY day, symbol, for_day");
  const levels = () => all<LevelDb>("SELECT * FROM models_level_record ORDER BY end_day, view, price DESC");
  const once = (work: () => number): number => {
    db.exec("BEGIN");
    try { const n = work(); db.exec("COMMIT"); return n; } catch (e) { db.exec("ROLLBACK"); throw e; }
  };

  /** Saves each symbol's first current read of the morning. Returns the rows written. */
  function savePaths(reply: { paths: readonly PricedPath[] }, nowMs: number): number {
    const day = etDate(nowMs);
    const have = new Set(all<{ symbol: string }>("SELECT DISTINCT symbol FROM models_path_record WHERE day = ?", day).map((r) => r.symbol));
    const due = reply.paths.flatMap((p) => { const s = have.has(p.name) ? null : pathToSave(p, nowMs); return s ? [{ p, s }] : []; });
    if (!due.length) return 0;
    return once(() => {
      const ins = db.prepare("INSERT OR IGNORE INTO models_path_record (day, symbol, for_day, saved_ms, quoted_ms, spot, lower, base, upper) VALUES (?,?,?,?,?,?,?,?,?)");
      let n = 0;
      for (const { p, s } of due) for (const m of s.marks) n += Number(ins.run(day, p.name, m.date, nowMs, p.priceAsOfMs, s.spot, m.lower, m.base, m.upper).changes);
      return n;
    });
  }

  /** Saves each view's levels once for its end date. Returns the rows written. */
  function saveLevels(m: ModelsJson | null, nowMs: number): number {
    const have = new Set(all<{ k: string }>("SELECT DISTINCT view || '|' || end_day AS k FROM models_level_record").map((r) => r.k));
    const due = levelsToSave(m, nowMs).filter((l) => !have.has(`${l.view}|${l.endDay}`));
    if (!due.length) return 0;
    return once(() => {
      const ins = db.prepare("INSERT OR IGNORE INTO models_level_record (view, end_day, kind, price, own, side, day, saved_ms, spot, chain) VALUES (?,?,?,?,?,?,?,?,?,?)");
      let n = 0;
      for (const l of due) n += Number(ins.run(l.view, l.endDay, l.kind, l.price, l.own ? 1 : 0, l.side, etDate(nowMs), nowMs, l.spot, l.chain).changes);
      return n;
    });
  }

  const weekRows = () => all<WeeksDb>("SELECT * FROM models_weeks_record ORDER BY week, for_day");
  /** Whether this week's 13-week path is still to save at `nowMs`. The first call keeps the day the record starts. */
  function weeksDue(nowMs: number): boolean {
    const today = etDate(nowMs), close = sessionCloseMs(today);
    // The first day a save can still happen on.
    const from = isTradingDay(today) && close != null && etClock(nowMs).minutes < SAVE_UNTIL_MIN ? today : nextTradingDay(today);
    db.prepare("INSERT OR IGNORE INTO models_weeks_start (id, since) VALUES (1, ?)").run(from);
    return saveWindowOpen(nowMs) && !all("SELECT 1 FROM models_weeks_record WHERE week = ? LIMIT 1", weekOf(today)).length;
  }
  /** Saves the week's 13 ranges, once. Returns why nothing was saved, or null. */
  function saveWeeks(m: ModelsJson | null, nowMs: number): string | null {
    if (!weeksDue(nowMs)) return "not due";
    const t = weeksToSave(m, nowMs);
    if (!t.ok) return t.why;
    once(() => {
      const ins = db.prepare("INSERT OR IGNORE INTO models_weeks_record (week, for_day, day, saved_ms, chain_ms, spot, lower, upper) VALUES (?,?,?,?,?,?,?,?)"), day = etDate(nowMs);
      for (const w of t.save.weeks) ins.run(weekOf(day), w.endDay, day, nowMs, t.save.chainMs, t.save.spot, w.lower, w.upper);
      return t.save.weeks.length;
    });
    return null;
  }
  const weeksOut = (): RangeRow[] => weekRows().map((r) => ({
    kind: "range", tab: "Models", set: WEEKS_SET, symbol: "SPX", name: `range to ${fullDate(r.for_day)}`, savedMs: r.saved_ms, savedDay: r.day, lo: r.lower, hi: r.upper, forDay: r.for_day, outcome: r.outcome as RangeOutcome | null, why: r.why,
  }));
  /** The path's own record, for its Details. */
  function weeksLine(nowMs: number): string {
    const last = weekRows().pop(), since = (db.prepare("SELECT since FROM models_weeks_start WHERE id = 1").get() as { since: string } | undefined)?.since ?? null;
    return weeksRecordLine(weeksOut(), since, last ? { savedMs: last.saved_ms, chainMs: last.chain_ms } : null, etTimeLabel, nowMs);
  }

  /** The bar symbols with an ungraded row whose date is before today, or today once `settledToday`. */
  function due(nowMs: number, settledToday: boolean): string[] {
    const today = etDate(nowMs), past = settledToday ? "<=" : "<";
    const out = new Set(all<{ symbol: string }>(`SELECT DISTINCT symbol FROM models_path_record WHERE outcome IS NULL AND for_day ${past} ?`, today).map((r) => PATH_BARS[r.symbol]));
    if (all(`SELECT 1 FROM models_weeks_record WHERE outcome IS NULL AND for_day ${past} ? LIMIT 1`, today).length) out.add(PATH_BARS.SPX);
    if (all(`SELECT 1 FROM models_level_record WHERE outcome IS NULL AND end_day ${past} ? LIMIT 1`, today).length) out.add(PATH_BARS.SPX);
    return [...out].filter(Boolean);
  }

  /** Grades one symbol's open rows from its daily bars, read at `readAtMs`. A grade is final. Returns the rows graded. */
  function grade(barSymbol: string, bars: readonly DayBar[], readAtMs: number): number {
    const settled = settledBars(bars, readAtMs);
    if (!settled.length) return 0;
    return once(() => {
      let n = 0;
      const gp = db.prepare("UPDATE models_path_record SET close = ?, outcome = ?, why = ? WHERE day = ? AND symbol = ? AND for_day = ? AND outcome IS NULL");
      for (const r of paths()) {
        if (r.outcome != null || PATH_BARS[r.symbol] !== barSymbol) continue;
        const g = gradePath({ date: r.for_day, spot: r.spot, lower: r.lower, upper: r.upper }, settled);
        if (g) n += Number(gp.run(g.close, g.outcome, g.why, r.day, r.symbol, r.for_day).changes);
      }
      if (barSymbol !== PATH_BARS.SPX) return n;
      const gw = db.prepare("UPDATE models_weeks_record SET close = ?, outcome = ?, why = ? WHERE week = ? AND for_day = ? AND outcome IS NULL");
      for (const r of weekRows()) {
        if (r.outcome != null) continue;
        const g = gradePath({ date: r.for_day, spot: r.spot, lower: r.lower, upper: r.upper }, settled);
        if (g) n += Number(gw.run(g.close, g.outcome, g.why, r.week, r.for_day).changes);
      }
      const gl = db.prepare("UPDATE models_level_record SET outcome = ?, reached_day = ?, maybe = ?, why = ? WHERE view = ? AND end_day = ? AND kind = ? AND price = ? AND outcome IS NULL");
      for (const l of levels()) {
        if (l.outcome != null) continue;
        const g = gradeLevelTo(l, l.day, l.end_day, settled);
        if (g) n += Number(gl.run(g.outcome, g.reachedDay, g.maybe ? 1 : 0, g.why, l.view, l.end_day, l.kind, l.price).changes);
      }
      return n;
    });
  }

  /** Where a saved level was read: the model's own count, the Signals map (Today and Week), or a Month or 3 Months view, which has no such source. */
  const sourceOf = (l: { view: ModelsView; own: number }) => (l.own ? { own: ["ceiling", "floor"] } : readsShared(l.view) ? { shared: ["ceiling", "floor"], own: [] } : null);

  /** The rows in the weekly record's shape. Names come from the shared tables at the time of reading. */
  function rows(): RecordRow[] {
    return [
      ...weeksOut(),
      ...paths().map((r): RecordRow => ({
        kind: "range", tab: "Models", set: "priced paths", symbol: r.symbol, name: `${MARK_NAME.lower} to ${MARK_NAME.upper}, ${fullDate(r.for_day)}`,
        savedMs: r.saved_ms, savedDay: r.day, lo: r.lower, hi: r.upper, forDay: r.for_day, outcome: r.outcome as RangeOutcome | null, why: r.why,
      })),
      ...levels().map((l): RecordRow => ({
        kind: "level", tab: "Models", set: levelRecordSet(l.view, l.chain), symbol: "SPX", name: levelLabel(modelLevelTagFor(l.kind, sourceOf(l))).toLowerCase(),
        savedMs: l.saved_ms, savedDay: l.day, value: l.price, outcome: l.outcome as LevelOutcome | null, reachedDay: l.reached_day, maybe: l.maybe === 1, why: l.why,
      })),
    ];
  }

  const asTrial = (r: PathDb): Omit<TrialSession, "close"> => ({ day: r.day, savedMs: r.saved_ms, quotedMs: r.quoted_ms, spot: r.spot, option: { lower: r.lower, base: r.base, upper: r.upper } });
  /**
   * Whether a saved SPX price was the index's at the time it says: inside the range of the stored minute bars around the
   * quote (the minute before to the minute after), a point either way. Null where one of the three is not stored: not checked. A price
   * stamped earlier than it was read would hold part of the day's move, which no test of a model can see.
   */
  function priceChecks(r: PathDb): boolean | null {
    const from = Math.floor(r.quoted_ms / 60_000) * 60_000 - 60_000;
    let b: Array<{ t: number; h: number; l: number }> = [];
    try { b = all("SELECT t, h, l FROM index_minute_bars WHERE symbol = '$SPX' AND t >= ? AND t <= ?", from, from + 120_000); } catch { /* no table yet */ }
    // All three minutes, or none: a range with one of them missing could call an honest price wrong.
    return new Set(b.map((x) => x.t)).size === 3 ? r.spot >= Math.min(...b.map((x) => x.l)) - PRICE_SLACK && r.spot <= Math.max(...b.map((x) => x.h)) + PRICE_SLACK : null;
  }

  /** The SPX mornings with their own session's settled close: what a forecast is judged on (server/forecastTrial.ts). */
  function trial(nowMs: number): { record: TrialSession[]; today: Omit<TrialSession, "close"> | null; unchecked: number; mismatched: number } {
    const own = all<PathDb>("SELECT * FROM models_path_record WHERE symbol = 'SPX' AND for_day = day ORDER BY day");
    const now = own.find((r) => r.day === etDate(nowMs) && priceChecks(r) !== false);
    const graded = own.filter((r) => r.close != null && (r.outcome === "inside" || r.outcome === "outside")).map((r) => ({ r, fits: priceChecks(r) }));
    return {
      record: graded.filter((x) => x.fits !== false).map(({ r }) => ({ ...asTrial(r), close: r.close as number })), today: now ? asTrial(now) : null,
      unchecked: graded.filter((x) => x.fits == null).length, mismatched: graded.filter((x) => x.fits === false).length,
    };
  }

  return { savePaths, saveLevels, weeksDue, saveWeeks, weeksLine, due, grade, rows, trial };
}
export type ModelsRecord = ReturnType<typeof createModelsRecord>;
