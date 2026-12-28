// The strip above the tabs in plain words.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { marketStateFace, stripRead, STRIP_LABELS } from "../../shared/stripRead";

// Live 2026-11-25 3:17 AM ET: "Volatility expansion — VIX backwardation (26.7/28.3/25.5) + dealers short gamma", NET GEX -16%.
const live = { vix9d: 26.7, vix: 28.3, vix3m: 25.5, vixChangePct: 7.47, termState: "backwardation", gexRegime: "short_gamma", gexShare: -0.16 };

test("the worked example reads without jargon and says which options it counts", () => {
  const r = stripRead("vol_expansion", live);
  assert.equal(r.label, "Stress rising");
  assert.equal(r.sentence, "Stress rising: VIX 28.3, up 7.5% today · short-term fear above longer-term · 30-day SPX options: dealer hedging leans with moves (bigger swings in the model).");
  assert.ok(r.sentence.length < 170, "short enough to stay one or two lines above every tab");
  assert.deepEqual(r.facts, ["VIX (the fear gauge): 9-day 26.7 · 30-day 28.3 · 3-month 25.5", "30-day options: 16% net leaning with moves"]);
  assert.match(r.rule, /^Fixed rule with hand-set lines, not a forecast: /);
  assert.doesNotMatch(r.label + r.sentence + r.facts.join(" "), /gamma|GEX|backwardation|contango|RULE TIER|squeeze|expansion/i);
});

test("each state has a plain label; the calm side and a flat day read correctly", () => {
  assert.equal(Object.keys(STRIP_LABELS).length, 8);
  const calm = stripRead("pinning", { ...live, vixChangePct: 0.01, termState: "contango", gexRegime: "long_gamma", gexShare: 0.22 });
  assert.equal(calm.sentence, "Quiet, hedging absorbs moves: VIX 28.3, flat today · short-term fear below longer-term (the usual shape) · 30-day SPX options: dealer hedging leans against moves (smaller swings in the model).");
  assert.equal(calm.facts[1], "30-day options: 22% net leaning against moves");
  assert.match(stripRead("neutral", { ...live, vixChangePct: -2.1, termState: "flat" }).sentence, /^No clear setup: VIX 28\.3, down 2\.1% today · short-term and longer-term fear about equal · /);
});

test("missing inputs are named, never read as calm or stressed", () => {
  const r = stripRead("unavailable", { vix9d: null, vix: null, vix3m: null, vixChangePct: null, termState: "unknown", gexRegime: "unknown", gexShare: 0 });
  assert.equal(r.sentence, "Not read: the VIX curve did not come back from Schwab; the VIX did not come back from Schwab; 30-day dealer hedging did not come back from Schwab.");
  assert.deepEqual(r.facts, []);
  // The query as it stands: a failed refresh never shows the last label, and an unknown state is never "No clear setup".
  assert.deepEqual([marketStateFace({ isError: true, data: { regime: "pinning", inputs: live } }).label, marketStateFace({}).label], ["Not read", "Being read"]);
  assert.equal(marketStateFace({ data: { regime: "something_new" as never, inputs: live } }).label, "Not read");
  assert.equal(stripRead("neutral", { ...live, vixChangePct: null }).sentence.includes("VIX 28.3 ·"), true);
  // No label names a price outcome.
  assert.doesNotMatch(Object.values(STRIP_LABELS).join(" "), /firming|range-bound|tend to run/);
});

test("the route asks the shared rules for the state and keeps none of its own", () => {
  const routes = readFileSync("server/routes.ts", "utf8");
  const r = routes.slice(routes.indexOf('app.get("/api/regime/headline"'), routes.indexOf('app.get("/api/heatmap/thermal"'));
  assert.match(r, /const state = marketState\(inputs\);\s*const face = stripRead\(state\.key, inputs\);/);
  assert.doesNotMatch(r, /vixPct|regime = "/);
});


test("the strip shows it", () => {
  const c = readFileSync("client/src/components/RegimeHeadline.tsx", "utf8");
  assert.match(c, /const read = marketStateFace\(\{ data \}\);/);
  assert.doesNotMatch(c, /NET GEX|rule tier|VOL EXPANSION|GAMMA SQUEEZE/);
  assert.match(c, /<AsOfNote asOf=\{data\.asOf\} \/>/);
  // Every "read at" note on every tab: Eastern time, no leading zero.
  assert.match(readFileSync("client/src/lib/asOf.ts", "utf8"), /return `read \$\{etTimeLabel\(t\)\} · \$\{ago\}`;/);
});
