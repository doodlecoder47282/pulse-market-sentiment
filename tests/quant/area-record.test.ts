import { test } from "node:test";
import assert from "node:assert/strict";
import { addOutcome, addRow, areaRecordLine, emptyRecord, gradeBand, mirrorBand, GRADE_SESSIONS, REACT_BARS, RECORD_MIN_REACHED, type GradeBar } from "../../shared/areaRecord";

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

test("the record holds the side fixed: areas above against controls above, never an area against its own mirror", () => {
  const rec = emptyRecord();
  assert.match(areaRecordLine(rec, "SPY"), /no saved area has been graded yet/);
  // An area above that turned back, whose control (below) went through.
  addRow(rec, "above", "turned back", "through");
  // An area below that went through, whose control (above) was not reached.
  addRow(rec, "below", "through", "not reached");
  // No control: left out of both counts.
  addRow(rec, "above", "turned back", null);
  assert.deepEqual(rec.above.areas, { reached: 1, turnedBack: 1, through: 0, stayed: 0, notReached: 0 });
  assert.deepEqual(rec.above.controls, { reached: 0, turnedBack: 0, through: 0, stayed: 0, notReached: 1 });
  assert.deepEqual(rec.below.areas, { reached: 1, turnedBack: 0, through: 1, stayed: 0, notReached: 0 });
  assert.deepEqual(rec.below.controls, { reached: 1, turnedBack: 0, through: 1, stayed: 0, notReached: 0 });
  const thin = areaRecordLine(rec, "SPY");
  assert.match(thin, /^Record for SPY, 2 saved areas graded, each beside a plain band of the same width the same distance from the price \(not on a listed area\)\./);
  assert.match(thin, /Above the price: areas, price came to 1 \(turned back at 1, went through 0, stayed in 0\) and did not reach 0; plain bands, price came to 0 .* and did not reach 1\./);
  assert.match(thin, /Too few to say/);
  assert.doesNotMatch(thin, /%/);
  assert.match(thin, /areas saved on nearby days can share one price move\.$/);
});

test("a rate is printed only on one side with 20 reached of each, and called a difference only beyond its noise", () => {
  const rec = emptyRecord();
  // Above: 24 areas reached (18 turned back), 24 controls reached (6 turned back): a clear gap.
  for (let i = 0; i < 24; i++) { addOutcome(rec.above.areas, i < 18 ? "turned back" : "through"); addOutcome(rec.above.controls, i < 6 ? "turned back" : "through"); }
  // Below: 20 of each, 10 against 9: no clear difference.
  for (let i = 0; i < RECORD_MIN_REACHED; i++) { addOutcome(rec.below.areas, i < 10 ? "turned back" : "through"); addOutcome(rec.below.controls, i < 9 ? "turned back" : "through"); }
  const line = areaRecordLine(rec, "every ticker saved");
  assert.match(line, /Above the price: .* Turned back 75% at areas against 25% at plain bands: more often at areas, by more than the counts' own noise\./);
  assert.match(line, /Below the price: .* Turned back 50% at areas against 45% at plain bands: no clear difference at these counts\./);
  assert.doesNotMatch(line, /Too few to say/);
  assert.doesNotMatch(line, /support|resistance|will |expect|edge/i);
});
