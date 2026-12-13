// The Trade Desk tab in its Customize stack (HMDI-3 part 5, docs/HMDI_FRAMEWORK.md section 4): the tab's cards are
// registered panels, the reads several cards share sit in one data module under the keys they always had (one poll
// each), a card that is hidden, collapsed or in a closed section is named in "Copy for AI", and a link from Signals
// into a card expands it when it is collapsed and says so when it is hidden. The desk never places orders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DESK_AI_CARDS, DESK_CARDS, DESK_FEED_CARDS, DESK_SECTIONS, DESK_SECTION_KEYS, deskAiCard, deskAiExpected, deskFeedAi, deskFeedLead, deskScopeWords, deskSection,
  deskSectionIdFor, deskSectionOf, isDeskFeedCard,
} from "../../client/src/lib/deskStack.ts";
import { MAX_CHAIN_TICKERS, MAX_PANELS, PANELS, PRESETS, STACK_KEYS, chainTickers, checkBoard, checkWidgetLayout, panelMeta, panelTicker, presetBoard } from "../../shared/workspacePanels.ts";
import { addPanelToBoard, effectiveLayout, hiddenNotice, hideWidget, revealAction, setCollapsed, stackBlocks } from "../../shared/widgetStack.ts";
import { formatAiContext, wordCount } from "../../shared/aiContext.ts";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const BANNED = /\b(buy|buys|buying|sell|sells|selling|take|takes|taking|will|target|targets|bias)\b/i;
const ALL = [...DESK_CARDS] as string[];

test("the Trade Desk cards are registered panels, in the tab's order, with the key Order Flow already had", () => {
  assert.deepEqual(ALL, [
    "desk-close", "desk-board", "desk-playbook", "desk-intraday", "order-flow", "desk-vix", "desk-gamma", "desk-protocols", "desk-level-record", "desk-setups",
    "desk-odte-map", "desk-chart-levels", "desk-events", "desk-regime-ahead", "desk-edge", "desk-sizer",
  ]);
  for (const k of DESK_CARDS) {
    const m = panelMeta(k);
    assert.ok(m, k);
    assert.ok(m!.tabs.includes("tradedesk"), `${k} is offered on the Trade Desk tab`);
    assert.ok(STACK_KEYS.includes(k));
    assert.ok(!BANNED.test(`${m!.title} ${m!.blurb}`), `${k} words`);
    assert.ok(wordCount(`${m!.title} ${m!.blurb}`) <= 40, `${k} title and blurb`);
    if (k !== "order-flow") assert.equal(m!.home, "Trade Desk");
  }
  // Order Flow is the panel Regime always had: same key, same home, now offered on both tabs.
  const of = panelMeta("order-flow")!;
  assert.deepEqual([of.title, of.home, [...of.tabs]], ["Order Flow", "Regime", ["regime", "tradedesk"]]);
  assert.equal(new Set(PANELS.map((p) => p.key)).size, PANELS.length, "no key twice");
  // The server's key check (PUT /api/layout/:tab) takes the new keys and refuses any other.
  assert.deepEqual(checkWidgetLayout("tradedesk", { order: ["desk-board", "desk-close"], hidden: ["desk-sizer"], collapsed: ["desk-board"] }),
    { ok: true, layout: { order: ["desk-board", "desk-close"], hidden: ["desk-sizer"], collapsed: ["desk-board"] } });
  assert.equal(checkWidgetLayout("tradedesk", { order: ALL, hidden: [], collapsed: [] }).ok, true);
  assert.match((checkWidgetLayout("tradedesk", { order: ["desk-nope"] }) as any).error, /unknown widget/);
  assert.match((checkWidgetLayout("tradedesk", { order: ["desk-board"], hidden: ["desk-order"] }) as any).error, /unknown widget/);
  assert.match((checkWidgetLayout("tradedesks", { order: ["desk-board"] }) as any).error, /unknown tab/);
  // A layout saved before this part: none (the tab had no stack), or one that holds only older keys. Every default shows.
  assert.deepEqual(effectiveLayout(null, ALL), { order: ALL, hidden: [], collapsed: [] });
  assert.deepEqual(effectiveLayout({ order: ["order-flow"], hidden: [], collapsed: [] }, ALL).order, ["order-flow", ...ALL.filter((k) => k !== "order-flow")]);
  // Regime's saved layout with Order Flow hidden is read as before.
  assert.deepEqual(effectiveLayout({ order: ["canary", "regime-panel"], hidden: ["order-flow"], collapsed: [] }, ["regime-panel", "canary", "thermal-heatmap", "order-flow"]),
    { order: ["canary", "regime-panel", "thermal-heatmap"], hidden: ["order-flow"], collapsed: [] });
});

test("ticker and chain: no Trade Desk card follows a board ticker or reads a chain for one; the board's limits hold", () => {
  // What each card reads on the tab is what it reads on a board: the index, a fixed list, or nothing from the market.
  for (const k of DESK_CARDS) {
    const m = panelMeta(k)!;
    assert.deepEqual([m.ticker, m.chain], ["market", false], k);
    assert.equal(panelTicker({ ticker: "AAPL" }, { key: k, pin: null }), null, `${k} has no ticker on a board`);
  }
  // The cards take no ticker from the registry: the tab's own S&P 500 default is what each draws.
  const reg = src("client/src/workspace/registry.tsx");
  const desk = src("client/src/components/TradeDesk.tsx");
  for (const [k, name] of [["desk-close", "DeskCloseCard"], ["desk-board", "DeskBoardCard"], ["desk-playbook", "DeskPlaybookCard"], ["desk-intraday", "DeskIntradayCard"], ["desk-vix", "DeskVixCard"], ["desk-gamma", "DeskGammaCard"],
    ["desk-protocols", "DeskProtocolsCard"], ["desk-level-record", "DeskLevelRecordCard"], ["desk-setups", "DeskSetupsCard"], ["desk-odte-map", "DeskOdteMapCard"], ["desk-chart-levels", "DeskChartLevelsCard"],
    ["desk-events", "DeskEventsCard"], ["desk-regime-ahead", "DeskRegimeAheadCard"], ["desk-edge", "DeskEdgeCard"], ["desk-sizer", "DeskSizerCard"]] as const) {
    assert.ok(reg.includes(`"${k}": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "${name}"),`), k);
    assert.match(desk, new RegExp(`export function ${name}\\(\\{ size = null \\}: CardProps\\) \\{\\s*return <DeskCardShell card="${k}" onBoard=\\{size != null\\}>`), `${name} takes no ticker`);
  }
  for (const c of ["<OdteMapCard />", "<ChartLevelsCard />", "<EventReplayCard />", '<IntoCloseCard testId="desk-into-close" />']) assert.ok(desk.includes(c), `${c}: the card's own S&P 500 default, no symbol passed`);
  // So a board at the chain limit still takes any of them, and none adds a chain ticker.
  const pins = ["AAPL", "MSFT", "NVDA", "AMZN", "META", "TSLA", "GOOGL", "QQQ"];
  const eight = pins.map((t, i) => ({ id: `hg${i + 1}`, key: "heat-grid", pin: t, pos: {} }));
  assert.equal(chainTickers({ ticker: "SPY", panels: eight }).length, MAX_CHAIN_TICKERS);
  const withDesk = [...eight, ...ALL.map((k, i) => ({ id: `td${i + 1}`, key: k, pin: null, pos: {} }))];
  assert.equal(chainTickers({ ticker: "SPY", panels: withDesk }).length, MAX_CHAIN_TICKERS);
  assert.equal(checkBoard({ name: "Desk", ticker: "SPY", preset: null, panels: withDesk, version: 0 }, "desk-board-1").ok, true);
  // The 8-chain limit itself still holds on a board that holds desk cards.
  const nine = [...withDesk, { id: "hh9", key: "heat-header", pin: "IWM", pos: {} }];
  assert.match((checkBoard({ name: "Desk", ticker: "SPY", preset: null, panels: nine, version: 0 }, "desk-board-1") as any).error, /at most 8 option chains/);
  // 40 panels at most, and an unknown key is refused.
  const full = Array.from({ length: MAX_PANELS }, (_, i) => ({ id: `db${i + 1}`, key: "desk-board", pin: null, pos: {} }));
  const board = { id: "b1", name: "Desk", preset: null, ticker: "SPY", panels: full, version: 0, updatedAt: 0 };
  assert.match((addPanelToBoard(board, "desk-odte-map") as any).error, /40 panels/);
  assert.equal(checkBoard({ name: "Desk", ticker: "SPY", preset: null, panels: full, version: 0 }, "b1").ok, true);
  assert.match((checkBoard({ name: "Desk", ticker: "SPY", preset: null, panels: [...full, { id: "x", key: "desk-board", pin: null, pos: {} }], version: 0 }, "b1") as any).error, /at most 40 panels/);
  assert.match((checkBoard({ name: "Desk", ticker: "SPY", preset: null, panels: [{ id: "x", key: "desk-trade", pin: null, pos: {} }], version: 0 }, "b1") as any).error, /unknown panel/);
  const added = addPanelToBoard({ ...board, panels: full.slice(0, 3) }, "desk-odte-map");
  assert.equal(added.ok, true);
  assert.equal(added.ok && added.board.panels[3].pin, null);
  // Old boards still load: every preset as it was saved passes the same check.
  for (const p of PRESETS) {
    const b = presetBoard(p.key)!;
    assert.equal(checkBoard({ name: b.name, ticker: b.ticker, preset: b.preset, panels: b.panels, version: 0 }, b.id).ok, true, p.key);
    assert.ok(!b.panels.some((x) => x.key.startsWith("desk-")), `${p.key} is unchanged`);
  }
  // Every default and minimum size is at least the card's readable height at the normal row height (40 px rows, 12 px gaps).
  for (const k of DESK_CARDS) {
    const m = panelMeta(k)!;
    for (const h of [m.min.desktop.h, m.def.desktop.h, m.min.phone.h, m.def.phone.h]) assert.ok(h * 40 + (h - 1) * 12 >= m.minPx, `${k}: ${h} rows hold ${m.minPx} px`);
  }
});

test("sections: the four More detail sections keep their ids and words, and a part of one names what it holds", () => {
  assert.deepEqual(DESK_SECTION_KEYS, ["charts", "rules", "map", "research"]);
  for (const k of DESK_SECTION_KEYS) assert.deepEqual(deskSection(k, DESK_SECTIONS[k].cards, ALL), { id: DESK_SECTIONS[k].id, label: DESK_SECTIONS[k].label });
  assert.equal(deskSectionOf("desk-close"), null);
  assert.equal(deskSectionOf("desk-gamma"), "charts");
  assert.equal(deskSectionOf("order-flow"), "charts");
  assert.equal(deskSectionOf("desk-sizer"), "research");
  // The stack draws the default as six blocks: two cards, then the four sections.
  const frames = DESK_SECTION_KEYS.map((k) => ({ id: DESK_SECTIONS[k].id, ids: DESK_SECTIONS[k].cards }));
  assert.deepEqual(stackBlocks(ALL, [], frames).map((b) => [b.frame, b.rows.flat().join("+")]), [
    [null, "desk-close"], [null, "desk-board"],
    ["desk-charts", "desk-playbook+desk-intraday+order-flow+desk-vix+desk-gamma"],
    ["desk-rules", "desk-protocols+desk-level-record+desk-setups"],
    ["desk-map", "desk-odte-map+desk-chart-levels"],
    ["desk-research", "desk-events+desk-regime-ahead+desk-edge+desk-sizer"],
  ]);
  // A card hidden: the section keeps its id (its saved choice, and the link that opens it) and names the cards left.
  const noLevels = ALL.filter((k) => k !== "desk-chart-levels");
  assert.deepEqual(deskSection("map", ["desk-odte-map"], noLevels), { id: "desk-map", label: "today's option map" });
  assert.deepEqual(deskSection("research", ["desk-events", "desk-regime-ahead", "desk-edge"], ALL.filter((k) => k !== "desk-sizer")), { id: "desk-research", label: "past releases, the regime read and the edge record" });
  // A card moved between two of a section's cards: the first part keeps the id, the second has its own.
  const split = ["desk-playbook", "desk-intraday", "desk-board", "order-flow", "desk-vix", "desk-gamma"];
  assert.deepEqual(stackBlocks(split, [], frames).map((b) => [b.frame, b.rows.flat().join("+")]), [["desk-charts", "desk-playbook+desk-intraday"], [null, "desk-board"], ["desk-charts", "order-flow+desk-vix+desk-gamma"]]);
  assert.deepEqual(deskSection("charts", ["desk-playbook", "desk-intraday"], split), { id: "desk-charts", label: "the playbook and squeeze and S&P 500 and SPY intraday charts with pivots" });
  assert.deepEqual(deskSection("charts", ["order-flow", "desk-vix", "desk-gamma"], split), { id: "desk-charts-order-flow", label: "order flow, the VIX chart and the gamma map" });
  assert.equal(deskSectionIdFor(split, "desk-vix"), "desk-charts-order-flow");
  assert.equal(deskSectionIdFor(split, "desk-intraday"), "desk-charts");
  assert.equal(deskSectionIdFor(ALL, "desk-odte-map"), "desk-map");
  assert.equal(deskSectionIdFor(noLevels, "desk-odte-map"), "desk-map");
  assert.equal(deskSectionIdFor(ALL, "desk-board"), null);
  assert.equal(deskSectionIdFor(noLevels, "desk-chart-levels"), null, "not in the order");
  // The feed's command bar is drawn by the block that holds the first feed card drawn.
  assert.deepEqual([...DESK_FEED_CARDS], ["desk-playbook", "desk-intraday", "desk-vix", "desk-gamma"]);
  assert.ok(isDeskFeedCard("desk-vix") && !isDeskFeedCard("order-flow") && !isDeskFeedCard("desk-board"));
  assert.equal(deskFeedLead(split, new Set(split)), "desk-playbook");
  assert.equal(deskFeedLead(split, new Set(["order-flow", "desk-vix", "desk-gamma"])), "desk-vix", "the playbook and the charts collapsed");
  assert.equal(deskFeedLead(split, new Set(["order-flow", "desk-board"])), null, "no feed card drawn: no bar, and the feed is not asked");
  for (const s of Object.values(DESK_SECTIONS)) { for (const c of s.cards) assert.ok(ALL.includes(c)); assert.ok(!BANNED.test(s.label), s.label); }
});

test("Copy for AI: a hidden or collapsed card is named, and a drawn card in a closed section keeps its line", () => {
  const def = { order: ALL, hidden: [] as string[], collapsed: [] as string[] };
  // The default: the fourteen cards inside the sections, under the ids they register with once their section is opened.
  const e0 = deskAiExpected(def);
  assert.deepEqual(e0.map((x) => x.id), ALL.slice(2));
  for (const x of e0) assert.equal(x.why, "its section was closed, so its data was not read on this screen");
  const l = setCollapsed(hideWidget(def, "desk-sizer"), "desk-board", true);
  const e = deskAiExpected(l);
  assert.ok(e.some((x) => x.id === "stack:desk-board" && x.title === DESK_AI_CARDS["desk-board"] && x.why === "collapsed to its header in Customize on this tab"));
  assert.ok(e.some((x) => x.id === "stack:desk-sizer" && x.why === "hidden in Customize on this tab"));
  assert.ok(!e.some((x) => x.id === "desk-sizer"), "a hidden card is named once");
  // A card that registered (its section open) is not named; one that did not is.
  const text = formatAiContext({ tab: "Trade Desk", copiedAt: "3:00 PM ET on 2026-12-14", cards: [deskAiCard("desk-odte-map", "ok", "SPX 2026-12-14, spot 7,250, intraday")], notLoaded: e });
  assert.match(text, /^## 0DTE map \(the day's option map by strike\)\nRead: SPX 2026-12-14, spot 7,250, intraday/m);
  const notRead = text.split("## Not read on this screen")[1];
  assert.ok(!/0DTE map/.test(notRead) && /- Level board \(the index's two cases and the nearest levels by ticker\): collapsed to its header in Customize on this tab/.test(notRead));
  assert.match(notRead, /- Position sizer \(your own inputs; nothing is sent to a broker\): hidden in Customize on this tab/);
  // Every card hidden: every card named, none twice.
  assert.deepEqual(deskAiExpected({ order: [], collapsed: [] }).map((x) => x.id), ALL.map((k) => `stack:${k}`));
  for (const t of Object.values(DESK_AI_CARDS)) assert.ok(!BANNED.test(t) && wordCount(t) <= 40, t);
  // Each card in a section registers under its own key (Order Flow under the id it always had).
  for (const [f, id] of [["DeskProtocols", "desk-protocols"], ["LevelRecordCard", "desk-level-record"], ["SetupLogCard", "desk-setups"], ["OdteMapCard", "desk-odte-map"], ["ChartLevelsCard", "desk-chart-levels"],
    ["EventReplayCard", "desk-events"], ["RegimePredictPanel", "desk-regime-ahead"], ["EdgeStatsPanel", "desk-edge"], ["PositionSizer", "desk-sizer"], ["DeskBoard", "desk-board"]] as const) {
    assert.ok(src(`client/src/components/${f}.tsx`).includes(`useAiCard(deskAiCard("${id}", `), `${f} registers ${id}`);
  }
  assert.ok(src("client/src/components/OfiHistogram.tsx").includes('<CardDetails id="order-flow"'));
  assert.match(src("client/src/components/TradeDesk.tsx"), /useAiCard\(data \? deskFeedAi\(card, data, fmt\.ts\(data\.capturedAt\)\) : deskAiCard\(card, isLoading \? "loading" : "unavailable", null\)\);/);
  // The sizer copies no account figure.
  assert.match(src("client/src/components/PositionSizer.tsx"), /its figures stay on the card: they are not copied/);
});

test("Copy for AI reads: taken from the reply as it is, with states said and no number made up", () => {
  assert.deepEqual(deskAiCard("desk-board", "loading", null), { id: "desk-board", title: DESK_AI_CARDS["desk-board"], order: 35, read: "being read", readAt: null, states: ["loading"] });
  assert.equal(deskAiCard("desk-board", "unavailable", null).read, "not read: the request failed or the source did not answer");
  assert.deepEqual(deskAiCard("desk-setups", "ok", "3 logged", { at: "Dec 14, 3:00 PM", states: [null, "rules v2", false], details: ["a", "", null, "b"] }),
    { id: "desk-setups", title: DESK_AI_CARDS["desk-setups"], order: 30 + ALL.indexOf("desk-setups") * 5, read: "3 logged", readAt: "Dec 14, 3:00 PM", states: ["rules v2"], details: ["a", "b"] });
  const feed = {
    capturedAt: 1, range: "1d", interval: "1m", dataState: "partial", dataStateReason: "Schwab chain not read",
    quotes: { spx: { price: 7250.5, changePct: 0.41 }, spy: { price: 724.1, changePct: null }, vix: null },
    pivots: { spx: { classic: { pp: 7240, r1: 7260, r2: 7280, s1: 7220, s2: 7200 } }, spy: null, vix: null },
    playbook: null, squeeze: null, gammaMap: null, sections: { gammaMap: { reason: "no chain" } },
  };
  assert.equal(deskFeedAi("desk-intraday", null, null).read, "being read");
  const intra = deskFeedAi("desk-intraday", feed, "3:00:00 PM ET");
  assert.equal(intra.read, "SPX 7,250.50 (+0.41%); SPY 724.10, change not read");
  assert.deepEqual(intra.states, ["feed partial: Schwab chain not read", "1m bars, 1 day"]);
  assert.deepEqual(intra.details, ["SPX classic pivots: PP 7,240.00, R1 7,260.00, R2 7,280.00, S1 7,220.00, S2 7,200.00 (from the prior day's bar)"]);
  assert.equal(deskFeedAi("desk-vix", feed, null).read, "VIX not read", "a missing quote is said, never zero");
  assert.equal(deskFeedAi("desk-playbook", feed, null).read, "playbook not read");
  assert.deepEqual(deskFeedAi("desk-playbook", feed, null).states, ["feed partial: Schwab chain not read", "playbook unavailable", "squeeze unavailable"]);
  const g = deskFeedAi("desk-gamma", feed, null);
  assert.deepEqual([g.read, g.states, g.details], ["gamma map not read", ["feed partial: Schwab chain not read", "gamma map unavailable"], ["no chain"]]);
  const full = deskFeedAi("desk-gamma", { ...feed, dataState: "ok", quotes: { ...feed.quotes, spy: { price: 724.1 } }, gammaMap: { regime: "negative", zeroGamma: 726, narrative: "Below the flip.", hedgeZones: [{ strike: 720, zone: "put-wall", note: "largest put side" }, { strike: 730, zone: "call-wall", note: "" }] } }, null);
  assert.equal(full.read, "SPY chain: negative gamma; zero-gamma flip 726.00; price 724.10");
  assert.deepEqual(full.details!.slice(-2), ["Strike 730: call-wall", "Strike 720: put-wall, largest put side"]);
  // The squeeze tally is said as a tally, never as odds.
  const pb = deskFeedAi("desk-playbook", { ...feed, playbook: { headline: "Range day", summary: "Inside the walls.", keyLevels: { resistance: [{ level: 7300, label: "ceiling" }], support: [] }, scenarios: [], gameplan: [] }, squeeze: { score: 12, label: "quiet", triggers: [], riskFactors: [] } }, null);
  assert.equal(pb.read, "Range day");
  assert.ok(pb.details!.includes("Gamma squeeze tally +12 (quiet): a hand-set tally of the conditions listed, not odds, not graded."));
  assert.ok(pb.details!.includes("Resistance: ceiling 7,300.00"));
});

test("off the tab: each card says what it covers, and on a board that it does not follow the board ticker", () => {
  assert.equal(deskScopeWords("desk-odte-map", true), "The S&P 500 index, as on the Trade Desk tab. It does not follow the board ticker.");
  assert.equal(deskScopeWords("desk-odte-map", false), "The S&P 500 index, as on the Trade Desk tab.");
  assert.equal(deskScopeWords("desk-board", true), "SPX, SPY, QQQ, the VIX and index futures. It does not follow the board ticker.");
  assert.equal(deskScopeWords("desk-gamma", true), "SPX, SPY and the VIX, as on the Trade Desk tab. It does not follow the board ticker.");
  assert.equal(deskScopeWords("desk-edge", false), "The desk's own graded record.");
  assert.equal(deskScopeWords("desk-sizer", true), "Your own inputs, for the S&P 500. It does not follow the board ticker.");
  for (const k of DESK_CARDS) for (const onBoard of [true, false]) { const w = deskScopeWords(k, onBoard); assert.ok(!BANNED.test(w) && wordCount(w) <= 40, w); }
});

test("a link from Signals into a card: collapsed, it is expanded and shown; hidden, the tab says so (review of #377)", () => {
  const heat = { order: ["heat-header", "odte-forward"], collapsed: ["odte-forward"] };
  assert.equal(revealAction(heat, "odte-forward"), "expand");
  assert.equal(revealAction({ order: ["heat-header"], collapsed: [] }, "odte-forward"), "hidden");
  assert.equal(revealAction({ order: ["heat-header", "odte-forward"], collapsed: [] }, "odte-forward"), "shown");
  assert.equal(hiddenNotice(panelMeta("odte-forward")!.title, "Heatseeker"), "Path to the close is hidden on the Heatseeker tab. Turn it on in Customize.");
  assert.equal(hiddenNotice(panelMeta("desk-odte-map")!.title, "Trade Desk"), "0DTE map is hidden on the Trade Desk tab. Turn it on in Customize.");
  for (const t of [hiddenNotice("Path to the close", "Heatseeker"), hiddenNotice("0DTE map", "Trade Desk")]) assert.ok(!BANNED.test(t) && wordCount(t) <= 40, t);
  const dash = src("client/src/pages/dashboard.tsx");
  assert.match(dash, /const openHeatPath = \(\) => \{\s*openQuickDetails\("heat-forward"\);\s*requestReveal\("heatseeker", "odte-forward", \['\[data-testid="quick-details-heat-forward"\]', '\[data-widget="odte-forward"\]:not\(\[hidden\]\)'\]\);\s*setActiveTab\("heatseeker"\);\s*\};/);
  assert.match(dash, /requestReveal\("tradedesk", "desk-odte-map", \['\[data-testid="odte-map-card"\]', '\[data-widget="desk-odte-map"\]:not\(\[hidden\]\)'\]\);/);
  assert.doesNotMatch(dash, /onOpenMap=\{\(\) => \{ openQuickDetails\("heat-forward"\); setActiveTab\("heatseeker"\); \}\}/, "the link no longer only opens the section");
  // Both tabs take the ask the way the Chart tab does: through the layout store once it is read, then a scroll.
  const hook = src("client/src/lib/useStackReveal.ts");
  assert.match(hook, /if \(!ask \|\| !ready\) return;\s*takeReveal\(tab, ask\.at\);/);
  assert.match(hook, /if \(act === "hidden"\) \{ setStackNotice\(tab, hiddenNotice\(panelMeta\(ask\.id\)\?\.title \?\? "That card", tabName\)\); return; \}/);
  assert.match(hook, /if \(act === "expand"\) set\(setCollapsed\(layout, ask\.id, false\)\);\s*onShown\?\.\(ask\.id\);\s*scrollWhenReady\(ask\.targets\);/);
  assert.match(src("client/src/components/Heatseeker.tsx"), /const notice = useStackReveal\("heatseeker", "Heatseeker", layout, ready, set\);[\s\S]*<StackNoticeLine tab="heatseeker" notice=\{notice\} \/>/);
  assert.match(src("client/src/components/TradeDesk.tsx"), /const notice = useStackReveal\("tradedesk", "Trade Desk", layout, ready, set, \(id\) => \{ const sec = deskSectionIdFor\(layout\.order, id\); if \(sec\) openQuickDetails\(sec\); \}\);/);
  const line = src("client/src/components/StackNoticeLine.tsx");
  assert.match(line, /role="status"[^>]*text-\[13px\][^>]*data-testid=\{`\$\{tab\}-stack-notice`\}/);
  assert.match(line, /h-11 w-11 [^"]*lg:h-8 lg:w-8/, "the close button is 44 px under 1024 px");
});

test("wiring: shared reads are in the data module under the keys they had, one poll each, and a card not drawn asks for nothing", () => {
  const data = src("client/src/components/tradedesk/deskData.tsx");
  assert.match(data, /queryKey: \["\/api\/trade-desk", range\],/);
  assert.match(data, /const r = await apiRequest\("GET", `\/api\/trade-desk\?range=\$\{range\}`\);/);
  assert.match(data, /enabled: active,\s*refetchInterval: polls \? 30_000 : false,\s*refetchOnWindowFocus: true,\s*staleTime: 15_000,/, "the feed's timing as it was; only the first watcher polls");
  assert.match(data, /queryKey: \["\/api\/desk\/board"\],[\s\S]*?refetchInterval: polls \? 30_000 : false,\s*staleTime: 15_000,\s*retry: false,/);
  assert.match(data, /queryKey: \["\/api\/odte\/map", symbol\],[\s\S]*?enabled,\s*refetchInterval: polls \? 60_000 : false,\s*staleTime: 30_000,\s*retry: false,/);
  assert.match(data, /const polls = usePollOwner\(`\/api\/odte\/map\|\$\{symbol\}`, enabled && \(o\.poll \?\? true\)\);/);
  const own = src("client/src/lib/usePollOwner.ts");
  assert.match(own, /joinPoll\(key, me\);\s*return \(\) => leavePoll\(key, me\);/);
  assert.match(own, /useSyncExternalStore\(subscribePolls, \(\) => active && pollOwns\(key, me\), \(\) => false\)/);
  // Each card that shares a read calls the one hook; none holds a second copy of the request.
  assert.match(src("client/src/components/OdteMapCard.tsx"), /const q = useOdteMapRead<MapResp>\(symbol\);/);
  assert.match(src("client/src/components/ChartLevelsCard.tsx"), /const q = useOdteMapRead<MapResp>\(symbol\);/);
  for (const f of ["OdteMapCard", "ChartLevelsCard", "IntoCloseCard"]) assert.doesNotMatch(src(`client/src/components/${f}.tsx`), /queryKey: \["\/api\/odte\/map", symbol\]/, `${f} holds no copy of the map read`);
  for (const f of ["DeskBoard", "ChartLevelsCard"]) assert.doesNotMatch(src(`client/src/components/${f}.tsx`), /queryKey: \["\/api\/desk\/board"\]/, `${f} holds no copy of the board read`);
  // The tab: its cards in the stack, the picks held above them, and only the cards drawn counted.
  const d = src("client/src/components/TradeDesk.tsx");
  assert.doesNotMatch(d, /useQuery<TradeDeskPayload>/);
  assert.match(d, /const drawn = useMemo\(\(\) => layout\.order\.filter\(\(id\) => !layout\.collapsed\.includes\(id\)\), \[layout\]\);/);
  assert.match(d, /<DeskTabProvider whole order=\{layout\.order\} drawn=\{drawn\} editing=\{editing\}>\s*<WidgetStack tab="tradedesk" defaults=\{DEFAULTS\} frames=\{FRAMES\} bare spacing="space-y-4"\s*lead=\{<AiContextButton testId="ai-context-copy-tradedesk" [^>]*\/>\}\s*head=\{<DeskHead \/>\} onEditingChange=\{onEditing\} \/>/);
  assert.match(d, /\{s\.open && lead != null && ids\.includes\(lead\) && <DeskFeedHead \/>\}/, "the feed's bar is drawn (and the feed observed) only in an open section that draws a feed card");
  assert.match(d, /if \(!data\) \{\s*if \(tab\.whole\) return null;/, "on the tab a feed card draws nothing until the feed has answered");
  assert.match(data, /const \[range, setRange\] = useState<DeskRange>\("1d"\);\s*const \[pivotSystem, setPivotSystem\] = useState<PivotSystem>\("classic"\);/);
  // Order flow: the plain panel on the tab (waiting with the feed's cards, as before), a card of its own elsewhere.
  const of = src("client/src/components/tradedesk/DeskOrderFlow.tsx");
  assert.match(of, /if \(sec && !sec\.open\) return null;\s*return sec\?\.feed \? <AfterFeed range=\{tab\.range\}><OfiHistogram \/><\/AfterFeed> : <OfiHistogram \/>;/);
  // The page gives the tab its Copy for AI scope and turns the swipe off while customizing.
  const dash = src("client/src/pages/dashboard.tsx");
  assert.match(dash, /<DeskAiProvider>[\s\S]*<TradeDeskPanel onCustomizingChange=\{setWsArranging\} \/>[\s\S]*<\/DeskAiProvider>/);
  assert.match(src("client/src/components/tradedesk/DeskAiProvider.tsx"), /const expected = useMemo\(\(\) => deskAiExpected\(layout\), \[layout\]\);\s*return <AiContextProvider tab="Trade Desk" expected=\{expected\}>/);
  // The play maker stays outside the stack: mounted always, personal edition only.
  assert.match(d, /featureAllowed\("eod-trade-setup", edition\) && \(\s*<section>\s*<EodPlayMaker \/>/);
  assert.ok(!STACK_KEYS.some((k) => /eod|play-maker/.test(k)), "the play maker is not a registry key");
});

test("the desk never places orders, and this part adds no :has() selector", () => {
  const files = ["client/src/components/TradeDesk.tsx", "client/src/components/tradedesk/deskData.tsx", "client/src/components/tradedesk/DeskOrderFlow.tsx", "client/src/components/tradedesk/DeskAiProvider.tsx",
    "client/src/lib/deskStack.ts", "client/src/lib/usePollOwner.ts", "client/src/lib/useStackReveal.ts", "client/src/components/StackNoticeLine.tsx"];
  for (const f of files) {
    const s = src(f);
    assert.doesNotMatch(s, /:has\(|has-\[/, f);
    assert.doesNotMatch(s, /placeOrder|submitOrder|\/api\/orders?\b|\/api\/broker|\/accounts\/[^"'`]*\/orders/, `${f}: no order route`);
  }
  // The only writes the tab makes are the ones it made before: the sizer's arithmetic, the edge grader and the brief.
  const posts = [...src("client/src/components/TradeDesk.tsx").matchAll(/apiRequest\("(POST|PUT|DELETE)", "([^"]+)"/g)].map((m) => m[2]);
  assert.deepEqual(posts, ["/api/eod-setup"]);
  assert.doesNotMatch(src("client/src/components/tradedesk/deskData.tsx"), /apiRequest\("(POST|PUT|DELETE)"/);
  // The words this part adds: titles, blurbs, section words, AI titles and the off-tab lines.
  const added = [...DESK_CARDS.map((k) => `${panelMeta(k)!.title} ${panelMeta(k)!.blurb}`), ...Object.values(DESK_AI_CARDS), ...DESK_SECTION_KEYS.map((k) => DESK_SECTIONS[k].label)].join(" ");
  assert.ok(!BANNED.test(added), added.match(BANNED)?.[0]);
});
