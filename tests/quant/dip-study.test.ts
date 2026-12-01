// What followed past moves like today's: counts over daily closes, with a baseline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dipStudy, spaced, sizeReached, countsLine, MOVE_SIZES, type DayClose } from "../../shared/dipStudy";

// 600 flat sessions at 100 with planted events. Day labels are just ordinals.
function series(events: Record<number, number>, lastClose?: number): DayClose[] {
  const out: DayClose[] = [];
  let px = 100;
  for (let k = 0; k < 600; k++) {
    if (events[k] != null) px = events[k];
    out.push({ day: `d${String(k).padStart(3, "0")}`, close: px });
  }
  if (lastClose != null) out[out.length - 1] = { ...out[out.length - 1], close: lastClose };
  return out;
}

test("helpers: the largest size reached, and cases under five sessions apart count once", () => {
  assert.equal(sizeReached(2.1, MOVE_SIZES), 2);
  assert.equal(sizeReached(0.99, MOVE_SIZES), null);
  assert.equal(sizeReached(9, MOVE_SIZES), 4);
  assert.deepEqual(spaced([10, 11, 14, 15, 30, 34, 35]), [10, 15, 30, 35]);
  assert.equal(countsLine({ horizon: 5, n: 0, higher: 0, median: null, worst: null, best: null }), "5 sessions later: no case has run that long yet");
});

test("a 2% drop today: past drops of that size are counted with what followed, the day itself is not its own case", () => {
  // Three past drops of 2%+: at 100 (recovers next day), 200 (keeps falling for 5), 300 (recovers by 5). Then today.
  const ev: Record<number, number> = {
    100: 97.5, 101: 100,
    200: 97.5, 201: 97, 202: 96, 203: 95.5, 204: 95, 205: 94.5, 230: 100,
    300: 97.5, 301: 97.4, 303: 99, 310: 100,
  };
  const s = dipStudy({ name: "SPX", days: series(ev, 97.9) });
  assert.equal(s.state, "ok");
  assert.equal(Math.round((s.movePct as number) * 10) / 10, -2.1);
  const drop = s.found.find((f) => f.kind === "drop")!;
  assert.deepEqual([drop.size, drop.cases], [2, 3]);
  const by = Object.fromEntries(drop.after.map((a) => [a.horizon, [a.higher, a.n]]));
  assert.deepEqual(by, { 1: [1, 3], 5: [2, 3], 20: [2, 3] });
  assert.match(s.lines[0], /^SPX is -2\.1% at the last close\. Past cases of a one-day drop of 2% or more in 2\.4 years of daily closes: 3\. Too few to read much into \(under 20\)\.$/);
  assert.match(s.lines[1], /^After those: the next session: higher in 1 of 3 \(middle case -0\.1%, worst -0\.5%\); 5 sessions later: higher in 2 of 3 /);
  assert.match(s.lines[s.lines.length - 2], /^For comparison, any day in the same history \(every day counted, so these overlap\): the next session higher in \d+ of \d+; 5 sessions later higher in \d+ of \d+; 20 sessions later higher in \d+ of \d+\.$/);
  assert.match(s.lines[s.lines.length - 1], /^Counts of what happened, not a forecast/);
  assert.doesNotMatch(s.lines.join(" "), /\bbuy\b|\bsell\b|should|likely|signal|chance|probab/i);
});

test("a running price is said to be so far today; a quiet day counts nothing and says why", () => {
  const run = dipStudy({ name: "SNDK", days: series({ 100: 97, 101: 100 }, 96.9), lastIsRunning: true });
  assert.match(run.lines[0], /^SNDK is -3\.1% so far today\./);
  const quiet = dipStudy({ name: "SPX", days: series({}, 100.4) });
  assert.equal(quiet.state, "quiet");
  assert.equal(quiet.lines.length, 1);
  assert.match(quiet.lines[0], /^SPX is \+0\.4% at the last close and 0\.0% under its 20-session high: neither is large enough/);
});

test("the fear gauge split uses the side it is on now, and only days whose gauge close is known", () => {
  const ev: Record<number, number> = { 100: 97.5, 101: 100, 200: 97.5, 201: 100, 300: 97.5, 301: 100 };
  const s = dipStudy({ name: "SPX", days: series(ev, 97.9), vixNow: 24, vixByDay: { d100: 25, d200: 14, d300: 31 } });
  const drop = s.found[0];
  assert.deepEqual([drop.vix?.side, drop.vix?.cases], ["above", 2]);
  assert.match(s.lines[2], /^Of those, with the fear gauge at 20 or more that day, as it is now: 2\. the next session: higher in 2 of 2/);
  const gap = dipStudy({ name: "SPX", days: series(ev, 97.9), vixNow: 24, vixByDay: { d100: 25, d300: 31 } });
  assert.match(gap.lines[2], /as it is now: 2 \(1 more had no gauge close on record\)\./);
  const none = dipStudy({ name: "SPX", days: series(ev, 97.9) });
  assert.equal(none.found[0].vix, null);
});

test("a pullback is counted from the day the close first went that far under its 20-session high; a rally is counted the other way", () => {
  const ev: Record<number, number> = { 100: 99, 101: 98, 102: 96.9, 103: 96.5, 140: 100, 300: 96.8, 330: 100 };
  const s = dipStudy({ name: "QQQ", days: series(ev, 96.8) });
  const pull = s.found.find((f) => f.kind === "pullback")!;
  assert.deepEqual([pull.size, pull.cases], [3, 2], "day 102 and day 300; day 103 is the same pullback");
  assert.ok(s.lines.some((l) => /QQQ is 3\.2% under its 20-session high at the last close\. Past cases of the close first going 3% or more under its 20-session high/.test(l)));
  const up = dipStudy({ name: "QQQ", days: series({ 100: 103, 101: 100, 110: 100 }, 102.5) });
  assert.equal(up.found[0].kind, "rally");
  assert.match(up.lines[0], /Past cases of a one-day gain of 2% or more/);
});

test("under a year of closes: unavailable, with the count", () => {
  const s = dipStudy({ name: "NEW", days: series({}).slice(0, 120) });
  assert.deepEqual([s.state, s.reason], ["unavailable", "only 120 daily closes: at least a year is needed to count past cases"]);
});

test("a running price is never the outcome of a past case; a settled close is", () => {
  // A drop on the second-to-last day; the last day is higher.
  const ev: Record<number, number> = { 100: 97.5, 101: 100, 598: 97.5 };
  const settled = dipStudy({ name: "SPX", days: series(ev, 95.4) });
  const running = dipStudy({ name: "SPX", days: series(ev, 95.4), lastIsRunning: true });
  const next = (s: ReturnType<typeof dipStudy>) => s.found.find((f) => f.kind === "drop")!.after.find((a) => a.horizon === 1)!;
  assert.deepEqual([next(settled).n, next(settled).higher], [2, 1], "yesterday's drop is scored against today's settled close");
  assert.deepEqual([next(running).n, next(running).higher], [1, 1], "and not against a price from a session still open");
  assert.equal(running.baseline[0].n, settled.baseline[0].n - 1);
});

test("a failed read is said as a failed read, not as a short history", () => {
  const s = dipStudy({ name: "SPX", days: [], readFailed: "Schwab not connected" });
  assert.deepEqual([s.state, s.reason], ["unavailable", "the price history could not be read just now (Schwab not connected)"]);
});
