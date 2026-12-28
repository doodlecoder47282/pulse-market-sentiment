// Independent calculation check, flow and scores (docs/CALC_CHECK_2026-12-22.md, item R-X2). Expected figures are
// worked out by hand or by code in this file, never by the function under test. Cases that fail today are listed
// in the document, not here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteTag } from "../../shared/flowTag";
import { printSide } from "../../shared/printSide";
import { buildSchwabFlow } from "../../server/schwabFlow";
import { activeFlow } from "../../shared/tickerFlow";
import { flagRead, newMemory, type BigRow } from "../../shared/bigOrders";
import { readStructures, type LegPrint } from "../../shared/structures";
import { largerSide } from "../../shared/flowSummary";
import { sharePct } from "../../shared/volumeAccount";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { getFlowConfig } from "../../server/flowConfig";
import { askSideRead, newLedger, observe, summarize } from "../../server/flowAttribution";
import { tickerLean, rsi, LEAN_WEIGHTS, type LeanInput } from "../../shared/tickerLean";
import { premiumRollup } from "../../shared/netPremium";
import { sampleRows } from "../../server/netPremiumSample";
import { computeSqueezeIndicator } from "../../server/playbook";

// server/flow.ts and server/flowAlertEngine.ts open the database on import, so the functions checked are taken from
// their source text, as flow-gate-review.test.ts does.
function fromSource(file: string, names: string[], deps: Record<string, unknown>): any {
  const src = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  const body = names.map((n) => { const i = src.indexOf(`export function ${n}(`); assert.ok(i >= 0, n); return src.slice(i + 7, src.indexOf("\n}\n", i) + 2); }).join("\n");
  return new Function(...Object.keys(deps), `${stripTypeScriptTypes(body)}\nreturn { ${names.join(", ")} };`)(...Object.values(deps));
}
const { classifyAggressor } = fromSource("server/flow.ts", ["classifyAggressor"], { printSide });
const { isWhale } = fromSource("server/flowAlertEngine.ts", ["gateInputs", "isWhale"], { getFlowConfig, askSideRead });

const near = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `code ${a}, independent ${b}`);

test("premium = contracts x price x 100; side; volume over open interest", async () => {
  const c = (o: object) => [{ symbol: "X", strikePrice: 100, daysToExpiration: 3, bid: 1, ask: 1.2, last: 1.2, mark: 1.1, openInterest: 200, totalVolume: 1000, ...o }];
  const chain: any = { underlying: { last: 100 }, callExpDateMap: { "2026-12-25:3": { "100.0": c({}), "105.0": c({ strikePrice: 105, totalVolume: 399 }) } }, putExpDateMap: { "2026-12-25:3": { "100.0": c({ last: 1, totalVolume: 600 }) } } };
  const f: any = await buildSchwabFlow("X", { chain });
  assert.equal(f.contracts.length, 2, "399 on 200 is under twice");
  const call = f.contracts.find((x: any) => x.type === "C"), put = f.contracts.find((x: any) => x.type === "P");
  near(call.notional, 1000 * 1.1 * 100); near(call.volOiRatio, 5); assert.equal(call.tag, "AT_ASK"); assert.equal(put.tag, "AT_BID");
  const a = activeFlow(f.contracts); near(a.up, 110_000 + 66_000); near(a.down, 0);
  assert.equal(quoteTag(1.0, 1.0, 1.01).tag, "AT_BID"); assert.equal(quoteTag(1.01, 1.0, 1.01).tag, "AT_ASK");
  assert.equal(printSide({ bid: 1, ask: 1.1, last: 1 }), "bid"); assert.equal(printSide({ bid: 1, ask: 1.1, last: 1.1 }), "ask"); assert.equal(printSide({ bid: 1, ask: 1.1, last: 1.05 }), "between");
  const g = classifyAggressor([{ side: "C", volume: 10, bid: 2, ask: 2.2, last: 2.2 }, { side: "P", volume: 5, bid: 2, ask: 2.2, last: 2 }]);
  near(g.boughtCallPrem, 2200); near(g.soldPutPrem, 1000);
  assert.equal(Number(sharePct(64, 100)), 64);  assert.equal(largerSide(100, 91), "even"); assert.equal(largerSide(100, 89), "calls");
});

const T0 = Date.UTC(2026, 11, 22, 16, 0);
const row = (o: Partial<BigRow>): BigRow => ({ occ: "A", type: "C", strike: 100, expiry: "2027-01-15", added: 0, cum: 1000, first: false, oi: 10_000, last: 5, bid: 4.8, ask: 5, tradeMs: T0, delta: 0.5, ...o });
test("big orders: every documented threshold, on the line and just under it", () => {
  const ids = (symbol: string, r: Partial<BigRow>, prior: number[] = []) => {
    const mem = newMemory(); if (prior.length) mem.adds.set("A", prior);
    return flagRead({ symbol, day: "2026-12-22", readMs: T0, spot: 100, rows: [row(r)], mem }).flatMap((o) => o.rules.map((h) => h.id));
  };
  assert.deepEqual(ids("ABC", { added: 500 }), ["premium"]); assert.deepEqual(ids("ABC", { added: 499 }), []);
  assert.deepEqual(ids("SPY", { added: 2000 }), ["premium"]); assert.deepEqual(ids("SPY", { added: 1999 }), []);
  assert.deepEqual(ids("ABC", { cum: 250, oi: 50 }), ["vol_oi"]); assert.deepEqual(ids("ABC", { cum: 249, oi: 49 }), []); assert.deepEqual(ids("ABC", { cum: 1000, oi: 201 }), []);
  assert.deepEqual(ids("ABC", { cum: 250, oi: 0 }), ["new_strike"]); assert.deepEqual(ids("ABC", { cum: 249, oi: 0 }), []);
  assert.deepEqual(ids("ABC", { added: 250, last: 1 }, [10, 25, 40]), ["size"]); assert.deepEqual(ids("ABC", { added: 250, last: 1 }, [10, 26, 40]), ["burst"]);
  assert.deepEqual(ids("ABC", { added: 250, last: 1 }, [10, 51, 60]), []); assert.deepEqual(ids("ABC", { added: 250, last: 1 }, [10, 10]), []);
});

test("whale gate: $2.5M, 15 times open interest, 1 to 3 days, ask side, delta 0.20 to 0.80; observed premium", () => {
  const c = (o: object): any => ({ occ: "A", type: "C", strike: 100, dte: 2, volume: 15_000, openInterest: 1000, volOiRatio: 15, isNewStrike: false, bid: 1.6, ask: 1.7, last: 1.7, mid: 1.7, notional: 2_500_000, tag: "AT_ASK", delta: 0.5, ...o });
  assert.equal(isWhale(c({})).whale, true);
  for (const o of [{ notional: 2_499_999 }, { volOiRatio: 14.99 }, { dte: 0 }, { dte: 4 }, { tag: "MID" }, { delta: 0.19 }, { delta: 0.81 }]) assert.equal(isWhale(c(o)).whale, false, JSON.stringify(o));
  const ob = (s: number, volume: number, last: number) => ({ atMs: T0 + s * 1000, volume, last, bid: 1, ask: 1.2, mark: 1.1, tradeTimeMs: T0 + s * 1000 - 5, quoteTimeMs: T0 + s * 1000 });
  const s = summarize(observe(observe(newLedger("A", "d", ob(0, 100, 1.2)), ob(30, 400, 1.2)), ob(60, 500, 1)), T0 + 60_000);
  near(s.premiumSinceFirstScan, 300 * 1.2 * 100 + 100 * 1 * 100); near(s.preScanPremiumAtMid, 100 * 1.1 * 100); near(s.askShare!, 0.75);
});

test("structures: pairing, net debit and credit, break-even, dollars", () => {
  const leg = (o: Partial<LegPrint>): LegPrint => ({ occ: "a", symbol: "X", expiry: "2027-01-15", type: "C", strike: 100, basis: "read", at: T0, step: T0, tradeMs: T0, contracts: 1000, price: 4, bid: 3.8, ask: 4, multiple: 12, delta: 0.5, spot: 101, ...o });
  const one = (a: LegPrint, b: LegPrint) => readStructures({ prints: [a, b], posted: new Map(), today: "2026-12-22" }).rows[0];
  const hi = leg({ occ: "b", strike: 105, price: 1.5, bid: 1.5, ask: 1.7, delta: 0.3, contracts: 950 });
  const v = one(leg({}), hi);
  assert.equal(v.kind, "vertical"); near(v.net!, 2.5); near(v.dollars!, 2.5 * 950 * 100); assert.deepEqual(v.breakEven, [102.5]); near(v.delta!, 0.2);
  const credit = one(leg({ price: 3.8 }), { ...hi, price: 1.7 }); near(credit.net!, -2.1); assert.deepEqual(credit.breakEven, [102.1]);
  const s = one(leg({}), leg({ occ: "p", type: "P", price: 3, bid: 2.8, ask: 3 })); assert.equal(s.kind, "straddle"); near(s.net!, 7); assert.deepEqual(s.breakEven, [93, 107]);
  assert.equal(one(leg({}), { ...hi, contracts: 899 }), undefined, "sizes over a tenth apart"); assert.equal(one(leg({}), { ...hi, tradeMs: T0 + 2001 }), undefined, "over two seconds");
});

const closes = Array.from({ length: 40 }, (_, i) => 100 + 3 * Math.sin(i / 2) + i * 0.05);
const base: LeanInput = { spot: 104, closes, todayPct: 1, volumePace: 1.5, ceiling: 110, floor: 101, gammaBelowOverAbove: null, pricedMiddle: null, flowUp: 3e6, flowDown: 1e6, flowContracts: 9, strength5: 2, marketPct: 0.5, vixPct: -3, sector5: 1, sectorFund: "XLK", sectorName: "tech", vix: 15, vix3m: 18, vvix: 90, dealerGamma: 0.4, dealerCharm: -0.3, dealerVanna: 0.2 };
test("lean: the score from the stated weights, and the direction of every input", () => {
  // RSI, Wilder's smoothing written as gains and losses.
  const series = [...closes, 104], ch = series.slice(1).map((x, i) => x - series[i]);
  let g = ch.slice(0, 14).reduce((s, x) => s + Math.max(x, 0), 0) / 14, l = ch.slice(0, 14).reduce((s, x) => s - Math.min(x, 0), 0) / 14;
  for (const x of ch.slice(14)) { g += (Math.max(x, 0) - g) / 14; l += (-Math.min(x, 0) - l) / 14; }
  const R = 100 * g / (g + l); near(rsi(series)!, R, 1e-9);
  const cl = (x: number) => Math.min(1, Math.max(-1, x)), avg = closes.slice(-20).reduce((s, x) => s + x, 0) / 20, damp = 1 - 0.5 * 0.4;
  const fade = R > 70 ? Math.max(0, (85 - R) / 15) : R < 30 ? Math.max(0, (R - 15) / 15) : 1;
  const w: Array<[number, number]> = [[0.15 * damp, cl((104 / avg - 1) * 20)], [0.13 * damp, cl((104 / closes[35] - 1) * 12.5)], [0.08 * damp, cl((R - 50) / 20) * fade], [0.10, 0.5 * 0.5], [0.10, (6 - 3) / 9], [0.05, 0.5], [0.09, 2 / 6], [0.10, (0.5 + 0.6) / 2], [0.07, 1 / 3], [0.05, cl((0.92 - 15 / 18) / 0.1)], [0.04, 0.3], [0.04, 0.2 * 0.6]];
  const want = Math.round(50 + 50 * w.reduce((s, [a, b]) => s + a * b, 0) / w.reduce((s, [a]) => s + a, 0));
  assert.equal(tickerLean(base).score, want);
  near(Object.values(LEAN_WEIGHTS).reduce((s, x) => s + x, 0), 1);
  const vote = (k: string, o: Partial<LeanInput>) => tickerLean({ ...base, ...o }).votes.find((v) => v.key === k)!.vote as number;
  const sign: Array<[string, Partial<LeanInput>, number]> = [["trend", { spot: 90 }, -1], ["momentum", { spot: 90, ceiling: 95, floor: 80 }, -1], ["volume", { todayPct: -1 }, -1], ["gammaRoom", { ceiling: 105 }, -1], ["flow", { flowUp: 1e6, flowDown: 3e6 }, -1], ["strength", { strength5: -2 }, -1], ["market", { marketPct: -0.5, vixPct: 3 }, -1], ["sector", { sector5: -1 }, -1], ["volRegime", { vix: 20 }, -1], ["charm", { dealerCharm: 0.3 }, -1], ["vanna", { vixPct: 3 }, -1]];
  for (const [k, o, s] of sign) { assert.equal(Math.sign(vote(k, o)), s, k); }
});

test("squeeze tally: the points of the rules that fired, added by hand", () => {
  const x = computeSqueezeIndicator({ spot: 690, gamma: { callWall: 697, putWall: 685, regime: "positive", totalGex: 2e9, zeroGamma: 684, pcrOi: 1.2 }, term: { ratio9dOver30d: 0.88 }, vix: { value: 15, changePct: -4 }, vvix: { value: 90 }, skew: { value: 155 } } as any);
  // Up: ceiling within 1.5% 25, long gamma 10, above the turning point 5, 9-day under 30-day 10, VIX falling 10. Down: floor 25, SKEW 6.
  assert.equal(x.score, 60 - 31); assert.equal(x.probability, 91);
});

test("net premium on the sample edition's rows: at the ask minus at the bid, summed again here", () => {
  // The side below is the app's own rule, re-applied: this confirms the adding up, not the side (F1 in the document).
  const rows = sampleRows("SPY", T0 + 4 * 3_600_000), got = premiumRollup(rows, "1D"), day = got.sessions[0].day;
  const net = { C: 0, P: 0 }; let total = 0;
  for (const x of rows.filter((q) => q.day === day && q.vol > 0)) {
    total += x.prem;
    if (x.bid == null || x.ask == null || x.last == null || !(x.ask > 0) || x.ask < x.bid) continue;
    const hair = Math.max(0.01, (x.ask - x.bid) / 50), mid = (x.ask + x.bid) / 2;
    net[x.side] += x.prem * (x.last >= x.ask - hair ? 1 : x.last <= x.bid + hair ? -1 : x.last > mid + hair ? 1 : x.last < mid - hair ? -1 : 0);
  }
  assert.ok(total > 0); near(got.netCall, net.C, 1); near(got.netPut, net.P, 1); near(got.total, total, 1);
});
