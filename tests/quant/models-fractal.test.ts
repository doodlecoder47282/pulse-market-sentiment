// The nested-horizon Models chart (owner, Monday, December 7, 2026, 9:12 PM ET: "make models tab more into a
// fractal of each price projection using defined areas and pivots"; 9:20 PM: "bounce them off pivots, make it
// readable"). shared/modelFractal.ts, shared/floorPivots.ts, shared/fractalLevels.ts, shared/priceRegimes.ts,
// shared/levelDerivation.ts and the wiring.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import {
  cdfBetween, chopBox, daySession, envelopeHalfAt, envelopeTag, futureSegments, optionEnvelopes, pastCandles, periodRanges, pickTicks,
  pivotRoutes, placeLabels, segmentsForView, sessionsBetween, stackTags, stepXs, flowTags, xOfTime, axisNote, MIDDLE_HALF_Z, ROUTE_MAX_STOPS,
} from "../../shared/modelFractal";
import { floorPivots, periodPivots, tradingDaysBetween } from "../../shared/floorPivots";
import { fractalLevels, fractalTag, recentLevels } from "../../shared/fractalLevels";
import { priceRegimes, boxLabel, legLabel, regimeCountsLine, SIDEWAYS_MIN_YEARS, TURN_MIN_DROP_PCT } from "../../shared/priceRegimes";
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
  assert.equal(envelopeTag(wk, "2026-12-07").full, "Week to Fri 12/11: 7,140 to 7,260");
  assert.equal(envelopeTag(set.ranges[0], "2026-12-07").full, "Next session Tue 12/8: 7,155 to 7,245");
  // The half-width opens with the square root of trading time and reaches the move at the end.
  assert.equal(envelopeHalfAt(wk, NOW, NOW), 0);
  assert.ok(Math.abs(envelopeHalfAt(wk, etWallToEpochMs("2026-12-11", 16 * 60), NOW) - 60) < 1e-9);
  assert.ok(Math.abs(envelopeHalfAt(wk, etWallToEpochMs("2026-12-08", 16 * 60), NOW) - 60 * Math.sqrt(1 / 4)) < 1e-9);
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
  assert.match(String(periodPivots("week", gap, "2026-12-07").reason), /missing 1 session \(2026-12-02\)/);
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
  const q = fractalLevels("quarterly", { daily: days, todayEt: "2026-12-07", areas: [{ low: 7180, high: 7195 }] });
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
  for (const id of ["ceiling-floor", "turning-point", "targets", "floor-pivots", "recent", "areas", "envelopes", "candles", "routes"]) assert.ok(ids.includes(id), id);
  const t = DERIVATIONS.find((d) => d.id === "targets")!;
  assert.match(t.rule, new RegExp(String(UPSIDE_TARGET_X.pastFlip).replace(".", "\\.")));
  assert.match(t.handSet ?? "", /hand-set/);
  assert.match(DERIVATIONS.find((d) => d.id === "ceiling-floor")!.inputs, new RegExp(`${MODEL_DTE_MAX.quarterly} on 3 months`));
  assert.match(DERIVATIONS.find((d) => d.id === "ceiling-floor")!.rule, new RegExp(`${WALL_BAND_PCT * 100}%`));
  assert.match(DERIVATIONS.find((d) => d.id === "areas")!.inputs, /converted by the SPX to SPY ratio read at the same time/);
  assert.match(DERIVATIONS.find((d) => d.id === "routes")!.rule, /not a forecast/);
  for (const d of DERIVATIONS) {
    for (const s of [d.inputs, d.rule]) assert.doesNotMatch(s, /\b(buy|sell|will)\b/i, d.id);
    assert.doesNotMatch(`${d.inputs} ${d.rule}`, /\b10:1\b|x ?10\b/, "no fixed 10 to 1 conversion");
  }
  // server/models.ts builds its levels from the same numbers.
  const models = readFileSync(new URL("../../server/models.ts", import.meta.url), "utf8");
  for (const name of ["WALL_BAND_PCT", "UPSIDE_TARGET_X.pastFlip", "DOWNSIDE_TARGET_X.noFlip", "STRETCH_X.t1", "SIGMA_DAYS[horizon]"]) assert.ok(models.includes(name), name);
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
  assert.match(srv, /ratio = spx \/ spy/, "SPY areas converted by the live ratio, never a fixed 10");
});

test("a level sitting on the price is neither a turn nor an edge of the middle range (CI, 2026-12-07: a 0.0% box)", () => {
  const lv = [{ kind: "dominantMag", price: 7331 }, { kind: "recent:pdh", price: 7330 }, { kind: "callWall", price: 7350 }, { kind: "putWall", price: 7318 }];
  const box = chopBox(7330, lv, { bull: 7351, bear: 7309 })!;
  assert.deepEqual([box.lo, box.hi], [7318, 7350]);
  const [bull] = pivotRoutes(7330, lv, { bull: 7351, base: 7330, bear: 7309 });
  assert.deepEqual(bull.stops.map((s) => s.price), [7330, 7350, 7351]);
});
