// The Models week board and its share image (owner, Sunday, December 13, 2026): the levels and their option-priced
// odds off the one CDF grid, the week ranges, the expiries table, the day cards and the weekday count with its n, the
// title's full dates with the year, at most 40 words on every face, no banned word in any string the cards, the Copy
// for AI text or the image can hold, and the gatherer's honest "not read" (shared/weekBoard.ts, server/weekBoard.ts,
// shared/dowTiming.ts dayTable).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { CARD_WORD_BUDGET } from "../../shared/aiContext";
import { BANNED_WORDS_RE } from "../../shared/gamePlanRules";
import { buildGamePlan, centralBand } from "../../shared/gamePlan";
import { fixtureInputs, gamePlanFixture, GAME_PLAN_FIXTURE_STATES } from "../../shared/gamePlanFixture";
import { dayTable, timingWeeks, type DayBar } from "../../shared/dowTiming";
import {
  IMAGE_DISCLAIMER, IMAGE_MARK, WEEK_BOARD_GAPS, eventName, eventTime, houseLevelName, WEEK_CARDS, WEEK_FACE_WORDS, WEEK_IMAGE, WEEK_SIDE_CARDS, buildWeekBoard, cdfAt, dayMoves, faceStrings, faceWords, houseWords, imageTexts,
  levelOdds, niceStep, notRead, weekAi, weekBannedWord, weekBoardStrings, weekDetails, weekFaces, weekImageSpec, weekTitle, type WeekBoardInputs,
} from "../../shared/weekBoard";
import { gatherWeekInputs, getWeekBoard, type WeekBoardDeps } from "../../server/weekBoard";
import { PANELS, STACK_KEYS } from "../../shared/workspacePanels";

const MON_1030 = etWallToEpochMs("2026-12-14", 10 * 60 + 30);
const WED_1200 = etWallToEpochMs("2026-12-16", 12 * 60);
const EMOJI = /\p{Extended_Pictographic}/u;
const WEEK = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];

/** Made-up daily bars: a slow walk ending at 7,066 on Friday, December 11, 2026 (sample data). */
function bars(untilIso = "2026-12-11", n = 520): DayBar[] {
  const out: DayBar[] = [];
  let d = new Date(`${untilIso}T12:00:00Z`).getTime();
  let c = 7066;
  for (let k = 0; out.length < n; k++) {
    const iso = new Date(d).toISOString().slice(0, 10), dow = new Date(d).getUTCDay();
    if (dow >= 1 && dow <= 5) { const o = c - ((k * 7) % 23) + 11; out.push({ date: iso, open: o, high: Math.max(o, c) + 14 + (k % 5), low: Math.min(o, c) - 12 - (k % 4), close: c }); c = c - ((k * 13) % 17) + 8; }
    d -= 86_400_000;
  }
  return out.reverse();
}

function inputs(nowMs = MON_1030, over: Partial<WeekBoardInputs> = {}): WeekBoardInputs {
  const gi = fixtureInputs("weekly", nowMs);
  const daily = bars(nowMs === WED_1200 ? "2026-12-15" : "2026-12-11");
  return {
    nowMs, sample: false, plan: buildGamePlan(gi), cdf: gi.model!.cdf, oddsWhy: null, vixTerm: 1.08,
    daily: { state: "ok", reason: null, asOfMs: nowMs, value: daily },
    terms: { state: "ok", reason: null, asOfMs: nowMs, value: WEEK.map((expiry, k) => ({ expiry, oneSigma: 58 * Math.sqrt(k + 1) })) },
    vix: { state: "ok", reason: null, asOfMs: nowMs, value: daily.slice(-40).map((b, k) => ({ date: b.date, close: 18 + (k % 7) * 0.8 })) },
    stacks: { state: "ok", reason: null, asOfMs: nowMs, value: { h1: { alignment: "bull", line: 7061.4 }, m15: { alignment: "mixed", line: 7066.2 } } },
    expiries: WEEK.map((iso, k) => ({ iso, heat: { state: "ok", reason: null, callWall: 7150 + k * 10, putWall: 7000 - k * 25, sign: k % 2 ? 1 : -1, readAtMs: nowMs - 180_000 }, maxPain: { value: 7075 + k * 25, reason: null } })),
    maxPainAtMs: nowMs - 180_000,
    timing: { table: dayTable(timingWeeks(daily, null)), reason: null, passFace: null, detail: "Day-of-week timing: no edge found (n=103 weeks)." },
    events: { state: "ok", reason: null, asOfMs: nowMs, value: WEEK.map((iso, k) => ({ iso, events: k === 2 ? [{ title: "FOMC 2pm", time: "2:00 PM ET", estimated: false }, { title: "Retail Sales", time: "8:30 AM ET", estimated: true }, { title: "MSFT", time: "4:05 PM ET", estimated: false }] : k === 3 ? [{ title: "Jobless Claims", time: "8:30 AM ET", estimated: true }] : [] })) },
    ...over,
  };
}

test("the title carries both full dates and the year; a week across New Year carries both years", () => {
  assert.equal(weekTitle("2026-12-14"), "SPX week of Monday, December 14 to Friday, December 18, 2026");
  assert.equal(weekTitle("2026-12-28"), "SPX week of Monday, December 28, 2026 to Friday, January 1, 2027");
  const b = buildWeekBoard(inputs());
  assert.equal(b.title, "SPX week of Monday, December 14 to Friday, December 18, 2026");
  assert.equal(b.mondayIso, "2026-12-14");
  const spec = weekImageSpec(b);
  assert.match(spec.asOf, /^As of \d{1,2}:\d{2} (AM|PM) Eastern, Monday, December 14, 2026$/);
  assert.equal(spec.file, "batcave-spx-week-2026-12-14");
});

test("levels: the plan's ceiling, hold line and floor with the nearest ladder level each way, highest first, each with odds on its far side from the price", () => {
  const i = inputs();
  const b = buildWeekBoard(i);
  const names = b.levels.rows.map((r) => `${r.name} ${Math.round(r.price)}`);
  assert.deepEqual(names.slice(0, 1), ["Ceiling 7195"]);
  assert.ok(names.includes("Hold line 7023") && names.includes("Floor 6883"));
  for (let k = 1; k < b.levels.rows.length; k++) assert.ok(b.levels.rows[k - 1].price > b.levels.rows[k].price);
  const pts = i.cdf!.points;
  for (const r of b.levels.rows) {
    assert.equal(r.side, r.price >= 7066 ? "above" : "below");
    const p = cdfAt(pts, r.price)!;
    assert.ok(Math.abs((r.odds as number) - (r.side === "above" ? 1 - p : p)) < 1e-12, r.name);
    assert.ok((r.odds as number) > 0 && (r.odds as number) < 0.5, `${r.name}: a level away from the price is reached by the close less than half the time`);
  }
  // The sample grid is a normal spread of 127 points around 7,066: the ceiling (7,195) sits about one of them up.
  const ceil = b.levels.rows.find((r) => r.kind === "ceiling")!;
  assert.ok(Math.abs((ceil.odds as number) - 0.155) < 0.01, String(ceil.odds));
  assert.equal(b.levels.expiry, "2026-12-18");
});

test("the grid is read by straight lines and never past its ends; no grid, no odds", () => {
  const pts = [{ k: 100, p: 0.1 }, { k: 200, p: 0.5 }, { k: 300, p: 0.9 }];
  assert.ok(Math.abs(cdfAt(pts, 150)! - 0.3) < 1e-12);
  assert.equal(cdfAt(pts, 200), 0.5);
  assert.equal(cdfAt(pts, 99), null);
  assert.equal(cdfAt(pts, 301), null);
  assert.equal(levelOdds(pts, 250, 200).side, "above");
  assert.ok(Math.abs(levelOdds(pts, 250, 200).odds! - 0.3) < 1e-12);
  assert.ok(Math.abs(levelOdds(pts, 150, 200).odds! - 0.3) < 1e-12 && levelOdds(pts, 150, 200).side === "below");
  assert.deepEqual(levelOdds(null, 250, 200), { side: "above", odds: null });
  const b = buildWeekBoard(inputs(MON_1030, { cdf: null, oddsWhy: "the Week view's odds are not option-priced right now" }));
  assert.ok(b.levels.rows.length >= 3 && b.levels.rows.every((r) => r.odds == null));
  assert.equal(b.range.bands.length, 0);
  const f = weekFaces(b);
  assert.match(f.levels.sub!, /^Odds not read: /);
  assert.match(f.range.sub!, /^Ranges not read: /);
  assert.equal(f.levels.odds, null);
  assert.ok(!faceStrings(f.levels).some((s) => /%/.test(s)), "no percentage is shown without a grid");
});

test("week range: the central 50%, 75% and 90% of the same grid the Game plan's bands come from, each inside the next", () => {
  const i = inputs();
  const b = buildWeekBoard(i);
  assert.deepEqual(b.range.bands.map((x) => x.coverage), [0.5, 0.75, 0.9]);
  assert.deepEqual(b.range.bands[0], centralBand(i.cdf!.points, 0.5));
  assert.deepEqual({ lo: b.range.bands[0].lo, hi: b.range.bands[0].hi }, { lo: b.plan.bands!.inner.lo, hi: b.plan.bands!.inner.hi });
  for (let k = 1; k < 3; k++) assert.ok(b.range.bands[k].lo < b.range.bands[k - 1].lo && b.range.bands[k].hi > b.range.bands[k - 1].hi);
  assert.deepEqual(b.range.pricedMove, { lo: 7066 - 127, hi: 7066 + 127, optionPriced: true });
});

test("day moves: each remaining day's own expiry, around the price now; a day with no expiry priced is not read, never scaled", () => {
  const m = dayMoves(WEEK, [{ expiry: "2026-12-14", oneSigma: 50 }, { expiry: "2026-12-16", oneSigma: 90 }], 7000, MON_1030);
  assert.deepEqual([...m.keys()], ["2026-12-14", "2026-12-16"]);
  assert.deepEqual(m.get("2026-12-14"), { lo: 6950, hi: 7050, midLo: 7000 - 0.6745 * 50, midHi: 7000 + 0.6745 * 50, sigma: 50 });
  // A session that has closed is not priced.
  assert.deepEqual([...dayMoves(WEEK, WEEK.map((expiry) => ({ expiry, oneSigma: 40 })), 7000, WED_1200).keys()], ["2026-12-16", "2026-12-17", "2026-12-18"]);
  const b = buildWeekBoard(inputs(MON_1030, { terms: { state: "ok", reason: null, asOfMs: MON_1030, value: [{ expiry: "2026-12-18", oneSigma: 127 }] } }));
  assert.equal(b.days[0].priced, null);
  assert.match(b.days[0].pricedWhy!, /no expiry of its own/);
  assert.equal(Math.round(b.days[4].priced!.hi), 7193);
});

test("day cards: Monday to Friday, a finished session shows its real bar, a holiday says closed, the weekday shares come with their n", () => {
  const b = buildWeekBoard(inputs(WED_1200));
  assert.deepEqual(b.days.map((d) => d.iso), WEEK);
  assert.deepEqual(b.days.map((d) => d.status), ["done", "done", "ahead", "ahead", "ahead"]);
  assert.ok(b.days[1].bar && b.days[1].priced == null);
  assert.equal(b.days[0].callWall, null, "a settled expiry has no wall");
  assert.deepEqual(b.expiries.rows.map((r) => r.status), ["expired", "expired", "ahead", "ahead", "ahead"]);
  const f = weekFaces(b);
  assert.equal(f.days.cards.length, 5);
  assert.equal(f.days.cards[0].title, "Mon, Dec 14, 2026");
  assert.ok(faceStrings(f.days.cards[1]).includes("Closed at"));
  assert.ok(faceStrings(f.days.cards[2]).includes("By the close") && faceStrings(f.days.cards[2]).includes("Middle half"));
  for (const c of f.days.cards) assert.ok(faceStrings(c).some((s) => /^n=\d[\d,]* weeks$/.test(s)), `${c.title}: the shares carry their n`);
  // Christmas week 2026: Friday, December 25 is a holiday.
  const gi = fixtureInputs("weekly", etWallToEpochMs("2026-12-21", 630));
  const x = buildWeekBoard({ ...inputs(), nowMs: gi.nowMs, plan: buildGamePlan(gi) });
  assert.equal(x.days[4].status, "closed");
  assert.match(faceStrings(weekFaces(x).days.cards[4]).join(" "), /Market closed: Christmas/);
  assert.equal(x.expiries.rows[4].status, "closed");
});

test("the weekday count: shares add to one, each with the weeks counted, and the chance beside it", () => {
  const t = dayTable(timingWeeks(bars(), null));
  assert.ok(t.weeks > 90);
  const sum = (xs: number[]) => xs.slice(1).reduce((s, x) => s + x, 0);
  assert.ok(Math.abs(sum(t.highShare) - 1) < 1e-9 && Math.abs(sum(t.lowShare) - 1) < 1e-9);
  assert.equal(sum(t.highCount), t.weeks);
  assert.ok(Math.abs(sum(t.highChance) - 1) < 1e-9 && Math.abs(sum(t.lowChance) - 1) < 1e-9);
  assert.deepEqual(dayTable([]), { weeks: 0, firstWeek: null, lastWeek: null, highCount: [0, 0, 0, 0, 0, 0], lowCount: [0, 0, 0, 0, 0, 0], highShare: [0, 0, 0, 0, 0, 0], lowShare: [0, 0, 0, 0, 0, 0], highChance: [0, 0, 0, 0, 0, 0], lowChance: [0, 0, 0, 0, 0, 0] });
  const b = buildWeekBoard(inputs());
  const f = weekFaces(b).dayodds;
  assert.match(f.sub!, /^n=\d+ weeks, [A-Z][a-z]{2} \d{1,2}, \d{4} to [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  assert.deepEqual(f.odds, { basis: "counted", n: b.dayOdds.table!.weeks });
  assert.equal(f.rows.length, 2);
  assert.ok(f.rows.every((r) => r.slice(1).every((c) => c.odds === true && /%$/.test(c.t))));
  // No history: not read with the reason, no share anywhere.
  const none = weekFaces(buildWeekBoard(inputs(MON_1030, { timing: { table: null, reason: "Schwab returned no daily $SPX bars", passFace: null, detail: "Day-of-week timing: not read." } })));
  assert.match(none.dayodds.notRead!, /^Not read: Schwab returned no daily/);
  assert.ok(none.days.cards.every((c) => !faceStrings(c).some((s) => /Week low here/.test(s))));
});

test("every odds figure on a face is backed: counted with its n, or option-priced with its expiry", () => {
  for (const now of [MON_1030, WED_1200]) {
    const f = weekFaces(buildWeekBoard(inputs(now)));
    for (const c of [f.vix, f.trend, f.levels, f.range, f.expiries, f.dayodds, ...f.days.cards]) {
      const has = c.rows.some((r) => r.some((x) => x.odds));
      if (!has) continue;
      assert.ok(c.odds, `${c.id}: an odds figure with no backing`);
      const text = faceStrings(c).join(" ");
      if (c.odds!.basis === "counted") assert.match(text, /n=\d/, c.id);
      else assert.match(text, /option-priced, Dec 18, 2026/, c.id);
    }
  }
});

test("trend: the price against the week's and the day's pivot, the 60 and 15-minute stacks, each named; a part not read says why", () => {
  const b = buildWeekBoard(inputs());
  assert.deepEqual(b.trend.rows.map((r) => r.tf), ["Week", "Day", "60 min", "15 min"]);
  assert.ok(["above", "below", "at"].includes(b.trend.rows[0].state) && b.trend.rows[0].line != null);
  assert.equal(b.trend.rows[2].state, "up");
  assert.equal(b.trend.rows[3].state, "mixed");
  const x = buildWeekBoard(inputs(MON_1030, { daily: notRead([], "Schwab answered 502"), stacks: notRead({ h1: null, m15: null }, "Schwab's 1-minute bars were not read") }));
  assert.deepEqual(x.trend.rows.map((r) => r.state), ["not_read", "not_read", "not_read", "not_read"]);
  assert.match(weekDetails(x)["models-week-trend"].join(" "), /Week: not read \(Schwab answered 502\)/);
  assert.equal(x.chart!.candles.length, 0);
});

test("every face holds at most 40 words, in every state and with every part missing", () => {
  assert.equal(WEEK_FACE_WORDS, CARD_WORD_BUDGET);
  const cases: WeekBoardInputs[] = [
    inputs(), inputs(WED_1200), { ...inputs(), sample: true },
    inputs(MON_1030, { timing: { table: dayTable(timingWeeks(bars(), null)), reason: null, passFace: "Weekly high most often Fri: 31% vs 25% chance (n=347, p=0.004)", detail: "x" } }),
    inputs(MON_1030, { cdf: null, oddsWhy: "the Week view's odds are not option-priced right now (no accepted option-implied distribution)", terms: notRead([], "Schwab $SPX chain unavailable: not connected"), vix: notRead([], "Schwab returned no daily $VIX bars"), daily: notRead([], "Schwab answered 502"), stacks: notRead({ h1: null, m15: null }, "x"), events: notRead([], "the calendar was not read"), expiries: [], timing: { table: null, reason: "the history was not read", passFace: null, detail: "x" } }),
    ...GAME_PLAN_FIXTURE_STATES.map((s) => ({ ...inputs(), plan: gamePlanFixture("weekly", s) })),
  ];
  let most = 0;
  for (const i of cases) {
    const f = weekFaces(buildWeekBoard(i));
    for (const c of [f.vix, f.trend, f.levels, f.range, f.expiries, f.dayodds, ...f.days.cards, weekImageSpec(buildWeekBoard(i)).plan]) {
      const w = faceWords(c);
      most = Math.max(most, w);
      assert.ok(w <= WEEK_FACE_WORDS, `${c.id} (${i.plan.state}): ${w} words: ${faceStrings(c).join(" | ")}`);
    }
  }
  assert.ok(most >= 20, "the fullest face is measured");
});

test("no banned word and no emoji in any string the cards, their Details, Copy for AI or the image can hold; a calendar title loses the word", () => {
  for (const i of [inputs(), inputs(WED_1200), { ...inputs(), sample: true }, ...GAME_PLAN_FIXTURE_STATES.map((s) => ({ ...inputs(), plan: gamePlanFixture("weekly", s) }))]) {
    const b = buildWeekBoard(i);
    assert.equal(weekBannedWord(b), null, JSON.stringify(weekBannedWord(b)));
    for (const s of weekBoardStrings(b)) assert.ok(!EMOJI.test(s), s);
  }
  for (const g of WEEK_BOARD_GAPS) assert.ok(!BANNED_WORDS_RE.test(`${g.part} ${g.why}`), g.part);
  assert.equal(houseWords("Target earnings"), "earnings");
  // The chart's own tag for a stretch level, in the house's words; a calendar's time and name the normal way.
  assert.equal(houseLevelName("Downside target"), "Downside level");
  assert.equal(houseLevelName("Week R1"), "Week R1");
  assert.equal(eventTime("8:30am et"), "8:30 AM ET");
  assert.equal(eventTime("2pm"), "2:00 PM ET");
  assert.equal(eventTime("2:00 PM ET"), "2:00 PM ET");
  assert.equal(eventTime("after the close"), "after the close");
  assert.equal(eventName("Retail Sales 8:30am"), "Retail Sales");
  assert.equal(eventName("FOMC 2pm"), "FOMC");
  assert.equal(eventName("MSFT"), "MSFT");
  {
    const gi = fixtureInputs("weekly", MON_1030);
    gi.fractal.levels = [];
    gi.model!.levels = gi.model!.levels.filter((l) => l.kind !== "dominantMag" && l.kind !== "extremeVac");
    const x = buildWeekBoard({ ...inputs(), plan: buildGamePlan(gi) });
    assert.equal(weekBannedWord(x), null, JSON.stringify(x.levels.rows));
  }
  const b = buildWeekBoard(inputs(MON_1030, { events: { state: "ok", reason: null, asOfMs: 0, value: [{ iso: "2026-12-14", events: [{ title: "Sell Side Target Survey", time: "10:00 AM ET", estimated: false }, { title: "Bias", time: "11:00 AM ET", estimated: false }] }] } }));
  assert.deepEqual(b.days[0].events.map((e) => `${e.time} ${e.title}`), ["10:00 AM ET Side Survey"]);
  assert.equal(weekBannedWord(b), null);
});

test("the share image: a fixed 2000 by 1300 at 2x, text never under 22 px, the title, the Eastern as-of time, the source line, the mark and the notice, nothing private", () => {
  assert.deepEqual(WEEK_IMAGE, { width: 2000, height: 1300, scale: 2, minTextPx: 22 });
  const b = buildWeekBoard(inputs());
  const s = weekImageSpec(b);
  const t = imageTexts(s);
  assert.ok(t.includes(b.title) && t.includes(s.asOf) && t.includes(IMAGE_MARK) && t.includes(IMAGE_DISCLAIMER));
  assert.equal(IMAGE_MARK, "Batcave");
  assert.equal(IMAGE_DISCLAIMER, "Not financial advice. For education only.");
  assert.match(s.source, /^Source: Schwab prices and option chains/);
  assert.equal(s.side.length, 5);
  assert.equal(s.days.length, 5);
  assert.deepEqual(s.ladders.map((l) => l.split(":")[0]), ["Levels above", "Levels below"]);
  // The chart: ten real candles, the week's five sessions ahead with their priced ranges, the levels inside the axis.
  assert.equal(s.chart!.candles.length, 10);
  assert.deepEqual(s.chart!.ahead.map((a) => a.iso), WEEK);
  assert.ok(s.chart!.ahead.every((a) => a.lo! < 7066 && a.hi! > 7066));
  assert.ok(s.chart!.levels.some((l) => l.name === "Hold line") && s.chart!.levels.some((l) => l.tone === "call") && s.chart!.levels.some((l) => l.tone === "put"));
  assert.ok(s.chart!.levels.every((l) => l.price >= s.chart!.yMin && l.price <= s.chart!.yMax));
  assert.ok(s.chartText.prices.length >= 4);
  for (const x of t) assert.ok(!/@|api[_ -]?key|token|account|password/i.test(x), x);
  // Sample data is said on the image.
  assert.match(weekImageSpec(buildWeekBoard({ ...inputs(), sample: true })).source, /Sample data from a simulated market\.$/);
  // Not read: the image says so and draws no number.
  const dead = weekImageSpec(buildWeekBoard({ ...inputs(), plan: gamePlanFixture("weekly", "not_read") }));
  assert.equal(dead.chart, null);
  assert.match(dead.chartNotRead!, /^Chart not read: /);
  assert.match(dead.plan.notRead!, /^Not read: /);
  assert.deepEqual(dead.ladders, []);
  assert.equal(niceStep(37), 50);
  assert.equal(niceStep(0.3), 0.5);
});

test("Details and Copy for AI: each card's block, the gaps named, counted rates with n in the figures", () => {
  const b = buildWeekBoard(inputs());
  const d = weekDetails(b), ai = weekAi(b);
  assert.deepEqual(Object.keys(d), [...WEEK_CARDS]);
  assert.deepEqual(Object.keys(ai), [...WEEK_CARDS]);
  assert.match(d["models-week-vix"].join(" "), /Not built: a forward band for the VIX/);
  assert.match(d["models-week-days"].join(" "), /Not built: a path close and a median close for each day/);
  assert.match(d["models-week-days"].join(" "), /Not built: hold and fail levels for each day/);
  assert.match(d["models-week-levels"].join(" "), /they carry an expiry, not an n/);
  assert.match(d["models-week-expiries"].join(" "), /Two tools, so they can differ; neither is adjusted to match the other/);
  for (const x of ai["models-week-dayodds"].figures) assert.equal(x.n, b.dayOdds.table!.weeks);
  assert.equal(ai["models-week-dayodds"].figures.length, 10);
  assert.ok(ai["models-week-levels"].figures.every((x) => /option-priced, expiry Dec 18, 2026/.test(x.tag ?? "")));
  for (const c of WEEK_CARDS) assert.match(d[c][0], /^SPX week of Monday, December 14 to Friday, December 18, 2026\. Read \d/);
});

test("the gatherer: each part fails on its own and says why; a Heatseeker map of another expiry is not this day's", async () => {
  const fx = inputs();
  const deps: WeekBoardDeps = {
    sample: false,
    plan: async () => fx.plan,
    models: async () => ({ data: { horizons: { weekly: { vol: { termRatio: 1.1 }, audit: { scenarioProbSource: "risk-neutral-implied", impliedCdfGrid: fx.cdf } } } }, reason: null }),
    fractal: async () => ({ daily: { state: "ok", asOfMs: 1, value: fx.daily.value }, terms: { state: "unavailable", reason: "Schwab $SPX chain unavailable" } }),
    heat: async (iso) => (iso === "2026-12-15" ? { data: null, reason: "answered 502" } : iso === "2026-12-16" ? { data: { expiry: "2026-12-18", totals: { callWall: 1, putWall: 1 } }, reason: null } : { data: { expiry: iso, chainAsOfMs: 5, totals: { callWall: 7200, putWall: 7000, gexSignAtSpot: -1 } }, reason: null }),
    audit: async () => ({ data: { chainAsOfMs: 9, audit: { expiries: [{ expiry: "2026-12-14", maxPain: 7080, oi: 10 }, { expiry: "2026-12-18", maxPain: 7350, oi: 0 }] } }, reason: null }),
    timing: async () => { throw new Error("Schwab answered 429"); },
    econ: async () => ({ data: null, reason: "timed out" }),
    stacks: async () => null,
    vix: async () => ({ bars: [], reason: "Schwab returned no daily $VIX bars", asOfMs: null }),
  };
  const i = await gatherWeekInputs(MON_1030, deps);
  assert.equal(i.vixTerm, 1.1);
  assert.equal(i.cdf!.points.length, fx.cdf!.points.length);
  assert.equal(i.terms.state, "not_read");
  assert.deepEqual(i.expiries.map((e) => e.heat.state), ["ok", "not_read", "not_read", "ok", "ok"]);
  assert.match(i.expiries[2].heat.reason!, /Heatseeker mapped 2026-12-18, not this day's expiry/);
  assert.equal(i.expiries[0].maxPain.value, 7080);
  assert.equal(i.expiries[4].maxPain.value, null, "an expiry with no open interest has no max pain");
  assert.equal(i.timing.table, null);
  assert.match(i.timing.reason!, /429/);
  assert.equal(i.events.state, "not_read");
  assert.equal(i.stacks.state, "not_read");
  const b = await getWeekBoard(MON_1030, deps);
  assert.equal(b.vix.state, "not_read");
  assert.ok(b.days.every((d) => d.priced == null));
  assert.equal(weekBannedWord(b), null);
  // Odds that are not option-priced are never passed on.
  const j = await gatherWeekInputs(MON_1030, { ...deps, models: async () => ({ data: { horizons: { weekly: { audit: { scenarioProbSource: "hand-set-heuristic", impliedCdfGrid: fx.cdf } } } }, reason: null }) });
  assert.equal(j.cdf, null);
  assert.match(j.oddsWhy!, /not option-priced/);
});

test("the week cards are registered stack panels on the Models tab; the route only assembles", () => {
  for (const k of WEEK_CARDS) {
    const m = PANELS.find((p) => p.key === k);
    assert.ok(m, k);
    assert.deepEqual(m!.tabs, ["models"]);
    assert.ok(STACK_KEYS.includes(k));
    assert.ok(!BANNED_WORDS_RE.test(`${m!.title} ${(m as any).about ?? ""}`));
  }
  assert.ok(WEEK_SIDE_CARDS.every((k) => (WEEK_CARDS as readonly string[]).includes(k)));
  const routes = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.ok(routes.includes('app.get("/api/models/week-board"'));
  const srv = readFileSync(new URL("../../server/weekBoard.ts", import.meta.url), "utf8");
  assert.ok(!/\b10\s*\*\s*spy|spy\s*\*\s*10\b/i.test(srv), "no fixed SPX/SPY conversion");
  assert.ok(!/yahoo|stooq|polygon/i.test(srv), "Schwab only for prices and chains");
});

// ── Review of #374, folded in here ──────────────────────────────────────────

test("off the Models tab each card says its own cover: the record SPX, the longer range its two parts, the audit SPX or SPY; none claims a switch it lacks", () => {
  const data = readFileSync(new URL("../../client/src/components/models/modelsData.tsx", import.meta.url), "utf8");
  const cards = readFileSync(new URL("../../client/src/components/models/ModelsCards.tsx", import.meta.url), "utf8");
  assert.ok(!data.includes("picks its own index with its own switches"), "the one sentence for every card is gone");
  assert.ok(data.includes('record: "The Models tab covers the S&P 500 only (SPX)."'));
  assert.ok(data.includes('longer: "The 10-session range is SPX. The pivot levels pick their own index, SPX first."'));
  assert.ok(data.includes('audit: "The Models tab covers the S&P 500 only (SPX or SPY, picked below)."'));
  assert.ok(data.includes('week: "The Models tab covers the S&P 500 only (SPX, the Week view)."'));
  for (const [card, scope] of [["models-record", "record"], ["models-longer", "longer"], ["models-chain-audit", "audit"]]) assert.ok(cards.includes(`<ModelsCardShell card="${card}" onBoard={size != null} scope="${scope}">`), card);
  assert.ok(!/scope="own"/.test(cards));
  // What each card really has: the record no index switch, the pivot levels one, the chain audit SPX and SPY.
  assert.ok(!/setSymbol/.test(readFileSync(new URL("../../client/src/components/models/MLAccuracyCard.tsx", import.meta.url), "utf8")));
  assert.ok(/setSymbol/.test(readFileSync(new URL("../../client/src/components/models/PivotProjection.tsx", import.meta.url), "utf8")));
  assert.ok(/\["\$SPX", "SPY"\]/.test(readFileSync(new URL("../../client/src/components/ChainAudit.tsx", import.meta.url), "utf8")));
  for (const line of data.match(/^  (spx|switches|week|record|longer|audit): "[^"]+",$/gm) ?? []) assert.ok(!BANNED_WORDS_RE.test(line), line);
});

test("off the Models tab the Nearest level card says its state when the model is loading, failed or not built", () => {
  const cards = readFileSync(new URL("../../client/src/components/models/ModelsCards.tsx", import.meta.url), "utf8");
  assert.ok(cards.includes("if (onTab) return null;"), "on the tab the control bar's status says it");
  assert.ok(cards.includes('data-testid="models-lead-state"'));
  for (const s of ['"reading the model…"', "not read: the model's read failed. It is asked again by itself.", "not built: ${leadNotBuiltWhy(viewWordOf(horizon))}"]) assert.ok(cards.includes(s), s);
  assert.ok(!BANNED_WORDS_RE.test("Nearest level reading the model… not read: the model's read failed. It is asked again by itself. not built: the Today view has no levels right now (the option chain was not read, or it names none)."));
});

test("the Models tab places the week board: after the model view in the defaults, the side cards in the frame, Copy image on the toolbar", () => {
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.ok(panel.includes('MODELS_CARDS.flatMap((id) => (id === "models-view" ? [id, ...WEEK_CARDS] : [id]))'));
  assert.ok(panel.includes('ids: ["models-view", ...WEEK_CARDS.filter((id) => id !== "models-week-days")]'));
  assert.ok(panel.includes("lg:grid-cols-[minmax(0,1fr)_320px]"), "the side column from 1024 px");
  assert.ok(panel.includes("lead={<WeekImageButton />}"));
  const img = readFileSync(new URL("../../client/src/lib/weekBoardImage.ts", import.meta.url), "utf8");
  assert.ok(img.includes('navigator.clipboard.write([new Item({ "image/png": blob })])'), "the image clipboard first");
  assert.ok(img.includes("nav.share({ files: [file] })"), "then the share sheet");
  assert.ok(img.indexOf("navigator.clipboard.write") < img.indexOf("nav.share(") && img.indexOf("nav.share(") < img.indexOf("download(png, img.file)"), "clipboard, share sheet, download, in that order");
  assert.ok(!/html2canvas|dom-to-image|html-to-image/.test(img), "drawn on a canvas, no capture library");
  for (const s of ['copied: "Image copied"', 'shared: "Image ready to share"', 'saved: "Image saved"']) assert.ok(img.includes(s), s);
  // No :has() selector is added (a parallel branch is rewriting them).
  for (const f of ["client/src/components/models/WeekBoardCards.tsx", "client/src/components/models/WeekImageButton.tsx"]) assert.ok(!/:has\(|has-\[/.test(readFileSync(new URL(`../../${f}`, import.meta.url), "utf8")), f);
  assert.ok(!/:has\(|has-\[/.test(panel.slice(panel.indexOf("function WeekFrame"), panel.indexOf("const FRAMES"))));
});
