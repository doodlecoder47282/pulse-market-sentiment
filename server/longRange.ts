// server/longRange.ts
//
// The range options price to one expiry, for the long-dated positions (R-S6): read from the at-the-money call and put of
// a chain the terminal already read (server/longFlow.ts), so no request of its own. Pure given its inputs.
//
// How: the forward price is solved from the call and put at the strike nearest the price (put-call parity, at the
// terminal's one interest rate); the volatility from the two quotes at the strike nearest that forward; and the range is
// one standard deviation each way of the lognormal spread that volatility gives by the expiry: about two closes in three
// if the options are priced fairly. Time runs from the chain's own clock (server/pricingClock.ts) to the contracts' own
// settlement. One volatility for every strike, and early exercise left out: the card says "about".
import { PRICING_RATE } from "../shared/pricingInputs";
import type { LongRange } from "../shared/longFlow";
import { impliedVol } from "./greeks";
import { chainPricingClock } from "./pricingClock";
import { timeToExpiry, type SettlementStyle } from "./timeToExpiry";

export interface RangeQuote { side: "C" | "P"; strike: number; expiry: string; bid: number | null; ask: number | null; style?: SettlementStyle }
/** A strike this share or less from the price can stand for "at the money". */
export const ATM_MAX_AWAY = 0.05;
/** A quote wider than this share of its middle is not read. */
export const RANGE_MAX_WIDTH = 0.25;
/** A solved forward further than this from the price says the quotes and the price do not belong together. */
export const FORWARD_MAX_AWAY = 0.2;

export type RangeTry = { ok: true; range: LongRange } | { ok: false; why: string };
export function longRange(expiry: string, quotes: readonly RangeQuote[], spot: number | null, readMs: number, nowMs: number): RangeTry {
  const no = (why: string): RangeTry => ({ ok: false, why });
  if (spot == null || !(spot > 0)) return no("no price came with the option chain");
  const mids = new Map<number, { C?: number; P?: number; style?: SettlementStyle }>();
  for (const q of quotes) {
    if (q.expiry !== expiry || q.bid == null || q.ask == null || !(q.bid > 0) || !(q.ask >= q.bid)) continue;
    const mid = (q.bid + q.ask) / 2;
    if ((q.ask - q.bid) / mid > RANGE_MAX_WIDTH) continue;
    const at = mids.get(q.strike) ?? {};
    // An index date can hold contracts that settle at the open beside ones that settle at the close: one kind a strike.
    if (at.style && q.style && at.style !== q.style) { if (q.style === "AM") continue; delete at.C; delete at.P; }
    at[q.side] = mid; at.style = q.style ?? at.style; mids.set(q.strike, at);
  }
  const both = [...mids].filter(([, m]) => m.C != null && m.P != null).map(([strike, m]) => ({ strike, call: m.C!, put: m.P!, style: m.style ?? "PM" as SettlementStyle }));
  const nearest = (x: number) => both.reduce<(typeof both)[number] | null>((b, s) => (!b || Math.abs(s.strike - x) < Math.abs(b.strike - x) ? s : b), null);
  const a = nearest(spot);
  if (!a || Math.abs(a.strike / spot - 1) > ATM_MAX_AWAY) return no("no call and put near the price had a two-sided quote at this expiry");
  const clock = chainPricingClock(readMs, nowMs);
  const years = (s: typeof a) => timeToExpiry(expiry, { nowMs: clock, style: s.style }).years;
  const T0 = years(a), forward = a.strike + Math.exp(PRICING_RATE * T0) * (a.call - a.put);
  if (!(T0 > 0)) return no("the expiry has settled");
  if (!(forward > 0) || Math.abs(forward / spot - 1) > FORWARD_MAX_AWAY) return no("the call and put prices do not agree with the price");
  const s = nearest(forward)!, T = years(s);
  if (Math.abs(s.strike / forward - 1) > ATM_MAX_AWAY) return no("no call and put near the forward price had a two-sided quote at this expiry");
  // Priced on the forward: the price now that grows to it at the rate, with no dividend term left to guess.
  const S = forward * Math.exp(-PRICING_RATE * T);
  const vols = [impliedVol(s.call, S, s.strike, T, PRICING_RATE, 0, "C"), impliedVol(s.put, S, s.strike, T, PRICING_RATE, 0, "P")];
  if (vols.some((v) => v == null || !(v > 0.005) || !(v < 4.99))) return no("the at-the-money prices give no usable volatility");
  const vol = ((vols[0] as number) + (vols[1] as number)) / 2, sd = vol * Math.sqrt(T), mid = forward * Math.exp(-(sd * sd) / 2);
  return { ok: true, range: { expiry, lo: mid * Math.exp(-sd), hi: mid * Math.exp(sd), vol, spot, readMs } };
}
