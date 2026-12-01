// Off-exchange price levels from the desk's own sampled last trades (owner request, 2026-12-01).
import test from "node:test";
import assert from "node:assert/strict";
import { isOffExchangeMic, offExchangeLevels, offExchangeBasis, priceStep, validPrint, OFF_EXCHANGE_MIN_PRINTS } from "../../shared/offExchange.ts";

const T = Date.parse("2026-11-30T15:00:00Z");
const p = (price: number, size: number, mic: string | null, i = 0) => ({ tradeMs: T + i * 1000, price, size, mic });

test("only FINRA reporting facilities count as off-exchange; exchanges and unknown codes do not", () => {
  for (const m of ["FINN", "FINC", "FINY", "XADF", "finn", " XADF "]) assert.equal(isOffExchangeMic(m), true, m);
  for (const m of ["XNAS", "XNYS", "ARCX", "BATS", "IEXG", "EDGX", "", null, undefined, "FINX", "toString"]) assert.equal(isOffExchangeMic(m as any), false, String(m));
});

test("levels: off-exchange dollars added up by price step, largest first; exchange trades never enter", () => {
  const prints = [
    p(171.9, 1000, "FINN", 1), p(172.2, 500, "FINY", 2),   // both round to 172: $171,900 + $86,100
    p(170.1, 1200, "XADF", 3),                              // 170: $204,120
    p(172.0, 90000, "XNAS", 4),                             // on an exchange: not counted, however large
    p(165.0, 100, "FINC", 5),                               // 165: $16,500
  ];
  const r = offExchangeLevels(prints, 3);
  assert.equal(r.step, 1);
  assert.deepEqual(r.levels.map((l) => l.price), [172, 170, 165]);
  assert.equal(r.levels[0].notional, 171.9 * 1000 + 172.2 * 500);
  assert.equal(r.levels[0].shares, 1500); assert.equal(r.levels[0].trades, 2);
  assert.equal(r.sample.prints, 5); assert.equal(r.sample.offExchangePrints, 4); assert.equal(r.sample.days, 1);
  assert.deepEqual(r.venues.find((v) => v.mic === "XNAS"), { mic: "XNAS", prints: 1, offExchange: false });
});

test("bad rows are dropped, not counted as zero; nothing off-exchange gives no levels and says so", () => {
  assert.equal(validPrint({ tradeMs: T, price: 10, size: 0 }), false);
  assert.equal(validPrint({ tradeMs: 0, price: 10, size: 5 }), false);
  assert.equal(validPrint({ tradeMs: T, price: NaN, size: 5 }), false);
  const r = offExchangeLevels([p(50, 100, "XNYS"), { tradeMs: T, price: 50, size: 0, mic: "FINN" }], 3);
  assert.deepEqual(r.levels, []); assert.equal(r.step, null);
  assert.equal(offExchangeBasis(r), "1 sampled trade, none carrying a FINRA facility code (FINN, FINC, FINY, XADF).");
  assert.match(offExchangeBasis(offExchangeLevels([])), /No trades have been sampled/);
});

test("the basis line gives the counts and says it is a sample; few prints are called too few", () => {
  const few = offExchangeLevels([p(94.4, 100, "FINN", 1), p(94.6, 100, "FINN", 2), p(95, 100, "XNAS", 3)]);
  assert.equal(few.step, 0.5);
  assert.deepEqual(few.levels.map((l) => l.price), [94.5]);
  const b = offExchangeBasis(few);
  assert.match(b, /^From 2 off-exchange trades the desk saw on 1 day, out of 3 trades sampled\. A sample of the tape \(one trade per quote read\), not all of it\. Too few to call a level \(under 30\)\.$/);
  const many = offExchangeLevels(Array.from({ length: OFF_EXCHANGE_MIN_PRINTS }, (_, i) => p(94.5, 100, "FINN", i + 1)));
  assert.ok(!/Too few/.test(offExchangeBasis(many)));
  assert.ok(!/will|should|expect|institution|smart money|bull|bear/i.test(b), "no forecast and no claim about who traded");
});

test("price steps", () => {
  assert.deepEqual([5, 19.99, 20, 94.58, 172, 733, 7345].map(priceStep), [0.25, 0.25, 0.5, 0.5, 1, 5, 10]);
});

test("the recorder samples fresh stock quotes only, keeps one row per trade, and the watch list is read in one request", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  const sch = read("server/schwab.ts");
  assert.match(sch, /if \(q\.quote && !meta\.freshness\?\.servedFromCache\) \{ const sym = origSym, block = q\.quote; import\("\.\/offExchangeStore"\)/, "a payload re-served from cache is not a new trade");
  assert.ok(!/^import .*offExchangeStore/m.test(sch), "the quote module does not open the database at import");
  const st = read("server/offExchangeStore.ts");
  assert.match(st, /PRIMARY KEY \(symbol, trade_ms, price, size\)/);
  assert.match(st, /INSERT OR IGNORE INTO sampled_prints/);
  assert.match(st, /const SYMBOL_OK = \/\^\[A-Z\]\[A-Z0-9\.\\-\\\/\]\{0,9\}\$\//, "no index, future or option symbol");
  const ok = /^[A-Z][A-Z0-9.\-\/]{0,9}$/;
  for (const s of ["SPY", "BRK/B", "BRK.B", "NVDA"]) assert.equal(ok.test(s), true, s);
  for (const s of ["$SPX", "/ES", "SPY   261204C00700000", "", "spy"]) assert.equal(ok.test(s), false, s);
  assert.match(st, /if \(reading \|\| !isSessionOpen\(\)\) return;/);
  assert.match(st, /getQuotes\(list, \{ restOnly: true \}\)/, "one batched REST read for the whole list: streamed tickers are sampled too");
  assert.match(st, /everyMs = 30_000/, "no faster than the quote read's own 30 s keep");
  assert.match(st, /if \(!isRegularSessionOpen\(row\.tradeMs as number\)\) return;/, "trades outside the regular session are not kept");
  assert.match(sch, /if \(!opts\?\.restOnly\) for \(const w of wireSymbols\)/);
  assert.match(read("client/src/components/OffExchangeCard.tsx"), /read about twice a minute while the market is open/);
  assert.match(st, /editionFromEnv\(\) === "demo"/);
  const rt = read("server/routes.ts");
  assert.match(rt, /app\.get\("\/api\/offexchange\/levels"/);
  assert.match(rt, /startOffExchangeSampler\(isRegularSessionOpen, schwabGetQuotes\)/);
});
