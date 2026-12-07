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

test("the record summary names both measures with their counts, never adds them, and says when today's is too few", () => {
  const cur = { measure: "open interest alone", record: { sessions: 2, total: { touches: 4, held: 1, broke: 1, neither: 1, ungraded: 1 } } };
  const old = { measure: "open interest plus a quarter of the day's volume", record: { sessions: 8, total: { touches: 29, held: 11, broke: 17, neither: 1, ungraded: 0 } } };
  assert.equal(recordSummaryLine(cur, old),
    "How these levels have done: 2 sessions counted on open interest alone, a level was reached 4 times: 1 held, 1 broke, 1 neither, 1 not graded; 8 sessions counted on open interest plus a quarter of the day's volume, a level was reached 29 times: 11 held, 17 broke, 1 neither. On today's measure, too few to read as a rate.");
  assert.doesNotMatch(recordSummaryLine(cur, old), /10 sessions|33 times|%/);
  const none = { measure: "open interest alone", record: { sessions: 1, total: { touches: 0, held: 0, broke: 0, neither: 0 } } };
  assert.equal(recordSummaryLine(none, null), "How these levels have done: 1 session counted on open interest alone, no level reached yet. On today's measure, too few to read as a rate.");
  const one = { measure: "open interest alone", record: { sessions: 1, total: { touches: 1, held: 0, broke: 0, neither: 1 } } };
  assert.match(recordSummaryLine(one, null), /a level was reached 1 time: 0 held, 0 broke, 1 neither\./);
  const big = { measure: "open interest alone", record: { sessions: 30, total: { touches: 41, held: 15, broke: 20, neither: 6 } } };
  assert.doesNotMatch(recordSummaryLine(big, null), /too few/i);
  assert.equal(recordSummaryLine(null, null), "Record of these levels: not read just now.");
  assert.equal(recordSummaryLine(null, null, true), "Reading the record of these levels…");
  assert.equal(recordSummaryLine(cur, null, false, true), "Record of these levels: not read just now.");
  assert.equal(recordSummaryLine({ measure: "x", record: { sessions: 0 } }, null), "Record of these levels: no finished session read yet.");
});

test("the one-line read shows whenever the plan has a path, with or without a turning point; the longer steps are one tap away", () => {
  assert.match(tc, /\{plan\.path\.length > 0 && <p className="text-sm leading-snug" data-testid="today-sheet-why">\{read\}<\/p>\}/);
  assert.match(tc, /const read = signalRead\(\{\s*price: spot, turningPoint: flip, side: m\.band\.atSpot === "long" \? "calmer" : m\.band\.atSpot === "short" \? "bigger" : null,\s*stale: state === "ok" \? null : state === "stale" \? "held" : "last_session",\s*\}\);/);
  assert.match(tc, /current: state === "ok",\s*staleKind: state === "stale" \? "held" : "last_session",/, "SNIPR and the read line judge 'not current' the same way");
  assert.match(tc, /\{plan\.path\.map\(\(line, i\) => <li key=\{i\}>\{line\}<\/li>\)\}/, "every step of the plan is still on the card");
  assert.doesNotMatch(tc, /flip != null && plan\.path\.length > 0 && <p/);
});
