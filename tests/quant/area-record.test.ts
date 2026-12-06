import { test } from "node:test";
import assert from "node:assert/strict";
import { addOutcome, areaRecordLine, emptyCounts, gradeBand, mirrorBand, GRADE_SESSIONS, REACT_BARS, RECORD_MIN_REACHED, type GradeBar } from "../../shared/areaRecord";

const bar = (i: number, low: number, high: number, close: number, day = "d1"): GradeBar => ({ t: i * 300_000, day, low, high, close });
const band = { low: 104, high: 104.4 };

test("the control is the same width at the same distance on the other side of the saved price", () => {
  assert.deepEqual(mirrorBand(band, 100), { low: 2 * 100 - 104.4, high: 96 });
  assert.equal(mirrorBand({ low: 9, high: 10 }, 4), null);
});

test("an area above: turned back, through, stayed and not reached", () => {
  // Climbs into the band, then closes half a width (0.2) or more back under its low edge.
  assert.deepEqual(gradeBand(band, "above", [bar(0, 103, 103.5, 103.4), bar(1, 103.6, 104.1, 104.05), bar(2, 103.7, 104.1, 103.8)]), { outcome: "turned back", touchMs: 300_000, final: true });
  // Closes above the far edge.
  assert.deepEqual(gradeBand(band, "above", [bar(0, 103.9, 104.6, 104.5)]), { outcome: "through", touchMs: 0, final: true });
  // A dip back that is less than half a width out is not a turn.
  const lingering = [bar(0, 103.9, 104.2, 104.1), ...Array.from({ length: REACT_BARS - 1 }, (_, k) => bar(k + 1, 103.85, 104.3, 103.9))];
  assert.deepEqual(gradeBand(band, "above", lingering), { outcome: "stayed", touchMs: 0, final: true });
  // The watch is not over yet: stayed so far, not final.
  assert.deepEqual(gradeBand(band, "above", lingering.slice(0, 4)), { outcome: "stayed", touchMs: 0, final: false });
  // Never gets there.
  assert.deepEqual(gradeBand(band, "above", [bar(0, 100, 101, 100.5)]), { outcome: "not reached", touchMs: null, final: false });
});

test("an area below is the mirror case, and the first thing to happen decides", () => {
  const below = { low: 96, high: 96.4 };
  assert.equal(gradeBand(below, "below", [bar(0, 96.3, 97, 96.9), bar(1, 96.2, 96.8, 96.65)]).outcome, "turned back");
  assert.equal(gradeBand(below, "below", [bar(0, 95.5, 96.5, 95.8)]).outcome, "through");
  // Turned back first, then went through later: the turn is the outcome.
  assert.equal(gradeBand(below, "below", [bar(0, 96.3, 97, 96.7), bar(1, 95, 96.6, 95.2)]).outcome, "turned back");
});

test("only the sessions after the save day count, at most five of them", () => {
  const far = Array.from({ length: GRADE_SESSIONS + 2 }, (_, d) => bar(d, 100, 101, 100.5, `d${d}`));
  assert.deepEqual(gradeBand(band, "above", far), { outcome: "not reached", touchMs: null, final: true });
  // A touch in the sixth session is outside the window.
  const late = [...far.slice(0, GRADE_SESSIONS), bar(99, 103.9, 104.6, 104.5, "d9")];
  assert.equal(gradeBand(band, "above", late).outcome, "not reached");
});

test("the record gives counts always and compares with the controls only on a real sample", () => {
  const a = emptyCounts(), c = emptyCounts();
  assert.match(areaRecordLine(a, c, "SPY"), /no saved area has been graded yet/);
  for (const o of ["turned back", "turned back", "through", "stayed", "not reached"] as const) addOutcome(a, o);
  for (const o of ["turned back", "through", "through", "not reached", "not reached"] as const) addOutcome(c, o);
  assert.deepEqual(a, { reached: 4, turnedBack: 2, through: 1, stayed: 1, notReached: 1 });
  const thin = areaRecordLine(a, c, "SPY");
  assert.match(thin, /of 5 saved areas, price came to 4: it turned back at 2, went through 1 and stayed in 1; 1 not reached\./);
  assert.match(thin, /Plain bands the same distance away with no unusual volume, same test: price came to 3: it turned back at 1, went through 2 and stayed in 0\./);
  assert.match(thin, /Too few to say/);
  assert.doesNotMatch(thin, /%/);
  for (let i = 0; i < RECORD_MIN_REACHED; i++) { addOutcome(a, i % 2 ? "turned back" : "through"); addOutcome(c, i % 4 ? "through" : "turned back"); }
  const full = areaRecordLine(a, c, "all tickers");
  assert.match(full, /Turned back: 50% at areas \(12 of 24\) against 26% at plain bands \(6 of 23\)\. Higher at areas so far; a count of what happened, not a forecast\./);
  assert.doesNotMatch(full, /support|resistance|will|expect|edge/i);
});
