// Unusual-volume price areas for one ticker (owner direction, 2026-12-06: "unusual volume is how we
// calculate dark pool areas").
//
// What it is: the prices where a ticker traded far more than is normal for that time of day, added up.
//   1. Each five-minute bar of the regular session is compared with the usual volume of the SAME five
//      minutes on the other sessions in the window (the open and the close are always busy, so a flat
//      average would call every open unusual).
//   2. A bar at UNUSUAL_MULTIPLE times its usual or more is unusual. Its dollars are spread evenly over the
//      prices it traded through (low to high), in price steps of STEP_PCT.
//   3. Neighbouring steps that hold unusual dollars are joined into an area, at most MAX_AREA_PCT wide, and
//      the price just around it seeds no second area. Areas are ranked by dollars.
//
// What it is not: a bar's volume is every trade, on and off exchange together, so an area is where unusual
// volume traded, not a list of dark-pool prints. It says nothing about who traded or which way, and it is
// not a forecast: whether price respects an area is what the record is for. Pure, no I/O.

import { fullDates } from "./fullDate";

export const AREAS_RULES_VERSION = 1;
export const BAR_MINUTES = 5;
/** A bar is unusual at this many times the usual volume of its own five minutes. */
export const UNUSUAL_MULTIPLE = 3;
/** The usual volume of a five-minute slot needs this many other sessions that have it. */
export const MIN_OTHER_SESSIONS = 5;
/** Price step, as a share of the last price. */
export const STEP_PCT = 0.001;
/** An area wider than this share of the price is not joined further: it would stop being a level. */
export const MAX_AREA_PCT = 0.006;
/**
 * Around a finished area, this much price on each side is its surroundings and seeds no area of its own.
 * Seen on real SPY bars, 2026-12-06: a trending high-volume day (Nov 20) filled 2.5% of price with unusual
 * dollars and came out as two maximum-width areas back to back, a zone and not a level. The heaviest slice
 * of such a run is the area; the rest of the run is counted in "not listed".
 */
export const CLEAR_PCT = 0.006;
export const MAX_AREAS = 6;
/** A neighbouring price step joins an area while it holds at least this share of the area's heaviest step. */
export const JOIN_SHARE = 0.25;

/** The last this-many minutes of a session are compared with other sessions' closes, whatever time the close was. */
export const CLOSE_WINDOW_MIN = 30;
/**
 * The slot a bar is compared in. Minutes since the open, except in the last half hour, which is counted back
 * from the close: on an early-close day the closing bars are then compared with other closes, not with an
 * ordinary 12:55 PM (seen in review: the Nov 27 half day would have made an area out of its own close).
 */
export function barSlot(tMs: number, openMs: number, closeMs: number): number {
  const toClose = Math.floor((closeMs - tMs - 1) / (BAR_MINUTES * 60_000));
  if (toClose < CLOSE_WINDOW_MIN / BAR_MINUTES) return 10_000 + toClose;
  return Math.floor((tMs - openMs) / (BAR_MINUTES * 60_000));
}

export interface VolPart { high: number; low: number; close: number; volume: number }
export interface VolBar {
  t: number; high: number; low: number; close: number; volume: number; day: string; slot: number;
  /** The one-minute bars inside this five-minute bar, when they were read: its dollars are placed by them, which is five times finer. */
  parts?: VolPart[];
}

export interface VolumeArea {
  low: number; high: number;
  /** Dollars of unusual-bar volume placed in the area. An estimate: each bar's dollars are spread evenly over its low-to-high range. */
  dollars: number;
  /** Unusual bars that touched it, and the distinct sessions they came from. */
  bars: number; days: number;
  /** Those sessions, oldest first (YYYY-MM-DD, New York). */
  dayList: string[];
  lastMs: number;
  /** Against the last price. */
  where: "above" | "below" | "at";
  /** Distance from the last price to the nearest edge, in percent (0 when the price is inside). */
  awayPct: number;
  /** Share of all unusual dollars in the window. */
  share: number;
  /** Unusual dollars in the price just around the area (CLEAR_PCT each side) that are in no listed area: shown, so a heavy neighbour is never silently dropped. */
  around: number;
}

export interface VolumeAreas {
  /** "thin": too little history to know what is usual. "unavailable": the bars could not be read. */
  state: "ok" | "thin" | "unavailable";
  reason: string | null;
  last: number | null;
  sessions: number; barsRead: number; unusualBars: number;
  /** Dollars in all unusual bars, and in all bars. */
  unusualDollars: number; allDollars: number;
  areas: VolumeArea[];
  /** Share of the unusual dollars that the areas shown hold (the rest sits in lighter prices not listed). */
  shownShare: number;
  step: number | null;
}

const median = (xs: number[]): number => {
  const s = xs.slice().sort((a, b) => a - b), n = s.length;
  return n === 0 ? 0 : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** The unusual bars: each with the usual volume of its slot on the other sessions, and its multiple. */
export function unusualBars(bars: readonly VolBar[]): Array<VolBar & { usual: number; multiple: number }> {
  const bySlot = new Map<number, VolBar[]>();
  for (const b of bars) {
    if (!ok(b.volume) || b.volume < 0 || !ok(b.high) || !ok(b.low) || !(b.low > 0) || b.high < b.low) continue;
    const a = bySlot.get(b.slot) ?? []; a.push(b); bySlot.set(b.slot, a);
  }
  const out: Array<VolBar & { usual: number; multiple: number }> = [];
  for (const group of bySlot.values()) {
    for (const b of group) {
      const others = group.filter((o) => o.day !== b.day).map((o) => o.volume);
      if (others.length < MIN_OTHER_SESSIONS) continue;
      const usual = median(others);
      if (!(usual > 0)) continue;
      const multiple = b.volume / usual;
      if (multiple >= UNUSUAL_MULTIPLE) out.push({ ...b, usual, multiple });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

export function volumeAreas(bars: readonly VolBar[], last: number | null): VolumeAreas {
  const good = bars.filter((b) => ok(b.volume) && b.volume >= 0 && ok(b.high) && ok(b.low) && b.low > 0 && b.high >= b.low && ok(b.close));
  const sessions = new Set(good.map((b) => b.day)).size;
  const typical = (b: VolBar) => (b.high + b.low + b.close) / 3;
  const allDollars = good.reduce((s, b) => s + b.volume * typical(b), 0);
  const base = { last: ok(last) && last > 0 ? last : null, sessions, barsRead: good.length, allDollars };
  const thin = (reason: string): VolumeAreas => ({ ...base, state: "thin", reason, unusualBars: 0, unusualDollars: 0, areas: [], shownShare: 0, step: null });
  if (base.last == null) return thin("no last price");
  if (sessions < MIN_OTHER_SESSIONS + 1) return thin(`only ${sessions} session${sessions === 1 ? "" : "s"} of five-minute bars: ${MIN_OTHER_SESSIONS + 1} are needed to know what is usual`);
  const hot = unusualBars(good);
  const step = Math.max(0.01, base.last * STEP_PCT);
  // Dollars per price step, with the bars and sessions behind them.
  const bins = new Map<number, { dollars: number; bars: Set<number>; days: Set<string>; lastMs: number; lo: number; hi: number }>();
  let unusualDollars = 0;
  for (const b of hot) {
    // Placed by its one-minute bars when they were read, else by the five-minute bar itself.
    const usable = (b.parts ?? []).filter((p) => ok(p.volume) && p.volume > 0 && ok(p.high) && ok(p.low) && p.low > 0 && p.high >= p.low && ok(p.close));
    const pieces: VolPart[] = usable.length ? usable : [b];
    for (const p of pieces) {
      const dollars = p.volume * (p.high + p.low + p.close) / 3;
      unusualDollars += dollars;
      const i0 = Math.floor(p.low / step), i1 = Math.floor(p.high / step), range = p.high - p.low;
      for (let i = i0; i <= i1; i++) {
        // Each price step gets the part of the piece's dollars that matches the part of its range inside
        // the step, so a bar that only grazes a step gives it little. No range: it sits in one step.
        const w = range > 0 ? (Math.min(p.high, (i + 1) * step) - Math.max(p.low, i * step)) / range : 1;
        if (!(w > 0)) continue;
        const bin = bins.get(i) ?? { dollars: 0, bars: new Set<number>(), days: new Set<string>(), lastMs: 0, lo: Infinity, hi: -Infinity };
        bin.lo = Math.min(bin.lo, p.low); bin.hi = Math.max(bin.hi, p.high);
        bin.dollars += dollars * w; bin.bars.add(b.t); bin.days.add(b.day); bin.lastMs = Math.max(bin.lastMs, b.t);
        bins.set(i, bin);
      }
    }
  }
  if (!hot.length) return { ...base, state: "ok", reason: null, unusualBars: 0, unusualDollars: 0, areas: [], shownShare: 0, step };
  // Grow areas from the heaviest step outward: a neighbour joins while it holds at least JOIN_SHARE of the
  // seed's dollars and the area stays under the width cap.
  const taken = new Set<number>();
  const seeds = [...bins.entries()].sort((a, b) => b[1].dollars - a[1].dollars);
  const maxSteps = Math.max(1, Math.round(MAX_AREA_PCT / STEP_PCT));
  const clearSteps = Math.max(1, Math.round(CLEAR_PCT / STEP_PCT));
  const areas: VolumeArea[] = [];
  for (const [seed, sb] of seeds) {
    if (taken.has(seed)) continue;
    let lo = seed, hi = seed;
    const joins = (i: number) => !taken.has(i) && (bins.get(i)?.dollars ?? 0) >= sb.dollars * JOIN_SHARE;
    for (;;) {
      if (hi - lo + 1 >= maxSteps) break;
      const up = joins(hi + 1) ? bins.get(hi + 1)!.dollars : -1, dn = joins(lo - 1) ? bins.get(lo - 1)!.dollars : -1;
      if (up < 0 && dn < 0) break;
      if (up >= dn) hi++; else lo--;
    }
    let dollars = 0, lastMs = 0, traded = { lo: Infinity, hi: -Infinity }; const barSet = new Set<number>(), daySet = new Set<string>();
    for (let i = lo; i <= hi; i++) {
      taken.add(i);
      const b = bins.get(i)!; dollars += b.dollars; lastMs = Math.max(lastMs, b.lastMs);
      traded = { lo: Math.min(traded.lo, b.lo), hi: Math.max(traded.hi, b.hi) };
      b.bars.forEach((x) => barSet.add(x)); b.days.forEach((x) => daySet.add(x));
    }
    // The price around a finished area is its surroundings (CLEAR_PCT each side): it seeds no area of its
    // own, so a run of unusual bars across a wide range is one level at its heaviest slice, not a zone.
    let around = 0;
    for (let k = 1; k <= clearSteps; k++) for (const i of [lo - k, hi + k]) { if (!taken.has(i)) around += bins.get(i)?.dollars ?? 0; taken.add(i); }
    // The area's edges are the price steps, pulled in to the prices the unusual bars actually traded.
    const low = Math.max(lo * step, traded.lo), high = Math.min((hi + 1) * step, traded.hi), p = base.last;
    const where = p > high ? "below" : p < low ? "above" : "at";
    areas.push({
      low, high, dollars, bars: barSet.size, days: daySet.size, dayList: [...daySet].sort(), lastMs, where,
      awayPct: where === "at" ? 0 : (where === "above" ? low / p - 1 : 1 - high / p) * 100,
      share: unusualDollars > 0 ? dollars / unusualDollars : 0,
      around,
    });
    if (areas.length >= MAX_AREAS) break;
  }
  const shown = areas.reduce((s, a) => s + a.dollars, 0);
  return { ...base, state: "ok", reason: null, unusualBars: hot.length, unusualDollars, areas: areas.sort((a, b) => b.high - a.high), shownShare: unusualDollars > 0 ? shown / unusualDollars : 0, step };
}

const money = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(0)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);
export const areaMoney = money;
const px = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: n < 1000 ? 2 : 0, maximumFractionDigits: n < 1000 ? 2 : 0 });
export const areaPx = px;

/** The sessions behind an area, written in full: "Nov 21, Nov 23, 2026" (shared/fullDate.ts). */
export const areaDates = (days: readonly string[]) => fullDates(days);

/** One plain sentence on where the price sits against the areas. Describes; never says what price will do. */
export function areasLine(v: VolumeAreas, name: string): string {
  if (v.state === "unavailable") return `Unusual-volume areas for ${name} could not be read: ${v.reason}.`;
  if (v.state !== "ok") return `Not enough history to find ${name}'s unusual-volume areas: ${v.reason}.`;
  if (!v.areas.length) return `No five-minute bar in ${name}'s last ${v.sessions} sessions traded ${UNUSUAL_MULTIPLE} times its usual volume, so there are no areas to mark.`;
  const at = v.areas.find((a) => a.where === "at");
  const above = v.areas.filter((a) => a.where === "above").sort((a, b) => a.awayPct - b.awayPct)[0];
  const below = v.areas.filter((a) => a.where === "below").sort((a, b) => a.awayPct - b.awayPct)[0];
  const band = (a: VolumeArea) => `${px(a.low)} to ${px(a.high)} (${money(a.dollars)} on ${a.days} day${a.days === 1 ? "" : "s"}: ${areaDates(a.dayList)})`;
  const parts: string[] = [];
  if (at) parts.push(`${name} is trading inside an unusual-volume area, ${band(at)}`);
  if (above) parts.push(`${at ? "the nearest one above is" : `The nearest area above ${name} is`} ${band(above)}, ${above.awayPct.toFixed(1)}% away`);
  if (below) parts.push(`${at || above ? "the nearest one below is" : `The nearest area below ${name} is`} ${band(below)}, ${below.awayPct.toFixed(1)}% away`);
  return parts.join("; ") + ".";
}

// ── Longer-dated levels: one year of daily bars (owner review, Dec 20, 2026, R-C13) ───────────────────────────────
//
// The areas above come from five-minute bars, and Schwab's minute bars reach back about ten sessions. For levels that
// matter over months, the same idea is run on a year of daily bars: a session is unusual when its volume is at least
// LONG_MULTIPLE times the median of the LONG_LOOKBACK sessions before it; its dollars (volume x typical price) are put
// at its typical price ((high + low + close) / 3), and sessions within LONG_GROUP_PCT of each other form one level.
// The heaviest LONG_MAX levels are shown. Coarser than the ten-session areas, and said so.

export const LONG_MULTIPLE = 2;
export const LONG_LOOKBACK = 20;
export const LONG_GROUP_PCT = 0.01;
export const LONG_MAX = 3;

export interface DayBar { day: string; high: number; low: number; close: number; volume: number }
export interface LongLevel {
  price: number; low: number; high: number; dollars: number;
  /** The sessions that traded it, oldest first, and the largest multiple of usual volume among them. */
  dayList: string[]; multiple: number;
  where: "above" | "below" | "at"; awayPct: number;
}
export interface LongAreas {
  state: "ok" | "thin" | "unavailable";
  reason: string | null;
  sessions: number; from: string | null; to: string | null;
  /** Sessions that met the rule (n). */
  unusualDays: number;
  levels: LongLevel[];
}

export function longVolumeAreas(bars: readonly DayBar[], last: number | null): LongAreas {
  const good = bars.filter((b) => [b.high, b.low, b.close].every((x) => ok(x) && x > 0) && ok(b.volume) && b.volume >= 0).slice().sort((a, b) => a.day.localeCompare(b.day));
  const base = { sessions: good.length, from: good[0]?.day ?? null, to: good[good.length - 1]?.day ?? null, unusualDays: 0, levels: [] as LongLevel[] };
  if (good.length < LONG_LOOKBACK + 1) return { ...base, state: "thin", reason: `${good.length} daily bars read; ${LONG_LOOKBACK + 1} are needed to know what is usual` };
  if (!good.some((b) => b.volume > 0)) return { ...base, state: "unavailable", reason: "its daily bars carry no volume (an index does not trade; use the ETF or the future)" };
  const hot: Array<{ b: DayBar; tp: number; dollars: number; multiple: number }> = [];
  for (let i = LONG_LOOKBACK; i < good.length; i++) {
    const usual = median(good.slice(i - LONG_LOOKBACK, i).map((b) => b.volume));
    if (!(usual > 0) || good[i].volume < LONG_MULTIPLE * usual) continue;
    const tp = (good[i].high + good[i].low + good[i].close) / 3;
    hot.push({ b: good[i], tp, dollars: good[i].volume * tp, multiple: good[i].volume / usual });
  }
  const groups: Array<{ wsum: number; dollars: number; low: number; high: number; days: string[]; multiple: number }> = [];
  for (const x of hot.slice().sort((a, b) => b.dollars - a.dollars)) {
    const g = groups.find((l) => Math.abs(x.tp - l.wsum / l.dollars) <= LONG_GROUP_PCT * (l.wsum / l.dollars));
    if (g) { g.wsum += x.tp * x.dollars; g.dollars += x.dollars; g.low = Math.min(g.low, x.tp); g.high = Math.max(g.high, x.tp); g.days.push(x.b.day); g.multiple = Math.max(g.multiple, x.multiple); }
    else groups.push({ wsum: x.tp * x.dollars, dollars: x.dollars, low: x.tp, high: x.tp, days: [x.b.day], multiple: x.multiple });
  }
  const p = last != null && last > 0 ? last : good[good.length - 1].close;
  const levels = groups.sort((a, b) => b.dollars - a.dollars).slice(0, LONG_MAX).map((g): LongLevel => {
    const price = g.wsum / g.dollars;
    const where = Math.abs(price / p - 1) <= 0.001 ? "at" : price > p ? "above" : "below";
    return { price, low: g.low, high: g.high, dollars: g.dollars, dayList: g.days.slice().sort(), multiple: g.multiple, where, awayPct: where === "at" ? 0 : Math.abs(price / p - 1) * 100 };
  }).sort((a, b) => b.price - a.price);
  return { ...base, state: "ok", reason: null, unusualDays: hot.length, levels };
}

/** One plain sentence for the year view. Describes; never says what price does next. */
export function longAreasLine(v: LongAreas, name: string): string {
  if (v.state === "unavailable") return `Not read: ${name}'s one-year levels could not be worked out (${v.reason}).`;
  if (v.state !== "ok") return `Not read: too little daily history for ${name}'s one-year levels (${v.reason}).`;
  if (!v.levels.length) return `No session of ${name}'s last ${v.sessions} traded ${LONG_MULTIPLE} times its usual volume, so there is no one-year level to mark.`;
  const near = v.levels.slice().sort((a, b) => a.awayPct - b.awayPct)[0];
  return `Nearest one-year level for ${name}: ${px(near.price)}, ${near.where === "at" ? "at the price" : `${near.awayPct.toFixed(1)}% ${near.where}`} (${money(near.dollars)} on ${near.dayList.length} session${near.dayList.length === 1 ? "" : "s"}, n=${v.unusualDays} unusual of ${v.sessions}).`;
}

/** The method lines for the year view's Details. */
export const LONG_NOTES = [
  `One-year levels: a session is unusual when its volume is at least ${LONG_MULTIPLE} times the median of the ${LONG_LOOKBACK} sessions before it (Schwab daily bars, one year). Its dollars are its volume times its typical price, (high + low + close) / 3, and sessions within ${(LONG_GROUP_PCT * 100).toFixed(0)}% of each other form one level. The heaviest ${LONG_MAX} are shown.`,
  "A daily bar does not say where inside the day the volume traded, so a one-year level is coarser than a ten-session area. It has no graded record yet.",
];

/** Said on the card and in Details: these dates are when the stock traded, not when options expire (R-C13). */
export const SESSIONS_NOT_EXPIRIES = "Dates are trading sessions (New York dates): the days the stock traded this volume. They are not option expiry dates.";
