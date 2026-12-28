// Models view: the legend, the hand-set table and the note on what the odds are for open on request.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";


test("Models view: the legend, the hand-set table and the note on the odds open on request; the read and the summary stay in view", () => {
  const m = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.match(m, /<details className="rounded border border-border\/30 bg-muted\/10 px-2 py-1\.5" data-testid="models-level-legend">/, "the legend starts closed");
  const i = (x: string) => m.indexOf(x);
  assert.ok(i('testId="mm-matrix-plain"') < i('data-testid="mm-matrix-details"') && i("{matrixHere(mm.currentRegime") < i('data-testid="mm-matrix-details"'));
  assert.ok(i('data-testid="mm-matrix"') > i('data-testid="mm-matrix-details"') && i("{matrixSummary(here)}") > i("</details>", i('data-testid="mm-matrix"')), "the table is inside; the summary line is outside");
  // 2026-12-07: one set of odds now (the paths end at the prices the odds are for), so the note says what each is for.
  assert.match(m, /<summary[^>]*>What each of the three odds is for<\/summary>\s*<div data-testid="models-one-odds-note">\{ONE_ODDS_NOTE\}<\/div>/);
  assert.doesNotMatch(m, /two sets of odds|TWO_ODDS_NOTE/);
});
