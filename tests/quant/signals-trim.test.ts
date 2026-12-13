// V26: the Signals Today card back toward two screens. What stays in view, and what is one tap away.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { recordSummaryLine } from "../../shared/morningSheet";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const tc = read("client/src/components/TodayCard.tsx");
const i = (x: string) => tc.indexOf(x);

// Straight alpha (owner, 2026-12-08): the three closed sections (the live columns, the full record, this week's
// levels) and the counting notes are now the card's one Details (CardDetails id "today-card"), which is closed by
// default and mounts nothing while closed. The ids that must stay in view are still outside it.
const details = i('<CardDetails id="today-card" lines={detailLines}');

test("in view: the if-then sentence; the morning sheet and its record chip first in the Details, mounted while it is closed", () => {
  // The turning-point sentence is outside the closed Details.
  assert.ok(details > 0);
  assert.ok(i('data-testid="today-sheet-why"') > 0 && i('data-testid="today-sheet-why"') < details);
  // Board E's density (owner, 2026-12-12): the morning sheet, with its one chip of the record, and the two links are
  // the Details' kept blocks: always in the page (their ids too), shown only while the Details is open.
  const kept = tc.slice(details, tc.indexOf("</>}>", details));
  assert.match(tc.slice(details, details + 200), /kept=\{<>/);
  for (const id of ['data-testid="today-morning-sheet"', 'data-testid="today-record-summary"', 'data-testid="today-open-desk"', 'data-testid="today-open-map"']) assert.ok(kept.includes(id), id);
  const cd = read("client/src/components/CardDetails.tsx");
  assert.match(cd, /\{kept != null && <div hidden=\{!open\} className="space-y-1\.5 pt-1" data-testid=\{`card-details-kept-\$\{id\}`\}>\{kept\}<\/div>\}/, "mounted always, hidden while closed");
  // The record chip in view is today's measure with its n; the full line (both measures, never added) is in the Details.
  assert.match(tc, /data-testid="today-record-summary" title=\{recordLine\}>\{recordChip\}<\/p>/);
  assert.match(tc, /symbol === "\$SPX" && recordLine,/);
});

test("one tap away, and not mounted until opened: the live columns, the full record, this week's levels", () => {
  const inside = tc.slice(details, tc.indexOf("</CardDetails>", details));
  for (const id of ['data-testid="today-level-sheet"', "<OptionLevelRecordLine />", '<TodayWeek symbol={symbol} active={active} />']) assert.ok(inside.includes(id), id);
  assert.doesNotMatch(tc, /<QuickDetails /, "one Details per card: no second disclosure on the card");
  const ladder = inside.slice(inside.indexOf('data-testid="today-level-sheet"'), inside.indexOf("<OptionLevelRecordLine />"));
  assert.match(ladder, /today-sheet-\$\{key\}/);
  assert.match(ladder, /data-testid="today-sheet-order"/, "'the order is not a forecast' travels with the columns");
  assert.match(read("client/src/components/CardDetails.tsx"), /\{open && \(/, "closed, so the record and the week's map are not requested");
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
