// shared/rangeChart.ts
//
// One picture for "price so far, and what is priced ahead" (owner's review of 2026-12-20, R-O2 and R-C5: "replace the
// cone with a real price chart and lines to the levels"). The Outlook tab's picture and the Chart tab's range by date
// both draw it (client/src/components/RangeChart.tsx), so the two read the same way:
//   - left of "now": real daily candles (Schwab bars), each in its own slot
//   - right of "now": the priced range as bands that open from the price now (each band is a list of dated low and
//     high prices the caller already has; nothing is worked out here), with dated marks that carry the two prices
//   - named levels as lines that start at "now" and run to the date they belong to, each with a pill at its own price
//   - a candle far outside the drawn prices is clipped at the frame and its extreme is marked with its date
// Everything is a fraction of the plot (x from the left, y from the top). Pure: no clock, no I/O.
import { fullDate } from "./fullDate";

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Dec 18" from an ISO date. */
export const monthDay = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
const dayNumber = (d: string) => Math.round(Date.parse(`${d}T12:00:00Z`) / 86_400_000);

/** Share of the plot's width the real candles take; the rest is the stretch ahead. */
export const RANGE_PAST_SHARE = 0.4;
/** Candles shown when the caller sends more (the newest are kept). */
export const RANGE_MAX_CANDLES = 44;
/** Dated marks on the outer band, at most. */
export const RANGE_MAX_MARKS = 3;

export interface RangeCandle { iso: string; o: number; h: number; l: number; c: number }
export interface RangeBandIn {
  key: string;
  /** Plain words for what the band is ("about two closes in three land inside"). */
  name: string;
  pts: Array<{ iso: string; lo: number; hi: number }>;
}
export type RangeTone = "above" | "below" | "at" | "plain";
export interface RangeLevelIn {
  name: string;
  /** A shorter name for the narrow picture's tag ("pivot R1", "max pain Dec 24"), so the tag is not cut. */
  shortName?: string;
  price: number;
  tone: RangeTone;
  /** The date the level belongs to (an expiry's max pain ends at that expiry); null runs to the right edge. */
  untilIso?: string | null;
  /** A level from past bars also runs back across the candles, faint. */
  acrossPast?: boolean;
}
export interface RangeChartIn {
  today: string;
  spot: number;
  candles: RangeCandle[];
  /** The last date drawn; defaults to the last band point. */
  endIso?: string | null;
  /** Widest first or in any order: they are sorted widest first. */
  bands: RangeBandIn[];
  levels: RangeLevelIn[];
  events?: Array<{ iso: string; label: string }>;
  /** Option expiries ahead, each with its weight (its share of open interest against the largest, 0..1; null when not read): small ticks on the time axis. */
  expiries?: Array<{ iso: string; weight: number | null }>;
  /** Dates to mark on the outer band with its two prices; default: an early date, a middle one and the last. */
  markIsos?: string[];
  /** Smallest distance between two pill centres, as a share of the plot's height. */
  labelGap?: number;
  /** A narrow screen's picture: fewer candles, a smaller share for them, two dated marks. */
  narrow?: boolean;
}
/** The narrow picture's numbers (a phone: the plot is about 180 px wide). */
export const RANGE_NARROW = { candles: 16, pastShare: 0.34, marks: 2 } as const;
/** Characters a wide tag holds whole at 13 px (its inside is about 186 px): a longer name takes its short form there too. */
export const WIDE_NAME_MAX = 26;
/** A tag is 40 px tall (44 px on the narrow picture, whose names take two lines): the gap between two tag centres for a box `boxPx` tall (the plot is the box less 32 px). */
export const pillGap = (boxPx: number, narrow = false) => (narrow ? 47 : 43) / Math.max(120, boxPx - 32);
/** A mark's date is printed on the time axis only this far right of "now" (a share of the plot's width), so it never prints on the word "now". */
export const AXIS_DATE_MIN = 0.11;
/** How far the mark before the last stands from it on the wide picture (a share of the stretch ahead): the last date carries its year and is right-aligned. */
export const LAST_DATE_GAP = 0.57;
/** "Feb 19, 2027": the last date on the axis carries its year. */
export const axisDate = (iso: string, withYear: boolean) => (withYear ? fullDate(iso) : monthDay(iso));

export interface RangeChart {
  yMin: number; yMax: number;
  spot: number; nowX: number; ySpot: number;
  slot: number;
  /** Each candle's place, and its own prices for the readout (shared/rangeHit.ts). */
  candles: Array<{ x: number; yO: number; yH: number; yL: number; yC: number; up: boolean; iso: string; o: number; h: number; l: number; c: number }>;
  bands: Array<{ key: string; name: string; upper: Array<{ x: number; y: number }>; lower: Array<{ x: number; y: number }>; /** Each date's two prices, for the readout. */ pts: Array<{ x: number; iso: string; lo: number; hi: number }>; end: { iso: string; lo: number; hi: number } }>;
  /** `tagDate`: the mark's date is not on the time axis, so its own tag carries it ("Jan 8"); null when the axis prints it. */
  marks: Array<{ x: number; iso: string; lo: number; hi: number; yLo: number; yHi: number; tagDate: string | null }>;
  expiries: Array<{ x: number; iso: string; weight: number | null }>;
  levels: Array<RangeLevelIn & { y: number; labelY: number; x1: number; x2: number }>;
  /** Levels named by the caller that sit outside the drawn prices: tagged at the frame, never drawn as lines. */
  edge: Array<RangeLevelIn & { side: "above" | "below" }>;
  events: Array<{ x: number; iso: string; label: string }>;
  ticks: Array<{ y: number; price: number }>;
  times: Array<{ x: number; text: string; ahead: boolean; iso: string }>;
  clipped: { high: { price: number; iso: string } | null; low: { price: number; iso: string } | null };
  from: string | null; to: string;
}

/** Round steps (1, 2, 2.5, 5 times a power of ten) across lo..hi, about `target` of them. */
function ticksFor(lo: number, hi: number, target: number): number[] {
  const raw = (hi - lo) / Math.max(2, target);
  if (!(raw > 0)) return [];
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= raw - 1e-12) ?? 10) * pow;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** Positions pushed apart by at least `gap`, moved as little as possible and kept inside 0..1. Same order out as in. */
export function spreadApart(ys: number[], gap: number): number[] {
  const order = ys.map((y, i) => ({ y: Math.min(1, Math.max(0, y)), i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) if (order[k].y - order[k - 1].y < gap) order[k].y = order[k - 1].y + gap;
  if (order.length && order[order.length - 1].y > 1) {
    order[order.length - 1].y = 1;
    for (let k = order.length - 2; k >= 0; k--) if (order[k + 1].y - order[k].y < gap) order[k].y = order[k + 1].y - gap;
  }
  const out = new Array<number>(ys.length);
  for (const o of order) out[o.i] = Math.max(0, o.y);
  return out;
}

/** The mark of a clipped candle: "low 7,190 on Dec 7, 2026". */
export const clipMark = (side: "high" | "low", c: { price: number; iso: string }, px: (n: number) => string) => `${side} ${px(c.price)} on ${fullDate(c.iso)}`;

/** The picture's geometry; null without a price. */
export function buildRangeChart(i: RangeChartIn): RangeChart | null {
  if (!fin(i.spot) || i.spot <= 0) return null;
  const spot = i.spot;
  const bandsIn = i.bands
    .map((b) => ({ ...b, pts: b.pts.filter((p) => p && fin(p.lo) && fin(p.hi) && p.hi >= p.lo && p.iso >= i.today).sort((a, c) => (a.iso < c.iso ? -1 : 1)) }))
    .filter((b) => b.pts.length > 0);
  const lastOf = (b: { pts: Array<{ iso: string; lo: number; hi: number }> }) => b.pts[b.pts.length - 1];
  // Widest first, so a narrower band is drawn over a wider one.
  bandsIn.sort((a, b) => (lastOf(b).hi - lastOf(b).lo) - (lastOf(a).hi - lastOf(a).lo));
  const to = i.endIso && i.endIso > i.today ? i.endIso : bandsIn.length ? bandsIn.reduce((m, b) => (lastOf(b).iso > m ? lastOf(b).iso : m), i.today) : i.today;

  const all = i.candles.filter((c) => c && [c.o, c.h, c.l, c.c].every(fin) && c.h >= c.l && c.iso <= i.today)
    .sort((a, b) => (a.iso < b.iso ? -1 : 1)).slice(-(i.narrow ? RANGE_NARROW.candles : RANGE_MAX_CANDLES));
  const pastShare = all.length ? (i.narrow ? RANGE_NARROW.pastShare : RANGE_PAST_SHARE) : 0.04;
  const maxMarks = i.narrow ? RANGE_NARROW.marks : RANGE_MAX_MARKS;

  // Prices drawn: the price, the bands and the levels near them; candles widen it up to a limit, and one beyond the
  // limit is clipped with a dated mark, so an old swing cannot flatten what is priced ahead.
  let coreLo = spot, coreHi = spot;
  for (const b of bandsIn) for (const p of b.pts) { coreLo = Math.min(coreLo, p.lo); coreHi = Math.max(coreHi, p.hi); }
  const bandHalf = Math.max(coreHi - spot, spot - coreLo);
  const reach = Math.max(bandHalf * 1.6, spot * 0.02);
  const levelsOk = i.levels.filter((l) => l && fin(l.price) && l.price > 0 && l.name);
  const inReach = levelsOk.filter((l) => Math.abs(l.price - spot) <= reach);
  for (const l of inReach) { coreLo = Math.min(coreLo, l.price); coreHi = Math.max(coreHi, l.price); }
  const limitLo = spot - Math.max(reach, spot - coreLo) * 1.15, limitHi = spot + Math.max(reach, coreHi - spot) * 1.15;
  let lo = coreLo, hi = coreHi;
  const clipped: RangeChart["clipped"] = { high: null, low: null };
  for (const c of all) {
    if (c.h > limitHi) { if (!clipped.high || c.h > clipped.high.price) clipped.high = { price: c.h, iso: c.iso }; hi = Math.max(hi, limitHi); } else hi = Math.max(hi, c.h);
    if (c.l < limitLo) { if (!clipped.low || c.l < clipped.low.price) clipped.low = { price: c.l, iso: c.iso }; lo = Math.min(lo, limitLo); } else lo = Math.min(lo, c.l);
  }
  const pad = Math.max((hi - lo) * 0.07, spot * 0.002);
  // With expiry ticks along the bottom, the lowest price tag sits above them.
  const yMin = lo - ((i.expiries ?? []).length ? Math.max((hi - lo) * 0.17, pad) : pad), yMax = hi + pad;
  const y = (p: number) => Math.min(1, Math.max(0, (yMax - p) / (yMax - yMin)));

  const span = Math.max(1, dayNumber(to) - dayNumber(i.today));
  const xAhead = (iso: string) => pastShare + (1 - pastShare) * Math.min(1, Math.max(0, (dayNumber(iso) - dayNumber(i.today)) / span));
  const slot = all.length ? pastShare / (all.length + 0.5) : 0;
  const candles = all.map((c, k) => ({ x: slot * (k + 0.5), yO: y(c.o), yH: y(c.h), yL: y(c.l), yC: y(c.c), up: c.c >= c.o, iso: c.iso, o: c.o, h: c.h, l: c.l, c: c.c }));

  const bands = bandsIn.map((b) => ({
    key: b.key, name: b.name,
    upper: [{ x: pastShare, y: y(spot) }, ...b.pts.map((p) => ({ x: xAhead(p.iso), y: y(p.hi) }))],
    lower: [{ x: pastShare, y: y(spot) }, ...b.pts.map((p) => ({ x: xAhead(p.iso), y: y(p.lo) }))],
    pts: b.pts.map((p) => ({ x: xAhead(p.iso), iso: p.iso, lo: p.lo, hi: p.hi })),
    end: { iso: lastOf(b).iso, lo: lastOf(b).lo, hi: lastOf(b).hi },
  }));

  // Dated marks on the outer band: the caller's dates, or an early one, a middle one and the last.
  const outer = bandsIn[0];
  let markPts: Array<{ iso: string; lo: number; hi: number }> = [];
  if (outer) {
    if (i.markIsos && i.markIsos.length) {
      // Each asked date takes the band's first point on or after it.
      for (const m of i.markIsos) { const p = outer.pts.find((q) => q.iso >= m); if (p && !markPts.includes(p)) markPts.push(p); }
    } else {
      const n = outer.pts.length;
      const early = outer.pts.findIndex((p) => xAhead(p.iso) - pastShare >= Math.max((1 - pastShare) * 0.16, AXIS_DATE_MIN));
      const picks = n <= maxMarks ? outer.pts.map((_, k) => k) : maxMarks === 2 ? [outer.pts.findIndex((p) => xAhead(p.iso) - pastShare >= (1 - pastShare) * 0.3), n - 1] : [early, outer.pts.reduce((m, p, k) => ((xAhead(p.iso) - pastShare) / (1 - pastShare) <= 1 - LAST_DATE_GAP ? k : m), -1), n - 1];
      markPts = Array.from(new Set(picks.filter((k) => k >= 0))).sort((a, b) => a - b).map((k) => outer.pts[k]);
    }
    // Marks too near each other print on each other: the later one of a close pair is kept. The last mark's axis date
    // carries the year and is right-aligned, so the mark before it stands further off.
    const kept: typeof markPts = [];
    for (const p of [...markPts].reverse()) {
      const need = (1 - pastShare) * (i.narrow ? 0.34 : kept.length === 1 ? LAST_DATE_GAP - 1e-9 : 0.22);
      if (!kept.some((q) => Math.abs(xAhead(q.iso) - xAhead(p.iso)) < need)) kept.push(p);
    }
    markPts = kept.reverse().slice(-maxMarks);
    // On the wide picture every mark's date is on the axis, so a mark too near "now" for its date is not drawn.
    if (!i.narrow) markPts = markPts.filter((p) => xAhead(p.iso) - pastShare >= AXIS_DATE_MIN);
  }
  // The narrow axis has room for "now" and one date (the last): any other mark carries its date in its own tag.
  const marks = markPts.map((p, k) => ({ x: xAhead(p.iso), iso: p.iso, lo: p.lo, hi: p.hi, yLo: y(p.lo), yHi: y(p.hi), tagDate: i.narrow && k < markPts.length - 1 ? monthDay(p.iso) : null }));

  const drawn = levelsOk.filter((l) => l.price >= yMin && l.price <= yMax).sort((a, b) => b.price - a.price);
  const edge = levelsOk.filter((l) => l.price < yMin || l.price > yMax).map((l) => ({ ...l, side: (l.price > yMax ? "above" : "below") as "above" | "below" }));
  const labelYs = spreadApart(drawn.map((l) => y(l.price)), i.labelGap ?? 0.1);
  const levels = drawn.map((l, k) => ({
    ...l, name: l.shortName && (i.narrow || l.name.length > WIDE_NAME_MAX) ? l.shortName : l.name, y: y(l.price), labelY: labelYs[k],
    x1: l.acrossPast ? 0 : pastShare,
    x2: l.untilIso && l.untilIso >= i.today && l.untilIso < to ? Math.max(xAhead(l.untilIso), pastShare + (1 - pastShare) * 0.06) : 1,
  }));

  const ticks = ticksFor(yMin, yMax, 5).map((p) => ({ y: y(p), price: p })).filter((t) => t.y > 0.03 && t.y < 0.97);
  // Time axis: a few candle dates on the left, "now", and the marks' dates on the right.
  const times: RangeChart["times"] = [];
  // The narrow picture has no room for a candle's date beside the word "now" (CI run 50936701834: "Nov 30" printed on it).
  if (candles.length >= 8 && !i.narrow) for (const k of [0, Math.floor(candles.length / 2)]) times.push({ x: candles[k].x, text: monthDay(candles[k].iso), ahead: false, iso: candles[k].iso });
  // Every mark without a date in its own tag has its date here; the last one carries the year.
  for (const [k, m] of marks.entries()) if (!m.tagDate) times.push({ x: m.x, text: axisDate(m.iso, k === marks.length - 1), ahead: true, iso: m.iso });

  return {
    yMin, yMax, spot, nowX: pastShare, ySpot: y(spot), slot, candles, bands, marks, levels, edge,
    events: (i.events ?? []).filter((e) => e.iso >= i.today && e.iso <= to).map((e) => ({ x: xAhead(e.iso), iso: e.iso, label: e.label })),
    expiries: (i.expiries ?? []).filter((e) => e.iso >= i.today && e.iso <= to).map((e) => ({ x: xAhead(e.iso), iso: e.iso, weight: e.weight != null && Number.isFinite(e.weight) ? Math.min(1, Math.max(0, e.weight)) : null })),
    ticks, times, clipped, from: all.length ? all[0].iso : null, to,
  };
}
