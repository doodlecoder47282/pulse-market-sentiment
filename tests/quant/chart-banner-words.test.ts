// The chart's gamma strip and level lines use the site's plain words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chartRegimeLabel, chartRegimeNote, CHART_LEVEL_WORDS, gammaSizeNote, maxPainName } from "../../shared/chartBannerWords";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("each of the four gamma states has its own short badge and note; the two model readings say they are a model", () => {
  const states = ["positive", "negative", "neutral", "unknown"] as const;
  assert.equal(new Set(states.map(chartRegimeLabel)).size, 4);
  assert.equal(new Set(states.map(chartRegimeNote)).size, 4);
  for (const st of states) assert.ok(chartRegimeLabel(st).length <= 20, "the badge cannot wrap, so it stays short");
  assert.equal(chartRegimeNote("positive"), "model: dealer hedging leans against moves");
  assert.equal(chartRegimeNote("negative"), "model: dealer hedging adds to moves");
  for (const st of states) assert.doesNotMatch(chartRegimeLabel(st) + chartRegimeNote(st), /POS GAMMA|NEG GAMMA|mean-revert|breakout/);
});

test("level names are the site's words and each carries a note saying what the number is", () => {
  assert.equal(CHART_LEVEL_WORDS.callWall.label, "Call wall");
  assert.equal(CHART_LEVEL_WORDS.putWall.label, "Put wall");
  assert.equal(CHART_LEVEL_WORDS.zeroGamma.label, "Turning point");
  // The walls are one-sided: call gamma at or above the price, put gamma below it (gexByStrikeFromChain).
  assert.match(CHART_LEVEL_WORDS.callWall.note, /at or above the price with the most call gamma/);
  assert.match(CHART_LEVEL_WORDS.putWall.note, /below the price with the most put gamma/);
  // Max pain is nearest-expiry on SPY and all expiries to 45 days elsewhere: the note must be true of both.
  assert.doesNotMatch(CHART_LEVEL_WORDS.maxPain.note, /expiring|today/);
});

test("a gamma size is dollars per 1% move, and nothing is shown when there is none", () => {
  assert.equal(gammaSizeNote(112_400_000), "$112M per 1% move");
  assert.equal(gammaSizeNote(-2_300_000_000), "$2.3B per 1% move");
  assert.equal(gammaSizeNote(400_000), "under $1M per 1% move");
  assert.equal(gammaSizeNote(0), null);
  assert.equal(gammaSizeNote(undefined), null);
  assert.equal(gammaSizeNote(NaN), null);
});

test("the strip and the drawn lines no longer use the shorthand", () => {
  const b = read("client/src/components/GammaContextBanner.tsx");
  assert.doesNotMatch(b, /POS GAMMA|NEG GAMMA|0γ flip|regime pivot|expiry gravity|Net GEX|overlay stripped/);
  assert.match(b, /data-testid="gamma-banner-regime-note"/, "the model sentence is wrapping text, not inside the badge");
  assert.match(b, /data-testid="gamma-banner-about"/);
  assert.doesNotMatch(read("client/src/components/chart/ChartPriceCard.tsx"), /Gamma walls \(/);
  assert.match(b, /data-testid=\{`gamma-pill-\$\{id\}`\}/, "test ids do not depend on the wording");
  const c = read("client/src/components/CandlestickChart.tsx");
  assert.doesNotMatch(c, /CALL WALL \{|PUT WALL \{|0γ \{|MP \{/);
  assert.match(c, /\{CHART_LEVEL_WORDS\.callWall\.line\} \{formatPriceAxis\(gamma\.callWall\)\}/);
  assert.match(c, /\{CHART_LEVEL_WORDS\.zeroGamma\.line\} \{formatPriceAxis\(gamma\.zeroGamma\)\}/);
});

test("max pain is named by the expiries it counts: SPY's nearest expiry is not the pooled 45-day one", () => {
  assert.equal(maxPainName("nearest"), "Expiry max pain");
  assert.equal(maxPainName("pooled"), "Max pain");
  assert.equal(maxPainName(null), "Max pain");
});

test("the second chart engine's lines use the same names", () => {
  const l = read("client/src/components/LightweightCandlestick.tsx");
  assert.doesNotMatch(l, /`Call Wall |`Put Wall |`0γ /);
  assert.match(l, /`\$\{CHART_LEVEL_WORDS\.callWall\.label\} \$\{gamma\.callWall\.toFixed\(0\)\}`/);
  assert.match(l, /`\$\{CHART_LEVEL_WORDS\.zeroGamma\.label\} \$\{gamma\.zeroGamma\.toFixed\(0\)\}`/);
});
