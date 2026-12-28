// One pricing clock (December 28, 2026): the 12-expiry gamma map (GEX heatmap, Chart gamma map, Regime) prices its options
// at the chain's own time in the session and at the last settle outside it, as Heatseeker and the 0DTE map do; the sample's
// options are priced at their quotes' time. Before, both used the reader's clock, so the turning point slid overnight.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { demoChain } from "../../server/demoMarket.ts";
import { buildThermalHeatmap } from "../../server/thermalHeatmap.ts";
import { chainPricingClock } from "../../server/pricingClock.ts";
import { killboxRead } from "../../server/killboxRead";
import { buildOdteForward } from "../../server/odteForward.ts";
import { gexByStrikeFromChain, repricedFlipFromChain } from "../../server/gammaProfile.ts";
import { buildGammaStructure } from "../../server/sources.ts";
import { horizonFromChain } from "../../server/levelHorizonMath.ts";
import { buildChainAudit } from "../../server/chainAudit.ts";
import { buildHeatseeker } from "../../server/heatseeker.ts";
import { exposureRowsFromSchwabChain } from "../../server/schwabChainRows.ts";
import { bucketByStrike, buildExposureProfile } from "../../server/exposureProfile.ts";
import { mergeChainSegments } from "../../server/schwabDataPolicy.ts";
import { addDays, etDate, etWallToEpochMs } from "../../server/exchangeCalendar.ts";

const T = (d: string, h: number, m = 0) => etWallToEpochMs(d, h * 60 + m), DAY = "2026-12-23"; // a Wednesday, full session
const SETTLE = T(DAY, 16, 15);
const chain = (sym: string, t: number, from = etDate(t)): any => ({ ...demoChain({ symbol: sym, contractType: "ALL", strikeCount: 120, fromDate: from, toDate: addDays(DAY, 40) }, t), receivedAtMs: t });
const at = (t: number, ch: any, sym = "$SPX") => { const now = Date.now; Date.now = () => t; try { return buildThermalHeatmap(ch, sym, ch.underlying.last, "gex"); } finally { Date.now = now; } };
const numbers = (h: any) => ({ levels: h.levels, totals: h.strikeTotals, pricedAtMs: h.pricedAtMs });

test("the clock: a chain's own receive time in the session, the last settle outside it", () => {
  const got = T(DAY, 11);
  assert.equal(chainPricingClock(got, got + 45_000), got);
  assert.equal(chainPricingClock(T(DAY, 15, 59), T(DAY, 20)), SETTLE, "evening: every map on the settle, whenever the chain came");
  assert.equal(chainPricingClock(T(DAY, 20), T("2026-12-24", 3)), SETTLE);
  assert.equal(chainPricingClock(T(DAY, 20), T("2026-12-24", 8, 5)), SETTLE, "last night's chain before the open is still last night's");
  assert.equal(chainPricingClock(T("2026-12-24", 8, 4), T("2026-12-24", 8, 5)), T("2026-12-24", 8, 4));
  // Across a bell: a chain read just before it is priced at the bell, where what settled has no time left.
  assert.equal(chainPricingClock(T(DAY, 15, 59), T(DAY, 16, 5)), T(DAY, 16));
  assert.equal(chainPricingClock(T(DAY, 9, 29), T(DAY, 9, 31)), T(DAY, 9, 30));
  assert.equal(chainPricingClock(T("2026-12-24", 12, 59), T("2026-12-24", 13, 5)), T("2026-12-24", 13), "a half day closes at 1 PM");
  for (const bad of [null, undefined, NaN, 0, got + 60_000]) assert.equal(chainPricingClock(bad, got), got, "no usable receive time: now");
});

test("in the session every reply built from one chain gives one number; a new chain is priced at its own time", () => {
  for (const sym of ["$SPX", "SPY", "NVDA"]) {
    const t = T(DAY, 11), ch = chain(sym, t), first = numbers(at(t, ch, sym));
    for (const s of [1, 30, 59, 300]) assert.deepEqual(numbers(at(t + s * 1000, ch, sym)), first, `${sym} +${s} s`);
    assert.equal(first.pricedAtMs, t);
    assert.equal(at(t + 120_000, chain(sym, t + 60_000), sym).pricedAtMs, t + 60_000);
  }
});

test("closed: one number all evening and night from one chain, and from every re-read of the sample", () => {
  for (const sym of ["$SPX", "SPY", "NVDA"]) {
    const ch = chain(sym, T(DAY, 16, 20)), first = numbers(at(T(DAY, 16, 20), ch, sym));
    assert.equal(first.pricedAtMs, SETTLE);
    for (const t of [T(DAY, 20), T("2026-12-24", 2), T("2026-12-24", 7, 59)]) assert.deepEqual(numbers(at(t, ch, sym)), first, sym);
    for (const t of [T(DAY, 16, 21), T(DAY, 20), T(DAY, 23, 59)]) assert.deepEqual(numbers(at(t, chain(sym, t), sym)), first, `${sym} re-read`);
  }
});

test("the sample's options stand still behind a frozen quote: overnight, on a holiday and over a weekend", () => {
  const strip = (c: any) => { const { daysToExpiration: _d, ...x } = c; return x; };
  const flat = (ch: any) => Object.fromEntries([ch.callExpDateMap, ch.putExpDateMap].flatMap((m: any) => Object.entries(m).flatMap(([e, ks]: any) => Object.values(ks).flatMap((cs: any) => cs.map((c: any) => [c.symbol + e.slice(0, 10), strip(c)])))));
  const FROM = "2026-12-28"; // the same expiries asked for each time
  const eve = flat(chain("$SPX", T("2026-12-24", 13, 16), FROM));
  assert.ok(Object.keys(eve).length > 500);
  for (const t of [T("2026-12-24", 13, 17), T("2026-12-24", 23), T("2026-12-25", 12), T("2026-12-26", 12), T("2026-12-27", 23, 59)]) assert.deepEqual(flat(chain("$SPX", t, FROM)), eve, new Date(t).toISOString());
  // In the session they still move.
  assert.notDeepEqual(flat(chain("$SPX", T(DAY, 11), FROM)), flat(chain("$SPX", T(DAY, 11, 5), FROM)));
});

test("a view built from several requests is priced at the last one to arrive; the reply and the level book name the instant", () => {
  const seg = (k: string, asOfMs: number, receivedAtMs: number): any => ({ underlying: { last: 1 }, callExpDateMap: { [k]: {} }, putExpDateMap: {}, asOfMs, ageMs: 0, servedFromCache: false, stale: false, maxAgeMs: 1, staleReason: null, strikeCount: 1, strikePlan: "", strikeCoverage: null, receivedAtMs });
  assert.equal((mergeChainSegments([seg("a", 5, 90), seg("b", 5, 20)]) as any).receivedAtMs, 90);
  assert.match(readFileSync("shared/levelBook.ts", "utf8"), /pricedAtMs: h\.pricedAtMs \?\? null/);
});

/** Every other count worked out from a chain, as its tab asks for it (no clock given: the chain's own). */
const EXPOSURE = { r: 0.0425, q: 0.0115 };
const COUNTS: Record<string, (ch: any, t: number) => any> = {
  "45-day levels": (ch) => { const g = gexByStrikeFromChain(ch); return { up: g.callWall, dn: g.putWall, turn: g.zeroGamma, profile: g.profile }; },
  "Signals snapshot": (ch) => buildGammaStructure(ch),
  "horizon day": (ch, t) => horizonFromChain(ch, "day", t),
  "horizon month": (ch, t) => horizonFromChain(ch, "month", t),
  "exposures and Models": (ch, t) => {
    const spot = ch.underlying.last, nowMs = chainPricingClock(ch.receivedAtMs, t), { rows } = exposureRowsFromSchwabChain(ch, { maxDte: 45, spot, ...EXPOSURE });
    const { asOf: _reply, ...p } = buildExposureProfile("X", rows, spot, { ...EXPOSURE, nowMs });
    return { p, b: bucketByStrike(rows, spot, EXPOSURE.r, EXPOSURE.q, nowMs) };
  },
  "chain audit, killbox seed": (ch) => { const a = buildChainAudit(ch, ch.underlying.last); return { vanna: a.vanna, charm: a.charm, vomma: a.vomma, zomma: a.zomma }; },
  Killbox: (ch, t) => killboxRead(ch, "$SPX", t),
  "killbox and regime net": (ch) => repricedFlipFromChain(ch, ch.underlying.last, {}),
  Heatseeker: (ch) => { const h = buildHeatseeker(ch, "$SPX", ch.underlying.last); return { totals: h.totals, strikes: h.strikes }; },
  "0DTE map": async (ch, t) => { const { body: b } = await buildOdteForward("$SPX", t, { getOptionChain: async () => ch, getPriceHistory: async () => ({ candles: [] }) } as any); return { at: b.pricedAsOfMs, levels: b.levels, map: b.levelMap, net: b.netGex, decay: b.netCharm }; },
};
const held = async (t: number, f: () => any) => { const now = Date.now; Date.now = () => t; try { return await f(); } finally { Date.now = now; } };

test("every other count holds still too: one chain gives one number, in the session and closed", async () => {
  for (const [name, count] of Object.entries(COUNTS)) {
    for (const [read, later] of [[T(DAY, 15, 40), [T(DAY, 15, 41), T(DAY, 15, 45)]], [T(DAY, 16, 20), [T(DAY, 20), T("2026-12-24", 2), T("2026-12-24", 7, 30)]]] as [number, number[]][]) {
      const ch = chain("$SPX", read), first = await held(read, () => count(ch, read));
      assert.ok(JSON.stringify(first).length > 60, `${name} reads something`);
      for (const t of later) assert.deepEqual(await held(t, () => count(ch, t)), first, `${name} at ${new Date(t).toISOString()}`);
    }
  }
});

test("the clock is the only thing that changed: at the instant a chain arrives in the session the numbers are the wall clock's", async () => {
  const t = T(DAY, 11), ch = chain("$SPX", t);
  assert.deepEqual(await held(t + 45_000, () => gexByStrikeFromChain(ch)), gexByStrikeFromChain(ch, t));
  assert.deepEqual(await held(t + 45_000, () => buildGammaStructure(ch)), buildGammaStructure(ch, t));
  assert.deepEqual(await held(t + 45_000, () => buildChainAudit(ch, ch.underlying.last)), buildChainAudit(ch, ch.underlying.last, t));
});

test("the callers that hold the chain hand its clock on", () => {
  const src = (p: string) => readFileSync(p, "utf8");
  assert.match(src("server/exposures.ts"), /pricedAtMs = chainPricingClock\(chain\.receivedAtMs\)[\s\S]*nowMs: pricedAtMs[\s\S]*nowMs: pricedAtMs/);
  assert.match(src("server/models.ts"), /bucketByStrike\(allRows, spySpot, PRICING_RATE, SP500_YIELD, pricedAtMs\)/);
  assert.match(src("server/tickerAlpha.ts"), /nowMs: number = chainPricingClock\(chain\?\.receivedAtMs\)/);
  const routes = src("server/routes.ts");
  assert.equal(routes.match(/contractYears\(ek, c, pricedAtMs\)/g)?.length, 1, "the regime headline");
  assert.equal(src("server/killboxRead.ts").match(/contractYears\(ek, c, pricedAtMs\)/g)?.length, 1, "the Killbox");
  assert.ok(!/contractYears\(ek, c\)/.test(routes));
});
