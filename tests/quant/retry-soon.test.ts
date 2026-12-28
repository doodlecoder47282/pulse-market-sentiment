import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chartEmptyLines, nextAskMs, passingReason, SOON_MS, SOON_TRIES } from "../../shared/retrySoon";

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
    assert.match(src, f === "TickerReadCard" ? /askAgain\(/ : /nextAskMs\(/, f);
  }
  assert.match(readFileSync(new URL("../../client/src/components/useTickerLean.ts", import.meta.url), "utf8"), /export const askAgain =[\s\S]{0,700}nextAskMs\(/, "the read card's rule is shared with the outlook card's request");
});

test("an empty chart says to reconnect Schwab only when Schwab is not connected", () => {
  const t = chartEmptyLines("self-throttle (100 requests/min); no cached Schwab response", "SNDK");
  assert.equal(t.title, "Candles for SNDK did not come back just now");
  assert.equal(t.sub, "self-throttle (100 requests/min); no cached Schwab response. Asking again in a moment.");
  assert.equal(t.retrying, true);
  const off = chartEmptyLines("Schwab not connected", "SNDK");
  assert.equal(off.title, "Schwab is not connected");
  assert.equal(off.retrying, false);
  assert.equal(chartEmptyLines(null, "SNDK").sub, "The feed gave no reason.");
  const src = readFileSync(new URL("../../client/src/components/chart/ChartPriceCard.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /reconnect Schwab to see candles/);
  assert.match(src, /chartEmptyLines\(ohlc\?\.dataReason, activeChart\)/);
});
