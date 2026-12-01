// TR2: one list of levels tagged by source, with agreement and priced chance, and the read's sentences.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeLevels, levelLine, tickerRead, chartLevels, changeOver, type SourcedLevel } from "../../shared/tickerRead";
import type { RangeBucket } from "../../shared/impliedRange";

const B: RangeBucket[] = [
  { lo: null, hi: 90, p: 0.05 }, { lo: 90, hi: 92, p: 0.10 }, { lo: 92, hi: 94, p: 0.20 }, { lo: 94, hi: 96, p: 0.30 },
  { lo: 96, hi: 98, p: 0.20 }, { lo: 98, hi: 100, p: 0.10 }, { lo: 100, hi: null, p: 0.05 },
];
const L: SourcedLevel[] = [
  { price: 95, name: "ceiling", source: "gamma map" },
  { price: 94.85, name: "prior-day high", source: "chart" },
  { price: 97.5, name: "20-session high", source: "chart" },
  { price: 91.5, name: "floor", source: "gamma map" },
  { price: 91, name: "#2 off-exchange price", source: "off-exchange" },
  { price: 92.6, name: "level #1", source: "off-exchange" },
  { price: 88, name: "20-session low", source: "chart" },
];

test("levels from every source become one list by distance; two sources on one price are marked, same-source neighbours are not", () => {
  const m = mergeLevels(93.1, L, { buckets: B });
  assert.deepEqual(m.map((l) => [l.price, l.side, l.agrees, l.parts.length]), [
    [92.6, "below", false, 1], [91.5, "below", false, 1], [95, "above", true, 2], [91, "below", false, 1], [97.5, "above", false, 1], [88, "below", false, 1],
  ]);
  const ceiling = m.find((l) => l.price === 95)!;
  assert.equal(levelLine(ceiling, 93.1), "95.00: ceiling (gamma map) + prior-day high 94.85 (chart) · 2.0% above · sources agree · priced 50% to finish above it");
  const floor = m.find((l) => l.price === 91.5)!;
  assert.equal(levelLine(floor, 93.1), "91.50: floor (gamma map) · 1.7% below · priced 12% to finish below it");
  assert.equal(m.find((l) => l.price === 88)!.chancePast, null, "past the strikes quoted: no chance given");
});

test("a strike step wider than a quarter percent widens the merge; levels either side of the price never merge; a level at the price is left out", () => {
  const near: SourcedLevel[] = [{ price: 91.5, name: "floor", source: "gamma map" }, { price: 91, name: "20-session low", source: "chart" }];
  assert.equal(mergeLevels(93.1, near, { step: 1 }).length, 1);
  assert.equal(mergeLevels(93.1, near).length, 2);
  const straddle: SourcedLevel[] = [{ price: 93.05, name: "prior-day close", source: "chart" }, { price: 93.2, name: "level #1", source: "off-exchange" }];
  assert.deepEqual(mergeLevels(93.1, straddle).map((l) => l.side).sort(), ["above", "below"]);
  assert.equal(mergeLevels(93.1, [{ price: 93.1, name: "prior-day close", source: "chart" }]).length, 0);
  assert.deepEqual(mergeLevels(0, L), []);
});

test("the read: fixed order, only lines that have something to say, no direction and no advice", () => {
  const r = tickerRead({
    symbol: "SNDK", spot: 93.1, levels: L, buckets: B, when: "by the close on Fri Dec 4", range: { q10: 91, q25: 93, q75: 97, q90: 99 }, turningPoint: 96.25,
    strength: [{ label: "today", ticker: 1.24, market: 0.82 }, { label: "5 sessions", ticker: -3.0, market: 1.1 }, { label: "20 sessions", ticker: null, market: 2 }],
    scheduled: ["earnings Dec 9 after the close"],
  });
  assert.deepEqual(r.lines.map((l) => l.key), ["range", "regime", "above", "below", "strength", "scheduled", "ifthen"]);
  const t = Object.fromEntries(r.lines.map((l) => [l.key, l.text]));
  assert.equal(t.range, "Options price SNDK to finish by the close on Fri Dec 4 between 91.00 and 99.00 (the middle 80% of the pricing), most tightly 93.00 to 97.00 (the middle half).");
  assert.equal(t.regime, "The gamma map's turning point is 96.25, 3.4% above the price: where the model's dealer hedging switches between leaning against moves and adding to them. A model of positioning, not a measurement.");
  assert.match(t.above, /^Nearest level above: 95\.00: ceiling \(gamma map\) \+ prior-day high 94\.85 \(chart\)/);
  assert.match(t.below, /^Nearest level below: 92\.60: level #1 \(off-exchange\) · 0\.5% below/);
  assert.equal(t.strength, "SNDK against SPY: today +1.2% against +0.8%; 5 sessions -3.0% against +1.1%.");
  assert.equal(t.scheduled, "Scheduled: earnings Dec 9 after the close.");
  assert.equal(t.ifthen, "Past 95.00 on the way up, the next labelled level is 97.50; under 92.60 on the way down, the next labelled level is 91.50. These are where the listed sources put the next level, not a call that the price goes there.");
  assert.equal(r.agreeing, 1);
  assert.doesNotMatch(r.lines.map((l) => l.text).join(" "), /\bbuy\b|\bsell\b|should|target|bullish|bearish|strong|likely/i);
});

test("with little to go on the read is short, and says when nothing is mapped beyond a level", () => {
  const r = tickerRead({ symbol: "XYZ", spot: 50, levels: [{ price: 52, name: "prior-day high", source: "chart" }] });
  assert.deepEqual(r.lines.map((l) => l.key), ["above", "ifthen"]);
  assert.match(r.lines[1].text, /^Past 52\.00 on the way up, no labelled level is mapped beyond it\./);
  assert.deepEqual(tickerRead({ symbol: "XYZ", spot: 50, levels: [] }).lines, []);
  const idx = tickerRead({ symbol: "SPX", spot: 7404, levels: [{ price: 7430, name: "ceiling", source: "gamma map" }], turningPoint: 7335 });
  assert.match(idx.lines[0].text, /^The gamma map's turning point is 7,335, 0\.9% below the price: where the model's dealer hedging switches/);
  assert.doesNotMatch(idx.lines[0].text, /smaller swings|larger swings/, "the side alone does not decide the sign");
});

test("chart levels come from settled sessions; change is against the close that many sessions back", () => {
  const bars = Array.from({ length: 25 }, (_, k) => ({ day: `d${k}`, high: 100 + k, low: 90 + k, close: 95 + k }));
  const lv = chartLevels(bars);
  assert.deepEqual(lv.map((l) => [l.name, l.price]), [["prior-day high", 124], ["prior-day low", 114], ["prior-day close", 119], ["20-session low", 95]]);
  assert.deepEqual(chartLevels([]), []);
  assert.equal(chartLevels(bars.slice(0, 5)).length, 3, "too few sessions for a 20-session range");
  const closes = [100, 102, 104, 106, 108];
  assert.equal(Math.round(changeOver(closes, 110, 1)! * 100) / 100, 1.85);
  assert.equal(Math.round(changeOver(closes, 110, 5)! * 100) / 100, 10);
  assert.equal(changeOver(closes, 110, 20), null);
});

import { priceSession } from "../../shared/tickerRead";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
test("the session a price belongs to: a pre-open or weekend quote without a trade time is the last session's", () => {
  const at = (d: string, m: number) => etWallToEpochMs(d, m);
  assert.equal(priceSession({ price: 93, tradeMs: at("2026-12-01", 15 * 60), quoteMs: at("2026-12-02", 8 * 60) })!.day, "2026-12-01", "the trade time decides");
  assert.deepEqual(priceSession({ price: 93, quoteMs: at("2026-12-02", 8 * 60) }), { price: 93, when: null, day: "2026-12-01" });
  assert.equal(priceSession({ price: 93, quoteMs: at("2026-12-02", 9 * 60 + 31) })!.day, "2026-12-02");
  assert.equal(priceSession({ price: 93, quoteMs: at("2026-12-01", 17 * 60) })!.day, "2026-12-01", "after the close it is still that day's session");
  assert.equal(priceSession({ price: 93, quoteMs: at("2026-12-05", 11 * 60) })!.day, "2026-12-04", "a Saturday quote");
  assert.equal(priceSession({ price: 93, quoteMs: at("2026-12-25", 11 * 60) })!.day, "2026-12-24", "a holiday");
  assert.equal(priceSession({ price: null, quoteMs: 1 }), null);
  assert.equal(priceSession({ price: 93 }), null);
});

import { gamePlan, macroTie, macroLine, type MacroFactor } from "../../shared/tickerRead";
test("how to play the levels: where it sits, each side as a scenario with its numbers, what could change it, and no instruction", () => {
  const levels = mergeLevels(93.1, L, { buckets: B });
  const g = gamePlan({ symbol: "SNDK", spot: 93.1, levels, range: { q10: 91, q90: 99 }, when: "by the close on Fri Dec 4", watch: ["earnings Dec 9, after close"] });
  assert.deepEqual(g, [
    "Now: SNDK is between 92.60 (level #1, off-exchange) and 95.00 (ceiling, gamma map + prior-day high, chart).",
    "If it gets above 95.00 (two sources agree on this level): the next level is 97.50 (20-session high, chart). Options price a 50% chance of the week finishing above it. The priced range by the close on Fri Dec 4 tops out near 99.00.",
    "If it gets below 92.60: the next level is 91.50 (floor, gamma map). Options price a 21% chance of the week finishing below it. The priced range by the close on Fri Dec 4 bottoms out near 91.00.",
    "What could change this: earnings Dec 9, after close.",
    "Scenarios from the levels and option prices above, not instructions: where to act, and whether to, is the reader's call.",
  ]);
  assert.doesNotMatch(g.join(" "), /\bbuy\b|\bsell\b|should|target|bullish|bearish|\bputs\b|\bcalls\b/i);
  assert.deepEqual(gamePlan({ symbol: "X", spot: 10, levels: [] }), []);
  const one = gamePlan({ symbol: "X", spot: 50, levels: mergeLevels(50, [{ price: 52, name: "prior-day high", source: "chart" }]) });
  assert.equal(one[0], "If it gets above 52.00: no further level is mapped.");
});

test("macro ties: called only from enough sessions moving together, said as counts; nothing said when there is none", () => {
  const days = Array.from({ length: 62 }, (_, k) => `d${String(k).padStart(2, "0")}`);
  const mk = (f: (k: number) => number) => { let v = 100; const o: Record<string, number> = {}; days.forEach((d, k) => { v *= 1 + f(k); o[d] = v; }); return o; };
  const mkt = mk((k) => (k % 2 ? 0.01 : -0.008) * (1 + (k % 5) / 10));
  const twice = Object.fromEntries(days.map((d, k) => [d, 0])) as Record<string, number>;
  { let v = 50; days.forEach((d, k) => { const r = k ? mkt[d] / mkt[days[k - 1]] - 1 : 0; v *= 1 + 2 * r + (k % 7 === 0 ? -0.001 : 0.0005); twice[d] = v; }); }
  const noise = mk((k) => ((k * 7919) % 13 - 6) / 1000);
  const F: MacroFactor = { key: "spy", name: "the market (SPY)", closes: mkt };
  const tie = macroTie(twice, F);
  assert.equal(tie.tied, "with");
  assert.ok(tie.days === 60 && tie.sameWay >= 55 && Math.abs(tie.beta - 2) < 0.1, JSON.stringify(tie));
  const none = macroTie(noise, F);
  assert.equal(none.tied, null);
  const inv = macroTie(Object.fromEntries(days.map((d) => [d, 10000 / mkt[d]])), { ...F, key: "tlt", name: "long bonds (TLT)" });
  assert.equal(inv.tied, "against");
  assert.ok(inv.opposite >= 55 && inv.sameWay + inv.opposite <= inv.days);
  // Days with no move on one side count for neither.
  const flatHalf = Object.fromEntries(days.map((d, k) => [d, k % 2 ? 100 : 100])) as Record<string, number>;
  const flat = macroTie(flatHalf, F);
  assert.deepEqual([flat.sameWay, flat.opposite, flat.tied], [0, 0, null]);
  assert.equal(macroTie(Object.fromEntries(days.slice(0, 20).map((d) => [d, twice[d]])), F).tied, null, "too few shared sessions");
  const line = macroLine("SNDK", [tie, { ...none, name: "oil (USO)" }])!;
  assert.match(line, /^Macro ties: SNDK has moved the same way as the market \(SPY\) on \d+ of the last 60 sessions \(about 2\.0% for each 1% in it\)\. No steady tie to oil \(USO\)\. What has been, over one stretch; ties come and go\.$/);
  assert.equal(macroLine("SNDK", [none]), null);
});
