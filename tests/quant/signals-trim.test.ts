// V26: the Signals Today card back toward two screens. What stays in view, and what is one tap away.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { recordSummaryLine } from "../../shared/morningSheet";

const tc = readFileSync(new URL("../../client/src/components/TodayCard.tsx", import.meta.url), "utf8");
const i = (x: string) => tc.indexOf(x);

test("in view: the if-then sentence, the morning sheet, and one line of the record with its counts", () => {
  // The turning-point sentence is outside the closed section.
  assert.ok(i('data-testid="today-sheet-why"') > 0 && i('data-testid="today-sheet-why"') < i('<QuickDetails id="today-now-ladder"'));
  assert.ok(i('data-testid="today-morning-sheet"') < i('<QuickDetails id="today-now-ladder"'));
  assert.ok(i('data-testid="today-record-summary"') < i('<QuickDetails id="today-record"'));
});

test("one tap away, and not mounted until opened: the live columns, the full record, this week's levels", () => {
  for (const id of ["today-now-ladder", "today-record", "today-week"]) assert.match(tc, new RegExp(`<QuickDetails id="${id}" label="[^"]+" startClosed>`), id);
  const ladder = tc.slice(i('<QuickDetails id="today-now-ladder"'), i('<QuickDetails id="today-record"'));
  assert.match(ladder, /today-sheet-\$\{key\}/);
  assert.match(ladder, /data-testid="today-sheet-order"/, "'the order is not a forecast' travels with the columns");
  const week = tc.slice(i('<QuickDetails id="today-week"'));
  assert.match(week, /<TodayWeek symbol=\{symbol\} active=\{active\} \/>/, "closed, so the week's map is not requested");
  assert.doesNotMatch(tc, /h-2\.5 rounded-full bg-gradient-to-r/, "the position bar is gone");
  assert.doesNotMatch(tc, /gammaLine/);
});

test("the record summary names both measures with their counts, never adds them, and says when it is too few", () => {
  const cur = { measure: "open interest alone", record: { sessions: 2, total: { touches: 3, held: 1, broke: 1, neither: 1 } } };
  const old = { measure: "open interest plus a quarter of the day's volume", record: { sessions: 8, total: { touches: 9, held: 1, broke: 7, neither: 1 } } };
  assert.equal(recordSummaryLine(cur, old),
    "How these levels have done: 2 sessions counted on open interest alone, 3 levels reached: 1 held, 1 broke, 1 neither; 8 sessions counted on open interest plus a quarter of the day's volume, 9 levels reached: 1 held, 7 broke, 1 neither. Too few to read as a rate.");
  assert.doesNotMatch(recordSummaryLine(cur, old), /10 sessions|12 levels|%/);
  const none = { measure: "open interest alone", record: { sessions: 1, total: { touches: 0, held: 0, broke: 0, neither: 0 } } };
  assert.equal(recordSummaryLine(none, null), "How these levels have done: 1 session counted on open interest alone, no level reached yet. Too few to read as a rate.");
  const big = { measure: "open interest alone", record: { sessions: 30, total: { touches: 41, held: 15, broke: 20, neither: 6 } } };
  assert.doesNotMatch(recordSummaryLine(big, null), /Too few/);
  assert.equal(recordSummaryLine(null, null), "Record of these levels: not read just now.");
  assert.equal(recordSummaryLine(null, null, true), "Reading the record of these levels…");
  assert.equal(recordSummaryLine(cur, null, false, true), "Record of these levels: not read just now.");
  assert.equal(recordSummaryLine({ measure: "x", record: { sessions: 0 } }, null), "Record of these levels: no finished session read yet.");
});
