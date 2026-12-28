// tests/quant/outlook-nan.test.ts
//
// Regression: with no Schwab spot (0), the outlook's expected move was
// (0 - 0) / 0 = NaN, which JSON serialises as null, and the scenario card's
// toFixed on it crashed the whole Chart tab (CI UX audit, every viewport).
// tickerOutlook.ts cannot be imported without npm modules, so this holds the
// source to the guard on both sides and checks the JSON round trip that bit.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("NaN serialises as null, which is why the server must never emit it", () => {
  assert.equal(JSON.stringify({ targetPct: (0 - 0) / 0 }), '{"targetPct":null}');
});

test("server: expected move is null without a positive spot; no language model writes the verdict", () => {
  const s = src("server/tickerOutlook.ts");
  assert.match(s, /const expectedMovePct = target != null && spot > 0 \? \(\(target - spot\) \/ spot\) \* 100 : null;/);
  // No language model writes any part of the verdict: nothing is read from a model's reply.
  assert.ok(!/raw\.(direction|confidence|targetPrice|expectedMovePct|rr|invalidation|thesis|counterargument|triggers)\b/.test(s));
  assert.ok(!/@anthropic-ai\/sdk|from "openai"|ANTHROPIC_API_KEY|OPENAI_API_KEY/.test(s));
});

test("client: the scenario weights are gone with the tone's own direction (R-C18), and no price is formatted unguarded", () => {
  const c = src("client/src/components/TickerOutlookCard.tsx");
  assert.ok(!/ScenarioBar|v\.scenarios|targetPct\.toFixed/.test(c), "weights that followed the tone read as a second call");
  assert.match(c, /const fmtRatio = \(n: number \| null \| undefined\): string => \(n == null \|\| !Number\.isFinite\(n\) \? "not read" : n\.toFixed\(2\)\);/);
});
