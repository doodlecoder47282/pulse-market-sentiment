// TR1: where the options market prices a ticker to finish at its weekly expiry, and how that pricing has done.
//
// Owner, 2026-12-01: a friend's challenge, "show me this information is useful and give me a prediction", and
// the owner's own request for "the PDF calculation Bloomberg uses": the distribution of the settle implied
// by option prices. shared/impliedClose.ts already reads it from option mids (Breeden-Litzenberger
// butterflies) for SPX same-day; this module turns such a distribution into the statements a reader can use
// and into a record that can be graded.
//
// What is said: the middle 50% and the middle 80% of where the options market prices the finish, the
// middle of it, and the chance of finishing above a named level. What it is: the market's pricing
// (risk-neutral), read from quotes. What it is not: a forecast of ours, a direction, or a promise. Single
// stock options can be exercised early and may pay a dividend before expiry; the read ignores both, which
// matters little for a few days and out-of-the-money quotes, and is said in the notes.
//
// The record: the two ranges are saved at the first in-session read for a ticker and expiry, and graded
// against the close on expiry day. If the pricing is fair the 80% range holds about 80% of the time: the
// card shows the count, "held N of M", never a rate without it.
// Pure, no I/O.

import { impliedClose, type ImpliedClose, type StrikeQuote } from "./impliedClose";
import { etDate, isRegularSessionOpen, isTradingDay, nextTradingDay, prevTradingDay, sessionCloseMs, sessionOpenMs, type IsoDate } from "./exchangeCalendar";

export interface RangeBucket { lo: number | null; hi: number | null; p: number }

export interface ImpliedRange {
  /** Quantiles of the settle. null when that quantile falls in an open-ended end bucket (past the last strike quoted). */
  q10: number | null; q25: number | null; q50: number | null; q75: number | null; q90: number | null;
  /** Mass past the lowest and highest strike read. */
  lowTail: number; highTail: number;
}

/** Linear inside the bucket that crosses the quantile; null when it falls in an open-ended tail. */
export function quantileOf(buckets: readonly RangeBucket[], q: number): number | null {
  let acc = 0;
  for (const b of buckets) {
    if (!(b.p > 0)) continue;
    if (acc + b.p >= q - 1e-12) {
      if (b.lo == null || b.hi == null) return null;
      return b.lo + (b.hi - b.lo) * Math.min(1, Math.max(0, (q - acc) / b.p));
    }
    acc += b.p;
  }
  return null;
}

export function rangeOf(buckets: readonly RangeBucket[]): ImpliedRange {
  const tail = (open: "lo" | "hi") => buckets.filter((b) => (open === "lo" ? b.lo == null : b.hi == null)).reduce((s, b) => s + b.p, 0);
  return {
    q10: quantileOf(buckets, 0.1), q25: quantileOf(buckets, 0.25), q50: quantileOf(buckets, 0.5), q75: quantileOf(buckets, 0.75), q90: quantileOf(buckets, 0.9),
    lowTail: tail("lo"), highTail: tail("hi"),
  };
}

/** Chance of finishing above `level`: the mass above it, linear inside the bucket it falls in; null past the strikes read. */
export function chanceAbove(buckets: readonly RangeBucket[], level: number): number | null {
  if (!Number.isFinite(level)) return null;
  let above = 0;
  for (const b of buckets) {
    if (b.lo == null) { if (b.hi != null && level < b.hi) return null; continue; }      // inside the low tail: not readable
    if (b.hi == null) { if (level > b.lo) return null; above += b.p; continue; }          // inside the high tail: not readable
    if (level <= b.lo) above += b.p;
    else if (level < b.hi) above += b.p * ((b.hi - level) / (b.hi - b.lo));
  }
  return Math.min(1, Math.max(0, above));
}

const pct = (p: number) => `${Math.round(p * 100)}%`;
const px = (n: number, spot: number) => (spot >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toFixed(2));

export interface RangeReadInput {
  symbol: string;
  spot: number;
  /** "Fri Dec 4" */
  expiryLabel: string;
  /** Trading sessions left to that close, today included; 0 = it closes today. */
  sessionsLeft: number;
  state: "ok" | "unavailable";
  reason: string | null;
  buckets: readonly RangeBucket[];
  /** The priced move from the at-the-money straddle, for the fallback line; null when not read. */
  straddle?: number | null;
  /** Levels to price: "ceiling 95", "turning point 96.25" ... */
  levels?: ReadonlyArray<{ name: string; price: number }>;
}

export interface RangeRead {
  state: "ok" | "fallback" | "unavailable";
  heading: string;
  lines: string[];
  range: ImpliedRange | null;
}

export const RANGE_BASIS =
  "Read from the prices of options at every strike for that expiry (the middle of each two-sided quote): together they imply how likely the market holds each finishing price to be. It is the market's pricing, not a forecast of ours, and it carries no direction of its own. Options on single stocks can be exercised early and the stock may pay a dividend first; the read ignores both, which matters little over a few days. Thin or one-sided quotes make it unreadable, and the card then says so.";

export function rangeRead(i: RangeReadInput): RangeRead {
  const when = i.sessionsLeft <= 0 ? "at today's close" : `by the close on ${i.expiryLabel}`;
  const heading = `Where options price ${i.symbol} to finish ${when}`;
  const p = (n: number) => px(n, i.spot);
  if (i.state !== "ok" || !i.buckets.length) {
    const why = i.reason ? ` (${i.reason})` : "";
    if (i.straddle != null && i.straddle > 0) {
      return {
        state: "fallback", heading, range: null,
        lines: [
          `The full distribution could not be read from these option quotes${why}.`,
          `The simpler figure: options are priced for a move of about ${p(i.straddle)} either way, roughly ${p(i.spot - i.straddle)} to ${p(i.spot + i.straddle)}. No chance of finishing above a level is given from this.`,
        ],
      };
    }
    return { state: "unavailable", heading, range: null, lines: [`Not readable from these option quotes${why}.`] };
  }
  const r = rangeOf(i.buckets);
  const lines: string[] = [];
  const span = (lo: number | null, hi: number | null, share: string, tailLo: string, tailHi: string) => {
    if (lo != null && hi != null) return `${share} of the pricing: ${p(lo)} to ${p(hi)}.`;
    if (lo == null && hi == null) return `${share} of the pricing runs past both ends of the strikes quoted, so it cannot be placed.`;
    return lo == null ? `${share} of the pricing: up to ${p(hi as number)}; ${tailLo}` : `${share} of the pricing: from ${p(lo as number)}; ${tailHi}`;
  };
  const lowNote = "the low end runs past the lowest strike quoted.";
  const highNote = "the high end runs past the highest strike quoted.";
  lines.push(span(r.q25, r.q75, "The middle half", lowNote, highNote));
  lines.push(span(r.q10, r.q90, "The middle 80%", lowNote, highNote));
  if (r.q50 != null) {
    const d = r.q50 - i.spot;
    lines.push(`The middle of it is ${p(r.q50)}, ${Math.abs(d) < 0.005 * i.spot ? "about where the price is now" : `${p(Math.abs(d))} ${d > 0 ? "above" : "below"} the price now`}.`);
  }
  const priced: string[] = [];
  for (const l of i.levels ?? []) {
    const c = chanceAbove(i.buckets, l.price);
    if (c == null) continue;
    priced.push(l.price >= i.spot ? `${pct(c)} above the ${l.name} ${p(l.price)}` : `${pct(1 - c)} below the ${l.name} ${p(l.price)}`);
  }
  if (priced.length) lines.push(`Priced chance of finishing: ${priced.join("; ")}.`);
  return { state: "ok", heading, lines, range: r };
}

// ── the record ───────────────────────────────────────────────────────────────────────────────────────────
export interface RangeRow {
  ticker: string; expiry: string; takenDay: string; readMs: number; spot: number;
  q10: number | null; q25: number | null; q75: number | null; q90: number | null;
  /** The close on expiry day; null until graded. */
  settle: number | null;
}

export type RangeOutcome = "inside" | "outside" | "not placed";
/** Was the settle inside [lo, hi]? "not placed" when an end of the range fell past the strikes quoted. */
export function insideOutcome(lo: number | null, hi: number | null, settle: number): RangeOutcome {
  if (lo == null || hi == null) return "not placed";
  return settle >= lo && settle <= hi ? "inside" : "outside";
}

/** Graded expiries needed before the card stops saying "too few to read". Hand-set. */
export const RANGE_RECORD_MIN = 20;

export interface RangeRecordSummary { logged: number; waiting: number; graded: number; held80: number; of80: number; held50: number; of50: number; sentence: string }

export function summarizeRangeRecord(rows: readonly RangeRow[], scope: string): RangeRecordSummary {
  let waiting = 0, graded = 0, held80 = 0, of80 = 0, held50 = 0, of50 = 0;
  for (const r of rows) {
    if (r.settle == null) { waiting++; continue; }
    graded++;
    const a = insideOutcome(r.q10, r.q90, r.settle), b = insideOutcome(r.q25, r.q75, r.settle);
    if (a !== "not placed") { of80++; if (a === "inside") held80++; }
    if (b !== "not placed") { of50++; if (b === "inside") held50++; }
  }
  const base = { logged: rows.length, waiting, graded, held80, of80, held50, of50 };
  if (!rows.length) return { ...base, sentence: `Record of this pricing for ${scope}: not measured yet. A range is saved at the first read in a regular session and graded at the close on its expiry day.` };
  if (!graded) return { ...base, sentence: `Record of this pricing for ${scope}: not measured yet. ${rows.length} saved, ${waiting} waiting for ${waiting === 1 ? "its" : "their"} expiry.` };
  const few = graded < RANGE_RECORD_MIN ? ` Too few to read (under ${RANGE_RECORD_MIN}).` : "";
  const wait = waiting ? ` ${waiting} more waiting for expiry.` : "";
  return { ...base, sentence: `Record of this pricing for ${scope}: the middle 80% held ${held80} of ${of80}, the middle half ${held50} of ${of50}.${few}${wait} These are counts of the market's pricing, not a test of it: options usually price wider moves than follow, so the 80% range can hold more often than 8 in 10.` };
}

// ── reading a chain whose strikes are not all one step apart ─────────────────────────────────────────────

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/** Strike steps worth trying: every step seen between neighbouring strikes, the commonest first. */
export function strikeSteps(strikes: readonly number[]): number[] {
  const s = Array.from(new Set(strikes.filter((k) => Number.isFinite(k) && k > 0))).sort((a, b) => a - b);
  const counts = new Map<number, number>();
  for (let i = 1; i < s.length; i++) { const d = r4(s[i] - s[i - 1]); if (d > 0) counts.set(d, (counts.get(d) ?? 0) + 1); }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([d]) => d);
}

/**
 * A stock's strikes are often a dollar apart near the price and five apart further out. The butterfly
 * reader needs one step, so each step seen is tried. Kept: the finest step that leaves no more than 10% of
 * the pricing past either end (so both ends of the middle 80% can be placed); when no step does, the one
 * that leaves the least past its ends. When none reads at all, the commonest step's reason is returned.
 */
export function impliedForChain(spot: number, quotes: readonly StrikeQuote[]): ImpliedClose {
  const steps = strikeSteps(quotes.map((q) => q.strike)).slice(0, 4);
  if (!steps.length) return impliedClose(spot, [...quotes], 0);
  const read = steps.map((step) => impliedClose(spot, [...quotes], step));
  const ok = read.filter((r) => r.state === "ok");
  if (!ok.length) return read[0];
  const tails = (r: ImpliedClose) => r.diagnostics.lowTail + r.diagnostics.highTail;
  const placed = ok.filter((r) => r.diagnostics.lowTail <= RANGE_MAX_TAIL && r.diagnostics.highTail <= RANGE_MAX_TAIL);
  if (placed.length) return placed.sort((a, b) => (a.bucket ?? 0) - (b.bucket ?? 0))[0];
  return ok.sort((a, b) => tails(a) - tails(b) || (a.bucket ?? 0) - (b.bucket ?? 0))[0];
}
/** Past either end of the strikes read, at most this share, for the middle 80% to be placeable. */
export const RANGE_MAX_TAIL = 0.1;

/** The at-the-money straddle: call mid plus put mid at the two-sided strike nearest the price. */
export function straddleOf(spot: number, quotes: readonly StrikeQuote[]): number | null {
  let best: StrikeQuote | null = null;
  for (const q of quotes) {
    if (!(q.callMid != null && q.callMid > 0 && q.putMid != null && q.putMid > 0)) continue;
    if (!best || Math.abs(q.strike - spot) < Math.abs(best.strike - spot)) best = q;
  }
  if (!best || Math.abs(best.strike - spot) > 0.03 * spot) return null;
  return (best.callMid as number) + (best.putMid as number);
}

// ── when a read may be saved, and when it may be graded ──────────────────────────────────────────────────
/** A saved range needs option quotes no older than this. Hand-set. */
export const RANGE_READ_MAX_AGE_MS = 5 * 60_000;
/** Nothing is saved in the first minutes after the open. Hand-set. */
export const RANGE_SAVE_AFTER_OPEN_MS = 15 * 60_000;
/** A close is used for grading only from this long after the bell. */
export const RANGE_SETTLE_MARGIN_MS = 20 * 60_000;

/** True when the chain's own time is inside a regular session and recent: a range read then may be saved. */
export function liveRangeRead(chainAsOfMs: number | null | undefined, nowMs: number): boolean {
  if (typeof chainAsOfMs !== "number" || !Number.isFinite(chainAsOfMs)) return false;
  if (!isRegularSessionOpen(nowMs) || !isRegularSessionOpen(chainAsOfMs)) return false;
  // Not in the first minutes: opening option quotes are the widest of the day.
  const openMs = sessionOpenMs(etDate(nowMs));
  if (openMs == null || chainAsOfMs < openMs + RANGE_SAVE_AFTER_OPEN_MS) return false;
  return nowMs - chainAsOfMs <= RANGE_READ_MAX_AGE_MS && chainAsOfMs - nowMs <= 60_000;
}

/** Trading sessions from `today` to `expiry`, counting neither end's past: 0 when it closes today, -1 when it has passed. */
export function sessionsUntil(today: IsoDate, expiry: IsoDate): number {
  if (expiry < today) return -1;
  let d = isTradingDay(today) ? today : nextTradingDay(today), n = 0;
  while (d < expiry && n < 400) { d = nextTradingDay(d); n++; }
  return n;
}

/** "2026-12-04" -> "Fri Dec 4". */
export function expiryLabel(expiry: IsoDate): string {
  const d = new Date(`${expiry}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return expiry;
  return d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).replace(",", "");
}

/** The session an expiry settles in: the date itself, or the trading day before it when a feed dates an expiry on a holiday. */
export function settleDay(expiry: IsoDate): IsoDate {
  return isTradingDay(expiry) ? expiry : prevTradingDay(expiry);
}

export interface SettleBar { t: number; close: number }
/**
 * The close a saved range is graded against: the daily bar of the expiry day itself, and only from bars
 * whose own data time is after that close settled (a bar read during its session holds a running price,
 * and a grade is never rewritten).
 */
export function settleToGrade(expiry: IsoDate, bars: readonly SettleBar[], barsDataMs: number): number | null {
  const day = settleDay(expiry);
  const closeMs = sessionCloseMs(day);
  if (closeMs == null || !Number.isFinite(barsDataMs) || barsDataMs < closeMs + RANGE_SETTLE_MARGIN_MS) return null;
  for (const b of bars) {
    if (!b || !Number.isFinite(b.t) || !Number.isFinite(b.close) || !(b.close > 0)) continue;
    if (etDate(b.t * 1000 + 12 * 60 * 60_000) === day) return b.close;
  }
  return null;
}

/** True when an expiry's close has settled, so its bar is worth asking for. */
export function settleDue(expiry: IsoDate, nowMs: number): boolean {
  const closeMs = sessionCloseMs(settleDay(expiry));
  return closeMs != null && nowMs >= closeMs + RANGE_SETTLE_MARGIN_MS;
}

/** The range saved for the record, as one sentence. `when` is already worded ("Dec 1, 10:02 AM ET"). */
export function savedRangeLine(s: { spot: number; q10: number | null; q25: number | null; q75: number | null; q90: number | null }, when: string): string {
  const p = (n: number) => px(n, s.spot);
  const part = (lo: number | null, hi: number | null, name: string) => (lo != null && hi != null ? `${name} ${p(lo)} to ${p(hi)}` : `${name} not placed (an end ran past the strikes quoted)`);
  return `Saved for the record${when ? ` on ${when}` : ""} with the price at ${p(s.spot)}: ${part(s.q10, s.q90, "middle 80%")}; ${part(s.q25, s.q75, "middle half")}. This saved range, not a later one, is what gets graded at the close on expiry day.`;
}

/** Why nothing has been saved yet for this expiry, in the reader's words. */
export function notSavedLine(c: { stale: boolean; lastSession: boolean } | null, readable: boolean): string {
  if (!readable) return "Nothing saved for the record: there is no readable range to save.";
  if (c?.lastSession) return "Nothing saved for the record yet: a range is saved at the first read in a regular session, and these are the last session's closing quotes.";
  if (c?.stale) return "Nothing saved for the record yet: these option quotes are an older copy, and only a fresh in-session read is saved.";
  return "Nothing saved for the record yet: a range is saved at the first read in a regular session from quotes under five minutes old, from 9:45 AM ET.";
}
