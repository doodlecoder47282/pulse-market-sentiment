// The structures reader (shared/structures.ts), the per-read recorder (server/chainReads.ts), the contract chip and the
// house words of the flow screens (shared/flowRead.ts), and the heavy-strike split (shared/flowAlerts.ts).
// Owner, 2026-12-13: "we need to be able to read flow perfect spreads and all"; Dec 14, 2026: "Save every chain read".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  readStructures, legPrints, assembleStructures, breakEvens, stepMultiple, usualStep, shapeOf,
  structureHeader, legLines, netLine, deltaLine, oiChip, kindText, basisText, structureLine, structureDetailLines, structuresStateLine, eachText,
  STRUCTURE_RULES, STRUCTURE_LIMITS, CAVEATS, NOT_READ_LINE, BURST_MIN, BURST_AT_PRICE_0DTE,
  type LegPrint, type OiRecord, type Structure, type RawRead, type RawStep,
} from "../../shared/structures";
import {
  contractChip, strikeText, FLOW_BANNED, hasFlowBanned, flowBannedIn, sideOfTag, sideTypeLabel, SIDE_LABEL, largestKeys, repeatCounts, repeatTag,
  lastTradeText, whaleLabel, watchedKeys, watchKey, heavySteps, daysTo,
} from "../../shared/flowRead";
import { heavyStrikes } from "../../shared/flowAlerts";
import { initChainReads, recordReads, pruneChunk, pruneInChunks, firstIdFrom, readsFor, parseOcc, readsStats, CHAIN_READS_SQL, READ_MIN_ADDED, type Db } from "../../server/chainReads";
import { sampleActiveFlow, SAMPLE_STATES } from "../../server/activeFlowSample";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";

const WED = "2026-12-09", THU = "2026-12-10", FRI = "2026-12-11", DEC18 = "2026-12-18", JAN15 = "2027-01-15";
const T0 = etWallToEpochMs(WED, 14 * 60 + 32) + 7_000;
const STEP = Math.floor(T0 / 300_000) * 300_000;
let n = 0;
const P = (o: Partial<LegPrint>): LegPrint => ({
  occ: `X${++n}`, symbol: "SPY", expiry: DEC18, type: "C", strike: 730, basis: "step", at: STEP, step: STEP, tradeMs: T0,
  contracts: 1_210, price: 4.2, bid: 4.1, ask: 4.2, multiple: 8, delta: 0.55, spot: 728, ...o,
});
const atAsk = (price: number) => ({ price, bid: Math.round((price - 0.1) * 100) / 100, ask: price });
const atBid = (price: number) => ({ price, bid: price, ask: Math.round((price + 0.1) * 100) / 100 });
const between = (price: number) => ({ price, bid: Math.round((price - 0.1) * 100) / 100, ask: Math.round((price + 0.1) * 100) / 100 });
const read = (prints: LegPrint[], posted: Map<string, OiRecord[]> = new Map(), today = WED) => readStructures({ prints, posted, today });
const oiPair = (a: string, b: string, aRecs: OiRecord[], bRecs: OiRecord[]) => new Map<string, OiRecord[]>([[a, aRecs], [b, bRecs]]);

// ── Each structure ─────────────────────────────────────────────────────────────────────────────────────────────
test("vertical: two strikes of one expiry, opposite sides, burst, net inside the width; paid, width, break-even, delta", () => {
  const lo = P({ occ: "L", strike: 730, contracts: 1_210, ...atAsk(4.2), delta: 0.55 });
  const hi = P({ occ: "H", strike: 740, contracts: 1_190, ...atBid(1.1), tradeMs: T0 + 300, delta: 0.2 });
  const { rows } = read([lo, hi], oiPair("L", "H", [{ day: WED, oi: 1_000 }, { day: THU, oi: 2_100 }], [{ day: WED, oi: 500 }, { day: THU, oi: 1_600 }]), FRI);
  assert.equal(rows.length, 1);
  const s = rows[0];
  assert.equal(s.kind, "vertical"); assert.equal(s.sides, "opposite");
  assert.equal(s.net, 3.1); assert.equal(s.width, 10); assert.deepEqual(s.breakEven, [733.1]);
  assert.equal(s.size, 1_190); assert.equal(s.dollars, 3.1 * 1_190 * 100);
  assert.equal(s.delta, 0.35);
  assert.equal(s.oi, "rose"); assert.equal(s.face, true);
  // Burst 8x (1), 300 ms apart (1), sizes 1.7% apart (1), both quotes tight (1), open interest rose (2): 6 points, A.
  assert.equal(s.points, 6);
  assert.equal(structureHeader(s), "SPY 730/740C · Dec 18, 2026 · 1.2K each · inferred vertical · tier A");
  assert.deepEqual(legLines(s), ["730C at ask 1,210 @ 4.20", "740C at bid 1,190 @ 1.10"]);
  assert.equal(netLine(s), "paid 3.10 a share (~$369K); width 10.00; break-even 733.10");
  assert.equal(deltaLine(s), "net delta +0.35 a spread: gains as SPY rises");
  assert.equal(oiChip(s), "OI next day: both rose");
});

test("vertical, received: a put vertical with the higher strike at the bid; break-even under the higher strike", () => {
  const lo = P({ occ: "PL", type: "P", strike: 710, contracts: 760, ...atAsk(1.4), delta: -0.2 });
  const hi = P({ occ: "PH", type: "P", strike: 725, contracts: 800, ...atBid(2.9), tradeMs: T0 + 200, delta: -0.45 });
  // Posted on the trade's day, the next session not yet: pending (no posted figure at all would be "not read").
  const s = read([lo, hi], oiPair("PL", "PH", [{ day: WED, oi: 900 }], [{ day: WED, oi: 1_500 }])).rows[0];
  assert.equal(s.kind, "vertical"); assert.equal(s.net, -1.5);
  assert.deepEqual(s.breakEven, [723.5]);
  assert.match(netLine(s), /^received 1\.50 a share/);
  assert.equal(deltaLine(s), "net delta +0.25 a spread: gains as SPY rises");
  assert.equal(oiChip(s), "OI next day: pending");
});

test("calendar and diagonal: one type, two expiries, same strike (calendar) or within 5% (diagonal), opposite sides", () => {
  const near = P({ occ: "N", expiry: DEC18, strike: 740, contracts: 1_000, ...atBid(2.0), delta: 0.4 });
  const far = P({ occ: "F", expiry: JAN15, strike: 740, contracts: 980, ...atAsk(5.1), tradeMs: T0 + 600, delta: 0.45 });
  const c = read([near, far]).rows[0];
  assert.equal(c.kind, "calendar");
  assert.equal(c.net, 3.1);
  assert.deepEqual(c.breakEven, [], "two expiries: no single break-even");
  assert.match(netLine(c), /break-even depends on volatility/);
  // Burst (1), 600 ms apart (0), sizes 2% apart (1), quotes (1), open interest not read (0): 3 points, C.
  assert.equal(structureHeader(c), "SPY 740C · Dec 18 / Jan 15, 2027 · 980 each · inferred calendar · tier C");
  assert.equal(oiChip(c), "OI next day: not read");
  const d = read([P({ occ: "N2", expiry: DEC18, strike: 740, ...atBid(2.0) }), P({ occ: "F2", expiry: JAN15, strike: 750, ...atAsk(4.0), tradeMs: T0 + 400 })]).rows[0];
  assert.equal(d.kind, "diagonal");
});

test("straddle and strangle: call and put, one expiry, same side both legs (paid at the ask, received at the bid)", () => {
  const c = P({ occ: "SC", type: "C", strike: 735, contracts: 1_500, ...atAsk(5.0), delta: 0.52 });
  const p = P({ occ: "SP", type: "P", strike: 735, contracts: 1_480, ...atAsk(4.8), delta: -0.47, tradeMs: T0 + 200 });
  const s = read([c, p]).rows[0];
  assert.equal(s.kind, "straddle"); assert.equal(s.sides, "paid");
  assert.equal(s.net, 9.8); assert.deepEqual(s.breakEven, [725.2, 744.8]);
  assert.equal(deltaLine(s), "net delta +0.05 a pair: moves little with SPY at first; gains from a large move either way");
  const rc = P({ occ: "RC", type: "C", strike: 745, contracts: 900, ...atBid(1.2), delta: 0.25 });
  const rp = P({ occ: "RP", type: "P", strike: 715, contracts: 880, ...atBid(1.4), delta: -0.25, tradeMs: T0 + 900 });
  const g = read([rc, rp]).rows[0];
  assert.equal(g.kind, "strangle"); assert.equal(g.sides, "received"); assert.equal(g.net, -2.6);
  assert.deepEqual(g.breakEven, [712.4, 747.6]);
  assert.match(deltaLine(g), /gains if the price stays between the break-evens$/);
});

test("risk reversal: an out-of-the-money call and put of one expiry, opposite sides, sizes within a tenth", () => {
  const c = P({ occ: "RRC", type: "C", strike: 750, contracts: 2_000, ...atAsk(1.2), delta: 0.25 });
  const p = P({ occ: "RRP", type: "P", strike: 705, contracts: 1_950, ...atBid(1.35), delta: -0.22, tradeMs: T0 + 1_500 });
  const s = read([c, p]).rows[0];
  assert.equal(s.kind, "risk_reversal");
  assert.equal(s.net, -0.15);
  assert.equal(s.delta, 0.47);
  assert.equal(deltaLine(s), "net delta +0.47 a pair: gains as SPY rises");
  assert.deepEqual(s.breakEven, [704.85]);
});

test("roll: on the face only once the next day's open interest fell on the old leg and rose on the new, else Details", () => {
  const old = P({ occ: "OLD", expiry: DEC18, strike: 740, contracts: 1_000, ...atBid(2.0) });
  const nu = P({ occ: "NEW", expiry: JAN15, strike: 740, contracts: 980, ...atAsk(3.1), tradeMs: T0 + 600 });
  const conf = read([old, nu], oiPair("OLD", "NEW", [{ day: WED, oi: 6_000 }, { day: THU, oi: 5_100 }], [{ day: WED, oi: 1_000 }, { day: THU, oi: 1_950 }]), FRI).rows[0];
  assert.equal(conf.kind, "roll"); assert.deepEqual(conf.roll, { from: "OLD", to: "NEW" }); assert.equal(conf.face, true);
  assert.equal(kindText(conf), "inferred roll, OI confirmed");
  assert.equal(oiChip(conf), "OI next day: old leg fell, new leg rose");
  assert.match(structureHeader(conf), /^SPY 740C Dec 18 to 740C Jan 15, 2027 · 980 each · inferred roll, OI confirmed · tier [AB]$/);
  // Too small a move in open interest: not a confirmed roll (a calendar whose open interest was mixed, Details only).
  const weak = read([P({ ...old, occ: "O2" }), P({ ...nu, occ: "N3" })], oiPair("O2", "N3", [{ day: WED, oi: 6_000 }, { day: THU, oi: 5_900 }], [{ day: WED, oi: 1_000 }, { day: THU, oi: 1_100 }]), FRI).rows[0];
  assert.equal(weak.kind, "calendar"); assert.equal(weak.face, false);
  // Strikes far apart on one type: a roll candidate, Details until open interest confirms.
  const far = read([P({ occ: "A1", strike: 700, ...atBid(30) }), P({ occ: "A2", strike: 760, ...atAsk(1.0), tradeMs: T0 + 100 })]).rows[0];
  assert.equal(far.kind, "roll"); assert.equal(far.face, false); assert.equal(kindText(far), "inferred roll, OI not confirmed");
});

// ── False cases ────────────────────────────────────────────────────────────────────────────────────────────────
test("rejected: coincident adjacent SPY strikes without a burst; unequal sizes; the same side for a vertical; opposite sides for a straddle", () => {
  // Busy same-day contracts near the price trade in every step: matched by time and size, but no burst.
  const quiet = read([P({ occ: "Q1", strike: 728, multiple: 1.4 }), P({ occ: "Q2", strike: 729, multiple: 1.2, ...atBid(3.6), tradeMs: T0 + 100 })]);
  assert.equal(quiet.rows.length, 0); assert.equal(quiet.rejected[0].reason, "no_burst");
  // No usual step to compare with: the burst cannot be measured, so the pair is not read.
  assert.equal(read([P({ occ: "U1", multiple: null }), P({ occ: "U2", strike: 740, multiple: 9, ...atBid(1.1), tradeMs: T0 + 100 })]).rows.length, 0);
  const sizes = read([P({ occ: "S1", contracts: 1_000 }), P({ occ: "S2", strike: 740, contracts: 700, ...atBid(1.1), tradeMs: T0 + 100 })]);
  assert.equal(sizes.rows.length, 0); assert.equal(sizes.rejected[0].reason, "size");
  const same = read([P({ occ: "V1", ...atAsk(4.2) }), P({ occ: "V2", strike: 740, ...atAsk(1.1), tradeMs: T0 + 100 })]);
  assert.equal(same.rows.length, 0); assert.equal(same.rejected[0].reason, "same_side");
  const opp = read([P({ occ: "X1", type: "C", strike: 735, ...atAsk(5) }), P({ occ: "X2", type: "P", strike: 735, ...atBid(4.8), tradeMs: T0 + 100 })]);
  assert.equal(opp.rows.length, 0); assert.equal(opp.rejected[0].reason, "opposite_sides");
  // Too far apart in time.
  assert.equal(read([P({ occ: "T1" }), P({ occ: "T2", strike: 740, ...atBid(1.1), tradeMs: T0 + 2_500 })]).rows.length, 0);
  // A vertical's net outside its width is two separate prints.
  const wide = read([P({ occ: "W1", strike: 730, ...atAsk(14) }), P({ occ: "W2", strike: 740, ...atBid(1.1), tradeMs: T0 + 100 })]);
  assert.equal(wide.rows.length, 0); assert.equal(wide.rejected[0].reason, "net_outside_width");
  // A print with no trade time is never paired.
  assert.equal(read([P({ occ: "N1", tradeMs: null }), P({ occ: "N2", strike: 740, ...atBid(1.1), tradeMs: null })]).rows.length, 0);
});

test("a same-day straddle within 0.5% of the price needs a burst of ten times", () => {
  const today = WED;
  const c = P({ occ: "Z1", type: "C", strike: 728, expiry: today, ...atAsk(1.5), multiple: 7 });
  const p = P({ occ: "Z2", type: "P", strike: 728, expiry: today, ...atAsk(1.4), multiple: 7, tradeMs: T0 + 100 });
  const r = read([c, p], new Map(), today);
  assert.equal(r.rows.length, 0); assert.equal(r.rejected[0].reason, "at_price_0dte");
  assert.equal(read([{ ...c, multiple: BURST_AT_PRICE_0DTE }, { ...p, multiple: 11 }], new Map(), today).rows[0].kind, "straddle");
  assert.ok(BURST_MIN === 5 && BURST_AT_PRICE_0DTE === 10);
});

test("sides unclear: a leg between the bid and ask is drawn grey in Details only, never on the face", () => {
  const s = read([P({ occ: "B1", ...between(4.2) }), P({ occ: "B2", strike: 740, ...atBid(1.1), tradeMs: T0 + 100 })]).rows[0];
  assert.equal(s.sides, "unclear"); assert.equal(s.face, false); assert.equal(s.net, null);
  assert.equal(kindText(s), "inferred vertical, sides unclear");
  assert.equal(netLine(s), "net not known: sides unclear");
  assert.match(s.why!, /^sides unclear/);
});

// ── Tiers ──────────────────────────────────────────────────────────────────────────────────────────────────────
test("tiers: A needs the next day's open interest; points from burst, time gap, size match, quote quality and the same read", () => {
  const pair = (o: Partial<LegPrint>, q: Partial<LegPrint>) => [P({ occ: "TA", strike: 730, contracts: 1_200, ...atAsk(4.2), ...o }), P({ occ: "TB", strike: 740, contracts: 1_190, ...atBid(1.1), tradeMs: T0 + 300, ...q })];
  const rose = oiPair("TA", "TB", [{ day: WED, oi: 1_000 }, { day: THU, oi: 2_100 }], [{ day: WED, oi: 500 }, { day: THU, oi: 1_600 }]);
  // Burst 12x (2) + gap 300 ms (1) + sizes 0.8% (1) + quotes (1) + open interest rose (2) = 7: A.
  const a = read(pair({ multiple: 12 }, { multiple: 12 }), rose, FRI).rows[0];
  assert.equal(a.points, 7); assert.equal(a.tier, "A");
  // The same without the open interest (pending): 5, B. Never A without it.
  const b = read(pair({ multiple: 12 }, { multiple: 12 })).rows[0];
  assert.equal(b.points, 5); assert.equal(b.tier, "B");
  // A 5x burst, 1.5 s apart, sizes 9% apart, a wide quote: 1, C.
  const c = read(pair({ multiple: 5, contracts: 1_300 }, { multiple: 6, tradeMs: T0 + 1_500, bid: 0.5, ask: 1.1, price: 0.5 })).rows[0];
  assert.equal(c.points, 1); assert.equal(c.tier, "C");
  // Per read, both legs in the same chain read: one more point.
  const r1 = read(pair({ basis: "read", at: T0 + 2_000, multiple: 12 }, { basis: "read", at: T0 + 2_000, multiple: 12 })).rows[0];
  assert.equal(r1.sameRead, true); assert.equal(r1.points, 6); assert.equal(r1.tier, "B", "still B: A needs open interest");
});

// ── Per-read pairing (owner, Dec 14, 2026: "Save every chain read") ────────────────────────────────────────────
test("per read: legs paired by the read their volume rose in, size per read; adjacent strikes in one read without a size match are refused", () => {
  const R0 = T0 + 1_000;
  const hist = new Map<string, Array<{ step: number; vol: number }>>();
  const steps = (occ: string, vol: number) => hist.set(`${occ}|${WED}`, [1, 2, 3, 4].map((i) => ({ step: STEP - i * 900_000, vol: 150 })).concat([{ step: STEP, vol }]));
  for (const o of ["SPY261218C00730000", "SPY261218C00731000", "SPY261218C00740000"]) steps(o, 2_000);
  const rd = (occ: string, strike: number, added: number, px: { price: number; bid: number; ask: number }, tradeMs: number): RawRead =>
    ({ occ, read_ms: R0, expiry: DEC18, strike, side: "C", added, last: px.price, bid: px.bid, ask: px.ask, trade_ms: tradeMs, delta: 0.5, spot: 728 });
  // Two adjacent strikes rose in the same read, 1,200 and 450: not a size match, so not paired.
  const prints = legPrints({ symbol: "SPY", steps: [], reads: [rd("SPY261218C00730000", 730, 1_200, atAsk(4.2), T0), rd("SPY261218C00731000", 731, 450, atBid(3.6), T0 + 100)], history: hist });
  assert.ok(prints.every((p) => p.basis === "read" && p.at === R0));
  assert.equal(prints[0].multiple, 2_000 / 150, "the read's burst multiple is its five-minute step's");
  const r = read(prints);
  assert.equal(r.rows.length, 0); assert.equal(r.rejected[0].reason, "size");
  // The 730 and 740 rose in the same read by 1,200 and 1,190: paired by read, with the per-read sizes.
  const ok = read(legPrints({ symbol: "SPY", steps: [], reads: [rd("SPY261218C00730000", 730, 1_200, atAsk(4.2), T0), rd("SPY261218C00740000", 740, 1_190, atBid(1.1), T0 + 200)], history: hist })).rows[0];
  assert.equal(ok.basis, "read"); assert.equal(ok.sameRead, true); assert.equal(ok.size, 1_190);
  assert.equal(basisText(ok), "paired by chain read: both legs rose in the same read");
  // A day with no per-read rows falls back to the five-minute steps, and says so; a day with them uses only them.
  const st = (occ: string, strike: number, vol: number, px: { price: number; bid: number; ask: number }, tradeMs: number): RawStep => ({ occ, step: STEP, expiry: DEC18, strike, side: "C", vol, last: px.price, bid: px.bid, ask: px.ask, trade_ms: tradeMs, delta: 0.5, spot: 728 });
  const fb = read(legPrints({ symbol: "SPY", steps: [st("SPY261218C00730000", 730, 2_000, atAsk(4.2), T0), st("SPY261218C00740000", 740, 1_950, atBid(1.1), T0 + 200)], reads: [], history: hist })).rows[0];
  assert.equal(fb.basis, "step"); assert.equal(basisText(fb), "paired by five-minute step (no per-read rows for that day)");
  const both = legPrints({ symbol: "SPY", steps: [st("SPY261218C00730000", 730, 2_000, atAsk(4.2), T0)], reads: [rd("SPY261218C00740000", 740, 1_190, atBid(1.1), T0 + 200)], history: hist });
  assert.deepEqual(both.map((p) => p.basis), ["read"], "a day with per-read rows never mixes in its steps");
  // Mixed bases are never paired.
  assert.equal(read([P({ occ: "M1", basis: "read" }), P({ occ: "M2", strike: 740, ...atBid(1.1), tradeMs: T0 + 100 })]).rows.length, 0);
});

test("usual step and burst multiple: the median of the contract's other steps with volume; fewer than three is not measurable", () => {
  assert.equal(usualStep([100, 200, 300]), 200);
  assert.equal(usualStep([100, 200, 300, 400]), 250);
  assert.equal(usualStep([100, 200]), null);
  assert.equal(stepMultiple(1_000, [100, 200, 300]), 5);
  assert.equal(stepMultiple(1_000, [100, 0, 300]), null, "zero steps are not steps with volume");
});

test("break-evens from the payoff at expiry, for any one-expiry pair", () => {
  const leg = (type: "C" | "P", strike: number, price: number) => ({ occ: "x", type, strike, expiry: DEC18, contracts: 1, price, side: "ask" as const, multiple: 5, delta: null, oi: { before: null, next: null, change: null } });
  assert.deepEqual(breakEvens([leg("C", 730, 4.2), leg("C", 740, 1.1)], [1, -1]), [733.1]);
  assert.deepEqual(breakEvens([leg("C", 100, 3), leg("P", 100, 2)], [1, 1]), [95, 105]);
  assert.deepEqual(breakEvens([leg("C", 100, 3), leg("P", 100, 2)], [-1, -1]), [95, 105], "received: the same points");
});

// ── The sample and the view ────────────────────────────────────────────────────────────────────────────────────
test("the sample edition: one of each named kind, the near miss unpaired, states kept apart; every row says inferred and a tier", () => {
  const NOW = etWallToEpochMs(FRI, 11 * 60);
  for (const sym of ["SPY", "NVDA", "SPX"]) {
    const v = sampleActiveFlow(sym, "sample", NOW).structures;
    assert.equal(v.state, "ok", sym);
    for (const r of v.rows) { assert.match(structureHeader(r), / · inferred [A-Za-z ,]+ · tier [ABC]$/, structureHeader(r)); assert.ok(structureLine(r).includes("inferred")); }
  }
  assert.equal(sampleActiveFlow("SPY", "none", NOW).structures.state, "none");
  assert.equal(sampleActiveFlow("SPY", "not_read", NOW).structures.state, "not_read");
  assert.equal(sampleActiveFlow("SPY", "not_scanned", NOW).structures.state, "not_read");
  const nr = assembleStructures({ symbol: "SPY", nowMs: NOW, windowDays: 7, state: "ok", steps: [], reads: [], stepsRead: 0, readsRead: 0, posted: new Map() });
  assert.equal(structuresStateLine(nr), "Structures not read (no chain read for SPY in the last 7 days: nothing on the desk read its option chain during a session).");
});

test("Details say what can and cannot be known, and the caveat for each kind", () => {
  const v = sampleActiveFlow("SPY", "sample", etWallToEpochMs(FRI, 11 * 60)).structures;
  const d = structureDetailLines(v).join("\n");
  assert.match(d, /no option trade-by-trade record/);
  assert.match(d, /Size is the volume added in one chain read/);
  assert.match(d, /Open or close is known only from the next session's posted open interest/);
  assert.match(d, /no exchange or condition codes/);
  for (const k of ["vertical", "straddle", "risk_reversal", "roll"] as const) assert.ok(d.includes(CAVEATS[k]), k);
  assert.ok(d.includes(NOT_READ_LINE));
  assert.ok(STRUCTURE_RULES.length >= 6 && STRUCTURE_LIMITS.length >= 4);
});

// ── The contract chip and the shared words ─────────────────────────────────────────────────────────────────────
test("contract chip: \"740C · Dec 14, 2026 · 0DTE\", at the price within 0.5%, today when it expires today, watching from Tracked signals", () => {
  const c = contractChip({ type: "C", strike: 740, expiry: "2026-12-14", today: "2026-12-14", spot: 738, watching: true });
  assert.equal(c.text, "740C · Dec 14, 2026 · 0DTE");
  assert.equal(c.textShort, "740C · Dec 14 · 0DTE");
  assert.equal(c.atPrice, true); assert.equal(c.today, true); assert.equal(c.watching, true);
  assert.match(c.aria, /^740 call, expires Dec 14, 2026, 0DTE, at the price, expires today, watching$/);
  const p = contractChip({ type: "P", strike: 552.5, expiry: "2027-01-15", today: "2026-12-14", spot: 600 });
  assert.equal(p.text, "552.5P · Jan 15, 2027 · 32DTE"); assert.equal(p.atPrice, false); assert.equal(p.today, false);
  assert.equal(contractChip({ type: "C", strike: 101.25, expiry: "2026-12-11", today: "2026-12-14" }).dte, "expired");
  assert.equal(contractChip({ type: "C", strike: 700, expiry: "2026-12-18", today: "2026-12-14", spot: null }).atPrice, false, "no price: no at-price mark");
  assert.equal(daysTo("2026-12-18", "2026-12-14"), 4);
  const tracked = { groups: [{ items: [{ id: "unusual-flow:SPY:C:740:2026-12-14", status: "OPEN" }, { id: "flow-alert:SPY:P:552.5:2027-01-15", status: "CLOSED" }] }] };
  const w = watchedKeys(tracked);
  assert.ok(w.has(watchKey("SPY", "C", 740, "2026-12-14")));
  assert.ok(!w.has(watchKey("SPY", "P", 552.5, "2027-01-15")), "a closed track is not watching");
});

test("strikes are never rounded to a whole number: 552.5 stays 552.5 (heavy strike, chip, overlay label)", () => {
  assert.equal(strikeText(552.5), "552.5"); assert.equal(strikeText(740), "740"); assert.equal(strikeText(101.25), "101.25");
  const call = { "2026-12-18:4": { "552.5": [{ totalVolume: 1_500 }], "555.0": [{ totalVolume: 100 }] }, "2027-01-15:32": { "552.5": [{ totalVolume: 900 }] } };
  const put = { "2026-12-18:4": { "552.5": [{ totalVolume: 1_200 }] }, "2026-12-24:10": { "552.5": [{ totalVolume: 400 }] } };
  const h = heavyStrikes(call, put);
  assert.equal(h.length, 1);
  assert.equal(h[0].strike, 552.5); assert.equal(h[0].total, 4_000);
  assert.deepEqual(h[0].split, { call: 2_400, put: 1_600, expiries: [{ expiry: "2026-12-18", volume: 2_700 }, { expiry: "2027-01-15", volume: 900 }] });
  assert.equal(whaleLabel("$2.6M", "P", 552.5, "2026-12-14"), "$2.6M 552.5P Dec 14");
  // The panel draws the strike with strikeText, never toFixed(0).
  const panel = readFileSync("client/src/components/FlowAlertsPanel.tsx", "utf8");
  assert.ok(!/alert\.strike\.toFixed\(0\)/.test(panel));
  assert.match(panel, /Heavy strike, all expiries/);
});

test("side words: at ask, at bid, between, no quote; call and put labels in place of lean words; size tags", () => {
  assert.equal(sideOfTag("ABOVE_ASK"), "ask"); assert.equal(sideOfTag("AT_BID"), "bid"); assert.equal(sideOfTag("MID"), "between"); assert.equal(sideOfTag("MID", false), "noquote");
  assert.deepEqual(SIDE_LABEL, { ask: "at ask", bid: "at bid", between: "between", noquote: "no quote" });
  assert.equal(sideTypeLabel("C", "ask"), "call at ask"); assert.equal(sideTypeLabel("P", "ask"), "put at ask"); assert.equal(sideTypeLabel("P", "noquote"), "put, no quote");
  const rows = [{ k: "a", v: 5 }, { k: "b", v: 9 }, { k: "c", v: 1 }, { k: "d", v: 7 }, { k: "a", v: 2 }];
  assert.deepEqual([...largestKeys(rows, (r) => r.k, (r) => r.v, 3)].sort(), ["a", "b", "d"]);
  assert.equal(repeatCounts(rows, (r) => r.k).get("a"), 2);
  assert.equal(repeatTag(3), "×3 today"); assert.equal(repeatTag(1), null);
  assert.equal(heavySteps([{ volume: 1_000 }, { volume: 999 }, { volume: 4_000 }]), 2);
  const read = etWallToEpochMs(WED, 15 * 60);
  assert.equal(lastTradeText(etWallToEpochMs(WED, 14 * 60 + 41), read), "2:41 PM");
  assert.equal(lastTradeText(etWallToEpochMs("2026-12-08", 15 * 60 + 59), read), "Dec 8, 3:59 PM");
  assert.equal(lastTradeText(null, read), "n/a");
  assert.equal(eachText(1_190), "1.2K each"); assert.equal(eachText(760), "760 each");
});

// ── House words over every label ───────────────────────────────────────────────────────────────────────────────
test("house words: no buy, sell, take, will, target or bias (any form) in any flow label, structure line or flow screen string", () => {
  for (const w of ["buy", "Bought", "selling", "Sold", "take", "took", "will", "target", "targeted", "bias", "biased", "sales"]) assert.ok(hasFlowBanned(w), w);
  for (const ok of ["at ask", "fading", "call at ask", "inferred vertical", "gains as SPY rises", "Wilson"]) assert.ok(!hasFlowBanned(ok), ok);
  const all: string[] = [...STRUCTURE_LIMITS, ...STRUCTURE_RULES.flatMap((r) => [r.text, r.value]), ...Object.values(CAVEATS), NOT_READ_LINE, ...Object.values(SIDE_LABEL)];
  const NOW = etWallToEpochMs(FRI, 11 * 60);
  for (const sym of ["SPY", "NVDA", "SPX"]) for (const st of SAMPLE_STATES) {
    const v = sampleActiveFlow(sym, st, NOW).structures;
    all.push(...structureDetailLines(v), structuresStateLine(v) ?? "");
    for (const r of v.rows) all.push(structureHeader(r), ...legLines(r), netLine(r), deltaLine(r), oiChip(r), basisText(r), kindText(r), structureLine(r), r.why ?? "");
  }
  for (const t of ["C", "P"] as const) for (const s of ["ask", "bid", "between", "noquote"] as const) all.push(sideTypeLabel(t, s));
  assert.deepEqual(all.filter(hasFlowBanned), []);
  // Every flow screen's own strings (comments stripped; identifiers such as "buyVol" are not words on screen).
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const files = [
    "client/src/components/UnusualFlowPanel.tsx", "client/src/components/TickerFlowCard.tsx", "client/src/components/WhaleFlowPanel.tsx",
    "client/src/components/FlowAlertsPanel.tsx", "client/src/components/ActiveFlowSection.tsx", "client/src/components/flow/StructuresList.tsx",
    "client/src/components/flow/FlowBits.tsx", "client/src/components/panels/StructuresPanel.tsx", "client/src/components/panels/PremiumCard.tsx",
    "client/src/components/panels/ContractChartPanel.tsx", "client/src/components/ContractBuildList.tsx", "client/src/components/FlowPanel.tsx",
    "client/src/components/flow/LongDated.tsx", "client/src/components/flow/CallPutChart.tsx", "client/src/components/panels/LongDatedPanel.tsx",
    "shared/longFlow.ts", "shared/worthALook.ts", "shared/flowChart.ts", "shared/flowFeed.ts", "server/longFlowSample.ts",
    "shared/structures.ts", "shared/flowRead.ts", "shared/oiFollowThrough.ts", "shared/whaleWords.ts",
  ];
  const ident = /^["'`](buy|sell|sell_inferred|buyVol|sellVol|sellVolNeg)["'`]$/;
  for (const f of files) {
    const lits = strip(readFileSync(f, "utf8")).match(/"[^"\n]*"|`[^`]*`|>[^<>{}\n]+</g) ?? [];
    const hits = lits.filter((l) => !ident.test(l) && hasFlowBanned(l.replace(/\$\{[^}]*\}/g, "")) && !/url\(#|Grad|-grad"|grad\)/.test(l));
    assert.deepEqual(hits, [], f);
  }
  assert.deepEqual(flowBannedIn("we will take it"), ["will", "take"]);
  assert.ok(FLOW_BANNED.test("Target"));
});

test("one call/put colour everywhere: no green and red for calls and puts on the flow cards", () => {
  const files = ["client/src/components/UnusualFlowPanel.tsx", "client/src/components/TickerFlowCard.tsx", "client/src/components/TickerHeatmapCard.tsx", "client/src/components/ContractBuildList.tsx"];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    assert.ok(!/type === "C" \? "[^"]*(emerald|green|sky)[^"]*" : "[^"]*(rose|red)/.test(src), `${f}: call/put in green/red`);
    // Calls and puts by name in green or red (rose stays only for a failed read, "not read").
    assert.ok(!/(Calls?|Puts?)[^\n]{0,40}(emerald|rose)-[0-9]|(emerald|rose)-[0-9][^\n]{0,60}>\s*(CALL|PUT|C|P)\b/.test(src), `${f}: a call or put in green or red`);
  }
  assert.match(readFileSync("client/src/components/TickerHeatmapCard.tsx", "utf8"), /rgba\(217,119,6,/, "the heat map's put cells are amber");
  const css = readFileSync("client/src/components/flow/flow.css", "utf8");
  for (const t of ["--bc-ask", "--bc-bid", "--bc-between"]) assert.ok(css.includes(t), t);
  assert.match(readFileSync("client/src/components/OdteContractChart.tsx", "utf8"), /fill=\{ASK_HEX\}[\s\S]*fill=\{BID_HEX\}/, "contract chart volume in the side pair");
});

// ── The per-read recorder ──────────────────────────────────────────────────────────────────────────────────────
async function memDb(): Promise<Db> {
  try { const D = createRequire(import.meta.url)("better-sqlite3"); return new D(":memory:"); }
  catch { const { DatabaseSync } = await import("node:sqlite" as string); return new DatabaseSync(":memory:") as unknown as Db; }
}
const OCC = "SPY261218C00740000";
const delta = (occ: string, added: number, cum: number) => ({ occ, added, cum, last: 4.2, bid: 4.1, ask: 4.2, tradeMs: T0, delta: 0.512 });

test("recorder: the migration is idempotent; the table and both indexes are made together", async () => {
  const db = await memDb();
  assert.equal(initChainReads(db), true);
  assert.equal(initChainReads(db), true, "a second run changes nothing and does not fail");
  const idx = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'contract_reads'").all() as Array<{ name: string }>).map((r) => r.name).sort();
  assert.deepEqual(idx, ["idx_contract_reads_occ_read", "idx_contract_reads_symbol_read"]);
  assert.equal(CHAIN_READS_SQL.length, 3);
});

test("recorder: one read is one transaction; only rises are kept; a read stored twice is kept once; prices in cents", async () => {
  const db = await memDb(); initChainReads(db);
  const n = recordReads(db, "SPY", T0, 728.15, [delta(OCC, 1_200, 5_000), delta("SPY261218C00730000", 0, 900), delta("SPY261218P00720000", 300, 1_800)]);
  assert.equal(n, 2, "the contract that did not rise is not stored");
  assert.equal(recordReads(db, "SPY", T0 + 5_000, 728.2, [delta(OCC, READ_MIN_ADDED - 1, 5_049)]), 0, "a read that added under the floor is left to the five-minute steps");
  assert.equal(recordReads(db, "SPY", T0, 728.15, [delta(OCC, 1_200, 5_000)]), 0, "the same read again: ignored");
  assert.equal(recordReads(db, "SPY", T0 + 30_000, 728.2, []), 0);
  const r = readsFor(db, "SPY", T0 - 1, 250);
  assert.equal(r.readsRead, 1);
  assert.equal(r.reads.length, 2);
  const row = r.reads.find((x) => x.occ === OCC)!;
  assert.deepEqual({ expiry: row.expiry, strike: row.strike, side: row.side, added: row.added, last: row.last, delta: row.delta, spot: row.spot }, { expiry: "2026-12-18", strike: 740, side: "C", added: 1_200, last: 4.2, delta: 0.512, spot: 728.15 });
  assert.equal(readsFor(db, "SPY", T0 - 1, 500).reads.length, 1, "the floor applies to the read's own size");
  // A failed insert rolls the whole read back: none of its rows is kept.
  const failing: Db = { exec: (q: string) => db.exec(q), prepare: (q: string) => { const st = db.prepare(q); let c = 0; return { run: (...a: unknown[]) => { if (++c === 2) throw new Error("disk full (test)"); return st.run(...a); }, all: (...a: unknown[]) => st.all(...a), get: (...a: unknown[]) => st.get(...a) }; } };
  assert.throws(() => recordReads(failing, "SPY", T0 + 60_000, 1, [delta(OCC, 100, 5_100), delta("SPY261218P00720000", 120, 1_920)]), /disk full/);
  assert.equal(readsFor(db, "SPY", T0 + 59_000, 1).reads.length, 0, "rolled back");
  assert.deepEqual(parseOcc("SPXW261218P05500000"), { root: "SPXW", expiry: "2026-12-18", type: "P", strike: 5500 });
  assert.equal(parseOcc("nope"), null);
  assert.deepEqual(readsStats(db), { rows: 2, reads: 1 });
});

test("recorder: pruning goes in chunks by row id, oldest first, and never touches a row at or after the cutoff", async () => {
  const db = await memDb(); initChainReads(db);
  const day = 86_400_000;
  for (let i = 0; i < 30; i++) recordReads(db, "SPY", T0 - (30 - i) * day, 700, [delta(OCC, 300, 300 * (i + 1)), delta("SPY261218P00720000", 260, 260 * (i + 1))]);
  const cutoff = T0 - 10 * day;
  const first = firstIdFrom(db, cutoff)!;
  assert.equal(Number((db.prepare("SELECT read_ms FROM contract_reads WHERE id = ?").get(first) as { read_ms: number }).read_ms) >= cutoff, true);
  assert.equal(pruneChunk(db, cutoff, 7), 7, "one chunk");
  let total = 7, k;
  while ((k = pruneChunk(db, cutoff, 7)) > 0) total += k;
  assert.equal(total, 40, "20 old reads, two rows each");
  assert.equal(Number((db.prepare("SELECT COUNT(*) AS n FROM contract_reads WHERE read_ms < ?").get(cutoff) as { n: number }).n), 0);
  assert.equal(Number((db.prepare("SELECT COUNT(*) AS n FROM contract_reads").get() as { n: number }).n), 20);
  // The scheduled form: chunks with a pause, the total handed back.
  const db2 = await memDb(); initChainReads(db2);
  for (let i = 0; i < 12; i++) recordReads(db2, "QQQ", T0 - (12 - i) * day, 500, [delta("QQQ261218C00500000", 300, 300 * (i + 1))]);
  const got = await new Promise<number>((res) => pruneInChunks(db2, T0 - 5 * day, res, 0));
  assert.equal(got, 7);
});

test("the recorder is wired with no extra Schwab request: the chain observer's reads, flow-scan tickers, a quiet-time chunked prune", () => {
  const cv = readFileSync("server/contractVolume.ts", "utf8");
  assert.match(cv, /if \(readsReady && onFlowScan\(symbol\)\)/);
  assert.match(cv, /recordReads\(sqlite as unknown as Db, symbol, asOfMs, spot, steps\.filter\(\(x\) => x\.volume > 0\)/);
  assert.match(cv, /premiumIndexQuietTime\(Date\.now\(\)\)\) \{ setTimeout\(run, 10 \* 60_000\)/);
  assert.ok(!/getOptionChain/.test(readFileSync("server/chainReads.ts", "utf8")));
  // The Structures panel is registered once and reads no chain of its own.
  const wp = readFileSync("shared/workspacePanels.ts", "utf8");
  assert.equal((wp.match(/P\("flow-structures"/g) ?? []).length, 1);
  assert.match(wp, /P\("flow-structures", "Structures", "board", false,/);
  assert.equal((readFileSync("client/src/workspace/registry.tsx", "utf8").match(/"flow-structures": panel\(/g) ?? []).length, 1);
});
