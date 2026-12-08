// The price physics engine (docs/PHYSICS_ENGINE_SPEC.md, SPX first): closed forms, the regime alarm, the
// adjustment rule, the fat-tail ranges, the replay gate, the terrain test, the record and the words. Every
// random series is seeded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normCdfPrecise, normInv, gaussian, GrowingSorted, quantileSorted } from "../../shared/engineMath";
import { normalRange, touchAbove, touchBelow, finishBeyond, reflectionTouch } from "../../shared/pathDensity";
import { countCusumSignals, regimeTrack, SQRT_ABS_Z_MEAN, SQRT_ABS_Z_SD, REGIME_RULES } from "../../shared/processControl";
import { conditionTest, conditionTestOls } from "../../shared/conditionTest";
import { e0Sigma, historyDistribution, historyRange, historyTouch, logChanges } from "../../shared/tailBaseline";
import { rangeGate, runReplay, scoreVersion, simulatedBars, touchScore, pairedComparison, PASS_RULE } from "../../shared/replayGate";
import { speedAt, speedRaw, terrainAt, terrainTarget } from "../../shared/volumeTerrain";
import { buildEngineView, sessionsAfter } from "../../shared/engineLive";
import { engineRowsToSave, gradeEngineRow, ENGINE_RECORD_MIN } from "../../shared/engineRecord";
import { recordLine, oddsWords } from "../../shared/engineWords";
import { cleanBars } from "../../shared/engineBars";
import type { EngineBar } from "../../shared/engineTypes";

// ── closed forms ────────────────────────────────────────────────────────────────────────────────────────
test("bell-curve cumulative and its inverse: textbook values", () => {
  // Abramowitz and Stegun table 26.1.
  assert.ok(Math.abs(normCdfPrecise(1) - 0.8413447460685429) < 1e-12);
  assert.ok(Math.abs(normCdfPrecise(-1.96) - 0.024997895148220435) < 1e-12);
  assert.ok(Math.abs(normInv(0.9) - 1.2815515655446004) < 1e-9);
  assert.ok(Math.abs(normInv(0.25) + 0.6744897501960817) < 1e-9);
  for (const p of [0.001, 0.02, 0.1, 0.5, 0.77, 0.99]) assert.ok(Math.abs(normCdfPrecise(normInv(p)) - p) < 1e-12);
});

test("bell-curve range marks to 1e-9 (spec phase 2)", () => {
  const r = normalRange(100, 0.01, 4);
  assert.ok(Math.abs(r.q90 - 100 * Math.exp(1.2815515655446004 * 0.02)) < 1e-9);
  assert.ok(Math.abs(r.q25 - 100 * Math.exp(-0.6744897501960817 * 0.02)) < 1e-9);
  assert.equal(r.q50, 100);
});

test("touch is twice finish with no push; the lower-level formula is the upper one with -a; the worked example", () => {
  for (const [d, s, t] of [[0.02, 0.01, 5], [0.0953, 0.03, 30], [0.2, 0.015, 63]]) {
    assert.ok(Math.abs(touchAbove(d, 0, s, t) - 2 * finishBeyond(d, s, t)) < 1e-12);
    assert.ok(Math.abs(reflectionTouch(-d, s, t) - 2 * finishBeyond(d, s, t)) < 1e-12);
  }
  for (const a of [-0.002, 0.001, 0.003]) assert.equal(touchBelow(0.05, a, 0.02, 21), touchAbove(0.05, -a, 0.02, 21));
  assert.ok(touchAbove(0.05, 0.002, 0.02, 21) > touchAbove(0.05, 0, 0.02, 21), "a push towards the level raises the odds");
  // Spec 3.6 worked example: sigma 0.03, a level 10% above (d = 0.0953), 30 days: about 28 to finish, 56 to touch.
  assert.ok(Math.abs(finishBeyond(0.0953, 0.03, 30) - 0.28) < 0.01);
  assert.ok(Math.abs(touchAbove(0.0953, 0, 0.03, 30) - 0.56) < 0.01);
});

test("touch is about 2 x finish on a simulated random walk (reviewer's test)", () => {
  const g = gaussian(42);
  const paths = 20000, steps = 2000, d = 1; // level one total swing above; finish odds N(-1) = 0.1587
  let touched = 0, finished = 0;
  const sd = 1 / Math.sqrt(steps);
  for (let p = 0; p < paths; p++) {
    let x = 0, hit = false;
    for (let k = 0; k < steps; k++) { x += sd * g(); if (x >= d) hit = true; }
    if (hit) touched++;
    if (x >= d) finished++;
  }
  const ratio = touched / finished;
  // Watching 2,000 points instead of every instant misses a few touches (about 0.58 sqrt(dt) of overshoot), so slightly under 2.
  assert.ok(ratio > 1.85 && ratio < 2.1, `touch / finish = ${ratio.toFixed(3)}`);
  assert.ok(Math.abs(finished / paths - 0.1587) < 0.01);
});

// ── regime alarm ────────────────────────────────────────────────────────────────────────────────────────
test("size CUSUM false-alarm rate on simulated bell-curve days: within 1 in 470 to 540 (spec phase 1)", () => {
  const N = 2_000_000, g = gaussian(1);
  const y = new Float64Array(N);
  for (let i = 0; i < N; i++) y[i] = (Math.sqrt(Math.abs(g())) - SQRT_ABS_Z_MEAN) / SQRT_ABS_Z_SD;
  const arl = N / countCusumSignals(y);
  assert.ok(arl >= 470 && arl <= 540, `days per false alarm ${arl.toFixed(1)}`);
  assert.equal(REGIME_RULES.k, 0.5);
  assert.equal(REGIME_RULES.decision, 5);
});

test("swing size doubled on day 300: the alarm signals within 15 days and dates the change within 10 days", () => {
  const g = gaussian(5);
  const r = Float64Array.from({ length: 600 }, (_, i) => (i < 300 ? 0.01 : 0.02) * g());
  const tr = regimeTrack(r);
  const ev = tr.events.find((e) => e.signalIdx >= 290);
  assert.ok(ev, "a signal after the change");
  assert.equal(ev!.direction, "grew");
  assert.ok(ev!.signalIdx - 300 <= 15, `signal on day ${ev!.signalIdx}`);
  assert.ok(Math.abs(ev!.changeIdx - 300) <= 10, `change dated day ${ev!.changeIdx}`);
  // Provisional until 30 changes: never narrower than the old size.
  for (let t = ev!.signalIdx; t < ev!.changeIdx + 29 && t < 600; t++) if (tr.provisional[t]) assert.ok(tr.sigma[t] >= ev!.sigmaBefore - 1e-12);
});

test("an outlier day is a note and never restarts the baseline (review item 11)", () => {
  const g = gaussian(8);
  const r = Float64Array.from({ length: 400 }, () => 0.01 * g());
  // Two outlier days (about 3.4 typical days each) seven days apart: the first draft's rule would have restarted here.
  r[200] = 0.034; r[207] = -0.034;
  const tr = regimeTrack(r);
  assert.equal(tr.outlier[200], 1);
  assert.equal(tr.outlier[207], 1);
  assert.ok(!tr.events.some((e) => e.signalIdx >= 200 && e.signalIdx <= 215), "no restart from the outlier days alone");
  // On the square-root scale one day beyond about 7.5 typical days crosses the line by itself: that is the size
  // chart's own arithmetic ((0.82 + 0.35 x 5.5)^2), not the removed rule.
  const r2 = Float64Array.from(r); r2[300] = 0.09;
  assert.ok(regimeTrack(r2).events.some((e) => e.signalIdx === 300));
});

// ── the adjustment rule ─────────────────────────────────────────────────────────────────────────────────
function ar1(n: number, rho: number, g: () => number): Float64Array {
  const x = new Float64Array(n);
  x[0] = g() / Math.sqrt(1 - rho * rho);
  for (let i = 1; i < n; i++) x[i] = rho * x[i - 1] + g();
  return x;
}

test("persistent unrelated noise (two AR(1) 0.95 series) does not pass the corrected rule; the ordinary t does far more often", () => {
  let passed = 0, passedOls = 0;
  const runs = 400;
  for (let k = 0; k < runs; k++) {
    const g = gaussian(1000 + k);
    const x = ar1(600, 0.95, g), y = ar1(600, 0.95, g);
    if (conditionTest(x, y, { seed: k, reps: 300 }).state === "passed") passed++;
    if (conditionTestOls(x, y)) passedOls++;
  }
  assert.ok(passed / runs <= 0.02, `corrected: ${passed} of ${runs} passed`);
  assert.ok(passedOls >= 4 * Math.max(passed, 1) && passedOls / runs >= 0.05, `ordinary: ${passedOls} of ${runs}; corrected ${passed}`);
});

test("a planted effect passes in both halves; one in a single half fails; too few blocks is refused", () => {
  const g = gaussian(77);
  const n = 800;
  const x = Float64Array.from({ length: n }, () => g());
  const y = Float64Array.from(x, (v) => -0.5 * v + g());
  const r = conditionTest(x, y, { wantSign: -1, reps: 500 });
  assert.equal(r.state, "passed", r.why ?? "");
  const y2 = Float64Array.from(x, (v, i) => (i < n / 2 ? -0.5 * v : 0) + g());
  assert.equal(conditionTest(x, y2, { wantSign: -1, reps: 500 }).state, "failed");
  assert.equal(conditionTest(x.subarray(0, 50), y.subarray(0, 50)).state, "too few");
  assert.equal(conditionTest(x, Float64Array.from(x, (v) => 0.5 * v + g()), { wantSign: -1, reps: 500 }).state, "failed", "wrong sign");
});

// ── fat-tail ranges (filtered historical simulation) ────────────────────────────────────────────────────
test("on a seeded series with constant swing size the history range is the bell-curve range within sampling error", () => {
  const bars = simulatedBars(4000, 3, { cluster: false, sigma: 0.01 });
  const sig = e0Sigma(bars);
  const d = historyDistribution(bars, sig, 5);
  const m = d.e.mean();
  // 59-change estimates wobble, so outcomes divided by them are a little wider than a bell curve (a t-curve): 5% allowed.
  assert.ok(Math.abs((d.e.quantile(0.9) - m) / 1.2816 - 1) < 0.08);
  assert.ok(Math.abs((d.e.quantile(0.1) - m) / -1.2816 - 1) < 0.08);
  const last = bars.length - 1;
  const hr = historyRange(d, 100, 0.01), nr = normalRange(100, 0.01, 5);
  assert.ok(Math.abs(Math.log(hr.q90 / 100) / Math.log(nr.q90 / 100) - 1) < 0.08);
  // Touch shares are counts: the share reaching k swing units up is near the mirror-path value.
  const t = historyTouch(d, 1 * sig[last] * Math.sqrt(5), sig[last]);
  assert.ok(Math.abs(t.touch - reflectionTouch(1, 1, 1)) < 0.06, `touch share ${t.touch}`);
});

test("growing sorted sample: quantiles and shares match a sort", () => {
  const g = gaussian(4), s = new GrowingSorted(4);
  const all: number[] = [];
  for (let i = 0; i < 500; i++) { const v = g(); s.add(v); all.push(v); }
  const sorted = Float64Array.from(all).sort();
  for (const q of [0.1, 0.25, 0.5, 0.9]) assert.equal(s.quantile(q), quantileSorted(sorted, q));
  assert.equal(s.shareAtLeast(0), all.filter((v) => v >= 0).length / 500);
});

// ── scoring and the gate ────────────────────────────────────────────────────────────────────────────────
test("interval score by hand; a correctly sized band passes the coverage gate and one 20% too narrow fails", () => {
  const one = scoreVersion(Int32Array.from([0]), Float64Array.from([0.15]), { lo80: Float64Array.from([-0.1]), hi80: Float64Array.from([0.1]), lo50: Float64Array.from([-0.05]), hi50: Float64Array.from([0.05]) }, 1, ["2026-12-07"]);
  assert.ok(Math.abs(one.summary.is80 - (0.2 + 10 * 0.05)) < 1e-12);
  assert.ok(Math.abs(one.summary.is50 - (0.1 + 4 * 0.1)) < 1e-12);
  const g = gaussian(11), n = 3000;
  const y = Float64Array.from({ length: n }, () => 0.01 * g());
  const band = (scale: number) => ({
    lo80: new Float64Array(n).fill(-1.2816 * 0.01 * scale), hi80: new Float64Array(n).fill(1.2816 * 0.01 * scale),
    lo50: new Float64Array(n).fill(-0.6745 * 0.01 * scale), hi50: new Float64Array(n).fill(0.6745 * 0.01 * scale),
  });
  const days = Int32Array.from({ length: n }, (_, i) => i), dates = Array.from({ length: n }, (_, i) => `d${i}`);
  const right = rangeGate(scoreVersion(days, y, band(1), 1, dates).summary);
  const narrow = rangeGate(scoreVersion(days, y, band(0.8), 1, dates).summary);
  assert.deepEqual(right, { coverage: true, tails: true });
  assert.equal(narrow.coverage, false);
  assert.equal(narrow.tails, false);
  // A wider band is not "better" by the paired rule just for being wide.
  const a = scoreVersion(days, y, band(1.5), 1, dates).is80, b = scoreVersion(days, y, band(1), 1, dates).is80;
  assert.equal(pairedComparison(a, b, 1).better, false);
  assert.equal(pairedComparison(b, a, 1).better, true);
});

test("touch calibration: buckets of 40 or more tries judged within two standard errors; fewer are not judged", () => {
  const stated: number[] = [], hit: number[] = [];
  const r = gaussian(22);
  // P(|Z| < z at (1 + p) / 2) = p: each try is touched with exactly its stated chance.
  for (let i = 0; i < 2000; i++) { const p = [0.05, 0.2, 0.4, 0.6][i % 4]; stated.push(p); hit.push(Math.abs(r()) < normInv(0.5 + p / 2) ? 1 : 0); }
  const ok = touchScore("history", stated, hit);
  assert.equal(ok.passes, true, ok.why ?? "");
  const off = touchScore("reflection", stated.map((p) => Math.min(0.99, p * 1.6)), hit);
  assert.equal(off.passes, false);
  assert.equal(touchScore("history", stated.slice(0, 30), hit.slice(0, 30)).passes, false, "under 40 tries in every bucket");
});

// ── terrain ─────────────────────────────────────────────────────────────────────────────────────────────
test("terrain: eta 0 gives m = 1; the average of m at the last 59 closes is 1; a day with no change does not break the test", () => {
  const bars = simulatedBars(400, 9).map((b) => ({ low: b.low, high: b.high, close: b.close, volume: b.volume ?? 0 }));
  const p = terrainAt(bars, 300)!;
  assert.ok(p && Number.isFinite(p.lnRel));
  assert.equal(speedAt(p, 0), 1);
  assert.equal(speedRaw(0.3, 0), 1);
  // m at each of the last 59 closes over their own average is 1 on average.
  const raw = Array.from(p.recentRel, (v) => speedRaw(v, 0.5));
  const avg = raw.reduce((s, v) => s + v, 0) / raw.length;
  assert.ok(Math.abs(raw.map((v) => v / avg).reduce((s, v) => s + v, 0) / raw.length - 1) < 1e-12);
  assert.ok(speedRaw(0.01, 0.5) <= 2 && speedRaw(100, 0.5) >= 0.5, "clipped to 1/2 .. 2");
  assert.ok(Number.isFinite(terrainTarget(0, 0.01)));
});

// ── the whole replay ────────────────────────────────────────────────────────────────────────────────────
test("replay on ten simulated years: every horizon scored, terrain stays 0 when volume has no effect, run time reported", () => {
  const bars = simulatedBars(2515, 7, { startDate: "2016-12-01" });
  const t0 = performance.now();
  const s = runReplay(bars, { symbol: "SPX", nowMs: 0 });
  const ms = performance.now() - t0;
  console.log(`# replay of ${bars.length} simulated bars: ${ms.toFixed(0)} ms`);
  assert.deepEqual(s.horizons.map((h) => h.h), [1, 5, 21, 63]);
  for (const h of s.horizons) {
    assert.ok(h.engine.days > 1500 && h.engine.separate === Math.floor(h.engine.days / h.h));
    assert.equal(h.engine.days, h.baseline.days, "versions are scored on the same days");
    assert.ok(h.engine.in80 > 0.7 && h.engine.in80 < 0.9);
  }
  const q = s.horizons.find((h) => h.h === 63)!;
  assert.equal(q.gate.verdictGiven, false);
  assert.equal(q.gate.passes, false);
  assert.equal(q.touch.shown, null, "no touch odds at 3 months");
  assert.equal(s.terrain.tested, true);
  assert.equal(s.terrain.etaKept, 0, "volume unrelated to price must not switch the terrain on");
  assert.ok(s.regime.daysMonitored > 1500 && s.regime.signals > 0);
  assert.ok(PASS_RULE.length >= 5);
});

// ── live view, record and words ─────────────────────────────────────────────────────────────────────────
test("live view: ranges from the settled close, odds only from a passing method, full dates, counts beside rates, no advice", () => {
  const bars = simulatedBars(2515, 7, { startDate: "2017-01-02" });
  const replay = runReplay(bars, { symbol: "SPX", nowMs: 0 });
  const c = bars[bars.length - 1].close;
  const lv = [{ kind: "callWall", price: c * 1.012 }, { kind: "putWall", price: c * 0.985 }, { kind: "t1Up", price: c * 1.03 }];
  const v = buildEngineView({ bars, replay, levels: { 1: lv, 5: lv, 21: lv, 63: lv }, record: {}, nowMs: 0 });
  assert.equal(v.state, "ok");
  assert.equal(v.anchorClose, c);
  for (const h of v.horizons) {
    assert.ok(h.engine.q10 < h.engine.q25 && h.engine.q25 < h.engine.q75 && h.engine.q75 < h.engine.q90);
    assert.equal(h.targetDate, sessionsAfter(v.anchorDate!, h.h));
    assert.ok(!h.levels.some((l) => l.kind === "t1Up"), "stretch levels are not levels of their own");
    for (const l of h.levels) if (h.touchShown == null) assert.equal(l.touch, null);
    if (h.h === 63) assert.equal(h.touchShown, null);
  }
  const text = [v.regime!.line, v.regime!.alarmLine, v.terrainLine!, ...v.horizons.flatMap((h) => [h.rangeLine, h.replay.line, h.touchLine, h.record.line, ...h.levels.map((l) => l.words)]), ...v.limits].join("\n");
  assert.ok(!/\bwill\b/i.test(text), "no 'will'");
  assert.ok(!/\b(buy|sell|take)\b/i.test(text), "no buy, sell or take");
  assert.ok(!/\b\d{1,2}\/\d{1,2}\b/.test(text), "no month/day dates");
  assert.match(text, /[A-Z][a-z]{2} \d{1,2}, 20\d\d/);
  // Every percentage of days held comes with its count of days.
  for (const m of text.matchAll(/held (\d+)% of ([\d,]+) days/g)) assert.ok(Number(m[2].replace(/,/g, "")) > 0);
  assert.equal(oddsWords(0.03), "under 1 in 20");
  assert.equal(oddsWords(0.42), "about 42 in 100");
});

test("record: a row is graded only when its target close is stored; no rate under 30 graded", () => {
  const bars: EngineBar[] = [
    { date: "2026-12-07", open: 100, high: 101, low: 99, close: 100 },
    { date: "2026-12-08", open: 100, high: 104, low: 99.5, close: 103 },
    { date: "2026-12-09", open: 103, high: 103.5, low: 96, close: 97 },
  ];
  const row = { anchorDate: "2026-12-07", h: 2, targetDate: "2026-12-09", anchorClose: 100, q10: 96, q25: 98, q75: 102, q90: 104, b10: 97, b90: 103, upLevel: 103.8, upOdds: 0.3, dnLevel: 95, dnOdds: 0.2, method: "history" };
  assert.equal(gradeEngineRow({ ...row, targetDate: "2026-12-10" }, bars), null);
  const gr = gradeEngineRow(row, bars)!;
  assert.equal(gr.close, 97);
  assert.equal(gr.in80, true); assert.equal(gr.in50, false); assert.equal(gr.baseIn80, true);
  assert.equal(gr.upTouched, true); assert.equal(gr.dnTouched, false);
  assert.ok(Math.abs(gr.is80 - Math.log(104 / 96)) < 1e-12);
  assert.match(recordLine(29, 25, 5), /29 graded so far; a rate is shown from 30/);
  assert.match(recordLine(30, 24, 5), /held 24 of 30 graded \(6 separate/);
  assert.equal(ENGINE_RECORD_MIN, 30);
  assert.deepEqual(engineRowsToSave({ state: "warming" } as any), []);
});

test("bars: a bar whose high and low do not hold its open and close is dropped; one bar per date; nothing unsettled", () => {
  const t = (d: string) => Date.parse(`${d}T05:00:00Z`);
  const out = cleanBars([
    { datetime: t("2026-12-03"), open: 10, high: 11, low: 9, close: 10.5, volume: 0 },
    { datetime: t("2026-12-04"), open: 10, high: 10.2, low: 9, close: 10.6 },
    { datetime: t("2026-12-07"), open: 10, high: 11, low: 9, close: 10 },
    { datetime: t("2026-12-08"), open: 10, high: 11, low: 9, close: 10 },
  ], "2026-12-07");
  assert.deepEqual(out.map((b) => b.date), ["2026-12-03", "2026-12-07"]);
  assert.equal(out[0].volume, null);
  assert.equal(logChanges(out).length, 2);
});
