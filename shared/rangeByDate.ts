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
  levels: ReadonlyArray<{ name: string; price: number; shortName?: string }>;
}

/** Each number the old labels called by a letter code, in plain words. */
export const RANGE_WORDS = {
  outer: "outer band: priced to hold 8 in 10",
  inner: "inner band: priced to hold half of closes",
  middle: "middle: today's price",
  /** Said beside the legend: these are what the card's model prices, never a measured rate. */
  ungraded: "priced, not graded",
  method: "How this is worked out",
  lowerQuarter: "lower quarter",
  upperQuarter: "upper quarter",
  middleOfRange: "middle of the priced range",
} as const;
/** Where the width is past price swings, nothing on the face says "priced": the bands are built, not priced. */
export function rangeWords(source: string | null | undefined): Record<keyof typeof RANGE_WORDS, string> {
  return source === "realized_30d"
    ? { ...RANGE_WORDS, outer: "outer band: built to hold 8 in 10", inner: "inner band: built to hold half of closes", ungraded: "not graded", middleOfRange: "middle of the range" }
    : RANGE_WORDS;
}
/** The card's title, by where the width comes from. */
export const rangeTitle = (source: string | null | undefined) => (source === "realized_30d" ? "Range by date, from past price swings" : "Range by date, from option prices");
/** The method, behind the tap: what the title and the legend leave out. */
export function rangeMethodLines(p: { sigmaAnnualizedPct: number; sigmaSource?: string | null; sessionsForward: number }): string[] {
  const past = p.sigmaSource === "realized_30d";
  return [
    `Width: ${p.sigmaSource === "realized_30d" ? "30-day realized volatility from Schwab daily bars (no usable option chain)" : "the stock's own at-the-money implied volatility at each expiry (Schwab chain)"}, ${p.sigmaAnnualizedPct.toFixed(1)}% a year at the end of the ${p.sessionsForward} sessions.`,
    "No direction is assumed: the middle of the range is today's price on every date. Large days are given more room than a bell curve gives.",
    // Only where option prices set the width: with past swings there is no option price to compare with.
    ...(past ? [] : [
      "Against option prices themselves: in the first week these bands are narrower than option prices imply (the inner band holds about 4 in 10 of the option-priced outcomes one session out, not half; the outer about 7 in 10, not 8). From about a month out the two agree.",
      "Option prices centre a little under today's price, by about half the priced variance (about 2.4% at 60 sessions and 45% volatility); this range centres on today's price.",
    ]),
    `A volatility range, not a trained model. "${past ? "Built" : "Priced"} to hold" is what the range is built to hold; how often prices have stayed inside it has not been measured.`,
  ];
}

/** A price on the picture: two decimals under 1,000, whole dollars with a comma from there (the scale's gutter is narrow). */
export const rangeMoney = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));

/** The levels kept for the picture: the nearest `max` to the price, one line per price. */
export function nearestNamed<T extends { name: string; price: number }>(levels: ReadonlyArray<T>, spot: number, max = 5): T[] {
  const seen = new Set<string>();
  return levels.filter((l) => l && Number.isFinite(l.price) && l.price > 0 && l.name)
    .sort((a, b) => Math.abs(a.price - spot) - Math.abs(b.price - spot))
    .filter((l) => { const k = l.price.toFixed(2); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, max);
}

/** The picture's input: candles, the two bands by date, and a line out to each named level. */
export function rangeByDateInput(i: RangeByDateIn): Omit<RangeChartIn, "narrow" | "labelGap"> {
  const candles: RangeCandle[] = i.past.map((b) => ({ iso: b.date, o: b.open, h: b.high, l: b.low, c: b.close }));
  const levels: RangeLevelIn[] = nearestNamed(i.levels, i.spot).map((l) => ({ name: l.name, shortName: l.shortName, price: l.price, tone: Math.abs(l.price - i.spot) / i.spot <= 0.001 ? "at" : l.price > i.spot ? "above" : "below" }));
  return {
    today: i.today, spot: i.spot, candles,
    bands: i.bands.length ? [
      { key: "outer", name: RANGE_WORDS.outer, pts: i.bands.map((b) => ({ iso: b.date, lo: b.q10, hi: b.q90 })) },
      { key: "inner", name: RANGE_WORDS.inner, pts: i.bands.map((b) => ({ iso: b.date, lo: b.q25, hi: b.q75 })) },
    ] : [],
    levels,
  };
}

/** The outer band at its last date, as one line: "By Mar 15, 2027: 90.92 to 159.50 (priced for 8 closes in 10)." Null without bands. */
export function rangeEndLine(bands: readonly ProjectionBandRow[], money: (n: number) => string, source?: string | null): string | null {
  const b = bands[bands.length - 1];
  return b ? `By ${fullDate(b.date)}: ${money(b.q10)} to ${money(b.q90)} (${source === "realized_30d" ? "built" : "priced"} for 8 closes in 10).` : null;
}

/** Every word on the range's face with its method closed, as the card draws them: at most 40 (tests/quant/range-chart.test.ts). */
export function rangeFaceText(source: string | null | undefined, endLine: string | null): string {
  const w = rangeWords(source);
  return [rangeTitle(source), endLine, w.inner, w.outer, w.middle, w.ungraded, w.method].filter(Boolean).join(" ");
}
