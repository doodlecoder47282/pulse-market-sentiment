// Models path chart on a phone, and the 3-month view's two dates (owner's iPhone, 2026-12-07).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PHONE_PLOT_SHARE, chartGutterPx, groupLevelsAtSamePrice, wrapWords } from "../../shared/modelChartLayout";
import { chartPrice, daysBetweenIso, expiryGapNote, expiryGapShort, oddsPlainNote } from "../../shared/modelChartWords";
import { buildHorizonDates } from "../../server/horizonDates";
import { horizonTargetIso, pickExpiryKey } from "../../server/impliedScenario";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";

test("on a phone the plot keeps at least 55% of the chart's width; wide screens keep the 204 px gutter", () => {
  const axisW = 42;
  for (let w = 240; w < 560; w++) {
    const g = chartGutterPx(w, true, axisW);
    assert.ok((w - axisW - g) / w >= PHONE_PLOT_SHARE - 1e-9, `${w}px: plot ${(w - axisW - g)} of ${w}`);
    assert.ok(g <= 140 && g >= 0);
  }
  assert.equal(chartGutterPx(340, true, axisW), 110, "an iPhone card: 340 px wide, plot 188 px, names 110 px");
  assert.equal(chartGutterPx(556, true, axisW), 140, "never wider than the old 140 px");
  assert.equal(chartGutterPx(340, false, axisW), 204);
  assert.equal(chartGutterPx(1100, false, axisW), 204);
  // What the owner saw: 140 px of names on a 340 px card left the plot 158 px, 46%.
  assert.ok((340 - axisW - 140) / 340 < PHONE_PLOT_SHARE);
});

test("two levels that print the same price share one label; different prices stay apart", () => {
  const same = (a: number, b: number) => chartPrice(a) === chartPrice(b);
  const g = groupLevelsAtSamePrice([
    { kind: "callWall", price: 7400 }, { kind: "extremeVac", price: 7212 }, { kind: "negGammaEntry", price: 7212.2 }, { kind: "putWall", price: 7100 },
  ], same);
  assert.deepEqual(g.map((x) => x.levels.map((l) => l.kind).join("+")), ["callWall", "extremeVac+negGammaEntry", "putWall"]);
  assert.equal(g[1].price, 7212);
  assert.equal(groupLevelsAtSamePrice([{ kind: "a", price: 7212 }, { kind: "b", price: 7213 }], same).length, 2);
  // Under 1,000 the chart prints two decimals, so 723.10 and 723.14 are two labels and 723.101 and 723.104 one.
  assert.equal(groupLevelsAtSamePrice([{ kind: "a", price: 723.1 }, { kind: "b", price: 723.14 }], same).length, 2);
  assert.equal(groupLevelsAtSamePrice([{ kind: "a", price: 723.101 }, { kind: "b", price: 723.104 }], same).length, 1);
  assert.equal(groupLevelsAtSamePrice([{ kind: "a", price: NaN }]).length, 0);
});

test("a name too long for the gutter wraps by words; one that fits stays on one line", () => {
  const m = (s: string) => s.length * 7;
  assert.deepEqual(wrapWords("FAST-MOVE ZONE /", 97, m), ["FAST-MOVE", "ZONE /"]);
  assert.deepEqual(wrapWords("FASTER ABOVE", 97, m), ["FASTER ABOVE"]);
  assert.deepEqual(wrapWords("MAGNET PATH 7,762", 97, m), ["MAGNET PATH", "7,762"]);
  assert.deepEqual(wrapWords("CEILING", 20, m), ["CEILING"], "one long word keeps its line");
  assert.deepEqual(wrapWords("  ", 97, m), []);
  assert.deepEqual(wrapWords("TURNING POINT", 0, m), ["TURNING POINT"]);
});

test("the chart merges same-price levels, wraps names on a phone and sizes the gutter from the shared rule", () => {
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /const gutter = chartGutterPx\(box\.w, phone, axisW\);/);
  assert.ok(!/const gutter = phone \? 140 : 204;/.test(chart));
  assert.match(chart, /groupLevelsAtSamePrice\(picked\.shown, \(x, y\) => chartPrice\(x\) === chartPrice\(y\)\)/);
  assert.match(chart, /i < g\.levels\.length - 1 \? " \/" : ""/, "names at one price are joined with a slash");
  assert.match(chart, /phone \? wrapWords\(text, labelW - 4,/);
  assert.match(chart, /pick\.total > plotH \+ 8/, "labels that would not fit the gutter's height are dropped to the list");
});

test("3-month view on 2026-12-07: the chart ends March 19, the chain window ends two days short of it", () => {
  const now = etWallToEpochMs("2026-12-07", 11 * 60);
  const q = buildHorizonDates("quarterly", now);
  assert.equal(q.targetIso, "2027-03-19");
  assert.equal(q.targetDate, "FRI 3/19");
  assert.equal(horizonTargetIso("quarterly", new Date(now)), "2027-03-19", "the pricing aims at the same date");
  assert.equal(daysBetweenIso("2026-12-07", q.targetIso), 102);
  const dteMax = Number(/quarterly: (\d+),/.exec(readFileSync(new URL("../../server/models.ts", import.meta.url), "utf8"))?.[1]);
  assert.equal(dteMax, 100, "the 3-month chain window; if this changes, re-read expiryGapNote's comment");
  // With March 19 outside the window, the nearest listed expiry inside it is what gets priced.
  assert.equal(pickExpiryKey(["2027-01-15:39", "2027-02-19:74", "2027-02-26:81"], q.targetIso), "2027-02-26:81");
  assert.equal(pickExpiryKey(["2027-02-26:81", "2027-03-19:102"], q.targetIso), "2027-03-19:102", "inside the window it would be picked");
  for (const h of ["daily", "weekly", "monthly"] as const) assert.match(buildHorizonDates(h, now).targetIso, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(buildHorizonDates("weekly", now).targetIso, "2026-12-11");
  assert.equal(buildHorizonDates("monthly", now).targetIso, "2026-12-18");
});

test("when the move's expiry is not the chart's last date, the note and the legend say so; when it is, they add nothing", () => {
  assert.equal(expiryGapNote("2027-02-26", "2027-03-19"),
    "The chart runs to Friday, March 19, 2027. The move is priced to Friday, February 26, 2027, the listed expiry nearest that date in the option prices the desk reads: 21 days before the chart's last date. It is the move to that expiry, not to the end of the chart.");
  assert.equal(expiryGapShort("2027-02-26", "2027-03-19"), "It is priced to the Feb 26, 2027 expiry, 21 days before the chart's last date (Mar 19, 2027).");
  assert.equal(expiryGapShort("2026-12-10", "2026-12-11"), "It is priced to the Dec 10, 2026 expiry, 1 day before the chart's last date (Dec 11, 2026).");
  assert.match(expiryGapShort("2027-03-22", "2027-03-19") ?? "", /3 days after the chart's last date/);
  for (const [a, b] of [["2027-03-19", "2027-03-19"], [null, "2027-03-19"], ["2027-03-19", null], ["soon", "2027-03-19"]] as const) {
    assert.equal(expiryGapNote(a, b), null);
    assert.equal(expiryGapShort(a, b), null);
  }
  const move = { oneSigma: 635, source: "implied-atm" as const, horizon: "quarterly" as const, expiry: "2027-02-26" };
  const withGap = oddsPlainNote({ source: "risk-neutral-implied", move, viewEnd: "2027-03-19" }).lines;
  const i = withGap.findIndex((l) => /for the expiry on Friday, February 26, 2027\.$/.test(l));
  assert.ok(i >= 0);
  assert.match(withGap[i + 1], /^The chart runs to Friday, March 19, 2027\./);
  const noGap = oddsPlainNote({ source: "risk-neutral-implied", move: { ...move, expiry: "2027-03-19" }, viewEnd: "2027-03-19" }).lines;
  assert.ok(!noGap.some((l) => /The chart runs to/.test(l)));
  assert.deepEqual(oddsPlainNote({ source: "risk-neutral-implied", move }).lines, withGap.filter((l) => !/^The chart runs to/.test(l)), "without the view's date the note is as it was");
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /viewEnd: horizon\.targetIso \?\? null,/);
  assert.match(panel, /moveExpiry=\{a\.expectedMove\?\.expiry \?\? null\}/);
});
