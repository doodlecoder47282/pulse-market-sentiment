// Models path chart on a phone, and the 3-month view's two dates (owner's iPhone, 2026-12-07).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PHONE_PLOT_SHARE, chartGutterPx, groupLevelsAtSamePrice, wrapWords } from "../../shared/modelChartLayout";
import { chartPrice, daysBetweenIso, expiryGapNote, expiryGapShort, oddsPlainNote } from "../../shared/modelChartWords";
import { buildHorizonDates } from "../../server/horizonDates";
import { horizonTargetIso, pickExpiryKey } from "../../server/impliedScenario";
import { etDate, etWallToEpochMs, isTradingDay } from "../../shared/exchangeCalendar";
import { MODEL_LEVEL_WORDS, modelLevelTag } from "../../shared/modelLevelWords";
import { fractalLevels } from "../../shared/fractalLevels";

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

// Width of each character in the chart's own font (DM Sans, weight 600), in ems, measured in Chromium.
const EM: Record<string, number> = { A: 0.696, B: 0.628, C: 0.732, D: 0.701, E: 0.578, F: 0.55, G: 0.772, H: 0.704, I: 0.261, J: 0.529, K: 0.633, L: 0.549, M: 0.873, N: 0.718, O: 0.781, P: 0.604, Q: 0.781, R: 0.62, S: 0.597, T: 0.587, U: 0.676, V: 0.695, W: 1.003, X: 0.65, Y: 0.618, Z: 0.567, "0": 0.698, "1": 0.348, "2": 0.577, "-": 0.565, "/": 0.417, " ": 0.244 };
const drawnPx = (s: string, slack = 1) => [...s].reduce((w, ch) => { assert.ok(ch in EM, `no width for "${ch}" in "${s}"`); return w + EM[ch] * 11; }, 0) * slack + s.length * 11 * 0.025;
/** A name's lines as ModelPathChart breaks them (42 px price scale, 12 px gap, 4% spare), and the room to the chart's edge. */
const gutterLines = (name: string, boxW: number) => {
  const room = chartGutterPx(boxW, true, 42) - 12;
  return { room, lines: wrapWords(name, Math.max(40, room - 2) - 4, (t) => drawnPx(t, 1.04)) };
};
const assertFits = (kind: string, boxW: number, at = "") => {
  for (const name of [modelLevelTag(kind), `${modelLevelTag(kind)} /`]) {
    const { room, lines } = gutterLines(name, boxW);
    assert.equal(lines.join("").replace(/ /g, ""), name.replace(/ /g, ""), "no letter lost");
    for (const l of lines) assert.ok(drawnPx(l) <= room, `"${l}" is ${drawnPx(l).toFixed(1)} px in ${room} px (${name}, chart ${boxW} px wide${at})`);
  }
};
// The chart's own width on a 320, 360 and 390 px phone.
const PHONE_CHARTS = [270, 310, 340];

test("a hyphenated word too wide for the gutter breaks after its hyphen", () => {
  assert.deepEqual(gutterLines("PRIOR-MONTH HIGH", 270).lines, ["PRIOR-", "MONTH", "HIGH"]);
  assert.deepEqual(gutterLines("PRIOR-MONTH HIGH", 340).lines, ["PRIOR-MONTH", "HIGH"], "whole where it fits");
  assert.deepEqual(gutterLines("UNUSUAL-VOLUME AREA", 340).lines, ["UNUSUAL-", "VOLUME AREA"]);
  assert.deepEqual(wrapWords("-5 +3", 1, (t) => t.length), ["-5", "+3"], "a minus sign is not a hyphen");
});

test("every level name fits the gutter at 320, 360 and 390 px", () => {
  const kinds = [...Object.keys(MODEL_LEVEL_WORDS), ...["day", "week", "month"].flatMap((p) => ["p", "r1", "s1", "r2", "s2"].map((k) => `pivot:${p}:${k}`)), ...["pdh", "pdl", "pwh", "pwl", "pmh", "pml", "h20", "l20"].map((k) => `recent:${k}`), "area:0"];
  for (const w of PHONE_CHARTS) for (const k of kinds) assertFits(k, w);
});

test("every pivot and recent high or low the four views draw over a year of the sample fits the gutter", async () => {
  const { demoPriceHistory } = await import("../../server/demoMarket");
  const seen = new Set<string>();
  let charts = 0;
  for (let ms = Date.parse("2026-12-28T12:00:00Z"); ms <= Date.parse("2027-12-31T12:00:00Z"); ms += 86_400_000) {
    const day = new Date(ms).toISOString().slice(0, 10);
    if (!isTradingDay(day)) continue;
    const now = etWallToEpochMs(day, 13 * 60);
    const daily = demoPriceHistory({ symbol: "$SPX", periodType: "year", period: 1, frequencyType: "daily", frequency: 1 }, now).candles.map((c: any) => ({ date: etDate(c.datetime), high: c.high, low: c.low, close: c.close }));
    for (const view of ["daily", "weekly", "monthly", "quarterly"] as const) {
      charts++;
      for (const l of fractalLevels(view, { daily, nowMs: now }).levels) { seen.add(l.kind); for (const w of PHONE_CHARTS) assertFits(l.kind, w, `, ${day}, ${view}`); }
    }
  }
  assert.ok(charts > 1000 && seen.has("recent:pmh"), `${charts} charts, ${seen.size} kinds of level`);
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
