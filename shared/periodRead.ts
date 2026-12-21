// shared/periodRead.ts
//
// One read for every period card, on the tab and in the share picture (owner, Monday, December 14, 2026, 2:41 AM ET:
// "each day should offer every upside and downside to chop areas at price pivots"): the Week image's days, the 0DTE
// session's hours, the Month view's weeks and the 3 Months view's months. From real levels only:
//   - Upside: the levels over the price, nearest first, up to the top of the period's own priced range
//   - Chop zone: the zone between the nearest level below and above the price inside that range (shared/modelFractal.ts
//     chopBox), named by its two levels, with the option-priced chance of a close inside it only when the view's grid
//     is for that period's own expiry
//   - Downside: the levels under the price, nearest first, down to the range's bottom
// The levels are the period's floor pivots (Pivot, R1, S1, R2, S2 from its prior period) when that prior period has
// traded, else the latest pivots, labelled so; with the plan's Ceiling, Floor and Hold line, and the period expiry's Call
// wall, Put wall and Max pain. No level, range or chance is made up: a missing part says "not read" with why.

import { chopBox } from "./modelFractal";
import { periodPivots, type PivotDayBar, type PivotPeriod } from "./floorPivots";
import { addDays, isTradingDay } from "./exchangeCalendar";
import { fullDate } from "./fullDate";

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const px = (x: number) => Math.round(x).toLocaleString("en-US");
const pc = (x: number) => (x < 0.005 ? "<1%" : x > 0.995 ? ">99%" : `${Math.round(x * 100)}%`);
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const day = (iso: string) => `${DOW[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${fullDate(iso)}`;

export interface ReadLevel { name: string; price: number }
export interface PeriodRead {
  /** The period's own priced range (one standard deviation of its close), or null with why. */
  lo: number | null; hi: number | null;
  up: ReadLevel[];
  down: ReadLevel[];
  chop: { lo: number; hi: number; loName: string; hiName: string; odds: number | null; expiry: string | null } | null;
  /** Where the pivots come from, in a few words. */
  levelsFrom: string;
  why: string | null;
}

/** P(close <= k) by straight lines on the grid; null outside it. */
function cdfAt(points: ReadonlyArray<{ k: number; p: number }>, k: number): number | null {
  const pts = points.filter((x) => fin(x.k) && fin(x.p)).slice().sort((a, b) => a.k - b.k);
  if (pts.length < 2 || k < pts[0].k || k > pts[pts.length - 1].k) return null;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (k <= b.k) return b.k === a.k ? b.p : a.p + ((k - a.k) / (b.k - a.k)) * (b.p - a.p); }
  return null;
}

/**
 * The pivots of a period that starts on `startIso`: from its prior period when that has traded (in the bars), else the
 * latest pivots the bars give, labelled with the period they belong to.
 */
export function periodPivotLevels(per: PivotPeriod, bars: readonly PivotDayBar[], startIso: string): { levels: ReadLevel[]; from: string } {
  const sorted = bars.filter((b) => [b.open, b.high, b.low, b.close].every(fin)).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!sorted.length) return { levels: [], from: "pivots not read: no daily bars" };
  const last = sorted[sorted.length - 1].date;
  // The period's own start: its first day (the session, the week's Monday, the month's first day).
  const dow = new Date(`${startIso}T12:00:00Z`).getUTCDay();
  const begin = per === "day" ? startIso : per === "week" ? addDays(startIso, -((dow + 6) % 7)) : `${startIso.slice(0, 7)}-01`;
  // The prior period has traded when the bars reach its last session (the session before the period begins).
  const priorTraded = last >= prevTrading(begin);
  let s = startIso;
  let label = `Pivots from the prior ${per === "day" ? "session" : per}`;
  if (!priorTraded) {
    // A later period whose prior period has not traded yet: the next session's pivots, said so.
    s = nextAfter(last);
    label = `Pivots as of ${day(s)}; the prior ${per === "day" ? "session" : per} has not traded`;
  }
  const r = periodPivots(per, sorted, s);
  if (!r.pivots) return { levels: [], from: `pivots not read: ${r.reason ?? "no prior period"}` };
  const p = r.pivots;
  return { levels: [{ name: "Pivot", price: p.p }, { name: "R1", price: p.r1 }, { name: "S1", price: p.s1 }, { name: "R2", price: p.r2 }, { name: "S2", price: p.s2 }], from: label };
}
function prevTrading(iso: string): string { let d = addDays(iso, -1); for (let k = 0; k < 7 && !isTradingDay(d); k++) d = addDays(d, -1); return d; }
function nextAfter(iso: string): string { let d = addDays(iso, 1); for (let k = 0; k < 7 && !isTradingDay(d); k++) d = addDays(d, 1); return d; }

/** The read for one period. `maxEach` levels each way at most. */
export function periodRead(i: {
  spot: number | null;
  levels: readonly ReadLevel[];
  range: { lo: number; hi: number } | null;
  rangeWhy?: string | null;
  cdf: { expiry: string | null; points: ReadonlyArray<{ k: number; p: number }> } | null;
  expiryIso: string | null;
  levelsFrom: string;
  maxEach?: number;
}): PeriodRead {
  const n = i.maxEach ?? 3;
  if (!fin(i.spot)) return { lo: null, hi: null, up: [], down: [], chop: null, levelsFrom: i.levelsFrom, why: "no price read" };
  const spot = i.spot;
  const lo = i.range && fin(i.range.lo) ? i.range.lo : null, hi = i.range && fin(i.range.hi) ? i.range.hi : null;
  // One name per price (the first given wins: the plan's own names before the pivots).
  const lv: ReadLevel[] = [];
  for (const l of i.levels) if (fin(l.price) && !lv.some((x) => Math.abs(x.price - l.price) < 0.5)) lv.push(l);
  const near = Math.max(0.5, spot * 0.0002);
  const up = lv.filter((l) => l.price > spot + near && (hi == null || l.price <= hi)).sort((a, b) => a.price - b.price).slice(0, n);
  const down = lv.filter((l) => l.price < spot - near && (lo == null || l.price >= lo)).sort((a, b) => b.price - a.price).slice(0, n);
  let chop: PeriodRead["chop"] = null;
  if (lo != null && hi != null) {
    // The chop zone at the price's pivots: the nearest level each side inside the period's range (chopBox); when the
    // range holds none on a side, the nearest level that side at any distance, so every period names its chop area.
    const box = chopBox(spot, lv.map((l) => ({ kind: l.name, price: l.price })), { bull: hi, bear: lo });
    const at = Math.max(near, (hi - lo) * 0.02);
    const nUp = lv.filter((l) => l.price > spot + at).sort((a, b) => a.price - b.price)[0];
    const nDn = lv.filter((l) => l.price < spot - at).sort((a, b) => b.price - a.price)[0];
    const c = box ? { lo: box.lo, hi: box.hi, loKind: box.loKind, hiKind: box.hiKind } : nUp && nDn ? { lo: nDn.price, hi: nUp.price, loKind: nDn.name, hiKind: nUp.name } : null;
    if (c) {
      const own = i.cdf && i.cdf.expiry && i.expiryIso && i.cdf.expiry === i.expiryIso ? i.cdf.points : null;
      const a = own ? cdfAt(own, c.lo) : null, b = own ? cdfAt(own, c.hi) : null;
      chop = { lo: c.lo, hi: c.hi, loName: c.loKind, hiName: c.hiKind, odds: a != null && b != null && b >= a ? b - a : null, expiry: own ? i.expiryIso : null };
    }
  }
  return { lo, hi, up, down, chop, levelsFrom: i.levelsFrom, why: lo == null || hi == null ? (i.rangeWhy ?? "priced range not read") : null };
}

/** Why no chop zone was found inside a read range: the side with no level, in a few words. */
function chopMissing(r: PeriodRead): string {
  if (r.lo == null || r.hi == null) return "Chop zone not read";
  return "Chop zone: no level read on one side";
}
/** " to 7,622" unless the last level listed is the range's edge itself. */
const edge = (xs: ReadLevel[], at: number) => (xs.length && Math.abs(xs[xs.length - 1].price - at) < 1 ? "" : ` to ${px(at)}`);

/**
 * The read as card lines (owner, Monday, December 14, 2026, 2:41 AM ET: "every upside and downside to chop areas at
 * price pivots"): Upside, Chop zone and Downside, sentence case, one name for each everywhere (tab, image, Details).
 */
export function readLines(r: PeriodRead, opts: { names?: boolean } = {}): { above: string; chop: string; below: string } {
  const list = (xs: ReadLevel[]) => xs.map((l) => (opts.names ? `${px(l.price)} ${l.name}` : px(l.price))).join(" → ");
  const above = r.hi == null ? "Upside: priced range not read"
    : r.up.length ? `Upside ${list(r.up)} (range top ${px(r.hi)})` : `Upside: no level before the range top ${px(r.hi)}`;
  const below = r.lo == null ? "Downside: priced range not read"
    : r.down.length ? `Downside ${list(r.down)} (range bottom ${px(r.lo)})` : `Downside: no level before the range bottom ${px(r.lo)}`;
  const chop = !r.chop ? chopMissing(r)
    : `Chop zone ${px(r.chop.lo)}–${px(r.chop.hi)} (${r.chop.loName} to ${r.chop.hiName})${r.chop.odds != null ? `, ${pc(r.chop.odds)} chance of a close inside` : ""}`;
  return { above, chop, below };
}

// Whole event names, short enough for a card (review of #382: "Quad witching", "VIX expiry", "Jobs report", never the
// first two words of a longer title). A title no rule knows is kept whole.
const EVENT_NAMES: Array<[RegExp, string]> = [
  [/\b(quad(ruple)?|triple) witching\b/i, "Quad witching"],
  [/\bvix\b.*\b(exp|expir\w*|settle\w*)\b/i, "VIX expiry"],
  [/\bfomc minutes\b|\bfed minutes\b/i, "Fed minutes"],
  [/\bfomc\b|\bfed(eral reserve)? (rate|interest rate|policy) (decision|announcement)\b|\brate decision\b/i, "Fed decision"],
  [/\bnon-?farm\b|\bpayrolls?\b|\bjobs report\b|\bemployment situation\b/i, "Jobs report"],
  [/\bjobless claims\b|\binitial claims\b/i, "Jobless claims"],
  [/\bcore cpi\b|\bcpi\b|\bconsumer price/i, "CPI"],
  [/\bppi\b|\bproducer price/i, "PPI"],
  [/\bcore pce\b|\bpce\b/i, "PCE"],
  [/\bgdp\b/i, "GDP"],
  [/\bretail sales\b/i, "Retail sales"],
  [/\bism\b.*\bmanufactur/i, "ISM manufacturing"],
  [/\bism\b.*\bservices?\b/i, "ISM services"],
  [/\bmonthly (opex|options? expir)|\bopex\b|\bmonthly expir/i, "Monthly expiry"],
];
/** A calendar title as a whole, short event name ("Nonfarm payrolls (Nov)" → "Jobs report"); unknown titles whole. */
export function eventShort(title: string | null | undefined): string {
  // A time written into a calendar title ("Chicago Fed 8:30", "FOMC 2pm") is left out: the line carries the time.
  const t = String(title ?? "").replace(/\s+/g, " ").trim().replace(/\s+\d{1,2}(?::\d{2}\s*(?:[ap]\.?m\.?)?|\s*[ap]\.?m\.?)(?:\s*ET)?$/i, "").trim() || String(title ?? "").trim();
  for (const [re, name] of EVENT_NAMES) if (re.test(t)) return name;
  return t;
}

/** The read as short lines for the share picture's step cards: at most `n` levels each way, then the range edge. */
export function readShort(r: PeriodRead, n = 2): { above: string; chop: string; below: string } {
  const list = (xs: ReadLevel[]) => xs.slice(0, n).map((l) => px(l.price)).join(", ");
  const above = r.hi == null ? "Upside: range not read" : r.up.length ? `Upside ${list(r.up)}${edge(r.up.slice(0, n), r.hi)}` : `Upside: no level to ${px(r.hi)}`;
  const below = r.lo == null ? "Downside: range not read" : r.down.length ? `Downside ${list(r.down)}${edge(r.down.slice(0, n), r.lo)}` : `Downside: no level to ${px(r.lo)}`;
  const chop = !r.chop ? chopMissing(r)
    : `Chop zone ${px(r.chop.lo)}–${px(r.chop.hi)}${r.chop.odds != null ? ` · ${pc(r.chop.odds)} inside` : ""}`;
  return { above, chop, below };
}

/**
 * A step's event line, on its own line: the day (Month and 3 Months), the Eastern time and the whole name ("Wed Dec 16,
 * 8:30 AM ET, Jobs report"), "+n more" when there are more, or why there is none. `short` leaves out the weekday and
 * "more" for the share picture's narrow cards.
 */
export function eventLine(events: ReadonlyArray<{ time?: string | null; title: string; estimated?: boolean; day?: string | null }>, eventsWhy: string | null, opts: { short?: boolean } = {}): string {
  // The step's most telling event first: one the rules name (Fed decision, CPI, Jobs report...), else the first listed.
  const known = new Set(EVENT_NAMES.map(([, n]) => n));
  const e = events.find((x) => known.has(eventShort(x.title))) ?? events[0];
  if (!e) return eventsWhy ? "Events not read" : "No scheduled event";
  const day = e.day ? (opts.short ? e.day.replace(/^[A-Z][a-z]{2} /, "") : e.day) : "";
  const when = [day, e.time ?? ""].filter(Boolean).join(" ");
  const more = events.length > 1 ? (opts.short ? ` +${events.length - 1}` : ` (+${events.length - 1} more)`) : "";
  return `${when ? `${when}, ` : ""}${eventShort(e.title)}${e.estimated ? " (est.)" : ""}${more}`;
}

/** The share picture's step card lines: above, chop, below and the event; or why the step is not read, and the event. */
export function stepLines(read: PeriodRead | null, notReadWhy: string | null, event: string): Array<{ t: string; tone?: "muted" | "warn" }> {
  if (!read) return [{ t: `Not read: ${notReadWhy ?? "no priced range"}`, tone: "warn" }, { t: event, tone: "muted" }];
  // The same four lines when the step's priced range is not read: why in place of the chop zone, the nearest levels.
  if (read.why) {
    const near = (xs: ReadLevel[]) => xs.slice(0, 2).map((l) => px(l.price)).join(", ");
    return [{ t: read.up.length ? `Upside ${near(read.up)}` : "Upside: no level read" }, { t: `Range not read: ${notReadWhy ?? read.why}`, tone: "warn" },
      { t: read.down.length ? `Downside ${near(read.down)}` : "Downside: no level read" }, { t: event, tone: "muted" }];
  }
  const s = readShort(read);
  return [{ t: s.above }, { t: s.chop }, { t: s.below }, { t: event, tone: "muted" }];
}
