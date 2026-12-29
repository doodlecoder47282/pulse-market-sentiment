// The Models week board and its share image (owner, Sunday, December 13, 2026): the levels and their option-priced
// odds off the one CDF grid, the week ranges, the expiries table, the day cards and the weekday count with its n, the
// title's full dates with the year, at most 40 words on every face, no banned word in any string the cards, the Copy
// for AI text or the image can hold, and the gatherer's honest "not read" (shared/weekBoard.ts, server/weekBoard.ts,
// shared/dowTiming.ts dayTable).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addDays, etWallToEpochMs } from "../../shared/exchangeCalendar";
import { buildHorizonDates } from "../../server/horizonDates";
import { CARD_WORD_BUDGET } from "../../shared/aiContext";
import { BANNED_WORDS_RE } from "../../shared/gamePlanRules";
import { buildGamePlan, centralBand } from "../../shared/gamePlan";
import { fixtureInputs, gamePlanFixture, GAME_PLAN_FIXTURE_STATES } from "../../shared/gamePlanFixture";
import { dayTable, timingWeeks, type DayBar } from "../../shared/dowTiming";
import {
  IMAGE_DISCLAIMER, IMAGE_MARK, WEEK_BOARD_GAPS, cleanWhy, readWhenYear, staleWeekWhy, eventName, eventTime, houseLevelName, WEEK_CARDS, WEEK_FACE_WORDS, WEEK_SIDE_CARDS, buildWeekBoard, cdfAt, dayMoves, faceStrings, faceWords, houseWords, imageTexts,
  levelOdds, niceStep, notRead, weekAi, weekBannedWord, weekBoardStrings, weekDetails, weekFaces, weekImageSpec, weekTitle, type WeekBoardInputs,
} from "../../shared/weekBoard";
import { gatherWeekInputs, getWeekBoard, heatChainWindow, heatsFromOneChain, type WeekBoardDeps } from "../../server/weekBoard";
import { PANELS, STACK_KEYS } from "../../shared/workspacePanels";
import { SHARE_FORMATS, SHARE_NOTICE, levelLabel } from "../../shared/shareChart";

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
  // To the week's last trading day (review of #382): New Year's Day and Christmas are Fridays in 2026.
  assert.equal(weekTitle("2026-12-28"), "SPX week of Monday, December 28 to Thursday, December 31, 2026");
  assert.equal(weekTitle("2026-12-21"), "SPX week of Monday, December 21 to Thursday, December 24, 2026");
  const b = buildWeekBoard(inputs());
  assert.equal(b.title, "SPX week of Monday, December 14 to Friday, December 18, 2026");
  assert.equal(b.mondayIso, "2026-12-14");
  const spec = weekImageSpec(b);
  assert.match(spec.asOf, /^As of \d{1,2}:\d{2} (AM|PM) ET, Monday, December 14, 2026$/);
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

test("day cards: Monday to Friday, a finished session shows its real bar, a holiday says closed, every day ahead reads above, chop zone and below", () => {
  const b = buildWeekBoard(inputs(WED_1200));
  assert.deepEqual(b.days.map((d) => d.iso), WEEK);
  assert.deepEqual(b.days.map((d) => d.status), ["done", "done", "ahead", "ahead", "ahead"]);
  assert.ok(b.days[1].bar && b.days[1].priced == null);
  assert.equal(b.days[0].callWall, null, "a settled expiry has no wall");
  assert.deepEqual(b.expiries.rows.map((r) => r.status), ["expired", "expired", "ahead", "ahead", "ahead"]);
  const f = weekFaces(b);
  assert.equal(f.days.cards.length, 5);
  assert.equal(f.days.cards[0].title, "Mon, Dec 14, 2026");
  assert.ok(faceStrings(f.days.cards[1]).includes("Close"));
  // One layout for every day ahead: Above to the range top, the chop zone named by its two levels, Below to the bottom.
  for (const c of f.days.cards.slice(2)) {
    const t = faceStrings(c);
    assert.ok(t.some((x) => /^Upside [\d,]+( → [\d,]+)* \(range top [\d,]+\)$/.test(x)), `${c.title}: ${t.join(" | ")}`);
    assert.ok(t.some((x) => /^Chop zone [\d,]+–[\d,]+ \([A-Z][\w ]+ to [A-Z][\w ]+\)(, (<1%|>99%|\d+%) chance of a close inside)?$/.test(x)), `${c.title}: ${t.join(" | ")}`);
    assert.ok(t.some((x) => /^Downside [\d,]+( → [\d,]+)* \(range bottom [\d,]+\)$/.test(x)), `${c.title}: ${t.join(" | ")}`);
  }
  // The chance of a close in the chop zone only on the day whose expiry the week's grid is for (Friday).
  const reads = b.days.filter((d) => d.read?.chop).map((d) => ({ iso: d.iso, odds: d.read!.chop!.odds }));
  assert.ok(reads.every((r) => (r.iso === "2026-12-18") === (r.odds != null)), JSON.stringify(reads));
  // Above and below come from real levels inside the day's own priced range.
  for (const d of b.days.filter((x) => x.read && x.priced)) {
    for (const l of d.read!.up) assert.ok(l.price > b.spot! && l.price <= d.priced!.hi);
    for (const l of d.read!.down) assert.ok(l.price < b.spot! && l.price >= d.priced!.lo);
  }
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
    for (const c of [f.vix, f.trend, f.levels, f.range, f.expiries, f.dayodds, ...f.days.cards]) {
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

test("the share image: the 16:9 card by default and the full picture, the headline, the rail, the strip, the ladders, the mark and the notice, nothing private", () => {
  assert.deepEqual(SHARE_FORMATS.card.out, [2400, 1350]);
  assert.deepEqual(SHARE_FORMATS.full.out, [4000, 2600]);
  const b = buildWeekBoard(inputs());
  const s = weekImageSpec(b);
  const t = imageTexts(s);
  assert.equal(s.format, "card");
  assert.equal(weekImageSpec(b, "full").format, "full");
  assert.ok(t.includes(s.horizon) && t.includes(s.asOf) && t.includes("BATCAVE") && t.includes(SHARE_NOTICE));
  assert.equal(s.horizon, "Week of Dec 14–18, 2026");
  assert.equal(IMAGE_MARK, "Batcave");
  assert.equal(IMAGE_DISCLAIMER, "Not financial advice.");
  assert.equal(SHARE_NOTICE, "Schwab data · option-priced figures are not forecasts · Not financial advice.");
  // Both formats hold four rail blocks: the trend compact (review of #382), levels, priced range, walls.
  assert.deepEqual(s.rail.map((x) => x.label), ["Trend", "Key levels", "Priced range", "Expiry levels"]);
  assert.deepEqual(weekImageSpec(b, "full").rail.map((x) => x.label), ["Trend", "Key levels", "Priced range", "Expiry levels"]);
  assert.equal(s.strip.cards.length, 5);
  // Every day the same lines: above, chop zone, below, the event (owner, Monday, December 14, 2026, 2:41 AM ET).
  // Every day prints its own Up, chop zone and Down, even when they match the day before (third review of #382).
  for (const c of s.strip.cards) assert.deepEqual(c.lines.filter((l) => l.label).map((l) => l.t.split(/[ :]/)[0]), ["Upside", c.lines.some((l) => l.label === "At") ? "Price" : "Chop", "Downside"], c.lines.map((l) => l.t).join(" | "));
  assert.deepEqual(s.ladders.map((l) => l.split(" ").slice(0, 2).join(" ")), ["Ladder up", "Ladder down"]);
  // The chart: ten real candles, the week's option-priced bands, its sessions' priced boxes, the levels inside the axis.
  assert.equal(s.chart!.candles.length, 10);
  assert.deepEqual(s.chart!.bands.map((x) => x.coverage), [0.9, 0.75, 0.5]);
  assert.equal(s.chart!.boxes.length, 5);
  assert.ok(s.chart!.levels.some((l) => l.name === "Hold line") && s.chart!.levels.some((l) => l.tone === "call") && s.chart!.levels.some((l) => l.tone === "put"));
  assert.ok(s.chart!.levels.every((l) => l.price >= s.chart!.yMin && l.price <= s.chart!.yMax));
  assert.ok(s.chart!.ticks.length >= 4);
  for (const x of t) assert.ok(!/@|api[_ -]?key|token|account|password/i.test(x), x);
  // Sample data is said on the image.
  assert.ok(imageTexts(weekImageSpec(buildWeekBoard({ ...inputs(), sample: true }))).includes("SAMPLE DATA"));
  // Not read: the image says so and draws no number.
  const dead = weekImageSpec(buildWeekBoard({ ...inputs(), plan: gamePlanFixture("weekly", "not_read") }));
  assert.equal(dead.chart, null);
  assert.match(dead.chartNotRead!, /^Chart not read: /);
  assert.match(dead.rail[0].notRead!, /^Not read: /);
  assert.deepEqual(dead.ladders, []);
  assert.equal(niceStep(37), 50);
  assert.equal(niceStep(0.3), 0.5);
});

test("Details and Copy for AI: each card's block, the gaps named, counted rates with n in the figures", () => {
  const b = buildWeekBoard(inputs());
  const d = weekDetails(b), ai = weekAi(b);
  assert.deepEqual(Object.keys(d).sort(), [...WEEK_CARDS].sort());
  assert.deepEqual(Object.keys(ai).sort(), [...WEEK_CARDS].sort());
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
    models: async () => ({ data: { horizons: { weekly: { targetIso: "2026-12-18", vol: { termRatio: 1.1 }, audit: { scenarioProbSource: "risk-neutral-implied", impliedCdfGrid: fx.cdf } } } }, reason: null }),
    fractal: async () => ({ daily: { state: "ok", asOfMs: 1, value: fx.daily.value }, terms: { state: "unavailable", reason: "Schwab $SPX chain unavailable" } }),
    heats: async (sessions) => sessions.map((iso) => (iso === "2026-12-15" ? { iso, data: null, reason: "the Schwab option chain was not read" } : iso === "2026-12-16" ? { iso, data: { expiry: "2026-12-18", totals: { callWall: 1, putWall: 1 } }, reason: null } : { iso, data: { expiry: iso, chainAsOfMs: 5, totals: { callWall: 7200, putWall: 7000, gexSignAtSpot: -1 } }, reason: null })),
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
  // A thrown error's own text never reaches a card: a fixed plain reason is said (the text is logged).
  assert.equal(i.timing.reason, "Schwab's daily $SPX history was not read");
  assert.ok(!JSON.stringify(i).includes("429"));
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
  assert.ok(data.includes('longer: "The pivot levels pick their own index, SPX first."'));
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
  assert.ok(panel.includes('MODELS_CARDS.flatMap((id) => (id === "models-view" ? [id, ...WEEK_CARDS.filter((w) => w !== "models-week-days"), ...HORIZON_FRAMED, "models-week-days", ...HORIZON_BENEATH] : [id]))'));
  assert.ok(panel.includes('ids: ["models-view", ...WEEK_CARDS.filter((id) => id !== "models-week-days"), ...HORIZON_FRAMED]'));
  assert.ok(panel.includes("lg:grid-cols-[minmax(0,1fr)_320px]"), "the side column from 1024 px");
  assert.ok(panel.includes("lead={<WeekImageButton />}"));
  const img = readFileSync(new URL("../../client/src/lib/shareCardImage.ts", import.meta.url), "utf8");
  // The hand-over is the site's one path for a picture (client/src/lib/imageHandOff.ts, shared with every card's Copy image).
  const hand = readFileSync(new URL("../../client/src/lib/imageHandOff.ts", import.meta.url), "utf8");
  assert.ok(img.includes("return handOverImage(rendered.then((r) => ({ blob: r.blob, file: r.img.file })), show, (o) => { hook.outcome = o; });"), "the share card hands over through it");
  assert.ok(hand.includes('navigator.clipboard.write([new Item({ "image/png": blob })])'), "the image clipboard first");
  assert.ok(hand.includes("nav.share({ files: [f] })"), "then the share sheet");
  assert.ok(hand.indexOf("navigator.clipboard.write") < hand.indexOf("nav.share(") && hand.indexOf("nav.share(") < hand.indexOf("download(png, file)"), "clipboard, share sheet, download, in that order");
  assert.ok(!/html2canvas|dom-to-image|html-to-image/.test(img), "drawn on a canvas, no capture library");
  const said = readFileSync(new URL("../../shared/cardImage.ts", import.meta.url), "utf8");
  for (const s of ['copied: "Image copied"', 'shared: "Image ready to share"', 'saved: "Image saved"']) assert.ok(said.includes(s), s);
  // No :has() selector is added (a parallel branch is rewriting them).
  for (const f of ["client/src/components/models/WeekBoardCards.tsx", "client/src/components/models/WeekImageButton.tsx"]) assert.ok(!/:has\(|has-\[/.test(readFileSync(new URL(`../../${f}`, import.meta.url), "utf8")), f);
  assert.ok(!/:has\(|has-\[/.test(panel.slice(panel.indexOf("function WeekFrame"), panel.indexOf("const FRAMES"))));
});

// ── Review of #376 ──────────────────────────────────────────────────────────

/** The gatherer's parts for one instant: the plan's own window, and the Week view's last date as the server labels it. */
function depsAt(nowMs: number, over: Partial<WeekBoardDeps> = {}): WeekBoardDeps {
  const gi = fixtureInputs("weekly", nowMs);
  const target = buildHorizonDates("weekly", nowMs).targetIso;
  // The plan is built from the same /api/models read, so it carries the Week view's own last date.
  const plan = buildGamePlan({ ...gi, model: { ...gi.model!, targetIso: target } });
  const mon = plan.window.key.replace(/^weekly:/, "");
  const days = [0, 1, 2, 3, 4].map((d) => addDays(mon, d));
  return {
    sample: false,
    plan: async () => plan,
    models: async () => ({ data: { horizons: { weekly: { targetIso: target, vol: { termRatio: 1.1 }, audit: { scenarioProbSource: "risk-neutral-implied", impliedCdfGrid: { expiry: target, points: gi.model!.cdf!.points } } } } }, reason: null }),
    fractal: async () => ({ daily: { state: "ok", asOfMs: 1, value: bars("2026-12-18") }, terms: { state: "ok", asOfMs: 1, value: days.map((expiry, k) => ({ expiry, oneSigma: 50 * Math.sqrt(k + 1) })) } }),
    heats: async (sessions) => sessions.map((iso) => ({ iso, data: { expiry: iso, chainAsOfMs: 5, totals: { callWall: 7200, putWall: 7000, gexSignAtSpot: -1 } }, reason: null })),
    audit: async () => ({ data: { chainAsOfMs: 9, audit: { expiries: days.map((expiry) => ({ expiry, maxPain: 7080, oi: 10 })) } }, reason: null }),
    timing: async () => ({ result: null, reason: null, sample: false, table: dayTable(timingWeeks(bars("2026-12-11"), null), nowMs) }),
    econ: async () => ({ data: { asOf: 1, days: [] }, reason: null }),
    stacks: async () => ({ asOf: 1, tfs: { "1h": { alignment: "bull", ema13: 7060 }, "15m": { alignment: "bear", ema13: 7070 } } }),
    vix: async () => ({ bars: bars("2026-12-18").slice(-40).map((b, k) => ({ date: b.date, close: 18 + (k % 5) })), reason: null, asOfMs: 1 }),
    ...over,
  };
}

test("from Friday's close to midnight, and around a holiday Friday, the board is titled for next week and the ended week's model is not shown", async () => {
  const cases: Array<[string, number, string, string | null]> = [
    ["Friday 4:30 PM ET", etWallToEpochMs("2026-12-18", 16 * 60 + 30), "2026-12-21", "2026-12-18"],
    ["Friday 10:00 PM ET", etWallToEpochMs("2026-12-18", 22 * 60), "2026-12-21", "2026-12-18"],
    ["Saturday 1:00 AM ET", etWallToEpochMs("2026-12-19", 60), "2026-12-21", null],
    // The week's own last date is its last trading day (review of #382): Thursday, April 2, before Good Friday.
    ["Thursday 5:30 PM ET before Good Friday", etWallToEpochMs("2026-04-02", 17 * 60 + 30), "2026-04-06", "2026-04-02"],
    ["Good Friday 11:00 AM ET", etWallToEpochMs("2026-04-03", 11 * 60), "2026-04-06", "2026-04-02"],
    ["Monday 10:30 AM ET", MON_1030, "2026-12-14", null],
    ["Friday 3:00 PM ET", etWallToEpochMs("2026-12-18", 15 * 60), "2026-12-14", null],
  ];
  for (const [name, now, monday, stale] of cases) {
    const i = await gatherWeekInputs(now, depsAt(now));
    assert.equal(i.plan.window.key, `weekly:${monday}`, `${name}: the titled week`);
    assert.equal(i.staleWeek ?? null, stale, `${name}: the week the model prices`);
    const b = buildWeekBoard(i);
    assert.equal(b.mondayIso, monday, name);
    const f = weekFaces(b), spec = weekImageSpec(b);
    if (!stale) {
      assert.equal(b.modelWhy, null, name);
      assert.ok(i.cdf, `${name}: the grid is this week's`);
      assert.ok(b.levels.rows.length >= 3 && b.range.bands.length === 3 && spec.ladders.length === 2, name);
      continue;
    }
    const why = `the Week view still prices the week that ended ${stale === "2026-12-18" ? "Dec 18, 2026" : "Apr 2, 2026"}`;
    assert.equal(staleWeekWhy(stale), why);
    assert.equal(b.modelWhy, why, name);
    assert.equal(i.cdf, null, `${name}: the ended week's grid is not passed on`);
    // Cards: levels and range say so in full, with the date and its year, and show no level, range or percentage.
    for (const c of [f.levels, f.range]) {
      assert.equal(c.notRead, `Not read: ${why}`, `${name}: ${c.id}`);
      assert.equal(c.rows.length, 0, `${name}: ${c.id}`);
      assert.equal(c.odds, null);
      assert.ok(!faceStrings(c).some((s) => /%|7,195|6,883|7,023/.test(s)), `${name}: ${c.id} shows nothing of the ended week`);
      assert.ok(faceWords(c) <= WEEK_FACE_WORDS);
    }
    assert.deepEqual(b.levels.rows, []);
    assert.deepEqual(b.range.bands, []);
    assert.equal(b.range.pricedMove, null);
    // The image: the plan rows, the ladders and the chart's ceiling, floor and hold line are left out and it says why.
    assert.equal(spec.rail[1].notRead, `Not read: ${why}`, name);
    assert.equal(spec.rail[2].notRead, `Not read: ${why}`, name);
    assert.deepEqual(spec.ladders, []);
    assert.ok(!spec.chart!.levels.some((l) => /^(Ceiling|Floor|Hold line)$/.test(l.name)), `${name}: no plan level on the chart`);
    assert.equal(spec.chart!.bands.length, 0, `${name}: no ended week's bands`);
    assert.equal(spec.chart!.routes.length, 0);
    assert.ok(imageTexts(spec).filter((t) => t === `Not read: ${why}`).length >= 2, `${name}: said on the image`);
    assert.ok(!imageTexts(spec).some((t) => /^(Above|Below) [\d,]+( · [\d,]+)+$/.test(t)), `${name}: no ladder line`);
    // What is the titled week's own still shows: its expiries' walls, its days' priced ranges, the weekday count.
    assert.equal(b.expiries.rows.filter((r) => r.status === "ahead" && r.callWall === 7200).length, b.expiries.rows.filter((r) => r.status === "ahead").length, name);
    assert.ok(b.days.some((d) => d.priced), `${name}: the days ahead are priced from their own expiries`);
    assert.match(weekDetails(b)["models-week-levels"].join(" "), new RegExp(`Not read: ${why}\\. The board is titled for the week ahead`));
    assert.equal(weekAi(b)["models-week-levels"].figures.length, 0);
    assert.equal(weekBannedWord(b), null, name);
  }
  // A grid for an expiry outside the titled week (the model itself in the week) gives no odds, with the date in full.
  const j = await gatherWeekInputs(MON_1030, depsAt(MON_1030, { models: async () => ({ data: { horizons: { weekly: { targetIso: "2026-12-18", audit: { scenarioProbSource: "risk-neutral-implied", impliedCdfGrid: { expiry: "2026-12-31", points: fixtureInputs("weekly", MON_1030).model!.cdf!.points } } } } }, reason: null }) }));
  assert.equal(j.staleWeek, null);
  assert.equal(j.cdf, null);
  assert.equal(j.oddsWhy, "the Week view's odds are for the close on Dec 31, 2026, outside this week");
  const src = readFileSync(new URL("../../server/weekBoard.ts", import.meta.url), "utf8");
  assert.ok(src.includes("const staleWeek = h ? staleWeekOf(plan.window, target) : null;"), "one rule with the Game plan");
});

test("the weekday count leaves out a week still in progress, so n weeks are complete weeks", () => {
  const wed = bars("2026-12-16");
  const weeks = timingWeeks(wed, null);
  assert.equal(weeks[weeks.length - 1].monday, "2026-12-14", "the bars hold three days of the current week");
  const wedEve = etWallToEpochMs("2026-12-16", 18 * 60);
  const t = dayTable(weeks, wedEve);
  assert.equal(t.lastWeek, "2026-12-07");
  assert.equal(t.weeks, weeks.length - 1);
  assert.equal(t.highCount.slice(1).reduce((s, x) => s + x, 0), t.weeks);
  assert.equal(dayTable(weeks).lastWeek, "2026-12-14", "with no clock given, every week passed in is counted");
  // The week counts once its last session has closed: Friday 3:59 PM no, 4:00 PM yes.
  const fri = timingWeeks(bars("2026-12-18"), null);
  assert.equal(dayTable(fri, etWallToEpochMs("2026-12-18", 16 * 60 - 1)).lastWeek, "2026-12-07");
  assert.equal(dayTable(fri, etWallToEpochMs("2026-12-18", 16 * 60)).lastWeek, "2026-12-14");
  // A week that ends on a holiday Friday is complete at Thursday's close (Good Friday, April 3, 2026).
  const gf = timingWeeks(bars("2026-04-02"), null);
  assert.equal(gf[gf.length - 1].monday, "2026-03-30");
  assert.equal(dayTable(gf, etWallToEpochMs("2026-04-02", 15 * 60)).lastWeek, "2026-03-23");
  assert.equal(dayTable(gf, etWallToEpochMs("2026-04-02", 16 * 60 + 5)).lastWeek, "2026-03-30");
  assert.ok(readFileSync(new URL("../../server/dowTiming.ts", import.meta.url), "utf8").includes("table: dayTable(weeks, nowMs)"));
  const d = weekDetails(buildWeekBoard(inputs()))["models-week-dayodds"].join(" ");
  assert.match(d, /complete weeks \(a week still in progress is left out;/);
  assert.match(d, /Each share is rounded to a whole percent, so a row may not sum to 100\./);
  assert.match(d, /When two days tie for the week's high or low, the earlier day is counted\./);
});

test("one chain read serves every expiry of the week: the reader is asked once, with the Heatseeker route's own window", async () => {
  const asked: number[] = [];
  const built: Array<[unknown, number, string]> = [];
  const chain = { underlying: { last: 7066 }, asOfMs: 123, callExpDateMap: {}, putExpDateMap: {} };
  const out = await heatsFromOneChain(WEEK, MON_1030, async (dte) => { asked.push(dte); return chain; }, (c, spot, expiry) => { built.push([c, spot, expiry]); return { expiry, totals: { callWall: 1 } }; });
  assert.equal(asked.length, 1, "one chain request for five expiries");
  assert.equal(asked[0], heatChainWindow("2026-12-18", MON_1030));
  assert.ok(asked[0] >= 10 && asked[0] <= 12, `the days to Friday plus seven (${asked[0]})`);
  assert.deepEqual(built.map((x) => x[2]), WEEK);
  assert.ok(built.every((x) => x[0] === chain && x[1] === 7066));
  assert.deepEqual(out.map((x) => [x.iso, x.data.expiry, x.data.chainAsOfMs, x.reason]), WEEK.map((iso) => [iso, iso, 123, null]));
  // No expiry left: no request at all.
  let n = 0;
  assert.deepEqual(await heatsFromOneChain([], MON_1030, async () => { n++; return chain; }, () => ({})), []);
  assert.equal(n, 0);
  // A refused or failed read: every expiry not read with a fixed plain reason; the error's own text is not passed on.
  const refused = await heatsFromOneChain(WEEK, MON_1030, async () => ({ error: "schwab_unavailable", reason: "socket hang up ECONNRESET" }), () => ({}));
  assert.ok(refused.every((x) => x.data == null && x.reason === "the Schwab option chain was not read"));
  const thrown = await heatsFromOneChain(WEEK, MON_1030, async () => { throw new Error("TypeError: took too long, will retry"); }, () => ({}));
  assert.ok(thrown.every((x) => x.data == null && x.reason === "the Schwab option chain was not read"));
  const noSpot = await heatsFromOneChain(WEEK, MON_1030, async () => ({ underlying: {}, callExpDateMap: {} }), () => ({}));
  assert.ok(noSpot.every((x) => x.reason === "the option chain holds no price"));
  // The same window the route uses, so the Week Game plan's read of Friday's expiry is this one.
  const routes = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.ok(routes.includes("chainDteWindow = Math.max(2, Math.min(days + 7, 180));"));
  const srv = readFileSync(new URL("../../server/weekBoard.ts", import.meta.url), "utf8");
  assert.ok(srv.includes("return Math.max(2, Math.min(days + 7, 180));"));
  assert.ok(!srv.includes("/api/heatseeker?"), "the route is no longer asked once per expiry");
  assert.equal(srv.split("getOptionChain(SYMBOL, dte)").length - 1, 1);
});

test("a reason reaches a card in the house's words; a thrown error's text never does", async () => {
  assert.equal(cleanWhy("Schwab took too long and will retry"), "Schwab too long and retry");
  assert.equal(cleanWhy("  "), "no reason given");
  assert.equal(cleanWhy(null, "not read"), "not read");
  const dirty = "the feed sold out, bought time, took a biased, targeted path and will buy more";
  const b = buildWeekBoard(inputs(MON_1030, {
    vix: notRead([], dirty), daily: notRead([], dirty), terms: notRead([], dirty), stacks: notRead({ h1: null, m15: null }, dirty), events: notRead([], dirty),
    cdf: null, oddsWhy: dirty, timing: { table: null, reason: dirty, passFace: null, detail: dirty },
    expiries: WEEK.map((iso) => ({ iso, heat: { state: "not_read", reason: dirty, callWall: null, putWall: null, sign: null, readAtMs: null }, maxPain: { value: null, reason: dirty } })),
  }));
  assert.equal(weekBannedWord(b), null, JSON.stringify(weekBannedWord(b)));
  assert.equal(weekBannedWord(buildWeekBoard({ ...inputs(), plan: { ...gamePlanFixture("weekly", "not_read"), notReadWhy: dirty } })), null);
  // The gatherer: every part throws an error with its own words; none of them is passed on.
  const boom = async (): Promise<never> => { throw new Error("ECONNRESET: took 9000 ms, will retry at /internal/secret-path"); };
  const base = depsAt(MON_1030);
  const i = await gatherWeekInputs(MON_1030, { ...base, models: boom, fractal: boom, heats: boom, audit: boom, timing: boom, econ: boom, stacks: boom, vix: boom });
  const all = JSON.stringify({ ...i, plan: null });
  assert.ok(!/ECONNRESET|9000|secret-path|retry/.test(all), all.slice(0, 300));
  assert.equal(i.vix.reason, "Schwab's daily $VIX bars were not read");
  assert.equal(i.events.reason, "the calendar was not read");
  assert.equal(i.daily.reason, "Schwab's daily $SPX bars were not read");
  assert.ok(i.expiries.every((e) => e.heat.reason === "Heatseeker's map was not read" && e.maxPain.reason === "Outlook's read failed"));
  assert.equal(weekBannedWord(buildWeekBoard(i)), null);
  const srv = readFileSync(new URL("../../server/weekBoard.ts", import.meta.url), "utf8");
  assert.ok(!/reason: String\(|e\?\.message \?\? e\)\.slice\(0, 160\)/.test(srv.replace(/console\.warn\([^\n]*\n?/g, "")), "no raw error text in a reason");
});

test("dates carry the year: a read from another day, the chart's wall tags, the cards' own sub-lines", () => {
  const fri = etWallToEpochMs("2026-12-11", 16 * 60);
  assert.equal(readWhenYear(fri, etWallToEpochMs("2026-12-13", 89)), "read Dec 11, 2026, 4:00 PM ET");
  assert.equal(readWhenYear(MON_1030 - 4 * 60_000, MON_1030), "read 10:26 AM ET");
  assert.equal(readWhenYear(null, MON_1030), "read time not stated");
  const closed = buildWeekBoard({ ...inputs(etWallToEpochMs("2026-12-13", 89)), plan: gamePlanFixture("weekly", "last_session") });
  const f = weekFaces(closed);
  assert.match(f.trend.sub!, /^SPX 7,066, read Dec 11, 2026, 4:15 PM ET$/);
  assert.equal(f.expiries.sub, "Dec 14–18, 2026");
  assert.equal(f.days.sub, "Dec 14–18, 2026");
  assert.match(f.levels.sub!, /Dec 18, 2026$/);
  assert.match(f.range.sub!, /Dec 18, 2026$/);
  assert.match(f.vix.sub!, /, 2026$/);
  assert.match(f.dayodds.sub!, /, \d{4} to [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  const spec = weekImageSpec(closed);
  const tags = spec.chart!.levels.map(levelLabel).filter((t) => /Calming above|Swing below|max pain/.test(t));
  assert.ok(tags.length >= 2, tags.join(" | "));
  // The week's own expiry's walls, and a day's own where a day card names one: each with its full date.
  assert.ok(tags.some((t) => /^(Calming above|Swing below|Expiry max pain) Dec 18, 2026 /.test(t)), tags.join(" | "));
  for (const t of tags) assert.match(t, /^(Calming above|Swing below|Expiry max pain) Dec 1[4-8], 2026 [\d,]+$/, t);
  // Every date written with a month name in any string of the board carries a year, or sits in a line that does.
  for (const s of weekBoardStrings(closed)) {
    if (!/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}\b/.test(s)) continue;
    if (/^(Mon|Tue|Wed|Thu|Fri) [A-Z][a-z]{2} \d{1,2}$/.test(s) || /^[A-Z][a-z]{2} \d{1,2}$/.test(s)) continue; // a table row or an axis tick under a dated sub-line or title
    assert.match(s, /\b20\d{2}\b/, s);
  }
});

test("the image is made safely: the poster face waited on briefly, the canvas given back, one retry at 1x, no stray rejection", () => {
  const img = readFileSync(new URL("../../client/src/lib/shareCardImage.ts", import.meta.url), "utf8");
  const hand = readFileSync(new URL("../../client/src/lib/imageHandOff.ts", import.meta.url), "utf8");
  assert.ok(img.includes(`fonts.load('32px "Anton"')`) && img.includes("Promise.race([loaded, new Promise<boolean>((res) => setTimeout(() => res(false), waitMs))])"), "a bounded wait for Anton");
  assert.ok(img.includes("export const FONT_WAIT_MS = 1500;"));
  assert.ok(img.includes("await posterFontReady();") && img.indexOf("await posterFontReady();") < img.indexOf("const r = await renderShareCard(s);"), "before the drawing");
  assert.ok(img.includes('if (!ctx) throw new Error("no canvas context");'), "a missing context is an error to retry, not a crash");
  assert.ok(img.includes("for (const scale of s.scale > 1 ? [s.scale, 1] : [1])"), "once more at 1x");
  assert.ok(img.includes("canvas: opts.keepCanvas ? r.img.canvas : null") && img.includes("if (!opts.keepCanvas) releaseCanvas(r.img.canvas);"), "the canvas is kept only for the demo's scan");
  assert.ok(hand.includes("canvas.width = 0; canvas.height = 0;"));
  assert.ok(hand.includes("blob.catch(() => {});"), "a failed render is never an unhandled rejection");
  assert.ok(hand.includes("try { const r = await made; file = r.file; png = r.blob; } catch { return end(\"failed\"); }"));
  const btn = readFileSync(new URL("../../client/src/components/models/WeekImageButton.tsx", import.meta.url), "utf8");
  assert.ok(btn.includes("useEffect(() => () => { if (shownRef.current) URL.revokeObjectURL(shownRef.current); }, []);"), "the press-and-hold picture's URL is given back on unmount");
  assert.ok(btn.includes("{ keepCanvas: demo }"));
});

test("the week frame: the side column ends with the model's top block, the table's first column stays on one line", () => {
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.ok(panel.includes('data-testid="models-week-top"') && panel.includes('"models-week-rest"'));
  const iTop = panel.indexOf('data-testid="models-week-top"');
  assert.ok(iTop < panel.indexOf("{slots.aside}", iTop) && panel.indexOf("{slots.aside}", iTop) < panel.indexOf('"models-week-below"') && panel.indexOf('"models-week-below"') < panel.indexOf('"models-week-rest"', panel.indexOf('"models-week-below"')), "the side cards beside the chart, then the VIX strip, then the lower sections");
  assert.ok(panel.includes('<div className="min-w-0 p-3" data-week-col="main">{chartTop}</div>'), "the two columns are bound to the chart block");
  assert.ok(panel.includes("<WeekSlots.Provider value={slots}>"));
  assert.ok(panel.includes("const inside = week && viewDrawn;") && panel.includes('const viewDrawn = !!view && !layout.collapsed.includes("models-view");'));
  const at = panel.indexOf('"models-week-rest" : "models-board-rest"');
  const rest = panel.slice(at, panel.indexOf("      ) : (", at));
  assert.ok(rest.includes("{working}"), "the lower sections: every level, the odds and the working, folded");
  const fold = panel.slice(panel.indexOf("const working = ("), panel.indexOf("function chartRest()"));
  assert.ok(fold.includes("{chartRest()}") && fold.includes("<RightRail horizon={horizon} />") && fold.includes("{audit}") && /<details data-testid="models-working"/.test(fold) && !/<details[^>]* open/.test(fold));
  const cards = readFileSync(new URL("../../client/src/components/models/WeekBoardCards.tsx", import.meta.url), "utf8");
  assert.ok(cards.includes("return `max-content repeat(${n - 1}, minmax(min-content,1fr))`;"));
  assert.ok(cards.includes('n > 3 && i === 0 ? "whitespace-nowrap" : "break-words"'));
});

test("copied on a Wednesday at 9 PM ET the picture is current: Monday to Wednesday show their real result and levels reached, Thursday and Friday their read (owner review, R-M9)", () => {
  const WED_2100 = etWallToEpochMs("2026-12-16", 21 * 60);
  const daily = bars("2026-12-16");
  const b = buildWeekBoard(inputs(WED_2100, { daily: { state: "ok", reason: null, asOfMs: WED_2100, value: daily } }));
  assert.deepEqual(b.days.map((d) => d.status), ["done", "done", "done", "ahead", "ahead"]);
  for (const d of b.days.slice(0, 3)) {
    const bar = daily.find((x) => x.date === d.iso)!;
    assert.deepEqual(d.bar, { open: bar.open, high: bar.high, low: bar.low, close: bar.close });
    assert.ok(Array.isArray(d.reached) && d.reached.every((l) => l.price >= bar.low && l.price <= bar.high), JSON.stringify(d.reached));
  }
  const s = weekImageSpec(b);
  assert.equal(s.strip.cards.length, 5);
  for (const c of s.strip.cards.slice(0, 3)) {
    assert.match(c.lines[0].t, /^Closed [\d,]+$/);
    assert.match(c.lines[1].t, /^Range [\d,]+–[\d,]+$/);
    assert.match(c.lines[2].t, /^(Reached [A-Z]|No plan level reached)/);
    assert.equal(c.muted, true);
  }
  // Thursday and Friday read in full (third review of #382: no short repeat card).
  assert.match(s.strip.cards[3].lines[0].t, /^Upside/);
  for (const c of s.strip.cards.slice(4)) assert.match(c.lines[0].t, /^Upside/);
  // The tab's cards say the same.
  const f = weekFaces(b);
  assert.ok(faceStrings(f.days.cards[2]).some((t) => /^(Reached [A-Z]|Reached no plan level)/.test(t)), faceStrings(f.days.cards[2]).join(" | "));
  assert.ok(faceStrings(f.days.cards[3]).some((t) => /^Upside/.test(t)));
});

test("the board's row for the expiry the plan reads from the Signals map says the same side, and Details names that map and its time", () => {
  const i = inputs(), iso = i.expiries[4].iso, atMs = etWallToEpochMs("2026-12-14", 10 * 60 + 11);
  assert.equal(i.expiries[4].heat.sign, -1);
  const board = (from?: "map") => buildWeekBoard({ ...i, plan: { ...i.plan, dealer: { sign: 1, atMs, expiry: iso, why: null, ...(from ? { from } : {}) } } });
  const sign = (b: ReturnType<typeof board>) => b.expiries.rows.find((r) => r.iso === iso)!.sign;
  const lines = (b: ReturnType<typeof board>) => weekDetails(b)["models-week-expiries"];
  assert.equal(sign(board("map")), 1);
  assert.equal(sign(board()), -1, "Heatseeker's own read stands when the plan's is Heatseeker's too");
  const named = lines(board("map")).filter((l) => /\(the Signals map of this expiry, /.test(l));
  assert.equal(named.length, 1, "only the row whose side is the map's");
  assert.match(named[0], /^Fri Dec 18, 2026: .*10:27 AM ET.*; long gamma: moves tend to slow \(the Signals map of this expiry, [^)]*10:11 AM ET[^)]*\)\.$/);
  assert.ok(!lines(board()).some((l) => /the Signals map of this expiry/.test(l)));
  assert.ok(lines(board("map")).some((l) => /are Heatseeker's, for that one expiry, except where a row says its sign is the Signals map's/.test(l)));
});
