// Models view: the legend, the hand-set table and the two-odds note open on request.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";


test("Models view: the legend, the hand-set table and the two-odds note open on request; the read and the summary stay in view", () => {
  const m = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.match(m, /<details className="rounded border border-border\/30 bg-muted\/10 px-2 py-1\.5" data-testid="models-level-legend">/, "the legend starts closed");
  const i = (x: string) => m.indexOf(x);
  assert.ok(i('testId="mm-matrix-plain"') < i('data-testid="mm-matrix-details"') && i("YOU ARE HERE:") < i('data-testid="mm-matrix-details"'));
  assert.ok(i('data-testid="mm-matrix"') > i('data-testid="mm-matrix-details"') && i("{mm.notes.summary}") > i("</details>", i('data-testid="mm-matrix"')), "the table is inside; the summary line is outside");
  assert.match(m, /<summary[^>]*>Why this tab shows two sets of odds<\/summary>\s*<div data-testid="models-two-odds-note">\{TWO_ODDS_NOTE\}<\/div>/);
});
