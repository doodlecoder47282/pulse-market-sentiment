// AI Outlook audit, 2026-11-30: what is and is not evidence of direction, and no invented numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { leanScore, pctTo, outlookSchwabSymbol, outlookTicker, LEAN_LINE, POSITIONING_NOT_SCORED } from "../../server/outlookVerdictMath";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the lean is headline tone and chatter tone at their former relative weights, and needs a scored headline", () => {
  assert.equal(leanScore(0, -23, false, 0), 0, "QQQ 2026-11-30: no headlines read, chatter -23: no lean (it read -20 with positioning scored)");
  assert.equal(leanScore(0, 90, false, 0), 0, "chatter alone never sets a direction, however loud");
  assert.equal(leanScore(0, 90, false, 1), 45);
  assert.equal(leanScore(40, null, false, 2), 40, "no chatter score: headlines alone");
  assert.equal(leanScore(60, -20, false, 2), 20);
  assert.equal(leanScore(60, -20, true, 3), Math.round((0.45 * 60 + 0.25 * -20) / 0.7));
  assert.equal(leanScore(500, 500, false, 1), 100);
  assert.equal(leanScore(NaN, null, false, 1), 0);
  assert.ok(LEAN_LINE === 25);
});

test("option positioning is not scored, and the score code no longer reads it", () => {
  const a = src("server/tickerAlpha.ts");
  const roll = a.slice(a.indexOf("function rollupBias("), a.indexOf("// ---- Main entry ----"));
  assert.match(roll, /const posBias = 0;/);
  assert.ok(!/positioning\.(regime|pcrOi|ivSkew25d|distToCallWallPct|distToPutWallPct)/.test(roll), "gamma sign, put/call, skew and wall distance are not direction inputs");
  assert.match(roll, /const composite = leanScore\(newsBias, socialBias, newsHeavy, directional\);/);
  assert.match(roll, /filter\(\(e: any\) => e\.initialBias === "BULL" \|\| e\.initialBias === "BEAR"\)\.length/, "a headline with no direction does not open the gate for chatter");
  assert.ok(!/"environmental"/.test(roll.slice(roll.indexOf("let edgeType"))), "chatter tone alone no longer earns an edge badge");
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

test("the S&P 500 index has one name before anything is asked, and Schwab's symbol for its bars", () => {
  for (const raw of ["^GSPC", "SPXW", "$SPX", "spx"]) assert.equal(outlookTicker(raw), "SPX");
  assert.equal(outlookTicker("qqq"), "QQQ");
  assert.equal(outlookSchwabSymbol("SPX"), "$SPX");
  assert.equal(outlookSchwabSymbol("QQQ"), "QQQ");
  const o = src("server/tickerOutlook.ts");
  assert.match(o, /const t = outlookTicker\(ticker\);/);
  assert.ok(o.indexOf("const t = outlookTicker(ticker);") < o.indexOf("getTickerAlpha(t)"), "the option read gets the same name as the bars");
});

test("the nearest level is the nearest, and the card's words match the numbers", () => {
  const o = src("server/tickerOutlook.ts");
  assert.match(o, /levelAbove = above\[0\]\?\.price \?\? null;/);
  assert.match(o, /no headline for this ticker was scored up or down, and chatter alone does not set one/);
  assert.match(o, /counted at half, \$\{social\}, for fewer than 20 posts/, "the sentence's chatter figure adds up with the panel's");
  const c = src("client/src/components/TickerOutlookCard.tsx");
  assert.ok(!/v\.targetPrice|v\.invalidation|v\.direction/.test(c), "the tone's direction and its two levels are not drawn: the ticker has one direction call (R-C18)");
  assert.ok(!/stuck sideways/.test(c), "no lean is not a forecast of sideways");
  assert.ok(!/\{v\.confidence\}\/100/.test(c), "the rescaled 25-70 score is no longer printed as out of 100");
  // The outer band is drawn whole: both bands go to the shared picture as low and high prices by date (shared/rangeByDate.ts).
  assert.match(c, /rangeByDateInput\(\{ spot: p\.spot,/);
  assert.match(src("shared/rangeByDate.ts"), /key: "outer", name: RANGE_WORDS\.outer, pts: i\.bands\.map\(\(b\) => \(\{ iso: b\.date, lo: b\.q10, hi: b\.q90 \}\)\)/);
  assert.ok(!/\n\s*ai outlook\n/.test(c) && !/\{v\.edgeType\} edge/.test(c), "no AI label on a rule-based card, and no edge claimed without a record");
  assert.ok(!/<Area dataKey="q25"[^>]*fill="#0a0a0a"/.test(c), "no black fill painting over the lower half of the 80% band");
  assert.ok(!/R:R \$\{v\.rr/.test(c) && !/value: `stop \$/.test(c), "mapped levels are not framed as a trade");
});
