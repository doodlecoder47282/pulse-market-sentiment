// shared/periodRead.ts
//
// One read for every period card, on the tab and in the share picture (owner, Monday, December 14, 2026, 2:41 AM ET:
// "each day should offer every upside and downside to chop areas at price pivots"): the Week image's days, the 0DTE
// session's hours, the Month view's weeks and the 3 Months view's months. From real levels only:
//   - Upside: the levels over the price, nearest first, up to the top of the period's own priced range
//   - Chop zone: the zone between the nearest level below and above the price inside that range (shared/modelFractal.ts
//     chopBox), named by its two levels, with the option-priced chance of a close inside it only when the view's grid
//     is for that period's own expiry; none when the range holds no level on a side (never a zone past the range)
//   - Downside: the levels under the price, nearest first, down to the range's bottom
// The levels are the period's floor pivots (Pivot, R1, S1, R2, S2 from its prior period) when that prior period has
// traded, else the latest pivots, labelled so; with the plan's Ceiling, Floor and Hold line, its named ladder levels
// (Prior-day high, Second pin...), and the period expiry's Call wall, Put wall and Max pain. No level, range or chance is made up: a missing part says "not read" with why.

import { AT_PRICE_SHARE, chopBox } from "./modelFractal";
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
  chop: { lo: number; hi: number; loName: string; hiName: string; odds: number | null; expiry: string | null; /** Narrower than a quarter of the standard deviation: the price sits at a level cluster. */ cluster?: boolean } | null;
  /** Where the pivots come from, in a few words. */
  levelsFrom: string;
  /** Set when the period's prior period has not traded: the date its (latest) pivots are as of. */
  latestAsOf?: string | null;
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
export function periodPivotLevels(per: PivotPeriod, bars: readonly PivotDayBar[], startIso: string): { levels: ReadLevel[]; from: string; latestAsOf?: string | null } {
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
  return { levels: [{ name: "Pivot", price: p.p }, { name: "R1", price: p.r1 }, { name: "S1", price: p.s1 }, { name: "R2", price: p.r2 }, { name: "S2", price: p.s2 }], from: label, latestAsOf: priorTraded ? null : s };
}

/**
 * One plain line for the steps whose prior period has not traded yet (review of #382: every later day showed the same
 * chop zone, which read as a day-specific call): "Tue–Thu use Monday's pivots until each prior session trades".
 * `steps` in order, each with its short name and the date its latest pivots are as of (null: its own pivots).
 */
export function latestPivotsNote(steps: ReadonlyArray<{ name: string; latestAsOf: string | null | undefined }>, unit: "session" | "week" | "month"): string | null {
  const late = steps.filter((x) => x.latestAsOf);
  if (!late.length) return null;
  const who = late.length === 1 ? late[0].name : late.length === 2 ? `${late[0].name} and ${late[1].name}` : `${late[0].name}–${late[late.length - 1].name}`;
  const asOf = late[0].latestAsOf as string;
  const whose = unit === "session" ? `${DOW_LONG[new Date(`${asOf}T12:00:00Z`).getUTCDay()]}'s` : "the latest";
  return `${who} ${late.length === 1 ? "uses" : "use"} ${whose} pivots until each prior ${unit} trades`;
}
const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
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
  latestAsOf?: string | null;
  maxEach?: number;
}): PeriodRead {
  const n = i.maxEach ?? 3;
  if (!fin(i.spot)) return { lo: null, hi: null, up: [], down: [], chop: null, levelsFrom: i.levelsFrom, latestAsOf: i.latestAsOf ?? null, why: "no price read" };
  const spot = i.spot;
  const lo = i.range && fin(i.range.lo) ? i.range.lo : null, hi = i.range && fin(i.range.hi) ? i.range.hi : null;
  const sigma = lo != null && hi != null && hi > lo ? (hi - lo) / 2 : null;
  // One name per price, and levels within a tenth of the period's standard deviation merged into the first given (the
  // plan's own names before the pivots; review of #382: 7,550 and 7,552 are one place, not two).
  const mergeAt = sigma != null ? Math.max(0.5, 0.1 * sigma) : 0.5;
  const lv: ReadLevel[] = [];
  for (const l of i.levels) if (fin(l.price) && !lv.some((x) => Math.abs(x.price - l.price) < mergeAt)) lv.push(l);
  // One at-price rule for Up, Down and the chop zone (review of #382: Up and Down left out only levels within 1.5
  // points of the price while the zone used a twentieth of the move, so DOWN 7,550 sat inside CHOP 7,540–7,557):
  // shared/modelFractal.ts chopBox's AT_PRICE_SHARE of the period's move.
  const move = lo != null && hi != null ? Math.max(hi - spot, spot - lo) : null;
  const at = move != null && move > 0 ? Math.max(0.5, AT_PRICE_SHARE * move) : Math.max(0.5, spot * 0.0002);
  let chop: PeriodRead["chop"] = null;
  if (lo != null && hi != null) {
    // The chop zone at the price's pivots: the nearest level each side inside the period's range, past the price by
    // more than the at-price share (chopBox). With no level on a side there is no zone ("none inside the range").
    const box = chopBox(spot, lv.map((l) => ({ kind: l.name, price: l.price })), { bull: hi, bear: lo });
    if (box) {
      const own = i.cdf && i.cdf.expiry && i.expiryIso && i.cdf.expiry === i.expiryIso ? i.cdf.points : null;
      const a = own ? cdfAt(own, box.lo) : null, b = own ? cdfAt(own, box.hi) : null;
      // A zone narrower than a quarter of the standard deviation is no room to chop in: the price sits at a cluster.
      const cluster = sigma != null && box.hi - box.lo < 0.25 * sigma;
      chop = { lo: box.lo, hi: box.hi, loName: box.loKind, hiName: box.hiKind, odds: a != null && b != null && b >= a ? b - a : null, expiry: own ? i.expiryIso : null, cluster };
    }
  }
  // Up starts at the zone's top and Down at its bottom (each edge listed first); a level strictly inside the zone is
  // not listed. Without a zone, past the price by more than the at-price share.
  const upFrom = chop ? chop.hi - 1e-9 : spot + at, downFrom = chop ? chop.lo + 1e-9 : spot - at;
  const up = lv.filter((l) => (chop ? l.price >= upFrom : l.price > upFrom) && (hi == null || l.price <= hi)).sort((a, b) => a.price - b.price).slice(0, n);
  const down = lv.filter((l) => (chop ? l.price <= downFrom : l.price < downFrom) && (lo == null || l.price >= lo)).sort((a, b) => b.price - a.price).slice(0, n);
  return { lo, hi, up, down, chop, levelsFrom: i.levelsFrom, latestAsOf: i.latestAsOf ?? null, why: lo == null || hi == null ? (i.rangeWhy ?? "priced range not read") : null };
}

/** Why no chop zone was found inside a read range: the side with no level, in a few words. */
function chopMissing(r: PeriodRead): string {
  if (r.lo == null || r.hi == null) return "Chop zone not read";
  return "Chop zone: none inside the range";
}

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
    : r.chop.cluster ? `Price at a level cluster ${px(r.chop.lo)}–${px(r.chop.hi)} (${r.chop.loName} and ${r.chop.hiName})`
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

/**
 * Whether a range edge says anything past the last level listed (review of #382: "Upside 7,580 to 7,581" is an empty
 * span): shown only when it lies more than 3 points and more than a tenth of the half-range beyond that level.
 */
export function edgeShown(xs: readonly ReadLevel[], at: number, lo: number, hi: number): boolean {
  if (!xs.length) return true;
  return Math.abs(xs[xs.length - 1].price - at) > Math.max(3, 0.1 * ((hi - lo) / 2));
}
const lc = (s: string) => (/^[A-Z][a-z]/.test(s) && !/^(Fed|CPI|PCE|GDP|ISM|VIX)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
/** A chop zone's two edges by name, lower first: "pivot to R1". */
export const chopNames = (c: NonNullable<PeriodRead["chop"]>) => `${lc(c.loName)} to ${lc(c.hiName)}`;

/** The read as short lines for the share picture's step cards: at most `n` levels each way, then the range edge. */
export function readShort(r: PeriodRead, n = 2): { above: string; chop: string; below: string } {
  const list = (xs: ReadLevel[]) => xs.slice(0, n).map((l) => px(l.price)).join(" · ");
  const to = (xs: ReadLevel[], at: number) => (r.lo != null && r.hi != null && edgeShown(xs.slice(0, n), at, r.lo, r.hi) ? ` to ${px(at)}` : "");
  const above = r.hi == null ? "Upside: range not read" : r.up.length ? `Upside ${list(r.up)}${to(r.up, r.hi)}` : `Upside: no level to ${px(r.hi)}`;
  const below = r.lo == null ? "Downside: range not read" : r.down.length ? `Downside ${list(r.down)}${to(r.down, r.lo)}` : `Downside: no level to ${px(r.lo)}`;
  const chop = !r.chop ? chopMissing(r)
    : r.chop.cluster ? `Price at a level cluster ${px(r.chop.lo)}–${px(r.chop.hi)} (${chopNames(r.chop).replace(" to ", " and ")})`
      : `Chop zone ${px(r.chop.lo)}–${px(r.chop.hi)} (${chopNames(r.chop)})${r.chop.odds != null ? `, ${pc(r.chop.odds)} close inside` : ""}`;
  return { above, chop, below };
}

/**
 * A step's event line, on its own line: the day (Month and 3 Months), the Eastern time and the whole name ("Wed Dec 16,
 * 8:30 AM ET, Jobs report"), "+n more" when there are more, or why there is none. `short` leaves out the weekday for
 * the share picture's narrow cards (never the noun: "+2 more", not "+2").
 */
export function eventLine(events: ReadonlyArray<{ time?: string | null; title: string; estimated?: boolean; day?: string | null }>, eventsWhy: string | null, opts: { short?: boolean } = {}): string {
  // The step's most telling event first: one the rules name (Fed decision, CPI, Jobs report...), else the first listed.
  const known = new Set(EVENT_NAMES.map(([, n]) => n));
  const e = events.find((x) => known.has(eventShort(x.title))) ?? events[0];
  if (!e) return eventsWhy ? "Events not read" : "No scheduled event";
  const day = e.day ? (opts.short ? e.day.replace(/^[A-Z][a-z]{2} /, "") : e.day) : "";
  const when = [day, e.time ?? ""].filter(Boolean).join(" ");
  const more = events.length > 1 ? (opts.short ? ` +${events.length - 1} more` : ` (+${events.length - 1} more)`) : "";
  return `${when ? `${when}, ` : ""}${eventShort(e.title)}${e.estimated ? " (est.)" : ""}${more}`;
}

/**
 * The share picture's step card lines (review of #382: fewer, larger lines that read at Discord's 550 px preview). Each
 * main line has a short label and a value drawn large ("UP 7,557 · 7,572"); `t` is the whole line in words for the
 * scan, Copy for AI and the banned-word test. Then the chop zone's edges by name with its chance (a small line), and the
 * event. A step not read says why in the same place.
 */
export type StepLine = { t: string; tone?: "muted" | "warn"; label?: string; value?: string; valueShort?: string; kind?: "main" | "chop" | "sub" | "event" };
export function stepLines(read: PeriodRead | null, notReadWhy: string | null, event: string): StepLine[] {
  const ev: StepLine = { t: event, tone: "muted", kind: "event" };
  if (!read) return [{ t: `Not read: ${notReadWhy ?? "no priced range"}`, tone: "warn", kind: "sub" }, ev];
  const two = (xs: ReadLevel[]) => xs.slice(0, 2).map((l) => px(l.price)).join(" · ");
  // The same lines when the step's priced range is not read: the nearest levels, and why in place of the chop zone.
  if (read.why) {
    return [
      { t: read.up.length ? `Upside ${two(read.up)}` : "Upside: no level read", label: "Up", value: read.up.length ? two(read.up) : "none read", kind: "main" },
      { t: `Range not read: ${notReadWhy ?? read.why}`, tone: "warn", kind: "sub" },
      { t: read.down.length ? `Downside ${two(read.down)}` : "Downside: no level read", label: "Down", value: read.down.length ? two(read.down) : "none read", kind: "main" },
      ev,
    ];
  }
  const s = readShort(read);
  const side = (xs: ReadLevel[], at: number) => xs.length ? `${two(xs)}${edgeShown(xs.slice(0, 2), at, read.lo as number, read.hi as number) ? ` to ${px(at)}` : ""}` : `none to ${px(at)}`;
  const c = read.chop;
  return [
    { t: s.above, label: "Up", value: side(read.up, read.hi as number), valueShort: read.up.length ? two(read.up) : undefined, kind: "main", ...(read.up.length ? {} : { tone: "muted" as const }) },
    c && c.cluster ? { t: `Price at a level cluster ${px(c.lo)}–${px(c.hi)}`, label: "At", value: `${px(c.lo)}–${px(c.hi)}`, kind: "chop" }
      : c ? { t: `Chop zone ${px(c.lo)}–${px(c.hi)}`, label: "Chop", value: `${px(c.lo)}–${px(c.hi)}`, kind: "chop" } : { t: s.chop, label: "Chop", value: "none in range", kind: "chop", tone: "muted" },
    ...(c ? [{ t: c.cluster ? `cluster: ${chopNames(c).replace(" to ", ", ")}` : `${chopNames(c)}${c.odds != null ? ` · ${pc(c.odds)} close inside` : ""}`, tone: "muted" as const, kind: "sub" as const }] : []),
    { t: s.below, label: "Down", value: side(read.down, read.lo as number), valueShort: read.down.length ? two(read.down) : undefined, kind: "main", ...(read.down.length ? {} : { tone: "muted" as const }) },
    ev,
  ];
}

/**
 * The levels the step cards name (the first two each way and the chop zone's edges), so the chart beside them draws
 * and labels every one (review of #382: a card's chop edges were not on the chart), but for another expiry's walls and
 * max pain, which only their own card names. A pivot is named with its period
 * ("Day pivot", "Week R1").
 */
export function readChartLevels(reads: ReadonlyArray<{ read: PeriodRead | null | undefined; expiryIso: string }>, per: "Day" | "Week" | "Month", ownExpiry: string | null = null): ReadLevel[] {
  const out: ReadLevel[] = [];
  let iso = "";
  // A wall or max pain belongs to one expiry: its date with the year (the chart's tags always carry it).
  const name = (n: string) => (n === "Pivot" ? `${per} pivot` : /^[RS][12]$/.test(n) ? `${per} ${n}` : /^(Call wall|Put wall|Max pain)$/.test(n) ? `${n} ${fullDate(iso)}` : n);
  // Another expiry's wall or max pain stays on its own card (review of #382: two "put wall" tags on one chart); the
  // chart draws the view's own expiry's.
  const add = (l: ReadLevel) => {
    if (/^(Call wall|Put wall|Max pain)$/.test(l.name) && iso !== ownExpiry) return;
    if (fin(l.price) && !out.some((x) => Math.abs(x.price - l.price) < 0.5)) out.push({ name: name(l.name), price: l.price });
  };
  for (const { read: r, expiryIso } of reads) {
    iso = expiryIso;
    if (!r || r.why) continue;
    if (r.chop) { add({ name: r.chop.loName, price: r.chop.lo }); add({ name: r.chop.hiName, price: r.chop.hi }); }
    for (const l of [...r.up.slice(0, 2), ...r.down.slice(0, 2)]) add(l);
  }
  return out;
}
/** Whether a read level is a floor pivot (drawn dotted). */
export const isPivotName = (n: string) => /\b(pivot|[RS][12])$/i.test(n);

/** The step's levels as one key (the first two each way and the chop zone), or null when not read. */
export function levelsKey(r: PeriodRead | null | undefined): string | null {
  if (!r || r.why) return null;
  const p = (xs: ReadLevel[]) => xs.slice(0, 2).map((l) => Math.round(l.price)).join(",");
  return `${p(r.up)}|${r.chop ? `${Math.round(r.chop.lo)}-${Math.round(r.chop.hi)}` : "-"}|${p(r.down)}`;
}

/**
 * Steps that repeat an earlier step's levels exactly (review of #382: Tue–Thu printed Monday's lines four times) are
 * drawn short: "Levels as Mon", their own priced range, their event. `steps[k].read` is the step's read; returns,
 * for each step, the label of the step it repeats, or null.
 */
export function repeatsOf(steps: ReadonlyArray<{ label: string; read: PeriodRead | null | undefined }>): Array<string | null> {
  let ref: { key: string; label: string } | null = null;
  return steps.map((s) => {
    const key = levelsKey(s.read);
    if (!key) return null;
    if (ref && ref.key === key) return ref.label;
    ref = { key, label: s.label };
    return null;
  });
}

/** A repeated step's card lines: what differs (its own priced range, its event), the rest said once. */
export function repeatLines(read: PeriodRead, sameAs: string, event: string): StepLine[] {
  return [
    { t: `Levels as ${sameAs}`, tone: "muted", kind: "sub" },
    { t: `Priced range ${px(read.lo as number)}–${px(read.hi as number)}`, label: "Range", value: `${px(read.lo as number)}–${px(read.hi as number)}`, kind: "main" },
    { t: event, tone: "muted", kind: "event" },
  ];
}
