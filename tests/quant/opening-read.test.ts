// The 0DTE opening re-read (owner, 2026-12-12): the schedule, each hand-set rule, the lock threshold, the states,
// the persistence shape, the card's words and no hidden score (shared/openingRead.ts, shared/openingReadRules.ts,
// server/openingRead.ts, server/openingReadStore.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { etWallToEpochMs, etDate, addDays } from "../../shared/exchangeCalendar";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import {
  applyOpeningRead, buildOpeningView, compareLine, contextLine, dueRead, faceText, flagsFor, flowInputsOf, levelFlags,
  markIndexOf, marksFor, openingDetails, openingFace, quoteInputOf, regimeFlags, staleAtRead, strikeFlowOf, strikeStepOf,
  wallMoveThreshold, wallMoved,
  type FlowInputs, type OpeningLevels, type OpeningRead, type OpeningState, type QuoteInput, type RegimeInputs, type StrikeFlow,
} from "../../shared/openingRead";
import {
  CONTESTED, FLOW_LEVEL, LOCK_MIN, OPENING_READ_RULES, OPENING_READ_RULES_VERSION, QUOTE_CURRENT_MS, READ_MARKS_MIN,
  STALE_CHAIN_MS, STALE_VIEW_MS, VIX_MOVE_POINTS, WALL_MOVE_AFTER_LOCK, YIELD_MOVE_BP, ruleText,
} from "../../shared/openingReadRules";
import { OPENING_READ_COLUMNS, memoryOpeningStore, readOfRow, rowOfRead, sqliteOpeningStore } from "../../server/openingReadStore";
import { openingTick, readRegime, takeOpeningRead, type OpeningReadDeps } from "../../server/openingRead";
import { buildOdteForward } from "../../server/odteForward";
import { demoChain, demoPriceHistory, demoQuote } from "../../server/demoMarket";
import { composeOdteMap } from "../../shared/odteMap";

const MON = "2026-12-14";
const at = (d: string, m: number, s = 0) => etWallToEpochMs(d, m) + s * 1000;

// ── Fixtures ────────────────────────────────────────────────────────────────

const LV = (o: Partial<OpeningLevels> = {}): OpeningLevels => ({ spot: 7000, expiry: MON, ceiling: 7050, floor: 6950, turningPoint: 6990, magnet: 7000, chainAsOfMs: null, chainStale: false, strikeStep: 5, ...o });
const Q = (o: Partial<QuoteInput> = {}): QuoteInput => ({ state: "ok", value: 17.2, prevClose: 16, change: 1.2, readAtMs: null, reason: null, note: null, ...o });
const REG = (o: Partial<RegimeInputs> = {}): RegimeInputs => ({ vix: Q(), tenYear: Q({ value: 4.21, prevClose: 4.15, change: 6, note: "yield in percent" }), ...o });
const FLOW_OK: FlowInputs = { state: "ok", reason: null, atCeiling: null, atFloor: null, top: null, bandPrem: 0, strikes: 40 };
function read(kind: OpeningRead["kind"], markMin: number, o: Partial<OpeningRead> = {}, d = MON): OpeningRead {
  const readAtMs = at(d, markMin, 20);
  const levels = o.levels === undefined ? LV({ chainAsOfMs: readAtMs - 30_000 }) : o.levels;
  return {
    dateEt: d, symbol: "$SPX", kind, markMin, readAtMs, state: "ok", reason: null, stale: false, staleWhy: null, levels, flags: [],
    inputs: { flow: FLOW_OK, regime: REG({ vix: Q({ readAtMs }), tenYear: Q({ value: 4.21, prevClose: 4.15, change: 6, readAtMs }) }), rulesVersion: OPENING_READ_RULES_VERSION },
    ...o,
  };
}
const fail = (markMin: number, reason = "Option chain unavailable"): OpeningRead => read("mark", markMin, { state: "chain_not_read", reason, levels: null });
const marks = (upto: number, o: (m: number) => Partial<OpeningRead> = () => ({})) => READ_MARKS_MIN.filter((m) => m <= upto).map((m) => read("mark", m, o(m)));

// ── Schedule ────────────────────────────────────────────────────────────────

test("schedule: six marks 9:35 to 10:00 AM ET on a trading day, none on a weekend or holiday, all six on a half day", () => {
  assert.deepEqual(READ_MARKS_MIN, [575, 580, 585, 590, 595, 600]);
  assert.deepEqual(marksFor(MON), READ_MARKS_MIN.map((m) => at(MON, m)));
  assert.equal(new Date(marksFor(MON)[0]).toISOString(), "2026-12-14T14:35:00.000Z");
  assert.deepEqual(marksFor("2026-12-25"), [], "Christmas Day");
  assert.deepEqual(marksFor("2026-12-12"), [], "Saturday");
  assert.equal(marksFor("2026-12-24").length, 6, "Christmas Eve closes at 1:00 PM; the marks are all before it");
  assert.deepEqual([markIndexOf(575), markIndexOf(585), markIndexOf(600), markIndexOf(605)], [1, 3, 6, null]);
  assert.equal(LOCK_MIN, 600);
});

test("schedule: which read is due, with the grace, the lock and the checks after it, the half day's 1:00 PM close", () => {
  const none = () => false;
  const due = (d: string, m: number, has: (k: string, mm: number) => boolean = none) => dueRead(at(d, m, 5), has as any);
  assert.deepEqual(due(MON, 9 * 60), { kind: "premarket", markMin: 540 });
  assert.deepEqual(due(MON, 9 * 60 + 29), { kind: "premarket", markMin: 565 });
  assert.equal(due(MON, 9 * 60 + 30), null, "9:30 to 9:34: nothing");
  assert.equal(due(MON, 9 * 60 + 34), null);
  assert.deepEqual(due(MON, 575), { kind: "mark", markMin: 575 });
  assert.deepEqual(due(MON, 578), { kind: "mark", markMin: 575 }, "within the grace");
  assert.equal(due(MON, 578, (k, m) => k === "mark" && m === 575), null, "already kept");
  assert.equal(due(MON, 579), null, "grace over: the 9:35 mark is missed");
  assert.deepEqual(due(MON, 585), { kind: "mark", markMin: 585 });
  assert.deepEqual(due(MON, 600), { kind: "mark", markMin: 600 }, "10:00: the lock read");
  assert.deepEqual(due(MON, 603), { kind: "mark", markMin: 600 });
  assert.deepEqual(due(MON, 605), { kind: "watch", markMin: 605 });
  assert.deepEqual(due(MON, 15 * 60 + 58), { kind: "watch", markMin: 955 });
  assert.equal(due(MON, 16 * 60), null, "closed");
  assert.equal(due("2026-12-25", 585), null, "holiday");
  assert.equal(due("2026-12-13", 585), null, "Sunday");
  // Christmas Eve: the marks run, the checks stop at the 1:00 PM close.
  assert.deepEqual(due("2026-12-24", 590), { kind: "mark", markMin: 590 });
  assert.deepEqual(due("2026-12-24", 12 * 60 + 55), { kind: "watch", markMin: 775 });
  assert.equal(due("2026-12-24", 13 * 60), null);
  assert.equal(due("2026-12-24", 14 * 60), null);
});

// ── Each rule ───────────────────────────────────────────────────────────────

const SF = (strike: number, callVol: number, putVol: number, callPrem = 0, putPrem = 0): StrikeFlow => ({ strike, callVol, putVol, callPrem, putPrem });

test("rule: a wall with heavy opposite-side volume since the open is contested (ceiling: puts; floor: calls)", () => {
  const l = LV();
  const f = (atCeiling: StrikeFlow | null, atFloor: StrikeFlow | null): FlowInputs => ({ ...FLOW_OK, atCeiling, atFloor });
  assert.deepEqual(levelFlags(l, f(SF(7050, 1000, 1000), null)).map((x) => x.id), ["contested-ceiling"], "puts equal to calls and 1,000: contested");
  assert.deepEqual(levelFlags(l, f(SF(7050, 900, 999), null)), [], "under 1,000 contracts");
  assert.deepEqual(levelFlags(l, f(SF(7050, 1600, 1500), null)), [], "puts below calls");
  assert.deepEqual(levelFlags(l, f(null, SF(6950, 2500, 2400))).map((x) => x.id), ["contested-floor"]);
  assert.deepEqual(levelFlags(l, f(null, SF(6950, 2300, 2400))), []);
  assert.deepEqual(levelFlags(LV({ ceiling: null }), f(SF(7050, 0, 5000), null)), [], "no ceiling, nothing to contest");
  assert.deepEqual(levelFlags(l, { ...f(SF(7050, 0, 5000), null), state: "not_read" }), [], "flow not read: no level flag");
  assert.equal(CONTESTED.oppositeOverSame, 1);
  assert.equal(CONTESTED.minOppositeVolume, 1000);
});

test("rule: the strike with the most premium since the open near the price is named the flow level, past the floors", () => {
  const rows = [SF(7000, 100, 100, 900_000, 300_000), SF(7010, 10, 10, 200_000, 100_000), SF(6900, 0, 0, 0, 0), SF(7200, 1, 1, 9e9, 9e9)];
  const fi = flowInputsOf(rows, LV());
  assert.equal(fi.top!.strike, 7000, "7,200 is outside 2% of the price and is not counted");
  assert.equal(fi.bandPrem, 1_500_000);
  assert.equal(Math.round(fi.top!.share * 100), 80);
  assert.deepEqual(levelFlags(LV(), fi), [{ id: "flow-level", text: "Flow level 7,000" }]);
  // Under $1,000,000: not named.
  assert.deepEqual(levelFlags(LV(), flowInputsOf([SF(7000, 1, 1, 600_000, 300_000)], LV())), []);
  assert.deepEqual([FLOW_LEVEL.withinPct, FLOW_LEVEL.minPremiumUsd, FLOW_LEVEL.minShare], [0.02, 1_000_000, 0.1]);
  // Premium is volume x last x 100, per strike, today's expiry only.
  const sf = strikeFlowOf([
    { side: "C", strike: 7000, expiry: MON, volume: 10, last: 2.5 },
    { side: "P", strike: 7000, expiry: MON, volume: 4, last: 1 },
    { side: "C", strike: 7000, expiry: addDays(MON, 1), volume: 999, last: 9 },
    { side: "P", strike: 7005, expiry: MON, volume: null, last: 3 },
  ], MON);
  assert.deepEqual(sf, [SF(7000, 10, 4, 2500, 400), SF(7005, 0, 0, 0, 0)]);
});

test("rule: the flow level's share floor is exact at 10%", () => {
  const ten = Array.from({ length: 10 }, (_, i) => SF(6980 + i * 5, 1, 1, 1_000_000, 0));
  assert.equal(levelFlags(LV(), flowInputsOf(ten, LV())).length, 1, "ten equal strikes: the first holds exactly 10%");
  const eleven = Array.from({ length: 11 }, (_, i) => SF(6975 + i * 5, 1, 1, 1_000_000, 0));
  assert.equal(levelFlags(LV(), flowInputsOf(eleven, LV())).length, 0, "eleven equal strikes: 9.1%");
});

test("rule: VIX up or down 1 point since the close, and the 10-year up or down 5 bp, are context flags; a quote not current raises none", () => {
  const ids = (r: RegimeInputs) => regimeFlags(r).map((x) => x.id);
  assert.deepEqual(ids(REG({ vix: Q({ change: 1 }) })), ["vix-up", "yield-up"]);
  assert.deepEqual(ids(REG({ vix: Q({ change: 0.99 }), tenYear: Q({ change: 4.9 }) })), []);
  assert.deepEqual(ids(REG({ vix: Q({ change: -1 }), tenYear: Q({ change: -5 }) })), ["vix-down", "yield-down"]);
  assert.deepEqual(ids(REG({ vix: Q({ change: 3, state: "not_current" }), tenYear: Q({ change: 9, state: "not_read", value: null }) })), []);
  assert.deepEqual(regimeFlags(REG({ vix: Q({ change: 1.5 }) })).find((x) => x.id === "vix-up")!.text, "wider ranges");
  assert.equal(VIX_MOVE_POINTS, 1);
  assert.equal(YIELD_MOVE_BP, 5);
});

test("the 10-year from Schwab's $TNX: ten times the yield is divided by 10, the change is in basis points; old or missing quotes are said", () => {
  const now = at(MON, 585);
  const x10 = quoteInputOf({ last: 42.1, prevClose: 41.5, quoteTimeMs: now - 1000 }, now, "tnx", "none");
  assert.deepEqual([x10.state, +x10.value!.toFixed(3), x10.change], ["ok", 4.21, 6]);
  assert.match(x10.note!, /ten times the yield/);
  const pct = quoteInputOf({ last: 4.21, prevClose: 4.15, quoteTimeMs: now }, now, "tnx", "none");
  assert.deepEqual([+pct.value!.toFixed(2), pct.change], [4.21, 6]);
  const vix = quoteInputOf({ last: 17.25, prevClose: 16, quoteTimeMs: now }, now, "vix", "none");
  assert.deepEqual([vix.value, vix.change], [17.25, 1.25]);
  const old = quoteInputOf({ last: 17, prevClose: 16, quoteTimeMs: now - QUOTE_CURRENT_MS - 1 }, now, "vix", "none");
  assert.equal(old.state, "not_current");
  assert.equal(quoteInputOf({ last: 17, prevClose: 16, quoteTimeMs: now, stale: true }, now, "vix", "x").state, "not_current");
  const miss = quoteInputOf(null, now, "tnx", "Schwab returned no $TNX quote");
  assert.deepEqual([miss.state, miss.reason], ["not_read", "Schwab returned no $TNX quote"]);
});

test("the lock threshold: the larger of 2 strikes and 0.3% of the price at the lock, hand-set and exact at its edge", () => {
  assert.deepEqual([WALL_MOVE_AFTER_LOCK.strikes, WALL_MOVE_AFTER_LOCK.pctOfPrice], [2, 0.003]);
  assert.equal(wallMoveThreshold(7000, 5), 21);
  assert.equal(wallMoveThreshold(2000, 5), 10, "2 strikes is larger on a low price");
  assert.equal(wallMoveThreshold(null, 5), 10);
  assert.equal(wallMoveThreshold(7000, 25), 50);
  const base = { ceiling: 7050, floor: 6950 };
  assert.equal(wallMoved(base, { ceiling: 7070, floor: 6950 }, 21).moved, false, "20 points");
  assert.deepEqual(wallMoved(base, { ceiling: 7075, floor: 6950 }, 21), { moved: true, ceiling: [7050, 7075], floor: null });
  assert.deepEqual(wallMoved(base, { ceiling: 7050, floor: 6925 }, 21), { moved: true, ceiling: null, floor: [6950, 6925] });
  assert.equal(wallMoved(base, { ceiling: 7029, floor: 6950 }, 21).moved, true, "21 points down counts");
  assert.equal(wallMoved(base, { ceiling: null, floor: 6950 }, 21).moved, true, "a wall that disappears counts");
  assert.equal(wallMoved(base, { ceiling: 7050, floor: 6950 }, 21).moved, false);
});

// ── States ──────────────────────────────────────────────────────────────────

const view = (rows: OpeningRead[], m: number, s = 30, d = MON) => buildOpeningView(rows, at(d, m, s));

test("states: closed (weekend, holiday, after the close), before 9:35, re-reading n of 6", () => {
  assert.deepEqual([view([], 600, 0, "2026-12-12").state, view([], 600, 0, "2026-12-12").nextSession], ["closed", MON]);
  assert.equal(view([], 600, 0, "2026-12-25").state, "closed");
  assert.equal(view(marks(600), 16 * 60).state, "closed", "after the close");
  assert.equal(view(marks(600, () => ({})), 13 * 60 + 5, 0, "2026-12-24").state, "closed", "half day after 1:00 PM");
  assert.equal(view([read("premarket", 565)], 9 * 60 + 31).state, "before");
  assert.equal(view([], 576).state, "before", "first mark pending within the grace");
  const v = view(marks(585), 586);
  assert.deepEqual([v.state, v.markIndex, v.marksTotal, v.inCharge, v.shown!.markMin], ["rereading", 3, 6, true, 585]);
  const f = openingFace(v);
  assert.equal(f.title, "Opening re-read 9:45 AM ET (3 of 6)");
});

test("states: locked at 10:00, locked on 9:55 when 10:00 was not read, moved after lock past the threshold only", () => {
  const v = view(marks(600), 601);
  assert.deepEqual([v.state, v.lock!.markMin, v.lock!.fallback, v.lock!.thresholdPts], ["locked", 600, false, 21]);
  assert.equal(openingFace(v).title, "Locked 10:00 AM ET");
  assert.ok(openingFace(v).chips.includes("threshold 21 pts"));
  const fb = view([...marks(595), fail(600)], 605);
  assert.deepEqual([fb.state, fb.lock!.markMin, fb.lock!.fallback], ["locked", 595, true]);
  assert.ok(openingFace(fb).chips.includes("10:00 not read"));
  // A check 20 points off: still locked. 25 points: moved, and later checks compare with the moved read.
  const small = read("watch", 605, { levels: LV({ ceiling: 7070, chainAsOfMs: at(MON, 605) }) });
  assert.equal(view([...marks(600), small], 606).state, "locked");
  const big = read("watch", 610, { levels: LV({ ceiling: 7075, chainAsOfMs: at(MON, 610) }) });
  const mv = view([...marks(600), small, big], 611);
  assert.deepEqual([mv.state, mv.moved!.ceiling, mv.shown!.markMin], ["moved", [7050, 7075], 610]);
  assert.equal(openingFace(mv).title, `Wall moved after lock 10:10 AM ET`);
  const back = read("watch", 615, { levels: LV({ ceiling: 7060, chainAsOfMs: at(MON, 615) }) });
  const mv2 = view([...marks(600), small, big, back], 616);
  assert.equal(mv2.shown!.markMin, 610, "7,060 is 15 from the moved 7,075: no new move");
});

test("states: chain not read (with the reason, the last good read kept on screen), and before any read", () => {
  const v = view([...marks(580), fail(585, "Option chain unavailable")], 586);
  assert.deepEqual([v.state, v.reason, v.shown!.markMin, v.inCharge], ["chain_not_read", "Option chain unavailable", 580, true]);
  const f = openingFace(v);
  assert.equal(f.title, "Chain not read 9:45 AM ET");
  assert.deepEqual(f.chips, ["Option chain unavailable", "showing 9:40 AM read"]);
  const none = view([fail(575, "Schwab not connected")], 576);
  assert.deepEqual([none.state, none.shown, none.inCharge], ["chain_not_read", null, false]);
  const missed = view([], 581);
  assert.equal(missed.state, "chain_not_read");
  assert.match(missed.reason!, /no re-read was kept at 9:35/);
  const noLock = view([fail(575), fail(580), fail(585), fail(590), fail(595), fail(600)], 610);
  assert.equal(noLock.state, "chain_not_read");
  assert.match(noLock.reason!, /no good read in the opening window/);
});

test("states: VIX or the 10-year not read keeps the levels and says the context is missing", () => {
  const rows = marks(585, (m) => ({ inputs: { flow: FLOW_OK, regime: REG({ vix: Q({ state: "not_read", value: null, change: null, reason: "Schwab returned no $VIX quote" }), tenYear: Q({ state: "not_read", value: null, change: null, reason: "Schwab returned no $TNX quote" }) }), rulesVersion: OPENING_READ_RULES_VERSION } }));
  const v = view(rows, 586);
  assert.equal(v.state, "rereading");
  assert.deepEqual(v.contextMissing, ["VIX", "10-year yield"]);
  const f = openingFace(v);
  assert.equal(f.levels[0].value, "7,050", "levels still shown");
  assert.equal(f.context[0], "VIX not read · 10-year not read");
  assert.ok(openingDetails(v).some((l) => /^VIX not read: Schwab returned no \$VIX quote\. The levels are still shown; this context flag is missing\./.test(l)));
});

test("states: stale when the chain was old at the read, or when reads stopped in the window", () => {
  const old = read("mark", 585, { levels: LV({ chainAsOfMs: at(MON, 585) - STALE_CHAIN_MS - 60_000 }) });
  old.staleWhy = staleAtRead(old.levels!, old.readAtMs);
  old.stale = !!old.staleWhy;
  assert.match(old.staleWhy!, /minutes old when read/);
  const v = view([...marks(580), old], 586);
  assert.equal(v.state, "stale");
  assert.match(openingFace(v).chips[0], /^stale: chain \d+ min old$/);
  const stopped = buildOpeningView(marks(580), at(MON, 580, 20) + STALE_VIEW_MS + 1000);
  // 9:51: the 9:45 and 9:50 marks passed with no row, and the newest read is over 11 minutes old.
  assert.equal(stopped.state, "stale");
  assert.match(openingFace(stopped).chips[0], /^stale: no read since 9:40 AM ET$/);
  assert.equal(staleAtRead(LV({ chainStale: true }), 0), "Schwab re-served the chain after a failed refresh");
});

test("the pre-market comparison line and the context line", () => {
  assert.equal(compareLine({ ceiling: 7350, floor: 7250, turningPoint: null, magnet: null }, { ceiling: 7375, floor: 7250, turningPoint: null, magnet: null }), "Since pre-market: ceiling 7,350 → 7,375, floor unchanged");
  assert.equal(compareLine(null, { ceiling: 1, floor: 1, turningPoint: null, magnet: null }), null);
  const t = at(MON, 585, 10);
  assert.equal(contextLine(REG({ vix: Q({ readAtMs: t }), tenYear: Q({ value: 4.21, change: 6, readAtMs: t }) }), [{ id: "vix-up", text: "wider ranges" }]), "VIX 17.20 +1.20 · 10-year 4.21% +6 bp · 9:45 AM ET · wider ranges");
  assert.equal(contextLine(REG({ vix: Q({ readAtMs: t - 60_000 }), tenYear: Q({ value: 4.21, change: -6, readAtMs: t }) }), []), "VIX 17.20 +1.20 9:44 · 10-year 4.21% -6 bp 9:45 AM ET");
  const v = view([read("premarket", 565, { levels: LV({ ceiling: 7040 }) }), ...marks(585)], 586);
  assert.equal(openingFace(v).compare, "Since pre-market: ceiling 7,040 → 7,050, floor unchanged");
});

// ── Words on the card ───────────────────────────────────────────────────────

const BANNED = /\b(buy|buys|buying|sell|sells|selling|take|takes|taking|will)\b/i;
const EMOJI = /\p{Extended_Pictographic}/u;

function worstRows(state: OpeningState): { rows: OpeningRead[]; m: number; s?: number } {
  const t = (m: number) => at(MON, m, 20);
  const heavy = (m: number): Partial<OpeningRead> => ({
    flags: [{ id: "contested-ceiling", text: "Ceiling contested" }, { id: "contested-floor", text: "Floor contested" }, { id: "flow-level", text: "Flow level 7,000" }, { id: "vix-up", text: "wider ranges" }, { id: "yield-up", text: "rates rising" }],
    inputs: { flow: FLOW_OK, regime: REG({ vix: Q({ readAtMs: t(m) - 60_000 }), tenYear: Q({ value: 4.21, change: 6, readAtMs: t(m) }) }), rulesVersion: OPENING_READ_RULES_VERSION },
  });
  const pre = read("premarket", 565, { levels: LV({ ceiling: 7025, floor: 6925 }) });
  const staleL = (m: number) => ({ stale: true, staleWhy: "the chain was 12 minutes old when read", levels: LV({ chainAsOfMs: t(m) - 12 * 60_000 }) });
  switch (state) {
    case "closed": return { rows: [], m: 17 * 60 };
    case "before": return { rows: [{ ...pre, ...heavy(565), levels: pre.levels }], m: 9 * 60 + 32 };
    case "rereading": return { rows: [pre, read("mark", 575), fail(580), ...[585, 590].map((m) => read("mark", m, heavy(m)))], m: 591 };
    case "chain_not_read": return { rows: [pre, ...marks(585, heavy), fail(590, "Schwab answered 503 after three tries; the token refresh failed at 9:49 AM ET")], m: 591 };
    case "stale": return { rows: [pre, ...marks(595, (m) => ({ ...heavy(m), ...(m === 595 ? staleL(m) : {}) }))], m: 596 };
    case "locked": return { rows: [pre, ...marks(595, heavy), fail(600)], m: 9 * 60 + 5 + 60 };
    case "moved": return { rows: [pre, ...marks(600, heavy), read("watch", 640, { ...heavy(640), ...staleL(640), stale: false, levels: LV({ ceiling: 7100, floor: 6900, chainAsOfMs: t(640) }) })], m: 641 };
  }
}

test(`the card face is at most ${CARD_WORD_BUDGET} words in every state's worst case (Details closed, its toggle counted), with no instruction words and no emojis`, () => {
  for (const state of ["closed", "before", "rereading", "chain_not_read", "stale", "locked", "moved"] as OpeningState[]) {
    const w = worstRows(state);
    const v = buildOpeningView(w.rows, at(MON, w.m, w.s ?? 30), { record: { sessions: 12, touches: 140, held: 70, broke: 50, rows: [], firstSession: "2026-12-14" } });
    assert.equal(v.state, state, `fixture for ${state} gives ${v.state}`);
    const text = faceText(openingFace(v, { ceiling: 7050, floor: 6950, turningPoint: 6990, magnet: 7000 })) + " Details";
    const n = wordCount(text);
    if (process.env.OPENING_FACE_PRINT) console.log(`${state} ${n}: ${text}`);
    assert.ok(n <= CARD_WORD_BUDGET, `${state}: ${n} words: ${text}`);
    assert.doesNotMatch(text, BANNED, state);
    assert.doesNotMatch(text, EMOJI, state);
    for (const l of openingDetails(v)) { assert.doesNotMatch(l, BANNED, `${state} details: ${l}`); assert.doesNotMatch(l, EMOJI); }
  }
  for (const r of OPENING_READ_RULES) assert.doesNotMatch(r.text, BANNED, r.id);
  // Stale after a move: the longest title with the stale chip as well.
  const mv = worstRows("moved").rows;
  const last = mv[mv.length - 1];
  const staleMoved = [...mv.slice(0, -1), { ...last, stale: true, staleWhy: "Schwab re-served the chain after a failed refresh", levels: { ...last.levels!, chainStale: true } }];
  const sv = buildOpeningView(staleMoved, at(MON, 641), { record: { sessions: 12, touches: 140, held: 70, broke: 50, rows: [], firstSession: null } });
  // A stale check is not taken as a move: the locked map stays, said stale only when the read on screen is.
  assert.equal(sv.state, "locked");
  const staleLock = buildOpeningView([...mv.slice(0, -2), { ...mv[mv.length - 2], stale: true, staleWhy: "x", levels: { ...mv[mv.length - 2].levels!, chainStale: true } }], at(MON, 641), { record: null });
  assert.equal(staleLock.state, "stale");
  const t2 = faceText(openingFace(staleLock)) + " Details";
  assert.ok(wordCount(t2) <= CARD_WORD_BUDGET, `${wordCount(t2)}: ${t2}`);
});

test("Details: every rule in plain words, full dates, Eastern times, the threshold named, and in testing with n", () => {
  const v = buildOpeningView(marks(600), at(MON, 601), { record: { sessions: 0, touches: 0, held: 0, broke: 0, rows: [], firstSession: null } });
  const d = openingDetails(v);
  for (const r of OPENING_READ_RULES) assert.ok(d.includes(`Rule, ${r.name.toLowerCase()}: ${r.text}`), r.id);
  assert.ok(d.some((l) => l.includes("Dec 14, 2026")));
  assert.ok(d.some((l) => /^Wall-move threshold: 21 points, the larger of 2 strikes and 0.3% of the price at the lock \(7,000\)\. Hand-set\./.test(l)));
  assert.ok(d.some((l) => /in testing/.test(l) && /0 touches over 0 sessions/.test(l)));
  assert.equal(openingFace(v).testing, "In testing · n=0");
  assert.equal(openingFace(buildOpeningView(marks(600), at(MON, 601))).testing, "In testing · not graded");
  for (const r of OPENING_READ_RULES) assert.ok(r.text.length > 20 && ruleText(r.id) === r.text);
});

// ── No hidden score ─────────────────────────────────────────────────────────

test("no hidden score: no score, odds, weight or confidence anywhere in a read or a view; every flag cites a written rule", () => {
  const rows = worstRows("moved").rows;
  const v = buildOpeningView(rows, at(MON, 641));
  const keys: string[] = [];
  const walk = (x: unknown) => { if (x && typeof x === "object") for (const [k, y] of Object.entries(x)) { keys.push(k); walk(y); } };
  walk(v); walk(rows);
  for (const k of keys) assert.doesNotMatch(k, /score|prob|odds|weight|confidence|predict|expect/i, k);
  const ids = new Set(OPENING_READ_RULES.map((r) => r.id));
  const allFlags = [...rows.flatMap((r) => r.flags), ...flagsFor(LV(), flowInputsOf([SF(7050, 0, 5000, 0, 9e6)], LV()), REG({ vix: Q({ change: -3 }), tenYear: Q({ change: -9 }) }))];
  assert.ok(allFlags.length >= 6);
  for (const f of allFlags) assert.ok(ids.has(f.id), f.id);
  // The levels are carried as read: no flag changes a level.
  const before = JSON.stringify(LV());
  flagsFor(LV(), flowInputsOf([SF(7050, 0, 5000, 0, 9e6)], LV()), REG());
  assert.equal(JSON.stringify(LV()), before);
  // Source check: the rules and the view hold no weights or scores.
  for (const f of ["shared/openingRead.ts", "shared/openingReadRules.ts", "server/openingRead.ts"]) {
    // Code only: comments and string literals (the plain-words rules) removed.
    const src = readFileSync(f, "utf8").replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "").replace(/"(?:[^"\\\n]|\\.)*"|`[^`]*`/g, '""');
    assert.doesNotMatch(src, /\b(score|weightedSum|probability|confidence)\s*[:=]/i, f);
  }
});

// ── Persistence ─────────────────────────────────────────────────────────────

// The server's driver (better-sqlite3) where it is installed (CI); else Node's own SQLite, which takes the same SQL.
async function memoryDb(): Promise<any> {
  try { const D = createRequire(import.meta.url)("better-sqlite3"); return new D(":memory:"); }
  catch { const { DatabaseSync } = await import("node:sqlite" as string); return new DatabaseSync(":memory:"); }
}

test("persistence: one row per (day, symbol, kind, mark) holding time, levels, flags and inputs; reads round-trip; the first stands", async () => {
  const db = await memoryDb();
  const st = sqliteOpeningStore(db);
  const cols = (db.prepare("PRAGMA table_info(odte_opening_reads)").all() as Array<{ name: string; pk: number }>);
  assert.deepEqual(cols.map((c) => c.name), [...OPENING_READ_COLUMNS]);
  assert.deepEqual(cols.filter((c) => c.pk > 0).map((c) => c.name), ["date_et", "symbol", "kind", "mark_min"]);
  const r = read("mark", 585, { flags: [{ id: "flow-level", text: "Flow level 7,000" }] });
  const s = read("mark", 590, { stale: true, staleWhy: "the chain was 9 minutes old when read" });
  st.put(r); st.put(s); st.put(fail(595, "Option chain unavailable"));
  st.put({ ...r, levels: LV({ ceiling: 1 }) });
  assert.equal(st.has(MON, "$SPX", "mark", 585), true);
  assert.equal(st.has(MON, "$SPX", "mark", 600), false);
  const back = st.day(MON, "$SPX");
  assert.equal(back.length, 3);
  assert.deepEqual(back[0], r, "round trip, and the first read of a mark stands");
  assert.deepEqual(back[1], s, "the stale reason is kept");
  assert.deepEqual([back[2].state, back[2].reason, back[2].levels], ["chain_not_read", "Option chain unavailable", null]);
  const row = rowOfRead(r);
  assert.deepEqual(Object.keys(row), [...OPENING_READ_COLUMNS]);
  assert.equal(row.rules_version, OPENING_READ_RULES_VERSION);
  assert.deepEqual(JSON.parse(String(row.inputs_json)).regime.vix.value, 17.2);
  assert.deepEqual(readOfRow(row), r);
  assert.equal(st.lockedDays("$SPX")[0].dateEt, MON);
  const mem = memoryOpeningStore();
  mem.put(r); mem.put({ ...r, markMin: 585, levels: null });
  assert.deepEqual(mem.day(MON, "$SPX"), [r]);
  assert.equal(mem.keptIn, "memory");
  db.close();
});

test("the tick keeps the read due, once, and flags a check after the lock that moves a wall", async () => {
  const st = memoryOpeningStore();
  let calls = 0;
  const deps: OpeningReadDeps = {
    edition: "personal",
    forward: async () => { calls++; return { status: 503, body: { reason: "Option chain unavailable" } }; },
    chain: async () => ({ error: "x" }),
    quotes: async () => [],
  };
  const r1 = await openingTick(at(MON, 585, 10), deps, st);
  assert.deepEqual([r1!.kind, r1!.markMin, r1!.state, r1!.reason], ["mark", 585, "chain_not_read", "Option chain unavailable"]);
  assert.equal(await openingTick(at(MON, 586), deps, st), null, "already kept");
  assert.equal(calls, 1);
  assert.equal(r1!.inputs.regime.vix.reason, "Schwab returned no quotes (not connected or refused)");
});

test("a read takes the 0DTE map's levels as composed (no second gamma calculation), with volume and premium from the same chain", async () => {
  const T = at("2026-10-12", 9 * 60 + 45, 5);
  const chainOf = async (symbol: string, dte: number) => {
    const from = etDate(T);
    const ch = demoChain({ symbol, contractType: "ALL", strikeCount: 120, includeUnderlyingQuote: "true", fromDate: from, toDate: addDays(from, Math.max(dte, 1)) }, T);
    return { ...ch, source: "demo", asOfMs: T, ageMs: 0, servedFromCache: false, stale: false };
  };
  const fdeps = { getOptionChain: chainOf, getPriceHistory: async (symbol: string, periodType: string, period: number, frequencyType: string, frequency: number) => demoPriceHistory({ symbol, periodType, period, frequencyType, frequency, endDate: T }, T) };
  const fwd = await buildOdteForward("$SPX", T, fdeps as any);
  assert.equal(fwd.status, 200);
  const map = composeOdteMap(fwd.body as any, { edition: "personal" });
  const quote = (s: string) => { const q = demoQuote(s, T)?.quote; return q ? { symbol: s, last: q.lastPrice, prevClose: q.closePrice, quoteTimeMs: q.quoteTime, stale: false } : null; };
  const deps: OpeningReadDeps = { edition: "personal", forward: async () => fwd, chain: chainOf, quotes: async (syms) => syms.map(quote).filter((x): x is NonNullable<typeof x> => !!x) };
  const r = await takeOpeningRead("mark", 585, T, deps);
  assert.equal(r.state, "ok", r.reason ?? "");
  assert.deepEqual([r.levels!.ceiling, r.levels!.floor, r.levels!.turningPoint, r.levels!.magnet], [map.landmarks.wallAbove, map.landmarks.magnetBelow, map.landmarks.flip, map.landmarks.pin]);
  assert.equal(r.levels!.expiry, "2026-10-12");
  assert.equal(r.inputs.flow.state, "ok");
  assert.ok(r.inputs.flow.strikes > 10);
  assert.equal(r.inputs.regime.vix.state, "ok");
  assert.equal(r.inputs.regime.tenYear.state, "ok", "the sample market answers $TNX");
  assert.ok(r.inputs.regime.tenYear.value! > 2 && r.inputs.regime.tenYear.value! < 7);
  for (const f of r.flags) assert.ok(OPENING_READ_RULES.some((x) => x.id === f.id), f.id);
  // VIX and $TNX are asked of Schwab by those symbols, nothing else.
  const asked: string[][] = [];
  await readRegime({ quotes: async (s) => { asked.push(s); return []; } }, T);
  assert.deepEqual(asked, [["$VIX", "$TNX"]]);
});

// ── The chart ───────────────────────────────────────────────────────────────

test("the chart: the re-read's ceiling, floor and turning point replace the Today levels while it is in charge, nothing else moves", () => {
  const levels = [
    { kind: "callWall", name: "CALL WALL", price: 7040, label: "CALL WALL 7,040", tag: "CEILING", status: "held" as const },
    { kind: "putWall", name: "PUT WALL", price: 6960, label: "PUT WALL 6,960", tag: "FLOOR" },
    { kind: "dominantMag", name: "DOMINANT MAG", price: 7000, label: "DOMINANT MAG 7,000" },
  ];
  const v = view(marks(585), 586);
  const out = applyOpeningRead(levels, v, 7000);
  assert.deepEqual(out.map((l) => [l.kind, l.price, l.label]), [["callWall", 7050, "CALL WALL 7,050"], ["putWall", 6950, "PUT WALL 6,950"], ["dominantMag", 7000, "DOMINANT MAG 7,000"], ["zeroGamma", 6990, "ZERO-Γ FLIP 6,990"]]);
  assert.equal(out[0].note, "opening re-read 9:45 AM ET");
  assert.equal((out[0] as any).status, undefined, "the old held/broken status is not carried to a new price");
  assert.equal(levels[0].price, 7040, "the input is not changed");
  assert.equal(applyOpeningRead(levels, view([], 9 * 60), 7000), levels, "before 9:35: the pre-market map as it is");
  assert.equal(applyOpeningRead(levels, view([fail(575)], 576), 7000), levels, "chain not read with nothing read: unchanged");
  assert.equal(applyOpeningRead(levels, view(marks(600), 601), 7000)[0].note, "locked 10:00 AM ET");
});

// ── The demo edition's fixed examples (CI's layout check) ───────────────────

test("the demo examples: one per state, each the state it names, within the word budget, said to be an example", async () => {
  const { FIXTURE_STATES, openingFixture, fixtureDate } = await import("../../shared/openingReadFixture");
  assert.equal(fixtureDate("2026-12-12"), MON, "a Saturday uses Monday");
  assert.equal(fixtureDate(MON), MON);
  for (const s of FIXTURE_STATES) {
    const v = openingFixture(s, MON, { spot: 6930, ceiling: 6960, floor: 6900, turningPoint: 6920, magnet: 6930, strikeStep: 5 });
    const want = s === "context_missing" ? "rereading" : s;
    assert.equal(v.state, want, s);
    assert.equal(v.fixture, s);
    if (s === "context_missing") assert.deepEqual(v.contextMissing, ["VIX", "10-year yield"]);
    assert.ok(openingDetails(v).some((l) => /fixed example/.test(l)), s);
    const text = faceText(openingFace(v)) + " Details";
    assert.ok(wordCount(text) <= CARD_WORD_BUDGET, `${s}: ${wordCount(text)}: ${text}`);
    assert.doesNotMatch(text, BANNED);
  }
  assert.equal(openingFixture("moved", MON, null).moved!.ceiling![1] - openingFixture("moved", MON, null).moved!.ceiling![0], 50);
  // Served only in the demo edition.
  const src = readFileSync("server/openingRead.ts", "utf8");
  assert.match(src, /export async function getOpeningFixture[\s\S]{0,200}if \(editionFromEnv\(\) !== "demo"\) return null;/);
});
