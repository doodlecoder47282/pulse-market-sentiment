// TR1: the option-implied range for a ticker's expiry, in words, and its record.
import { test } from "node:test";
import assert from "node:assert/strict";
import { quantileOf, rangeOf, chanceAbove, rangeRead, insideOutcome, summarizeRangeRecord, RANGE_RECORD_MIN, type RangeBucket, type RangeRow } from "../../shared/impliedRange";
import { impliedClose } from "../../shared/impliedClose";

// A simple shape: 5% below 90, then 90-92 10%, 92-94 20%, 94-96 30%, 96-98 20%, 98-100 10%, 5% above 100.
const B: RangeBucket[] = [
  { lo: null, hi: 90, p: 0.05 }, { lo: 90, hi: 92, p: 0.10 }, { lo: 92, hi: 94, p: 0.20 }, { lo: 94, hi: 96, p: 0.30 },
  { lo: 96, hi: 98, p: 0.20 }, { lo: 98, hi: 100, p: 0.10 }, { lo: 100, hi: null, p: 0.05 },
];
const near = (a: number | null, b: number, tol = 1e-9) => assert.ok(a != null && Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("quantiles are read linearly inside a bucket, and not at all inside an open-ended end", () => {
  near(quantileOf(B, 0.5), 95);
  near(quantileOf(B, 0.25), 93);       // 5 + 10 + half of the 20
  near(quantileOf(B, 0.75), 97);
  near(quantileOf(B, 0.1), 91);
  near(quantileOf(B, 0.9), 99);
  assert.equal(quantileOf(B, 0.03), null, "inside the low tail");
  assert.equal(quantileOf(B, 0.97), null, "inside the high tail");
  const r = rangeOf(B);
  assert.deepEqual([r.lowTail, r.highTail], [0.05, 0.05]);
});

test("chance of finishing above a level; unreadable past the strikes quoted", () => {
  near(chanceAbove(B, 95), 0.5);
  near(chanceAbove(B, 100), 0.05);
  near(chanceAbove(B, 90), 0.95);
  near(chanceAbove(B, 97), 0.25);
  assert.equal(chanceAbove(B, 104), null);
  assert.equal(chanceAbove(B, 85), null);
});

test("the read: the two ranges, the middle, and the priced chance at each level, with no direction and no advice", () => {
  const r = rangeRead({ symbol: "SNDK", spot: 93.12, expiryLabel: "Fri Dec 4", sessionsLeft: 3, state: "ok", reason: null, buckets: B,
    levels: [{ name: "ceiling", price: 95 }, { name: "turning point", price: 96.25 }, { name: "floor", price: 87.5 }, { name: "biggest strike", price: 100 }] });
  assert.equal(r.state, "ok");
  assert.equal(r.heading, "Where options price SNDK to finish by the close on Fri Dec 4");
  assert.deepEqual(r.lines, [
    "The middle half of the pricing: 93.00 to 97.00.",
    "The middle 80% of the pricing: 91.00 to 99.00.",
    "The middle of it is 95.00, 1.88 above the price now.",
    "Priced chance of finishing: 50% above the ceiling 95.00; 33% above the turning point 96.25; 5% above the biggest strike 100.00.",
  ]);
  assert.doesNotMatch(r.lines.join(" "), /should|will|target|bull|bear|buy|sell|expect/i);
});

test("an end of a range past the strikes quoted is said, not guessed", () => {
  const wide: RangeBucket[] = [{ lo: null, hi: 90, p: 0.15 }, { lo: 90, hi: 95, p: 0.35 }, { lo: 95, hi: 100, p: 0.35 }, { lo: 100, hi: null, p: 0.15 }];
  const r = rangeRead({ symbol: "XYZ", spot: 95, expiryLabel: "Fri Dec 4", sessionsLeft: 0, state: "ok", reason: null, buckets: wide });
  assert.equal(r.heading, "Where options price XYZ to finish at today's close");
  assert.match(r.lines[1], /^The middle 80% of the pricing runs past both ends of the strikes quoted, so it cannot be placed\.$/);
  assert.match(r.lines[2], /about where the price is now/);
});

test("unreadable quotes: the straddle as a named fallback, or plainly not readable", () => {
  const fb = rangeRead({ symbol: "SNDK", spot: 93.12, expiryLabel: "Fri Dec 4", sessionsLeft: 3, state: "unavailable", reason: "4 consecutive strikes with two-sided mids; 7 needed", buckets: [], straddle: 4.2 });
  assert.equal(fb.state, "fallback");
  assert.equal(fb.lines[0], "The full distribution could not be read from these option quotes (4 consecutive strikes with two-sided mids; 7 needed).");
  assert.match(fb.lines[1], /a move of about 4\.20 either way, roughly 88\.92 to 97\.32\. No chance of finishing above a level is given from this\./);
  const no = rangeRead({ symbol: "SNDK", spot: 93.12, expiryLabel: "Fri Dec 4", sessionsLeft: 3, state: "unavailable", reason: null, buckets: [] });
  assert.deepEqual([no.state, no.lines], ["unavailable", ["Not readable from these option quotes."]]);
});

test("an index reads in whole points", () => {
  const spx: RangeBucket[] = [{ lo: null, hi: 7300, p: 0.05 }, { lo: 7300, hi: 7400, p: 0.45 }, { lo: 7400, hi: 7500, p: 0.45 }, { lo: 7500, hi: null, p: 0.05 }];
  const r = rangeRead({ symbol: "SPX", spot: 7402, expiryLabel: "Fri Dec 4", sessionsLeft: 3, state: "ok", reason: null, buckets: spx });
  assert.match(r.lines[0], /7,344 to 7,456\./);
});

test("the real butterfly reader feeds it: a made-up chain priced at 2% for the week gives a range around the price", () => {
  // Calls and puts on a 1-point grid from a normal distribution of the settle (mean 100, sd 2).
  const cdf = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));
  function erf(x: number) { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
  const pdf = (x: number) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  const call = (K: number) => { const d = (100 - K) / 2; return (100 - K) * cdf(d) + 2 * pdf(d); };
  const quotes = [];
  for (let K = 90; K <= 110; K++) quotes.push({ strike: K, callMid: call(K), putMid: call(K) - (100 - K) });
  const ic = impliedClose(100, quotes, 1);
  assert.equal(ic.state, "ok", ic.reason ?? "");
  const r = rangeOf(ic.buckets);
  near(r.q50, 100, 0.15);
  near(r.q25, 100 - 0.6745 * 2, 0.2);
  near(r.q75, 100 + 0.6745 * 2, 0.2);
  near(r.q10, 100 - 1.2816 * 2, 0.25);
  near(r.q90, 100 + 1.2816 * 2, 0.25);
  near(chanceAbove(ic.buckets, 102), 1 - cdf(1), 0.02);
});

const row = (o: Partial<RangeRow>): RangeRow => ({ ticker: "SNDK", expiry: "2026-12-04", takenDay: "2026-12-01", readMs: 0, spot: 93, q10: 91, q25: 93, q75: 97, q90: 99, settle: null, ...o });

test("the record: counts for both ranges, a range that could not be placed is left out of its count, nothing is a rate without its n", () => {
  assert.equal(insideOutcome(91, 99, 91), "inside");
  assert.equal(insideOutcome(91, 99, 99.01), "outside");
  assert.equal(insideOutcome(null, 99, 95), "not placed");
  assert.match(summarizeRangeRecord([], "SNDK").sentence, /^Record of this pricing for SNDK: not measured yet\. A range is saved at the first read/);
  assert.equal(summarizeRangeRecord([row({}), row({ expiry: "2026-12-11" })], "SNDK").sentence, "Record of this pricing for SNDK: not measured yet. 2 saved, 2 waiting for their expiry.");
  const rows = [row({ settle: 95 }), row({ expiry: "2026-12-11", settle: 98 }), row({ expiry: "2026-12-18", settle: 104 }), row({ expiry: "2026-12-24", q10: null, settle: 95 }), row({ expiry: "2026-12-31" })];
  const s = summarizeRangeRecord(rows, "all tickers");
  assert.deepEqual([s.graded, s.held80, s.of80, s.held50, s.of50, s.waiting], [4, 2, 3, 2, 4, 1]);
  assert.equal(s.sentence, `Record of this pricing for all tickers: the middle 80% held 2 of 3, the middle half 2 of 4. Too few to read (under ${RANGE_RECORD_MIN}). 1 more waiting for expiry. These are counts of the market's pricing, not a test of it: options usually price wider moves than follow, so the 80% range can hold more often than 8 in 10.`);
  assert.doesNotMatch(s.sentence, /fair|should/i);
});

import { impliedForChain, straddleOf, liveRangeRead, sessionsUntil, expiryLabel, settleToGrade, settleDue, settleDay } from "../../shared/impliedRange";
import { sessionCloseMs, etWallToEpochMs } from "../../shared/exchangeCalendar";

function normalChain(mean: number, sd: number, strikes: number[]) {
  const erf = (x: number) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
  const cdf = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));
  const pdf = (x: number) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  const call = (K: number) => { const d = (mean - K) / sd; return (mean - K) * cdf(d) + sd * pdf(d); };
  return strikes.map((K) => ({ strike: K, callMid: Math.max(call(K), 0.0001), putMid: Math.max(call(K) - (mean - K), 0.0001) }));
}

test("uneven strikes (whole dollars beside 0.625 steps, as SNDK lists them) read as one distribution", () => {
  const strikes = [80, 81.25, 82, 82.5, 83, 83.75, 85, 86.25, 87, 87.5, 88, 88.75, 89.38, 90, 90.63, 91.25, 91.88, 92.5, 93.13, 93.75, 94.38, 95, 95.63, 96.25, 96.88, 97.5, 98.13, 98.75, 100, 101.25, 102.5, 103.75];
  const ic = impliedForChain(91.78, normalChain(91.78, 4.5, strikes));
  assert.equal(ic.state, "ok", ic.reason ?? "");
  assert.equal(ic.diagnostics.strikes, strikes.length);
  const r = rangeOf(ic.buckets);
  near(r.q50, 91.78, 0.25); near(r.q25, 91.78 - 0.6745 * 4.5, 0.35); near(r.q75, 91.78 + 0.6745 * 4.5, 0.35);
  near(r.q10, 91.78 - 1.2816 * 4.5, 0.4); near(r.q90, 91.78 + 1.2816 * 4.5, 0.4);
  near(chanceAbove(ic.buckets, 95), 0.2371, 0.02);
  near(1 - (chanceAbove(ic.buckets, 87.5) as number), 0.1708, 0.02);
  near(ic.buckets.reduce((s0, b) => s0 + b.p, 0), 1, 0.002);
});

test("an evenly spaced chain gives the same answer as the butterfly reader", () => {
  const strikes = Array.from({ length: 21 }, (_, k) => 90 + k);
  const q = normalChain(100, 2, strikes);
  const a = rangeOf(impliedForChain(100, q).buckets), b = rangeOf(impliedClose(100, q, 1).buckets);
  for (const k of ["q10", "q25", "q50", "q75", "q90"] as const) near(a[k], b[k] as number, 0.05);
});

test("noisy mids are smoothed into non-decreasing chances; quotes too ragged are refused with the figure", () => {
  const strikes = Array.from({ length: 25 }, (_, k) => 88 + k);
  const clean = normalChain(100, 3, strikes);
  // A two-cent wobble on alternate strikes: the kind of noise a wide bid/ask leaves in a mid.
  const wobble = clean.map((q, k) => ({ ...q, callMid: (q.callMid as number) + (k % 2 ? 0.02 : -0.02), putMid: (q.putMid as number) + (k % 2 ? 0.02 : -0.02) }));
  const ic = impliedForChain(100, wobble);
  assert.equal(ic.state, "ok", ic.reason ?? "");
  assert.ok(ic.buckets.every((b) => b.p >= 0), "no negative chance");
  near(rangeOf(ic.buckets).q50, 100, 0.6);
  const ragged = clean.map((q, k) => ({ ...q, callMid: (q.callMid as number) + (k % 2 ? 0.6 : -0.3), putMid: (q.putMid as number) + (k % 2 ? 0.6 : -0.3) }));
  const bad = impliedForChain(100, ragged);
  assert.equal(bad.state, "unavailable");
  assert.match(bad.reason ?? "", /^the option quotes disagree with any single distribution: lining them up moved the chance of finishing below a strike by (up to \d+ points near the price \(at most 15 accepted\)|\d+ points on average \(at most 5 accepted\))$/);
  // Impossible prices (out-of-the-money options dearer the further out they are) clip neatly to 0 and 1: refused, not read as a tight range.
  const nonsense = strikes.map((K) => ({ strike: K, callMid: K >= 100 ? 1 + (K - 100) * 0.5 : 12 - (K - 88) * 0.9, putMid: K <= 100 ? 1 + (100 - K) * 0.5 : 12 - (112 - K) * 0.9 }));
  const nn = impliedForChain(100, nonsense);
  assert.equal(nn.state, "unavailable", JSON.stringify(nn.diagnostics));
  // A week so quiet that the whole range sits between two strikes: said, not placed.
  const coarse = impliedForChain(100, normalChain(100, 0.3, [70, 75, 80, 85, 90, 95, 100, 105, 110, 115, 120, 125, 130]));
  assert.equal(coarse.state, "unavailable");
  assert.match(coarse.reason ?? "", /^the strikes are too far apart for this expiry: the middle 80% of the pricing falls inside \d strike gaps?, and 3 are needed to place it$/);
});

test("too few strikes: unavailable with the count, and the straddle still reads", () => {
  const q = normalChain(93, 2, [91, 92, 93, 94, 95]);
  const r = impliedForChain(93, q);
  assert.equal(r.state, "unavailable");
  assert.match(r.reason ?? "", /^5 strikes with a two-sided quote on the side that is read; 7 needed$/);
  near(straddleOf(93, q), 2 * 2 * 0.39894, 0.01);
  assert.equal(straddleOf(93, normalChain(93, 2, [80, 81])), null, "no two-sided strike near the price");
  assert.equal(impliedForChain(93, []).state, "unavailable");
});

test("a range is saved only from a recent in-session chain; sessions left and the label", () => {
  const at = (d: string, m: number) => etWallToEpochMs(d, m);
  const now = at("2026-12-01", 10 * 60);
  assert.equal(liveRangeRead(now - 60_000, now), true);
  assert.equal(liveRangeRead(now - 6 * 60_000, now), false, "older than five minutes");
  assert.equal(liveRangeRead(at("2026-12-01", 9 * 60 + 29), at("2026-12-01", 9 * 60 + 31)), false, "a pre-open chain");
  assert.equal(liveRangeRead(at("2026-12-01", 16 * 60 + 5) - 60_000, at("2026-12-01", 16 * 60 + 5)), false, "after the close");
  assert.equal(liveRangeRead(null, now), false);
  assert.equal(liveRangeRead(at("2026-12-01", 9 * 60 + 40), at("2026-12-01", 9 * 60 + 41)), false, "the first fifteen minutes");
  assert.equal(liveRangeRead(at("2026-12-01", 9 * 60 + 45), at("2026-12-01", 9 * 60 + 46)), true);
  assert.equal(sessionsUntil("2026-12-01", "2026-12-04"), 3);
  assert.equal(sessionsUntil("2026-12-04", "2026-12-04"), 0);
  assert.equal(sessionsUntil("2026-12-05", "2026-12-11"), 4, "from a Saturday: Monday is the first session, Friday four after it");
  assert.equal(sessionsUntil("2026-12-05", "2026-12-04"), -1);
  assert.equal(expiryLabel("2026-12-04"), "Fri Dec 4");
});

test("grading: the expiry day's own bar, and only from bars read after that close settled", () => {
  const bar = (d: string, close: number) => ({ t: Math.floor(Date.parse(`${d}T05:00:00Z`) / 1000), close });
  const bars = [bar("2026-12-03", 94), bar("2026-12-04", 96.4)];
  const close = sessionCloseMs("2026-12-04") as number;
  assert.equal(settleToGrade("2026-12-04", bars, close + 21 * 60_000), 96.4);
  assert.equal(settleToGrade("2026-12-04", bars, close + 5 * 60_000), null, "read too soon after the bell");
  assert.equal(settleToGrade("2026-12-04", bars, close - 60_000), null, "read in session: a running price");
  assert.equal(settleToGrade("2026-12-04", [bar("2026-12-03", 94)], close + 86_400_000), null, "no bar for that day");
  assert.equal(settleToGrade("2026-12-04", bars, 0), null, "no data time");
  assert.equal(settleDue("2026-12-04", close + 19 * 60_000), false);
  assert.equal(settleDue("2026-12-04", close + 20 * 60_000), true);
  // An expiry dated on a holiday settles in the session before it.
  assert.equal(settleDay("2026-12-25"), "2026-12-24");
  assert.equal(settleToGrade("2026-12-25", [bar("2026-12-24", 101)], (sessionCloseMs("2026-12-24") as number) + 30 * 60_000), 101);
});

import { savedRangeLine, notSavedLine } from "../../shared/impliedRange";
test("the saved range and the reason nothing is saved are said plainly", () => {
  assert.equal(savedRangeLine({ spot: 93.1, q10: 88, q25: 91, q75: 96, q90: 98.5 }, "Dec 1, 10:02 AM ET"),
    "Saved for the record on Dec 1, 10:02 AM ET with the price at 93.10: middle 80% 88.00 to 98.50; middle half 91.00 to 96.00. This saved range, not a later one, is what gets graded at the close on expiry day.");
  assert.match(savedRangeLine({ spot: 93.1, q10: null, q25: 91, q75: 96, q90: 98.5 }, ""), /^Saved for the record with the price at 93\.10: middle 80% not placed \(an end ran past the strikes quoted\); middle half 91\.00 to 96\.00\./);
  assert.match(notSavedLine({ stale: false, lastSession: true }, true), /last session's closing quotes/);
  assert.match(notSavedLine({ stale: true, lastSession: false }, true), /older copy/);
  assert.match(notSavedLine({ stale: false, lastSession: false }, true), /under five minutes old/);
  assert.match(notSavedLine(null, false), /no readable range to save/);
  assert.match(notSavedLine({ stale: false, lastSession: false }, true, false), /neither range could be placed inside the strikes quoted/);
});

test("when the whole chain does not read, the strike series that leaves least past its ends is used, and the chain's own reason is kept", () => {
  // Two series side by side: whole dollars across a wide span with clean prices, and a 0.625 grid near the money with ragged prices.
  const wide = normalChain(92, 4, Array.from({ length: 31 }, (_, k) => 77 + k));
  const fine = normalChain(92, 4, [88.125, 88.75, 89.375, 90.625, 91.25, 91.875, 92.5, 93.125, 93.75, 94.375, 95.625]).map((q, k) => ({ ...q, callMid: (q.callMid as number) + (k % 2 ? 0.9 : -0.4), putMid: (q.putMid as number) + (k % 2 ? 0.9 : -0.4) }));
  const ic = impliedForChain(92, [...wide, ...fine]) as ReturnType<typeof impliedForChain>;
  assert.equal(ic.state, "ok", ic.reason ?? "");
  assert.match(ic.series ?? "", /^read from one strike series only \(31 of \d+ quoted strikes\)\. The whole chain was not readable: the option quotes disagree/);
  const r = rangeOf(ic.buckets);
  assert.ok(r.q10 != null && r.q90 != null, "the wide series places the middle 80%");
});

test("when the strikes stop short of the middle 80%, the at-the-money move is given as the simpler figure", () => {
  const wide: RangeBucket[] = [{ lo: null, hi: 90, p: 0.15 }, { lo: 90, hi: 95, p: 0.35 }, { lo: 95, hi: 100, p: 0.35 }, { lo: 100, hi: null, p: 0.15 }];
  const r = rangeRead({ symbol: "XYZ", spot: 95, expiryLabel: "Fri Dec 4", sessionsLeft: 2, state: "ok", reason: null, buckets: wide, straddle: 9.07 });
  assert.equal(r.lines[r.lines.length - 1], "The strikes quoted stop short of the full range, so as a simpler figure: options are priced for a move of about 9.07 either way, roughly 85.93 to 104.07.");
  const placed = rangeRead({ symbol: "XYZ", spot: 95, expiryLabel: "Fri Dec 4", sessionsLeft: 2, state: "ok", reason: null, buckets: B, straddle: 9.07 });
  assert.ok(!placed.lines.some((l) => /simpler figure/.test(l)));
});

import { roughLine, ROUGH_FROM } from "../../shared/impliedRange";
test("a read accepted from rough quotes says so with the figure; a clean one says nothing", () => {
  assert.equal(roughLine(0.11), "These option quotes are rough: lining them up moved a chance by as much as 11 points, so read each chance here as give or take about that much.");
  assert.equal(roughLine(ROUGH_FROM - 0.001), null);
  assert.equal(roughLine(null), null);
  const strikes = Array.from({ length: 25 }, (_, k) => 88 + k);
  const clean = impliedForChain(100, normalChain(100, 3, strikes));
  assert.ok((clean.rough ?? 0) < ROUGH_FROM, String(clean.rough));
  // A wobble of 6 cents on alternate dollar strikes: accepted, and marked rough.
  const wob = impliedForChain(100, normalChain(100, 3, strikes).map((q, k) => ({ ...q, callMid: (q.callMid as number) + (k % 2 ? 0.06 : -0.06), putMid: (q.putMid as number) + (k % 2 ? 0.06 : -0.06) })));
  assert.equal(wob.state, "ok", wob.reason ?? "");
  assert.ok((wob.rough ?? 0) >= ROUGH_FROM && (wob.rough ?? 0) <= 0.15, String(wob.rough));
});

// ── One plain line and how it is used (owner review, Dec 20, 2026, R-C14) ──────────────────────────────────────
test("the priced range in one plain line and one use line: same numbers, no 'middle of the middle', short in every state", async () => {
  const { rangePlain } = await import("../../shared/impliedRange");
  const { wordCount } = await import("../../shared/aiContext");
  const { hasBannedWord } = await import("../../shared/activeFlow");
  const full = rangePlain({ spot: 124, range: { q10: 115, q25: 120, q50: 124, q75: 128, q90: 133 } })!;
  assert.equal(full.line, "Between 115.00 and 133.00 8 times in 10, and 120.00 to 128.00 half the time.");
  assert.equal(full.use, "Use: options gave a close outside 115.00 to 133.00 about 2 chances in 10; inside 120.00 to 128.00 is ordinary.");
  const noHalf = rangePlain({ spot: 124, range: { q10: 115, q25: null, q50: 124, q75: null, q90: 133 } })!;
  assert.equal(noHalf.line, "Between 115.00 and 133.00 8 times in 10.");
  assert.equal(rangePlain({ spot: 124, range: { q10: null, q25: 120, q50: 124, q75: 128, q90: 133 } }), null, "an unplaced range gives no plain line");
  for (const r of [full, noHalf]) {
    assert.ok(wordCount(r.line) + wordCount(r.use) <= 30, `${wordCount(r.line) + wordCount(r.use)} words`);
    for (const t of [r.line, r.use]) { assert.ok(!/middle/.test(t), t); assert.ok(!hasBannedWord(t), t); }
  }
});
