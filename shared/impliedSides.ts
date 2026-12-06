// The up side and the down side that one expiration's option prices imply, each read by itself
// (Models build list P5). Pure.
//
// The shaded bands on the projection are symmetric: one implied volatility, the same distance up and
// down. Option prices say more than that. The price of a put spread between two strikes, divided by the
// distance between them, is the priced chance of finishing below the middle of the two; a call spread
// gives the chance of finishing above. Walking the strikes gives the whole priced distribution, and from
// it the price with a 1 in 10 chance below it and the price with a 1 in 10 chance above it. When those
// two are not the same distance from today's price, the market is pricing one side wider.
//
// Only out-of-the-money quotes are used (puts under the price, calls over it): they are the tighter
// markets. Strikes are paired a set distance apart so one stale quote does not swing a point: a quarter
// of the at-the-money straddle's price (the straddle is roughly the size of the move priced), and never
// under 0.4% of the price. A wide-moving stock is read with wide pairs and a quiet one with narrow pairs.
//
// Limits, said in the line: these are prices, and buyers pay extra for protection, so the down side
// usually reads wider than what then happens; it is not a forecast. When the quotes are too uneven to
// give a rising curve, or the chain does not reach the 1 in 10 marks, no figure is given.

import { fullDate } from "./fullDate";

export interface StrikeQuote { strike: number; callBid: number; callAsk: number; putBid: number; putAsk: number }

export interface ImpliedSides {
  state: "ok" | "unknown";
  expiry: string | null;
  /** Prices with a 10%, 25%, 75% and 90% priced chance of finishing below them; null unless state is "ok". */
  q10: number | null; q25: number | null; q75: number | null; q90: number | null;
  /** The 1 in 10 marks as percent from the middle of what is priced, the 50% mark (down is negative). */
  downPct: number | null; upPct: number | null;
  /** Strikes whose quotes went into the curve. */
  n: number;
  line: string;
}

export const PAIR_STEP_PCT = 0.004;
export const PAIR_STEP_OF_STRADDLE = 0.25;
export const MAX_BACKSTEP = 0.04;
export const MIN_POINTS = 6;
/** The nearest expiration at least this many calendar days out is read: closer than that is one session's noise. */
export const MIN_DAYS_OUT = 3;
export const MAX_DAYS_OUT = 21;

const usableMid = (bid: number, ask: number): number | null => {
  if (!(ask > 0) || !(bid >= 0) || ask < bid) return null;
  const mid = (bid + ask) / 2;
  return ask - bid <= Math.max(0.05, 0.5 * mid) ? mid : null;
};

const money = (v: number) => `$${v.toFixed(2)}`;
const signed = (v: number) => `${v >= 0 ? "+" : "-"}${Math.abs(v).toFixed(1)}%`;

const unknown = (expiry: string | null, n: number, why: string): ImpliedSides =>
  ({ state: "unknown", expiry, q10: null, q25: null, q75: null, q90: null, downPct: null, upPct: null, n, line: why });

/** The priced chance of finishing below each point, from out-of-the-money spreads. Exported for the tests. */
export function pricedCurve(rows: readonly StrikeQuote[], spot: number): { points: Array<{ k: number; below: number }>; n: number } {
  // The straddle at the strike nearest the price, when both sides have a usable quote there.
  const atm = [...rows].sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))[0];
  const c0 = atm ? usableMid(atm.callBid, atm.callAsk) : null, p0 = atm ? usableMid(atm.putBid, atm.putAsk) : null;
  const step = Math.max(spot * PAIR_STEP_PCT, c0 != null && p0 != null ? (c0 + p0) * PAIR_STEP_OF_STRADDLE : 0);
  const side = (put: boolean) => rows
    .filter((r) => (put ? r.strike <= spot : r.strike >= spot))
    .map((r) => ({ k: r.strike, mid: put ? usableMid(r.putBid, r.putAsk) : usableMid(r.callBid, r.callAsk) }))
    .filter((r): r is { k: number; mid: number } => r.mid != null)
    .sort((a, b) => a.k - b.k);
  const points: Array<{ k: number; below: number }> = [];
  const used = new Set<number>();
  for (const put of [true, false]) {
    const s = side(put);
    for (let i = 0; i < s.length; i++) {
      const j = s.findIndex((r, x) => x > i && r.k - s[i].k >= step);
      if (j < 0) break;
      const slope = (s[j].mid - s[i].mid) / (s[j].k - s[i].k);
      points.push({ k: (s[i].k + s[j].k) / 2, below: put ? slope : 1 + slope });
      used.add(s[i].k); used.add(s[j].k);
    }
  }
  points.sort((a, b) => a.k - b.k);
  return { points, n: used.size };
}

/** `rows`: one expiration's quotes. `spot`: today's price. `expiry`: YYYY-MM-DD. */
export function impliedSides(rows: readonly StrikeQuote[], spot: number, expiry: string, name: string): ImpliedSides {
  if (!(spot > 0) || !rows.length) return unknown(expiry, 0, `No up and down sides are read for ${name}: no option quotes came back for ${fullDate(expiry)}.`);
  const { points, n } = pricedCurve(rows, spot);
  if (points.length < MIN_POINTS) return unknown(expiry, n, `No up and down sides are read for ${name}: too few strikes with a usable quote for ${fullDate(expiry)} (${n}).`);
  // The curve has to rise. A small step back is quote noise and is flattened; a large one means the quotes cannot be trusted.
  let top = -Infinity;
  const curve: Array<{ k: number; below: number }> = [];
  for (const p of points) {
    if (p.below < top - MAX_BACKSTEP || p.below < -MAX_BACKSTEP || p.below > 1 + MAX_BACKSTEP)
      return unknown(expiry, n, `No up and down sides are read for ${name}: the quotes for ${fullDate(expiry)} are too uneven to give a clean reading (${n} strikes).`);
    top = Math.max(top, Math.min(1, Math.max(0, p.below)));
    curve.push({ k: p.k, below: top });
  }
  const at = (q: number): number | null => {
    for (let i = 1; i < curve.length; i++) {
      const a = curve[i - 1], b = curve[i];
      if (a.below <= q && b.below >= q) return b.below === a.below ? (a.k + b.k) / 2 : a.k + ((q - a.below) / (b.below - a.below)) * (b.k - a.k);
    }
    return null;
  };
  const q10 = at(0.10), q25 = at(0.25), q50 = at(0.50), q75 = at(0.75), q90 = at(0.90);
  if (q10 == null || q25 == null || q50 == null || q75 == null || q90 == null || !(q10 < q50 && q50 < q90))
    return unknown(expiry, n, `No up and down sides are read for ${name}: the quoted strikes for ${fullDate(expiry)} do not reach far enough to mark a 1 in 10 chance on both sides (${n} strikes).`);
  // The quotes can be older than the price (after the close the options stop and the stock still trades). When the
  // price has left the middle half of the curve, the quotes were made around a different price and no figure is given.
  if (!(spot > q25 && spot < q75))
    return unknown(expiry, n, `No up and down sides are read for ${name}: its price has moved away from where the option quotes for ${fullDate(expiry)} were made, so they are out of date (${n} strikes).`);
  // Both distances and which side is wider are measured from the curve's own middle, not from the latest price:
  // the quotes can be a little older than the price, and one frame keeps the figures and the sentence in step.
  const downPct = (q10 / q50 - 1) * 100, upPct = (q90 / q50 - 1) * 100;
  const ratio = (q50 - q10) / (q90 - q50);
  const lean = ratio >= 1.1 ? `The down side is priced ${ratio.toFixed(1)} times as wide as the up side.`
    : ratio <= 1 / 1.1 ? `The up side is priced ${(1 / ratio).toFixed(1)} times as wide as the down side.`
    : "The two sides are priced about the same width.";
  return {
    state: "ok", expiry, q10, q25, q75, q90, downPct, upPct, n,
    line: `By the close on ${fullDate(expiry)}, options price a 1 in 10 chance of ${name} below ${money(q10)} and a 1 in 10 chance above ${money(q90)}; the middle half is ${money(q25)} to ${money(q75)}. From ${money(q50)}, the middle of what is priced, that is ${Math.abs(downPct).toFixed(1)}% down and ${upPct.toFixed(1)}% up. ${lean} Read from ${n} strikes. These are prices, and buyers pay extra for protection, so this is not a forecast.`,
  };
}

type ExpMap = Readonly<Record<string, Readonly<Record<string, ReadonlyArray<any>>>>>;

/** Picks the expiration to read and gathers its quotes from a Schwab-shaped chain. Null when no expiration is in the window. */
export function sidesFromChain(chain: { callExpDateMap?: ExpMap; putExpDateMap?: ExpMap }, spot: number, today: string, name: string): ImpliedSides | null {
  const calls = chain.callExpDateMap ?? {}, puts = chain.putExpDateMap ?? {};
  const t0 = Date.parse(`${today}T12:00:00Z`);
  const keys = Object.keys(calls).filter((k) => k in puts)
    .map((k) => ({ k, date: k.slice(0, 10), days: Math.round((Date.parse(`${k.slice(0, 10)}T12:00:00Z`) - t0) / 86_400_000) }))
    .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.days >= MIN_DAYS_OUT && e.days <= MAX_DAYS_OUT)
    .sort((a, b) => a.days - b.days);
  if (!keys.length) return null;
  const { k, date } = keys[0];
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
  const rows: StrikeQuote[] = [];
  for (const s of Object.keys(calls[k])) {
    const c = calls[k][s]?.[0], p = puts[k][s]?.[0];
    if (!c || !p || !(Number(s) > 0)) continue;
    rows.push({ strike: Number(s), callBid: num(c.bid), callAsk: num(c.ask), putBid: num(p.bid), putAsk: num(p.ask) });
  }
  return impliedSides(rows, spot, date, name);
}
