// shared/priceRegimes.ts
//
// The outermost zoom of the Models chart: years and decades (owner, 2026-12-07, 9:20 PM: "the look of that
// chart is how ours should look"). Long stretches where the index went nowhere are drawn as shaded boxes, the
// legs between them as arrows, and the big turns as markers. Every rule below is fixed, stated and hand-set:
// none was fitted to outcomes, and a different number gives different boxes. Pure.
//
//   SIDEWAYS STRETCH  starts at a closing high and lasts until the first close above that high. It counts
//                     only when that took at least SIDEWAYS_MIN_YEARS. The box spans the high and the lowest
//                     close in between; its label is how far the high sits above that low, and its length.
//                     A stretch still open at the last bar is drawn "so far" once it has lasted that long.
//   TRENDING LEG      everything between sideways stretches: from the first bar or the end of one stretch to
//                     the start of the next or the last closing high. Its label is the change from its first
//                     close to its last, and its length.
//   TURNING MARKER    a closing high followed by a fall of at least TURN_MIN_DROP_PCT before that high was
//                     closed above again (a down-marker at the high, an up-marker at the low).
//
// The counts carry their n and the date of the first bar. Nothing here compares the current leg with past
// legs or says how far or how long it may run: a count of what happened is not a forecast.

export const SIDEWAYS_MIN_YEARS = 3;
export const TURN_MIN_DROP_PCT = 20;
export const REGIME_RULES_VERSION = 1;

export interface CloseBar { date: string; close: number }
export interface SidewaysBox { start: string; end: string; open: boolean; high: number; low: number; lowDate: string; rangePct: number; years: number }
export interface TrendLeg { start: string; end: string; from: number; to: number; movePct: number; years: number }
export interface TurnMarker { date: string; price: number; kind: "top" | "bottom"; dropPct: number }
export interface PriceRegimes {
  first: string | null; last: string | null; bars: number;
  boxes: SidewaysBox[]; legs: TrendLeg[]; turns: TurnMarker[];
  /** The latest close against the last closing high, when it is below it. */
  belowHigh: { highDate: string; high: number; pct: number } | null;
  rules: { sidewaysMinYears: number; turnMinDropPct: number; version: number };
}

const YEAR_MS = 365.25 * 86_400_000;
const ms = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const yearsBetween = (a: string, b: string) => (ms(b) - ms(a)) / YEAR_MS;
const pct = (a: number, b: number) => (b / a - 1) * 100;

interface Episode { hi: number; hiIdx: number; lowIdx: number; endIdx: number | null }

/** Drawdown episodes: from each closing high to the first close above it (endIdx null when never regained). */
function episodes(c: readonly CloseBar[]): Episode[] {
  const out: Episode[] = [];
  let hiIdx = 0;
  let cur: Episode | null = null;
  for (let i = 1; i < c.length; i++) {
    if (c[i].close > c[hiIdx].close) {
      if (cur) { cur.endIdx = i; out.push(cur); cur = null; }
      hiIdx = i;
      continue;
    }
    if (c[i].close < c[hiIdx].close) {
      if (!cur) cur = { hi: c[hiIdx].close, hiIdx, lowIdx: i, endIdx: null };
      if (c[i].close < c[cur.lowIdx].close) cur.lowIdx = i;
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function priceRegimes(bars: readonly CloseBar[]): PriceRegimes {
  const c = bars.filter((b) => typeof b.close === "number" && Number.isFinite(b.close) && b.close > 0 && /^\d{4}-\d{2}-\d{2}$/.test(b.date))
    .slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const rules = { sidewaysMinYears: SIDEWAYS_MIN_YEARS, turnMinDropPct: TURN_MIN_DROP_PCT, version: REGIME_RULES_VERSION };
  const base: PriceRegimes = { first: c[0]?.date ?? null, last: c[c.length - 1]?.date ?? null, bars: c.length, boxes: [], legs: [], turns: [], belowHigh: null, rules };
  if (c.length < 2) return base;
  const eps = episodes(c);
  const lastIdx = c.length - 1;
  const boxes: Array<SidewaysBox & { s: number; e: number }> = [];
  for (const ep of eps) {
    const e = ep.endIdx ?? lastIdx;
    const years = yearsBetween(c[ep.hiIdx].date, c[e].date);
    const low = c[ep.lowIdx].close;
    const dropPct = pct(ep.hi, low);
    if (dropPct <= -TURN_MIN_DROP_PCT) {
      base.turns.push({ date: c[ep.hiIdx].date, price: ep.hi, kind: "top", dropPct });
      base.turns.push({ date: c[ep.lowIdx].date, price: low, kind: "bottom", dropPct });
    }
    if (years >= SIDEWAYS_MIN_YEARS) {
      boxes.push({ s: ep.hiIdx, e, start: c[ep.hiIdx].date, end: c[e].date, open: ep.endIdx == null, high: ep.hi, low, lowDate: c[ep.lowIdx].date, rangePct: pct(low, ep.hi), years });
    }
  }
  // Legs: the stretches between boxes. The last leg ends at the last closing high (or the last bar when that
  // is the high); what follows a high that is not yet a sideways stretch is reported as `belowHigh`.
  let lastHighIdx = 0;
  for (let i = 1; i < c.length; i++) if (c[i].close >= c[lastHighIdx].close) lastHighIdx = i;
  let from = 0;
  const legAt = (s: number, e: number) => { if (e > s) base.legs.push({ start: c[s].date, end: c[e].date, from: c[s].close, to: c[e].close, movePct: pct(c[s].close, c[e].close), years: yearsBetween(c[s].date, c[e].date) }); };
  for (const b of boxes) { legAt(from, b.s); from = b.e; }
  const tailOpen = boxes.length > 0 && boxes[boxes.length - 1].open;
  if (!tailOpen) legAt(from, Math.max(from, lastHighIdx));
  if (!tailOpen && lastHighIdx < lastIdx && c[lastIdx].close < c[lastHighIdx].close) {
    base.belowHigh = { highDate: c[lastHighIdx].date, high: c[lastHighIdx].close, pct: pct(c[lastHighIdx].close, c[lastIdx].close) };
  }
  base.boxes = boxes.map(({ s: _s, e: _e, ...b }) => b);
  return base;
}

const fmtYears = (y: number) => (y >= 2 ? `${Math.round(y)} years` : y >= 1 ? `${y.toFixed(1)} years` : `${Math.max(1, Math.round(y * 12))} months`);
export const regimeYears = fmtYears;
export const signedPct = (p: number) => `${p >= 0 ? "+" : ""}${Math.abs(p) >= 100 ? Math.round(p) : p.toFixed(0)}%`;

/** Box label: "Sideways: 133% range / 6 years". */
export function boxLabel(b: SidewaysBox): string {
  return `${Math.round(b.rangePct)}% range / ${fmtYears(b.years)}${b.open ? " so far" : ""}`;
}
/** Arrow label: "+412% / 11 years". */
export function legLabel(l: TrendLeg): string {
  return `${signedPct(l.movePct)} / ${fmtYears(l.years)}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const longDate = (d: string) => `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}, ${d.slice(0, 4)}`;

/** The counts, each with its n and the first date: no comparison, no forecast. */
export function regimeCountsLine(r: PriceRegimes, name: string): string {
  if (!r.first || !r.last) return `No daily history for ${name} was read.`;
  const nb = r.boxes.length, nt = r.turns.filter((t) => t.kind === "top").length;
  return `${name} daily closes from ${longDate(r.first)} to ${longDate(r.last)} (${r.bars.toLocaleString("en-US")} sessions): ${nb} sideways stretch${nb === 1 ? "" : "es"} of ${SIDEWAYS_MIN_YEARS} years or more and ${nt} fall${nt === 1 ? "" : "s"} of ${TURN_MIN_DROP_PCT}% or more from a closing high. Counts of what happened, not a forecast for the current stretch.`;
}

/**
 * The line thinned to about `buckets` stretches, keeping each stretch's lowest and highest close in date order
 * (and the first and last close), so a crash low such as March 23, 2020 stays on the line (review of PR #344:
 * keeping every n-th close dropped it).
 */
export function thinCloses<T extends { date: string; close: number }>(bars: readonly T[], buckets: number): T[] {
  const step = Math.max(1, Math.floor(bars.length / Math.max(1, buckets)));
  if (step <= 2) return bars.slice();
  const out: T[] = [];
  for (let i = 0; i < bars.length; i += step) {
    const chunk = bars.slice(i, i + step);
    let lo = 0, hi = 0;
    chunk.forEach((b, k) => { if (b.close < chunk[lo].close) lo = k; if (b.close > chunk[hi].close) hi = k; });
    for (const k of Array.from(new Set([lo, hi])).sort((a, b) => a - b)) out.push(chunk[k]);
  }
  if (out[0] !== bars[0]) out.unshift(bars[0]);
  if (out[out.length - 1] !== bars[bars.length - 1]) out.push(bars[bars.length - 1]);
  return out;
}
