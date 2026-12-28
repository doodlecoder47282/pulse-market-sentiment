// tests/quant/priced-paths.test.ts: Upper, Base and Lower from option prices for SPX, SPY, QQQ, IWM, NDX and VIX (R-M3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext.ts";
import { MARK_NAME, PATHS_COST, PATHS_DETAIL_LABEL, PATHS_NAME, PATH_HOLD_CLOSED_MS, PATH_HOLD_MS, PATH_SYMBOLS, PATH_YIELD_AT, PROJECTION_CHAIN_READS, WAIT_WHY, expiryQuotes, figureMark, marksFromBands, marksFromExpiries, notReadPath, pathPct, pathPx, pathsLine, pathsReadLine, pathsWhyLine, type PricedPath } from "../../shared/pricedPaths.ts";
import { createPathsReader } from "../../server/pricedPathsReader.ts";
import { demoChain } from "../../server/demoMarket.ts";
import { chainLadderSegments, chainStrikePlan } from "../../server/schwabDataPolicy.ts";
import { coneBandsFromVariance } from "../../server/tickerConeMath.ts";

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
  const r = marksFromExpiries([{ expiry: "2027-01-06", quotes: quotes(17.5, 0.25) }, { expiry: "2026-12-30", quotes: quotes(16, 0.18) }], { today: "2026-12-22" });
  assert.equal(r.why, null); assert.deepEqual(r.marks.map((m) => m.date), ["2026-12-30", "2027-01-06"]);
  assert.ok(r.marks[0].base > 15 && r.marks[1].base > 16.5 && r.marks[1].base > r.marks[0].base, JSON.stringify(r.marks));
  for (const m of r.marks) assert.ok(m.lower < m.base && m.base < m.upper);
  assert.ok(r.marks[0].day === 5 && r.marks[1].day === 9, r.marks.map((m) => m.day).join());
});

test("a symbol with nothing usable is not read, with why, and never a guess", () => {
  assert.deepEqual(marksFromExpiries([], { today: "2026-12-22" }), { marks: [], why: "no usable option prices came back" });
  const thin = marksFromExpiries([{ expiry: "2026-12-30", quotes: quotes(16, 0.18).slice(0, 3) }], { today: "2026-12-22" });
  assert.equal(thin.marks.length, 0); assert.match(thin.why!, /^the Dec 30, 2026 expiry/);
  assert.deepEqual(notReadPath("NDX", "x").marks, []);
});

// A settlement distribution worked by hand: the chance of settling on each strike, more of it far below than far above.
const SKEW: Array<[number, number]> = [[70, 0.05], [75, 0.05], [80, 0.05], [85, 0.10], [90, 0.10], [95, 0.15], [100, 0.20], [105, 0.20], [110, 0.08], [115, 0.02]];
const contract = (mid: number, type = "P") => ({ bid: mid - 0.01, ask: mid + 0.01, settlementType: type });
function skewChain(key: string) {
  const call: any = {}, put: any = {};
  for (const [K] of SKEW) {
    const c = SKEW.reduce((v, [s, p]) => v + p * Math.max(0, s - K), 0), q = SKEW.reduce((v, [s, p]) => v + p * Math.max(0, K - s), 0);
    // A contract of the same date that settles at the open sits beside each, priced as nonsense: it must not be read.
    if (c > 0.02) call[K] = [contract(c), contract(c + 9, "A")];
    if (q > 0.02) put[K] = [contract(q), contract(q + 9, "A")];
  }
  return { callExpDateMap: { [key]: call }, putExpDateMap: { [key]: put } };
}
test("a skewed chain, worked by hand: the lines are its own 1 in 4 marks, not a symmetric width", () => {
  // Up to and including 85: 5 + 5 + 5 + 10 = 25%, so the bottom line is midway from 85 to 90. Up to 95: 50%, midway from
  // 95 to 100. Up to 100: 70%; the last 5 of the 20 points on 105 (102.5 to 107.5) are a quarter of the way in.
  const quotes = expiryQuotes(skewChain("2026-12-29:7"), (c) => c.settlementType === "P");
  const { marks, why } = marksFromExpiries(quotes, { today: "2026-12-22", spot: 95 });
  assert.equal(why, null);
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.02, `${a} is not ${b}`);
  near(marks[0].lower, 87.5); near(marks[0].base, 97.5); near(marks[0].upper, 103.75);
  // The distribution those marks came from, summed directly: 1 in 4 below, half below, 1 in 4 above (its bucket shared out).
  const below = (x: number) => SKEW.reduce((v, [s, p]) => v + p * Math.min(1, Math.max(0, (x - (s - 2.5)) / 5)), 0);
  near(below(marks[0].lower), 0.25); near(below(marks[0].base), 0.5); near(1 - below(marks[0].upper), 0.25);
  // The old reading, a symmetric width around the price now, puts far more than 1 in 4 on one side.
  const b = coneBandsFromVariance(95, 0.115 ** 2, 5, 10);
  assert.ok(Math.abs((1 - below(b.q75)) - 0.25) > 0.05, "the test's chain does tell the two apart");
});

test("today's own expiry counts until the close, each session has its own number, and only the sessions drawn are read", () => {
  const all = ["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-28"].map((d) => expiryQuotes(skewChain(`${d}:1`), (c) => c.settlementType === "P")[0]);
  const days = (o: any) => marksFromExpiries(all, { today: "2026-12-22", spot: 95, ...o }).marks.map((m) => `${m.date.slice(8)}:${m.day}`).join(" ");
  assert.equal(days({ todayCounts: true }), "22:1 23:2 24:3 28:4");
  assert.equal(days({ todayCounts: false }), "23:1 24:2 28:3");
  assert.equal(days({ todayCounts: true, maxDay: 2 }), "22:1 23:2");
});

test("from a weekend or a holiday the next session is 1 and the fifth close is the fifth", () => {
  const dates = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-04", "2027-01-05"];
  const all = dates.map((d) => expiryQuotes(skewChain(`${d}:1`), (c) => c.settlementType === "P")[0]);
  // The evening before the holiday, Christmas Day, Saturday and Sunday all look ahead to the same sessions.
  for (const today of ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]) {
    const { marks } = marksFromExpiries(all, { today, spot: 95 });
    assert.deepEqual(marks.map((m) => m.day), [1, 2, 3, 4, 5, 6], today);
    assert.equal(figureMark(marks)?.date, "2027-01-04", today);
  }
  assert.deepEqual(marksFromExpiries(all, { today: "2026-12-28", spot: 95, todayCounts: true }).marks.map((m) => m.day), [1, 2, 3, 4, 5, 6]);
});

test("the one read per symbol reaches the lines: the five others on the sample market, open and closed", () => {
  for (const [now, today, to] of [[Date.UTC(2026, 11, 22, 18, 0), "2026-12-22", "2027-01-07"], [Date.UTC(2026, 11, 27, 18, 0), "2026-12-27", "2027-01-11"]] as const) for (const symbol of ["$SPX", "SPY", "QQQ", "IWM", "$NDX"]) {
    const spot = demoChain({ symbol, strikeCount: 4, fromDate: today, toDate: to }, now)?.underlying?.last;
    const plan = chainStrikePlan({ symbol, spot, dteMax: 16, atmIv: 0.12, coverage: "wing25" });
    const chain = demoChain({ symbol, strikeCount: plan.strikeCount, fromDate: today, toDate: to }, now);
    const { marks, why } = marksFromExpiries(expiryQuotes(chain), { today, spot, todayCounts: today === "2026-12-22", maxDay: 10 });
    assert.ok(marks.length >= 5 && marks[marks.length - 1].day >= 8, `${symbol} on ${today}: ${marks.length} marks, ${why}`);
    assert.ok(marks.every((m, i) => i === 0 || m.day > marks[i - 1].day), `${symbol} on ${today}: two marks on one session, ${marks.map((m) => m.day)}`);
    for (const m of marks) assert.ok(m.lower < m.base && m.base < m.upper, `${symbol} ${JSON.stringify(m)}`);
  }
});

const okPath = (name: string): PricedPath => ({ name, state: "ok", reason: null, spot: 1, priceAsOfMs: 0, stale: false, lastSession: false, marks: [], from: "each expiry's option prices" });
test("the schedule: only the failed symbol is asked again early, and no read starts while the screens are busy", async () => {
  let now = 1_000_000, used = 0, fail = "IWM";
  const asked: string[] = [];
  const get = createPathsReader({ read: async (s) => { asked.push(s.name); used++; if (s.name === fail) throw new Error("no chain"); return okPath(s.name); }, used: () => used, holdMs: () => PATH_HOLD_CLOSED_MS, now: () => now });
  const settle = () => new Promise((r) => setTimeout(r, 30));
  // The first read after a start, with the screens busy: nothing is asked, and the reason is said.
  used = PATH_YIELD_AT + 1;
  const first = await get();
  assert.deepEqual([asked.length, first.putOff, first.paths[0].reason], [0, true, WAIT_WHY]);
  used = 0;
  const r = await get();
  assert.deepEqual(asked, ["SPX", "SPY", "QQQ", "IWM", "NDX", "VIX"]);
  assert.deepEqual([r.putOff, r.paths.filter((p) => p.state !== "ok").map((p) => p.name)], [false, ["IWM"]]);
  // Two minutes on, market closed: IWM alone.
  asked.length = 0; now += PATH_HOLD_MS; await get(); await settle();
  assert.deepEqual(asked, ["IWM"]);
  asked.length = 0; fail = ""; now += PATH_HOLD_MS; await get(); await settle();
  assert.deepEqual(asked, ["IWM"]);
  asked.length = 0; now += PATH_HOLD_MS; await get(); await settle();
  assert.deepEqual(asked, [], "all six read: none is due before the closed hold");
  // The allowance runs out part way: the rest wait, and are asked later, not the ones already read.
  now += PATH_HOLD_CLOSED_MS; used = PATH_YIELD_AT - 1; asked.length = 0; await get(); await settle();
  assert.deepEqual(asked, ["SPX", "SPY"]);
  used = 0; asked.length = 0; await get(); await settle();
  assert.deepEqual(asked, ["QQQ", "IWM", "NDX", "VIX"]);
});

test("the words: priced, not forecast; 1 in 4 only from a symbol's own strikes; the cost is said", () => {
  assert.deepEqual(PATH_SYMBOLS.map((s) => s.name), ["SPX", "SPY", "QQQ", "IWM", "NDX", "VIX"]);
  const own = pathsLine({ name: "SPX", from: "each expiry's option prices" }), vix = pathsLine({ name: "VIX", from: "each expiry's option prices" }), atm = pathsLine({ name: "AAPL", from: "at-the-money option volatility" });
  for (const t of [own, vix, atm]) assert.ok(t.startsWith(PATHS_NAME));
  assert.match(own, /options price 1 in 4 closes above the top line, 1 in 4 below/);
  assert.match(vix, /1 in 4 opening settlements/); assert.doesNotMatch(vix, /close/);
  assert.match(atm, /about 1 in 4 .*from at-the-money option volatility/);
  assert.match(PATHS_COST, new RegExp(`at most 6 every ${PATH_HOLD_MS / 60_000} minutes in the session and every ${PATH_HOLD_CLOSED_MS / 60_000} minutes when closed`));
  assert.match(PATHS_COST, /failed is asked again by itself/); assert.match(PATHS_COST, /the first included/);
  // The drawn ticker's own projection is in the cost too: one volatility read, the ladder's parts, and SPY's volatility.
  assert.equal(PROJECTION_CHAIN_READS, 1 + chainLadderSegments(45).length + 1);
  assert.match(readFileSync(new URL("../../server/stockProjection.ts", import.meta.url), "utf8"), /getOptionChainLadder\(key, 45\)/);
  assert.match(PATHS_COST, /its own projection read.*at most 6 option-chain reads every 5 minutes \(5 for SPX or SPY, none for VIX\)/);
  const src = readFileSync(new URL("../../server/pricedPaths.ts", import.meta.url), "utf8");
  assert.equal(src.match(/scanOnly: true/g)?.length, 2, "neither read grows the five-minute contract table by itself");
  assert.match(src, /minStrikes: VIX_STRIKES/);
  assert.match(src, /schwabRequestContext\.run\(\{ interactive: false/); assert.match(src, /used: requestsLastMinute/);
  assert.match(src, /stale: chain\.stale === true, lastSession: chain\.lastSession === true/);
  assert.equal(src.match(/await getOptionChain\(/g)?.length, 2, "one read per symbol: VIX's or the others'");
  const cone = readFileSync(new URL("../../server/tickerProjection.ts", import.meta.url), "utf8");
  assert.match(cone, /stale = chain\.stale === true; lastSession = chain\.lastSession === true;/);
  const card = readFileSync(new URL("../../client/src/components/StockProjectionCard.tsx", import.meta.url), "utf8");
  assert.match(card, /stale: d\.priceStale === true/);
  assert.doesNotMatch(card, /"(Upper|Base|Lower)"/, "Upper and Lower are the model view's path ends, other prices");
  assert.match(card, /it is not something the options price/, "a middle that is assumed is not called priced");
  for (const t of [card, own, vix, atm, PATHS_COST]) assert.ok(!/\b(buy|sell|target|bias)\b/i.test(t.replace(/^\s*\/\/.*$/gm, "").replaceAll("e.target.value", "")));
  assert.equal(pathPx(7446.4, 7446), "7,446"); assert.equal(pathPct(101.4, 100), "+1.4%"); assert.equal(pathPct(98, 100), "-2.0%");
});

test("an old quote never looks current: its full date is printed, in 40 words or fewer in every state", () => {
  const sunday = Date.UTC(2026, 11, 27, 23, 31), dec24 = Date.UTC(2026, 11, 24, 18, 0), mark = { day: 5, date: "2027-01-04", lower: 7300, base: 7446, upper: 7600 };
  const base = { six: true, name: "SPX", mark, spot: 7446, priceAsOfMs: dec24, nowMs: sunday, stale: false, candles: true };
  assert.equal(pathsReadLine(base), "Tile: Jan 4, 2027 · quoted Dec 24, 2026, 1:00 PM ET");
  assert.equal(pathsReadLine({ ...base, nowMs: dec24 + 60_000 }), "Tile: Jan 4, 2027 · quoted 1:00 PM ET");
  assert.equal(pathsReadLine({ ...base, stale: true }), "Tile: Jan 4, 2027 · quoted Dec 24, 2026, 1:00 PM ET (older)");
  assert.match(pathsReadLine({ ...base, priceAsOfMs: null }), /quote time not stated/);
  assert.match(pathsReadLine({ ...base, name: "VIX" }), /^Tile: Jan 4, 2027 open · /);
  // The words the card always shows: its heading, its Show button and the closed Details row (QuickDetails).
  const face = (name: string, line: string, state: string) => wordCount(`Priced paths · ${name} ${line} Show ${state} More detail · ${PATHS_DETAIL_LABEL}`);
  for (const [name, six, from] of [["SPX", true, "each expiry's option prices"], ["VIX", true, "each expiry's option prices"], ["AAPL", false, "at-the-money option volatility"]] as const)
    for (const priceAsOfMs of [dec24, sunday, null]) for (const stale of [true, false]) for (const candles of [true, false]) {
      const n = face(name, pathsLine({ name, from }), pathsReadLine({ six, name, mark, spot: 7446, priceAsOfMs, nowMs: sunday, stale, candles }));
      assert.ok(n <= CARD_WORD_BUDGET, `${name}, quoted ${priceAsOfMs}, stale ${stale}, candles ${candles}: ${n} words`);
    }
  const long = Array.from({ length: 60 }, () => "word").join(" ");
  assert.ok(face("VIX", `${PATHS_NAME}.`, pathsWhyLine("VIX", long)) <= CARD_WORD_BUDGET);
  assert.match(pathsWhyLine("VIX", long), /word…$/);
  assert.equal(pathsWhyLine("VIX", "no VIX price came with its option chain"), "VIX not read: no VIX price came with its option chain.");
  assert.equal(new Set(Object.values(MARK_NAME)).size, 3);
  const card = readFileSync(new URL("../../client/src/components/StockProjectionCard.tsx", import.meta.url), "utf8");
  assert.match(card, /label=\{PATHS_DETAIL_LABEL\}/); assert.match(card, /pathsReadLine\(/); assert.match(card, /pathsWhyLine\(symbol, /);
  assert.match(card, /data-testid="stock-projection-why">\{symbol\}: not read, \{why\}/);
});

test("a low VIX under higher futures: 20 strikes stop short of the later expiries' middle half, 40 reach every one", () => {
  const N = (x: number): number => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), p = 0.3989423 * Math.exp((-x * x) / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
  const call = (f: number, k: number, s: number) => { const a = (Math.log(f / k) + (s * s) / 2) / s; return f * N(a) - k * N(a - s); };
  const listed = [...Array.from({ length: 21 }, (_, i) => 10 + i * 0.5), ...Array.from({ length: 20 }, (_, i) => 21 + i)];
  const spot = 12, plan = (minStrikes?: number) => chainStrikePlan({ symbol: "$VIX", spot, dteMax: 45, atmIv: 1, minStrikes }).strikeCount;
  assert.equal(plan(), 20); assert.equal(plan(40), 40);
  const placed = (count: number) => [9, 16, 23, 30, 44].filter((dte) => {
    const strikes = [...listed.filter((k) => k <= spot).slice(-count / 2), ...listed.filter((k) => k > spot).slice(0, count / 2)];
    const f = spot + (19.5 - spot) * (1 - Math.exp(-dte / 60)), s = 1.05 * Math.sqrt((45 / 365) * (1 - Math.exp(-dte / 45)));
    const mid = (p: number) => { const b = Math.floor((p - 0.025) * 20) / 20; return b > 0 ? (b + Math.ceil((p + 0.025) * 20) / 20) / 2 : null; };
    const quotes = strikes.map((k) => { const c = call(f, k, s * (1 + 0.35 * Math.log(k / f))); return { strike: k, callMid: mid(c), putMid: mid(c - f + k) }; });
    return marksFromExpiries([{ expiry: "2027-01-20", quotes }], { today: "2026-12-28" }).marks.length === 1;
  });
  assert.ok(placed(plan()).length < 5, "the usual count leaves a later expiry out");
  assert.deepEqual(placed(plan(40)), [9, 16, 23, 30, 44]);
});
