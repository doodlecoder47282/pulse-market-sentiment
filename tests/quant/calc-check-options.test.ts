// Independent calculation check, options side (docs/CALC_CHECK_2026-12-22.md, item R-X2).
// Every expected figure here is worked out by code in this file, never by the function under test: the normal
// distribution is integrated from its density, and each greek is a finite difference of this file's own price.
import { PRICING_RATE, SP500_YIELD } from "../../shared/pricingInputs";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "../../server/greeks";
import { contractExposure } from "../../server/greekExposure";
import { buildGammaProfile, gexByStrikeFromChain } from "../../server/gammaProfile";
import { buildGammaStructure } from "../../server/sources";
import { buildHeatseeker } from "../../server/heatseeker";
import { timeToExpiry } from "../../server/timeToExpiry";
import { maxPainStrike } from "../../shared/outlook";
import { periodPivots, type PivotDayBar } from "../../shared/floorPivots";
import { fitImpliedDistribution, cdfAt } from "../../server/breedenLitzenberger";
import { impliedClose } from "../../shared/impliedClose";
import { rangeOf, chanceAbove, straddleOf } from "../../shared/impliedRange";
import { centralBand } from "../../shared/gamePlan";
import { cdfGrid, middleRangeOdds } from "../../shared/modelFractal";
import { straddleExpectedMove, scenarioOddsFromCdf } from "../../server/impliedScenario";

const near = (a: number, b: number, tol: number, what: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${what}: code ${a}, independent ${b}, tolerance ${tol}`);

// Normal CDF by Simpson integration of the density (error far under 1e-12 at this step).
function N(x: number): number {
  const z = Math.min(12, Math.abs(x)), n = 400, h = z / n;
  const f = (t: number) => Math.exp(-t * t / 2) / Math.sqrt(2 * Math.PI);
  let s = f(0) + f(z);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(i * h);
  const half = (s * h) / 3;
  return x >= 0 ? 0.5 + half : 0.5 - half;
}
type Side = "C" | "P";
function price(S: number, K: number, v: number, T: number, r: number, q: number, t: Side): number {
  const F = S * Math.exp((r - q) * T), sd = v * Math.sqrt(T), a = Math.log(F / K) / sd + sd / 2, b = a - sd;
  return Math.exp(-r * T) * (t === "C" ? F * N(a) - K * N(b) : K * N(-b) - F * N(-a));
}
function delta(S: number, K: number, v: number, T: number, r: number, q: number, t: Side): number {
  const a = (Math.log(S / K) + (r - q + v * v / 2) * T) / (v * Math.sqrt(T));
  return Math.exp(-q * T) * (t === "C" ? N(a) : N(a) - 1);
}
const NOW = Date.UTC(2026, 11, 22, 16, 0); // Tuesday, December 22, 2026, 11:00 AM ET
const yearsTo = (y: number, m: number, d: number, utcHour: number, min = 0) => (Date.UTC(y, m - 1, d, utcHour, min) - NOW) / 60_000 / 525_600;

test("Black-Scholes price and greeks: sign, units and carry against finite differences", () => {
  const cases: Array<[number, number, number, number, number, number]> = [
    [6900, 6900, 0.15, 5 / 24 / 365, 0.05, 0.013], [6900, 6950, 0.14, 3 / 365, 0.05, 0.013],
    [6900, 6600, 0.22, 30 / 365, 0.05, 0.013], [100, 110, 0.6, 0.5, 0.05, 0], [100, 90, 0.35, 1, 0.03, 0.04],
  ];
  for (const [S, K, v, T, r, q] of cases) for (const t of ["C", "P"] as const) {
    const hs = S * v * Math.sqrt(T) * 1e-2, hv = v * 1e-3, ht = T * 1e-3;
    const D = (s: number, x: number, y: number) => delta(s, K, x, y, r, q, t);
    const gam = (x: number) => (D(S + hs, x, T) - D(S - hs, x, T)) / (2 * hs);
    const vega = (x: number) => (price(S, K, x + hv, T, r, q, t) - price(S, K, x - hv, T, r, q, t)) / (2 * hv);
    const rel = (a: number, b: number, tol: number, w: string) => near(a, b, tol * Math.max(Math.abs(b), 1e-7), `${w} ${t} S${S} K${K}`);
    near(G.bsPrice(S, K, v, T, r, q, t), price(S, K, v, T, r, q, t), 3e-7 * S, "price");
    near(G.delta(S, K, v, T, r, q, t), (price(S + hs, K, v, T, r, q, t) - price(S - hs, K, v, T, r, q, t)) / (2 * hs), 5e-5, "delta");
    rel(G.gamma(S, K, v, T, r, q), gam(v), 1e-3, "gamma");
    near(G.vanna(S, K, v, T, r, q), (D(S, v + hv, T) - D(S, v - hv, T)) / (2 * hv), 1e-4, "vanna");
    rel(G.charm(S, K, v, T, r, q, t), -(D(S, v, T + ht) - D(S, v, T - ht)) / (2 * ht), 1e-3, "charm");
    near(G.vomma(S, K, v, T, r, q), (vega(v + hv) - vega(v - hv)) / (2 * hv), 1e-3 * Math.max(1, S * Math.sqrt(T)), "vomma");
    // Dollar exposures of 1,000 contracts: per 1%, per vol point, per day or to settlement.
    const x = contractExposure({ spot: S, strike: K, sigma: v, T, contracts: 1000, r, q, type: t }), n = 1000 * 100;
    rel(x.gexPerPct, gam(v) * n * S * S * 0.01, 1e-3, "$ gamma per 1%");
    near(x.vannaPerVolPt, (D(S, v + 0.0001, T) - D(S, v - 0.0001, T)) / 0.02 * n * S, 1e-4 * n * S * 0.01, "$ vanna per point");
    const later = T <= 1 / 365 ? (t === "C" ? (S > K ? 1 : S < K ? 0 : 0.5) : (S > K ? 0 : S < K ? -1 : -0.5)) : D(S, v, T - 1 / 365);
    near(x.charmPerDay, (later - D(S, v, T)) * n * S, 1e-6 * n * S, "$ charm");
    rel(x.zommaPerVolPt, (gam(v + hv) - gam(v - hv)) / (2 * hv) * 0.01 * n * S * S * 0.01, 0.02, "$ zomma");
  }
});

test("time to expiry: calendar minutes over 525,600; settled is zero; half day; AM settlement", () => {
  near(timeToExpiry("2026-12-22", { nowMs: NOW }).years, yearsTo(2026, 12, 22, 21), 1e-12, "same day to 4 PM");
  near(timeToExpiry("2026-12-24", { nowMs: NOW }).years, yearsTo(2026, 12, 24, 18), 1e-12, "December 24 to 1 PM");
  near(timeToExpiry("2027-01-15", { nowMs: NOW, style: "AM" }).years, yearsTo(2027, 1, 15, 14, 30), 1e-12, "AM settlement to 9:30");
  assert.equal(timeToExpiry("2026-12-21", { nowMs: NOW }).years, 0);
  assert.deepEqual(contractExposure({ spot: 100, strike: 100, sigma: 0.2, T: 0, contracts: 1 }), { gexPerPct: 0, vannaPerVolPt: 0, charmPerDay: 0, vommaPerVolPt: 0, zommaPerVolPt: 0 });
});

// A small S&P 500 chain priced by this file.
interface Row { t: Side; K: number; oi: number; T: number; v: number }
const S0 = 6900, R = PRICING_RATE, Q = SP500_YIELD;
const EXP = [{ key: "2026-12-22:0", T: yearsTo(2026, 12, 22, 21) }, { key: "2026-12-31:9", T: yearsTo(2026, 12, 31, 21) }];
const chainRows: Row[] = [];
const chain: any = { symbol: "$SPX", underlying: { last: S0, symbol: "$SPX" }, callExpDateMap: {}, putExpDateMap: {} };
for (const e of EXP) for (const t of ["C", "P"] as const) {
  const map = (t === "C" ? chain.callExpDateMap : chain.putExpDateMap); map[e.key] = {};
  for (let K = 6700; K <= 7100; K += 25) {
    const v = 0.15 - 0.3 * Math.log(K / S0);
    const oi = Math.round(500 + 4000 * Math.exp(-(((K - (t === "C" ? 6975 : 6825)) / 60) ** 2)));
    const mid = price(S0, K, v, e.T, R, Q, t);
    chainRows.push({ t, K, oi, T: e.T, v });
    map[e.key][K.toFixed(1)] = [{ symbol: `SPXW  26${e.key.slice(5, 7)}${e.key.slice(8, 10)}${t}0${K}000`, strikePrice: K, daysToExpiration: +e.key.split(":")[1], openInterest: oi, totalVolume: 100, volatility: v * 100, bid: mid, ask: mid, last: mid, mark: mid }];
  }
}
const pdf = (x: number) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
const gexAt = (rows: Row[], S: number) => rows.reduce((s, x) => {
  const d = (Math.log(S / x.K) + (R - Q + x.v * x.v / 2) * x.T) / (x.v * Math.sqrt(x.T));
  const g = Math.exp(-Q * x.T) * pdf(d) / (S * x.v * Math.sqrt(x.T));
  return s + (x.t === "C" ? 1 : -1) * g * x.oi * 100 * S * (0.01 * S);
}, 0);

test("net gamma per strike, total, walls and turning point", () => {
  const got = gexByStrikeFromChain(chain, NOW);
  for (const p of got.profile) {
    const mine = gexAt(chainRows.filter((x) => x.K === p.strike), S0);
    near(p.netGex, mine, Math.max(200, 2e-3 * Math.abs(mine)), `net gamma ${p.strike}`);
  }
  near(got.profile.reduce((s, p) => s + p.netGex, 0), gexAt(chainRows, S0), 2e-3 * Math.abs(gexAt(chainRows, S0)) + 1e4, "total");
  // Turning point: a dense scan of this file's own sum, nearest crossing to the price.
  let best = Infinity;
  for (let s = S0 * 0.9; s < S0 * 1.1; s += 0.25) if (gexAt(chainRows, s) * gexAt(chainRows, s + 0.25) < 0 && Math.abs(s - S0) < Math.abs(best - S0)) best = s + 0.125;
  near(got.zeroGamma as number, best, 0.5, "turning point");
  const one = buildGammaProfile([{ type: "C", strike: 100, iv: 0.2, oi: 10, dte: 30, T: 30 / 365 }], 100, { nowMs: NOW });
  assert.equal(one.zeroGammaSpot, null, "calls alone never cross");
  assert.ok(one.currentGex > 0);
});

test("max pain: nearest expiry on Signals, one expiry in Outlook, pooled when several are handed in", () => {
  const brute = (rows: Row[]) => {
    const ks = [...new Set(rows.map((x) => x.K))].sort((a, b) => a - b);
    const pay = ks.map((k) => rows.reduce((s, x) => s + x.oi * Math.max(0, x.t === "C" ? k - x.K : x.K - k), 0));
    return ks[pay.indexOf(Math.min(...pay))];
  };
  const as = (rows: Row[]) => rows.map((x) => ({ side: x.t === "C" ? "call" as const : "put" as const, strike: x.K, oi: x.oi }));
  const near0 = chainRows.filter((x) => x.T === EXP[0].T);
  assert.equal(maxPainStrike(as(near0)), brute(near0));
  assert.equal(maxPainStrike(as(chainRows)), brute(chainRows));
  assert.equal(buildGammaStructure(chain, NOW).maxPain, brute(near0));
  assert.equal(maxPainStrike([]), null);
});

test("floor pivots: which session after a holiday, a half day, a short week and a year end", () => {
  // US closures typed by hand from the exchange's 2026 calendar for this window.
  const closed = new Set(["2026-11-26", "2026-12-25", "2027-01-01"]);
  const bars: PivotDayBar[] = [];
  for (let ms = Date.UTC(2026, 10, 2), i = 0; ms <= Date.UTC(2027, 0, 8); ms += 86_400_000) {
    const d = new Date(ms), day = d.toISOString().slice(0, 10);
    if (d.getUTCDay() % 6 === 0 || closed.has(day)) continue;
    const c = 6800 + 40 * Math.sin(i / 3); i++;
    bars.push({ date: day, open: c - 2, high: c + 11 + (i % 7), low: c - 9 - (i % 5), close: c });
  }
  const want = (from: string, to: string) => {
    const b = bars.filter((x) => x.date >= from && x.date <= to), H = Math.max(...b.map((x) => x.high)), L = Math.min(...b.map((x) => x.low)), C = b[b.length - 1].close, P = (H + L + C) / 3;
    return { p: P, r1: P + (P - L), s1: P - (H - P), r2: P + H - L, s2: P - H + L };
  };
  const check = (period: "day" | "week" | "month", session: string, from: string, to: string) => {
    const got = periodPivots(period, bars, session).pivots; assert.ok(got, `${period} ${session}`);
    const w = want(from, to); for (const k of ["p", "r1", "s1", "r2", "s2"] as const) near(got![k], w[k], 1e-9, `${period} ${session} ${k}`);
  };
  check("day", "2026-12-28", "2026-12-24", "2026-12-24"); // Monday after Christmas uses the half day
  check("day", "2026-11-27", "2026-11-25", "2026-11-25"); // the day after Thanksgiving uses Wednesday
  check("week", "2026-12-28", "2026-12-21", "2026-12-24");
  check("month", "2027-01-04", "2026-12-01", "2026-12-31");
  assert.equal(periodPivots("day", bars.filter((b) => b.date !== "2026-12-24"), "2026-12-28").pivots, null, "no older day stands in");
});

// A flat-volatility market: the settle is lognormal, so every figure has a closed form.
const F = 6910, sd = 0.012, P0 = 6900;
const c76 = (K: number) => { const a = Math.log(F / K) / sd + sd / 2; return F * N(a) - K * N(a - sd); };
const below = (K: number) => N((Math.log(K / F) + sd * sd / 2) / sd);
const quantile = (p: number) => { let a = F * 0.8, b = F * 1.2; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (below(m) < p) a = m; else b = m; } return a; };
const quotes = Array.from({ length: 121 }, (_, i) => { const strike = 6600 + 5 * i; return { strike, callMid: c76(strike), putMid: c76(strike) - F + strike }; });

test("option-implied distribution: total 1, mean at the forward, bands, above / below and inside odds", () => {
  const d = fitImpliedDistribution(quotes, { spot: P0, T: 0 })!;
  const g = d.grid; let mass = 0, mean = 0;
  for (let i = 1; i < g.strike.length; i++) { const h = g.strike[i] - g.strike[i - 1]; mass += h * (g.density[i] + g.density[i - 1]) / 2; mean += h * (g.strike[i] * g.density[i] + g.strike[i - 1] * g.density[i - 1]) / 2; }
  near(mass, 1, 1e-3, "mass"); near(mean, F, 1, "mean"); near(d.atmTotalVol, sd, 1e-4, "one standard deviation");
  for (const K of [6750, 6850, 6910, 7000, 7075]) near(cdfAt(d, K), below(K), 2e-3, `chance below ${K}`);
  const pts = cdfGrid((k) => cdfAt(d, k), P0, P0 * sd);
  for (const c of [0.5, 0.75, 0.9]) { const b = centralBand(pts, c)!; near(b.lo, quantile((1 - c) / 2), 2, `${c} low`); near(b.hi, quantile((1 + c) / 2), 2, `${c} high`); }
  near(middleRangeOdds(pts, { lo: 6870, hi: 6950 }, null).raw!, below(6950) - below(6870), 3e-3, "inside odds");
  const o = scenarioOddsFromCdf((k) => cdfAt(d, k), P0, { bull: 6990, base: 6910, bear: 6830 })!;
  near(o.bull + o.base + o.bear, 1, 1e-9, "three odds"); near(o.pCloseBeyondBull, 1 - below(6990), 2e-3, "close above");
  const b = impliedClose(P0, quotes, 5);
  assert.equal(b.state, "ok"); near(b.buckets.reduce((s, x) => s + x.p, 0), 1, 5e-3, "bucket mass"); near(b.mean!, F, 0.5, "bucket mean");
  near(rangeOf(b.buckets).q10!, quantile(0.1), 2, "10th"); near(chanceAbove(b.buckets, 6950)!, 1 - below(6950), 5e-3, "above");
});

test("straddle: the pair's cost, and one standard deviation from it", () => {
  const atm = quotes.find((x) => x.strike === P0)!;
  near(straddleOf(P0, quotes)!, atm.callMid + atm.putMid, 1e-9, "straddle");
  near(straddleExpectedMove(quotes, P0)!.oneSigmaMove, F * sd, 0.05, "one standard deviation");
});

test("0DTE bands: each label follows the written rule from the strike's own net gamma", () => {
  const h = buildHeatseeker(chain, "$SPX", S0, "2026-12-22", NOW);
  const zero = h.totals.zeroGamma, rows = chainRows.filter((x) => x.T === EXP[0].T);
  assert.ok(h.pivotBands.length > 0);
  for (const b of h.pivotBands) {
    const K = [...new Set(rows.map((x) => x.K))].sort((p, q) => Math.abs(p - b.center) - Math.abs(q - b.center))[0];
    const net = gexAt(rows.filter((x) => x.K === K), S0), off = (b.center - S0) / S0 * 100;
    const want = zero != null && Math.abs(K - zero) < 0.001 * S0 ? "flip" : net < 0 ? "accelerant" : Math.abs(off) < 0.05 ? "pin" : off > 0 ? "exhaust-high" : "exhaust-low";
    assert.equal(b.role, want, `band ${b.center}`);
  }
});
