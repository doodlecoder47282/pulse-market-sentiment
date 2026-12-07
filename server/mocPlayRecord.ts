// server/mocPlayRecord.ts
//
// The Trade Desk picker's plays, saved and graded (rules: shared/mocPlay.ts). The first brief in a regular
// session that prints a play (before the last entry time, its level inside the move options price for the
// time left) is saved; after the close it is graded from the S&P 500 index's 5-minute bars. Rows saved under
// an earlier rules version stay in the table and are still graded (the grading rule did not change), but the
// record line counts only the current version and says how many earlier rows it leaves out. A setup whose trigger is not a price level is saved as
// "not gradable" so the record can count it. Off in the demo edition. Read-only: no message, no order.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isTradingDay, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { playGradeDue, playTooOld } from "../shared/playRecord";
import { NO_NEW_ENTRY_MINUTES } from "../shared/mocBrief";
import { gradeMocPlay, mocRecordLine, playAheadOfSpot, validMocPlay, MOC_RULES_VERSION, type MocBar, type MocPlay } from "../shared/mocPlay";
import { getPriceHistory } from "./schwab";

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS moc_plays (
    day TEXT NOT NULL,
    saved_ms INTEGER NOT NULL,
    rules INTEGER NOT NULL,
    type TEXT NOT NULL,
    direction TEXT NOT NULL,
    kind TEXT,
    entry REAL,
    stop REAL,
    target REAL,
    spot REAL,
    outcome TEXT,
    fill REAL,
    exit_px REAL,
    points REAL,
    graded_ms INTEGER,
    PRIMARY KEY (day, rules)
  );
`);

type Row = { day: string; saved_ms: number; rules: number; type: string; direction: string; kind: string | null; entry: number | null; stop: number | null; target: number | null; spot: number | null; outcome: string | null; points: number | null };

/**
 * Saves the day's play: the first brief built in a regular session before the cutoff, one a day.
 * `play` is null for a setup whose trigger is not a price level; `label` names it either way.
 */
export function saveMocPlay(label: { type: string; direction: string }, play: MocPlay | null, spot: number, nowMs: number = Date.now(), move: number | null = null): void {
  try {
    if (editionFromEnv() === "demo") return;
    const day = etDate(nowMs), open = sessionOpenMs(day), close = sessionCloseMs(day);
    if (!isTradingDay(day) || open == null || close == null) return;
    // From 9:45 AM ET, once the day's levels are built from the session's own quotes, to the cutoff.
    if (nowMs < open + 15 * 60_000 || nowMs > close - NO_NEW_ENTRY_MINUTES * 60_000) return;
    const ok = play != null && validMocPlay(play) && playAheadOfSpot(play, spot, move);
    sqlite.prepare("INSERT OR IGNORE INTO moc_plays (day, saved_ms, rules, type, direction, kind, entry, stop, target, spot, outcome) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(day, nowMs, MOC_RULES_VERSION, label.type, label.direction, ok ? play!.kind : null, ok ? play!.entry : null, ok ? play!.stop : null, ok ? play!.target : null, Number.isFinite(spot) ? spot : null, ok ? null : "not gradable");
  } catch { /* the record never breaks the brief */ }
}

let _lastGradeMs = 0;
/** Grades any saved play whose session has closed. At most one bar request every ten minutes. */
export async function gradeMocPlays(nowMs: number = Date.now()): Promise<void> {
  try {
    const due = (sqlite.prepare("SELECT * FROM moc_plays WHERE outcome IS NULL ORDER BY day").all() as Row[]).filter((r) => playGradeDue(r.day, nowMs));
    if (!due.length || nowMs - _lastGradeMs < 10 * 60_000) return;
    _lastGradeMs = nowMs;
    const resp: any = await getPriceHistory("$SPX", "day", 10, "minute", 5);
    const dataMs = typeof resp?.asOfMs === "number" ? resp.asOfMs : 0;
    const bars: MocBar[] = (resp?.candles ?? []).map((c: any) => ({ t: Math.floor(Number(c.datetime) / 1000), open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close) }));
    const set = sqlite.prepare("UPDATE moc_plays SET outcome = ?, fill = ?, exit_px = ?, points = ?, graded_ms = ? WHERE day = ? AND rules = ? AND outcome IS NULL");
    for (const r of due) {
      if (!playGradeDue(r.day, dataMs)) continue; // the bars must have been read after that session settled
      const close = sessionCloseMs(r.day);
      const play: MocPlay = { type: r.type, direction: r.direction as "long" | "short", kind: r.kind as "touch" | "close-through", entry: r.entry as number, stop: r.stop as number, target: r.target };
      const g = close == null ? null : gradeMocPlay(play, bars, r.saved_ms, close - NO_NEW_ENTRY_MINUTES * 60_000, close);
      if (g) set.run(g.outcome, g.fill, g.exit, g.points, nowMs, r.day, r.rules);
      else if (playTooOld(r.day, nowMs)) set.run("not graded", null, null, null, nowMs, r.day, r.rules);
    }
  } catch { /* next time */ }
}

/** The record line for the brief, and today's saved play when there is one. */
export function mocRecord(nowMs: number = Date.now()): { line: string; today: Row | null } {
  try {
    const all = sqlite.prepare("SELECT * FROM moc_plays WHERE rules = ? ORDER BY day").all(MOC_RULES_VERSION) as Row[];
    const earlier = (sqlite.prepare("SELECT COUNT(*) AS n FROM moc_plays WHERE rules < ?").get(MOC_RULES_VERSION) as { n: number } | undefined)?.n ?? 0;
    return { line: mocRecordLine(all as any, earlier), today: all.find((r) => r.day === etDate(nowMs)) ?? null };
  } catch { return { line: mocRecordLine([]), today: null }; }
}
