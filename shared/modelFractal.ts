// shared/modelFractal.ts
//
// The Models chart as nested horizons (owner, Monday, December 7, 2026, 9:12 PM ET: "make models tab more into
// a fractal of each price projection using defined areas and pivots"). Today's priced range drawn inside the
// week's, inside the month's, inside 3 months, on one chart, the same drawing at each scale; each view tap
// zooms into one scale. Pure: no drawing and no clock here, only what goes where, so every rule is tested.
//
//   futureSegments   the time axis right of "now": one band per horizon (today, rest of the week, rest of the
//                    month, rest of 3 months), each cut into steps (hours, sessions, weeks, months). The axis
//                    is LABELLED STEPS: every step is drawn the same width, so it is not to time scale.
//   sessionsBetween  trading time in sessions (a full session is 1), the clock the moves are scaled on
//   periodRanges     one projected range per step from option prices: the step's own priced swing (one
//                    expected move) and its middle half, centred on the price (no direction assumed). From
//                    the expiry that ends on the step's date when the chain has one, else scaled from the
//                    nearest expiry by the square root of trading time ("scaled")
//   envelopeAt       an envelope's low and high at any instant: each edge opens from the anchor to its own end
//                    value by the square root of trading time (an uneven range stays uneven)
//   EnvelopeSet      the data interface every envelope comes through (option-priced now; a second, secondary
//                    set, e.g. the physics engine "in testing" with its 10th-90th percentile range, can be passed
//                    beside it without changes here); each set states the share of outcomes it is built to hold
//   pastCandles      real candles left of "now": 30-minute bars today, then sessions, weeks, months
//   pivotRoutes      the bull, base and bear routes: from the price through real levels only, to the edges
//                    of the priced move (bull, bear) or back to the price (base). A drawn route through the
//                    model's levels, not a forecast; no price on it is invented
//   chopBox          the middle range: the nearest level above and below the price, inside the move
//   cdfBetween       the option-implied chance of a close between two prices, from the CDF grid /api/models
//                    publishes beside each view's odds (the same accepted distribution; middleRangeOdds)
//   separateTurns    arrowheads of different routes kept apart where they turn at the same level
//   stackTags        envelope tags in rows so none overlaps another
//   placeLabels      in-plot labels kept off each other and off obstacles (dropped when no spot is free)
//   pickTicks        axis labels that do not touch

import { etClock, etWallToEpochMs, isTradingDay, nextTradingDay, REGULAR_OPEN_MIN, sessionCloseMinutes, sessionMinutes, addDays } from "./exchangeCalendar";

export type FractalView = "daily" | "weekly" | "monthly" | "quarterly";
export type SegKey = "day" | "week" | "month" | "quarter";
export const SEG_ORDER: readonly SegKey[] = ["day", "week", "month", "quarter"];
export const VIEW_OF_SEG: Record<SegKey, FractalView> = { day: "daily", week: "weekly", month: "monthly", quarter: "quarterly" };
export const SEG_OF_VIEW: Record<FractalView, SegKey> = { daily: "day", weekly: "week", monthly: "month", quarterly: "quarter" };
/** The bands drawn on each view: the view's own and every shorter one inside it. */
export function segmentsForView(view: FractalView): SegKey[] {
  return SEG_ORDER.slice(0, SEG_ORDER.indexOf(SEG_OF_VIEW[view]) + 1);
}
/** What one step is in each band. */
export const STEP_NAME: Record<SegKey, string> = { day: "hour", week: "session", month: "week", quarter: "month" };

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dowOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
/** Monday of the week that holds a date. */
export const mondayOf = (iso: string) => addDays(iso, -((dowOf(iso) + 6) % 7));
/** "Fri 12/11". */
export const shortDay = (iso: string) => `${DOW[dowOf(iso)]} ${+iso.slice(5, 7)}/${+iso.slice(8, 10)}`;
/** "Friday, December 11, 2026". */
export const fullDay = (iso: string) => `${DOW_LONG[dowOf(iso)]}, ${MONTH_LONG[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}, ${iso.slice(0, 4)}`;
/** "3:55 PM" Eastern. */
export function etClockLabel(ms: number): string {
  const c = etClock(ms);
  const h = c.hh % 12 || 12;
  return `${h}:${String(c.mm).padStart(2, "0")} ${c.hh < 12 ? "AM" : "PM"}`;
}
const priceText = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));

// ── Trading time ─────────────────────────────────────────────────────────────

// Each date's session is worked out once (review of PR #344, 2026-12-07: the time-zone conversion ran about 3,000
// times per drawing). The calendar is fixed, so the answers never go stale.
interface DayInfo { trading: boolean; open: number; close: number; next: string }
const dayCache = new Map<string, DayInfo>();
function dayInfo(d: string): DayInfo {
  let v = dayCache.get(d);
  if (!v) {
    const trading = isTradingDay(d);
    v = { trading, open: etWallToEpochMs(d, REGULAR_OPEN_MIN), close: etWallToEpochMs(d, sessionCloseMinutes(d) ?? 16 * 60), next: addDays(d, 1) };
    if (dayCache.size > 4000) dayCache.clear();
    dayCache.set(d, v);
  }
  return v;
}
const openMs = (d: string) => dayInfo(d).open;
const closeMs = (d: string) => dayInfo(d).close;
/** The regular close of a date (epoch ms), the instant a horizon ending on that date ends. */
export const sessionEndMs = closeMs;

/**
 * Regular-session time between two instants, in sessions. Every session counts as 1, a half day's (1:00 PM
 * close) included: the range boxes and envelopes are scaled on this clock, and the chart says so.
 */
export function sessionsBetween(fromMs: number, toMs: number): number {
  if (!(toMs > fromMs)) return 0;
  let d = etClock(fromMs).date;
  const last = etClock(toMs).date;
  let s = 0;
  for (let i = 0; i < 400 && d <= last; i++) {
    const info = dayInfo(d);
    if (info.trading) {
      const lo = Math.max(info.open, fromMs), hi = Math.min(info.close, toMs);
      if (hi > lo) s += (hi - lo) / (info.close - info.open);
    }
    d = info.next;
  }
  return s;
}

/** The session the day band covers: the horizon's date, or the next session once that one has closed. */
export function daySession(dayIso: string, nowMs: number): string {
  let d = isTradingDay(dayIso) ? dayIso : nextTradingDay(dayIso);
  for (let i = 0; i < 10 && nowMs >= closeMs(d); i++) d = nextTradingDay(d);
  return d;
}

// ── The time axis right of "now" ────────────────────────────────────────────

export interface Step { seg: SegKey; startMs: number; endMs: number; /** The date the step ends on (New York). */ endIso: string; label: string }
export interface Segment { key: SegKey; /** Last date of the band. */ endIso: string; endMs: number; steps: Step[] }
export type HorizonEnds = Partial<Record<SegKey, string | null>>;

function thirdFriday(y: number, m0: number): string {
  const first = new Date(Date.UTC(y, m0, 1, 12));
  const off = (5 - first.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(y, m0, 1 + off + 14, 12)).toISOString().slice(0, 10);
}
/** The last trading day on or before `iso`. */
export function tradingOnOrBefore(iso: string): string {
  let d = iso;
  for (let i = 0; i < 10 && !isTradingDay(d); i++) d = addDays(d, -1);
  return d;
}

/**
 * The bands right of "now" for a view, each cut into steps. `ends` are the horizons' last dates (the server's
 * targetIso for each view). A band whose end is not after the previous band's end has no steps and is left out.
 */
export function futureSegments(view: FractalView, nowMs: number, ends: HorizonEnds): Segment[] {
  const out: Segment[] = [];
  const keys = segmentsForView(view);
  const dayIso = daySession(ends.day ?? etClock(nowMs).date, nowMs);
  let prevEnd = nowMs;
  let prevIso = etClock(nowMs).date;
  for (const k of keys) {
    const steps: Step[] = [];
    if (k === "day") {
      const o = openMs(dayIso), c = closeMs(dayIso);
      let t = Math.max(nowMs, o);
      // Hourly steps ending on the half hour (10:30 AM, 11:30 AM ...), the last one at the close.
      while (t < c - 60_000) {
        const c0 = etClock(t);
        const minsToHalf = ((30 - c0.mm) % 60 + 60) % 60 || 60;
        let end = t + minsToHalf * 60_000 - c0.ss * 1000;
        if (end - t < 20 * 60_000) end += 60 * 60_000;
        end = Math.min(end, c);
        steps.push({ seg: k, startMs: t, endMs: end, endIso: dayIso, label: etClockLabel(end) });
        t = end;
      }
      out.push({ key: k, endIso: dayIso, endMs: c, steps });
      prevEnd = c; prevIso = dayIso;
      continue;
    }
    const endRaw = ends[k];
    if (!endRaw) continue;
    const endIso = tradingOnOrBefore(endRaw);
    if (endIso <= prevIso) continue;
    const ends2: string[] = [];
    if (k === "week") {
      for (let d = nextTradingDay(prevIso); d <= endIso; d = nextTradingDay(d)) ends2.push(d);
    } else if (k === "month") {
      // Weekly steps: each week's last trading day, and the band's own end.
      for (let d = nextTradingDay(prevIso); d <= endIso; d = nextTradingDay(d)) {
        if (d === endIso || mondayOf(nextTradingDay(d)) !== mondayOf(d)) ends2.push(d);
      }
    } else {
      // Monthly steps: the third Friday of each month after the previous band, and the band's own end.
      let y = +prevIso.slice(0, 4), m0 = +prevIso.slice(5, 7) - 1;
      for (let i = 0; i < 6; i++) {
        const tf = tradingOnOrBefore(thirdFriday(y, m0));
        if (tf > prevIso && tf < endIso) ends2.push(tf);
        m0++; if (m0 > 11) { m0 = 0; y++; }
      }
      ends2.push(endIso);
    }
    const uniq = Array.from(new Set(ends2)).filter((d) => d > prevIso && d <= endIso).sort();
    let s = prevEnd;
    for (const d of uniq) {
      const e = closeMs(d);
      steps.push({ seg: k, startMs: s, endMs: e, endIso: d, label: k === "quarter" ? `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}` : shortDay(d) });
      s = e;
    }
    if (!steps.length) continue;
    out.push({ key: k, endIso, endMs: closeMs(endIso), steps });
    prevEnd = closeMs(endIso); prevIso = endIso;
  }
  return out;
}

/**
 * The horizons of a view that get no band of their own, and the legend line for each. futureSegments leaves out a
 * band whose end is not after the one inside it: on a week ending on the monthly expiry the month ends with the
 * week ("drawn as one"); after a Friday close the week's end is that Friday while the day band is the next session
 * (the week has ended). A horizon with no end read is not listed here (CI, Saturday 2026-12-12; review of #352).
 */
export function mergedHorizons(view: FractalView, segments: readonly Segment[], ends: HorizonEnds, nowMs: number): { merged: SegKey[]; notes: string[] } {
  const NAME: Record<SegKey, string> = { day: "today's", week: "the week's", month: "the month's", quarter: "the 3-month" };
  const keys = segmentsForView(view);
  const drawn = new Set(segments.map((g) => g.key));
  const merged = keys.filter((k) => !drawn.has(k) && !!ends[k]);
  const notes = merged.map((k) => {
    const end = tradingOnOrBefore(ends[k]!);
    const inner = segments.filter((g) => keys.indexOf(g.key) < keys.indexOf(k)).pop();
    const innerName = !inner ? null : inner.key === "day" ? (inner.endIso === etClock(nowMs).date ? "today's band" : "the next session's band") : `${NAME[inner.key]} band`;
    const own = NAME[k].charAt(0).toUpperCase() + NAME[k].slice(1);
    if (inner && end < inner.endIso) return `${own} range ended ${fullDay(end)}; the chart shows ${innerName}, ${fullDay(inner.endIso)}.`;
    return `No separate band for ${NAME[k]} range: it ends ${fullDay(end)}${inner ? `, the same day as ${innerName}` : ""}, so the two are drawn as one.`;
  });
  return { merged, notes };
}

// ── Per-step priced ranges (the range candles) ──────────────────────────────

/** One expiry's priced move: one standard deviation of the close on that date, in index points. */
export interface TermMove { expiry: string; oneSigma: number }
export interface PeriodRange {
  seg: SegKey; startMs: number; endMs: number; label: string;
  centre: number;
  /** One expected move either side (the wick) and the middle half (the body: 0.674 of it). */
  lo: number; hi: number; bodyLo: number; bodyHi: number; sigma: number;
  /** True when the step's end has no expiry of its own and the move was scaled from the nearest one. */
  scaled: boolean;
}
/** The middle half of a normal spread sits within 0.6745 standard deviations of its centre. */
export const MIDDLE_HALF_Z = 0.6745;

interface TermPoint { iso: string; T: number; v: number }

/**
 * The priced swing of each step. `terms` are the chain's per-expiry moves (server, Schwab chain): a step that
 * ends on an expiry's close uses the difference in that expiry's variance and the previous step's; any other
 * step is scaled from the nearest expiry by the square root of trading time, and says so.
 */
export function periodRanges(segments: readonly Segment[], terms: readonly TermMove[], centre: number, nowMs: number): PeriodRange[] {
  const pts: TermPoint[] = terms
    .filter((t) => fin(t.oneSigma) && t.oneSigma > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.expiry) && isTradingDay(t.expiry))
    .map((t) => ({ iso: t.expiry, T: sessionsBetween(nowMs, closeMs(t.expiry)), v: t.oneSigma * t.oneSigma }))
    .filter((t) => t.T > 0)
    .sort((a, b) => a.T - b.T);
  if (!pts.length || !fin(centre)) return [];
  const nearest = (T: number) => pts.reduce((a, b) => (Math.abs(b.T - T) < Math.abs(a.T - T) ? b : a));
  const vScaled = (T: number) => { const n = nearest(T); return (n.v * T) / n.T; };
  const out: PeriodRange[] = [];
  for (const seg of segments) for (const s of seg.steps) {
    const T0 = sessionsBetween(nowMs, s.startMs), T1 = sessionsBetween(nowMs, s.endMs);
    if (!(T1 > T0)) continue;
    const atEnd = s.endMs >= closeMs(s.endIso) - 60_000 ? pts.find((p) => p.iso === s.endIso) : undefined;
    const atStart = T0 === 0 ? { v: 0 } : pts.find((p) => Math.abs(p.T - T0) < 1e-6);
    let v: number, scaled: boolean;
    if (atEnd && atStart && atEnd.v - atStart.v > 0) { v = atEnd.v - atStart.v; scaled = false; }
    else { const n = nearest(T1); v = (n.v * (T1 - T0)) / n.T; scaled = true; }
    if (!(v > 0)) v = vScaled(T1 - T0);
    const sigma = Math.sqrt(v);
    out.push({ seg: s.seg, startMs: s.startMs, endMs: s.endMs, label: s.label, centre, sigma, lo: centre - sigma, hi: centre + sigma, bodyLo: centre - MIDDLE_HALF_Z * sigma, bodyHi: centre + MIDDLE_HALF_Z * sigma, scaled });
  }
  return out;
}

// ── Envelopes: the data interface ───────────────────────────────────────────

/** One horizon's range, from now to its last date. */
export interface EnvelopeRange {
  seg: SegKey;
  /** The date the range is for: its end bar is drawn at that date's close on the step axis. */
  endIso: string;
  /**
   * The price the envelope opens from at now: the model's price for the option-priced set. Another source (the
   * physics engine, shared/engineTypes.ts) can anchor on the settled close; lo and hi need not be symmetric about it.
   */
  anchor: number;
  lo: number; hi: number;
  /** Where the size came from, in words ("priced by options", "estimate from the VIX"), shown in the legend. */
  sizeFrom: string;
}
/**
 * A set of envelopes from one source. The option-priced set is the main one. A second set (for example the
 * physics engine while it is "in testing", its 10th to 90th percentile at each date) is drawn secondary: thinner,
 * no fill, no tag, clipped to the plot and left out of the price axis, and named in the legend.
 */
export interface EnvelopeSet {
  id: string;
  /** "Option prices", "Physics engine". */
  source: string;
  label: string;
  /**
   * The share of outcomes the range is built to hold: one expected move either way is about 0.68 under a normal
   * spread; a 10th-to-90th percentile range is 0.8. Printed with the set's label, so two sets are not read as alike.
   */
  coverage: number;
  inTesting?: boolean;
  secondary?: boolean;
  ranges: EnvelopeRange[];
}
/** One standard deviation either side holds this share of a normal spread. */
export const ONE_SIGMA_COVERAGE = 0.6827;

/** "about 68% of outcomes inside": a set's coverage, in words. */
export function coverageWords(c: number): string {
  return fin(c) && c > 0 && c < 1 ? `built to hold about ${Math.round(c * 100)}% of outcomes` : "coverage not stated";
}

/**
 * An envelope's edges at an instant: each edge opens from the anchor to its own end value by the square root of
 * trading time (lo and hi separately, so an uneven range stays uneven).
 */
export function envelopeAt(r: EnvelopeRange, atMs: number, nowMs: number): { lo: number; hi: number } {
  const T = sessionsBetween(nowMs, closeMs(r.endIso));
  const f = T > 0 ? Math.sqrt(Math.min(1, sessionsBetween(nowMs, atMs) / T)) : 1;
  return { lo: r.anchor - (r.anchor - r.lo) * f, hi: r.anchor + (r.hi - r.anchor) * f };
}

/**
 * The outline of an envelope in price and time: at now, at every given instant before its end, and at its end.
 * Worked out once per reply (the chart keeps it while the price ticks and the screen resizes); only the
 * pixels are redone per drawing.
 */
export function envelopePoints(r: EnvelopeRange, instants: readonly number[], nowMs: number): Array<{ ms: number; lo: number; hi: number }> {
  const endMs = closeMs(r.endIso);
  const T = sessionsBetween(nowMs, endMs);
  const at = (ms: number) => {
    const f = T > 0 ? Math.sqrt(Math.min(1, sessionsBetween(nowMs, ms) / T)) : 1;
    return { ms, lo: r.anchor - (r.anchor - r.lo) * f, hi: r.anchor + (r.hi - r.anchor) * f };
  };
  const mids = instants.filter((ms) => ms > nowMs && ms < endMs).slice().sort((a, b) => a - b);
  return [{ ms: nowMs, lo: r.anchor, hi: r.anchor }, ...mids.map(at), { ms: endMs, lo: r.lo, hi: r.hi }];
}

/** The prices the y axis must hold for a list of sets: the main sets only (a secondary set is clipped, not fitted). */
export function envelopeDomain(sets: readonly EnvelopeSet[]): number[] {
  return sets.filter((s) => !s.secondary).flatMap((s) => s.ranges.flatMap((r) => [r.lo, r.hi, r.anchor])).filter(fin);
}

/**
 * The envelopes a phone draws: the zoomed horizon's and the one just inside it (on 3 months, the month's; on
 * Today, only today's). The rest are listed under the chart as text (review of PR #344: four nested envelopes,
 * range boxes and routes crowded the 390 px chart).
 */
export function phoneEnvelopeSegs(view: FractalView): SegKey[] {
  const segs = segmentsForView(view);
  return segs.slice(-2);
}

const SEG_WORD: Record<SegKey, string> = { day: "Today", week: "Week", month: "Month", quarter: "3 months" };
/** "Fri Dec 11, 2026": a horizon's end on the chart, the year always (owner, 2026-12-13: the real expiry dates). */
export const tagDay = (iso: string) => `${DOW[dowOf(iso)]} ${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}, ${iso.slice(0, 4)}`;
/** A horizon's name with its real end date: "Today", "Next session Mon Dec 14, 2026", "Week to Fri Dec 18, 2026", "3 months to Fri Mar 19, 2027". */
export function horizonHead(seg: SegKey, endIso: string, todayIso: string): string {
  return seg === "day" ? (endIso === todayIso ? "Today" : `Next session ${tagDay(endIso)}`) : `${SEG_WORD[seg]} to ${tagDay(endIso)}`;
}
/** The tag at an envelope's right edge: "Week to Fri Dec 11, 2026: 7,140 to 7,260". */
export function envelopeTag(r: EnvelopeRange, todayIso: string): { head: string; range: string; full: string } {
  const head = horizonHead(r.seg, r.endIso, todayIso);
  const range = `${priceText(r.lo)} to ${priceText(r.hi)}`;
  return { head: `${head}:`, range, full: `${head}: ${range}` };
}

export interface HorizonLike {
  horizon: FractalView; spot: number; targetIso?: string | null;
  audit: { scenarioTargets?: { horizonEM?: number } | null; expectedMove?: { oneSigma?: number; source?: string } | null };
}
const SIZE_FROM: Record<string, string> = { "0dte-straddle": "priced by same-day options", "implied-atm": "priced by options", "vix-scaled": "estimate from the VIX", "fixed-fallback": "fixed stand-in" };

/** The option-priced envelopes, one per built horizon: the same move the bull and bear paths end on. */
export function optionEnvelopes(hs: Partial<Record<FractalView, HorizonLike | null>>, nowMs: number): EnvelopeSet {
  const ranges: EnvelopeRange[] = [];
  for (const seg of SEG_ORDER) {
    const h = hs[VIEW_OF_SEG[seg]];
    const em = h?.audit?.scenarioTargets?.horizonEM ?? h?.audit?.expectedMove?.oneSigma;
    if (!h || !fin(h.spot) || !fin(em) || !(em > 0) || !h.targetIso) continue;
    const endIso = seg === "day" ? daySession(h.targetIso, nowMs) : tradingOnOrBefore(h.targetIso);
    ranges.push({ seg, endIso, anchor: h.spot, lo: h.spot - em, hi: h.spot + em, sizeFrom: SIZE_FROM[h.audit?.expectedMove?.source ?? ""] ?? "priced move" });
  }
  return { id: "options", source: "Option prices", label: "Priced range (one expected move either way)", coverage: ONE_SIGMA_COVERAGE, ranges };
}

// ── Real candles left of "now" ──────────────────────────────────────────────

export interface Bar { t: number; o: number; h: number; l: number; c: number }
export interface DayBar { date: string; open: number; high: number; low: number; close: number }
export interface Candle { label: string; o: number; h: number; l: number; c: number; partial: boolean; key: string }
/** How many real candles each view shows left of "now". */
export const PAST_COUNT: Record<FractalView, number> = { daily: 13, weekly: 5, monthly: 4, quarterly: 3 };
export const PAST_UNIT: Record<FractalView, string> = { daily: "30 minutes", weekly: "session", monthly: "week", quarterly: "month" };

const okBar = (b: { o: number; h: number; l: number; c: number }) => [b.o, b.h, b.l, b.c].every((x) => fin(x) && x > 0) && b.h >= b.l;
const merge = (xs: Array<{ o: number; h: number; l: number; c: number }>) => ({ o: xs[0].o, h: Math.max(...xs.map((x) => x.h)), l: Math.min(...xs.map((x) => x.l)), c: xs[xs.length - 1].c });

/** Today's (or the latest session's) intraday bars as one bar for the session so far. */
function sessionSoFar(intra: readonly Bar[]): { date: string; bar: { o: number; h: number; l: number; c: number } } | null {
  const good = intra.filter(okBar).slice().sort((a, b) => a.t - b.t);
  if (!good.length) return null;
  const date = etClock(good[good.length - 1].t).date;
  const day = good.filter((b) => etClock(b.t).date === date && etClock(b.t).minutes >= REGULAR_OPEN_MIN && etClock(b.t).minutes < (sessionCloseMinutes(date) ?? 960));
  return day.length ? { date, bar: merge(day) } : null;
}

/**
 * The real candles left of "now" for a view: the latest session in 30-minute candles (daily view), the last
 * sessions (weekly), weeks (monthly) or months (quarterly), oldest first. A session in progress that the daily
 * bars do not hold yet is built from the intraday bars and marked partial.
 */
export function pastCandles(view: FractalView, daily: readonly DayBar[], intra: readonly Bar[], nowMs: number): Candle[] {
  const n = PAST_COUNT[view];
  if (view === "daily") {
    const good = intra.filter(okBar).slice().sort((a, b) => a.t - b.t);
    if (!good.length) return [];
    const date = etClock(good[good.length - 1].t).date;
    const groups = new Map<number, Bar[]>();
    for (const b of good) {
      const c = etClock(b.t);
      if (c.date !== date || c.minutes < REGULAR_OPEN_MIN || c.minutes >= (sessionCloseMinutes(date) ?? 960)) continue;
      const k = Math.floor((c.minutes - REGULAR_OPEN_MIN) / 30);
      (groups.get(k) ?? groups.set(k, []).get(k)!).push(b);
    }
    const keys = [...groups.keys()].sort((a, b) => a - b);
    const closeM = sessionCloseMinutes(date) ?? 960;
    return keys.map((k) => {
      const bars = groups.get(k)!;
      const endMin = Math.min(closeM, REGULAR_OPEN_MIN + (k + 1) * 30);
      const partial = nowMs < etWallToEpochMs(date, endMin);
      return { key: `${date}-${k}`, label: etClockLabel(etWallToEpochMs(date, REGULAR_OPEN_MIN + k * 30)), ...merge(bars), partial };
    }).slice(-n);
  }
  const days = daily.map((d) => ({ date: d.date, o: d.open, h: d.high, l: d.low, c: d.close })).filter(okBar).sort((a, b) => (a.date < b.date ? -1 : 1));
  const today = sessionSoFar(intra);
  const todayIso = etClock(nowMs).date;
  if (today && !days.some((d) => d.date === today.date)) days.push({ date: today.date, ...today.bar });
  const inProgress = (d: string) => d === todayIso && nowMs < closeMs(d);
  if (view === "weekly") return days.slice(-n).map((d) => ({ key: d.date, label: shortDay(d.date), o: d.o, h: d.h, l: d.l, c: d.c, partial: inProgress(d.date) }));
  const keyOf = (d: string) => (view === "monthly" ? mondayOf(d) : d.slice(0, 7));
  const groups = new Map<string, typeof days>();
  for (const d of days) (groups.get(keyOf(d.date)) ?? groups.set(keyOf(d.date), []).get(keyOf(d.date))!).push(d);
  const keys = [...groups.keys()].sort();
  const curKey = keyOf(todayIso);
  return keys.slice(-n).map((k) => {
    const g = groups.get(k)!;
    const label = view === "monthly" ? `Wk ${shortDay(k).slice(4)}` : `${MON[+k.slice(5, 7) - 1]} ${k.slice(2, 4)}`;
    // The current week or month is still forming: partial until its last session has closed.
    const partial = k === curKey;
    return { key: k, label, ...merge(g), partial };
  });
}

// ── The routes through the model's levels ───────────────────────────────────

export interface RouteLevel { kind: string; price: number; /** Set when the route turns at the edge of a band (a volume area), not at a line. */ edge?: "low" | "high" }
export interface RouteStop { price: number; kind: string | null; edge?: "low" | "high" }

/**
 * The prices a route may turn at, from the levels drawn on the chart. A line is its own price. A band (an
 * unusual-volume area) is turned at its edge nearest the price: its low edge when it is above the price, its high
 * edge when below, both edges when the price is inside it (review of PR #344: the middle of a band is not where
 * price meets it). Independent of the screen: every drawn level, not only the ones named in the gutter.
 */
export function routeLevels(levels: ReadonlyArray<{ kind: string; price: number; band?: { low: number; high: number } }>, spot: number): RouteLevel[] {
  const out: RouteLevel[] = [];
  for (const l of levels) {
    if (l.band && fin(l.band.low) && fin(l.band.high) && l.band.high >= l.band.low) {
      if (l.band.low > spot) out.push({ kind: l.kind, price: l.band.low, edge: "low" });
      else if (l.band.high < spot) out.push({ kind: l.kind, price: l.band.high, edge: "high" });
      else { out.push({ kind: l.kind, price: l.band.low, edge: "low" }); out.push({ kind: l.kind, price: l.band.high, edge: "high" }); }
    } else if (fin(l.price)) out.push({ kind: l.kind, price: l.price });
  }
  return out;
}
export interface RouteLeg { from: number; to: number; pct: number; toKind: string | null }
export interface Route { kind: "bull" | "base" | "bear"; stops: RouteStop[]; legs: RouteLeg[]; end: number; totalPct: number }
/**
 * Stops must be at least this share of the move apart (the first stop excepted), so a route turns at a few
 * distinct levels, not at every line. Hand-set.
 */
export const ROUTE_MIN_GAP_SHARE = 0.25;
/** At most this many levels on a route before its end. Hand-set. */
export const ROUTE_MAX_STOPS = 3;
/**
 * A level closer to the price than this share of the move is "at the price": no route turns there and it is not
 * an edge of the middle range (seen in CI, 2026-12-07: a box between 7,330 and 7,331, 0.0% wide). Hand-set.
 */
export const AT_PRICE_SHARE = 0.05;

function legsOf(prices: RouteStop[], ref: number): RouteLeg[] {
  const out: RouteLeg[] = [];
  for (let i = 1; i < prices.length; i++) out.push({ from: prices[i - 1].price, to: prices[i].price, pct: ((prices[i].price - prices[i - 1].price) / ref) * 100, toKind: prices[i].kind });
  return out;
}

/**
 * The three routes. Bull: from the price to the nearest level above, then to levels at least a quarter of the
 * move further on (at most three), then to the top of the priced move. Bear: the same downward. Base: to the
 * nearest level above, the nearest level below, and back to the price (the middle range). Only prices of real
 * levels inside the move are used; with none, a route goes straight to its end.
 */
export function pivotRoutes(spot: number, levels: readonly RouteLevel[], ends: { bull: number; base: number; bear: number }): Route[] {
  const move = Math.max(ends.bull - spot, spot - ends.bear);
  const usable = levels.filter((l) => fin(l.price) && l.price > ends.bear && l.price < ends.bull && Math.abs(l.price - spot) > Math.max(1e-9, AT_PRICE_SHARE * move));
  const pick = (dir: 1 | -1): RouteStop[] => {
    const side = usable.filter((l) => (l.price - spot) * dir > 0).sort((a, b) => (a.price - b.price) * dir);
    const out: RouteStop[] = [];
    for (const l of side) {
      if (out.length >= ROUTE_MAX_STOPS) break;
      if (out.length && (l.price - out[out.length - 1].price) * dir < ROUTE_MIN_GAP_SHARE * move) continue;
      if (out.some((o) => Math.abs(o.price - l.price) < 1e-9)) continue;
      out.push({ price: l.price, kind: l.kind, ...(l.edge ? { edge: l.edge } : {}) });
    }
    return out;
  };
  const start: RouteStop = { price: spot, kind: null };
  const up = pick(1), dn = pick(-1);
  const mk = (kind: Route["kind"], mid: RouteStop[], end: number): Route => {
    const stops = [start, ...mid, { price: end, kind: null }];
    return { kind, stops, legs: legsOf(stops, spot), end, totalPct: ((end - spot) / spot) * 100 };
  };
  const baseMid = [up[0], dn[0]].filter(Boolean) as RouteStop[];
  return [mk("bull", up, ends.bull), mk("base", baseMid, ends.base), mk("bear", dn, ends.bear)];
}

export interface ChopBox { lo: number; hi: number; loKind: string; hiKind: string; loEdge?: "low" | "high"; hiEdge?: "low" | "high"; widthPct: number }
/** The middle range: the nearest level above and below the price, both inside the priced move. */
export function chopBox(spot: number, levels: readonly RouteLevel[], ends: { bull: number; bear: number }): ChopBox | null {
  const move = Math.max(ends.bull - spot, spot - ends.bear);
  const inside = levels.filter((l) => fin(l.price) && l.price > ends.bear && l.price < ends.bull && Math.abs(l.price - spot) > AT_PRICE_SHARE * move);
  const hi = inside.filter((l) => l.price > spot).sort((a, b) => a.price - b.price)[0];
  const lo = inside.filter((l) => l.price < spot).sort((a, b) => b.price - a.price)[0];
  if (!hi || !lo) return null;
  return { lo: lo.price, hi: hi.price, loKind: lo.kind, hiKind: hi.kind, ...(lo.edge ? { loEdge: lo.edge } : {}), ...(hi.edge ? { hiEdge: hi.edge } : {}), widthPct: ((hi.price - lo.price) / spot) * 100 };
}

/**
 * A short CDF grid, P(close <= k), from the distribution the view's odds were read from: `points` steps either side
 * of the centre, `sd` apart, plus the exact prices given (the bull and bear ends), kept non-decreasing.
 * server/models.ts publishes it beside the odds, so a chance read from it and the odds are one distribution.
 */
export function cdfGrid(cdf: (k: number) => number, centre: number, sd: number, exact: readonly number[] = [], half = 40, per = 10): Array<{ k: number; p: number }> {
  if (!fin(centre) || !fin(sd) || !(sd > 0)) return [];
  const ks = new Set<number>();
  for (let i = -half; i <= half; i++) { const k = centre + (i / per) * sd; if (k > 0) ks.add(+k.toFixed(2)); }
  for (const k of exact) if (fin(k) && k > 0) ks.add(k);
  let run = 0;
  return [...ks].sort((a, b) => a - b).map((k) => {
    const raw = cdf(k);
    run = Math.max(run, fin(raw) ? Math.max(0, Math.min(1, raw)) : run);
    return { k, p: +run.toFixed(6) };
  });
}

/** Above this, a box's raw odds exceeding the raw base odds read from the same grid is a fault, not rounding. */
export const ODDS_EXCESS_TOLERANCE = 1e-6;
export interface MiddleRangeOdds {
  /** Whole percent shown, or null when not read. */
  pct: number | null;
  /** P(lo < close < hi) and P(bear < close < bull) read from the same grid; null when not read. */
  raw: number | null; rawBase: number | null;
  /** How far the raw box odds exceed the raw base odds beyond ODDS_EXCESS_TOLERANCE; null when they do not. */
  excess: number | null;
  /**
   * Whole points the box's figure is above the base odds shown beside it, when that is 2 or more; null otherwise.
   * Flagged even when the raw grid check passes (review of PR #344): the reader compares the two figures printed.
   */
  overShown: number | null;
}
/**
 * The option-implied chance, in whole percent, of a close inside the middle range, read from the view's own grid.
 * Not read when the view's odds are not option-priced or the grid does not reach the box. Checked against the
 * unrounded base odds F(bull) - F(bear) from the same grid: a box inside the move cannot hold more. Only the display
 * rounding is allowed for (the base odds shown are rounded to sum to 100 with the other two, so a box at the full
 * base can round one point over them; it is then shown at the base's figure). Any excess beyond that is flagged
 * (`excess`), never hidden; so is a box figure 2 or more points above the base figure shown (`overShown`), even
 * when the raw check passes (the base shown can come from another source than this grid).
 */
export function middleRangeOdds(points: ReadonlyArray<{ k: number; p: number }> | null | undefined, box: { lo: number; hi: number } | null, baseOddsPct: number | null | undefined, ends?: { bull: number; bear: number } | null): MiddleRangeOdds {
  const none: MiddleRangeOdds = { pct: null, raw: null, rawBase: null, excess: null, overShown: null };
  if (!points || !box) return none;
  const raw = cdfBetween(points, box.lo, box.hi);
  if (raw == null) return none;
  const rawBase = ends ? cdfBetween(points, ends.bear, ends.bull) : null;
  const excess = rawBase != null && raw - rawBase > ODDS_EXCESS_TOLERANCE ? raw - rawBase : null;
  let pct = Math.round(raw * 100);
  // Display slack only: a box within the base by the raw numbers never prints more than the base figure shown.
  if (excess == null && fin(baseOddsPct) && pct > Math.round(baseOddsPct) && pct - Math.round(baseOddsPct) <= 1) pct = Math.round(baseOddsPct);
  const overShown = fin(baseOddsPct) && pct - Math.round(baseOddsPct) >= 2 ? pct - Math.round(baseOddsPct) : null;
  return { pct, raw, rawBase, excess, overShown };
}

/** The least distance between two arrowheads that still leaves them apart: a head's own length on the chart, and a hair. */
export const HEAD_APART_MIN = 12.5;

/**
 * Arrowheads kept apart: each route's turn points in order, and any turn closer than `gap` px to one already
 * placed (another route turning at the same level, at the same spot) slides along its level line, right then
 * left, within xMin..xMax. The route's end (its last point) does not move. Review of PR #344: the bull and
 * base arrowheads lay on top of each other at the first level.
 *
 * Those slides are whole steps of `gap`. On a 320 px phone, with the first level above and the first below both close
 * to the price, none of them is free, and the two heads stayed on each other (seen on the 3-month view on Dec 28, 2026).
 * Then the turns are placed together (placeTurns): any spot on their own levels, each route still running left to right,
 * the first that keeps them `gap` apart, or the most room under it that can be had.
 */
export function separateTurns<T extends { x: number; y: number }>(routes: ReadonlyArray<ReadonlyArray<T>>, gap: number, xMin: number, xMax: number): T[][] {
  const placed: Array<{ x: number; y: number }> = [];
  const near = (x: number, y: number) => placed.some((p) => Math.hypot(p.x - x, p.y - y) < gap);
  let clash = false;
  const stepped = routes.map((pts) => pts.map((p, i) => {
    if (i === 0) return p;
    let x = p.x;
    if (i < pts.length - 1 && near(x, p.y)) {
      for (let k = 1; k <= 6; k++) {
        const right = p.x + k * gap, left = p.x - k * gap;
        if (right <= xMax && !near(right, p.y)) { x = right; break; }
        if (left >= xMin && !near(left, p.y)) { x = left; break; }
      }
      if (x === p.x) clash = true;
    }
    placed.push({ x, y: p.y });
    return x === p.x ? p : { ...p, x };
  }));
  if (!clash) return stepped;
  for (const g of [gap, (gap + HEAD_APART_MIN) / 2, HEAD_APART_MIN]) {
    const xs = placeTurns(routes, Math.min(gap, g), xMin, xMax);
    if (xs) return routes.map((pts, r) => pts.map((p, i) => (xs[r][i] === p.x ? p : { ...p, x: xs[r][i] })));
  }
  return stepped;
}

/** Every turn's x so that all heads are `gap` apart, each as near its own spot as the ones before it allow; null when none is found. */
function placeTurns(routes: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>, gap: number, xMin: number, xMax: number): number[][] | null {
  const xs = routes.map((pts) => pts.map((p) => p.x));
  // The ends are fixed, so they are taken first.
  const taken = routes.filter((pts) => pts.length > 1).map((pts) => ({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y }));
  const turns = routes.flatMap((pts, r) => pts.map((p, i) => ({ r, i, p })).filter(({ i }) => i > 0 && i < pts.length - 1));
  const free = (x: number, y: number) => taken.every((t) => Math.hypot(t.x - x, t.y - y) >= gap);
  let budget = 20_000; // a chart draws at most eight turns; this bounds a drawing that has no answer
  const put = (k: number): boolean => {
    if (k === turns.length) return true;
    const { r, i, p } = turns[k];
    // Left to right: past the route's last turn, with room for the ones still to come.
    const from = i === 1 ? xMin : Math.max(xMin, xs[r][i - 1] + 1);
    for (let d = 0; d <= xMax - xMin; d += 2) for (const x of d === 0 ? [p.x] : [p.x + d, p.x - d]) {
      if (x < from || x > xMax || !free(x, p.y)) continue;
      if (--budget < 0) return false;
      xs[r][i] = x; taken.push({ x, y: p.y });
      if (put(k + 1)) return true;
      taken.pop(); xs[r][i] = p.x;
    }
    return false;
  };
  return put(0) ? xs : null;
}

/** Option-implied chance of a close between lo and hi, from (strike, P(close below strike)) points; null outside the grid. */
export function cdfBetween(points: ReadonlyArray<{ k: number; p: number }>, lo: number, hi: number): number | null {
  const pts = points.filter((x) => fin(x.k) && fin(x.p)).slice().sort((a, b) => a.k - b.k);
  if (pts.length < 2 || !(hi > lo)) return null;
  const at = (k: number): number | null => {
    if (k < pts[0].k || k > pts[pts.length - 1].k) return null;
    for (let i = 1; i < pts.length; i++) if (k <= pts[i].k) {
      const a = pts[i - 1], b = pts[i];
      return b.k === a.k ? b.p : a.p + ((k - a.k) / (b.k - a.k)) * (b.p - a.p);
    }
    return pts[pts.length - 1].p;
  };
  const a = at(lo), b = at(hi);
  if (a == null || b == null) return null;
  return Math.max(0, Math.min(1, b - a));
}

// ── Label placement ──────────────────────────────────────────────────────────

export interface Rect { x: number; y: number; w: number; h: number }
const overlaps = (a: Rect, b: Rect, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/**
 * Tags that want their right edge at `xRight`, in rows: each goes into the first row where it does not touch
 * a tag already there (clamped to minX..maxX). Returns each tag's row and left x.
 */
export function stackTags(tags: ReadonlyArray<{ id: string; xRight: number; w: number }>, minX: number, maxX: number, gap = 6): Array<{ id: string; row: number; x: number }> {
  const rows: Array<Array<{ x: number; w: number }>> = [];
  const out: Array<{ id: string; row: number; x: number }> = [];
  for (const t of tags.slice().sort((a, b) => a.xRight - b.xRight)) {
    const x = Math.max(minX, Math.min(maxX - t.w, t.xRight - t.w));
    let r = rows.findIndex((row) => row.every((o) => x >= o.x + o.w + gap || x + t.w + gap <= o.x));
    if (r < 0) { rows.push([]); r = rows.length - 1; }
    rows[r].push({ x, w: t.w });
    out.push({ id: t.id, row: r, x });
  }
  return out;
}

/**
 * Labels placed in turn at the first of their candidate spots that stays inside `bounds` and touches neither a
 * label already placed nor an obstacle. A label with no free spot is left out (the caller says where it went).
 */
export function placeLabels(items: ReadonlyArray<{ id: string; w: number; h: number; spots: ReadonlyArray<{ x: number; y: number }> }>, obstacles: readonly Rect[], bounds: Rect, gap = 3): Array<{ id: string; x: number; y: number } | { id: string; dropped: true }> {
  const taken: Rect[] = [];
  return items.map((it) => {
    for (const s of it.spots) {
      const r = { x: s.x, y: s.y, w: it.w, h: it.h };
      if (r.x < bounds.x || r.y < bounds.y || r.x + r.w > bounds.x + bounds.w || r.y + r.h > bounds.y + bounds.h) continue;
      if (taken.some((o) => overlaps(r, o, gap)) || obstacles.some((o) => overlaps(r, o, 0))) continue;
      taken.push(r);
      return { id: it.id, x: r.x, y: r.y };
    }
    return { id: it.id, dropped: true as const };
  });
}

/**
 * What a label on the routes must not cover (re-review of PR #344: turn labels sat on arrowheads and route legs):
 * a box of `head` px around every route point after the first, the bounding box of the arrowhead drawn there
 * (`arrowLen` px long, its tip `arrowTip` px past the point, `arrowHalf` px either side of the leg), and boxes of
 * `sampleHalf` px around points every `sampleStep` px along each leg. With a step no more than the half size,
 * a label clear of every sample box is at least sampleHalf - sampleStep / 2 px from the leg's centre line.
 */
export function routeObstacles(routes: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>, o: { head?: number; arrowLen?: number; arrowTip?: number; arrowHalf?: number; sampleStep?: number; sampleHalf?: number } = {}): Rect[] {
  const head = o.head ?? 14, len = o.arrowLen ?? 9.6, tip = o.arrowTip ?? 2.4, half = o.arrowHalf ?? 6, step = o.sampleStep ?? 4, sh = o.sampleHalf ?? 5;
  const out: Rect[] = [];
  for (const pts of routes) for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    out.push({ x: b.x - head / 2, y: b.y - head / 2, w: head, h: head });
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    if (L > 0) {
      const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
      const corners = [
        { x: b.x + ux * tip, y: b.y + uy * tip },
        { x: b.x - ux * len + nx * half, y: b.y - uy * len + ny * half },
        { x: b.x - ux * len - nx * half, y: b.y - uy * len - ny * half },
      ];
      const x0 = Math.min(...corners.map((c) => c.x)) - 1, y0 = Math.min(...corners.map((c) => c.y)) - 1;
      out.push({ x: x0, y: y0, w: Math.max(...corners.map((c) => c.x)) + 1 - x0, h: Math.max(...corners.map((c) => c.y)) + 1 - y0 });
    }
    const n = Math.max(1, Math.ceil(L / step));
    for (let k = 0; k <= n; k++) {
      const x = a.x + (dx * k) / n, y = a.y + (dy * k) / n;
      out.push({ x: x - sh, y: y - sh, w: 2 * sh, h: 2 * sh });
    }
  }
  return out;
}

/** Axis labels centred at `x`, kept in priority order (lower first) when they do not touch one already kept. */
export function pickTicks<T extends { x: number; w: number; priority: number }>(items: readonly T[], minX: number, maxX: number, gap = 6): T[] {
  const kept: T[] = [];
  for (const it of items.slice().sort((a, b) => a.priority - b.priority)) {
    const l = it.x - it.w / 2, r = it.x + it.w / 2;
    if (l < minX - 1 || r > maxX + 1) continue;
    if (kept.some((k) => l < k.x + k.w / 2 + gap && k.x - k.w / 2 < r + gap)) continue;
    kept.push(it);
  }
  return kept.sort((a, b) => a.x - b.x);
}

/**
 * The x of each step and band across a width. Every band (today, rest of the week, rest of the month, rest of
 * 3 months) gets the same width, and inside a band every step the same width: a segmented, labelled-step axis,
 * not to time scale (said on the chart).
 */
export function stepXs(segments: readonly Segment[], x0: number, x1: number): { steps: Array<Step & { x0: number; x1: number }>; bands: Array<{ key: SegKey; x0: number; x1: number; endIso: string }> } {
  const used = segments.filter((s) => s.steps.length > 0);
  const bw = (x1 - x0) / Math.max(1, used.length);
  const steps: Array<Step & { x0: number; x1: number }> = [];
  const bands: Array<{ key: SegKey; x0: number; x1: number; endIso: string }> = [];
  used.forEach((s, bi) => {
    const b0 = x0 + bi * bw, sw = bw / s.steps.length;
    s.steps.forEach((st, i) => steps.push({ ...st, x0: b0 + i * sw, x1: b0 + (i + 1) * sw }));
    bands.push({ key: s.key, x0: b0, x1: b0 + bw, endIso: s.endIso });
  });
  return { steps, bands };
}

/** Tags in reading order, left to right, wrapping to a new row when the next one would not fit (phones). */
export function flowTags(tags: ReadonlyArray<{ id: string; w: number }>, minX: number, maxX: number, gap = 6): Array<{ id: string; row: number; x: number }> {
  const out: Array<{ id: string; row: number; x: number }> = [];
  let row = 0, x = minX;
  for (const t of tags) {
    if (x > minX && x + t.w > maxX) { row++; x = minX; }
    out.push({ id: t.id, row, x });
    x += t.w + gap;
  }
  return out;
}

/** The x of an instant on the step axis: linear inside the step that holds it. */
export function xOfTime(steps: ReadonlyArray<{ startMs: number; endMs: number; x0: number; x1: number }>, ms: number): number | null {
  if (!steps.length) return null;
  if (ms <= steps[0].startMs) return steps[0].x0;
  for (const s of steps) if (ms <= s.endMs) return s.x0 + ((ms - s.startMs) / Math.max(1, s.endMs - s.startMs)) * (s.x1 - s.x0);
  return steps[steps.length - 1].x1;
}

/** The note that says which time axis this is. */
export function axisNote(view: FractalView): string {
  const units = segmentsForView(view).map((k) => STEP_NAME[k]);
  const list = units.length > 1 ? `${units.slice(0, -1).join(", ")} or ${units[units.length - 1]}` : units[0];
  return `Time: labelled steps, not to scale. Right of now each band (one horizon) is drawn the same width, and each step in it is one ${list}; each candle left of now is ${view === "daily" ? "" : "one "}${PAST_UNIT[view]}.`;
}
