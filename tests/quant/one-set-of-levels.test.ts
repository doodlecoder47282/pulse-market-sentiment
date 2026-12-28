// Item 3: the same three words must not carry two sets of odds, and a level that differs across tabs says why.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { closeOdds, ONE_ODDS_NOTE } from "../../shared/scenarioRegions";
import { levelScopeText, MODEL_DTE_MAX } from "../../shared/levelScope";
import { pivotDetails } from "../../shared/pivotFace";

// 2026-12-07: this file used to pin two sets of odds told apart by name ("UPPER range 0%" beside "BULL 30%"), the
// range that held the price, and a note explaining the two. The paths now end at the prices the headline odds are
// for (shared/modelPathEnds.ts), so there is one set and each number is named for the close it is the odds of.
// Read live 2026-12-07: price 7,249; priced move 51; a close at or above 7,300 / at or below 7,198.
const probs = { bull: 16, base: 68, bear: 16 };
const targets = { bull: 7300.12, base: 7249.12, bear: 7198.12 };

test("each of the three odds is named for the close it is the odds of, at its path's own end", () => {
  const bull = closeOdds("bull", probs, targets);
  assert.deepEqual([bull.pct, bull.label, bull.rangeText, bull.chip], [16, "UPPER 16%", "7,300 or higher", "16% at or above"]);
  const base = closeOdds("base", probs, targets);
  assert.deepEqual([base.pct, base.label, base.rangeText, base.chip], [68, "BASE 68%", "7,198 to 7,300", "68% in between"]);
  const bear = closeOdds("bear", probs, targets);
  assert.deepEqual([bear.pct, bear.label, bear.rangeText, bear.chip], [16, "LOWER 16%", "7,198 or lower", "16% at or below"]);
  assert.equal(bull.pct + base.pct + bear.pct, 100);
  assert.equal(closeOdds("bull", probs, { bull: 730.01, base: 724.9, bear: 719.8 }).rangeText, "730.01 or higher", "SPY keeps its cents");
});

test("without targets the odds still print, and no price is made up for them", () => {
  assert.deepEqual([closeOdds("bull", probs, null).label, closeOdds("bull", probs, null).rangeText], ["UPPER 16%", ""]);
  assert.equal(closeOdds("base", probs, { bull: 7300 }).rangeText, "");
});

test("the note says there is one set of odds and what each is for, without calling any a forecast", () => {
  assert.match(ONE_ODDS_NOTE, /^One set of odds, each for the price its path ends at\./);
  assert.match(ONE_ODDS_NOTE, /UPPER: a close at or above the upper path's end, one expected move above the current price\./);
  assert.match(ONE_ODDS_NOTE, /BASE: a close between the two, which is where an unchanged close lands\./);
  assert.match(ONE_ODDS_NOTE, /The levels on the chart are marked lines, not path ends\./);
  assert.doesNotMatch(ONE_ODDS_NOTE, /\bwill\b|forecast|halfway/);
});

test("each panel states which expiries its levels add up, and the Models limits match the server", () => {
  assert.equal(levelScopeText("models", "daily"), "These levels add up every expiry within 2 days, so they differ from other tabs. The Today card on Signals uses the nearest expiry only.");
  assert.match(levelScopeText("models", "quarterly"), /within 100 days/);
  assert.match(levelScopeText("models", "unknown"), /inside this view's limit/);
  assert.equal(levelScopeText("today"), levelScopeText("odteMap"));
  assert.match(levelScopeText("today"), /nearest expiry only\. The daily and weekly SPX models on the Models tab use the same ceiling, floor and turning point[\s\S]*The monthly model and the chain audit add up more expiries/);
  assert.match(levelScopeText("chainAudit"), /Each column adds up its own group of expiries/);
  assert.match(levelScopeText("pivotProjection"), /this chart's own options \(S&P 500 options on SPX, SPY's on SPY\), every expiry within 45 days, not the nearest-expiry map/);
  const models = readFileSync(new URL("../../server/models.ts", import.meta.url), "utf8");
  for (const [h, d] of Object.entries(MODEL_DTE_MAX)) assert.match(models, new RegExp(`\\b${h}: ${d},`), `server DTE_MAX.${h} is ${d}`);
});

test("the Models tab no longer prints 'BULL region' / 'BEAR region' for range odds, and every panel carries its scope line", () => {
  const read = (f: string) => readFileSync(new URL(`../../client/src/components/${f}`, import.meta.url), "utf8");
  const m = read("ModelsPanel.tsx");
  assert.doesNotMatch(m, /BULL region|BEAR region|BASE region \{|MIDDLE region \{/);
  assert.match(m, /<RailRow label=\{ro\.bear\.label\} value=\{ro\.bear\.rangeText\}/);
  assert.match(m, /bear: closeOdds\("bear", probs, a\.scenarioTargets\),/, "the rail's odds are the audit's, at the audit's targets");
  assert.match(m, /data-testid="models-scenario-bear">\{bear\}/);
  assert.match(m, /data-testid="models-one-odds-note">\{ONE_ODDS_NOTE\}/);
  assert.doesNotMatch(m, /rangeOdds|TWO_ODDS_NOTE|HOLDS_PRICE_TAG|UPPER range|LOWER range/, "the second set of odds is gone");
  assert.match(m, /data-testid="models-headline-odds"/);
  assert.match(m, /data-testid="close-chip-odds-bear">\{chipOdds\("bear"\)\}/);
  assert.match(m, /<LevelScopeNote panel="models" horizon=\{horizon\.horizon\}/);
  {
    // The scope line sits in the card's "how these levels are counted" details, inside the branch that draws the levels.
    const tc = read("TodayCard.tsx");
    const levels = tc.slice(tc.indexOf("{!priced ? ("), tc.indexOf("{priced && symbol === \"$SPX\" && ("));
    assert.ok(levels.indexOf('data-testid="today-about"') > 0 && levels.indexOf('<LevelScopeNote panel="today" />') > levels.indexOf('data-testid="today-about"'), "no scope line when there are no levels to scope");
    assert.equal(tc.split('<LevelScopeNote panel="today" />').length - 1, 1);
  }
  assert.match(read("ChainAudit.tsx"), /<LevelScopeNote panel="chainAudit" \/>/);
  assert.match(read("OdteMapCard.tsx"), /<LevelScopeNote panel="odteMap" \/>/);
  // The pivot card's scope line is in its Details (40 words on its face), and only when it has option levels.
  assert.match(read("models/PivotProjection.tsx"), /lines=\{pivotDetails\(data\)\}/);
  const scope = levelScopeText("pivotProjection");
  assert.ok(pivotDetails({ levels: [], patterns: [] }).includes(scope));
  assert.ok(!pivotDetails({ levels: [], patterns: [], gammaWallsReason: "not read for QQQ" }).includes(scope));
});
