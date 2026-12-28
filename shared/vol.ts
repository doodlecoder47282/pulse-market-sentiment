// VIX → true ATM vol conversion.
//
// VIX is a variance-swap rate replicated from the entire OTM strip — it
// includes the expensive put wing, so it systematically OVERSTATES true
// at-the-money implied vol. Feeding raw VIX into a lognormal sigma band
// makes every "1σ" band ~15% too wide (real coverage ~82%, not 68%).
//
// 20-year average ratio VIX / true ATM IV ≈ 1.146 (2006–2026, SPX;
// cross-checked live: a 30d SPX chain showed VIX 17.09 vs 13.79% ATM = 1.24x
// in a steep-skew tape — 1.146 is the long-run mean, intentionally
// conservative). Use chain-derived ATM IV directly wherever a live chain is
// available; this constant is for VIX-only paths.
export const VIX_TO_ATM = 1.146;

/** Convert a VIX-style level (annualized %, e.g. 17.5) to true ATM vol in %. */
export function vixToAtmPct(vix: number): number {
  return vix / VIX_TO_ATM;
}

/**
 * Implied vol at an exact |delta| (e.g. 0.25 for "25-delta"), linearly
 * interpolated in delta between the two listed contracts that bracket it, the
 * way desks read constant-delta vols off a smile quoted in delta space
 * (MathFinance, "FX Smile Modelling", 2008). Returns null when no pair of
 * contracts brackets the target: no extrapolation, and no nearest-contract
 * stand-in that could sit anywhere from 10- to 40-delta.
 * Rows: delta as a magnitude or signed (abs is taken), iv as a decimal.
 */
export function ivAtAbsDelta(
  rows: ReadonlyArray<{ delta: number; iv: number }>,
  target: number,
): number | null {
  const pts = rows
    .map((r) => ({ x: Math.abs(r.delta), iv: r.iv }))
    .filter((p) => Number.isFinite(p.x) && p.x > 0 && p.x < 1 && Number.isFinite(p.iv) && p.iv > 0 && p.iv < 5)
    .sort((a, b) => a.x - b.x);
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].x === target) return pts[i].iv;
    if (i + 1 < pts.length && pts[i].x < target && pts[i + 1].x > target) {
      const t = (target - pts[i].x) / (pts[i + 1].x - pts[i].x);
      return pts[i].iv + t * (pts[i + 1].iv - pts[i].iv);
    }
  }
  return null;
}

/**
 * At-the-money implied vol: the mean of the call's and the put's at the listed strike nearest the price, of the two strikes
 * either side of it. Both quotes are needed, at one strike: a call and a put on different strikes, or one side alone, is
 * not the same reading. Null otherwise; a strike further out never stands in. IVs are decimals, valid between 0 and 5
 * (Schwab sends -999 for none).
 */
export function atmIv(calls: ReadonlyArray<{ strike: number; iv: number }>, puts: ReadonlyArray<{ strike: number; iv: number }>, spot: number): number | null {
  if (!(spot > 0)) return null;
  const good = (iv: number | undefined): iv is number => iv != null && Number.isFinite(iv) && iv > 0 && iv < 5;
  const c = new Map(calls.map((r) => [r.strike, r.iv])), p = new Map(puts.map((r) => [r.strike, r.iv]));
  const strikes = Array.from(new Set([...c.keys(), ...p.keys()]));
  const below = Math.max(...strikes.filter((k) => k <= spot)), above = Math.min(...strikes.filter((k) => k >= spot));
  const near = [below, above].filter(Number.isFinite).sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot));
  for (const k of near) if (good(c.get(k)) && good(p.get(k))) return (c.get(k)! + p.get(k)!) / 2;
  return null;
}

/** Annualized close-to-close vol of the last `window` daily returns; null unless all `window` of them are there. */
export function realizedVol(closes: readonly number[], window: number): number | null {
  const xs = closes.slice(-(window + 1));
  if (window < 2 || xs.length < window + 1 || xs.some((x) => !(x > 0) || !Number.isFinite(x))) return null;
  const rets = xs.slice(1).map((x, i) => Math.log(x / xs[i]));
  const m = rets.reduce((a, b) => a + b, 0) / window;
  return Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / (window - 1)) * Math.sqrt(252);
}

/** The p-quantile with linear interpolation between ranks (sorted input). */
export function quantile(sorted: readonly number[], p: number): number | null {
  if (!sorted.length) return null;
  const h = (sorted.length - 1) * p, lo = Math.floor(h);
  return sorted[lo] + (h - lo) * ((sorted[lo + 1] ?? sorted[lo]) - sorted[lo]);
}

export const CONE_LOOKBACK = 252;
/** Fewer past windows than this and no range is given (half a year; hand-set). */
export const CONE_MIN = 126;
export interface RvCone { window: number; current: number | null; p10: number | null; p50: number | null; p90: number | null; /** Past windows behind the range, one per session, overlapping. */ n: number }
/** Today's realized vol beside the same window ending on each of up to 252 earlier sessions, from the stored closes. */
export function rvCone(closes: readonly number[], window: number): RvCone {
  const past: number[] = [];
  for (let back = 1; back <= CONE_LOOKBACK && closes.length - back >= window + 1; back++) {
    const v = realizedVol(closes.slice(0, closes.length - back), window);
    if (v != null) past.push(v);
  }
  past.sort((a, b) => a - b);
  const q = (p: number) => (past.length >= CONE_MIN ? quantile(past, p) : null);
  return { window, current: realizedVol(closes, window), p10: q(0.1), p50: q(0.5), p90: q(0.9), n: past.length };
}

/** Plain reading of a 25-delta risk reversal (call IV minus put IV, decimal) at one expiry. Descriptive only. */
export function riskReversalNote(rr: number, tenorDays: number): string {
  const pts = (Math.abs(rr) * 100).toFixed(1);
  const at = `at the ${tenorDays}-day expiry`;
  if (Math.abs(rr) < 0.0005) return `25-delta calls and puts are within 0.05 vol points of each other ${at}`;
  return rr < 0
    ? `25-delta puts carry ${pts} vol points more implied volatility than 25-delta calls ${at}`
    : `25-delta calls carry ${pts} vol points more implied volatility than 25-delta puts ${at}`;
}

export interface TermStructure {
  front: number | null;   // ATM IV at the nearest expiry read (about 7 days when it is listed)
  second: number | null;
  third: number | null;
  /** Days to each of those expiries, so a tile never says "front" of an expiry that was not read. */
  days: Array<number | null>;
  slope: "contango" | "backwardation" | "flat" | "n/a";
  slopeNote: string;
}

/** At-the-money vols within this many vol points of each other are called flat (hand-set). */
export const FLAT_SLOPE_PTS = 0.5;
/** The slope between the two nearest expiries read, each named by its days. Pure. */
export function termStructureOf(points: ReadonlyArray<{ tenorDays: number; atmIv: number | null }>): TermStructure {
  const [a, b, c] = points;
  const out = { front: a?.atmIv ?? null, second: b?.atmIv ?? null, third: c?.atmIv ?? null, days: [a?.tenorDays ?? null, b?.tenorDays ?? null, c?.tenorDays ?? null] };
  if (out.front == null || out.second == null) {
    return { ...out, slope: "n/a", slopeNote: `Not read: ${!b ? "fewer than two expiries were read" : `no at-the-money pair at the ${(out.front == null ? a : b).tenorDays}-day expiry`}.` };
  }
  const pts = (out.second - out.front) * 100, near = `${a.tenorDays}-day`, far = `${b.tenorDays}-day`;
  if (pts > FLAT_SLOPE_PTS) return { ...out, slope: "contango", slopeNote: `The ${far} expiry's at-the-money implied volatility is ${pts.toFixed(1)} points above the ${near}'s.` };
  if (pts < -FLAT_SLOPE_PTS) return { ...out, slope: "backwardation", slopeNote: `The ${near} expiry's at-the-money implied volatility is ${(-pts).toFixed(1)} points above the ${far}'s: the chain prices more movement a day near term than further out.` };
  return { ...out, slope: "flat", slopeNote: `The ${near} and ${far} expiries' at-the-money implied volatilities are within ${FLAT_SLOPE_PTS} points of each other.` };
}
