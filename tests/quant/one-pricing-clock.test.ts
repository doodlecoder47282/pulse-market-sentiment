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
import { atmIvTermFromChain, atmTermAt, varianceToClose } from "../../server/tickerConeMath.ts";
import { contractYears } from "../../server/chainClock.ts";
import { buildQuarterlyTrajectory } from "../../server/quarterlyTrajectory.ts";
import { sessionCloseMs } from "../../shared/exchangeCalendar.ts";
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

test("a chain from an earlier session is never priced before that session's settle, so what settled stays out (review of PR #415)", () => {
  for (const [what, read, asked, settle] of [
    ["overnight", T(DAY, 15, 55), T("2026-12-24", 8, 5), SETTLE],
    ["overnight, at 9:29 AM", T(DAY, 15, 55), T("2026-12-24", 9, 29), SETTLE],
    ["a half day, then a holiday and a weekend", T("2026-12-24", 12, 55), T("2026-12-28", 8, 5), T("2026-12-24", 13, 15)],
    ["the half day after Thanksgiving", T("2026-11-27", 12, 55), T("2026-11-30", 8, 5), T("2026-11-27", 13, 15)],
    ["a holiday between two sessions", T("2026-11-25", 15, 55), T("2026-11-27", 8, 5), T("2026-11-25", 16, 15)],
    ["a chain two sessions old", T("2026-12-22", 15, 55), T("2026-12-24", 8, 5), SETTLE],
  ] as [string, number, number, number][]) {
    assert.equal(chainPricingClock(read, asked), settle, what);
    const ch = chain("$SPX", read), net = (t: number) => gexByStrikeFromChain(ch, chainPricingClock(read, t)).profile.reduce((a, p) => a + p.netGex, 0);
    assert.equal(net(asked), net(settle + 60_000), `${what}: the same number as all night`);
  }
  // The day's own open takes over from it at 9:30.
  assert.equal(chainPricingClock(T(DAY, 15, 55), T("2026-12-24", 9, 31)), T("2026-12-24", 9, 30));
});

const DEC31 = sessionCloseMs("2026-12-31")!;
test("a cone's volatility and its time belong to one instant: closed, the implied move holds and stays what the options cost", () => {
  for (const sym of ["$SPX", "NVDA"]) {
    const read = T("2026-12-24", 13, 20), ch = chain(sym, read), spot = ch.underlying.last;
    const move = (t: number) => { const { term, pricedAtMs } = atmTermAt(ch, spot, t); return Math.sqrt(varianceToClose(term, DEC31, pricedAtMs)); };
    const first = move(read);
    for (const t of [T("2026-12-25", 12), T("2026-12-27", 12), T("2026-12-28", 7, 59)]) assert.equal(move(t), first, sym);
    // The price of the December 31 options nearest the price now: call plus put, times root(pi / 2), is one standard deviation.
    const day = (m: any) => m[Object.keys(m).find((k) => k.startsWith("2026-12-31"))!];
    const k = Object.keys(day(ch.callExpDateMap)).sort((a, b) => Math.abs(+a - spot) - Math.abs(+b - spot))[0];
    const mid = (m: any) => { const c = day(m)[k].find((x: any) => x.optionRoot !== "SPX") ?? day(m)[k][0]; return (c.bid + c.ask) / 2; };
    const priced = (mid(ch.callExpDateMap) + mid(ch.putExpDateMap)) * Math.sqrt(Math.PI / 2) / spot;
    assert.ok(Math.abs(first / priced - 1) < 0.05, `${sym}: cone ${first} against options ${priced}`);
    // The reader's clock, as it was: the same unchanged options, a third less movement by Monday morning.
    const late = T("2026-12-28", 7, 59), old = Math.sqrt(varianceToClose(atmIvTermFromChain(ch, spot, (e, c) => contractYears(e, c, late)), DEC31, late));
    assert.ok(old < 0.8 * priced, `${sym}: ${old}`);
  }
});

test("the 13-week cone stands still while the market is closed, and its first week always has a session left", () => {
  const IN = { spot: 7466, vix: 16, vix9d: 15, vix3m: 18, callWall: 7600, putWall: 7300, gammaFlip: 7470, maxPain: 7450, totalGex: 1e9, composite: 50, skew: 130 };
  for (const [read, later] of [
    [T(DAY, 16, 20), [T("2026-12-24", 2), T("2026-12-24", 7, 59)]], // a Wednesday night
    [T("2026-12-17", 16, 20), [T("2026-12-18", 2), T("2026-12-18", 7, 59)]], // Thursday into Friday: week 1 stays this Friday
    [T("2026-12-24", 13, 20), [T("2026-12-25", 12), T("2026-12-27", 12), T("2026-12-28", 7, 59)]], // the week's last session was Thursday
  ] as [number, number[]][]) {
    const ch = chain("$SPX", read), weeks = (t: number) => { const { term, pricedAtMs } = atmTermAt(ch, ch.underlying.last, t); return buildQuarterlyTrajectory({ ...IN, ivTerm: term, pricedAtMs, nowMs: t }).weeks; };
    const first = weeks(read);
    assert.ok(first[0].tYears! > 0 && first[0].bull > first[0].bear, "week 1 is ahead");
    for (const t of later) assert.deepEqual(weeks(t), first, new Date(t).toISOString());
  }
  assert.equal(buildQuarterlyTrajectory({ ...IN, realizedVol20d: 0.15, nowMs: T("2026-12-24", 14) }).weeks[0].weekEndDate, "2027-01-01");
});

test("the cones take their term and their clock from one read, and only session reads are saved for grading", () => {
  const src = (p: string) => readFileSync(p, "utf8");
  assert.match(src("server/tickerProjection.ts"), /\(\{ term, pricedAtMs \} = atmTermAt\(chain, last, nowMs\)\)/);
  assert.match(src("server/tickerProjection.ts"), /varianceToClose\(term, closes\[n - 1\], pricedAtMs\)/);
  assert.match(src("server/routes.ts"), /pricedAtMs: conePricedAtMs \} = atmTermAt\(/);
  assert.match(src("server/projectionRecordStore.ts"), /nowMs < open \+ 15 \* 60_000 \|\| nowMs >= close\) return;/);
  // A saved session read, a minute after its chain arrived: the 10-day band moves by less than a thousandth of its width.
  const t = T(DAY, 10), ch = chain("NVDA", t), spot = ch.underlying.last, close = sessionCloseMs("2027-01-07")!, now = t + 60_000;
  const { term, pricedAtMs } = atmTermAt(ch, spot, now);
  const a = Math.sqrt(varianceToClose(term, close, pricedAtMs)), b = Math.sqrt(varianceToClose(atmIvTermFromChain(ch, spot, (e, c) => contractYears(e, c, now)), close, now));
  assert.ok(Math.abs(a / b - 1) < 1e-3, `${a} ${b}`);
});
