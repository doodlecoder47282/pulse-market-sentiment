// The dated interest rate and dividend yields (shared/pricingInputs.ts), and the premium sessions left out of the
// longer views because they were summed under an earlier side rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { continuousRate, dividendYieldFor, INPUT_OLD_DAYS, inputOld, PRICING_RATE, pricingInputsLine, RATE_INPUT, SP500_YIELD, yieldInputFor } from "../../shared/pricingInputs";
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
  for (const s of ["$SPX", "SPXW", "SPY", "^GSPC", "$SPX.X"]) assert.equal(dividendYieldFor(s), SP500_YIELD, s);
  assert.equal(dividendYieldFor("IWM"), 0.01); for (const s of ["AAPL", "QQQ", "", null, "constructor"]) assert.equal(dividendYieldFor(s), 0);
});

test("old after 90 days, on the day after and not before", () => {
  const d0 = Date.parse(`${RATE_INPUT.asOf}T00:00:00Z`), day = 86_400_000;
  assert.equal(inputOld(RATE_INPUT, d0 + INPUT_OLD_DAYS * day), false); assert.equal(inputOld(RATE_INPUT, d0 + (INPUT_OLD_DAYS + 1) * day), true);
  assert.doesNotMatch(pricingInputsLine("SPX", at("2026-12-27")), /Old:/);
  assert.equal(pricingInputsLine("SPX", at("2027-06-01")).match(/Old: \d+ days since that date \(over 90\)/g)?.length, 2);
});

test("the Details line gives both figures with their full dates, or says the yield is not read", () => {
  const l = pricingInputsLine("$SPX", at("2026-12-27"));
  assert.match(l, /Interest rate 4\.25%, from SOFR 4\.19% on [^(]*23, 2026/); assert.match(l, /Dividend yield 1\.16%.* 1, 2026/);
  assert.match(pricingInputsLine("NVDA", at("2026-12-27")), /Dividend yield not read for NVDA: 0 is used/);
  for (const f of ["Heatseeker", "Killbox", "GammaContextBanner"]) assert.match(readFileSync(new URL(`../../client/src/components/${f}.tsx`, import.meta.url), "utf8"), /pricingInputsLine\((data\.)?symbol/, f);
});

test("no other file types in a rate or a yield", () => {
  const root = new URL("../../", import.meta.url).pathname, bad: string[] = [];
  const walk = (d: string) => { for (const n of readdirSync(root + d)) { const p = `${d}/${n}`; if (statSync(root + p).isDirectory()) walk(p); else if (/\.ts$/.test(n) && p !== "shared/pricingInputs.ts") {
    readFileSync(root + p, "utf8").split("\n").forEach((l, i) => { const c = l.replace(/\/\/.*$/, ""); if (!/^\s*\*/.test(c) && /(\b(r|rate|RATE|riskFree\w*)\s*(=|:|\?\?)\s*0\.0[2-6]\d*\b|\bopts\.[rq] \?\? 0\.0|\bq\s*(=|:|\?\?)\s*0\.0\d+\b)/.test(c)) bad.push(`${p}:${i + 1} ${l.trim()}`); });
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
