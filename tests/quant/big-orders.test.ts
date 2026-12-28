// Big orders (shared/bigOrders.ts, server/bigOrders.ts): the calculations, from fixtures worked by hand.
//
// Premium (size x price x 100), the side (shared/printSide.ts), DTE and its buckets, volume over open interest, the
// size and burst multiples against each contract's usual read, every structure's net, width, break-even and net delta,
// one order counted once across reads, the rotation's timing and request budget, and the whale gate run unchanged on
// the same fixtures (it is not altered by this read).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  BIG_UNIVERSE, bucketOf, coverageLine, flagRead, newMemory, nextRead, orderLine, premiumFloorFor, premiumOf, readPlan, requestsPerRead,
  rotationEveryMin, scanRateNow, bigDetailLines, APP_YIELD_AT, SCAN_BUDGET_PER_MIN, MAX_CONTRACTS_PER_REQUEST, packWindows, type BigRow, type ScanState,
} from "../../shared/bigOrders";
import { daysTo, FLOW_BANNED } from "../../shared/flowRead";
import { printSide } from "../../shared/printSide";
import { applyRead, type ContractRead } from "../../shared/contractBuild";
import { readStructures, structureLine, type LegPrint, type OiRecord } from "../../shared/structures";
import { sampleBigOrders } from "../../server/bigOrdersSample";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DAY = "2026-12-14";
const T0 = Date.parse("2026-12-14T16:00:00Z"); // 11:00 AM ET

const row = (o: Partial<BigRow> & { occ: string; added: number }): BigRow => ({
  type: "C", strike: 600, expiry: DAY, cum: o.added, first: false, oi: 10_000, last: 1, bid: 0.95, ask: 1, tradeMs: T0 - 1000, delta: 0.5, ...o,
});

// ── Premium, side, DTE ─────────────────────────────────────────────────────────────────────────────────────────
test("premium is size x price x 100, and the floor is $1M on index products and $250K on single names", () => {
  assert.equal(premiumOf(2400, 8.5), 2_040_000);
  assert.equal(premiumOf(1200, 2.1), 252_000);
  assert.equal(premiumOf(0, 5), 0);
  assert.equal(premiumOf(100, null), 0);
  for (const s of ["SPX", "$SPX", "SPY", "QQQ", "IWM", "NDX", "RUT", "VIX", "XSP", "DIA"]) assert.equal(premiumFloorFor(s), 1_000_000, s);
  for (const s of ["NVDA", "TSLA", "AAPL", "GME"]) assert.equal(premiumFloorFor(s), 250_000, s);
  const mem = newMemory();
  // SPY 5,000 @ 1.90 = $950K: under the index floor. NVDA 1,200 @ 2.10 = $252K: over the single-name floor.
  assert.equal(flagRead({ symbol: "SPY", day: DAY, readMs: T0, spot: 600, rows: [row({ occ: "SPY1", added: 5000, cum: 9000, last: 1.9 })], mem }).length, 0);
  const n = flagRead({ symbol: "NVDA", day: DAY, readMs: T0, spot: 140, rows: [row({ occ: "NVDA1", added: 1200, cum: 3000, last: 2.1 })], mem });
  assert.equal(n.length, 1);
  assert.equal(n[0].premium, 252_000);
  assert.deepEqual(n[0].rules.map((r) => r.id), ["premium"]);
});

test("side is the last trade against the quote at the read (printSide): at ask, at bid, between, no quote", () => {
  assert.equal(printSide({ bid: 1.8, ask: 1.9, last: 1.9 }), "ask");
  assert.equal(printSide({ bid: 1.8, ask: 1.9, last: 1.8 }), "bid");
  assert.equal(printSide({ bid: 1.8, ask: 1.9, last: 1.85 }), "between");
  assert.equal(printSide({ bid: 1.8, ask: 1.9, last: 1.88 }), "ask", "above the middle by more than a cent");
  assert.equal(printSide({ bid: null, ask: 1.9, last: 1.85 }), "noquote");
  const mem = newMemory();
  const [o] = flagRead({ symbol: "TSLA", day: DAY, readMs: T0, spot: 420, rows: [row({ occ: "TSLA1", added: 1500, last: 9.8, bid: 9.8, ask: 10.2 })], mem });
  assert.equal(o.side, "bid");
  assert.doesNotMatch(orderLine(o), /bull|bear|lean/i);
});

test("DTE is calendar days from the Eastern date; buckets within 7 | 8-30 | 31-90 | 91-365 | over a year at their edges", () => {
  assert.equal(daysTo("2026-12-14", DAY), 0);
  assert.equal(daysTo("2026-12-15", DAY), 1);
  assert.equal(daysTo("2027-01-13", DAY), 30);
  const edges: Array<[number, string]> = [[0, "0-7"], [1, "0-7"], [7, "0-7"], [8, "8-30"], [30, "8-30"], [31, "31-90"], [90, "31-90"], [91, "91-365"], [365, "91-365"], [366, "365+"], [900, "365+"]];
  for (const [d, b] of edges) assert.equal(bucketOf(d), b, `${d} days`);
  const mem = newMemory();
  const [o] = flagRead({ symbol: "AAPL", day: DAY, readMs: T0, spot: 246, rows: [row({ occ: "AAPL1", added: 2000, last: 2, expiry: "2027-01-13" })], mem });
  assert.equal(o.dte, 30);
  assert.equal(o.bucket, "8-30");
  // An expired contract is never flagged.
  assert.equal(flagRead({ symbol: "AAPL", day: DAY, readMs: T0, spot: 246, rows: [row({ occ: "AAPL2", added: 5000, last: 2, expiry: "2026-12-11" })], mem }).length, 0);
});

test("volume over open interest: 5x with at least 250 contracts, once a day; a new strike: OI 0 with size", () => {
  const mem = newMemory();
  // QQQ 500P: 12,000 on 2,000 = 6.0x, on the first read (a baseline: no premium or size flag, the day's volume as size).
  const first = flagRead({ symbol: "QQQ", day: DAY, readMs: T0, spot: 525, rows: [row({ occ: "QQQ1", type: "P", added: 0, cum: 12_000, first: true, oi: 2000, last: 14.2 })], mem });
  assert.equal(first.length, 1);
  assert.deepEqual(first[0].rules.map((r) => r.id), ["vol_oi"]);
  assert.match(first[0].rules[0].text, /6\.0× open interest \(12,000 on 2,000\)/);
  assert.equal(first[0].size, 12_000);
  assert.equal(first[0].premium, 17_040_000);
  // 4.9x is not enough; under 250 contracts is not enough.
  assert.equal(flagRead({ symbol: "QQQ", day: DAY, readMs: T0, spot: 525, rows: [row({ occ: "QQQ2", added: 0, cum: 4900, first: true, oi: 1000 })], mem }).length, 0);
  assert.equal(flagRead({ symbol: "QQQ", day: DAY, readMs: T0, spot: 525, rows: [row({ occ: "QQQ3", added: 0, cum: 240, first: true, oi: 10 })], mem }).length, 0);
  // Once a day: the next read of QQQ1 (still over 5x) does not flag it again for the same rule.
  assert.equal(flagRead({ symbol: "QQQ", day: DAY, readMs: T0 + 60_000, spot: 525, rows: [row({ occ: "QQQ1", added: 50, cum: 12_050, oi: 2000, last: 14.2 })], mem }).length, 0);
  // New strike.
  const ns = flagRead({ symbol: "AAPL", day: DAY, readMs: T0, spot: 246, rows: [row({ occ: "AAPL9", added: 0, cum: 1800, first: true, oi: 0, last: 3.45 })], mem });
  assert.deepEqual(ns[0].rules.map((r) => r.id), ["new_strike"]);
  assert.equal(flagRead({ symbol: "AAPL", day: DAY, readMs: T0, spot: 246, rows: [row({ occ: "AAPL8", added: 0, cum: 1800, first: true, oi: null })], mem }).length, 0, "OI not carried is not OI 0");
});

test("size and burst against the contract's usual read: the median of its other reads, at least three", () => {
  const mem = newMemory();
  const r = (k: number, added: number) => flagRead({ symbol: "META", day: DAY, readMs: T0 + k * 60_000, spot: 612, rows: [row({ occ: "META1", added, last: 0.5 })], mem });
  // Reads of 100, 120, 80 contracts: usual 100. Under three reads, no multiple.
  assert.equal(r(0, 100).length, 0);
  assert.equal(r(1, 120).length, 0);
  assert.equal(r(2, 400).length, 0, "two earlier reads: not measured");
  // Now earlier reads are 100, 120, 400: median 120. 700 / 120 = 5.8x: a burst.
  const b = r(3, 700);
  assert.equal(b.length, 1);
  assert.deepEqual(b[0].rules.map((x) => x.id), ["burst"]);
  assert.equal(Math.round(b[0].multiple! * 100) / 100, 5.83);
  // Earlier reads 100, 120, 400, 700: median (120 + 400) / 2 = 260. 2,600 / 260 = 10x: size.
  const s = r(4, 2600);
  assert.deepEqual(s[0].rules.map((x) => x.id), ["size"]);
  assert.equal(s[0].multiple, 10);
  assert.equal(s[0].hits, 2, "×2 today");
  // 240 contracts at 20x is under the 250 floor.
  const m2 = newMemory();
  for (let k = 0; k < 3; k++) flagRead({ symbol: "META", day: DAY, readMs: T0 + k, spot: 612, rows: [row({ occ: "META2", added: 12, last: 0.5 })], mem: m2 });
  assert.equal(flagRead({ symbol: "META", day: DAY, readMs: T0 + 9, spot: 612, rows: [row({ occ: "META2", added: 240, last: 0.5 })], mem: m2 }).length, 0);
});

test("one order counts once: a read adds only what traded since the last read, a repeated or older read adds nothing", () => {
  const seen = new Map<string, number>();
  const cr = (volume: number): ContractRead => ({ occ: "NVDA  261218C00145000", side: "C", expiry: "2026-12-18", strike: 145, volume, openInterest: 52_000, last: 2.1, bid: 2.05, ask: 2.1, tradeMs: T0 - 500, delta: 0.34 });
  const mem = newMemory();
  const flags = (ms: number, volume: number) => {
    const steps = applyRead(seen, [cr(volume)], ms);
    const rows: BigRow[] = steps.map((s) => ({ occ: s.occ, type: s.side, strike: s.strike, expiry: s.expiry, added: s.volume, cum: s.cum, first: s.baseline > 0 && s.volume === 0, oi: 52_000, last: s.last, bid: s.bid, ask: s.ask, tradeMs: s.tradeMs, delta: s.delta ?? null }));
    return flagRead({ symbol: "NVDA", day: DAY, readMs: ms, spot: 141, rows, mem });
  };
  assert.equal(flags(T0, 1000).length, 0, "the first read is a baseline");
  for (let k = 1; k <= 3; k++) flags(T0 + k * 60_000, 1000 + k * 90);
  const big = flags(T0 + 4 * 60_000, 1270 + 3000);
  assert.equal(big.length, 1);
  assert.equal(big[0].size, 3000);
  // The same chain served again (another module's read of the same moment), then an older, lower view: nothing.
  assert.equal(flags(T0 + 4 * 60_000 + 5_000, 4270).length, 0);
  assert.equal(flags(T0 + 4 * 60_000 + 6_000, 4100).length, 0);
  // The server stores one row per contract per read: the id is occ|read time (INSERT OR IGNORE on (day, id)).
  assert.equal(big[0].id, `NVDA  261218C00145000|${T0 + 4 * 60_000}`);
  const src = readFileSync(path.join(ROOT, "server/bigOrders.ts"), "utf8");
  assert.match(src, /INSERT OR IGNORE INTO big_orders/);
  assert.match(src, /PRIMARY KEY \(day, id\)/);
});

// ── Structures from the flags ──────────────────────────────────────────────────────────────────────────────────
const leg = (o: Partial<LegPrint> & { occ: string; strike: number; type: "C" | "P"; price: number; bid: number; ask: number; delta: number }): LegPrint => ({
  symbol: "SPY", expiry: DAY, basis: "read", at: T0, step: T0, tradeMs: T0 - 1000, contracts: 1000, multiple: 8, spot: 603, ...o,
});
const posted = (occs: string[]) => new Map<string, OiRecord[]>(occs.map((o) => [o, [{ day: DAY, oi: 5000 }]]));

test("structures: net, width, break-even and net delta of a debit vertical, a credit vertical and a calendar", () => {
  // 600C held at the ask 5.00, 610C written at the bid 1.50: paid 3.50, width 10, break-even 603.50, delta 0.55 - 0.25 = +0.30.
  const a = leg({ occ: "C600", strike: 600, type: "C", price: 5, bid: 4.95, ask: 5, delta: 0.55 });
  const b = leg({ occ: "C610", strike: 610, type: "C", price: 1.5, bid: 1.5, ask: 1.55, delta: 0.25, tradeMs: T0 - 700 });
  const v = readStructures({ prints: [a, b], posted: posted(["C600", "C610"]), today: DAY }).rows;
  assert.equal(v.length, 1);
  assert.equal(v[0].kind, "vertical");
  assert.equal(v[0].net, 3.5);
  assert.equal(v[0].width, 10);
  assert.deepEqual(v[0].breakEven, [603.5]);
  assert.equal(v[0].delta, 0.3);
  assert.equal(v[0].dollars, 350_000);
  // 590P written at the bid 4.00, 580P held at the ask 1.50: received 2.50, width 10, break-even 587.50,
  // delta (-0.20) - (-0.40) = +0.20.
  const c = leg({ occ: "P590", strike: 590, type: "P", price: 4, bid: 4, ask: 4.05, delta: -0.4 });
  const d = leg({ occ: "P580", strike: 580, type: "P", price: 1.5, bid: 1.45, ask: 1.5, delta: -0.2, tradeMs: T0 - 600 });
  const p = readStructures({ prints: [c, d], posted: posted(["P590", "P580"]), today: DAY }).rows[0];
  assert.equal(p.net, -2.5);
  assert.equal(p.width, 10);
  assert.deepEqual(p.breakEven, [587.5]);
  assert.equal(p.delta, 0.2);
  // The sample's calendar: NVDA 150C Jan 4 written at the bid 4.10, Jan 28 held at the ask 7.30: paid 3.20 a share,
  // $384K on 1,200; no break-even at one expiry; delta 0.41 - 0.33 = +0.08.
  const cal = sampleBigOrders(null, T0).structures.find((s) => s.kind === "calendar")!;
  assert.ok(cal, "the sample shows a calendar");
  assert.equal(cal.net, 3.2);
  assert.equal(cal.dollars, 384_000);
  assert.equal(cal.width, null);
  assert.deepEqual(cal.breakEven, []);
  assert.equal(cal.delta, 0.08);
  assert.notEqual(cal.legs[0].expiry, cal.legs[1].expiry);
  assert.match(structureLine(cal), /inferred calendar/);
});

// ── The scan: timing and budget ────────────────────────────────────────────────────────────────────────────────
test("rotation timing: minutes per pass = the rotation's requests over what the budget leaves after on-screen tickers", () => {
  const ten = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
  assert.equal(rotationEveryMin(ten, [], 5), 2);
  assert.equal(rotationEveryMin(ten, ["A", "B"], 5), 8 / 3, "two on screen: 8 tickers over 3 requests a minute");
  assert.equal(rotationEveryMin(ten, ten, 5), null, "the on-screen tickers use the whole budget");
  // Index products: the near window every read and the far window every fifth (1.2); SPY, SPX and QQQ near only (their
  // far windows are read by the flow collector).
  assert.equal(requestsPerRead("IWM"), 1.2);
  assert.equal(requestsPerRead("SPX"), 1);
  assert.equal(requestsPerRead("NVDA"), 1);
  assert.deepEqual(readPlan("IWM", 0).windows, [{ fromDte: 0, toDte: 30 }, { fromDte: 31, toDte: null }]);
  assert.deepEqual(readPlan("IWM", 1).windows, [{ fromDte: 0, toDte: 30 }]);
  assert.deepEqual(readPlan("$SPX", 0).windows, [{ fromDte: 0, toDte: 30 }]);
  assert.deepEqual(readPlan("NVDA", 3).windows, [{ fromDte: 0, toDte: null }], "a single name: every expiry in one request");
  // Today's numbers: about 230 tickers at 30 a minute with two on screen.
  const every = rotationEveryMin(BIG_UNIVERSE, ["SPY", "NVDA"])!;
  assert.ok(SCAN_BUDGET_PER_MIN <= 34, "no more than about a third of the desk's 100 a minute");
  assert.ok(every > 7 && every < 9.5, `pass time ${every.toFixed(1)} min`);
  assert.equal(new Set(BIG_UNIVERSE).size, BIG_UNIVERSE.length, "no ticker twice");
  assert.ok(BIG_UNIVERSE.length >= 150 && BIG_UNIVERSE.length <= 300);
});

test("sized reads: with the chain's shape known, no request holds more than 4,000 contracts, and every expiry is still read", () => {
  assert.equal(MAX_CONTRACTS_PER_REQUEST, 4000);
  // A single name with 24 expiries of 600 contracts (300 strikes, calls and puts): 14,400 in one request before.
  const big = Array.from({ length: 24 }, (_, i) => ({ dte: i * 7, contracts: 600 }));
  const w = readPlan("TSLA", 2, big).windows;
  assert.equal(w.length, 4, JSON.stringify(w));
  assert.deepEqual(w[0], { fromDte: 0, toDte: 35 }, "six expiries (0 to 35 days, 3,600 contracts): the seventh would pass 4,000");
  assert.equal(w[w.length - 1].toDte, null, "the last window runs to the last expiry, so a newly listed one is read");
  for (let i = 1; i < w.length; i++) assert.equal(w[i].fromDte, (w[i - 1].toDte as number) + 1, "windows meet, none skipped");
  for (const x of w) {
    const n = big.filter((e) => e.dte >= x.fromDte && (x.toDte == null || e.dte <= x.toDte)).reduce((a, e) => a + e.contracts, 0);
    assert.ok(n <= MAX_CONTRACTS_PER_REQUEST, `${JSON.stringify(x)}: ${n}`);
  }
  // A small chain stays one request; one expiry over the cap is a window of its own.
  assert.deepEqual(readPlan("ABNB", 0, [{ dte: 3, contracts: 200 }, { dte: 10, contracts: 300 }]).windows, [{ fromDte: 0, toDte: null }]);
  assert.deepEqual(packWindows([{ dte: 0, contracts: 5000 }, { dte: 1, contracts: 100 }], 0, null), [{ fromDte: 0, toDte: 0 }, { fromDte: 1, toDte: null }]);
  // An index product: the near window in pieces every read, the far window (every fifth read) in pieces too.
  const spx = Array.from({ length: 60 }, (_, i) => ({ dte: i < 22 ? i : 30 + (i - 21) * 20, contracts: 600 }));
  const near = readPlan("SPX", 1, spx).windows;
  assert.equal(near[0].fromDte, 0);
  assert.equal(near[near.length - 1].toDte, 30);
  assert.ok(near.length >= 3);
  const iwm = readPlan("IWM", 0, spx).windows;
  assert.equal(iwm[iwm.length - 1].toDte, null);
  assert.ok(requestsPerRead("IWM", spx) > requestsPerRead("IWM", null), "the budget counts the extra requests");
  // Without a shape (first read after a restart) the plan is as before.
  assert.deepEqual(readPlan("NVDA", 3, null).windows, [{ fromDte: 0, toDte: null }]);
  // The pass time uses the sized plans: more requests per ticker, a longer pass.
  const shapeOf = (s: string) => (s === "TSLA" ? big : null);
  assert.ok(rotationEveryMin(["TSLA", "AAPL"], [], 5, shapeOf)! > rotationEveryMin(["TSLA", "AAPL"], [], 5)!);
});

test("next read: on-screen tickers first each minute, then the rotation in order, within the budget, yielding to the screens", () => {
  const st: ScanState = { sent: [], lastRead: new Map(), cursor: 0 };
  const base = { universe: ["AAA", "BBB", "CCC"], onScreen: ["ZZZ"], appLastMin: 10, readsToday: () => 1 };
  const p1 = nextRead(st, { ...base, nowMs: T0 })!;
  assert.equal(p1.symbol, "ZZZ", "on screen first");
  st.lastRead.set("ZZZ", T0);
  assert.equal(nextRead(st, { ...base, nowMs: T0 + 1000 })!.symbol, "AAA");
  assert.equal(nextRead(st, { ...base, nowMs: T0 + 2000 })!.symbol, "BBB");
  assert.equal(nextRead(st, { ...base, nowMs: T0 + 60_000 })!.symbol, "ZZZ", "a minute later the on-screen ticker again");
  st.lastRead.set("ZZZ", T0 + 60_000);
  assert.equal(nextRead(st, { ...base, nowMs: T0 + 61_000 })!.symbol, "CCC");
  assert.equal(nextRead(st, { ...base, nowMs: T0 + 62_000 })!.symbol, "AAA", "the rotation wraps");
  // The budget: 30 requests in the last minute stops the scanner; a read that would take the desk past APP_YIELD_AT (70,
  // 15 under the background cap of 85) waits too.
  const full: ScanState = { sent: Array.from({ length: SCAN_BUDGET_PER_MIN }, (_, i) => T0 - 50_000 + i), lastRead: new Map(), cursor: 0 };
  assert.equal(nextRead(full, { ...base, nowMs: T0 }), null);
  assert.ok(nextRead(full, { ...base, nowMs: T0 + 11_000 }), "the oldest requests left the minute");
  assert.equal(nextRead({ sent: [], lastRead: new Map(), cursor: 0 }, { ...base, nowMs: T0, appLastMin: APP_YIELD_AT }), null);
  assert.ok(nextRead({ sent: [], lastRead: new Map(), cursor: 0 }, { ...base, nowMs: T0, appLastMin: APP_YIELD_AT - 1 }));
  // The usable rate: the Dec 3, 2026 live load was 67 requests a minute without the scanner, leaving 70 - 67 = 3.
  assert.equal(scanRateNow(67, 0), 3);
  assert.equal(scanRateNow(67 + 3, 3), 3);
  assert.equal(scanRateNow(30, 0), 30, "capped at the budget");
  assert.equal(scanRateNow(null, 0), 30);
  assert.equal(scanRateNow(85, 0), 0);
  assert.equal(scanRateNow(40, 0), 30);
  assert.equal(scanRateNow(50, 0), 20);
  const at18 = rotationEveryMin(BIG_UNIVERSE, ["SPY", "NVDA"], 18)!;
  assert.ok(at18 > 13 && at18 < 15.5, `pass at 18 a minute: ${at18.toFixed(1)} min`);
});

// ── The sample (the scan check reads it) ───────────────────────────────────────────────────────────────────────
test("the sample: every DTE bucket, an order at the bid, a spread across expiries, the coverage line, house words", () => {
  const r = sampleBigOrders(null, T0);
  const buckets = new Set(r.rows.map((o) => o.bucket));
  for (const b of ["0-7", "8-30", "31-90", "91-365", "365+"]) assert.ok(buckets.has(b as any), `bucket ${b}`);
  assert.ok(r.rows.some((o) => o.dte === 0), "a same-day order");
  assert.ok(r.rows.some((o) => o.side === "bid" && o.premium >= 1_000_000), "a $1M+ order at the bid");
  assert.ok(r.rows.some((o) => o.hits > 1), "a repeat");
  assert.ok(r.last && r.last.rows.some((o) => o.oiNext && o.oiNext.change != null), "the next day's OI");
  assert.ok(r.structures.some((s) => s.face && s.legs[0].expiry !== s.legs[1].expiry), "a spread across expiries on the face");
  for (let i = 1; i < r.rows.length; i++) assert.ok(r.rows[i - 1].premium >= r.rows[i].premium, "ranked by premium");
  assert.match(coverageLine(r.coverage, true), /^Sample data\. Read on every expiry today: \d+ of \d+ list tickers; each ticker read every \d+ min; on-screen tickers every 1 min; last full pass \d+:\d\d [AP]M ET\.$/);
  const text = [...bigDetailLines(r), ...r.rows.map(orderLine), ...r.structures.map(structureLine)].join("\n");
  assert.equal(text.match(FLOW_BANNED), null, `banned word: ${text.match(FLOW_BANNED)?.[0]}`);
  assert.doesNotMatch(text, /bullish|bearish/i);
});

// ── Framework wiring ───────────────────────────────────────────────────────────────────────────────────────────
test("one registry entry, a market panel with no chain of its own; Active Flow carries the card; the doc section exists", () => {
  const wp = readFileSync(path.join(ROOT, "shared/workspacePanels.ts"), "utf8");
  assert.equal((wp.match(/P\("flow-big-orders"/g) ?? []).length, 1);
  assert.match(wp, /P\("flow-big-orders", "Big orders", "market", false,/);
  assert.equal((readFileSync(path.join(ROOT, "client/src/workspace/registry.tsx"), "utf8").match(/"flow-big-orders": panel\(/g) ?? []).length, 1);
  assert.match(readFileSync(path.join(ROOT, "client/src/components/ActiveFlowSection.tsx"), "utf8"), /data-card="chart-flow-big-orders"/);
  assert.match(readFileSync(path.join(ROOT, "docs/HMDI_FRAMEWORK.md"), "utf8"), /## \d+\. Big orders and structures/);
  // The observer hook runs inside the chain observer, so no chain is read twice for it.
  assert.match(readFileSync(path.join(ROOT, "server/contractVolume.ts"), "utf8"), /observeBigOrders\(symbol, asOfMs, steps, flatRows, spot, oiPosted\)/);
});

// ── The whale gate, unchanged ──────────────────────────────────────────────────────────────────────────────────
type Gate = { isWhale: (c: any, s?: any) => { whale: boolean; reason: string } };
let gate: Gate;
let tmpDir: string;
before(async () => {
  const engine = readFileSync(path.join(ROOT, "server/flowAlertEngine.ts"), "utf8");
  const start = engine.indexOf("export function gateInputs("), end = engine.indexOf("// ─── Per-ticker scan");
  assert.ok(start > 0 && end > start);
  const mod = [
    `import { getFlowConfig } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "server/flowConfig.ts")).href)};`,
    `import { askSideRead } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "server/flowAttribution.ts")).href)};`,
    "type SchwabFlowContract = any; type FlowSummary = any;",
    engine.slice(start, end),
  ].join("\n");
  tmpDir = mkdtempSync(path.join(os.tmpdir(), "big-orders-gate-"));
  const file = path.join(tmpDir, "gate.ts");
  writeFileSync(file, mod);
  gate = (await import(pathToFileURL(file).href)) as Gate;
});
after(() => { try { rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ } });

test("the whale gate is unchanged: constants as locked, and the same fixtures give the same answers as before", () => {
  const engine = readFileSync(path.join(ROOT, "server/flowAlertEngine.ts"), "utf8");
  assert.match(engine, /export const WHALE_PREMIUM_FLOOR = 2_500_000;/);
  assert.match(engine, /export const WHALE_VOL_OI_RATIO {2}= 15;/);
  assert.match(engine, /export const WHALE_MIN_DTE {7}= 1;/);
  assert.match(engine, /export const WHALE_MAX_DTE {7}= 3;/);
  assert.match(engine, /export const WHALE_REQUIRED_TAG {2}= "ABOVE_ASK";/);
  assert.match(engine, /maxDte: Math\.max\(1, getFlowConfig\(\)\.maxDte\)/, "the whale scan still pulls its own window");
  const c = (o: Record<string, unknown>) => ({ occ: "X", type: "C", strike: 600, expiration: "2026-12-16", dte: 2, volume: 20_000, openInterest: 1000, volOiRatio: 20, isNewStrike: false, notional: 3_000_000, tag: "ABOVE_ASK", sentiment: "", delta: 0.4, ...o });
  // The sample's big orders, as whale-gate inputs: none passes (0DTE, at the bid, 21 days, $630K...), while a 2-day
  // $3M above-ask contract at 20x does, exactly as before this read existed.
  assert.equal(gate.isWhale(c({})).whale, true);
  assert.match(gate.isWhale(c({ dte: 0 })).reason, /dte=0 < min 1/);
  assert.match(gate.isWhale(c({ tag: "AT_BID" })).reason, /not ask-side/);
  assert.match(gate.isWhale(c({ dte: 21 })).reason, /dte=21 > max 3/);
  assert.match(gate.isWhale(c({ notional: 630_000 })).reason, /premium \$630K < \$2\.50M/);
  assert.match(gate.isWhale(c({ volOiRatio: 6 })).reason, /volume 6\.0x open interest < 15x/);
  for (const o of sampleBigOrders(null, T0).rows) {
    const r = gate.isWhale(c({ dte: o.dte, notional: o.premium, tag: o.side === "ask" ? "ABOVE_ASK" : o.side === "bid" ? "AT_BID" : "MID", volOiRatio: o.oi ? o.cum / o.oi : 0, openInterest: o.oi ?? 0, isNewStrike: o.oi === 0, delta: o.delta ?? 0 }));
    assert.equal(r.whale, false, `${orderLine(o)}: ${r.reason}`);
  }
});

// Owner review, Dec 20, 2026 (R-S6, R-C8, R-W5): the biggest orders and structures per horizon.
test("horizons are the DTE filter's ranges with the same labels; biggest first in each, every horizon kept, spans dated", async () => {
  const { byHorizon, horizonOf, horizonSpan, HORIZONS, DTE_BUCKETS, BUCKET_LABEL } = await import("../../shared/bigOrders.ts");
  assert.deepEqual(HORIZONS.map((h) => h.label), ["Within 7 days", "8–30 days", "31–90 days", "91–365 days", "Over a year"]);
  assert.deepEqual(HORIZONS.map((h) => h.id), DTE_BUCKETS, "one set of ranges for the filter and the groups");
  for (const h of HORIZONS) assert.equal(BUCKET_LABEL[h.id], h.label);
  // At 31 days the filter and the groups agree (they disagreed before: "This month" ran to 31, the filter's 8-30 did not).
  assert.deepEqual([0, 7, 8, 30, 31, 90, 91, 365, 366, 900].map(horizonOf), ["0-7", "0-7", "8-30", "8-30", "31-90", "31-90", "91-365", "91-365", "365+", "365+"]);
  for (const d of [0, 7, 8, 30, 31, 90, 91, 365, 366]) assert.equal(horizonOf(d), bucketOf(d), `${d} days`);
  const day = "2026-12-20";
  assert.equal(horizonSpan("0-7", day), "Dec 20, 2026 – Dec 27, 2026");
  assert.equal(horizonSpan("8-30", day), "Dec 28, 2026 – Jan 19, 2027");
  assert.equal(horizonSpan("365+", day), "after Dec 20, 2027");
  const o = (id: string, dte: number, premium: number) => ({ id, occ: id, dte, premium, readMs: 0 }) as any;
  const leg = (expiry: string) => ({ expiry });
  const g = byHorizon([o("a", 2, 1e6), o("b", 5, 4e6), o("c", 400, 3e8), o("d", 40, 2e6), o("e", 3, 2e6), o("f", 6, 3e6)],
    [{ legs: [leg("2026-12-24"), leg("2027-01-15")], dollars: 5e5 }, { legs: [leg("2028-12-15"), leg("2028-12-15")], dollars: 9e6 }], day, 3);
  assert.deepEqual(g.map((x) => [x.id, x.count, x.orders.map((y) => y.id).join("")]), [["0-7", 4, "bfe"], ["8-30", 0, ""], ["31-90", 1, "d"], ["91-365", 0, ""], ["365+", 1, "c"]]);
  assert.equal(g[0].premium, 10e6, "the horizon's dollars count every order in it, not only the three shown");
  assert.equal(g[1].structures.length, 1, "a calendar goes by its latest leg (Jan 15, 2027: 26 days)");
  assert.equal(g[4].structures[0].dollars, 9e6, "a two-year vertical sits over a year");
  // One row per contract in a horizon: a contract read twice shows once (its largest read), counted twice.
  const two = byHorizon([{ ...o("x1", 0, 5e6), occ: "SPXW 261220C06050000" }, { ...o("x2", 0, 3e6), occ: "SPXW 261220C06050000" }], [], day, 3);
  assert.deepEqual(two[0].orders.map((y) => y.id), ["x1"]);
  assert.equal(two[0].count, 2);
});

test("the sample on a day with no session is the last session's, so its same-day orders stay 0DTE", () => {
  const sun = Date.UTC(2026, 11, 21, 2, 30); // Sunday, Dec 20, 2026, 9:30 PM ET
  const r = sampleBigOrders(null, sun);
  assert.equal(r.day, "2026-12-18");
  assert.ok(r.rows.some((o) => o.dte === 0), JSON.stringify(r.rows.map((o) => o.dte)));
  assert.ok(r.rows.some((o) => o.bucket === "31-90" || o.bucket === "91-365" || o.bucket === "365+"));
});
