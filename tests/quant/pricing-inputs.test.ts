// The dated interest rate and dividend yields (shared/pricingInputs.ts), and the premium sessions left out of the
// longer views because they were summed under an earlier side rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { continuousRate, declaredFor, dividendYieldFor, INPUT_OLD_DAYS, inputOld, PRICING_RATE, pricingInputsLine, RATE_INPUT, SP500_YIELD, yieldInputFor, yieldRead, yieldShort } from "../../shared/pricingInputs";
import { buildChainAudit } from "../../server/chainAudit";
import { buildHeatseeker } from "../../server/heatseeker";
import * as GP from "../../server/gammaProfile";
import { exposureRowsFromSchwabChain } from "../../server/schwabChainRows";
import { gapFaceLine, historyDetailLines, historyView, type PremiumDay } from "../../shared/premiumHistory";

const at = (iso: string) => Date.parse(`${iso}T17:00:00Z`);

test("the rate: SOFR as a continuous rate, checked by growing a dollar for a year of days", () => {
  let v = 1; for (let i = 0; i < 365; i++) v *= 1 + RATE_INPUT.quotedPct / 100 / 360;
  assert.ok(Math.abs(Math.exp(PRICING_RATE) - v) < 1e-12); assert.ok(Math.abs(continuousRate(4.19) - 0.04248) < 1e-5);
});

test("every input has a date, an official page and a plausible size; the module every panel uses takes them from here", () => {
  for (const i of [RATE_INPUT, ...["SPX", "IWM"].map((s) => yieldInputFor(s)!)]) {
    assert.match(i.asOf, /^20\d\d-\d\d-\d\d$/); assert.ok(at(i.asOf) <= Date.now()); assert.ok(i.quotedPct > 0 && i.quotedPct < 20);
    assert.match(i.url, /^https:\/\/(fred\.stlouisfed\.org|www\.ssga\.com|www\.ishares\.com)\//); assert.ok(i.source && i.what);
  }
  assert.equal(GP.FLIP_RATE, PRICING_RATE); assert.equal(GP.FLIP_DIV_YIELD, SP500_YIELD);
  for (const s of ["$SPX", "SPXW", "SPY", "^GSPC", "$SPX.X"]) assert.equal(dividendYieldFor(s, 690), SP500_YIELD, s);
  assert.equal(dividendYieldFor("IWM", 250), 0.01); for (const s of ["QQQ", "$NDX", "TSLA", "AMZN", "", null, "constructor"]) assert.equal(dividendYieldFor(s, 100), 0);
});

test("old after 90 days, on the day after and not before", () => {
  const d0 = Date.parse(`${RATE_INPUT.asOf}T00:00:00Z`), day = 86_400_000;
  assert.equal(inputOld(RATE_INPUT, d0 + INPUT_OLD_DAYS * day), false); assert.equal(inputOld(RATE_INPUT, d0 + (INPUT_OLD_DAYS + 1) * day), true);
  assert.doesNotMatch(pricingInputsLine("SPX", at("2026-12-27")), /Old:/);
  assert.equal(pricingInputsLine("SPX", at("2027-06-01")).match(/Old: \d+ days since that date \(over 90\)/g)?.length, 2);
});

test("the Details line gives both figures with their full dates, or says the yield is not read", () => {
  const l = pricingInputsLine("$SPX", at("2026-12-27"));
  assert.match(l, /Interest rate 4\.25%, from SOFR 4\.19% on [^(]*23, 2026/); assert.match(l, /Dividend yield 1\.16%.* 23, 2026/);
  assert.match(pricingInputsLine("NVDA", at("2026-12-27"), 200), /Dividend yield 0\.50%: four times the \$0\.25 quarterly dividend declared on [^,]*17, 2026, over the price/);
  for (const f of ["Heatseeker", "Killbox", "GammaContextBanner", "ExposurePanel"]) assert.match(readFileSync(new URL(`../../client/src/components/${f}.tsx`, import.meta.url), "utf8"), /pricingInputsLine\((data\.)?sym(bol)?, Date\.now\(\), /, f);
});

/** Calls that take a rate or a yield by position or by name. */
const PRICED = /\b(bucketByStrike|impliedDistributionForExpiry|fitImpliedDistribution|computeGreeks|bsPrice|bsGamma|bsGammaOurClock|bsVega|bsDelta|deltaRQ|impliedVol|ivForClock|contractExposure|recomputeLevels|buildExposureProfile|buildGammaProfile|exposureRowsFromSchwabChain|repricedFlipFrom\w+)\(/;
const typedIn = (c: string) => PRICED.test(c) && /[,(:]\s*0\.0\d+\s*[,)}]/.test(c.slice(c.search(PRICED)));
test("the guard sees a rate typed in by position", () => {
  for (const l of ["const b = bucketByStrike(allRows, spySpot, 0.05, 0.013);", "impliedDistributionForExpiry(calls, puts, expKey, spot, 0.05)", "bsGamma(S, K, v, T, 0.0425, q)", "contractExposure({ spot, r: 0.05 })"]) assert.ok(typedIn(l), l);
  assert.ok(!typedIn("bucketByStrike(allRows, spySpot, PRICING_RATE, SP500_YIELD)"));
});
test("every dollar exposure names its rate, yield and side", () => {
  for (const f of ["killboxRead", "thermalHeatmap", "odteForward", "heatseeker"]) {
    const calls = readFileSync(new URL(`../../server/${f}.ts`, import.meta.url), "utf8").split("contractExposure({").slice(1).map((x) => x.slice(0, x.indexOf("})")));
    assert.ok(calls.length > 0, f); for (const c of calls) assert.match(c, /\br\b.*\bq\b.*\btype\b/, `${f}: ${c}`);
  }
});
test("a yield nobody read is never shown as 0%", () => {
  for (const s of ["QQQ", "$NDX", "AMZN", "ZZZ"]) assert.equal(yieldShort(s, 100, 0), "q not read", s);
  assert.equal(yieldShort("NVDA", null, 0), "q not read"); assert.equal(yieldShort("NVDA", 200, 0.005), "q 0.50%"); assert.equal(yieldShort("$SPX", null, SP500_YIELD), "q 1.16%");
  assert.ok(yieldRead("TSLA", null)); assert.equal(yieldShort("TSLA", 400, 0), "q 0.00%"); assert.match(pricingInputsLine("TSLA", at("2026-12-27"), 400), /never declared a dividend \(Tesla's investor FAQ, read on [^)]*27, 2026\)/);
});
test("no other file types in a rate or a yield", () => {
  const root = new URL("../../", import.meta.url).pathname, bad: string[] = [];
  const walk = (d: string) => { for (const n of readdirSync(root + d)) { const p = `${d}/${n}`; if (statSync(root + p).isDirectory()) walk(p); else if (/\.ts$/.test(n) && p !== "shared/pricingInputs.ts") {
    readFileSync(root + p, "utf8").split("\n").forEach((l, i) => { const c = l.replace(/\/\/.*$/, ""); if (!/^\s*\*/.test(c) && (typedIn(c) || /(\b(r|rate|RATE|riskFree\w*)\s*(=|:|\?\?)\s*0\.0[2-6]\d*\b|\bopts\.[rq] \?\? 0\.0|\bq\s*(=|:|\?\?)\s*0\.0\d+\b)/.test(c))) bad.push(`${p}:${i + 1} ${l.trim()}`); });
  } } };
  walk("server"); walk("shared"); assert.deepEqual(bad, []);
});

test("solving and pricing with one carry gives back the volatility the quotes were made with, at the new inputs", () => {
  const T = 300 / 525_600, S = 6900, K = 6925, v = 0.14, sd = v * Math.sqrt(T), d1 = (Math.log(S / K) + (PRICING_RATE - SP500_YIELD) * T) / sd + sd / 2;
  const N = (x: number) => { let s = 0; const h = x / 2000; for (let i = 0; i < 2000; i++) s += Math.exp(-(((i + 0.5) * h) ** 2) / 2) * h; return 0.5 + s / Math.sqrt(2 * Math.PI); };
  const mid = S * Math.exp(-SP500_YIELD * T) * N(d1) - K * Math.exp(-PRICING_RATE * T) * N(d1 - sd);
  const c: any = { underlying: { last: S }, callExpDateMap: { "2026-12-22:0": { "6925.0": [{ symbol: "SPXW  261222C06925000", strikePrice: K, daysToExpiration: 0, openInterest: 10, volatility: 40, bid: mid, ask: mid }] } }, putExpDateMap: {} };
  assert.ok(Math.abs(exposureRowsFromSchwabChain(c, { spot: S, q: SP500_YIELD, nowMs: Date.UTC(2026, 11, 22, 16) }).rows[0].iv - v) < 1e-5);
});

const d = (day: string): PremiumDay => ({ day, netCall: 10, netPut: 5, total: 20, classifiedPct: 90, steps: 3, close: 100, firstMs: 1, lastMs: 2, coveredPct: 100 });
test("sessions under the earlier side rule: left out of the sums, counted on the face and in Details", () => {
  const days = ["2026-12-21", "2026-12-22", "2026-12-23"].map(d), v = historyView("SPY", "1M", days, false, null, ["2026-12-17", "2026-12-18"]);
  assert.equal(v.held, 3); assert.equal(v.netCall, 30); assert.equal(v.earlierRule, 2);
  assert.match(gapFaceLine(v), /2 left out: earlier rule\./); assert.ok(historyDetailLines(v).some((l) => /2 kept sessions are left out .* Nothing was deleted/.test(l)));
  const all = historyView("SPY", "1M", [], false, "x", ["2026-12-18"]);
  assert.equal(all.state, "not_read"); assert.match(all.reason!, /earlier side rule/); assert.match(gapFaceLine(all), /1 left out/);
  assert.equal(historyView("SPY", "1M", days).earlierRule, 0);
  // Only those inside the view's own span: 25 newer sessions fill 1M, so an older one is not "left out" of it.
  const many = Array.from({ length: 25 }, (_, i) => d(`2026-11-${String(i + 1).padStart(2, "0")}`));
  assert.equal(historyView("SPY", "1M", many, false, null, ["2026-09-01"]).earlierRule, 0);
  // The face line stays within its 20 words in every state.
  for (const n of [0, 1, 250]) for (const partial of [0, 12]) for (const g of [0, 3, 40]) for (const state of ["ok", "thin", "not_read"] as const) {
    const t = { n: g, up: g, down: 0, flat: 0, avgPct: 0 }, line = gapFaceLine({ state, earlierRule: n, record: { rows: [], narrowed: t, widened: t, pending: 3, notKept: 0, partial } });
    if (n) { assert.ok(line.split(/\s+/).length <= 20, `${line.split(/\s+/).length}: ${line}`); assert.match(line, /left out/); }
  }
});

test("company yields: four declared quarters over the chain's price; no price, no yield; QQQ and NDX say not read", () => {
  for (const [s, dollars] of [["AAPL", 1.08], ["MSFT", 3.92], ["META", 2.1], ["NVDA", 1], ["GOOGL", 0.88], ["GOOG", 0.88]] as const) {
    assert.ok(Math.abs(dividendYieldFor(s, 250) - dollars / 250) < 1e-12, s); assert.equal(dividendYieldFor(s, null), 0); assert.equal(dividendYieldFor(s, 0), 0);
    const d = declaredFor(s)!; assert.match(d.url, /^https:\/\/(www\.apple\.com|news\.microsoft\.com|investor\.atmeta\.com|nvidianews\.nvidia\.com|www\.sec\.gov)\//); assert.ok(at(d.asOf) <= Date.now());
  }
  assert.match(pricingInputsLine("NVDA", at("2026-12-27"), null), /not worked out \(no price\)/); assert.match(pricingInputsLine("NVDA", at("2027-06-01"), 200), /Old: \d+ days/);
  for (const s of ["QQQ", "$NDX"]) assert.match(pricingInputsLine(s, at("2026-12-27"), 600), new RegExp(`yield not read for ${s.replace("$", "")}: 0 is used`));
});

// The chain audit's GEX buckets had F3's fault: volatility solved without the rate and yield, gamma priced with them.
test("chain audit: net gamma and turning point equal Heatseeker's and the chain's own, on the S&P 500 and on a stock", () => {
  const NOW = Date.UTC(2026, 11, 22, 16), T = 300 / 525_600, key = "2026-12-22:0";
  for (const [sym, S, step, unit] of [["$SPX", 6900, 25, 1], ["NVDA", 200, 2.5, 0.04]] as const) {
    const q = dividendYieldFor(sym, S); let net = 0, gross = 0;
    const c: any = { symbol: sym, underlying: { last: S, symbol: sym }, callExpDateMap: { [key]: {} }, putExpDateMap: { [key]: {} } };
    const N = (x: number) => { let s = 0; const h = x / 1000; for (let i = 0; i < 1000; i++) s += Math.exp(-(((i + 0.5) * h) ** 2) / 2) * h; return 0.5 + s / Math.sqrt(2 * Math.PI); };
    for (const t of ["C", "P"] as const) for (let i = -8; i <= 8; i++) {
      const K = S + i * step, v = (sym === "NVDA" ? 0.45 : 0.15) - 0.3 * Math.log(K / S), sd = v * Math.sqrt(T), d1 = (Math.log(S / K) + (PRICING_RATE - q) * T) / sd + sd / 2;
      const call = S * Math.exp(-q * T) * N(d1) - K * Math.exp(-PRICING_RATE * T) * N(d1 - sd), mid = t === "C" ? call : call - S * Math.exp(-q * T) + K * Math.exp(-PRICING_RATE * T);
      const oi = Math.round(500 + 4000 * Math.exp(-(((i - (t === "C" ? 3 : -3)) / 2.4) ** 2)));
      (t === "C" ? c.callExpDateMap : c.putExpDateMap)[key][K.toFixed(1)] = [{ symbol: `${sym === "$SPX" ? "SPXW" : sym}  261222${t}0${K}000`, strikePrice: K, daysToExpiration: 0, openInterest: oi, totalVolume: 10, volatility: v * 100, bid: mid, ask: mid, last: mid, mark: mid, delta: 0.5, gamma: 0.01 }];
      const g = Math.exp(-q * T) * Math.exp(-d1 * d1 / 2) / Math.sqrt(2 * Math.PI) / (S * sd) * oi * S * S; net += t === "C" ? g : -g; gross += g;
    }
    const a = buildChainAudit(c, S, NOW).gexDecay.zerodte, h = buildHeatseeker(c, sym, S, "2026-12-22", NOW).totals;
    assert.ok(Math.abs(a.totalGex - net) < 1e-3 * gross, `${sym} ${a.totalGex} against ${net}, gross ${gross}`);
    assert.ok(Math.abs(a.totalGex - (h.netGex as number)) < 1e-6 * gross); assert.ok(Math.abs((a.zeroGamma as number) - (h.zeroGamma as number)) < 0.02 * step, `${sym} ${a.zeroGamma} ${h.zeroGamma}`);
  }
});
