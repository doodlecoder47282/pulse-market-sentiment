// The Chart tab's Active Flow section (owner, 2026-12-13): %LEFT, the OI-pending rule, the proven-side P&L, the
// structures block (shared/structures.ts; its own tests are tests/quant/flow-structures.test.ts), the inferred dark pool levels, FINRA's file and weekly formats, the house words on
// every string, and each state kept apart from the others.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  readOi, printSide, markOf, pnlProven, pnlPct, pnlWhy, darkPoolLevels, typicalPrice, expectedFinraDay,
  alertLine, whaleLine, headerLine, whaleStateLine, whalesCardChips, darkStateChip, weeklyChip,
  detailLines, leftCell, leftFull, oiCell, markCell, pnlCell, sideText, sideFull, hasBannedWord,
  finraSymbol, darkStateText, ruleLine, DARK_FACE_NOTE, WHALE_KEY, expiryNote, closedText, darkBasisLine, levelDays, dateRange,
  LEGEND_FACE, WHALE_LEGEND_FACE, DARK_HOW, DARK_SOURCES, RULE_LINES, OPENING_SHARE_MIN, STALE_QUOTE_MS,
  type ActiveFlowResponse, type OiRead,
} from "../../shared/activeFlow";
import { structureLine, structuresStateLine, structureHeader, legLines, netLine, deltaLine, oiChip } from "../../shared/structures";
import { isExpired, assembleActiveFlow, type AssembleInput } from "../../shared/activeFlowAssemble";
import { sampleActiveFlow, SAMPLE_STATES } from "../../server/activeFlowSample";
import { parseFinraDaily, weeklyFromRows, weeklyNotConnected } from "../../server/finraParse";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";

// Wednesday, December 9, 2026 and the sessions around it.
const MON = "2026-12-07", TUE = "2026-12-08", WED = "2026-12-09", THU = "2026-12-10", FRI = "2026-12-11";

// ── %LEFT ──────────────────────────────────────────────────────────────────────────────────────────────────────
test("%LEFT: the share of what opened (next session's rise, at most the day volume) still above the whale-day start", () => {
  const r = readOi({ whaleDay: TUE, today: THU, dayVolume: 10_000, records: [{ day: TUE, oi: 1_200 }, { day: WED, oi: 9_800 }, { day: THU, oi: 7_400 }] });
  assert.equal(r.state, "open");
  assert.equal(r.before, 1_200); assert.equal(r.next, 9_800); assert.equal(r.now, 7_400);
  assert.equal(r.opened, 8_600);
  assert.equal(r.left, 6_200);
  assert.ok(Math.abs((r.pct ?? 0) - 6_200 / 8_600) < 1e-9);
  assert.equal(r.confirmed, true, "8,600 of 10,000 is at least half");
  assert.equal(leftCell(r), "72%");
  assert.equal(leftFull(r), "72% of 8,600 opened", "the rate carries its base in Details and Copy");
  // The rise is capped at the day volume: others opening the same contract do not raise the whale's share.
  const cap = readOi({ whaleDay: TUE, today: THU, dayVolume: 5_000, records: [{ day: TUE, oi: 0 }, { day: WED, oi: 9_000 }, { day: THU, oi: 9_000 }] });
  assert.equal(cap.opened, 5_000); assert.equal(cap.left, 5_000); assert.equal(cap.pct, 1);
  // Back to or under the start: closed (grey), 0%.
  const closed = readOi({ whaleDay: TUE, today: THU, dayVolume: 6_500, records: [{ day: TUE, oi: 500 }, { day: WED, oi: 6_500 }, { day: THU, oi: 400 }] });
  assert.equal(closed.state, "closed"); assert.equal(closed.left, 0); assert.equal(closed.pct, 0); assert.equal(leftCell(closed), "0%");
  // A closed position has no P&L: its exit price is not known, and today's mark is not it.
  assert.equal(pnlProven("ask", closed), false);
  assert.equal(pnlWhy("ask", closed), "closed, exit price unknown");
  // No rise: the volume did not show as new positions.
  const flat = readOi({ whaleDay: TUE, today: THU, dayVolume: 9_100, records: [{ day: TUE, oi: 3_000 }, { day: WED, oi: 2_900 }] });
  assert.equal(flat.state, "no_rise"); assert.equal(flat.confirmed, false); assert.equal(leftCell(flat), "no rise");
  // A small rise next to a large day volume is counted, but not confirmed as the opening.
  const thin = readOi({ whaleDay: TUE, today: THU, dayVolume: 10_000, records: [{ day: TUE, oi: 1_000 }, { day: WED, oi: 3_000 }] });
  assert.equal(thin.state, "open"); assert.equal(thin.opened, 2_000); assert.equal(thin.confirmed, false);
  assert.ok(2_000 < OPENING_SHARE_MIN * 10_000);
  // Unknown day volume: the whole rise counts as opened, never confirmed.
  const unk = readOi({ whaleDay: TUE, today: THU, dayVolume: null, records: [{ day: TUE, oi: 100 }, { day: WED, oi: 4_100 }] });
  assert.equal(unk.opened, 4_000); assert.equal(unk.confirmed, false);
  // No posted read of the whale's day: the chain's figure at the flag is the start, and it says so.
  const scan = readOi({ whaleDay: TUE, today: THU, dayVolume: 4_000, records: [{ day: WED, oi: 4_500 }], scanOi: 600 });
  assert.equal(scan.before, 600); assert.equal(scan.startFromScan, true); assert.equal(scan.opened, 3_900);
});

// ── OI pending ─────────────────────────────────────────────────────────────────────────────────────────────────
test("OI pending: until the session after the whale's has passed; after it a missing figure is not read, never none", () => {
  // Flagged Wednesday: Thursday morning posts it. On Wednesday and Thursday it is pending.
  for (const today of [WED, THU]) {
    const r = readOi({ whaleDay: WED, today, dayVolume: 6_000, records: [{ day: WED, oi: 640 }] });
    assert.equal(r.state, "pending", today);
    assert.equal(oiCell(r), "OI pend"); assert.equal(leftCell(r), "OI pend");
  }
  // Friday with still no Thursday figure: not read.
  const late = readOi({ whaleDay: WED, today: FRI, dayVolume: 6_000, records: [{ day: WED, oi: 640 }] });
  assert.equal(late.state, "not_read"); assert.equal(oiCell(late), "OI not read");
  // Flagged Friday: the next session is Monday, so it is pending across the weekend.
  const wk = readOi({ whaleDay: FRI, today: "2026-12-13", dayVolume: 6_000, records: [] });
  assert.equal(wk.state, "pending");
  // A figure from before the whale's day is not a next-session figure.
  const old = readOi({ whaleDay: WED, today: WED, dayVolume: 6_000, records: [{ day: MON, oi: 5_000 }, { day: TUE, oi: 5_000 }] });
  assert.equal(old.state, "pending");
  // The next figure exists but no start figure at all: not read.
  const noStart = readOi({ whaleDay: WED, today: FRI, dayVolume: 6_000, records: [{ day: THU, oi: 7_000 }] });
  assert.equal(noStart.state, "not_read");
});

// ── P&L only when proven ───────────────────────────────────────────────────────────────────────────────────────
test("P&L: shown only for the ask or bid side with open interest confirming an opening; otherwise —, with the reason", () => {
  const open: OiRead = readOi({ whaleDay: TUE, today: THU, dayVolume: 10_000, records: [{ day: TUE, oi: 1_200 }, { day: WED, oi: 9_800 }, { day: THU, oi: 7_400 }] });
  const pend: OiRead = readOi({ whaleDay: WED, today: WED, dayVolume: 10_000, records: [] });
  const thin: OiRead = readOi({ whaleDay: TUE, today: THU, dayVolume: 10_000, records: [{ day: TUE, oi: 1_000 }, { day: WED, oi: 3_000 }] });
  const flat: OiRead = readOi({ whaleDay: TUE, today: THU, dayVolume: 10_000, records: [{ day: TUE, oi: 3_000 }, { day: WED, oi: 2_000 }] });
  assert.equal(pnlProven("ask", open), true);
  assert.equal(pnlProven("bid", open), true);
  assert.equal(pnlProven("between", open), false); assert.equal(pnlWhy("between", open), "print side not clear");
  assert.equal(pnlProven("noquote", open), false);
  assert.equal(pnlProven("ask", pend), false); assert.equal(pnlWhy("ask", pend), "open interest not posted yet");
  assert.equal(pnlProven("ask", thin), false); assert.equal(pnlWhy("ask", thin), "open interest rose less than half the day volume");
  assert.equal(pnlProven("ask", flat), false); assert.equal(pnlWhy("ask", flat), "open interest did not rise");
  // The ask side gains as the price rises; the bid side as it falls.
  assert.ok(Math.abs(pnlPct("ask", 4, 5)! - 0.25) < 1e-12);
  assert.ok(Math.abs(pnlPct("bid", 4, 5)! + 0.25) < 1e-12);
  assert.equal(pnlPct("between", 4, 5), null);
  assert.equal(pnlPct("ask", null, 5), null);
  assert.equal(pnlPct("ask", 4, null), null);
});

test("print side from the existing classifier: attributed share first, else the last print", () => {
  assert.deepEqual(printSide("AT_ASK", "$4.31M premium • ask side: 82% of 9,850 attributed contracts printed at the ask (estimate: ...)"), { side: "ask", pct: 82, n: 9850, basis: "attributed" });
  assert.equal(printSide("MID", "50% of 7,700 attributed contracts printed at the ask").side, "between");
  // Under 55% at the ask is not the ask side; the rest is bid and mid together, so it is never called the bid side.
  assert.equal(printSide("AT_BID", "30% of 7,700 attributed contracts printed at the ask").side, "between");
  assert.deepEqual(printSide("ABOVE_ASK", "AT_ASK last print"), { side: "ask", pct: null, n: null, basis: "last_print" });
  assert.equal(printSide("BELOW_BID", "").side, "bid");
  assert.equal(printSide("", "").side, "noquote", "one set of side words: at ask, at bid, between, no quote (shared/printSide.ts)");
  assert.equal(sideText("ask", 82), "at ask 82%");
  assert.equal(sideText("between", 30), "at ask 30%");
  assert.equal(sideText("bid", null), "at bid (last)");
  assert.equal(sideText("noquote", null), "no quote");
  assert.equal(sideFull("ask", 91, 9850), "at ask 91% of 9,850 contracts");
  assert.equal(sideFull("between", 30, 7700), "at ask 30% of 7,700 contracts (not the ask side)");
});

test("mark: the live mid when quoted, else the last trade marked ~; stale only in session after ten minutes", () => {
  const now = Date.parse("2026-12-09T17:00:00Z");
  const mid = markOf({ bid: 5.1, ask: 5.3, last: 5.0, quoteAt: now - 60_000 }, now, true);
  assert.equal(mid.basis, "mid"); assert.ok(Math.abs(mid.value! - 5.2) < 1e-12); assert.equal(mid.approx, false); assert.equal(markCell(mid), "5.20");
  const last = markOf({ bid: null, ask: null, last: 3.42, lastAt: now - 60_000 }, now, true);
  assert.equal(last.approx, true); assert.equal(markCell(last), "~3.42");
  const oneSided = markOf({ bid: 0, ask: 3.5, last: 3.3 }, now, true);
  assert.equal(oneSided.basis, "last");
  const stale = markOf({ bid: 1, ask: 1.2, quoteAt: now - STALE_QUOTE_MS - 1 }, now, true);
  assert.equal(stale.stale, true);
  assert.equal(markOf({ bid: 1, ask: 1.2, quoteAt: now - STALE_QUOTE_MS - 1 }, now, false).stale, false, "outside the session a closing quote is not stale");
  assert.equal(markCell(markOf({}, now, true)), "n/a");
});

// ── Structures in the reply ───────────────────────────────────────────────────────────────────────────────────
test("structures block: read from posted open interest only (poi, contract_oi_next), never prev_oi; steps are distinct steps", () => {
  const cv = readFileSync("server/contractVolume.ts", "utf8");
  assert.match(cv, /poi: oiPosted && !c\.oiHeld && c\.openInterest != null/);
  const fn = cv.slice(cv.indexOf("export function postedOiFor"));
  assert.ok(!/prev_oi/.test(fn.slice(fn.indexOf("{"))), "postedOiFor never reads prev_oi");
  assert.match(cv, /SELECT COUNT\(\*\) AS n FROM \(SELECT DISTINCT day, step FROM contract_vol_5m/, "steps read are distinct five-minute steps, not contract rows");
});

// ── Dark pool levels ───────────────────────────────────────────────────────────────────────────────────────────
test("dark pool levels: heaviest off-exchange days grouped within half a percent, dollar-weighted typical price, top three", () => {
  const day = (d: string, vol: number, h: number, l: number, c: number) => ({ day: d, offExVolume: vol, high: h, low: l, close: c });
  const days = [
    day("2026-11-20", 40e6, 101, 99, 100),     // tp 100
    day("2026-11-23", 30e6, 100.6, 99.8, 100.3), // tp 100.233 (within 0.5% of 100)
    day("2026-11-24", 10e6, 106, 104, 105),    // tp 105
    day("2026-11-25", 25e6, 111, 109, 110),    // tp 110
    day("2026-11-27", 5e6, 121, 119, 120),     // tp 120
    day("2026-11-30", 0, 131, 129, 130),       // no volume: left out
    { day: "2026-12-01", offExVolume: 9e6, high: NaN, low: 1, close: 1 }, // no price: left out
  ];
  const lv = darkPoolLevels(days);
  assert.equal(lv.length, 3);
  const d1 = 40e6 * 100, d2 = 30e6 * typicalPrice(days[1]);
  assert.ok(Math.abs(lv[0].dollars - (d1 + d2)) < 1);
  assert.ok(Math.abs(lv[0].price - (100 * d1 + typicalPrice(days[1]) * d2) / (d1 + d2)) < 1e-9);
  assert.deepEqual(lv[0].days, ["2026-11-20", "2026-11-23"]);
  assert.ok(Math.abs(lv[1].price - 110) < 1e-9, "the 110 day outweighs the 105 day");
  assert.ok(Math.abs(lv[2].price - 105) < 1e-9);
  assert.ok(lv[0].dollars >= lv[1].dollars && lv[1].dollars >= lv[2].dollars);
  assert.deepEqual(darkPoolLevels([]), []);
});

test("FINRA daily: expected file by 6 PM ET, the file format parsed, the weekly summary read, no key means nothing called", () => {
  assert.equal(expectedFinraDay(etWallToEpochMs(FRI, 17 * 60 + 59)), THU);
  assert.equal(expectedFinraDay(etWallToEpochMs(FRI, 18 * 60)), FRI);
  assert.equal(expectedFinraDay(etWallToEpochMs("2026-12-13", 9 * 60)), FRI, "Sunday: Friday's file");
  const text = "Date|Symbol|ShortVolume|ShortExemptVolume|TotalVolume|Market\n20261211|NVDA|20500311|120400|41002233|B,Q,N\n20261211|SPY|31000000|0|60000000|B,Q,N\n20261211|BAD SYM|1|0|1|Q\n20261211|AMD|x|0|notanumber|Q\n";
  const p = parseFinraDaily(text);
  assert.equal(p.day, FRI);
  assert.deepEqual(p.rows.map((r) => [r.symbol, r.totalVol]), [["NVDA", 41002233], ["SPY", 60000000]]);
  // Class shares: whichever separator a side uses, both are written with a dot.
  for (const x of ["BRK.B", "BRK/B", "BRK-B", "brk b"]) assert.equal(finraSymbol(x), "BRK.B", x);
  assert.equal(parseFinraDaily("Date|Symbol|ShortVolume|ShortExemptVolume|TotalVolume|Market\n20261211|BRK/B|1|0|500|N").rows[0].symbol, "BRK.B");
  assert.equal(parseFinraDaily("Date|Symbol|ShortVolume|Short Exempt Volume|TotalVolume|Market\n20261211|AAPL|1|2|300|Q").rows[0].shortExemptVol, 2);
  assert.deepEqual(parseFinraDaily("").rows, []);
  const w = weeklyFromRows([
    { weekStartDate: "2026-11-16", summaryTypeCode: "ATS_W_SMBL", totalWeeklyShareQuantity: 30_000_000, tierIdentifier: "T1" },
    { weekStartDate: "2026-11-16", summaryTypeCode: "OTC_W_SMBL", totalWeeklyShareQuantity: 70_000_000, tierIdentifier: "T1" },
    { weekStartDate: "2026-11-09", summaryTypeCode: "ATS_W_SMBL", totalWeeklyShareQuantity: 99 },
  ]);
  assert.equal(w.weekOf, "2026-11-16"); assert.equal(w.atsShares, 30_000_000); assert.equal(w.otcShares, 70_000_000); assert.equal(w.atsShare, 0.3); assert.equal(w.tier, "T1");
  assert.equal(weeklyNotConnected({})?.state, "not_connected");
  assert.equal(weeklyNotConnected({ FINRA_API_CLIENT_ID: "x" })?.state, "not_connected", "both are needed");
  assert.equal(weeklyNotConnected({ FINRA_API_CLIENT_ID: "x", FINRA_API_CLIENT_SECRET: "y" }), null);
  // The server's weekly read returns the not-connected view before any request (token or data).
  const src = readFileSync("server/finraOffExchange.ts", "utf8");
  assert.equal((src.match(/signal: AbortSignal\.timeout\(FETCH_TIMEOUT_MS\)/g) || []).length, 3, "every FINRA request has a timeout");
  assert.equal((src.match(/readCapped\(r, (DAILY|WEEKLY|TOKEN)_MAX_BYTES/g) || []).length, 3, "every FINRA reply is read through a size cap");
  assert.match(src, /CREATE INDEX IF NOT EXISTS idx_finra_offex_symbol_day ON finra_offex_daily\(symbol, day\)/);
  assert.match(src, /filling = false; \}\)/, "the background pass resets after an abort or error");
  assert.match(src, /\.finally\(\(\) => weeklyRunning\.delete\(symbol\)\)/, "the weekly read resets after an abort or error");
  const fn = src.slice(src.indexOf("export function weeklyFor"));
  assert.ok(fn.indexOf("if (off) return off;") > 0 && fn.indexOf("if (off) return off;") < fn.indexOf("readWeekly("), "no key: return before reading");
  assert.ok(!/FINRA_API_CLIENT_(ID|SECRET)\s*[:=]\s*["'][^"']+["']/.test(src), "no key in code");
});

// ── States, kept apart ─────────────────────────────────────────────────────────────────────────────────────────
const NOW = etWallToEpochMs(FRI, 11 * 60); // Friday, 11:00 AM ET, in session

test("each sample state renders its own block states; none is never folded into not read", () => {
  const want: Record<string, [string, string, string]> = {
    sample: ["ok", "ok", "ok"],
    none: ["none", "none", "ok"],
    not_read: ["not_read", "not_read", "not_read"],
    not_scanned: ["not_scanned", "not_read", "ok"],
    pending: ["ok", "ok", "ok"],
    stale: ["ok", "ok", "lagged"],
  };
  for (const st of SAMPLE_STATES) {
    const r = sampleActiveFlow("NVDA", st, NOW);
    assert.equal(r.sample, true);
    assert.deepEqual([r.whales.state, r.structures.state, r.darkPool.state], want[st], st);
  }
  const s = sampleActiveFlow("NVDA", "sample", NOW);
  const kinds = new Set(s.whales.rows.map((w) => w.status));
  for (const k of ["open", "pending", "closed", "no_rise"]) assert.ok(kinds.has(k as any), `sample has a ${k} whale`);
  assert.ok(s.whales.rows.some((w) => w.proven && w.pnl != null), "a proven P&L");
  assert.ok(s.whales.rows.some((w) => !w.proven && pnlCell(w) === "—"), "an unproven —");
  assert.ok(s.whales.rows.some((w) => w.mark.approx), "a last-trade mark ~");
  // One of each kind the reader names; the near miss (sizes too far apart) is not paired.
  const kindsS = new Set(s.structures.rows.map((x) => x.kind));
  for (const k of ["vertical", "straddle", "risk_reversal", "roll"]) assert.ok(kindsS.has(k as any), `sample has a ${k}`);
  assert.equal(s.structures.rows.length, 7);
  assert.equal(s.structures.rows.filter((x) => x.face).length, 5, "the vertical whose legs fell and the one with unclear sides are in Details only");
  assert.ok(s.structures.rows.some((x) => x.oi === "fell" && !x.face));
  assert.ok(s.structures.rows.some((x) => x.sides === "unclear" && !x.face));
  assert.ok(s.structures.rows.some((x) => x.basis === "read" && x.sameRead) && s.structures.rows.some((x) => x.basis === "step"), "both pairing rules, said on the row");
  assert.ok(s.whales.rows.filter((w) => w.status === "closed").every((w) => pnlCell(w) === "—" && w.why === "closed, exit price unknown"));
  assert.equal(s.darkPool.levels.length, 3);
  assert.equal(s.darkPool.weekly.state, "not_connected");
  const p = sampleActiveFlow("NVDA", "pending", NOW);
  assert.ok(p.whales.rows.every((w) => w.oi.state === "pending"));
  assert.equal(whalesCardChips(p)[0], `${p.whales.rows.length} OI pending`);
  const stale = sampleActiveFlow("NVDA", "stale", NOW);
  assert.ok(stale.whales.rows.every((w) => w.mark.stale));
  assert.match(darkStateChip(stale.darkPool), /^lagged: through /);
  assert.match(whaleStateLine(sampleActiveFlow("NVDA", "none", NOW)).text!, /^No whales on NVDA in the last 7 days\.$/);
  assert.equal(whaleStateLine(sampleActiveFlow("NVDA", "not_read", NOW)).text, "Whales not read (database read failed).", "a short class on the face; the raw detail is in Details");
  assert.ok(detailLines(sampleActiveFlow("NVDA", "not_read", NOW)).alerts.some((l) => /^Read detail: the whale alert history could not be read/.test(l)));
  assert.match(whaleStateLine(sampleActiveFlow("NVDA", "not_scanned", NOW)).text!, /^Not read: NVDA is not on the whale scan list; Big orders, below, reads every expiry\.$/);
  assert.match(headerLine(sampleActiveFlow("NVDA", "none", NOW)), / · 0 alerts$/, "a real empty is a count of zero");
  for (const st of ["not_read", "not_scanned"] as const) assert.match(headerLine(sampleActiveFlow("NVDA", st, NOW)), / · alerts not read$/, `${st} is never a count of zero`);
  assert.equal(structuresStateLine(sampleActiveFlow("NVDA", "none", NOW).structures), "None inferred from 312 five-minute steps and 1,046 chain reads.");
  assert.equal(structuresStateLine(sampleActiveFlow("NVDA", "not_read", NOW).structures), "Structures not read (database read failed).");
  assert.match(darkStateText(sampleActiveFlow("NVDA", "not_read", NOW)), /^Not read \(stored FINRA files not read\)\.$/);
  assert.match(darkStateText(sampleActiveFlow("SPX", "sample", NOW)), /^Not read: SPX is an index/);
});

function baseInput(): AssembleInput {
  return {
    symbol: "NVDA", nowMs: NOW, sessionOpen: true,
    whales: { state: "ok", alerts: [], follows: [], oi: new Map() },
    structures: { state: "ok", stepsRead: 10, readsRead: 0, steps: [], reads: [], posted: new Map() },
    dark: { applicable: true, expected: THU, offEx: { days: [], through: THU, filesOk: 20, lastError: null }, bars: [], weekly: weeklyNotConnected({})! },
  };
}

test("assembler states: open interest store failed, no chain read, an index, files not read, no bars", () => {
  const x = baseInput();
  const occ = "NVDA  261211C00185000";
  x.whales.alerts = [{ id: 1, occ, type: "C", strike: 185, expiration: FRI, detectedAt: etWallToEpochMs(WED, 600), premium: 3e6, tag: "AT_ASK", reason: "82% of 9,000 attributed contracts printed at the ask" }];
  x.whales.follows = [{ occ, type: "C", strike: 185, expiration: FRI, status: "OPEN", entry: { premium: 3e6, volume: 9_000, openInterest: 100, detectedAt: etWallToEpochMs(WED, 600), avgTraded: 3.33 }, live: { bid: 4, ask: 4.2, quoteAt: NOW - 30_000 } }];
  x.whales.oi = null;
  const r = assembleActiveFlow(x);
  assert.equal(r.whales.state, "ok");
  assert.equal(r.whales.rows[0].oi.state, "not_read", "a failed open interest read is not read, not pending and not none");
  assert.equal(r.whales.alerts[0].oi.state, "not_read");
  assert.equal(r.whales.rows[0].entry, 3.33, "entry is the whale's average fill");
  // An expired whale is not still open.
  const y = baseInput();
  y.whales.follows = [{ ...x.whales.follows[0], expiration: THU }];
  assert.equal(assembleActiveFlow(y).whales.rows.length, 0);
  // Structures: no chain read in the window is not read; reads with nothing paired is none.
  const z = baseInput(); z.structures.stepsRead = 0;
  assert.equal(assembleActiveFlow(z).structures.state, "not_read");
  assert.equal(assembleActiveFlow(baseInput()).structures.state, "none");
  // Dark pool: index, files never read, symbol not in files, no bars.
  const idx = baseInput(); idx.dark.applicable = false;
  assert.equal(assembleActiveFlow(idx).darkPool.state, "not_applicable");
  const nf = baseInput(); nf.dark.offEx = { days: [], through: null, filesOk: 0, lastError: "HTTP 503" };
  const nfR = assembleActiveFlow(nf).darkPool;
  assert.equal(nfR.state, "not_read"); assert.equal(nfR.reason, "FINRA files not read yet"); assert.equal(nfR.detail, "HTTP 503");
  // Read, and the symbol has no row: none (a real empty), never not read.
  const ns = assembleActiveFlow(baseInput());
  assert.equal(ns.darkPool.state, "none");
  assert.match(darkStateText(ns), /^None: FINRA's daily files list no off-exchange volume for NVDA/);
  const nb = baseInput(); nb.dark.offEx = { days: [{ day: THU, totalVol: 1e6 }], through: THU, filesOk: 20, lastError: null }; nb.dark.bars = null; nb.dark.barsReason = "HTTP 502 from Schwab";
  const nbR = assembleActiveFlow(nb).darkPool;
  assert.equal(nbR.reason, "Schwab daily bars not read"); assert.equal(nbR.detail, "HTTP 502 from Schwab");
  const np = baseInput(); np.structures.posted = null;
  assert.equal(assembleActiveFlow(np).structures.state, "not_read");
  const ok = baseInput(); ok.dark.offEx = { days: [{ day: THU, totalVol: 1e6 }], through: THU, filesOk: 20, lastError: null }; ok.dark.bars = [{ day: THU, high: 11, low: 9, close: 10, volume: 4e6 }];
  const okR = assembleActiveFlow(ok);
  assert.equal(okR.darkPool.state, "ok"); assert.equal(okR.darkPool.lastShare, 0.25);
  assert.ok(detailLines(okR).dark.includes("Last day (Dec 10, 2026): off-exchange 25% of consolidated volume (1,000,000 of 4,000,000 shares)."));
  const lag = baseInput(); lag.dark.expected = FRI; lag.dark.offEx = ok.dark.offEx; lag.dark.bars = ok.dark.bars;
  const lagR = assembleActiveFlow(lag).darkPool;
  assert.equal(lagR.state, "lagged");
  assert.equal(lagR.reason, "newest file Dec 10, 2026, Dec 11, 2026 not read yet");
});

// ── Expired contracts (owner review, Dec 20, 2026, R-C7) ────────────────────────────────────────────────────────
test("expired contracts: on Wednesday, Dec 16, 2026 the Dec 14 alerts and whales leave the live lists for the Expired group; Dec 17 says tomorrow", () => {
  const D11 = "2026-12-11", D14 = "2026-12-14", D16 = "2026-12-16", D17 = "2026-12-17", D18 = "2026-12-18";
  const now = etWallToEpochMs(D16, 11 * 60);
  const x: AssembleInput = { ...baseInput(), nowMs: now };
  const occ14 = "NVDA  261214C00185000", occ17 = "NVDA  261217P00170000", occ18 = "NVDA  261218C00190000";
  x.whales.alerts = [
    { id: 1, occ: occ14, type: "C", strike: 185, expiration: D14, detectedAt: etWallToEpochMs(D11, 600), premium: 3e6, tag: "AT_ASK", reason: "80% of 9,000 attributed contracts printed at the ask" },
    { id: 2, occ: occ17, type: "P", strike: 170, expiration: D17, detectedAt: etWallToEpochMs(D14, 620), premium: 2.6e6, tag: "AT_ASK", reason: "70% of 8,000 attributed contracts printed at the ask" },
    { id: 3, occ: occ18, type: "C", strike: 190, expiration: D18, detectedAt: etWallToEpochMs(D16, 610), premium: 2.5e6, tag: "AT_ASK", reason: "75% of 7,000 attributed contracts printed at the ask" },
  ];
  const follow = (occ: string, type: "C" | "P", strike: number, expiration: string, day: string) => ({ occ, type, strike, expiration, status: "OPEN", entry: { premium: 3e6, volume: 9_000, openInterest: 100, detectedAt: etWallToEpochMs(day, 600), avgTraded: 3.3 }, live: { bid: 4, ask: 4.2, quoteAt: now - 30_000 } });
  x.whales.follows = [follow(occ14, "C", 185, D14, D11), follow(occ17, "P", 170, D17, D14), follow(occ18, "C", 190, D18, D16)];
  const r = assembleActiveFlow(x);
  assert.deepEqual(r.whales.alerts.map((a) => a.expiry), [D18, D17], "live alerts: no contract that expired before today");
  assert.deepEqual(r.whales.expired!.alerts.map((a) => [a.expiry, a.expired]), [[D14, true]], "the Dec 14 alert sits in the expired group, marked");
  assert.deepEqual(r.whales.rows.map((w) => w.expiry).sort(), [D17, D18]);
  assert.deepEqual(r.whales.expired!.whales.map((w) => w.expiry), [D14]);
  const tom = r.whales.rows.find((w) => w.expiry === D17)!;
  assert.equal(tom.expiryNote, "expires tomorrow, Dec 17, 2026", "a whale still open that expires tomorrow says so with the full date");
  assert.match(whaleLine(tom), /expiring Dec 17, 2026 \(expires tomorrow, Dec 17, 2026\)/);
  assert.equal(r.whales.rows.find((w) => w.expiry === D18)!.expiryNote, null, "two days out: no note");
  assert.equal(r.whales.state, "ok");
  // Only expired ones left: the live lists are empty and the state line says where they went.
  const y: AssembleInput = { ...baseInput(), nowMs: etWallToEpochMs(D18, 11 * 60) };
  y.whales.alerts = [x.whales.alerts[0]]; y.whales.follows = [x.whales.follows[0]];
  const ry = assembleActiveFlow({ ...y, nowMs: etWallToEpochMs("2026-12-15", 11 * 60) });
  assert.equal(ry.whales.state, "none");
  assert.equal(whaleStateLine(ry).text, "No live whales on NVDA: those of the last 7 days have expired (Expired, below).");
  assert.equal(expiryNote(D16, D16), "expires today, Dec 16, 2026");
  // After 4 PM ET on the expiry day it has expired (review of PR #384).
  assert.equal(expiryNote(D16, D16, Date.UTC(2026, 11, 16, 20, 59)), "expires today, Dec 16, 2026", "3:59 PM ET");
  assert.equal(expiryNote(D16, D16, Date.UTC(2026, 11, 16, 21, 0)), "expired at today's close, Dec 16, 2026", "4:00 PM ET");
  assert.equal(expiryNote("2026-11-27", "2026-11-27", Date.UTC(2026, 10, 27, 18, 30)), "expired at today's close, Nov 27, 2026", "a half day closes at 1 PM ET");
  assert.equal(expiryNote("2027-01-01", "2026-12-31"), "expires tomorrow, Jan 1, 2027", "across the year end");
  assert.equal(expiryNote(D14, D16), null);
  // Expiry day: live until the close, expired from it (it used to stay live until midnight).
  const z: AssembleInput = { ...baseInput(), nowMs: etWallToEpochMs(D17, 15 * 60 + 59) };
  z.whales.alerts = [x.whales.alerts[1]]; z.whales.follows = [x.whales.follows[1]];
  const before = assembleActiveFlow(z), after = assembleActiveFlow({ ...z, nowMs: etWallToEpochMs(D17, 16 * 60) });
  assert.deepEqual([before.whales.alerts.length, before.whales.rows.length, before.whales.rows[0]?.expiryNote], [1, 1, "expires today, Dec 17, 2026"]);
  assert.deepEqual([after.whales.alerts.length, after.whales.rows.length, after.whales.expired!.alerts.length, after.whales.expired!.whales.length], [0, 0, 1, 1], "at 4:00 PM ET on expiry day both leave the live lists");
  assert.equal(isExpired(D17, D17, etWallToEpochMs(D17, 16 * 60)), true);
  assert.equal(isExpired(D18, D17, etWallToEpochMs(D17, 16 * 60)), false);
});

test("rolled against closed: a closed whale paired as a roll by next-day open interest names the contract it moved to", () => {
  assert.equal(closedText({ status: "closed", rolledTo: { type: "C", strike: 750, expiry: "2027-01-15" } }), "rolled to 750C expiring Jan 15, 2027");
  assert.equal(closedText({ status: "closed", rolledTo: null }), "closed", "no pair read: closed, never a guessed roll");
  assert.equal(closedText({ status: "open", rolledTo: null }), null);
});

test("dark pool basis said with confidence: what was measured and over which sessions; each level its own days (R-C2, R-C9)", () => {
  assert.equal(darkBasisLine({ from: "2026-11-04", through: "2026-12-12", daysUsed: 30 }), "FINRA off-exchange volume, Nov 4, 2026 – Dec 12, 2026 (30 sessions)");
  assert.equal(darkBasisLine({ from: null, through: "2026-12-12", daysUsed: 0 }), null);
  assert.equal(dateRange("2025-12-29", "2026-01-09"), "Dec 29, 2025 – Jan 9, 2026");
  assert.equal(levelDays({ days: ["2026-12-09", "2026-12-03", "2026-12-04", "2026-12-08"] }), "Dec 3, 2026 – Dec 9, 2026 · 4 days");
  const ok = baseInput(); ok.dark.offEx = { days: [{ day: WED, totalVol: 2e6 }, { day: THU, totalVol: 1e6 }], through: THU, filesOk: 20, lastError: null };
  ok.dark.bars = [{ day: WED, high: 11, low: 9, close: 10, volume: 4e6 }, { day: THU, high: 11, low: 9, close: 10, volume: 4e6 }];
  const d = assembleActiveFlow(ok).darkPool;
  assert.equal(d.from, WED);
  assert.ok(detailLines(assembleActiveFlow(ok)).dark.some((l) => l.startsWith("Measured: FINRA off-exchange volume, Dec 9, 2026 – Dec 10, 2026 (2 sessions).")));
});

// ── House words ────────────────────────────────────────────────────────────────────────────────────────────────
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out));
  return out;
}

test("house words: no buy, sell, take, will, target or bias (any form, Sold included) in any string the section can show or copy", () => {
  assert.equal(hasBannedWord("Sold"), true); assert.equal(hasBannedWord("buying"), true); assert.equal(hasBannedWord("will"), true); assert.equal(hasBannedWord("taken"), true);
  assert.equal(hasBannedWord("targeted"), true); assert.equal(hasBannedWord("biased"), true);
  assert.equal(hasBannedWord("closed, ask side, bid side"), false);
  const all: string[] = [LEGEND_FACE, WHALE_LEGEND_FACE, DARK_HOW, ...DARK_SOURCES, ...RULE_LINES.flatMap((r) => [r.text, r.value])];
  for (const sym of ["NVDA", "SPY", "SPX"]) for (const st of SAMPLE_STATES) {
    const r: ActiveFlowResponse = sampleActiveFlow(sym, st, NOW);
    const d = detailLines(r);
    all.push(...strings(r), headerLine(r), whaleStateLine(r).chip, whaleStateLine(r).text ?? "", ...whalesCardChips(r), structuresStateLine(r.structures) ?? "",
      darkStateChip(r.darkPool), weeklyChip(r.darkPool.weekly), ...d.alerts, ...d.whales, ...d.structures, ...d.dark,
      ...r.whales.alerts.map((a) => alertLine(a, NOW)), ...r.whales.rows.map(whaleLine), ...r.structures.rows.map(structureLine),
      ...r.whales.rows.flatMap((w) => [leftCell(w.oi), markCell(w.mark), pnlCell(w), oiCell(w.oi)]),
      ...r.structures.rows.flatMap((s) => [structureHeader(s), ...legLines(s), netLine(s), deltaLine(s), oiChip(s)]));
  }
  all.push(WHALE_KEY, DARK_FACE_NOTE);
  for (const w of ["not_connected", "ok", "not_read", "reading"] as const) all.push(weeklyChip({ state: w, reason: null, weekOf: "2026-11-16", atsShares: 1, otcShares: 2, atsShare: 0.3, tier: "T1" }));
  const bad = all.filter(hasBannedWord);
  assert.deepEqual(bad, []);
  // Dates are written out with their year, never as ISO dates, in every sentence the section shows or copies.
  const textOnly: string[] = [];
  for (const st of SAMPLE_STATES) {
    const r = sampleActiveFlow("NVDA", st, NOW), d = detailLines(r);
    textOnly.push(headerLine(r), whaleStateLine(r).text ?? "", structuresStateLine(r.structures) ?? "", darkStateChip(r.darkPool), darkStateText(r), ...d.alerts, ...d.whales, ...d.structures, ...d.dark,
      ...r.whales.alerts.map((a) => alertLine(a, NOW)), ...r.whales.rows.map(whaleLine), ...r.structures.rows.map(structureLine));
  }
  assert.deepEqual(textOnly.filter((t) => /\b\d{4}-\d{2}-\d{2}\b/.test(t)), []);
  assert.match(weeklyChip({ state: "ok", reason: null, weekOf: "2026-11-16", atsShares: 30e6, otcShares: 70e6, atsShare: 0.3, tier: "T1" }), /^ATS 30% of 100\.0M shares, week of Nov 16, 2026$/);
  assert.match(DARK_FACE_NOTE, /dark pools and wholesalers/); assert.match(DARK_FACE_NOTE, /inferred, not trade prints/);
  assert.match(ruleLine("DARK_GROUP_PCT")!, /inferred level of off-exchange volume/);
  assert.match(WHALE_KEY, /~ before a mark/);
  // The component and the server's own sentences, comments stripped.
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  for (const f of ["client/src/components/ActiveFlowSection.tsx", "server/activeFlow.ts", "server/activeFlowSample.ts", "server/finraOffExchange.ts", "server/finraParse.ts", "shared/activeFlowAssemble.ts"]) {
    const lits = strip(readFileSync(f, "utf8")).match(/"[^"\n]*"|`[^`]*`|>[^<>{}\n]+</g) ?? [];
    const hits = lits.filter((l) => hasBannedWord(l));
    assert.deepEqual(hits, [], f);
  }
});

test("the section is on the Chart tab under the chart, in glass cards, and AGENTS.md records the dark pool approval", () => {
  // The Chart tab's cards (HMDI-3 part 2): Active Flow is its own card, after the chart and before the insider card in
  // the tab's default order, in the chart column's one box.
  const cp = readFileSync("client/src/components/ChartPanel.tsx", "utf8");
  const order = cp.match(/export const CHART_CARDS = (\[[^\]]+\]) as const;/);
  assert.ok(order, "the default order");
  const ids: string[] = JSON.parse(order![1]);
  assert.ok(ids.indexOf("chart-active-flow") === ids.indexOf("chart-price") + 1, "under the chart");
  assert.ok(ids.indexOf("chart-active-flow") === ids.indexOf("chart-insiders") - 1, "before the insider card");
  assert.match(cp, /ids: \["chart-price", "chart-active-flow", "chart-insiders"\]/, "in the chart column");
  assert.ok(readFileSync("client/src/components/chart/ChartCards.tsx", "utf8").includes("<ActiveFlowSection symbol={activeChart} />"));
  const c = readFileSync("client/src/components/ActiveFlowSection.tsx", "utf8");
  for (const id of ["chart-flow-alerts", "chart-flow-whales", "chart-flow-structures", "chart-flow-darkpool"]) {
    assert.ok(c.includes(`data-card="${id}"`), id);
    assert.ok(c.includes(`id="${id}"`), `${id} has its Details`);
  }
  assert.ok(c.includes('import { Card } from "@/components/ui/card"'));
  assert.ok(c.includes("hscroll-contain") && c.includes("sticky left-0"), "tables scroll in their own box with a sticky first column");
  assert.ok(c.includes("[&>button]:min-h-[44px]"), "44 px Details toggles");
  assert.ok(c.includes("bc-poster"), "Anton headers and numbers");
  const agents = readFileSync("AGENTS.md", "utf8");
  assert.match(agents, /2026-12-13[^\n]*dark pool/i);
  assert.match(agents, /FINRA_API_CLIENT_ID/);
});

// ── Off-exchange volume spikes, and the year that is not read (owner review, Dec 20, 2026, R-C9) ───────────────
test("dark pool: a day at twice the median of the others is a spike, with its date and multiple; a year says why it is not read", async () => {
  const { offExDaily, spikesLine, SPIKE_MULTIPLE, SPIKE_MIN_DAYS, DARK_YEAR_NOT_READ, DARK_YEAR_WHY, DARK_KEEP_DAYS, hasBannedWord: banned } = await import("../../shared/activeFlow");
  const { wordCount } = await import("../../shared/aiContext");
  const day = (i: number) => new Date(Date.UTC(2026, 10, 2 + i)).toISOString().slice(0, 10);
  const days = Array.from({ length: 20 }, (_, i) => ({ day: day(i), offExVolume: 1_000_000 + i * 1000, high: 101, low: 99, close: 100 }));
  days[7].offExVolume = 3_000_000;
  const d = offExDaily(days);
  assert.equal(d.length, 20);
  assert.deepEqual(d.filter((x) => x.spike).map((x) => x.day), [day(7)]);
  assert.ok(Math.abs((d[7].multiple as number) - 3_000_000 / 1_010_000) < 0.01);
  assert.match(spikesLine(d), /^1 spike \(n=20 sessions\): Nov 9, 2026 \(3\.0x\)\.$/);
  const calm = offExDaily(days.map((x) => ({ ...x, offExVolume: 1_000_000 })));
  assert.equal(spikesLine(calm), "No spike in 20 sessions (n=20): no day reached 2 times the usual.");
  // Too few days to know what is usual: not judged, and said so.
  const few = offExDaily(days.slice(0, 6));
  assert.ok(few.every((x) => x.multiple == null && !x.spike));
  assert.match(spikesLine(few), /^Spikes: not read \(6 sessions held; 11 are needed\)\.$/);
  const many = offExDaily(days.map((x, i) => ({ ...x, offExVolume: i % 4 === 0 ? 9_000_000 + i : 1_000_000 })));
  assert.match(spikesLine(many), /^5 spikes \(n=20 sessions\): .*; 3 more\.$/);
  for (const l of [spikesLine(d), spikesLine(calm), spikesLine(few), spikesLine(many), spikesLine(null)]) assert.ok(wordCount(l) <= 12, `${wordCount(l)} words: ${l}`);
  assert.ok(SPIKE_MULTIPLE === 2 && SPIKE_MIN_DAYS === 10 && DARK_KEEP_DAYS === 45);
  assert.equal(DARK_YEAR_NOT_READ, "1 year: not read. This server keeps 45 days of FINRA's daily files, not 250.");
  assert.ok(wordCount(DARK_YEAR_NOT_READ) <= 14);
  assert.match(DARK_YEAR_WHY, /a decision on database size for the owner/);
  for (const t of [DARK_YEAR_NOT_READ, DARK_YEAR_WHY, spikesLine(d), spikesLine(calm), spikesLine(few)]) assert.ok(!banned(t), t);
});
