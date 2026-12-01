// The chart's gamma strip and level lines use the site's plain words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chartRegimeLabel, CHART_LEVEL_WORDS, gammaSizeNote } from "../../shared/chartBannerWords";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("each of the four gamma states has its own line, and the two model readings say they are a model", () => {
  const all = (["positive", "negative", "neutral", "unknown"] as const).map(chartRegimeLabel);
  assert.equal(new Set(all).size, 4);
  assert.match(chartRegimeLabel("positive"), /model: dealer hedging leans against moves/);
  assert.match(chartRegimeLabel("negative"), /model: dealer hedging adds to moves/);
  assert.match(chartRegimeLabel("neutral"), /no read/);
  assert.equal(chartRegimeLabel("unknown"), "Gamma sign unknown");
  for (const l of all) assert.doesNotMatch(l, /POS GAMMA|NEG GAMMA|mean-revert|breakout/);
});

test("level names are the site's words and each carries a note saying what the number is", () => {
  assert.equal(CHART_LEVEL_WORDS.callWall.label, "Ceiling");
  assert.equal(CHART_LEVEL_WORDS.putWall.label, "Floor");
  assert.equal(CHART_LEVEL_WORDS.zeroGamma.label, "Turning point");
  for (const w of Object.values(CHART_LEVEL_WORDS)) assert.ok(w.note.length > 10);
});

test("a gamma size is shown without a currency sign, and not at all when there is none", () => {
  assert.equal(gammaSizeNote(112_400_000), "112M gamma");
  assert.equal(gammaSizeNote(-2_300_000_000), "2.3B gamma");
  assert.equal(gammaSizeNote(400_000), "under 1M gamma");
  assert.equal(gammaSizeNote(0), null);
  assert.equal(gammaSizeNote(undefined), null);
  assert.equal(gammaSizeNote(NaN), null);
});

test("the strip and the drawn lines no longer use the shorthand", () => {
  const b = read("client/src/components/GammaContextBanner.tsx");
  assert.doesNotMatch(b, /POS GAMMA|NEG GAMMA|0γ flip|regime pivot|expiry gravity|Net GEX|overlay stripped/);
  assert.match(b, /data-testid=\{`gamma-pill-\$\{id\}`\}/, "test ids do not depend on the wording");
  const c = read("client/src/components/CandlestickChart.tsx");
  assert.doesNotMatch(c, /CALL WALL \{|PUT WALL \{|0γ \{|MP \{/);
  assert.match(c, /CEILING \{formatPriceAxis\(gamma\.callWall\)\}/);
  assert.match(c, /TURNING PT \{formatPriceAxis\(gamma\.zeroGamma\)\}/);
});

test("the second chart engine's lines use the same names", () => {
  const l = read("client/src/components/LightweightCandlestick.tsx");
  assert.doesNotMatch(l, /`Call Wall |`Put Wall |`0γ /);
  assert.match(l, /`Ceiling \$\{gamma\.callWall\.toFixed\(0\)\}`/);
  assert.match(l, /`Turning point \$\{gamma\.zeroGamma\.toFixed\(0\)\}`/);
});
