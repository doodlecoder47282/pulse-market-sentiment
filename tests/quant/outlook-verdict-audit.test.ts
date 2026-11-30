// AI Outlook audit, 2026-11-30: what is and is not evidence of direction, and no invented numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { leanScore, pctTo, outlookSchwabSymbol, LEAN_LINE, POSITIONING_NOT_SCORED } from "../../server/outlookVerdictMath";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the lean is headline tone and chatter tone at their former relative weights", () => {
  assert.equal(leanScore(0, -23, false), -11, "QQQ 2026-11-30: no news, chatter -23: no lean (it read -20 with positioning scored)");
  assert.equal(leanScore(40, null, false), 40, "no chatter score: headlines alone");
  assert.equal(leanScore(60, -20, false), 20);
  assert.equal(leanScore(60, -20, true), Math.round((0.45 * 60 + 0.25 * -20) / 0.7));
  assert.equal(leanScore(500, 500, false), 100);
  assert.equal(leanScore(NaN, null, false), 0);
  assert.ok(Math.abs(leanScore(0, -23, false)) < LEAN_LINE);
});

test("option positioning is not scored, and the score code no longer reads it", () => {
  const a = src("server/tickerAlpha.ts");
  const roll = a.slice(a.indexOf("function rollupBias("), a.indexOf("// ---- Main entry ----"));
  assert.match(roll, /const posBias = 0;/);
  assert.ok(!/positioning\.(regime|pcrOi|ivSkew25d|distToCallWallPct|distToPutWallPct)/.test(roll), "gamma sign, put/call, skew and wall distance are not direction inputs");
  assert.match(roll, /const composite = leanScore\(newsBias, socialBias, newsHeavy\);/);
  assert.match(POSITIONING_NOT_SCORED, /not part of the lean/);
  assert.match(src("client/src/components/TickerOutlookCard.tsx"), /outlook-positioning-note/);
});

test("no invented percentages: a missing level is null, and the old +4% / -2% fallback is gone", () => {
  assert.equal(pctTo(680, 657.77), 3.38);
  assert.equal(pctTo(650, 657.77), -1.18);
  assert.equal(pctTo(null, 657.77), null);
  assert.equal(pctTo(680, 0), null);
  const o = src("server/tickerOutlook.ts");
  assert.ok(!/spot \* 1\.04|spot \* 0\.96|spot \* 0\.98|spot \* 1\.02/.test(o));
  assert.ok(!/expectedMovePct \?\? -?3/.test(o), "the neutral scenarios no longer show +1.50% / -1.50% from a made-up 3%");
  assert.ok(!/Crowded long sentiment|positioning tailwind|positioning fuel for a squeeze/.test(o), "no sentence asserts a condition nobody checked");
});

test("the S&P 500 index is asked for under the symbol Schwab answers, however it was typed", () => {
  assert.equal(outlookSchwabSymbol("SPX"), "$SPX");
  assert.equal(outlookSchwabSymbol("GSPC"), "$SPX");
  assert.equal(outlookSchwabSymbol("QQQ"), "QQQ");
  assert.match(src("server/tickerOutlook.ts"), /const schwabSymbol = outlookSchwabSymbol\(t\);/);
});
