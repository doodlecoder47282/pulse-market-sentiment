// Labels on charts do not print over each other, and a seasonality day reads as a date.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hourAxisLabels, labelLanes, labelNudges, levelLabelVertical, tradingDayToDateLabel } from "../../shared/chartLabels";
import { asOfStampText } from "../../client/src/lib/asOf";
import { isTradingDay } from "../../shared/exchangeCalendar";

test("labels closer than a label's width go into different lanes", () => {
  // The Heatseeker screenshot: DOWNSIDE and DN VOMMA a few strikes apart, then a clear gap.
  assert.deepEqual(labelLanes([6950, 6960, 7020], 60), [0, 1, 0]);
  assert.deepEqual(labelLanes([7100, 7095, 7090, 7300], 60), [2, 1, 0, 0], "three in a cluster take three lanes");
  assert.deepEqual(labelLanes([], 60), []);
  assert.deepEqual(labelLanes([7000, Number.NaN, 7200], 60), [0, 0, 0]);
});

test("a level at the bottom edge is labelled above its line", () => {
  assert.equal(levelLabelVertical(7057, 7057, 7366), "above", "DN VOMMA on the time axis in the Models screenshot");
  assert.equal(levelLabelVertical(7187, 7057, 7366), "below");
  assert.equal(levelLabelVertical(7100, 7100, 7100), "below");
});

test("a trading-day count becomes this year's date", () => {
  assert.equal(tradingDayToDateLabel(1, 2026, isTradingDay), "Fri, Jan 2");
  assert.equal(tradingDayToDateLabel(2, 2026, isTradingDay), "Mon, Jan 5");
  assert.match(String(tradingDayToDateLabel(200, 2026, isTradingDay)), /^(Mon|Tue|Wed|Thu|Fri), Oct \d+$/);
  assert.equal(tradingDayToDateLabel(400, 2026, isTradingDay), null);
  assert.equal(tradingDayToDateLabel(0, 2026, isTradingDay), null);
});

test("the four charts use them", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  assert.match(read("client/src/components/Heatseeker.tsx"), /offset: 4 \+ \(topLanes\.levels\[li\] \?\? 0\) \* 13/);
  assert.match(read("client/src/components/TradeDesk.tsx"), /position: prevNearLabel \? "insideTopRight" : "insideTopLeft"/);
  // The Models path chart was rebuilt 2026-12-07: its names sit in a gutter spaced by layoutLabels (tests/quant/model-chart-layout.test.ts).
  assert.match(read("client/src/components/models/ModelPathChart.tsx"), /layoutLabels\(labelIn, plotT - 4, plotB \+ 4, LABEL_GAP\)/);
  for (const f of ["client/src/components/SeasonalityPanel.tsx", "client/src/components/SeasonalityResearch.tsx"]) {
    assert.doesNotMatch(read(f), />Day \{label\}</, f);
    assert.match(read(f), /\{seasonDayLabel\(label\)\}/, f);
  }
});

test("labels beside lines a point apart are fanned out; a label on its own is not moved", () => {
  // Models tape chart, live 2026-11-25: PREV 7,237 and CW 7,238 printed over each other.
  assert.deepEqual(labelNudges([7237, 7238, 7158, null, 7187], 12), [0.5, -0.5, 0, 0, 0], "the higher one goes up, the lower one down");
  assert.deepEqual(labelNudges([7200, 7205, 7210], 12), [1, 0, -1]);
  assert.deepEqual(labelNudges([7000, 7100], 12), [0, 0]);
  assert.deepEqual(labelNudges([], 12), []);
});

test("the sweep's four fixes are in place", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  const models = read("client/src/components/ModelsPanel.tsx");
  assert.match(models, /dy=\{tapeNudge\.prevClose \* 11\}/);
  assert.match(models, /dy=\{tapeNudge\.cw \* 11\}/);
  // The path chart's time ticks sit clear of the axis line (was tickMargin 12 on the chart replaced 2026-12-07).
  assert.match(read("client/src/components/models/ModelPathChart.tsx"), /y=\{plotB \+ 18\}/);
  assert.doesNotMatch(read("client/src/components/models/PivotProjection.tsx"), /y=\{PAD_T \+ PLOT_H - 4\}/, "the caption no longer sits on the lowest level's label");
  assert.match(read("client/src/components/SectorWeb.tsx"), /fill="rgba\(10, 15, 25, 0\.96\)"/);
});

test("Wiener map time axis at 390 px: a gridline every hour, labels only where they fit, inside the plot", () => {
  // 390 px card: plot from 6 to 390 - 32 (padding) - 6 - 70 = 282 px wide, 9:30 AM to 4:00 PM (390 minutes).
  const plotLeft = 6, plotRight = 288, span = 390, x0 = 570;
  const pxPerHour = ((plotRight - plotLeft) * 60) / span;
  const W = 48; // "12:00 PM" at 10px monospace is about 48 px wide
  const hhmm = (m: number) => { const h = Math.floor(m / 60); return `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`; };
  const ticks = [] as Array<{ x: number; text: string; width: number }>;
  for (let m = 600; m <= x0 + span; m += 60) ticks.push({ x: plotLeft + (plotRight - plotLeft) * ((m - x0) / span), text: hhmm(m), width: hhmm(m).length * 6 });
  assert.equal(ticks.length, 7, "seven hourly gridlines, 10:00 AM to 4:00 PM");
  const labels = hourAxisLabels(ticks, pxPerHour, W, plotLeft, plotRight);
  assert.ok(labels.length >= 2 && labels.length < ticks.length, `labels thinned: ${labels.map((l) => l.text).join(", ")}`);
  for (let i = 0; i < labels.length; i++) {
    const w = labels[i].text.length * 6;
    assert.ok(labels[i].x - w / 2 >= plotLeft - 1e-9 && labels[i].x + w / 2 <= plotRight + 1e-9, `${labels[i].text} inside the plot`);
    if (i) assert.ok(labels[i].x - w / 2 >= labels[i - 1].x + (labels[i - 1].text.length * 6) / 2, `${labels[i].text} clear of ${labels[i - 1].text}`);
  }
  // A last gridline on the plot's right edge is clamped inside it rather than hanging off.
  const edge = hourAxisLabels([{ x: plotLeft + 1, text: "10:00 AM", width: 48 }, { x: plotRight, text: "4:00 PM", width: 42 }], 400, W, plotLeft, plotRight);
  assert.deepEqual(edge.map((l) => l.x), [plotLeft + 24, plotRight - 21]);
  // A wide screen keeps every hour labelled.
  assert.equal(hourAxisLabels(ticks.map((t) => ({ ...t, x: t.x * 4 })), pxPerHour * 4, W, plotLeft, plotRight * 4).length, 7);
});

test("the Wiener chain stamp keeps the read time on the card, with the day when it is not today (ET)", () => {
  const now = Date.parse("2026-12-08T08:42:00Z"); // 3:42 AM ET, December 8, 2026
  assert.equal(asOfStampText(now - 45_000, now), "3:41 AM ET · 45s");
  assert.equal(asOfStampText(now - 72 * 60_000, now), "2:30 AM ET · 1.2h");
  assert.equal(asOfStampText(Date.parse("2026-12-07T21:00:00Z"), now), "4:00 PM ET Dec 7 · 11.7h");
  assert.equal(asOfStampText(null, now), "read time unknown");
});
