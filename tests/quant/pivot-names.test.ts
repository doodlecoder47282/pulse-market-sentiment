// The pivot chart's codes in whole words (owner: "A plus, Q-S1, VN2: what does that mean").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pivotName, PIVOT_FAMILIES } from "../../shared/pivotNames";

test("every code the server makes has a whole-word name", () => {
  assert.equal(pivotName("Q-S1"), "Quarterly support 1");
  assert.equal(pivotName("M-R3"), "Monthly resistance 3");
  assert.equal(pivotName("M-PP"), "Monthly pivot");
  assert.equal(pivotName("VN2"), "Busy price 2");
  assert.equal(pivotName("SMA200"), "200-day average");
  assert.equal(pivotName("callWall"), "45-day ceiling");
  // Two different levels never share one name.
  assert.notEqual(pivotName("zeroGamma"), pivotName("gammaFlip"));
  const server = readFileSync(new URL("../../server/pivotProjection.ts", import.meta.url), "utf8");
  for (const m of server.matchAll(/label: "([A-Za-z0-9-]+)", source:/g)) assert.notEqual(pivotName(m[1]), m[1], `${m[1]} has no name`);
  assert.ok(PIVOT_FAMILIES.length >= 5);
});

test("the chart prints the names and explains them", () => {
  const c = readFileSync(new URL("../../client/src/components/models/PivotProjection.tsx", import.meta.url), "utf8");
  assert.match(c, /\{pivotName\(lv\.label\)\} · \{lv\.price\.toFixed\(2\)\}/);
  assert.match(c, /data-testid="pivot-names-legend"/);
  // The key stays the code: selection and history are keyed on it.
  assert.match(c, /data-testid=\{`pivot-level-\$\{lv\.label\}`\}/);
});
