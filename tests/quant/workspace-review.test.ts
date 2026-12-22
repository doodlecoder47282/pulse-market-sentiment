// Owner review of Dec 20, 2026, the Workspace items (R-W8, R-W9, R-W11, R-W14) and the polish left from the screen-fit
// review of #380: the Flow summary's rule and word budget in every state, the Contract chart's volume account, the
// price chart panel's saved view, "close the gap", a tablet layout for a board saved without one, the whale alert
// delay as traced, and the whale rule against an independent recomputation.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { flowSummary, flowSummaryFace, flowSummaryLines, largerSide, higherNet, FLOW_KINDS, FLOW_KIND_PANEL, type FlowSummaryInput } from "../../shared/flowSummary";
import { volumeAccount, sharePct } from "../../shared/volumeAccount";
import { closeGap, anyOverlap, type Item } from "../../shared/workspaceLayout";
import { PANELS, PRESETS, PRICE_VIEWS, DEFAULT_PRICE_VIEW, boardLayout, checkBoard, checkPanelView, panelMeta, presetBoard, upgradeSavedPanels, type BoardPanel } from "../../shared/workspacePanels";
import { WHALE_MARKER_DELAY, WHALE_SINCE_POLL_MS, alertsSince, mergeFlowAlerts, selectFlowMarkers, sinceCursor } from "../../shared/chartOverlays";
import { cardImageSource } from "../../shared/cardImage";
import { gateShort } from "../../shared/flowGates";

const src = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|sold|take|takes|taking|will|target|targets|bias|biased)\b/i;
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

// ── R-W9: the Flow summary ───────────────────────────────────────────────────────────────────────────────────

const alert = (type: "C" | "P", premium: number) => ({ type, premium });
function active(over: Record<string, unknown> = {}): any {
  return {
    symbol: "SPY", readAtMs: 0, sessionOpen: true, windowDays: 7,
    whales: { state: "ok", reason: null, gate: null, scanner: "reading", alerts: [alert("C", 4e6), alert("C", 3e6), alert("P", 2.6e6)], rows: [alert("P", 5e6), alert("C", 1e6)] },
    structures: { symbol: "SPY", state: "ok", reason: null, rows: [{}, {}, {}], readsRead: 9, stepsRead: 0, windowDays: 7, readAtMs: 0 },
    darkPool: { state: "ok", reason: null, levels: [{ price: 741.2, dollars: 3e9, shares: 1, days: [] }, { price: 738, dollars: 5e9, shares: 1, days: [] }], through: null, expected: null, daysUsed: 30, windowDays: 30, lastShare: null },
    ...over,
  };
}
const big = (rows: any[] = [alert("C", 9e6), alert("P", 9.5e6)], over: Record<string, unknown> = {}): any => ({ state: rows.length ? "ok" : "none", reason: null, asOfMs: 0, day: "2026-12-21", symbol: "SPY", rows, last: null, structures: [], coverage: {}, ...over });
const net = (netCall = 50.7e6, netPut = -7.8e6, over: Record<string, unknown> = {}): any => ({ kind: "ticker", symbol: "SPY", state: "ok", reason: null, rollup: { netCall, netPut, steps: 2274 }, ...over });
const input = (over: Partial<FlowSummaryInput> = {}): FlowSummaryInput => ({ symbol: "SPY", active: active(), big: big(), net: net(), ...over });

test("R-W9 flow summary: six kinds in one order, each with its count, its split and the panel that shows it", () => {
  const s = flowSummary(input());
  assert.deepEqual(s.rows.map((r) => r.kind), [...FLOW_KINDS]);
  assert.deepEqual(s.rows.map((r) => r.name), ["Whale alerts", "Whales open", "Big orders", "Structures", "Net premium", "Off-exchange"]);
  assert.deepEqual(s.rows.map((r) => r.figure), ["3", "2", "2", "3", "$50.7M", "2"]);
  assert.equal(s.rows[0].note, "calls $7.0M · puts $2.6M");
  assert.equal(s.rows[4].note, "net call · net put -$7.8M");
  assert.equal(s.rows[5].note, "largest near · 738.00");
  assert.deepEqual(s.rows.map((r) => r.noteLines), [["calls $7.0M", "puts $2.6M"], ["calls $1.0M", "puts $5.0M"], ["calls $9.0M", "puts $9.5M"], ["inferred", "two legs each"], ["net call", "net put -$7.8M"], ["largest near", "738.00"]], "two short lines a tile, so every tile is one height");
  assert.deepEqual(s.rows.map((r) => r.side), ["calls", "puts", "even", null, "calls", null], "big orders within 10% are even; structures and off-exchange have no side");
  assert.deepEqual(s.rows.map((r) => r.n), [3, 2, 2, 3, 2274, 2], "every figure carries its n");
  // Every kind names a registered panel, and its section inside Active flow where it has one.
  for (const k of FLOW_KINDS) {
    const p = FLOW_KIND_PANEL[k];
    assert.ok(panelMeta(p.key), `${k}: ${p.key} is a registered panel`);
    assert.equal(panelMeta(p.key)!.title, p.title);
    if (p.alt) assert.ok(panelMeta(p.alt));
    if (p.section) assert.ok(src("client/src/components/ActiveFlowSection.tsx").includes(`data-testid="${p.section}"`), `${p.section} is a section of Active flow`);
  }
  assert.equal(s.closing, "Mixed: calls larger in 2, puts in 1, of 4 kinds with sides.", "two of four is not most");
  assert.equal([s.sided, s.callKinds, s.putKinds].join(","), "4,2,1");
});

test("R-W9 flow summary: the closing line counts kinds with sides and says mixed unless one side holds most of them", () => {
  assert.equal(largerSide(10, 9.5), "even");
  assert.equal(largerSide(10, 8.9), "calls");
  assert.equal(largerSide(-3, 9), "puts", "compared by size");
  assert.equal(largerSide(0, 0), null);
  // Net premium's two figures are signed: the higher one, not the larger size (net call -$30M is not "calls larger").
  assert.deepEqual([higherNet(-30e6, 5e6), higherNet(50e6, -8e6), higherNet(10e6, 9.5e6), higherNet(0, 0)], ["puts", "calls", "even", null]);
  const allCalls = flowSummary(input({ active: active({ whales: { state: "ok", reason: null, gate: null, scanner: null, alerts: [alert("C", 5e6)], rows: [alert("C", 5e6)] } }), big: big([alert("C", 3e6)]) }));
  assert.equal(allCalls.closing, "Call premium is larger in 4 of 4 kinds with sides.");
  const puts = flowSummary(input({ active: active({ whales: { state: "ok", reason: null, gate: null, scanner: null, alerts: [alert("P", 5e6)], rows: [alert("P", 5e6)] } }), big: big([alert("P", 3e6)]), net: net(-1e6, 9e6) }));
  assert.equal(puts.closing, "Put premium is larger in 4 of 4 kinds with sides.");
  const half = flowSummary(input({ big: big([alert("P", 30e6)]) }));
  assert.equal(half.closing, "Mixed: calls larger in 2, puts in 2, of 4 kinds with sides.");
});

test("R-W9 flow summary: not read is never 0, and every state keeps the face within 40 words with no advice word", () => {
  const states: Array<[string, FlowSummaryInput]> = [
    ["all read", input()],
    ["loading", { symbol: "SPY", active: undefined, big: undefined, net: undefined }],
    ["all failed", { symbol: "SPY", active: null, big: null, net: null }],
    ["empty", input({ active: active({ whales: { state: "none", reason: null, gate: null, scanner: null, alerts: [], rows: [] }, structures: { symbol: "SPY", state: "none", reason: null, rows: [], readsRead: 0, stepsRead: 0, windowDays: 7, readAtMs: 0 }, darkPool: { state: "none", reason: "no trade day in the window", levels: [], daysUsed: 0 } }), big: big([]), net: net(0, 0, { state: "none", reason: "contracts were recorded, but no volume was added after their first read" }) })],
    ["not scanned, index", input({ symbol: "$RUT", active: active({ whales: { state: "not_scanned", reason: "not on the whale scan list", gate: null, scanner: null, alerts: [], rows: [] }, darkPool: { state: "not_applicable", reason: "an index does not trade", levels: [], daysUsed: 0 } }) })],
    ["db failed", input({ active: active({ whales: { state: "not_read", reason: "database read failed", gate: null, scanner: null, alerts: [], rows: [] }, structures: { state: "not_read", reason: "read failed", rows: [], windowDays: 7 }, darkPool: { state: "not_read", reason: "FINRA files not read yet", levels: [], daysUsed: 0 } }), net: net(0, 0, { state: "not_read", rollup: null, reason: "no contract record for SPY in the last ten sessions" }) })],
    ["last session's big orders", input({ big: big([], { state: "ok", last: { day: "2026-12-18", rows: [alert("C", 2e6)] } }) })],
    ["lagged FINRA", input({ active: active({ darkPool: { state: "lagged", reason: null, levels: [{ price: 12345.67, dollars: 1e9, shares: 1, days: [] }], daysUsed: 28 } }) })],
  ];
  let worst = 0;
  for (const [name, inp] of states) {
    const s = flowSummary(inp);
    // The face's own words (the tiles' figures and notes are a data grid, marked as the terminal marks tables), with
    // the line shown when a tile's panel is not on the board.
    const face = [...flowSummaryFace(s), "Off-exchange levels is not on this board. Add it with Add panel.", "Details"].join(" ");
    const w = words(face);
    worst = Math.max(worst, w);
    assert.ok(w <= 40, `${name}: the face is ${w} words: ${face}`);
    assert.equal(s.rows.length, 6, name);
    const all = [face, ...s.rows.flatMap((r) => [r.figure, r.note]), ...flowSummaryLines(s, "Monday, December 21, 2026, 2:14 PM ET")].join(" ");
    assert.ok(!BANNED.test(all), `${name}: ${all.match(BANNED)?.[0]}`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(all), name);
    for (const r of s.rows) {
      if (r.state !== "ok") { assert.ok(!/^\$?0$/.test(r.figure), `${name}: ${r.kind} must not read 0`); assert.equal(r.side, null, `${name}: ${r.kind} has no side when not read`); }
      assert.ok(r.figure.length > 0 && r.figure.length <= 17, `${name}: ${r.kind} figure "${r.figure}" fits its tile`);
      assert.ok(r.noteLines.length <= 2 && r.noteLines.every((l) => l.length <= 16), `${name}: ${r.kind} note lines ${JSON.stringify(r.noteLines)} each fit a 150 px tile (about 125 px of text at 13 px)`);
      assert.ok(r.name.length <= 13, `${name}: ${r.name} fits beside the tile's arrow`);
      assert.match(r.detail, /\.$/);
    }
  }
  assert.ok(worst <= 40);
  const failed = flowSummary({ symbol: "SPY", active: null, big: null, net: null });
  assert.deepEqual(failed.rows.map((r) => r.figure), Array(6).fill("not read"));
  assert.equal(failed.closing, "No kind with a call and put side was read.");
  assert.equal(flowSummary({ symbol: "SPY", active: undefined, big: undefined, net: undefined }).closing, "Reading the flow record.");
  const last = flowSummary(input({ big: big([], { state: "ok", last: { day: "2026-12-18", rows: [alert("C", 2e6)] } }) }));
  assert.match(last.rows[2].detail, /in the last session, 2026-12-18/);
  const idx = flowSummary(input({ symbol: "$RUT", active: active({ whales: { state: "not_scanned", reason: "not on the whale scan list", alerts: [], rows: [] }, darkPool: { state: "not_applicable", reason: "an index does not trade", levels: [] } }) }));
  assert.deepEqual([idx.rows[0].figure, idx.rows[1].figure, idx.rows[5].figure], ["not scanned", "not scanned", "not kept"]);
});

test("R-W9 flow summary: registered as a board panel that reads no chain, first on the Flow preset, with a decided picture source", () => {
  const m = panelMeta("flow-summary")!;
  assert.equal(m.title, "Flow summary");
  assert.equal(m.ticker, "board");
  assert.equal(m.chain, false, "it reads the stored records the other flow panels read, never a chain of its own");
  assert.ok(!BANNED.test(`${m.title} ${m.blurb}`));
  assert.equal(cardImageSource({ key: "flow-summary" }), "Schwab and FINRA data");
  const fl = presetBoard("flow")!;
  assert.equal(fl.panels[fl.panels.length - 1].key, "flow-summary", "appended, so the seven before it keep their ids");
  assert.equal(fl.panels.length, 8);
  for (const cls of ["phone", "tablet", "desktop", "wide"] as const) {
    const lay = boardLayout(fl, cls);
    assert.equal(anyOverlap(lay), false, cls);
    const top = lay.filter((r) => r.y === 0).map((r) => fl.panels.find((p) => p.id === r.id)!.key);
    assert.deepEqual(top, ["flow-summary"], `${cls}: the summary is the first thing on the board`);
  }
  const panel = src("client/src/components/panels/FlowSummaryPanel.tsx");
  assert.match(panel, /useActiveFlow\(symbol/, "the Active flow panel's own request (one fetch for both)");
  assert.match(panel, /useBigOrders\(symbol/);
  assert.match(panel, /queryKey: \["\/api\/net-premium", symbol, "1D"\]/, "the Net premium panel's own key");
  assert.ok(!/\/api\/flow\/unusual|option-chain|\/api\/chain/.test(panel), "no chain read");
  assert.match(src("client/src/workspace/registry.tsx"), /"flow-summary": panel\(\(\) => import\("@\/components\/panels\/FlowSummaryPanel"\)/);
});

// ── R-W8: the Contract chart's volume account ───────────────────────────────────────────────────────────────

test("R-W8 volume account: the parts add up to the day's volume and the line says how much is timed, in every state", () => {
  const a = volumeAccount({ baseline: 14_294, atAsk: 3_682, atBid: 3_022, between: 300, noQuote: 64 }, "9:35 AM ET");
  assert.equal(a.total, 21_362);
  assert.equal(a.timed, 7_068);
  assert.equal(a.parts.reduce((n, p) => n + p.contracts, 0), a.total, "nothing left off the strip");
  assert.ok(Math.abs(a.parts.reduce((n, p) => n + p.pct, 0) - 100) < 1e-9);
  assert.deepEqual(a.parts.map((p) => p.key), ["before", "ask", "bid", "between", "noQuote"]);
  assert.equal(a.line, "Timed from 9:35 AM ET: 7,068 of 21,362 contracts (33%). The other 14,294 traded before the first read: no time, no side.");
  assert.equal(volumeAccount({ baseline: 0, atAsk: 10, atBid: 5, between: 0, noQuote: 0 }, "9:30 AM ET").line, "All 15 contracts are timed from 9:30 AM ET.");
  assert.equal(volumeAccount({ baseline: 900, atAsk: 0, atBid: 0, between: 0, noQuote: 0 }, "1:05 PM ET").line, "None of the 900 contracts is timed: all traded before the first read at 1:05 PM ET.");
  assert.equal(volumeAccount({ baseline: 0, atAsk: 0, atBid: 0, between: 0, noQuote: 0 }, null).line, "No contracts in the record for this session.");
  // Bad input (a missing field, a negative) is 0, never NaN on the face.
  const odd = volumeAccount({ baseline: NaN, atAsk: -4, atBid: 7.4, between: 0, noQuote: 0 } as any, null);
  assert.equal(odd.total, 7);
  assert.equal(odd.line, "All 7 contracts are timed.");
  // A share is never rounded to 0% or 100% unless it is none or all.
  assert.deepEqual([sharePct(1, 100_000), sharePct(99_999, 100_000), sharePct(0, 10), sharePct(10, 10), sharePct(5, 0)], [1, 99, 0, 100, 0]);
  for (const c of [a, odd, volumeAccount({ baseline: 5, atAsk: 0, atBid: 0, between: 0, noQuote: 9 }, "10:00 AM ET")]) {
    const all = [c.line, ...c.details].join(" ");
    assert.ok(!BANNED.test(all), all.match(BANNED)?.[0]);
    assert.ok(words(c.line) <= 22, `${words(c.line)} words: ${c.line}`);
  }
  const chart = src("client/src/components/OdteContractChart.tsx");
  assert.match(chart, /volumeAccount\(\{ baseline: data\.baseline, atAsk: data\.atAsk \?\? 0, atBid: data\.atBid \?\? 0, between: data\.between \?\? 0, noQuote: data\.noQuote \?\? 0 \}/, "the strip is the stored reply's own sums");
  assert.match(chart, /dataKey="noQuoteVol"/, "timed contracts with no quote are drawn, not dropped");
});

// ── R-W11: the price chart panel's window and candle size ───────────────────────────────────────────────────

test("R-W11 price chart view: 5 minutes to one month, kept on the panel, a view not offered is dropped", () => {
  assert.deepEqual(Object.keys(PRICE_VIEWS), ["1D", "5D", "1M"]);
  assert.deepEqual(PRICE_VIEWS["1D"], ["5m", "15m", "30m", "60m"]);
  assert.deepEqual(PRICE_VIEWS["1M"], ["1d"], "a month is daily candles: Schwab's intraday bars do not reach back a month");
  assert.deepEqual(DEFAULT_PRICE_VIEW, { tf: "1D", interval: "5m" }, "the default is the chart as it was");
  assert.deepEqual(checkPanelView("price-chart", { tf: "5D", interval: "30m", extra: 1 }), { tf: "5D", interval: "30m" });
  for (const bad of [{ tf: "1M", interval: "5m" }, { tf: "5Y", interval: "1wk" }, { tf: "constructor", interval: "5m" }, { tf: "1D" }, "1D", null, 7]) assert.equal(checkPanelView("price-chart", bad), null, JSON.stringify(bad));
  assert.equal(checkPanelView("net-premium", { tf: "1D", interval: "5m" }), null, "only a panel that offers views keeps one");
  // Every view is one the server maps (server/ohlc.ts) and the Chart tab's hook types.
  const ohlc = src("server/ohlc.ts"), hook = src("client/src/components/useChartData.ts");
  for (const [tf, ivs] of Object.entries(PRICE_VIEWS)) { assert.ok(hook.includes(`"${tf}"`)); for (const iv of ivs) assert.ok(ohlc.includes(`case "${iv}":`), `${tf} ${iv}`); }
  const body = (view: unknown) => ({ name: "B", ticker: "SPY", preset: null, panels: [{ id: "pc1", key: "price-chart", pin: null, pos: {}, view }, { id: "np1", key: "net-premium", pin: null, pos: {}, view }] });
  const ok = checkBoard(body({ tf: "5D", interval: "15m" }), "b1");
  assert.ok(ok.ok);
  if (ok.ok) { assert.deepEqual(ok.board.panels[0].view, { tf: "5D", interval: "15m" }); assert.equal("view" in ok.board.panels[1], false); }
  const dropped = checkBoard(body({ tf: "1M", interval: "1m" }), "b1");
  assert.ok(dropped.ok && !("view" in dropped.board.panels[0]), "a board with a bad view still loads, on the default view");
  const panel = src("client/src/workspace/panels/PriceChartPanel.tsx");
  assert.match(panel, /useChartData\(symbol, view\.tf as Timeframe, view\.interval as Interval\)/);
  assert.ok(!/useChartData\(symbol, "1D", "5m"\)/.test(panel), "no longer fixed at today's 5-minute candles");
  assert.match(src("client/src/workspace/Workspace.tsx"), /view=\{panel\.view \?\? null\} onView=\{readOnly \? undefined : props\.onView\}/);
});

test("R-W11 check: traced, a whale alert could be 80 seconds behind its scan; with the light read it is one 15-second poll behind", () => {
  const engine = src("server/flowAlertEngine.ts"), af = src("server/activeFlow.ts"), sec = src("client/src/components/ActiveFlowSection.tsx"), follow = src("server/whaleFollowThrough.ts");
  const scanMs = Number(engine.match(/const EVAL_INTERVAL_MS = ([\d_]+);/)![1].replace(/_/g, ""));
  const holdMs = Number(af.match(/const HOLD_MS = ([\d_]+);/)![1].replace(/_/g, ""));
  const pollMs = Number(sec.match(/sessionOpen \? ([\d_]+) :/)![1].replace(/_/g, ""));
  assert.deepEqual([scanMs, holdMs, pollMs], [30_000, 20_000, 60_000]);
  assert.match(engine, /watchlist name is scanned every 2 minutes/);
  // A hit is written to the alert record in the scan that finds it, before the 60 s message coalescing.
  assert.match(engine, /function queueHit\(hit: WhaleHit\): void \{[\s\S]{0,400}registerWhale\(hit\);/);
  assert.match(follow, /persistWhaleAlert\(hit\);/);
  // The chart's markers are that record, through the Active Flow reply.
  const ov = src("client/src/components/chartOverlays.tsx");
  assert.match(ov, /const af = useActiveFlow\(symbol, \{ enabled: active && \(p\.flow \|\| p\.finra\) \}\);/);
  // Before: worst case in seconds from the flagging scan; from the trade on SPX, QQQ, SPY; from the trade on a watch-list name.
  assert.deepEqual([(holdMs + pollMs) / 1000, (scanMs + holdMs + pollMs) / 1000, (120_000 + holdMs + pollMs) / 1000], [80, 110, 200], "the answer to the check as the code stood: not within a minute");
  // Now: the chart also asks the alert record for anything newer, every 15 seconds while the session is open.
  assert.equal(WHALE_SINCE_POLL_MS, 15_000);
  assert.deepEqual([WHALE_SINCE_POLL_MS / 1000, (scanMs + WHALE_SINCE_POLL_MS) / 1000, (120_000 + WHALE_SINCE_POLL_MS) / 1000], [15, 45, 135], "from the scan; from the trade on SPX, QQQ, SPY; from the trade on a watch-list name (its scan is every 2 minutes)");
  assert.match(ov, /queryKey: \["\/api\/whales\/since", symbol\]/);
  assert.match(ov, /refetchInterval: WHALE_SINCE_POLL_MS/);
  assert.match(ov, /enabled: active && p\.flow && !!symbol && !!r && r\.sessionOpen && !r\.sample/, "only while the session is open, the markers are on, and never on the sample edition");
  assert.match(ov, /selectFlowMarkers\(mergeFlowAlerts\(baseAlerts, newer\), times/);
  // The route reads the alert record only: no Schwab, no FINRA, nothing held.
  const route = af.slice(af.indexOf('app.get("/api/whales/since"'), af.indexOf('app.get("/api/active-flow"'));
  assert.ok(route.length > 200);
  assert.match(route, /getWhaleAlertHistoryOrNull\(\{ days: 1, symbol: key, limit: WHALE_SINCE_MAX_ROWS \}\)/);
  assert.ok(!/schwab|finra|getPriceHistory|buildActiveFlow|held\./i.test(route.replace(/no Schwab request, no FINRA request/, "")), "the alert record only");
  assert.match(route, /state: "not_read"/, "a failed database read is not an empty list");
  // The pure parts.
  const rows = [
    { id: 3, occ: "SPY 3", type: "C", strike: 750, expiration: "2026-12-22", detectedAt: 3_000, premium: 4e6 },
    { id: 2, occ: "SPY 2", type: "P", strike: 720, expiration: "2026-12-23", detectedAt: 2_000, premium: 3e6 },
    { id: 1, occ: "SPY 1", type: "C", strike: 745, expiration: "2026-12-22", detectedAt: 1_000, premium: 2.6e6 },
    { id: 9, occ: "bad", type: "X", strike: 1, expiration: "2026-12-22", detectedAt: 9_000, premium: 5e6 },
    { id: 8, occ: "zero", type: "C", strike: 1, expiration: "2026-12-22", detectedAt: 9_000, premium: 0 },
  ];
  assert.deepEqual(alertsSince(rows, 1_000).map((a) => a.id), [2, 3], "newer than the cursor only, oldest first; a row that is not a call or put, or has no premium, is left out");
  assert.deepEqual(alertsSince(rows, 1_000)[0], { id: 2, occ: "SPY 2", type: "P", strike: 720, expiry: "2026-12-23", detectedAt: 2_000, premium: 3e6 });
  assert.deepEqual(alertsSince(rows, NaN).map((a) => a.id), [1, 2, 3]);
  const base = alertsSince(rows, 0).slice(0, 2);
  const merged = mergeFlowAlerts(base, alertsSince(rows, 0));
  assert.deepEqual(merged.map((a) => a.id), [1, 2, 3], "each alert once");
  assert.deepEqual(mergeFlowAlerts(base, null), base);
  assert.notEqual(mergeFlowAlerts(base, []), base, "a copy");
  assert.equal(sinceCursor(base, 500_000), 440_000, "no alert newer than a minute before the read: ask from a minute before it");
  assert.equal(sinceCursor([{ ...base[0], detectedAt: 499_000 }], 500_000), 499_000, "else from the newest alert the read holds");
  // A merged alert becomes a marker on its candle like any other.
  const t0 = 1_800_000_000;
  const sel = selectFlowMarkers(mergeFlowAlerts([], [{ id: 7, type: "C", strike: 750, expiry: "2026-12-22", detectedAt: (t0 + 310) * 1000, premium: 4e6 }]), [t0, t0 + 300, t0 + 600]);
  assert.deepEqual(sel.shown.map((m) => m.t), [t0 + 300]);
  assert.match(WHALE_MARKER_DELAY, /every 30 seconds/);
  assert.match(WHALE_MARKER_DELAY, /every 2 minutes/);
  assert.match(WHALE_MARKER_DELAY, /new alerts every 15 seconds/);
  assert.match(WHALE_MARKER_DELAY, /not measured on the live site\./);
  assert.ok(!BANNED.test(WHALE_MARKER_DELAY));
});

// ── Polish from the screen-fit review ────────────────────────────────────────────────────────────────────────

test("close the gap: the card's place takes its drawn height and only the panels resting under it move up", () => {
  const items: Item[] = [
    { id: "a", x: 0, y: 0, w: 8, h: 16 },   // drawn 9 rows tall
    { id: "side", x: 8, y: 0, w: 4, h: 20 }, // beside it: stays
    { id: "b", x: 0, y: 16, w: 4, h: 6 },   // under a
    { id: "c", x: 4, y: 16, w: 4, h: 8 },   // under a
    { id: "d", x: 0, y: 22, w: 4, h: 5 },   // under b
    { id: "wide", x: 0, y: 27, w: 12, h: 5 }, // under everything, also under side
  ];
  const out = closeGap(items, "a", 9, 4);
  const y = (id: string) => out.find((i) => i.id === id)!.y;
  assert.equal(out.find((i) => i.id === "a")!.h, 9);
  assert.deepEqual([y("side"), y("b"), y("c"), y("d")], [0, 9, 9, 15]);
  assert.equal(y("wide"), 20, "stops under the panel beside the card (rows 0 to 20), not through it");
  assert.equal(anyOverlap(out), false);
  for (const i of out) { const was = items.find((x) => x.id === i.id)!; assert.ok(i.y <= was.y && i.x === was.x && i.w === was.w && (i.id === "a" || i.h === was.h), `${i.id}: only ever up`); }
  // Never under the panel's minimum, never taller than it was, and nothing to do is nothing done.
  assert.equal(closeGap(items, "a", 2, 6).find((i) => i.id === "a")!.h, 6);
  assert.deepEqual(closeGap(items, "a", 30, 4), items);
  assert.deepEqual(closeGap(items, "nope", 3, 1), items);
  assert.notEqual(closeGap(items, "a", 30, 4), items, "a copy, never the saved list itself");
  // On every preset and class: closing any panel to its minimum height leaves no overlap and moves nothing down.
  for (const pr of PRESETS) for (const cls of ["tablet", "desktop", "wide"] as const) {
    const b = presetBoard(pr.key)!, lay = boardLayout(b, cls);
    for (const it of lay) {
      const min = panelMeta(b.panels.find((p) => p.id === it.id)!.key)!.min[cls].h;
      const o = closeGap(lay, it.id, min, min);
      assert.equal(anyOverlap(o), false, `${pr.key} ${cls} ${it.id}`);
      for (const n of o) assert.ok(n.y <= lay.find((x) => x.id === n.id)!.y, `${pr.key} ${cls} ${it.id}: ${n.id} moved down`);
    }
  }
  const ws = src("client/src/workspace/Workspace.tsx");
  assert.match(ws, /gapRows >= 2 && item\.w >= 4/, "offered only when two rows or more would be freed");
  assert.match(ws, /commit\(closeGap\(layout, id, rows, minOf\(id\)\.h\)\)/, "done when the reader asks, never by itself");
});

test("a preset board saved without a tablet layout takes the preset's; a saved tablet place is never overwritten", () => {
  for (const pr of PRESETS) {
    const want = presetBoard(pr.key)!.panels;
    const old: BoardPanel[] = want.map((p) => ({ ...p, pos: { desktop: p.pos.desktop, phone: p.pos.phone } }));
    const up = upgradeSavedPanels(pr.key, old);
    assert.deepEqual(up.map((p) => p.pos.tablet), want.map((p) => p.pos.tablet), `${pr.key}: the preset's tablet places`);
    assert.deepEqual(up.map((p) => [p.pos.desktop, p.pos.phone]), old.map((p) => [p.pos.desktop, p.pos.phone]), `${pr.key}: desktop and phone untouched`);
    assert.equal(old.some((p) => p.pos.tablet), false, "the saved list itself is not changed");
    // Desktop rearranged by the reader: the tablet form still comes, desktop stays theirs.
    const moved = old.map((p, i) => (i === 0 ? { ...p, pos: { ...p.pos, desktop: { ...p.pos.desktop!, h: p.pos.desktop!.h + 1 } } } : p));
    if (pr.key !== "flow") assert.deepEqual(upgradeSavedPanels(pr.key, moved)[0].pos.desktop, moved[0].pos.desktop);
    // One tablet place saved: nothing is filled in or overwritten.
    const mine = { x: 0, y: 90, w: 6, h: 9 };
    const some = old.map((p, i) => (i === 1 ? { ...p, pos: { ...p.pos, tablet: mine } } : p));
    const kept = upgradeSavedPanels(pr.key, some, { name: "Mine", ticker: "QQQ" });
    assert.deepEqual(kept[1].pos.tablet, mine, pr.key);
    assert.equal(kept.filter((p) => p.pos.tablet).length, 1, `${pr.key}: the rest are built from desktop as before`);
    // A panel added or removed: left as it is.
    const fewer = upgradeSavedPanels(pr.key, old.slice(1), { name: "Mine", ticker: "QQQ" });
    assert.equal(fewer.some((p) => p.pos.tablet), false, pr.key);
    assert.ok(checkBoard({ name: "B", ticker: "SPY", preset: pr.key, panels: up }, "b1").ok);
  }
  // No preset: nothing to take a tablet form from.
  const free: BoardPanel[] = [{ id: "a1", key: "mag7", pin: null, pos: { desktop: { x: 0, y: 0, w: 12, h: 5 } } }];
  assert.deepEqual(upgradeSavedPanels(null, free), free);
});

test("a Flow board still exactly as the preset set it out takes the Flow summary; one the reader changed does not", () => {
  // The preset before R-W9, as a client of that build saved it.
  const before: Array<[string, [number, number, number, number], [number, number, number, number], number]> = [
    ["options-flow", [0, 23, 12, 8], [0, 48, 6, 8], 5], ["off-exchange", [8, 0, 4, 5], [0, 16, 3, 10], 2], ["flow-alerts", [0, 16, 7, 7], [0, 26, 6, 7], 3], ["net-premium", [8, 5, 4, 11], [3, 16, 3, 10], 1],
    ["contract-chart", [0, 31, 12, 15], [3, 33, 3, 15], 6], ["chart-active-flow", [0, 0, 8, 16], [0, 0, 6, 16], 0], ["ticker-flow", [7, 16, 5, 7], [0, 33, 3, 15], 4],
  ];
  const order = before.map((_, i) => i).sort((a, b) => before[a][3] - before[b][3]);
  const phoneY = new Map<number, number>();
  let y = 0;
  for (const i of order) { phoneY.set(i, y); y += panelMeta(before[i][0])!.def.phone.h; }
  const saved = (tablet: boolean): BoardPanel[] => before.map(([key, d, t], i) => ({ id: `f-${i + 1}`, key, pin: null,
    pos: { desktop: { x: d[0], y: d[1], w: d[2], h: d[3] }, ...(tablet ? { tablet: { x: t[0], y: t[1], w: t[2], h: t[3] } } : {}), phone: { x: 0, y: phoneY.get(i)!, w: 1, h: panelMeta(key)!.def.phone.h } } }));
  const now = presetBoard("flow")!.panels;
  for (const tablet of [true, false]) {
    assert.deepEqual(upgradeSavedPanels("flow", saved(tablet), { name: "Flow", ticker: "SPY" }), now, `tablet saved ${tablet}`);
    assert.deepEqual(upgradeSavedPanels("flow", saved(tablet)), now);
    // Changed by the reader in any way: left as it is (with the preset's tablet form only when it has none and its panels are the preset's, which seven are not).
    const renamed = upgradeSavedPanels("flow", saved(tablet), { name: "My flow", ticker: "SPY" });
    assert.equal(renamed.length, 7); assert.equal(renamed.some((p) => p.key === "flow-summary"), false);
    const reTicker = upgradeSavedPanels("flow", saved(tablet), { name: "Flow", ticker: "QQQ" });
    assert.equal(reTicker.length, 7);
    const movedOne = saved(tablet).map((p, i) => (i === 2 ? { ...p, pos: { ...p.pos, desktop: { ...p.pos.desktop!, h: 9 } } } : p));
    assert.deepEqual(upgradeSavedPanels("flow", movedOne, { name: "Flow", ticker: "SPY" }), movedOne);
    const pinned = saved(tablet).map((p, i) => (i === 3 ? { ...p, pin: "QQQ" } : p));
    assert.deepEqual(upgradeSavedPanels("flow", pinned, { name: "Flow", ticker: "SPY" }), pinned);
  }
});

test("polish: rows lead on the board's Unusual activity rows; the chart's own mark is kept clear; the header holds one line at 1024", () => {
  const card = src("client/src/components/TickerFlowCard.tsx");
  assert.match(src("client/src/workspace/registry.tsx"), /"ticker-flow": panel\(\(\) => import\("@\/components\/TickerFlowCard"\), \(p\) => \(\{ \.\.\.sym\(p\), rowsFirst: true \}\)\)/);
  assert.match(card, /\{!rowsFirst && <p className="text-xs text-muted-foreground" data-testid="ticker-flow-not-a-pick">/, "the Chart tab's face keeps the caveat");
  assert.match(card, /\{rowsFirst && <p className="mt-1" data-testid="ticker-flow-not-a-pick">\{FLOW_NOT_A_PICK\} \{TIER_NOT_A_PICK\}<\/p>\}/, "on a board the same words are behind the toggle, not dropped");
  assert.match(card, /\{!rowsFirst && <p className="text-xs text-muted-foreground" data-testid="ticker-flow-tier-rules">\{tierRulesShort\(\)\}<\/p>\}/);
  assert.match(card, /\{gateShort\(d\?\.gates\)\} What traded, largest dollars first; not a pick\./, "the face names the gate in one line (R-W2) and still says it is not a pick");
  assert.equal(gateShort(), "Gate: 100+ contracts, 2x open interest, within 90 days.");
  assert.equal(gateShort({ minVolume: 1500, minVolOi: 3, maxDte: 30 }), "Gate: 1,500+ contracts, 3x open interest, within 30 days.");
  const chart = src("client/src/components/LightweightCandlestick.tsx");
  assert.match(chart, /placeLevelLabels\(lineItems, \{ width, height \}, \[\.\.\.gammaBlocks, \.\.\.insiderBlocks, \.\.\.markerBlocks, \.\.\.logoBlock\]\)/, "a level label never sits on the chart library's mark");
  const dash = src("client/src/pages/dashboard.tsx");
  assert.match(dash, /flex shrink-0 items-center gap-1\.5 whitespace-nowrap rounded-full border px-2 py-0\.5 \$\{cfg\.cls\}/, "the session pill never wraps");
  assert.match(dash, /<div className="flex flex-col items-end gap-0\.5 whitespace-nowrap">\s*<LiveClock \/>/, "nor the clock");
  assert.match(dash, /<div className="hidden shrink-0 whitespace-nowrap md:flex">\s*<SchwabStatusPill/, "nor the data pill");
  // The Contract chart's place on the Flow preset holds its volume pane.
  const cc = presetBoard("flow")!.panels.find((p) => p.key === "contract-chart")!;
  assert.ok(cc.pos.desktop!.h >= 17 && cc.pos.tablet!.h >= 16);
});

// ── R-W14: the whale rule against an independent recomputation ──────────────────────────────────────────────

/** The rule as its documentation states it (shared/whaleWords.ts gateSentence, server/flowConfig.ts defaults), written
 *  here from those words alone, not from isWhale's code: every clause must hold. */
function ruleSays(c: { premium: number; askSide: boolean; dte: number; delta: number; volume: number; openInterest: number }): boolean {
  if (!(c.premium >= 2_500_000)) return false;                       // $2.5M or more traded on the contract today
  if (!c.askSide) return false;                                      // on the ask side
  if (!(c.dte >= 1 && c.dte <= 3)) return false;                     // 1 to 3 days to expiry
  const d = Math.abs(c.delta);
  if (d !== 0 && !(d >= 0.2 && d <= 0.8)) return false;              // delta 0.20 to 0.80 (a missing delta is not judged)
  if (c.openInterest === 0) return true;                             // a new strike
  return c.volume / c.openInterest >= 15;                            // or volume at least 15 times open interest
}

test("R-W14 check: isWhale agrees with an independent recomputation of the stated rule on 20,000 fixtures and every boundary", async (t) => {
  // flowAlertEngine.ts cannot be imported without the database packages, so the gate's own code is loaded from its
  // source text (as tests/quant/flow-gate-review.test.ts does): gateInputs() and isWhale(), nothing rewritten.
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const engine = src("server/flowAlertEngine.ts");
  const start = engine.indexOf("export function gateInputs("), end = engine.indexOf("// ─── Per-ticker scan");
  assert.ok(start > 0 && end > start);
  const tmp = mkdtempSync(path.join(os.tmpdir(), "workspace-review-"));
  t.after(() => { try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ } });
  writeFileSync(path.join(tmp, "gate.ts"), [
    `import { getFlowConfig } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "server/flowConfig.ts")).href)};`,
    `import { askSideRead } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "server/flowAttribution.ts")).href)};`,
    "type SchwabFlowContract = any; type FlowSummary = any;",
    engine.slice(start, end),
  ].join("\n"));
  const { isWhale } = (await import(pathToFileURL(path.join(tmp, "gate.ts")).href)) as { isWhale: (c: any, s?: any) => { whale: boolean; reason: string } };
  const { resetFlowConfig, getFlowConfig } = await import("../../server/flowConfig");
  resetFlowConfig();
  const cfg = getFlowConfig();
  assert.deepEqual([cfg.premiumFloor, cfg.volOiRatio, cfg.minDte, cfg.maxDte, cfg.requiredTag, cfg.deltaMin, cfg.deltaMax], [2_500_000, 15, 1, 3, "AT_ASK", 0.2, 0.8], "the defaults the rule's sentence states");
  const TAGS = ["ABOVE_ASK", "AT_ASK", "MID", "AT_BID", "BELOW_BID"] as const;
  const mk = (f: { volume: number; openInterest: number; mid: number; dte: number; delta: number; tag: string; type: "C" | "P" }) => {
    const newStrike = f.openInterest === 0;
    // The contract as the scanner builds it (server/schwabFlow.ts): notional = volume x mid x 100; 999 marks a new strike.
    const c: any = { occ: "T", type: f.type, strike: 100, expiration: "2026-12-22", dte: f.dte, volume: f.volume, openInterest: f.openInterest, volOiRatio: newStrike ? 999 : f.volume / f.openInterest, isNewStrike: newStrike,
      bid: f.mid - 0.05, ask: f.mid + 0.05, last: f.mid, mid: f.mid, notional: f.volume * f.mid * 100, iv: 20, tag: f.tag, sideKnown: true, sentiment: "NEUTRAL", delta: f.type === "P" ? -f.delta : f.delta, gamma: 0, theta: 0, vega: 0, mark: f.mid, tradeTimeMs: null, quoteTimeMs: null };
    const want = ruleSays({ premium: f.volume * f.mid * 100, askSide: f.tag === "AT_ASK" || f.tag === "ABOVE_ASK", dte: f.dte, delta: f.delta, volume: f.volume, openInterest: f.openInterest });
    return { c, want };
  };
  // A fixed pseudo-random stream: the same 20,000 contracts every run.
  let seed = 20261220;
  const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  let agree = 0, whales = 0, n = 0;
  const miss: string[] = [];
  const run = (f: Parameters<typeof mk>[0]) => {
    const { c, want } = mk(f);
    const got = isWhale(c, null);
    n++;
    if (got.whale === want) agree++; else if (miss.length < 5) miss.push(`${JSON.stringify(f)}: rule ${want}, isWhale ${got.whale} (${got.reason})`);
    if (got.whale) { whales++; assert.ok(got.reason.length > 0); }
  };
  for (let i = 0; i < 20_000; i++) {
    run({ volume: pick([50, 400, 2_000, 5_000, 12_000, 40_000]) + Math.floor(r() * 50), openInterest: pick([0, 0, 10, 100, 300, 800, 2_000, 20_000]), mid: pick([0.4, 1.2, 2.5, 5, 6.25, 12, 30]),
      dte: pick([0, 1, 2, 3, 4, 7, 30]), delta: pick([0, 0.05, 0.19, 0.2, 0.35, 0.5, 0.8, 0.81, 0.97]), tag: pick(TAGS), type: pick(["C", "P"] as const) });
  }
  // Every boundary, one clause at a time, from a contract that passes: $2.5M exactly (5,000 x $5.00 x 100), 15x exactly, 1 and 3 days, delta 0.20 and 0.80.
  const base = { volume: 5_000, openInterest: 200, mid: 5, dte: 2, delta: 0.5, tag: "AT_ASK", type: "C" as const };
  const edges: Array<[string, Partial<typeof base>, boolean]> = [
    ["passes", {}, true], ["$2.5M exactly", { openInterest: 333 }, true], ["one contract under $2.5M", { volume: 4_999 }, false],
    ["15x exactly", { volume: 6_000, openInterest: 400 }, true], ["just under 15x", { volume: 6_000, openInterest: 401 }, false], ["new strike", { openInterest: 0 }, true],
    ["0 days", { dte: 0 }, false], ["1 day", { dte: 1 }, true], ["3 days", { dte: 3 }, true], ["4 days", { dte: 4 }, false],
    ["delta 0.20", { delta: 0.2 }, true], ["delta 0.19", { delta: 0.19 }, false], ["delta 0.80", { delta: 0.8 }, true], ["delta 0.81", { delta: 0.81 }, false], ["delta not computed", { delta: 0 }, true],
    ["above the ask", { tag: "ABOVE_ASK" }, true], ["between", { tag: "MID" }, false], ["at the bid", { tag: "AT_BID" }, false], ["a put at the ask", { type: "P" as const }, true],
  ];
  for (const [name, over, want] of edges) {
    const f = { ...base, ...over };
    assert.equal(mk(f).want, want, `the rule as stated: ${name}`);
    assert.equal(isWhale(mk(f).c, null).whale, want, `isWhale: ${name}`);
    run(f);
  }
  assert.deepEqual(miss, [], `disagreements (first 5 of ${n - agree})`);
  assert.equal(agree, n);
  assert.ok(whales >= 100 && whales <= n / 4, `${whales} of ${n} fixtures are whales: both answers are exercised`);
  // The sentence the screen shows states the same clauses.
  const { gateSentence } = await import("../../shared/whaleWords");
  const s = gateSentence(cfg);
  for (const re of [/\$2\.5 million/, /15 times/, /1 to 3 calendar days/, /0\.20/, /0\.80/, /ask/i]) assert.match(s, re, `the gate sentence names ${re}`);
});
