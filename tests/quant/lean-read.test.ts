// The news-and-chatter lean (owner review, Dec 20, 2026, R-C4: "neutral, 0" on most tickers). The thresholds counted
// against every mix of headlines the score can see, and the card's words for "nothing scored" against "balanced".
import test from "node:test";
import assert from "node:assert/strict";
import { leanScore, LEAN_LINE } from "../../server/outlookVerdictMath";
import { leanRead, LEAN_HOW } from "../../shared/leanRead";
import { wordCount } from "../../shared/aiContext";
import { hasBannedWord } from "../../shared/activeFlow";

/** Headline tone as server/tickerAlpha.ts rollupBias makes it, for `up`, `down` and `flat` headlines of equal weight scored `score`. */
const newsBias = (up: number, down: number, flat: number, score = 50) => (up + down + flat > 0 ? Math.round(((up - down) * score) / ((up + down + flat) * 100) * 100) : 0);

/** How often each lean shows over every mix of 0 to `max` headlines (each up, down or no direction), with chatter tone `social`. */
export function leanShares(max: number, social: number | null, score = 50) {
  const out = { no_read: 0, neutral: 0, up: 0, down: 0, n: 0 };
  for (let up = 0; up <= max; up++) for (let down = 0; up + down <= max; down++) for (let flat = 0; up + down + flat <= max; flat++) {
    const scored = up + down;
    const c = leanScore(newsBias(up, down, flat, score), social, scored >= 3, scored);
    out[leanRead({ ticker: "X", composite: c, scored, headlines: scored + flat }).kind]++;
    out.n++;
  }
  return out;
}

test("how often each lean can show: counted over every mix of up to 8 headlines", () => {
  const plain = leanShares(8, null);
  // 165 mixes. Nothing scored up or down: 9 mixes (0 to 8 flat headlines).
  assert.equal(plain.n, 165);
  assert.equal(plain.no_read, 9);
  assert.equal(plain.up, plain.down, "the rule is even-handed");
  assert.equal(plain.no_read + plain.neutral + plain.up + plain.down, plain.n);
  // The line is reachable from one scored headline with no flat ones, and it is not a dead rule.
  assert.ok(plain.up > 0 && plain.neutral > 0);
  assert.equal(leanRead({ ticker: "X", composite: leanScore(newsBias(1, 0, 0), null, false, 1), scored: 1, headlines: 1 }).kind, "up");
  // With typical scores of 50 and no chatter, a lean needs half the headlines net one way: 2 up of 5 is not enough, 3 of 5 is.
  assert.equal(leanScore(newsBias(2, 0, 3), null, false, 2), 20);
  assert.equal(leanScore(newsBias(3, 0, 2), null, true, 3), 30);
  assert.ok(LEAN_LINE === 25);
  // The ceiling: every headline one way at 50 gives 50, so the scale's outer half is never reached from typical scores.
  assert.equal(leanScore(newsBias(8, 0, 0), null, true, 8), 50);
  // Flat chatter pulls a headline lean back inside the line: 3 of 5 up with chatter at 0 nets under 25.
  assert.ok(leanScore(newsBias(3, 0, 2), 0, true, 3) < LEAN_LINE);
  console.log(`lean shares, no chatter: ${JSON.stringify(plain)}; chatter 0: ${JSON.stringify(leanShares(8, 0))}; chatter +30: ${JSON.stringify(leanShares(8, 30))}`);
});

test("no headline scored is 'none scored', never neutral; a balanced score says why; every state is short and clean", () => {
  const none = leanRead({ ticker: "NVDA", composite: 0, scored: 0, headlines: 0 });
  assert.equal(none.headline, "none scored");
  assert.match(none.why, /missing data, not a neutral market/i);
  assert.match(leanRead({ ticker: "NVDA", composite: 0, scored: 0, headlines: 4 }).why, /none of 4 NVDA headlines scored up or down \(n=0\)/);
  assert.match(leanRead({ ticker: "NVDA", composite: 0, scored: 0, headlines: 0, newsRead: false }).why, /headlines for NVDA were not read/);
  const bal = leanRead({ ticker: "NVDA", composite: 0, scored: 4, headlines: 6 });
  assert.equal(bal.headline, "about even", "scored and netted to 0 is a real middle");
  assert.match(bal.why, /n=4 scored headlines/);
  assert.equal(leanRead({ ticker: "NVDA", composite: 25, scored: 3, headlines: 3 }).headline, "more positive than negative");
  assert.equal(leanRead({ ticker: "NVDA", composite: -25, scored: 3, headlines: 3 }).headline, "more negative than positive");
  assert.equal(leanRead({ ticker: "NVDA", composite: 24, scored: 3, headlines: 3 }).kind, "neutral");
  // An older server sends no counts: exactly 0 is still not called neutral.
  assert.equal(leanRead({ ticker: "NVDA", composite: 0, scored: undefined, headlines: undefined }).kind, "no_read");
  for (const c of [-60, -25, -3, 0, 12, 25, 50]) for (const scored of [0, 1, 7, undefined]) for (const headlines of [0, 1, 12]) for (const newsRead of [true, false]) {
    const r = leanRead({ ticker: "GOOGL", composite: c, scored, headlines, newsRead });
    assert.ok(wordCount(r.why) <= 30, `${wordCount(r.why)} words: ${r.why}`);
    assert.ok(r.why.length <= 110, `${r.why.length} characters (the wide tier's line limit is 112): ${r.why}`);
    assert.ok(!hasBannedWord(r.why) && !hasBannedWord(r.headline), r.why);
  }
  // The tone is not the ticker's direction call, so no word of it can be read as one (R-C18).
  for (const c of [-60, 0, 60]) for (const scored of [0, 7]) { const r = leanRead({ ticker: "X", composite: c, scored, headlines: 9 }); assert.doesNotMatch(`${r.headline} ${r.why}`, /\blean|\bbull|\bbear|\bup\b(?! or down)|\bneutral\b(?! market)/i, r.why); }
  for (const l of LEAN_HOW) assert.ok(!hasBannedWord(l), l);
});
