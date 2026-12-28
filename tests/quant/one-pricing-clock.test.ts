// One pricing clock (December 28, 2026): the 12-expiry gamma map (GEX heatmap, Chart gamma map, Regime) prices its options
// at the chain's own time in the session and at the last settle outside it, as Heatseeker and the 0DTE map do; the sample's
// options are priced at their quotes' time. Before, both used the reader's clock, so the turning point slid overnight.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { demoChain } from "../../server/demoMarket.ts";
import { buildThermalHeatmap } from "../../server/thermalHeatmap.ts";
import { chainPricingClock } from "../../server/odteForward.ts";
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
