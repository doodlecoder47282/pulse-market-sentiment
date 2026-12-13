// Outlook map, master list V2: one sentence above the picture, level names in a list beside it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { outlookSentence } from "../../shared/outlook.ts";

const L = (side: "above" | "below" | "at", distPts: number, short: string) => ({ side, distPts, short });

test("the sentence names the nearest line each way, in whole points, and nothing else", () => {
  assert.equal(outlookSentence([L("above", 25.4, "max pain"), L("above", 14.6, "ceiling"), L("below", -10.2, "floor"), L("below", -22, "opening-range low")]),
    "The price is between ceiling (15 points up) and floor (10 points down).");
  assert.equal(outlookSentence([L("above", 1.2, "ceiling"), L("below", -1250, "floor")]), "The price is between ceiling (1 point up) and floor (1,250 points down).");
  assert.equal(outlookSentence([L("above", 8, "ceiling")]), "The nearest mapped level is ceiling (8 points up); none is drawn below.");
  assert.equal(outlookSentence([L("below", -8, "floor"), L("at", 0.5, "pivot")]), "The nearest mapped level is floor (8 points down); none is drawn above. It is sitting on a mapped level now.");
  assert.equal(outlookSentence([]), null);
  assert.equal(outlookSentence([L("above", 12, "yesterday's pivot (average of high, low and close)"), L("below", -8, "max pain, Dec 3 expiry")]),
    "The price is between yesterday's pivot (average of high, low and close), 12 points up and max pain, Dec 3 expiry (8 points down).");
  assert.equal(outlookSentence([L("above", 5, "GEX wall")], (s) => s.replace("GEX wall", "ceiling")), "The nearest mapped level is ceiling (5 points up); none is drawn below.");
  for (const s of [outlookSentence([L("above", 5, "a"), L("below", -5, "b")])!]) assert.ok(!/will|should|expect|target|likely/i.test(s), "no forecast wording");
});

test("the page prints the sentence above the picture and the names beside it, not on it", () => {
  const p = ["Outlook.tsx", "outlook/outlookData.tsx", "outlook/OutlookCards.tsx"].map((f) => readFileSync(new URL(`../../client/src/components/${f}`, import.meta.url), "utf8")).join("\n");
  assert.ok(p.indexOf('data-testid="outlook-sentence"') < p.indexOf('data-testid="outlook-chart"'));
  const chart = p.slice(p.indexOf('data-testid="outlook-chart"'), p.indexOf('data-testid="outlook-nearest"'));
  assert.ok(!/more here|plainLevelName\(l\.short\)|nearestRow\(/.test(chart), "no level name is drawn on the picture");
  assert.match(chart, />now \{px\(spot!\)\}</, "the picture still carries the price");
  const list = p.slice(p.indexOf('data-testid="outlook-nearest"'), p.indexOf("range option prices imply (one standard deviation"));
  assert.match(list, /filter\(\(l\) => l\.side === "above"\)\.map\(nearRow\)[\s\S]*Price now[\s\S]*filter\(\(l\) => l\.side === "below"\)\.map\(nearRow\)/);
  // Straight alpha (review of #353): a row's extra levels read "+2 more" (shared/outlookCompact.ts nearestRow).
  assert.match(p, /\{l\.also > 0 \? <span className="text-muted-foreground"> \{nearestRow\(l\)\.more\}<\/span> : null\}/);
});
