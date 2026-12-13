// Today card: steps right after the levels; notes one tap away; what must stay on the card
// (kept apart from quick-view.test.ts: several changes appending to one file kept colliding at merge)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";


test("Today card: what to watch comes right after the levels; counting and timing notes are one tap away; a fallback stays in view", () => {
  const tc = readFileSync(new URL("../../client/src/components/TodayCard.tsx", import.meta.url), "utf8");
  const i = (x: string) => tc.indexOf(x);
  // 2026-12-01 (owner): the level sheet (above and below the price, in order) takes the place of the four-step
  // list right after the levels; the step list is one tap away with the other notes.
  assert.ok(i('data-testid="today-flip"') < i('data-testid="today-level-sheet"') && i('data-testid="today-level-sheet"') < i("<OptionLevelRecordLine />") && i("<OptionLevelRecordLine />") < i('data-testid="today-about"'));
  assert.ok(i('data-testid="today-path-steps"') > i('data-testid="today-about"'), "the step list is inside the notes");
  // Straight alpha (owner, 2026-12-08): the fallback, or a comparison that moves a level, is a chip in view
  // ("blended count", "with-volume levels differ"); the comparison itself is in the Details, every time.
  // Board E's density (owner, 2026-12-12): the fallback stays a chip in view (a state of the levels); a with-volume
  // reading that moves a level is compared in the Details and named in the AI text's states.
  assert.match(tc, /const compareChip = showCompare \? \(\(m as any\)\.weightFallback \? "blended count" : "with-volume levels differ"\) : null;/);
  assert.match(tc, /const fallbackChip = \(m as any\)\.weightFallback \? compareChip : null;/);
  assert.match(tc, /\{fallbackChip && <span [^>]*data-testid="today-with-volume-chip">\{fallbackChip\}<\/span>\}/, "the fallback is shown without a tap");
  assert.match(tc, /states: cleanLines\(\[[^\]]*compareChip,/, "a comparison that moves a level is in the AI text");
  assert.ok(i('data-testid="today-with-volume-chip"') < i('<CardDetails id="today-card" lines={detailLines}'), "the chip is outside the Details");
  assert.match(tc, /const showCompare = !!\(m as any\)\.weightFallback \|\| withVolumeGapMatters\(/);
  const about = tc.slice(i('data-testid="today-about"'), i("{priced && symbol"));
  for (const kept of ["<WithVolumeCompare ", 'testId="today-data-facts"', '<LevelScopeNote panel="today" />']) assert.ok(about.includes(kept), `${kept} is inside the details`);
  const tw = readFileSync(new URL("../../client/src/components/TodayWeek.tsx", import.meta.url), "utf8");
  assert.match(tw, /data-testid="today-week-about"/);
  assert.ok(tw.indexOf('testId="today-week-data-facts"') > tw.indexOf('data-testid="today-week-about"'));
});

test("the with-volume comparison is on the card when it moves a level 10 points or more; unpriced contracts when a fifth or more", async () => {
  const { withVolumeGapMatters, unpricedNote } = await import("../../shared/levelNotes.ts");
  const served = { ceiling: 7400, floor: 7320, turningPoint: 7287 };
  assert.equal(withVolumeGapMatters(served, { ceiling: 7400, floor: 7320, turningPoint: 7337 }, true), true, "the 2026-11-30 case: 50 points on the turning point");
  assert.equal(withVolumeGapMatters(served, { ceiling: 7400, floor: 7320, turningPoint: 7296 }, true), false, "9 points stays behind the tap");
  assert.equal(withVolumeGapMatters(served, { ceiling: 7410, floor: 7320, turningPoint: 7287 }, true), true, "exactly 10 shows");
  assert.equal(withVolumeGapMatters(served, { ceiling: 7400, floor: null, turningPoint: 7287 }, true), true, "a level one reading names and the other does not");
  assert.equal(withVolumeGapMatters({ ceiling: null, floor: null, turningPoint: null }, { ceiling: null, floor: null, turningPoint: null }, true), false);
  assert.equal(withVolumeGapMatters(served, { ceiling: 7500, floor: 7200, turningPoint: 7100 }, false), false, "nothing to compare with after the close: the card prints no comparison, so nothing is surfaced");
  assert.equal(withVolumeGapMatters(served, null, true), false);
  assert.equal(unpricedNote(470, 0), null);
  assert.equal(unpricedNote(400, 99), null, "under a fifth");
  assert.equal(unpricedNote(400, 100), "100 of 500 contracts in this expiry had no usable gamma (no implied volatility, or too far from the price to count this close to expiry).");
  assert.equal(unpricedNote(null, null), null);
});
