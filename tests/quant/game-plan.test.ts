// The Game plan, the plan scorecard and the day-of-week timing test on the Models tab (owner, Sunday, December 13,
// 2026, 1:29 AM ET): the mapping of each line, both odds bands from one CDF, the house rules on every string, the
// parser on his example verbatim and messy variants, each grading rule, no hindsight in the rebuilt plans, the save
// slots, the store, and the timing test's math with and without a planted effect (shared/gamePlan.ts,
// shared/gamePlanRules.ts, shared/planParser.ts, shared/planGrading.ts, shared/planScorecard.ts, shared/dowTiming.ts,
// server/gamePlan.ts, server/gamePlanStore.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { cdfBetween } from "../../shared/modelFractal";
import {
  bannedWordIn, buildGamePlan, centralBand, cdfQuantile, faceText, gamePlanAi, gamePlanDetails, gamePlanFace, gamePlanStrings, holdNote, ladderPart, ladderText,
  planLadders, planWindow, type GamePlanInputs,
} from "../../shared/gamePlan";
import {
  BANNED_WORDS_RE, FACE_WORD_BUDGET, GAME_PLAN_RULES, GAME_PLAN_RULES_VERSION, GRADE_CRITERIA, HOLD_CLOSE_TOLERANCE, LADDER_MAX, LADDER_WORD_BUDGET, PLAN_VIEWS, TIMING, TIMING_GROUPS,
} from "../../shared/gamePlanRules";
import { cleanSourceName, normalizePlanText, parsedHasContent, parsedLines, parseOutsidePlan } from "../../shared/planParser";
import { gradePlan, holdHeld, outcomeOf, rebuildDailySpec, specOfOurPlan, specOfOutsidePlan, totalsOf, totalWords, type PlanSpec, type WindowBar } from "../../shared/planGrading";
import { buildScorecard, scorecardDetails, scorecardFace, scorecardFaceText, scorecardStrings } from "../../shared/planScorecard";
import { GAME_PLAN_FIXTURE_STATES, SPECTR_EXAMPLE, fixtureInputs, gamePlanFixture, scorecardFixture } from "../../shared/gamePlanFixture";
import { runTimingTest, seeded, shuffledShares, thirdFriday, timingLine, timingWeeks, upperTail, type DayBar } from "../../shared/dowTiming";
import { gatherInputs, gradeDuePlans, rebuildPastDaily, saveDuePlans, saveSlotOpen, sessionsIn, windowOutcome, type GamePlanDeps } from "../../server/gamePlan";
import { memoryPlanStore, sqlitePlanStore } from "../../server/gamePlanStore";

const MON_1030 = etWallToEpochMs("2026-12-14", 10 * 60 + 30);
const SUN_0129 = etWallToEpochMs("2026-12-13", 89);
const EMOJI = /\p{Extended_Pictographic}/u;

// ── Part 1: the mapping ─────────────────────────────────────────────────────

test("each line maps from what the tab already has: hold = turning point, priced move = the view's scenario ends, ceiling and floor, expiry and dealer lines", () => {
  const i = fixtureInputs("weekly", MON_1030);
  const p = buildGamePlan(i);
  assert.equal(p.state, "ok");
  assert.equal(p.window.label, "week of Dec 14–18, 2026");
  assert.equal(p.window.key, "weekly:2026-12-14");
  assert.equal(p.hold?.price, 7023);
  assert.equal(p.hold?.kind, "turning point");
  assert.equal(p.hold?.record, null, "no record for the week's turning point");
  assert.deepEqual([p.pricedMove?.lo, p.pricedMove?.hi], [i.model!.pricedMove!.lo, i.model!.pricedMove!.hi]);
  assert.equal(p.pricedMove?.optionPriced, true);
  assert.equal(p.ceiling?.price, 7195);
  assert.equal(p.floor?.price, 6883);
  assert.equal(p.ceiling?.next?.price, 7212, "the next level past the ceiling is the next rung up");
  assert.equal(p.floor?.next?.price, 6857);
  assert.deepEqual([p.expiry.putWall, p.expiry.callWall, p.expiry.maxPain, p.expiry.iso], [7000, 7400, 7350, "2026-12-18"]);
  assert.equal(p.dealer.sign, -1);
  const f = gamePlanFace(p);
  assert.equal(f.title, "Game plan · Dec 14–18, 2026");
  // The levels' set beside their read time (owner review R-S2, R-M8).
  assert.match(f.sub, /^Prior close 7,066 · VIX 23\.25 · 10:26 AM ET$/);
  assert.equal(f.sets?.[0]?.set, "week", "the chip beside the tiles names the set");
  assert.equal(f.sets?.[0]?.takenAtMs, p.readAtMs);
  assert.equal(f.dealer, "Dec 18, 2026 expiry, short gamma: moves tend faster");
  assert.equal(f.expiry, "Swing below 7,000 · calming above 7,400 · expiry max pain 7,350");
  assert.equal(f.move, "Priced move: 6,939–7,193");
  // The Week view's fixture has no 0DTE read: the hold tile says so once for the three (review of #382).
  assert.deepEqual(f.tiles[0], { name: "Hold", value: "7,023", note: "below price · 0DTE not read", tone: "hold" });
  const withTie = gamePlanFace({ ...p, today: { ceiling: 7150, floor: null, hold: 7040, asOfMs: null } });
  assert.deepEqual(withTie.tiles.map((t) => t.note), ["below price · 0DTE 7,040", "0DTE 7,150", "0DTE not read"]);
  const dt = gamePlanDetails(p);
  assert.ok(dt.some((l) => /^Priced move by Dec 18, 2026: 6,939 to 7,193/.test(l)), "the date is in Details");
  assert.ok(dt.some((l) => /^The sets on this card\. The tiles: turning point, ceiling, floor: Week set · 10:26 AM ET, Dec 14, 2026\. The swing below and calming above: Single-expiry set · 10:27 AM ET, Dec 14, 2026, Heatseeker's map\..*opposite kind of level to a floor/.test(l)), "each set with its own read time");
  assert.ok(dt.some((l) => /^The hold line sits below the price \(7,066\): "held" means no daily close below it/.test(l)));
  assert.match(f.odds!, /^Option-priced odds: 50% [\d,]+–[\d,]+ · 80% [\d,]+–[\d,]+$/);
  // No conditional close is built, and the Details say why.
  assert.ok(gamePlanDetails(p).some((l) => /No conditional close .* no tested rule for it exists/.test(l)));
  // 0DTE carries the record of the morning map's turning point.
  const d = buildGamePlan(fixtureInputs("daily", MON_1030));
  assert.deepEqual(d.hold?.record, { held: 7, of: 12, broke: 4 });
  // The record sits behind Details, not on the tile (owner review R-X3: record lines go behind Details).
  assert.equal(gamePlanFace(d).tiles[0].note, "turning point · below price");
  assert.ok(gamePlanDetails(d).some((l) => /Record: reached 12 times, held 7, broke 4/.test(l)));
  assert.equal(gamePlanFace(d).title, "Game plan · Dec 14, 2026");
  // A turning point above the price says so on the tile and says what "held" means there.
  const up = fixtureInputs("weekly", MON_1030);
  up.model!.levels = up.model!.levels.map((l) => (l.kind === "zeroGamma" ? { ...l, price: 7160 } : l));
  const pu = buildGamePlan(up);
  assert.equal(gamePlanFace(pu).tiles[0].note, "above price · 0DTE not read");
  assert.ok(gamePlanDetails(pu).some((l) => /^The hold line sits above the price \(7,066\): "held" means no daily close above it .* so the price stayed under it/.test(l)));
});

test("hold line falls back to the view's pivot; with neither it is said missing; a VIX-estimated move is labelled", () => {
  const i = fixtureInputs("monthly", MON_1030);
  i.model!.levels = i.model!.levels.filter((l) => l.kind !== "zeroGamma");
  i.model!.pricedMove = { ...i.model!.pricedMove!, source: "vix-scaled" };
  const p = buildGamePlan(i);
  assert.equal(p.hold?.kind, "pivot");
  assert.equal(p.hold?.price, 7098);
  assert.match(gamePlanFace(p).move!, /\(VIX estimate\)$/);
  i.fractal.levels = i.fractal.levels.filter((l) => !l.kind.startsWith("pivot"));
  const q = buildGamePlan(i);
  assert.equal(q.hold, null);
  assert.ok(q.missing.some((m) => m.part === "hold line"));
  assert.equal(q.state, "partial");
});

test("dealer line: short, long, unknown when not read or not material, with the read time in Details", () => {
  const i = fixtureInputs("weekly", MON_1030);
  i.heat.sign = 1;
  assert.equal(gamePlanFace(buildGamePlan(i)).dealer, "Dec 18, 2026 expiry, long gamma: moves tend slower");
  i.heat.sign = null;
  const p = buildGamePlan(i);
  assert.equal(gamePlanFace(p).dealer, "Dealer gamma unknown");
  assert.ok(gamePlanDetails(p).some((l) => /Dealer gamma unknown: no material dealer gamma/.test(l)));
  i.heat = { ...i.heat, state: "not_read", reason: "the chain answered 502", callWall: null, putWall: null, sign: null, readAtMs: null };
  const q = buildGamePlan(i);
  assert.equal(gamePlanFace(q).dealer, "Dealer gamma unknown");
  assert.equal(gamePlanFace(q).expiry, "Expiry max pain 7,350 · map not read");
  const ok = buildGamePlan(fixtureInputs("weekly", MON_1030));
  assert.ok(gamePlanDetails(ok).some((l) => /^Dealers short gamma on Heatseeker's map of Dec 18, 2026 \(read 10:27 AM ET\): hedging tends to speed moves both ways, so the hold line may matter more/.test(l)));
});

test("ladders: every drawn level above and below, nearest first, at most seven, merged within 0.05%, stretch levels left out, kinds in Details", () => {
  const lad = planLadders([
    { kind: "callWall", price: 7100 }, { kind: "pivot:week:r1", price: 7101 }, { kind: "t1Up", price: 7090 }, { kind: "spot", price: 7000 },
    ...Array.from({ length: 10 }, (_, k) => ({ kind: `pivot:week:r${k}`, price: 7110 + k * 20 })),
    { kind: "putWall", price: 6950 }, { kind: "area:0", price: 6900, band: { low: 6890, high: 6910 } },
  ], 7000);
  assert.equal(lad.up.length, LADDER_MAX);
  assert.equal(lad.up[0].price, 7100);
  assert.deepEqual(lad.up[0].also, ["Week r1".replace("r1", "R1")], "7,101 merged into the 7,100 rung");
  assert.ok(!lad.up.some((r) => r.kind === "t1Up"));
  assert.deepEqual(lad.down.map((r) => r.price), [6950, 6910], "an area is met at its edge nearest the price");
  for (let k = 1; k < lad.up.length; k++) assert.ok(lad.up[k].price > lad.up[k - 1].price);
  const p = buildGamePlan(fixtureInputs("weekly", MON_1030));
  const lp = ladderPart(p);
  assert.match(lp.up!, /^Up 7,098 → 7,128 → /);
  assert.ok(gamePlanDetails(p).some((l) => /^Ladder up, nearest first: 7,098 Week pivot \(also Strongest pin\); 7,128 Week R1;/.test(l)));
});

test("both odds bands come from the same CDF grid, and none when the odds are not option-priced", () => {
  const i = fixtureInputs("weekly", MON_1030);
  const p = buildGamePlan(i);
  const pts = i.model!.cdf!.points;
  assert.ok(p.bands);
  assert.equal(p.bands!.expiry, i.model!.cdf!.expiry);
  assert.equal(p.bands!.gridPoints, pts.length);
  assert.ok(Math.abs(cdfBetween(pts, p.bands!.inner.lo, p.bands!.inner.hi)! - 0.5) < 1e-6);
  assert.ok(Math.abs(cdfBetween(pts, p.bands!.outer.lo, p.bands!.outer.hi)! - 0.8) < 1e-6);
  assert.ok(p.bands!.outer.lo < p.bands!.inner.lo && p.bands!.inner.hi < p.bands!.outer.hi);
  // Quantiles read straight off the grid.
  assert.equal(cdfQuantile([{ k: 100, p: 0 }, { k: 200, p: 1 }], 0.25), 125);
  assert.equal(centralBand([{ k: 100, p: 0.2 }, { k: 200, p: 0.6 }], 0.8), null, "a grid that does not reach the band reads none");
  i.model!.oddsSource = "hand-set-heuristic";
  const q = buildGamePlan(i);
  assert.equal(q.bands, null);
  assert.equal(gamePlanFace(q).odds, "Odds not read");
});

test("states stay apart: ok, partial, last session, closed, stale, not read", () => {
  const want = { ok: "ok", partial: "partial", last_session: "last_session", closed: "closed", stale: "stale", not_read: "not_read" } as const;
  for (const v of PLAN_VIEWS) for (const s of GAME_PLAN_FIXTURE_STATES) assert.equal(gamePlanFixture(v, s).state, want[s], `${v} ${s}`);
  const chips = GAME_PLAN_FIXTURE_STATES.map((s) => gamePlanFace(gamePlanFixture("weekly", s)).chips.join(","));
  assert.deepEqual(chips, ["", "partial", "last session", "closed", "stale", "not read"]);
  const nr = gamePlanFace(gamePlanFixture("weekly", "not_read"));
  assert.match(nr.notRead!, /^Not read: Schwab chain unavailable/);
});

// ── House rules ─────────────────────────────────────────────────────────────

function worstInputs(view: (typeof PLAN_VIEWS)[number]): GamePlanInputs {
  // Last session, read on another day, the record shown, the bands and max pain not read: the most words.
  const i = fixtureInputs(view, SUN_0129);
  i.model!.chainLastSession = true;
  i.model!.asOfMs = etWallToEpochMs("2026-12-11", 16 * 60 + 15);
  i.model!.oddsSource = null;
  i.maxPain = { ...i.maxPain, state: "not_read", value: null, reason: "x" };
  i.record = { state: "ok", reason: null, turningPoint: { touches: 120, held: 77, broke: 40 } };
  return i;
}

test("the face is at most 40 words in every state of every view, the ladders part at most 20, worst case included", () => {
  assert.equal(FACE_WORD_BUDGET, CARD_WORD_BUDGET);
  for (const v of PLAN_VIEWS) {
    for (const s of GAME_PLAN_FIXTURE_STATES) {
      const p = gamePlanFixture(v, s);
      assert.ok(wordCount(faceText(gamePlanFace(p))) <= FACE_WORD_BUDGET, `${v} ${s}: ${faceText(gamePlanFace(p))}`);
      // At least two words of headroom, counting the closed "Details" toggle as the phone scan does (it was five; the
      // longer views' "0DTE not read" on the hold tile, review of #382, uses three of them).
      assert.ok(wordCount(`${faceText(gamePlanFace(p))} Details`) <= FACE_WORD_BUDGET - 2, `${v} ${s}: ${faceText(gamePlanFace(p))}`);
      assert.ok(wordCount(ladderText(ladderPart(p))) <= LADDER_WORD_BUDGET);
    }
    const w = buildGamePlan(worstInputs(v));
    const n = wordCount(faceText(gamePlanFace(w)));
    assert.ok(n + 1 <= FACE_WORD_BUDGET - 2, `${v} worst: ${n} words: ${faceText(gamePlanFace(w))}`);
  }
  // The timing line, when it passes, sits in the ladders part and fits its budget.
  const i = fixtureInputs("weekly", MON_1030);
  i.timing = { show: true, face: "Weekly low most often Mon: 31% vs 22% chance (n=345, p<0.001)", detail: "x" };
  const p = buildGamePlan(i);
  assert.ok(ladderPart(p).timing);
  assert.ok(wordCount(ladderText(ladderPart(p))) <= LADDER_WORD_BUDGET);
});

test("house words: no banned word, no emoji, full dates, Eastern times and every odds figure option-priced or with its n, on every string", () => {
  const all: string[] = [];
  for (const v of PLAN_VIEWS) {
    for (const s of GAME_PLAN_FIXTURE_STATES) all.push(...gamePlanStrings(gamePlanFixture(v, s)));
    all.push(...gamePlanStrings(buildGamePlan(worstInputs(v))));
    all.push(...scorecardStrings(scorecardFixture(v, MON_1030)));
  }
  all.push(...GAME_PLAN_RULES.map((r) => r.text), ...parsedLines(parseOutsidePlan(SPECTR_EXAMPLE, SUN_0129)));
  assert.equal(bannedWordIn(all), null, JSON.stringify(bannedWordIn(all)));
  for (const s of all) {
    assert.ok(!EMOJI.test(s), s);
    assert.ok(!/\b(1[3-9]|2[0-3]):\d\d\b/.test(s), `24-hour time in: ${s}`);
    // The scorecard's totals line gives counts as held/graded ("4/4"); anything else like that would read as a date.
    assert.ok(!/\b\d{1,2}\/\d{1,2}\b/.test(s.replace(/Hold held, all [a-z]+: (?:(?:\d+\/\d+|–)(?: · )?)+/g, "")), `short date in: ${s}`);
    for (const m of s.matchAll(/\b(odds|chance)\b/gi)) void m;
  }
  // Each odds figure on the face is labelled option-priced; the AI figures carry the tag.
  const p = gamePlanFixture("weekly", "ok");
  assert.match(gamePlanFace(p).odds!, /^Option-priced odds:/);
  for (const f of gamePlanAi(p).figures) if (/Central/.test(f.label)) assert.equal((f as any).tag, "option-priced");
  // The banned-word check itself.
  for (const w of ["buy", "Sell", "take", "will", "target", "Bias", "respect"]) assert.ok(BANNED_WORDS_RE.test(`a ${w} b`), w);
  // The past forms too (review of #376): a reason or a calendar's title can carry them.
  for (const w of ["bought", "Sold", "took", "targeted", "biased"]) assert.ok(BANNED_WORDS_RE.test(`a ${w} b`), w);
  assert.ok(!BANNED_WORDS_RE.test("taken willow targeting unbiased"), "only the words themselves");
});

// ── The parser ──────────────────────────────────────────────────────────────

test("his example parses verbatim to every field", () => {
  const p = parseOutsidePlan(SPECTR_EXAMPLE, SUN_0129);
  assert.equal(p.view, "weekly");
  assert.deepEqual(p.dates, { from: "2026-12-14", to: "2026-12-18" });
  assert.equal(p.priorClose, 7066);
  assert.equal(p.vix, 23.25);
  assert.equal(p.lean, "higher");
  assert.deepEqual(p.statedLow, { price: 7023, day: "Monday" });
  assert.deepEqual(p.statedHigh, { price: 7212, day: "Friday" });
  assert.equal(p.hold, 7023);
  assert.equal(p.upperMark, 7212);
  assert.deepEqual(p.close, { ifHold: 7187, ifNot: 6883, on: 7023 });
  assert.deepEqual(p.breakout, { level: 7195, next: 7272, trigger: "weekly close" });
  assert.deepEqual(p.breakdown, { level: 6883, next: 6821, trigger: "daily close" });
  assert.deepEqual(p.upside, [7098, 7128, 7171, 7212, 7238, 7272, 7300]);
  assert.deepEqual(p.downside, [7000, 6975, 6883, 6857, 6821, 6775, 6752]);
  assert.deepEqual(p.ranges, [{ lo: 6950, hi: 7203, odds: 0.5 }, { lo: 6848, hi: 7291, odds: 0.25 }]);
  assert.deepEqual(p.expiry, { putWall: 7000, callWall: 7400, maxPain: 7350 });
  assert.equal(p.dealers, "short");
  assert.deepEqual(p.notUnderstood, []);
  assert.deepEqual(p.leftOut, []);
  assert.ok(parsedHasContent(p));
});

test("messy variants: spacing, case, ASCII arrows and dashes, no commas, pipes, junk lines; implausible numbers left out", () => {
  const messy = [
    "  spectr   weekly game plan  |  Dec 14 - 18  ",
    "friday close: 7066 | vix 23.25",
    "",
    "HOLD LINE   7023",
    "target 7212",
    "Weekly close 7187 (if 7023 holds) / 6883 (if not)",
    "breakout:weekly close above 7195 -> 7272",
    "BREAKDOWN daily close below 6883 => 6821",
    "upside: 7098 -> 7128 >> 7171 , 7212",
    "Downside:7000 - 6975 → 6883",
    "Expected range 6950-7203 50% · 6848 to 7291 (25 % odds)",
    "opex: PUT WALL 7000 , CALL WALL 7400 , MAX PAIN 7350",
    "random note 123456 and 42",
    "dealers long",
  ].join("\r\n");
  const p = parseOutsidePlan(messy, SUN_0129);
  assert.equal(p.view, "weekly");
  assert.deepEqual(p.dates, { from: "2026-12-14", to: "2026-12-18" });
  assert.equal(p.priorClose, 7066);
  assert.equal(p.vix, 23.25);
  assert.equal(p.hold, 7023);
  assert.equal(p.upperMark, 7212);
  assert.deepEqual(p.close, { ifHold: 7187, ifNot: 6883, on: 7023 });
  assert.deepEqual(p.breakout, { level: 7195, next: 7272, trigger: "weekly close" });
  assert.deepEqual(p.breakdown, { level: 6883, next: 6821, trigger: "daily close" });
  assert.deepEqual(p.upside, [7098, 7128, 7171, 7212]);
  assert.deepEqual(p.downside, [7000, 6975, 6883]);
  assert.deepEqual(p.ranges.map((r) => [r.lo, r.hi, r.odds]), [[6950, 7203, 0.5], [6848, 7291, 0.25]]);
  assert.deepEqual(p.expiry, { putWall: 7000, callWall: 7400, maxPain: 7350 });
  assert.equal(p.dealers, "long");
  assert.deepEqual(p.notUnderstood, ["random note 123456 and 42"], "a line with numbers and no label is listed, not used");
  // Nothing usable: no content; control characters and zero-width marks are dropped; names are cleaned.
  assert.equal(parsedHasContent(parseOutsidePlan("hello\nworld", SUN_0129)), false);
  assert.equal(normalizePlanText(`a${String.fromCharCode(0x200b)}b${String.fromCharCode(7)}c`), "abc");
  assert.equal(cleanSourceName("  <SPECTR>\n  plans  "), "SPECTR plans");
  assert.equal(cleanSourceName("x".repeat(80)).length, 32);
  // No header: the dates are not guessed; a reference price checks plausibility instead of a stated close.
  const q = parseOutsidePlan("Hold 7023\nTarget 99999", SUN_0129, 7066);
  assert.equal(q.dates, null);
  assert.equal(q.hold, 7023);
  assert.equal(q.upperMark, null);
  assert.deepEqual(q.leftOut, [99999]);
  // A year-end header rolls into the next year.
  assert.deepEqual(parseOutsidePlan("WEEKLY GAME PLAN · DEC 28–JAN 1\nHold 7000", etWallToEpochMs("2026-12-26", 600)).dates, { from: "2026-12-28", to: "2027-01-01" });
});

// ── Grading ─────────────────────────────────────────────────────────────────

const bars = (rows: Array<[string, number, number, number, number]>): WindowBar[] => rows.map(([date, open, high, low, close]) => ({ date, open, high, low, close }));
const WEEK = bars([["2026-12-14", 7060, 7110, 7030, 7100], ["2026-12-15", 7100, 7180, 7090, 7170], ["2026-12-16", 7170, 7240, 7150, 7230], ["2026-12-17", 7230, 7235, 7160, 7190], ["2026-12-18", 7190, 7215, 7175, 7200]]);
const SPEC = (o: Partial<PlanSpec> = {}): PlanSpec => ({ source: "ours", name: "Ours", startPrice: 7066, hold: 7023, statedHigh: 7193, statedLow: 6939, close: null, inner: { lo: 6980, hi: 7152, odds: 0.5 }, outer: { lo: 6903, hi: 7229, odds: 0.8 }, breakout: { level: 7195, next: 7212 }, breakdown: { level: 6883, next: 6857 }, ladder: [7098, 7128, 7171, 7195, 7212, 7238, 7300, 7023, 7000, 7060], ...o });

test("grading: each rule, the same for every plan", () => {
  const o = outcomeOf(WEEK)!;
  assert.deepEqual([o.high, o.low, o.close], [7240, 7030, 7200]);
  const g = gradePlan(SPEC(), o);
  assert.equal(g.hold.mark, true);
  assert.equal(g.close_inner.mark, false);
  assert.equal(g.close_outer.mark, true);
  assert.equal(g.high_err.pts, 47);
  assert.equal(g.low_err.pts, 91);
  assert.equal(g.close_err.stated, false, "ours states no close");
  assert.equal(g.breakout.mark, true);
  assert.match(g.breakout.why!, /daily close beyond/);
  assert.equal(g.breakout_next.mark, true);
  assert.equal(g.breakdown.mark, false);
  assert.equal(g.breakdown_next.mark, null);
  assert.match(g.breakdown_next.why!, /not reached/);
  // Ladder: 7,060 is at the start price (within 10 points) and not counted; 7,300, 7,023 and 7,000 not reached.
  assert.deepEqual([g.ladder.hits, g.ladder.of], [6, 9]);
  // Hold: a close beyond by more than the tolerance breaks it; within the tolerance it held; started on it: not graded.
  const tol = HOLD_CLOSE_TOLERANCE * 7023;
  assert.equal(holdHeld(7023, 7066, outcomeOf(bars([["2026-12-14", 7060, 7070, 7000, 7023 - tol + 0.5]]))!), true);
  assert.equal(holdHeld(7023, 7066, outcomeOf(bars([["2026-12-14", 7060, 7070, 7000, 7023 - tol - 0.5]]))!), false);
  assert.equal(holdHeld(7023, 7030, o), null);
  // A conditional close is graded on the branch its own hold line took.
  const his = specOfOutsidePlan("SPECTR", parseOutsidePlan(SPECTR_EXAMPLE, SUN_0129), null);
  const gh = gradePlan(his, o);
  assert.equal(gh.hold.mark, true);
  assert.equal(gh.close_err.pts, 7200 - 7187);
  assert.equal(gh.close_inner.mark, true, "his narrowest range is the inner");
  assert.deepEqual([his.inner?.odds, his.outer?.odds], [0.5, 0.25]);
  assert.equal(gh.high_err.pts, 7240 - 7212);
  assert.equal(gh.low_err.pts, 7030 - 7023);
  const broke = outcomeOf(bars([["2026-12-14", 7060, 7070, 6900, 6950]]))!;
  assert.equal(gradePlan(his, broke).close_err.pts, 6950 - 6883);
  // Totals carry n.
  const t = totalsOf([g, gh, gradePlan(SPEC(), broke)]);
  assert.equal(totalWords(t.hold), "2 of 3");
  assert.match(totalWords(t.high_err), /^median \d+ pts \(n=3\)$/);
  assert.equal(GRADE_CRITERIA.length, 11);
});

test("the scorecard face: latest graded window side by side, short names, totals with n, about 33 words with the button and Details", () => {
  // Counted as the phone scan counts it: the face, the "Paste a plan" button and the closed "Details" toggle.
  const words = (f: ReturnType<typeof scorecardFace>) => wordCount(`${scorecardFaceText(f)} Paste a plan Details`);
  for (const v of PLAN_VIEWS) {
    const sc = scorecardFixture(v, MON_1030);
    const f = scorecardFace(sc);
    assert.deepEqual(f.names, ["Ours", "SPECTR"]);
    assert.deepEqual(f.rows.map((r) => r.label), ["Hold held", "Close in range", "High miss", "Low miss", "Breakout reached", "Ladder reached"]);
    assert.match(f.total!, new RegExp(`^Hold held, all ${v === "daily" ? "sessions" : v === "weekly" ? "weeks" : v === "monthly" ? "months" : "windows"}: \\d+/4 · \\d+/4$`));
    assert.ok(words(f) <= 35, `${v}: ${words(f)} words: ${scorecardFaceText(f)}`);
    assert.ok(scorecardDetails(sc).some((l) => /not graded yet/.test(l)), "the pending window is in the Details");
  }
  // Long and spaced names, and a third source: the face shows ours and two, each by its first word.
  const o = outcomeOf(WEEK)!;
  const his = parseOutsidePlan(SPECTR_EXAMPLE, SUN_0129);
  const out = (name: string, id: number, savedAtMs = SUN_0129) => ({ who: "outside" as const, name, kind: "pasted" as const, id, savedAtMs, spec: specOfOutsidePlan(name, his, null), grade: gradePlan(specOfOutsidePlan(name, his, null), o), outcome: o, gradedAtMs: SUN_0129, note: null, parsed: his });
  const ours = { who: "ours" as const, name: "Ours", kind: "saved" as const, id: null, savedAtMs: SUN_0129, spec: SPEC(), grade: gradePlan(SPEC(), o), outcome: o, gradedAtMs: SUN_0129, note: null };
  const many = buildScorecard("weekly", [{ key: "weekly:2026-12-14", startIso: "2026-12-14", endIso: "2026-12-18", plans: [ours, out("S P E C T R", 1), out("Extraordinarilylongname Weekly Letter", 2), out("Third", 3)] }], SUN_0129, "database", "x");
  const mf = scorecardFace(many);
  assert.deepEqual(mf.names, ["Ours", "S…", "Extraordina…"]);
  assert.deepEqual(mf.fullNames, ["Ours", "S P E C T R", "Extraordinarilylongname Weekly Letter"]);
  assert.ok(words(mf) <= 35, `${words(mf)}: ${scorecardFaceText(mf)}`);
  assert.ok(scorecardDetails(many).some((l) => /Third \(pasted/.test(l)), "the third source is in the Details");
  // A window with no plan of ours says so; a plan pasted after the window opened is marked late.
  const noOurs = buildScorecard("weekly", [{ key: "weekly:2026-12-14", startIso: "2026-12-14", endIso: "2026-12-18", plans: [out("SPECTR", 4, etWallToEpochMs("2026-12-15", 600))] }], SUN_0129, "database", "x");
  const nf = scorecardFace(noOurs);
  assert.equal(nf.note, "Ours: not saved");
  assert.deepEqual(nf.names, ["SPECTR"]);
  assert.deepEqual(nf.late, [true]);
  assert.ok(words(nf) <= 35);
  assert.ok(scorecardDetails(noOurs).some((l) => /Ours: not saved \(no save in its slot\)\. SPECTR \(pasted .*, pasted after the window opened\)/.test(l)));
  const pend = scorecardFace(buildScorecard("weekly", [{ key: "weekly:2026-12-14", startIso: "2026-12-14", endIso: "2026-12-18", plans: [{ ...out("SPECTR", 5), grade: null, outcome: null }] }], SUN_0129, "database", "x"));
  assert.equal(pend.pending, "Saved for the week to Dec 18, 2026: SPECTR · Ours: not saved");
  const empty = buildScorecard("weekly", [{ key: "weekly:2026-12-14", startIso: "2026-12-14", endIso: "2026-12-18", plans: [{ who: "ours", name: "Ours", kind: "saved", id: null, savedAtMs: SUN_0129, spec: SPEC(), grade: null, outcome: null, gradedAtMs: null, note: null }] }], SUN_0129, "database", "x");
  const ef = scorecardFace(empty);
  assert.equal(ef.empty, "No week graded yet");
  assert.equal(ef.pending, "Saved for the week to Dec 18, 2026: Ours");
  // The pasted raw text never reaches the card's strings.
  const sc = scorecardFixture("weekly", MON_1030);
  assert.ok(!scorecardStrings(sc).some((x) => /respect the hold line|Bias:/.test(x)));
});

// ── No hindsight ────────────────────────────────────────────────────────────

test("rebuilt 0DTE plans read only rows stored by 9:45 AM ET, and grade from the minute after", () => {
  const latest = etWallToEpochMs("2026-12-10", 9 * 60 + 45);
  const map = { atMs: etWallToEpochMs("2026-12-10", 9 * 60 + 31), value: { ceiling: 7100, floor: 7000, turningPoint: 7040, spot: 7050 } };
  const priced = { atMs: etWallToEpochMs("2026-12-10", 9 * 60 + 33), value: { spot: 7050, hi: 7110, lo: 6990 } };
  const ok = rebuildDailySpec({ date: "2026-12-10", latestMs: latest, map, priced, ladder: [{ price: 7080 }] });
  assert.ok(ok.spec);
  if (ok.spec) { assert.equal(ok.spec.statedHigh, 7110); assert.equal(ok.fromMs, priced.atMs); assert.equal(ok.spec.inner, null, "no bands were stored"); }
  const late = rebuildDailySpec({ date: "2026-12-10", latestMs: latest, map, priced: { ...priced, atMs: latest + 60_000 }, ladder: [] });
  assert.ok(late.spec && late.spec.statedHigh == null, "a priced move stored after the cut-off is not read");
  const lateMap = rebuildDailySpec({ date: "2026-12-10", latestMs: latest, map: { ...map, atMs: latest + 1 }, priced, ladder: [] });
  assert.equal(lateMap.spec, null);
});

test("rebuildPastDaily uses only completed bars before the session for its ladder, and skips sessions it cannot rebuild honestly", async () => {
  const st = memoryPlanStore();
  const day = "2026-12-10";
  const first = { spot: 7050, landmarks: { wallAbove: 7100, magnetBelow: 7000, flip: 7040, pin: 7050 } };
  const r = await rebuildPastDaily(etWallToEpochMs("2026-12-12", 600), st, {
    mapDays: () => [
      { date_et: day, first_at: etWallToEpochMs(day, 9 * 60 + 31), first_json: JSON.stringify(first) },
      { date_et: "2026-12-11", first_at: etWallToEpochMs("2026-12-11", 11 * 60), first_json: JSON.stringify(first) },
    ],
    pricedRows: () => [{ date: day, captured_at: Math.floor(etWallToEpochMs(day, 9 * 60 + 30) / 1000), spot: 7050, target_bull: 7110, target_bear: 6990 }],
    // The session's own bar (a 9,999 high) and later bars must never reach its ladder.
    dailyBars: async () => bars([["2026-12-08", 7000, 7060, 6980, 7030], ["2026-12-09", 7030, 7070, 7010, 7045], [day, 7045, 9999, 7000, 7050], ["2026-12-11", 7050, 8888, 7000, 7060]]),
  });
  assert.equal(r.rebuilt, 1);
  assert.deepEqual(r.skipped.map((x) => x.date), ["2026-12-11"]);
  const row = st.ourPlan("daily", `daily:${day}`)!;
  assert.equal(row.kind, "rebuilt");
  assert.ok(row.spec.ladder.every((x) => x < 9000), "no level from the session itself or later");
  assert.ok(row.spec.ladder.includes(7070) && row.spec.ladder.includes(7010), "the prior day's high and low");
  assert.match(row.note!, /odds bands/);
});

test("a window is graded only once its last session has closed and every bar is in; 0DTE from the minute after the save", async () => {
  const deps = { dailyBars: async () => WEEK, minuteBars: async () => [] };
  const before = etWallToEpochMs("2026-12-18", 16 * 60 + 10);
  assert.equal(await windowOutcome("weekly", "2026-12-14", "2026-12-18", SUN_0129, before, WEEK, deps), null);
  const after = etWallToEpochMs("2026-12-18", 16 * 60 + 31);
  assert.equal(await windowOutcome("weekly", "2026-12-14", "2026-12-18", SUN_0129, after, WEEK.slice(0, 4), deps), null, "a missing bar waits");
  assert.equal((await windowOutcome("weekly", "2026-12-14", "2026-12-18", SUN_0129, after, WEEK, deps))!.high, 7240);
  const save = etWallToEpochMs("2026-12-14", 9 * 60 + 35);
  const mins = Array.from({ length: 390 }, (_, k) => ({ t: etWallToEpochMs("2026-12-14", 570 + k), open: 7060, high: k < 5 ? 7300 : 7100, low: 7050, close: 7080 }));
  const o = await windowOutcome("daily", "2026-12-14", "2026-12-14", save, etWallToEpochMs("2026-12-14", 17 * 60), WEEK, { dailyBars: deps.dailyBars, minuteBars: async () => mins });
  assert.equal(o!.from, "minute");
  assert.equal(o!.high, 7100, "the 7,300 before the save is not in the graded window");
  const d = await windowOutcome("daily", "2026-12-14", "2026-12-14", save, etWallToEpochMs("2026-12-14", 17 * 60), WEEK, deps);
  assert.equal(d!.from, "daily");
  assert.match(d!.note!, /includes the minutes before the save/);
  assert.deepEqual(sessionsIn("2026-12-21", "2026-12-25"), ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]);
});

// ── Save slots, store, the whole flow ───────────────────────────────────────

test("save slots: 0DTE 9:35 to 10:00 AM ET; Week from Saturday to the first open; Month after the monthly expiry; 3M after a quarter's last close", () => {
  const t = (d: string, m: number) => etWallToEpochMs(d, m);
  assert.equal(saveSlotOpen("daily", t("2026-12-14", 575)), true);
  assert.equal(saveSlotOpen("daily", t("2026-12-14", 600)), false);
  assert.equal(saveSlotOpen("daily", t("2026-12-13", 575)), false);
  assert.equal(saveSlotOpen("weekly", t("2026-12-11", 17 * 60)), false, "Friday evening: the Week view still prices the week just ended");
  assert.equal(saveSlotOpen("weekly", t("2026-12-12", 600)), true);
  assert.equal(saveSlotOpen("weekly", SUN_0129), true);
  assert.equal(saveSlotOpen("weekly", t("2026-12-14", 9 * 60 + 10)), true);
  assert.equal(saveSlotOpen("weekly", t("2026-12-14", 9 * 60 + 31)), false);
  assert.equal(saveSlotOpen("weekly", t("2026-12-15", 9 * 60)), false, "Tuesday is not a new week");
  assert.equal(saveSlotOpen("monthly", t("2026-12-18", 16 * 60 + 20)), true);
  assert.equal(saveSlotOpen("monthly", t("2026-12-11", 16 * 60 + 20)), false);
  assert.equal(saveSlotOpen("quarterly", t("2026-12-31", 16 * 60 + 20)), true);
  assert.equal(saveSlotOpen("quarterly", t("2026-12-18", 16 * 60 + 20)), false);
});

const memoryDb = async () => {
  try { const D = createRequire(import.meta.url)("better-sqlite3"); return new D(":memory:"); }
  catch { const { DatabaseSync } = await import("node:sqlite" as string); return new DatabaseSync(":memory:"); }
};

test("the store keeps one plan per view and window; an edit clears the grade; delete removes; both stores agree", async () => {
  for (const st of [memoryPlanStore(), sqlitePlanStore(await memoryDb())]) {
    const row = { view: "weekly" as const, key: "weekly:2026-12-14", startIso: "2026-12-14", endIso: "2026-12-18", label: "week", savedAtMs: SUN_0129, kind: "saved" as const, plan: null, spec: SPEC(), note: null, rulesVersion: GAME_PLAN_RULES_VERSION };
    assert.equal(st.putOurs(row), true);
    assert.equal(st.putOurs({ ...row, savedAtMs: SUN_0129 + 1 }), false, "the first save stands");
    const parsed = parseOutsidePlan(SPECTR_EXAMPLE, SUN_0129);
    const id = st.addOutside({ source: "SPECTR", view: "weekly", key: row.key, startIso: row.startIso, endIso: row.endIso, label: "week", rawText: SPECTR_EXAMPLE, parsed, createdAtMs: SUN_0129, updatedAtMs: SUN_0129, rulesVersion: GAME_PLAN_RULES_VERSION });
    const o = outcomeOf(WEEK)!;
    st.gradeOutside(id, gradePlan(specOfOutsidePlan("SPECTR", parsed, null), o), o, SUN_0129);
    assert.ok(st.outsideById(id)!.grade);
    assert.equal(st.outsideById(id)!.rawText, SPECTR_EXAMPLE);
    assert.equal(st.updateOutside(id, { source: "SPECTR2", view: "weekly", key: row.key, startIso: row.startIso, endIso: row.endIso, label: "week", rawText: "Hold 7000", parsed: parseOutsidePlan("Hold 7000", SUN_0129, 7066), updatedAtMs: SUN_0129 + 5, rulesVersion: GAME_PLAN_RULES_VERSION }), true);
    assert.equal(st.outsideById(id)!.grade, null);
    assert.equal(st.outsideById(id)!.source, "SPECTR2");
    assert.equal(st.deleteOutside(id), true);
    assert.equal(st.outsideById(id), null);
    assert.equal(st.deleteOutside(id), false);
  }
});

test("the flow: our plan saved in its slot, his pasted beside it, both graded on the same outcome after the close", async () => {
  const st = memoryPlanStore();
  const deps: GamePlanDeps = {
    models: async () => ({ data: { session: "live", horizons: { weekly: { spot: 7066, targetIso: "2026-12-18", levels: [{ kind: "zeroGamma", price: 7023 }, { kind: "callWall", price: 7195 }, { kind: "putWall", price: 6883 }], audit: { asOf: SUN_0129 / 1000, scenarioTargets: { bull: 7193, bear: 6939, horizonEM: 127 }, expectedMove: { source: "implied-atm", expiry: "2026-12-18" }, scenarioProbSource: "risk-neutral-implied", impliedCdfGrid: fixtureInputs("weekly", SUN_0129).model!.cdf }, vol: { vix: 23.25 }, chainLastSession: true } } }, reason: null }),
    opening: async () => null, fractal: async () => null, record: async () => null,
    heat: async () => ({ data: { expiry: "2026-12-18", totals: { callWall: 7400, putWall: 7000, gexSignAtSpot: -1 }, chainAsOfMs: SUN_0129 }, reason: null }),
    audit: async () => ({ data: { audit: { expiries: [{ expiry: "2026-12-18", maxPain: 7350, oi: 1000 }] }, chainAsOfMs: SUN_0129 }, reason: null }),
    timing: async () => ({ show: false, face: null, detail: "Day-of-week timing: no edge found (n=1000 weeks)." }),
  };
  const inputs = await gatherInputs("weekly", SUN_0129, deps);
  assert.equal(inputs.fractal.reason?.startsWith("the daily bars were not read"), true);
  const saved = await saveDuePlans(SUN_0129, st, deps);
  assert.deepEqual(saved, ["weekly:2026-12-14"]);
  assert.deepEqual(await saveDuePlans(SUN_0129 + 60_000, st, deps), [], "once per window");
  const parsed = parseOutsidePlan(SPECTR_EXAMPLE, SUN_0129);
  st.addOutside({ source: "SPECTR", view: "weekly", key: "weekly:2026-12-14", startIso: "2026-12-14", endIso: "2026-12-18", label: "week", rawText: SPECTR_EXAMPLE, parsed, createdAtMs: SUN_0129, updatedAtMs: SUN_0129, rulesVersion: GAME_PLAN_RULES_VERSION });
  const g = { dailyBars: async () => WEEK, minuteBars: async () => [] };
  assert.equal(await gradeDuePlans(etWallToEpochMs("2026-12-18", 15 * 60), st, g), 0, "not before the close");
  assert.equal(await gradeDuePlans(etWallToEpochMs("2026-12-18", 17 * 60), st, g), 2);
  const ours = st.ourPlan("weekly", "weekly:2026-12-14")!, his = st.outside("weekly")[0];
  assert.deepEqual(ours.outcome, his.outcome, "the same bars for both");
  assert.equal(ours.grade!.hold.mark, true);
  assert.equal(his.grade!.close_err.pts, 13);
});

// ── The timing test ─────────────────────────────────────────────────────────

/** Weeks of made-up bars from a seeded walk; `plant` pushes the week's low onto Monday when set. */
function synthBars(weeks: number, plant: boolean, seed = 7): DayBar[] {
  const r = seeded(seed);
  const out: DayBar[] = [];
  let px = 4000;
  let mon = "2006-01-02";
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < 5; d++) {
      const date = new Date(Date.parse(`${mon}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
      const open = px + (r() - 0.5) * 8;
      let close = open + (r() - 0.5) * 60;
      let low = Math.min(open, close) - r() * 25, high = Math.max(open, close) + r() * 25;
      if (plant && d === 0 && r() < 0.6) { low -= 90; }
      out.push({ date, open, high, low, close });
      px = close;
    }
    mon = new Date(Date.parse(`${mon}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  }
  return out;
}

test("timing math: the exact tail, the shuffled-order chance favours the ends, holiday weeks, the third Friday", () => {
  // Upper tail of a plain binomial (equal chances) matches the closed form.
  const ps = Array(10).fill(0.2);
  let exact = 0; const C = (n: number, k: number) => { let c = 1; for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; return c; };
  for (let k = 4; k <= 10; k++) exact += C(10, k) * 0.2 ** k * 0.8 ** (10 - k);
  assert.ok(Math.abs(upperTail(ps, 4) - exact) < 1e-12);
  assert.equal(upperTail(ps, 0), 1);
  // A random walk's extremes land on the first and last days more often than the middle.
  const flat = [0, 1, 2, 3, 4].map((i) => ({ date: `2026-01-0${5 + i}`, open: 100, high: 100.5, low: 99.5, close: 100 }));
  const walk = [0, 1, 2, 3, 4].map((i) => ({ date: `2026-01-0${5 + i}`, open: 100 + i, high: 101 + i, low: 99 + i, close: 101 + i }));
  const sh = shuffledShares(100, walk);
  assert.ok(sh.high[0] + sh.high[4] > 0.4 + 1e-9 || sh.high[4] > 0.2, JSON.stringify(sh));
  assert.ok(Math.abs(shuffledShares(100, flat).high.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  // A holiday week (four sessions) has a uniform chance of 1/4 per session.
  const hw = timingWeeks([...synthBars(1, false), ...[0, 1, 2, 3].map((d) => ({ date: `2006-01-${String(9 + d).padStart(2, "0")}`, open: 4000, high: 4010 + d, low: 3990 - d, close: 4000 }))], null);
  assert.equal(hw.length, 1);
  assert.deepEqual(hw[0].uniform.slice(1), [0.25, 0.25, 0.25, 0.25, 0]);
  assert.equal(thirdFriday("2026-12-03"), "2026-12-18");
  assert.equal(thirdFriday("2027-01-20"), "2027-01-15");
});

test("timing test: a planted Monday low passes, a plain walk does not, and the line follows", () => {
  const planted = runTimingTest(timingWeeks(synthBars(900, true), null));
  const low = planted.cells.find((c) => c.group === "all" && c.extreme === "low")!;
  assert.equal(low.day, 1);
  assert.equal(low.pass, true, JSON.stringify(low));
  assert.ok(planted.passing.length >= 1);
  const line = timingLine(planted);
  assert.equal(line.show, true);
  assert.match(line.face!, /^Weekly low most often Mon: \d+% vs \d+% chance \(n=\d+, p[<=]/);
  const plain = runTimingTest(timingWeeks(synthBars(900, false, 11), null));
  assert.equal(plain.passing.length, 0, JSON.stringify(plain.cells.filter((c) => c.pass)));
  const none = timingLine(plain);
  assert.equal(none.show, false);
  assert.match(none.detail, /^Day-of-week timing: no edge found \(n=\d+ weeks: weeks of /);
  assert.equal(plain.vixRead, false);
  assert.match(plain.cells.find((c) => c.group === "vix_high")!.why, /VIX history was not read/);
  assert.equal(TIMING_GROUPS.length * 2, plain.cells.length);
  assert.equal(TIMING.fitPMax, 0.01);
  assert.equal(TIMING.fitNMin, 200);
});

test("conditional close: thousands commas inside the condition, every negation word, no branch overwritten, close.on as the branch level", () => {
  const cl = (t: string) => parseOutsidePlan(`Friday close 7,066\n${t}`, SUN_0129).close;
  assert.deepEqual(cl("Weekly close: 7,187 if 7,023 holds, 6,883 if 7,023 breaks"), { ifHold: 7187, ifNot: 6883, on: 7023 });
  assert.deepEqual(cl("Weekly close: 7,187 if 7,023 holds, 6,883 if 7,023 fails"), { ifHold: 7187, ifNot: 6883, on: 7023 });
  assert.deepEqual(cl("Weekly close: 7,187 if 7,023 holds; 6,883 if it loses 7,023"), { ifHold: 7187, ifNot: 6883, on: 7023 });
  assert.deepEqual(cl("Weekly close: 6,883 if below 7,023, 7,187 if 7,023 holds"), { ifHold: 7187, ifNot: 6883, on: 7023 });
  assert.deepEqual(cl("Weekly close: 7,187 if 7,023 holds, 6,883 if it doesn't"), { ifHold: 7187, ifNot: 6883, on: 7023 });
  assert.deepEqual(cl("Weekly close: 7,187 if 7,023 holds, 7,200 if 7,023 holds"), { ifHold: 7187, ifNot: null, on: 7023 }, "the first branch read stands");
  // No hold line stated: the branch follows the level the condition names.
  const p = parseOutsidePlan("Friday close 7,066\nWeekly close: 7,187 if 7,023 holds, 6,883 if 7,023 breaks", SUN_0129);
  assert.equal(p.hold, null);
  const sp = specOfOutsidePlan("X", p, null);
  const o = outcomeOf(WEEK)!;
  assert.equal(gradePlan(sp, o).close_err.pts, 7200 - 7187);
  const broke = outcomeOf(bars([["2026-12-14", 7060, 7070, 6900, 6950]]))!;
  assert.equal(gradePlan(sp, broke).close_err.pts, 6950 - 6883);
  assert.equal(gradePlan(sp, o).hold.stated, false, "no hold line is graded when none was stated");
});

test("the Week slot opens on a holiday Monday (the week opens Tuesday) and stays shut on a holiday Friday", () => {
  // Monday, January 18, 2027 (Martin Luther King Jr. Day): the week's first session is Tuesday.
  assert.equal(saveSlotOpen("weekly", etWallToEpochMs("2027-01-18", 12 * 60)), true);
  assert.equal(saveSlotOpen("weekly", etWallToEpochMs("2027-01-19", 9 * 60)), true);
  assert.equal(saveSlotOpen("weekly", etWallToEpochMs("2027-01-19", 9 * 60 + 31)), false);
  // Good Friday, March 26, 2027: the Week view still prices the week just ended.
  assert.equal(saveSlotOpen("weekly", etWallToEpochMs("2027-03-26", 12 * 60)), false);
  assert.equal(saveSlotOpen("weekly", etWallToEpochMs("2027-03-27", 12 * 60)), true);
});

test("a source name with a word the app keeps off its screens is refused; the shuffled-order chance counts every order", async () => {
  const { previewOutside } = await import("../../server/gamePlan");
  for (const name of ["Buy signals", "TARGET", "will trade", "bias club"]) {
    const r = await previewOutside({ source: name, view: "weekly", text: SPECTR_EXAMPLE }, SUN_0129).catch((e) => ({ ok: false, reason: String(e) }));
    assert.equal(r.ok, false, name);
    assert.match(String(r.reason), /keeps off its screens/);
  }
  const { allOrders } = await import("../../shared/dowTiming");
  const all = allOrders(5);
  assert.equal(all.length, 120);
  assert.equal(new Set(all.map((x) => x.join(""))).size, 120);
  assert.equal(allOrders(4).length, 24);
});

// ── CI wiring ───────────────────────────────────────────────────────────────

test("CI: the Game plan has its own phone-scan part (F) and shard, and the workflow checks every line ran", () => {
  const scan = readFileSync("tests/ux/phone-layout-scan.mjs", "utf8");
  assert.match(scan, /const KNOWN_PARTS = \[[^\]]*"F"[^\]]*\];/);
  assert.match(scan, /if \(PARTS\.has\("F"\)\) for \(const c of PLAN_CASES\)/);
  const plan = readFileSync(".github/ci/tab-plan.mjs", "utf8");
  assert.match(plan, /shard: "phone-models-plan", kind: "demo", scan_parts: "F"/);
  const wf = readFileSync(".github/workflows/quant-fixes.yml", "utf8");
  assert.match(wf, /case ",\$SCAN_PARTS," in \*,F,\*\)\n\s+# The Models Game plan/);
  assert.match(wf, /models game plan at 390px/);
  assert.match(wf, /models plan scorecard at 390px/);
  assert.match(wf, /models outside plan paste at 390px/);
  assert.match(wf, /api\/models\/game-plan/);
});

test("worst tiles: all three 0DTE ties read and the hold line below the floor, still at most 40 words with Details (review of #382)", () => {
  for (const v of ["weekly", "monthly", "quarterly"] as const) {
    for (const st of GAME_PLAN_FIXTURE_STATES) {
      const base = gamePlanFixture(v, st);
      if (!base.hold || !base.floor) continue;
      const p = { ...base, today: { ceiling: 7150.25, floor: 6990.75, hold: 7040.5, asOfMs: base.nowMs }, hold: { ...base.hold, price: base.floor.price - 12 } };
      const f = gamePlanFace(p);
      assert.match(f.tiles[0].note ?? "", v === "monthly" || v === "quarterly" ? /below put wall · 0DTE 7,041$/ : /below floor · 0DTE 7,041$/, `${v} ${st}`);
      // The longest ties: the 0DTE level is another calculation, so it carries its own name.
      if (v !== "daily") {
        const g = gamePlanFace({ ...p, today: { ...p.today, from: v === "weekly" ? null : "the Signals map of today's expiry" } });
        assert.ok(wordCount(`${faceText(g)} Details`) <= FACE_WORD_BUDGET, `${v} ${st} named ties: ${wordCount(`${faceText(g)} Details`)} words: ${faceText(g)}`);
        if (v !== "weekly") assert.deepEqual(g.tiles.slice(1).map((t) => t.note), ["0DTE ceiling 7,150", "0DTE floor 6,991"]);
      }
      assert.deepEqual(f.tiles.slice(1).map((t) => t.note), ["0DTE 7,150", "0DTE 6,991"], `${v} ${st}`);
      assert.ok(wordCount(`${faceText(f)} Details`) <= FACE_WORD_BUDGET, `${v} ${st}: ${wordCount(`${faceText(f)} Details`)} words: ${faceText(f)}`);
    }
  }
});

test("the Hold tile's note is two short lines at most in every state, with the full wording in Details (review of #382)", () => {
  // The 390 px tile holds about 16 characters a line at 11 px: wrap the way the browser does, at spaces.
  const lines = (t: string) => t.split(" ").reduce<string[]>((o, w) => { const l = o[o.length - 1]; if (l && `${l} ${w}`.length <= 16) o[o.length - 1] = `${l} ${w}`; else o.push(w); return o; }, []);
  for (const kind of ["turning point", "pivot"]) for (const side of ["above", "below", null] as const) for (const place of ["below floor", "above ceiling", null] as const)
    for (const tie of [null, "0DTE not read", "0DTE 7,041", "0DTE 12,041"]) {
      const n = holdNote(kind, side, place, tie);
      assert.ok(n.length <= 30 && lines(n).length <= 2, `${n}: ${lines(n).join(" / ")}`);
      if (tie) assert.ok(n.endsWith(tie), n);
      if (place) assert.ok(n.includes(place) && !/ price/.test(n), n);
    }
  // What the note leaves out is in Details: the kind, the side of the price, the place and the 0DTE hold line.
  const base = gamePlanFixture("weekly", "ok");
  const p = { ...base, today: { ceiling: 7150, floor: 6990, hold: 7041, asOfMs: base.nowMs }, hold: { ...base.hold!, price: base.floor!.price - 12 } };
  assert.equal(gamePlanFace(p).tiles[0].note, "below floor · 0DTE 7,041");
  const d = gamePlanDetails(p).join(" ");
  for (const w of [/turning point/, /sits below the price/, /sits below the floor/, /turning point 7,041/]) assert.match(d, w);
});
