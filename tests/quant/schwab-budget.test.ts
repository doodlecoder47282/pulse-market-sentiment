import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const src = (p: string) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("flow scan splits index chains and the weekday-expiry ETFs into DTE segments (single stocks stay one request)", () => {
  const f = src("server/schwabFlow.ts");
  // Index chains, and the weekday-expiry ETFs (SPY, QQQ, IWM: shared/flowGates.ts LADDER_ETFS), in dated segments past 14 days.
  assert.match(f, /maxDte > 14 && \(schwabSymbol\.startsWith\("\$"\) \|\| LADDER_ETFS\.has\(schwabSymbol\)\) \? await reader!\.getOptionChainLadder/);
});

test("whale scanner: priority every cycle, the watchlist in two halves on alternate watchlist cycles, scanned count reported", () => {
  const f = src("server/flowAlertEngine.ts");
  assert.match(f, /const scanNow = scanSetFor\(watchlistTick, universe, cfg\.priority\);/);
  // The rule itself, lifted from the source (the engine cannot be imported here): four cycles cover every symbol once.
  const body = f.match(/export function scanSetFor\([^)]*\): string\[\] \{([\s\S]*?)\n\}/)![1].replace(/: readonly string\[\]|: number/g, "");
  const scanSetFor = new Function("tick", "universe", "priority", body) as (t: number, u: string[], p: string[]) => string[];
  const U = ["SPX", "QQQ", "SPY", "A", "B", "C", "D", "E"], P = ["SPX", "QQQ", "SPY"];
  assert.deepEqual(scanSetFor(1, U, P), ["SPX", "QQQ", "SPY", "A", "C", "E"]);
  assert.deepEqual(scanSetFor(2, U, P), P);
  assert.deepEqual(scanSetFor(3, U, P), ["SPX", "QQQ", "SPY", "B", "D"]);
  assert.deepEqual(scanSetFor(4, U, P), P);
  assert.deepEqual(scanSetFor(5, U, P), scanSetFor(1, U, P));
  assert.match(f, /for \(const sym of scanNow\)/);
  assert.match(f, /lastCycleScanned,/);
  // Budget arithmetic at 30 s cadence: $SPX ladder to 90 DTE = 5 segments,
  // QQQ/SPY 1 each, 6 of the 12 watchlist tickers on alternate cycles.
  const perMin = 2 * (5 + 1 + 1) + 1 * 6;
  assert.ok(perMin <= 40, `whale scanner uses ${perMin}/min of the 100/min budget`);
});

test("budget full: identical requests share one call and others wait for a slot instead of failing at once", () => {
  const f = src("server/schwab.ts");
  // Sharing lives in server/inflightShare.ts (behaviour tested below); schwabFetchMeta hands every call to it.
  assert.match(f, /return shareInflight\(_inflight, key, \(\) => schwabFetchMetaOnce\(path, params, opts\), opts\?\.maxAgeMs\);/);
  assert.match(f, /const SLOT_WAIT_MS = 15_000;/);
  // The check and the push stay synchronous so concurrent callers cannot overspend.
  assert.match(f, /if \(!\(await waitForSlot\(\)\)\) \{[\s\S]{0,260}\}\s*_reqLog\.push\(Date\.now\(\)\);/);
  assert.doesNotMatch(f, /waitMs < 5000/);
});

test("whale scanner pulls only the rule's DTE window; follow-through stops at the latest tracked expiry", async () => {
  const fe = src("server/flowAlertEngine.ts");
  assert.doesNotMatch(fe, /maxDte: 90/);
  assert.equal((fe.match(/maxDte: Math\.max\(1, getFlowConfig\(\)\.maxDte\)/g) ?? []).length, 2);
  const { followMaxDte } = await import("../../shared/whaleFollowDte");
  const now = Date.parse("2026-10-27T15:00:00Z");
  assert.equal(followMaxDte(["2026-10-28", "2026-10-30"], now), 4);
  assert.equal(followMaxDte(["2026-10-27"], now), 1);
  assert.equal(followMaxDte(["garbage"], now), 365, "unknown expiry keeps the wide pull");
  assert.equal(followMaxDte([], now), 1);
});

test("screen reads are interactive; background engines capped lower during the boot ramp", () => {
  const s = src("server/schwab.ts");
  assert.match(s, /export const schwabRequestContext = new AsyncLocalStorage/);
  assert.match(s, /schwabRequestContext\.getStore\(\)\?\.interactive === true/);
  assert.match(s, /const BOOT_BACKGROUND_REQ_PER_MIN = 60;/);
  const i = src("server/index.ts");
  assert.match(i, /app\.use\("\/api", \(req, _res, next\) => schwabRequestContext\.run\(\{ interactive: true, route: req\.path\.slice\(0, 60\) \}, next\)\)/);
});

test("flow preview: one scan per 30 s serves every poller", () => {
  const f = src("server/flowAlertEngine.ts");
  assert.match(f, /const PREVIEW_TTL_MS = 30_000;/);
  assert.match(f, /if \(_previewMemo && now - _previewMemo\.at < PREVIEW_TTL_MS\) return _previewMemo\.p;/);
});

test("Models: an empty build backs off (20 s doubling, 2 min cap in the session, 5 min outside) and never overwrites the saved session snapshot", () => {
  const r = src("server/routes.ts");
  assert.match(r, /holdMs: entry\?\.empty \? emptyRetryDelayMs\(modelsEmptyStreak\.get\(cacheKey\) \?\? 1, marketOpen \? EMPTY_RETRY_SESSION_CAP_MS : EMPTY_RETRY_CAP_MS\) : MODELS_CACHE_MS,/);
  assert.match(r, /modelsEmptyStreak\.set\(cacheKey, modelsBuildEmpty\(data\) \? \(modelsEmptyStreak\.get\(cacheKey\) \?\? 0\) \+ 1 : 0\);/);
  assert.match(r, /if \(!modelsBuildEmpty\(data\)\) await writeCache\(`models-/);
  const c = src("client/src/lib/retryUntilReady.ts");
  assert.match(c, /export const NOT_READY_RETRY_MS = 30_000;/);
});

test("market closed: a chain read after the last settled close is served as the last-session copy (not stale), an older one is not", async () => {
  const { staleServeDecision, lastSettledCloseMs } = await import("../../server/schwabDataPolicy");
  const night = Date.parse("2026-10-28T03:28:00Z"); // Tue 23:28 ET
  const settled = lastSettledCloseMs(night)!;
  assert.equal(new Date(settled).toISOString(), "2026-10-27T20:15:00.000Z"); // 16:15 ET
  const afterClose = Date.parse("2026-10-27T21:00:00Z");
  const ok = staleServeDecision(afterClose, "chains", "self-throttle", night);
  assert.equal(ok.serve, true);
  assert.equal((ok as any).freshness.stale, false, "the latest data that exists is not a failed refresh");
  assert.equal((ok as any).freshness.lastSession, true);
  assert.match((ok as any).freshness.reason, /market closed, last-session copy/);
  const midSession = Date.parse("2026-10-27T17:00:00Z");
  assert.equal(staleServeDecision(midSession, "chains", "self-throttle", night).serve, false, "a mid-session copy is not the close");
  assert.equal(staleServeDecision(afterClose, "quotes", "self-throttle", night).serve, false, "quotes move after hours");
  const rth = Date.parse("2026-10-28T15:00:00Z");
  assert.equal(staleServeDecision(afterClose, "chains", "self-throttle", rth).serve, false, "in session the age cap applies");
});

// Review, 2026-12-07 (PR #340): the direction call reads a quote no older than 20 s (getQuotes maxAgeMs). Sharing a
// call on the wire, with a stubbed fetch: a caller with no limit is unchanged; a caller with a limit joins a fresh
// shared answer; when the shared answer is older, concurrent limit callers share one follow-up call.
type R = { freshness: { asOfMs: number } | null; n: number };
const stub = () => {
  let calls = 0;
  const gates: Array<(r: R) => void> = [];
  const run = (asOfMs: number) => () => new Promise<R>((res) => { calls++; gates.push((r) => res(r)); }).then((r) => ({ ...r, freshness: { asOfMs } }));
  return { run, calls: () => calls, release: (k: number, n: number) => gates[k]({ freshness: null, n }) };
};
const tick = () => new Promise((r) => setImmediate(r));

test("in-flight sharing: callers with no limit share one call, as before", async () => {
  const { shareInflight } = await import("../../server/inflightShare");
  const m = new Map<string, Promise<R>>(), s = stub(), now = () => 1_000_000;
  const a = shareInflight(m, "q", s.run(1_000_000), undefined, now);
  const b = shareInflight(m, "q", s.run(1_000_000), undefined, now);
  assert.equal(s.calls(), 1);
  s.release(0, 7);
  assert.deepEqual([(await a).n, (await b).n], [7, 7]);
  assert.equal(m.size, 0, "the key is cleared once answered");
  // Even an old answer is shared with a caller that set no limit.
  const c = shareInflight(m, "q", s.run(1), undefined, now), d = shareInflight(m, "q", s.run(1), undefined, now);
  s.release(1, 8);
  assert.deepEqual([(await c).n, (await d).n], [8, 8]);
  assert.equal(s.calls(), 2);
});

test("in-flight sharing: a caller with a limit joins a shared answer that is fresh enough", async () => {
  const { shareInflight } = await import("../../server/inflightShare");
  const m = new Map<string, Promise<R>>(), s = stub(), now = () => 1_000_000;
  const a = shareInflight(m, "q", s.run(1_000_000 - 5_000), undefined, now);
  const b = shareInflight(m, "q", s.run(0), 20_000, now);
  s.release(0, 1);
  assert.equal((await a).n, 1);
  assert.equal((await b).n, 1, "a 5 s old answer is inside a 20 s limit");
  assert.equal(s.calls(), 1);
});

test("in-flight sharing: when the shared answer is too old, concurrent limit callers share one follow-up call", async () => {
  const { shareInflight, freshKey } = await import("../../server/inflightShare");
  const m = new Map<string, Promise<R>>(), s = stub(), now = () => 1_000_000;
  const plain = shareInflight(m, "q", s.run(1_000_000 - 25_000), undefined, now); // answered from a 25 s old copy
  const followers = [1, 2, 3, 4].map(() => shareInflight(m, "q", s.run(1_000_000), 20_000, now));
  s.release(0, 1);
  assert.equal((await plain).n, 1, "the caller with no limit keeps the old answer");
  await tick(); await tick();
  assert.equal(s.calls(), 2, "four limit callers, one follow-up call between them");
  assert.ok(m.has(freshKey("q")));
  s.release(1, 2);
  for (const f of followers) assert.equal((await f).n, 2);
  assert.equal(m.size, 0);
});

test("lean call request rate per open ticker, against the 100-a-minute budget", async () => {
  const { LEAN_REFETCH_LIVE_MS, LEAN_SERVER_CACHE_MS } = await import("../../shared/tickerLean");
  const { FRESH_TTL_MS, chainLadderSegments } = await import("../../server/schwabDataPolicy");
  const lean = src("server/tickerLean.ts");
  assert.match(lean, /getOptionChainLadder\(key, 45\)/);
  const segments = chainLadderSegments(45).length;
  assert.equal(segments, 4);
  assert.match(src("server/schwab.ts"), /const MAX_REQ_PER_MIN = 100;/);
  // Per build: the price quote (no older than 20 s, so asked every build), the market, volatility and sector quotes
  // (30 s cache), the 4 chain segments (60 s cache, shared with other cards). Volatility readings (5 min) and the
  // held flow scan (5 min) are left out: under 0.5 a minute together.
  const perMin = (builds: number) => builds + Math.min(builds, 60_000 / FRESH_TTL_MS.quotes) + segments * Math.min(builds, 60_000 / FRESH_TTL_MS.chains);
  const one = perMin(60_000 / LEAN_REFETCH_LIVE_MS); // one viewer: one build per ask
  const many = perMin(60_000 / LEAN_SERVER_CACHE_MS); // several viewers: one build per server hold
  assert.ok(one >= 6 && one <= 7, `one viewer: ${one.toFixed(2)} requests a minute`);
  assert.equal(many, 9, "several viewers: up to 3 builds a minute");
  assert.ok(many <= 10 && many / 100 <= 0.1, `${many} of the 100-a-minute budget per open ticker`);
});
