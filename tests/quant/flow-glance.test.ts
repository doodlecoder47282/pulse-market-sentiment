// Flow the owner can read at a glance (master list S6, S8, S10, S11, C6; Dec 20 review R-C20, R-C21, R-W23): one "worth a
// look" list, flow alerts one row a contract, the half-hour call and put chart, and the strip's own reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contractAlerts, heavyStrikes, mergeAlerts, strikeOnly, alertKey, type FlowAlert } from "../../shared/flowAlerts.ts";
import { barLine, glanceFlow, glanceLine, GLANCE_NOTES } from "../../shared/flowChart.ts";
import { flowFeedState } from "../../shared/flowFeed.ts";
import { flagDay, gateFace, LOOK_EARLIER_COUNT, LOOK_NOTE, LOOK_RECORD, REPEAT_LIMIT, whyText, worthALook, type LookCluster, type LookFollow, type LookWhale } from "../../shared/worthALook.ts";
import { barDay, gateShort, levelDistance } from "../../shared/activeFlow.ts";
import { LONG_FACE_NOTE } from "../../shared/longFlow.ts";
import { etWallToEpochMs } from "../../shared/exchangeCalendar.ts";
import { hasFlowBanned } from "../../shared/flowRead.ts";
import { cardImageSource } from "../../shared/cardImage.ts";
import { ABNORMAL_RULE } from "../../shared/flowAlerts.ts";

const words = (s: string) => s.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
const src = (p: string) => readFileSync(p, "utf8");

const whale = (k: number, premium: number, x: Partial<LookWhale> = {}): LookWhale => ({ symbol: "SPY", occ: `SPY   261229C${k}`, type: "C", strike: k, expiration: "2026-12-29", premium, volume: 9000, openInterest: 100, sentiment: "BULLISH", spot: 600, isNewStrike: false, volOiRatio: 90, ...x });
const cluster = (k: number, total: number): LookCluster => ({ key: `SPY|C|${k}`, symbol: "SPY", type: "C", strike: k, expiration: "2026-12-29", hitCount: 3, totalPremium: total, sentiment: "BULLISH", spot: 600, fired: true });
const follow = (k: number, day: string): LookFollow => ({ occ: `SPY   261229C${k}`, symbol: "SPY", type: "C", strike: k, expiration: "2026-12-29", side: "BULLISH", entry: { mark: 2, premium: 3e6, detectedAt: `${day}T16:00:00Z` }, live: { mark: 2.5, pctChange: 0.25 } });

test("S6: a contract on three lists is one row with its reasons; more reasons first, then today's dollars", () => {
  const rows = worthALook([whale(610, 9e6), whale(600, 4e6)], [cluster(600, 5e6), cluster(620, 1e6)], [follow(600, "2026-12-24"), follow(610, "2026-12-28"), follow(630, "2026-12-24")], "2026-12-28");
  assert.deepEqual(rows.map((r) => [r.strike, r.why.join("+"), r.premium, r.premiumDay]), [[600, "large+repeat+followed", 5e6, "today"], [610, "large", 9e6, "today"], [620, "repeat", 1e6, "today"], [630, "followed", 3e6, "flagged"]]);
  assert.deepEqual(whyText(rows[0]), ["large today", "volume rose 3 times", "flagged Dec 24, 2026"]);
  assert.ok(rows[1].follow, "flagged today is not a second reason, but its follow-up is still in the row");
  assert.deepEqual(worthALook([], [], [], "2026-12-28"), []);
  const ui = src("client/src/components/WhaleFlowPanel.tsx");
  for (const old of ["CONFLUX", "UOA Clusters", "Fresh Whales", "section-tracking", "FIRED", "gate: $"]) assert.ok(!ui.includes(old), old);
  assert.equal(gateFace({ premiumFloor: 2_500_000, volOiRatio: 15, minDte: 1, maxDte: 3 }), "Large: $2.5M or more, 15 times open interest, 1 to 3 days to expiry.");
});

const c = (totalVolume: number, openInterest: number | null) => [{ totalVolume, openInterest }];
test("S8: a heavy contract with a wall is one row that names its expiry; strikes only heavy in sum are kept apart", () => {
  const calls = { "2026-12-28:0": { "600.0": c(6200, 31_000), "605.0": c(1200, 4000) }, "2026-12-29:1": { "600.0": c(150, 900), "605.0": c(1100, 7000) } };
  const puts = { "2026-12-28:0": { "600.0": c(2100, null), "590.0": c(10, 12_000) } };
  const a = contractAlerts(calls, puts, "SPY", 1);
  assert.deepEqual(a.map((x) => [x.strike, x.side, x.expiry, x.contract!.heavy, x.contract!.wall, x.severity]), [[600, "C", "2026-12-28", true, true, "high"], [600, "P", "2026-12-28", true, false, "med"], [590, "P", "2026-12-28", false, true, "low"]]);
  assert.match(a[1].message, /open interest not read/);
  assert.equal(new Set(a.map((x) => x.id)).size, 3);
  const mk = (type: FlowAlert["type"], strike: number, side: "C" | "P"): FlowAlert => ({ id: alertKey(type, "SPY", strike, side), ts: 1, type, symbol: "SPY", strike, side, message: "", severity: "med" });
  assert.deepEqual(heavyStrikes(calls as any, puts as any).map((h) => h.strike), [600, 605]);
  const rest = strikeOnly([mk("BLOCK", 600, "C"), mk("BLOCK", 605, "C"), mk("WALL", 600, "C"), mk("WALL", 605, "C"), mk("WALL", 590, "P")], a);
  assert.deepEqual(rest.map((x) => x.id), ["BLOCK:SPY:605:C", "WALL:SPY:605:C"], "605 reaches both only with two expiries added");
  // The next poll updates the same row.
  const next = contractAlerts({ "2026-12-28:0": { "600.0": c(7000, 31_000) } }, {}, "SPY", 2);
  const merged = mergeAlerts(a, next, 60); assert.equal(merged.length, 3); assert.equal(merged.find((x) => x.strike === 600 && x.side === "C")!.contract!.volume, 7000);
});

const DAY = "2026-12-28", at = (min: number) => etWallToEpochMs(DAY, min) / 1000;
test("S10: half-hour bars from the running totals, ending at the close; what has no time is in no bar", () => {
  const g = glanceFlow([[9 * 60 + 40, 100, 50], [9 * 60 + 58, 400, 150], [10 * 60 + 15, 1400, 350], [10 * 60 + 20, 1300, 340], [15 * 60 + 59, 2000, 1050], [16 * 60 + 2, 2100, 1050], [17 * 60, 9000, 9000]].map(([m, callVolume, putVolume]) => ({ t: at(m), callVolume, putVolume })))!;
  assert.equal(g.bars.length, 13); assert.equal(g.untimed, 1450, "150 before the first read, 1,300 across the hours not read");
  assert.deepEqual([g.bars[0].calls, g.bars[1].calls, g.bars[12].calls, g.bars[12].puts], [300, 1000, 100, 0], "a lower read is ignored; the last totals after the bell are the last bar's");
  assert.equal(g.calls, 2100); assert.equal(g.puts, 1050); assert.equal(g.callPct, 67); assert.equal(g.bars[4].read, false);
  assert.equal(glanceLine(g), "Busiest: 10:00 AM to 10:30 AM: calls 1.0K, puts 200"); assert.match(barLine(g.bars[4]), /not read$/);
  assert.equal(glanceFlow([]), null); assert.equal(glanceFlow([{ t: at(600), callVolume: 1, putVolume: 1 }]), null);
  const half = glanceFlow([[600, 1, 1], [610, 5, 5]].map(([m, callVolume, putVolume]) => ({ t: etWallToEpochMs("2026-12-24", m) / 1000, callVolume, putVolume })))!;
  assert.equal(half.bars.length, 7, "a 1 PM close");
});

test("S10 and S11: the chart and the flow card draw nothing under 12 px", () => {
  for (const f of ["client/src/components/FlowPanel.tsx", "client/src/components/flow/CallPutChart.tsx", "client/src/components/flow/LongDated.tsx"]) assert.doesNotMatch(src(f), /text-\[(9|10|11)px\]|fontSize(: |=\{)(9|10|11)\b/, f);
  const flow = src("client/src/components/UnusualFlowPanel.tsx");
  assert.equal((flow.match(/<table className="w-full text-\[13px\]">/g) ?? []).length, 4, "every option table on Options flow is 13 px");
});

test("C6: the strip says the feed's own reason, never a guess", () => {
  const t = (n: number, x = {}) => Array.from({ length: n }, (_, i) => ({ label: `T${i}`, dataState: "unavailable" as const, chainError: "schwab_unavailable", chainReason: "Schwab chain error: request allowance used up", ...x }));
  const none = { indexPcr: null, mag7Pcr: null };
  assert.equal(flowFeedState({ indexPcr: 0.9, mag7Pcr: null, tickers: t(3) }), null);
  assert.deepEqual(flowFeedState({ ...none, tickers: t(11) }), { label: "not read", reason: "Schwab chain error: request allowance used up." });
  assert.equal(flowFeedState({ ...none, tickers: t(11, { chainError: "schwab_required" }) })!.label, "not connected");
  assert.equal(flowFeedState({ ...none, tickers: [...t(2), { label: "A", dataState: "ok" }] })!.reason, "Schwab chain error: request allowance used up (2 of 3 tickers).");
  assert.equal(flowFeedState({ ...none, tickers: [{ label: "A", dataState: "ok" }] })!.label, "no volume yet");
  assert.match(flowFeedState(null, new Error("502: bad gateway"))!.reason, /request to this server failed: 502: bad gateway/);
  const ui = src("client/src/components/FlowPanel.tsx");
  assert.doesNotMatch(ui, /feed offline|resumes with live session/); assert.match(src("server/flow.ts"), /chainReason: ok \? null : chainReason/);
});

test("R-C20: a daily candle lands on its own session around the clock changes and a half day; far levels are marked old", () => {
  // Schwab stamps a daily candle at midnight Central: 06:00 UTC in winter, 05:00 UTC in summer.
  for (const [iso, day] of [["2026-10-30T05:00:00Z", "2026-10-30"], ["2026-11-02T06:00:00Z", "2026-11-02"], ["2027-03-12T06:00:00Z", "2027-03-12"], ["2027-03-15T05:00:00Z", "2027-03-15"], ["2026-11-27T06:00:00Z", "2026-11-27"], ["2026-12-24T06:00:00Z", "2026-12-24"]]) assert.equal(barDay(Date.parse(iso)), day);
  assert.deepEqual(levelDistance(149, { close: 124 }), { text: "20% above the last close", far: true });
  assert.deepEqual(levelDistance(120, { close: 124 }), { text: "3% below the last close", far: false });
  assert.equal(levelDistance(120, null), null);
});

test("R-C21, R-W23 and the words: built from the live gate, short, and none of the banned ones", () => {
  assert.equal(gateShort({ premiumFloor: 2_500_000, minDte: 1, maxDte: 3 }, 15), "$2.5M+ a day, 1–3 days to expiry, 15 tickers");
  assert.ok(words(gateShort({ premiumFloor: 2_500_000, minDte: 1, maxDte: 3 }, 15)) <= 10);
  assert.ok(words(LONG_FACE_NOTE) + 8 <= 40, "with the title, the chips and Details");
  for (const n of [LOOK_NOTE, LONG_FACE_NOTE]) assert.ok(n.length <= 112, `${n.length} characters: one line on the widest screen (Part W4)`);
  assert.ok(words(LOOK_NOTE) + words("Worth a look Details") <= 40);
  assert.ok(words(`Listed: ${ABNORMAL_RULE}.`) + words(REPEAT_LIMIT) <= 40);
  assert.match(REPEAT_LIMIT, /cannot be seen in chain totals/); assert.match(src("client/src/components/FlowAlertsPanel.tsx"), /data-testid="flow-repeat-limit">\{REPEAT_LIMIT\}/);
  assert.deepEqual([LOOK_NOTE, LOOK_RECORD, LOOK_EARLIER_COUNT, REPEAT_LIMIT, ...GLANCE_NOTES].filter(hasFlowBanned), []);
});

test("the new card is registered, on Signals, with a Copy image source", () => {
  assert.equal(cardImageSource({ key: "flow-long-dated" }), "Schwab data");
  assert.match(src("client/src/pages/dashboard.tsx"), /defaults=\{\["whale-flow", "flow-long-dated", "tracked-signals", "pc-flow"\]\}/);
  assert.match(src("client/src/workspace/registry.tsx"), /"flow-long-dated": panel\(/);
  assert.match(src("client/src/components/panels/LongDatedPanel.tsx"), /panelKey="flow-long-dated"/);
});

test("a followed contract's flag time reads as the server sends it (epoch ms), and a missing one never throws", () => {
  const ms = Date.parse("2026-12-24T16:00:00Z"), at = (detectedAt: number | string | null | undefined): LookFollow => ({ ...follow(630, "2026-12-24"), entry: { mark: 2, premium: 3e6, detectedAt: detectedAt as number } });
  assert.deepEqual(worthALook([], [], [at(ms)], "2026-12-28").map(whyText), [["flagged Dec 24, 2026"]]);
  assert.deepEqual(worthALook([whale(630, 9e6)], [], [at(ms)], "2026-12-28")[0].why, ["large", "followed"]);
  assert.deepEqual(worthALook([whale(630, 9e6)], [], [at(Date.parse("2026-12-28T16:00:00Z"))], "2026-12-28")[0].why, ["large"]);
  // 8:30 PM New York is already the next day in UTC.
  assert.equal(flagDay(Date.parse("2026-12-25T01:30:00Z")), "2026-12-24");
  for (const bad of [undefined, null, "", "bad", NaN, Infinity, 9e15, 0]) {
    assert.equal(flagDay(bad), null);
    assert.deepEqual(worthALook([], [], [at(bad)], "2026-12-28").map(whyText), [["flag date not read"]]);
  }
  assert.doesNotMatch(src("client/src/components/WhaleFlowPanel.tsx"), /Date\.parse\([^)]*detectedAt/, "the card reads the time through flagMs only");
  // The type the server keeps the time in: if it changes, this list has to change with it.
  assert.match(src("server/whaleFollowThrough.ts"), /openInterest: number;\n\s+detectedAt: number;/);
});
