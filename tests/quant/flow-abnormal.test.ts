// Flow alerts, abnormal only (owner review, Dec 20, 2026, R-S7 and R-W3): the same contract hit again and again today
// while the price has not reached its strike; each row its own times. Fixed fixtures, hand-worked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { abnormalHits, ABNORMAL_MIN_HITS, ABNORMAL_RULE } from "../../shared/flowAlerts";

const T = Date.UTC(2026, 11, 16, 14, 30); // Wednesday, Dec 16, 2026, 9:30 AM ET
const st = (ix: number[], v: number) => ix.map((i) => ({ step: T + i * 300_000, volume: v }));
const c = (occ: string, side: "C" | "P", strike: number, steps: Array<{ step: number; volume: number }>, premium = 1e6) => ({ occ, side, strike, expiry: "2026-12-18", volume: 5_000, premium, steps });

test("abnormal: hit in two or more heavy steps, price short of the strike; most hits first, each with its first and last hit", () => {
  const spot = 680;
  const rows = abnormalHits([[
    c("SPY 700C", "C", 700, st([1, 10, 20], 1_500)),                    // x3, call above the price: listed
    c("SPY 660P", "P", 660, [...st([4, 30], 1_100), ...st([5], 400)]),  // x2 (the 400 step is not a hit): listed
    c("SPY 670C", "C", 670, st([2, 3, 4, 5], 2_000)),                   // x4 but the price is past the strike: not listed
    c("SPY 690P", "P", 690, st([6, 7], 1_200)),                         // a put above the price: in the money, not listed
    c("SPY 710C", "C", 710, st([9], 9_000)),                            // one hit only: not listed
  ], [c("SPY 700C", "C", 700, st([1, 10, 20], 1_500))]], spot);          // the same contract in a second list: once
  assert.deepEqual(rows.map((r) => [r.occ, r.hits]), [["SPY 700C", 3], ["SPY 660P", 2]]);
  const call = rows[0];
  assert.equal(call.firstMs, T + 300_000);
  assert.equal(call.lastMs, T + 20 * 300_000);
  assert.equal(call.hitVolume, 4_500);
  assert.ok(Math.abs(call.awayPct - 20 / 680) < 1e-12, "2.9% to the strike");
  assert.notEqual(rows[0].lastMs, rows[1].lastMs, "each row carries its own time, not the read's");
  assert.equal(ABNORMAL_MIN_HITS, 2);
  assert.match(ABNORMAL_RULE, /^the same contract hit in 2 or more five-minute steps today \(1,000 contracts or more in each\) while the price has not reached its strike$/);
});

test("abnormal: no price, no list (never a guess); equal hits rank by the later last hit", () => {
  assert.deepEqual(abnormalHits([[c("A", "C", 700, st([1, 2], 1_000))]], null), []);
  const r = abnormalHits([[c("A", "C", 700, st([1, 2], 1_000)), c("B", "C", 705, st([3, 9], 1_000))]], 680);
  assert.deepEqual(r.map((x) => x.occ), ["B", "A"]);
});
