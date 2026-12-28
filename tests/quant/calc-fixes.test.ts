// The defects the calculation check found (docs/CALC_CHECK_2026-12-22.md, PR #393), each as a case that failed before
// the fix. F1 trade side, F2 impossible spread, F3 carry in the volatility, F4 band words, M1 to M4 labels.
import { PRICING_RATE, SP500_YIELD } from "../../shared/pricingInputs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { printSide, SIDE_RULE_VERSION } from "../../shared/printSide";
import { PRINT_SIDE_SQL, premiumRollup } from "../../shared/netPremium";
import { sampleRows } from "../../server/netPremiumSample";
import { createPremiumReader } from "../../server/premiumRecord";
import { earlierRuleDays, initPremiumDaily, keepFinishedDays, readPremiumDays } from "../../server/premiumHistory";
import { readStructures, type LegPrint } from "../../shared/structures";
import { bsPrice, gamma } from "../../server/greeks";
import { buildHeatseeker } from "../../server/heatseeker";
import { gexByStrikeFromChain } from "../../server/gammaProfile";
import { exposureRowsFromSchwabChain } from "../../server/schwabChainRows";
import { buildGammaStructure } from "../../server/sources";
import { maxPainCounts, maxPainShort } from "../../shared/chartBannerWords";
import { LEAN_NOTE, LEAN_VOTING, tickerLean } from "../../shared/tickerLean";
import { computeSqueezeIndicator } from "../../server/playbook";
import { squeezePoints, squeezeSum } from "../../shared/squeezePoints";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const NOW = Date.UTC(2026, 11, 22, 16); // Tuesday, December 22, 2026, 11:00 AM ET

test("F1: every one- to four-cent quote from $0.01 to $50, each cent of it, in code and in SQL", () => {
  const db = new DatabaseSync(":memory:");
  const one = db.prepare(`SELECT ${PRINT_SIDE_SQL} AS ps FROM (SELECT ? AS bid, ? AS ask, ? AS last)`);
  let n = 0;
  for (let b = 1; b <= 5000; b++) for (const w of [1, 2, 3, 4]) for (let k = 0; k <= w; k++) {
    const q = { bid: b / 100, ask: (b + w) / 100, last: (b + k) / 100 }, want = k * 2 === w ? "between" : k * 2 < w ? "bid" : "ask";
    if (printSide(q) !== want) assert.fail(`${JSON.stringify(q)}: ${printSide(q)}, should be ${want}`);
    if (b % 7 === 0) assert.equal((one.get(q.bid, q.ask, q.last) as any).ps, want, JSON.stringify(q));
    n++;
  }
  assert.equal(n, 70_000);
  assert.equal(printSide({ bid: 1, ask: 1, last: 1 }), "between", "bid and ask the same price: neither side");
  assert.equal(printSide({ bid: 1, ask: 1.01, last: 1.02 }), "ask"); assert.equal(printSide({ bid: 1, ask: 1.01, last: 0.99 }), "bid");
});

test("F1: from five cents up the rule gives what it gave before", () => {
  const before = (bid: number, ask: number, last: number) => { const e = Math.max(0.01, 0.02 * (ask - bid)), m = (bid + ask) / 2; return last >= ask - e ? "ask" : last <= bid + e ? "bid" : last > m + e ? "ask" : last < m - e ? "bid" : "between"; };
  for (let b = 1; b <= 3000; b += 7) for (const w of [5, 8, 10, 25, 60, 150, 400]) for (let k = -2; k <= w + 2; k++) {
    if (b + k <= 0) continue;
    const bid = b / 100, ask = (b + w) / 100, last = (b + k) / 100;
    assert.equal(printSide({ bid, ask, last }), before(bid, ask, last), `${bid} ${ask} ${last}`);
  }
});

test("F1: the longer net premium views save with the new rule and sum old-rule sessions again; no row is deleted", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE contract_vol_5m (day TEXT, occ TEXT, step INTEGER, symbol TEXT, expiry TEXT, strike REAL, side TEXT, vol INTEGER, cum INTEGER, baseline INTEGER, oi INTEGER, last REAL, prem REAL, bid REAL, ask REAL, PRIMARY KEY (day, occ, step))`);
  db.prepare("INSERT INTO contract_vol_5m VALUES ('2026-12-21','SPY261224C00690000',?,'SPY','2026-12-24',690,'C',10000,10000,0,1,1.0,1000000,1.0,1.01)").run(Date.UTC(2026, 11, 21, 16));
  // The table as PR #389 first made it, holding this session under the old rule (+$1,000,000) and one too old to sum again.
  db.exec(`CREATE TABLE premium_daily (symbol TEXT NOT NULL, day TEXT NOT NULL, net_call REAL NOT NULL, net_put REAL NOT NULL, total REAL NOT NULL, classified_pct REAL, steps INTEGER NOT NULL, close REAL, first_ms INTEGER, last_ms INTEGER, covered_pct REAL NOT NULL, saved_ms INTEGER NOT NULL, PRIMARY KEY (symbol, day))`);
  const old = db.prepare("INSERT INTO premium_daily VALUES ('SPY', ?, 1000000, 0, 1000000, 100, 1, 688, 1, 1, 100, 1)"); old.run("2026-12-21"); old.run("2026-10-01");
  assert.ok(initPremiumDaily(db as any)); assert.ok(initPremiumDaily(db as any), "a second start is harmless");
  const reader = createPremiumReader(db as any);
  assert.equal(await keepFinishedDays(db as any, reader as any, "SPY", NOW, 0), 1);
  assert.deepEqual(readPremiumDays(db as any, "SPY").map((d) => [d.day, d.netCall, d.close]), [["2026-12-21", -1_000_000, 688]]);
  assert.deepEqual(earlierRuleDays(db as any, "SPY"), ["2026-10-01"], "kept, but not in the views");
  assert.deepEqual(db.prepare("SELECT side_rule AS r FROM premium_daily ORDER BY day").all().map((x: any) => x.r), [null, SIDE_RULE_VERSION]);
  assert.equal(await keepFinishedDays(db as any, reader as any, "SPY", NOW, 0), 0, "summed again once only");
});

test("F1: the sample edition's two-cent quotes traded at the middle are on neither side", () => {
  const rows = sampleRows("NVDA", Date.UTC(2026, 11, 22, 20));
  const mid = rows.filter((x) => x.vol > 0 && x.bid != null && x.ask != null && x.last != null && Math.round((x.ask - x.bid) * 100) === 2 && Math.abs(x.last - (x.bid + x.ask) / 2) < 1e-6);
  assert.equal(mid.length, 17); for (const x of mid) assert.equal(printSide(x), "between");
  assert.ok(premiumRollup(rows, "5D").call.between + premiumRollup(rows, "5D").put.between > 0);
});

const leg = (o: Partial<LegPrint>): LegPrint => ({ occ: "a", symbol: "X", expiry: "2027-01-15", type: "C", strike: 100, basis: "read", at: NOW, step: NOW, tradeMs: NOW, contracts: 1000, price: 1, bid: 0.9, ask: 1, multiple: 12, delta: 0.5, spot: 101, ...o });
test("F2: a spread priced the impossible way round is not a spread; the four possible ones still are", () => {
  const at = (type: "C" | "P", loSide: "ask" | "bid", lo: number, hi: number) => {
    const q = (p: number, s: "ask" | "bid") => (s === "ask" ? { price: p, bid: p - 0.1, ask: p } : { price: p, bid: p, ask: p + 0.1 });
    return readStructures({ prints: [leg({ type, ...q(lo, loSide) }), leg({ occ: "b", type, strike: 105, ...q(hi, loSide === "ask" ? "bid" : "ask") })], posted: new Map(), today: "2026-12-22" });
  };
  const bad = at("C", "ask", 1, 1.5); assert.equal(bad.rows.length, 0); assert.equal(bad.rejected[0].reason, "net_outside_width");
  for (const [t, s, lo, hi] of [["C", "bid", 1, 1.5], ["P", "ask", 1.5, 1], ["P", "bid", 1.5, 1]] as const) assert.equal(at(t, s, lo, hi).rows.length, 0, `${t} ${s}`);
  for (const [t, s, lo, hi, net] of [["C", "ask", 3, 1, 2], ["C", "bid", 3, 1, -2], ["P", "ask", 1, 3, -2], ["P", "bid", 1, 3, 2]] as const) assert.equal(at(t, s, lo, hi).rows[0]?.net, net, `${t} ${s}`);
});

function chainAt(S: number) {
  const key = "2026-12-22:0", T = 300 / 525_600; let net = 0;
  const c: any = { symbol: "$SPX", underlying: { last: S, symbol: "$SPX" }, callExpDateMap: { [key]: {} }, putExpDateMap: { [key]: {} } };
  for (const t of ["C", "P"] as const) for (let K = 6700; K <= 7100; K += 25) {
    const v = 0.15 - 0.3 * Math.log(K / S), oi = Math.round(500 + 4000 * Math.exp(-(((K - (t === "C" ? 6975 : 6825)) / 60) ** 2))), m = bsPrice(S, K, v, T, PRICING_RATE, SP500_YIELD, t);
    (t === "C" ? c.callExpDateMap : c.putExpDateMap)[key][K.toFixed(1)] = [{ symbol: `SPXW  261222${t}0${K}000`, strikePrice: K, daysToExpiration: 0, openInterest: oi, totalVolume: 100, volatility: v * 100, bid: m, ask: m, last: m, mark: m }];
    net += (t === "C" ? 1 : -1) * gamma(S, K, v, T, PRICING_RATE, SP500_YIELD) * oi * S * S;
  }
  return { c, net };
}
test("F3: Heatseeker's net gamma and turning point equal Signals' and the chain's own", () => {
  for (const S of [6860, 6900, 6940]) {
    const { c, net } = chainAt(S), h = buildHeatseeker(c, "$SPX", S, "2026-12-22", NOW), g = gexByStrikeFromChain(c, NOW);
    assert.ok(Math.abs((h.totals.netGex as number) - net) < 2e6, `${S}: ${h.totals.netGex} against ${net}`);
    assert.ok(Math.abs((h.totals.zeroGamma as number) - (g.zeroGamma as number)) < 0.05);
  }
});
test("F3: the exposure rows recover the volatility the quotes were made with; every other place passes the carry", () => {
  const { c } = chainAt(6900), { rows } = exposureRowsFromSchwabChain(c, { spot: 6900, r: PRICING_RATE, q: SP500_YIELD, nowMs: NOW });
  for (const r of rows.filter((x) => Math.abs(x.strike - 6900) <= 50)) assert.ok(Math.abs(r.iv - (0.15 - 0.3 * Math.log(r.strike / 6900))) < 2e-4, `${r.type}${r.strike} ${r.iv}`);
  for (const f of ["server/odteForward.ts", "server/routes.ts", "server/heatseeker.ts", "server/schwabChainRows.ts", "server/thermalHeatmap.ts"]) {
    const calls = src(f).split("ivForClock({").slice(1).map((x) => x.slice(0, x.indexOf("})")));
    assert.ok(calls.length > 0, f); for (const x of calls) assert.match(x, /\br\b[\s\S]*\bq\b/, `${f} solves volatility without r and q`);
  }
});

test("F4: no band is called the largest", () => {
  const h = buildHeatseeker(chainAt(6900).c, "$SPX", 6900, "2026-12-22", NOW);
  assert.ok(h.pivotBands.length > 0); for (const b of h.pivotBands) assert.doesNotMatch(b.read, /largest/);
  assert.doesNotMatch(src("server/heatseeker.ts"), /`largest long-gamma/);
});

test("M1: each max pain says which expiries it counts", () => {
  assert.equal(buildGammaStructure(chainAt(6900).c, NOW).maxPainExpiry, "2026-12-22");
  assert.equal(maxPainShort("nearest"), "nearest expiry"); assert.equal(maxPainShort("pooled"), "0-45 days"); assert.equal(maxPainShort(undefined), "");
  assert.match(maxPainCounts("nearest", "2026-12-22")!, /nearest: .*2026/); assert.match(maxPainCounts("pooled")!, /0 to 45 days/); assert.equal(maxPainCounts(null), null);
  const r = src("server/routes.ts"); assert.match(r, /maxPain: g\.maxPain,\s+maxPainScope: "nearest"/); assert.match(r, /maxPain: pos\.maxPain \?\? null,\s+maxPainScope: "pooled"/);
});

test("M2: a complete lean read is 12 of 12, and the note names the two inputs that never vote", () => {
  const l = tickerLean({ spot: 101, closes: Array.from({ length: 40 }, (_, i) => 100 + 3 * Math.sin(i / 2)), todayPct: 1, volumePace: 1.5, ceiling: 110, floor: 95, gammaBelowOverAbove: 1, pricedMiddle: 100, flowUp: 3e6, flowDown: 1e6, flowContracts: 9, strength5: 1, marketPct: 0.5, vixPct: -1, sector5: 1, sectorFund: "XLK", vix: 15, vix3m: 18, vvix: 90, dealerGamma: 0.4, dealerCharm: -0.1, dealerVanna: 0.1 });
  assert.equal(LEAN_VOTING, 12); assert.equal(l.read, 12); assert.equal(l.total, 12); assert.equal(l.votes.length, 14); assert.match(l.headline, /12 of 12 inputs read/);
  assert.match(LEAN_NOTE, /never vote: Gamma regime .* and Option pricing/);
});

test("M3: every squeeze condition is listed with its points, and they add up to the score", () => {
  const x = computeSqueezeIndicator({ spot: 690, gamma: { callWall: 697, putWall: 685, regime: "positive", totalGex: 2e9, zeroGamma: 684, pcrOi: 0.8 }, term: { ratio9dOver30d: 0.88 }, vix: { value: 15, changePct: -4 }, vvix: { value: 90 }, skew: { value: 155 } } as any);
  assert.equal(x.score, 37); assert.equal(x.conditions.length, 8); assert.equal(x.triggers.length, 7); assert.equal(x.riskFactors.length, 1);
  assert.equal(x.conditions.reduce((s, c) => s + c.up - c.down, 0), 37);
  assert.equal(squeezeSum(x.conditions, x.score), "Up 68 less down 31 = +37. The points are set by hand.");
  assert.equal(squeezePoints({ up: 15, down: 15 }), "+15 -15"); assert.equal(squeezePoints({ up: 0, down: 6 }), "-6");
  assert.match(src("client/src/components/TradeDesk.tsx"), /squeeze\.conditions\.map/);
});

test("M4: the FRESH help says what the figure is", () => {
  assert.match(src("client/src/components/EdgeInfo.tsx"), /FRESH is today's contracts traded .* divided by its open interest, times 50, capped at 100/);
  assert.match(src("server/heatseeker.ts"), /Math\.min\(100, \(s\.totalVol \/ Math\.max\(1, s\.totalOI\)\) \* 50\)/);
});
