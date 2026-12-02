// The play card's record: when a plan is saved, how it is graded, and the counts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gradePlay, livePlayRead, validPlan, playGradeDue, playTooOld, summarizePlays, type Bar5, type PlayPlan } from "../../shared/playRecord";
import { etWallToEpochMs, sessionCloseMs } from "../../shared/exchangeCalendar";

const DAY = "2026-12-02";
const at = (m: number) => etWallToEpochMs(DAY, m);
/** 5-minute bars from 9:30; `f(k)` gives [high, low, close] for bar k. */
const bars = (f: (k: number, min: number) => [number, number, number], n = 78): Bar5[] => Array.from({ length: n }, (_, k) => { const [high, low, close] = f(k, 570 + 5 * k); return { t: at(570 + 5 * k) / 1000, high, low, close }; });
const UP: PlayPlan = { side: "up", trigger: 95, stop: 93, target: 97 };
const READ = at(9 * 60 + 50);

test("saved only in session, after the first fifteen minutes, from a fresh price; a plan must be on the right sides", () => {
  assert.equal(livePlayRead(at(600) - 60_000, at(600)), true);
  assert.equal(livePlayRead(at(575), at(576)), false, "9:36: too early");
  assert.equal(livePlayRead(at(600) - 6 * 60_000, at(600)), false, "price six minutes old");
  assert.equal(livePlayRead(at(16 * 60 + 1), at(16 * 60 + 2)), false);
  assert.equal(livePlayRead(null, at(600)), false);
  assert.equal(validPlan(UP, 94), true);
  assert.equal(validPlan(UP, 95.5), false, "price already through the trigger");
  assert.equal(validPlan({ side: "down", trigger: 90, stop: 92, target: 88 }, 91), true);
  assert.equal(validPlan({ side: "down", trigger: 90, stop: 89, target: 88 }, 91), false);
});

test("fired means an hourly close through the trigger after the read; a spike through it inside the hour is not a fire", () => {
  // Spikes above 95 intrabar all day but every hour closes under it.
  assert.equal(gradePlay(UP, DAY, READ, bars(() => [95.6, 94.2, 94.5])), "not fired");
  // The 10:30 hourly close (bar starting 10:25) is 95.4: fired; then the target is touched at 11:00 before any stop.
  const win = bars((k, min) => (min === 625 ? [95.5, 94.8, 95.4] : min > 625 && min < 660 ? [95.9, 95.1, 95.6] : min === 660 ? [97.2, 95.5, 97] : min > 660 ? [97.5, 96.5, 97] : [94.9, 94.2, 94.6]));
  assert.equal(gradePlay(UP, DAY, READ, win), "target first");
  const lose = bars((k, min) => (min === 625 ? [95.5, 94.8, 95.4] : min > 625 && min < 660 ? [95.9, 95.1, 95.6] : min >= 660 ? [95, 92.8, 93.2] : [94.9, 94.2, 94.6]));
  assert.equal(gradePlay(UP, DAY, READ, lose), "stop first");
  const both = bars((k, min) => (min === 625 ? [95.5, 94.8, 95.4] : min === 630 ? [97.4, 92.9, 95] : [94.9, 94.2, 94.6]));
  assert.equal(gradePlay(UP, DAY, READ, both), "same bar");
  const drift = bars((k, min) => (min >= 625 ? [96.2, 94.1, 95.4] : [94.9, 94.2, 94.6]));
  assert.equal(gradePlay(UP, DAY, READ, drift), "neither by the close");
});

test("an hour that ended before the read does not fire the plan; the downside mirrors; no bars means no grade", () => {
  // The 10:30 close is through the trigger, but the plan was read at 10:40: only later hours count.
  const early = bars((k, min) => (min === 625 ? [95.5, 94.8, 95.4] : [94.9, 94.2, 94.6]));
  assert.equal(gradePlay(UP, DAY, at(10 * 60 + 40), early), "not fired");
  const DOWN: PlayPlan = { side: "down", trigger: 90, stop: 92, target: 88 };
  const dn = bars((k, min) => (min === 685 ? [90.4, 89.5, 89.6] : min > 685 && min < 720 ? [89.9, 89.2, 89.5] : min === 720 ? [89.5, 87.9, 88.1] : [91, 90.2, 90.5]));
  assert.equal(gradePlay(DOWN, DAY, READ, dn), "target first");
  assert.equal(gradePlay(UP, DAY, READ, []), null);
  assert.equal(gradePlay(UP, "2026-12-05", READ, bars(() => [95, 94, 94.5])), null, "not a session");
  const close = sessionCloseMs(DAY) as number;
  assert.deepEqual([playGradeDue(DAY, close + 19 * 60_000), playGradeDue(DAY, close + 20 * 60_000)], [false, true]);
});

test("the record is counts, with every bucket named and nothing a rate without its n", () => {
  assert.match(summarizePlays([], "SNDK").sentence, /^Record of these triggers for SNDK: not measured yet\. Each side's plan is saved/);
  assert.equal(summarizePlays([{ outcome: null }, { outcome: null }], "SNDK").sentence, "Record of these triggers for SNDK: not measured yet. 2 saved, waiting to be graded after the close.");
  assert.equal(summarizePlays([{ outcome: "not graded" }], "SNDK").sentence, "Record of these triggers for SNDK: not measured yet. None graded. 1 could not be graded (not read again while their bars were available).");
  const close = sessionCloseMs(DAY) as number;
  assert.deepEqual([playTooOld(DAY, close + 11 * 86_400_000), playTooOld(DAY, close + 13 * 86_400_000)], [false, true]);
  assert.equal(summarizePlays([{ outcome: "not fired" }, { outcome: "not fired" }, { outcome: null }], "SNDK").sentence, "Record of these triggers for SNDK: 2 graded, none fired (no hourly close through the trigger that session). 1 more waiting to be graded.");
  const s = summarizePlays([{ outcome: "target first" }, { outcome: "target first" }, { outcome: "stop first" }, { outcome: "same bar" }, { outcome: "neither by the close" }, { outcome: "not fired" }, { outcome: "not fired" }], "every ticker read");
  assert.deepEqual([s.graded, s.fired, s.target, s.stop, s.sameBar, s.neither], [7, 5, 2, 1, 1, 1]);
  assert.equal(s.sentence, "Record of these triggers for every ticker read: 5 of 7 fired. Of those 5, the first target came before the stop in 2 and the stop came first in 1; 1 touched both inside one 5-minute bar (not decided); 1 reached neither by the close. Too few to read (under 20 fired). Same session only.");
  assert.doesNotMatch(s.sentence, /%|win rate|works/i);
});
