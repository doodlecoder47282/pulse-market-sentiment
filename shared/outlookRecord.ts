// A measured record for the chart Outlook card's lean (bullish / bearish / no lean).
//
// What is recorded: the FIRST lean the card worked out for a ticker during a regular session, with the
// price at that moment. One row per ticker per trading day; later reads that day change nothing.
// How it is graded: against the close of the next completed session. A bullish lean is right when that
// close is above the price at the read; a bearish lean is right when it is below. A close exactly at the
// read price is counted as not right. A day with no lean is counted and never graded.
// What it is not: a record of every day (a row exists only for days the card was opened in the session),
// and not a comparison with how often the ticker simply rose.

import { etDate, sessionCloseMs, type IsoDate } from "./exchangeCalendar";

export type LeanDirection = "BULL" | "BEAR" | "NEUTRAL";

export interface LeanRow {
  ticker: string;
  day: IsoDate;
  readMs: number;
  direction: LeanDirection;
  score: number;
  spot: number;
  gradedDay: IsoDate | null;
  gradedClose: number | null;
}

export interface DailyBar { t: number; close: number }

/** Graded leans needed before a percentage is shown; under it the card gives counts only. Hand-set. */
export const LEAN_RECORD_MIN_GRADED = 20;

export function validLeanRead(x: { direction: unknown; score: unknown; spot: unknown }): boolean {
  return (x.direction === "BULL" || x.direction === "BEAR" || x.direction === "NEUTRAL")
    && typeof x.score === "number" && Number.isFinite(x.score)
    && typeof x.spot === "number" && Number.isFinite(x.spot) && x.spot > 0;
}

/**
 * The close a row is graded against: the first daily bar dated after the read day whose session has
 * finished. A bar for a session still open is today's running price, not a close, and is not used.
 */
export function closeToGradeAgainst(day: IsoDate, bars: readonly DailyBar[], nowMs: number): { day: IsoDate; close: number } | null {
  let best: { day: IsoDate; close: number } | null = null;
  for (const b of bars) {
    if (!b || !Number.isFinite(b.t) || !Number.isFinite(b.close) || !(b.close > 0)) continue;
    const d = etDate(b.t * 1000);
    if (d <= day) continue;
    const closeMs = sessionCloseMs(d);
    if (closeMs == null || nowMs < closeMs) continue;
    if (best == null || d < best.day) best = { day: d, close: b.close };
  }
  return best;
}

export type LeanOutcome = "right" | "not right" | "pending" | "no lean";

export function leanOutcome(r: Pick<LeanRow, "direction" | "spot" | "gradedClose">): LeanOutcome {
  if (r.direction === "NEUTRAL") return "no lean";
  if (r.gradedClose == null) return "pending";
  if (r.direction === "BULL") return r.gradedClose > r.spot ? "right" : "not right";
  return r.gradedClose < r.spot ? "right" : "not right";
}

export interface LeanSide { graded: number; right: number }
export interface LeanRecordSummary {
  ticker: string;
  days: number;
  noLeanDays: number;
  pending: number;
  graded: number;
  right: number;
  bullish: LeanSide;
  bearish: LeanSide;
  firstDay: IsoDate | null;
  /** One line for the card. Counts always; a percentage only from LEAN_RECORD_MIN_GRADED graded leans. */
  sentence: string;
  basis: string;
}

export const LEAN_RECORD_BASIS =
  "The first lean each session the card was opened, graded against the next session's close: bullish is right when that close is above the price at the read, bearish when below. Days the card was not opened in the session are not in the record, and it is not compared with how often the ticker simply rose.";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function summarizeLeanRecord(ticker: string, rows: readonly LeanRow[]): LeanRecordSummary {
  const bullish: LeanSide = { graded: 0, right: 0 };
  const bearish: LeanSide = { graded: 0, right: 0 };
  let noLeanDays = 0, pending = 0, firstDay: IsoDate | null = null;
  for (const r of rows) {
    if (firstDay == null || r.day < firstDay) firstDay = r.day;
    const o = leanOutcome(r);
    if (o === "no lean") { noLeanDays++; continue; }
    if (o === "pending") { pending++; continue; }
    const side = r.direction === "BULL" ? bullish : bearish;
    side.graded++;
    if (o === "right") side.right++;
  }
  const graded = bullish.graded + bearish.graded;
  const right = bullish.right + bearish.right;
  let sentence: string;
  if (rows.length === 0) {
    sentence = "Not measured yet: no lean has been recorded for this ticker. One is recorded the first time this card is opened in a session.";
  } else if (graded === 0) {
    const parts = [plural(rows.length, "session", "sessions") + " recorded"];
    if (noLeanDays > 0) parts.push(`${noLeanDays} with no lean`);
    if (pending > 0) parts.push(`${pending} waiting for the next close`);
    sentence = `Not measured yet: ${parts.join(", ")}, none graded.`;
  } else {
    const head = graded >= LEAN_RECORD_MIN_GRADED
      ? `Lean record: right ${right} of ${graded} (${Math.round((right / graded) * 100)}%)`
      : `Lean record: right ${right} of ${graded}, too few to read (a percentage is shown from ${LEAN_RECORD_MIN_GRADED})`;
    const sides: string[] = [];
    if (bullish.graded > 0) sides.push(`bullish ${bullish.right} of ${bullish.graded}`);
    if (bearish.graded > 0) sides.push(`bearish ${bearish.right} of ${bearish.graded}`);
    const tail: string[] = [];
    if (noLeanDays > 0) tail.push(`${plural(noLeanDays, "session", "sessions")} with no lean`);
    if (pending > 0) tail.push(`${pending} waiting for the next close`);
    sentence = `${head}: ${sides.join(", ")}${tail.length ? `; ${tail.join(", ")}` : ""}.`;
  }
  return { ticker, days: rows.length, noLeanDays, pending, graded, right, bullish, bearish, firstDay, sentence, basis: LEAN_RECORD_BASIS };
}
