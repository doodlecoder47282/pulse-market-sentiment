// tests/quant/view-odds.test.ts: one rule for the model's Lower / Base / Upper odds (shared/viewOdds.ts). A grid the boards
// set aside as too narrow prints no odds anywhere: not in the headline, the rail, the chart, its chips or the Discord card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { GRID_NARROW_WHY, HAND_SET_WHY, viewOdds } from "../../shared/viewOdds.ts";
import { gridChecked } from "../../shared/weekBoard.ts";
import { closeOdds } from "../../shared/scenarioRegions.ts";
import { oddsPlainNote, scenarioLine } from "../../shared/modelChartWords.ts";
import { dailyCardHeader } from "../../server/dailyCardHeader.ts";

const probs = { bull: 29, base: 28, bear: 43 };
const narrow = [{ k: 7100, p: 0.43 }, { k: 7421, p: 0.58 }, { k: 7622, p: 0.71 }];
const wide = [{ k: 6900, p: 0.04 }, { k: 7100, p: 0.2 }, { k: 7421, p: 0.5 }, { k: 7622, p: 0.8 }, { k: 7900, p: 0.97 }];
const audit = (points: typeof wide | null, src = "risk-neutral-implied") => ({ scenarioProb: probs, scenarioProbSource: src, impliedCdfGrid: points ? { expiry: "2027-03-19", points } : null });

test("a grid the boards set aside gives no odds; every other read is as it was", () => {
  assert.deepEqual(viewOdds(audit(narrow)), { probs: null, source: null, why: GRID_NARROW_WHY });
  assert.equal(gridChecked({ cdf: { expiry: null, points: narrow }, oddsWhy: null }).oddsWhy, GRID_NARROW_WHY, "the boards' own rule");
  assert.deepEqual(viewOdds(audit(wide)), { probs, source: "risk-neutral-implied", why: null });
  assert.deepEqual(viewOdds(audit(null)), { probs, source: "risk-neutral-implied", why: null }, "an older build without the grid");
  assert.deepEqual(viewOdds(audit(null, "hand-set-heuristic")), { probs: null, source: null, why: HAND_SET_WHY }, "a hand-set split is never shown as odds");
  assert.equal(viewOdds(null).probs, null);
});

test("with no odds each place says so and prints no percent", () => {
  const o = viewOdds(audit(narrow));
  for (const kind of ["bull", "base", "bear"] as const) {
    const c = closeOdds(kind, o.probs, { bull: 7885, base: 7446, bear: 7007 });
    assert.equal(c.pct, null); assert.equal(c.chip, "odds not read"); assert.ok(!/%|null|undefined/.test(c.label + c.rangeText));
    const line = scenarioLine({ kind, spot: 7446, target: 7446, bullEnd: 7885, bearEnd: 7007, move: 439, moveSource: "implied-atm", horizon: "quarterly", pct: null, oddsSource: null, pTouch: 0.5 });
    assert.match(line, /odds not read/); assert.ok(!/%|hand-set|option prices imply/.test(line), line);
  }
  const note = oddsPlainNote({ source: null, why: o.why, targets: { bull: 7885, bear: 7007 } }).lines.join(" ");
  assert.match(note, /^Odds not read: the option grid is too narrow/); assert.ok(!/These odds are/.test(note), note);
  assert.equal(dailyCardHeader(audit(narrow) as any, null, null).scen, null);
});

test("no file reads the raw odds past the rule", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  const files = ["client/src/components/ModelsPanel.tsx", "server/discordBatcaveCard.ts", "server/dailyCardHeader.ts",
    ...readdirSync(new URL("../../client/src/components/models", import.meta.url)).map((f) => `client/src/components/models/${f}`)];
  for (const f of files) assert.ok(!/\.scenarioProb\b(?!:)/.test(read(f)), `${f} reads scenarioProb without viewOdds`);
});
