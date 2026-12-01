// A measured record for the chart Outlook card's lean (bullish / bearish / no lean).
//
// What is recorded: the lean at the FIRST read of a ticker's outlook in a regular session (by any client),
// with a live in-session price taken at that moment. One row per ticker per trading day; later reads that
// day change nothing. A read with no headline scored up or down is recorded as "no lean".
// How it is graded: against the close of the NEXT trading day, taken only from daily bars fetched after
// that close has settled. A bullish lean is right when that close is above the price at the read; a bearish
// lean is right when it is below. A close exactly at the read price is counted as not right. A day with no
// lean is counted and never graded.
// What it is not: a record of every day (a row exists only for sessions when the outlook was read), and not
// a comparison with how often the ticker simply rose.

import { etDate, isRegularSessionOpen, nextTradingDay, sessionCloseMs, type IsoDate } from "./exchangeCalendar";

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

/** A quote older than this at the read is not a price "at the read". */
export const LEAN_READ_MAX_QUOTE_AGE_MS = 2 * 60_000;
/** After a close, wait this long before a daily bar is taken as final (the rule server/breadthMath.ts uses). */
export const LEAN_SETTLE_MARGIN_MS = 20 * 60_000;
/** A lean still ungraded this long after its grading close is reported as not gradable, not as waiting. */
export const LEAN_OVERDUE_MS = 24 * 60 * 60_000;

/** True when a quote can stand as the price at the read: timed inside the regular session and fresh. */
export function liveReadPrice(price: unknown, quoteMs: unknown, nowMs: number): boolean {
  if (typeof price !== "number" || !Number.isFinite(price) || !(price > 0)) return false;
  if (typeof quoteMs !== "number" || !Number.isFinite(quoteMs)) return false;
  if (!isRegularSessionOpen(nowMs) || !isRegularSessionOpen(quoteMs)) return false;
  return nowMs - quoteMs <= LEAN_READ_MAX_QUOTE_AGE_MS && quoteMs - nowMs <= 60_000;
}

/** The trading day of a daily bar. Stamped near midnight; +12 h keeps a midnight-UTC stamp on its own day. */
export function barDay(tSec: number): IsoDate {
  return etDate(tSec * 1000 + 12 * 60 * 60_000);
}

/**
 * The close a row is graded against: the daily bar of the NEXT trading day after the read day, and only
 * when the bars were fetched after that session closed and settled. A bar fetched while its session was
 * open (or just after the bell) holds a running price, and a grade is never rewritten, so it is not used.
 */
export function closeToGradeAgainst(day: IsoDate, bars: readonly DailyBar[], barsFetchedAtMs: number): { day: IsoDate; close: number } | null {
  const target = nextTradingDay(day);
  const closeMs = sessionCloseMs(target);
  if (closeMs == null || !Number.isFinite(barsFetchedAtMs) || barsFetchedAtMs < closeMs + LEAN_SETTLE_MARGIN_MS) return null;
  for (const b of bars) {
    if (!b || !Number.isFinite(b.t) || !Number.isFinite(b.close) || !(b.close > 0)) continue;
    if (barDay(b.t) === target) return { day: target, close: b.close };
  }
  return null;
}

/** True when a lean's grading close settled more than a day ago and it is still ungraded. */
export function leanOverdue(day: IsoDate, nowMs: number): boolean {
  const closeMs = sessionCloseMs(nextTradingDay(day));
  return closeMs != null && nowMs >= closeMs + LEAN_OVERDUE_MS;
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
  /** Leans whose grading close passed over a day ago with no closing price found. */
  notGradable: number;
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
  "The lean at the first read of this ticker's outlook in each regular session (from any device), with a live price at that moment, graded against the next trading day's close: bullish is right when that close is above the price at the read, bearish when below. A read with no headline scored up or down counts as no lean. Sessions when the outlook was not read are not in the record, and it is not compared with how often the ticker simply rose.";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function summarizeLeanRecord(ticker: string, rows: readonly LeanRow[], nowMs: number): LeanRecordSummary {
  const bullish: LeanSide = { graded: 0, right: 0 };
  const bearish: LeanSide = { graded: 0, right: 0 };
  let noLeanDays = 0, pending = 0, notGradable = 0, firstDay: IsoDate | null = null;
  for (const r of rows) {
    if (firstDay == null || r.day < firstDay) firstDay = r.day;
    const o = leanOutcome(r);
    if (o === "no lean") { noLeanDays++; continue; }
    if (o === "pending") { if (leanOverdue(r.day, nowMs)) notGradable++; else pending++; continue; }
    const side = r.direction === "BULL" ? bullish : bearish;
    side.graded++;
    if (o === "right") side.right++;
  }
  const graded = bullish.graded + bearish.graded;
  const right = bullish.right + bearish.right;
  const tail: string[] = [];
  if (noLeanDays > 0) tail.push(`${noLeanDays} with no lean`);
  if (pending > 0) tail.push(`${pending} waiting for the next close`);
  if (notGradable > 0) tail.push(`${notGradable} not gradable (no closing price was found)`);
  let sentence: string;
  if (rows.length === 0) {
    sentence = "Not measured yet: nothing has been recorded for this ticker. A lean is recorded at the first read in a regular session, when a live price is available.";
  } else if (graded === 0) {
    sentence = `Not measured yet: ${[plural(rows.length, "session", "sessions") + " recorded", ...tail].join(", ")}, none graded.`;
  } else {
    const head = graded >= LEAN_RECORD_MIN_GRADED
      ? `Lean record: right ${right} of ${graded} (${Math.round((right / graded) * 100)}%)`
      : `Lean record: right ${right} of ${graded}, too few to read (a percentage is shown from ${LEAN_RECORD_MIN_GRADED})`;
    const sides: string[] = [];
    if (bullish.graded > 0) sides.push(`bullish ${bullish.right} of ${bullish.graded}`);
    if (bearish.graded > 0) sides.push(`bearish ${bearish.right} of ${bearish.graded}`);
    sentence = `${head}: ${sides.join(", ")}${tail.length ? `; of the other sessions, ${tail.join(", ")}` : ""}.`;
  }
  return { ticker, days: rows.length, noLeanDays, pending, notGradable, graded, right, bullish, bearish, firstDay, sentence, basis: LEAN_RECORD_BASIS };
}

/** What the card is given: a record, or the reason there is none. Three reasons, never one catch-all. */
export type LeanRecordView =
  | ({ state: "ok" } & LeanRecordSummary)
  | { state: "demo" | "unsupported" | "unavailable"; sentence: string; basis: string };

export function leanRecordOff(state: "demo" | "unsupported" | "unavailable"): LeanRecordView {
  const sentence = state === "demo"
    ? "Lean record: not kept in the demo edition (its prices are made up)."
    : state === "unsupported"
      ? "Lean record: not kept for this symbol (stocks, funds and cash indexes only)."
      : "Lean record: could not be read just now.";
  return { state, sentence, basis: LEAN_RECORD_BASIS };
}
