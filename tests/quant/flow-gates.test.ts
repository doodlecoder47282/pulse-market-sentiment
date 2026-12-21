// The unusual-flow scan's gates and the empty card's sentence (owner review, Dec 20, 2026, R-W2: Options flow and
// Unusual activity empty for SPY; "a fault or a gate nobody can see; say which").
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSchwabFlow } from "../../server/schwabFlow.ts";
import { emptyReason, gateRule, LADDER_ETFS } from "../../shared/flowGates.ts";

const row = (o: Record<string, unknown>) => ({ strikePrice: 600, daysToExpiration: 3, totalVolume: 50, openInterest: 40_000, bid: 1, ask: 1.1, last: 1.05, mark: 1.05, symbol: "SPY   261223C00600000", ...o });
const chainOf = (rows: Array<Record<string, unknown>>) => ({
  underlying: { last: 600 }, asOfMs: Date.UTC(2026, 11, 18, 15), oiState: { posted: true },
  callExpDateMap: { "2026-12-23:3": Object.fromEntries(rows.map((r, i) => [`${600 + i}.0`, [row(r)]])) },
  putExpDateMap: {},
});

test("SPY: deep open interest empties the list by the vol/OI gate, and the card says so with the counts", async () => {
  // 3 contracts under 100 traded, 2 at 100+ but under twice their 40,000 open interest, 1 past 90 days.
  const f = await buildSchwabFlow("SPY", { chain: chainOf([{}, {}, {}, { totalVolume: 5_000 }, { totalVolume: 9_000 }, { daysToExpiration: 400 }]) });
  assert.ok(!("error" in f));
  if ("error" in f) return;
  assert.equal(f.contracts.length, 0);
  assert.deepEqual({ read: f.gates.read, beyond: f.gates.beyondDte, vol: f.gates.belowVolume, voi: f.gates.belowVolOi, flagged: f.gates.flagged }, { read: 6, beyond: 1, vol: 3, voi: 2, flagged: 0 });
  const line = emptyReason("SPY", f.gates)!;
  assert.equal(line, "None flagged on SPY, by the gate, not a fault: of 5 contracts within 90 days, 3 traded under 100 contracts today; 2 traded under 2 times their open interest.");
  assert.deepEqual(f.expiries.map((e) => [e.expiration, e.contracts, e.flagged]), [["2026-12-23", 5, 0]], "every expiry read is listed, flagged or not");
});

test("the gates: a flagged contract gives no empty sentence; an empty read is named a fault; the rule in one line", async () => {
  const f = await buildSchwabFlow("SPY", { chain: chainOf([{ totalVolume: 90_000 }]) });
  if ("error" in f) throw new Error(f.error);
  assert.equal(f.gates.flagged, 1);
  assert.equal(f.expiries[0].flagged, 1);
  assert.equal(emptyReason("SPY", f.gates), null);
  assert.match(emptyReason("SPY", { ...f.gates, read: 0, flagged: 0 })!, /a fault, not a quiet market/);
  assert.equal(gateRule(f.gates), "Flagged at 100 contracts or more today, volume at least 2 times open interest (or a new strike), 90 days or less to expiry.");
  assert.equal(emptyReason("SPY", undefined), null, "an older server without gates");
  assert.ok(LADDER_ETFS.has("SPY") && LADDER_ETFS.has("QQQ") && LADDER_ETFS.has("IWM"), "90-day SPY, QQQ and IWM chains read in dated segments");
});
