// The option-level record: the morning ceiling, floor and turning point scored by the level record's rule.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { etWallToEpochMs, REGULAR_OPEN_MIN } from "../../shared/exchangeCalendar";
import { fewTouchesNote, optionSessionTouches, combineOptionLevelRecord, optionLevelRows, optionLevelRule, buildOptionLevelParts, planOfRow } from "../../shared/optionLevelRecord";
import type { IntraBar } from "../../shared/levelBoard";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const DATE = "2026-11-18"; // a Wednesday, full session
const OPEN = etWallToEpochMs(DATE, REGULAR_OPEN_MIN);
const AFTER = etWallToEpochMs("2026-11-19", REGULAR_OPEN_MIN);

/** 390 one-minute bars at `base`, with closes overridden by minute index. */
function day(base: number, over: Record<number, Partial<IntraBar>> = {}): IntraBar[] {
  return Array.from({ length: 390 }, (_, i) => ({ t: OPEN + i * 60_000, open: base, high: base, low: base, close: base, ...(over[i] ?? {}) }));
}
const plan = (takenMin: number, ceiling: number | null, floor: number | null, turningPoint: number | null) => ({ takenAtMs: OPEN + takenMin * 60_000 + 20_000, ceiling, floor, turningPoint });

test("a ceiling reached and closed 10 points back is held; a floor closed 10 points through is broke", () => {
  const bars = day(7000, {
    60: { high: 7050, close: 7049 },            // reaches the ceiling at 7050
    61: { high: 7049, low: 7038, close: 7039 }, // closes 11 back: held
    200: { low: 6950, close: 6952 },            // reaches the floor at 6950
    201: { low: 6935, close: 6938 },            // closes 12 through: broke
  });
  const out = optionSessionTouches(DATE, bars, plan(5, 7050, 6950, null), AFTER);
  assert.equal(out.skipped, null);
  const byKey = Object.fromEntries((out.touches ?? []).map((t) => [t.key, t.outcome]));
  assert.deepEqual(byKey, { ceiling: "held", floor: "broke" });
  const rec = combineOptionLevelRecord([out]);
  assert.deepEqual(rec.byLevel.map((r) => r.key), ["ceiling", "floor", "turning_point"]);
  assert.deepEqual(optionLevelRows(rec), ["Ceiling: named on 1 day, reached 1 time, 1 held, 0 broke", "Floor: named on 1 day, reached 1 time, 0 held, 1 broke", "Turning point: not named on any day read"]);
});

test("a level is scored only after the morning map was taken", () => {
  // The index trades through 7050 at 09:33, before the 09:35 map; afterwards it never returns.
  const bars = day(7000, { 3: { high: 7052, close: 7000 } });
  const out = optionSessionTouches(DATE, bars, plan(5, 7050, null, null), AFTER);
  assert.equal(out.skipped, null);
  assert.equal(out.touches!.length, 0, "a touch before the level was shown is not a touch of the level");
});

test("a level within 10 points of the price when the map is taken is not scored", () => {
  const out = optionSessionTouches(DATE, day(7000), plan(5, 7005, null, 6900), AFTER);
  assert.equal(out.skipped, null);
  assert.equal(out.startedNear, 1);
  assert.equal(out.touches!.length, 0);
});

test("ceiling and turning point at one price are one touch, counted on both rows and once in the total", () => {
  const bars = day(7000, { 60: { high: 7050, close: 7049 }, 61: { low: 7038, close: 7039 } });
  const rec = combineOptionLevelRecord([optionSessionTouches(DATE, bars, plan(5, 7050, null, 7050), AFTER)]);
  assert.equal(rec.total.touches, 1);
  assert.equal(rec.byLevel.find((r) => r.key === "ceiling")!.held, 1);
  assert.equal(rec.byLevel.find((r) => r.key === "turning_point")!.held, 1);
});

test("sessions that cannot be read are skipped with the reason; a session in progress is neither counted nor listed", () => {
  assert.match(optionSessionTouches(DATE, [], plan(5, 7050, 6950, 7000), AFTER).skipped ?? "", /no 1-minute bars/);
  assert.match(optionSessionTouches(DATE, day(7000).slice(0, 200), plan(5, 7050, 6950, 7000), AFTER).skipped ?? "", /200 of 390/);
  assert.match(optionSessionTouches(DATE, day(7000), plan(5, null, null, null), AFTER).skipped ?? "", /named no ceiling/);
  const live = optionSessionTouches(DATE, day(7000), plan(5, 7050, 6950, 7000), OPEN + 60 * 60_000);
  assert.equal(live.skipped, "session still in progress");
  const rec = combineOptionLevelRecord([live]);
  assert.equal(rec.sessions, 0);
  assert.equal(rec.skipped.length, 0);
});

test("the two measures are never added together", () => {
  const row = (kind: string | null) => planOfRow({ date_et: DATE, first_at: OPEN + 5 * 60_000, first_json: JSON.stringify({ landmarks: { wallAbove: 7050, magnetBelow: 6950, flip: null }, weighting: kind ? { kind } : undefined }) })!;
  const bars = new Map([[DATE, day(7000, { 60: { high: 7050, close: 7049 }, 61: { low: 7038, close: 7039 } })]]);
  const other = buildOptionLevelParts([row("oi_plus_quarter_volume")], bars, AFTER);
  assert.equal(other.current.record.sessions, 0, "a day mapped on the earlier measure is not in the current record");
  const unknown = buildOptionLevelParts([row(null)], bars, AFTER);
  assert.equal(unknown.current.record.sessions, 0, "a day with no recorded measure is not claimed for the current one");
  const hybrid = buildOptionLevelParts([row("oi_plus_quarter_volume")], bars, AFTER);
  assert.equal(hybrid.earlier!.record.total.held, 1);
  const oi = buildOptionLevelParts([row("oi")], bars, AFTER);
  assert.equal(oi.current.record.total.held, 1);
  assert.equal(oi.earlier, null);
  assert.equal(planOfRow({ date_et: DATE, first_at: null, first_json: "{}" }), null);
  assert.equal(planOfRow({ date_et: DATE, first_at: 1, first_json: "not json" }), null);
});

test("the rule sentence states the numbers in force and the card shows counts with the session count", () => {
  assert.match(optionLevelRule(), /10 points back .* 10 points beyond .* 30 minutes/);
  const c = read("client/src/components/OptionLevelRecordLine.tsx");
  assert.match(c, /sessions\(r\.sessions\)/, "the number of sessions is on the line");
  assert.match(c, /not a forecast/);
  assert.ok(!/%/.test(c.replace(/\/\/[^\n]*/g, "")), "counts only: no rate without its n");
  assert.match(read("client/src/components/TodayCard.tsx"), /<OptionLevelRecordLine \/>/);
});

test("the pin is scored as ceiling or floor on a day the card showed it there", () => {
  const p = (lm: any, spot: number) => planOfRow({ date_et: DATE, first_at: OPEN + 5 * 60_000, first_json: JSON.stringify({ spot, landmarks: lm }) })!.plan;
  assert.equal(p({ wallAbove: null, magnetBelow: 6950, pin: 7040, flip: null }, 7000).ceiling, 7040);
  assert.equal(p({ wallAbove: 7050, magnetBelow: null, pin: 6960, flip: null }, 7000).floor, 6960);
  assert.equal(p({ wallAbove: 7050, magnetBelow: 6950, pin: 7040, flip: null }, 7000).ceiling, 7050, "a wall is never replaced by the pin");
  assert.equal(p({ wallAbove: null, magnetBelow: null, pin: 7000, flip: null }, 7000).ceiling, null);
});

test("today without stored bars yet is in progress, not unreadable", () => {
  assert.equal(optionSessionTouches(DATE, [], plan(5, 7050, 6950, 7000), OPEN + 60_000).skipped, "session still in progress");
});

test("a level that was never named, or began at the price, is not reported as simply not reached", () => {
  const near = combineOptionLevelRecord([optionSessionTouches(DATE, day(7000), plan(5, 7005, 6900, null), AFTER)]);
  assert.deepEqual(near.kinds, { ceiling: { named: 1, startedNear: 1 }, floor: { named: 1, startedNear: 0 }, turning_point: { named: 0, startedNear: 0 } });
  assert.deepEqual(optionLevelRows(near), ["Ceiling: named on 1 day, already at the price on 1", "Floor: named on 1 day, not reached", "Turning point: not named on any day read"]);
  const two = combineOptionLevelRecord([
    optionSessionTouches(DATE, day(7000), plan(5, 7005, null, null), AFTER),
    optionSessionTouches("2026-11-17", day(7000).map((b) => ({ ...b, t: b.t - 86_400_000 })), { takenAtMs: OPEN - 86_400_000 + 5 * 60_000, ceiling: 7100, floor: null, turningPoint: null }, AFTER),
  ]);
  assert.equal(optionLevelRows(two)[0], "Ceiling: named on 2 days, already at the price on 1, not reached on the other 1");
});

test("a reached row accounts for every named day, and few touches carry a caution with the count", () => {
  const d2 = "2026-11-17";
  const shift = (bs: IntraBar[]) => bs.map((b) => ({ ...b, t: b.t - 86_400_000 }));
  const rec = combineOptionLevelRecord([
    optionSessionTouches(DATE, day(7000, { 60: { high: 7050, close: 7049 }, 61: { low: 7038, close: 7039 } }), plan(5, 7050, null, null), AFTER),
    optionSessionTouches(d2, shift(day(7000)), { takenAtMs: OPEN - 86_400_000 + 5 * 60_000, ceiling: 7100, floor: null, turningPoint: null }, AFTER),
  ]);
  assert.equal(optionLevelRows(rec)[0], "Ceiling: named on 2 days, reached 1 time, 1 held, 0 broke, not reached on 1");
  assert.match(fewTouchesNote(rec) ?? "", /^1 touch in 2 sessions .* too few to read as a rate/);
  assert.equal(fewTouchesNote({ ...rec, total: { ...rec.total, touches: 20 } }), null);
  assert.equal(fewTouchesNote({ ...rec, total: { ...rec.total, touches: 0 } }), null);
  assert.match(optionLevelRule(), /the level scored is the morning's: it can move during the day/);
});
