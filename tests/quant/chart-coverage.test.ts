// One line for the ticker (owner review, Dec 20, 2026, R-C11): each section's state with its reason on that ticker.
import test from "node:test";
import assert from "node:assert/strict";
import { chartCoverage, coverageLead } from "../../shared/chartCoverage";
import { wordCount } from "../../shared/aiContext";
import { hasBannedWord, type ActiveFlowResponse } from "../../shared/activeFlow";

const weekly = { state: "not_read" as const, reason: "not connected", weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null };
const flow = (over: Partial<ActiveFlowResponse["whales"]> = {}, dark: Partial<ActiveFlowResponse["darkPool"]> = {}, st: Partial<ActiveFlowResponse["structures"]> = {}): ActiveFlowResponse => ({
  symbol: "PLTR", readAtMs: 1, sessionOpen: true, windowDays: 7,
  whales: { state: "ok", reason: null, detail: null, gate: null, alerts: [], rows: [], scanner: null, capped: false, expired: { alerts: [], whales: [] }, ...over } as ActiveFlowResponse["whales"],
  structures: { symbol: "PLTR", state: "none", reason: null, detail: null, rows: [], readsRead: 12, stepsRead: 40, windowDays: 7, readAtMs: 1, ...st } as ActiveFlowResponse["structures"],
  darkPool: { state: "ok", reason: null, levels: [{ price: 10, dollars: 1, shares: 1, days: ["2026-12-01"] }], through: "2026-12-18", expected: "2026-12-18", daysUsed: 30, windowDays: 30, lastShare: null, weekly, ...dark } as ActiveFlowResponse["darkPool"],
});

test("a ticker off the scan list says so; an index says why it has no dark pool; a failed read is never 'none'", () => {
  const c = chartCoverage({ symbol: "PLTR", flow: flow({ state: "not_scanned", reason: "not on the whale scan list" }), heat: { cells: [1] }, areas: { state: "ok", areas: [1, 2], sessions: 10 }, premium: { state: "not_read", reason: "no contract record for PLTR in the last ten sessions" } });
  const by = Object.fromEntries(c.map((x) => [x.key, x]));
  assert.deepEqual(c.map((x) => x.key), ["whales", "structures", "dark", "gamma", "areas", "premium"]);
  assert.equal(by.whales.chip, "Whales: not scanned");
  assert.match(by.whales.reason, /^Not read: PLTR is not on the whale scan list/);
  assert.equal(by.dark.chip, "Dark pool: read");
  assert.equal(by.premium.chip, "Net premium: not read");
  assert.match(by.premium.reason, /recorded only while its option chain is being read/);
  assert.equal(coverageLead("PLTR", c), "PLTR: 3 of 6 sections read.");
  const idx = chartCoverage({ symbol: "$SPX", flow: { ...flow({}, { state: "not_applicable", reason: "an index has no share volume", levels: [] }), symbol: "SPX" }, heat: { cells: [] , reason: "no chain" }, areas: { state: "unavailable", reason: "its bars carry no volume (an index does not trade; use the ETF or the future)" }, premium: { state: "none" } });
  const bi = Object.fromEntries(idx.map((x) => [x.key, x]));
  assert.equal(bi.dark.state, "not_read");
  assert.match(bi.dark.reason, /SPX is an index \(no share volume\)/);
  assert.equal(bi.gamma.reason, "Not read: no chain.");
  assert.equal(bi.premium.state, "none");
  const failed = chartCoverage({ symbol: "NVDA", flowFailed: true, heatFailed: true, areasFailed: true, premiumFailed: true });
  assert.ok(failed.every((x) => x.state === "not_read" && /failed/.test(x.reason)), "failed is not read, never none");
  const loading = chartCoverage({ symbol: "NVDA" });
  assert.ok(loading.every((x) => x.state === "reading"));
  for (const set of [c, idx, failed, loading]) {
    assert.ok(wordCount(set.map((x) => x.chip).join(" ")) <= 24, "the chips together stay short");
    for (const x of set) { assert.ok(!hasBannedWord(x.chip) && !hasBannedWord(x.reason), x.reason); assert.ok(x.reason.length > 0); }
  }
});

test("observed nothing is 'none' with what was looked at", () => {
  const c = chartCoverage({ symbol: "NVDA", flow: flow({ state: "none" }), heat: { cells: [1] }, areas: { state: "ok", areas: [], sessions: 8 }, premium: { state: "ok" } });
  const by = Object.fromEntries(c.map((x) => [x.key, x]));
  assert.equal(by.whales.chip, "Whales: none");
  assert.equal(by.whales.reason, "No whales on PLTR in the last 7 days.");
  assert.equal(by.structures.chip, "Structures: none");
  assert.match(by.structures.reason, /^None inferred from 40 five-minute steps and 12 chain reads\./);
  assert.equal(by.areas.reason, "None: no five-minute bar in the last 8 sessions traded 3 times its usual volume.");
});
