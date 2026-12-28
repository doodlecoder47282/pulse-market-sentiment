// shared/volumeAccount.ts
//
// The Contract chart's volume account (owner review, Dec 20, 2026, R-W8: "contract chart volume is partly there; make
// it complete"). The chart's bars hold only contracts the terminal watched trade, step by step. The rest of the day's
// volume was already traded when the contract's chain was first read that day (its baseline): it has no time and no
// side, so it cannot be a bar. This puts the whole day on one strip, so the parts add up to the day's total and the
// reader sees how much the bars cover. Pure: no I/O, no clock.

export interface VolumeAccountIn {
  /** Contracts already traded at the contract's first read of the day (no time, no side). */
  baseline: number;
  atAsk: number;
  atBid: number;
  between: number;
  /** Timed contracts whose step had no quote or no last price. */
  noQuote: number;
  /**
   * The day's volume as Schwab last reported it for the contract (the record's running total), when known. The
   * untimed part is never more than this less the timed contracts: after a restart whose restore failed, the record
   * holds a second baseline row that repeats the day so far, and the plain sum of baselines would count it twice.
   */
  dayVolume?: number | null;
}

export type VolumePartKey = "before" | "ask" | "bid" | "between" | "noQuote";
export interface VolumePart { key: VolumePartKey; label: string; contracts: number; /** Share of the day's total, 0 to 100. */ pct: number }

export interface VolumeAccount {
  /** The day's volume: timed contracts plus the baseline. */
  total: number;
  /** Contracts with a time (the bars and the no-quote steps). */
  timed: number;
  baseline: number;
  /** Timed share of the day's total, 0 to 100; null when the total is 0. */
  timedPct: number | null;
  /** Every part with contracts, in drawing order; the contracts sum to `total`. */
  parts: VolumePart[];
  /** The face line. */
  line: string;
  /** Details and Copy for AI. */
  details: string[];
}

const PART_LABEL: Record<VolumePartKey, string> = { before: "before recording", ask: "at ask", bid: "at bid", between: "between", noQuote: "no quote" };
const pos = (x: number) => (Number.isFinite(x) && x > 0 ? Math.round(x) : 0);
const n = (x: number) => x.toLocaleString("en-US");
/** A share as a whole percent, never 0% or 100% for a part that is neither none nor all. */
export function sharePct(part: number, total: number): number {
  if (!(total > 0) || !(part > 0)) return 0;
  if (part >= total) return 100;
  return Math.min(99, Math.max(1, Math.round((part / total) * 100)));
}

/**
 * The account. `firstRead` is the first recorded step's time as text ("10:10 AM ET"), or null when not known. A
 * five-minute step starts at its label, so recording began in the five minutes from that time.
 */
export function volumeAccount(c: VolumeAccountIn, firstRead: string | null): VolumeAccount {
  const v = { before: pos(c.baseline), ask: pos(c.atAsk), bid: pos(c.atBid), between: pos(c.between), noQuote: pos(c.noQuote) };
  const timed = v.ask + v.bid + v.between + v.noQuote;
  // Never more than the day's own running total allows (see dayVolume).
  const day = c.dayVolume != null && Number.isFinite(c.dayVolume) && c.dayVolume > 0 ? Math.round(c.dayVolume) : null;
  if (day != null) v.before = Math.min(v.before, Math.max(0, day - timed));
  const total = timed + v.before;
  const parts: VolumePart[] = (Object.keys(v) as VolumePartKey[]).filter((k) => v[k] > 0).map((k) => ({ key: k, label: PART_LABEL[k], contracts: v[k], pct: total > 0 ? (v[k] / total) * 100 : 0 }));
  const from = firstRead ? ` from ${firstRead}` : "";
  let line: string;
  if (total === 0) line = "No contracts in the record for this session.";
  else if (v.before === 0) line = `All ${n(total)} contracts are timed${from}.`;
  else if (timed === 0) line = `None of the ${n(total)} contracts is timed: all traded before recording began${firstRead ? ` at ${firstRead}` : ""}.`;
  else line = `Timed${from}: ${n(timed)} of ${n(total)} contracts (${sharePct(timed, total)}%). The other ${n(v.before)} traded before recording began: no time, no side.`;
  const details = [
    `Day volume in the record: ${n(total)} contracts = ${parts.length ? parts.map((p) => `${n(p.contracts)} ${p.label}`).join(" + ") : "0"}.`,
    "Before recording: contracts already traded when the terminal began to keep this contract that day. That is its first chain read of the day, or, for a contract that had traded fewer than 250 contracts by then, the read at which it crossed 250 (a contract is kept from that point). Schwab's chain gives a day total, not each trade, so that volume has no time and no side and is not a bar; it is the slate part of the strip.",
    "The bars begin when recording began. A contract is timed from the open only when its chain was being read from the open and it had traded 250 contracts by then: SPY, SPX and QQQ are read every 5 minutes of the session, IWM and the seven largest stocks every 10 minutes, any other ticker only while someone has it open.",
    v.noQuote > 0 ? `No quote: ${n(v.noQuote)} timed contracts whose step had no bid and ask or no last price; they are counted here and drawn in faint grey where their step has a price.` : null,
    day != null && pos(c.baseline) > v.before ? `The record's untimed rows sum to ${n(pos(c.baseline))} contracts, more than the day's reported volume of ${n(day)} allows (the recorder restarted and re-based): the strip shows ${n(v.before)}, the day's volume less the timed contracts.` : null,
  ].filter((x): x is string => !!x);
  return { total, timed, baseline: v.before, timedPct: total > 0 ? (timed / total) * 100 : null, parts, line, details };
}

/** The day's volume from the record's rows: the largest running total any step carries; null when none does. */
export function dayVolumeOf(rows: ReadonlyArray<{ cum?: number | null }>): number | null {
  let top: number | null = null;
  for (const r of rows) if (r.cum != null && Number.isFinite(r.cum) && r.cum > 0 && (top == null || r.cum > top)) top = r.cum;
  return top;
}

