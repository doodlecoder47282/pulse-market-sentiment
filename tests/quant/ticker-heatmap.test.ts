// Per-ticker dealer-gamma map on one screen (master list V15): rows and columns chosen, nothing recomputed.
import test from "node:test";
import assert from "node:assert/strict";
import { tickerHeatView, heatMoney } from "../../shared/tickerHeatmap.ts";

const strikes = [80, 85, 90, 93, 95, 100, 105, 110];
const expiries = [{ label: "12/04", dte: 3 }, { label: "12/11", dte: 10 }, { label: "12/18", dte: 17 }];
const cell = (strike: number, expIdx: number, exposure: number) => ({ strikeIdx: strikes.indexOf(strike), expIdx, exposure });
const base = {
  spot: 94.58, strikes, expiries,
  cells: [cell(110, 0, 383_000), cell(100, 0, 727_000), cell(100, 1, -74_000), cell(95, 0, 80_000), cell(93, 0, 1_200_000), cell(90, 2, -309_000), cell(85, 1, -127_000), cell(80, 2, -713_000), cell(105, 2, 0)],
  levels: { callWall: 100, putWall: 80, gammaFlip: 109.92 },
};

test("rows are the strikes nearest the price that carry something, highest first; sums and signs are the input's", () => {
  const v = tickerHeatView(base, 36, 6);
  assert.deepEqual(v.rows.map((r) => r.strike), [110, 100, 95, 93, 90, 85, 80], "105 holds only a zero, so it is not a row");
  assert.deepEqual(v.rows.find((r) => r.strike === 100)!.cells, [727_000, -74_000, null], "a missing cell is null, not 0");
  assert.equal(v.rows.find((r) => r.strike === 100)!.total, 653_000);
  assert.equal(v.priceAfterRow, 2, "94.58 sits between 95 and 93");
  assert.deepEqual(v.largest, { strike: 93, total: 1_200_000 });
  assert.deepEqual(v.expiries.map((e) => [e.label, e.net, e.peakStrike]), [["12/04", 2_390_000, 93], ["12/11", -201_000, 85], ["12/18", -1_022_000, 80]]);
  assert.deepEqual(v.leftOut, { strikes: 0, expiries: 0 });
});

test("trimming keeps the rows nearest the price and says how many were left out", () => {
  const v = tickerHeatView(base, 3, 2);
  assert.deepEqual(v.rows.map((r) => r.strike), [100, 95, 93]);
  assert.equal(v.expiries.length, 2);
  assert.deepEqual(v.leftOut, { strikes: 2, expiries: 1 }, "110 and 85 are left out; 90 and 80 have nothing in the two expiries kept, so they were never rows");
  assert.equal(v.rows.find((r) => r.strike === 100)!.total, 653_000);
});

test("a calming-above or swing-below level is marked only on its own strike; the turning point on the nearest row inside the rows shown", () => {
  const v = tickerHeatView(base, 36, 6);
  assert.deepEqual(v.marks, { "100": ["calming above"], "110": ["turning point"], "80": ["swing below"] });
  const trimmed = tickerHeatView(base, 3, 3);
  assert.deepEqual(trimmed.rows.map((r) => r.strike), [95, 93, 90]);
  assert.deepEqual(trimmed.marks, {}, "calming above 100, turning point 109.92 and swing below 80 are all outside 95 to 90");
  // A wall whose strike is not a row (its open interest sits in expiries that are not shown) is not moved to a neighbour.
  const offRow = tickerHeatView({ ...base, levels: { callWall: 105, putWall: 91, gammaFlip: 93.4 } });
  assert.deepEqual(offRow.marks, { "93": ["turning point"] }, "105 holds only a zero so it is not a row; 91 is not a strike here");
  assert.deepEqual(tickerHeatView({ ...base, levels: { callWall: null, putWall: null, gammaFlip: null } }).marks, {});
});

test("price above or below every row; an empty grid", () => {
  assert.equal(tickerHeatView({ ...base, spot: 200 }).priceAfterRow, -1);
  assert.equal(tickerHeatView({ ...base, spot: 10 }).priceAfterRow, 6);
  const e = tickerHeatView({ ...base, cells: [] });
  assert.deepEqual(e.rows, []); assert.equal(e.largest, null);
});

test("money: sign kept, blank for a missing cell", () => {
  assert.deepEqual([1_200_000, -309_000, 92, -900, 2_500_000_000, 0].map(heatMoney), ["+$1.2M", "-$309K", "+$92", "-$900", "+$2.5B", "+$0"]);
  assert.equal(heatMoney(null), ""); assert.equal(heatMoney(NaN), "");
});

test("the card says what the colours assume, marks the price, and claims no forecast", async () => {
  const { readFileSync } = await import("node:fs");
  const c = readFileSync(new URL("../../client/src/components/TickerHeatmapCard.tsx", import.meta.url), "utf8");
  assert.match(c, /in the model's convention \(dealers long calls, short puts\)/);
  assert.match(c, /blue: calls outweigh puts at that strike and expiry/, "a cell is the net of calls and puts, and the legend says so");
  assert.match(c, /each figure is the net dollars of dealer hedging per 1% move/);
  assert.match(c, /const alpha = 0\.12 \+ 0\.38 \* Math\.sqrt\(a\);/, "cell colour stays at or under half strength so the text keeps its contrast");
  assert.match(c, /across every expiry read \(up to twelve; six are shown\)/);
  assert.match(c, /Who holds each contract is not known\./);
  assert.match(c, /not a forecast, and it has no record of its own yet/);
  assert.match(c, /data-testid="ticker-heatmap-price-row"/);
  assert.match(c, /\/api\/heatmap\/thermal\?symbol=\$\{encodeURIComponent\(symbol\)\}&greek=gex&dte=\$\{MAP_DTE\}/);
  assert.match(c, /const MAP_DTE = EXPOSURE_MAP_DTE;/, "the days asked for are one constant, so the shared picture states the same number");
  assert.match(c, /Open interest only; today's trading is not in these figures\./);
  assert.ok(!/accelerat|dampen|bullish|bearish|smart money|institution/i.test(c), "no claim about what the positioning will do or who holds it");
});

test("expiry headers are full dates, and the grid opens on the price row once per ticker", async () => {
  const { readFileSync } = await import("node:fs");
  const c = readFileSync(new URL("../../client/src/components/TickerHeatmapCard.tsx", import.meta.url), "utf8");
  const { fullDate, fullDates } = await import("../../shared/fullDate.ts");
  assert.match(c, /export const expiryLabel = \(label: string\) => fullDate\(label\);/);
  assert.deepEqual(["2026-12-04", "2027-01-08", "12/04", "Dec 4"].map(fullDate), ["Dec 4, 2026", "Jan 8, 2027", "12/04", "Dec 4"]);
  assert.equal(fullDates(["2026-11-23", "2026-11-24"]), "Nov 23, Nov 24, 2026");
  assert.equal(fullDates(["2026-12-30", "2027-01-04"]), "Dec 30, 2026; Jan 4, 2027");
  assert.equal(fullDates([]), "");
  assert.match(c, /\{expiryLabel\(e\.label\)\}/);
  assert.match(c, /centred\.current === symbol\) return;/);
  assert.match(c, /box\.scrollTop = Math\.max\(0, row\.offsetTop - box\.clientHeight \/ 2\);/);
});

// ── The one level that matters most now (owner review, Dec 20, 2026, R-C17) ────────────────────────────────────
test("key level: the nearest of calming above, swing below and turning point; only equal distances go to the largest strike, then the turning point", async () => {
  const { keyLevel } = await import("../../shared/tickerHeatmap");
  const { hasBannedWord } = await import("../../shared/activeFlow");
  const near = keyLevel({ spot: 124, levels: { callWall: 130, putWall: 120, gammaFlip: 123 } })!;
  assert.deepEqual([near.name, near.price, near.side], ["turning point", 123, "below"]);
  assert.equal(near.chip, "Nearest level: turning point 123, 0.8% below");
  assert.match(near.why, /nearest of the calming above, swing below and turning point/);
  // Clear winner by distance even when another strike is the largest.
  assert.equal(keyLevel({ spot: 124, levels: { callWall: 125, putWall: 110, gammaFlip: 140 }, largestStrike: 110 })!.name, "calming above");
  // Always the nearest, however close the next one is and whichever strike is the largest (review of PR #389).
  assert.equal(keyLevel({ spot: 600, levels: { callWall: 603, putWall: 590, gammaFlip: 600.5 }, largestStrike: 603 })!.name, "turning point");
  assert.equal(keyLevel({ spot: 100, levels: { callWall: 100.9, putWall: 99.2, gammaFlip: 101 } })!.name, "swing below");
  // Exactly as far away: the largest strike, then the turning point.
  const tie = { callWall: 101, putWall: 90, gammaFlip: 101 };
  assert.equal(keyLevel({ spot: 100, levels: tie, largestStrike: 101 })!.price, 101);
  assert.equal(keyLevel({ spot: 100, levels: tie })!.name, "turning point");
  assert.match(keyLevel({ spot: 100, levels: tie })!.why, /2 are equally near/);
  // Missing levels: the ones read are used; none read gives no mark, never a made-up one.
  assert.equal(keyLevel({ spot: 100, levels: { callWall: null, putWall: 95, gammaFlip: null } })!.name, "swing below");
  assert.equal(keyLevel({ spot: 100, levels: { callWall: null, putWall: null, gammaFlip: null } }), null);
  assert.equal(keyLevel({ spot: 0, levels: { callWall: 1, putWall: 1, gammaFlip: 1 } }), null);
  assert.equal(keyLevel({ spot: 100, levels: { callWall: 100, putWall: 90, gammaFlip: 120 } })!.side, "at");
  for (const k of [near]) for (const t of [k.chip, k.why]) assert.ok(!hasBannedWord(t), t);
});
