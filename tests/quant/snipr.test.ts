// SNIPR (shared/snipr.ts): a strict filter on the three levels, never a relabel.
import test from "node:test";
import assert from "node:assert/strict";
import { snipr, sniprMoreTitle, sniprGauge, moveText, SNIPR_WORDS, SNIPR_OUTSIDE_NOTE } from "../../shared/snipr";
import { MODEL_LEVEL_WORDS } from "../../shared/modelLevelWords";

// The approved example: price 7,297, priced move 68, ceiling 7,375 (78 away), turning point 7,298, floor 7,290.
const levels = [
  { kind: "ceiling" as const, price: 7375 },
  { kind: "turning point" as const, price: 7298 },
  { kind: "floor" as const, price: 7290 },
];

test("in range and out of range: only levels inside the priced move are SNIPR", () => {
  const r = snipr({ price: 7297, levels, move: 68, current: true });
  assert.equal(r.state, "ok");
  assert.equal(r.line, "2 levels inside today's priced move (±68)");
  assert.deepEqual(r.shown.map((l) => l.kind), ["turning point", "floor"], "highest price first");
  assert.deepEqual(r.outOfRange.map((l) => l.kind), ["ceiling"]);
  assert.deepEqual(r.unranked, []);
  assert.deepEqual(r.shown[0], {
    kind: "turning point", name: "turning point", price: 7298, distancePoints: 1, distancePct: 0.01, side: "above",
    distance: "1 point above the price", note: "1 point above the price · swings tend to change size across it",
  });
  assert.equal(r.shown[1].note, "7 points below the price · drops tend to slow here");
  assert.equal(r.shown[1].side, "below");
  assert.equal(r.shown[1].distancePoints, -7);
  assert.equal(r.shown[1].distancePct, 0.1);
  assert.equal(r.outOfRange[0].note, `78 points above the price · ${SNIPR_OUTSIDE_NOTE}`);
});

test("one level, and none: the line counts honestly", () => {
  const one = snipr({ price: 7297, levels, move: 5, current: true });
  assert.equal(one.line, "1 level inside today's priced move (±5)");
  assert.deepEqual(one.shown.map((l) => l.kind), ["turning point"]);
  assert.equal(one.outOfRange.length, 2);
  const none = snipr({ price: 7297, levels: [levels[0]], move: 68, current: true });
  assert.equal(none.state, "none_in_range");
  assert.equal(none.line, "No level is inside today's priced move (±68)");
  assert.deepEqual(none.shown, []);
  assert.equal(none.outOfRange.length, 1);
});

test("the boundary: a level exactly one priced move away is inside; a hair past it is not", () => {
  const at = snipr({ price: 7000, levels: [{ kind: "ceiling", price: 7068 }, { kind: "floor", price: 6932 }], move: 68, current: true });
  assert.deepEqual(at.shown.map((l) => l.price), [7068, 6932]);
  const past = snipr({ price: 7000, levels: [{ kind: "ceiling", price: 7068.01 }, { kind: "floor", price: 6931.99 }], move: 68, current: true });
  assert.deepEqual(past.shown, []);
  assert.equal(past.outOfRange.length, 2);
});

test("no priced move: nothing is SNIPR, the levels are listed unranked, and the line says why", () => {
  for (const move of [null, undefined, NaN, 0, -4]) {
    const r = snipr({ price: 7297, levels, move, current: true });
    assert.equal(r.state, "no_range", String(move));
    assert.deepEqual(r.shown, []);
    assert.deepEqual(r.outOfRange, [], "nothing can be called out of range without a range");
    assert.deepEqual(r.unranked.map((l) => l.kind), ["ceiling", "turning point", "floor"]);
    assert.equal(r.unranked[0].note, "78 points above the price");
    assert.equal(r.line, "Today's priced move could not be read, so SNIPR is not shown. The full ladder is below.");
  }
});

test("not from the current session: the line says whose option positions these are", () => {
  const last = snipr({ price: 7297, levels, move: 68, current: false });
  assert.equal(last.current, false);
  assert.equal(last.line, "2 levels inside the priced move (±68). These levels are from the last session's option positions.");
  assert.equal(last.shown.length, 2, "the levels are the ones the rest of the card reads; the line carries the limit");
  const held = snipr({ price: 7297, levels, move: 68, current: false, staleKind: "held" });
  assert.equal(held.line, "2 levels inside the priced move (±68). These levels are from a held copy of the option data, not a fresh read.");
  const none = snipr({ price: 7297, levels: [levels[0]], move: 68, current: false });
  assert.equal(none.line, "No level is inside the priced move (±68). These levels are from the last session's option positions.");
});

test("empty: no level read, or no price, shows nothing", () => {
  const line = "No level was read, so SNIPR has nothing to show.";
  const a = snipr({ price: 7297, levels: [], move: 68, current: true });
  assert.deepEqual([a.state, a.line, a.shown.length, a.outOfRange.length, a.unranked.length], ["not_read", line, 0, 0, 0]);
  const b = snipr({ price: 7297, levels: [{ kind: "ceiling", price: null }, { kind: "floor", price: undefined }, { kind: "turning point", price: NaN }], move: 68, current: true });
  assert.equal(b.state, "not_read");
  const c = snipr({ price: null, levels, move: 68, current: true });
  assert.deepEqual([c.state, c.line, c.shown.length], ["not_read", line, 0]);
  const d = snipr({ price: 7297, levels: [{ kind: "ceiling", price: null }, levels[2]], move: 68, current: true });
  assert.deepEqual(d.shown.map((l) => l.kind), ["floor"], "a level that was not read is left out, not drawn as zero");
});

test("a pin standing in for a ceiling or floor is named as the pin, with the pin's words", () => {
  const r = snipr({ price: 7297, levels: [{ kind: "ceiling", price: 7300, isPin: true }], move: 68, current: true });
  assert.equal(r.shown[0].kind, "ceiling");
  assert.equal(r.shown[0].name, "pin level");
  assert.equal(r.shown[0].note, "3 points above the price · price is often drawn toward it and can stick there");
});

test("a level at the price reads as at the price", () => {
  const r = snipr({ price: 7297.2, levels: [{ kind: "turning point", price: 7297 }], move: 68, current: true });
  assert.equal(r.shown[0].side, "at");
  assert.equal(r.shown[0].distance, "at the price");
});

test("the words are the Models chart's own, and none says what to do", () => {
  assert.equal(SNIPR_WORDS.ceiling, "rallies tend to stall here");
  assert.equal(SNIPR_WORDS.floor, "drops tend to slow here");
  assert.ok(MODEL_LEVEL_WORDS.callWall.means.includes("Rallies tend to stall here"));
  assert.ok(MODEL_LEVEL_WORDS.putWall.means.includes("Drops tend to slow here"));
  const r = snipr({ price: 7297, levels, move: 68, current: false });
  const text = [r.line, ...r.shown.map((l) => l.note), ...r.outOfRange.map((l) => l.note), ...Object.values(SNIPR_WORDS)].join(" ");
  assert.doesNotMatch(text, /\b(buy|sell)\b/i);
});

test("a stock: the move and the distances are to the cent", () => {
  const r = snipr({ price: 187, levels: [{ kind: "floor", price: 186.6 }, { kind: "ceiling", price: 190 }], move: 2.345, current: true });
  assert.equal(r.line, "1 level inside today's priced move (±2.35)");
  assert.equal(r.shown[0].note, "0.40 points below the price · drops tend to slow here");
  assert.equal(moveText(68.4, 7297), "68");
  assert.equal(moveText(2.5, 187), "2.5");
});

test("the row that opens the full ladder counts the mapped levels outside the priced move, one per price", () => {
  const r = snipr({ price: 7297, levels, move: 68, current: true });
  // 7,375 is the ceiling again (one price), 7,365 is the top of the priced move (inside), 7,400 and 7,200 are outside.
  assert.equal(sniprMoreTitle(r, [7375.2, 7365, 7400, 7200, 7300, null]), "Out of range · 3 more levels");
  assert.equal(sniprMoreTitle(snipr({ price: 7297, levels: [levels[0]], move: 68, current: true }), []), "Out of range · 1 more level");
  assert.equal(sniprMoreTitle(snipr({ price: 7297, levels: [levels[1]], move: 68, current: true }), [7300]), "Full ladder");
  const noRange = snipr({ price: 7297, levels, move: null, current: true });
  assert.equal(sniprMoreTitle(noRange, [7400, 7375]), "Full ladder · 4 levels", "without a range nothing is called out of range");
  assert.equal(sniprMoreTitle(snipr({ price: null, levels: [], move: null, current: true }), []), "Full ladder");
  assert.equal(sniprMoreTitle(snipr({ price: 7297, levels: [], move: 68, current: true }), [7400]), "Out of range · 1 more level");
});

test("the gauge: where the price sits between floor and ceiling, or nothing when either is missing", () => {
  assert.deepEqual(sniprGauge(7297, 7290, 7375), { pct: 8.2, label: "Price is 7 points above the floor and 78 points below the ceiling" });
  assert.equal(sniprGauge(7290, 7290, 7375)!.label, "Price is at the floor and 85 points below the ceiling");
  assert.deepEqual(sniprGauge(7400, 7290, 7375), { pct: 100, label: "Price is above the ceiling" });
  assert.deepEqual(sniprGauge(7200, 7290, 7375), { pct: 0, label: "Price is below the floor" });
  assert.equal(sniprGauge(7297, null, 7375), null);
  assert.equal(sniprGauge(7297, 7290, undefined), null);
  assert.equal(sniprGauge(null, 7290, 7375), null);
  assert.equal(sniprGauge(7297, 7375, 7290), null, "a ceiling under the floor is not drawn");
});
