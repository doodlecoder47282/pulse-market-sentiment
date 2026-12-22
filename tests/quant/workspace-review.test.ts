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
import { flowSummary, flowSummaryFace, flowSummaryLines, largerSide, higherNet, missingLine, tileDate, FLOW_KINDS, FLOW_KIND_PANEL, type FlowSummaryInput } from "../../shared/flowSummary";
import { wordCount } from "../../shared/aiContext";
import { volumeAccount, sharePct, dayVolumeOf } from "../../shared/volumeAccount";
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
const net = (netCall = 50.7e6, netPut = -7.8e6, over: Record<string, unknown> = {}): any => ({ kind: "ticker", symbol: "SPY", state: "ok", reason: null, freshness: "live", rollup: { netCall, netPut, steps: 2274, sessions: [{ day: "2026-12-21" }] }, ...over });
const input = (over: Partial<FlowSummaryInput> = {}): FlowSummaryInput => ({ symbol: "SPY", active: active(), big: big(), net: net(), ...over });

test("R-W9 flow summary: six kinds in one order, each with its count, its dollars, what it covers in time and the panel that shows it", () => {
  const s = flowSummary(input());
  assert.deepEqual(s.rows.map((r) => r.kind), [...FLOW_KINDS]);
  assert.deepEqual(s.rows.map((r) => r.name), ["Whale alerts", "Whales open", "Big orders", "Structures", "Net premium", "Off-exchange"]);
  assert.deepEqual(s.rows.map((r) => r.figure), ["3", "2", "2", "3", "$50.7M", "2"]);
  assert.deepEqual(s.rows.map((r) => r.noteLines), [
    ["$9.6M", "calls 73%", "7 days"], ["$6.0M", "puts 83%", "7 days"], ["$18.5M", "even", "Dec 21, 2026"],
    ["inferred", "7 days"], ["calls", "puts -$7.8M", "Dec 21, 2026"], ["near 738.00", "30 days"],
  ], "dollars, the larger side's share, and the window or the session's date: every tile says what time it covers");
  assert.deepEqual(s.rows.map((r) => r.side), ["calls", "puts", "even", null, "calls", null], "big orders within 10% are even; structures and off-exchange have no side");
  assert.deepEqual(s.rows.map((r) => r.n), [3, 2, 2, 3, 2274, 2], "every figure carries its n");
  assert.equal(s.rows[0].note, "$9.6M, calls 73%, 7 days");
  // Every kind names a registered panel, and its section inside Active flow where it has one.
  for (const k of FLOW_KINDS) {
    const p = FLOW_KIND_PANEL[k];
    assert.ok(panelMeta(p.key), `${k}: ${p.key} is a registered panel`);
    assert.equal(panelMeta(p.key)!.title, p.title);
    if (p.alt) assert.ok(panelMeta(p.alt));
    if (p.section) assert.ok(src("client/src/components/ActiveFlowSection.tsx").includes(`data-testid="${p.section}"`), `${p.section} is a section of Active flow`);
  }
  assert.equal(s.closing, "Mixed: calls larger 2, puts 1.", "two of four is not most");
  assert.equal([s.sided, s.callKinds, s.putKinds].join(","), "4,2,1");
  assert.equal(tileDate("2026-01-05"), "Jan 5, 2026");
  assert.equal(tileDate("not a date"), "not a date");
});

test("R-W9 flow summary: an earlier session is never shown as current (review of #392)", () => {
  // Big orders with none in the current session: the last session's flags, named as such with the full date.
  const last = flowSummary(input({ big: big([], { state: "ok", day: "2026-12-21", last: { day: "2026-12-18", rows: [alert("C", 2e6), alert("P", 0.2e6)] } }) }));
  assert.equal(last.rows[2].figure, "2");
  assert.deepEqual(last.rows[2].noteLines, ["$2.2M", "last session", "Dec 18, 2026"]);
  assert.match(last.rows[2].detail, /none flagged on SPY in the session of Dec 21, 2026; the last session, Dec 18, 2026, had 2 flags/);
  assert.match(last.rows[2].detail, /calls 91%/, "the share moves to Details when the session line needs its place");
  // The current session's flags carry their date too.
  assert.equal(flowSummary(input()).rows[2].noteLines[2], "Dec 21, 2026");
  assert.deepEqual(flowSummary(input({ big: big([]) })).rows[2].noteLines, ["Dec 21, 2026"]);
  // Net premium from an earlier session than the current one.
  const old = flowSummary(input({ net: net(4e6, 1e6, { freshness: "earlier_session", rollup: { netCall: 4e6, netPut: 1e6, steps: 90, sessions: [{ day: "2026-12-17" }, { day: "2026-12-18" }] } }) }));
  assert.deepEqual(old.rows[4].noteLines, ["calls", "last session", "Dec 18, 2026"]);
  assert.match(old.rows[4].detail, /net call \$4\.0M, net put \$1\.0M on SPY in the last session the record holds, Dec 18, 2026/);
  // The window tiles say their window; off-exchange says the last FINRA day it reaches when known.
  const thr = flowSummary(input({ active: active({ darkPool: { state: "ok", reason: null, levels: [{ price: 741.2, dollars: 3e9, shares: 1, days: [] }], through: "2026-12-18", daysUsed: 30, windowDays: 30 } }) }));
  assert.deepEqual(thr.rows[5].noteLines, ["near 741.20", "Dec 18, 2026"]);
});

test("R-W9 flow summary: the closing line counts kinds, and says a side is larger only when it is", () => {
  assert.equal(largerSide(10, 9.5), "even");
  assert.equal(largerSide(10, 8.9), "calls");
  assert.equal(largerSide(-3, 9), "puts", "compared by size");
  assert.equal(largerSide(0, 0), null);
  // Net premium's two figures are signed: a side only when its net figure is above zero and above the other.
  assert.deepEqual([higherNet(50e6, -8e6), higherNet(-30e6, 5e6), higherNet(10e6, 9.5e6), higherNet(0, 0)], ["calls", "puts", "even", null]);
  assert.deepEqual([higherNet(-1e6, -9e6), higherNet(-9e6, -1e6), higherNet(0, -4e6)], [null, null, null], "both nets at or under zero: neither side's premium is larger, so the kind is not counted");
  const bothNeg = flowSummary(input({ net: net(-1e6, -9e6) }));
  assert.equal(bothNeg.rows[4].side, null);
  assert.equal(bothNeg.sided, 3);
  const allCalls = flowSummary(input({ active: active({ whales: { state: "ok", reason: null, gate: null, scanner: null, alerts: [alert("C", 5e6)], rows: [alert("C", 5e6)] } }), big: big([alert("C", 3e6)]) }));
  assert.equal(allCalls.closing, "Calls larger: 4 of 4 kinds.");
  assert.deepEqual(allCalls.rows[0].noteLines, ["$5.0M", "calls 100%", "7 days"]);
  const puts = flowSummary(input({ active: active({ whales: { state: "ok", reason: null, gate: null, scanner: null, alerts: [alert("P", 5e6)], rows: [alert("P", 5e6)] } }), big: big([alert("P", 3e6)]), net: net(-1e6, 9e6) }));
  assert.equal(puts.closing, "Puts larger: 4 of 4 kinds.");
  // A share that is not all never reads 100%.
  const nearly = flowSummary(input({ big: big([alert("C", 996e4), alert("P", 4e4)]) }));
  assert.equal(nearly.rows[2].noteLines[1], "calls 99%");
  const half = flowSummary(input({ big: big([alert("P", 30e6)]) }));
  assert.equal(half.closing, "Mixed: calls larger 2, puts 2.");
});

test("R-W9 flow summary: not read is never 0, and the whole face (tile notes included) is at most 40 words in every state", () => {
  const states: Array<[string, FlowSummaryInput]> = [
    ["all read", input()],
    ["loading", { symbol: "SPY", active: undefined, big: undefined, net: undefined }],
    ["all failed", { symbol: "SPY", active: null, big: null, net: null }],
    ["empty", input({ active: active({ whales: { state: "none", reason: null, gate: null, scanner: null, alerts: [], rows: [] }, structures: { symbol: "SPY", state: "none", reason: null, rows: [], readsRead: 0, stepsRead: 0, windowDays: 7, readAtMs: 0 }, darkPool: { state: "none", reason: "no trade day in the window", levels: [], daysUsed: 0 } }), big: big([]), net: net(0, 0, { state: "none", reason: "contracts were recorded, but no volume was added after their first read" }) })],
    ["not scanned, index", input({ symbol: "$RUT", active: active({ whales: { state: "not_scanned", reason: "not on the whale scan list", gate: null, scanner: null, alerts: [], rows: [] }, darkPool: { state: "not_applicable", reason: "an index does not trade", levels: [], daysUsed: 0 } }) })],
    ["db failed", input({ active: active({ whales: { state: "not_read", reason: "database read failed", gate: null, scanner: null, alerts: [], rows: [] }, structures: { state: "not_read", reason: "read failed", rows: [], windowDays: 7 }, darkPool: { state: "not_read", reason: "FINRA files not read yet", levels: [], daysUsed: 0 } }), net: net(0, 0, { state: "not_read", rollup: null, reason: "no contract record for SPY in the last ten sessions" }) })],
    ["every tile on an earlier session", input({ big: big([], { state: "ok", last: { day: "2026-12-18", rows: [alert("C", 2e6)] } }), net: net(4e6, 1e6, { freshness: "earlier_session", rollup: { netCall: 4e6, netPut: 1e6, steps: 90, sessions: [{ day: "2026-12-18" }] } }), active: active({ darkPool: { state: "lagged", reason: null, levels: [{ price: 12345.67, dollars: 1e9, shares: 1, days: [] }], through: "2026-12-17", daysUsed: 28 } }) })],
    // $SPX: scanned for whales, but an index has no off-exchange volume (review of 2a4e530bd: 41 to 43 words).
    ...(["live", "earlier_session"] as const).flatMap((freshness) => [false, true].map((lastBig): [string, FlowSummaryInput] => [`scanned index, net premium ${freshness}, big orders ${lastBig ? "last" : "this"} session`,
      { symbol: "$SPX", active: active({ darkPool: { state: "not_applicable", reason: "an index does not trade", levels: [], daysUsed: 0 } }), net: net(50.7e6, -7.8e6, { freshness }),
        big: lastBig ? big([], { state: "ok", last: { day: "2026-12-18", rows: [alert("C", 2e6)] } }) : big() }])),
    ["even splits", input({ active: active({ whales: { state: "ok", reason: null, gate: null, scanner: null, alerts: [alert("C", 5e6), alert("P", 5e6)], rows: [alert("C", 5e6), alert("P", 5e6)] } }) })],
  ];
  let worst = 0, worstName = "";
  for (const [name, inp] of states) {
    const s = flowSummary(inp);
    assert.equal(s.rows.length, 6, name);
    // The face as drawn: every tile's name, figure and note lines, the closing line or the line that stands in its
    // place, the Details toggle, the two chips beside the closing line ("sample" and the read time), and the panel
    // header's title and ticker, which the board's scan counts (CI run 50955820179: 42 words with them).
    // With the sample chip and without it (the live edition), and with a tile's panel missing from the board.
    for (const missing of [null, ...s.rows]) for (const chip of [["sample"], []]) {
      const face = ["Flow summary", s.symbol, ...flowSummaryFace(s, missing), ...chip, "7:43 PM ET"].join(" ");
      const w = wordCount(face);
      if (w > worst) { worst = w; worstName = name; }
      assert.ok(w <= 40, `${name}: the face is ${w} words: ${face}`);
    }
    const all = [...flowSummaryFace(s), ...s.rows.map((r) => missingLine(r)), ...flowSummaryLines(s, "Monday, December 21, 2026, 2:14 PM ET")].join(" ");
    assert.ok(!BANNED.test(all), `${name}: ${all.match(BANNED)?.[0]}`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(all), name);
    for (const r of s.rows) {
      if (r.state !== "ok") { assert.ok(!/^\$?0$/.test(r.figure), `${name}: ${r.kind} must not read 0`); assert.equal(r.side, null, `${name}: ${r.kind} has no side when not read`); }
      assert.ok(r.figure.length > 0 && r.figure.length <= 12, `${name}: ${r.kind} figure "${r.figure}" fits its tile`);
      assert.ok(r.noteLines.length <= 3 && r.noteLines.every((l) => l.length <= 16), `${name}: ${r.kind} note lines ${JSON.stringify(r.noteLines)}: at most three, each fits a 150 px tile (about 125 px of text at 13 px)`);
      assert.ok(r.name.length <= 13, `${name}: ${r.name} fits beside the tile's arrow`);
      assert.match(r.detail, /\.$/);
    }
  }
  assert.ok(worst <= 40 && worst >= 30, `the fullest face is ${worst} words (${worstName})`);
  const failed = flowSummary({ symbol: "SPY", active: null, big: null, net: null });
  assert.deepEqual(failed.rows.map((r) => r.figure), Array(6).fill("not read"));
  assert.equal(failed.closing, "No kind with sides was read.");
  assert.equal(flowSummary({ symbol: "SPY", active: undefined, big: undefined, net: undefined }).closing, "Reading the flow record.");
  const idx = flowSummary(input({ symbol: "$RUT", active: active({ whales: { state: "not_scanned", reason: "not on the whale scan list", alerts: [], rows: [] }, darkPool: { state: "not_applicable", reason: "an index does not trade", levels: [] } }) }));
  assert.deepEqual([idx.rows[0].figure, idx.rows[1].figure, idx.rows[5].figure], ["not scanned", "not scanned", "not kept"]);
  // The line shown when a tile's panel is not on the board names the panel as a panel.
  assert.equal(missingLine({ panelTitle: "Off-exchange levels" }), "Add panel: Off-exchange levels.");
  const panel = src("client/src/components/panels/FlowSummaryPanel.tsx");
  assert.match(panel, /\{missing\s*\? <p [^>]*>\{missingLine\(missing\)\}<\/p>\s*: <p [^>]*>\{s\.closing\}<\/p>\}/, "in the closing line's place, so the card keeps its height");
  assert.ok(!/data-word-budget="data"[^>]*>\{r\.(figure|noteLines)/.test(panel) && !/data-word-budget="data" className=\{`whitespace-nowrap font-mono/.test(panel), "the tiles' figures and notes are counted words, not marked as data");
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
  assert.equal(a.line, "Timed from 9:35 AM ET: 7,068 of 21,362 contracts (33%). The other 14,294 traded before recording began: no time, no side.");
  assert.equal(volumeAccount({ baseline: 0, atAsk: 10, atBid: 5, between: 0, noQuote: 0 }, "9:30 AM ET").line, "All 15 contracts are timed from 9:30 AM ET.");
  assert.equal(volumeAccount({ baseline: 900, atAsk: 0, atBid: 0, between: 0, noQuote: 0 }, "1:05 PM ET").line, "None of the 900 contracts is timed: all traded before recording began at 1:05 PM ET.");
  assert.equal(volumeAccount({ baseline: 0, atAsk: 0, atBid: 0, between: 0, noQuote: 0 }, null).line, "No contracts in the record for this session.");
  // After a restart whose restore failed the record holds a second baseline row that repeats the day so far: the
  // untimed part is capped by the day's own running total, so the strip never exceeds the day's volume.
  const twice = volumeAccount({ baseline: 14_294 + 18_000, atAsk: 3_682, atBid: 3_022, between: 300, noQuote: 64, dayVolume: 21_362 }, "9:35 AM ET");
  assert.equal(twice.total, 21_362, "never more than the day's reported volume");
  assert.equal(twice.baseline, 14_294);
  assert.equal(twice.parts.reduce((n, p) => n + p.contracts, 0), 21_362);
  assert.match(twice.details.join(" "), /untimed rows sum to 32,294 contracts, more than the day's reported volume of 21,362 allows/);
  assert.equal(volumeAccount({ baseline: 500, atAsk: 900, atBid: 0, between: 0, noQuote: 0, dayVolume: 800 }, null).total, 900, "timed contracts are counted trades: never cut");
  assert.deepEqual(volumeAccount({ baseline: 14_294, atAsk: 3_682, atBid: 3_022, between: 300, noQuote: 64, dayVolume: 21_362 }, "9:35 AM ET").parts, a.parts, "a consistent record is unchanged");
  assert.equal(volumeAccount({ baseline: 14_294, atAsk: 10, atBid: 0, between: 0, noQuote: 0, dayVolume: null }, null).baseline, 14_294, "no running total: the baseline as recorded");
  assert.equal(dayVolumeOf([{ cum: 100 }, { cum: 21_362 }, { cum: null }, {}]), 21_362);
  assert.equal(dayVolumeOf([{}, { cum: 0 }]), null);
  assert.match(src("server/netPremium.ts"), /dayVolume: dayVolumeOf\(rows/);
  assert.match(a.details.join(" "), /crossed 250/, "a contract kept from mid-day is not said to be 'before the first read'");
  assert.match(volumeAccount({ baseline: 5, atAsk: 0, atBid: 0, between: 0, noQuote: 9 }, null).details.join(" "), /drawn in faint grey/);
  const ccp = src("client/src/components/panels/ContractChartPanel.tsx");
  assert.match(ccp, /Before recording: \$\{account\.baseline\.toLocaleString/, "Details print the capped figure");
  assert.ok(!/Before first read/.test(ccp));
  // A phone's short switches still say when a read failed.
  assert.match(src("client/src/components/chartOverlays.tsx"), /compact !== "phone" \|\| st\.kind === "not_read"/);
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
  assert.match(chart, /volumeAccount\(\{ baseline: data\.baseline, atAsk: data\.atAsk \?\? 0, atBid: data\.atBid \?\? 0, between: data\.between \?\? 0, noQuote: data\.noQuote \?\? 0, dayVolume: data\.dayVolume \?\? null \}/, "the strip is the stored reply's own sums");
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
  // House words in what a screen reader is told and what a tooltip shows (review of #392: "its place takes ..."):
  // every aria-label and title written in the Workspace's own files.
  for (const f of ["client/src/workspace/Workspace.tsx", "client/src/workspace/panels/PriceChartPanel.tsx", "client/src/components/panels/FlowSummaryPanel.tsx", "client/src/workspace/AddToBoard.tsx"]) {
    const text = src(f);
    for (const m of text.matchAll(/(?:aria-label|title)=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
      const said = (m[1] ?? m[2] ?? "").replace(/\$\{[^}]*\}/g, " ");
      assert.ok(!BANNED.test(said), `${f}: "${said}" holds "${said.match(BANNED)?.[0]}"`);
    }
  }
  assert.match(ws, /its place shrinks to the card's height and the panels below move up/);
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
    // With the board's own name and ticker given: still the preset untouched, so the same.
    const own = presetBoard(pr.key)!;
    assert.deepEqual(upgradeSavedPanels(pr.key, old, { name: own.name, ticker: own.ticker }).map((p) => p.pos.tablet), want.map((p) => p.pos.tablet));
    // Review of #392: a board the reader arranged, renamed or re-tickered keeps a tablet layout built from its own
    // desktop arrangement. One desktop panel moved or resized, or the name or ticker changed: no preset place is applied.
    for (const [why, list, board] of [
      ["one desktop panel resized", old.map((p, i) => (i === 0 ? { ...p, pos: { ...p.pos, desktop: { ...p.pos.desktop!, h: p.pos.desktop!.h + 1 } } } : p)), { name: own.name, ticker: own.ticker }],
      ["one desktop panel moved", old.map((p, i) => (i === old.length - 1 ? { ...p, pos: { ...p.pos, desktop: { ...p.pos.desktop!, y: p.pos.desktop!.y + 40 } } } : p)), undefined],
      ["the board renamed", old, { name: "My board", ticker: own.ticker }],
      ["the board on another ticker", old, { name: own.name, ticker: "IWM" }],
      ["a panel pinned", old.map((p, i) => (i === 0 ? { ...p, pin: "IWM" } : p)), undefined],
    ] as Array<[string, BoardPanel[], { name: string; ticker: string } | undefined]>) {
      const got = upgradeSavedPanels(pr.key, list, board);
      assert.equal(got.some((p) => p.pos.tablet), false, `${pr.key}, ${why}: no preset tablet place`);
      assert.deepEqual(got.map((p) => [p.id, p.pin, p.pos.desktop]), list.map((p) => [p.id, p.pin, p.pos.desktop]), `${pr.key}, ${why}: the list as saved`);
      // Its tablet layout is then built from its own desktop arrangement (the reading order of its desktop places).
      const lay = boardLayout({ panels: got }, "tablet");
      assert.equal(anyOverlap(lay), false);
    }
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
  // ── The later-scan path: once the scanner has seen the contract trade across scans, the premium is what traded at
  // the prices seen (before the first scan at its mid, plus since) and the side is the day's attributed prints (ask
  // share at least 55%), or the last print alone when too few prints were seen. Written here from that description.
  const laterSays = (f: { pre: number; since: number; basis: string; askShare: number | null; lastSide: string; dte: number; delta: number; volume: number; openInterest: number }): boolean => {
    if (!(f.pre + f.since >= 2_500_000)) return false;
    const ask = f.basis === "attributed-prints" ? f.askShare != null && f.askShare >= 0.55 : f.basis === "last-print-only" ? f.lastSide === "ask" : false;
    if (!ask) return false;
    if (!(f.dte >= 1 && f.dte <= 3)) return false;
    const d = Math.abs(f.delta);
    if (d !== 0 && !(d >= 0.2 && d <= 0.8)) return false;
    return f.openInterest === 0 || f.volume / f.openInterest >= 15;
  };
  let laterN = 0, laterAgree = 0, laterWhales = 0;
  const laterMiss: string[] = [];
  const runLater = (f: Parameters<typeof laterSays>[0], tag: string) => {
    // The contract's own notional and tag are set to disagree with the summary, so a pass proves the summary is used.
    const { c } = mk({ volume: f.volume, openInterest: f.openInterest, mid: 0.01, dte: f.dte, delta: f.delta, tag, type: "C" });
    const sum = { sinceFirstScan: 1_000, askVolume: 0, bidVolume: 0, midVolume: 0, unknownVolume: 0, attributedCoverage: 0.9, askShare: f.askShare, bidShare: null, premiumTraded: f.since, premiumUnattributed: 0,
      preScanPremiumAtMid: f.pre, premiumSinceFirstScan: f.since, burstPremium: 0, burstContracts: 0, burstSide: null, burstEndAtMs: null, sideBasis: f.basis, lastPrintSide: f.lastSide, intervalsWithPrint: 6 };
    const got = isWhale(c, sum);
    laterN++;
    if (got.whale === laterSays(f)) laterAgree++; else if (laterMiss.length < 5) laterMiss.push(`${JSON.stringify(f)}: rule ${laterSays(f)}, isWhale ${got.whale} (${got.reason})`);
    if (got.whale) laterWhales++;
  };
  for (let i = 0; i < 20_000; i++) {
    runLater({ pre: pick([0, 400_000, 1_250_000, 2_500_000]), since: pick([1, 900_000, 1_250_000, 1_249_999, 2_500_000, 6_000_000]), basis: pick(["attributed-prints", "attributed-prints", "last-print-only", "none"]), askShare: pick([null, 0, 0.3, 0.54, 0.55, 0.56, 0.9, 1]),
      lastSide: pick(["ask", "bid", "mid"]), dte: pick([0, 1, 2, 3, 4]), delta: pick([0, 0.19, 0.2, 0.5, 0.8, 0.81]), volume: pick([400, 3_000, 6_000, 6_015]), openInterest: pick([0, 100, 400, 401, 5_000]) }, pick(TAGS));
  }
  const lb = { pre: 1_250_000, since: 1_250_000, basis: "attributed-prints", askShare: 0.55, lastSide: "bid", dte: 2, delta: 0.5, volume: 6_000, openInterest: 400 };
  for (const [name, over, want] of [["$2.5M across the two parts, 55% at the ask", {}, true], ["one dollar short", { since: 1_249_999 }, false], ["54% at the ask", { askShare: 0.54 }, false],
    ["attributed, no share", { askShare: null }, false], ["last print only, at the ask", { basis: "last-print-only", lastSide: "ask" }, true], ["last print only, at the bid", { basis: "last-print-only" }, false], ["no side read", { basis: "none", askShare: 1, lastSide: "ask" }, false]] as Array<[string, Partial<typeof lb>, boolean]>) {
    assert.equal(laterSays({ ...lb, ...over }), want, `the later-scan rule as stated: ${name}`);
    // The contract's own tag says the opposite of the summary each time.
    assert.equal(isWhale(mk({ volume: lb.volume, openInterest: lb.openInterest, mid: 0.01, dte: lb.dte, delta: lb.delta, tag: want ? "AT_BID" : "AT_ASK", type: "C" }).c, { sinceFirstScan: 1_000, askVolume: 0, bidVolume: 0, midVolume: 0, attributedCoverage: 0.9, premiumSinceFirstScan: ({ ...lb, ...over }).since, preScanPremiumAtMid: lb.pre, sideBasis: ({ ...lb, ...over }).basis, askShare: ({ ...lb, ...over }).askShare, lastPrintSide: ({ ...lb, ...over }).lastSide, intervalsWithPrint: 6 }).whale, want, `isWhale, later scan: ${name}`);
  }
  assert.deepEqual(laterMiss, [], `later-scan disagreements (first 5 of ${laterN - laterAgree})`);
  assert.equal(laterAgree, laterN);
  assert.ok(laterWhales >= 100 && laterWhales <= laterN / 4, `${laterWhales} of ${laterN} later-scan fixtures are whales`);

  // ── From the raw chain: the scanner (server/schwabFlow.ts) derives each contract's dollars, quote side, volume
  // over open interest and new-strike flag before the gate reads them. Here those are worked out from the raw row
  // alone (volume x the quote's middle x 100; a last trade at or above the ask is the ask side; volume over open
  // interest; open interest 0 is a new strike), and the scanner plus the gate must agree, contract by contract.
  const { buildSchwabFlow } = await import("../../server/schwabFlow");
  let rawN = 0, rawWhales = 0;
  const rawMiss: string[] = [];
  for (let batch = 0; batch < 12; batch++) {
    const calls: Record<string, Record<string, unknown[]>> = {};
    const wantByStrike = new Map<number, boolean>();
    for (let i = 0; i < 250; i++) {
      const strike = 100 + i, dte = pick([0, 1, 2, 3, 4]);
      const bid = pick([0.4, 1.2, 2.4, 4.9, 6.15, 12, 30]), ask = bid + 0.2, middle = bid + 0.1;
      const where = pick(["above", "at-ask", "middle", "at-bid", "below"] as const);
      const last = where === "above" ? ask + 0.1 : where === "at-ask" ? ask : where === "middle" ? middle : where === "at-bid" ? bid : bid - 0.1;
      const volume = pick([150, 400, 2_000, 5_000, 12_000, 40_000]) + Math.floor(r() * 50), openInterest = pick([0, 0, 10, 100, 300, 800, 2_000, 20_000]);
      const delta = pick([0, 0.05, 0.19, 0.2, 0.35, 0.5, 0.8, 0.81, 0.97]);
      (calls[`2026-12-2${dte}:${dte}`] ??= {})[`${strike}.0`] = [{ strikePrice: strike, daysToExpiration: dte, totalVolume: volume, openInterest, bid, ask, last, mark: middle, delta, symbol: `T ${strike}` }];
      wantByStrike.set(strike, ruleSays({ premium: volume * middle * 100, askSide: where === "above" || where === "at-ask", dte, delta, volume, openInterest }));
    }
    // The scan as the whale scanner asks for it (scanTicker): the rule's own window, with open interest posted.
    const flow = await buildSchwabFlow("TEST", { minVolOi: 2, minVolume: 100, maxDte: 3, limit: 5_000, chain: { underlying: { last: 200 }, asOfMs: Date.UTC(2026, 11, 21, 18), oiState: { posted: true }, callExpDateMap: calls, putExpDateMap: {} } });
    assert.ok(!("error" in flow));
    if ("error" in flow) return;
    const got = new Map(flow.contracts.map((c) => [c.strike, isWhale(c, null)]));
    for (const [strike, want] of wantByStrike) {
      rawN++;
      const g = got.get(strike)?.whale ?? false; // a contract the scan dropped is not a whale
      if (g) rawWhales++;
      if (g !== want && rawMiss.length < 5) rawMiss.push(`batch ${batch} strike ${strike}: rule ${want}, scanner and gate ${g} (${got.get(strike)?.reason ?? "dropped by the scan"})`);
    }
  }
  assert.deepEqual(rawMiss, [], "raw-chain disagreements (first 5)");
  assert.ok(rawN === 3_000 && rawWhales >= 20, `${rawWhales} of ${rawN} raw contracts are whales`);

  // The sentence the screen shows states the same clauses.
  const { gateSentence } = await import("../../shared/whaleWords");
  const s = gateSentence(cfg);
  for (const re of [/\$2\.5 million/, /15 times/, /1 to 3 calendar days/, /0\.20/, /0\.80/, /ask/i]) assert.match(s, re, `the gate sentence names ${re}`);
});
