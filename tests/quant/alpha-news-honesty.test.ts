// AI news verdict honesty: no invented "historical analog" statistics, no
// fixed constants passed off as measurements, scenario "prob" is a labelled
// qualitative weighting, and the prompt asks for description, not advice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getAlphaVerdict, normalizeVerdict, notReadVerdict, NO_KEY_REASON, VERDICT_SYSTEM_PROMPT, type AlphaEvent } from "../../server/alphaNews";

const event = (over: Partial<AlphaEvent> = {}): AlphaEvent => ({
  id: "e1", ticker: "NVDA", tier: "TIER_1", category: "EARNINGS", title: "NVDA beats", source: "x", url: "https://example.com",
  published: 1_800_000_000, summary: "", initialBias: "BULL", alphaScore: 70, ...over,
});

test("a model-supplied analog is never kept, whatever numbers it carries", () => {
  const raw = {
    direction: "BULL", confidence: 70, expectedMovePct: 3, rrRatio: 2, summary: "A beat.",
    bull: { thesis: "a", prob: 50, targetMovePct: 3 }, base: { thesis: "b", prob: 30, targetMovePct: 0 }, bear: { thesis: "c", prob: 20, targetMovePct: -2 },
    analog: { description: "Last 8 earnings pops", sampleSize: 8, avgMovePct: 4.2, hitRate: 75 },
  };
  const v = normalizeVerdict(event(), raw, "anthropic")!;
  assert.equal("analog" in v, false);
  assert.equal(v.read, "ai_write_up");
  assert.equal(JSON.stringify(v).includes("hitRate"), false);
});

test("no write-up is not read, with the reason and not one figure, whatever kind of news it is", async () => {
  const keys = ["ANTHROPIC_API_KEY", "OPENAI_API_KEY"] as const, kept = keys.map((k) => process.env[k]);
  keys.forEach((k) => { delete process.env[k]; });
  try {
    for (const category of ["EARNINGS", "GUIDANCE", "M&A", "FDA", "FED", "RATING", "FLOW", "SENTIMENT_CLUSTER"]) {
      const v = await getAlphaVerdict(event({ category }));
      assert.deepEqual(Object.keys(v).sort(), ["asOf", "eventId", "read", "reason", "ticker"], category);
      assert.equal(v.read, "not_read");
      assert.equal((v as { reason: string }).reason, NO_KEY_REASON);
    }
  } finally { keys.forEach((k, i) => { if (kept[i] != null) process.env[k] = kept[i]; }); }
  assert.doesNotMatch(notReadVerdict(event(), NO_KEY_REASON).reason, /\d/);
  const src = readFileSync(new URL("../../server/alphaNews.ts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /moveByCategory|rrRatio: 1\.8|deterministicVerdict|CLUSTER_BASELINE/);
});

test("a figure the write-up left out stays empty: no 50 score, no 1.0 reward to risk, no 33/34/33 odds, no 0% move", () => {
  const v = normalizeVerdict(event(), { direction: "NEUTRAL", summary: "Unclear.", bull: { thesis: "a", prob: 60 }, base: {}, bear: { prob: 20 } }, "openai")!;
  assert.deepEqual([v.confidence, v.rrRatio, v.expectedMovePct, v.bull.prob, v.base.prob, v.bear.prob, v.base.targetMovePct, v.invalidation], [null, null, null, null, null, null, null, null]);
  // By hand: 60, 60 and 30 add to 150, so 40, 40 and 20.
  const w = normalizeVerdict(event(), { direction: "BULL", summary: "x", bull: { prob: 60 }, base: { prob: 60 }, bear: { prob: 30 } }, "openai")!;
  assert.deepEqual([w.bull.prob, w.base.prob, w.bear.prob], [40, 40, 20]);
  assert.equal(normalizeVerdict(event(), { direction: "BULL" }, "openai"), null, "an answer with no summary is not a write-up");
  assert.equal(normalizeVerdict(event(), { summary: "x" }, "openai"), null, "an answer with no direction is not turned into a neutral one");
});

test("the prompt no longer asks for invented statistics or advice-shaped output", () => {
  const p = VERDICT_SYSTEM_PROMPT;
  assert.doesNotMatch(p, /analog/i);
  assert.doesNotMatch(p, /plausible estimate/i);
  assert.doesNotMatch(p, /sampleSize|hitRate/);
  assert.doesNotMatch(p, /tradeable|positioning read|oversized|favorable R:R|senior quant/i);
  assert.match(p, /not measured probabilities/);
  assert.match(p, /do not cite historical statistics/i);
});

test("the overlay shows no analog block and labels weights, move and R:R as AI estimates", () => {
  const src = readFileSync(new URL("../../client/src/components/AlphaNewsOverlay.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /Historical Analog|Hit Rate|verdict\.analog\./);
  assert.match(src, /AI weighting, not measured probabilities/);
  assert.match(src, /Move \(AI est\.\)/);
  assert.match(src, /R:R \(AI est\.\)/);
  assert.doesNotMatch(src, /category_default|Default move|isDefaultRead|σ/);
  assert.match(src, /Score \(AI\)/);
  assert.match(src, /verdict\.read === "ai_write_up" \? <WriteUp v=\{verdict\} \/> : <NotRead reason=\{verdict\.reason\} \/>/);
  assert.doesNotMatch(src, />Edge</, "the catalyst kind is not labelled as an edge");
});
