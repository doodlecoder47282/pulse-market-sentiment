// Review of PR #384 (Dec 20, 2026): the Big orders scanner must not flood the database, starve the whale scan or the
// flow collector, flag new strikes before open interest posts, or hold the event loop. Pure parts run on fixtures; the
// database upkeep runs on an in-memory database; the wiring is read from the source.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  BIG_UNIVERSE, DROP_AFTER_INVALID, RENAMED, SCAN_BUDGET_PER_MIN, SCAN_YIELD_AT, SCAN_YIELD_AT_BOOT, BOOT_RAMP_MS, SEARCH_FIRST_DTE, SEARCH_PER_MIN,
  coversEveryExpiry, fitsBudget, flagRead, isInvalidSymbolAnswer, newMemory, nextRead, noteSymbolAnswer, readPlan, scanRateNow, searchAllowed, searchPlan,
  searchSymbolOk, viewingTicker, yieldAtFor, type BigRow, type ScanState,
} from "../../shared/bigOrders.ts";
import { checkpointWal, foldGaps, noteGaps, pruneVolChunk, pruneVolInChunks, recordPolicy, restoreSeenChunk, restoreSeenInChunks } from "../../server/volRecord.ts";
import { chainLadderSegments, chainStrikePlan, ladderBandDte } from "../../server/schwabDataPolicy.ts";
import type { Db } from "../../server/chainReads.ts";

const DAY = "2026-12-14";
const T0 = Date.UTC(2026, 11, 14, 16, 0);

// ── 1. The record: scanner-only reads write nothing but their flags ────────────────────────────────────────────────
test("record policy: a scanner-only read writes no step and no per-read row, unless on screen or on the flow scan", () => {
  assert.equal(recordPolicy({ scanOnly: false, onScreen: false, onFlowScan: false }), true, "a panel's or an engine's read is written");
  assert.equal(recordPolicy({ scanOnly: true, onScreen: false, onFlowScan: false }), false, "a rotation ticker read by the scanner alone");
  assert.equal(recordPolicy({ scanOnly: true, onScreen: true, onFlowScan: false }), true);
  assert.equal(recordPolicy({ scanOnly: true, onScreen: false, onFlowScan: true }), true);
});

test("an unwritten read's volume reaches the record once, as untimed volume, at the next written read", () => {
  const gaps = new Map<string, number>();
  // Scanner read: contract A first seen at 900 (baseline), B rose 300.
  noteGaps([{ occ: "A", volume: 0, baseline: 900 }, { occ: "B", volume: 300, baseline: 0 }], gaps);
  noteGaps([{ occ: "B", volume: 200, baseline: 0 }], gaps);
  assert.deepEqual(Object.fromEntries(gaps), { A: 900, B: 500 });
  // A written read: B rose 400 more; its step keeps its 400, the 500 in between is untimed (baseline), once.
  const steps = foldGaps([{ occ: "B", volume: 400, baseline: 0 }, { occ: "C", volume: 0, baseline: 260 }], gaps);
  assert.deepEqual(steps, [{ occ: "B", volume: 400, baseline: 500 }, { occ: "C", volume: 0, baseline: 260 }]);
  assert.deepEqual(Object.fromEntries(gaps), { A: 900 }, "A did not rise: its gap waits for its next written step");
  assert.deepEqual(foldGaps([{ occ: "B", volume: 50, baseline: 0 }], gaps), [{ occ: "B", volume: 50, baseline: 0 }], "never added twice");
});

async function memDb(): Promise<Db> {
  try { const D = createRequire(import.meta.url)("better-sqlite3"); return new D(":memory:"); }
  catch { const { DatabaseSync } = await import("node:sqlite" as string); return new DatabaseSync(":memory:") as unknown as Db; }
}
async function volDb(): Promise<Db> {
  const db = await memDb();
  db.exec(`CREATE TABLE contract_vol_5m (day TEXT NOT NULL, occ TEXT NOT NULL, step INTEGER NOT NULL, symbol TEXT NOT NULL, cum INTEGER NOT NULL, vol INTEGER NOT NULL, PRIMARY KEY (day, occ, step))`);
  return db;
}
function fill(db: Db, day: string, occs: number, steps: number): void {
  const st = db.prepare("INSERT INTO contract_vol_5m (day, occ, step, symbol, cum, vol) VALUES (?, ?, ?, 'SPY', ?, ?)");
  db.exec("BEGIN");
  for (let o = 0; o < occs; o++) for (let k = 0; k < steps; k++) st.run(day, `OCC${String(o).padStart(5, "0")}`, k, (k + 1) * 10 + o, 10);
  db.exec("COMMIT");
}
const n = (db: Db, sql: string, ...a: unknown[]) => Number((db.prepare(sql).get(...a) as { n: number }).n);

test("the daily prune: chunks of rows by the day prefix, then a WAL checkpoint; today's rows untouched", async () => {
  const db = await volDb();
  fill(db, "2026-11-20", 120, 10); fill(db, "2026-11-21", 50, 10); fill(db, DAY, 30, 5);
  assert.equal(pruneVolChunk(db, "2026-11-22", 500), 500, "one chunk is at most its size");
  assert.equal(n(db, "SELECT COUNT(*) AS n FROM contract_vol_5m WHERE day < '2026-11-22'"), 1200 + 500 - 500);
  const total = await new Promise<number>((res) => pruneVolInChunks(db, "2026-11-22", res, 0, 300));
  assert.equal(total, 1200);
  assert.equal(n(db, "SELECT COUNT(*) AS n FROM contract_vol_5m WHERE day < '2026-11-22'"), 0);
  assert.equal(n(db, "SELECT COUNT(*) AS n FROM contract_vol_5m WHERE day = ?", DAY), 150);
  assert.equal(typeof checkpointWal(db), "boolean", "never throws, in-memory or on disk");
  const src = readFileSync("server/contractVolume.ts", "utf8");
  assert.doesNotMatch(src, /sqlite\.prepare\(`DELETE FROM contract_vol_5m WHERE day < \?`\)/, "no single whole-range DELETE on the first read of the day");
  assert.match(src, /function pruneStepsWhenQuiet\(day: string\): void \{[\s\S]*?premiumIndexQuietTime\(Date\.now\(\)\)[\s\S]*?pruneVolInChunks\(/);
  assert.match(readFileSync("server/storage.ts", "utf8"), /sqlite\.pragma\("journal_size_limit = 67108864"\)/, "the WAL is cut back after a checkpoint");
});

test("the restart: the day's running volumes load in chunks by contract, the same answer as one GROUP BY", async () => {
  const db = await volDb();
  fill(db, DAY, 1234, 6); fill(db, "2026-12-11", 40, 3);
  const one = new Map((db.prepare("SELECT occ, MAX(cum) AS cum FROM contract_vol_5m WHERE day = ? GROUP BY occ").all(DAY) as Array<{ occ: string; cum: number }>).map((r) => [r.occ, Number(r.cum)]));
  const part = new Map<string, number>();
  const c1 = restoreSeenChunk(db, DAY, "", 500, part);
  assert.equal(c1.n, 500); assert.ok(c1.last);
  const got = new Map<string, number>();
  const loaded = await new Promise<number>((res) => restoreSeenInChunks(db, DAY, got, res, 500));
  assert.equal(loaded, 1234);
  assert.deepEqual(got, one);
  const src = readFileSync("server/contractVolume.ts", "utf8");
  assert.doesNotMatch(src, /sqlite\.prepare\(`SELECT occ, MAX\(cum\) AS cum FROM contract_vol_5m WHERE day = \? GROUP BY occ`\)/, "no whole-day GROUP BY in one call");
  assert.match(src, /if \(restoring\) return 0;/, "a read during the load is not recorded (the next read counts it)");
});

test("wiring: the scanner marks its reads scan-only; the observer passes it to the record", () => {
  const bo = readFileSync("server/bigOrders.ts", "utf8");
  assert.equal((bo.match(/scanOnly: true/g) ?? []).length, 2, "both request shapes of readTicker");
  const sch = readFileSync("server/schwab.ts", "utf8");
  assert.match(sch, /_chainObserver\(wireSymbol, data, r\.freshness\.asOfMs \?\? Date\.now\(\), oiPosted === true \|\| oiState\.posted === true, \{ scanOnly: opts\?\.scanOnly === true \}\)|_chainObserver\(wireSymbol, data, r\.freshness\.asOfMs \?\? Date\.now\(\), oiState\.posted === true, \{ scanOnly: opts\?\.scanOnly === true \}\)/);
  assert.match(readFileSync("server/routes.ts", "utf8"), /cv\.recordChainVolumes\(symbol, chain, asOfMs, oiPosted, meta\);/);
  const cv = readFileSync("server/contractVolume.ts", "utf8");
  assert.match(cv, /const write = recordPolicy\(\{ scanOnly: meta\?\.scanOnly === true, onScreen: onScreen\(\)\.includes\(/);
  assert.match(cv, /if \(!write\) \{ noteGaps\(steps, gaps\);[^\n]*return 0; \}\s*foldGaps\(steps, gaps\);/);
  // The flags still come from every read, before the write decision.
  assert.ok(cv.indexOf("observeBigOrders(symbol, asOfMs, steps, flatRows, spot, oiPosted)") < cv.indexOf("if (!write) {"));
});

// ── 2. The budget: the scanner yields well short of the background cap ─────────────────────────────────────────────
test("budget: the scanner yields at 70 a minute (60 in the first 3 minutes after a start) and waits while an engine is in a pass", () => {
  assert.equal(SCAN_YIELD_AT, 70); assert.equal(SCAN_YIELD_AT_BOOT, 60); assert.equal(BOOT_RAMP_MS, 180_000);
  assert.equal(yieldAtFor(0), 60); assert.equal(yieldAtFor(179_999), 60); assert.equal(yieldAtFor(180_000), 70); assert.equal(yieldAtFor(null), 70);
  // 15 a minute of headroom under the background cap of 85 for the whale scan and the collector.
  assert.ok(SCAN_YIELD_AT <= 85 - 15);
  assert.equal(fitsBudget(1, { used: 0, appLastMin: 69 }), true);
  assert.equal(fitsBudget(1, { used: 0, appLastMin: 70 }), false);
  assert.equal(fitsBudget(2, { used: 0, appLastMin: 69 }), false, "a two-request read needs room for both");
  assert.equal(fitsBudget(1, { used: 0, appLastMin: 59, sinceBootMs: 60_000 }), true);
  assert.equal(fitsBudget(1, { used: 0, appLastMin: 60, sinceBootMs: 60_000 }), false, "boot window: 60");
  assert.equal(fitsBudget(1, { used: 0, appLastMin: 60, sinceBootMs: 200_000 }), true);
  assert.equal(fitsBudget(1, { used: SCAN_BUDGET_PER_MIN, appLastMin: 10 }), false, "the scanner's own 30");
  assert.equal(fitsBudget(1, { used: 0, appLastMin: 0, enginesBusy: true }), false, "an engine in a pass");
  assert.equal(scanRateNow(50, 0, 30, yieldAtFor(60_000)), 10);
  assert.equal(scanRateNow(50, 0, 30, yieldAtFor(600_000)), 20);
});

test("budget: a collector burst stops the scanner for its length, and the scanner resumes after it", () => {
  const st: ScanState = { sent: [], lastRead: new Map(), cursor: 0 };
  const base = { universe: ["AAA", "BBB"], onScreen: [] as string[], readsToday: () => 1 };
  assert.ok(nextRead(st, { ...base, nowMs: T0, appLastMin: 20 }));
  // The collector's pass: 24 requests in a burst; while it runs nothing is sent, whatever the count.
  assert.equal(nextRead(st, { ...base, nowMs: T0 + 1000, appLastMin: 20, enginesBusy: true }), null);
  assert.equal(nextRead(st, { ...base, nowMs: T0 + 2000, appLastMin: 44, enginesBusy: true }), null);
  // After it, the burst is still in the minute: 44 + the scanner's own stays under 70, so the scanner goes on.
  assert.ok(nextRead(st, { ...base, nowMs: T0 + 3000, appLastMin: 44, enginesBusy: false }));
  // A whale scan pass on a busy desk: at 69 the scanner sends one more at most; at 70 none.
  assert.equal(nextRead(st, { ...base, nowMs: T0 + 4000, appLastMin: 70 }), null);
  // On-screen tickers obey the same rule.
  assert.equal(nextRead({ sent: [], lastRead: new Map(), cursor: 0 }, { ...base, onScreen: ["ZZZ"], nowMs: T0, appLastMin: 0, enginesBusy: true }), null);
  assert.equal(nextRead({ sent: [], lastRead: new Map(), cursor: 0 }, { ...base, onScreen: ["ZZZ"], nowMs: T0, appLastMin: 59, sinceBootMs: 1000 })!.symbol, "ZZZ");
  assert.equal(nextRead({ sent: [], lastRead: new Map(), cursor: 0 }, { ...base, onScreen: ["ZZZ"], nowMs: T0, appLastMin: 60, sinceBootMs: 1000 }), null, "boot window");
});

test("wiring: the whale scan and the flow collector mark their passes; the scanner reads them", () => {
  assert.match(readFileSync("server/flowAlertEngine.ts", "utf8"), /async function evalCycle\(\): Promise<void> \{\s*const \{ inPass \} = await import\("\.\/enginePasses"\);\s*return inPass\("whale", evalCycleInner\);/);
  assert.match(readFileSync("server/flowCollector.ts", "utf8"), /void inPass\("collector", pass\)\.finally/);
  const bo = readFileSync("server/bigOrders.ts", "utf8");
  assert.match(bo, /sinceBootMs: await sinceBoot\(\), enginesBusy: await enginesBusy\(\) \}\);/);
});

test("engine passes: overlapping passes of one engine, a stale pass ignored", async () => {
  const { beginPass, endPass, enginesInPass, inPass, PASS_STALE_MS } = await import("../../server/enginePasses.ts");
  assert.deepEqual(enginesInPass(), []);
  beginPass("whale", 1000); beginPass("whale", 2000);
  endPass("whale");
  assert.deepEqual(enginesInPass(3000), ["whale"], "the second pass is still under way");
  endPass("whale");
  assert.deepEqual(enginesInPass(3000), []);
  beginPass("collector", 0);
  assert.deepEqual(enginesInPass(PASS_STALE_MS + 1), [], "a pass that never ended does not stop the scanner for good");
  endPass("collector");
  let during: string[] = [];
  await inPass("collector", async () => { during = enginesInPass(); });
  assert.deepEqual(during, ["collector"]);
  assert.deepEqual(enginesInPass(), []);
  await assert.rejects(inPass("whale", async () => { throw new Error("x"); }));
  assert.deepEqual(enginesInPass(), [], "ended on a throw too");
});

// ── 3. Open interest not posted yet ────────────────────────────────────────────────────────────────────────────
const row = (x: Partial<BigRow>): BigRow => ({ occ: "AAPL 270115C00260000", type: "C", strike: 260, expiry: "2027-01-15", added: 0, cum: 1800, first: true, oi: 0, last: 3.45, bid: 3.4, ask: 3.45, tradeMs: T0 - 1000, delta: 0.27, ...x });
test("before today's open interest posts, a 0 is 'not posted': no new strike, no volume over OI", () => {
  const pre = flagRead({ symbol: "AAPL", day: DAY, readMs: T0, spot: 246, rows: [row({})], mem: newMemory(), oiPosted: false });
  assert.equal(pre.length, 0, JSON.stringify(pre.map((o) => o.rules)));
  const post = flagRead({ symbol: "AAPL", day: DAY, readMs: T0, spot: 246, rows: [row({})], mem: newMemory(), oiPosted: true });
  assert.deepEqual(post.map((o) => o.rules.map((h) => h.id)), [["new_strike"]]);
  // A posted figure above 0 still counts before the chain is judged posted? No: only 0 is unknown; a real figure stands.
  const vo = flagRead({ symbol: "AAPL", day: DAY, readMs: T0, spot: 246, rows: [row({ oi: 300, cum: 1800 })], mem: newMemory(), oiPosted: false });
  assert.deepEqual(vo.map((o) => o.rules.map((h) => h.id)), [["vol_oi"]]);
  // A big read is still a premium flag, with its open interest shown as not known.
  const mem = newMemory();
  flagRead({ symbol: "AAPL", day: DAY, readMs: T0 - 60_000, spot: 246, rows: [row({ cum: 100 })], mem, oiPosted: false });
  const [p] = flagRead({ symbol: "AAPL", day: DAY, readMs: T0, spot: 246, rows: [row({ first: false, added: 1000, cum: 1100 })], mem, oiPosted: false });
  assert.deepEqual(p.rules.map((h) => h.id), ["premium"]);
  assert.equal(p.oi, null);
  const bo = readFileSync("server/bigOrders.ts", "utf8");
  assert.match(bo, /\(!oiPosted && c\.openInterest === 0\) \? null : c\.openInterest/);
  assert.match(bo, /flagRead\(\{ symbol: sym, day: d, readMs: asOfMs, spot, rows, mem: memFor\(sym\), legs: newLegs, posted, oiPosted \}\)/);
});

// ── 4. One transaction for the next-day open interest, a turn later ──────────────────────────────────────────────
test("the next-day open interest of the last session's flags is queued and written in one transaction, a turn later", () => {
  const bo = readFileSync("server/bigOrders.ts", "utf8");
  const obs = bo.slice(bo.indexOf("export function observeBigOrders("), bo.indexOf("// ── On-screen tickers"));
  assert.doesNotMatch(obs, /UPDATE big_orders/, "no UPDATE inside the observer's loop");
  assert.match(obs, /queueOiNextWrite\(lastDay\.day, o\);/);
  assert.match(bo, /if \(!oiNextTimer\) oiNextTimer = setImmediate\(flushOiNextWrites\);/);
  assert.match(bo, /sqlite\.transaction\(\(\) => \{ for \(const x of items\) st\.run\(JSON\.stringify\(x\.o\), x\.day, x\.o\.id\); \}\)\(\);/);
});

// ── 5. The card's search ──────────────────────────────────────────────────────────────────────────────────────
test("search: equity, ETF or index tickers only; sized first read; at most 6 a minute per client; inside the budget", () => {
  for (const s of ["AAPL", "BRK.B", "SPX", "$SPX", "^VIX", "XYZ"]) assert.ok(searchSymbolOk(s), s);
  for (const s of ["AAPL240119C00100000", "TOOLONGX", "1ABC", "AB.CD", "/ES"]) assert.ok(!searchSymbolOk(s), s);
  assert.deepEqual(searchPlan("NVDA", 0, null).windows, [{ fromDte: 0, toDte: SEARCH_FIRST_DTE }], "never an unsized all-expiry first read");
  assert.deepEqual(searchPlan("SPX", 0, null).windows, [{ fromDte: 0, toDte: SEARCH_FIRST_DTE }]);
  const shape = [{ dte: 0, contracts: 3000 }, { dte: 30, contracts: 3000 }, { dte: 400, contracts: 500 }];
  assert.deepEqual(searchPlan("NVDA", 0, shape), readPlan("NVDA", 0, shape), "once the shape is known, the sized plan");
  const log = new Map<string, number[]>();
  let ok = 0;
  for (let i = 0; i < 12; i++) if (searchAllowed("1.2.3.4", T0 + i * 5_000, log)) ok++;
  assert.equal(ok, 6, "6 in one minute, one every 5 seconds");
  assert.equal(searchAllowed("1.2.3.4", T0 + 200_000, log), true);
  assert.equal(searchAllowed("1.2.3.4", T0 + 201_000, log), false, "one every 5 seconds");
  assert.equal(searchAllowed("5.6.7.8", T0 + 201_000, log), true, "per client");
  assert.equal(SEARCH_PER_MIN, 6);
  const bo = readFileSync("server/bigOrders.ts", "utf8");
  assert.match(bo, /const ok = fitsBudget\(plan\.windows\.length, \{ used, appLastMin: await appRequestsLastMinute\(\), sinceBootMs: await sinceBoot\(\), enginesBusy: await enginesBusy\(\) \}\);/);
  assert.match(bo, /if \(!searchSymbolOk\(raw\)\)/);
  assert.match(bo, /searchAllowed\(String\(req\.ip \?\? "\?"\), Date\.now\(\), searchLog\)/);
  assert.doesNotMatch(bo, /readTicker\(readPlan\(s,/, "the search reads its own sized plan");
});

// ── 6. On screen: viewing routes and valid tickers only ────────────────────────────────────────────────────────
test("on screen: only a viewing route's valid ticker marks it", () => {
  assert.equal(viewingTicker("/api/ohlc", "nvda"), "NVDA");
  assert.equal(viewingTicker("/api/active-flow", "$SPX"), "SPX");
  assert.equal(viewingTicker("/api/flow/big-orders", "SQ"), "XYZ", "an old name marks the new one");
  assert.equal(viewingTicker("/api/backtest/levels", "NVDA"), null, "not a viewing route");
  assert.equal(viewingTicker("/api/quotes", "NVDA"), null);
  assert.equal(viewingTicker("/api/ohlc", "AAPL240119C00100000"), null, "not an equity or index ticker");
  assert.equal(viewingTicker("/api/ohlc", "/ES"), null);
  assert.equal(viewingTicker("/api/ohlc", ["NVDA"]), null);
  const bo = readFileSync("server/bigOrders.ts", "utf8");
  const mw = bo.slice(bo.indexOf("export function onScreenMiddleware("), bo.indexOf("// ── The scanner"));
  assert.doesNotMatch(mw, /q\.symbols/, "a list of symbols (a watchlist quote) never marks on screen");
  assert.match(mw, /viewingTicker\(path, q\[k\]\)/);
});

// ── 7. Renamed and dead tickers ────────────────────────────────────────────────────────────────────────────────
test("rotation: SQ is XYZ and PARA is PSKY; a ticker with 3 invalid answers in a row is dropped, with a log line", () => {
  assert.ok(!BIG_UNIVERSE.includes("SQ") && !BIG_UNIVERSE.includes("PARA"));
  assert.ok(BIG_UNIVERSE.includes("XYZ") && BIG_UNIVERSE.includes("PSKY"));
  assert.deepEqual(RENAMED, { SQ: "XYZ", PARA: "PSKY" });
  assert.equal(new Set(BIG_UNIVERSE).size, BIG_UNIVERSE.length, "no ticker twice");
  assert.ok(isInvalidSymbolAnswer({ contracts: 0, spot: null }), "an empty chain with no price");
  assert.ok(isInvalidSymbolAnswer({ status: "FAILED" }));
  assert.ok(isInvalidSymbolAnswer({ error: "schwab_unavailable", reason: "Schwab 400: invalid symbol" }));
  assert.ok(!isInvalidSymbolAnswer({ error: "schwab_unavailable", reason: "self-throttle (100 requests/min)" }), "a busy desk says nothing about the symbol");
  assert.ok(!isInvalidSymbolAnswer({ contracts: 0, spot: 12.5 }), "a priced ticker with no contracts in the window");
  const streaks = new Map<string, number>(), dropped = new Set<string>();
  assert.equal(noteSymbolAnswer(streaks, dropped, "OLD", true), false);
  assert.equal(noteSymbolAnswer(streaks, dropped, "OLD", false), false, "a good answer resets the streak");
  for (let i = 1; i < DROP_AFTER_INVALID; i++) assert.equal(noteSymbolAnswer(streaks, dropped, "OLD", true), false);
  assert.equal(noteSymbolAnswer(streaks, dropped, "OLD", true), true, "dropped on the third in a row");
  assert.equal(noteSymbolAnswer(streaks, dropped, "OLD", true), false, "logged once");
  assert.ok(dropped.has("OLD"));
  const bo = readFileSync("server/bigOrders.ts", "utf8");
  assert.match(bo, /console\.warn\(`\[bigOrders\] \$\{symbol\} dropped from the rotation: \$\{DROP_AFTER_INVALID\} invalid-symbol answers in a row/);
  assert.match(bo, /universe: liveUniverse\(\)/);
});

// ── 8. The coverage count ──────────────────────────────────────────────────────────────────────────────────────
test("coverage: only the scanner's every-expiry reads of list tickers count", () => {
  assert.ok(coversEveryExpiry(readPlan("NVDA", 0, null)));
  assert.ok(coversEveryExpiry(readPlan("IWM", 0, null)), "IWM's far window on every fifth read");
  assert.ok(!coversEveryExpiry(readPlan("IWM", 1, null)), "the near window alone");
  assert.ok(coversEveryExpiry(readPlan("SPY", 1, null)), "SPY's far expiries are the flow collector's");
  assert.ok(!coversEveryExpiry({ symbol: "NVDA", windows: [{ fromDte: 1, toDte: 3 }] }), "a whale scan's 1 to 3 days never counts");
  assert.ok(!coversEveryExpiry(searchPlan("NVDA", 0, null)), "a first search read of 60 days is not every expiry");
  const bo = readFileSync("server/bigOrders.ts", "utf8");
  assert.match(bo, /readToday: fullReadToday\.size/);
  assert.doesNotMatch(bo, /readToday: new Set\(\[\.\.\.seenExp\.keys\(\)\]\)\.size/);
});

// ── 10. Segmented reads: the same contracts as one read ──────────────────────────────────────────────────────
test("segmented SPY, QQQ and IWM reads ask every segment for the whole read's strike band: the same contract set as one read", () => {
  const dteMax = 90, spot = 600;
  const segs = chainLadderSegments(dteMax);
  assert.equal(segs.length, 5, "5 requests in place of 1");
  // At 40% implied volatility (a fast day) the band widens with the days, so a segment's own band is narrower.
  const plan = (d: number) => chainStrikePlan({ symbol: "SPY", spot, dteMax: d, atmIv: 0.4 });
  const single = plan(dteMax);
  // Each segment's plan with the shared band equals the single read's; without it the near segments ask for fewer strikes.
  for (const s of segs) assert.equal(plan(ladderBandDte(dteMax, true) ?? s.toDte).strikeCount, single.strikeCount, `${s.fromDte}-${s.toDte}`);
  assert.ok(plan(ladderBandDte(dteMax, false) ?? segs[0].toDte).strikeCount < single.strikeCount, "a segment's own band is narrower");
  // A fixture chain: an expiry every day to 120 days, strikes every dollar from 300 to 900. Schwab's strikeCount keeps
  // the strikes nearest the price on every expiry in the window.
  const strikes = Array.from({ length: 601 }, (_, i) => 300 + i);
  const take = (from: number, to: number, count: number) => {
    const near = strikes.slice().sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot) || a - b).slice(0, count);
    const out = new Set<string>();
    for (let d = from; d <= Math.min(to, 120); d++) for (const k of near) { out.add(`${d}C${k}`); out.add(`${d}P${k}`); }
    return out;
  };
  const one = take(0, dteMax, single.strikeCount);
  const merged = new Set<string>();
  for (const s of segs) for (const c of take(s.fromDte, s.toDte, plan(ladderBandDte(dteMax, true) ?? s.toDte).strikeCount)) {
    if (Number(c.split(/[CP]/)[0]) <= dteMax) merged.add(c); // the ladder drops expiries past dteMax
  }
  assert.deepEqual([...merged].sort(), [...one].sort());
  // Before the fix: each segment its own band, so near-term far-from-the-price contracts dropped.
  const before = new Set<string>();
  for (const s of segs) for (const c of take(s.fromDte, s.toDte, plan(s.toDte).strikeCount)) if (Number(c.split(/[CP]/)[0]) <= dteMax) before.add(c);
  assert.ok(before.size < one.size, `${before.size} < ${one.size}`);
  assert.match(readFileSync("server/schwabFlow.ts", "utf8"), /getOptionChainLadder\(schwabSymbol, maxDte, LADDER_ETFS\.has\(schwabSymbol\) \? \{ sameBand: true \} : undefined\)/);
  assert.match(readFileSync("server/schwab.ts", "utf8"), /dteMax: opts\?\.bandDteMax \?\? dte \?\? 60/);
});

// ── 12. Stats are not a full scan per request ────────────────────────────────────────────────────────────────
test("reads stats are counted at most once in 5 minutes", () => {
  const cv = readFileSync("server/contractVolume.ts", "utf8");
  assert.match(cv, /export const READS_STATS_TTL_MS = 5 \* 60_000;/);
  assert.match(cv, /if \(readsStatsCache && nowMs - readsStatsCache\.at < READS_STATS_TTL_MS\) return readsStatsCache\.v;/);
});

// ── Re-check, Dec 21, 2026: the coverage line never hides a rotation that has slowed or stopped ─────────────────
test("rotation: the pass time is the achieved rate's; a stopped or slow rotation is said plainly; outside the session it is not measured", async () => {
  const { achievedPerMin, coverageLine, rotationDetail, rotationState, rotationEveryMin: every, bigDetailLines, SLOW_PASS_MIN, ACHIEVED_WINDOW_MS } = await import("../../shared/bigOrders.ts");
  const now = Date.UTC(2026, 11, 21, 16, 42); // 11:42 AM ET
  const day = "2026-12-21";
  // The achieved rate: sends over the last 10 minutes; since the start when it started later; null when not running.
  const log = Array.from({ length: 50 }, (_, i) => now - i * 12_000); // 50 sends in 10 minutes
  assert.equal(achievedPerMin(log, now - 3600_000, now, true), 5);
  assert.equal(achievedPerMin(log, now - 120_000, now, true), 11 / 2, "11 sends in the 2 minutes since it started");
  assert.equal(achievedPerMin(log, now - 3600_000, now, false), null);
  assert.equal(achievedPerMin([], now - 3600_000, now, true), 0);
  assert.equal(ACHIEVED_WINDOW_MS, 600_000);
  const base = { tickers: BIG_UNIVERSE.length, readToday: 40, onScreen: ["SPY", "NVDA"], onScreenEveryMin: 1, passDone: 40, contracts: 1, expiries: 1, requestsLastMin: 3, budgetPerMin: 30, appRequestsLastMin: 67, rateNow: 3, strikes: "x", day };
  const lastPass = Date.UTC(2026, 11, 21, 15, 10); // 10:10 AM ET today
  // Normal: 30 a minute achieved, about 8 minutes a pass.
  const normal = { ...base, achievedPerMin: 30, rotationEveryMin: every(BIG_UNIVERSE, ["SPY", "NVDA"], 30), lastFullPassMs: lastPass };
  assert.equal(rotationState(normal), "normal");
  assert.match(coverageLine(normal), /^Read on every expiry today: 40 of 231 list tickers; each ticker read every \d+ min; on-screen tickers every 1 min; last full pass 10:10 AM ET\.$/);
  assert.match(rotationDetail(normal), /the scanner sent 30 requests a minute over the last 10 minutes, so each list ticker about every \d+ min; last full pass: 10:10 AM ET\./);
  // Slow: 3 a minute achieved (the Dec 3 load): a pass of hours, said plainly, with what still works.
  const slowEvery = every(BIG_UNIVERSE, ["SPY", "NVDA"], 3);
  const slow = { ...base, achievedPerMin: 3, rotationEveryMin: slowEvery, lastFullPassMs: null };
  assert.ok(slowEvery == null || slowEvery > SLOW_PASS_MIN);
  assert.equal(rotationState(slow), "slow");
  assert.equal(coverageLine(slow), "List rotation slowed: the desk's own reads leave the scanner about 3 requests a minute. Tickers on screen are read every minute; type a ticker to read it now. Last full pass: none today.");
  // Null: nothing left for the list (zero achieved, or all of it taken by the on-screen tickers): never "each ticker read in turn".
  const zero = { ...base, achievedPerMin: 0, rotationEveryMin: null, lastFullPassMs: lastPass };
  assert.equal(rotationState(zero), "slow");
  assert.match(coverageLine(zero), /^List rotation slowed: the desk's own reads leave the scanner about 0 requests a minute\..* Last full pass: 10:10 AM ET\.$/);
  const screenOnly = { ...base, achievedPerMin: 2, rotationEveryMin: null, lastFullPassMs: null };
  assert.equal(rotationState(screenOnly), "slow");
  assert.match(rotationDetail(screenOnly), /nothing left for the list after the on-screen tickers/);
  for (const c of [normal, slow, zero, screenOnly]) assert.doesNotMatch(coverageLine(c), /in turn/);
  // A pass just over an hour is slow; just under is normal.
  assert.equal(rotationState({ achievedPerMin: 4, rotationEveryMin: SLOW_PASS_MIN + 1 }), "slow");
  assert.equal(rotationState({ achievedPerMin: 4, rotationEveryMin: SLOW_PASS_MIN - 1 }), "normal");
  // Outside the session: not measured, and an earlier day's pass is not today's.
  const off = { ...base, achievedPerMin: null, rotationEveryMin: null, lastFullPassMs: Date.UTC(2026, 11, 18, 20, 0) };
  assert.equal(rotationState(off), "off");
  assert.match(coverageLine(off), /the list is read during the regular session .*; last full pass: none today\.$/);
  // Details and Copy for AI carry the same words (the face's 40-word budget: the slow line is under it).
  const lines = bigDetailLines({ state: "ok", reason: null, asOfMs: now, day, symbol: null, rows: [], last: null, structures: [], coverage: slow } as any);
  assert.ok(lines[0].startsWith("List rotation slowed") && /^Rotation \(slowed\): /.test(lines[1]));
  assert.ok(coverageLine(slow).split(/\s+/).length <= 40, `${coverageLine(slow).split(/\s+/).length} words`);
  const bo = readFileSync("server/bigOrders.ts", "utf8");
  assert.match(bo, /rotationEveryMin: achieved != null && achieved > 0 \? rotationEveryMin\(liveUniverse\(\), screen, achieved,/);
  assert.match(bo, /scan\.sent\.push\(Date\.now\(\)\); sentLog\.push\(Date\.now\(\)\);/);
});
