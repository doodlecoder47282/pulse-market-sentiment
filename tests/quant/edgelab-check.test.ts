// The written check of the Edge Lab panels (master list E6): each figure on a case small enough to work by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { atmIv, CONE_MIN, quantile, realizedVol, rvCone, termStructureOf } from "../../shared/vol";
import { runSignalOn, signalNote, specProblem } from "../../server/signalRules";
import { driftOf, scoreAnomaly, shareDiffZ, storeProblem } from "../../server/anomalyMath";
import { nonOverlappingStats, randomBaselineAtr, winSharesDiffer } from "../../server/backtestMath";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const near = (a: number | null, b: number, tol = 1e-9) => assert.ok(a != null && Math.abs(a - b) < tol, `${a} is not ${b}`);

test("skew: at the money is one strike's call and put, never two strikes, one side or a far strike", () => {
  const q = (xs: number[][]) => xs.map(([strike, iv]) => ({ strike, iv }));
  near(atmIv(q([[100, 0.2], [105, 0.18]]), q([[100, 0.24], [105, 0.22]]), 101), 0.22);
  near(atmIv(q([[100, -9.99], [105, 0.18]]), q([[100, 0.24], [105, 0.22]]), 101), 0.2, 1e-9);
  assert.equal(atmIv(q([[100, 0.2]]), q([[105, 0.22]]), 101), null, "a call and a put on different strikes");
  assert.equal(atmIv(q([[90, 0.3], [100, -9.99], [105, -9.99]]), q([[90, 0.3], [100, 0.2], [105, 0.2]]), 101), null, "90 is not at the money");
});

test("skew: the slope names the two expiries it compared, and is not read with one", () => {
  const p = (tenorDays: number, a: number | null) => ({ tenorDays, atmIv: a }) as any;
  const up = termStructureOf([p(32, 0.135), p(60, 0.15)]);
  assert.equal(up.slope, "contango"); assert.deepEqual(up.days, [32, 60, null]);
  assert.equal(up.slopeNote, "The 60-day expiry's at-the-money implied volatility is 1.5 points above the 32-day's.");
  assert.equal(termStructureOf([p(7, 0.1), p(30, 0.104)]).slope, "flat");
  assert.match(termStructureOf([p(7, 0.1)]).slopeNote, /fewer than two expiries/);
  assert.match(termStructureOf([p(7, 0.1), p(30, null)]).slopeNote, /no at-the-money pair at the 30-day expiry/);
});

test("IV/RV: realized vol needs its whole window, and the past-year range is over earlier windows with their n", () => {
  // Returns +1% and -1% (log): mean 0, sample variance (0.0001 + 0.0001) / 1 = 0.0002, so sqrt(0.0002 x 252).
  const c = [100, 100 * Math.exp(0.01), 100];
  near(realizedVol(c, 2), Math.sqrt(0.0002 * 252));
  assert.equal(realizedVol(c, 5), null, "three closes are not a five-day figure");
  near(quantile([1, 2, 3, 4], 0.5), 2.5); near(quantile([0, 10], 0.1), 1);
  const flat = Array.from({ length: 400 }, (_, i) => 100 * Math.exp(i % 2 ? 0.01 : 0));
  assert.equal(rvCone(flat, 20).n, 252);
  const short = rvCone(flat.slice(0, 100), 20);
  assert.equal(short.n, 79, "100 closes hold 80 windows of 21, one of them today's"); assert.equal(short.p50, null); assert.ok(CONE_MIN > 79);
  assert.doesNotMatch(read("server/ivRv.ts"), /rvConePercentiles|r\.date <= h\.date/);
});

test("backtest: an unfinished trade is open, the median of an even count is the middle pair's mean, the rate has a range and a baseline", () => {
  // 59 closes at 100, then 101: the only cross above the 50-day average is the last bar.
  const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
  const bars = (xs: number[]) => xs.map((close, i) => ({ date: day(i), close }));
  const last = runSignalOn(bars([...Array(59).fill(100), 101]), { kind: "price_above_sma", symbol: "X", param1: 50, holdDays: 5 });
  assert.equal(last.trades_count, 0); assert.equal(last.open_count, 1);
  assert.deepEqual([last.win_rate, last.mean_ret_bps, last.sharpe, last.max_dd_pct], [null, null, null, null], "no trade is not a zero");
  // Two crosses, one session held, 6 bps: 100 to 101 then 102 is +99.0 - 6; 98 to 101 then 100 is -99.0 - 6.
  const xs = Array(70).fill(100); xs[60] = 101; xs[61] = 102; xs[62] = 98; xs[63] = 101; xs[64] = 100;
  const r = runSignalOn(bars(xs), { kind: "price_above_sma", symbol: "X", param1: 50, holdDays: 1 });
  const a = (102 / 101 - 1) * 1e4 - 6, b = (100 / 101 - 1) * 1e4 - 6;
  assert.equal(r.trades_count, 2); near(r.trades[0].retBpsAfterCosts, a); near(r.trades[1].retBpsAfterCosts, b);
  near(r.median_ret_bps, (a + b) / 2); near(r.win_rate, 50);
  // Any day: of 69 one-day holds, only 100 to 101, 101 to 102 and 98 to 101 finish ahead of 6 bps.
  assert.equal(r.any_day_n, 69); near(r.any_day_rate, (3 / 69) * 100);
  assert.match(signalNote(24, 39, 76, 59, 1495), /does not tell the two apart/);
  assert.match(signalNote(400, 61, 70, 55, 1495), /not been checked on other years/);
  // A 5-day z-score cannot pass 4 / sqrt(5) = 1.79.
  assert.match(specProblem({ kind: "ret_zscore_above", symbol: "X", param1: 5, param2: 2 })!, /cannot pass 1\.79/);
  assert.equal(specProblem({ kind: "ret_zscore_above", symbol: "X", param1: 20, param2: 2 }), null);
  assert.doesNotMatch(read("server/signalRules.ts"), /promising|size-able|before sizing|tradeable/);
});

test("anomaly: a blank reading is not a zero, and a small-sample change is not called a fall", () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({ date: `d${String(60 - i).padStart(2, "0")}`, spy_close: 600 + (i % 7), composite: 50 + (i % 5), vix: 15 + (i % 4), net_gex: 1e9 * (1 + (i % 3)), pcr_oi: 1 + (i % 6) / 10 }));
  const full = scoreAnomaly(rows) as any;
  assert.equal(full.comparedDays, 54, "60 rows, 5 of them only for the five-day return, one of them the day itself"); assert.equal(full.leftOutDays, 0);
  const holed = rows.map((r, i) => (i === 10 ? { ...r, vix: null as any } : r));
  assert.equal((scoreAnomaly(holed) as any).leftOutDays, 1);
  assert.match((scoreAnomaly(rows.map((r, i) => (i === 0 ? { ...r, pcr_oi: null as any } : r))) as any).error, /d60 is missing one of its five readings/);
  assert.match(storeProblem("2026-05-29", "2026-12-24")!, /newest stored day is May 29, 2026/);
  assert.equal(storeProblem("2026-12-23", "2026-12-24"), null);
  assert.match(storeProblem(null, "2026-12-24")!, /no stored days/);
  // 7 of 30 against 27 of 90: pooled 34/120, se = sqrt(.2833 x .7167 x (1/30 + 1/90)) = .0950, z = -.0667 / .0950.
  near(shareDiffZ(7, 30, 27, 90), -0.702, 0.001);
  const mk = (hits: number, n: number) => Array.from({ length: n }, (_, i) => ({ pct_return: 0.1, hit_50: i < hits ? 1 : 0 }));
  assert.equal(driftOf([...mk(7, 30), ...mk(27, 90)]).status, "stable");
  assert.equal(driftOf([...mk(1, 30), ...mk(36, 90)]).status, "drifting");
  const unknown = driftOf([...mk(9, 20), ...Array.from({ length: 10 }, () => ({ pct_return: 0.1, hit_50: null })), ...mk(27, 90)]);
  assert.equal(unknown.recent30.hitN, 20); near(unknown.recent30.meanHit50, 0.45);
});

test("level test: hold is a share of the windows that touched, and the random baseline's size and side are separate", () => {
  const o = (date: string, touched: number, held: number) => ({ date, touched, held, absDistBps: 1 });
  const s = nonOverlappingStats([o("a", 1, 1), o("b", 1, 0), o("c", 0, 0), o("d", 0, 0)], new Set(["a", "b", "c", "d"]));
  assert.equal(s.holdRate, 0.25); assert.equal(s.holdOfTouched, 0.5); assert.equal(s.touches, 2);
  assert.equal(nonOverlappingStats([o("a", 0, 0)], new Set(["a"])).holdOfTouched, null);
  assert.deepEqual([randomBaselineAtr(0, 0), randomBaselineAtr(1, 0), randomBaselineAtr(0, 0.9), randomBaselineAtr(1, 0.9)], [-0.5, -1.5, 0.5, 1.5]);
  assert.match(read("server/backtest.ts"), /proxy-vol-regime-v3/);
  assert.doesNotMatch(read("server/backtest.ts"), /only carries information if its wf touch interval/);
});

test("whale conditions: a gap counts only when chance would not usually make it", () => {
  // 6 of 10 against 4 of 10: p = .5, chi-square = 4 x (1 / 5) = 0.8, under 3.841. 60 of 100 against 40 of 100: 8.
  assert.equal(winSharesDiffer([{ n: 10, wins: 6 }, { n: 10, wins: 4 }]), false);
  assert.equal(winSharesDiffer([{ n: 100, wins: 60 }, { n: 100, wins: 40 }]), true);
  assert.equal(winSharesDiffer([{ n: 10, wins: 0 }, { n: 10, wins: 0 }]), false);
});

test("the panels make no unmeasured claim and keep small text readable", () => {
  const ui = ["AnomalyPanel", "BacktestPanel", "CrossAssetPanel", "GammaCurvePanel", "IvRvPanel", "MacroFlowPanel", "SkewPanel", "TruthPanel"].map((f) => read(`client/src/components/edgelab/${f}.tsx`)).join("\n");
  assert.doesNotMatch(ui, /mean-revert at turning points|crowded long|price magnets|compression bias|watch your size|regime change in motion|played out|a level only matters if/);
  const cos = read("client/src/components/CosmosPanel.tsx");
  assert.doesNotMatch(cos, /fontSize: (9|1[0-2])\b|font-size: (9|1[0-2])(\.\d)?px|fontSize="(9|1[0-2])/);
  assert.match(cos, /@media \(min-width: 1024px\) \{ \.cosmos-panel \{ --cm-small: 13px; \} \}/);
  assert.doesNotMatch(read("client/src/components/TakeFive.tsx"), /text-\[12\.5px\]/);
});

test("edge read: skew is shown and never counted, and no hand-set line calls it an extreme", () => {
  const b = read("server/edgeLabBrief.ts");
  assert.match(b, /key: "skew", label: "skew RR", bias: "not-counted"/);
  assert.match(b, /total: signals\.filter\(\(s\) => s\.bias !== "not-counted"\)\.length/);
  assert.doesNotMatch(b, /fear-priced|greed-priced|rr < -1\.5|skew25 > 5/);
});
