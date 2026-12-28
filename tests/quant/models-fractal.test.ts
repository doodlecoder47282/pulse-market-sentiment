// The nested-horizon Models chart (owner, Monday, December 7, 2026, 9:12 PM ET: "make models tab more into a
// fractal of each price projection using defined areas and pivots"; 9:20 PM: "bounce them off pivots, make it
// readable"). shared/modelFractal.ts, shared/floorPivots.ts, shared/fractalLevels.ts, shared/priceRegimes.ts,
// shared/levelDerivation.ts and the wiring.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import {
  cdfBetween, cdfGrid, chopBox, coverageWords, daySession, envelopeAt, envelopeDomain, envelopePoints, envelopeTag, futureSegments, mergedHorizons, middleRangeOdds, optionEnvelopes,
  pastCandles, periodRanges, phoneEnvelopeSegs, pickTicks, pivotRoutes, placeLabels, routeLevels, routeObstacles, segmentsForView, separateTurns, sessionEndMs, sessionsBetween,
  stackTags, stepXs, flowTags, xOfTime, axisNote, MIDDLE_HALF_Z, ONE_SIGMA_COVERAGE, ROUTE_MAX_STOPS, type EnvelopeSet,
} from "../../shared/modelFractal";
import { floorPivots, periodPivots, tradingDaysBetween } from "../../shared/floorPivots";
import { convertAreasByDay, fractalLevels, fractalTag, projectedSession, recentLevels, withLatestSession } from "../../shared/fractalLevels";
import { pickTiered } from "../../shared/modelChartLayout";
import { priceRegimes, boxLabel, legLabel, regimeCountsLine, SIDEWAYS_MIN_YEARS, thinCloses, TURN_MIN_DROP_PCT } from "../../shared/priceRegimes";
import { DERIVATIONS } from "../../shared/levelDerivation";
import { defineLevel } from "../../shared/levelGlossary";
import { modelLevelTag } from "../../shared/modelLevelWords";
import { MODEL_DTE_MAX, UPSIDE_TARGET_X, WALL_BAND_PCT } from "../../shared/modelLevelRules";

// The owner's evening: Monday, December 7, 2026, 9:12 PM ET. The model's horizon dates for that clock.
const NOW = etWallToEpochMs("2026-12-07", 21 * 60 + 12);
const ENDS = { day: "2026-12-08", week: "2026-12-11", month: "2026-12-18", quarter: "2027-03-19" };

test("each view draws its own band and every shorter one inside it: the zoom is the same drawing", () => {
  assert.deepEqual(segmentsForView("daily"), ["day"]);
  assert.deepEqual(segmentsForView("quarterly"), ["day", "week", "month", "quarter"]);
  const q = futureSegments("quarterly", NOW, ENDS);
  assert.deepEqual(q.map((s) => s.key), ["day", "week", "month", "quarter"]);
  // After Monday's close the day band is Tuesday's session, by hour, the last step ending at the close.
  assert.equal(q[0].endIso, "2026-12-08");
  assert.deepEqual(q[0].steps.map((s) => s.label), ["10:30 AM", "11:30 AM", "12:30 PM", "1:30 PM", "2:30 PM", "3:30 PM", "4:00 PM"]);
  assert.deepEqual(q[1].steps.map((s) => s.label), ["Wed 12/9", "Thu 12/10", "Fri 12/11"]);
  assert.deepEqual(q[2].steps.map((s) => s.label), ["Fri 12/18"]);
  assert.deepEqual(q[3].steps.map((s) => s.label), ["Jan 15", "Feb 19", "Mar 19"]);
  // The weekly view is the first two bands of the same axis.
  const w = futureSegments("weekly", NOW, ENDS);
  assert.deepEqual(w.map((s) => s.steps.map((x) => x.label)), q.slice(0, 2).map((s) => s.steps.map((x) => x.label)));
  // Steps follow each other with no gap.
  const all = q.flatMap((s) => s.steps);
  for (let i = 1; i < all.length; i++) assert.equal(all[i].startMs, all[i - 1].endMs);
  // During a session the day band starts now.
  const mid = etWallToEpochMs("2026-12-08", 13 * 60 + 5);
  assert.equal(futureSegments("daily", mid, ENDS)[0].steps[0].startMs, mid);
  assert.equal(daySession("2026-12-07", NOW), "2026-12-08", "a horizon date whose session has closed rolls to the next");
});

test("trading time counts sessions, not hours of the clock", () => {
  assert.equal(sessionsBetween(NOW, etWallToEpochMs("2026-12-11", 16 * 60)), 4);
  assert.equal(sessionsBetween(etWallToEpochMs("2026-12-08", 9 * 60 + 30), etWallToEpochMs("2026-12-08", 12 * 60 + 45)), 0.5);
  assert.equal(sessionsBetween(etWallToEpochMs("2026-12-11", 16 * 60), etWallToEpochMs("2026-12-14", 9 * 60 + 30)), 0, "the weekend adds nothing");
});

test("range boxes: from the expiry on the step's date, else scaled by the square root of time and marked", () => {
  const segs = futureSegments("weekly", NOW, ENDS);
  const terms = [{ expiry: "2026-12-08", oneSigma: 45 }, { expiry: "2026-12-09", oneSigma: 65 }, { expiry: "2026-12-11", oneSigma: 95 }];
  const r = periodRanges(segs, terms, 7300, NOW);
  const wed = r.find((x) => x.label === "Wed 12/9")!;
  // Wednesday's own swing: Wednesday's priced variance less Tuesday's.
  assert.equal(wed.scaled, false);
  assert.ok(Math.abs(wed.sigma - Math.sqrt(65 ** 2 - 45 ** 2)) < 1e-9);
  assert.ok(Math.abs(wed.bodyHi - wed.centre - MIDDLE_HALF_Z * wed.sigma) < 1e-9, "the body is the middle half");
  assert.equal(wed.centre, 7300, "centred on the price: no direction");
  const thu = r.find((x) => x.label === "Thu 12/10")!;
  assert.equal(thu.scaled, true, "no Thursday expiry: scaled");
  // Hours inside Tuesday: scaled from Tuesday's expiry, evenly in time.
  const hours = r.filter((x) => x.seg === "day");
  assert.ok(hours.every((h) => h.scaled));
  const v = hours.reduce((s, h) => s + h.sigma ** 2, 0);
  assert.ok(Math.abs(v - 45 ** 2) < 1e-6, "the hours add up to the session's priced variance");
  assert.deepEqual(periodRanges(segs, [], 7300, NOW), [], "no expiries read: no boxes, never made up");
});

test("envelopes come through one interface; the tag reads like the owner's example", () => {
  const h = (horizon: any, targetIso: string, em: number) => ({ horizon, spot: 7200, targetIso, audit: { scenarioTargets: { horizonEM: em }, expectedMove: { oneSigma: em, source: "implied-atm" } } });
  const set = optionEnvelopes({ daily: h("daily", "2026-12-07", 45), weekly: h("weekly", "2026-12-11", 60), monthly: null, quarterly: h("quarterly", "2027-03-19", 400) }, NOW);
  assert.equal(set.source, "Option prices");
  assert.ok(!set.secondary && !set.inTesting);
  assert.deepEqual(set.ranges.map((r) => r.seg), ["day", "week", "quarter"]);
  assert.equal(set.ranges[0].endIso, "2026-12-08", "the day envelope is the next session's after the close");
  const wk = set.ranges[1];
  assert.equal(envelopeTag(wk, "2026-12-07").full, "Week to Fri Dec 11, 2026: 7,140 to 7,260");
  assert.equal(envelopeTag(set.ranges[0], "2026-12-07").full, "Next session Tue Dec 8, 2026: 7,155 to 7,245");
  assert.equal(set.coverage, ONE_SIGMA_COVERAGE);
  assert.match(coverageWords(set.coverage), /about 68% of outcomes/);
  // Each edge opens with the square root of trading time and reaches its end value at the end.
  assert.deepEqual(envelopeAt(wk, NOW, NOW), { lo: 7200, hi: 7200 });
  const end = envelopeAt(wk, etWallToEpochMs("2026-12-11", 16 * 60), NOW);
  assert.ok(Math.abs(end.hi - 7260) < 1e-9 && Math.abs(end.lo - 7140) < 1e-9);
  assert.ok(Math.abs(envelopeAt(wk, etWallToEpochMs("2026-12-08", 16 * 60), NOW).hi - (7200 + 60 * Math.sqrt(1 / 4))) < 1e-9);
});

test("routes turn only at real levels and end where the odds are; the middle range is the nearest level each side", () => {
  const lv = [{ kind: "callWall", price: 7320 }, { kind: "pivot:day:r1", price: 7330 }, { kind: "recent:pdh", price: 7380 }, { kind: "putWall", price: 7270 }, { kind: "far", price: 7500 }];
  const [bull, base, bear] = pivotRoutes(7300, lv, { bull: 7400, base: 7300, bear: 7200 });
  assert.deepEqual(bull.stops.map((s) => s.price), [7300, 7320, 7380, 7400], "7,330 is within a quarter of the move of 7,320; 7,500 is past the move");
  assert.deepEqual(base.stops.map((s) => s.price), [7300, 7320, 7270, 7300]);
  assert.deepEqual(bear.stops.map((s) => s.price), [7300, 7270, 7200]);
  const allowed = new Set([7300, 7400, 7200, ...lv.map((l) => l.price)]);
  for (const r of [bull, base, bear]) for (const s of r.stops) assert.ok(allowed.has(s.price), `no invented price: ${s.price}`);
  assert.ok(bull.stops.length - 2 <= ROUTE_MAX_STOPS);
  assert.ok(Math.abs(bull.totalPct - (100 / 7300) * 100) < 1e-9);
  assert.deepEqual(pivotRoutes(7300, [], { bull: 7400, base: 7300, bear: 7200 }).map((r) => r.stops.length), [2, 2, 2], "no levels: straight to the end");
  const box = chopBox(7300, lv, { bull: 7400, bear: 7200 })!;
  assert.deepEqual([box.lo, box.hi], [7270, 7320]);
  assert.ok(Math.abs(box.widthPct - (50 / 7300) * 100) < 1e-9);
  assert.equal(chopBox(7300, [{ kind: "x", price: 7320 }], { bull: 7400, bear: 7200 }), null, "one side only: no box");
  const cdf = [{ k: 7200, p: 0.2 }, { k: 7300, p: 0.5 }, { k: 7400, p: 0.8 }];
  assert.ok(Math.abs((cdfBetween(cdf, 7250, 7350) as number) - 0.3) < 1e-9);
  assert.equal(cdfBetween(cdf, 7100, 7350), null, "outside the grid: not read");
});

test("labels never overlap: tag rows, placed labels and axis ticks", () => {
  const rows = stackTags([{ id: "a", xRight: 100, w: 80 }, { id: "b", xRight: 120, w: 80 }, { id: "c", xRight: 300, w: 80 }], 0, 400);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.notEqual(byId.a.row, byId.b.row);
  assert.equal(byId.c.row, 0);
  for (const r of rows) for (const o of rows) if (r !== o && r.row === o.row) assert.ok(r.x + 80 + 6 <= o.x || o.x + 80 + 6 <= r.x);
  const placed = placeLabels([{ id: "1", w: 50, h: 15, spots: [{ x: 10, y: 10 }] }, { id: "2", w: 50, h: 15, spots: [{ x: 20, y: 12 }, { x: 10, y: 40 }] }, { id: "3", w: 50, h: 15, spots: [{ x: 15, y: 15 }] }], [], { x: 0, y: 0, w: 200, h: 100 });
  assert.deepEqual(placed[1], { id: "2", x: 10, y: 40 });
  assert.ok("dropped" in placed[2], "no free spot: left out, not drawn over another");
  const t = pickTicks([{ x: 50, w: 40, priority: 2 }, { x: 60, w: 40, priority: 1 }, { x: 150, w: 40, priority: 3 }], 0, 300);
  assert.deepEqual(t.map((x) => x.x), [60, 150]);
  const ax = stepXs(futureSegments("weekly", NOW, ENDS), 100, 200);
  assert.equal(ax.steps.length, 10);
  assert.deepEqual(ax.bands.map((b) => [b.key, b.x0, b.x1]), [["day", 100, 150], ["week", 150, 200]], "segmented: every band the same width");
  assert.ok(Math.abs(ax.steps[8].x0 - (150 + 50 / 3)) < 1e-9, "inside a band, every step the same width");
  const fl = flowTags([{ id: "a", w: 100 }, { id: "b", w: 100 }, { id: "c", w: 100 }], 0, 230);
  assert.deepEqual(fl.map((t) => [t.row, t.x]), [[0, 0], [0, 106], [1, 0]], "phone tags flow and wrap");
  assert.equal(xOfTime(ax.steps, ax.steps[0].startMs), 100);
  assert.match(axisNote("quarterly"), /^Time: labelled steps, not to scale\. Right of now each band \(one horizon\) is drawn the same width, and each step in it is one hour, session, week or month; each candle left of now is one month\.$/);
});

test("real candles left of now: 30-minute today, sessions, weeks, months", () => {
  const intra: Array<{ t: number; o: number; h: number; l: number; c: number }> = [];
  for (let m = 570; m < 960; m += 5) intra.push({ t: etWallToEpochMs("2026-12-07", m), o: 7200, h: 7205, l: 7195, c: 7201 });
  const d = pastCandles("daily", [], intra, NOW);
  assert.equal(d.length, 13);
  assert.equal(d[0].label, "9:30 AM");
  assert.ok(d.every((c) => !c.partial), "after the close every half hour is complete");
  const daily = tradingDaysBetween("2026-08-01", "2026-12-04").map((date, i) => ({ date, open: 7000 + i, high: 7010 + i, low: 6990 + i, close: 7005 + i }));
  const wk = pastCandles("weekly", daily, intra, NOW);
  assert.deepEqual(wk.map((c) => c.key), ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07"], "Monday's session built from its intraday bars");
  assert.equal(pastCandles("monthly", daily, intra, NOW).length, 4);
  const mo = pastCandles("quarterly", daily, intra, NOW);
  assert.deepEqual(mo.map((c) => c.key), ["2026-10", "2026-11", "2026-12"]);
  assert.equal(mo[2].partial, true, "the month in progress is marked");
});

test("floor pivots: P, R1, S1, R2, S2 from the prior period, only from a complete period", () => {
  const p = floorPivots(110, 90, 100);
  assert.deepEqual(p, { p: 100, r1: 110, s1: 90, r2: 120, s2: 80 });
  const days = tradingDaysBetween("2026-10-01", "2026-12-04").map((date) => ({ date, open: 100, high: date === "2026-11-30" ? 130 : 110, low: 90, close: 100 }));
  const wk = periodPivots("week", days, "2026-12-07");
  assert.equal(wk.pivots?.from, "2026-11-30");
  assert.equal(wk.pivots?.to, "2026-12-04");
  assert.equal(wk.pivots?.high, 130);
  const mo = periodPivots("month", days, "2026-12-07");
  assert.equal(mo.pivots?.sessions, tradingDaysBetween("2026-11-01", "2026-11-30").length, "Thanksgiving is not a missing session");
  assert.equal(periodPivots("day", days, "2026-12-07").pivots?.from, "2026-12-04");
  const gap = days.filter((d) => d.date !== "2026-12-02");
  assert.equal(periodPivots("week", gap, "2026-12-07").pivots, null);
  assert.match(String(periodPivots("week", gap, "2026-12-07").reason), /missing 1 session \(Wednesday, December 2, 2026\)/);
});

test("pivots, recent highs and lows and areas are named levels with their own words and definitions", () => {
  assert.equal(fractalTag("pivot:week:r1"), "WEEK R1");
  assert.equal(fractalTag("pivot:day:p"), "DAY PIVOT");
  assert.equal(modelLevelTag("recent:pmh"), "PRIOR-MONTH HIGH");
  assert.equal(modelLevelTag("area:3"), "UNUSUAL-VOLUME AREA");
  for (const n of ["DAY PIVOT", "WEEK R2", "MONTH S2", "PRIOR-WEEK LOW", "20-SESSION HIGH", "UNUSUAL-VOLUME AREA"]) {
    const d = defineLevel(n);
    assert.ok(d, n);
    for (const s of [d!.means, d!.from, d!.not]) assert.match(s, /\.$/);
    assert.doesNotMatch(`${d!.means} ${d!.from}`, /\b(will|guarantee|always)\b/i);
  }
  const days = tradingDaysBetween("2026-10-01", "2026-12-04").map((date, i) => ({ date, open: 100, high: 110 + (i % 7), low: 90 - (i % 5), close: 100 }));
  // Sunday evening: the session projected is Monday's, so Friday is the prior session.
  const q = fractalLevels("quarterly", { daily: days, nowMs: etWallToEpochMs("2026-12-06", 20 * 60), areas: [{ low: 7180, high: 7195 }] });
  assert.equal(q.sessionIso, "2026-12-07");
  assert.ok(q.levels.some((l) => l.kind === "pivot:month:p"));
  assert.ok(q.levels.some((l) => l.kind === "recent:h20"));
  const area = q.levels.find((l) => l.kind === "area:0")!;
  assert.deepEqual(area.band, { low: 7180, high: 7195 });
  assert.deepEqual(recentLevels(days, "2026-12-07", ["pdh"]).map((l) => l.kind), ["recent:pdh"]);
});

test("the years view: sideways boxes, trending legs and turns by fixed, stated rules, with counts and no analogy", () => {
  // A made-up series: up to 2007, a 6-year round trip with a 50% fall, then up again, then a 25% dip regained in a year.
  const bars: Array<{ date: string; close: number }> = [];
  const push = (y: number, m: number, d: number, c: number) => bars.push({ date: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, close: c });
  push(2003, 1, 2, 100); push(2005, 1, 3, 130); push(2007, 10, 9, 160); push(2009, 3, 9, 80); push(2012, 1, 3, 140); push(2013, 3, 28, 161);
  push(2018, 1, 26, 300); push(2018, 12, 24, 225); push(2019, 4, 23, 301); push(2021, 1, 4, 400);
  const r = priceRegimes(bars);
  assert.equal(SIDEWAYS_MIN_YEARS, 3);
  assert.equal(TURN_MIN_DROP_PCT, 20);
  assert.equal(r.boxes.length, 1);
  assert.deepEqual([r.boxes[0].start, r.boxes[0].end, r.boxes[0].high, r.boxes[0].low], ["2007-10-09", "2013-03-28", 160, 80]);
  assert.equal(boxLabel(r.boxes[0]), "100% range / 5 years");
  assert.deepEqual(r.legs.map((l) => [l.start, l.end]), [["2003-01-02", "2007-10-09"], ["2013-03-28", "2021-01-04"]]);
  assert.equal(legLabel(r.legs[0]), "+60% / 5 years");
  assert.deepEqual(r.turns.map((t) => `${t.kind} ${t.date}`), ["top 2007-10-09", "bottom 2009-03-09", "top 2018-01-26", "bottom 2018-12-24"]);
  const line = regimeCountsLine(r, "SPX");
  assert.match(line, /^SPX daily closes from January 2, 2003 to January 4, 2021 \(10 sessions\): 1 sideways stretch of 3 years or more and 2 falls of 20% or more from a closing high\./);
  assert.doesNotMatch(line, /\b(will|should|due|overdue|bigger|longer than)\b/i, "no analogy, no forecast");
  // A stretch still open at the end is drawn "so far".
  const open = priceRegimes([...bars, { date: "2022-01-03", close: 480 }, { date: "2025-06-02", close: 420 }]);
  assert.equal(open.boxes[open.boxes.length - 1].open, true);
  assert.match(boxLabel(open.boxes[open.boxes.length - 1]), /so far$/);
  // Below a recent high, not yet a stretch: reported, not boxed.
  const dip = priceRegimes([...bars, { date: "2021-06-01", close: 380 }]);
  assert.equal(dip.belowHigh?.highDate, "2021-01-04");
  assert.ok(Math.abs((dip.belowHigh?.pct ?? 0) + 5) < 1e-9);
});

test("'How these levels are found' is generated from the numbers the code uses, and says what is hand-set", () => {
  const ids = DERIVATIONS.map((d) => d.id);
  for (const id of ["ceiling-floor", "turning-point", "past-walls", "floor-pivots", "recent", "areas", "envelopes", "candles", "routes"]) assert.ok(ids.includes(id), id);
  const t = DERIVATIONS.find((d) => d.id === "past-walls")!;
  assert.match(t.rule, new RegExp(String(UPSIDE_TARGET_X.pastFlip).replace(".", "\\.")));
  assert.match(t.handSet ?? "", /hand-set/);
  assert.match(DERIVATIONS.find((d) => d.id === "ceiling-floor")!.inputs, new RegExp(`${MODEL_DTE_MAX.quarterly} on 3 months`));
  assert.match(DERIVATIONS.find((d) => d.id === "ceiling-floor")!.rule, new RegExp(`${WALL_BAND_PCT * 100}%`));
  assert.match(DERIVATIONS.find((d) => d.id === "areas")!.inputs, /converted at each day's SPX\/SPY close ratio/);
  assert.match(DERIVATIONS.find((d) => d.id === "max-pain")!.rule, /Only listed strikes are tested/);
  assert.match(DERIVATIONS.find((d) => d.id === "dealer-map")!.rule, /by size, positive or negative \(its absolute value\)/);
  assert.match(DERIVATIONS.find((d) => d.id === "envelopes")!.rule, /legend under the chart says "estimate from the VIX"/);
  assert.match(DERIVATIONS.find((d) => d.id === "candles")!.rule, /a half day \(1:00 PM close\) counts as one whole session/);
  assert.match(DERIVATIONS.find((d) => d.id === "routes")!.rule, /not a forecast/);
  for (const d of DERIVATIONS) {
    for (const s of [d.inputs, d.rule]) assert.doesNotMatch(s, /\b(buy|sell|will)\b/i, d.id);
    assert.doesNotMatch(`${d.inputs} ${d.rule}`, /\b10:1\b|x ?10\b/, "no fixed 10 to 1 conversion");
  }
  // server/models.ts builds its levels from the same numbers.
  const models = readFileSync(new URL("../../server/models.ts", import.meta.url), "utf8");
  for (const name of ["WALL_BAND_PCT", "UPSIDE_TARGET_X.pastFlip", "DOWNSIDE_TARGET_X.noFlip", "STRETCH_X.t1", "viewSigma(spot, vix, horizon)"]) assert.ok(models.includes(name), name);
});

test("wiring: the chart draws the nested horizons, the routes and the boxes; the years zoom and the panel are on the tab", () => {
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  for (const id of ["batcave-chart-envelope-", "batcave-chart-range-candle", "batcave-chart-real-candle", "batcave-chart-route-leg", "batcave-chart-chop-box", "batcave-chart-envelope-tag-", "batcave-chart-now"]) assert.ok(chart.includes(id), id);
  assert.ok(chart.includes("Projected ranges from option prices, not prices."));
  assert.ok(chart.includes("Routes through the model's levels, not a forecast."));
  assert.match(chart, /const ROUTE_LABEL_PX = 12;/, "arrow and box labels at least 12 px");
  assert.match(chart, /data-testid="batcave-chart" data-no-swipe/);
  assert.match(chart, /secondary \? `batcave-chart-envelope-secondary-/, "a second, secondary set of envelopes is drawn apart");
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /data-testid="btn-horizon-years"/);
  assert.match(panel, /<ModelYearsChart symbol=\{symbol\}/);
  assert.match(panel, /<LevelDerivationPanel/);
  assert.match(panel, /queryKey: \["\/api\/models\/fractal", symbol\]/);
  const years = readFileSync(new URL("../../client/src/components/models/ModelYearsChart.tsx", import.meta.url), "utf8");
  for (const id of ["batcave-years-box", "batcave-years-leg", "batcave-years-turn", "batcave-years-span", "batcave-years-counts"]) assert.ok(years.includes(id), id);
  assert.match(years, /const LABEL_PX = 13;/);
  const routes = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(routes, /app\.get\("\/api\/models\/fractal"/);
  assert.match(routes, /app\.get\("\/api\/models\/history"/);
  const srv = readFileSync(new URL("../../server/modelFractal.ts", import.meta.url), "utf8");
  assert.match(srv, /convertAreasByDay\(/, "SPY areas converted at each day's close ratio, never a fixed 10");
  assert.doesNotMatch(srv, /getQuotes|impliedDistributionForExpiry|cdfAt/, "no live quote ratio and no second read of the odds distribution");
});

test("a level sitting on the price is neither a turn nor an edge of the middle range (CI, 2026-12-07: a 0.0% box)", () => {
  const lv = [{ kind: "dominantMag", price: 7331 }, { kind: "recent:pdh", price: 7330 }, { kind: "callWall", price: 7350 }, { kind: "putWall", price: 7318 }];
  const box = chopBox(7330, lv, { bull: 7351, bear: 7309 })!;
  assert.deepEqual([box.lo, box.hi], [7318, 7350]);
  const [bull] = pivotRoutes(7330, lv, { bull: 7351, base: 7330, bear: 7309 });
  assert.deepEqual(bull.stops.map((s) => s.price), [7330, 7350, 7351]);
});

// ── Review of PR #344 (2026-12-07) ──────────────────────────────────────────

const ET = etWallToEpochMs;
/** Daily bars for every trading day in a span, each day's high marked by its date so the test can tell them apart. */
const barsFor = (from: string, to: string) => tradingDaysBetween(from, to).map((date) => ({ date, open: 7000, high: 7100 + +date.slice(8, 10), low: 6900 - +date.slice(8, 10), close: 7000 + +date.slice(8, 10) }));
const fullSession = (date: string, close = 960) => { const out: Array<{ t: number; o: number; h: number; l: number; c: number }> = []; for (let m = 570; m < close; m += 5) out.push({ t: ET(date, m), o: 7000, h: 7050, l: 6950, c: 7010 }); return out; };

test("MUST 1: prior periods are counted from the session the chart projects, not the calendar date", () => {
  const days = barsFor("2026-10-01", "2027-01-15");
  const cases: Array<[string, number, string, string, [string, string], [string, string]]> = [
    // [label, now, projected session, prior day, prior week, prior month]
    ["Monday 9 PM", ET("2026-12-07", 21 * 60), "2026-12-08", "2026-12-07", ["2026-11-30", "2026-12-04"], ["2026-11-02", "2026-11-30"]],
    ["Friday 9 PM", ET("2026-12-11", 21 * 60), "2026-12-14", "2026-12-11", ["2026-12-07", "2026-12-11"], ["2026-11-02", "2026-11-30"]],
    ["Saturday", ET("2026-12-12", 12 * 60), "2026-12-14", "2026-12-11", ["2026-12-07", "2026-12-11"], ["2026-11-02", "2026-11-30"]],
    ["Sunday", ET("2026-12-13", 18 * 60), "2026-12-14", "2026-12-11", ["2026-12-07", "2026-12-11"], ["2026-11-02", "2026-11-30"]],
    ["month-end evening", ET("2026-11-30", 20 * 60), "2026-12-01", "2026-11-30", ["2026-11-23", "2026-11-27"], ["2026-11-02", "2026-11-30"]],
    ["holiday Monday", ET("2027-01-18", 11 * 60), "2027-01-19", "2027-01-15", ["2027-01-11", "2027-01-15"], ["2026-12-01", "2026-12-31"]],
    ["Monday 11 AM, in session", ET("2026-12-07", 11 * 60), "2026-12-07", "2026-12-04", ["2026-11-30", "2026-12-04"], ["2026-11-02", "2026-11-30"]],
  ];
  for (const [label, now, session, day, week, month] of cases) {
    assert.equal(projectedSession(now), session, label);
    assert.equal(daySession(etDateOf(now), now), session, `${label}: the same session the chart's day band draws`);
    const d = periodPivots("day", days, session).pivots!, w = periodPivots("week", days, session).pivots!, m = periodPivots("month", days, session).pivots!;
    assert.deepEqual([d.from, d.to], [day, day], `${label}: day`);
    assert.deepEqual([w.from, w.to], week, `${label}: week`);
    assert.deepEqual([m.from, m.to], month, `${label}: month`);
    const fl = fractalLevels("daily", { daily: days, nowMs: now });
    const pdh = fl.levels.find((l) => l.kind === "recent:pdh")!;
    assert.equal(pdh.price, 7100 + +day.slice(8, 10), `${label}: the prior-day high is that day's own`);
  }
});

const etDateOf = (ms: number) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10);

test("MUST 1: the prior session must have its own bar; built from 5-minute bars when the daily bars lack it, else said", () => {
  const now = ET("2026-12-07", 21 * 60);
  const days = barsFor("2026-10-01", "2026-12-04");
  // No Monday bar and no intraday: no day pivot, and the reason names Monday; Friday's bar is never used instead.
  const none = periodPivots("day", days, "2026-12-08");
  assert.equal(none.pivots, null);
  assert.match(String(none.reason), /no bar for the prior session, Monday, December 7, 2026 \(they end Friday, December 4, 2026\), so no older session is used/);
  const fl0 = fractalLevels("daily", { daily: days, nowMs: now });
  assert.ok(!fl0.levels.some((l) => l.kind.startsWith("pivot:day") || l.kind === "recent:pdh"), "no day levels from an older session");
  assert.ok(fl0.notes.some((n) => /No day pivots for the session of Tuesday, December 8, 2026/.test(n)));
  // Monday's whole session in 5-minute bars: built, and said.
  const built = withLatestSession(days, fullSession("2026-12-07"), now);
  assert.equal(built.bars[built.bars.length - 1].date, "2026-12-07");
  assert.match(String(built.note), /no bar yet for Monday, December 7, 2026; its high, low and close are built from its 5-minute bars, every one from 9:30 AM to the 4:00 PM close/);
  const fl = fractalLevels("daily", { daily: days, intraday: fullSession("2026-12-07"), nowMs: now });
  assert.equal(fl.levels.find((l) => l.kind === "recent:pdh")!.price, 7050);
  assert.ok(fl.levels.some((l) => l.kind === "pivot:day:p"));
  // A partial session is not built.
  const half = withLatestSession(days, fullSession("2026-12-07").filter((b) => b.t < ET("2026-12-07", 13 * 60)), now);
  assert.equal(half.bars.length, days.length);
  assert.match(String(half.note), /missing 36 of 78 \(1:00 PM to 4:00 PM ET\), so that session is missing/);
  // Re-review probes: 9:35 to 3:50 PM (no 9:30 bar, no 3:55 bar) and an 11:00 AM to 1:00 PM gap are not built.
  const clipped = withLatestSession(days, fullSession("2026-12-07").filter((b) => b.t >= ET("2026-12-07", 575) && b.t < ET("2026-12-07", 955)), now);
  assert.equal(clipped.bars.length, days.length);
  assert.match(String(clipped.note), /missing 2 of 78 \(9:30 AM to 9:35 AM; 3:55 PM to 4:00 PM ET\)/);
  const gap = withLatestSession(days, fullSession("2026-12-07").filter((b) => b.t < ET("2026-12-07", 660) || b.t >= ET("2026-12-07", 780)), now);
  assert.equal(gap.bars.length, days.length);
  assert.match(String(gap.note), /missing 24 of 78 \(11:00 AM to 1:00 PM ET\)/);
  assert.equal(fractalLevels("daily", { daily: days, intraday: fullSession("2026-12-07").filter((b) => b.t < ET("2026-12-07", 660) || b.t >= ET("2026-12-07", 780)), nowMs: now }).levels.some((l) => l.kind === "recent:pdh"), false);
  // A half day (1:00 PM close) is a whole session at 1:00 PM.
  const xmasEve = withLatestSession(barsFor("2026-12-01", "2026-12-23"), fullSession("2026-12-24", 780), ET("2026-12-24", 20 * 60));
  assert.equal(xmasEve.bars[xmasEve.bars.length - 1].date, "2026-12-24");
  // While the session is open, today is never a "prior" bar.
  assert.equal(withLatestSession(days, fullSession("2026-12-07"), ET("2026-12-07", 14 * 60)).note, null);
  // Reviewer's probe: a second bar in the 11:00 AM slot with a high of 9999. One bar per slot; two that disagree
  // leave the session gapped and said, so 9999 never becomes the session's high.
  const whole = fullSession("2026-12-07");
  const at11 = whole.find((b) => b.t === ET("2026-12-07", 660))!;
  const dup = withLatestSession(days, [...whole, { ...at11, h: 9999 }], now);
  assert.equal(dup.bars.length, days.length, "not built");
  assert.ok(!dup.bars.some((b) => b.high === 9999));
  assert.match(String(dup.note), /hold two different bars for 1 of 78 \(11:00 AM to 11:05 AM ET\), so that session is missing/);
  const flDup = fractalLevels("daily", { daily: days, intraday: [...whole, { ...at11, h: 9999 }], nowMs: now });
  assert.ok(!flDup.levels.some((l) => l.kind === "recent:pdh" || l.price === 9999));
  // An exact duplicate is one bar: the session is built, with the same high as without it.
  const same = withLatestSession(days, [...whole, { ...at11 }], now);
  assert.equal(same.bars[same.bars.length - 1].date, "2026-12-07");
  assert.equal(same.bars[same.bars.length - 1].high, built.bars[built.bars.length - 1].high);
});

test("MUST 2: SPY areas convert at each day's own regular-session close ratio, ex-dividend days included", () => {
  const spx = [{ date: "2026-12-17", close: 7000 }, { date: "2026-12-18", close: 7010 }, { date: "2026-12-21", close: 7020 }];
  // SPY goes ex-dividend on Monday, December 21: about 1.80 a share comes off its price, not the index's.
  const spy = [{ date: "2026-12-17", close: 698.0 }, { date: "2026-12-18", close: 699.0 }, { date: "2026-12-21", close: 698.2 }];
  const areas = [{ low: 697, high: 698, dayList: ["2026-12-17"] }, { low: 698, high: 699, dayList: ["2026-12-18", "2026-12-21"] }, { low: 700, high: 701, dayList: ["2026-12-22"] }];
  const c = convertAreasByDay(areas, spx, spy);
  assert.equal(c.areas.length, 2);
  assert.equal(c.dropped, 1, "a day with no ratio: the area is left out and counted, not converted at another day's ratio");
  const r17 = 7000 / 698, r18 = 7010 / 699, r21 = 7020 / 698.2;
  assert.ok(Math.abs(c.areas[0].low - +(697 * r17).toFixed(2)) < 1e-9);
  assert.ok(Math.abs(c.areas[1].low - +(698 * Math.min(r18, r21)).toFixed(2)) < 1e-9 && Math.abs(c.areas[1].high - +(699 * Math.max(r18, r21)).toFixed(2)) < 1e-9, "across the ex-dividend day the band covers both days' conversions");
  assert.match(c.line, /at each day's SPX\/SPY close ratio \(regular-session closes from Schwab's daily bars; ratios /);
  assert.match(c.line, /1 area was left out/);
  for (const a of c.areas) assert.ok(Math.abs(a.ratioLow - 10) > 0.01, "the ratio is read, not a fixed 10");
  // A session with no daily close yet: the two 5-minute bars that end at the same time in the regular session.
  const t = ET("2026-12-22", 14 * 60 + 30), late = ET("2026-12-22", 17 * 60);
  const live = convertAreasByDay(areas, spx, spy, { spx: [{ t, c: 7030 }, { t: late, c: 7031 }], spy: [{ t, c: 700 }, { t: late, c: 690 }] });
  assert.equal(live.dropped, 0);
  assert.ok(Math.abs(live.areas[2].low - +(700 * 7030 / 700).toFixed(2)) < 1e-9, "after-hours SPY bars are not used");
  assert.match(live.line, /Tuesday, December 22, 2026 has no daily close yet, so its ratio is the two 5-minute bars ending 2:35 PM ET/);
});

test("MUST 3: the middle range's odds come from the view's own grid and never exceed the base odds of the range holding it", () => {
  // A skewed made-up distribution: logistic CDF.
  const cdf = (k: number) => 1 / (1 + Math.exp(-(k - 7290) / 30));
  const spot = 7300, bull = 7400, bear = 7200;
  const grid = cdfGrid(cdf, spot, 60, [bull, bear]);
  assert.ok(grid.some((g) => g.k === bull) && grid.some((g) => g.k === bear), "the targets are exact points");
  for (let i = 1; i < grid.length; i++) assert.ok(grid[i].p >= grid[i - 1].p && grid[i].k > grid[i - 1].k);
  const pBull = 1 - cdf(bull), pBear = cdf(bear), base = 1 - pBull - pBear;
  const baseRounded = Math.round(base * 100) - 1; // largest-remainder rounding can put the base one under
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let n = 0; n < 2000; n++) {
    const lo = bear + rnd() * (spot - bear), hi = spot + rnd() * (bull - spot);
    const r = middleRangeOdds(grid, { lo, hi }, baseRounded, { bull, bear });
    assert.equal(r.excess, null, "never above the unrounded base from the same grid");
    assert.ok(r.raw! <= r.rawBase! + 1e-12 && Math.abs(r.rawBase! - base) < 1e-5);
    const pct = r.pct!;
    assert.ok(pct != null && pct <= baseRounded, `box ${lo.toFixed(1)}-${hi.toFixed(1)}: ${pct} > ${baseRounded}`);
    assert.ok((cdfBetween(grid, lo, hi) as number) <= cdfBetween(grid, bear, bull)! + 1e-12);
  }
  assert.equal(middleRangeOdds(null, { lo: 7250, hi: 7350 }, 40).pct, null, "no accepted distribution: not read");
  // A faulty grid (falling CDF) that puts more inside the box than inside the move is flagged, not capped quietly.
  const bad = [{ k: 7200, p: 0.3 }, { k: 7250, p: 0.1 }, { k: 7350, p: 0.9 }, { k: 7400, p: 0.7 }];
  const flagged = middleRangeOdds(bad, { lo: 7250, hi: 7350 }, 40, { bull: 7400, bear: 7200 });
  assert.ok(flagged.excess != null && Math.abs(flagged.excess - 0.4) < 1e-9);
  assert.equal(flagged.pct, 80, "shown as read, with the fault flagged");
  // Display slack only: raw within the base, rounding one point over the base shown, prints the base's figure.
  const flat = [{ k: 7200, p: 0.2 }, { k: 7250, p: 0.2 }, { k: 7350, p: 0.6051 }, { k: 7400, p: 0.6051 }];
  assert.deepEqual([middleRangeOdds(flat, { lo: 7250, hi: 7350 }, 40, { bull: 7400, bear: 7200 }).pct, middleRangeOdds(flat, { lo: 7250, hi: 7350 }, 40, { bull: 7400, bear: 7200 }).excess], [40, null]);
  assert.equal(middleRangeOdds(flat, { lo: 7250, hi: 7350 }, 40, { bull: 7400, bear: 7200 }).overShown, null);
  // Re-review: the raw check passes (the box reads 41%, the same as the base read from the grid) but the base shown
  // beside it is 37%: 4 points over the figure printed is flagged too, and 2 points is the threshold.
  const over = middleRangeOdds(flat, { lo: 7250, hi: 7350 }, 37, { bull: 7400, bear: 7200 });
  assert.deepEqual([over.excess, over.pct, over.overShown], [null, 41, 4]);
  assert.equal(middleRangeOdds(flat, { lo: 7250, hi: 7350 }, 39, { bull: 7400, bear: 7200 }).overShown, 2);
  // Wiring: the chart's grid is the view's own odds grid, published by /api/models; the fractal route reads none.
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /viewOdds\(a\)\.source === "risk-neutral-implied" \? a\.impliedCdfGrid\?\.points \?\? null : null/);
  const models = readFileSync(new URL("../../server/models.ts", import.meta.url), "utf8");
  assert.match(models, /impliedCdfGrid: scenarioProb && scenarioTargets && horizonEM != null && extras\.impliedCdf/);
  assert.match(models, /\[scenarioTargets\.bull, scenarioTargets\.bear\]/);
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /middleRangeOdds\(fractal\?\.cdf, box3, odds\?\.base, bullEnd != null && bearEnd != null \? \{ bull: bullEnd, bear: bearEnd \} : null\)/);
  assert.match(chart, /console\.warn\(`\[models\] middle-range odds/);
  assert.match(chart, /data-odds-excess=/);
  assert.match(chart, /const oddsFlag = boxRead\.excess != null \|\| boxRead\.overShown != null;/);
  assert.match(chart, /" · close odds not read"/);
});

test("routes and the middle range use every drawn level (the same on every screen); areas are turned at the near edge", () => {
  const lv = [{ kind: "callWall", price: 7320 }, { kind: "area:0", price: 7365, band: { low: 7350, high: 7380 } }, { kind: "area:1", price: 7250, band: { low: 7240, high: 7260 } }, { kind: "area:2", price: 7300, band: { low: 7290, high: 7310 } }];
  const rl = routeLevels(lv, 7302);
  assert.deepEqual(rl.filter((l) => l.kind === "area:0").map((l) => [l.price, l.edge]), [[7350, "low"]]);
  assert.deepEqual(rl.filter((l) => l.kind === "area:1").map((l) => [l.price, l.edge]), [[7260, "high"]]);
  assert.deepEqual(rl.filter((l) => l.kind === "area:2").map((l) => l.price), [7290, 7310], "price inside a band: both edges");
  const [bull] = pivotRoutes(7302, rl, { bull: 7420, base: 7302, bear: 7180 });
  assert.ok(!bull.stops.some((s) => s.price === 7365), "never the middle of an area");
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /pivotRoutes\(spot, routeSet, e3\)/);
  assert.match(chart, /chopBox\(spot, routeSet, e3\)/);
  assert.doesNotMatch(chart, /pivotRoutes\(spot, shown|chopBox\(spot, shown/, "not the levels the gutter has room to name");
  // The gutter names the route levels first where it has room.
  const named = pickTiered([{ kind: "callWall", price: 7600 }, { kind: "a", price: 7305 }, { kind: "b", price: 7340 }, { kind: "c", price: 7301 }], 7302, 2, ["callWall"], new Set(["b"]));
  assert.deepEqual(named.shown.map((l) => l.kind), ["callWall", "b"]);
});

test("arrowheads of two routes turning at the same spot are kept apart; route ends do not move", () => {
  const bull = [{ x: 0, y: 100 }, { x: 40, y: 80 }, { x: 80, y: 60 }, { x: 120, y: 40 }];
  const base = [{ x: 0, y: 100 }, { x: 40, y: 80 }, { x: 80, y: 120 }, { x: 120, y: 100 }];
  const [b1, b2] = separateTurns([bull, base], 16, 16, 104);
  assert.deepEqual(b1, bull);
  assert.equal(b2[1].y, 80, "it stays on its level");
  assert.ok(Math.hypot(b2[1].x - b1[1].x, b2[1].y - b1[1].y) >= 16);
  assert.deepEqual(b2[3], base[3]);
  for (const p of [...b1.slice(1), ...b2.slice(1)]) for (const q of [...b1.slice(1), ...b2.slice(1)]) if (p !== q) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 16 || (p.x === q.x && p.y === q.y));
});

// Dec 28, 2026 sample, 3-month view at 320 px (CI run 52200033137 on main): the first level above (7,477) and the first
// below (7,421) are both close to the price (7,456). Pixels right of NOW and down the plot as that picture draws them.
const headsOf = (routes: Array<Array<{ x: number; y: number }>>) => routes.flatMap((r) => r.slice(1));
const closestHeads = (routes: Array<Array<{ x: number; y: number }>>) => { const h = headsOf(routes); let m = Infinity; for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) m = Math.min(m, Math.hypot(h[i].x - h[j].x, h[i].y - h[j].y)); return m; };
const drawn = (stops: number[][], width: number, y: (p: number) => number) => stops.map((r) => r.map((p, i) => ({ x: (width * i) / (r.length - 1), y: y(p) })));

test("arrowheads stay apart on Dec 28, 2026 at 320 px, where the first levels above and below are both by the price", () => {
  const stops = [[7456, 7477, 7622, 7822, 7865], [7456, 7477, 7421, 7456], [7456, 7421, 7279, 7120, 7047]];
  const raw = drawn(stops, 104, (p) => 591 - (p - 6000) * 0.1864);
  const out = separateTurns(raw, 16, 16, 104 - 16);
  assert.ok(closestHeads(out) >= 12, `closest two heads ${closestHeads(out).toFixed(1)} px apart`);
  out.forEach((r, k) => {
    assert.deepEqual(r.map((p) => p.y), raw[k].map((p) => p.y), "every turn stays on its level");
    assert.deepEqual([r[0], r[r.length - 1]], [raw[k][0], raw[k][raw[k].length - 1]], "the start and the end do not move");
    assert.ok(r.every((p, i) => i === 0 || p.x > r[i - 1].x), "each route still runs left to right");
  });
});

test("arrowheads stay apart for any levels on a small phone, not only that date's", () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spot = 7456, move = 409, ends = { bull: spot + move, base: spot, bear: spot - move };
  let worst = Infinity;
  for (let t = 0; t < 10_000; t++) {
    const width = 85 + rnd() * 60, half = 75 + rnd() * 75;
    const levels = Array.from({ length: 12 }, (_, i) => ({ price: spot + (rnd() * 2 - 1) * move, kind: `k${i}` }));
    const raw = drawn(pivotRoutes(spot, levels, ends).map((r) => r.stops.map((s) => s.price)), width, (p) => half - ((p - spot) / (move * 1.1)) * half);
    worst = Math.min(worst, closestHeads(separateTurns(raw, 16, 16, width - 16)));
  }
  assert.ok(worst >= 12, `closest two heads ${worst.toFixed(1)} px apart`);
});

test("arrowheads stay apart on every trading day of a year of the sample, in all four views, on a small phone", async () => {
  // Each day's sample price and its own pivots and recent highs and lows, with an option level close by on each side and
  // one further out (the sample's option chain is not read here: those four are placed by share of the move).
  const { demoQuote, demoPriceHistory } = await import("../../server/demoMarket");
  const { etDate, isTradingDay } = await import("../../shared/exchangeCalendar");
  const DAYS = { daily: 1, weekly: 5, monthly: 21, quarterly: 58 } as const;
  let charts = 0, worst = Infinity, at = "";
  for (let ms = Date.parse("2026-12-28T12:00:00Z"); ms <= Date.parse("2027-12-31T12:00:00Z"); ms += 86_400_000) {
    const day = new Date(ms).toISOString().slice(0, 10);
    if (!isTradingDay(day)) continue;
    const now = etWallToEpochMs(day, 13 * 60), q = demoQuote("$SPX", now), spot = q.quote?.lastPrice ?? q.lastPrice;
    assert.ok(spot > 0, `no sample price on ${day}`);
    const daily = demoPriceHistory({ symbol: "$SPX", periodType: "year", period: 1, frequencyType: "daily", frequency: 1 }, now).candles.map((c: any) => ({ date: etDate(c.datetime), high: c.high, low: c.low, close: c.close }));
    for (const view of ["daily", "weekly", "monthly", "quarterly"] as const) {
      const move = spot * 0.17 * Math.sqrt(DAYS[view] / 252);
      const near = [0.06, -0.08, 0.4, -0.5].map((f) => ({ kind: `option${f}`, price: Math.round((spot + f * move) / 5) * 5 }));
      const routes = pivotRoutes(spot, routeLevels([...fractalLevels(view, { daily, nowMs: now }).levels, ...near], spot), { bull: spot + move, base: spot, bear: spot - move });
      const raw = drawn(routes.map((r) => r.stops.map((s) => s.price)), 104, (p) => 320 - ((p - spot) / move) * 76);
      const d = closestHeads(separateTurns(raw, 16, 16, 88));
      charts++;
      if (d < worst) { worst = d; at = `${day} ${view}`; }
    }
  }
  assert.ok(charts > 1000, `${charts} charts`);
  assert.ok(worst >= 12, `closest two heads ${worst.toFixed(1)} px apart (${at})`);
});

test("envelopes are engine-ready: uneven edges, end at their own date, coverage stated, secondary sets not fitted", () => {
  // An engine-like range: 10th to 90th percentile at a date, anchored on the settled close, uneven.
  const r = { seg: "week" as const, endIso: "2026-12-11", anchor: 7300, lo: 7180, hi: 7360, sizeFrom: "physics engine" };
  const mid = envelopeAt(r, ET("2026-12-08", 16 * 60), NOW);
  assert.ok(Math.abs((7300 - mid.lo) - 120 * 0.5) < 1e-9 && Math.abs((mid.hi - 7300) - 60 * 0.5) < 1e-9, "lo and hi open separately");
  const pts = envelopePoints(r, futureSegments("weekly", NOW, ENDS).flatMap((s) => s.steps.map((x) => x.endMs)), NOW);
  assert.deepEqual(pts[0], { ms: NOW, lo: 7300, hi: 7300 });
  assert.deepEqual(pts[pts.length - 1], { ms: sessionEndMs("2026-12-11"), lo: 7180, hi: 7360 });
  const engine: EnvelopeSet = { id: "engine", source: "Physics engine", label: "10th to 90th percentile", coverage: 0.8, secondary: true, inTesting: true, ranges: [{ ...r, lo: 5000, hi: 9000 }] };
  const opts = optionEnvelopes({ weekly: { horizon: "weekly", spot: 7300, targetIso: "2026-12-11", audit: { scenarioTargets: { horizonEM: 60 } } } }, NOW);
  assert.deepEqual(envelopeDomain([opts, engine]).sort(), [7240, 7300, 7360].sort(), "the secondary set is clipped, not fitted");
  assert.match(coverageWords(engine.coverage), /about 80% of outcomes/);
  // The end bar is placed by time: a range ending mid-band lands inside the band.
  const ax = stepXs(futureSegments("monthly", NOW, ENDS), 100, 400);
  const xe = xOfTime(ax.steps, sessionEndMs("2026-12-10"))!;
  const wk = ax.bands.find((b) => b.key === "week")!;
  assert.ok(xe > wk.x0 && xe < wk.x1);
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /xOfTime\(axis\.steps, sessionEndMs\(r\.endIso\)\)/);
  assert.match(chart, /clipPath=\{set\.secondary \? `url\(#plot-/);
});

test("phones draw the zoomed envelope and the one inside it; the rest are listed", () => {
  assert.deepEqual(phoneEnvelopeSegs("daily"), ["day"]);
  assert.deepEqual(phoneEnvelopeSegs("weekly"), ["day", "week"]);
  assert.deepEqual(phoneEnvelopeSegs("quarterly"), ["month", "quarter"]);
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /listed here, not drawn at this width/);
  assert.match(chart, /PAST_SHARE_PHONE = 0\.24/, "a phone keeps at least 60% of the plot for the projected side");
});

test("performance: each date's session is worked out once; the chart keeps its outlines and routes between ticks", () => {
  const segs = futureSegments("quarterly", ET("2026-12-08", 11 * 60), ENDS);
  const terms: Array<{ expiry: string; oneSigma: number }> = tradingDaysBetween("2026-12-08", "2027-03-19").map((expiry) => ({ expiry, oneSigma: 40 }));
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) periodRanges(segs, terms, 7000, ET("2026-12-08", 11 * 60));
  const each = (performance.now() - t0) / 5;
  assert.ok(each < 40, `periodRanges ${each.toFixed(1)} ms (about 69 ms before the cache on the reviewer's machine)`);
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /const envOutline: Map<string, Array<\{ ms: number; lo: number; hi: number \}>> = useMemo\(/);
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /const levels = useMemo\(\(\) => \[\.\.\.horizon\.levels, \.\.\.extra\.levels\]/);
  assert.match(panel, /refetchInterval: livePoll\(60_000\)/);
});

test("years line: thinning keeps each stretch's low and high, so a crash low stays on the line", () => {
  const bars: Array<{ date: string; close: number }> = [];
  for (let i = 0; i < 5000; i++) bars.push({ date: `d${String(i).padStart(5, "0")}`, close: 3000 + i * 0.1 });
  bars[3001] = { date: "2020-03-23", close: 2237 };
  const thin = thinCloses(bars, 300);
  assert.ok(thin.length < 700);
  assert.ok(thin.some((b) => b.date === "2020-03-23"));
  assert.equal(thin[0], bars[0]); assert.equal(thin[thin.length - 1], bars[bars.length - 1]);
  for (let i = 1; i < thin.length; i++) assert.ok(bars.indexOf(thin[i]) > bars.indexOf(thin[i - 1]), "date order kept");
});

test("words: full dates in the record line, no repeated 'Schwab', half days stated on the chart", () => {
  const panel = readFileSync(new URL("../../client/src/components/models/LevelDerivationPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /dateWords\(r\.firstSession\)/);
  const years = readFileSync(new URL("../../client/src/components/models/ModelYearsChart.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(years, /\(Schwab: \{data\.requested\}\)/);
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /a half day \(1:00 PM close\) counts as one whole session/);
});

test("re-review: odds dated to their expiry; every turn named; the phone scan checks the view it tapped", () => {
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /const oddsDate = oddsSource === "risk-neutral-implied" && oddsExpiry && oddsExpiry !== viewEndIso \? oddsExpiry : null;/);
  assert.match(chart, /odds of a close inside \$\{oddsBy\}/);
  assert.match(chart, /implied\$\{oddsDate \? ` for \$\{shortDay\(oddsDate\)\}` : ""\}/);
  assert.match(chart, /`\$\{turnName\(stop\)\} \$\{chartPrice\(stop\.price\)\} · \$\{pctText\(lg\.pct\)\}`/, "wide: level, price and change at each turn");
  assert.match(chart, /if \(fractal && !phone\) \{\n\s+const named = new Set/, "phone: no label on the routes (owner, December 28, 2026: at most four on the chart)");
  assert.match(chart, /\{phone \? "each turn is named in this list" :/, "phone: every turn is named in the note instead");
  assert.match(chart, /Turns: \{turnWords\.join\("; "\)\}/, "every turn named in the legend, labels dropped for room included");
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /oddsExpiry=\{odds\.source === "risk-neutral-implied" \? a\.impliedCdfGrid\?\.expiry \?\? a\.impliedDistribution\?\.expiry \?\? null : null\}/);
  const scan = readFileSync(new URL("../ux/phone-layout-scan.mjs", import.meta.url), "utf8");
  assert.match(scan, /if \(!viewDrawn\) throw new Error\(`the chart did not switch to the \$\{view\} view/);
});

test("re-review 2: turn labels and the middle-range label never sit on an arrowhead or a route leg; the gutter wraps", () => {
  // Two routes from (0, 100): one up through (60, 60) to (120, 40), one down to (120, 150).
  const routes = [[{ x: 0, y: 100 }, { x: 60, y: 60 }, { x: 120, y: 40 }], [{ x: 0, y: 100 }, { x: 120, y: 150 }]];
  const obs = routeObstacles(routes);
  // A box about every route point after the first; none about the first (the price dot).
  for (const p of [routes[0][1], routes[0][2], routes[1][1]]) assert.ok(obs.some((o) => o.w === 14 && o.h === 14 && o.x === p.x - 7 && o.y === p.y - 7));
  assert.ok(!obs.some((o) => o.w === 14 && o.x === -7 && o.y === 93));
  // Dense check, independent of the samples: points every 1 px along each leg and over each arrowhead's triangle.
  const inside = (r: { x: number; y: number; w: number; h: number }, x: number, y: number, pad = 1) => x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad;
  // A leg is drawn 4.2 px wide, so it is checked half its stroke plus 1 px around its centre line (review of #344); the
  // arrowhead is a filled triangle, checked 1 px around. The phone scan measures the same way.
  const legPad = 4.2 / 2 + 1;
  const hits = (r: { x: number; y: number; w: number; h: number }) => routes.some((pts) => pts.slice(1).some((b, i) => {
    const a = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
    for (let d = 0; d <= L; d += 0.5) if (inside(r, a.x + ux * d, a.y + uy * d, legPad)) return true;
    for (let back = -2.4; back <= 9.6; back += 1) for (let side = -6 * (back + 2.4) / 12; side <= 6 * (back + 2.4) / 12; side += 1) if (inside(r, b.x - ux * back - uy * side, b.y - uy * back + ux * side)) return true;
    return false;
  }));
  // Every spot on a 2 px grid: placed against the obstacles, never a hit; and the old spot (8 px over the turn) was one.
  const items = [];
  for (let y = 0; y < 170; y += 2) for (let x = -20; x < 130; x += 2) items.push({ id: `${x},${y}`, w: 30, h: 17, spots: [{ x, y }] });
  let placedN = 0;
  for (const it of items) {
    const [r] = placeLabels([it], obs, { x: -40, y: -20, w: 200, h: 200 });
    if ("dropped" in r) continue;
    placedN++;
    assert.ok(!hits({ x: r.x, y: r.y, w: 30, h: 17 }), `label at ${r.x},${r.y} covers a route`);
  }
  assert.ok(placedN > 100, "plenty of clear spots are still used");
  assert.ok(hits({ x: 15, y: 72, w: 30, h: 17 }), "the dense check finds a label laid over a leg's middle");
  assert.ok("dropped" in placeLabels([{ id: "m", w: 30, h: 17, spots: [{ x: 15, y: 72 }] }], obs, { x: -40, y: -20, w: 200, h: 200 })[0]);
  // A label with no clear spot is left out (named in the "Turns:" list), never drawn on the route.
  const [none] = placeLabels([{ id: "t", w: 30, h: 17, spots: [{ x: 45, y: 52 }] }], obs, { x: -40, y: -20, w: 200, h: 200 });
  assert.ok("dropped" in none);
  // Wiring: the turn labels and the middle-range label get the route obstacles; the no-op bound is gone.
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /placeLabels\(turnItems, routeBlocks, \{ x: xNow, y: plotT, w: plotR - xNow, h: plotH \}\)/);
  assert.match(chart, /const obstacles = \[\.\.\.routeBlocks, /);
  assert.doesNotMatch(chart, /phone \? plotR : plotR/);
  // The gutter: the change and the odds are their own lines, each wrapped at every width.
  assert.match(chart, /const aim2 = fractal \? \[\.\.\.\(move1 \? fitAlways\(move1, 600\) : \[\]\), \.\.\.\(odd \? fitAlways\(odd, 600\) : \[\]\)\]/);
  assert.doesNotMatch(chart, /\]\.filter\(Boolean\)\.join\(" · "\) : null;/, "no one-line change-and-odds join");
  // One name for areas: the turn at an area's edge uses the area's own tag.
  assert.match(chart, /`\$\{modelLevelTag\(st\.kind, levelSource\)\} \$\{st\.edge === "low" \? "LOW" : "HIGH"\} EDGE`/);
  assert.equal(`${modelLevelTag("area:0")} LOW EDGE`, "UNUSUAL-VOLUME AREA LOW EDGE");
  // The scan measures the gutter against the chart block and counts labels on routes, at every width it scans.
  const scan = readFileSync(new URL("../ux/phone-layout-scan.mjs", import.meta.url), "utf8");
  assert.match(scan, /g\.gutterOut === 0/);
  assert.match(scan, /g\.routeHits === 0/);
  assert.match(scan, /view: root\.dataset\.view/);
  assert.match(chart, /data-testid="batcave-chart-route-leg"[^>]*strokeWidth=\{4\.2\}/, "the stroke the pad is sized for");
  assert.match(scan, /pad: sw \/ 2 \+ 1 \}/, "the scan pads each leg by half its stroke plus 1 px");
  assert.match(scan, /hit = inR\(b, g\.x1 \+ ux \* d, g\.y1 \+ uy \* d, g\.pad\)/);
});

test("review of #344, should-fixes: named turns placed first, the middle range's bounds in the note, no claim every turn is labelled", () => {
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  // (c) The labels that name a turn are placed before a leg's change or a route's total, so they get the spots nearest
  // their turn. placeLabels takes items in order, first come first served:
  const obs = [{ x: 48, y: 48, w: 4, h: 4 }];
  const near = { x: 60, y: 40 }, far = { x: 60, y: 120 };
  const total = { id: "bear:2", w: 30, h: 17, spots: [near, far] }, named = { id: "bull:0", w: 30, h: 17, spots: [near, far] };
  const asIs = placeLabels([total, named], obs, { x: 0, y: 0, w: 200, h: 200 });
  assert.deepEqual(asIs.map((l) => ("dropped" in l ? null : l.y)), [40, 120], "in route order the total takes the named turn's spot");
  const sorted = [{ ...total, namesTurn: false }, { ...named, namesTurn: true }].sort((a, b) => Number(b.namesTurn) - Number(a.namesTurn));
  assert.deepEqual(placeLabels(sorted, obs, { x: 0, y: 0, w: 200, h: 200 }).map((l) => [l.id, "dropped" in l ? null : l.y]), [["bull:0", 40], ["bear:2", 120]]);
  assert.match(chart, /turnItems\.sort\(\(a, b\) => Number\(b\.namesTurn\) - Number\(a\.namesTurn\)\);\n\s+\}\n[\s\S]*placeLabels\(turnItems, routeBlocks,/, "sorted before they are placed");
  assert.match(chart, /text = first \? `\$\{turnName\(stop\)\} \$\{chartPrice\(stop\.price\)\} · \$\{pctText\(lg\.pct\)\}` : pctText\(lg\.pct\); namesTurn = first;/);
  // (a) The box's own label seldom finds room on the chart, so the note under it carries the bounds and the odds, with
  // the odds' date (their expiry when it differs from the chart's end), written in full.
  assert.match(chart, / Middle range \$\{chartPrice\(box3!\.lo\)\} to \$\{chartPrice\(box3!\.hi\)\} · \$\{box3!\.widthPct\.toFixed\(1\)\}% wide · \$\{boxOdds != null \? `\$\{boxOdds\}% implied for a close inside it\$\{oddsByFull \? ` \$\{oddsByFull\}` : \"\"\}/);
  assert.match(chart, /const oddsByFull = oddsDate \? `on \$\{fullDay\(oddsDate\)\}` : viewEndIso \? `by \$\{fullDay\(viewEndIso\)\}` : "";/);
  // (b) With labels left out for room, the note does not say every turn is labelled.
  assert.match(chart, /\{droppedTurns \? "turns are labelled where they fit, each" : "each turn is labelled"\} with its level/);
  // Plain words: none of the words the site does not use, in the note's new text.
  const note = chart.slice(chart.indexOf('data-testid="batcave-chart-route-note"'), chart.indexOf("</p>", chart.indexOf('data-testid="batcave-chart-route-note"')));
  for (const w of [/\bbuy\b/i, /\bsell\b/i, /\btake\b/i, /\bwill\b/i]) assert.doesNotMatch(note, w);
});

test("a horizon with no band of its own is said as merged when its end is the same day, as ended when it is earlier", () => {
  // Saturday 2026-12-12, noon ET: the month (monthly expiry Fri 12/18) ends with the week.
  const sat = Date.parse("2026-12-12T17:00:00Z");
  const ends = { day: "2026-12-14", week: "2026-12-18", month: "2026-12-18", quarter: "2027-03-19" };
  const segs = futureSegments("monthly", sat, ends);
  const m = mergedHorizons("monthly", segs, ends, sat);
  assert.deepEqual(m.merged, ["month"]);
  assert.match(m.notes[0], /^No separate band for the month's range: it ends Friday, December 18, 2026, the same day as the week's band, so the two are drawn as one\.$/);
  // Friday 2026-12-18, 5 PM ET: the week's end is that Friday, the day band is Monday's session. Ended, not merged.
  const fri = Date.parse("2026-12-18T22:00:00Z");
  const ends2 = { day: "2026-12-21", week: "2026-12-18", month: "2027-01-15", quarter: "2027-03-19" };
  const m2 = mergedHorizons("weekly", futureSegments("weekly", fri, ends2), ends2, fri);
  assert.deepEqual(m2.merged, ["week"]);
  assert.match(m2.notes[0], /^The week's range ended Friday, December 18, 2026; the chart shows the next session's band, Monday, December 21, 2026\.$/);
  assert.doesNotMatch(m2.notes.join(" "), /drawn as one|today's band/);
  // A horizon with no end read is not listed as merged.
  assert.deepEqual(mergedHorizons("monthly", futureSegments("monthly", sat, { ...ends, month: null }), { ...ends, month: null }, sat).merged, []);
});
