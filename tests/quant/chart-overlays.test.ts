// The price chart's overlays (HMDI-4): which whale alert markers a chart draws (the window, the cap, the order), how each is
// labelled, how the levels are labelled by source and when each source draws nothing, the switches' stored form, and
// the collision layout for markers and level labels. House words on every string.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FLOW_MARKER_CAP, OVERLAY_NAMES, DEFAULT_OVERLAY_PREFS, FLOW_MARKER_HOW, LEVEL_HOW,
  candleAt, candleSpan, flowMarkerLabel, selectFlowMarkers, flowMarkerRule, flowMarkerLine, levelLabel, finraLines, schwabLines,
  parseOverlayPrefs, stackMarkers, placeLevelLabels,
  type FlowAlertIn, type OffExchangeViewLike,
} from "../../shared/chartOverlays";
import { sampleActiveFlow } from "../../server/activeFlowSample";
import { boardTickerOf } from "../../shared/flowRowTicker";
import { assembleActiveFlow } from "../../shared/activeFlowAssemble";
import { ALERT_READ_CAP } from "../../shared/activeFlow";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import type { DarkPoolView } from "../../shared/activeFlow";

const BANNED = /\b(buy\w*|bought|sell\w*|sold|take|takes|taken|taking|took|will|target\w*|bias\w*|sweep\w*|block\w*)\b/i;
const DAY = "2026-12-11";
// Five-minute candles of one regular session, in epoch seconds.
const SESSION = Array.from({ length: 78 }, (_, i) => Math.floor(etWallToEpochMs(DAY, 9 * 60 + 30 + 5 * i) / 1000));
const at = (hh: number, mm: number, ss = 0) => etWallToEpochMs(DAY, hh * 60 + mm) + ss * 1000;
const alert = (id: number, type: "C" | "P", premium: number, ms: number): FlowAlertIn => ({ id, occ: `SPY   261218${type}00600000`, type, strike: 600, expiry: "2026-12-18", detectedAt: ms, premium });

test("a candle's span is the bar size, not an overnight gap; one candle alone is five minutes", () => {
  assert.equal(candleSpan(SESSION), 300);
  const twoDays = [...SESSION, ...SESSION.map((t) => t + 86_400 * 3)];
  assert.equal(candleSpan(twoDays), 300);
  assert.equal(candleSpan([SESSION[0]]), 300);
  assert.equal(candleSpan([]), 300);
});

test("an alert sits on the candle it fired in; one outside every candle sits nowhere (never pulled onto an edge candle)", () => {
  assert.equal(candleAt(at(10, 2, 30), SESSION, 300), Math.floor(at(10, 0) / 1000));
  assert.equal(candleAt(at(9, 30), SESSION, 300), SESSION[0]);
  assert.equal(candleAt(at(15, 59, 59), SESSION, 300), SESSION[77]);
  assert.equal(candleAt(at(16, 0), SESSION, 300), null, "after the last candle ends");
  assert.equal(candleAt(at(9, 29, 59), SESSION, 300), null, "before the first");
  assert.equal(candleAt(Number.NaN, SESSION, 300), null);
  // Between two sessions on a two-day chart: no candle.
  const next = SESSION.map((t) => t + 86_400 * 3);
  assert.equal(candleAt(at(18, 0), [...SESSION, ...next], 300), null);
});

test("labels: \"$5.5M call flow, whale alert\" on a wide chart, \"$5.5M call flow\" on a phone; never a print, sweep or block", () => {
  assert.deepEqual(flowMarkerLabel("C", 5_500_000), { wide: "$5.5M call flow, whale alert", short: "$5.5M call flow" });
  assert.deepEqual(flowMarkerLabel("P", 912_000), { wide: "$912K put flow, whale alert", short: "$912K put flow" });
  // A whale alert's premium is the contract's day total (many trades): no label claims one print.
  for (const s of [flowMarkerLabel("C", 2.6e9).wide, flowMarkerLabel("P", 1).wide, flowMarkerLabel("C", 3e6).short]) { assert.ok(!BANNED.test(s), s); assert.doesNotMatch(s, /\bprints?\b/i, s); }
  assert.equal(OVERLAY_NAMES.flow, "Whale alerts");
  assert.match(FLOW_MARKER_HOW, /many trades added up, not one print/);
  // With the contract (owner, 2026-12-13): "$2.6M 710P Dec 14", the strike never rounded (552.5 stays 552.5).
  assert.deepEqual(flowMarkerLabel("P", 2_600_000, 710, "2026-12-14"), { wide: "$2.6M 710P Dec 14, whale alert", short: "$2.6M 710P Dec 14" });
  assert.equal(flowMarkerLabel("C", 912_000, 552.5, "2027-01-15").short, "$912K 552.5C Jan 15");
});

test("the cap: the six largest by premium in the chart's window are drawn, in time order; the rule says how many of n", () => {
  const alerts = [
    alert(1, "C", 2_500_000, at(9, 41)), alert(2, "P", 7_100_000, at(10, 5)), alert(3, "C", 3_000_000, at(10, 6)),
    alert(4, "C", 2_600_000, at(11, 12)), alert(5, "P", 4_400_000, at(12, 0)), alert(6, "C", 2_700_000, at(13, 45)),
    alert(7, "P", 2_550_000, at(14, 20)), alert(8, "C", 9_900_000, at(15, 30)), alert(9, "C", 2_520_000, at(15, 55)),
    // Outside the chart: the day before and after the close.
    alert(10, "C", 50_000_000, at(9, 0) - 86_400_000), alert(11, "P", 40_000_000, at(16, 30)),
  ];
  const sel = selectFlowMarkers(alerts, SESSION);
  assert.equal(sel.cap, FLOW_MARKER_CAP);
  assert.equal(sel.total, 11);
  assert.equal(sel.inWindow, 9);
  assert.equal(sel.shown.length, FLOW_MARKER_CAP);
  assert.deepEqual(sel.shown.map((m) => m.premium), [7_100_000, 3_000_000, 2_600_000, 4_400_000, 2_700_000, 9_900_000], "largest six, in time order");
  assert.ok(sel.shown.every((m, i, a) => i === 0 || a[i - 1].detectedAt <= m.detectedAt));
  for (const m of sel.shown) assert.equal(candleAt(m.detectedAt, SESSION, 300), m.t);
  const rule = flowMarkerRule(sel, 7);
  assert.match(rule, /the 6 largest by premium/);
  assert.match(rule, /n=9 in this chart's window, 11 in the alert record's last 7 days/);
  assert.match(rule, /3 smaller not drawn/);
  assert.ok(!BANNED.test(rule), rule);
  // Fewer than the cap: all drawn, no "not drawn" clause.
  const few = selectFlowMarkers(alerts.slice(0, 2), SESSION);
  assert.equal(few.shown.length, 2);
  assert.doesNotMatch(flowMarkerRule(few, 7), /not drawn/);
});

test("equal premiums: the later first; a duplicate alert (same id and time) is one marker; bad rows are skipped", () => {
  const a = [alert(1, "C", 3e6, at(10, 0)), alert(2, "P", 3e6, at(11, 0)), alert(2, "P", 3e6, at(11, 0)),
    { ...alert(3, "C", Number.NaN, at(12, 0)) }, { ...alert(4, "C", 0, at(12, 0)) }, { ...alert(5, "X" as any, 4e6, at(12, 0)) }];
  const sel = selectFlowMarkers(a, SESSION, 1);
  assert.equal(sel.inWindow, 2);
  assert.equal(sel.shown.length, 1);
  assert.equal(sel.shown[0].type, "P", "the later of two equal premiums");
  assert.equal(selectFlowMarkers(a, SESSION, 0).shown.length, 0);
  assert.equal(selectFlowMarkers(a, []).inWindow, 0, "no candles: nothing placed");
});

test("one marker's line for Details: the label, strike, expiry with its year, and the alert's full date and Eastern time", () => {
  const sel = selectFlowMarkers([alert(1, "C", 5_500_000, at(14, 31))], SESSION);
  const line = flowMarkerLine(sel.shown[0]);
  // The chart's label is "$5.5M 600C Dec 18"; Details write the date with its year (the label's own form is not repeated).
  assert.equal(sel.shown[0].label.short, "$5.5M 600C Dec 18");
  assert.equal(line, "$5.5M call flow, whale alert: 600C expiring Dec 18, 2026, whale alert at Dec 11, 2026, 2:31 PM ET");
  assert.ok(!BANNED.test(FLOW_MARKER_HOW.replace(/a sweep or a block/, "")), "the how-to names sweep and block only to say neither is detected");
  assert.match(FLOW_MARKER_HOW, /nothing here detects a sweep or a block/);
});

test("level labels name their source and what was measured: FINRA off-exchange volume, Schwab off-exchange trades; never a print", () => {
  assert.equal(levelLabel("finra", 512.3), "FINRA off-exchange volume 512.30");
  assert.equal(levelLabel("schwab", 98), "Schwab off-exchange trades 98.00");
  assert.equal(OVERLAY_NAMES.finra, "FINRA off-exchange volume");
  assert.equal(OVERLAY_NAMES.schwab, "Schwab off-exchange trades");
  for (const s of Object.values(OVERLAY_NAMES)) assert.ok(!BANNED.test(s), s);
  for (const s of [OVERLAY_NAMES.finra, OVERLAY_NAMES.schwab, ...LEVEL_HOW]) {
    assert.ok(!BANNED.test(s), s);
    assert.doesNotMatch(s.replace(/not a print feed/gi, ""), /\bprints?\b/i, `a level is never called a print: ${s}`);
  }
});

const dark = (over: Partial<DarkPoolView> = {}): DarkPoolView => ({
  state: "ok", reason: null, levels: [{ price: 512.3, dollars: 1.2e9, shares: 2_300_000, days: ["2026-12-09", "2026-12-10"] }, { price: 505.1, dollars: 8e8, shares: 1_600_000, days: ["2026-12-04"] }],
  through: "2026-12-10", from: "2026-11-10", expected: "2026-12-10", daysUsed: 21, windowDays: 30, lastShare: 0.46,
  weekly: { state: "not_connected", reason: null, weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null }, ...over,
});

test("FINRA lines: one per level, labelled by source with the price; each state kept apart and never drawn as zero", () => {
  const ok = finraLines(dark());
  assert.equal(ok.state.kind, "drawn");
  assert.equal(ok.state.chip, null);
  assert.deepEqual(ok.lines.map((l) => l.label), ["FINRA off-exchange volume 512.30", "FINRA off-exchange volume 505.10"]);
  assert.ok(ok.lines.every((l) => l.source === "finra"));
  assert.match(ok.lines[0].note, /on 2 days \(n=2\): Dec 9, 2026 – Dec 10, 2026 · 2 days; worked out from FINRA's daily volume and Schwab's daily bars, not from trade prices \(inferred\)/);
  // The basis with its days (R-C2, R-C9): what was measured and over which sessions.
  assert.match(ok.state.text, /^FINRA off-exchange volume: 2 levels from Nov 10, 2026 – Dec 10, 2026 \(21 sessions\)\.$/);
  const lag = finraLines(dark({ state: "lagged", expected: "2026-12-11" }));
  assert.equal(lag.state.chip, "lagged");
  assert.match(lag.state.text, /Dec 11, 2026 should be posted by now/);
  const none = finraLines(dark({ state: "none", levels: [] }));
  assert.deepEqual([none.state.kind, none.state.chip, none.lines.length], ["none", "none", 0]);
  const nr = finraLines(dark({ state: "not_read", reason: "FINRA file read failed", levels: [] }));
  assert.deepEqual([nr.state.kind, nr.state.chip], ["not_read", "not read"]);
  assert.match(nr.state.text, /FINRA file read failed/);
  assert.equal(finraLines(dark({ state: "not_applicable", levels: [] })).state.kind, "not_applicable");
  assert.equal(finraLines(null).state.kind, "reading");
  assert.equal(finraLines(undefined, { failed: true }).state.kind, "not_read");
  for (const x of [ok, lag, none, nr]) { assert.ok(!BANNED.test(x.state.text), x.state.text); for (const l of x.lines) assert.ok(!BANNED.test(l.note), l.note); }
});

const sampled = (over: Partial<OffExchangeViewLike> = {}, prints = 412): OffExchangeViewLike => ({
  state: "ok", reason: null, windowDays: 30, step: 1,
  levels: [{ price: 601, notional: 41_000_000, shares: 68_300, trades: 140 }, { price: 598, notional: 22_000_000, shares: 36_700, trades: 61 }],
  sample: { prints: 1_900, offExchangePrints: prints, offExchangeNotional: 9e7, firstMs: at(9, 31), lastMs: at(15, 59), days: 6 },
  venues: [], ...over,
});

test("Schwab sampled lines: drawn only from 30 sampled off-exchange trades up, each with its n; under that, too few", () => {
  const ok = schwabLines(sampled());
  assert.equal(ok.state.kind, "drawn");
  assert.deepEqual(ok.lines.map((l) => l.label), ["Schwab off-exchange trades 601.00", "Schwab off-exchange trades 598.00"]);
  assert.match(ok.lines[0].note, /over 140 sampled trades \(n=140\)/);
  assert.match(ok.state.text, /412 off-exchange trades \(n=412\) on 6 days, of 1,900 trades the desk read in Schwab quotes over the last 30 days/);
  const few = schwabLines(sampled({}, 12));
  assert.deepEqual([few.state.kind, few.state.chip, few.lines.length], ["too_few", "too few", 0]);
  assert.match(few.state.text, /12 sampled off-exchange trades \(n=12\) is under the 30 needed/);
  const none = schwabLines(sampled({ levels: [] }, 0));
  assert.deepEqual([none.state.kind, none.lines.length], ["none", 0]);
  const off = schwabLines(sampled({ state: "unavailable", reason: "off in the demo edition: its quotes are made up, so there are no trades to sample", levels: [] }, 0));
  assert.deepEqual([off.state.kind, off.state.chip], ["not_read", "not read"]);
  assert.match(off.state.text, /off in the demo edition/);
  assert.equal(schwabLines(null).state.kind, "reading");
  assert.equal(schwabLines(null, { failed: true }).state.chip, "not read");
  for (const x of [ok, few, none, off]) { assert.ok(!BANNED.test(x.state.text), x.state.text); for (const l of x.lines) assert.ok(!BANNED.test(l.note), l.note); }
});

test("the sample edition's Active Flow feeds the overlays: alerts on its candles and FINRA levels labelled inferred", () => {
  const now = etWallToEpochMs("2026-12-11", 16 * 60 + 30);
  const r = sampleActiveFlow("SPY", "sample", now);
  // Candles over the last three sessions (each alert's day).
  const days = [...new Set(r.whales.alerts.map((a) => new Date(a.detectedAt).toISOString().slice(0, 10)))];
  assert.ok(days.length >= 1);
  const candles = r.whales.alerts.map((a) => Math.floor(a.detectedAt / 1000 / 300) * 300);
  const sel = selectFlowMarkers(r.whales.alerts.map((a) => ({ id: a.id, occ: a.occ, type: a.type, strike: a.strike, expiry: a.expiry, detectedAt: a.detectedAt, premium: a.premium })), candles);
  assert.equal(sel.inWindow, r.whales.alerts.length);
  assert.equal(sel.shown.length, Math.min(FLOW_MARKER_CAP, r.whales.alerts.length));
  assert.ok(sel.shown.every((m) => /^\$\d+(\.\d)?[KM] [\d.]+[CP] [A-Z][a-z]{2} \d{1,2}, whale alert$/.test(m.label.wide)), JSON.stringify(sel.shown.map((m) => m.label.wide)));
  const f = finraLines(r.darkPool);
  assert.equal(f.state.kind, "drawn");
  assert.ok(f.lines.length >= 1 && f.lines.every((l) => l.label.startsWith("FINRA off-exchange volume ")));
});

test("the switches: stored as JSON, anything unreadable or missing takes the default (all on)", () => {
  assert.deepEqual(DEFAULT_OVERLAY_PREFS, { flow: true, finra: true, schwab: true });
  assert.deepEqual(parseOverlayPrefs(null), DEFAULT_OVERLAY_PREFS);
  assert.deepEqual(parseOverlayPrefs("not json"), DEFAULT_OVERLAY_PREFS);
  assert.deepEqual(parseOverlayPrefs('{"flow":false}'), { flow: false, finra: true, schwab: true });
  assert.deepEqual(parseOverlayPrefs('{"flow":false,"finra":false,"schwab":false,"extra":1}'), { flow: false, finra: false, schwab: false });
  assert.deepEqual(parseOverlayPrefs('{"flow":"no","schwab":0}'), DEFAULT_OVERLAY_PREFS);
  assert.deepEqual(parseOverlayPrefs("[]"), DEFAULT_OVERLAY_PREFS);
});

test("markers stack by collision: none overlap each other or another layer's markers, each starts above its bar", () => {
  const cands = [
    { key: "a", x: 100, edge: 200, r: 7 }, { key: "b", x: 100, edge: 200, r: 7 }, { key: "c", x: 106, edge: 205, r: 7 },
    { key: "d", x: 300, edge: 150, r: 7 },
  ];
  const insider = [{ x: 300, y: 137, r: 9 }];
  const out = stackMarkers(cands, insider);
  assert.equal(out.length, 4);
  const all = [...out, ...insider.map((o, i) => ({ ...o, key: `ins${i}` }))];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const p = all[i], q = all[j];
    const touch = Math.abs(p.x - q.x) < p.r + q.r + 1 && Math.abs(p.y - q.y) < p.r + q.r + 1;
    assert.ok(!touch, `${p.key} and ${q.key} overlap`);
  }
  for (const o of out) { const c = cands.find((x) => x.key === o.key)!; assert.ok(o.y + o.r <= c.edge - 6 + 0.001, `${o.key} above its bar`); assert.equal(o.extent, c.edge - (o.y - o.r)); }
  // The first on a candle sits right above it; the second one marker higher.
  const a = out.find((o) => o.key === "a")!, b = out.find((o) => o.key === "b")!;
  assert.equal(a.y, 200 - 6 - 7);
  assert.equal(b.y, a.y - 15);
});

test("level labels: at the left edge, inside the pane, never on each other or a reserved box; off-pane lines listed", () => {
  const pane = { width: 300, height: 200 };
  const items = [
    { key: "f1", y: 100, w: 220, h: 18 }, { key: "s1", y: 104, w: 200, h: 18 }, { key: "f2", y: 102, w: 220, h: 18 },
    { key: "off", y: -40, w: 200, h: 18 }, { key: "low", y: 250, w: 200, h: 18 }, { key: "edge", y: 3, w: 200, h: 18 },
    { key: "wide", y: 160, w: 900, h: 18 },
  ];
  const block = { x: 0, y: 60, w: 300, h: 10 };
  const r = placeLevelLabels(items, pane, [block]);
  assert.deepEqual(r.offChart.sort(), ["low", "off"]);
  const boxes = r.placed;
  for (const b of boxes) {
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= pane.width && b.y + b.h <= pane.height, `${b.key} inside the pane: ${JSON.stringify(b)}`);
    assert.ok(!(b.x < block.x + block.w && block.x < b.x + b.w && b.y < block.y + block.h && block.y < b.y + b.h), `${b.key} clear of the block`);
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const p = boxes[i], q = boxes[j];
    assert.ok(!(p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h), `${p.key} and ${q.key} overlap`);
  }
  assert.equal(boxes.length + r.dropped.length + r.offChart.length, items.length);
  assert.ok(boxes.find((b) => b.key === "edge"), "a line near the top still gets its label, moved inside");
  assert.equal(boxes.find((b) => b.key === "wide")!.w, 296, "a label wider than the pane is cut to it, never past the price scale");
  // Three labels on lines 4 px apart: one on its line, the others a label height away.
  const near = ["f1", "f2", "s1"].map((k) => boxes.find((b) => b.key === k)).filter(Boolean);
  assert.ok(near.length + r.dropped.filter((k) => ["f1", "f2", "s1"].includes(k)).length === 3);
});

test("a capped alert read: the rule says \"at least\" and never claims the largest when older alerts in the window were cut", () => {
  // The newest 300 read: the read reaches back to 11:00 AM, so alerts before it in this chart's window were cut off.
  const read = Array.from({ length: ALERT_READ_CAP }, (_, i) => alert(i, i % 2 ? "C" : "P", 2.5e6 + i * 1000, at(11, 0) + i * 60_000 % (5 * 3600_000)));
  const sel = selectFlowMarkers(read, SESSION, FLOW_MARKER_CAP, { capped: true });
  assert.equal(sel.capped, true);
  assert.equal(sel.complete, false);
  const rule = flowMarkerRule(sel, 7);
  assert.match(rule, /at least 300 in the alert record's last 7 days \(newest 300 read\)/);
  assert.match(rule, /largest by premium among the alerts read/);
  assert.match(rule, /older alerts in this window were not read, so a larger one may not be drawn/);
  assert.match(rule, /n=\d+ read in this chart's window/);
  assert.doesNotMatch(rule, /the 6 largest by premium of the whale alerts/);
  assert.ok(!BANNED.test(rule), rule);
  // Capped, but the oldest alert read is older than the chart's first candle: nothing in the window was cut.
  const older = [...read.slice(0, -1), alert(999, "C", 2.6e6, at(9, 0) - 86_400_000)];
  const s2 = selectFlowMarkers(older, SESSION, FLOW_MARKER_CAP, { capped: true });
  assert.equal(s2.complete, true);
  assert.match(flowMarkerRule(s2, 7), /the 6 largest by premium of the whale alerts .*at least 300 in the alert record's last 7 days \(newest 300 read\)/);
  // Not capped: the plain count.
  const s3 = selectFlowMarkers(read.slice(0, 10), SESSION);
  assert.equal(s3.capped, false);
  assert.match(flowMarkerRule(s3, 7), /, 10 in the alert record's last 7 days\)/);
});

test("the assembler passes the server's capped flag through, false when the read was not capped", () => {
  const now = etWallToEpochMs("2026-12-11", 16 * 60 + 30);
  const base = sampleActiveFlow("SPY", "sample", now);
  assert.equal(base.whales.capped, false);
  const mk = (capped: boolean) => assembleActiveFlow({
    symbol: "SPY", nowMs: now, sessionOpen: false,
    whales: { state: "ok", alerts: [{ id: 1, occ: "SPY   261218C00600000", type: "C", strike: 600, expiration: "2026-12-18", detectedAt: now - 3600_000, premium: 3e6, tag: "AT_ASK", reason: "" }], capped, follows: [], oi: new Map() },
    spreads: { state: "ok", stepsRead: 0, steps: [], posted: new Map() },
    dark: { applicable: false, expected: "2026-12-11", offEx: null, bars: null, weekly: { state: "not_read", reason: "index", weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null } },
  } as any);
  assert.equal(mk(true).whales.capped, true);
  assert.equal(mk(false).whales.capped, false);
});

test("a flow row's ticker for a board: index names take their $, share classes keep their dot", () => {
  assert.equal(boardTickerOf("SPY"), "SPY");
  assert.equal(boardTickerOf("spx"), "$SPX");
  assert.equal(boardTickerOf("$SPX"), "$SPX");
  assert.equal(boardTickerOf("BRK.B"), "BRK.B");
  assert.equal(boardTickerOf("BRK/B"), "BRK.B");
  assert.equal(boardTickerOf("BRK-B"), "BRK.B");
  assert.equal(boardTickerOf(" nvda "), "NVDA");
  assert.equal(boardTickerOf(""), null);
  assert.equal(boardTickerOf(null), null);
  assert.equal(boardTickerOf("!!!"), null);
  assert.equal(boardTickerOf("123"), null);
});
