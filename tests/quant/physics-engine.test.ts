// The price physics engine (docs/PHYSICS_ENGINE_SPEC.md, SPX first): closed forms, the regime alarm, the
// adjustment rule, the fat-tail ranges, the replay gate, the terrain test, the record and the words. Every
// random series is seeded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normCdfPrecise, normInv, gaussian, GrowingSorted, quantileSorted } from "../../shared/engineMath";
import { normalRange, touchAbove, touchBelow, finishBeyond, reflectionTouch } from "../../shared/pathDensity";
import { countCusumSignals, regimeTrack, SQRT_ABS_Z_MEAN, SQRT_ABS_Z_SD, REGIME_RULES } from "../../shared/processControl";
import { conditionTest, conditionTestOls, conditionTestSteps } from "../../shared/conditionTest";
import { e0Sigma, historyDistribution, historyRange, historyTouch, logChanges } from "../../shared/tailBaseline";
import { rangeGate, runReplay, scoreVersion, simulatedBars, touchScore, pairedComparison, pairedComparisonSteps, PASS_RULE } from "../../shared/replayGate";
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

// ── review of 2026-12-07 (PR #343) ──────────────────────────────────────────────────────────────────────
import { historyPlan, inQuietWindow, lastWeeklyRefillMs, retryWaitMs } from "../../shared/engineSchedule";
import { terrainLine, horizonsWords, ALARM_FALSE_RATE_WORDS } from "../../shared/engineWords";
import { replaySteps } from "../../shared/replayGate";
import { ENGINE_MIN_BARS } from "../../shared/engineLive";
import { prevTradingDay } from "../../shared/exchangeCalendar";
import { readFileSync } from "node:fs";

/** Bars from daily log changes (high and low a fixed share around the open and close). */
function barsFrom(r: ArrayLike<number>, start = "2017-01-02"): EngineBar[] {
  const out: EngineBar[] = [];
  let p = 4000, d = Date.parse(`${start}T12:00:00Z`);
  for (let i = 0; i < r.length; i++) {
    const o = p; p = p * Math.exp(r[i]);
    do { d += 86400_000; } while ([0, 6].includes(new Date(d).getUTCDay()));
    out.push({ date: new Date(d).toISOString().slice(0, 10), open: o, high: Math.max(o, p) * 1.002, low: Math.min(o, p) * 0.998, close: p, volume: 1e8 });
  }
  return out;
}
const ET = (iso: string) => Date.parse(iso);
/** Twenty simulated years and their history test, built once for the tests that need them. */
let bigCache: { bars: EngineBar[]; rp: ReturnType<typeof runReplay> } | null = null;
const big = () => (bigCache ??= (() => { const bars = simulatedBars(5030, 7, { startDate: "2006-12-01" }); return { bars, rp: runReplay(bars, { symbol: "SPX", nowMs: 0 }) }; })());

test("must-fix 1: before the first history test nothing claims a result; the server's real state is said", () => {
  const bars = simulatedBars(1200, 4, { startDate: "2022-01-03" });
  for (const st of ["not_started", "running", "failed"] as const) {
    const v = buildEngineView({ bars, replay: null, levels: {}, record: {}, nowMs: 0, replayStatus: { state: st, reason: st === "failed" ? "out of memory" : null } });
    assert.equal(v.state, "warming");
    assert.equal(v.replayStatus.state, st);
    assert.doesNotMatch(v.regime!.line, /did not score better|use the last 60 closes instead/);
    assert.match(v.regime!.line, st === "failed" ? /History test failed \(out of memory\)/ : st === "running" ? /The history test is running, so no range uses this measure yet/ : /History test not run yet/);
    if (st === "running") assert.doesNotMatch(v.regime!.line, /not run yet/, "the regime line agrees with the block while the test runs");
    assert.match(v.reason!, st === "running" ? /is running/ : st === "failed" ? /failed: out of memory/ : /has not run yet/);
  }
});

test("must-fix 2: history asks wait and back off, a short full answer is complete, weekly re-ask on Saturday 10:00 AM Eastern, quiet 9:15 to 10:00 AM", () => {
  const mon0930 = ET("2026-12-07T09:30:00-05:00"), mon1100 = ET("2026-12-07T11:00:00-05:00"), sat0930 = ET("2026-12-12T09:30:00-05:00"), sat1001 = ET("2026-12-12T10:01:00-05:00");
  assert.equal(inQuietWindow(mon0930), true);
  assert.equal(inQuietWindow(ET("2026-12-07T09:14:00-05:00")), false);
  assert.equal(inQuietWindow(ET("2026-12-07T10:00:00-05:00")), false);
  assert.equal(inQuietWindow(sat0930), false, "not on a weekend");
  assert.deepEqual([0, 1, 2, 3, 4, 9].map((f) => retryWaitMs(f) / 60_000), [20, 40, 80, 160, 320, 320]);
  assert.equal(historyPlan(null, mon0930, "2026-12-04").action, "none", "quiet window, even with nothing stored");
  assert.equal(historyPlan(null, mon1100, "2026-12-04").action, "full");
  // Never filled and failing: the wait still applies and grows.
  const failing = { through: null, checkedMs: mon1100, fails: 3, fullMs: null };
  assert.equal(historyPlan(failing, mon1100 + 100 * 60_000, "2026-12-04").action, "none");
  assert.equal(historyPlan(failing, mon1100 + 161 * 60_000, "2026-12-04").action, "full");
  // A short full answer (any bars) counts: only a top-up follows, not another full ask.
  const filled = { through: "2026-12-04", checkedMs: mon1100, fails: 0, fullMs: mon1100 };
  assert.equal(historyPlan(filled, mon1100 + 30 * 60_000, "2026-12-04").action, "none");
  assert.equal(historyPlan(filled, ET("2026-12-07T16:30:00-05:00"), "2026-12-07").action, "top_up");
  assert.equal(historyPlan({ ...filled, through: "2026-12-11" }, sat0930, "2026-12-11").action, "none", "Saturday before 10:00");
  assert.equal(historyPlan({ ...filled, through: "2026-12-11" }, sat1001, "2026-12-11").action, "full", "the weekly re-ask");
  assert.equal(lastWeeklyRefillMs(ET("2026-12-14T12:00:00-05:00")), ET("2026-12-12T10:00:00-05:00"));
  const server = readFileSync(new URL("../../server/physicsEngine.ts", import.meta.url), "utf8");
  assert.match(server, /if \(inQuietWindow\(nowMs\)\) \{ lastSkip = /, "the tick runs no refresh and no history test in the quiet window");
  const hist = readFileSync(new URL("../../server/engineHistory.ts", import.meta.url), "utf8");
  assert.match(hist, /const plan = historyPlan\(/);
  assert.doesNotMatch(hist, /FULL_FILL_MIN_BARS|RETRY_MS =/);
});

test("should 1 and 2: placebo volume does not beat flat terrain at 1 day; the terrain is never said to be on in v1", () => {
  const s = runReplay(simulatedBars(2515, 101, { startDate: "2016-12-01" }), { symbol: "SPX", nowMs: 0 });
  for (const c of s.terrain.candidates.filter((x) => x.h === 1)) assert.equal(c.vsZero?.better ?? false, false, `eta ${c.eta}`);
  assert.equal(s.terrain.etaKept, 0);
  const passed = { ...s.terrain, passedNotApplied: true, why: null, slope: { ...s.terrain.slope!, state: "passed" as const } };
  assert.equal(passed.etaKept, 0);
  assert.doesNotMatch(terrainLine(passed), /terrain is on|exponent 0\.\d/i);
  assert.match(terrainLine(passed), /not have\. Ranges use flat terrain/);
});

test("should 3: the alarm's false-alarm figure is the measured full procedure, not the textbook range", () => {
  let days = 0, sig = 0;
  for (const seed of [31, 32]) {
    const g = gaussian(seed);
    const tr = regimeTrack(Float64Array.from({ length: 80_000 }, () => 0.01 * g()));
    days += tr.daysMonitored; sig += tr.events.length;
  }
  const rate = days / sig;
  assert.ok(rate > 370 && rate < 480, `full procedure: 1 in ${rate.toFixed(0)}`);
  assert.match(ALARM_FALSE_RATE_WORDS, /415 to 440/);
  const s = runReplay(simulatedBars(800, 2), { symbol: "SPX", nowMs: 0 });
  const v = buildEngineView({ bars: simulatedBars(800, 2), replay: s, levels: {}, record: {}, nowMs: 0 });
  assert.match(v.regime!.alarmLine, /415 to 440 days/);
  assert.doesNotMatch(v.regime!.alarmLine, /465 to 540/);
});

test("should 4: a provisional baseline is worded without 'will'", () => {
  const g = gaussian(14);
  const r = Float64Array.from({ length: 900 }, (_, i) => (i < 885 ? 0.006 : 0.03) * g());
  const bars = barsFrom(r, "2023-01-02");
  const s = runReplay(bars, { symbol: "SPX", nowMs: 0 });
  const v = buildEngineView({ bars, replay: s, levels: {}, record: {}, nowMs: 0 });
  assert.equal(v.regime!.state, "provisional", v.regime!.line);
  assert.match(v.regime!.line, /30 sessions after the change, the larger of the old and the new size is used/);
  assert.doesNotMatch(v.regime!.line, /\bwill\b/i);
});

test("should 5: short history: below the minimum the engine is unavailable; above it no NaN and no verdict on too few stretches", () => {
  const v420 = buildEngineView({ bars: simulatedBars(420, 5), replay: null, levels: {}, record: {}, nowMs: 0 });
  assert.equal(v420.state, "unavailable");
  assert.match(v420.reason!, new RegExp(`at least ${ENGINE_MIN_BARS}`));
  for (const n of [ENGINE_MIN_BARS, 600]) {
    const bars = simulatedBars(n, 5);
    const rp = runReplay(bars, { symbol: "SPX", nowMs: 0 });
    const v = buildEngineView({ bars, replay: rp, levels: { 1: [{ kind: "callWall", price: bars[n - 1].close * 1.01 }] }, record: {}, nowMs: 0 });
    const text = JSON.stringify(v);
    assert.doesNotMatch(text, /NaN/, `n=${n}`);
    for (const h of rp.horizons) if (h.engine.separate < 20) assert.equal(h.gate.verdictGiven, false);
  }
});

test("should 6: the regime line names the horizons that use the alarm's swing size", () => {
  assert.equal(horizonsWords([1]), "the 1-day range");
  assert.equal(horizonsWords([1, 5, 21]), "the 1-day, 1-week and 1-month ranges");
  const { bars, rp } = big();
  const some = rp.horizons.filter((h) => h.shown === "history_adaptive").map((h) => h.h);
  const v = buildEngineView({ bars, replay: rp, levels: {}, record: {}, nowMs: 0 });
  if (some.length > 0 && some.length < 4) assert.match(v.regime!.line, new RegExp(`${horizonsWords(some).replace(/^the/, "The")} uses? this measure`));
  assert.doesNotMatch(v.regime!.line, /The ranges use this measure\./);
});

test("should 7: the history test pauses often (no step holds the thread for long), on twenty years", () => {
  const it = replaySteps(big().bars, { symbol: "SPX", nowMs: 0 });
  let steps = 0, worst = 0, over25 = 0;
  for (;;) { const t0 = performance.now(); const s = it.next(); const dt = performance.now() - t0; worst = Math.max(worst, dt); if (dt > 25) over25++; steps++; if (s.done) break; }
  console.log(`# history test on 20 years: ${steps} steps, longest ${worst.toFixed(0)} ms, ${over25} over 25 ms`);
  assert.ok(steps > 1000, `${steps} steps`);
  // Wall time on a shared test machine includes other work; the bound here is loose, the measure is logged.
  assert.ok(worst < 100, `longest step ${worst.toFixed(0)} ms`);
  // The bootstrap (each paired comparison, and each half of the terrain test) pauses inside, with the same numbers.
  const a = Float64Array.from({ length: 5000 }, (_, i) => Math.sin(i) + 1), b = Float64Array.from({ length: 5000 }, (_, i) => Math.cos(i) + 1);
  let pauses = 0; const pc = pairedComparisonSteps(a, b, 5);
  for (;;) { const s = pc.next(); if (s.done) { assert.deepEqual(s.value, pairedComparison(a, b, 5)); break; } pauses++; }
  assert.ok(pauses >= 5, `${pauses} pauses in one comparison`);
  const x = Float64Array.from({ length: 4000 }, (_, i) => Math.sin(i / 7)), y = Float64Array.from(x, (v, i) => -0.3 * v + Math.cos(i));
  let cpauses = 0; const ctIt = conditionTestSteps(x, y, { wantSign: -1, seed: 3 });
  for (;;) { const s = ctIt.next(); if (s.done) { assert.deepEqual(s.value, conditionTest(x, y, { wantSign: -1, seed: 3 })); break; } cpauses++; }
  assert.ok(cpauses >= 3, `${cpauses} pauses in the terrain test`);
});

test("should 8: the engine block sits after the model view; its summary is a 24 px tap target; rows carry their count", () => {
  // HMDI-3 part 3: the engine is its own card (models/ModelsCards.tsx), after the model view card in the tab's order.
  const data = readFileSync(new URL("../../client/src/components/models/modelsData.tsx", import.meta.url), "utf8");
  const order = JSON.parse(data.match(/export const MODELS_CARDS = (\[[^\]]+\]) as const;/)![1]);
  assert.ok(order.indexOf("models-engine") > order.indexOf("models-view"), "after the model view");
  assert.match(readFileSync(new URL("../../client/src/components/models/ModelsCards.tsx", import.meta.url), "utf8"), /<EngineBlock horizon=\{horizon\} \/>/);
  const block = readFileSync(new URL("../../client/src/components/models/EngineBlock.tsx", import.meta.url), "utf8");
  assert.match(block, /<summary className="[^"]*min-h-\[24px\]/);
  assert.match(block, /text: h\.replay\.short/);
  const bars = simulatedBars(2515, 7, { startDate: "2017-01-02" });
  const v = buildEngineView({ bars, replay: runReplay(bars, { symbol: "SPX", nowMs: 0 }), levels: {}, record: {}, nowMs: 0 });
  for (const h of v.horizons) assert.match(h.replay.short, /(passing|not passing yet) on [\d,]+ days|no verdict \([\d,]+ separate stretches\)/);
});

test("should 9: while the session trades, 1-day odds are hidden and a level today's range reached is marked; no odds without today's range", () => {
  const bars = simulatedBars(2515, 7, { startDate: "2017-01-02" });
  const rp = runReplay(bars, { symbol: "SPX", nowMs: 0 });
  const c = bars[bars.length - 1].close;
  const lv = [{ kind: "callWall", price: c * 1.004 }, { kind: "putWall", price: c * 0.97 }];
  const levels = { 1: lv, 5: lv, 21: lv, 63: lv };
  const v = buildEngineView({ bars, replay: rp, levels, record: {}, nowMs: 0, session: { open: true, dayHigh: c * 1.006, dayLow: c * 0.995 } });
  const d1 = v.horizons.find((h) => h.h === 1)!;
  for (const l of d1.levels) { assert.equal(l.touch, null); assert.match(l.words, /hidden while the session trades/); }
  const w = v.horizons.find((h) => h.h === 5)!;
  const up = w.levels.find((l) => l.kind === "callWall")!;
  assert.equal(up.reachedToday, true);
  assert.equal(up.touch, null);
  assert.match(up.words, /already traded there today/);
  assert.equal(w.levels.find((l) => l.kind === "putWall")!.reachedToday, false);
  const blind = buildEngineView({ bars, replay: rp, levels, record: {}, nowMs: 0, session: { open: true, dayHigh: null, dayLow: null } });
  for (const h of blind.horizons) for (const l of h.levels) assert.equal(l.touch, null);
  const server = readFileSync(new URL("../../server/physicsEngine.ts", import.meta.url), "utf8");
  assert.match(server, /if \(nextOpen == null \|\| nowMs >= nextOpen \|\| isRegularSessionOpen\(nowMs\)\) return 0;/, "the record is saved only between the close and the next open");
});

test("should 10: finish-beyond odds have their own calibration and show only when it passes; odds carry their replayed tries", () => {
  const { bars, rp } = big();
  for (const h of rp.horizons) {
    assert.equal(h.touch.finishHistory.tries, h.touch.history.tries);
    assert.equal(h.touch.finishShown, h.touch.shown != null && (h.touch.shown === "history" ? h.touch.finishHistory.passes : h.touch.finishReflection.passes));
  }
  const c = bars[bars.length - 1].close;
  const lv = [{ kind: "callWall", price: c * 1.01 }];
  const v = buildEngineView({ bars, replay: rp, levels: { 1: lv, 5: lv, 21: lv, 63: lv }, record: {}, nowMs: 0 });
  for (const h of v.horizons) {
    const r = rp.horizons.find((x) => x.h === h.h)!;
    for (const l of h.levels) {
      if (!r.touch.finishShown) assert.equal(l.finish, null);
      if (l.touch != null) assert.match(l.words, /checked on [\d,]+ replayed tries/);
    }
  }
});

test("a horizon whose last close is in is over: no range and no odds until its bar is stored (after the close, early close, next morning)", () => {
  const { bars: raw, rp } = big();
  // The same bars, dated so the last stored close is `last` (trading days only); the replay does not read dates.
  const endOn = (last: string): EngineBar[] => {
    const out = raw.map((b) => ({ ...b }));
    let d = last;
    for (let i = out.length - 1; i >= 0; i--) { out[i].date = d; d = prevTradingDay(d); }
    return out;
  };
  const view = (last: string, nowIso: string, session: { open: boolean; dayHigh: number | null; dayLow: number | null } | null = null) => {
    const bars = endOn(last);
    const c = bars[bars.length - 1].close;
    const lv = [{ kind: "callWall", price: c * 1.01 }, { kind: "putWall", price: c * 0.99 }];
    return buildEngineView({ bars, replay: rp, levels: { 1: lv, 5: lv, 21: lv, 63: lv }, record: {}, nowMs: ET(nowIso), session });
  };
  const words = (v: ReturnType<typeof view>, h: number) => { const x = v.horizons.find((y) => y.h === h)!; return [x.rangeLine, x.touchLine, ...x.levels.map((l) => l.words)].join("\n"); };
  const ended = (v: ReturnType<typeof view>, h: number, line: RegExp) => {
    const x = v.horizons.find((y) => y.h === h)!;
    assert.equal(x.ended, true, `${h} over`);
    assert.equal(x.levels.length, 0, "no odds");
    assert.match(x.endedLine!, line);
    assert.equal(x.rangeLine, x.endedLine, "no range line");
    assert.doesNotMatch(words(v, h), /By the close of|to trade there at least once|in 100/);
    assert.ok(!engineRowsToSave(v).some((r) => r.h === h), "nothing saved for it");
  };
  const open = (v: ReturnType<typeof view>, h: number) => {
    const x = v.horizons.find((y) => y.h === h)!;
    assert.equal(x.ended, false, `${h} open`);
    assert.equal(x.endedLine, null);
    assert.match(x.rangeLine, /^By the close of /);
    assert.ok(x.levels.length > 0);
  };
  const TODAY = /^Today's close is in; the next 1-day range appears once the closing bar is stored\.$/;
  // Monday, December 7, 2026: bars to Friday, December 4. 3:59 PM Eastern is still before the close.
  open(view("2026-12-04", "2026-12-07T20:59:00Z", { open: true, dayHigh: null, dayLow: null }), 1);
  const after = view("2026-12-04", "2026-12-07T21:00:00Z");
  ended(after, 1, TODAY);
  for (const h of [5, 21, 63]) open(after, h);
  ended(view("2026-12-04", "2026-12-07T23:30:00Z"), 1, TODAY);
  // Early close: Friday, November 27, 2026 closes at 1:00 PM Eastern (bars to Wednesday, November 25; Thursday is a holiday).
  open(view("2026-11-25", "2026-11-27T17:59:00Z", { open: true, dayHigh: null, dayLow: null }), 1);
  ended(view("2026-11-25", "2026-11-27T18:00:00Z"), 1, TODAY);
  // Next morning, Tuesday, December 8, 2026 at 8:00 AM Eastern, Monday's bar still not stored: that close is named.
  const morning = view("2026-12-04", "2026-12-08T13:00:00Z");
  ended(morning, 1, /^The close of Dec 7, 2026 is in; the next 1-day range appears once the closing bar is stored\.$/);
  open(morning, 5);
  // Once Monday's bar is stored, the 1-day range is for Tuesday again.
  const stored = view("2026-12-07", "2026-12-08T13:00:00Z");
  open(stored, 1);
  assert.equal(stored.horizons.find((y) => y.h === 1)!.targetDate, "2026-12-08");
  const text = [...after.horizons.map((x) => x.endedLine ?? ""), ...morning.horizons.map((x) => x.endedLine ?? ""), ...after.limits].join("\n");
  assert.ok(!/\bwill\b|\b(buy|sell)\b/i.test(text));
  const block = readFileSync(new URL("../../client/src/components/models/EngineBlock.tsx", import.meta.url), "utf8");
  assert.match(block, /h\.ended \? \(/, "the row shows the line instead of the range");
  assert.match(block, /active\.ended \? \(/, "the open horizon shows the line instead of odds");
  assert.match(block, /const data = raw \? withEnded\(raw, /, "a read from before the close is marked over at the close, not at the next read");
  assert.match(block, /const line = endedLine\(h\.h, h\.targetDate, etDate\(nowMs\)\)/, "with the server's own words");
  const server = readFileSync(new URL("../../server/physicsEngine.ts", import.meta.url), "utf8");
  assert.match(server, /nowMs - viewCache\.at < VIEW_CACHE_MS && !crossed\(viewCache\)/, "the held answer is dropped at a horizon's close");
});

test("an older history mark table without fails is brought up to date, once, and reads after", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { ensureMarkColumns } = await import("../../server/engineMarkColumns");
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE engine_history_mark (symbol TEXT PRIMARY KEY, through TEXT, checked_ms INTEGER, note TEXT)");
  db.prepare("INSERT INTO engine_history_mark (symbol, through, checked_ms, note) VALUES (?,?,?,?)").run("$SPX", "2026-12-04", 1, "old");
  assert.deepEqual(ensureMarkColumns(db as any), ["full_ms", "years", "fails"]);
  assert.deepEqual(ensureMarkColumns(db as any), [], "only when missing");
  const m = db.prepare("SELECT through, checked_ms, full_ms, years, fails, note FROM engine_history_mark WHERE symbol = ?").get("$SPX") as any;
  assert.equal(m.fails, 0);
  assert.equal(m.through, "2026-12-04");
  const hist = readFileSync(new URL("../../server/engineHistory.ts", import.meta.url), "utf8");
  assert.ok(hist.indexOf("ensureMarkColumns(sqlite)") > hist.indexOf("CREATE TABLE IF NOT EXISTS engine_history_mark") && hist.indexOf("ensureMarkColumns(sqlite)") < hist.indexOf("ready = true"));
});
