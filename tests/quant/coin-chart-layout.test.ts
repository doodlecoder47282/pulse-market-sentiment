// Where things go on the Majors coin chart (shared/coinChartLayout.ts): nothing touches, every name is a
// 24 px row, a phone names at most five levels, and the axis says it is steps.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  coinChartLayout, coinChartLevels, spreadRows, stepLabels, stepSpan, boxesTouch, axisMoney,
  ROW_H, CHART_H, PHONE_MAX_LEVELS, COMPACT_UNDER, CHAR_W, type Box, type CoinChartIn,
} from "../../shared/coinChartLayout";
import { usd, mapLevels, type Level } from "../../shared/coinProjection";
import { defineLevel } from "../../shared/levelGlossary";

// The card the owner looked at: BTC near $48,673, a 3.52% usual day.
const SPOT = 48673, ONE_DAY = 0.0352;
const horizons = (spot = SPOT, oneDay = ONE_DAY, whatIf: number | null = 0.0092) => [1, 7, 30, 90].map((days) => {
  const s = oneDay * Math.sqrt(days);
  return { days, q10: spot * Math.exp(-1.2816 * s), q90: spot * Math.exp(1.2816 * s), strong: whatIf == null ? null : spot * Math.exp(whatIf * Math.sqrt(days)), weak: whatIf == null ? null : spot * Math.exp(-whatIf * Math.sqrt(days)) };
});
const lvl = (key: string, side: "high" | "low", days: number, price: number): Level => ({ key, name: `${days}-day ${side}`, side, days, price, date: "2026-12-01", line: "" });
const LIVE_LEVELS = [lvl("high7", "high", 7, 61435), lvl("low7", "low", 7, 40811), lvl("high30", "high", 30, 76152), lvl("low30", "low", 30, 40811), lvl("high90", "high", 90, 87394), lvl("low90", "low", 90, 40811)];
const input = (width: number, over: Partial<CoinChartIn> = {}): CoinChartIn => ({ width, spot: SPOT, horizons: horizons(), levels: coinChartLevels(mapLevels(LIVE_LEVELS)), money: usd, ...over });

/** Every rule the drawing depends on, checked on one layout. */
function check(i: CoinChartIn, what: string) {
  const lay = coinChartLayout(i)!;
  assert.ok(lay, what);
  assert.equal(lay.H, CHART_H);
  assert.ok(lay.font >= 10, "no text under 10 px");
  // The gutter: one 24 px row per name, none overlapping, all inside the chart, none under the step labels.
  const ys = lay.gutterLabels.map((l) => l.y);
  for (let k = 1; k < ys.length; k++) assert.ok(ys[k] - ys[k - 1] >= ROW_H - 1e-9, `${what}: gutter rows ${k - 1} and ${k} are ${ys[k] - ys[k - 1]} px apart`);
  assert.ok(ys[0] - ROW_H / 2 >= 0 && ys[ys.length - 1] + ROW_H / 2 <= lay.plot.bottom + 1e-9, `${what}: gutter inside the chart`);
  assert.ok(lay.gutter.x + lay.gutter.width <= lay.W, `${what}: gutter inside the width`);
  assert.ok(lay.gutter.width >= 24 && ROW_H >= 24, "a name is a tap target of at least 24 by 24 px");
  // Dot prices: none touches another, a dot of the three main paths, or leaves the plot.
  const dots: Box[] = lay.paths.filter((p) => p.key === "high" || p.key === "mid" || p.key === "low").flatMap((p) => p.points.map((pt) => ({ left: pt.x - 4, right: pt.x + 4, top: pt.y - 4, bottom: pt.y + 4 })));
  lay.dotLabels.forEach((a, k) => {
    assert.ok(a.box.left >= lay.plot.left && a.box.right <= lay.plot.right + 1e-9 && a.box.top >= 0 && a.box.bottom <= lay.plot.bottom, `${what}: ${a.text} inside the plot`);
    assert.ok(a.box.right - a.box.left >= a.text.length * lay.font * CHAR_W - 1e-9, "the box is as wide as the text");
    for (const d of dots) assert.ok(!boxesTouch(a.box, d, 0), `${what}: ${a.text} sits on a dot`);
    lay.dotLabels.forEach((b, j) => { if (j > k) assert.ok(!boxesTouch(a.box, b.box, 0), `${what}: ${a.text} touches ${b.text}`); });
  });
  // Every dot price is either printed or counted as left out; the last step's price is in the gutter.
  assert.equal(lay.dotLabels.length + lay.dotLabelsLeftOut, 2 * (i.horizons.length - 1));
  // Step labels do not touch, and the axis says it is steps.
  const spans = lay.steps.map(stepSpan(lay.font));
  for (let k = 1; k < spans.length; k++) assert.ok(spans[k].left - spans[k - 1].right >= 3 - 1e-9, `${what}: step labels ${k - 1} and ${k}`);
  assert.match(lay.stepNote.text, /^(even steps, not a time scale|steps, not time): 1, 7, 30, 90 days$/);
  assert.ok(lay.stepNote.x + lay.stepNote.text.length * lay.font * 0.56 <= lay.W, `${what}: the step note fits the width`);
  // Every level is either drawn (line and name) or listed.
  assert.equal(lay.levelLines.length + lay.listed.length, i.levels.length);
  assert.deepEqual(lay.levelLines.map((l) => l.key).sort(), lay.gutterLabels.filter((l) => l.kind === "level").map((l) => l.key).sort());
  return lay;
}

test("the owner's card on a 390 px phone: three paths, five steps, names in the gutter, nothing touching", () => {
  // 390 px screen, less the page and card padding.
  const lay = check(input(326), "phone");
  assert.equal(lay.compact, true);
  assert.deepEqual(lay.paths.map((p) => p.key), ["high", "mid", "low", "ifHigh", "ifLow"]);
  for (const p of lay.paths) assert.equal(p.points.length, 5);
  // All three main paths leave from today's price; the middle never leaves it.
  const [high, mid, low] = lay.paths;
  assert.equal(high.points[0].y, mid.points[0].y); assert.equal(low.points[0].y, mid.points[0].y);
  assert.ok(mid.points.every((p) => p.y === mid.points[0].y && p.price === SPOT));
  for (let k = 1; k < 5; k++) assert.ok(high.points[k].y < high.points[k - 1].y && low.points[k].y > low.points[k - 1].y, "the range widens at every step");
  // Steps are even, and named.
  const xs = high.points.map((p) => p.x);
  for (let k = 2; k < 5; k++) assert.ok(Math.abs((xs[k] - xs[k - 1]) - (xs[1] - xs[0])) < 1e-9);
  assert.deepEqual(lay.steps.map((s) => s.label), ["now", "day", "week", "month", "3 mo"]);
  // On this card every dot price fits: day, week and month for High and for Low.
  assert.equal(lay.dotLabelsLeftOut, 0);
  assert.deepEqual(lay.dotLabels.map((d) => `${d.path}${d.step}`).sort(), ["high1", "high2", "high3", "low1", "low2", "low3"]);
  assert.ok(lay.dotLabels.every((d) => (d.path === "high" ? d.box.bottom < high.points[d.step].y : d.box.top > low.points[d.step].y)), "High prices sit above their dots, Low prices below");
  // The gutter carries the end price of each path and the levels in reach: the 7-day high and the shared low.
  const byKey = Object.fromEntries(lay.gutterLabels.map((l) => [l.key, l]));
  // (The card read $74,668 and $31,728; the price and the one-day size here are rounded, so within $10.)
  assert.ok(Math.abs(byKey.high.price - 74668) < 10 && Math.abs(byKey.low.price - 31728) < 10); assert.equal(byKey.mid.price, SPOT);
  assert.ok(byKey.high.y < byKey.mid.y && byKey.mid.y < byKey.low.y);
  // Equal distances are equal percentage moves: High and Low end the same distance from the Middle.
  assert.ok(Math.abs((byKey.mid.lineY - byKey.high.lineY) - (byKey.low.lineY - byKey.mid.lineY)) < 1e-6);
  const names = lay.gutterLabels.filter((l) => l.kind === "level").map((l) => l.level!.short);
  assert.ok(names.includes("7-day high") && names.includes("7/30/90-day low"));
  assert.ok(names.length <= PHONE_MAX_LEVELS);
});

test("levels: nearest first, at most five named on a phone, the rest listed with the reason", () => {
  // Eight separate levels, all in reach of the 3-month range.
  const many = [51000, 53000, 56000, 60000, 66000, 46000, 43000, 39000].map((p, k) => ({ key: `l${k}`, name: `level ${k}`, short: `level ${k}`, price: p, kind: (p > SPOT ? "high" : "low") as "high" | "low", define: p > SPOT ? "recent high" : "recent low" }));
  const phone = check(input(326, { levels: many }), "phone, eight levels");
  assert.equal(phone.levelLines.length, PHONE_MAX_LEVELS);
  assert.equal(phone.listed.length, 3);
  assert.ok(phone.listed.every((l) => l.why === "more"));
  const dist = (p: number) => Math.abs(Math.log(p / SPOT));
  const drawnMax = Math.max(...phone.levelLines.map((l) => dist(l.level.price))), listedMin = Math.min(...phone.listed.map((l) => dist(l.level.price)));
  assert.ok(drawnMax <= listedMin, "the five named are the five nearest today's price");
  // A wide screen names all eight.
  const wide = check(input(760, { levels: many }), "wide, eight levels");
  assert.equal(wide.compact, false);
  assert.equal(wide.levelLines.length, 8);
  // A level far outside the widest range is listed as too far, so the paths are not flattened.
  const far = check(input(326, { levels: [...many.slice(0, 2), { ...many[0], key: "far", name: "90-day high", short: "90-day high", price: 400000 }] }), "one far level");
  assert.deepEqual(far.listed.map((l) => [l.level.key, l.why]), [["far", "far"]]);
  // The owner's card: the 90-day high at $87,394 is in reach and named; the three lows share one row.
  const live = check(input(326), "the owner's card");
  assert.equal(live.levelLines.length, 4);
  assert.equal(live.listed.length, 0);
});

test("crowded prices are pushed apart into rows, in order, and joined back to their own line", () => {
  // Levels a few dollars apart, right on top of the end of the High path.
  const tight = [74700, 74600, 74500, 74400, 74300].map((p, k) => ({ key: `t${k}`, name: `t${k}`, short: `t${k}`, price: p, kind: "high" as const, define: "recent high" }));
  const lay = check(input(326, { levels: tight }), "crowded");
  const moved = lay.gutterLabels.filter((l) => Math.abs(l.y - l.lineY) > 1);
  assert.ok(moved.length >= 4, "rows were nudged off their lines");
  // Order by price is kept: a higher price never sits below a lower one.
  const levelRows = lay.gutterLabels.filter((l) => l.kind === "level");
  for (let k = 1; k < levelRows.length; k++) assert.ok(levelRows[k].price <= levelRows[k - 1].price);
  assert.deepEqual(spreadRows([100, 100, 100], 24, 12, 300), [100, 124, 148]);
  assert.deepEqual(spreadRows([290, 295, 300], 24, 12, 300), [252, 276, 300]);
  assert.deepEqual(spreadRows([50, 10, 30], 24, 12, 300), [60, 12, 36], "the answer keeps the caller's order");
  assert.equal(spreadRows([1, 2, 3, 4], 24, 12, 60), null, "too many rows for the room is said, not squeezed");
  assert.deepEqual(spreadRows([], 24, 12, 300), []);
});

test("every width and every coin: a quiet coin, a cheap coin, no what-if lines, a very narrow phone", () => {
  for (const width of [248, 288, 326, 358, 520, 600, 760, 896]) {
    check(input(width), `BTC at ${width}`);
    check(input(width, { horizons: horizons(SPOT, ONE_DAY, null) }), `no what-if at ${width}`);
    // A quiet coin: the paths barely open, so dot prices crowd; none may touch, and what does not fit is counted.
    check(input(width, { horizons: horizons(SPOT, 0.004, 0.001) }), `quiet at ${width}`);
    // LTC-sized prices with cents, and levels close in.
    const ltc = coinChartLevels(mapLevels([lvl("high7", "high", 7, 92.31), lvl("low7", "low", 7, 80.02), lvl("high30", "high", 30, 101.5), lvl("low30", "low", 30, 77.4), lvl("high90", "high", 90, 131.07), lvl("low90", "low", 90, 61.9)]));
    check(input(width, { spot: 85.42, horizons: horizons(85.42, 0.045, 0.02), levels: ltc }), `LTC at ${width}`);
    // A coin that moves against the other market: the two what-if lines swap, the rows still do not touch.
    check(input(width, { horizons: horizons(SPOT, ONE_DAY, -0.0092) }), `inverse at ${width}`);
  }
  assert.equal(coinChartLayout(input(326)).compact, true);
  assert.equal(coinChartLayout(input(COMPACT_UNDER)).compact, false);
  // Nothing to draw: no width yet, no price, or a width too narrow for a plot.
  assert.equal(coinChartLayout(input(0)), null);
  assert.equal(coinChartLayout(input(326, { spot: 0 })), null);
  assert.equal(coinChartLayout(input(326, { horizons: [] })), null);
  assert.equal(coinChartLayout(input(200)), null);
});

test("step labels shorten before they touch; axis money fits its column", () => {
  const xs = (step: number) => [0, 1, 2, 3, 4].map((k) => 46 + k * step);
  assert.deepEqual(stepLabels(xs(110), [1, 7, 30, 90], 11).map((s) => s.label), ["now", "1 day", "1 week", "1 month", "3 months"]);
  assert.deepEqual(stepLabels(xs(43), [1, 7, 30, 90], 10).map((s) => s.label), ["now", "day", "week", "month", "3 mo"]);
  assert.deepEqual(stepLabels(xs(24), [1, 7, 30, 90], 10).map((s) => s.label), ["now", "1d", "1w", "1m", "3m"]);
  assert.deepEqual(stepLabels(xs(43), [1, 7, 30, 90], 10).map((s) => s.anchor), ["start", "middle", "middle", "middle", "end"]);
  assert.equal(axisMoney(48673, usd), "$48.7k");
  assert.equal(axisMoney(104250, usd), "$104k");
  assert.equal(axisMoney(9876.5, usd), "$9,877");
  assert.equal(axisMoney(85.42, usd), "$85.42");
  assert.equal(axisMoney(Number.NaN, usd), "n/a");
});

test("every name on the chart has a definition one tap away, in plain words, with no target and no instruction", () => {
  for (const name of ["high of range", "middle of range", "low of range", "recent high", "recent low", "what-if line"]) {
    const d = defineLevel(name);
    assert.ok(d, name);
    assert.doesNotMatch(`${d!.means} ${d!.from} ${d!.not}`, /\b(buy|sell|bull|bear|should)\b/i, name);
  }
  assert.match(defineLevel("middle of range")!.means, /today's price at every step, because this model assumes no direction/);
  assert.match(defineLevel("high of range")!.not, /^Not a forecast and not a target\./);
  assert.match(defineLevel("what-if line")!.from, /the card gives the number of changes used/);
  for (const l of coinChartLevels(mapLevels(LIVE_LEVELS))) assert.ok(defineLevel(l.define), l.name);
  assert.deepEqual(coinChartLevels(mapLevels(LIVE_LEVELS)).map((l) => l.short), ["7-day high", "7/30/90-day low", "30-day high", "90-day high"]);
});
