// The Trade Desk picker's play, as numbers that can be graded.
//
// The brief words a play as text ("tag of put wall 7394 with fail to close below"). Asked on 2026-12-03
// whether such a play would have paid, the desk had to work it out by hand from bars. A play whose trigger
// is a price level is also kept as numbers here: the level, the stop, the first target and the last moment
// a new entry is allowed. It is saved when the brief is built in a regular session and graded after the
// close from that session's 5-minute bars.
//
// What a grade is: what the S&P 500 index did against the play's own levels, in index points. It is NOT
// the result of the option spread the brief names: no option price is saved, and a spread can lose while
// the index reaches its target, or the reverse. Plays whose trigger is not a price level (the pin and
// mean-reversion setups) are not graded and the record says so. Pure, no I/O.
//
// Rules 2 (2026-12-07). Seen live that day between 3:42 and 3:53 PM ET, with the index near 7,200: the brief
// printed a play built on levels the index was nowhere near. The only distance guard was MOC_MAX_ENTRY_PCT
// (3% of the index is over 200 points), and it guarded the saved row, not the brief. From rules 2 the level a
// play is built on must sit inside the move options still price for the time left (timeLeftGate below); a
// play that fails is not printed and not saved. Rows saved under rules 1 stay in the table, are graded by
// the same grading rule, and are counted apart from rules 2 in the record line.

import { etDate, isTradingDay, sessionCloseMs } from "./exchangeCalendar";
import { etTime } from "./etTime";
import { NO_NEW_ENTRY_MINUTES, pointsPastMove } from "./mocBrief";

export const MOC_RULES_VERSION = 2;

export interface MocPlay {
  type: string;
  direction: "long" | "short";
  /** "touch": the index trades at the level. "close-through": a 5-minute bar closes beyond it. */
  kind: "touch" | "close-through";
  entry: number;
  /** A 5-minute close beyond this ends the play at that close. */
  stop: number;
  /** The first target beyond the entry; null when the brief had none. */
  target: number | null;
}

export type MocOutcome = "not triggered" | "target" | "stop" | "target and stop in one bar" | "open at the close";

export interface MocGrade { outcome: MocOutcome; fill: number | null; exit: number | null; /** Index points in the play's direction; null when it never triggered or was not decided. */ points: number | null; triggeredMs: number | null }

export interface MocBar { t: number; open?: number; high: number; low: number; close: number } // t: bar start, seconds

/** The outer limit on a saved entry's distance from the price. Hand-set. Rules 1 had only this; rules 2 add the priced move. */
export const MOC_MAX_ENTRY_PCT = 3;
/**
 * The entry must still be ahead of the price when the play is saved: a wall to be tagged lies below the
 * price for a long and above it for a short; a level to break lies above for a long and below for a short.
 * A play built from stale or mistyped levels would otherwise "trigger" on its first bar.
 */
export function playAheadOfSpot(p: MocPlay, spot: number, move?: number | null): boolean {
  if (!(Number.isFinite(spot) && spot > 0) || Math.abs(p.entry - spot) / spot > MOC_MAX_ENTRY_PCT / 100) return false;
  // Rules 2: when the move options price for the time left is given, the entry must be inside it.
  if (move != null && !(Number.isFinite(move) && move > 0 && Math.abs(p.entry - spot) <= move)) return false;
  const below = p.kind === "touch" ? p.direction === "long" : p.direction === "short";
  return below ? p.entry <= spot : p.entry >= spot;
}

export interface MocLevel { name: string; price: number }

export type TimeLeftState = "play" | "no_level" | "past_last_entry" | "no_priced_move" | "no_session";

export interface TimeLeftGate {
  state: TimeLeftState;
  /** The sentence the brief prints. For "play" it says the level is in reach; otherwise why no play is printed. */
  line: string;
  /** The play's level: its distance from the price in points, unsigned; null when not measured. */
  distance: number | null;
  move: number | null;
  /** The last moment a new entry is allowed today (epoch ms); null on a day with no session. */
  lastEntryMs: number | null;
}

const whole = (n: number) => Math.round(n).toLocaleString("en-US");
/** "call wall" as "Call wall" at the start of a sentence. */
const capFirst = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const pts = (n: number) => { const r = Math.round(n); return `${r.toLocaleString("en-US")} ${r === 1 ? "point" : "points"}`; };

/**
 * May a play built on `level` be printed now? The level must sit inside the move options still price for the
 * time left: |level - price| <= move, where the move is the at-the-money call and put for today, together
 * (the map's range.straddle, the number the Signals card's SNIPR gate uses). Exactly at the edge counts as
 * inside. Checked in this order: is there a session, is it past the last entry time, was the move read, is
 * the level inside it. `others` are the levels the picker could have used, to name the nearest one.
 * Before the open on a session day the move is the one priced for the whole session.
 *
 * Every sentence names the time it was read ("read at 3:30 PM Eastern") and no relative time ("now", "from
 * now"): the brief is printed once and read later, so a relative phrase goes stale on the screen.
 * `moveReadMs` is when the option data behind the move was read; left out, the brief's own time; null when the
 * option data carried no receive time ("read time not known").
 */
export function timeLeftGate(i: { spot: number; level: MocLevel; others?: readonly MocLevel[]; move: number | null | undefined; moveWhy?: string | null; nowMs: number; moveReadMs?: number | null }): TimeLeftGate {
  const day = etDate(i.nowMs), close = isTradingDay(day) ? sessionCloseMs(day) : null;
  const lastEntryMs = close == null ? null : close - NO_NEW_ENTRY_MINUTES * 60_000;
  const move = typeof i.move === "number" && Number.isFinite(i.move) && i.move > 0 ? i.move : null;
  const okLevel = Number.isFinite(i.level.price) && i.level.price > 0 && Number.isFinite(i.spot) && i.spot > 0;
  const distance = okLevel ? Math.abs(i.level.price - i.spot) : null;
  const base = { distance, move, lastEntryMs };
  if (close == null || lastEntryMs == null || i.nowMs >= close) {
    return { ...base, state: "no_session", line: "No play: the regular session is not open, so there is no time left for options to price a move against. The levels above are the last read." };
  }
  if (i.nowMs >= lastEntryMs) {
    const left = Math.max(0, Math.round((close - i.nowMs) / 60_000));
    return { ...base, state: "past_last_entry", line: `No new play: the last entry time was ${etTime(lastEntryMs)} Eastern and this brief was read at ${etTime(i.nowMs)} Eastern, ${left} ${left === 1 ? "minute" : "minutes"} before the close.` };
  }
  if (move == null) {
    return { ...base, state: "no_priced_move", line: `No play: the move options price for the time left was not read${i.moveWhy ? ` (${i.moveWhy})` : ""}, so no level can be checked against it.` };
  }
  if (distance == null) {
    return { ...base, state: "no_level", line: `No play for the time left: the play's level, ${i.level.name}, was not read.` };
  }
  const readAt = moveReadAt(i.moveReadMs, i.nowMs);
  if (distance <= move) {
    return { ...base, state: "play", line: `${i.level.name} ${whole(i.level.price)} is ${pts(distance)} from the price, inside the move options price for the time left (about ${pts(move)} by the close, ${readAt}).` };
  }
  // Outside. Name the nearest level the picker could have used, so the reader sees how far everything is.
  const all = [i.level, ...(i.others ?? [])].filter((l) => Number.isFinite(l.price) && l.price > 0);
  const nearest = all.reduce((a, b) => (Math.abs(b.price - i.spot) < Math.abs(a.price - i.spot) ? b : a), i.level);
  const nd = Math.abs(nearest.price - i.spot);
  const priced = `options price about ${pts(move)} by the close (${readAt})`;
  if (nd >= distance || Math.round(nearest.price) === Math.round(i.level.price)) {
    return { ...base, state: "no_level", line: `No play for the time left: the nearest level, ${i.level.name} ${whole(i.level.price)}, is ${pts(distance)} away and ${priced}.` };
  }
  if (nd > move) {
    return { ...base, state: "no_level", line: `No play for the time left: the nearest level, ${nearest.name} ${whole(nearest.price)}, is ${pts(nd)} away and ${priced}. The level this play is built on, ${i.level.name} ${whole(i.level.price)}, is ${pts(distance)} away.` };
  }
  return { ...base, state: "no_level", line: `No play for the time left: the level this play is built on, ${i.level.name} ${whole(i.level.price)}, is ${pts(distance)} away and ${priced}. ${capFirst(nearest.name)} ${whole(nearest.price)} is ${pts(nd)} away, but the picker's rules build no play on it in this regime.` };
}

/** "read at 3:43 PM Eastern"; "read time not known" when the option data carried none (null); the brief's own time when left out. */
export function moveReadAt(readMs: number | null | undefined, nowMs: number): string {
  if (readMs === null) return "read time not known";
  return `read at ${etTime(typeof readMs === "number" && Number.isFinite(readMs) ? readMs : nowMs)} Eastern`;
}

/**
 * A play that passed the gate on its level, held also to its trigger (re-review of 2026-12-07). The mean-reversion
 * plays trigger at the one-day expected move's edge, a full-day figure; late in the day that edge can lie far past
 * the move still priced while the HVL the play is built on sits inside it. When the trigger lies past the move the
 * play is withheld like any other: "No play for the time left: this play's trigger, 1D EM upper 7,258, lies 50
 * points past the move options price for the time left (about 8 points by the close, read at 3:40 PM Eastern)."
 */
export function triggerGate(gate: TimeLeftGate, trigger: MocLevel, spot: number, nowMs: number, moveReadMs?: number | null, role: "trigger" | "stop" = "trigger"): TimeLeftGate {
  if (gate.state !== "play" || gate.move == null) return gate;
  const over = pointsPastMove(trigger.price, spot, gate.move);
  if (over == null) return gate;
  return { ...gate, state: "no_level", line: `No play for the time left: this play's ${role}, ${trigger.name} ${whole(trigger.price)}, lies ${pts(over)} past the move options price for the time left (about ${pts(gate.move)} by the close, ${moveReadAt(moveReadMs, nowMs)}).` };
}

/** A play is gradable only when its levels are on the right sides of each other. */
export function validMocPlay(p: MocPlay): boolean {
  if (![p.entry, p.stop].every((x) => Number.isFinite(x) && x > 0)) return false;
  if (p.target != null && !(Number.isFinite(p.target) && p.target > 0)) return false;
  // A breakout's stop is a close back through its own entry level, so the two may be equal there.
  const same = p.kind === "close-through" && p.stop === p.entry;
  return p.direction === "long" ? (p.stop < p.entry || same) && (p.target == null || p.target > p.entry) : (p.stop > p.entry || same) && (p.target == null || p.target < p.entry);
}

/**
 * Bars that start at or after the save, before the session's close. The trigger must come before the
 * cutoff; the bar that triggers is not also used to exit (its order within the bar is unknown), so the
 * target and the stop are read from the next bar on.
 */
export function gradeMocPlay(p: MocPlay, bars: readonly MocBar[], savedMs: number, cutoffMs: number, closeMs: number): MocGrade | null {
  const use = bars.filter((b) => b.t * 1000 >= savedMs && b.t * 1000 < closeMs && [b.high, b.low, b.close].every(Number.isFinite)).sort((a, b) => a.t - b.t);
  if (!use.length) return null;
  const long = p.direction === "long", sign = long ? 1 : -1;
  let k = -1, fill = NaN;
  for (let j = 0; j < use.length && use[j].t * 1000 < cutoffMs; j++) {
    const b = use[j];
    if (p.kind === "touch" ? (long ? b.low <= p.entry : b.high >= p.entry) : (long ? b.close > p.entry : b.close < p.entry)) {
      // A bar that opens already beyond the level fills at its open, not at the level it gapped through.
      const gapped = p.kind === "touch" && b.open != null && Number.isFinite(b.open) && (long ? b.open < p.entry : b.open > p.entry);
      k = j; fill = p.kind === "touch" ? (gapped ? (b.open as number) : p.entry) : b.close; break;
    }
  }
  if (k < 0) return { outcome: "not triggered", fill: null, exit: null, points: null, triggeredMs: null };
  const triggeredMs = use[k].t * 1000;
  for (let j = k + 1; j < use.length; j++) {
    const b = use[j];
    const hitTarget = p.target != null && (long ? b.high >= p.target : b.low <= p.target);
    const hitStop = long ? b.close < p.stop : b.close > p.stop;
    if (hitTarget && hitStop) return { outcome: "target and stop in one bar", fill, exit: null, points: null, triggeredMs };
    if (hitTarget) return { outcome: "target", fill, exit: p.target, points: ((p.target as number) - fill) * sign, triggeredMs };
    if (hitStop) return { outcome: "stop", fill, exit: b.close, points: (b.close - fill) * sign, triggeredMs };
  }
  const last = use[use.length - 1].close;
  return { outcome: "open at the close", fill, exit: last, points: (last - fill) * sign, triggeredMs };
}

export interface MocRow { outcome: MocOutcome | "not gradable" | "not graded" | null; points: number | null }

/** The record line. Every figure is a count; points are index points, and the line says what they are not. */
export function mocRecordLine(rows: readonly MocRow[], earlierRules = 0): string {
  const how = ` The first brief in a regular session that prints a play (from 9:45 AM ET, before the last entry time, its level inside the move options price for the time left) is the one saved; it is graded after the close from the index's 5-minute bars. The first target is the nearest named level beyond the entry, or the edge of the move still priced when that level lies past it. A target counts when the index trades there; a stop counts on a 5-minute close beyond it.${earlierRules > 0 ? ` Saved under the earlier rule (an entry anywhere within ${MOC_MAX_ENTRY_PCT}% of the price), kept and not counted here: ${earlierRules}.` : ""}`;
  const graded = rows.filter((r) => r.outcome != null && r.outcome !== "not gradable" && r.outcome !== "not graded");
  const skipped = rows.filter((r) => r.outcome === "not gradable").length;
  if (!graded.length) return `Record of the picker's plays: not measured yet${skipped ? ` (${skipped} saved with a trigger that is not a price level, which cannot be graded)` : ""}.${how}`;
  const n = (o: MocOutcome) => graded.filter((r) => r.outcome === o).length;
  const trig = graded.filter((r) => r.outcome !== "not triggered");
  const pts = trig.filter((r) => r.points != null);
  const sum = pts.reduce((s, r) => s + (r.points as number), 0);
  const parts = [`never triggered ${n("not triggered")}`, `reached the first target ${n("target")}`, `stopped ${n("stop")}`, `still open at the close ${n("open at the close")}`];
  if (n("target and stop in one bar")) parts.push(`target and stop in the same bar, not decided, ${n("target and stop in one bar")}`);
  return `Record of the picker's plays: ${graded.length} graded. ${parts.join("; ")}.${pts.length ? ` Across the ${pts.length} that triggered (stopped, reached the target, or marked at the close), the index moved ${sum >= 0 ? "+" : ""}${sum.toFixed(1)} points in the play's direction in total.` : ""} These are index points against the play's own levels, not the result of the option spread the brief names.${how}${skipped ? ` Saved with a trigger that is not a price level, so not graded: ${skipped}.` : ""}`;
}
