// The 13-week path's record (shared/modelsRecord.ts weeksToSave, server/modelsRecord.ts): one save a week, each dated
// range graded once on its own date's settled close, overlapping weeks counted by their separate end dates.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { buildQuarterlyTrajectory } from "../../server/quarterlyTrajectory";
import { createModelsRecord } from "../../server/modelsRecord";
import { addDays, etWallToEpochMs, isTradingDay, nextTradingDay, sessionCloseMs } from "../../shared/exchangeCalendar";
import { FLOW_BANNED } from "../../shared/flowRead";
import { WEEKS_RULE, weeksMissed, weeksToSave, type ModelsJson } from "../../shared/modelsRecord";
import type { DayBar } from "../../shared/outlookWindowRecord";
import { countRows, setLine, weeklyView, type RangeRow } from "../../shared/weeklyRecord";

const at = (d: string, h: number, m = 0) => etWallToEpochMs(d, h * 60 + m);
const MON = "2027-01-04";
/** The path as the server builds it, on made-up volatility. */
const path = (nowMs: number, spot = 7000) => buildQuarterlyTrajectory({ spot, vix: 16, vix9d: 15, vix3m: 18, callWall: 7100, putWall: 6900, gammaFlip: 7000, maxPain: null, totalGex: 1e9, composite: 50, nowMs, pricedAtMs: nowMs, ivTerm: [{ T: 0.05, atmIv: 0.15, w: 0.05 * 0.15 ** 2 }, { T: 0.35, atmIv: 0.17, w: 0.35 * 0.17 ** 2 }] as any });
const build = (nowMs: number, x: object = {}, top: object = {}): ModelsJson => ({ session: "live", horizons: { quarterly: { weeklyTrajectory: { ...(path(nowMs) as any), cone: { asOfMs: nowMs - 60_000, stale: false, lastSession: false }, ...x } } }, ...top });
const bars = (from: string, to: string, close: (d: string) => number, skip: string[] = []): DayBar[] => { const out: DayBar[] = []; for (let d = from; d <= to; d = addDays(d, 1)) if (isTradingDay(d) && !skip.includes(d)) out.push({ date: d, high: close(d) + 5, low: close(d) - 5, close: close(d) }); return out; };
const store = () => createModelsRecord(new DatabaseSync(":memory:"));

test("what is saved is the 13 dated ranges as drawn, each about its week's last session", () => {
  const now = at(MON, 10), t = weeksToSave(build(now), now), p = path(now);
  assert.ok(t.ok); assert.equal(t.save.weeks.length, 13); assert.equal(t.save.chainMs, now - 60_000);
  assert.deepEqual(t.save.weeks.map((w) => [w.lower, w.upper]), p.weeks.map((w) => [w.bear, w.bull]));
  assert.equal(p.weeks[11].weekEndDate, "2027-03-26");
  assert.equal(t.save.weeks[11].endDay, "2027-03-25", "Good Friday: the Thursday before");
});

test("no look-ahead and nothing old: only this session's option chain, in the morning, whole", () => {
  const now = at(MON, 10), why = (m: ModelsJson | null, n = now) => { const t = weeksToSave(m, n); return t.ok ? "saved" : t.why; };
  assert.equal(why(build(now)), "saved");
  assert.match(why(build(now), at(MON, 12)), /outside the save time/);
  assert.match(why(build(now), at(MON, 9, 34)), /outside the save time/);
  assert.match(why(null), /no current Models build/); assert.match(why(build(now, {}, { stale: true })), /no current/); assert.match(why(build(now, {}, { session: "last-close" })), /no current/);
  for (const cone of [null, { asOfMs: now + 1, stale: false, lastSession: false }, { asOfMs: now - 21 * 60_000, stale: false, lastSession: false }, { asOfMs: now, stale: true, lastSession: false }, { asOfMs: now, stale: false, lastSession: true }, { asOfMs: null, stale: false, lastSession: false }]) assert.match(why(build(now, { cone })), /not this morning's/, JSON.stringify(cone));
  assert.match(why(build(now, { sigmaSource: "realized_20d" })), /not from option prices/);
  assert.match(why(build(now, { weeks: path(now).weeks.slice(1) })), /not whole/);
  assert.match(why(build(now, { weeks: path(at("2026-12-28", 10)).weeks })), /not whole|saved/);
});

test("one save a week, never changed, graded once on each date's own settled close", () => {
  const s = store(), now = at(MON, 10);
  assert.equal(s.weeksDue(at(MON, 8)), false);
  assert.match(s.weeksLine(at(MON, 8)), /none yet\. A week is saved from Jan 4, 2027\.$/);
  assert.equal(s.saveWeeks(build(now), now), null);
  assert.equal(s.saveWeeks(build(at("2027-01-06", 10)), at("2027-01-06", 10)), "not due", "the same week");
  const lohi = s.rows().map((r) => (r as RangeRow).lo);
  const fri = "2027-01-08", [w1] = s.rows() as RangeRow[];
  assert.equal(w1.forDay, fri);
  // A running bar on the day itself grades nothing; the settled close does, and only that date's row.
  assert.equal(s.grade("$SPX", bars(MON, fri, () => 7000), at(fri, 15)), 0);
  assert.deepEqual(s.due(sessionCloseMs(fri)! + 21 * 60_000, true), ["$SPX"]);
  assert.equal(s.grade("$SPX", bars(MON, fri, (d) => (d === fri ? w1.hi! : 1e4)), sessionCloseMs(fri)! + 21 * 60_000), 1, "prices on the way do not count, and the edge is inside");
  assert.equal(s.grade("$SPX", bars(MON, fri, () => 1), sessionCloseMs(fri)! + 22 * 60_000), 0, "a grade is final");
  assert.deepEqual((s.rows() as RangeRow[]).map((r) => r.outcome).slice(0, 2), ["inside", null]);
  // The second date's bar is missing while later ones are there: not graded, never a miss.
  assert.equal(s.grade("$SPX", bars(MON, "2027-01-20", () => 7000, ["2027-01-15"]), at("2027-01-21", 10)), 1);
  const second = (s.rows() as RangeRow[])[1]; assert.equal(second.outcome, "not graded"); assert.ok(second.why);
  assert.deepEqual(s.rows().map((r) => (r as RangeRow).lo), lohi, "a grade changes no range");
});

test("weeks that overlap: the separate end dates are said, and no percentage shows before thirty of them", () => {
  const s = store(); let d = MON;
  for (let i = 0; i < 4; i++) { assert.equal(s.saveWeeks(build(at(d, 10)), at(d, 10)), null); d = addDays(d, 7); while (!isTradingDay(d)) d = nextTradingDay(d); }
  const read = at("2027-02-01", 10);
  s.grade("$SPX", bars(MON, "2027-01-29", () => 7000), read);
  const rows = s.rows() as RangeRow[], c = countRows(rows);
  assert.deepEqual([c.ranges.saved, c.ranges.n, c.rangeDays, c.rangeEnds], [52, 10, 4, 4], "4 + 3 + 2 + 1 ranges about four Fridays");
  assert.equal(setLine(rows), "52 ranges saved, 10 of 10 closes inside (n=10) on 4 separate end dates; 42 waiting.");
  assert.match(s.weeksLine(read), /^Record of this path, 4 weekly saves since Jan 4, 2027: 52 ranges saved, 10 of 10 closes inside \(n=10\) on 4 separate end dates; 42 waiting\. Latest save: Jan 26, 2027, 10:00 AM ET, from an option chain of 9:59 AM ET\.$/);
  assert.match(weeklyView(rows, { asOfMs: read }).sets[0].line, /on 4 separate end dates/);
  // Thirty save days about one date are one close: no percentage.
  const same = Array.from({ length: 40 }, (_, i): RangeRow => ({ ...rows[0], savedDay: addDays(MON, i), outcome: "inside", forDay: "2027-04-02" }));
  assert.doesNotMatch(setLine(same), /%/);
  assert.match(setLine(same.map((r, i) => ({ ...r, forDay: addDays("2027-04-02", i % 30) }))), /, 100%/);
});

test("a week whose save time is over with no save is counted as missed, and is in no count", () => {
  const s = store(); s.weeksDue(at(MON, 8));
  const fri = "2027-01-08";
  assert.doesNotMatch(s.weeksLine(at(fri, 11, 59)), /missed/, "it can still be saved");
  assert.match(s.weeksLine(at(fri, 12)), /none yet\. .* 1 week was missed and is in no count\.$/);
  // Saved in the second week; the third (Martin Luther King Day opens it) is missed, the fourth is under way.
  assert.equal(s.saveWeeks(build(at("2027-01-13", 10)), at("2027-01-13", 10)), null);
  assert.match(s.weeksLine(at("2027-01-25", 9)), /1 weekly save since Jan 4, 2027: 13 ranges saved.* 2 weeks were missed and are in no count\. Latest save/);
  assert.equal(weeksMissed(MON, ["2027-01-06", "2027-01-13"], at("2027-01-15", 13)), 0);
  assert.equal(weeksMissed("2027-01-08", [], at("2027-01-09", 9)), 1, "a record that starts on a Friday owes that week");
  assert.equal(weeksMissed("2027-03-29", ["2027-03-29"], at("2027-03-29", 13)), 0);
  assert.equal(weeksMissed("2027-03-22", [], at("2027-03-25", 12)), 1, "Good Friday: that week's last chance is Thursday noon");
});

test("the words, and where the chain's time comes from", () => {
  assert.doesNotMatch(WEEKS_RULE, FLOW_BANNED); assert.doesNotMatch(store().weeksLine(at(MON, 8)), FLOW_BANNED);
  assert.match(WEEKS_RULE, /not independent/);
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  assert.match(read("server/routes.ts"), /cone = \{ asOfMs: spxChain\.asOfMs \?\? null, stale: spxChain\.stale === true/);
  assert.match(read("server/weeklyRecord.ts"), /peek=1", \{ timeoutMs: 5_000 \}\), Date\.now\(\)\)/, "the clock is read with the build in hand");
});
