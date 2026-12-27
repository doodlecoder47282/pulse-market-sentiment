// tests/quant/priced-paths.test.ts: Upper, Base and Lower from option prices for SPX, SPY, QQQ, IWM, NDX and VIX (R-M3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext.ts";
import { PATHS_COST, PATHS_DETAIL_LABEL, PATHS_LINE, PATHS_NAME, PATH_HOLD_MS, PATH_SYMBOLS, figureMark, marksFromBands, marksFromExpiries, notReadPath, pathPct, pathPx, pathsReadLine, pathsWhyLine } from "../../shared/pricedPaths.ts";

const band = (day: number, w: number, mid = 100) => ({ day, date: `2026-12-${22 + day}`, q10: mid - 2 * w, q25: mid - w, q50: mid, q75: mid + w, q90: mid + 2 * w });

test("the paths are the 25th, 50th and 75th marks of the priced distribution, session by session", () => {
  const m = marksFromBands([band(1, 1), band(2, 1.5), { ...band(3, 2), q25: NaN }]);
  assert.deepEqual(m.map((x) => [x.day, x.lower, x.base, x.upper, x.low80, x.high80]), [[1, 99, 100, 101, 98, 102], [2, 98.5, 100, 101.5, 97, 103]]);
  assert.equal(figureMark(m)?.day, 2); assert.equal(figureMark([])?.day, undefined);
  assert.equal(figureMark(marksFromBands([band(7, 1)]))?.day, 7, "the first mark when all are later");
});

// Undiscounted Black prices on a futures price, as VIX options are priced.
const N = (z: number) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI), p = 1 - d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z >= 0 ? p : 1 - p; };
const quotes = (F: number, sd: number) => Array.from({ length: 45 }, (_, k) => 8 + k).map((K) => { const d1 = (Math.log(F / K) + sd * sd / 2) / sd, c = F * N(d1) - K * N(d1 - sd); return { strike: K, callMid: c > 0.02 ? c : null, putMid: c - F + K > 0.02 ? c - F + K : null }; });

test("VIX is read from each expiry's own prices: Base goes to the futures, not flat at the VIX now", () => {
  const r = marksFromExpiries([{ expiry: "2027-01-06", quotes: quotes(17.5, 0.25) }, { expiry: "2026-12-30", quotes: quotes(16, 0.18) }], "2026-12-22");
  assert.equal(r.why, null); assert.deepEqual(r.marks.map((m) => m.date), ["2026-12-30", "2027-01-06"]);
  assert.ok(r.marks[0].base > 15 && r.marks[1].base > 16.5 && r.marks[1].base > r.marks[0].base, JSON.stringify(r.marks));
  for (const m of r.marks) assert.ok(m.lower < m.base && m.base < m.upper);
  assert.ok(r.marks[0].day === 5 && r.marks[1].day === 9, r.marks.map((m) => m.day).join());
});

test("a symbol with nothing usable is not read, with why, and never a guess", () => {
  assert.deepEqual(marksFromExpiries([], "2026-12-22"), { marks: [], why: "no usable option prices came back" });
  const thin = marksFromExpiries([{ expiry: "2026-12-30", quotes: quotes(16, 0.18).slice(0, 3) }], "2026-12-22");
  assert.equal(thin.marks.length, 0); assert.match(thin.why!, /^the Dec 30, 2026 expiry/);
  assert.deepEqual(notReadPath("NDX", "x").marks, []);
  const src = readFileSync(new URL("../../server/pricedPaths.ts", import.meta.url), "utf8");
  assert.match(src, /if \(r\.sigmaSource !== "atm_iv_term"\) return notReadPath/, "a width from past trading is not called priced");
});

test("the words: priced, not forecast; the cost is said; the reads are background ones that give way", () => {
  assert.deepEqual(PATH_SYMBOLS.map((s) => s.name), ["SPX", "SPY", "QQQ", "IWM", "NDX", "VIX"]);
  assert.match(PATHS_LINE, /^Priced paths, not forecasts/); assert.ok(PATHS_LINE.split(/\s+/).length <= 25);
  assert.match(PATHS_COST, new RegExp(`at most 6 every ${PATH_HOLD_MS / 60_000} minutes`));
  const src = readFileSync(new URL("../../server/pricedPaths.ts", import.meta.url), "utf8");
  assert.match(src, /schwabRequestContext\.run\(\{ interactive: false/); assert.match(src, /requestsLastMinute\(\) > PATH_YIELD_AT/);
  const card = readFileSync(new URL("../../client/src/components/StockProjectionCard.tsx", import.meta.url), "utf8");
  for (const t of [card, PATHS_LINE, PATHS_COST]) assert.ok(!/\b(buy|sell|target|bias)\b/i.test(t.replace(/^\s*\/\/.*$/gm, "").replaceAll("e.target.value", "")));
  assert.equal(pathPx(7446.4, 7446), "7,446"); assert.equal(pathPct(101.4, 100), "+1.4%"); assert.equal(pathPct(98, 100), "-2.0%");
});

test("the face stays within 40 words in every state, and a cut reason is whole in the Details", () => {
  // The words the card always shows: its heading, its Show button and the closed Details row (QuickDetails).
  const face = (line: string, state: string) => wordCount(`Priced paths · SPX ${line} Show ${state} More detail · ${PATHS_DETAIL_LABEL}`);
  const mark = { day: 5, date: "2026-12-29", lower: 7300, base: 7446, upper: 7600 };
  for (const six of [true, false]) for (const stale of [true, false]) for (const candles of [true, false]) {
    const n = face(PATHS_LINE, pathsReadLine({ six, mark, spot: 7446, readAt: "4:00 PM ET", stale, candles }));
    assert.ok(n <= CARD_WORD_BUDGET, `six ${six}, stale ${stale}, candles ${candles}: ${n} words`);
  }
  const long = Array.from({ length: 60 }, () => "word").join(" ");
  assert.ok(face(`${PATHS_NAME}.`, pathsWhyLine("VIX", long)) <= CARD_WORD_BUDGET);
  assert.match(pathsWhyLine("VIX", long), /word…$/);
  assert.equal(pathsWhyLine("VIX", "no VIX price came with its option chain"), "VIX not read: no VIX price came with its option chain.");
  const card = readFileSync(new URL("../../client/src/components/StockProjectionCard.tsx", import.meta.url), "utf8");
  assert.match(card, /label=\{PATHS_DETAIL_LABEL\}/); assert.match(card, /pathsReadLine\(/); assert.match(card, /pathsWhyLine\(symbol, /);
  assert.match(card, /data-testid="stock-projection-why">\{symbol\}: not read, \{why\}/);
});
