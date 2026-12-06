// A stock's projection, tied to the market's: beta and the three conditional paths.
//
// Build list P2 (docs/MASTER_FIX_LIST.md, "Stock projections on the Models tab"). The stock's own bands come
// from its own option prices (server/tickerProjection.ts). This module adds the market link:
//
//   beta   the slope of the stock's daily log returns on SPY's over the last 60 sessions both traded, with
//          how much of the stock's movement the market explained (r-squared) and the count behind it.
//   paths  the stock's path IF the market finishes each day at the top (75th), middle (50th) or bottom
//          (25th) of its own priced middle half: stock x exp(beta x the market's log move to that mark).
//
// What a path is: a conditional. It says where the stock's usual link to the market would put it given a
// market outcome; it does not say that outcome is likely, and the stock's own news moves it off the path by
// the part the market does not explain. Nothing here forecasts. Pure, no I/O.

export const BETA_WINDOW = 60;
export const BETA_MIN_SESSIONS = 30;

export interface Beta {
  beta: number; r2: number; n: number;
  /** One sentence for the card. */
  line: string;
}

/** Closes keyed by ET date. Returns null when fewer than BETA_MIN_SESSIONS shared sessions give a return. */
export function betaToMarket(stock: Readonly<Record<string, number>>, market: Readonly<Record<string, number>>, names: { stock: string; market: string }, window: number = BETA_WINDOW): Beta | null {
  const days = Object.keys(stock).filter((d) => market[d] != null && stock[d] > 0 && market[d] > 0).sort();
  const x: number[] = [], y: number[] = [];
  for (let k = 1; k < days.length; k++) {
    const m0 = market[days[k - 1]], m1 = market[days[k]], s0 = stock[days[k - 1]], s1 = stock[days[k]];
    x.push(Math.log(m1 / m0)); y.push(Math.log(s1 / s0));
  }
  const xs = x.slice(-window), ys = y.slice(-window), n = xs.length;
  if (n < BETA_MIN_SESSIONS) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let k = 0; k < n; k++) { sxx += (xs[k] - mx) ** 2; sxy += (xs[k] - mx) * (ys[k] - my); syy += (ys[k] - my) ** 2; }
  if (!(sxx > 0) || !(syy > 0)) return null;
  const beta = sxy / sxx, r2 = (sxy * sxy) / (sxx * syy);
  const b = Math.round(beta * 100) / 100, share = Math.round(r2 * 100);
  return {
    beta, r2, n,
    line: `Over the last ${n} sessions ${names.stock} moved about ${b.toFixed(2)}% for each 1% in ${names.market}, and the market accounted for about ${share}% of its day-to-day movement; the rest was its own.`,
  };
}

export interface Band { day: number; date: string; q10: number; q25: number; q50: number; q75: number; q90: number }
export interface PathPoint { day: number; date: string; strong: number; middle: number; weak: number }

/**
 * The stock's three conditional paths, one point per session both projections cover.
 * `marketSpot` and `marketBands` are the market's own priced bands; the stock's bands are not needed here.
 */
export function conditionalPaths(stockSpot: number, beta: number, marketSpot: number, marketBands: readonly Band[]): PathPoint[] {
  if (!(stockSpot > 0) || !(marketSpot > 0) || !Number.isFinite(beta)) return [];
  const at = (m: number) => stockSpot * Math.exp(beta * Math.log(m / marketSpot));
  return marketBands.filter((b) => b.q25 > 0 && b.q50 > 0 && b.q75 > 0).map((b) => {
    // A negative beta turns the market's strong day into the stock's weak one: the names follow the market.
    return { day: b.day, date: b.date, strong: at(b.q75), middle: at(b.q50), weak: at(b.q25) };
  });
}

/** The three figures under the chart, at one horizon (a session count). Null when that session is not covered. */
export function projectionFigures(i: { name: string; market: string; spot: number; bands: readonly Band[]; paths: readonly PathPoint[]; day: number; /** False when the width is from past trading (no usable option chain). */ fromOptions?: boolean }): { range: string; strong: string; weak: string } | null {
  const b = i.bands.find((x) => x.day === i.day), p = i.paths.find((x) => x.day === i.day);
  if (!b) return null;
  const f = (x: number) => (i.spot >= 1000 ? x.toLocaleString("en-US", { maximumFractionDigits: 0 }) : x.toFixed(2));
  const pc = (x: number) => { const v = Math.round((x / i.spot - 1) * 1000) / 10; return v === 0 ? "0.0%" : `${v > 0 ? "+" : ""}${v.toFixed(1)}%`; };
  const span = i.day === 1 ? "next session" : `${i.day} sessions`;
  return {
    range: `${f(b.q10)} to ${f(b.q90)} in ${span} (the middle 80% of ${i.fromOptions === false ? "a range sized from its last 30 sessions of movement, since it has no usable option chain" : "what its own options price"}; middle half ${f(b.q25)} to ${f(b.q75)})`,
    strong: p ? `${f(p.strong)} (${pc(p.strong)}) if ${i.market} finishes at the top of its own middle half` : "not read: the market's projection did not cover that session",
    weak: p ? `${f(p.weak)} (${pc(p.weak)}) if ${i.market} finishes at the bottom of its own middle half` : "not read: the market's projection did not cover that session",
  };
}
