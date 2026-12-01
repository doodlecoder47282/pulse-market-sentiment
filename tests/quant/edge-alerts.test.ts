// The alert strip above the tabs speaks the site's words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { edgeAlerts, VVIX_ALERT_LINE } from "../../shared/edgeAlerts";

test("nothing measured, nothing said", () => {
  assert.deepEqual(edgeAlerts({}), []);
  assert.deepEqual(edgeAlerts({ vix: 20, vix9d: 19, vvix: 100, spot: 700, zeroGamma: 720 }), []);
  assert.deepEqual(edgeAlerts({ vix: 0, vix9d: 19 }), [], "no ratio from a zero gauge");
  assert.deepEqual(edgeAlerts({ spot: NaN, zeroGamma: 700 }), []);
});

test("9-day fear above 30-day fear: plain title, the ratio in the body, no shorthand", () => {
  const [a] = edgeAlerts({ ratio9dOver30d: 1.087 });
  assert.equal(a.id, "vix9d-inversion");
  assert.equal(a.title, "Near-term fear is above 30-day fear");
  assert.match(a.body, /VIX9D\) is 1\.087 times the 30-day gauge \(VIX\): options covering the next 9 days are priced for bigger day-to-day swings/);
  assert.doesNotMatch(a.title + a.body, /backwardation|front-end|implied vol\b/);
  assert.equal(edgeAlerts({ vix: 20, vix9d: 22 })[0].id, "vix9d-inversion", "falls back to the two gauges");
  assert.deepEqual(edgeAlerts({ ratio9dOver30d: 1.0 }), [], "exactly equal is not above");
  assert.match(edgeAlerts({ ratio9dOver30d: 1.002 })[0].body, /is 1\.002 times/, "a ratio just over 1 is never printed as 1.00");
});

test("VVIX above its hand-set line says what VVIX is and that the line is hand-set", () => {
  assert.deepEqual(edgeAlerts({ vvix: VVIX_ALERT_LINE }), []);
  const [a] = edgeAlerts({ vvix: 124.36 });
  assert.equal(a.title, "VVIX 124.4: options price large swings in the VIX");
  assert.match(a.body, /a hand-set line/);
  assert.doesNotMatch(a.title + a.body, /vol-of-vol|tail risk/);
});

test("SPY at its turning point: named as SPY's, said to be a model, no side called calm, and set apart from the SPX one", () => {
  const [a] = edgeAlerts({ spot: 735.48, zeroGamma: 733.65 });
  assert.equal(a.title, "SPY 735.48 is at its turning point 733.65");
  assert.match(a.body, /where the model's net gamma changes sign/);
  assert.match(a.body, /SPY is within 0\.3% of it/);
  assert.match(a.body, /the SPX turning point on the Today card comes from the SPX chain's nearest expiry/);
  // The nearest sign change can run either way, so no side is called the calm one.
  assert.doesNotMatch(a.body, /above the turning point|below it|just above|just below/);
  assert.equal(edgeAlerts({ spot: 733.0, zeroGamma: 733.65 })[0].body, a.body);
  assert.doesNotMatch(a.title + a.body, /dealer flip|zero gamma|damp|amplify/);
  assert.deepEqual(edgeAlerts({ spot: 735.48, zeroGamma: 733.0 }), [], "0.34% away is not at it");
});

test("the banner takes its rules and words from the shared module", () => {
  const b = readFileSync(new URL("../../client/src/components/GlobalEdgeBanner.tsx", import.meta.url), "utf8");
  assert.match(b, /edgeAlerts\(\{ vix, vix9d, vvix, ratio9dOver30d, spot, zeroGamma \}\)/);
  assert.doesNotMatch(b, /dealer flip|backwardation|vol-of-vol/);
});
