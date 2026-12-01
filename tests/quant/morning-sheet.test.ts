// The morning sheet: the day's first levels, left as they were, with what happened at each and its record.
import { test } from "node:test";
import assert from "node:assert/strict";
import { morningSheet, recordLine, firstMinuteAfter, MORNING_RECORD_MIN_TOUCHES, type MorningLevels, type PathBar } from "../../shared/morningSheet";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";

const TAKEN = etWallToEpochMs("2026-12-01", 9 * 60 + 31) + 20_000; // 9:31:20 AM
const M: MorningLevels = {
  takenAtMs: TAKEN, chainAsOfMs: TAKEN - 5_000, spot: 7372, weightingKind: "open_interest",
  ceiling: 7400, floor: 7360, turningPoint: 7339,
  beyondAbove: { level: 7425, name: "smaller ceiling" }, beyondBelow: { level: 7330, name: "bottom of the priced move" },
};
const bar = (h: number, m: number, low: number, high: number, close = (low + high) / 2): PathBar => ({ min: h * 60 + m, low, high, close });

test("the heading says when the levels were taken and where the index was", () => {
  const s = morningSheet(M, { spot: 7402, path: [] }, null);
  assert.equal(s.state, "ok");
  assert.equal(s.heading, "Today's morning levels, taken 9:31 AM ET with the index at 7,372");
  const late = morningSheet({ ...M, chainAsOfMs: etWallToEpochMs("2026-12-01", 9 * 60 + 28) }, { spot: 7402, path: [] }, null);
  assert.equal(late.heading, "Today's morning levels, taken 9:31 AM ET with the index at 7,372, from option data read 9:28 AM ET");
});

test("rows are in price order; a level is 'reached' only by a 5-minute bar that starts after the map was taken", () => {
  assert.equal(firstMinuteAfter(TAKEN), 9 * 60 + 32);
  const path = [bar(9, 30, 7365, 7401), bar(9, 35, 7370, 7390), bar(10, 40, 7388, 7403), bar(11, 0, 7395, 7411)];
  const s = morningSheet(M, { spot: 7402, path }, null);
  assert.deepEqual(s.rows.map((r) => r.key), ["ceiling", "floor", "turning_point"]);
  const [c, f, t] = s.rows;
  // The 9:30 bar touched 7,401 before the map existed: it does not count.
  assert.equal(c.status, "reached");
  assert.equal(c.line, "7,400: reached in the 5-minute bar starting 10:40 AM ET; the index is now 2 points above it.");
  assert.equal(c.beyond, "Next level past the morning ceiling on the morning map: 7,425 (smaller ceiling).");
  assert.ok(s.notes.includes(c.beyond!), "the next level past it is in the notes, not on the row");
  assert.equal(f.status, "not_reached");
  // The first whole bar after a 9:31 map starts at 9:35: the line says from when it looked.
  assert.equal(f.line, "7,360: not reached in a 5-minute bar from 9:35 AM ET on; the low in that time was 7,370, 10 points short.");
  assert.equal(t.line, "7,339: not reached in a 5-minute bar from 9:35 AM ET on; the low in that time was 7,370, 31 points short.");
  assert.doesNotMatch(f.line, /since the map was taken/, "minutes 9:32 to 9:34 are not looked at, so 'since the map' is not claimed");
  assert.equal(t.beyond, null);
});

test("a level within 10 points of the index when the map was taken is said to be unscored, in the record's terms", () => {
  const s = morningSheet({ ...M, floor: 7365 }, { spot: 7380, path: [bar(9, 35, 7360, 7385)] }, null);
  const f = s.rows.find((r) => r.key === "floor")!;
  assert.equal(f.status, "started_at");
  assert.equal(f.line, "7,365: within 10 points of the index when the map was taken, so the record will most likely not score it today.");
});

test("the record on each row is short, with its count; the measure and dates are said once in the notes", () => {
  assert.equal(recordLine(null), "Record: none yet.");
  assert.equal(recordLine({ named: 1, startedNear: 0, touches: 1, held: 0, broke: 0, neither: 1, ungraded: 0 }), "Record: 0 held, 0 broke, 1 neither of 1 reached (too few to read).");
  assert.equal(recordLine({ named: 3, startedNear: 2, touches: 0, held: 0, broke: 0, neither: 0, ungraded: 0 }), "Record: named on 3 mornings, not reached on a scored one yet.");
  const big = recordLine({ named: 40, startedNear: 3, touches: 22, held: 9, broke: 10, neither: 2, ungraded: 1 });
  assert.equal(big, "Record: 9 held, 10 broke, 2 neither, 1 not graded of 22 reached.");
  assert.doesNotMatch(big, /%|too few/);
  assert.ok(MORNING_RECORD_MIN_TOUCHES === 20);
  const s = morningSheet(M, { spot: 7402, path: [] }, { ceiling: { named: 1, startedNear: 0, touches: 1, held: 0, broke: 0, neither: 1, ungraded: 0 } },
    { recordOf: "mornings counted on open interest alone, 2026-11-30 (1 session)" });
  assert.equal(s.rows[0].record, "Record: 0 held, 0 broke, 1 neither of 1 reached (too few to read).");
  assert.equal(s.rows[1].record, "Record: none yet.");
  assert.equal(s.notes.at(-1), "Each record is for mornings counted on open interest alone, 2026-11-30 (1 session): what followed the first time that morning's level was reached. A level that started within 10 points of the index is not scored.");
  assert.equal(morningSheet(M, { spot: 7402, path: [] }, null).notes.at(-1), "The record of these levels could not be read.");
});

test("no verdict in session: the note says who decides held or broke, and by what rule", () => {
  const s = morningSheet(M, { spot: 7402, path: [bar(10, 40, 7388, 7415)] }, null);
  const all = [s.heading, ...s.rows.flatMap((r) => [r.line, r.beyond ?? ""]), ...s.notes].join(" ");
  assert.ok(s.notes.some((n) => /Held or broke is decided after the close by the record's rule: a 1-minute close 10 points past it or 10 points back, within 30 minutes/.test(n)));
  assert.doesNotMatch(s.rows[0].line, /held|broke|broken/);
  assert.doesNotMatch(all, /pivot|target|\bbuy\b|\bsell\b|should|bull|bear|->|→/i);
});

test("states: before the first map, the demo edition, a failed read, the fallback count, and bars not read", () => {
  assert.match(morningSheet(null, null, null, { noMap: "before_open" }).heading, /^Today's morning levels are taken at the first read after 9:30 AM ET/);
  assert.equal(morningSheet(null, null, null).state, "not_taken");
  // A weekend or holiday will take no levels, and a session with no priced map kept none: neither is "not yet".
  assert.equal(morningSheet(null, null, null, { noMap: "no_session" }).heading, "No session today, so no morning levels are taken.");
  assert.equal(morningSheet(null, null, null, { noMap: "none_kept" }).heading, "No morning levels were kept today: no priced option map was read during the session.");
  assert.equal(morningSheet(null, null, null, { state: "demo" }).heading, "This morning's levels: not kept in the demo edition.");
  assert.equal(morningSheet(M, null, null, { state: "unavailable" }).state, "unavailable");
  assert.match(morningSheet({ ...M, weightingKind: "oi_plus_quarter_volume" }, { spot: 7402, path: [] }, null).notes[0], /the labelled fallback/);
  assert.equal(morningSheet(M, null, null).rows[0].line, "7,400: today's bars were not read, so what happened at it is not known.");
  const none = morningSheet({ ...M, ceiling: null, floor: null, turningPoint: null }, { spot: 7402, path: [] }, null);
  assert.equal(none.rows.length, 0);
  assert.match(none.notes[0], /named no ceiling, floor or turning point/);
});

test("the index sitting on a level reads as 'at it now'", () => {
  const s = morningSheet(M, { spot: 7400.2, path: [bar(10, 40, 7388, 7403)] }, null);
  assert.match(s.rows[0].line, /; the index is at it now\.$/);
});

import { readFileSync } from "node:fs";
import { recordByKind } from "../../shared/morningSheet";
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the record's own counts are read per kind", () => {
  const r = recordByKind({
    byLevel: [{ key: "ceiling", touches: 5, held: 0, broke: 4, neither: 1, ungraded: 0 }, { key: "floor", touches: 0, held: 0, broke: 0, neither: 0, ungraded: 0 }],
    kinds: { ceiling: { named: 7, startedNear: 1 }, floor: { named: 6, startedNear: 6 } },
  })!;
  assert.deepEqual(r.ceiling, { named: 7, startedNear: 1, touches: 5, held: 0, broke: 4, neither: 1, ungraded: 0 });
  assert.equal(r.floor!.startedNear, 6);
  assert.equal(r.turning_point, undefined);
  assert.equal(recordByKind(null), null);
});

test("wiring: the frozen levels are the ledger's first map read the record's way, served beside the map and never held", () => {
  const l = read("server/odteMapLedger.ts");
  assert.match(l, /const day = r \? planOfRow\(r\) : null;/, "the same reading the record grades");
  assert.match(l, /if \(editionFromEnv\(\) === "demo"\) return \{ state: "demo", levels: null \};/);
  const rt = read("server/routes.ts");
  assert.match(rt, /res\.json\(\{ \.\.\.nearHeld\.body, morning, todaySoFar, withVolume:/, "beside the map body, outside the hold");
  assert.doesNotMatch(read("server/odteMapHold.ts"), /"morning"|"todaySoFar"/);
  const f = read("server/odteForward.ts");
  assert.match(f, /return \{ min: m, close, high: hl\(c\.high, close\), low: hl\(c\.low, close\) \};/);
  const c = read("client/src/components/TodayCard.tsx");
  assert.match(c, /data-testid="today-morning-sheet"/);
  assert.ok(c.indexOf('data-testid="today-level-check"') < c.indexOf('data-testid="today-morning-sheet"') && c.indexOf('data-testid="today-morning-sheet"') < c.indexOf('data-testid="today-level-sheet"'));
  assert.match(c, /queryKey: \["\/api\/odte\/level-record"\]/, "one request shared with the record line");
  assert.match(c, /weightingKind === "oi_plus_quarter_volume" \? rec\.data\?\.earlier \?\? null : rec\.data\?\.current \?\? null/, "a fallback morning reads the fallback's own record");
  assert.match(c, /noMap: openMs == null \? "no_session" : nowMs < openMs \? "before_open" : "none_kept"/);
});
