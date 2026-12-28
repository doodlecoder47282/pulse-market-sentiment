// The Models path chart's geometry (shared/modelChartLayout.ts): even axis numbers, which levels are named,
// labels that never touch, how far past the priced move a level sits, and a time axis with no price in it.
// (Until 2026-12-07 this file also pinned the cut of a path at the edge of the move and which level a path
// ended on. The paths now end at the move itself: tests/quant/model-path-ends.test.ts.)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  axisTickLabel, layoutLabels, levelLabelCapacity, niceScale, pickChartLevels,
  pointsOutsideMove, showFlipRow, xTickIndexes,
} from "../../shared/modelChartLayout";

// The owner's screenshot, 2026-12-07 4:05 AM ET: S&P 500 about 7,297, priced move about 68 points.
const SPOT = 7297;
const LEVELS = [
  { kind: "dominantMag", price: 7486 }, { kind: "upsidePivot", price: 7434 }, { kind: "callWall", price: 7375 },
  { kind: "mopexMaxPain", price: 7366 }, { kind: "charmTarget", price: 7356 }, { kind: "zeroGamma", price: 7330 },
  { kind: "negGammaEntry", price: 7306 }, { kind: "putWall", price: 7290 }, { kind: "downsidePivot", price: 7250 },
  { kind: "strongMag", price: 7400 }, { kind: "extremeVac", price: 7275 }, { kind: "lowerVomma", price: 7200 },
];

test("axis numbers are even and round, and cover the data", () => {
  const s = niceScale(7141, 7495, 6);
  assert.equal(s.step, 100);
  assert.deepEqual(s.ticks, [7100, 7200, 7300, 7400, 7500]);
  const t = niceScale(7226, 7500, 8);
  assert.equal(t.step, 50);
  assert.ok(t.min <= 7226 && t.max >= 7500);
  for (let i = 1; i < t.ticks.length; i++) assert.equal(t.ticks[i] - t.ticks[i - 1], 50);
  assert.deepEqual(niceScale(0.9, 2.1, 6).ticks, [0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2]);
  const flat = niceScale(500, 500);
  assert.ok(flat.min < 500 && flat.max > 500 && flat.ticks.length >= 2);
  assert.deepEqual(niceScale(NaN, 1).ticks, [0, 1]);
});

test("a phone names five levels: turning point, floor and ceiling always, then the nearest", () => {
  const { shown, hidden } = pickChartLevels(LEVELS, SPOT, 5);
  assert.deepEqual(shown.map((l) => l.kind), ["callWall", "zeroGamma", "negGammaEntry", "putWall", "extremeVac"]);
  assert.equal(hidden.length, LEVELS.length - 5);
  assert.deepEqual(hidden.map((l) => l.price), [...hidden.map((l) => l.price)].sort((a, b) => b - a), "the rest come back highest first");
  // The key three are kept even when they are the farthest.
  const far = pickChartLevels([{ kind: "callWall", price: 9000 }, { kind: "a", price: 7298 }, { kind: "b", price: 7299 }, { kind: "putWall", price: 5000 }], SPOT, 2);
  assert.deepEqual(far.shown.map((l) => l.kind), ["callWall", "putWall"]);
  assert.deepEqual(pickChartLevels(LEVELS, SPOT, 0).shown, []);
  assert.equal(pickChartLevels(LEVELS, SPOT, 99).hidden.length, 0);
  assert.equal(levelLabelCapacity(416, 150, 28, 3, 12), 8);
  assert.equal(levelLabelCapacity(100, 150, 28, 3, 12), 0);
  assert.equal(levelLabelCapacity(2000, 0, 28, 3, 12), 12);
});

const noTouch = (out: ReturnType<typeof layoutLabels>, gap: number) => {
  const s = [...out].sort((a, b) => a.labelY - b.labelY);
  for (let i = 1; i < s.length; i++) assert.ok(s[i].labelY - s[i].h / 2 - (s[i - 1].labelY + s[i - 1].h / 2) >= gap - 1e-6, `${s[i - 1].id} and ${s[i].id} keep the gap`);
};

test("labels never touch: the three stacked names of the screenshot are spread, each with a leader", () => {
  // CEILING 7,375, MAX PAIN 7,366, TOP LEVEL ABOVE 7,356 sat 4 to 9 px apart on a 416 px plot.
  const y = (p: number) => 428 - ((p - 7200) / 300) * 416;
  const items = [7375, 7366, 7356, 7330, 7306, 7297, 7290].map((p) => ({ id: String(p), y: y(p), h: 28 }));
  const out = layoutLabels(items, 8, 432, 3);
  assert.equal(out.length, items.length);
  noTouch(out, 3);
  assert.deepEqual(out.map((o) => o.id), ["7375", "7366", "7356", "7330", "7306", "7297", "7290"], "top to bottom follows the lines, so leaders never cross");
  assert.ok(out.filter((o) => ["7375", "7366", "7356"].includes(o.id)).every((o) => o.moved), "the crowded three moved and get leaders");
  for (const o of out) assert.ok(o.labelY - o.h / 2 >= 8 - 1e-6 && o.labelY + o.h / 2 <= 432 + 1e-6, "inside the plot");
});

test("a label alone stays on its line; a crowded run is centred on its lines; the edges hold", () => {
  const alone = layoutLabels([{ id: "a", y: 100, h: 28 }, { id: "b", y: 300, h: 28 }], 0, 400, 3);
  assert.deepEqual(alone.map((o) => [o.labelY, o.moved]), [[100, false], [300, false]]);
  const pair = layoutLabels([{ id: "a", y: 200, h: 28 }, { id: "b", y: 200, h: 28 }], 0, 400, 3);
  assert.deepEqual(pair.map((o) => o.labelY), [184.5, 215.5], "spread evenly around the shared line");
  const atTop = layoutLabels([{ id: "a", y: 2, h: 28 }, { id: "b", y: 4, h: 28 }], 0, 400, 3);
  assert.deepEqual(atTop.map((o) => o.labelY), [14, 45]);
  const atBottom = layoutLabels([{ id: "a", y: 396, h: 28 }, { id: "b", y: 399, h: 40 }], 0, 400, 3);
  assert.deepEqual(atBottom.map((o) => o.labelY), [343, 380]);
  // A run pushed up from the bottom edge does not run over the label above it.
  const chain = layoutLabels([{ id: "a", y: 330, h: 28 }, { id: "b", y: 395, h: 28 }, { id: "c", y: 398, h: 28 }], 0, 400, 3);
  noTouch(chain, 3);
  assert.equal(chain[2].labelY, 386);
  assert.deepEqual(layoutLabels([], 0, 100, 3), []);
  assert.deepEqual(layoutLabels([{ id: "x", y: NaN, h: 28 }], 0, 100, 3), []);
  // Random sets: the gap always holds when the labels fit.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 200; k++) {
    const n = 1 + Math.floor(rnd() * 9);
    const set = Array.from({ length: n }, (_, i) => ({ id: `i${i}`, y: rnd() * 416, h: rnd() < 0.3 ? 40 : 28 }));
    const out = layoutLabels(set, 0, 416, 3);
    noTouch(out, 3);
    for (const o of out) assert.ok(o.labelY - o.h / 2 >= -1e-6 && o.labelY + o.h / 2 <= 416 + 1e-6);
  }
});

test("a level past the priced move says by how many points; one inside it says nothing", () => {
  assert.equal(pointsOutsideMove(7486, SPOT, 68), 121);
  assert.equal(pointsOutsideMove(7250, SPOT, 68), 0);
  assert.equal(pointsOutsideMove(7486, SPOT, null), null);
  assert.equal(pointsOutsideMove(7486, SPOT, 0), null, "a move of zero is not a move");
});

test("the nearest level is always among the named ones, even past the phone's five", () => {
  // A phone names five: the three key levels and the two nearest. Passing the nearest as a must-have never drops it.
  const far = pickChartLevels(LEVELS, SPOT, 5, ["zeroGamma", "putWall", "callWall", "lowerVomma"]);
  assert.ok(far.shown.some((l) => l.kind === "lowerVomma"));
  assert.equal(far.shown.length, 5);
  const near = pickChartLevels(LEVELS, SPOT, 5, ["zeroGamma", "putWall", "callWall", "putWall"]);
  assert.equal(near.shown.length, 5);
});

test("the time axis carries no price: CLOSE 7,486 reads CLOSE", () => {
  assert.equal(axisTickLabel("CLOSE 7,486"), "CLOSE");
  assert.equal(axisTickLabel("FRI 12/11 7,176"), "FRI 12/11");
  assert.equal(axisTickLabel("FRI 12/11"), "FRI 12/11");
  assert.equal(axisTickLabel("10:30 AM"), "10:30 AM");
  assert.equal(axisTickLabel("CLOSE 612.40"), "CLOSE");
  assert.equal(axisTickLabel("OPEN"), "OPEN");
  assert.equal(axisTickLabel(null), "");
  assert.deepEqual(xTickIndexes(5, 400, 60), [0, 1, 2, 3, 4]);
  assert.deepEqual(xTickIndexes(5, 150, 60), [0, 2, 4]);
  assert.deepEqual(xTickIndexes(5, 80, 60), [0, 4]);
  assert.deepEqual(xTickIndexes(1, 80, 60), [0]);
  assert.deepEqual(xTickIndexes(0, 80, 60), []);
});

test("the chart is drawn from these rules, and the tab still names levels from the one table", () => {
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  for (const fn of ["niceScale", "pickTiered", "layoutLabels", "pointsOutsideMove", "axisTickLabel", "xTickIndexes"]) assert.match(chart, new RegExp(`${fn}\\(`), fn);
  assert.match(chart, /<DefineLevel label=\{tag\}/, "a level's name on the chart is a tap target");
  assert.match(chart, /const PHONE_LEVELS = 4;/, "a phone's chart names at most four (owner, December 28, 2026); the rest are in the list");
  // 2026-12-07: no path is cut or drawn faint, and none is named after a level; the nearest level glows and is tagged.
  assert.doesNotMatch(chart, /splitPathAtBand|pathAim|baseOutsideEnds|MAGNET/);
  // The key levels and the nearest first, then the levels the routes turn at (review of PR #344), then the rest.
  assert.match(chart, /const keyFirst = nearest \? \[\.\.\.KEY_LEVEL_KINDS, nearest\] : KEY_LEVEL_KINDS;/, "the nearest level is always named");
  assert.match(chart, /const first = \[\.\.\.keyFirst, \.\.\.candidates\.filter\(\(l\) => keyPrices\.has\(chartPrice\(l\.price\)\)\)\.map\(\(l\) => l\.kind\)\];\s*const picked = pickTiered\(candidates, px, capacity, first, routeKinds\);/, "a level at the same price as a key level or the nearest is named with it");
  assert.match(chart, /data-testid="batcave-chart-nearest-tag">NEAREST</);
  assert.match(chart, /className="bc-near-glow"/);
  assert.match(chart, /dimLabelColor\(levelColor\(l\.kind\), CHART_BG\)/, "dimmed names are solid colours checked for contrast");
  const css = readFileSync(new URL("../../client/src/index.css", import.meta.url), "utf8");
  assert.match(css, /\.bc-near-glow \{[^}]*animation: bc-near-pulse 3\.2s ease-in-out infinite;/, "a slow pulse: 2.5 s or longer");
  assert.match(css, /@keyframes bc-near-pulse \{ 0%, 100% \{ opacity: [0-9.]+; \} 50% \{ opacity: [0-9.]+; \} \}/, "opacity only");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.bc-near-glow, \.bc-near-halo \{ animation: none; \}/);
  assert.doesNotMatch(chart, /fontSize=\{[0-9]\}|text-\[[0-9]px\]/, "no text under 10 px");
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /<ModelPathChart/);
  assert.match(panel, /How this is worked out/);
});

test("one time-decay flip is enough to print the flip row: the chart no longer draws it", () => {
  assert.equal(showFlipRow([7167], false), true);
  assert.equal(showFlipRow([7167, 7326], false), true);
  assert.equal(showFlipRow([], false), false);
  assert.equal(showFlipRow(undefined, false), false);
  assert.equal(showFlipRow([], true), true);
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /\{showFlipRow\(a\.charmZeros, !!a\.charmTightening\) && \(/);
  const strip = readFileSync(new URL("../../client/src/components/RegimeHeadline.tsx", import.meta.url), "utf8");
  assert.match(strip, /testId="as-of-note-wide"/, "the phone and wide read times have different test ids");
  assert.match(strip, /min-h-\[36px\] min-w-\[44px\]/);
});
