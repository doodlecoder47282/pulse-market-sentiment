// R-X4: the one weekly record. The counting and the gate (shared/weeklyRecord.ts), the Models rules and store
// (shared/modelsRecord.ts, server/modelsRecord.ts) and the reader of the records that exist
// (server/weeklyRecordRows.ts), on made-up sessions with known answers and an in-memory database whose tables are made
// by each record's own CREATE TABLE.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  NOT_RECORDED, RATE_MIN_SESSIONS, RECORD_TABS, countRows, levelText, rangeText, rateAllowed, setLine, weeklyDetails, weeklyFace, weeklyFaceText, weeklyView,
  type LevelRow, type RangeRow, type RecordRow,
} from "../../shared/weeklyRecord";
import { gradeLevelTo, gradePath, levelsToSave, pathToSave, saveWindowOpen, type ModelsJson } from "../../shared/modelsRecord";
import { gradeLevel, type DayBar } from "../../shared/outlookWindowRecord";
import { OUTLOOK_LEVEL_SETS } from "../../shared/outlookFace";
import { forecastDetails, forecastFace, type ForecastView } from "../../shared/forecastView";
import { BANNED_WORDS_RE } from "../../shared/gamePlanRules";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { etWallToEpochMs, nextTradingDay, sessionCloseMs } from "../../shared/exchangeCalendar";
import { createModelsRecord } from "../../server/modelsRecord";
import { SOURCES, readRecordRows } from "../../server/weeklyRecordRows";
import { MODEL, forecastView } from "../../server/forecastModel";
import { levelTextY, type PricedPath } from "../../shared/pricedPaths";
import { gamePlanFixture } from "../../shared/gamePlanFixture";
import { specOfOurPlan } from "../../shared/planGrading";
import { levelsFromWords } from "../../server/gamePlan";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const at = (day: string, h: number, m = 0) => etWallToEpochMs(day, h * 60 + m);
const bar = (date: string, low: number, high: number, close: number): DayBar => ({ date, low, high, close });
const level = (savedDay: string, outcome: LevelRow["outcome"], x: Partial<LevelRow> = {}): LevelRow => ({ kind: "level", tab: "Models", set: "Week levels", symbol: "SPX", name: "ceiling", value: 7000, savedMs: at(savedDay, 10), savedDay, outcome, reachedDay: null, ...x });
const range = (savedDay: string, outcome: RangeRow["outcome"], x: Partial<RangeRow> = {}): RangeRow => ({ kind: "range", tab: "Models", set: "priced paths", symbol: "SPX", name: "middle", lo: 1, hi: 2, forDay: savedDay, savedMs: at(savedDay, 10), savedDay, outcome, ...x });

test("counts: reached is given between two numbers, not graded is left out of n, waiting is in no count", () => {
  const d = "2026-12-14";
  const c = countRows([level(d, "reached"), level(d, "held"), level(d, "broke"), level(d, "not reached"), level(d, "not graded", { maybe: true }), level(d, "not graded"), level(d, null), range(d, "inside"), range(d, "outside"), range(d, "not graded"), range(d, null)]);
  assert.deepEqual(c.levels, { saved: 7, low: 3, high: 4, n: 5, held: 1, broke: 1, waiting: 1, leftOut: 1 });
  assert.deepEqual(c.ranges, { saved: 4, inside: 1, n: 2, waiting: 1, leftOut: 1 });
  assert.equal(levelText(c.levels), "between 3 and 4 of 5 reached (n=5)");
  assert.equal(rangeText(c.ranges), "1 of 2 closes inside (n=2)");
  assert.equal(levelText(countRows([]).levels), "none graded yet (n=0)");
});

test("the gate counts different save days, not rows, and no percentage shows before it", () => {
  assert.equal(RATE_MIN_SESSIONS, 30);
  assert.deepEqual([29, 30].map(rateAllowed), [false, true]);
  // Two hundred rows from one morning are one session.
  const many = Array.from({ length: 200 }, (_, i) => level("2026-12-14", i % 2 ? "reached" : "not reached"));
  assert.doesNotMatch(setLine(many), /%/);
  const days: RecordRow[] = []; let d = "2026-10-01";
  for (let i = 0; i < 30; i++) { d = nextTradingDay(d); days.push(level(d, i < 12 ? "reached" : i < 15 ? "not graded" : "not reached", { maybe: i >= 12 && i < 15 })); }
  assert.doesNotMatch(setLine(days.slice(0, 29)), /%/);
  assert.match(setLine(days), /between 12 and 15 of 30 reached \(n=30\), between 40% and 50%/);
  // A row still waiting, or left out, does not move the gate.
  assert.doesNotMatch(setLine([...days.slice(0, 29), level(d, null), level(d, "not graded")]), /%/);
  // One week and the face never show one, whatever the gate says.
  const v = weeklyView(days, { asOfMs: 0 });
  assert.match(v.sets[0].line, /%/);
  assert.doesNotMatch(JSON.stringify(v.weeks) + weeklyFaceText(weeklyFace(v)), /%/);
});

test("weeks: Monday to Friday by the save day, a holiday week too, newest first; two sources are never one rate", () => {
  const v = weeklyView([level("2026-12-18", "reached", { reachedDay: "2026-12-21" }), level("2026-12-21", "not reached"), level("2026-12-24", null), range("2026-12-28", "inside"), range("2026-12-28", "outside", { set: "physics engine, middle 80%" })], { asOfMs: 0 });
  assert.deepEqual(v.weeks.map((w) => w.title), ["Week of Dec 28, 2026", "Week of Dec 21, 2026", "Week of Dec 14, 2026"]);
  assert.match(v.weeks[2].lines[0], /Reached: SPX ceiling 7,000 on Mon, Dec 21, 2026\./, "a level reached in a later week stays with the week it was saved in, with its own day");
  assert.equal(v.weeks[0].lines.length, 2);
  assert.equal(v.latest!.week, "2026-12-28");
});

test("a path is graded on its own date's settled close; a missing day is not graded, never a miss", () => {
  const m = { date: "2026-12-16", spot: 7000, lower: 6950, upper: 7050 };
  assert.equal(gradePath(m, [bar("2026-12-15", 1, 9000, 7000)]), null, "its date has not settled");
  assert.equal(gradePath(m, [bar("2026-12-16", 6000, 8000, 7050)])!.outcome, "inside", "the close counts, not the high or low; the edge is inside");
  assert.equal(gradePath(m, [bar("2026-12-16", 6950, 7100, 7051)])!.outcome, "outside");
  assert.equal(gradePath(m, [bar("2026-12-17", 6950, 7050, 7000)])!.outcome, "not graded");
  assert.equal(gradePath(m, [bar("2026-12-16", 690, 710, 700)])!.outcome, "not graded", "a split");
});

test("a level is graded only once its end date settles, by the same rule Outlook uses", () => {
  const save = "2026-12-14", end = "2026-12-18", days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
  const flat = (o: Record<number, Partial<DayBar>> = {}) => days.map((d, i) => ({ ...bar(d, 6980, 7020, 7000), ...o[i] }));
  const up = { price: 7040, side: "above" as const };
  assert.equal(gradeLevelTo(up, save, end, flat({ 1: { high: 7060 } }).slice(0, 4)), null, "reached on Tuesday, yet not counted before the week ends: the misses are not known yet");
  assert.deepEqual(gradeLevelTo(up, save, end, flat({ 1: { high: 7060 } })), { outcome: "reached", reachedDay: "2026-12-15", maybe: false, why: null });
  assert.equal(gradeLevelTo(up, save, end, flat())!.outcome, "not reached");
  assert.equal(gradeLevelTo(up, save, end, flat({ 0: { high: 7041 } }))!.maybe, true, "only the save day's high got there");
  assert.equal(gradeLevelTo(up, save, end, flat({ 2: { low: 7060, high: 7080, close: 7070 } }))!.reachedDay, "2026-12-16", "gapped over");
  assert.equal(gradeLevelTo(up, save, end, flat().filter((_, i) => i !== 2))!.outcome, "not graded", "a day is missing");
  assert.equal(gradeLevelTo({ price: 7000, side: "at" }, save, end, flat())!.outcome, "not graded");
  // Against Outlook's own function, over many made-up weeks.
  let seed = 5; const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let k = 0; k < 500; k++) {
    let c = 7000; const w = days.map((d) => { const close = c + (r() - 0.5) * 80, b = bar(d, Math.min(c, close) - r() * 20, Math.max(c, close) + r() * 20, close); c = close + (r() - 0.5) * 20; return b; });
    const l = { price: 7000 + (r() - 0.5) * 160, side: r() < 0.5 ? "above" as const : "below" as const };
    const a = gradeLevelTo(l, save, end, w)!, b = gradeLevel({ value: l.price, side: l.side, set: OUTLOOK_LEVEL_SETS.bars.name }, save, w)!;
    assert.deepEqual([a.outcome, a.reachedDay, a.maybe], [b.outcome, b.reachedDay, b.why === "save-day-touch"]);
  }
});

const D = "2026-12-14";
const path = (x: Partial<PricedPath> = {}, now = at(D, 10)): PricedPath => ({ name: "SPX", state: "ok", reason: null, spot: 7000, priceAsOfMs: now - 60_000, stale: false, lastSession: false, from: "each expiry's option prices", marks: [{ day: 1, date: D, lower: 6980, base: 7001, upper: 7020 }, { day: 2, date: "2026-12-15", lower: 6970, base: 7002, upper: 7030 }], ...x });

test("only the morning's own current read is saved", () => {
  assert.deepEqual([at(D, 9, 34), at(D, 9, 35), at(D, 11, 59), at(D, 12), at("2026-12-19", 10), at("2026-12-25", 10)].map(saveWindowOpen), [false, true, true, false, false, false]);
  const now = at(D, 10);
  assert.equal(pathToSave(path(), now)!.marks.length, 2);
  for (const bad of [{ stale: true }, { lastSession: true }, { state: "not_read" as const }, { priceAsOfMs: null }, { priceAsOfMs: now - 21 * 60_000 }, { priceAsOfMs: now + 1 }, { spot: null }, { name: "VIX" }]) assert.equal(pathToSave(path(bad), now), null, JSON.stringify(bad));
  assert.equal(pathToSave(path({ marks: [{ day: 1, date: "2026-12-11", lower: 1, base: 2, upper: 3 }, { day: 1, date: D, lower: 3, base: 2, upper: 1 }] }), now), null, "a date already past, and lines out of order");
  const m: ModelsJson = { session: "live", horizons: { weekly: { spot: 7000, targetIso: "2026-12-18", chainAsOfMs: now - 1000, levelSource: { own: ["floor"] }, levels: [{ kind: "callWall", price: 7100 }, { kind: "putWall", price: 6900 }, { kind: "spot", price: 7000 }, { kind: "zeroGamma", price: 7002 }] }, daily: { spot: 7000, targetIso: D, chainAsOfMs: now - 1000, chainStale: true, levels: [{ kind: "callWall", price: 7100 }] } } };
  assert.deepEqual(levelsToSave(m, now).map((l) => [l.view, l.kind, l.side, l.own]), [["weekly", "callWall", "above", false], ["weekly", "putWall", "below", true], ["weekly", "zeroGamma", "at", false]]);
  assert.deepEqual(levelsToSave({ ...m, stale: true }, now), []);
  assert.deepEqual(levelsToSave({ ...m, session: "last-close" }, now), []);
});

test("the store: one save a session, graded once from settled bars, no look-ahead", () => {
  const s = createModelsRecord(new DatabaseSync(":memory:"));
  const now = at(D, 10);
  assert.equal(s.savePaths({ paths: [path(), path({ name: "VIX" }), path({ name: "SPY", spot: 700, marks: [{ day: 1, date: D, lower: 698, base: 700, upper: 702 }] })] }, now), 3);
  assert.equal(s.savePaths({ paths: [path({ spot: 7010, marks: [{ day: 1, date: D, lower: 1, base: 2, upper: 3 }] })] }, now + 600_000), 0, "the first read stands");
  const m = (price: number, t: number): ModelsJson => ({ session: "live", horizons: { weekly: { spot: 7000, targetIso: "2026-12-18", chainAsOfMs: t - 1000, levelSource: { shared: ["ceiling"], own: [] }, levels: [{ kind: "callWall", price }] } } });
  assert.equal(s.saveLevels(m(7100, now), now), 1);
  assert.equal(s.saveLevels(m(7150, at("2026-12-15", 10)), at("2026-12-15", 10)), 0, "one save for each end date");
  assert.deepEqual(s.due(at(D, 15), false), []);
  // Bars read while the session trades hold today's price so far: they grade nothing.
  assert.equal(s.grade("$SPX", [bar(D, 6900, 7200, 7000)], at(D, 15)), 0);
  assert.equal(s.trial(at(D, 15)).record.length, 0);
  assert.equal(s.trial(at(D, 15)).today!.spot, 7000);
  assert.deepEqual(s.due(sessionCloseMs(D)! + 21 * 60_000, true).sort(), ["$SPX", "SPY"]);
  assert.equal(s.grade("$SPX", [bar(D, 6900, 7050, 7000)], sessionCloseMs(D)! + 21 * 60_000), 1, "one path date; the SPY row waits for SPY's bars");
  assert.equal(s.grade("$SPX", [bar(D, 6900, 7050, 1)], sessionCloseMs(D)! + 22 * 60_000), 0, "a grade is final");
  const got = s.rows();
  assert.deepEqual(got.filter((r) => r.symbol === "SPX" && r.kind === "range").map((r) => r.outcome), ["inside", null]);
  assert.deepEqual(got.filter((r) => r.kind === "level").map((r) => [r.set, r.name, r.outcome]), [["Week levels", "ceiling", null]]);
  assert.deepEqual(s.trial(at("2026-12-15", 10)).record.map((x) => [x.day, x.close]), [[D, 7000]]);
});

test("a saved level is named by where it was read: the shared map's ceiling, the model's own count, or a Month or 3 Months wall", () => {
  const now = at(D, 10), levels = [{ kind: "callWall", price: 7100 }, { kind: "putWall", price: 6900 }, { kind: "zeroGamma", price: 7050 }];
  const names = (src: { own: string[]; shared?: string[] } | null | undefined) => {
    const s = createModelsRecord(new DatabaseSync(":memory:"));
    const h = (targetIso: string, levelSource: typeof src) => ({ spot: 7000, targetIso, chainAsOfMs: now - 1000, levelSource, levels });
    s.saveLevels({ session: "live", horizons: { daily: h(D, src), weekly: h("2026-12-18", src), monthly: h("2027-01-15", null), quarterly: h("2027-03-19", null) } }, now);
    const of = (set: string) => s.rows().filter((r) => r.set === set).map((r) => r.name).sort();
    return { today: of("Today levels"), week: of("Week levels"), month: of("Month levels"), quarter: of("3 Months levels") };
  };
  const shared = names({ shared: ["ceiling", "floor", "turning point"], own: [] }), walls = ["call wall", "put wall", "turning point"];
  assert.deepEqual(shared, { today: ["ceiling", "floor", "turning point"], week: ["ceiling", "floor", "turning point"], month: walls, quarter: walls });
  assert.deepEqual(names({ shared: ["ceiling"], own: ["floor"] }).week, ["ceiling", "put wall · model's own count", "turning point"], "each level by its own source");
  // A view that says nothing about its source is saved as its own: a wall is never recorded as the shared ceiling.
  for (const none of [null, undefined]) {
    const own = ["call wall · model's own count", "put wall · model's own count", "turning point"];
    assert.deepEqual(names(none), { today: own, week: own, month: walls, quarter: walls });
  }
});

/** Each record's own CREATE TABLE statements, read out of its source, so a changed column fails here. */
function recordDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  for (const f of ["odteMapLedger", "protocolReplay", "intoCloseRecord", "outlookWindowRecord", "tickerPlayRecord", "volumeAreaRecord", "gamePlanStore", "projectionRecordStore", "physicsEngine", "mocPlayRecord", "morningReads"]) {
    for (const m of read(`server/${f}.ts`).matchAll(/CREATE TABLE IF NOT EXISTS [\s\S]*?\n\s*\);/g)) db.exec(m[0]);
  }
  for (const c of ["expiry", "why"]) try { db.exec(`ALTER TABLE outlook_week_levels ADD COLUMN ${c} TEXT`); } catch { /* there */ }
  return db;
}
const put = (db: DatabaseSync, table: string, row: Record<string, unknown>) => db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.keys(row).map(() => "?").join(", ")})`).run(...Object.values(row) as any[]);

test("the reader maps every record's own grade, and calls nothing that writes", async () => {
  const db = recordDb(), now = at("2026-12-28", 10), ms = at(D, 10);
  assert.deepEqual(await readRecordRows(db, now), { rows: [], unread: [] }, "empty tables: no rows, and none made up");
  put(db, "outlook_weeks", { week: D, day: D, saved_ms: ms, spot: 7000 });
  put(db, "outlook_week_windows", { week: D, from_day: D, to_day: "2026-12-18", expiry: "2026-12-18", lo: 6900, hi: 7100, graded_close: 7101 });
  put(db, "outlook_week_levels", { week: D, name: "ceiling", level_set: "x", value: 7050, side: "above", outcome: "not graded", why: "save-day-touch" });
  put(db, "outlook_week_levels", { week: D, name: "floor", level_set: "x", value: 6950, side: "below", outcome: "reached", reached_day: "2026-12-16" });
  const ic = { rules: 1, saved_ms: ms, price: 7000, move: 20, graded_ms: 1 };
  put(db, "into_close_log", { ...ic, day: D, pin: 7010, close: 7010 });
  put(db, "into_close_log", { ...ic, day: "2026-12-15", pin: 7010, close: 7040 });
  put(db, "into_close_log", { ...ic, day: "2026-12-16", pin: 7100, close: 7040 });
  put(db, "into_close_log", { ...ic, day: "2026-12-17", pin: 7010, close: null, graded_ms: null });
  const map = JSON.stringify({ spot: 7000, weighting: { kind: "oi" }, range: { low: 6960, high: 7040 }, landmarks: { wallAbove: 7030, magnetBelow: 6950, flip: 7002, pin: null } });
  put(db, "odte_map_days", { date_et: D, symbol: "$SPX", first_at: ms, first_json: map, settle_json: JSON.stringify({ settleInStraddle: true }) });
  put(db, "odte_map_days", { date_et: "2026-12-15", symbol: "$SPX", first_at: at("2026-12-15", 10), first_json: map });
  // D: every minute there; the price goes through the ceiling at 11:00 and stays, and never nears the floor.
  for (let i = 0; i < 390; i++) { const t = at(D, 9, 30) + i * 60_000, p = i < 90 ? 7000 : 7045; put(db, "index_minute_bars", { symbol: "$SPX", t, o: p, h: p + (i === 90 ? 0 : 1), l: i === 90 ? 7000 : p - 1, c: p }); }
  put(db, "play_plans", { ticker: "NVDA", day: D, side: "up", read_ms: ms, spot: 180, trigger_px: 182, stop_px: 180, target_px: 185, rules: 1, outcome: "stop first" });
  put(db, "play_plans", { ticker: "NVDA", day: D, side: "down", read_ms: ms, spot: 180, trigger_px: 178, stop_px: 180, target_px: 175, rules: 1, outcome: "not fired" });
  const area = { day: D, symbol: "SPY", rules: 1, side: "above", price: 700, dollars: 1, days: 1, saved_ms: ms };
  put(db, "volume_area_log", { ...area, low: 710, high: 712, outcome: "turned back", touch_ms: at("2026-12-16", 11), final: 1 });
  put(db, "volume_area_log", { ...area, low: 720, high: 722, outcome: "not reached", final: 0 });
  const plan = { view: "weekly", start_iso: D, end_iso: "2026-12-18", label: "x", saved_at: at("2026-12-12", 10), rules_version: "1", spec_json: JSON.stringify({ breakout: { level: 7100, next: null }, breakdown: { level: 6900, next: null }, inner: { lo: 6950, hi: 7050 }, outer: { lo: 6900, hi: 7100 } }) };
  put(db, "game_plans", { ...plan, window_key: "a", kind: "saved", grade_json: JSON.stringify({ breakout: { mark: true }, breakdown: { mark: null, why: "the level was at the start price" }, close_inner: { mark: false }, close_outer: { mark: true } }) });
  put(db, "game_plans", { ...plan, window_key: "b", kind: "rebuilt", grade_json: "{}" });
  put(db, "stock_projection_log", { day: D, symbol: "SPY", horizon: 1, rules: 1, target_date: D, spot: 700, q10: 690, q25: 695, q75: 705, q90: 710, saved_ms: ms, graded_ms: 1, close: 70, in50: null });
  put(db, "engine_forecast_log", { anchor_date: D, symbol: "SPX", horizon: 1, rules: "2026.12.07-2", target_date: "2026-12-15", anchor_close: 7000, q10: 1, q25: 2, q75: 3, q90: 4, b10: 1, b90: 4, saved_ms: ms, graded_ms: 1, in80: 1 });
  put(db, "moc_plays", { day: D, saved_ms: ms, rules: 2, type: "x", direction: "long", entry: 7010, outcome: "not triggered" });
  const { rows, unread } = await readRecordRows(db, now);
  assert.deepEqual(unread, []);
  const of = (set: string) => rows.filter((r) => r.set === set).map((r) => r.outcome);
  assert.deepEqual(of("windows ahead"), ["outside"]);
  assert.deepEqual(countRows(rows.filter((r) => r.set === "nearest levels")).levels, { saved: 2, low: 1, high: 2, n: 2, held: 0, broke: 0, waiting: 0, leftOut: 0 });
  assert.deepEqual(of("into the close"), ["inside", "outside", "not graded", null]);
  assert.deepEqual(of("morning priced range"), ["inside", "not graded"], "a day whose settle was never recorded is not graded");
  const morning = rows.filter((r) => r.set === "morning levels" && r.savedDay === D);
  assert.deepEqual(morning.map((r) => [r.name, r.outcome]), [["ceiling", "broke"], ["floor", "not reached"], ["turning point", "not graded"]]);
  assert.deepEqual(rows.filter((r) => r.set === "morning levels" && r.savedDay === "2026-12-15").map((r) => r.outcome), ["not graded", "not graded", "not graded"], "no bars: not graded, not a miss");
  assert.deepEqual(of("play card triggers").sort(), ["not reached", "reached"]);
  assert.deepEqual(of("unusual-volume areas"), ["held", null]);
  assert.deepEqual(of("Week game plan"), ["reached", "not graded"], "a rebuilt plan is not a saved one");
  assert.deepEqual([of("Week game plan, inner range"), of("Week game plan, outer range")], [["outside"], ["inside"]]);
  assert.deepEqual([of("ticker bands, middle half"), of("physics engine, middle 80%"), of("picker triggers")], [["not graded"], ["inside"], ["not reached"]]);
  // One source that cannot be read is named and leaves the rest.
  db.exec("DROP TABLE play_plans");
  const cut = await readRecordRows(db, now);
  assert.deepEqual(cut.unread, [{ source: "Play cards", why: "its table has not been made yet" }]);
  assert.equal(cut.rows.length, rows.length - 2);
  assert.doesNotMatch(read("server/weeklyRecordRows.ts"), /\b(INSERT|UPDATE|DELETE|CREATE)\b/);
  assert.equal(SOURCES.length, 11);
});

test("a saved game plan's levels are named by the plan's own source; one saved without a source names no calculation", async () => {
  const spec = { breakout: { level: 7100, next: null }, breakdown: { level: 6900, next: null } };
  const names = async (levelsFrom: string | null | undefined, plan: string | null = null) => {
    const db = recordDb();
    put(db, "game_plans", { view: "weekly", window_key: "a", kind: "saved", start_iso: D, end_iso: "2026-12-18", label: "x", saved_at: at("2026-12-12", 10), rules_version: "1", plan_json: plan, spec_json: JSON.stringify({ ...spec, ...(levelsFrom === undefined ? {} : { levelsFrom }) }) });
    const { rows, unread } = await readRecordRows(db, at("2026-12-28", 10));
    assert.deepEqual(unread, []);
    return rows.map((r) => r.name);
  };
  const line = (shared: string[], own: string[]) => levelsFromWords({ view: "week", shared, own }, null);
  assert.deepEqual(await names(line(["ceiling", "floor"], [])), ["ceiling", "floor"]);
  assert.deepEqual(await names(line(["ceiling"], ["floor"])), ["ceiling", "put wall"]);
  assert.deepEqual(await names(line([], ["ceiling", "floor"])), ["call wall", "put wall"]);
  for (const none of [undefined, null] as const) assert.deepEqual(await names(none), ["level above", "level below"]);
  // A plan saved before the spec held it: the plan itself says where its levels were read.
  assert.deepEqual(await names(undefined, JSON.stringify({ levelsFrom: line(["floor"], ["ceiling"]) })), ["call wall", "floor"]);
  assert.deepEqual(await names(undefined, "{ not json"), ["level above", "level below"]);
  // What a save writes holds it.
  for (const view of ["weekly", "monthly"] as const) { const p = gamePlanFixture(view, "ok"); assert.ok(p.levelsFrom); assert.equal(specOfOurPlan(p).levelsFrom, p.levelsFrom); }
});

test("a level's words on the priced-paths chart stand clear of the candles", () => {
  const clear = (at: number, spans: Array<[number, number]>) => spans.every(([a, z]) => z < at - 10 || a > at + 3);
  assert.equal(levelTextY(100, [], 14, 330), 96, "on its line when nothing is there");
  assert.equal(levelTextY(100, [[80, 98]], 14, 330), 113, "under the line when candles are over it");
  for (const spans of [[[90, 120]], [[80, 98], [104, 130]], [[60, 160], [170, 175]]] as Array<Array<[number, number]>>) assert.ok(clear(levelTextY(100, spans, 14, 330)!, spans), JSON.stringify(spans));
  assert.equal(levelTextY(100, [[14, 330]], 14, 330), null, "no free place");
});

test("a level missing from a session with minutes missing may have been reached: it widens the count, it is not a miss", async () => {
  const db = recordDb(), map = JSON.stringify({ spot: 7000, weighting: { kind: "oi" }, landmarks: { wallAbove: 7100, magnetBelow: null, flip: null, pin: null } });
  put(db, "odte_map_days", { date_et: D, symbol: "$SPX", first_at: at(D, 10), first_json: map });
  for (let i = 0; i < 390; i++) if (i !== 200) put(db, "index_minute_bars", { symbol: "$SPX", t: at(D, 9, 30) + i * 60_000, o: 7000, h: 7001, l: 6999, c: 7000 });
  const l = countRows((await readRecordRows(db, at("2026-12-28", 10))).rows).levels;
  assert.deepEqual([l.low, l.high, l.n], [0, 1, 1]);
});

test("the forecast slot is empty: no model, no line, and the reason", () => {
  assert.equal(MODEL, null);
  const v = forecastView([], null);
  assert.deepEqual([v.state, v.today, v.recorded, v.needed], ["none", null, 0, 60]);
  assert.equal(forecastFace(v), "Forecast: no model is running here. 0 of 60 sessions recorded.");
  assert.match(forecastDetails(v)[0], /no model is set up for this card's forecast .* The ML lab is a separate service, and nothing here describes it\. A model needs about 60 recorded sessions/);
});

test("the face adds no results across sources: one ceiling saved four ways is four saved, not four reached", () => {
  const four = ["morning levels", "Today levels", "Week levels", "Week game plan"].map((set) => level("2026-12-14", "reached", { set, reachedDay: "2026-12-14" }));
  const v = weeklyView([...four, level("2026-12-14", null), level("2026-12-14", "not graded")], { asOfMs: 0 }), f = weeklyFace(v);
  assert.deepEqual(f.tiles, [{ label: "Levels saved", value: "6", sub: "4 graded, 1 waiting, 1 left out" }, { label: "Ranges saved", value: "0", sub: "0 graded, 0 waiting" }]);
  assert.doesNotMatch(weeklyFaceText(f), /reached|inside|\bof \d/);
  assert.equal(v.sets.filter((s) => /1 of 1 reached/.test(s.line)).length, 4, "each result is under its own source");
});

test("a saved price that the minute bars around its quote do not hold is left out; with no bar it is said to be unchecked", () => {
  const db = recordDb(), s = createModelsRecord(db), days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"];
  for (const d of days) {
    const now = at(d, 10);
    s.savePaths({ paths: [path({ priceAsOfMs: now - 30_000, marks: [{ day: 1, date: d, lower: 6980, base: 7000, upper: 7020 }] }, now)] }, now);
    // The third day has no bars; the fourth lacks the quote's own minute, and what is there would not fit.
    if (d !== days[2]) for (let k = -3; k < 3; k++) if (d !== days[3] || k !== -1) put(db, "index_minute_bars", { symbol: "$SPX", t: now + k * 60_000, o: 7000, h: d === days[1] || d === days[3] ? 6998 : 7000.5, l: 6995, c: 6997 });
    s.grade("$SPX", days.map((x) => bar(x, 6950, 7050, 7001)), sessionCloseMs(d)! + 21 * 60_000);
  }
  const t = s.trial(at("2026-12-18", 10));
  assert.deepEqual([t.record.map((x) => x.day), t.unchecked, t.mismatched], [[days[0], days[2], days[3]], 2, 1]);
  assert.match(forecastDetails(forecastView(t.record, null, null, t))[0], /not checked on 2: a minute bar around the quote is missing.* 1 left out: the saved price was outside/);
});

test("the morning levels: a finished session is loaded once, and a read never holds the server for long", async () => {
  const db = recordDb(), map = JSON.stringify({ spot: 7000, weighting: { kind: "oi" }, landmarks: { wallAbove: 7100, magnetBelow: null, flip: null, pin: null } });
  db.exec("BEGIN");
  for (const d of ["2026-12-14", "2026-12-15"]) {
    put(db, "odte_map_days", { date_et: d, symbol: "$SPX", first_at: at(d, 10), first_json: map });
    for (let i = 0; i < (d === D ? 390 : 200); i++) put(db, "index_minute_bars", { symbol: "$SPX", t: at(d, 9, 30) + i * 60_000, o: 7000, h: 7001, l: 6999, c: 7000 });
  }
  db.exec("COMMIT");
  let loads = 0;
  const seen = { exec: (q: string) => db.exec(q), prepare: (q: string) => { const st = db.prepare(q); return q.includes("FROM index_minute_bars") ? { all: (...p: any[]) => { loads++; return st.all(...p); }, get: st.get.bind(st), run: st.run.bind(st) } : st; } } as any;
  const a = await readRecordRows(seen, at("2026-12-17", 10));
  assert.equal(loads, 2);
  const b = await readRecordRows(seen, at("2026-12-17", 10));
  assert.equal(loads, 3, "only the session that is still missing minutes is read again");
  assert.deepEqual(a.rows, b.rows);
  assert.match(read("server/weeklyRecord.ts"), /schwabRequestContext\.run\(\{ interactive: false, route: "weekly-record" \}/);
});

test("the card: at most 40 words in every state, no banned word, full dates, no line drawn unless a model passed", () => {
  const big = Array.from({ length: 1900 }, (_, i): RecordRow => (i % 2 ? level("2026-12-14", i % 3 ? "reached" : i % 5 ? "not graded" : null, { maybe: i % 7 === 0 }) : range("2026-12-14", i % 4 ? "inside" : null)));
  const views = [null, weeklyView([], { asOfMs: 0 }), weeklyView([], { asOfMs: 0, unread: [{ source: "a", why: "b" }, { source: "c", why: "d" }] }), weeklyView([], { asOfMs: 0, off: "the sample edition saves nothing" }), weeklyView(big, { asOfMs: 0 }), weeklyView([level("2026-12-14", null)], { asOfMs: 0 })];
  const f = (state: ForecastView["state"], today = false): ForecastView => ({ state, recorded: 61, needed: 60, unchecked: 3, mismatched: 1, name: "x, version 1", inputs: ["the gap"], today: today ? { lower: 6900, base: 7000, upper: 7100, spot: 7001, day: D, savedMs: at(D, 10) } : null, why: ["Refused: it did not beat no change by more than luck."], score: null });
  const forecasts = [null, f("none"), f("waiting"), f("refused"), f("passed"), f("passed", true)];
  for (const v of views) for (const failed of [false, true]) for (const x of forecasts) {
    const face = `Weekly record. ${weeklyFaceText(weeklyFace(v, failed))} ${forecastFace(x)} ${x?.today ? "Upper Base Lower" : ""} Details`;
    assert.ok(wordCount(face) <= CARD_WORD_BUDGET, `${wordCount(face)}: ${face}`);
    const all = [face, ...(v ? weeklyDetails(v) : []), ...forecastDetails(x)].join(" ");
    assert.doesNotMatch(all, BANNED_WORDS_RE, all.match(BANNED_WORDS_RE)?.[0]);
  }
  const card = read("client/src/components/models/WeeklyRecordCard.tsx");
  assert.match(card, /f\?\.state === "passed" && f\.today && <ForecastLines/);
  assert.equal(card.split("<ForecastLines").length, 2, "drawn in one place");
});

test("the layout scan allows this card's own height and nothing wider", () => {
  const scan = read("tests/ux/phone-layout-scan.mjs"), a = scan.indexOf("const chipRoom ="), b = scan.indexOf("\nasync function w5Copy", a);
  const compare = new Function("W5_ANCHORS", `${scan.slice(a, b)}\nreturn w5Compare;`)([["copy"], ["score"], ["weekly", "", false, "head-only"], ["after"]]);
  const box = (top: number, height: number) => ({ top, left: 0, width: 300, height });
  const base = { copy: box(0, 40), score: box(52, 100), after: box(164, 500) };
  for (const [width, h] of [[390, 221.5], [1024, 183.85], [1920, 207.85]]) {
    const head = (d: number) => ({ ...base, weekly: box(164, h - 12 + d), after: box(164 + h + d, 500) });
    assert.deepEqual(compare(head(0), base, width).diffs, []);
    for (const d of [-2, 2]) assert.ok(compare(head(d), base, width).diffs.length > 0, `${width} ${d}`);
    assert.deepEqual(compare(head(5), head(5), width).diffs, [], "once the base has the card nothing is taken out");
  }
});

test("what is not recorded is said, each with why; no timer, no copied grading, off in the sample edition", () => {
  assert.deepEqual(RECORD_TABS, ["Signals", "Outlook", "Chart", "Models", "Heatseeker", "Trade Desk", "Regime"]);
  for (const w of ["Heatseeker after the morning", "Regime calls", "Trade Desk level board", "Models VIX paths", "Edge Lab", "Crypto"]) assert.ok(NOT_RECORDED.some((n) => n.where === w && n.why.length > 20), w);
  const srv = read("server/weeklyRecord.ts");
  assert.doesNotMatch(srv + read("server/modelsRecord.ts"), /setInterval|setTimeout/);
  assert.match(srv, /peek=1/);
  assert.match(srv, /if \(isDemo\(\)\) return;/);
  assert.match(read("server/routes.ts"), /recordPaths\(paths\)/);
  for (const f of ["server/modelsRecord.ts", "server/weeklyRecordRows.ts"]) assert.match(read(f), /levelLabel\(/, `${f}: names come from shared/levelPlainName.ts`);
});
