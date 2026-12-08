// shared/replayGate.ts
//
// The history replay that decides whether the price physics engine has earned a place beside the
// option-priced ranges (spec section 4, "The replay gate", as revised after review; must-fix 1). It walks
// forward through every stored daily bar; each day it forecasts with only the bars up to that close, and is
// graded on what followed. Nothing here is tuned on the history it is graded on: every number below is
// fixed before the run, and a change of any of them is a new rules version (ENGINE_RULES_VERSION).
//
// Versions replayed at each horizon (1, 5, 21 and 63 sessions):
//   engine     filtered historical simulation (shared/tailBaseline.ts) scaled by the E0 swing size (root mean
//              square of the last 59 changes), centred: zero drift in log price.
//   adaptive   the same, scaled by the regime alarm's swing size (shared/processControl.ts). It replaces
//              "engine" at a horizon only if it beats it by the paired rule below (spec 4: "Adaptive
//              baseline ... removed when its interval score is not lower in both halves").
//   withDrift  the engine with history's own drift left in. Reported, never shown (a push needs the
//              adjustment rule of spec 3.7, which v1 does not run).
//   baseline   the plain bell-curve range from a fixed window of the last 60 closes (59 changes), zero drift.
//              Option-implied ranges cannot be replayed (no stored option history), so this is the bar.
//
// THE PASS RULE (stated here before any run, and printed with the result):
//   1. Coverage: in EACH half of the replay, the 80% range held the close within two standard errors of
//      8 in 10, and the middle half within two standard errors of 5 in 10, standard errors counted on
//      separate stretches (days / horizon).
//   2. Tails: over the whole replay the close fell below the 10% mark and above the 90% mark each within
//      two standard errors of 1 in 10.
//   3. Better than the baseline: the 80% range's interval score is lower than the baseline's by at least two
//      standard errors (the larger of Newey-West and a moving-block bootstrap) and lower in both halves.
//   4. At 3 months (63 sessions) no verdict is given: about ten years hold only about 40 separate stretches
//      (the spec's 90-day rule).
//   Touch odds have their own test, method by method: every bucket of stated odds with 40 or more tries
//   is within two standard errors of what happened, and at least two buckets have 40 or more tries. A
//   method that passes may be shown; when both pass, the one with the lower Brier score. At 3 months no
//   touch odds are shown. (The spec puts the touch test inside the range gate; here a failing touch test
//   hides the touch odds and does not hide a passing range.)
//
// Pure, no I/O, no clock: the run time and the date are arguments.

import { GrowingSorted, blockBootstrapSeOfMeanSteps, drain, gaussian, neweyWestLag, neweyWestSeOfMean, normInv, rng, BOOTSTRAP_VALUES_PER_STEP } from "./engineMath";
import { logChanges, e0Sigma, outcomeAt } from "./tailBaseline";
import { regimeTrackSteps } from "./processControl";
import { reflectionTouch, finishBeyond } from "./pathDensity";
import { conditionTestSteps } from "./conditionTest";
import { TERRAIN_RULES, terrainAt, terrainTarget, speedAt } from "./volumeTerrain";
import {
  ENGINE_HORIZONS, ENGINE_RULES_VERSION,
  type EngineBar, type EngineHorizonDays, type HorizonReplay, type PairedComparison, type RangeScore,
  type RegimeReplay, type ReplaySummary, type TerrainReplay, type TouchBucket, type TouchMethod, type TouchScore,
} from "./engineTypes";

/** Hand-set, stated, fixed before any run. */
export const REPLAY_RULES = {
  /** Past outcomes needed before the first forecast at a horizon. */
  minPast: 250,
  /** Touch-test level distances, in units of the E0 swing size x sqrt(h). */
  touchK: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5] as readonly number[],
  /** Buckets of stated odds (spec 4). */
  touchBuckets: [[0, 0.1], [0.1, 0.25], [0.25, 0.5], [0.5, 0.75], [0.75, 1.000001]] as ReadonlyArray<readonly [number, number]>,
  minBucketTries: 40,
  minJudgedBuckets: 2,
  /** No verdict and no touch odds at this horizon or longer. */
  noVerdictFrom: 63,
  /** No verdict under this many separate stretches over the whole replay (the spec's table: 20 tries per horizon). */
  minSeparate: 20,
  /** ...nor under this many in either half (the coverage test is run half by half). */
  minSeparatePerHalf: 10,
  /** Forecast days between pauses, so no single step holds the server for long. */
  yieldEvery: 50,
  bootstrapReps: 2000,
  seed: 20261207,
} as const;

export const PASS_RULE: string[] = [
  "Each day of history is forecast with only the bars up to that close, then graded on what followed.",
  "Coverage: in each half of the history the 80% range held the close within two standard errors of 8 in 10, and the middle half within two standard errors of 5 in 10, counted on separate stretches (days divided by the horizon).",
  "Tails: below the 10% mark and above the 90% mark each within two standard errors of 1 in 10.",
  "Better than the baseline (a bell-curve range from the last 60 closes): a lower interval score by at least two standard errors (Newey-West or block bootstrap, whichever is larger), and lower in both halves.",
  "No verdict under 20 separate stretches over the whole history, or under 10 in either half; and none at 3 months: about ten years hold only about 40 separate 3-month stretches.",
  "Touch odds are shown only from a method whose buckets of stated odds, each with 40 or more tries, all sit within two standard errors of what happened (at least two such buckets); none at 3 months.",
];

const Z = { q10: normInv(0.1), q25: normInv(0.25), q75: normInv(0.75), q90: normInv(0.9) };

export interface Bands { lo80: Float64Array; hi80: Float64Array; lo50: Float64Array; hi50: Float64Array }
const newBands = (n: number): Bands => ({ lo80: new Float64Array(n), hi80: new Float64Array(n), lo50: new Float64Array(n), hi50: new Float64Array(n) });

export interface Scored { is80: Float64Array; summary: RangeScore }

/** Pass rule items 1 and 2 on one version's record: coverage in each half, and each tail. */
export function rangeGate(sm: RangeScore): { coverage: boolean; tails: boolean } {
  const coverage = sm.halves.length === 2 && sm.halves.every((x) => within(x.in80, 0.8, x.separate) && within(x.in50, 0.5, x.separate));
  const tails = within(sm.below10, 0.1, sm.separate) && within(sm.above90, 0.1, sm.separate);
  return { coverage, tails };
}

function within(p: number, target: number, n: number): boolean {
  if (!(n > 0)) return false;
  return Math.abs(p - target) <= 2 * Math.sqrt((target * (1 - target)) / n);
}

/** Grade one version's bands (log offsets from each day's close) against the log outcomes `y`. */
export function scoreVersion(days: Int32Array, y: Float64Array, b: Bands, h: number, dates: readonly string[]): Scored {
  const n = days.length;
  const is80 = new Float64Array(n);
  let in80 = 0, in50 = 0, below = 0, above = 0, s80 = 0, s50 = 0;
  const half = Math.floor(n / 2);
  const hc = [{ d: 0, in80: 0, in50: 0 }, { d: 0, in80: 0, in50: 0 }];
  for (let i = 0; i < n; i++) {
    const v = y[i];
    const a80 = v >= b.lo80[i] && v <= b.hi80[i];
    const a50 = v >= b.lo50[i] && v <= b.hi50[i];
    if (a80) in80++;
    if (a50) in50++;
    if (v < b.lo80[i]) below++;
    if (v > b.hi80[i]) above++;
    const sc80 = b.hi80[i] - b.lo80[i] + (2 / 0.2) * (Math.max(0, b.lo80[i] - v) + Math.max(0, v - b.hi80[i]));
    const sc50 = b.hi50[i] - b.lo50[i] + (2 / 0.5) * (Math.max(0, b.lo50[i] - v) + Math.max(0, v - b.hi50[i]));
    is80[i] = sc80; s80 += sc80; s50 += sc50;
    const k = i < half ? 0 : 1;
    hc[k].d++; if (a80) hc[k].in80++; if (a50) hc[k].in50++;
  }
  const halves = hc.map((x, k) => ({
    firstDate: n ? dates[days[k === 0 ? 0 : half]] ?? "" : "",
    lastDate: n ? dates[days[k === 0 ? Math.max(0, half - 1) : n - 1]] ?? "" : "",
    days: x.d, separate: Math.floor(x.d / h), in80: x.d ? x.in80 / x.d : NaN, in50: x.d ? x.in50 / x.d : NaN,
  }));
  return {
    is80,
    summary: {
      days: n, separate: Math.floor(n / h),
      in80: n ? in80 / n : NaN, in50: n ? in50 / n : NaN, below10: n ? below / n : NaN, above90: n ? above / n : NaN,
      is80: n ? s80 / n : NaN, is50: n ? s50 / n : NaN, halves,
    },
  };
}

/** Paired comparison of per-day interval scores, A minus B (spec 4, "How two versions are compared"). */
export function pairedComparison(a: ArrayLike<number>, b: ArrayLike<number>, h: number, seed: number = REPLAY_RULES.seed, reps: number = REPLAY_RULES.bootstrapReps): PairedComparison {
  return drain(pairedComparisonSteps(a, b, h, seed, reps, Infinity));
}

/** The same comparison, pausing inside its bootstrap (the heaviest work of the replay). Same numbers. */
export function* pairedComparisonSteps(a: ArrayLike<number>, b: ArrayLike<number>, h: number, seed: number = REPLAY_RULES.seed, reps: number = REPLAY_RULES.bootstrapReps, valuesPerStep: number = BOOTSTRAP_VALUES_PER_STEP): Generator<void, PairedComparison> {
  const n = Math.min(a.length, b.length);
  const d = new Float64Array(n);
  for (let i = 0; i < n; i++) d[i] = a[i] - b[i];
  let s = 0; for (let i = 0; i < n; i++) s += d[i];
  const meanDiff = n ? s / n : NaN;
  // Overlapping h-day outcomes lean on each other for h - 1 days: both corrections reach at least 2h.
  const seNeweyWest = neweyWestSeOfMean(d, Math.max(neweyWestLag(n), 2 * h));
  yield;
  const seBootstrap = yield* blockBootstrapSeOfMeanSteps(d, Math.max(4, 2 * h), reps, seed, valuesPerStep);
  const se = Math.max(seNeweyWest, seBootstrap);
  const half = Math.floor(n / 2);
  let a1 = 0, a2 = 0;
  for (let i = 0; i < n; i++) { if (i < half) a1 += d[i]; else a2 += d[i]; }
  const halves: [number, number] = [half ? a1 / half : NaN, n - half ? a2 / (n - half) : NaN];
  const t = meanDiff / se;
  const better = n > 0 && meanDiff < 0 && -meanDiff >= 2 * se && halves[0] < 0 && halves[1] < 0;
  return { days: n, meanDiff, se, seNeweyWest, seBootstrap, t, halves, better };
}

/** Touch calibration by bucket of stated odds (spec 4). */
export function touchScore(method: TouchMethod, stated: ArrayLike<number>, touched: ArrayLike<number>): TouchScore {
  const R = REPLAY_RULES;
  const buckets: TouchBucket[] = R.touchBuckets.map(([lo, hi]) => ({ lo, hi: Math.min(1, hi), tries: 0, meanStated: 0, touched: 0, withinTwoSe: null }));
  let brier = 0, n = 0;
  for (let i = 0; i < stated.length; i++) {
    const p = stated[i];
    if (!Number.isFinite(p)) continue;
    n++;
    brier += (p - touched[i]) ** 2;
    const k = R.touchBuckets.findIndex(([lo, hi]) => p >= lo && p < hi);
    if (k < 0) continue;
    buckets[k].tries++; buckets[k].meanStated += p; buckets[k].touched += touched[i];
  }
  let judged = 0, off = 0;
  for (const b of buckets) {
    if (b.tries) b.meanStated /= b.tries;
    if (b.tries >= R.minBucketTries) {
      judged++;
      const rate = b.touched / b.tries;
      const p = Math.min(0.999, Math.max(0.001, b.meanStated));
      b.withinTwoSe = Math.abs(rate - b.meanStated) <= 2 * Math.sqrt((p * (1 - p)) / b.tries);
      if (!b.withinTwoSe) off++;
    }
  }
  let why: string | null = null;
  if (judged < R.minJudgedBuckets) why = `${judged} bucket${judged === 1 ? "" : "s"} of stated odds with ${R.minBucketTries} or more tries; ${R.minJudgedBuckets} are needed`;
  else if (off) why = `${off} of ${judged} buckets with ${R.minBucketTries} or more tries sit more than two standard errors from what happened`;
  return { method, tries: n, buckets, brier: n ? brier / n : NaN, passes: why == null, why };
}

interface HorizonRun { replay: HorizonReplay; engineIs80: Float64Array }

export function* runHorizon(bars: readonly EngineBar[], sigE0: Float64Array, sigA: Float64Array, h: EngineHorizonDays): Generator<void, HorizonRun> {
  const n = bars.length;
  const R = REPLAY_RULES;
  const dates = bars.map((b) => b.date);
  const ge = new GrowingSorted(n), ga = new GrowingSorted(n), gu = new GrowingSorted(n), gd = new GrowingSorted(n);
  const dayList: number[] = [];
  const cap = n;
  const yv = new Float64Array(cap);
  const bE = newBands(cap), bA = newBands(cap), bD = newBands(cap), bB = newBands(cap);
  const tStatedR: number[] = [], tStatedH: number[] = [], tTouched: number[] = [];
  const fStatedR: number[] = [], fStatedH: number[] = [], fBeyond: number[] = [];
  let s0 = -1, m = 0;
  const sqh = Math.sqrt(h);
  for (let s = 0; s < n; s++) {
    if (s > 0 && s % R.yieldEvery === 0) yield;
    const u = s - h;
    if (u >= 0) {
      const oE = outcomeAt(bars, sigE0, u, h);
      if (oE) { ge.add(oE.e); gu.add(oE.up); gd.add(oE.down); }
      const oA = outcomeAt(bars, sigA, u, h);
      if (oA) ga.add(oA.e);
    }
    if (s + h >= n) continue;
    if (!(sigE0[s] > 0 && sigA[s] > 0) || ge.n < R.minPast || ga.n < R.minPast) continue;
    if (s0 < 0) s0 = s;
    const c = bars[s].close;
    yv[m] = Math.log(bars[s + h].close / c);
    const se = sigE0[s] * sqh, sa = sigA[s] * sqh;
    const meanE = ge.mean(), meanA = ga.mean();
    const qe10 = ge.quantile(0.1), qe25 = ge.quantile(0.25), qe75 = ge.quantile(0.75), qe90 = ge.quantile(0.9);
    bE.lo80[m] = (qe10 - meanE) * se; bE.hi80[m] = (qe90 - meanE) * se; bE.lo50[m] = (qe25 - meanE) * se; bE.hi50[m] = (qe75 - meanE) * se;
    bD.lo80[m] = qe10 * se; bD.hi80[m] = qe90 * se; bD.lo50[m] = qe25 * se; bD.hi50[m] = qe75 * se;
    bA.lo80[m] = (ga.quantile(0.1) - meanA) * sa; bA.hi80[m] = (ga.quantile(0.9) - meanA) * sa;
    bA.lo50[m] = (ga.quantile(0.25) - meanA) * sa; bA.hi50[m] = (ga.quantile(0.75) - meanA) * sa;
    bB.lo80[m] = Z.q10 * se; bB.hi80[m] = Z.q90 * se; bB.lo50[m] = Z.q25 * se; bB.hi50[m] = Z.q75 * se;
    // Touch tries: one level per non-overlapping block; the side alternates and the distance cycles.
    if ((s - s0) % h === 0) {
      const block = (s - s0) / h;
      const above = block % 2 === 0;
      const k = R.touchK[Math.floor(block / 2) % R.touchK.length];
      const level = c * Math.exp((above ? 1 : -1) * k * se);
      let hit = 0;
      for (let j = 1; j <= h; j++) {
        const b = bars[s + j];
        if (above ? b.high >= level : b.low <= level) { hit = 1; break; }
      }
      tStatedR.push(reflectionTouch(k * se, sigE0[s], h));
      tStatedH.push(above ? gu.shareAtLeast(k) : gd.shareAtMost(-k));
      tTouched.push(hit);
      // The same level's finish-beyond odds, graded on the close at the end of the horizon.
      const end = bars[s + h].close;
      fStatedR.push(finishBeyond(k * se, sigE0[s], h));
      fStatedH.push(above ? ge.shareAtLeast(k) : ge.shareAtMost(-k));
      fBeyond.push(above ? (end >= level ? 1 : 0) : (end <= level ? 1 : 0));
    }
    dayList.push(s);
    m++;
  }
  const days = Int32Array.from(dayList);
  const y = yv.subarray(0, m);
  const cut = (b: Bands): Bands => ({ lo80: b.lo80.subarray(0, m), hi80: b.hi80.subarray(0, m), lo50: b.lo50.subarray(0, m), hi50: b.hi50.subarray(0, m) });
  yield;
  const E = scoreVersion(days, y, cut(bE), h, dates);
  const A = scoreVersion(days, y, cut(bA), h, dates);
  const D = scoreVersion(days, y, cut(bD), h, dates);
  const B = scoreVersion(days, y, cut(bB), h, dates);
  yield;
  // The adaptive-or-fixed choice is made on the same history the gate then grades (a small selection
  // effect, held down by the two-standard-error bar the adaptive version must clear).
  const adaptiveVsFixed = yield* pairedComparisonSteps(A.is80, E.is80, h, R.seed + h);
  yield;
  // Not chosen on too few separate stretches either.
  const halvesE = E.summary.halves.length ? Math.min(...E.summary.halves.map((x) => x.separate)) : 0;
  const useAdaptive = adaptiveVsFixed.better && E.summary.separate >= R.minSeparate && halvesE >= R.minSeparatePerHalf;
  const shownScore = useAdaptive ? A : E;
  const vsBaseline = yield* pairedComparisonSteps(shownScore.is80, B.is80, h, R.seed + 100 + h);
  yield;

  const sm = shownScore.summary;
  const reasons: string[] = [];
  const minHalf = sm.halves.length ? Math.min(...sm.halves.map((x) => x.separate)) : 0;
  const enough = sm.separate >= R.minSeparate && minHalf >= R.minSeparatePerHalf;
  const verdictGiven = h < R.noVerdictFrom && enough;
  const { coverage, tails } = rangeGate(sm);
  if (!coverage) reasons.push("coverage was off by more than two standard errors in at least one half");
  if (!tails) reasons.push(`the tails were uneven: ${(sm.below10 * 100).toFixed(1)}% of closes fell below the 10% mark and ${(sm.above90 * 100).toFixed(1)}% above the 90% mark`);
  const beatsBaseline = vsBaseline.better;
  if (!beatsBaseline) reasons.push("its interval score was not lower than the baseline's by two standard errors over the whole history, and lower in each half");
  if (!verdictGiven) reasons.unshift(h >= R.noVerdictFrom ? `${sm.separate} separate ${h}-session stretches are too few to judge` : `too few separate stretches (${sm.separate} in all, ${minHalf} in the smaller half; ${R.minSeparate} and ${R.minSeparatePerHalf} are needed)`);

  const tr = touchScore("reflection", tStatedR, tTouched);
  const th = touchScore("history", tStatedH, tTouched);
  const fr = touchScore("reflection", fStatedR, fBeyond);
  const fh = touchScore("history", fStatedH, fBeyond);
  let shownTouch: TouchMethod | null = null;
  let touchWhy: string | null = null;
  if (!verdictGiven) touchWhy = h >= R.noVerdictFrom ? `no touch odds at ${h} sessions: too few separate stretches` : "too few separate stretches to judge the touch odds";
  else if (tr.passes && th.passes) shownTouch = th.brier <= tr.brier ? "history" : "reflection";
  else if (th.passes) shownTouch = "history";
  else if (tr.passes) shownTouch = "reflection";
  else touchWhy = `neither method passed: history ${th.why}; mirror rule ${tr.why}`;

  return {
    engineIs80: E.is80,
    replay: {
      h,
      shown: useAdaptive ? "history_adaptive" : "history_e0",
      engine: E.summary, baseline: B.summary, adaptive: A.summary, withDrift: D.summary,
      vsBaseline, adaptiveVsFixed,
      gate: { coverage, tails, beatsBaseline, verdictGiven, passes: verdictGiven && coverage && tails && beatsBaseline, reasons },
      touch: {
        reflection: tr, history: th, shown: shownTouch, why: touchWhy,
        // Finish-beyond odds are shown only beside touch odds, and only when the same method's finish odds passed too.
        finishReflection: fr, finishHistory: fh,
        finishShown: shownTouch != null && (shownTouch === "history" ? fh.passes : fr.passes),
      },
    },
  };
}

/** Days per signal, or null without a signal. */
const perSignal = (days: number, signals: number) => (signals > 0 ? days / signals : null);

function* regimeReplay(bars: readonly EngineBar[], r: Float64Array): Generator<void, { summary: RegimeReplay; sigA: Float64Array }> {
  const changes = r.subarray(1);
  const tr = yield* regimeTrackSteps(changes, REPLAY_RULES.yieldEvery);
  const sigA = new Float64Array(bars.length).fill(NaN);
  for (let i = 0; i < tr.sigma.length; i++) sigA[i + 1] = tr.sigma[i];
  // The same changes shuffled (seeded): clustering removed, so every signal there is a false alarm.
  const sh = Float64Array.from(changes);
  const u = rng(REPLAY_RULES.seed);
  for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(u() * (i + 1)); const t = sh[i]; sh[i] = sh[j]; sh[j] = t; }
  const trS = yield* regimeTrackSteps(sh, REPLAY_RULES.yieldEvery);
  let outl = 0;
  for (let i = 0; i < tr.outlier.length; i++) outl += tr.outlier[i];
  const recent = tr.events.slice(-5).map((e) => ({ changeDate: bars[e.changeIdx + 1].date, signalDate: bars[e.signalIdx + 1].date, direction: e.direction }));
  return {
    sigA,
    summary: {
      daysMonitored: tr.daysMonitored, signals: tr.events.length, daysPerSignal: perSignal(tr.daysMonitored, tr.events.length),
      shuffledSignals: trS.events.length, shuffledDaysPerSignal: perSignal(trS.daysMonitored, trS.events.length),
      outlierDays: outl, outlierShare: tr.daysMonitored ? outl / tr.daysMonitored : null, recent,
    },
  };
}

/**
 * The terrain test (spec 3.4) and the eta candidates. eta may leave 0 only if (a) the slope of next-day size
 * on ln(V / V_typ) is negative and passes the adjustment rule (shared/conditionTest.ts) in both halves, and
 * (b) a candidate's 1-day interval score beats eta = 0 by the paired rule. With flat terrain the 1-day range
 * is a closed form; a non-zero eta is replayed here by its local effect at today's price (swing size x
 * sqrt(m(x_0))), which is the grid solver's answer to first order over one session. The grid solver itself
 * (spec 3.5) is not built in v1.
 */
function* terrainReplay(bars: readonly EngineBar[], r: Float64Array, sigE0: Float64Array): Generator<void, TerrainReplay> {
  const n = bars.length;
  const volumeFrom = "SPY daily volume on the same date, spread over the index's low-to-high range that day (Schwab)";
  const withVol = bars.filter((b) => (b.volume ?? 0) > 0).length;
  if (withVol < TERRAIN_RULES.windowSessions + 300) {
    return { tested: false, why: `${withVol} days with volume; at least ${TERRAIN_RULES.windowSessions + 300} are needed`, volumeFrom, slope: null, candidates: [], etaKept: 0, passedNotApplied: false };
  }
  const tb = bars.map((b) => ({ low: b.low, high: b.high, close: b.close, volume: b.volume ?? 0 }));
  const lnRel = new Float64Array(n).fill(NaN);
  const m25 = new Float64Array(n).fill(NaN), m50 = new Float64Array(n).fill(NaN);
  for (let t = TERRAIN_RULES.windowSessions; t < n; t++) {
    const p = terrainAt(tb, t);
    if (p) { lnRel[t] = p.lnRel; m25[t] = speedAt(p, 0.25); m50[t] = speedAt(p, 0.5); }
    if (t % 2 === 0) yield;
  }
  // Controls: the swing size of the last 5 and the last 20 changes against the E0 figure. Without them the
  // test passes on simulated prices whose volume has no effect at all (seen while building, 2026-12-07):
  // price sits in a narrow band when swings are small, so volume piles up where it is and "thick" stands in
  // for "quiet lately", which the 59-change E0 figure catches only slowly.
  const xs: number[] = [], ys: number[] = [], c5: number[] = [], c20: number[] = [];
  const shortRms = (t: number, w: number) => { let s2 = 0; for (let i = t - w + 1; i <= t; i++) s2 += r[i] * r[i]; return Math.sqrt(s2 / w); };
  for (let t = 0; t + 1 < n; t++) {
    if (!Number.isFinite(lnRel[t]) || !(sigE0[t] > 0) || t < 21) continue;
    const s5 = shortRms(t, TERRAIN_RULES.controlWindows[0]), s20 = shortRms(t, TERRAIN_RULES.controlWindows[1]);
    xs.push(lnRel[t]); ys.push(terrainTarget(r[t + 1], sigE0[t]));
    c5.push(Math.log((s5 * s5 + (0.1 * sigE0[t]) ** 2) / sigE0[t] ** 2));
    c20.push(Math.log((s20 * s20) / sigE0[t] ** 2));
  }
  yield;
  const ct = yield* conditionTestSteps(xs, ys, { wantSign: -1, seed: REPLAY_RULES.seed, controls: [c5, c20] });
  yield;
  const slope = {
    state: ct.state, slopeEarly: ct.early?.slope ?? null, tEarly: ct.early?.t ?? null, slopeLate: ct.late?.slope ?? null, tLate: ct.late?.t ?? null,
    nEarly: ct.nEarly, nLate: ct.nLate, why: ct.why,
  };
  // Candidates: 1 and 5 sessions, all three exponents on the same days, outcomes only from terrain days.
  // The flat comparator holds the same controls as the slope test: its swing size blends the last 5, the last
  // 20 and the last 59 changes (equal weights, hand-set). Against the plain 59-change figure, volume that has
  // no effect at all still "won" (review of 2026-12-07: 5 of 5 placebo seeds at 1 day), because it stood in
  // for the recent swing size; against the blend it has to add something beyond it.
  const candidates: TerrainReplay["candidates"] = [];
  const blend = new Float64Array(n).fill(NaN);
  for (let t = TERRAIN_RULES.controlWindows[1]; t < n; t++) {
    if (!(sigE0[t] > 0)) continue;
    const s5 = shortRms(t, TERRAIN_RULES.controlWindows[0]), s20 = shortRms(t, TERRAIN_RULES.controlWindows[1]);
    blend[t] = Math.sqrt((s5 * s5 + s20 * s20 + sigE0[t] * sigE0[t]) / 3);
  }
  for (const h of [1, 5]) {
    // Each exponent's swing size on the days the terrain is defined (NaN elsewhere); eta = 0 is the flat blend.
    const sets = [new Float64Array(n).fill(NaN), new Float64Array(n).fill(NaN), new Float64Array(n).fill(NaN)];
    for (let t = 0; t < n; t++) {
      if (!(Number.isFinite(lnRel[t]) && blend[t] > 0)) continue;
      sets[0][t] = blend[t];
      sets[1][t] = blend[t] * Math.sqrt(m25[t]);
      sets[2][t] = blend[t] * Math.sqrt(m50[t]);
    }
    const g = sets.map(() => new GrowingSorted(n));
    const sc: number[][] = [[], [], []];
    for (let s = 0; s < n; s++) {
      if (s > 0 && s % REPLAY_RULES.yieldEvery === 0) yield;
      if (s - h >= 0) sets.forEach((sg, k) => { const o = outcomeAt(bars, sg, s - h, h); if (o) g[k].add(o.e); });
      if (s + h >= n || !sets.every((sg) => sg[s] > 0) || g.some((x) => x.n < REPLAY_RULES.minPast)) continue;
      const y = Math.log(bars[s + h].close / bars[s].close);
      sets.forEach((sg, k) => {
        const sc_ = sg[s] * Math.sqrt(h), mu = g[k].mean();
        const lo = (g[k].quantile(0.1) - mu) * sc_, hi = (g[k].quantile(0.9) - mu) * sc_;
        sc[k].push(hi - lo + 10 * (Math.max(0, lo - y) + Math.max(0, y - hi)));
      });
    }
    yield;
    candidates.push({ eta: 0.25, h, vsZero: sc[0].length > 100 ? yield* pairedComparisonSteps(sc[1], sc[0], h, REPLAY_RULES.seed + 7) : null });
    yield;
    candidates.push({ eta: 0.5, h, vsZero: sc[0].length > 100 ? yield* pairedComparisonSteps(sc[2], sc[0], h, REPLAY_RULES.seed + 8) : null });
    yield;
  }
  // v1 never applies a non-zero exponent: applying it needs the grid solver (spec 3.5), which is not built.
  // If both tests pass, that is recorded and said, and the ranges stay on flat terrain.
  const passedNotApplied = ct.state === "passed" && candidates.some((c) => c.h === 1 && c.vsZero?.better);
  const why = ct.state !== "passed" ? ct.why : passedNotApplied ? null : "the 1-day range did not score better with it than flat terrain holding the same recent swing sizes";
  return { tested: true, why, volumeFrom, slope, candidates, etaKept: 0, passedNotApplied };
}

/** Walk the whole replay, yielding between heavy steps so a server can let other work run. */
export function* replaySteps(bars: readonly EngineBar[], opts: { symbol: string; nowMs: number }): Generator<void, ReplaySummary> {
  const r = logChanges(bars);
  const sigE0 = e0Sigma(bars, r);
  const { summary: regime, sigA } = yield* regimeReplay(bars, r);
  yield;
  const horizons: HorizonReplay[] = [];
  for (const h of ENGINE_HORIZONS) {
    horizons.push((yield* runHorizon(bars, sigE0, sigA, h)).replay);
    yield;
  }
  const terrain = yield* terrainReplay(bars, r, sigE0);
  const first = bars[0]?.date ?? "", last = bars[bars.length - 1]?.date ?? "";
  const years = first && last ? (Date.parse(`${last}T12:00:00Z`) - Date.parse(`${first}T12:00:00Z`)) / (365.25 * 86400_000) : 0;
  return {
    rules: ENGINE_RULES_VERSION, symbol: opts.symbol, bars: bars.length, firstDate: first, lastDate: last, years: Math.round(years * 10) / 10,
    ranAtMs: opts.nowMs, runtimeMs: 0, passRule: PASS_RULE, horizons, regime, terrain,
  };
}

/** The replay run straight through (tests, scripts). */
export function runReplay(bars: readonly EngineBar[], opts: { symbol: string; nowMs: number }): ReplaySummary {
  return drain(replaySteps(bars, opts));
}

/**
 * A seeded test series: daily changes with swing size that wanders in clustered spells (log swing size an
 * AR(1)), bell-curve or Student-t shocks, intraday highs and lows from a few sub-steps, volume from a
 * random profile. Used by the tests and the runtime check; never by the server.
 */
export function simulatedBars(n: number, seed: number, opts?: { sigma?: number; cluster?: boolean; startDate?: string; drift?: number }): EngineBar[] {
  const g = gaussian(seed);
  const out: EngineBar[] = [];
  let price = 4000, lnv = 0;
  const base = opts?.sigma ?? 0.01;
  let d = Date.parse(`${opts?.startDate ?? "2016-01-04"}T12:00:00Z`);
  for (let i = 0; i < n; i++) {
    if (opts?.cluster !== false) lnv = 0.98 * lnv + 0.15 * g();
    const s = base * Math.exp(lnv);
    const open = price;
    let hi = open, lo = open, p = open;
    const steps = 8;
    for (let k = 0; k < steps; k++) { p *= Math.exp((opts?.drift ?? 0) / steps + (s / Math.sqrt(steps)) * g()); hi = Math.max(hi, p); lo = Math.min(lo, p); }
    // Weekends skipped so the dates look like sessions.
    do { d += 86400_000; } while ([0, 6].includes(new Date(d).getUTCDay()));
    out.push({ date: new Date(d).toISOString().slice(0, 10), open, high: hi, low: lo, close: p, volume: 5e7 * (1 + 0.5 * Math.abs(g())) });
    price = p;
  }
  return out;
}
