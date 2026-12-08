// shared/conditionTest.ts
//
// The rule an outside input (or the terrain) must pass before it may change a number (spec section 3.7).
// Written down before it is run, and the same for every candidate:
//   1. Split the rows into the earlier and the later half by date.
//   2. In each half, regress the target on the input over non-overlapping blocks (the caller passes one row
//      per block).
//   3. Two corrected standard errors (Newey-West with the spec's lag; a moving-block bootstrap with runs of 4
//      blocks, 2,000 seeded resamples); the smaller |t| of the two is the one used.
//   4. Same sign in both halves, |t| of at least 3 in each, at least 30 blocks in each.
// The bar is 3 and not 2 because many candidates are tested (spec 3.7, "Warning on testing many inputs").
// Pure, no I/O.

import { drain, slopeTest, slopeTestSteps, BOOTSTRAP_VALUES_PER_STEP, type SlopeFit } from "./engineMath";

/** Hand-set in the spec (section 3.7), not fitted. */
export const CONDITION_RULES = { minT: 3, minBlocksPerHalf: 30, bootstrapBlock: 4, bootstrapReps: 2000 } as const;

export interface ConditionResult {
  /** "passed": the effect held in both halves by the rule; "failed": it did not; "too few": under 30 blocks in a half. */
  state: "passed" | "failed" | "too few";
  /** The sign the candidate needs (for example a negative slope for "thin moves fast"); null accepts either. */
  wantSign: -1 | 1 | null;
  early: SlopeFit | null;
  late: SlopeFit | null;
  nEarly: number;
  nLate: number;
  /** Plain reason when it did not pass. */
  why: string | null;
}

/**
 * Residuals of `v` after an ordinary least-squares fit on an intercept and the control columns (the
 * Frisch-Waugh step: the slope of residual y on residual x is the slope of y on x with the controls held).
 */
export function residualize(v: Float64Array, controls: Float64Array[]): Float64Array {
  const n = v.length, k = controls.length + 1;
  if (k === 1) { let m = 0; for (let i = 0; i < n; i++) m += v[i]; m /= n || 1; return Float64Array.from(v, (x) => x - m); }
  const col = (j: number, i: number) => (j === 0 ? 1 : controls[j - 1][i]);
  // Normal equations (X'X) b = X'v, solved by Gaussian elimination with partial pivoting.
  const A = Array.from({ length: k }, () => new Float64Array(k + 1));
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < k; a++) {
      const xa = col(a, i);
      for (let b = 0; b < k; b++) A[a][b] += xa * col(b, i);
      A[a][k] += xa * v[i];
    }
  }
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c];
    if (Math.abs(d) < 1e-14) continue;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = A[r][c] / d;
      for (let cc = c; cc <= k; cc++) A[r][cc] -= f * A[c][cc];
    }
  }
  const beta = A.map((row, j) => (Math.abs(row[j]) < 1e-14 ? 0 : row[k] / row[j]));
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) { let f = 0; for (let j = 0; j < k; j++) f += beta[j] * col(j, i); out[i] = v[i] - f; }
  return out;
}

/**
 * Run the rule on rows already in date order, one row per non-overlapping block. `seed` fixes the bootstrap.
 * `controls`: columns held fixed in each half (their effect is removed from both input and target first).
 */
export type ConditionOpts = { wantSign?: -1 | 1 | null; seed?: number; reps?: number; minT?: number; minBlocksPerHalf?: number; controls?: ArrayLike<number>[] };
export function conditionTest(x: ArrayLike<number>, y: ArrayLike<number>, opts?: ConditionOpts): ConditionResult {
  return drain(conditionTestSteps(x, y, opts, Infinity));
}

/** The same rule, pausing inside each half's bootstrap so a server can let other work run. Same numbers. */
export function* conditionTestSteps(x: ArrayLike<number>, y: ArrayLike<number>, opts?: ConditionOpts, valuesPerStep: number = BOOTSTRAP_VALUES_PER_STEP): Generator<void, ConditionResult> {
  const n = Math.min(x.length, y.length);
  const half = Math.floor(n / 2);
  const wantSign = opts?.wantSign ?? null;
  const minBlocks = opts?.minBlocksPerHalf ?? CONDITION_RULES.minBlocksPerHalf;
  const minT = opts?.minT ?? CONDITION_RULES.minT;
  const base = { wantSign, nEarly: half, nLate: n - half };
  if (half < minBlocks || n - half < minBlocks) {
    return { ...base, state: "too few", early: null, late: null, why: `${half} and ${n - half} blocks in the two halves; at least ${minBlocks} are needed in each` };
  }
  const slice = (a: ArrayLike<number>, from: number, to: number) => Float64Array.from({ length: to - from }, (_, i) => a[from + i]);
  const part = (a: ArrayLike<number>, from: number, to: number) => {
    const v = slice(a, from, to);
    return opts?.controls?.length ? residualize(v, opts.controls.map((c) => slice(c, from, to))) : v;
  };
  const fitOpts = { block: CONDITION_RULES.bootstrapBlock, reps: opts?.reps ?? CONDITION_RULES.bootstrapReps };
  const early = yield* slopeTestSteps(part(x, 0, half), part(y, 0, half), { ...fitOpts, seed: (opts?.seed ?? 1) * 2 + 1 }, valuesPerStep);
  yield;
  const late = yield* slopeTestSteps(part(x, half, n), part(y, half, n), { ...fitOpts, seed: (opts?.seed ?? 1) * 2 + 2 }, valuesPerStep);
  if (!early || !late) return { ...base, state: "failed", early, late, why: "the input does not vary in one half" };
  const sameSign = Math.sign(early.slope) === Math.sign(late.slope);
  const bigEnough = Math.abs(early.t) >= minT && Math.abs(late.t) >= minT;
  const rightSign = wantSign == null || Math.sign(early.slope) === wantSign;
  let why: string | null = null;
  if (!sameSign) why = "the effect has opposite signs in the two halves";
  else if (!rightSign) why = `the effect points the other way (${wantSign! < 0 ? "a negative" : "a positive"} slope was needed)`;
  else if (!bigEnough) why = `|t| is ${Math.abs(early.t).toFixed(1)} and ${Math.abs(late.t).toFixed(1)} in the two halves; ${minT} is needed in each`;
  return { ...base, state: why ? "failed" : "passed", early, late, why };
}

/** The ordinary (uncorrected) version of the same rule, kept only so a test can show why the correction is needed. */
export function conditionTestOls(x: ArrayLike<number>, y: ArrayLike<number>, minT: number = CONDITION_RULES.minT): boolean {
  const n = Math.min(x.length, y.length), half = Math.floor(n / 2);
  const slice = (a: ArrayLike<number>, from: number, to: number) => Float64Array.from({ length: to - from }, (_, i) => a[from + i]);
  const e = slopeTest(slice(x, 0, half), slice(y, 0, half), { reps: 1 });
  const l = slopeTest(slice(x, half, n), slice(y, half, n), { reps: 1 });
  if (!e || !l) return false;
  return Math.sign(e.slope) === Math.sign(l.slope) && Math.abs(e.tOls) >= minT && Math.abs(l.tOls) >= minT;
}
