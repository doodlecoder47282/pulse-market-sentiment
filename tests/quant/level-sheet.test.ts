// The level sheet on the Today card: what is above and below the price, in order, in plain words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { levelSheet, rungName, SHEET_BEYOND_MAX, type SheetInput } from "../../shared/levelSheet";

// The morning of 2026-12-01 after the open, roughly: price 7,375, ceiling 7,400, turning point 7,360 below.
const base: SheetInput = {
  spot: 7375, above: 7400, below: 7340, high: 7434, low: 7316,
  ladders: {
    above: [
      { level: 7393, what: "session high" }, { level: 7400, what: "wall above" }, { level: 7425, what: "shelf" },
      { level: 7434, what: "straddle range top" }, { level: 7450, what: "pocket above" }, { level: 7460, what: "shelf" },
    ],
    below: [
      { level: 7360, what: "gamma flip / gamma turns positive" }, { level: 7350, what: "pocket below" }, { level: 7340, what: "magnet below" },
      { level: 7316, what: "straddle range bottom" }, { level: 7300, what: "shelf" }, { level: 7290, what: "-1 sigma to the close" },
    ],
  },
};

test("each side names its level, what is on the way, and what is beyond it, nearest first", () => {
  const s = levelSheet(base);
  assert.equal(s.above.kind, "ceiling");
  assert.deepEqual(s.above.lines, [
    "Ceiling 7,400, 25 points up.",
    "On the way to it: 7,393 (today's high).",
    "Other levels beyond it, in order: 7,425 (smaller ceiling), 7,434 (top of the priced move), 7,450 (thin spot).",
  ]);
  assert.equal(s.below.kind, "floor");
  assert.deepEqual(s.below.lines, [
    "Floor 7,340, 35 points down.",
    "On the way to it: 7,360 (turning point and where the calmer zone starts (model)), 7,350 (thin spot).",
    "Other levels beyond it, in order: 7,316 (bottom of the priced move), 7,300 (smaller floor), 7,290 (one typical move down).",
  ]);
  assert.equal(s.above.beyond.length, SHEET_BEYOND_MAX);
});

test("the level itself is never repeated as a rung, and a rung on the wrong side of the price is dropped", () => {
  const s = levelSheet({ ...base, ladders: { above: [{ level: 7400.3, what: "wall above / straddle range top" }, { level: 7370, what: "session high" }, { level: 7410, what: "shelf" }], below: [] } });
  assert.deepEqual(s.above.onTheWay, []);
  assert.deepEqual(s.above.beyond, [{ level: 7410, name: "smaller ceiling" }]);
  assert.deepEqual(s.below.lines, ["Floor 7,340, 35 points down.", "No other level beyond it on this side of the map."]);
});

test("no ceiling: the edge of the priced move is named as that, and the record is said not to grade it", () => {
  const s = levelSheet({ ...base, above: null });
  assert.equal(s.above.kind, "priced-move");
  assert.equal(s.above.lines[0], "No ceiling stands out within 2%. The top of the move options are priced for is 7,434, 59 points up. The record does not grade that kind of level.");
  assert.match(s.above.lines[1], /^Other levels on this side, nearest first: 7,393 \(today's high\), 7,400 \(ceiling\), 7,425/);
  const none = levelSheet({ ...base, below: null, low: null });
  assert.equal(none.below.kind, "none");
  assert.deepEqual(none.below.lines, ["No floor and no priced move could be read on this side."]);
});

test("the pin standing in for a missing ceiling is named as the pin, with no record claimed", () => {
  const s = levelSheet({ ...base, above: 7380, aboveIsPin: true });
  assert.equal(s.above.kind, "pin");
  assert.equal(s.above.lines[0], "No ceiling stands out within 2%; the close magnet 7,380 is 5 points up. The record does not grade the close magnet.");
});

test("a level on the wrong side of the price is not shown as that side's level", () => {
  const s = levelSheet({ ...base, above: 7350 });
  assert.equal(s.above.kind, "priced-move");
});

test("ladder labels read in the reader's words, merged labels once each", () => {
  assert.equal(rungName("shelf", "above"), "smaller ceiling");
  assert.equal(rungName("shelf", "below"), "smaller floor");
  assert.equal(rungName("wall above / straddle range top", "above"), "ceiling and top of the priced move");
  assert.equal(rungName("pocket / pocket above", "above"), "thin spot");
  assert.equal(rungName("long-gamma band bottom", "below"), "edge of the calmer zone (model)");
  assert.equal(rungName("prior close / session low", "below"), "yesterday's close and today's low");
  for (const w of ["wall above", "magnet below", "pin", "shelf", "pocket", "pocket above", "pocket below", "straddle range top", "straddle range bottom", "+1 sigma to the close", "-1 sigma to the close", "gamma flip", "long-gamma band top", "long-gamma band bottom", "gamma turns positive", "session high", "session low", "prior close"]) {
    assert.doesNotMatch(rungName(w, "above").replace(/^close magnet$/, ""), /gamma|sigma|straddle|wall|magnet|pocket|shelf|session|prior/, w);
  }
});

test("the rule is the record's own, and the sheet says the order is not a forecast and gives no instruction", () => {
  const s = levelSheet(base);
  assert.match(s.rule, /a 1-minute bar closes 10 points past it within 30 minutes of first reaching it/);
  assert.match(s.rule, /a level that has moved since the morning has no record of its own/);
  assert.match(s.rule, /The record above is for each morning's first ceiling, floor and turning point/, "the record line sits above the notes");
  assert.match(s.rule, /within 10 points of the price is not scored, and counting starts the minute after the morning's first map/);
  assert.equal(s.order, "Levels are listed by distance from the price. The order is not a forecast.");
  const all = [...s.above.lines, ...s.below.lines, s.rule, s.order].join(" ");
  assert.doesNotMatch(all, /\bbuy\b|\bsell\b|target|trigger|bull|bear|should|->|→/i);
});

test("a side holding the map's full 8 levels may have been cut: 'none beyond' is said of those 8 only", () => {
  const eight = [7380, 7384, 7388, 7392, 7396, 7400, 7404, 7408].map((level, i) => ({ level, what: i === 7 ? "wall above" : "shelf" }));
  const s = levelSheet({ ...base, above: 7408, ladders: { above: eight, below: [] } });
  assert.equal(s.above.lines[0], "Ceiling 7,408, 33 points up.");
  assert.equal(s.above.lines.at(-1), "None beyond it among the 8 nearest levels the map keeps on this side; further ones are not listed here.");
  const seven = levelSheet({ ...base, above: 7404, ladders: { above: eight.slice(0, 7).map((r, i) => (i === 6 ? { ...r, what: "wall above" } : r)), below: [] } });
  assert.equal(seven.above.lines.at(-1), "No other level beyond it on this side of the map.");
});

