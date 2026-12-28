// The pivot chart's codes in whole words (owner: "A plus, Q-S1, VN2: what does that mean").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pivotName, pivotWords, PIVOT_FAMILIES } from "../../shared/pivotNames";
import { pivotDetails } from "../../shared/pivotFace";

test("every code the server makes has a whole-word name", () => {
  assert.equal(pivotName("Q-S1"), "Quarterly support 1");
  assert.equal(pivotName("M-R3"), "Monthly resistance 3");
  assert.equal(pivotName("M-PP"), "Monthly pivot");
  assert.equal(pivotName("VN2"), "Busy price 2");
  assert.equal(pivotName("SMA200"), "200-day average");
  assert.equal(pivotName("callWall"), "Call wall");
  // Two different levels never share one name.
  assert.notEqual(pivotName("zeroGamma"), pivotName("gammaFlip"));
  const server = readFileSync(new URL("../../server/pivotProjection.ts", import.meta.url), "utf8");
  for (const m of server.matchAll(/label: "([A-Za-z0-9-]+)", source:/g)) assert.notEqual(pivotName(m[1]), m[1], `${m[1]} has no name`);
  assert.ok(PIVOT_FAMILIES.length >= 5);
});

test("the chart prints the names and explains them", () => {
  const c = readFileSync(new URL("../../client/src/components/models/PivotProjection.tsx", import.meta.url), "utf8");
  assert.match(c, /\{pivotName\(lv\.label, lv\.side\)\} · \{lv\.price\.toFixed\(2\)\}/);
  // Every family is explained in the card's Details (shared/pivotFace.ts).
  assert.match(c, /<CardDetails id="pivot-projection"[^>]* lines=\{\[\.\.\.pivotDetails\(data\), \.\.\.record\]\}/);
  const d = pivotDetails({ levels: [], patterns: [] });
  for (const f of PIVOT_FAMILIES) assert.ok(d.includes(`${f.name}: ${f.means}`), f.name);
  // The key stays the code: selection and history are keyed on it.
  assert.match(c, /data-testid=\{`pivot-level-\$\{lv\.label\}`\}/);
});

test("a sentence carrying level codes reads in whole words", () => {
  assert.equal(
    pivotWords("Drifting toward putWall (7300.00, +0.03%) · stacked with M-S2, Q-S2"),
    "Drifting toward Put wall (7300.00, +0.03%) · stacked with Monthly support 2, Quarterly support 2",
  );
  assert.equal(pivotWords("M-PP rejection, closed lower"), "Monthly pivot rejection, closed lower");
  assert.equal(pivotWords("no codes here, SMA200 aside"), "no codes here, 200-day average aside");
  const c = readFileSync(new URL("../../client/src/components/models/PivotProjection.tsx", import.meta.url), "utf8");
  assert.ok(pivotDetails({ levels: [], patterns: [{ message: "Broke above stacked level Q-R3 (7434.88, 3 kinds of level)" }] }).includes("Broke above stacked level Quarterly resistance 3 (7434.88, 3 kinds of level)."));
  assert.match(c, /stackedWith\.map\(\(c\) => pivotName\(c, /);
});

test("the option levels carry the one table's names on either side of the price: a count, never a floor or a ceiling", () => {
  assert.equal(pivotName("putWall", "above"), "Put wall");
  assert.equal(pivotName("putWall", "below"), "Put wall");
  assert.equal(pivotName("putWall"), "Put wall");
  assert.equal(pivotName("callWall", "below"), "Call wall");
  assert.equal(pivotName("callWall", "above"), "Call wall");
  assert.equal(pivotWords("Drifting toward putWall (7314.32, +0.23%)", (c) => (c === "putWall" ? "above" : null)), "Drifting toward Put wall (7314.32, +0.23%)");
});

test("the pivot route passes its turning point once, so it is not counted as agreeing with itself", () => {
  const r = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.ok(!/zeroGamma: gf != null/.test(r));
});

test("the Chart tab's outlook card names its levels too, and the stack-break line counts kinds of level", () => {
  const c = readFileSync(new URL("../../client/src/components/TickerOutlookCard.tsx", import.meta.url), "utf8");
  assert.match(c, /\{pivotName\(l\.label, l\.side\)\}/);
  assert.match(c, /stackedWith\.map\(\(c\) => pivotName\(c, q\.data\?\.pivots\?\.levels\.find\(/, "a stacked level carries its own side, from the full list");
  // The key stays the code.
  assert.match(c, /data-testid=\{`pivot-\$\{l\.label\}`\}/);
  const t = readFileSync(new URL("../../server/tickerOutlook.ts", import.meta.url), "utf8");
  assert.ok(!/zeroGamma: alpha\.positioning\.gammaFlip/.test(t), "one turning point, passed once");
  const p = readFileSync(new URL("../../server/pivotProjection.ts", import.meta.url), "utf8");
  assert.ok(!/stackedWith\.length\} sources\)/.test(p), "the count was one short and counted levels, not kinds");
  assert.match(p, /\$\{brokenUp\.confluence\} kinds of level\)/);
});
