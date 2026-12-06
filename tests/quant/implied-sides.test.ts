import { test } from "node:test";
import assert from "node:assert/strict";
import { impliedSides, pricedCurve, sidesFromChain, type StrikeQuote } from "../../shared/impliedSides";

// Black-Scholes with zero rates, for building quotes with a known answer.
const cdf = (x: number) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const bs = (S: number, K: number, v: number, T: number, call: boolean) => { const s = v * Math.sqrt(T), d1 = (Math.log(S / K) + s * s / 2) / s, d2 = d1 - s; return call ? S * cdf(d1) - K * cdf(d2) : K * cdf(-d2) - S * cdf(-d1); };
const chain = (S: number, vol: (K: number) => number, T: number, half = 0.01): StrikeQuote[] => {
  const out: StrikeQuote[] = [];
  for (let K = Math.round(S * 0.85); K <= S * 1.15; K += 1) { const c = bs(S, K, vol(K), T, true), p = bs(S, K, vol(K), T, false); out.push({ strike: K, callBid: Math.max(0, c - half), callAsk: c + half, putBid: Math.max(0, p - half), putAsk: p + half }); }
  return out;
};
const T = 7 / 365;

test("flat volatility: the two sides come back about even and match the lognormal marks", () => {
  const r = impliedSides(chain(200, () => 0.4, T), 200, "2026-12-11", "ABC");
  assert.equal(r.state, "ok");
  const s = 0.4 * Math.sqrt(T), want10 = 200 * Math.exp(-1.2816 * s - s * s / 2), want90 = 200 * Math.exp(1.2816 * s - s * s / 2);
  assert.ok(Math.abs(r.q10! - want10) < 0.6, `${r.q10} vs ${want10}`);
  assert.ok(Math.abs(r.q90! - want90) < 0.6, `${r.q90} vs ${want90}`);
  assert.match(r.line, /about the same width/);
  assert.match(r.line, /Dec 11, 2026/);
  assert.match(r.line, /Read from \d+ strikes/);
});

test("puts priced richer than calls: the down side reads wider", () => {
  const r = impliedSides(chain(200, (K) => Math.max(0.15, 0.4 - ((K - 200) / 200) * 2.5), T), 200, "2026-12-11", "ABC");
  assert.equal(r.state, "ok");
  assert.ok(Math.abs(r.downPct!) > r.upPct! * 1.1);
  assert.match(r.line, /down side is priced \d\.\d times as wide/);
});

test("the curve rises from near 0 to near 1", () => {
  const { points } = pricedCurve(chain(200, () => 0.4, T), 200);
  assert.ok(points[0].below < 0.05 && points[points.length - 1].below > 0.95);
});

test("a chain that does not reach the 1 in 10 marks gives no figure", () => {
  const near = chain(200, () => 0.4, T).filter((r) => Math.abs(r.strike - 200) <= 4);
  const r = impliedSides(near, 200, "2026-12-11", "ABC");
  assert.equal(r.state, "unknown");
  assert.equal(r.q10, null);
});

test("uneven quotes give no figure", () => {
  const rows = chain(200, () => 0.4, T).map((r) => (r.strike === 190 ? { ...r, putBid: r.putBid + 3, putAsk: r.putAsk + 3 } : r));
  assert.equal(impliedSides(rows, 200, "2026-12-11", "ABC").state, "unknown");
});

test("wide markets are left out, and too few strikes gives no figure", () => {
  const rows = chain(200, () => 0.4, T, 2);
  const r = impliedSides(rows, 200, "2026-12-11", "ABC");
  assert.equal(r.state, "unknown");
});

test("the chain adapter reads the nearest expiration at least three days out", () => {
  const mk = (rows: StrikeQuote[], call: boolean) => Object.fromEntries(rows.map((r) => [r.strike.toFixed(1), [{ bid: call ? r.callBid : r.putBid, ask: call ? r.callAsk : r.putAsk }]]));
  const a = chain(200, () => 0.4, 1 / 365), b = chain(200, () => 0.4, T);
  const c = { callExpDateMap: { "2026-12-07:1": mk(a, true), "2026-12-11:5": mk(b, true) }, putExpDateMap: { "2026-12-07:1": mk(a, false), "2026-12-11:5": mk(b, false) } };
  const r = sidesFromChain(c, 200, "2026-12-06", "ABC");
  assert.equal(r?.expiry, "2026-12-11");
  assert.equal(r?.state, "ok");
  assert.equal(sidesFromChain({ callExpDateMap: { "2026-12-07:1": mk(a, true) }, putExpDateMap: { "2026-12-07:1": mk(a, false) } }, 200, "2026-12-06", "ABC"), null);
});

test("quotes made around a different price than the latest one give no figure", () => {
  const r = impliedSides(chain(200, () => 0.4, T), 188, "2026-12-11", "ABC");
  assert.equal(r.state, "unknown");
  assert.match(r.line, /out of date/);
});

test("which side is wider is measured from the middle of the curve, not the latest price", () => {
  const r = impliedSides(chain(200, () => 0.4, T), 197, "2026-12-11", "ABC");
  assert.equal(r.state, "ok");
  assert.match(r.line, /about the same width/);
});

test("penny-wide noise on a wide-moving stock still gives a reading: pairs widen with the straddle", () => {
  // 70% volatility, $1 strikes, each mid knocked 3 cents alternately up and down.
  const rows = chain(135, () => 0.7, T).map((r, i) => { const e = i % 2 ? 0.03 : -0.03; return { ...r, callBid: Math.max(0, r.callBid + e), callAsk: r.callAsk + e, putBid: Math.max(0, r.putBid + e), putAsk: r.putAsk + e }; });
  const r = impliedSides(rows, 135, "2026-12-11", "ABC");
  assert.equal(r.state, "ok", r.line);
  assert.match(r.line, /% down and \d+\.\d% up/);
});
