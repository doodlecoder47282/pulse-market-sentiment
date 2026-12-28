// SPY-chain levels on an SPX chart use the live price ratio, never a fixed 10.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spxOverSpy, pairedSpxOverSpy } from "../../shared/indexRatio";

test("the ratio is the two live prices divided, and missing or implausible prices give none", () => {
  assert.ok(Math.abs(spxOverSpy(7297, 731.3)! - 9.978) < 0.001);
  assert.equal(spxOverSpy(null, 731.3), null);
  assert.equal(spxOverSpy(7297, 0), null);
  assert.equal(spxOverSpy(7297, NaN), null);
  assert.equal(spxOverSpy(731.3, 731.3), null, "the same price twice is a wrong-symbol quote, not a ratio");
});

test("the pivot route converts nothing: the S&P 500's levels are its own chain's", () => {
  const r = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.ok(!/isIndex \? 10 : 1/.test(r));
  const pivot = r.slice(r.indexOf('app.get("/api/pivot-projection"'), r.indexOf('app.get("/api/wef-themes"'));
  assert.doesNotMatch(pivot, /liveSpxOverSpy|scale/);
  assert.match(pivot, /if \(isIndex\) \{\s+const \{ spxPivotLevels \} = await import\("\.\/pivotLevels"\);/);
  assert.match(r, /return pairedSpxOverSpy\(/);
});

test("outside the session the index close pairs with SPY's regular-session price, not its extended-hours one", () => {
  const q = { spxLast: 7297, spyLast: 731.3, spyRegularLast: 728.32 };
  assert.ok(Math.abs(pairedSpxOverSpy({ ...q, regularSessionOpen: false })! - 7297 / 728.32) < 1e-9);
  assert.ok(Math.abs(pairedSpxOverSpy({ ...q, regularSessionOpen: true })! - 7297 / 731.3) < 1e-9);
  assert.equal(pairedSpxOverSpy({ ...q, spyRegularLast: null, regularSessionOpen: false }), null, "no regular-session SPY price: no ratio, no approximate level");
});

test("a chart without its option levels says why", () => {
  const r = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(r, /res\.json\(\{ \.\.\.projection, chartBars, gammaWallsReason, gammaWallsState, gammaWallsAtMs: gammaWalls \? gammaWallsAtMs : null, chainStale: gammaWalls \? chainStale : false, barsStale \}\)/);
  const c = readFileSync(new URL("../../client/src/components/models/PivotProjection.tsx", import.meta.url), "utf8");
  assert.match(c, /data-testid="pivot-face-not-read"/);
  assert.match(readFileSync(new URL("../../shared/pivotFace.ts", import.meta.url), "utf8"), /No 45-day option levels on this chart: \$\{d\.gammaWallsReason\}/);
});

test("the playbook and the quarterly trajectory take the paired ratio, and the dead fixed-10 helper is gone", () => {
  const r = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.ok(!/rescaleLevelsForSpy/.test(r));
  assert.ok(!/spxPx \/ spyPx/.test(r), "the trajectory no longer divides a fresh index quote by the snapshot's SPY price");
  assert.match(r, /const ratio = await liveSpxOverSpy\(\)/);
  assert.match(r, /spxOverSpy: await liveSpxOverSpy\(\)/);
  const p = readFileSync(new URL("../../server/dailyPlaybook.ts", import.meta.url), "utf8");
  assert.match(p, /if \(snap\.spxOverSpy === null\) throw new UpstreamUnavailableError/);
});
