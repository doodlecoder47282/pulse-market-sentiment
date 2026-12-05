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

export const MOC_RULES_VERSION = 1;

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

/** How far from the price a play's entry may sit and still be saved. Hand-set. */
export const MOC_MAX_ENTRY_PCT = 3;
/**
 * The entry must still be ahead of the price when the play is saved: a wall to be tagged lies below the
 * price for a long and above it for a short; a level to break lies above for a long and below for a short.
 * A play built from stale or mistyped levels would otherwise "trigger" on its first bar.
 */
export function playAheadOfSpot(p: MocPlay, spot: number): boolean {
  if (!(Number.isFinite(spot) && spot > 0) || Math.abs(p.entry - spot) / spot > MOC_MAX_ENTRY_PCT / 100) return false;
  const below = p.kind === "touch" ? p.direction === "long" : p.direction === "short";
  return below ? p.entry <= spot : p.entry >= spot;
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
export function mocRecordLine(rows: readonly MocRow[]): string {
  const how = " The first brief built in a regular session (from 9:45 AM ET, before the cutoff) is the one saved; it is graded after the close from the index's 5-minute bars. A target counts when the index trades there; a stop counts on a 5-minute close beyond it.";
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
