// How the Chart tab's direction call is shown (owner, 2026-12-07): shared/tickerLean.ts leanDisplay.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { leanDisplay, type Lean } from "../../shared/tickerLean";

const lean = (o: Partial<Lean>): Lean => ({ score: 50, direction: "none", grade: null, agreement: null, votes: [], read: 11, total: 14, headline: "", note: "", ...o });

test("a strong grade A lean is the only one that gets the headline look and the badge", () => {
  assert.deepEqual(leanDisplay(lean({ score: 18, direction: "down", grade: "A", agreement: 0.82 }), "NVDA"),
    { tier: "strong", poster: "NVDA leans down", badge: "Strong lean down · grade A", counts: "82% of the read weight agrees; 11 of 14 inputs read" });
  assert.equal(leanDisplay(lean({ score: 80, direction: "up", grade: "A", agreement: 0.9 }), "SPY").badge, "Strong lean up · grade A");
  // Strong score, grade B (or A held to B by the volatility rule): not the headline look.
  assert.equal(leanDisplay(lean({ score: 18, direction: "down", grade: "B", agreement: 0.6 }), "NVDA").tier, "moderate");
  // Grade A but only a clear lean (29 points from the middle): not the headline look.
  assert.equal(leanDisplay(lean({ score: 21, direction: "down", grade: "A", agreement: 0.8 }), "NVDA").tier, "moderate");
  assert.equal(leanDisplay(lean({ score: 20, direction: "down", grade: "A", agreement: 0.8 }), "NVDA").tier, "strong", "30 points is strong, as in leanPlain");
  assert.equal(leanDisplay(lean({ score: 62, direction: "up", grade: "C", agreement: 0.5 }), "QQQ").badge, null);
});

test("no lean and too few inputs are quiet, and the counts are always given", () => {
  assert.deepEqual(leanDisplay(lean({ score: 52 }), "SPY"), { tier: "quiet", poster: "No lean", badge: null, counts: "11 of 14 inputs read" });
  assert.deepEqual(leanDisplay(lean({ read: 3 }), "SPY"), { tier: "quiet", poster: "No call: too few inputs", badge: null, counts: "3 of 14 inputs read" });
  for (const d of [leanDisplay(lean({ score: 18, direction: "down", grade: "A", agreement: 0.82 }), "NVDA"), leanDisplay(lean({}), "SPY")]) {
    assert.ok(!/\b(buy|sell|take|probab|chance|odds)\b/i.test(`${d.poster} ${d.badge ?? ""} ${d.counts}`));
  }
});

test("the card draws the three looks and keeps its wording", () => {
  const card = readFileSync(new URL("../../client/src/components/TickerReadCard.tsx", import.meta.url), "utf8");
  assert.match(card, /data-testid="ticker-lean-poster" data-tier=\{show\.tier\}/);
  assert.match(card, /bc-poster \$\{strong \? `text-\[2\.5rem\] sm:text-5xl \$\{ink\}` : "text-2xl text-foreground"\}/, "poster capitals; large and in the lean's colour only when strong and grade A");
  assert.match(card, /data-testid="ticker-lean-counts">\{show\.counts\}/, "the counts are visible, not screen-reader only");
  assert.match(card, /a score from stated rules, not a probability/);
  assert.match(card, /strong \? "h-3\.5" : quiet \? "h-1\.5" : "h-2"/, "the 0 to 100 bar is heavier for a strong lean and thinner for none");
  assert.match(card, /data-testid="ticker-lean-plain">\{plain\.sentence\}/);
});
