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

import { type ImpliedClose, type StrikeQuote } from "./impliedClose";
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
  /** The one plain line and the one use line for the card's face (R-C14); null when the range could not be placed. */
  plain?: RangePlain | null;
}

export interface RangePlain { line: string; use: string }

/**
 * The priced range in one plain line, and how it is used (owner review, Dec 20, 2026, R-C14: "the middle of the middle
 * 80%" did not read). "8 times in 10" is the middle 80% of the pricing, "half the time" the middle half. Same numbers
 * as the full lines; null when the 8-in-10 range runs past the strikes quoted.
 */
export function rangePlain(i: { spot: number; range: ImpliedRange }): RangePlain | null {
  const r = i.range;
  if (r.q10 == null || r.q90 == null) return null;
  const p = (n: number) => px(n, i.spot);
  const half = r.q25 != null && r.q75 != null;
  // The card's heading already says whose range and by when, so the line starts at the numbers.
  const line = `Between ${p(r.q10)} and ${p(r.q90)} 8 times in 10${half ? `, and ${p(r.q25 as number)} to ${p(r.q75 as number)} half the time` : ""}.`;
  const use = `Use: options gave a close outside ${p(r.q10)} to ${p(r.q90)} about 2 chances in 10${half ? `; inside ${p(r.q25 as number)} to ${p(r.q75 as number)} is ordinary` : ""}.`;
  return { line, use };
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
  // The quoted strikes stop short of the middle 80%: the at-the-money move stands in for its width.
  if ((r.q10 == null || r.q90 == null) && i.straddle != null && i.straddle > 0) {
    lines.push(`The strikes quoted stop short of the full range, so as a simpler figure: options are priced for a move of about ${p(i.straddle)} either way, roughly ${p(i.spot - i.straddle)} to ${p(i.spot + i.straddle)}.`);
  }
  return { state: "ok", heading, lines, range: r, plain: rangePlain({ spot: i.spot, range: r }) };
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

/** Fewer strikes with a usable price than this: unavailable. */
export const UNEVEN_MIN_STRIKES = 7;
/** Mean correction to the cumulative chance over every strike gap, above which the quotes are refused. Hand-set. */
export const UNEVEN_MAX_CORRECTION = 0.05;
/**
 * The largest correction allowed at any gap inside the middle 80%. Hand-set; raised from 0.10 to 0.15 on
 * 2026-12-02 after SNDK's whole weekly chain was refused at 0.11 and the read fell back to ten strikes that
 * could not place either range. A read accepted above ROUGH_FROM says so, with the figure, on the card.
 */
export const UNEVEN_MAX_BODY_CORRECTION = 0.15;
/** From this much correction inside the middle 80%, the card says the chances are rough and by how much. */
export const ROUGH_FROM = 0.05;
/** From this much, a chance is too uncertain to print bare beside a level: the read and play cards leave chances out and say why. */
export const ROUGH_HIDE_FROM = 0.1;
/** The sentence for a rough read; null when the quotes line up well enough to need none. */
export function roughLine(worst: number | null | undefined): string | null {
  if (worst == null || !Number.isFinite(worst) || worst < ROUGH_FROM) return null;
  return `These option quotes are rough: lining them up moved a chance by as much as ${Math.round(worst * 100)} points, so read each chance here as give or take about that much.`;
}
/** The middle 80% must span at least this many strike gaps, or the strikes are too coarse to place it. */
export const UNEVEN_MIN_BODY_GAPS = 3;
/** Past either end of the strikes read, at most this share, for the middle 80% to be placeable. */
export const RANGE_MAX_TAIL = 0.1;

/**
 * The option-implied distribution of the settle for a chain whose strikes are NOT evenly spaced (seen live
 * 2026-12-01: SNDK lists whole dollars and 0.625 steps side by side, and the even-step reader found one
 * usable strike).
 *
 * The same fact the butterfly reader rests on, taken one step earlier: between two neighbouring strikes the
 * slope of the call price is minus the chance of finishing above them. So each gap gives the chance of
 * finishing below its midpoint, 1 + (C2 - C1) / (K2 - K1), whatever the gap's width. Calls are used above
 * the forward and puts below it (through parity), where early exercise matters least. Quote noise can make
 * those chances go down from one gap to the next, which a cumulative chance cannot do: they are made
 * non-decreasing by pooling neighbours (isotonic regression, weighted by gap width). The chain is refused,
 * with the figure, when the quotes disagree with any single distribution by too much (measured against the
 * chances as quoted, before any clipping to 0..1, on average and at the worst gap inside the middle 80%),
 * or when the middle 80% falls inside fewer than three strike gaps.
 */
export function impliedForChain(spot: number, quotes: readonly StrikeQuote[]): ImpliedClose & { series?: string | null; rough?: number | null } {
  const all = readStrikes(spot, quotes);
  if (all.state === "ok") return all;
  // A chain can carry two strike series (seen live: SNDK's 0.625 steps beside a few whole dollars), and the
  // thinly quoted one can spoil the read. Each series is tried alone: strikes on one step's grid, the largest
  // first. The result says which strikes it used. When none reads, the whole chain's reason stands.
  const strikes = Array.from(new Set(quotes.map((q) => q.strike).filter((k) => Number.isFinite(k) && k > 0))).sort((a, b) => a - b);
  const steps = new Map<number, number>();
  for (let i = 1; i < strikes.length; i++) { const d = r4(strikes[i] - strikes[i - 1]); if (d > 0) steps.set(d, (steps.get(d) ?? 0) + 1); }
  const tried = new Set<string>();
  const families = [...steps.keys()].map((g) => strikes.filter((k) => Math.abs(k / g - Math.round(k / g)) <= 0.02))
    .filter((f) => f.length >= UNEVEN_MIN_STRIKES && f.length < strikes.length)
    .sort((a, b) => b.length - a.length);
  // Every series that reads is compared, and the one leaving the least of the pricing past its ends is kept
  // (seen live 2026-12-02: the first series to read for SNDK covered so few strikes that neither range
  // could be placed). The whole chain's own reason is carried along so the card can show it.
  let best: (ImpliedClose & { series?: string | null; rough?: number | null }) | null = null;
  for (const f of families) {
    const key = f.join(","); if (tried.has(key)) continue; tried.add(key);
    const keep = new Set(f);
    const r = readStrikes(spot, quotes.filter((q) => keep.has(q.strike)));
    if (r.state !== "ok") continue;
    const tails = r.diagnostics.lowTail + r.diagnostics.highTail;
    if (!best || tails < best.diagnostics.lowTail + best.diagnostics.highTail - 1e-9) {
      best = { ...r, series: `read from one strike series only (${r.diagnostics.strikes} of ${all.diagnostics.strikes || strikes.length} quoted strikes). The whole chain was not readable: ${all.reason ?? "no reason given"}` };
    }
  }
  if (best) return best;
  return all;
}

function readStrikes(spot: number, quotes: readonly StrikeQuote[]): ImpliedClose & { rough?: number | null } {
  const base = { method: "slopes of option mids between neighbouring strikes (calls above the parity forward, puts below via parity), zero rate, made non-decreasing by pooling", bucket: null as number | null, buckets: [] as RangeBucket[], sigma: null, mean: null, median: null, forward: null as number | null, resolution: null, diagnostics: { strikes: 0, clipped: 0, lowTail: 0, highTail: 0, renormalised: 0 } };
  const bad = (reason: string, extra: Partial<typeof base> = {}): ImpliedClose => ({ ...base, ...extra, state: "unavailable", reason });
  if (!(spot > 0)) return bad("no spot");
  const qs = quotes.filter((q) => Number.isFinite(q.strike) && q.strike > 0).slice().sort((a, b) => a.strike - b.strike);
  const both = qs.filter((q) => q.callMid != null && q.callMid > 0 && q.putMid != null && q.putMid > 0);
  if (!both.length) return bad("no strike with both a call and a put mid: the forward cannot be read from the chain");
  // The forward from parity at the five two-sided strikes nearest the price (their middle value).
  const pool = both.slice().sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot)).slice(0, 5)
    .map((q) => q.strike + (q.callMid as number) - (q.putMid as number)).sort((a, b) => a - b);
  const forward = pool.length % 2 ? pool[(pool.length - 1) >> 1] : (pool[pool.length / 2 - 1] + pool[pool.length / 2]) / 2;
  if (!(forward > 0) || Math.abs(forward - spot) > 0.05 * spot) return bad(`parity forward ${forward.toFixed(2)} is not near the spot ${spot.toFixed(2)}: the chain's mids and the underlying print disagree`, { forward });
  const pts: Array<{ k: number; c: number; call: number | null; put: number | null }> = [];
  for (const q of qs) {
    const c = q.strike >= forward ? (q.callMid != null && q.callMid > 0 ? q.callMid : null) : (q.putMid != null && q.putMid > 0 ? q.putMid + forward - q.strike : null);
    if (c == null || !Number.isFinite(c) || c < 0) continue;
    if (pts.length && pts[pts.length - 1].k === q.strike) continue;
    pts.push({ k: q.strike, c, call: q.callMid != null && q.callMid > 0 ? q.callMid : null, put: q.putMid != null && q.putMid > 0 ? q.putMid : null });
  }
  const n = pts.length;
  if (n < UNEVEN_MIN_STRIKES) return bad(`${n} strikes with a two-sided quote on the side that is read; ${UNEVEN_MIN_STRIKES} needed`, { forward, diagnostics: { ...base.diagnostics, strikes: n } });
  // Chance of finishing below each gap's midpoint, as quoted.
  // `quoted` is that chance exactly as the mids give it, which can fall outside 0..1; `raw` is it held to 0..1.
  const mid: number[] = [], w: number[] = [], raw: number[] = [], quoted: number[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const a = pts[i], b = pts[i + 1], dk = b.k - a.k;
    mid.push((a.k + b.k) / 2); w.push(dk);
    // The one gap that crosses the forward would take a converted put on one side and a call on the other,
    // and any parity mismatch there becomes a false slope: it is read from calls on both sides (or puts on
    // both) when both are quoted.
    const crosses = a.k < forward && b.k >= forward;
    const u = crosses && a.call != null && b.call != null ? 1 + (b.call - a.call) / dk
      : crosses && a.put != null && b.put != null ? (b.put - a.put) / dk
      : 1 + (b.c - a.c) / dk;
    quoted.push(u);
    raw.push(Math.min(1, Math.max(0, u)));
  }
  // Pool adjacent violators: the closest non-decreasing sequence, weighted by gap width.
  const blocks: Array<{ v: number; w: number; n: number }> = [];
  for (let i = 0; i < raw.length; i++) {
    blocks.push({ v: raw[i], w: w[i], n: 1 });
    while (blocks.length > 1 && blocks[blocks.length - 2].v > blocks[blocks.length - 1].v) {
      const b = blocks.pop()!, a = blocks.pop()!;
      blocks.push({ v: (a.v * a.w + b.v * b.w) / (a.w + b.w), w: a.w + b.w, n: a.n + b.n });
    }
  }
  const cdf: number[] = [];
  for (const b of blocks) for (let j = 0; j < b.n; j++) cdf.push(b.v);
  // The correction is measured against the chances as quoted, so impossible prices that clip neatly to 0
  // or 1 still count against the chain.
  let corr = 0, pooled = 0, worstBody = 0, bodyGaps = 0;
  for (let i = 0; i < raw.length; i++) {
    const d = Math.abs(cdf[i] - quoted[i]);
    corr += d; if (d > 1e-9) pooled++;
    if (cdf[i] > 0.1 && cdf[i] < 0.9) { bodyGaps++; worstBody = Math.max(worstBody, d); }
  }
  corr /= raw.length;
  const steps = w.slice().sort((a, b) => a - b);
  const step = steps[(steps.length - 1) >> 1];
  const diag = { strikes: n, clipped: pooled, lowTail: r4(cdf[0]), highTail: r4(1 - cdf[cdf.length - 1]), renormalised: r4(corr) };
  if (corr > UNEVEN_MAX_CORRECTION || worstBody > UNEVEN_MAX_BODY_CORRECTION) {
    const worst = Math.max(worstBody, corr);
    return bad(`the option quotes disagree with any single distribution: lining them up moved the chance of finishing below a strike by ${worstBody > UNEVEN_MAX_BODY_CORRECTION ? `up to ${Math.round(worst * 100)} points near the price (at most ${Math.round(UNEVEN_MAX_BODY_CORRECTION * 100)} accepted)` : `${Math.round(corr * 100)} points on average (at most ${Math.round(UNEVEN_MAX_CORRECTION * 100)} accepted)`}`, { forward, bucket: step, diagnostics: diag });
  }
  if (bodyGaps < UNEVEN_MIN_BODY_GAPS) {
    return bad(`the strikes are too far apart for this expiry: the middle 80% of the pricing falls inside ${bodyGaps} strike ${bodyGaps === 1 ? "gap" : "gaps"}, and ${UNEVEN_MIN_BODY_GAPS} are needed to place it`, { forward, bucket: step, diagnostics: diag });
  }
  // Cumulative values are rounded first and then differenced, so the masses sum to exactly one.
  const cum = cdf.map(r4);
  const buckets: RangeBucket[] = [{ lo: null, hi: mid[0], p: cum[0] }];
  for (let i = 1; i < cum.length; i++) buckets.push({ lo: mid[i - 1], hi: mid[i], p: r4(cum[i] - cum[i - 1]) });
  buckets.push({ lo: mid[mid.length - 1], hi: null, p: r4(1 - cum[cum.length - 1]) });
  const q50 = quantileOf(buckets, 0.5);
  return { ...base, state: "ok", reason: null, bucket: step, buckets, forward: Math.round(forward * 100) / 100, median: q50, diagnostics: diag, rough: r4(worstBody) } as ImpliedClose & { rough?: number | null };
}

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
export function notSavedLine(c: { stale: boolean; lastSession: boolean } | null, readable: boolean, placed: boolean = true): string {
  if (!readable) return "Nothing saved for the record: there is no readable range to save.";
  if (!placed) return "Nothing saved for the record: neither range could be placed inside the strikes quoted, so there is nothing to grade.";
  if (c?.lastSession) return "Nothing saved for the record yet: a range is saved at the first read in a regular session, and these are the last session's closing quotes.";
  if (c?.stale) return "Nothing saved for the record yet: these option quotes are an older copy, and only a fresh in-session read is saved.";
  return "Nothing saved for the record yet: a range is saved at the first read in a regular session from quotes under five minutes old, from 9:45 AM ET.";
}
