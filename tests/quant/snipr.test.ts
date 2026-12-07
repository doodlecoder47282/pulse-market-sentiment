// SNIPR (shared/snipr.ts): a strict filter on the three levels, never a relabel.
import test from "node:test";
import assert from "node:assert/strict";
import { snipr, sniprMoreTitle, sniprGauge, moveText, SNIPR_WORDS, SNIPR_OUTSIDE_NOTE, SNIPR_MOVE_NOTE, SNIPR_LIMIT, lastGoodText } from "../../shared/snipr";
import { defineLevel, PRICED_MOVE_LIMIT } from "../../shared/levelGlossary";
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
  assert.equal(r.line, "2 levels inside the move options price for the rest of today (±68)");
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
  assert.equal(one.line, "1 level inside the move options price for the rest of today (±5)");
  assert.deepEqual(one.shown.map((l) => l.kind), ["turning point"]);
  assert.equal(one.outOfRange.length, 2);
  const none = snipr({ price: 7297, levels: [levels[0]], move: 68, current: true });
  assert.equal(none.state, "none_in_range");
  assert.equal(none.line, "No level is inside the move options price for the rest of today (±68)");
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
    assert.equal(r.line, "The move options price for the rest of today could not be read. SNIPR ranks nothing without it. The full ladder is below.");
    assert.equal(r.limit, "", "no priced move is cited, so its limit is not said");
  }
});

test("not current: nothing is SNIPR, however close the level; the levels are listed unranked and the line says whose they are", () => {
  const last = snipr({ price: 7297, levels, move: 68, current: false });
  assert.equal(last.state, "not_current");
  assert.equal(last.current, false);
  assert.deepEqual(last.shown, [], "a strict gate: the last session's levels are never SNIPR");
  assert.deepEqual(last.outOfRange, []);
  assert.deepEqual(last.unranked.map((l) => l.kind), ["ceiling", "turning point", "floor"]);
  assert.deepEqual(last.unranked.map((l) => l.note), ["78 points above the price", "1 point above the price", "7 points below the price"]);
  assert.equal(last.line, "Option data is not current: it is from the last session. SNIPR ranks nothing on it. The time of the last good data was not recorded. The levels below are from that read, unranked.");
  assert.equal(last.limit, "");
  assert.equal(sniprMoreTitle(last, [7400, 7375]), "Full ladder · 4 levels", "nothing is called out of range when nothing was judged");
});

test("a held copy after a failed refresh is not current either, and is named as a held copy", () => {
  const held = snipr({ price: 7297, levels, move: 68, current: false, staleKind: "held" });
  assert.equal(held.state, "not_current");
  assert.deepEqual(held.shown, []);
  assert.equal(held.unranked.length, 3);
  assert.equal(held.line, "Option data is not current: the last refresh failed. SNIPR ranks nothing on it. The time of the last good data was not recorded. The levels below are from that read, unranked.");
  // Not current wins over a missing move: the reader is told the data is old first.
  assert.equal(snipr({ price: 7297, levels, move: null, current: false }).state, "not_current");
});

test("the priced move is said as the rest of today's, with how often a session goes past it", () => {
  const r = snipr({ price: 7297, levels, move: 68, current: true });
  assert.match(r.line, /inside the move options price for the rest of today \(±68\)$/);
  assert.equal(r.detail, SNIPR_MOVE_NOTE);
  const limit = "Priced, not counted: at this price options imply about a 2 in 5 chance of the session ending outside that move.";
  assert.equal(r.limit, limit);
  assert.equal(SNIPR_LIMIT, limit);
  assert.equal(PRICED_MOVE_LIMIT, limit);
  assert.ok(SNIPR_MOVE_NOTE.endsWith(` ${limit}`));
  // The tap-to-define rows say the same sentence, and nowhere is it worded as a counted record.
  for (const name of ["top of the priced move", "bottom of the priced move"]) assert.ok(defineLevel(name)!.not.startsWith(`${limit} `), name);
  for (const text of [SNIPR_MOVE_NOTE, defineLevel("top of the priced move")!.not]) assert.doesNotMatch(text, /sessions in (5|five)|times in (5|five)/);
  assert.equal(snipr({ price: 7297, levels, move: 3, current: true }).limit, r.limit, "said with the count of none, too");
  assert.match(SNIPR_MOVE_NOTE, /measured from the current price/);
  assert.equal(snipr({ price: 7297, levels, move: null, current: true }).detail, SNIPR_MOVE_NOTE);
});

test("empty: no level read, or no price, shows nothing", () => {
  const line = "No level was read. SNIPR has nothing to rank.";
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
  const r = snipr({ price: 7297, levels, move: 68, current: true });
  const stale = snipr({ price: 7297, levels, move: 68, current: false });
  const text = [r.line, r.detail, stale.line, ...stale.unranked.map((l) => l.note), ...r.shown.map((l) => l.note), ...r.outOfRange.map((l) => l.note), ...Object.values(SNIPR_WORDS)].join(" ");
  assert.doesNotMatch(text, /\b(buy|sell)\b/i);
});

test("a stock: the move and the distances are to the cent", () => {
  const r = snipr({ price: 187, levels: [{ kind: "floor", price: 186.6 }, { kind: "ceiling", price: 190 }], move: 2.345, current: true });
  assert.equal(r.line, "1 level inside the move options price for the rest of today (±2.35)");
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
  // A pin standing in for a missing end is passed as null by the card: a pin-only SNIPR draws no gauge.
  assert.equal(sniprGauge(7297, null, null), null);
  assert.equal(sniprGauge(7297, NaN, 7375), null);
});

test("not current: the line gives the time of the last good option data, New York time, with the full date", () => {
  // 2026-12-04 21:54:00 UTC is 4:54 PM in New York (EST, UTC-5), a Friday.
  const ms = Date.UTC(2026, 11, 4, 21, 54, 0);
  assert.equal(lastGoodText(ms), "4:54 PM ET on Friday, December 4, 2026");
  const last = snipr({ price: 7297, levels, move: 68, current: false, asOfMs: ms });
  assert.equal(last.line, "Option data is not current: it is from the last session. SNIPR ranks nothing on it. Last good data: 4:54 PM ET on Friday, December 4, 2026. The levels below are from that read, unranked.");
  const held = snipr({ price: 7297, levels, move: 68, current: false, staleKind: "held", asOfMs: ms });
  assert.equal(held.line, "Option data is not current: the last refresh failed. SNIPR ranks nothing on it. Last good data: 4:54 PM ET on Friday, December 4, 2026. The levels below are from that read, unranked.");
  // Summer time: 2026-07-06 13:31 UTC is 9:31 AM EDT, a Monday.
  assert.equal(lastGoodText(Date.UTC(2026, 6, 6, 13, 31)), "9:31 AM ET on Monday, July 6, 2026");
  for (const bad of [null, undefined, NaN]) assert.equal(lastGoodText(bad), "");
});

test("not current is a gate for every input: no level is shown or called out of range, whatever the move, distance or pin", () => {
  for (const staleKind of ["last_session", "held"] as const) {
    for (const move of [null, 0, 0.01, 68, 1e6]) {
      for (const price of [7297, 7298, 150.25]) {
        const r = snipr({
          price, move, current: false, staleKind, asOfMs: 1,
          levels: [{ kind: "ceiling", price: price + 0.01, isPin: true }, { kind: "turning point", price }, { kind: "floor", price: price - 50 }],
        });
        assert.equal(r.state, "not_current");
        assert.equal(r.shown.length, 0);
        assert.equal(r.outOfRange.length, 0);
        assert.equal(r.unranked.length, 3);
        assert.equal(r.limit, "");
        for (const l of r.unranked) assert.doesNotMatch(l.note, /tend|drawn|outside the priced move/, "an unranked level carries its distance only");
        assert.match(sniprMoreTitle(r, [price + 100]), /^Full ladder/);
      }
    }
  }
  // With no level read there is nothing to list either.
  assert.equal(snipr({ price: 7297, levels: [], move: 68, current: false }).state, "not_read");
});

// Seen live at 12:51 PM ET on Monday, December 7, 2026: index 7,204, no ceiling and no floor on the Signals
// card while the Models tab drew its own. The rows now say which count found none and what became of the
// morning's level; nothing is invented when there was no morning level.
import { sniprMissingNote, sniprMeasureNote, SNIPR_NONE_NOTE } from "../../shared/snipr";

test("missing ceiling or floor: names the count, and never invents a level", () => {
  assert.equal(SNIPR_NONE_NOTE, "none within 2% on this expiry");
  assert.equal(sniprMissingNote("floor", 7204, null), SNIPR_NONE_NOTE);
  assert.equal(sniprMissingNote("floor", 7204, { price: null }), SNIPR_NONE_NOTE);
  assert.equal(sniprMissingNote("ceiling", null, { price: 7290 }), SNIPR_NONE_NOTE);
});

test("missing ceiling: this morning's ceiling still overhead is placed against the price", () => {
  assert.equal(sniprMissingNote("ceiling", 7204, { price: 7290, reachedMin: null }),
    "none within 2% on this expiry now · this morning's ceiling 7,290 is 86 points above the price");
});

test("missing floor: a morning floor the price fell through is 'crossed', with the first bar that reached it", () => {
  assert.equal(sniprMissingNote("floor", 7204, { price: 7211, reachedMin: 11 * 60 + 40 }),
    "none within 2% on this expiry now · this morning's floor 7,211 was crossed (first reached in the 5-minute bar starting 11:40 AM ET); it now sits 7 points above the price");
  // Bars not read: crossed is still a fact of the two prices; no time is made up.
  assert.equal(sniprMissingNote("floor", 7204, { price: 7211 }),
    "none within 2% on this expiry now · this morning's floor 7,211 was crossed; it now sits 7 points above the price");
  // A ceiling the price is above is crossed too; afternoon times read in 12-hour form.
  assert.equal(sniprMissingNote("ceiling", 7300, { price: 7290, reachedMin: 13 * 60 + 5 }),
    "none within 2% on this expiry now · this morning's ceiling 7,290 was crossed (first reached in the 5-minute bar starting 1:05 PM ET); it now sits 10 points below the price");
  // Within half a point it is at the price, neither side.
  assert.equal(sniprMissingNote("floor", 7211.2, { price: 7211, reachedMin: 700 }),
    "none within 2% on this expiry now · this morning's floor 7,211 is at the price");
  // A stock-sized price keeps cents.
  assert.equal(sniprMissingNote("floor", 718.4, { price: 720.5 }),
    "none within 2% on this expiry now · this morning's floor 720.50 was crossed; it now sits 2.1 points above the price");
});

test("missing level on option data that is not current: no 'now'", () => {
  assert.equal(sniprMissingNote("ceiling", 7204, { price: 7290 }, false),
    "none within 2% on this expiry · this morning's ceiling 7,290 is 86 points above the price");
  assert.equal(sniprMissingNote("floor", 7204, { price: 7211, reachedMin: 700 }, false),
    "none within 2% on this expiry · this morning's floor 7,211 was crossed (first reached in the 5-minute bar starting 11:40 AM ET); it now sits 7 points above the price");
  assert.equal(sniprMissingNote("floor", 7204, null, false), SNIPR_NONE_NOTE);
  assert.equal(sniprMissingNote("floor", 7204, { price: 7211 }, true), sniprMissingNote("floor", 7204, { price: 7211 }), "current is the default");
});

test("measure note: only when a ceiling or floor is missing, and it names both measures", () => {
  assert.equal(sniprMeasureNote([]), "");
  assert.equal(sniprMeasureNote(["turning point"]), "");
  const both = sniprMeasureNote(["ceiling", "floor"], "bigger");
  assert.equal(both, "No ceiling or floor here means this: on this one expiry, no strike within 2% of the price stands out as one where the model has dealer hedging leaning against moves. The price is on the bigger-swing side of the turning point, where the model has hedging leaning with moves, so such a strike can be absent. The Models tab can draw its own ceiling or floor, a different count (its largest call strike above the price and its largest put strike below it, across the expiries up to 2 days out), so the two tabs can name different levels.");
  // One missing: only that level's count is named.
  assert.equal(sniprMeasureNote(["floor"], "calmer"), "No floor here means this: on this one expiry, no strike within 2% below the price stands out as one where the model has dealer hedging leaning against moves. The Models tab can draw its own floor, a different count (its largest put strike, across the expiries up to 2 days out), so the two tabs can name different levels.");
  assert.equal(sniprMeasureNote(["ceiling", "turning point"]), "No ceiling here means this: on this one expiry, no strike within 2% above the price stands out as one where the model has dealer hedging leaning against moves. The Models tab can draw its own ceiling, a different count (its largest call strike, across the expiries up to 2 days out), so the two tabs can name different levels.");
  for (const s of [both, sniprMeasureNote(["floor"]), sniprMeasureNote(["ceiling"])]) {
    assert.ok(!/\b(buy|sell)\b/i.test(s));
    assert.ok(!s.includes("more than one expiry") && !s.includes("then draws"));
  }
});
