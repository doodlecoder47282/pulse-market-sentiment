import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { nextAskMs, passingReason, SOON_MS, SOON_TRIES } from "../../shared/retrySoon";

test("an empty read with a passing reason is asked again soon, a capped number of times", () => {
  const normalMs = 300_000;
  assert.equal(nextAskMs({ read: true, asks: 1, normalMs }), normalMs);
  assert.equal(nextAskMs({ read: false, reason: "option chain unavailable: self-throttle (100 requests/min); no cached Schwab response", asks: 1, normalMs }), SOON_MS);
  assert.equal(nextAskMs({ read: false, reason: "no timed price for the ticker just now", asks: 2, normalMs }), SOON_MS);
  // No reason at all is lasting; "not connected" is lasting even beside a passing word.
  assert.equal(nextAskMs({ read: false, reason: null, asks: 0, normalMs }), normalMs);
  assert.equal(nextAskMs({ read: false, reason: "", asks: 0, normalMs }), normalMs);
  assert.equal(nextAskMs({ read: false, reason: "503: Option chain unavailable: Schwab not connected", asks: 0, normalMs }), normalMs);
  assert.equal(nextAskMs({ read: false, reason: "503: Option chain unavailable: self-throttle (100 requests/min); no cached Schwab response", asks: 0, normalMs }), SOON_MS);
  assert.equal(nextAskMs({ read: false, reason: "Schwab price history error: 502", asks: 0, normalMs }), SOON_MS);
  // The spread adds up to 15 s so the cards do not all ask at once.
  assert.equal(nextAskMs({ read: false, reason: "self-throttle", asks: 0, normalMs, spread: 1 }), SOON_MS + 15_000);
  assert.equal(nextAskMs({ read: false, reason: "self-throttle", asks: 0, normalMs, spread: 0.5 }), SOON_MS + 7_500);
  assert.equal(nextAskMs({ read: false, reason: "self-throttle", asks: SOON_TRIES, normalMs }), normalMs);
  // A lasting reason is not asked again early.
  assert.equal(passingReason("no listed options for this ticker"), false);
  assert.equal(nextAskMs({ read: false, reason: "fewer than 60 settled sessions", asks: 0, normalMs }), normalMs);
});

test("the ticker cards use the rule", () => {
  for (const f of ["TickerReadCard", "TickerRangeCard", "TickerMovesCard"]) {
    const src = readFileSync(new URL(`../../client/src/components/${f}.tsx`, import.meta.url), "utf8");
    assert.match(src, /nextAskMs\(/, f);
  }
});
