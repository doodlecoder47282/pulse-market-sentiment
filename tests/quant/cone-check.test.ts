// R-O2 / R-C5 / R-X2: "verify the cone's numbers against the option-priced distribution code". Three checks, each
// with its figures printed (the PR body quotes them):
//   1. The Outlook picture's range to an expiry (shared/outlook.ts expirySummary: price times at-the-money implied
//      volatility times the square root of time) against the middle 68.27% of the distribution the terminal reads
//      from the same chain's option prices (shared/impliedRange.ts impliedForChain: Breeden-Litzenberger).
//   2. The Chart tab's range by date (server/tickerConeMath.ts coneBandsFromVariance, fat-tailed daily shocks)
//      against the same distribution's 10%, 25%, 75% and 90% points, at 5, 21 and 60 sessions.
//   3. The cone's total variance against the chain's own at-the-money total variance at a listed expiry.
// The chain is a Black-Scholes one priced at one flat volatility, so the right answers are known in closed form.
import test from "node:test";
import assert from "node:assert/strict";
import { impliedForChain, quantileOf } from "../../shared/impliedRange";
import type { StrikeQuote } from "../../shared/impliedClose";
import { expirySummary } from "../../shared/outlook";
import { coneBandsFromVariance, totalVarianceAt } from "../../server/tickerConeMath";

// Standard normal CDF (Abramowitz-Stegun 26.2.17 via erf-free rational form; error under 1e-7).
function N(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp(-x * x / 2);
  const p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}
/** Black-Scholes call and put with no rate and no dividend (forward = spot). */
function bs(S: number, K: number, sd: number): { call: number; put: number } {
  const d1 = (Math.log(S / K) + sd * sd / 2) / sd, d2 = d1 - sd;
  const call = S * N(d1) - K * N(d2);
  return { call, put: call - S + K };
}
function chain(S: number, sd: number, step: number): StrikeQuote[] {
  const out: StrikeQuote[] = [];
  for (let K = Math.round((S * Math.exp(-5 * sd)) / step) * step; K <= S * Math.exp(5 * sd); K += step) {
    const p = bs(S, K, sd);
    out.push({ strike: K, callMid: p.call, putMid: p.put });
  }
  return out;
}
const pct = (a: number, b: number) => `${(((a - b) / b) * 100).toFixed(2)}%`;

test("check 1: the Outlook range to an expiry is the middle two-thirds of the option-priced distribution, within 1% of its half-width", () => {
  const S = 7300, iv = 0.16;
  const rows: string[] = [];
  for (const dte of [7, 30, 60]) {
    const T = dte / 365, sd = iv * Math.sqrt(T);
    const ex = expirySummary([{ expiry: "2027-01-15", dte, tYears: T, side: "call", strike: 7300, oi: 10, iv }, { expiry: "2027-01-15", dte, tYears: T, side: "put", strike: 7300, oi: 10, iv }], S)[0];
    assert.ok(Math.abs(ex.sigmaPts! - S * sd) < 1e-9, "price times implied volatility times the square root of time");
    const dist = impliedForChain(S, chain(S, sd, 5));
    assert.equal(dist.state, "ok", dist.reason ?? "");
    const lo = quantileOf(dist.buckets, 0.158655)!, hi = quantileOf(dist.buckets, 0.841345)!;
    const half = (hi - lo) / 2;
    rows.push(`${dte} days: Outlook ±${ex.sigmaPts!.toFixed(1)} points; option-priced middle 68.27% is ${lo.toFixed(1)} to ${hi.toFixed(1)} (half-width ${half.toFixed(1)}, ${pct(ex.sigmaPts!, half)}); its centre sits ${(S - (lo + hi) / 2).toFixed(1)} points under the price`);
    assert.ok(Math.abs(ex.sigmaPts! - half) / half < 0.01, rows[rows.length - 1]);
    // The two-thirds range's own centre is the price to within a point (a lognormal's low and high edges are not
    // the same distance from the price, but their midpoint is), so drawing price plus and minus one number is fair.
    assert.ok(Math.abs(S - (lo + hi) / 2) < 1, "the centre is the price");
  }
  console.log("CONE CHECK 1 (Outlook range vs option-priced distribution, flat 16% volatility, SPX 7,300)\n  " + rows.join("\n  "));
});

test("check 2: the Chart range by date against the option-priced distribution: same variance, narrower inside bands at short dates, a middle that sits a little higher", () => {
  const S = 120, iv = 0.45;
  const rows: string[] = [];
  const gaps: Record<number, { outer: number; inner: number; shift: number }> = {};
  for (const n of [1, 5, 21, 60]) {
    const T = (n * 365 / 252) / 365, w = iv * iv * T, sd = Math.sqrt(w);
    const b = coneBandsFromVariance(S, w, n, 60);
    assert.equal(b.q50, S, "the middle line is today's price by construction");
    const dist = impliedForChain(S, chain(S, sd, n <= 5 ? 0.5 : 1));
    assert.equal(dist.state, "ok", dist.reason ?? "");
    const q = (p: number) => quantileOf(dist.buckets, p)!;
    const outer = (b.q90 - b.q10) / (q(0.9) - q(0.1)) - 1, inner = (b.q75 - b.q25) / (q(0.75) - q(0.25)) - 1;
    // Where each middle sits: the card's is today's price; the option-priced one is lower by about half the variance.
    const shift = S / q(0.5) - 1;
    gaps[n] = { outer, inner, shift };
    rows.push(`${n} sessions: card 8-in-10 band ${b.q10.toFixed(2)} to ${b.q90.toFixed(2)}, option-priced ${q(0.1).toFixed(2)} to ${q(0.9).toFixed(2)} (width ${(outer * 100).toFixed(1)}%); card half band ${b.q25.toFixed(2)} to ${b.q75.toFixed(2)}, option-priced ${q(0.25).toFixed(2)} to ${q(0.75).toFixed(2)} (width ${(inner * 100).toFixed(1)}%); card middle ${S.toFixed(2)}, option-priced middle ${q(0.5).toFixed(2)} (card ${(shift * 100).toFixed(2)}% higher)`);
  }
  console.log("CONE CHECK 2 (Chart range by date vs option-priced distribution, flat 45% volatility, price 120)\n  " + rows.join("\n  "));
  // The card's daily shocks are fat-tailed with the same variance, so more of the weight is in the tails and the
  // bands inside are narrower than the option-priced ones: by about 15% to 22% at one session, closing with time.
  assert.ok(gaps[1].outer < -0.10 && gaps[1].outer > -0.20 && gaps[1].inner < -0.17 && gaps[1].inner > -0.27, JSON.stringify(gaps[1]));
  assert.ok(Math.abs(gaps[21].outer) < 0.03 && Math.abs(gaps[21].inner) < 0.04, JSON.stringify(gaps[21]));
  assert.ok(Math.abs(gaps[60].outer) < 0.02 && Math.abs(gaps[60].inner) < 0.02, JSON.stringify(gaps[60]));
  // The card centres on today's price; option prices centre a little lower (half the variance: 2.4% at 60 sessions here).
  assert.ok(gaps[60].shift > 0.02 && gaps[60].shift < 0.03 && gaps[1].shift < 0.002, JSON.stringify(gaps));
  assert.ok(Math.abs(gaps[5].outer) < Math.abs(gaps[1].outer) && Math.abs(gaps[21].outer) < Math.abs(gaps[5].outer), "the gap closes as the date moves out");
});

test("check 3: the cone's variance at a listed expiry is that expiry's own at-the-money variance, and never falls between expiries", () => {
  const term = [{ expiry: "2027-01-15", T: 25 / 365, atmIv: 0.40, w: 0.40 ** 2 * 25 / 365 }, { expiry: "2027-02-19", T: 60 / 365, atmIv: 0.36, w: 0.36 ** 2 * 60 / 365 }];
  assert.ok(Math.abs(totalVarianceAt(term, 25 / 365)! - term[0].w) < 1e-12);
  assert.ok(Math.abs(totalVarianceAt(term, 60 / 365)! - term[1].w) < 1e-12);
  let prev = 0;
  for (let d = 1; d <= 90; d++) { const w = totalVarianceAt(term, d / 365)!; assert.ok(w >= prev - 1e-15); prev = w; }
});
