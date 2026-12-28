// server/modelsRecord.ts
//
// The Models tab's saved priced paths and levels (rules: shared/modelsRecord.ts), the only rows the weekly record adds a
// store for. The database is passed in, so the same code runs on an in-memory one in the tests, and it imports no server
// module. It asks for nothing itself: the paths come from the answer the tab was just given, the levels from the model
// build already made. A day nobody opens the tab in the morning has no row, and none is made up for it.
import { etDate } from "../shared/exchangeCalendar";
import { settledBars, type DayBar } from "../shared/outlookWindowRecord";
import { modelLevelTagFor } from "../shared/modelLevelWords";
import { levelLabel } from "../shared/levelPlainName";
import { fullDate } from "../shared/fullDate";
import { MARK_NAME, type PricedPath } from "../shared/pricedPaths";
import { PATH_BARS, VIEW_SET, gradeLevelTo, gradePath, levelsToSave, pathToSave, type ModelsJson, type ModelsView } from "../shared/modelsRecord";
import type { LevelOutcome, RangeOutcome, RecordRow } from "../shared/weeklyRecord";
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
`;

interface PathDb { day: string; symbol: string; for_day: string; saved_ms: number; quoted_ms: number; spot: number; lower: number; base: number; upper: number; close: number | null; outcome: string | null; why: string | null }
interface LevelDb { view: ModelsView; end_day: string; kind: string; price: number; own: number; side: "above" | "below" | "at"; day: string; saved_ms: number; spot: number; outcome: string | null; reached_day: string | null; maybe: number; why: string | null }

export function createModelsRecord(db: RecordDb) {
  db.exec(DDL);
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
      const ins = db.prepare("INSERT OR IGNORE INTO models_level_record (view, end_day, kind, price, own, side, day, saved_ms, spot) VALUES (?,?,?,?,?,?,?,?,?)");
      let n = 0;
      for (const l of due) n += Number(ins.run(l.view, l.endDay, l.kind, l.price, l.own ? 1 : 0, l.side, etDate(nowMs), nowMs, l.spot).changes);
      return n;
    });
  }

  /** The bar symbols with an ungraded row whose date is before today, or today once `settledToday`. */
  function due(nowMs: number, settledToday: boolean): string[] {
    const today = etDate(nowMs), past = settledToday ? "<=" : "<";
    const out = new Set(all<{ symbol: string }>(`SELECT DISTINCT symbol FROM models_path_record WHERE outcome IS NULL AND for_day ${past} ?`, today).map((r) => PATH_BARS[r.symbol]));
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
      const gl = db.prepare("UPDATE models_level_record SET outcome = ?, reached_day = ?, maybe = ?, why = ? WHERE view = ? AND end_day = ? AND kind = ? AND price = ? AND outcome IS NULL");
      for (const l of levels()) {
        if (l.outcome != null) continue;
        const g = gradeLevelTo(l, l.day, l.end_day, settled);
        if (g) n += Number(gl.run(g.outcome, g.reachedDay, g.maybe ? 1 : 0, g.why, l.view, l.end_day, l.kind, l.price).changes);
      }
      return n;
    });
  }

  /** The rows in the weekly record's shape. Names come from the shared tables at the time of reading. */
  function rows(): RecordRow[] {
    return [
      ...paths().map((r): RecordRow => ({
        kind: "range", tab: "Models", set: "priced paths", symbol: r.symbol, name: `${MARK_NAME.lower} to ${MARK_NAME.upper}, ${fullDate(r.for_day)}`,
        savedMs: r.saved_ms, savedDay: r.day, lo: r.lower, hi: r.upper, forDay: r.for_day, outcome: r.outcome as RangeOutcome | null, why: r.why,
      })),
      ...levels().map((l): RecordRow => ({
        kind: "level", tab: "Models", set: VIEW_SET[l.view], symbol: "SPX", name: levelLabel(modelLevelTagFor(l.kind, l.own ? { own: ["ceiling", "floor"] } : null)).toLowerCase(),
        savedMs: l.saved_ms, savedDay: l.day, value: l.price, outcome: l.outcome as LevelOutcome | null, reachedDay: l.reached_day, maybe: l.maybe === 1, why: l.why,
      })),
    ];
  }

  const asTrial = (r: PathDb): Omit<TrialSession, "close"> => ({ day: r.day, savedMs: r.saved_ms, quotedMs: r.quoted_ms, spot: r.spot, option: { lower: r.lower, base: r.base, upper: r.upper } });
  /** The SPX mornings with their own session's settled close: what a forecast is judged on (server/forecastTrial.ts). */
  function trial(nowMs: number): { record: TrialSession[]; today: Omit<TrialSession, "close"> | null } {
    const own = paths().filter((r) => r.symbol === "SPX" && r.for_day === r.day);
    const now = own.find((r) => r.day === etDate(nowMs));
    return { record: own.filter((r) => r.close != null && (r.outcome === "inside" || r.outcome === "outside")).map((r) => ({ ...asTrial(r), close: r.close as number })), today: now ? asTrial(now) : null };
  }

  return { savePaths, saveLevels, due, grade, rows, trial };
}
export type ModelsRecord = ReturnType<typeof createModelsRecord>;
