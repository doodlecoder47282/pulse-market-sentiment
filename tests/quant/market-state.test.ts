// One market-state label (X3, R1): the rules at each boundary, worked by hand, and missing inputs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hedgeTrendOf, marketState, termOf, weekMoveOf, type MarketStateInputs } from "../../shared/marketState";
import { stripRead } from "../../shared/stripRead";

const base: MarketStateInputs = {
  vix9d: 18, vix: 20, vix3m: 22, vixChangePct: 0.5, termState: "contango", gexRegime: "short_gamma", gexShare: -0.1, gexTrend: "flat",
  week: { pct: 0.4, through: "2026-12-24" },
};
const key = (o: Partial<MarketStateInputs>) => marketState({ ...base, ...o }).key;
const long = { gexRegime: "long_gamma" }, short = { gexRegime: "short_gamma", gexShare: -0.2 };

test("the VIX curve: (3-month less 9-day) over VIX, above 0.05 usual, below -0.02 stressed, the lines themselves flat", () => {
  // (21 - 20) / 20 = 0.05 exactly; (21.02 - 20) / 20 = 0.051; (19.6 - 20) / 20 = -0.02 exactly; (19.58 - 20) / 20 = -0.021.
  assert.deepEqual([21, 21.02, 19.6, 19.58].map((v3) => termOf(20, 20, v3).state), ["flat", "contango", "flat", "backwardation"]);
  for (const t of [termOf(null, 20, 21), termOf(20, null, 21), termOf(20, 20, null), termOf(20, 0, 21), termOf(0, 20, 21)]) assert.deepEqual(t, { state: "unknown", slope: null });
});

test("the 24-hour hedging trend: more than 15% of the larger end, and at least three reads", () => {
  // From 85 to 100: 15 / 100 = 0.15 exactly, flat. From 84 to 100: 0.16, rising. From 100 to 84: -0.16, falling.
  assert.deepEqual([[85, 90, 100], [84, 90, 100], [100, 90, 85], [100, 90, 84]].map((s) => hedgeTrendOf(s).state), ["flat", "rising", "flat", "falling"]);
  assert.equal(hedgeTrendOf([-100, 0, 100]).state, "rising", "from -100 to +100: 200 / 100 = 2");
  assert.deepEqual(hedgeTrendOf([84, 100]), { state: "unknown", change: null });
});

const days = ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"];
const bars = (closes: number[]) => closes.map((close, i) => ({ date: days[days.length - closes.length + i], close }));

test("SPY's week: the last close against the one five sessions before; old, short or absent closes are not read", () => {
  // 95 / 100 - 1 = -5%. The first close (90) is six sessions back and is not used.
  assert.deepEqual(weekMoveOf(bars([90, 100, 99, 98, 97, 96, 95]), "2026-12-24", "2026-12-23"), { pct: -5, through: "2026-12-24", why: null });
  // One session behind is still said, with its own date: 96 / 90 - 1 = 6.67%.
  const behind = weekMoveOf(bars([90, 100, 99, 98, 97, 96, 95]).slice(0, 6), "2026-12-24", "2026-12-23");
  assert.deepEqual([behind.pct!.toFixed(2), behind.through], ["6.67", "2026-12-23"]);
  assert.equal(weekMoveOf(bars([90, 100, 99, 98, 97, 96, 95]).slice(0, 5), "2026-12-24", "2026-12-23").why, "SPY's daily closes stop at Dec 22, 2026");
  assert.equal(weekMoveOf(bars([99, 98, 97, 96, 95]), "2026-12-24", "2026-12-23").why, "only 5 of the 6 daily closes needed for SPY were read");
  assert.equal(weekMoveOf([], "2026-12-24", "2026-12-23").why, "SPY's daily closes have not come back from Schwab");
  // Today's unfinished bar is not a completed session.
  assert.equal(weekMoveOf([...bars([100, 99, 98, 97, 96, 95]), { date: "2026-12-28", close: 50 }], "2026-12-24", "2026-12-23").pct, -5);
});

test("each rule on both sides of each of its lines", () => {
  const stress = { ...short, termState: "backwardation" };
  assert.deepEqual([key({ ...stress, vixChangePct: 3 }), key({ ...stress, vixChangePct: 3.01 })], ["neutral", "vol_expansion"]);
  assert.equal(key({ ...stress, vixChangePct: 3.01, gexRegime: "long_gamma" }), "neutral");
  assert.deepEqual([-4.99, -5, -8.6].map((pct) => key({ week: { pct, through: "2026-12-24" } })), ["neutral", "sharp_fall", "sharp_fall"]);
  const squeeze = { ...long, gexTrend: "rising", vixChangePct: -2.5 };
  assert.deepEqual([key({ ...squeeze, gexShare: 0.25 }), key({ ...squeeze, gexShare: 0.26 })], ["neutral", "gamma_squeeze"]);
  assert.deepEqual([key({ ...squeeze, gexShare: 0.3, vixChangePct: -1 }), key({ ...squeeze, gexShare: 0.3, vixChangePct: -1.01 })], ["pinning", "gamma_squeeze"], "at -1% the VIX is not down more than 1%, and the quiet rule holds");
  assert.deepEqual([key({ ...long, gexShare: 0.15 }), key({ ...long, gexShare: 0.16 })], ["neutral", "pinning"]);
  assert.deepEqual([-2, -1.99, 1.99, 2].map((vixChangePct) => key({ ...long, gexShare: 0.2, vixChangePct })), ["neutral", "pinning", "pinning", "neutral"]);
  assert.equal(key({ ...long, gexShare: 0.2, termState: "flat" }), "neutral");
  assert.deepEqual([key({ ...short, vixChangePct: -1 }), key({ ...short, vixChangePct: -1.01 })], ["neutral", "mean_reversion"]);
  assert.deepEqual([1, 1.01].map((vixChangePct) => key({ ...short, gexTrend: "rising", vixChangePct })), ["neutral", "trend_continuation"]);
  assert.equal(key({ ...short, gexTrend: "flat", vixChangePct: 2 }), "neutral");
});

test("order: stress first, then a week of heavy falling, before every calmer name (the week SPY fell 8.6%)", () => {
  const week = { pct: -8.6, through: "2026-12-24" };
  assert.equal(key({ ...short, termState: "backwardation", vixChangePct: 9, week }), "vol_expansion");
  for (const calm of [{ ...long, gexShare: 0.3 }, { ...short, vixChangePct: -4 }, { ...long, gexShare: 0.3, gexTrend: "rising", vixChangePct: -4 }]) {
    assert.notEqual(key(calm), "sharp_fall");
    assert.equal(key({ ...calm, week }), "sharp_fall");
  }
  assert.equal(stripRead("sharp_fall", { ...base, week }).sentence, "Sharp fall this week: SPY down 8.6% over 5 sessions to Dec 24, 2026 · VIX 20.0, up 0.5% today · short-term fear below longer-term (the usual shape).");
});

test("a missing input is 'not read' with its reason, never 'No clear setup'; one that cannot matter does not block", () => {
  const miss = (o: Partial<MarketStateInputs>) => { const s = marketState({ ...base, ...o }); return [s.key, s.missing.join("; ")]; };
  assert.deepEqual(miss({ vixChangePct: null }), ["unavailable", "today's change in the VIX did not come back from Schwab"]);
  assert.deepEqual(miss({ vix: null, vixChangePct: null }), ["unavailable", "the VIX did not come back from Schwab"]);
  assert.deepEqual(miss({ termState: "unknown" }), ["unavailable", "the VIX curve did not come back from Schwab"]);
  assert.deepEqual(miss({ gexRegime: "unknown", gexShare: 0 }), ["unavailable", "30-day dealer hedging did not come back from Schwab"]);
  assert.deepEqual(miss({ gexShare: NaN }), ["unavailable", "30-day dealer hedging did not come back from Schwab"]);
  assert.deepEqual(miss({ week: null }), ["unavailable", "SPY's daily closes were not in this reply"]);
  assert.deepEqual(miss({ week: { pct: null, through: null, why: "SPY's daily closes stop at Dec 1, 2026" } }), ["unavailable", "SPY's daily closes stop at Dec 1, 2026"]);
  // The 24-hour trend is needed only when the VIX moved enough for a rule that uses it.
  assert.equal(miss({ gexTrend: "unknown" })[0], "neutral");
  assert.deepEqual(miss({ gexTrend: "unknown", vixChangePct: 1.5 }), ["unavailable", "dealer hedging has fewer than 3 saved reads in the last 24 hours"]);
  // Stress is established without the week or the trend; the week's fall is established without hedging once stress is ruled out.
  assert.equal(key({ ...short, termState: "backwardation", vixChangePct: 5, week: null, gexTrend: "unknown" }), "vol_expansion");
  assert.equal(key({ gexRegime: "unknown", week: { pct: -6, through: "2026-12-24" } }), "sharp_fall");
  // But not while stress could still be the answer.
  assert.equal(key({ gexRegime: "unknown", termState: "backwardation", vixChangePct: 5, week: { pct: -6, through: "2026-12-24" } }), "unavailable");
});

test("over every combination: 'No clear setup' only with the curve, the VIX, hedging and the week all read; every not-read names a reason", () => {
  let n = 0;
  for (const vixChangePct of [null, -4, -1.5, 0, 1.5, 4]) for (const termState of ["contango", "backwardation", "flat", "unknown"]) for (const [gexRegime, gexShare] of [["long_gamma", 0.3], ["long_gamma", 0.1], ["short_gamma", -0.3], ["unknown", 0]] as const)
    for (const gexTrend of ["rising", "falling", "flat", "unknown"]) for (const pct of [null, -7, 1]) {
      const i = { ...base, vixChangePct, termState, gexRegime, gexShare, gexTrend, week: { pct, through: "2026-12-24", why: "closes missing" } };
      const s = marketState(i); n++;
      if (s.key === "neutral") assert.ok(vixChangePct != null && termState !== "unknown" && gexRegime !== "unknown" && pct != null, JSON.stringify(i));
      assert.equal(s.key === "unavailable", s.missing.length > 0, JSON.stringify(i));
      assert.doesNotMatch(Object.values(stripRead(s.key, i)).flat().join(" "), /\b(buy\w*|sell\w*|take\w*|will|target\w*|bias\w*|probabilit\w*|odds)\b/i);
    }
  assert.equal(n, 6 * 4 * 4 * 4 * 3);
});
