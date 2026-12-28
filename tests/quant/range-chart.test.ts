// The shared picture's geometry (shared/rangeChart.ts): real candles left of "now", the priced range ahead as bands
// with dated marks, a line out to each named level with a tag at its own price (owner's review of 2026-12-20, R-O2
// and R-C5), and the Chart tab's range by date in plain words (shared/rangeByDate.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AXIS_DATE_MIN, axisDate, buildRangeChart, clipMark, pillGap, spreadApart, RANGE_MAX_CANDLES, RANGE_NARROW, RANGE_PAST_SHARE, type RangeCandle, type RangeLevelIn } from "../../shared/rangeChart";
import { RANGE_WORDS, nearestNamed, rangeByDateInput, rangeEndLine, rangeFaceText, rangeMethodLines, rangeTitle, rangeWords } from "../../shared/rangeByDate";
import { wordCount } from "../../shared/aiContext";

const today = "2026-12-21";
const candles: RangeCandle[] = Array.from({ length: 60 }, (_, k) => {
  const iso = new Date(Date.parse("2026-09-01T12:00:00Z") + k * 86_400_000).toISOString().slice(0, 10);
  const o = 7200 + k, c = o + (k % 2 ? 6 : -4);
  return { iso, o, c, h: Math.max(o, c) + 5, l: Math.min(o, c) - 5 };
});
const band = { key: "priced", name: "priced range", pts: [{ iso: "2026-12-24", lo: 7200, hi: 7400 }, { iso: "2027-01-15", lo: 7100, hi: 7500 }, { iso: "2027-02-19", lo: 7000, hi: 7600 }] };
const levels: RangeLevelIn[] = [
  { name: "prior-day high", price: 7352, tone: "above", acrossPast: true },
  { name: "yesterday's pivot", price: 7349, tone: "above", acrossPast: true },
  { name: "max pain, Dec 24 expiry", price: 7280, tone: "below", untilIso: "2026-12-24" },
  { name: "collar short call", price: 8200, tone: "above" },
];

test("candles sit left of now in their own slots, oldest first, and the newest are kept", () => {
  const g = buildRangeChart({ today, spot: 7300, candles, bands: [band], levels })!;
  assert.equal(g.candles.length, RANGE_MAX_CANDLES);
  assert.equal(g.nowX, RANGE_PAST_SHARE);
  assert.ok(g.candles.every((c, k) => c.x < g.nowX && (k === 0 || c.x > g.candles[k - 1].x)));
  assert.equal(g.candles[g.candles.length - 1].iso, candles[candles.length - 1].iso);
  assert.ok(g.candles.every((c) => c.yH <= Math.min(c.yO, c.yC) && c.yL >= Math.max(c.yO, c.yC)), "y runs from the top: the high is above the body");
  const narrow = buildRangeChart({ today, spot: 7300, candles, bands: [band], levels, narrow: true })!;
  assert.equal(narrow.candles.length, RANGE_NARROW.candles);
  assert.equal(narrow.nowX, RANGE_NARROW.pastShare);
  assert.ok(narrow.marks.length <= RANGE_NARROW.marks);
  // A candle dated after today is not a finished bar: it is not drawn.
  assert.equal(buildRangeChart({ today: "2026-09-10", spot: 7210, candles, bands: [], levels: [] })!.candles.every((c) => c.iso <= "2026-09-10"), true);
});

test("the bands open from the price now and widen to the right; dated marks carry the outer band's two prices", () => {
  const inner = { key: "inner", name: "inner", pts: band.pts.map((p) => ({ iso: p.iso, lo: 7300 - (7300 - p.lo) / 2, hi: 7300 + (p.hi - 7300) / 2 })) };
  const g = buildRangeChart({ today, spot: 7300, candles, bands: [inner, band], levels: [] })!;
  assert.deepEqual(g.bands.map((b) => b.key), ["priced", "inner"], "widest first, so the narrower is drawn over it");
  for (const b of g.bands) {
    assert.deepEqual([b.upper[0].x, b.upper[0].y], [g.nowX, g.ySpot]);
    assert.ok(b.upper.every((p, k) => k === 0 || (p.x > b.upper[k - 1].x && p.y < b.upper[k - 1].y)), "the upper edge rises to the right");
    assert.ok(b.lower.every((p, k) => k === 0 || p.y > b.lower[k - 1].y));
  }
  assert.equal(g.bands[0].upper[g.bands[0].upper.length - 1].x, 1, "the last date is the right edge");
  assert.deepEqual(g.bands[0].end, { iso: "2027-02-19", lo: 7000, hi: 7600 });
  assert.deepEqual(g.marks.map((m) => [m.iso, m.lo, m.hi]), [["2026-12-24", 7200, 7400], ["2027-01-15", 7100, 7500], ["2027-02-19", 7000, 7600]].filter((m) => g.marks.some((x) => x.iso === m[0])));
  assert.equal(g.marks[g.marks.length - 1].iso, "2027-02-19", "the last date is always marked");
  assert.ok(g.times.some((t) => t.ahead && t.text === "Feb 19, 2027"), "the last axis date carries its year");
  // Without a band there is nothing ahead to mark, and the picture still draws the candles and the price.
  const bare = buildRangeChart({ today, spot: 7300, candles, bands: [], levels: [] })!;
  assert.deepEqual([bare.bands.length, bare.marks.length], [0, 0]);
  assert.equal(buildRangeChart({ today, spot: 0, candles, bands: [band], levels }), null, "no price: nothing is drawn");
});

test("each level is a line from now to its date with a tag at its price; tags are pushed apart; a far level is counted, not drawn", () => {
  const g = buildRangeChart({ today, spot: 7300, candles, bands: [band], levels, labelGap: pillGap(380) })!;
  assert.deepEqual(g.levels.map((l) => l.name), ["prior-day high", "yesterday's pivot", "max pain, Dec 24 expiry"], "highest first");
  assert.deepEqual(g.edge.map((l) => [l.name, l.side]), [["collar short call", "above"]]);
  const [pdh, pivot, pain] = g.levels;
  assert.equal(pdh.x1, 0, "a level from past bars runs back across the candles");
  assert.equal(pain.x1, g.nowX);
  assert.ok(pain.x2 < 1 && pain.x2 > g.nowX, "max pain ends at its expiry");
  assert.equal(pdh.x2, 1);
  assert.ok(Math.abs(pdh.y - pivot.y) < pillGap(380), "three points apart: the lines nearly touch");
  assert.ok(pivot.labelY - pdh.labelY >= pillGap(380) - 1e-9, "their tags do not print on each other");
  assert.deepEqual(spreadApart([0.5, 0.5, 0.5], 0.1).map((y) => +y.toFixed(2)), [0.5, 0.6, 0.7]);
  assert.deepEqual(spreadApart([0.95, 0.99], 0.1).map((y) => +y.toFixed(2)), [0.9, 1]);
});

test("a candle far outside what is priced ahead is clipped at the frame and marked with its date", () => {
  const spike = [...candles.slice(0, 59), { iso: "2026-10-29", o: 7250, c: 7260, h: 9000, l: 5000 }];
  const g = buildRangeChart({ today, spot: 7300, candles: spike, bands: [band], levels: [] })!;
  assert.deepEqual(g.clipped.high, { price: 9000, iso: "2026-10-29" });
  assert.deepEqual(g.clipped.low, { price: 5000, iso: "2026-10-29" });
  assert.ok(g.yMax < 9000 && g.yMin > 5000, "the old swing does not flatten the picture");
  assert.equal(clipMark("low", g.clipped.low!, (n) => Math.round(n).toLocaleString("en-US")), "low 5,000 on Oct 29, 2026");
});

test("the drawing: one stretched SVG, every word as ordinary text, a narrow and a wide picture", () => {
  const c = readFileSync(new URL("../../client/src/components/RangeChart.tsx", import.meta.url), "utf8");
  assert.match(c, /preserveAspectRatio="none"/);
  assert.doesNotMatch(c, /<text /);
  assert.match(c, /className=\{which === "narrow" \? "range-narrow" : "range-wide"\}/);
  assert.match(c, /className=\{which === "narrow" \? "h-\[340px\]" : "h-\[380px\]"\} tagRight=\{which === "narrow"\}/);
  assert.match(c, /export const RANGE_BOX = \{ narrow: 340, wide: 380 \} as const;/);
  assert.doesNotMatch(c, /:has\(|has-\[/);
});

// ── the Chart tab's range by date (R-C5) ──
const bands = Array.from({ length: 60 }, (_, k) => {
  const d = new Date(Date.parse("2026-12-22T12:00:00Z") + k * 86_400_000).toISOString().slice(0, 10);
  const w = Math.sqrt(k + 1);
  return { day: k + 1, date: d, q10: 120 - 3 * w, q25: 120 - 1.5 * w, q50: 120, q75: 120 + 1.5 * w, q90: 120 + 3 * w };
});

test("range by date: the letter codes are gone and each band is said in plain words", () => {
  const words = [...Object.values(RANGE_WORDS), rangeTitle("atm_iv_term"), rangeTitle("realized_30d"), rangeEndLine(bands, (n) => n.toFixed(2))!,
    ...rangeMethodLines({ sigmaAnnualizedPct: 41.2, sigmaSource: "atm_iv_term", sessionsForward: 60 }), ...rangeMethodLines({ sigmaAnnualizedPct: 41.2, sigmaSource: "realized_30d", sessionsForward: 60 })].join(" ");
  assert.doesNotMatch(words, /\bq\d\d\b|Q50|Q25|Student|sigma|σ|drift|cone/i);
  assert.doesNotMatch(words, /\b(buy|sell|take|will|target|bias)\w*\b/i);
  assert.equal(RANGE_WORDS.middleOfRange, "middle of the priced range");
  assert.equal(RANGE_WORDS.lowerQuarter, "lower quarter");
  assert.equal(rangeTitle("atm_iv_term"), "Range by date, from option prices");
  assert.equal(rangeTitle("realized_30d"), "Range by date, from past price swings");
  assert.match(rangeEndLine(bands, (n) => n.toFixed(2))!, /^By [A-Z][a-z]{2} \d{1,2}, 2027: \d+\.\d\d to \d+\.\d\d \(priced for 8 closes in 10\)\.$/, "a full date with the year");
  assert.equal(rangeEndLine([], String), null);
  // The face, method closed, in both titles: at most 40 words; and no share is stated as a fact.
  for (const src of ["atm_iv_term", "realized_30d"]) { const t = rangeFaceText(src, rangeEndLine(bands, (n) => n.toFixed(2), src)); assert.ok(wordCount(t) <= 40, `${wordCount(t)} words: ${t}`); }
  assert.equal(RANGE_WORDS.inner, "inner band: priced to hold half of closes");
  assert.equal(RANGE_WORDS.outer, "outer band: priced to hold 8 in 10");
  assert.equal(RANGE_WORDS.ungraded, "priced, not graded");
  assert.doesNotMatch(Object.values(RANGE_WORDS).join(" "), /land inside/);
  // The two differences from option prices themselves are said in the method (tests/quant/cone-check.test.ts measures them).
  const method = rangeMethodLines({ sigmaAnnualizedPct: 41.2, sigmaSource: "atm_iv_term", sessionsForward: 60 }).join(" ");
  assert.match(method, /in the first week these bands are narrower than option prices imply/);
  assert.match(method, /Option prices centre a little under today's price/);
  assert.match(method, /has not been measured/);
  assert.doesNotMatch(method, /variance risk premium|Student/);
});

test("range by date: the outer band is the 8-in-10 range, the inner band the half, and lines run to the nearest named levels", () => {
  const input = rangeByDateInput({ spot: 120, today, bands, past: [{ date: "2026-12-18", open: 118, high: 121, low: 117, close: 120 }],
    levels: [{ name: "that way", price: 131 }, { name: "other way", price: 112 }, { name: "45-day ceiling", price: 131 }, { name: "45-day floor", price: 111 }, { name: "far", price: 400 }, { name: "bad", price: NaN }] });
  assert.deepEqual(input.bands.map((b) => [b.key, b.pts[59].lo, b.pts[59].hi]), [["outer", bands[59].q10, bands[59].q90], ["inner", bands[59].q25, bands[59].q75]]);
  assert.deepEqual(input.levels.map((l) => [l.name, l.tone]), [["other way", "below"], ["45-day floor", "below"], ["that way", "above"], ["far", "above"]], "one line per price, nearest first");
  assert.deepEqual(nearestNamed([{ name: "a", price: 5 }, { name: "b", price: 9 }, { name: "c", price: 11 }], 10, 2).map((l) => l.name), ["b", "c"]);
  const g = buildRangeChart(input)!;
  assert.deepEqual(g.bands.map((b) => b.key), ["outer", "inner"]);
  assert.ok(g.edge.some((l) => l.name === "far"), "a level far off the scale is counted at the frame");
  const card = readFileSync(new URL("../../client/src/components/TickerOutlookCard.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(card, /q25–q75|q10–q90|Student-t|forward cone|not ML/, "the old labels are gone from the card");
  assert.match(card, /<RangeChart chart=\{rangePicture\.wide\} narrow=\{rangePicture\.narrow\}/);
  assert.match(card, /data-testid="chart-range-method"/, "the method is behind a tap");
});

test("a dated mark close to now keeps its prices and gives up its date on the axis, so it never prints on the word now", () => {
  const near = { key: "priced", name: "priced", pts: [{ iso: "2026-12-22", lo: 7250, hi: 7350 }, { iso: "2027-02-19", lo: 7000, hi: 7600 }] };
  for (const narrow of [false, true]) {
    const g = buildRangeChart({ today, spot: 7300, candles, bands: [near], levels: [], narrow, markIsos: ["2026-12-22", "2027-02-19"] })!;
    // Every mark drawn is dated: on the axis, or (narrow, not the last) in its own tag. On the wide picture a mark too near "now" is not drawn.
    assert.ok(g.marks.every((m) => m.tagDate != null || g.times.some((t) => t.ahead && t.iso === m.iso)));
    assert.ok(g.times.filter((t) => t.ahead).every((t) => t.x - g.nowX >= AXIS_DATE_MIN || narrow));
    if (narrow) assert.deepEqual([g.times.length, g.marks.map((m) => m.tagDate)], [1, ["Dec 22", null]]);
    else assert.deepEqual(g.marks.map((m) => m.iso), ["2027-02-19"]);
    assert.ok(g.times.some((t) => t.ahead && t.text === "Feb 19, 2027"), "the last axis date carries its year");
  }
});

test("the narrow picture prints no candle date on its axis (it would sit on the word now); the scale drops a bare .00", () => {
  const g = buildRangeChart({ today, spot: 7300, candles, bands: [band], levels: [], narrow: true })!;
  assert.equal(g.times.filter((t) => !t.ahead).length, 0);
  assert.equal(buildRangeChart({ today, spot: 7300, candles, bands: [band], levels: [] })!.times.filter((t) => !t.ahead).length, 2);
  assert.match(readFileSync(new URL("../../client/src/components/RangeChart.tsx", import.meta.url), "utf8"), /\{px\(t\.price\)\.replace\(\/\\\.00\$\/, ""\)\}/);
});

test("expiries ahead are ticks on the time axis with their weight; a tag takes the short name on a phone or when the long one does not fit", () => {
  const g = buildRangeChart({ today, spot: 7300, candles, bands: [band], levels: [{ name: "resistance from yesterday's pivot (R1)", shortName: "pivot R1", price: 7350, tone: "above" }], expiries: [{ iso: "2026-12-24", weight: 0.2 }, { iso: "2027-02-19", weight: 1 }, { iso: "2027-01-15", weight: null }, { iso: "2026-12-01", weight: 1 }, { iso: "2027-09-01", weight: 1 }] })!;
  assert.deepEqual(g.expiries.map((e) => [e.iso, e.weight]), [["2026-12-24", 0.2], ["2027-02-19", 1], ["2027-01-15", null]], "only the expiries on the axis");
  assert.equal(g.levels[0].name, "pivot R1", "a name too long for a wide tag takes its short form");
  assert.equal(buildRangeChart({ today, spot: 7300, candles, bands: [band], levels: [{ name: "yesterday's pivot", shortName: "pivot", price: 7350, tone: "above" }] })!.levels[0].name, "yesterday's pivot", "a name that fits stays whole");
  assert.equal(buildRangeChart({ today, spot: 7300, candles, bands: [band], levels: [{ name: "resistance from yesterday's pivot (R1)", shortName: "pivot R1", price: 7350, tone: "above" }], narrow: true })!.levels[0].name, "pivot R1");
  assert.ok(Math.abs(pillGap(340, true) * (340 - 32) - 47) < 1e-9 && Math.abs(pillGap(380) * (380 - 32) - 43) < 1e-9);
  assert.equal(axisDate("2027-02-19", true), "Feb 19, 2027");
  assert.equal(axisDate("2027-02-19", false), "Feb 19");
});

test("no axis date prints on another at the narrowest wide picture (600 px) or at 13 px text, for any run of expiries", () => {
  // The plot is the box less 48 and 204 px. Character widths are generous for DM Sans (0.54 em a character).
  for (const [box, font] of [[600, 10], [600, 13], [657, 13], [1100, 13]] as const) {
    const plot = box - 252, w = (t: string) => t.length * font * 0.54;
    for (let seed = 1; seed <= 400; seed++) {
      let r = seed * 48271 % 2147483647; const rnd = () => (r = r * 48271 % 2147483647) / 2147483647;
      const end = 20 + Math.floor(rnd() * 70), days = Array.from(new Set([...Array.from({ length: 1 + Math.floor(rnd() * 30) }, () => 1 + Math.floor(rnd() * end)), end])).sort((a, b) => a - b);
      const pts = days.map((d) => ({ iso: new Date(Date.parse(`${today}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10), lo: 7300 - 20 * Math.sqrt(d), hi: 7300 + 20 * Math.sqrt(d) }));
      const g = buildRangeChart({ today, spot: 7300, candles, bands: [{ key: "p", name: "p", pts }], levels: [] })!;
      const boxes = g.times.map((t, k) => { const last = t.ahead && k === g.times.length - 1, x = (last ? Math.min(t.x, 0.965) : t.x) * plot, tw = w(t.text); return last ? [x - tw, x] : t.x < 0.06 ? [x, x + tw] : [x - tw / 2, x + tw / 2]; });
      boxes.push([g.nowX * plot - w("now") / 2, g.nowX * plot + w("now") / 2]);
      boxes.sort((a, b) => a[0] - b[0]);
      for (let k = 1; k < boxes.length; k++) assert.ok(boxes[k][0] >= boxes[k - 1][1], `box ${box}, seed ${seed}: ${g.times.map((t) => t.text).join(" | ")}`);
    }
  }
});

test("the picture picks its layout by its own width, and the levels list wraps under it until both have room", () => {
  const css = readFileSync(new URL("../../client/src/screens.css", import.meta.url), "utf8");
  assert.match(css, /\.range-host \{ container-type: inline-size; \}/);
  assert.match(css, /@container \(min-width: 600px\) \{\s*\.range-host > \.range-narrow \{ display: none; \}\s*\.range-host > \.range-wide \{ display: block; \}/);
  assert.doesNotMatch(readFileSync(new URL("../../client/src/components/RangeChart.tsx", import.meta.url), "utf8"), /\bsm:/, "nothing in the picture follows the screen's width");
  assert.match(readFileSync(new URL("../../client/src/components/outlook/OutlookCards.tsx", import.meta.url), "utf8"), /flex-\[999_1_600px\]/);
});

test("range by date from past swings: nothing says priced, and the two option-price lines are left out; from option prices both are there", () => {
  const end = (src: string) => rangeEndLine(bands, (n) => n.toFixed(2), src)!;
  const method = (sigmaSource: string) => rangeMethodLines({ sigmaAnnualizedPct: 41.2, sigmaSource, sessionsForward: 60 });
  const past = rangeFaceText("realized_30d", end("realized_30d"));
  assert.match(past, /inner band: built to hold half of closes outer band: built to hold 8 in 10 middle: today's price not graded/);
  assert.match(past, /\(built for 8 closes in 10\)/);
  assert.doesNotMatch(past + method("realized_30d").join(" "), /priced|option prices/i);
  assert.equal(method("realized_30d").length, 3);
  const priced = rangeFaceText("atm_iv_term", end("atm_iv_term"));
  assert.match(priced, /priced to hold half of closes .*priced to hold 8 in 10 .*priced, not graded/);
  assert.equal(method("atm_iv_term").length, 5);
  assert.deepEqual(method("atm_iv_term").filter((l) => /option prices/i.test(l)).length, 2);
  assert.equal(rangeWords("atm_iv_term"), RANGE_WORDS);
});

test("with expiry ticks the lowest mark's tag sits above them", () => {
  for (const [narrow, plot] of [[false, 348], [true, 308]] as const) {
    const g = buildRangeChart({ today, spot: 7300, candles, bands: [band], levels: [], narrow, expiries: [{ iso: "2027-02-19", weight: 1 }] })!;
    // The tag hangs 0.3 of its height under the mark's price and is about 14 px tall; the tallest tick is 8% of the plot.
    assert.ok(Math.max(...g.marks.map((m) => m.yLo)) * plot + 18 <= plot * 0.92 + 0.5);
  }
});
