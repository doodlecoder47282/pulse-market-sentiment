// R-S6: the options-priced range beside each horizon of long-dated positions (server/longRange.ts, shared/longFlow.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { bsPrice } from "../../server/greeks.ts";
import { longRange, type RangeQuote } from "../../server/longRange.ts";
import { initLongFlow, loadRanges, saveRange, type LongDb } from "../../server/longFlowStore.ts";
import { chainPricingClock } from "../../server/pricingClock.ts";
import { sampleLongFlow } from "../../server/longFlowSample.ts";
import { timeToExpiry } from "../../server/timeToExpiry.ts";
import { PRICING_RATE } from "../../shared/pricingInputs.ts";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext.ts";
import { etWallToEpochMs } from "../../shared/exchangeCalendar.ts";
import { FLOW_BANNED } from "../../shared/flowRead.ts";
import { LONG_FACE_NOTE, horizonRanges, longDetailLines, longLine, longResponse, newLongBook, observeLong, rangeKey, rangeText, type RangeBook } from "../../shared/longFlow.ts";

const D = "2026-12-28", NOW = etWallToEpochMs(D, 11 * 60), EXP = "2027-12-17", near = (a: number, b: number, tol: number, m = "") => assert.ok(Math.abs(a - b) <= tol, `${m} ${a} against ${b}`);
const quotes = (S: number, vol: number, q = 0, ks = [95, 100, 105], o: { clock?: number; width?: number } = {}): RangeQuote[] => {
  const T = timeToExpiry(EXP, { nowMs: o.clock ?? NOW }).years, w = o.width ?? 0.02;
  return ks.flatMap((k) => (["C", "P"] as const).map((side) => { const p = bsPrice(S, k, vol, T, PRICING_RATE, q, side); return { side, strike: k, expiry: EXP, bid: p * (1 - w / 2), ask: p * (1 + w / 2) }; }));
};

test("the range is one standard deviation of what the at-the-money options price, dividend or not", () => {
  for (const [vol, q] of [[0.2, 0], [0.45, 0], [0.2, 0.03]]) {
    const t = longRange(EXP, quotes(100, vol, q), 100, NOW, NOW); assert.ok(t.ok, JSON.stringify(t));
    const T = timeToExpiry(EXP, { nowMs: NOW }).years, F = 100 * Math.exp((PRICING_RATE - q) * T), sd = vol * Math.sqrt(T), mid = F * Math.exp((-sd * sd) / 2);
    near(t.range.vol, vol, 0.002, "vol"); near(t.range.lo, mid * Math.exp(-sd), 0.3, "lo"); near(t.range.hi, mid * Math.exp(sd), 0.5, "hi");
  }
  // By simulation: about two closes in three land inside.
  const t = longRange(EXP, quotes(100, 0.3), 100, NOW, NOW); assert.ok(t.ok);
  const T = timeToExpiry(EXP, { nowMs: NOW }).years; let seed = 7, hit = 0; const u = () => (seed = (seed * 48271) % 2147483647) / 2147483647, N = 40_000;
  for (let i = 0; i < N; i++) { const z = Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()), x = 100 * Math.exp((PRICING_RATE - 0.045) * T + 0.3 * Math.sqrt(T) * z); if (x >= t.range.lo && x <= t.range.hi) hit++; }
  near(hit / N, 0.6827, 0.01, "share inside");
});

test("time runs on the chain's own clock, not on when the page asks", () => {
  // Read at 3:50 PM on Monday, asked for on Tuesday at 2:00 AM: priced at Monday's settle, whatever the hour of asking.
  const read = etWallToEpochMs(D, 15 * 60 + 50), ask = etWallToEpochMs("2026-12-29", 2 * 60), clock = chainPricingClock(read, ask);
  assert.notEqual(clock, ask);
  const a = longRange(EXP, quotes(100, 0.3, 0, [100], { clock }), 100, read, ask), b = longRange(EXP, quotes(100, 0.3, 0, [100], { clock }), 100, read, ask + 3 * 3_600_000);
  assert.ok(a.ok && b.ok); near(a.range.vol, 0.3, 1e-4); assert.deepEqual(a, b);
  assert.match(readFileSync("server/longRange.ts", "utf8"), /chainPricingClock\(readMs, nowMs\)/);
});

test("a quote that cannot be read gives a reason, never a range", () => {
  const why = (q: RangeQuote[], spot: number | null = 100) => { const t = longRange(EXP, q, spot, NOW, NOW); return t.ok ? "ok" : t.why; };
  assert.match(why(quotes(100, 0.3), null), /no price/);
  assert.match(why([]), /two-sided quote/);
  assert.match(why(quotes(100, 0.3, 0, [120])), /near the price/);
  assert.match(why(quotes(100, 0.3, 0, [100], { width: 0.4 })), /two-sided quote/, "too wide");
  assert.match(why(quotes(100, 0.3).map((x) => ({ ...x, bid: 0 }))), /two-sided quote/);
  assert.match(why(quotes(100, 0.3, 0, [100]).filter((x) => x.side === "C")), /two-sided quote/);
  assert.match(why(quotes(140, 0.3, 0, [100])), /do not agree/);
  // An index date with both settlements: only one kind is read at a strike.
  const pm = quotes(100, 0.3, 0, [100]).map((x) => ({ ...x, style: "PM" as const })), am = quotes(100, 0.9, 0, [100]).map((x) => ({ ...x, style: "AM" as const }));
  for (const mix of [[...pm, ...am], [...am, ...pm], [pm[0], am[0], am[1], pm[1]]]) { const t = longRange(EXP, mix, 100, NOW, NOW); assert.ok(t.ok); near(t.range.vol, 0.3, 0.002); }
});

const book = () => { const b = newLongBook(); observeLong(b, { symbol: "NVDA", day: D, readMs: NOW, spot: 100, oiPosted: true, rows: [{ occ: "NVDA271217C00110000", type: "C", strike: 110, expiry: EXP, volume: 5000, oi: 100, bid: 9.9, ask: 10.1, last: 10, tradeMs: NOW - 1000 }] }); return b; };
const kept = (readMs = NOW): RangeBook => { const t = longRange(EXP, quotes(100, 0.3), 100, readMs, readMs); assert.ok(t.ok); return new Map([[rangeKey("NVDA", EXP), { range: t.range, why: null }]]); };

test("each position carries the range to its own expiry, by horizon in the Details; old or missing is said", () => {
  const r = longResponse(book(), { symbol: null, day: D, nowMs: NOW, ranges: kept() }), v = r.rows[0];
  assert.match(rangeText(v)!, /^priced range 7\d\.\d\d to 13\d$/);
  assert.match(longLine(v), /options priced about two closes in three between 7\d\.\d\d and 13\d by Dec 17, 2027, from a price of 100 and an at-the-money volatility of 30% a year, read Dec 28, 2026, 11:00 AM ET/);
  assert.match(horizonRanges(r.rows).join(), /^91–365 days, the range options price for each expiry followed: NVDA by Dec 17, 2027 7\d\.\d\d to 13\d\.$/);
  assert.ok(longDetailLines(r).some((l) => l.startsWith("Priced range: one standard deviation")));
  const none = longResponse(book(), { symbol: null, day: D, nowMs: NOW }).rows[0];
  assert.deepEqual([rangeText(none), none.range], ["priced range not read", null]);
  assert.match(longLine(none), /not read \(no chain holding this expiry has been read since it was followed\)/);
  // Read on an earlier day: the row itself carries the date.
  const next = longResponse(book(), { symbol: null, day: "2026-12-29", nowMs: etWallToEpochMs("2026-12-29", 600), ranges: kept() });
  assert.match(rangeText(next.rows[0])!, /^priced range 7\d\.\d\d to 13\d, read Dec 28, 2026$/);
  assert.match(horizonRanges(next.rows)[0], /, read Dec 28, 2026\.$/);
  const later = etWallToEpochMs("2027-01-05", 11 * 60), old = longResponse(book(), { symbol: null, day: "2027-01-05", nowMs: later, ranges: kept() }).rows[0];
  assert.equal(old.range, null); assert.match(old.rangeWhy!, /last read Dec 28, 2026/);
  for (const l of [...longDetailLines(r), longLine(v), LONG_FACE_NOTE]) assert.doesNotMatch(l, FLOW_BANNED, l);
  assert.ok(wordCount(`Long-dated positions inferred sample ${LONG_FACE_NOTE} Details`) <= CARD_WORD_BUDGET);
});

test("kept across a restart; settled expiries go", async () => {
  let db: LongDb; try { db = new (createRequire(import.meta.url)("better-sqlite3"))(":memory:"); } catch { db = new (await import("node:sqlite" as string)).DatabaseSync(":memory:") as LongDb; }
  initLongFlow(db);
  const k = [...kept().values()][0];
  saveRange(db, "NVDA", EXP, k, NOW); saveRange(db, "NVDA", "2028-01-21", { range: null, why: "x" }, NOW); saveRange(db, "NVDA", "2026-12-24", k, NOW);
  const back = loadRanges(db, D);
  assert.deepEqual([...back.keys()].sort(), [rangeKey("NVDA", EXP), rangeKey("NVDA", "2028-01-21")]);
  assert.deepEqual(back.get(rangeKey("NVDA", EXP)), k);
  assert.equal(back.get(rangeKey("NVDA", "2028-01-21"))!.why, "x");
});

test("no request of its own, and the sample shows the ranges as the live card would", () => {
  assert.doesNotMatch(readFileSync("server/longRange.ts", "utf8") + readFileSync("server/longFlow.ts", "utf8"), /getOptionChain|getQuote|from "\.\/schwab"/);
  const s = sampleLongFlow(null, NOW);
  assert.ok(s.rows.length >= 5); for (const v of s.rows) assert.ok(v.range && v.range.lo < v.range.spot && v.range.spot < v.range.hi, v.symbol);
  assert.ok(s.past.every((v) => v.range == null && v.rangeWhy == null), "a finished position has none");
});
