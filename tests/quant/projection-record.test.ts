import { test } from "node:test";
import assert from "node:assert/strict";
import { coverageLine, emptyCoverage, gradeHorizon, horizonsToSave, verdict, MIN_GRADED } from "../../shared/projectionRecord";

const band = (day: number, date: string, w: number) => ({ day, date, q10: 100 - 2 * w, q25: 100 - w, q50: 100, q75: 100 + w, q90: 100 + 2 * w });

test("the 1, 5 and 10 session bands are saved, and a missing or broken band is skipped, never patched", () => {
  const s = horizonsToSave([band(1, "2026-12-08", 1), band(2, "2026-12-09", 1.4), band(5, "2026-12-14", 2.2), band(10, "2026-12-21", 3.1)]);
  assert.deepEqual(s.map((x) => [x.horizon, x.targetDate, x.q10, x.q90]), [[1, "2026-12-08", 98, 102], [5, "2026-12-14", 95.6, 104.4], [10, "2026-12-21", 93.8, 106.2]]);
  assert.deepEqual(horizonsToSave([band(1, "2026-12-08", 1), { ...band(5, "2026-12-14", 2), q25: NaN }]).map((x) => x.horizon), [1]);
  assert.deepEqual(horizonsToSave([{ ...band(1, "soon", 1) }]), []);
  assert.deepEqual(horizonsToSave([{ ...band(1, "2026-12-08", 1), q10: 101.5 }]), [], "bands out of order are not saved");
});

test("a close is inside a band at its edges; no close, no grade", () => {
  const s = { q10: 98, q25: 99, q75: 101, q90: 102 };
  assert.deepEqual(gradeHorizon(s, 100), { in80: true, in50: true });
  assert.deepEqual(gradeHorizon(s, 101.5), { in80: true, in50: false });
  assert.deepEqual(gradeHorizon(s, 102), { in80: true, in50: false });
  assert.deepEqual(gradeHorizon(s, 102.01), { in80: false, in50: false });
  assert.equal(gradeHorizon(s, NaN), null);
  assert.equal(gradeHorizon(s, 0), null);
});

test("a band is called too narrow or too wide only beyond chance, and never from a small count", () => {
  assert.equal(verdict(10, MIN_GRADED - 1, 0.8), "too few to say");
  assert.equal(verdict(16, 20, 0.8), "about what it should");
  assert.equal(verdict(12, 20, 0.8), "too narrow");   // 60% against 80%, two SE is about 18 points
  assert.equal(verdict(40, 40, 0.8), "too wide");
  assert.equal(verdict(33, 40, 0.8), "about what it should");
  assert.equal(verdict(13, 40, 0.5), "too narrow");
});

test("the record line gives counts, the yardstick, and the overlap warning", () => {
  const c = emptyCoverage();
  assert.match(coverageLine(c, "NVDA"), /nothing graded yet/);
  c[1] = { graded: 6, in80: 5, in50: 3 };
  const thin = coverageLine(c, "NVDA");
  assert.match(thin, /^Coverage record for NVDA: at 1 session, the close finished inside the wide band \(10th to 90th\) 5 of 6 times and inside the middle band \(25th to 75th\) 3 of 6\./);
  assert.match(thin, /A right-sized wide band holds 8 in 10 and a right-sized middle band 5 in 10\. Too few to judge the sizing yet/);
  assert.match(thin, /not independent tries\.$/);
  c[5] = { graded: 40, in80: 22, in50: 13 };
  const full = coverageLine(c, "every ticker saved");
  assert.match(full, /at 5 sessions, .* 22 of 40 times .* 13 of 40; the wide band is too narrow; the middle band is too narrow/);
  assert.doesNotMatch(full, /Too few to judge/);
  assert.doesNotMatch(full, /will|expect|forecast is/i);
});
