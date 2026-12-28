import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluateLevelAlerts, emptyLevelAlertState, inQuietHours, alertSessionKey, heldBackLine, levelAlertTitle, levelFollows, holdWords, clockOfMinutes,
  LEVEL_ALERT_DEFAULTS, LEVEL_ALERT_HOLD_MS, LEVEL_ALERT_REACH_PCT, LEVEL_ALERT_HYSTERESIS_PCT, LEVEL_ALERT_SESSION_LIMIT,
  LEVEL_ALERT_QUIET_START_MIN, LEVEL_ALERT_QUIET_END_MIN, LEVEL_ALERT_FRESH_MS,
  type LevelAlertState, type WatchedLevel, type LevelAlertResult, type LevelAlertConfig, type HeldBackReason,
} from "../../shared/levelAlerts";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { definedLevelNames } from "../../shared/levelGlossary";

// Monday Dec 7, 2026 is a trading day; times are Eastern wall clock.
const MON = "2026-12-07", TUE = "2026-12-08";
const at = (hh: number, mm = 0, day = MON) => etWallToEpochMs(day, hh * 60 + mm);
const MIN = 60_000;
const line = (o: Partial<WatchedLevel> = {}): WatchedLevel => ({ id: "ceil", name: "CEILING", price: 100, picked: true, ...o });

/** Feeds samples one after another; "now" is the sample's own time unless given. */
function run(levels: WatchedLevel[], steps: Array<[price: number, atMs: number, nowMs?: number]>, start: LevelAlertState = emptyLevelAlertState(), config?: Partial<LevelAlertConfig>) {
  let state = start;
  const out: LevelAlertResult[] = [];
  for (const [price, atMs, nowMs] of steps) {
    const r = evaluateLevelAlerts({ state, levels, sample: { price, atMs }, nowMs: nowMs ?? atMs, symbol: "SPY", config });
    state = r.state; out.push(r);
  }
  return { state, out, sent: out.flatMap((r) => r.sent), held: out.flatMap((r) => r.heldBack) };
}
/** The same price once a minute from h:m0 to h:m1, both included (samples must be no more than 90 seconds apart for a hold to count). */
const mins = (price: number, h: number, m0: number, m1: number, day = MON): Array<[number, number]> =>
  Array.from({ length: m1 - m0 + 1 }, (_, i) => [price, at(h, m0 + i, day)] as [number, number]);
const reasons = (r: { heldBack: Array<{ reason: HeldBackReason }> }) => r.heldBack.map((h) => h.reason);

test("the defaults are the agreed ones and every one can be overridden", () => {
  assert.equal(LEVEL_ALERT_HOLD_MS, 5 * MIN);
  assert.equal(LEVEL_ALERT_SESSION_LIMIT, 6);
  assert.equal(LEVEL_ALERT_FRESH_MS, 90_000);
  assert.deepEqual([LEVEL_ALERT_QUIET_START_MIN, LEVEL_ALERT_QUIET_END_MIN], [20 * 60, 8 * 60]);
  assert.deepEqual([LEVEL_ALERT_REACH_PCT, LEVEL_ALERT_HYSTERESIS_PCT], [0.001, 0.003]);
  assert.deepEqual({ ...LEVEL_ALERT_DEFAULTS }, { holdMs: 300_000, reachPct: 0.001, hysteresisPct: 0.003, sessionLimit: 6, quietStartMin: 1200, quietEndMin: 480, freshMs: 90_000 });
  // A 1-minute hold in place of 5.
  const r = run([line()], [[99, at(10)], [101, at(10, 1)], [101, at(10, 2)]], undefined, { holdMs: MIN });
  assert.equal(r.sent.length, 1);
  assert.equal(r.sent[0].atMs, at(10, 2));
  assert.match(r.sent[0].title, /and held on every price read for 1 minute$/);
});

test("REACHED: inside the tolerance sends once; just outside it sends nothing", () => {
  // Level 100.00, tolerance 0.1% = 0.10.
  const far = run([line()], [[99.5, at(10)], [99.85, at(10, 1)]]);
  assert.equal(far.sent.length, 0);
  assert.equal(far.held.length, 0);
  const r = run([line()], [[99.5, at(10)], [99.95, at(10, 1)], [99.97, at(10, 2)]]);
  assert.equal(r.sent.length, 1);
  const [e] = r.sent[0].events;
  assert.deepEqual([e.kind, e.direction, e.levelName, e.levelPrice, e.price, e.atMs], ["REACHED", "up", "CEILING", 100, 99.95, at(10, 1)]);
  assert.equal(e.title, "SPY reached CEILING 100.00");
  assert.equal(e.time, "10:01 AM ET");
  assert.equal(e.detail, "The price was 99.95 at 10:01 AM ET on Dec 7, 2026.");
  assert.equal(e.follows, "The strike above the price where hedging calms moves most. Rallies tend to stall here; a break above it opens the level past it. A model: it assumes dealers hold the other side of the open contracts, and a level is a tendency, not a wall the price must respect. It is not the call wall, which counts one side of the chain alone and does not set the other against it.");
  assert.match(e.follows, /A model: .* a tendency, not a wall/);
  assert.equal(r.sent[0].title, e.title);
  // Still near on the third sample: nothing more, and nothing recorded as held back.
  assert.deepEqual([r.out[2].sent.length, r.out[2].heldBack.length], [0, 0]);
});

test("REACHED: away and back in the same session is held back; a wobble inside the hysteresis is silent", () => {
  // Hysteresis 0.3% = 0.30. 99.80 is outside the tolerance but not far enough away to count as having left.
  const wobble = run([line()], [[99.5, at(9, 59)], [99.95, at(10)], [99.8, at(10, 1)], [99.95, at(10, 2)]]);
  assert.equal(wobble.sent.length, 1);
  assert.equal(wobble.held.length, 0);
  const back = run([line()], [[99.5, at(9, 59)], [99.95, at(10)], [99.6, at(10, 1)], [99.95, at(10, 2)]]);
  assert.equal(back.sent.length, 1);
  assert.deepEqual(reasons(back.out[3]), ["already_sent_this_session"]);
  assert.equal(back.out[3].heldBack[0].line, "Held back: an alert for this level in this direction already went out this session.");
});

test("CROSSED: a poke through and back inside the hold sends nothing and is recorded with the reason", () => {
  const r = run([line()], [[99.5, at(10)], ...mins(100.6, 10, 1, 4), [99.4, at(10, 5)], ...mins(99.4, 10, 6, 12)]);
  assert.equal(r.sent.length, 0);
  assert.deepEqual(r.held.map((h) => [h.reason, h.kind, h.direction, h.levelName]), [["returned_inside_hold", "CROSSED", "up", "CEILING"]]);
  assert.equal(r.held[0].line, "Held back: the price went through the level and came back within 5 minutes.");
  assert.equal(r.state.levels.ceil.pending, null);
  assert.equal(r.state.levels.ceil.side, "below");
});

test("CROSSED: the hold counts from the first sample on the far side and is met exactly at the boundary", () => {
  const steps: Array<[number, number]> = [[99.5, at(10)], ...mins(100.6, 10, 1, 5)];
  const early = run([line()], [...steps, [100.6, at(10, 6) - 1]]);
  assert.equal(early.sent.length, 0, "one millisecond short of five minutes");
  assert.deepEqual(early.state.levels.ceil.pending, { to: "above", sinceMs: at(10, 1) });
  const exact = run([line()], [...steps, [100.6, at(10, 6)]]);
  assert.equal(exact.sent.length, 1);
  const [e] = exact.sent[0].events;
  assert.deepEqual([e.kind, e.direction, e.price, e.time], ["CROSSED", "up", 100.6, "10:06 AM ET"]);
  assert.equal(e.title, "SPY crossed above CEILING 100.00 and held on every price read for 5 minutes");
  assert.equal(exact.state.levels.ceil.side, "above");
});

test("CROSSED: a second cross the same way in the same session is held back; the opposite way alerts", () => {
  const r = run([line()], [
    [99.5, at(10)], ...mins(100.6, 10, 1, 6),     // up, held: alert 1 at 10:06
    ...mins(99.4, 10, 7, 12),                     // down, held: alert 2 (other direction) at 10:12
    ...mins(100.6, 10, 13, 18),                   // up again: same direction, same session
  ]);
  assert.deepEqual(r.sent.map((a) => [a.events[0].kind, a.events[0].direction]), [["CROSSED", "up"], ["CROSSED", "down"]]);
  assert.equal(r.sent[1].events[0].title, "SPY crossed below CEILING 100.00 and held on every price read for 5 minutes");
  assert.deepEqual(r.sent.map((a) => a.atMs), [at(10, 6), at(10, 12)]);
  assert.deepEqual(reasons(r.out[r.out.length - 1]), ["already_sent_this_session"]);
  assert.equal(r.held.length, 1);
  assert.equal(r.state.sentThisSession, 2);
});

test("a new session re-arms a level, but only once the price has moved away by the hysteresis", () => {
  const day1: Array<[number, number]> = [[99.5, at(10)], ...mins(100.6, 10, 1, 6)];   // up on Monday; 100.60 is 0.6% away
  const a = run([line()], [...day1, ...mins(99.4, 10, 0, 5, TUE), ...mins(100.6, 10, 6, 11, TUE)]);
  assert.equal(alertSessionKey(at(10)), MON);
  assert.equal(alertSessionKey(at(10, 0, TUE)), TUE);
  assert.deepEqual(a.sent.map((s) => [s.events[0].direction, s.atMs]), [["up", at(10, 6)], ["down", at(10, 5, TUE)], ["up", at(10, 11, TUE)]]);

  // Monday's cross never gets more than 0.05 away; on Tuesday the same direction is not re-armed.
  const near: Array<[number, number]> = [[99.95, at(10)], ...mins(100.05, 10, 1, 6)];
  const b = run([line()], [...near, ...mins(99.95, 10, 0, 5, TUE), ...mins(100.05, 10, 6, 11, TUE)]);
  const last = b.out[b.out.length - 1];
  assert.equal(last.sent.length, 0);
  assert.deepEqual(reasons(last), ["not_moved_away"]);
  assert.equal(last.heldBack[0].line, "Held back: the price has not moved away from this level since its last alert.");
});

// The price walks up through one level a minute here, so every level below it has a cross pending. A long hold
// keeps those from confirming, so only REACHED is counted.
const LONG_HOLD = { holdMs: 6 * 3_600_000 };
const eight = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => line({ id: `L${i}`, name: "KEY LEVEL", price: 100 * i }));

test("the 7th alert of a session is held back; the count starts again with the next session", () => {
  const steps: Array<[number, number]> = [[50, at(10)], ...[1, 2, 3, 4, 5, 6, 7].map((i) => [100 * i, at(10, i)] as [number, number])];
  const r = run(eight, steps, undefined, LONG_HOLD);
  assert.equal(r.sent.length, 6);
  assert.deepEqual([r.state.session, r.state.sentThisSession], [MON, 6]);
  assert.deepEqual(r.out[7].heldBack.map((h) => [h.reason, h.levelId, h.kind]), [["session_limit", "L7", "REACHED"]]);
  assert.equal(r.out[7].heldBack[0].line, "Held back: the limit of 6 alerts for this session is used up.");
  const next = run(eight, [[800, at(10, 0, TUE)]], r.state, LONG_HOLD);
  assert.equal(next.sent.length, 1);
  assert.deepEqual([next.state.session, next.state.prevSession, next.state.sentThisSession], [TUE, MON, 1]);
});

test("the count and the once-per-session rule share one session: 9:00 PM to midnight belongs to the next trade date", () => {
  // Quiet hours switched off, so the evening can alert at all.
  const cfg = { ...LONG_HOLD, quietStartMin: 0, quietEndMin: 0 };
  const monday: Array<[number, number]> = [[50, at(14, 59)], ...[1, 2, 3, 4, 5, 6, 7].map((i) => [100 * i, at(15, i)] as [number, number])];
  const a = run(eight, monday, undefined, cfg);
  assert.deepEqual([a.sent.length, a.state.session, a.state.sentThisSession], [6, MON, 6]);
  // 8:30 PM Monday is still Monday's session: the limit holds.
  const pause = run(eight, [[800, at(20, 30)]], a.state, cfg);
  assert.equal(alertSessionKey(at(20, 30)), MON);
  assert.deepEqual([pause.sent.length, reasons(pause.out[0])], [0, ["session_limit"]]);
  // 9:30 PM Monday carries Tuesday's trade date: a new session, and this alert is its first.
  assert.equal(alertSessionKey(at(21, 30)), TUE);
  const evening = run(eight, [[750, at(21, 29)], [800, at(21, 30)]], pause.state, cfg);
  assert.equal(evening.sent.length, 1);
  assert.deepEqual([evening.state.session, evening.state.prevSession, evening.state.sentThisSession], [TUE, MON, 1]);
  // Tuesday morning is the same session: five more, then held. Six in the session, not six plus the evening's one.
  const tuesday: Array<[number, number]> = [[50, at(10, 0, TUE)], ...[1, 2, 3, 4, 5, 6].map((i) => [100 * i, at(10, i, TUE)] as [number, number])];
  const b = run(eight, tuesday, evening.state, cfg);
  assert.equal(b.sent.length, 5);
  assert.equal(b.state.sentThisSession, 6);
  assert.deepEqual(b.out[6].heldBack.map((h) => [h.reason, h.levelId]), [["session_limit", "L6"]]);
  // And Monday evening's level cannot alert the same way again on Tuesday: it is one session.
  const again = run(eight, [[750, at(10, 10, TUE)], [800, at(10, 11, TUE)]], b.state, cfg);
  assert.deepEqual([again.sent.length, reasons(again.out[1])], [0, ["already_sent_this_session"]]);
});

test("quiet hours: 8:00 PM is quiet and 8:00 AM is not, in December (EST) and in July (EDT)", () => {
  // The instants written in UTC, so the test does not lean on the helper it checks.
  const dec8pm = Date.UTC(2026, 11, 8, 1, 0), dec8am = Date.UTC(2026, 11, 7, 13, 0);   // EST is UTC-5
  const jul8pm = Date.UTC(2026, 6, 8, 0, 0), jul8am = Date.UTC(2026, 6, 7, 12, 0);     // EDT is UTC-4
  assert.equal(dec8pm, at(20)); assert.equal(dec8am, at(8));
  assert.equal(jul8pm, etWallToEpochMs("2026-07-07", 20 * 60)); assert.equal(jul8am, etWallToEpochMs("2026-07-07", 8 * 60));
  for (const [pm, am] of [[dec8pm, dec8am], [jul8pm, jul8am]]) {
    assert.equal(inQuietHours(pm - MIN), false, "7:59 PM");
    assert.equal(inQuietHours(pm), true, "8:00 PM");
    assert.equal(inQuietHours(am - MIN), true, "7:59 AM");
    assert.equal(inQuietHours(am), false, "8:00 AM");
    for (const [t, sends] of [[pm - MIN, 1], [pm, 0], [am - MIN, 0], [am, 1]] as Array<[number, number]>) {
      const r = run([line()], [[99.5, t - MIN], [99.95, t]]);
      assert.equal(r.sent.length, sends);
      assert.deepEqual(reasons(r.out[1]), sends ? [] : ["quiet_hours"]);
      assert.equal(r.state.sentThisSession, sends);
    }
  }
  assert.equal(heldBackLine("quiet_hours"), "Held back: quiet hours, 8:00 PM to 8:00 AM ET.");
  // Overridable, including hours that do not run past midnight, and off altogether.
  assert.equal(inQuietHours(at(12), { quietStartMin: 11 * 60, quietEndMin: 13 * 60 }), true);
  assert.equal(inQuietHours(at(13), { quietStartMin: 11 * 60, quietEndMin: 13 * 60 }), false);
  assert.equal(inQuietHours(at(23), { quietStartMin: 0, quietEndMin: 0 }), false);
});

test("a stale price sends nothing, says the feed is behind and leaves the state alone", () => {
  const start = run([line()], [[99.5, at(10)]]).state;
  const ok = evaluateLevelAlerts({ state: start, levels: [line()], sample: { price: 99.95, atMs: at(10, 1) }, nowMs: at(10, 1) + 90_000 });
  assert.equal(ok.sent.length, 1, "exactly 90 seconds old is still fresh");
  const stale = evaluateLevelAlerts({ state: start, levels: [line()], sample: { price: 99.95, atMs: at(10, 1) }, nowMs: at(10, 1) + 90_001 });
  assert.equal(stale.sent.length, 0);
  assert.deepEqual(reasons(stale), ["price_feed_behind"]);
  assert.match(stale.heldBack[0].line, /price feed is behind/);
  assert.equal(stale.state, start);
  // A price that cannot be read, and one older than the last one read.
  assert.deepEqual(reasons(evaluateLevelAlerts({ state: start, levels: [line()], sample: { price: NaN, atMs: at(10, 1) }, nowMs: at(10, 1) })), ["price_unreadable"]);
  assert.deepEqual(reasons(evaluateLevelAlerts({ state: start, levels: [line()], sample: { price: 99.95, atMs: at(9, 59) }, nowMs: at(9, 59) })), ["sample_out_of_order"]);
});

test("after a gap in the samples the hold starts again", () => {
  // On the far side at 10:01, then nothing for 6 minutes: the 10:07 sample cannot vouch for the gap.
  const r = run([line()], [[99.5, at(10)], [100.6, at(10, 1)], ...mins(100.6, 10, 7, 12)]);
  assert.equal(r.out[2].sent.length, 0);
  assert.deepEqual(r.sent.map((a) => a.atMs), [at(10, 12)]);
});

test("a level the user did not pick is held back with the reason, and uses none of the day's count", () => {
  const r = run([line({ picked: false })], [[99.5, at(10)], [99.95, at(10, 1)], ...mins(100.6, 10, 2, 7)]);
  assert.equal(r.sent.length, 0);
  assert.deepEqual(r.held.map((h) => [h.reason, h.kind]), [["not_picked", "REACHED"], ["not_picked", "CROSSED"]]);
  assert.equal(r.held[0].line, "Held back: this is not a level picked for alerts.");
  assert.equal(r.state.sentThisSession, 0);
});

test("two levels crossed on one sample go out as one alert listing each", () => {
  const levels = [line({ id: "tp", name: "TURNING POINT", price: 100 }), line({ id: "pin", name: "STRONGEST PIN", price: 101 }), line({ id: "skip", name: "FLOOR", price: 101.5, picked: false })];
  const r = run(levels, [[99, at(10)], ...mins(102, 10, 1, 6)]);
  assert.equal(r.sent.length, 1);
  const a = r.sent[0];
  assert.deepEqual(a.events.map((e) => [e.kind, e.direction, e.levelId]), [["CROSSED", "up", "tp"], ["CROSSED", "up", "pin"]]);
  assert.equal(a.title, "2 level alerts: SPY crossed above TURNING POINT 100.00 and held on every price read for 5 minutes; SPY crossed above STRONGEST PIN 101.00 and held on every price read for 5 minutes");
  assert.equal(a.events[0].follows, "Above this price swings tend to be smaller; below it they tend to be bigger. A model: it assumes dealers hold the other side of the open contracts, and a level is a tendency, not a wall the price must respect.");
  assert.equal(r.state.sentThisSession, 1, "a bundle counts once");
  assert.deepEqual(r.out[6].heldBack.map((h) => [h.reason, h.levelId]), [["not_picked", "skip"]]);
});

test("ENTERED: moving into a band alerts once, with the side it came from; sitting inside is silent", () => {
  const area = line({ id: "uva", name: "UNUSUAL-VOLUME AREA", price: 100.5, band: { low: 100, high: 101 } });
  const r = run([area], [[99, at(10)], [100.2, at(10, 1)], [100.8, at(10, 2)], [102, at(10, 3)], [100.9, at(10, 4)], [99, at(10, 5)], [100, at(10, 6)]]);
  assert.deepEqual(r.sent.map((a) => [a.events[0].kind, a.events[0].direction, a.atMs]), [["ENTERED", "up", at(10, 1)], ["ENTERED", "down", at(10, 4)]]);
  assert.equal(r.sent[0].events[0].title, "SPY entered UNUSUAL-VOLUME AREA 100.00 to 101.00");
  assert.deepEqual(r.sent[0].events[0].band, { low: 100, high: 101 });
  assert.equal(r.sent[0].events[0].follows, "A price band where far more shares than usual changed hands. Heavy volume says the price mattered to someone; it does not say who traded or which way they lean.");
  assert.deepEqual(reasons(r.out[6]), ["already_sent_this_session"], "from below a second time, same session; the edge itself counts as inside");
  // Leaving by less than the hysteresis (0.3% of 100.50 is about 0.30) and coming back is not a new entry.
  const wobble = run([area], [[99, at(10)], [100.2, at(10, 1)], [99.9, at(10, 2)], [100.2, at(10, 3)]]);
  assert.equal(wobble.sent.length, 1);
  assert.equal(wobble.held.length, 0);

});

test("a level whose price changes is watched afresh but does not alert twice the same way in a session", () => {
  const r1 = run([line()], [[99.5, at(10)], [99.95, at(10, 1)]]);
  assert.equal(r1.sent.length, 1);
  // The first read against the new price only sets it up, even though the price is already there.
  const moved = run([line({ price: 99.6 })], [[99.55, at(10, 2)], [99, at(10, 3)], [99.58, at(10, 4)]], r1.state);
  assert.equal(moved.sent.length, 0);
  assert.deepEqual(moved.out.map(reasons), [[], [], ["already_sent_this_session"]]);
});

test("the reducer does not change the state it is given", () => {
  const start = run([line()], [[99.5, at(10)], ...mins(100.6, 10, 1, 5)]).state;
  const snap = JSON.stringify(start);
  const r = evaluateLevelAlerts({ state: start, levels: [line()], sample: { price: 100.6, atMs: at(10, 6) }, nowMs: at(10, 6) });
  assert.equal(r.sent.length, 1);
  assert.equal(JSON.stringify(start), snap);
});

test("no sentence an alert can produce says buy, sell, should, will or guarantee", () => {
  const banned = /\b(buy|buys|buying|sell|sells|selling|should|will|guarantee|guarantees|guaranteed)\b/i;
  const seen: string[] = [];
  const names = [...definedLevelNames(), "A NAME THE DESK DOES NOT KNOW"];
  for (const name of names) {
    seen.push(levelFollows(name));
    for (const kind of ["REACHED", "CROSSED", "ENTERED"] as const) for (const direction of ["up", "down", "at"] as const) {
      seen.push(levelAlertTitle({ kind, direction, levelName: name, levelPrice: 100, band: { low: 99, high: 101 } }, { holdMs: 300_000 }, "SPY"));
      seen.push(levelAlertTitle({ kind, direction, levelName: name, levelPrice: 100, band: null }, { holdMs: 45_000 }));
    }
    // And the sentences as a real evaluation writes them.
    const lv = [line({ id: "a", name }), line({ id: "b", name, price: 100.5, band: { low: 100.4, high: 100.6 } })];
    for (const a of run(lv, [[99.5, at(10)], [99.95, at(10, 1)], ...mins(100.5, 10, 2, 7)]).sent) {
      seen.push(a.title);
      for (const e of a.events) seen.push(e.title, e.detail, e.follows);
    }
  }
  const all: HeldBackReason[] = ["price_feed_behind", "price_unreadable", "sample_out_of_order", "not_picked", "returned_inside_hold", "already_sent_this_session", "not_moved_away", "session_limit", "quiet_hours"];
  for (const reason of all) seen.push(heldBackLine(reason));
  assert.ok(seen.length > 200);
  for (const s of seen) { assert.ok(s.trim().length > 0); assert.doesNotMatch(s, banned, s); }
  assert.equal(levelFollows("A NAME THE DESK DOES NOT KNOW"), "The desk has no definition for this level, so it says nothing about what tends to follow.");
  assert.deepEqual([holdWords(300_000), holdWords(60_000), holdWords(45_000), clockOfMinutes(0), clockOfMinutes(12 * 60 + 5)], ["5 minutes", "1 minute", "45 seconds", "12:00 AM", "12:05 PM"]);
});

test("a price exactly on the level is neither side: it does not cancel a pending cross", () => {
  const lv = [line({ id: "L", name: "CEILING", price: 600 })];
  const r = run(lv, [[599, at(10)], [601, at(10, 1)], [601, at(10, 2)], [600.0, at(10, 3)], [601, at(10, 4)], [601, at(10, 5)], [601, at(10, 6)]]);
  assert.deepEqual(r.out[3].heldBack, []);
  assert.deepEqual(r.state.levels.L.pending, null);
  assert.deepEqual(run(lv, [[599, at(10)], [601, at(10, 1)], [601, at(10, 2)], [600.0, at(10, 3)]]).state.levels.L, { at: "600", side: "below", pending: { to: "above", sinceMs: at(10, 1) }, latched: true, fired: { "REACHED:up": { session: MON, movedAway: false } } });
  assert.equal(r.held.length, 0, "nothing recorded as a poke and return");
  const crossed = r.sent.flatMap((a) => a.events).filter((e) => e.kind === "CROSSED");
  assert.deepEqual(crossed.map((e) => [e.direction, e.atMs]), [["up", at(10, 6)]], "five minutes after the first read above, 10:01");
  assert.equal(r.out[5].sent.length, 0, "not before");
  // The price sitting on the level is "reached", once (it came from 1.00 away; the distance for reached is 0.60).
  assert.deepEqual(r.sent.flatMap((a) => a.events).map((e) => [e.kind, e.atMs]), [["REACHED", at(10, 3)], ["CROSSED", at(10, 6)]]);
  // A real return to the first side still cancels.
  const back = run(lv, [[599, at(10)], [601, at(10, 1)], [600.0, at(10, 2)], [599, at(10, 3)]]);
  assert.deepEqual(reasons(back.out[3]), ["returned_inside_hold"]);
});

test("the first read for a level only sets it up: a level the price is already at, or a band it is already in, sends nothing", () => {
  const at100 = run([line()], [[99.95, at(10)], [99.97, at(10, 1)], [100, at(10, 2)]]);
  assert.deepEqual([at100.sent.length, at100.held.length], [0, 0]);
  // It has to go away and come back to count as reached.
  const back = run([line()], [[99.95, at(10)], [99.5, at(10, 1)], [99.95, at(10, 2)]]);
  assert.deepEqual(back.sent.map((a) => [a.events[0].kind, a.events[0].direction, a.atMs]), [["REACHED", "up", at(10, 2)]]);

  const area = line({ id: "uva", name: "UNUSUAL-VOLUME AREA", price: 100.5, band: { low: 100, high: 101 } });
  const inside = run([area], [[100.5, at(10)], [100.7, at(10, 1)]]);
  assert.deepEqual([inside.sent.length, inside.held.length], [0, 0]);
  const reenter = run([area], [[100.5, at(10)], [102, at(10, 1)], [100.9, at(10, 2)]]);
  assert.deepEqual(reenter.sent.map((a) => [a.events[0].kind, a.events[0].direction, a.atMs]), [["ENTERED", "down", at(10, 2)]]);

  // A level added later, with the price already on it, is the same.
  const first = run([line()], [[99.5, at(10)]]);
  const added = run([line(), line({ id: "pin", name: "STRONGEST PIN", price: 99.5 })], [[99.5, at(10, 1)], [99.52, at(10, 2)]], first.state);
  assert.deepEqual([added.sent.length, added.held.length], [0, 0]);
});

test("tracking does not pile up: a level no longer listed is dropped once it has no alert from this session or the last", () => {
  // Never alerted: dropped as soon as it is not listed.
  const a = run([line({ id: "a" })], [[99.5, at(10)]]);
  assert.deepEqual(Object.keys(a.state.levels), ["a"]);
  const b = run([line({ id: "b" })], [[99.5, at(10, 1)]], a.state);
  assert.deepEqual(Object.keys(b.state.levels), ["b"]);

  // A new id every day, each one alerting: only today's and yesterday's are kept.
  const days = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15"];
  let state = emptyLevelAlertState();
  const sizes: number[] = [];
  for (const day of days) {
    const r = run([line({ id: `ceil-${day}` })], [[99.5, at(10, 0, day)], [99.95, at(10, 1, day)]], state);
    assert.equal(r.sent.length, 1, day);
    state = r.state; sizes.push(Object.keys(state.levels).length);
  }
  assert.deepEqual(sizes, [1, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(Object.keys(state.levels).sort(), ["ceil-2026-12-14", "ceil-2026-12-15"]);

  // Kept while it matters: taken off the list and put back in the same session, it does not alert the same way twice.
  const one = run([line()], [[99.5, at(10)], [99.95, at(10, 1)]]);
  const off = run([], [[99.5, at(10, 2)]], one.state);
  assert.deepEqual(Object.keys(off.state.levels), ["ceil"]);
  const on = run([line()], [[99.5, at(10, 3)], [99.95, at(10, 4)]], off.state);
  assert.deepEqual([on.sent.length, reasons(on.out[1])], [0, ["already_sent_this_session"]]);
});
