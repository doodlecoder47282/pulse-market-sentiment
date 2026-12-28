import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { defineLevel, definedLevelNames, levelLabelParts } from "../../shared/levelGlossary";
import { plainLevelName } from "../../shared/plainLevelName";
import { heatMarkShort } from "../../shared/tickerHeatmap";
import { MODEL_LEVEL_WORDS } from "../../shared/modelLevelWords";

test("every level tag on the Models chart has a definition, with the chart's own sentence", () => {
  for (const w of Object.values(MODEL_LEVEL_WORDS)) {
    const d = defineLevel(w.tag);
    assert.ok(d, w.tag);
    assert.equal(d!.means, w.means);
    assert.ok(d!.from.length > 20 && d!.not.length > 20, w.tag);
  }
});

test("names are found however they are cased or spaced, and through their aliases", () => {
  assert.equal(defineLevel("ceiling")?.name, "CEILING");
  assert.equal(defineLevel("  Turning   Point ")?.name, "TURNING POINT");
  assert.equal(defineLevel("CEILING ABOVE")?.name, "CEILING");
  assert.equal(defineLevel("floor below")?.name, "FLOOR");
  assert.equal(defineLevel("TURNING POINT (no time-decay flip found)")?.name, "TURNING POINT");
  assert.equal(defineLevel("magnet")?.name, "CLOSE MAGNET", "the short form opens the level it is short for");
  assert.equal(defineLevel("pin level")?.name, "CLOSE MAGNET", "the earlier name");
  assert.equal(defineLevel("TURNING POINT TO TIME-DECAY FLIP")?.name, "FLIP ZONE");   // a band, not the turning point itself
  assert.match(defineLevel("top of the priced move")!.not, /^Priced, not counted: at this price options imply about a 2 in 5 chance of the session ending outside that move\. .*yardstick, not a limit\.$/);
});

test("an unknown name has no definition rather than a made-up one", () => {
  assert.equal(defineLevel("SOMETHING ELSE"), null);
  assert.equal(defineLevel(""), null);
  assert.equal(defineLevel(null), null);
});

test("every definition says where the number comes from and what it is not; none claims a promise", () => {
  for (const n of definedLevelNames()) {
    const d = defineLevel(n)!;
    for (const s of [d.means, d.from, d.not]) assert.ok(/[.]$/.test(s), `${n}: ${s}`);
    assert.doesNotMatch(`${d.means} ${d.from}`, /\b(will|guarantee|always)\b/i, n);
  }
});

test("Heatseeker's own levels are defined as that screen computes them, and are kept apart from the ceiling and floor", () => {
  const above = defineLevel("Largest calming level above")!, below = defineLevel("Largest bigger-swing level below")!;
  assert.equal(above.name, "CALMING ABOVE");
  assert.match(above.from, /at or above the price where that figure is largest and above zero/);
  assert.match(above.from, /within 5% of the price for an expiry today or tomorrow, 7% for one up to two weeks out and 10% beyond that/);
  assert.match(above.not, /not the ceiling on the Signals card/);
  assert.match(below.from, /at or below the price where that figure is furthest below zero/);
  assert.match(below.not, /not the floor on the Signals card/);
  // The four band kinds, by the chip's own word.
  for (const chip of ["PIN", "EXHAUST", "ACCEL", "FLIP"]) {
    const d = defineLevel(`${chip} band`);
    assert.ok(d, chip);
    assert.match(d!.from, /hedging size 45, today's volume 25, open contracts 15, time-decay pull 15/);
    assert.match(d!.from, /at least 22/);
    assert.match(d!.not, /volume alone/);
  }
  assert.match(defineLevel("pin band")!.means, /within 0\.05%/);
  assert.match(defineLevel("flip band")!.from, /less than 0\.1% of the price apart/);
  assert.match(defineLevel("accel band")!.means, /adds to moves/);
  // The chip words alone are not level names: "PIN" by itself stays undefined.
  assert.equal(defineLevel("PIN"), null);
  assert.equal(defineLevel("EXHAUST"), null);
});

test("a level-board label is split into names, each defined or left plain, and reads as before", () => {
  const one = levelLabelParts("wall above");
  assert.deepEqual(one, [{ lead: "ceiling above", tail: "", name: "CEILING" }]);
  assert.deepEqual(levelLabelParts("pin + magnet below").map((p) => [p.lead, p.name]), [["close magnet", "CLOSE MAGNET"], ["floor below", "FLOOR"]]);
  const mixed = levelLabelParts("pivot S1 7,152 + pin 7,150 + gamma flip 7,150.5 + straddle high 7,201");
  assert.deepEqual(mixed.map((p) => [p.lead, p.tail, p.name]), [
    ["support from yesterday's pivot (S1)", " 7,152", null],
    ["close magnet", " 7,150", "CLOSE MAGNET"],
    ["turning point", " 7,150.5", "TURNING POINT"],
    ["top of the priced move", " 7,201", "TOP OF THE PRICED MOVE"],
  ]);
  for (const label of ["wall above", "pin + magnet below", "pivot S1 7,152 + pin 7,150 + wall above 7,150", "prior-day high", "20-session high", "day high (quote) 512.30 + straddle low 512.10", "pivot R1"]) {
    assert.equal(levelLabelParts(label).map((p) => p.lead + p.tail).join(" + "), plainLevelName(label), label);
  }
  // Defined since 2026-12-07: the Models chart draws the same 20-session high (shared/levelDerivation.ts RECENT_LEVEL_DEFS).
  assert.deepEqual(levelLabelParts("20-session high"), [{ lead: "20-session high", tail: "", name: "20-SESSION HIGH" }]);
  assert.deepEqual(levelLabelParts(""), []);
  assert.deepEqual(levelLabelParts(null), []);
});

test("the gamma map's narrow-screen mark is short, and never wider than the word that set the column", () => {
  assert.equal(heatMarkShort("turning point"), "turn pt");
  assert.ok(heatMarkShort("turning point").length <= "turning".length, "no longer than the word that set the column's narrowest width before");
  // The chip must not wrap, since the short form has a space.
  assert.match(readFileSync(new URL("../../client/src/components/TickerHeatmapCard.tsx", import.meta.url), "utf8"), /mr-1 whitespace-nowrap rounded border px-1 font-sans text-\[10px\]/);
  for (const w of ["calming above", "swing below"]) {
    assert.ok(heatMarkShort(w).length <= "turning".length && w.startsWith(heatMarkShort(w)), w);
    assert.ok(defineLevel(w), w);
  }
  assert.ok(defineLevel("turning point"), "the full name is what the definition is looked up by");
});

// The Models fallback ceiling and floor (seen live at 12:51 PM ET on Monday, December 7, 2026: Signals named
// neither, Models drew its own under the plain names). The fallback carries a tag and its own definition.
import { modelLevelIsOwn, modelLevelTagFor, modelOwnWindowWords, MODEL_OWN_TAG } from "../../shared/modelLevelWords";

test("a fallback ceiling or floor is tagged as the model's own count; a Signals level is not", () => {
  const src = { own: ["floor"] };
  assert.equal(modelLevelTagFor("callWall", src), "CEILING");
  assert.equal(modelLevelTagFor("putWall", src), "PUT WALL · model's own count");
  assert.equal(modelLevelTagFor("callWall", { own: ["ceiling", "floor"] }), `CALL WALL · ${MODEL_OWN_TAG}`);
  // Only a ceiling or a floor is ever tagged, and only on a view that takes the Signals levels.
  assert.equal(modelLevelTagFor("zeroGamma", { own: ["turning point", "ceiling"] }), "TURNING POINT");
  assert.equal(modelLevelTagFor("putWall", null), "PUT WALL");
  assert.equal(modelLevelTagFor("putWall", undefined), "PUT WALL");
  assert.equal(modelLevelIsOwn("putWall", { own: [] }), false);
  assert.equal(modelLevelIsOwn("dominantMag", { own: ["floor"] }), false);
});

test("the tagged names have their own definition, which says how the count differs from the Signals card's", () => {
  for (const [kind, word] of [["callWall", "ceiling"], ["putWall", "floor"]] as const) {
    const d = defineLevel(modelLevelTagFor(kind, { own: [word] }));
    assert.ok(d, kind);
    assert.equal(d!.name, `${kind === "callWall" ? "CALL WALL" : "PUT WALL"} · MODEL'S OWN COUNT`);
    assert.match(d!.from, /up to 2 days out on the daily view, up to 7 on the weekly/);
    assert.match(d!.not, new RegExp(`It is not the Signals ${word}\\.`));
    assert.match(d!.not, /single expiry/);
    assert.doesNotMatch(`${d!.means} ${d!.from} ${d!.not}`, /\b(buy|sell)\b/i);
  }
  // The plain names keep the plain definition.
  assert.equal(defineLevel("CEILING")?.name, "CEILING");
});

test("the model's own window is named by the view it stands in for", () => {
  assert.equal(modelOwnWindowWords("today"), "the expiries up to 2 days out");
  assert.equal(modelOwnWindowWords("week"), "the expiries up to 7 days out");
});
