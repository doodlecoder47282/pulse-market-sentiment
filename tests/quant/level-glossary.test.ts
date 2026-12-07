import { test } from "node:test";
import assert from "node:assert/strict";
import { defineLevel, definedLevelNames } from "../../shared/levelGlossary";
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
  assert.equal(defineLevel("magnet")?.name, "MAGNET");
  assert.equal(defineLevel("TURNING POINT TO TIME-DECAY FLIP")?.name, "FLIP ZONE");   // a band, not the turning point itself
  assert.match(defineLevel("top of the priced move")!.not, /two sessions in five/);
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
