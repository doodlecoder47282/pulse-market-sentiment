// The play card: trigger, stop and targets by stated rules, and the gamma map's shape in words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapShape, averageRange, playCard, type HeatCells } from "../../shared/tickerPlay";
import { mergeLevels, type SourcedLevel } from "../../shared/tickerRead";

const H: HeatCells = {
  spot: 93, strikes: [80, 85, 87.5, 90, 95, 100, 105], expiries: [{ label: "2026-12-04", dte: 3 }, { label: "2026-12-11", dte: 10 }, { label: "2026-12-18", dte: 17 }],
  cells: [
    { strikeIdx: 2, expIdx: 0, exposure: -1.5e6 }, { strikeIdx: 2, expIdx: 2, exposure: -3.4e6 }, { strikeIdx: 2, expIdx: 1, exposure: -0.2e6 },
    { strikeIdx: 4, expIdx: 0, exposure: 1.3e6 }, { strikeIdx: 5, expIdx: 1, exposure: 1.4e6 }, { strikeIdx: 5, expIdx: 2, exposure: 0.3e6 },
    { strikeIdx: 0, expIdx: 1, exposure: -1.35e6 }, { strikeIdx: 3, expIdx: 0, exposure: 0.1e6 }, { strikeIdx: 1, expIdx: 2, exposure: -0.3e6 },
  ],
};

test("map shape: nodes each way with their sign, the largest strike and its expiry, stacked expiries, the heavier side, air pockets", () => {
  const m = mapShape(H)!;
  assert.deepEqual(m.up.map((n) => [n.strike, n.sign]), [[95, "positive"], [100, "positive"]]);
  assert.deepEqual(m.down.map((n) => [n.strike, n.sign]), [[87.5, "negative"], [80, "negative"]]);
  assert.deepEqual([m.crown!.strike, m.crown!.expiry, m.crown!.sign], [87.5, "2026-12-18", "negative"]);
  assert.deepEqual(m.stacked, [{ strike: 87.5, expiries: 2 }]);
  assert.equal(m.heavier!.side, "below");
  assert.deepEqual(m.chips, ["two-way", "air pocket down (5.9% to next node)", "stacked 87.50 (2 expiries)", "gamma heavier below (2.3x)", "largest strike 87.50 12/18 (negative gamma)"]);
  assert.deepEqual(m.path, ["Below the price, the next node down is 87.50 (negative gamma), then 80 (negative gamma).", "Above it, the next node up is 95 (positive gamma), then 100 (positive gamma)."]);
  const lop = mapShape({ ...H, cells: H.cells.filter((c) => H.strikes[c.strikeIdx] < 93) })!;
  assert.ok(lop.chips.includes("all mapped gamma below the price"));
  assert.equal(mapShape(null), null);
  assert.equal(mapShape({ ...H, cells: [] }), null);
});

test("average range needs 15 bars; the play card sets trigger, stop and targets by rule on both sides", () => {
  const bars = Array.from({ length: 20 }, (_, k) => ({ high: 102 + (k % 2), low: 98 - (k % 2), close: 100 }));
  assert.equal(averageRange(bars), 5);
  assert.equal(averageRange(bars.slice(0, 14)), null);
  const L: SourcedLevel[] = [
    { price: 95, name: "ceiling", source: "gamma map" }, { price: 94.85, name: "prior-day high", source: "chart" }, { price: 97.5, name: "20-session high", source: "chart" },
    { price: 91.5, name: "floor", source: "gamma map" }, { price: 88, name: "20-session low", source: "chart" }, { price: 86, name: "#2 off-exchange price", source: "off-exchange" },
  ];
  const c = playCard({ spot: 93.1, levels: mergeLevels(93.1, L), averageRange: 5 });
  assert.deepEqual(c.up, { side: "up", trigger: { price: 95, what: "ceiling + prior-day high", agrees: true }, stop: 92.5,
    targets: [{ price: 97.5, what: "20-session high", chance: null, fromRange: false }, { price: 100, what: "one average daily range past the trigger", chance: null, fromRange: true }] });
  assert.deepEqual([c.down!.trigger.price, c.down!.stop, c.down!.targets.map((t) => t.price)], [91.5, 94, [88, 86]]);
  const bare = playCard({ spot: 50, levels: mergeLevels(50, [{ price: 52, name: "prior-day high", source: "chart" }]), averageRange: null });
  assert.deepEqual([bare.up!.stop, bare.up!.targets, bare.down], [null, [], null]);
  assert.match(c.notes.join(" "), /Their record is kept from 2026-12-02/);
  // A mapped target further than two average ranges: range targets never come after it out of order.
  const far = playCard({ spot: 100, levels: mergeLevels(100, [{ price: 101, name: "prior-day high", source: "chart" }, { price: 110, name: "ceiling", source: "gamma map" }]), averageRange: 2 });
  assert.deepEqual(far.up!.targets.map((t) => [t.price, t.fromRange]), [[103, true], [105, true]], "110 is 4.5 ranges past the trigger: not a target; the range targets stand in");
  const edge = playCard({ spot: 100, levels: mergeLevels(100, [{ price: 101, name: "prior-day high", source: "chart" }, { price: 105, name: "ceiling", source: "gamma map" }]), averageRange: 2 });
  assert.deepEqual(edge.up!.targets.map((t) => t.price), [105], "exactly two ranges out still counts, and nothing nearer is added after it");
  const near = playCard({ spot: 100, levels: mergeLevels(100, [{ price: 101, name: "prior-day high", source: "chart" }, { price: 102, name: "ceiling", source: "gamma map" }]), averageRange: 2 });
  assert.deepEqual(near.up!.targets.map((t) => t.price), [102, 103]);
  assert.doesNotMatch(c.notes.join(" "), /\bbuy\b|\bsell\b|should|will\b/i);
});
