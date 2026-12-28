import { test } from "node:test";
import assert from "node:assert/strict";
import { betaToMarket, conditionalPaths, projectionFigures, BETA_MIN_SESSIONS, type Band } from "../../shared/stockProjection";

// A market that alternates +1% and -0.5%; a stock that moves exactly twice the market's log return.
const days = Array.from({ length: 80 }, (_, k) => `2026-0${1 + Math.floor(k / 28)}-${String((k % 28) + 1).padStart(2, "0")}`);
const market: Record<string, number> = {}, stock: Record<string, number> = {}, noisy: Record<string, number> = {};
let m = 100, s = 50, z = 50;
days.forEach((d, k) => { const r = k % 2 ? 0.01 : -0.005; m *= Math.exp(r); s *= Math.exp(2 * r); z *= Math.exp(2 * r + (k % 3 === 0 ? 0.02 : -0.01)); market[d] = m; stock[d] = s; noisy[d] = z; });

test("beta is the slope of the stock's log returns on the market's, with its fit and count", () => {
  const b = betaToMarket(stock, market, { stock: "TEST", market: "SPY" })!;
  assert.ok(Math.abs(b.beta - 2) < 1e-9);
  assert.ok(Math.abs(b.r2 - 1) < 1e-9);
  assert.equal(b.n, 60);
  assert.equal(b.line, "Over the last 60 sessions TEST moved about 2.00% for each 1% in SPY, and the market accounted for about 100% of its day-to-day movement; the rest was its own.");
  // The stock's own movement lowers the fit, not the slope's meaning.
  const n = betaToMarket(noisy, market, { stock: "TEST", market: "SPY" })!;
  assert.ok(n.r2 < 0.9 && n.r2 > 0);
  // Too few shared sessions: no beta, never a guess.
  const few = Object.fromEntries(days.slice(0, BETA_MIN_SESSIONS).map((d) => [d, stock[d]]));
  assert.equal(betaToMarket(few, market, { stock: "TEST", market: "SPY" }), null);
  assert.equal(betaToMarket(stock, Object.fromEntries(days.map((d) => [d, 100])), { stock: "TEST", market: "SPY" }), null);
});

const mb: Band[] = [
  { day: 1, date: "2026-12-07", q10: 98, q25: 99, q50: 100, q75: 101, q90: 102 },
  { day: 5, date: "2026-12-11", q10: 95, q25: 97.5, q50: 100, q75: 102.5, q90: 105 },
];

test("the three paths are the stock at beta times the market's log move to each mark", () => {
  const p = conditionalPaths(50, 2, 100, mb);
  assert.equal(p.length, 2);
  assert.ok(Math.abs(p[0].strong - 50 * Math.exp(2 * Math.log(1.01))) < 1e-9);
  assert.equal(p[0].middle, 50);
  assert.ok(p[1].weak < p[0].weak && p[1].strong > p[0].strong);
  // A negative beta: the market's strong finish is the stock's low one. The names follow the market.
  const neg = conditionalPaths(50, -1, 100, mb);
  assert.ok(neg[0].strong < 50 && neg[0].weak > 50);
  assert.deepEqual(conditionalPaths(0, 2, 100, mb), []);
  assert.deepEqual(conditionalPaths(50, NaN, 100, mb), []);
});

test("the figures under the chart say what each number is conditional on", () => {
  const sb: Band[] = [{ day: 5, date: "2026-12-11", q10: 44, q25: 47, q50: 50, q75: 53, q90: 57 }];
  const f = projectionFigures({ name: "TEST", market: "SPY", spot: 50, bands: sb, paths: conditionalPaths(50, 2, 100, mb), day: 5 })!;
  assert.equal(f.range, "44.00 to 57.00 in 5 sessions (the middle 80% of what its own options price; middle half 47.00 to 53.00)");
  assert.match(f.strong, /^52\.53 \(\+5\.1%\) if SPY finishes at the top of its own middle half$/);
  assert.match(f.weak, /^47\.53 \(-4\.9%\) if SPY finishes at the bottom of its own middle half$/);
  assert.equal(projectionFigures({ name: "TEST", market: "SPY", spot: 50, bands: sb, paths: [], day: 5 })!.strong, "not read: the market's projection did not cover that session");
  assert.equal(projectionFigures({ name: "TEST", market: "SPY", spot: 50, bands: sb, paths: [], day: 3 }), null);
  // No usable option chain: the range never claims to be what options price.
  const r = projectionFigures({ name: "TEST", market: "SPY", spot: 50, bands: sb, paths: [], day: 5, fromOptions: false })!.range;
  assert.match(r, /a range sized from its last 30 sessions of movement, since it has no usable option chain/);
  assert.doesNotMatch(r, /options price/);
});

test("the Models tab mounts the projection card, and the card never words a path as a forecast", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  assert.match(read("client/src/pages/dashboard.tsx"), /<StockProjectionCard \/>/);
  const card = read("client/src/components/StockProjectionCard.tsx");
  assert.doesNotMatch(card, /will (rise|fall|reach|hit)|forecast of|target price|expected to/i);
  assert.match(card, /If \{d\.market\} finishes strong: /);
  assert.match(card, /\(reading \|\| m\) \? pathsLine\(shown\) : `\$\{PATHS_NAME\}\.`/, "what the paths are, on the face in every state");
  const server = read("server/stockProjection.ts");
  // The market is never tied to itself, and a missing link says why instead of drawing a path.
  assert.match(server, /const isMarket = name === MARKET \|\| name === "SPX";/);
  assert.match(server, /too few sessions shared with the market to measure the link/);
  assert.match(server, /saved once and checked against that day's close, the 5th close and the 10th; the coverage record is under the chart/);
  assert.match(server, /if \(!value\.priceIsLastClose\) saveProjection\(name, mine\.spot, value\.widthFrom, mine\.bands, nowMs\);/, "the bands are saved for grading (P9), from a live starting price only");
});
