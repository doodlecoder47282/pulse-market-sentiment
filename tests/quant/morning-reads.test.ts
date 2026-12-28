// X7, C7, R-X4: the morning reads of the Chart banner, the 12-expiry map, the Heatseeker strike map and the pivot card
// (shared/morningReads.ts, server/morningReads.ts), on made-up sessions with known answers and an in-memory database.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { FLOW_BANNED } from "../../shared/flowRead";
import { etWallToEpochMs, sessionCloseMs } from "../../shared/exchangeCalendar";
import type { IntraBar } from "../../shared/levelBoard";
import {
  MORNING_CARDS, MORNING_DISTANCE, firstMorning, gradeMorning, morningCardView, morningDetailLines, morningSaveOf, morningWindow, nextMorningLookMs, type MorningCardId,
} from "../../shared/morningReads";
import { LEVEL_RECORD_RULES } from "../../shared/levelRecord";
import { buildPivotProjection } from "../../server/pivotProjection";
import { WEEKLY_RULE, weeklyView, type LevelRow } from "../../shared/weeklyRecord";
import { createMorningReads, takeMorning } from "../../server/morningReads";
import { readRecordRows } from "../../server/weeklyRecordRows";

const D = "2027-01-04", NEXT = "2027-01-05"; // a Monday and a Tuesday
const at = (day: string, h: number, m = 0, s = 0) => etWallToEpochMs(day, h * 60 + m) + s * 1000;
const NOW = at(D, 9, 45, 20);
const chainMs = at(D, 9, 45);
const spx = { map12: { spot: 7000, chain: { asOfMs: chainMs }, levels: { callWall: 7100, putWall: 6900, gammaFlip: 6950 } }, heat: { spot: 7000, chainAsOfMs: chainMs, totals: { callWall: 7050, putWall: 6975, zeroGamma: 6990 }, sharedTurningPoint: { value: 6980, readAtMs: chainMs } }, pivot: { spot: 6995, chartBars: [{ t: at("2026-12-30", 0) / 1000 }, { t: at("2026-12-31", 0) / 1000 }], monthlyPriorOhlc: { o: 6900, h: 7050, l: 6850, c: 6990 }, quarterlyPriorOhlc: { o: 6700, h: 7050, l: 6600, c: 6990 }, gammaWallsAtMs: chainMs, levels: [{ label: "M-R1", price: 7060 }, { label: "callWall", price: 7090 }, { label: "SMA50", price: null }] } };
const replies: Record<MorningCardId, unknown> = { banner: { spot: 700, asOf: chainMs / 1000, levels: { callWall: 710, putWall: 690, zeroGamma: 695, maxPain: 700, maxPainScope: "nearest" } }, ...spx };
const saved = (id: MorningCardId, r: unknown = replies[id], now = NOW) => morningSaveOf(id, r, now);

/** A whole session of 1-minute bars at `base`, with the given minutes changed. */
function bars(day: string, base: number, over: Record<number, Partial<IntraBar>> = {}, drop: number[] = []): IntraBar[] {
  const open = at(day, 9, 30), n = (sessionCloseMs(day)! - open) / 60_000;
  return Array.from({ length: n }, (_, i) => ({ t: open + i * 60_000, open: base, high: base + 1, low: base - 1, close: base, ...over[i] })).filter((_, i) => !drop.includes(i));
}
const store = () => { const db = new DatabaseSync(":memory:"); db.exec("CREATE TABLE index_minute_bars (symbol TEXT, t INTEGER, o REAL, h REAL, l REAL, c REAL, PRIMARY KEY (symbol, t))"); return { db, s: createMorningReads(db as any) }; };
const put = (db: DatabaseSync, symbol: string, xs: IntraBar[]) => { const q = db.prepare("INSERT OR REPLACE INTO index_minute_bars VALUES (?,?,?,?,?,?)"); for (const b of xs) q.run(symbol, b.t, b.open, b.high, b.low, b.close); };

test("the save time: 9:45 to 10:00 AM ET on trading days, and the timer meets it", () => {
  assert.deepEqual([at(D, 9, 44, 59), at(D, 9, 45), at(D, 9, 59, 59), at(D, 10), at("2027-01-02", 9, 45), at("2027-01-01", 9, 45)].map(morningWindow), ["early", "open", "open", "late", "closed", "closed"]);
  assert.equal(nextMorningLookMs(at(D, 9, 43), true), 120_000, "never past the save time");
  assert.equal(nextMorningLookMs(at(D, 9, 45), true), 60_000);
  assert.equal(nextMorningLookMs(at(D, 9, 45), false), 300_000);
  assert.deepEqual([firstMorning(at(D, 9, 0)), firstMorning(at(D, 10, 1)), firstMorning(at("2027-01-02", 12))], [D, NEXT, D]);
});

test("each card's own levels are what is saved, named by its own calculation", () => {
  const keys = (id: MorningCardId) => { const t = saved(id); assert.ok(t.ok, JSON.stringify(t)); return t.save.levels.map((l) => [l.key, l.price]); };
  assert.deepEqual(keys("banner"), [["call-side-above", 710], ["net-zero", 695], ["put-side-below", 690], ["max-pain-expiry", 700]]);
  assert.deepEqual(keys("map12"), [["map-calming-above", 7100], ["net-zero", 6950], ["map-swing-below", 6900]]);
  assert.deepEqual(keys("heat"), [["map-calming-above", 7050], ["net-zero", 6980], ["map-swing-below", 6975]], "the turning point the header shows");
  assert.deepEqual(keys("pivot"), [["pivot:M-R1", 7060], ["pivot:callWall", 7090]], "a level that was not read is left out, not filled in");
});

test("no look-ahead: nothing stamped after the save, from before the open or old gets in", () => {
  const why = (id: MorningCardId, x: object, now = NOW) => { const t = saved(id, { ...(replies[id] as object), ...x }, now); return t.ok ? "saved" : t.why; };
  assert.match(why("heat", { chainAsOfMs: NOW + 1 }), /after the save/);
  assert.match(why("heat", { chainAsOfMs: at(D, 9, 29) }), /before this session's open/);
  assert.match(why("heat", { chainAsOfMs: null }), /no time/);
  assert.match(why("heat", { chainStale: true }), /stale/);
  assert.match(why("map12", { chain: { asOfMs: chainMs, lastSession: true } }), /last session/);
  assert.match(why("banner", { spot: null }), /no price/);
  assert.match(why("heat", { totals: {}, sharedTurningPoint: null }), /no level/);
  assert.match(why("heat", {}, at(D, 10)), /outside the save time/);
  assert.equal(saved("banner", null).ok, false);
  // The clock is read with the reply in hand: a reply that arrives at 10:00 is not a 9:59 save.
  const { s } = store(); let now = at(D, 9, 59, 50);
  return takeMorning(s, async (p) => { now = at(D, 10, 0, 5); return replies[MORNING_CARDS.find((c) => c.path === p)!.id]; }, () => now).then((n) => { assert.equal(n, 0); assert.equal(s.reply(now).cards.heat!.mornings, 0); });
});

test("Heatseeker's turning point has its own read time: an old one is left out, never replaced", () => {
  const keys = (sharedTurningPoint: unknown) => { const t = saved("heat", { ...spx.heat, sharedTurningPoint }); assert.ok(t.ok); return t.save.levels.map((l) => l.key); };
  const two = ["map-calming-above", "map-swing-below"];
  for (const readAtMs of [at("2026-12-31", 15), at(D, 9, 29), NOW + 1, null]) assert.deepEqual(keys({ value: 6980, readAtMs }), two, String(readAtMs));
  assert.equal(keys({ value: 6980, readAtMs: at(D, 9, 31) }).length, 3);
  assert.equal(keys(null).length, 3, "none shared: the map's own is what the card shows");
});

test("the pivot card: bars to the session before, fresh, with a real month; stale flags refuse a save", () => {
  const why = (id: MorningCardId, x: object) => { const t = saved(id, { ...(replies[id] as object), ...x }); return t.ok ? "saved" : t.why; };
  const day = (d: string) => ({ t: at(d, 0) / 1000 });
  assert.equal(why("pivot", {}), "saved");
  assert.equal(why("pivot", { chartBars: [day("2026-12-31"), day(D)] }), "saved", "today's running bar after it");
  assert.equal(why("pivot", { chartBars: [day("2026-12-30")] }), "its daily bars end on Dec 30, 2026, not Dec 31, 2026");
  assert.match(why("pivot", { chartBars: [day("2026-12-30"), day(D)] }), /end on Dec 30, 2026/, "today's bar does not hide a gap");
  assert.match(why("pivot", { chartBars: [] }), /no dates/);
  // A family left off the card is not a whole morning: asked for again, never saved short.
  assert.match(why("pivot", { notRead: [{ family: "monthly", reason: "1 of its 20 sessions has no daily bar" }] }), /its monthly levels were not read \(1 of its 20 sessions/);
  assert.match(why("pivot", { chainStale: true, gammaWallsState: "last_session" }), /the last session's/);
  assert.match(why("pivot", { gammaWallsAtMs: null, gammaWallsReason: "the S&P 500 chain was not read" }), /option levels were not read: the S&P 500 chain/);
  assert.match(why("pivot", { barsStale: true }), /held copy/);
  for (const id of ["pivot", "banner"] as const) assert.match(why(id, { chainStale: true }), /stale copy/);
  const flat = (k: number) => ({ o: 6995, h: 6995 * (1 + k), l: 6995 * (1 - k), c: 6995 });
  assert.match(why("pivot", { monthlyPriorOhlc: flat(0.05) }), /prior month is a stand-in/);
  assert.match(why("pivot", { quarterlyPriorOhlc: flat(0.1) }), /prior quarter is a stand-in/);
  // The stand-in as the pivot code makes it today, or its absence once that is removed: never saved as prices.
  const made = buildPivotProjection({ symbol: "^GSPC", spot: 7000, bars: Array.from({ length: 40 }, (_, i) => ({ t: 1_500_000_000 + i * 86_400, close: 7000 + i })) }) as any;
  if (made.monthlyPriorOhlc) assert.match(why("pivot", { ...made, chartBars: [day("2026-12-31")] }), /stand-in/);
  else assert.ok(!made.levels.some((l: any) => /^[MQ]-/.test(l.label)));
  const routes = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(routes, /chainStale: gammaWalls \? chainStale : false, barsStale \}\)/);
  assert.match(routes, /gammaWallsState = gammaWallsAtMs == null \? "not_read" : chainStale \? "stale" : "ok";/, "a stale copy is never called current");
  assert.equal(routes.split("bars = cached.bars; barsStale = true;").length - 1, 2, "both held copies say so");
});

test("the weekly rule states each held-or-broke distance", () => {
  assert.match(WEEKLY_RULE, new RegExp(`Signals' morning levels a 1-minute close ${LEVEL_RECORD_RULES.awayPts} index points back`));
  assert.match(WEEKLY_RULE, new RegExp(`those four cards ${(MORNING_DISTANCE * 100).toFixed(2).replace(".", "\\.")}% of the level`));
  assert.match(WEEKLY_RULE, /unusual-volume areas, a close beyond the far edge/);
});

test("the store: once a day for each card, never written again, a late card asked for again", async () => {
  const { db, s } = store();
  s.begin(at(D, 8)); s.begin(at("2027-02-01", 8));
  assert.equal(s.since(), D, "a later start never moves it");
  const ask = (skip: string | null) => async (p: string) => { const c = MORNING_CARDS.find((x) => x.path === p)!; return c.id === skip ? null : replies[c.id]; };
  const said: string[] = [];
  assert.equal(await takeMorning(s, ask("pivot"), () => NOW, (l) => said.push(l)), 3);
  assert.match(said.join(), /pivot card: the card's read did not answer/);
  assert.deepEqual(s.due(NOW).map((c) => c.id), ["pivot"]);
  assert.equal(await takeMorning(s, ask(null), () => NOW + 60_000), 1);
  assert.deepEqual(s.due(NOW + 60_000), []);
  const before = JSON.stringify(db.prepare("SELECT * FROM morning_read_levels").all());
  assert.match(s.save("heat", { ...spx.heat, totals: { callWall: 1 } }, NOW + 120_000)!, /already saved/);
  assert.equal(JSON.stringify(db.prepare("SELECT * FROM morning_read_levels").all()), before);
  assert.deepEqual(s.due(at(D, 10)), []);
  assert.equal(s.due(at(NEXT, 9, 46)).length, 4);
});

test("the grade: the first touch after the save, held or broke by one distance, whole sessions only", () => {
  const dist = 7100 * MORNING_DISTANCE; // 10.65 points
  const levels = [{ key: "map-calming-above", price: 7100 }], close = sessionCloseMs(D)!;
  const g = (over: Record<number, Partial<IntraBar>>, o: { now?: number; drop?: number[]; levels?: typeof levels } = {}) => gradeMorning(D, NOW, o.levels ?? levels, bars(D, 7000, over, o.drop), o.now ?? close + 30 * 60_000);
  assert.equal(g({}, { now: close - 1 }), null, "the session is not over");
  assert.equal(g({})!.get("map-calming-above")!.outcome, "not reached");
  // Minutes 0 to 15 (9:30 to 9:45) are before the save or hold it: a touch there is not seen.
  assert.equal(g({ 5: { high: 7200 }, 15: { high: 7200 } })!.get("map-calming-above")!.outcome, "not reached");
  assert.equal(g({ 60: { high: 7101 }, 61: { close: 7100 - dist - 0.1 } })!.get("map-calming-above")!.outcome, "held");
  assert.equal(g({ 60: { high: 7101, close: 7095 }, 61: { high: 7112, close: 7100 + dist + 0.1 } })!.get("map-calming-above")!.outcome, "broke");
  const stay = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [60 + i, { high: 7101, low: 7099, close: 7100 }]));
  assert.equal(g(stay)!.get("map-calming-above")!.outcome, "reached", "neither inside thirty minutes");
  assert.equal(g({}, { levels: [{ key: "map-calming-above", price: 7005 }] })!.get("map-calming-above")!.why, "at the price when saved");
  // A missing minute: waited for, then said as not known, never as a miss.
  assert.equal(g({}, { drop: [200] }), null);
  const late = g({}, { drop: [200], now: close + 11 * 86_400_000 })!.get("map-calming-above")!;
  assert.deepEqual([late.outcome, late.maybe], ["not graded", true]);
  // What came before the save never changes a grade.
  const a = g({ 60: { high: 7101 }, 61: { close: 7080 } })!, b = g({ 2: { high: 7300, low: 6800 }, 60: { high: 7101 }, 61: { close: 7080 } })!;
  assert.deepEqual([...a], [...b]);
});

test("grades are stored once, reach the weekly record under each tab, and a graded save keeps its levels", async () => {
  const { db, s } = store();
  s.begin(at(D, 8));
  await takeMorning(s, async (p) => replies[MORNING_CARDS.find((c) => c.path === p)!.id], () => NOW);
  const close = sessionCloseMs(D)!;
  assert.deepEqual(s.gradeDue(close), []);
  assert.deepEqual(s.gradeDue(close + 21 * 60_000).sort(), ["$SPX", "SPY"]);
  put(db, "$SPX", bars(D, 7000, { 60: { high: 7061, close: 7060 }, 61: { close: 7040 } }));
  assert.equal(s.grade(close + 21 * 60_000), 8, "the three index cards; the banner waits for SPY's own bars");
  assert.deepEqual(s.gradeDue(close + 21 * 60_000), ["SPY"]);
  put(db, "$SPX", bars(D, 7000));
  assert.equal(s.grade(close + 22 * 60_000), 0, "a grade is final");
  const { rows, unread } = await readRecordRows(db as any, close);
  assert.ok(!unread.some((u) => /Morning reads/.test(u.source)));
  const mine = rows as LevelRow[];
  assert.deepEqual([...new Set(mine.map((r) => `${r.tab}, ${r.set}`))].sort(), ["Chart, level banner, SPY", "Heatseeker, strike map, nearest expiry", "Models, pivot card", "Regime, 12-expiry map"]);
  assert.deepEqual(mine.filter((r) => r.set === "pivot card").map((r) => [r.name, r.outcome, r.reachedDay]), [["call wall", "not reached", null], ["monthly resistance 1", "held", D]]);
  assert.match(weeklyView(rows, { asOfMs: close }).weeks[0].lines.join("\n"), /Models, pivot card: 2 levels saved, 1 of 2 reached \(n=2\), 1 held and 0 broke\./);
  const r = s.reply(at(NEXT, 9, 0));
  assert.match(r.cards.pivot!.line, /^Record of these levels on the S&P 500, 1 morning since Jan 4, 2027: 2 levels saved, 1 of 2 reached \(n=2\)/);
  assert.match(r.cards.pivot!.line, /Latest save: Jan 4, 2027, 9:45 AM ET, from option data of 9:45 AM ET\.$/);
  assert.match(r.cards.banner!.line, /4 levels saved, none graded yet \(n=0\); 4 waiting/);
});

test("the Details say none yet and since when, missed mornings, and never a rate under the gate", () => {
  const row = (day: string, x: Partial<LevelRow> = {}): LevelRow => ({ kind: "level", tab: "Regime", set: "12-expiry map", symbol: "SPX", name: "turning point", value: 7000, savedMs: at(day, 9, 45), savedDay: day, outcome: "reached", reachedDay: day, ...x });
  const v = (rows: LevelRow[], now: number, x = {}) => morningCardView("map12", rows, { since: D, nowMs: now, ...x }).line;
  assert.equal(v([], at(D, 9)), "Record of these levels on the S&P 500: none yet. Mornings are saved from Jan 4, 2027.");
  assert.match(v([], at(D, 11)), /none yet.* 1 morning was missed and is in no count\./);
  assert.match(v([row(NEXT)], at(NEXT, 9, 50)), /1 morning was missed/, "today's save does not hide yesterday's miss");
  assert.doesNotMatch(v([row(D)], at(D, 11)), /missed|%/);
  assert.match(v([], at(D, 9), { off: "the sample edition saves nothing" }), /not kept, because the sample edition saves nothing\./);
  const reply = { state: "ok" as const, reason: null, rule: "The rule.", cards: { map12: morningCardView("map12", [], { since: D, nowMs: at(D, 9) }) } };
  assert.equal(morningDetailLines("map12", reply, false, "$SPX").length, 2);
  assert.match(morningDetailLines("map12", reply, false, "NVDA")[0], /kept on the S&P 500 only, not on NVDA/);
  assert.match(morningDetailLines("map12", null, true)[0], /not read \(the request failed\)/);
  assert.match(morningDetailLines("map12", null)[0], /being read/);
  for (const c of MORNING_CARDS) for (const l of [morningCardView(c.id, [row(D)], { since: D, nowMs: at(D, 11) }).line, ...morningDetailLines(c.id, { ...reply, cards: { [c.id]: reply.cards.map12 } }, false, "NVDA")]) assert.doesNotMatch(l, FLOW_BANNED, l);
});

test("all four cards show it, and the recorder runs with the server and stays off in the sample edition", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  for (const [f, id] of [["GammaContextBanner.tsx", "banner"], ["ThermalHeatmap.tsx", "map12"], ["TickerHeatmapCard.tsx", "map12"], ["Heatseeker.tsx", "heat"], ["models/PivotProjection.tsx", "pivot"]]) assert.match(read(`client/src/components/${f}`), new RegExp(`useMorningRecord\\("${id}", `), f);
  assert.match(read("server/routes.ts"), /startMorningReads\(\)/);
  assert.match(read("server/morningReads.ts"), /if \(timer \|\| isDemo\(\)\) return;/);
});
