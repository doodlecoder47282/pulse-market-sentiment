// The play card's record: what happened to each saved trigger.
//
// The play card lays out, for each side, a trigger, a stop and targets by stated rules, and says "no record
// yet". This is the record. For each ticker the first play read in a regular session (from 9:45 AM ET) is
// saved, both sides. After that session's close it is graded from the session's own 5-minute bars:
//   fired        the first hourly close after the read that is through the trigger (the card's own condition)
//   then         walking the bars after that hour: the first target touched before the stop, the stop first,
//                both inside one bar (not decided: 5-minute bars cannot order them), or neither by the close
// Same session only: a plan that neither fired nor resolved by the bell is counted as that, not carried.
// Counts, never a rate without its n. Pure, no I/O.
import { etDate, sessionCloseMs, sessionOpenMs, isRegularSessionOpen, type IsoDate } from "./exchangeCalendar";

export type PlayOutcome = "not fired" | "target first" | "stop first" | "same bar" | "neither by the close" | "not graded";
/** A plan still ungraded this many calendar days after its session is marked "not graded": its 5-minute bars are no longer served. */
export const PLAY_GIVE_UP_DAYS = 12;
/** True when a plan's session is too old for its bars to be read. */
export function playTooOld(day: IsoDate, nowMs: number): boolean {
  const close = sessionCloseMs(day);
  return close != null && nowMs - close > PLAY_GIVE_UP_DAYS * 86_400_000;
}
export interface PlayPlan { side: "up" | "down"; trigger: number; stop: number; target: number }
export interface Bar5 { t: number; high: number; low: number; close: number }

/** Nothing is saved in the first minutes after the open. */
export const PLAY_SAVE_AFTER_OPEN_MS = 15 * 60_000;
/** A session is graded only from bars read this long after its close. */
export const PLAY_GRADE_MARGIN_MS = 20 * 60_000;
export const PLAY_RECORD_MIN_FIRED = 20;

/** True when a play read at `nowMs` from a price timed `priceMs` may be saved: in session, after the first 15 minutes, price under 5 minutes old. */
export function livePlayRead(priceMs: number | null | undefined, nowMs: number): boolean {
  if (typeof priceMs !== "number" || !Number.isFinite(priceMs) || !isRegularSessionOpen(nowMs) || !isRegularSessionOpen(priceMs)) return false;
  const open = sessionOpenMs(etDate(nowMs));
  return open != null && nowMs >= open + PLAY_SAVE_AFTER_OPEN_MS && nowMs - priceMs <= 5 * 60_000 && priceMs - nowMs <= 60_000;
}

/** A plan is saveable when its numbers are on the right sides of each other and of the price. */
export function validPlan(p: PlayPlan, spot: number): boolean {
  const all = [p.trigger, p.stop, p.target, spot].every((v) => Number.isFinite(v) && v > 0);
  if (!all) return false;
  return p.side === "up" ? spot < p.trigger && p.stop < p.trigger && p.target > p.trigger : spot > p.trigger && p.stop > p.trigger && p.target < p.trigger;
}

/**
 * Grades one saved plan from that session's 5-minute bars (bar time `t` is its START, epoch seconds).
 * Hours are the session's own: 9:30 to 10:30, and so on, the last one 3:30 to 4:00.
 */
export function gradePlay(p: PlayPlan, day: IsoDate, readMs: number, bars: readonly Bar5[]): PlayOutcome | null {
  const open = sessionOpenMs(day), close = sessionCloseMs(day);
  if (open == null || close == null) return null;
  const session = bars.filter((b) => b && [b.t, b.high, b.low, b.close].every(Number.isFinite) && b.t * 1000 >= open && b.t * 1000 < close).slice().sort((a, b) => a.t - b.t);
  if (!session.length) return null;
  const hourOf = (b: Bar5) => Math.floor((b.t * 1000 - open) / 3_600_000);
  // The last bar of each hour carries that hour's close; only hours that END after the read count.
  let firedAt: number | null = null;
  for (let k = 0; k < session.length; k++) {
    const b = session[k], last = k === session.length - 1 || hourOf(session[k + 1]) !== hourOf(b);
    if (!last) continue;
    const hourEnd = Math.min(open + (hourOf(b) + 1) * 3_600_000, close);
    if (hourEnd <= readMs) continue;
    if (p.side === "up" ? b.close > p.trigger : b.close < p.trigger) { firedAt = k; break; }
  }
  if (firedAt == null) return "not fired";
  for (let k = firedAt + 1; k < session.length; k++) {
    const b = session[k];
    const hitT = p.side === "up" ? b.high >= p.target : b.low <= p.target;
    const hitS = p.side === "up" ? b.low <= p.stop : b.high >= p.stop;
    if (hitT && hitS) return "same bar";
    if (hitT) return "target first";
    if (hitS) return "stop first";
  }
  return "neither by the close";
}

/** True once a session's bars are worth grading from. */
export function playGradeDue(day: IsoDate, nowMs: number): boolean {
  const close = sessionCloseMs(day);
  return close != null && nowMs >= close + PLAY_GRADE_MARGIN_MS;
}

export interface PlayRecordSummary { saved: number; waiting: number; lost: number; graded: number; fired: number; target: number; stop: number; sameBar: number; neither: number; sentence: string }

export function summarizePlays(rows: ReadonlyArray<{ outcome: PlayOutcome | null }>, scope: string): PlayRecordSummary {
  const c = { saved: rows.length, waiting: 0, lost: 0, graded: 0, fired: 0, target: 0, stop: 0, sameBar: 0, neither: 0 };
  for (const r of rows) {
    if (r.outcome == null) { c.waiting++; continue; }
    if (r.outcome === "not graded") { c.lost++; continue; }
    c.graded++;
    if (r.outcome === "not fired") continue;
    c.fired++;
    if (r.outcome === "target first") c.target++; else if (r.outcome === "stop first") c.stop++; else if (r.outcome === "same bar") c.sameBar++; else c.neither++;
  }
  const head = `Record of these triggers for ${scope}`;
  if (!c.saved) return { ...c, sentence: `${head}: not measured yet. Each side's plan is saved at the first read in a regular session (from 9:45 AM ET) and graded after that session's close.` };
  const lost = c.lost ? ` ${c.lost} could not be graded (not read again while their bars were available).` : "";
  if (!c.graded) return { ...c, sentence: `${head}: not measured yet. ${c.waiting ? `${c.waiting} saved, waiting to be graded after the close.` : "None graded."}${lost}` };
  const wait = `${c.waiting ? ` ${c.waiting} more waiting to be graded.` : ""}${lost}`;
  if (!c.fired) return { ...c, sentence: `${head}: ${c.graded} graded, none fired (no hourly close through the trigger that session).${wait}` };
  const few = c.fired < PLAY_RECORD_MIN_FIRED ? ` Too few to read (under ${PLAY_RECORD_MIN_FIRED} fired).` : "";
  const extra = [c.sameBar ? `${c.sameBar} touched both inside one 5-minute bar (not decided)` : "", c.neither ? `${c.neither} reached neither by the close` : ""].filter(Boolean).join("; ");
  return { ...c, sentence: `${head}: ${c.fired} of ${c.graded} fired. Of those ${c.fired}, the first target came before the stop in ${c.target} and the stop came first in ${c.stop}${extra ? `; ${extra}` : ""}.${few}${wait} Same session only.` };
}
