// Unusual-volume price areas for one ticker (owner direction, 2026-12-06: "unusual volume is how we
// calculate dark pool areas").
//
// What it is: the prices where a ticker traded far more than is normal for that time of day, added up.
//   1. Each five-minute bar of the regular session is compared with the usual volume of the SAME five
//      minutes on the other sessions in the window (the open and the close are always busy, so a flat
//      average would call every open unusual).
//   2. A bar at UNUSUAL_MULTIPLE times its usual or more is unusual. Its dollars are spread evenly over the
//      prices it traded through (low to high), in price steps of STEP_PCT.
//   3. Neighbouring steps that hold unusual dollars are joined into an area. Areas are ranked by dollars.
//
// What it is not: a bar's volume is every trade, on and off exchange together, so an area is where unusual
// volume traded, not a list of dark-pool prints. It says nothing about who traded or which way, and it is
// not a forecast: whether price respects an area is what the record is for. Pure, no I/O.

export const AREAS_RULES_VERSION = 1;
export const BAR_MINUTES = 5;
/** A bar is unusual at this many times the usual volume of its own five minutes. */
export const UNUSUAL_MULTIPLE = 3;
/** The usual volume of a five-minute slot needs this many other sessions that have it. */
export const MIN_OTHER_SESSIONS = 5;
/** Price step, as a share of the last price. */
export const STEP_PCT = 0.0015;
/** An area wider than this share of the price is not joined further: it would stop being a level. */
export const MAX_AREA_PCT = 0.012;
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

export interface VolBar { t: number; high: number; low: number; close: number; volume: number; day: string; slot: number }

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
    const dollars = b.volume * typical(b);
    unusualDollars += dollars;
    const i0 = Math.floor(b.low / step), i1 = Math.floor(b.high / step), range = b.high - b.low;
    for (let i = i0; i <= i1; i++) {
      // Each price step gets the part of the bar's dollars that matches the part of its range inside the
      // step, so a bar that only grazes a step gives it little. A bar with no range sits in one step.
      const w = range > 0 ? (Math.min(b.high, (i + 1) * step) - Math.max(b.low, i * step)) / range : 1;
      if (!(w > 0)) continue;
      const bin = bins.get(i) ?? { dollars: 0, bars: new Set<number>(), days: new Set<string>(), lastMs: 0, lo: Infinity, hi: -Infinity };
      bin.lo = Math.min(bin.lo, b.low); bin.hi = Math.max(bin.hi, b.high);
      bin.dollars += dollars * w; bin.bars.add(b.t); bin.days.add(b.day); bin.lastMs = Math.max(bin.lastMs, b.t);
      bins.set(i, bin);
    }
  }
  if (!hot.length) return { ...base, state: "ok", reason: null, unusualBars: 0, unusualDollars: 0, areas: [], shownShare: 0, step };
  // Grow areas from the heaviest step outward: a neighbour joins while it holds at least JOIN_SHARE of the
  // seed's dollars and the area stays under the width cap.
  const taken = new Set<number>();
  const seeds = [...bins.entries()].sort((a, b) => b[1].dollars - a[1].dollars);
  const maxSteps = Math.max(1, Math.floor(MAX_AREA_PCT / STEP_PCT));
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
    // A light step beside a finished area is its shoulder, not a seed of its own. A heavy one that was only
    // kept out by the width cap stays free to seed the next area, so its dollars are not lost.
    for (const i of [lo - 1, hi + 1]) if ((bins.get(i)?.dollars ?? 0) < sb.dollars * JOIN_SHARE) taken.add(i);
    // The area's edges are the price steps, pulled in to the prices the unusual bars actually traded.
    const low = Math.max(lo * step, traded.lo), high = Math.min((hi + 1) * step, traded.hi), p = base.last;
    const where = p > high ? "below" : p < low ? "above" : "at";
    areas.push({
      low, high, dollars, bars: barSet.size, days: daySet.size, dayList: [...daySet].sort(), lastMs, where,
      awayPct: where === "at" ? 0 : (where === "above" ? low / p - 1 : 1 - high / p) * 100,
      share: unusualDollars > 0 ? dollars / unusualDollars : 0,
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

/** "2026-11-23" as "11/23"; a list as "11/21, 11/23, 11/29". */
export const shortDay = (iso: string) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso); return m ? `${m[1]}/${m[2]}` : iso; };
export const areaDates = (days: readonly string[]) => days.map(shortDay).join(", ");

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
