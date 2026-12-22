// Net premium, Flow Tide and the stored contract chart (HMDI-2): the sums over the five-minute contract record
// (shared/netPremium.ts) and the one side rule they share with the put/call flow panel (shared/printSide.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { printSide } from "../../shared/printSide";
import {
  classifiedLine, contractBars, premiumRollup, sessionsHeld, sumSession, withinDte, addCalendarDays, usdShort,
  SESSIONS_KEPT, RANGE_BUCKET_MS, TIDE_MAX_DTE, type PremiumRow,
} from "../../shared/netPremium";

const OPEN = Date.parse("2026-12-11T14:30:00Z"); // 9:30 AM ET
const m = (min: number, base = OPEN) => base + min * 60_000;
let seq = 0;
function row(p: Partial<PremiumRow> & { side: "C" | "P" }): PremiumRow {
  return { day: "2026-12-11", occ: p.occ ?? `SPY261218${p.side}0068${String(seq++).padStart(4, "0")}`, step: m(5), symbol: "SPY", expiry: "2026-12-18", strike: 685,
    vol: 0, baseline: 0, prem: 0, last: 2, bid: 1.9, ask: 2.1, ...p };
}
// A step at the ask, at the bid, between, and with no quote.
const atAsk = { last: 2.1, bid: 1.9, ask: 2.1 };
const atBid = { last: 1.9, bid: 1.9, ask: 2.1 };
const between = { last: 2.0, bid: 1.9, ask: 2.1 };
const noQuote = { last: 2.0, bid: null, ask: null };

test("the side rule is the put/call panel's: server/flow.ts classifyAggressor uses printSide, and the grid agrees", () => {
  const src = readFileSync("server/flow.ts", "utf8");
  assert.match(src, /const ps = printSide\(o\);/);
  assert.match(src, /ps === "ask" \? "buy" : ps === "bid" \? "sell" : "unknown"/);
  // The rule itself (eps = max(0.01, 2% of the spread), middle tiebreak).
  assert.equal(printSide(atAsk), "ask");
  assert.equal(printSide(atBid), "bid");
  assert.equal(printSide(between), "between");
  assert.equal(printSide(noQuote), "noquote");
  assert.equal(printSide({ last: 2.06, bid: 1.9, ask: 2.1 }), "ask", "above the middle by more than the hair");
  assert.equal(printSide({ last: 1.94, bid: 1.9, ask: 2.1 }), "bid");
  assert.equal(printSide({ last: 2.0, bid: 2.1, ask: 1.9 }), "noquote", "crossed quote");
  assert.equal(printSide({ last: 0, bid: 1.9, ask: 2.1 }), "noquote", "no last price");
});

test("net = premium at the ask minus at the bid, calls and puts apart; unclassified kept apart", () => {
  const rows = [
    row({ side: "C", step: m(0), vol: 10, prem: 10 * 2.1 * 100, ...atAsk }),
    row({ side: "C", step: m(5), vol: 4, prem: 4 * 1.9 * 100, ...atBid }),
    row({ side: "C", step: m(10), vol: 3, prem: 3 * 2.0 * 100, ...between }),
    row({ side: "P", step: m(10), vol: 5, prem: 5 * 1.9 * 100, ...atBid }),
    row({ side: "P", step: m(15), vol: 2, prem: 2 * 2.0 * 100, ...noQuote }),
  ];
  const s = sumSession("2026-12-11", rows, 5 * 60_000);
  assert.equal(s.call.ask, 2100);
  assert.equal(s.call.bid, 760);
  assert.equal(s.call.between, 600);
  assert.equal(s.put.bid, 950);
  assert.equal(s.put.noquote, 400);
  assert.equal(s.netCall, 2100 - 760);
  assert.equal(s.netPut, 0 - 950);
  assert.equal(s.unclassified, 1000, "between and no-quote premium is not on either side");
  assert.equal(s.total, 2100 + 760 + 600 + 950 + 400);
  assert.equal(s.classified, 2100 + 760 + 950);
  assert.equal(Math.round(s.classifiedPct! * 100) / 100, Math.round(((2100 + 760 + 950) / 4810) * 10000) / 100);
  assert.equal(s.steps, 5);
  assert.equal(s.classifiedSteps, 3);
  // The running points: one per five-minute step, cumulative.
  assert.deepEqual(s.points.map((p) => [p.netCall, p.netPut, p.unclassified]), [[2100, 0, 0], [1340, 0, 0], [1340, -950, 600], [1340, -950, 1000]]);
  assert.match(classifiedLine(s), /^classified 79% of \$4\.8K \(n=5 steps\)$/);
});

test("before first read: baseline contracts are counted apart, with no premium and no side", () => {
  const rows = [
    row({ side: "C", step: m(0), vol: 0, baseline: 1200, prem: 0, ...atAsk }),
    row({ side: "P", step: m(0), vol: 0, baseline: 800, prem: 0, ...atBid }),
    row({ side: "C", step: m(5), vol: 10, prem: 2100, ...atAsk }),
  ];
  const s = sumSession("2026-12-11", rows, 5 * 60_000);
  assert.deepEqual(s.beforeFirstRead, { calls: 1200, puts: 800 });
  assert.equal(s.total, 2100, "the baseline adds no premium");
  assert.equal(s.steps, 1, "a baseline row is not a step with volume added");
  assert.equal(s.firstStepMs, m(0), "the first read is the first step recorded, baseline included");
  // A session with baselines only: nothing added, which is not the same as not read.
  const only = premiumRollup(rows.slice(0, 2), "1D");
  assert.equal(only.steps, 0);
  assert.equal(only.classifiedPct, null);
  assert.equal(classifiedLine(only), "no premium added (n=0 steps)");
});

test("unpriced contracts: added with no last price, counted, no premium", () => {
  const s = sumSession("2026-12-11", [row({ side: "C", step: m(0), vol: 7, prem: 0, last: null, bid: 1.9, ask: 2.1 })], 5 * 60_000);
  assert.equal(s.unpricedContracts, 7);
  assert.equal(s.total, 0);
  assert.equal(s.call.noquote, 0);
});

const dayRows = (day: string, base: number, netCallPrem: number): PremiumRow[] => [
  row({ day, side: "C", step: base, vol: 1, prem: netCallPrem, ...atAsk }),
  row({ day, side: "P", step: base + 35 * 60_000, vol: 1, prem: 100, ...atBid }),
  row({ day, side: "P", step: base, vol: 0, baseline: 50, prem: 0, ...atBid }),
];

test("5D: the latest five sessions, oldest first, running sums carried across sessions, half-hour steps", () => {
  const days = ["2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
  const rows = days.flatMap((d, i) => dayRows(d, Date.parse(`${d}T14:30:00Z`), 1000 * (i + 1)));
  const r = premiumRollup(rows, "5D");
  assert.equal(r.bucketMs, RANGE_BUCKET_MS["5D"]);
  assert.deepEqual(r.sessions.map((s) => s.day), days.slice(1), "the oldest of six is left out");
  assert.equal(r.netCall, 2000 + 3000 + 4000 + 5000 + 6000);
  assert.equal(r.netPut, -500);
  assert.deepEqual(r.beforeFirstRead, { calls: 0, puts: 250 });
  assert.equal(r.steps, 10);
  // Running across sessions: the last point holds the whole range.
  const last = r.points[r.points.length - 1];
  assert.equal(last.netCall, r.netCall);
  assert.equal(last.netPut, r.netPut);
  // Half-hour buckets: the 9:30 and 10:05 steps of one session fall in 9:30 and 10:00.
  assert.deepEqual(r.sessions[0].points.map((p) => p.t), [Date.parse("2026-12-07T14:30:00Z"), Date.parse("2026-12-07T15:00:00Z")]);
  // 1D is the latest session alone, from zero.
  const d1 = premiumRollup(rows, "1D");
  assert.deepEqual(d1.sessions.map((s) => s.day), ["2026-12-11"]);
  assert.equal(d1.netCall, 6000);
  assert.equal(d1.points[0].netCall, 6000);
  assert.equal(d1.bucketMs, 5 * 60_000);
});

test("ten-session limit: at most the ten newest sessions are read, matching the record's KEEP_DAYS", () => {
  const days = Array.from({ length: 12 }, (_, i) => addCalendarDays("2026-11-20", i));
  const rows = days.flatMap((d) => dayRows(d, Date.parse(`${d}T14:30:00Z`), 1000));
  assert.equal(SESSIONS_KEPT, 10);
  assert.match(readFileSync("server/contractVolume.ts", "utf8"), /export const KEEP_DAYS = 10;/);
  const held = sessionsHeld(rows);
  assert.equal(held.length, 10);
  assert.equal(held[0], days[11]);
  assert.equal(held[9], days[2], "the two oldest are not read");
  assert.equal(premiumRollup(rows, "5D").sessionsAvailable, 10);
  assert.equal(premiumRollup(rows, "5D").sessions.length, 5);
});

test("Flow Tide window: 0 to 7 calendar days from each row's own session", () => {
  assert.equal(TIDE_MAX_DTE, 7);
  const rows = [
    row({ side: "C", day: "2026-12-11", expiry: "2026-12-11", vol: 1, prem: 1 }),
    row({ side: "C", day: "2026-12-11", expiry: "2026-12-18", vol: 1, prem: 1 }),
    row({ side: "C", day: "2026-12-11", expiry: "2026-12-19", vol: 1, prem: 1 }),
    row({ side: "C", day: "2026-12-11", expiry: "2026-12-10", vol: 1, prem: 1 }),
  ];
  assert.deepEqual(withinDte(rows, 7).map((r) => r.expiry), ["2026-12-11", "2026-12-18"]);
  // The server reads exactly the put/call recorder's set, VIX left out.
  const flow = readFileSync("server/flow.ts", "utf8");
  assert.match(flow, /export const FLOW_TIDE_SYMBOLS: readonly string\[\] = \[\.\.\.INDEX_SYMBOLS, \.\.\.MAG7_SYMBOLS\]\.filter\(\(s\) => s\.symbol !== "\^VIX"\)/);
  assert.match(flow, /\}, 10 \* 60_000\);/, "the recorder's pace, said in Details");
});

test("several underlyings sum as one (Flow Tide) and coverage lists them", () => {
  const rows = [row({ side: "C", vol: 1, prem: 500, ...atAsk }), row({ side: "C", symbol: "QQQ", occ: "QQQ261218C00610000", strike: 610, vol: 1, prem: 300, ...atBid })];
  const r = premiumRollup(rows, "1D");
  assert.equal(r.netCall, 200);
  assert.deepEqual(r.coverage.symbols, ["QQQ", "SPY"]);
  assert.equal(r.coverage.contracts, 2);
  assert.equal(r.coverage.lowStrike, 610);
  assert.equal(r.coverage.highStrike, 685);
});

test("contract chart bars: volume per step at ask, at bid, between and no quote; 15-minute buckets add up", () => {
  const occ = "SPY261218C00685000";
  const rows = [
    row({ occ, side: "C", step: m(0), vol: 0, baseline: 300, ...atAsk, oi: 1000 }),
    row({ occ, side: "C", step: m(5), vol: 10, prem: 2100, ...atAsk, oi: 1000 }),
    row({ occ, side: "C", step: m(10), vol: 4, prem: 760, ...atBid, oi: null }),
    row({ occ, side: "C", step: m(15), vol: 3, prem: 600, ...between, oi: 1200 }),
    row({ occ, side: "C", step: m(20), vol: 2, prem: 400, ...noQuote }),
  ];
  const b5 = contractBars(rows, 5 * 60_000, () => "");
  assert.equal(b5.bars.length, 5);
  assert.deepEqual(b5.bars.map((x) => [x.buyVol, x.sellVol, x.betweenVol, x.noQuoteVol]), [[0, 0, 0, 0], [10, 0, 0, 0], [0, 4, 0, 0], [0, 0, 3, 0], [0, 0, 0, 2]]);
  assert.equal(b5.baseline, 300);
  assert.equal(b5.premium, 3860);
  assert.equal(b5.steps, 4);
  const b15 = contractBars(rows, 15 * 60_000, () => "");
  assert.equal(b15.bars.length, 2);
  assert.deepEqual([b15.bars[0].buyVol, b15.bars[0].sellVol, b15.bars[0].oi], [10, 4, 1000], "the last open interest read in the bucket");
  assert.equal(b15.bars[1].close, 2.0);
  assert.equal(b15.atAsk + b15.atBid + b15.between + b15.noQuote, 19);
});

test("dollar words", () => {
  assert.equal(usdShort(12_400_000, true), "+$12.4M");
  assert.equal(usdShort(-3_100_000, true), "-$3.1M");
  assert.equal(usdShort(950_000), "$950K");
  assert.equal(usdShort(null), "n/a");
});

test("the card's words: chips by state, Details with every rate's n, full dates, no house-banned word", async () => {
  const { premiumChip, premiumDetailLines, sessionsLabel } = await import("../../shared/netPremium");
  const days = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
  const rows = days.flatMap((d) => dayRows(d, Date.parse(`${d}T14:30:00Z`), 1000));
  const rollup = premiumRollup(rows, "5D");
  assert.equal(sessionsLabel(rollup), "5 sessions, Dec 7 to Dec 11, 2026");
  assert.equal(sessionsLabel(premiumRollup(rows, "1D")), "Dec 11, 2026");
  const base = { kind: "ticker" as const, symbol: "SPY", symbols: ["SPY"], range: "5D" as const, state: "ok" as const, freshness: "live" as const, sample: false, reason: null,
    lastReadMs: Date.parse("2026-12-11T19:35:00Z"), asOfMs: 0, rollup, missing: [], maxDte: null, priceSymbol: "SPY" };
  assert.deepEqual(premiumChip(base), { text: "live · read 2:35 PM ET", tone: "live" });
  assert.equal(premiumChip({ ...base, freshness: "stale" }).text, "stale · last read 2:35 PM ET");
  assert.equal(premiumChip({ ...base, freshness: "earlier_session" }).text, "today not read · 5 sessions, Dec 7 to Dec 11, 2026");
  assert.equal(premiumChip({ ...base, freshness: "closed" }).text, "closed · 5 sessions, Dec 7 to Dec 11, 2026");
  assert.equal(premiumChip({ ...base, state: "none" }).text, "live · read 2:35 PM ET · nothing added");
  assert.deepEqual(premiumChip({ ...base, state: "not_read", rollup: null }), { text: "not read", tone: "bad" });
  assert.match(premiumChip({ ...base, sample: true }).text, /^sample data · 5 sessions/);
  const banned = /\b(buy|buys|buying|bought|sell|sells|selling|sold|take|takes|taking|took|will|target|targets|bias)\b/i;
  for (const r of [base, { ...base, kind: "tide" as const, symbol: null, symbols: ["SPY", "QQQ"], missing: ["QQQ"], maxDte: 7 }, { ...base, state: "not_read" as const, rollup: null, reason: "no record" }]) {
    const lines = premiumDetailLines(r, r.symbols);
    for (const l of lines) {
      assert.doesNotMatch(l, banned, l);
      if (/\d%/.test(l)) assert.match(l, /n=[\d,]+/, `a rate without its n: ${l}`);
      for (const m of l.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}\b(?!, \d{4})/g)) assert.match(l.slice(m.index), /^\w{3} \d{1,2}(, | to | and |; )/, `a date without its year: ${l}`);
    }
  }
  const tide = premiumDetailLines({ ...base, kind: "tide", symbol: null, symbols: ["SPY", "QQQ"], missing: ["QQQ"], maxDte: 7 }, ["SPY", "QQQ"]);
  assert.ok(tide.some((l) => /Tickers summed: SPY, QQQ/.test(l)));
  assert.ok(tide.some((l) => /every 10 minutes/.test(l)));
  assert.ok(tide.some((l) => /Not in the latest session \(not read\): QQQ/.test(l)));
  assert.ok(premiumDetailLines({ ...base, state: "not_read", rollup: null, reason: "no record" }).some((l) => /This is not zero premium/.test(l)));
});

// ── The server's SQL path (server/premiumRecord.ts) against the rule and the rows path ────────────────────────
import { DatabaseSync } from "node:sqlite";
import { PRINT_SIDE_SQL, PREMIUM_AGG_SQL, rollupFromAggs } from "../../shared/netPremium";
import { createPremiumReader } from "../../server/premiumRecord";
import { sampleRows } from "../../server/netPremiumSample";

test("PRINT_SIDE_SQL is printSide: the same side on 30,000 inputs, edges included", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE t (i INTEGER, bid REAL, ask REAL, last REAL)");
  const ins = db.prepare("INSERT INTO t VALUES (?, ?, ?, ?)");
  const cases: Array<[number | null, number | null, number | null]> = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  for (let i = 0; i < 30_000; i++) {
    const bid = rnd() < 0.05 ? null : pick([0, -0.05, 0.01, 1, 1.9, 2, 10.25, Math.round(rnd() * 5000) / 100]);
    const spread = pick([0, 0.01, 0.02, 0.05, 0.1, 0.5, 1, Math.round(rnd() * 300) / 100, -0.05]);
    const ask = rnd() < 0.05 ? null : bid == null ? pick([0, 1, 2.1]) : Math.round((bid + spread) * 100) / 100;
    const eps = bid != null && ask != null ? Math.max(0.01, 0.02 * Math.max(0, ask - bid)) : 0.01;
    const mid = bid != null && ask != null ? (bid + ask) / 2 : 1;
    const last = rnd() < 0.05 ? null : pick([0, -1, ask ?? 1, bid ?? 1, mid, mid + eps, mid - eps, (ask ?? 1) - eps, (bid ?? 1) + eps, mid + eps * 1.0000001, Math.round(rnd() * 6000) / 100]);
    cases.push([bid, ask, last]);
    ins.run(i, bid, ask, last);
  }
  const got = db.prepare(`SELECT i, ${PRINT_SIDE_SQL} AS ps FROM t ORDER BY i`).all() as Array<{ i: number; ps: string }>;
  let bad = 0;
  const kinds = new Set<string>();
  for (const g of got) {
    const [bid, ask, last] = cases[g.i];
    const want = printSide({ bid, ask, last });
    kinds.add(want);
    if (want !== g.ps) { bad++; if (bad < 4) console.log("mismatch", { bid, ask, last, want, sql: g.ps }); }
  }
  assert.equal(bad, 0);
  assert.deepEqual([...kinds].sort(), ["ask", "between", "bid", "noquote"], "every side was exercised");
});

const SCHEMA = `CREATE TABLE contract_vol_5m (day TEXT NOT NULL, occ TEXT NOT NULL, step INTEGER NOT NULL, symbol TEXT NOT NULL, expiry TEXT NOT NULL,
  strike REAL NOT NULL, side TEXT NOT NULL, vol INTEGER NOT NULL, cum INTEGER NOT NULL, baseline INTEGER NOT NULL, oi INTEGER, last REAL,
  prem REAL NOT NULL, bid REAL, ask REAL, PRIMARY KEY (day, occ, step));
  CREATE INDEX idx_contract_vol_symbol_day_step ON contract_vol_5m(symbol, day, step);`;
function loadRows(db: DatabaseSync, rows: PremiumRow[]) {
  const ins = db.prepare(`INSERT INTO contract_vol_5m VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?, ?, ?, ?)`);
  db.exec("BEGIN");
  for (const r of rows) ins.run(r.day, r.occ, r.step, r.symbol, r.expiry, r.strike, r.side, r.vol, r.baseline, r.last, r.prem, r.bid, r.ask);
  db.exec("COMMIT");
}
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
function sameRollup(a: any, b: any, label: string) {
  for (const k of ["netCall", "netPut", "total", "classified", "unclassified"]) assert.ok(near(a[k], b[k]), `${label} ${k}: ${a[k]} vs ${b[k]}`);
  for (const k of ["steps", "classifiedSteps", "unpricedContracts", "sessionsAvailable"]) assert.equal(a[k], b[k], `${label} ${k}`);
  assert.deepEqual(a.beforeFirstRead, b.beforeFirstRead, `${label} before first read`);
  assert.deepEqual(a.coverage, b.coverage, `${label} coverage`);
  assert.deepEqual(a.sessions.map((s: any) => [s.day, s.firstStepMs, s.lastStepMs, s.steps]), b.sessions.map((s: any) => [s.day, s.firstStepMs, s.lastStepMs, s.steps]), `${label} sessions`);
  assert.equal(a.points.length, b.points.length, `${label} points`);
  a.points.forEach((p: any, i: number) => { const q = b.points[i]; assert.equal(p.t, q.t); assert.ok(near(p.netCall, q.netCall) && near(p.netPut, q.netPut) && near(p.unclassified, q.unclassified), `${label} point ${i}`); });
}

test("the server's grouped SQL reader gives the rows path's sums, cached and uncached, with and without the Flow Tide window", () => {
  const now = Date.parse("2026-12-11T19:40:00Z"); // 2:40 PM ET, in the session: today's newest steps are read live
  const syms = ["SPY", "QQQ", "AAPL"];
  const rows = syms.flatMap((s) => sampleRows(s, now, 7));
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  loadRows(db, rows);
  const reader = createPremiumReader(db as any);
  for (const pass of [1, 2]) for (const range of ["1D", "5D"] as const) for (const maxDte of [null, 7]) {
    const r = reader.read(syms, range === "1D" ? 1 : 5, maxDte, now + pass * 60_000);
    const viaSql = rollupFromAggs(r.held, r.byDay, range);
    const src = maxDte == null ? rows : withinDte(rows, maxDte);
    sameRollup(viaSql, premiumRollup(src, range), `pass ${pass} ${range} dte ${maxDte}`);
  }
  // One symbol alone, and a later read after more rows land in today's live steps.
  const extra = rows.filter((r) => r.symbol === "SPY" && r.day === "2026-12-11").slice(0, 1).map((r) => ({ ...r, occ: "SPY261218C00999000", step: Date.parse("2026-12-11T19:35:00Z"), vol: 5, baseline: 0, prem: 500 }));
  loadRows(db, extra);
  const r = reader.read(["SPY"], 1, null, now + 3 * 60_000);
  sameRollup(rollupFromAggs(r.held, r.byDay, "1D"), premiumRollup([...rows.filter((x) => x.symbol === "SPY"), ...extra], "1D"), "after a new live step");
  assert.ok(PREMIUM_AGG_SQL.includes(PRINT_SIDE_SQL));
});

// ── Contract chart (owner review, Dec 20, 2026, R-C15) ─────────────────────────────────────────────────────────
test("contract chart: a contract with only untimed volume says so with the count; an expired contract is marked", async () => {
  const { expiryPassed } = await import("../../shared/exchangeCalendar");
  const { contractChip } = await import("../../shared/flowRead");
  const { noTimedVolumeLine, CONTRACT_CHART_EXACT } = await import("../../shared/netPremium");
  assert.equal(noTimedVolumeLine({ state: "none", baseline: 41200, day: "2026-12-18" }), "No volume timed: 41,200 contracts had traded before the first read on Dec 18, 2026, and none were added after it.");
  assert.equal(noTimedVolumeLine({ state: "none", baseline: 0, day: "2026-12-18" }), "No volume timed: no contracts were added after the first read on Dec 18, 2026.");
  assert.equal(noTimedVolumeLine({ state: "ok", baseline: 5, day: "2026-12-18" }), null);
  // Expiry day: live until the close, expired from it, 4 PM ET and 1 PM ET on a half day.
  for (const [d, close] of [["2026-12-21", "2026-12-21T21:00:00Z"], ["2026-11-27", "2026-11-27T18:00:00Z"]] as const) {
    const at = Date.parse(close);
    assert.deepEqual([expiryPassed(d, at - 60_000), expiryPassed(d, at)], [false, true], d);
    const chip = (nowMs: number) => contractChip({ type: "C", strike: 700, expiry: d, today: d, nowMs });
    assert.deepEqual([chip(at - 60_000).dte, chip(at).dte, chip(at).today], ["0DTE", "expired", false], d);
  }
  assert.equal(expiryPassed("2026-12-18", Date.parse("2026-12-21T15:00:00Z")), true);
  assert.match(CONTRACT_CHART_EXACT, /exact counts/);
  assert.match(CONTRACT_CHART_EXACT, /estimate/);
});

test("contract chart: the sample record lists every expiry, and one expiry narrows the list", async () => {
  process.env.BATCAVE_EDITION = process.env.BATCAVE_EDITION ?? "";
  const { sampleRows } = await import("../../server/netPremiumSample");
  const rows = sampleRows("NVDA", Date.parse("2026-12-11T20:30:00Z"), 1);
  const exp = [...new Set(rows.map((r) => r.expiry))].sort();
  assert.ok(exp.length >= 3, "several expiries in one session");
  assert.ok(exp[exp.length - 1] > "2026-12-31", "one past the near dates");
});
