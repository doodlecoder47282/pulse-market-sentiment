// shared/rangeByDate.ts
//
// The Chart tab's "range by date" (owner's review of 2026-12-20, R-C5: "Q50, Q25 are unexplained and the cone is not
// appealing: redraw as lines to named levels on a price chart"). The numbers are the ticker projection's own
// (server/tickerProjection.ts); this module only names them in plain words and hands them to the shared picture
// (shared/rangeChart.ts), the same one the Outlook tab draws. Pure.
import { fullDate } from "./fullDate";
import type { RangeCandle, RangeChartIn, RangeLevelIn } from "./rangeChart";

export interface ProjectionBandRow { day: number; date: string; q10: number; q25: number; q50: number; q75: number; q90: number }
export interface RangeByDateIn {
  spot: number;
  today: string;
  bands: readonly ProjectionBandRow[];
  past: ReadonlyArray<{ date: string; open: number; high: number; low: number; close: number }>;
  /** Named levels to run lines to (the card's own: the lean's two levels, the nearest pivot levels). */
  levels: ReadonlyArray<{ name: string; price: number }>;
}

/** Each number the old labels called by a letter code, in plain words. */
export const RANGE_WORDS = {
  outer: "outer band: 8 closes in 10 land inside",
  inner: "inner band: half of closes land inside",
  middle: "middle: today's price (the range has no direction)",
  lowerQuarter: "lower quarter",
  upperQuarter: "upper quarter",
  middleOfRange: "middle of the priced range",
} as const;
/** The card's title, by where the width comes from. */
export const rangeTitle = (source: string | null | undefined) => (source === "realized_30d" ? "Range by date, from past price swings" : "Range by date, from option prices");
/** The method, behind the tap: what the title and the legend leave out. */
export function rangeMethodLines(p: { sigmaAnnualizedPct: number; sigmaSource?: string | null; sessionsForward: number; honestyNote?: string | null }): string[] {
  return [
    `Width: ${p.sigmaSource === "realized_30d" ? "30-day realized volatility from Schwab daily bars (no usable option chain)" : "the stock's own at-the-money implied volatility at each expiry (Schwab chain)"}, ${p.sigmaAnnualizedPct.toFixed(1)}% a year at the end of the ${p.sessionsForward} sessions.`,
    "No direction is assumed: the middle of the range is today's price on every date. Large days are given more room than a bell curve gives.",
    "A volatility range, not a trained model. How often prices have stayed inside these bands has not been measured.",
    ...(p.honestyNote ? [p.honestyNote] : []),
  ];
}

/** A price on the picture: two decimals under 1,000, whole dollars with a comma from there (the scale's gutter is narrow). */
export const rangeMoney = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));

/** The levels kept for the picture: the nearest `max` to the price, one line per price. */
export function nearestNamed(levels: ReadonlyArray<{ name: string; price: number }>, spot: number, max = 5): Array<{ name: string; price: number }> {
  const seen = new Set<string>();
  return levels.filter((l) => l && Number.isFinite(l.price) && l.price > 0 && l.name)
    .sort((a, b) => Math.abs(a.price - spot) - Math.abs(b.price - spot))
    .filter((l) => { const k = l.price.toFixed(2); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, max);
}

/** The picture's input: candles, the two bands by date, and a line out to each named level. */
export function rangeByDateInput(i: RangeByDateIn): Omit<RangeChartIn, "narrow" | "labelGap"> {
  const candles: RangeCandle[] = i.past.map((b) => ({ iso: b.date, o: b.open, h: b.high, l: b.low, c: b.close }));
  const levels: RangeLevelIn[] = nearestNamed(i.levels, i.spot).map((l) => ({ name: l.name, price: l.price, tone: Math.abs(l.price - i.spot) / i.spot <= 0.001 ? "at" : l.price > i.spot ? "above" : "below" }));
  return {
    today: i.today, spot: i.spot, candles,
    bands: i.bands.length ? [
      { key: "outer", name: RANGE_WORDS.outer, pts: i.bands.map((b) => ({ iso: b.date, lo: b.q10, hi: b.q90 })) },
      { key: "inner", name: RANGE_WORDS.inner, pts: i.bands.map((b) => ({ iso: b.date, lo: b.q25, hi: b.q75 })) },
    ] : [],
    levels,
  };
}

/** The outer band at its last date, as one line: "By Mar 15, 2027: 90.92 to 159.50 (8 closes in 10)." Null without bands. */
export function rangeEndLine(bands: readonly ProjectionBandRow[], money: (n: number) => string): string | null {
  const b = bands[bands.length - 1];
  return b ? `By ${fullDate(b.date)}: ${money(b.q10)} to ${money(b.q90)} (8 closes in 10).` : null;
}
