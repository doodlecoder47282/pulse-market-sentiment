// "The read" as three steps (owner review, Dec 20, 2026, R-C12): at most 40 words on the face in every state.
import test from "node:test";
import assert from "node:assert/strict";
import { readSteps } from "../../shared/readSteps";
import { wordCount } from "../../shared/aiContext";
import { hasBannedWord } from "../../shared/activeFlow";

test("three steps from the card's own numbers", () => {
  const r = readSteps({ name: "NVDA", lean: { direction: "down", score: 40 }, up: "124.00", down: "120.00", band: { lo: "115.00", hi: "133.00", when: "by the close on Dec 18, 2026" } });
  assert.equal(r.heading, "Read NVDA in three steps");
  assert.deepEqual(r.steps, ["Direction: leans down, 40 of 100.", "Levels: next up 124.00, next down 120.00.", "Range: 115.00 to 133.00 by the close on Dec 18, 2026."]);
  assert.equal(r.how.length, 6);
  assert.match(r.how[0], /^Step 1, direction\./);
});

test("the face is at most 40 words in every state, missing parts say not read, and no banned word appears", () => {
  const leans = [null, { direction: "up" as const, score: 100 }, { direction: "down" as const, score: 0 }, { direction: "none" as const, score: 50 }];
  const bands = [null, { lo: "6,850", hi: "7,120", when: "by the close on Wednesday, Dec 30, 2026" }, { lo: "1.05", hi: "1.95", when: "at today's close" }];
  let worst = 0;
  for (const lean of leans) for (const leanPending of [false, true]) for (const up of [null, "12,345.67"]) for (const down of [null, "0.95"]) for (const band of bands) for (const bandPending of [false, true]) {
    const r = readSteps({ name: "GOOGL", lean, leanPending, up, down, band, bandPending });
    const face = [r.heading, ...r.steps].join(" ");
    worst = Math.max(worst, wordCount(face));
    assert.ok(wordCount(face) <= 40, `${wordCount(face)} words: ${face}`);
    assert.ok(Math.max(...r.steps.map((s) => s.length)) <= 70, "the longest step fits two phone lines");
    for (const t of [face, ...r.how]) assert.ok(!hasBannedWord(t), t);
  }
  assert.ok(worst <= 40);
  const none = readSteps({ name: "XYZ", lean: null, up: null, down: null, band: null });
  assert.deepEqual(none.steps, ["Direction: not read.", "Levels: none mapped.", "Range: not read."]);
});
