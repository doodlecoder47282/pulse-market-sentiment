// shared/rangeHit.ts
//
// What a finger or a pointer is on in the shared range picture (R-O6: "I can't play around with it and actually see
// what's going on"), and the line that says it. Pure: fractions of the plot in, one thing out, so the touch is tested
// without a screen. Used by client/src/components/RangeChart.tsx on Outlook and on the Chart tab's range by date.
import { fullDate } from "./fullDate";
import type { RangeChart } from "./rangeChart";

export type RangeHit =
  | { kind: "candle"; i: number; x: number }
  | { kind: "level"; i: number; x: number }
  | { kind: "expiry"; i: number; x: number }
  | { kind: "event"; i: number; x: number }
  | { kind: "range"; i: number; x: number };

/** Half a fingertip each way, in px: how near a line, an expiry tick or an event must be. */
export const HIT_PX = 14;

/** The thing at (fx, fy), each a share of a plot `w` by `h` px; null outside it or where nothing is drawn. */
export function rangeHit(c: RangeChart, fx: number, fy: number, w: number, h: number): RangeHit | null {
  if (!(w > 0) || !(h > 0) || !(fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1)) return null;
  const near = <T>(xs: readonly T[], d: (t: T) => number): { i: number; d: number } | null => xs.reduce<{ i: number; d: number } | null>((m, t, i) => { const v = d(t); return Number.isFinite(v) && (!m || v < m.d) ? { i, d: v } : m; }, null);
  // Left of now: the candle under the finger. A level's faint tail there does not get in its way.
  if (fx < c.nowX && c.candles.length) {
    const k = near(c.candles, (q) => Math.abs(q.x - fx))!;
    return { kind: "candle", i: k.i, x: c.candles[k.i].x };
  }
  const level = near(c.levels, (l) => Math.abs(l.y - fy) * h);
  if (level && level.d <= HIT_PX) return { kind: "level", i: level.i, x: Math.max(fx, c.nowX) };
  // The expiry ticks stand on the time axis: the plot's lowest strip.
  const ex = near(c.expiries, (e) => Math.abs(e.x - fx) * w);
  if (ex && ex.d <= HIT_PX && (1 - fy) * h <= 30) return { kind: "expiry", i: ex.i, x: c.expiries[ex.i].x };
  const ev = near(c.events, (e) => Math.abs(e.x - fx) * w);
  if (ev && ev.d <= HIT_PX / 2) return { kind: "event", i: ev.i, x: c.events[ev.i].x };
  const pts = c.bands[0]?.pts ?? [], b = near(pts, (q) => Math.abs(q.x - fx));
  return b ? { kind: "range", i: b.i, x: pts[b.i].x } : null;
}

/**
 * The same thing on a newer drawing (another span, a fresh read): found by its date or its name and price, at its new place.
 * Null when the new drawing no longer holds it, so a marker is never left where nothing is.
 */
export function rangeKeep(from: RangeChart, hit: RangeHit | null, to: RangeChart): RangeHit | null {
  if (!hit || from === to) return hit;
  const at = (i: number, x: (i: number) => number): RangeHit | null => (i >= 0 ? { kind: hit.kind, i, x: x(i) } : null);
  if (hit.kind === "candle") { const k = from.candles[hit.i]; return at(k ? to.candles.findIndex((q) => q.iso === k.iso) : -1, (i) => to.candles[i].x); }
  if (hit.kind === "level") { const l = from.levels[hit.i]; return at(l ? to.levels.findIndex((q) => q.name === l.name && q.price === l.price) : -1, () => to.nowX); }
  if (hit.kind === "expiry") { const e = from.expiries[hit.i]; return at(e ? to.expiries.findIndex((q) => q.iso === e.iso) : -1, (i) => to.expiries[i].x); }
  if (hit.kind === "event") { const e = from.events[hit.i]; return at(e ? to.events.findIndex((q) => q.iso === e.iso && q.label === e.label) : -1, (i) => to.events[i].x); }
  const p = from.bands[0]?.pts[hit.i], pts = to.bands[0]?.pts ?? [];
  return at(p ? pts.findIndex((q) => q.iso === p.iso) : -1, (i) => pts[i].x);
}

/** The line under the picture for what was hit, with its full date and prices. `px` writes a price as the card does. */
export function rangeHitWords(c: RangeChart, hit: RangeHit, px: (n: number) => string): string {
  if (hit.kind === "candle") { const k = c.candles[hit.i]; return `${fullDate(k.iso)}: opened ${px(k.o)}, high ${px(k.h)}, low ${px(k.l)}, closed ${px(k.c)}.`; }
  if (hit.kind === "level") {
    const l = c.levels[hit.i], d = l.price - c.spot, far = px(Math.abs(d));
    return `${l.name.charAt(0).toUpperCase()}${l.name.slice(1)} ${px(l.price)}: ${Math.abs(d) < 1e-9 || l.tone === "at" ? "at the price" : `${far} points ${d > 0 ? "above" : "below"} the price`}${l.untilIso ? `, counted to ${fullDate(l.untilIso)}` : ""}.`;
  }
  if (hit.kind === "expiry") { const e = c.expiries[hit.i]; return `${fullDate(e.iso)}: options expire. ${e.weight == null ? "Open interest not read" : `Open interest is ${Math.round(e.weight * 100)}% of the largest expiry's`}.`; }
  if (hit.kind === "event") { const e = c.events[hit.i]; return `${fullDate(e.iso)}: ${e.label}.`; }
  const b = c.bands[0].pts[hit.i];
  return `By ${fullDate(b.iso)}: ${px(b.lo)} to ${px(b.hi)}. ${c.bands[0].name.charAt(0).toUpperCase()}${c.bands[0].name.slice(1)}.`;
}
export const HIT_HINT = "Tap or point at the picture for its numbers.";

/** The next thing along for the arrow keys: every candle, then each date the range is known for. */
export function rangeStep(c: RangeChart, from: RangeHit | null, dir: 1 | -1): RangeHit | null {
  const pts = c.bands[0]?.pts ?? [];
  const all: RangeHit[] = [...c.candles.map((k, i) => ({ kind: "candle" as const, i, x: k.x })), ...pts.map((q, i) => ({ kind: "range" as const, i, x: q.x }))];
  if (!all.length) return null;
  const at = from ? all.reduce((m, q, i) => (Math.abs(q.x - from.x) < Math.abs(all[m].x - from.x) ? i : m), 0) : dir > 0 ? c.candles.length - 1 : c.candles.length;
  return all[Math.min(all.length - 1, Math.max(0, at + dir))];
}
