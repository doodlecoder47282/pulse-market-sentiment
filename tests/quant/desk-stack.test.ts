// The Trade Desk tab in its Customize stack (HMDI-3 part 5, docs/HMDI_FRAMEWORK.md section 4): the tab's cards are
// registered panels, the reads several cards share sit in one data module under the keys they always had (one poll
// each), a card that is hidden, collapsed or in a closed section is named in "Copy for AI", and a link from Signals
// into a card expands it when it is collapsed and says so when it is hidden. The desk never places orders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DESK_AI_CARDS, DESK_CARDS, DESK_FEED_CARDS, DESK_SECTIONS, DESK_SECTION_KEYS, DESK_ZONE_CODES, DESK_ZONE_LABEL, deskAiCard, deskAiExpected, deskFeedAi, deskScopeWords, deskSection,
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
  // A card the save does not know is placed at its default position, around the card the save holds (#376).
  assert.deepEqual(effectiveLayout({ order: ["order-flow"], hidden: [], collapsed: [] }, ALL).order, ALL);
  // Regime's saved layout with Order Flow hidden is read as before.
  const regime = effectiveLayout({ order: ["canary", "regime-panel"], hidden: ["order-flow"], collapsed: [] }, ["regime-panel", "canary", "thermal-heatmap", "order-flow"]);
  assert.deepEqual([regime.hidden, regime.order.includes("order-flow"), [...regime.order].sort()], [["order-flow"], false, ["canary", "regime-panel", "thermal-heatmap"]]);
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
  assert.deepEqual(deskSection("charts", ["desk-playbook", "desk-intraday"], split), { id: "desk-charts", label: "the playbook with squeeze and intraday charts with pivots" });
  assert.deepEqual(deskSection("charts", ["order-flow", "desk-vix", "desk-gamma"], split), { id: "desk-charts-order-flow", label: "order flow, the VIX chart and the gamma map" });
  assert.equal(deskSectionIdFor(split, "desk-vix"), "desk-charts-order-flow");
  assert.equal(deskSectionIdFor(split, "desk-intraday"), "desk-charts");
  assert.equal(deskSectionIdFor(ALL, "desk-odte-map"), "desk-map");
  assert.equal(deskSectionIdFor(noLevels, "desk-odte-map"), "desk-map");
  assert.equal(deskSectionIdFor(ALL, "desk-board"), null);
  assert.equal(deskSectionIdFor(noLevels, "desk-chart-levels"), null, "not in the order");
  // The feed's command bar is drawn by every open block that draws a feed card (order flow is not one).
  assert.deepEqual([...DESK_FEED_CARDS], ["desk-playbook", "desk-intraday", "desk-vix", "desk-gamma"]);
  assert.ok(isDeskFeedCard("desk-vix") && !isDeskFeedCard("order-flow") && !isDeskFeedCard("desk-board"));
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
    assert.ok(src(`client/src/components/${f}.tsx`).includes(`useAiCard(useMemo(() => deskAiCard("${id}", `), `${f} registers ${id}, built once per reply`);
  }
  assert.ok(src("client/src/components/OfiHistogram.tsx").includes('<CardDetails id="order-flow"'));
  assert.match(src("client/src/components/TradeDesk.tsx"), /const ai = useMemo\(\(\) => \(data \? deskFeedAi\(card, data, fmt\.ts\(data\.capturedAt\)\) : deskAiCard\(card, isLoading \? "loading" : "unavailable", null\)\), \[card, data, isLoading\]\);\s*useAiCard\(ai\);/);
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
  // The ladder's rows as the card draws them: the strike and the card's own zone label. A zone's note is not on the
  // card, so it is not copied (review of #379).
  assert.deepEqual(full.details!.slice(-3), ["Strike 730: CALL WALL", "Strike 720: PUT WALL", DESK_ZONE_CODES]);
  assert.ok(!full.details!.some((x) => /largest put side/.test(x)), "no zone note");
  assert.match(src("client/src/components/TradeDesk.tsx"), /const zoneLabel = DESK_ZONE_LABEL;/, "one set of labels for the card and the copied row");
  assert.ok(src("client/src/components/TradeDesk.tsx").includes(DESK_ZONE_CODES), "the codes' footnote is the card's own sentence");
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
  assert.match(dash, /const openHeatPath = \(\) => \{\s*requestReveal\("heatseeker", "odte-forward", \['\[data-testid="quick-details-heat-forward"\]', '\[data-widget="odte-forward"\]:not\(\[hidden\]\)'\]\);\s*setActiveTab\("heatseeker"\);\s*\};/);
  // The stack decides first: the page opens no section itself, so a hidden card's section is not saved open.
  assert.doesNotMatch(dash, /openQuickDetails/);
  assert.match(dash, /requestReveal\("tradedesk", "desk-odte-map", \['\[data-testid="odte-map-card"\]', '\[data-widget="desk-odte-map"\]:not\(\[hidden\]\)'\]\);/);
  assert.doesNotMatch(dash, /onOpenMap=\{\(\) => \{ openQuickDetails\("heat-forward"\); setActiveTab\("heatseeker"\); \}\}/, "the link no longer only opens the section");
  // Both tabs take the ask the way the Chart tab does: through the layout store once it is read, then a scroll.
  const hook = src("client/src/lib/useStackReveal.ts");
  assert.match(hook, /if \(!ask \|\| !ready\) return;\s*takeReveal\(tab, ask\.at\);\s*if \(Date\.now\(\) - ask\.at > REVEAL_ASK_MS\) return;/, "an ask older than 10 s is dropped, not acted on");
  assert.match(hook, /export const REVEAL_ASK_MS = 10_000;/);
  assert.match(hook, /if \(act === "hidden"\) \{ setStackNotice\(tab, hiddenNotice\(panelMeta\(ask\.id\)\?\.title \?\? "That card", tabName\)\); return; \}/);
  assert.match(hook, /if \(act === "expand"\) set\(setCollapsed\(layout, ask\.id, false\)\);\s*onShown\?\.\(ask\.id\);\s*scrollWhenReady\(ask\.targets\);/);
  assert.match(src("client/src/components/Heatseeker.tsx"), /const notice = useStackReveal\("heatseeker", "Heatseeker", layout, ready, set, \(id\) => \{ if \(id === "odte-forward"\) openQuickDetails\("heat-forward"\); \}\);[\s\S]*<StackNoticeLine tab="heatseeker" notice=\{notice\} \/>/);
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
  assert.match(own, /if \(active\) claimPoll\(key, me\);/, "the place is claimed while drawing, so the first draw already knows who polls");
  assert.match(own, /useSyncExternalStore\(subscribePolls, \(\) => active && pollOwner\(key\) === me, \(\) => false\)/);
  // Each card that shares a read calls the one hook; none holds a second copy of the request.
  assert.match(src("client/src/components/OdteMapCard.tsx"), /const q = useOdteMapRead<MapResp>\(symbol\);/);
  assert.match(src("client/src/components/ChartLevelsCard.tsx"), /const q = useOdteMapRead<MapResp>\(symbol\);/);
  for (const f of ["OdteMapCard", "ChartLevelsCard", "IntoCloseCard"]) assert.doesNotMatch(src(`client/src/components/${f}.tsx`), /queryKey: \["\/api\/odte\/map", symbol\]/, `${f} holds no copy of the map read`);
  for (const f of ["DeskBoard", "ChartLevelsCard"]) assert.doesNotMatch(src(`client/src/components/${f}.tsx`), /queryKey: \["\/api\/desk\/board"\]/, `${f} holds no copy of the board read`);
  // The tab: its cards in the stack, the picks held above them, and only the cards drawn counted.
  const d = src("client/src/components/TradeDesk.tsx");
  assert.doesNotMatch(d, /useQuery<TradeDeskPayload>/);
  assert.match(d, /const drawn = useMemo\(\(\) => layout\.order\.filter\(\(id\) => !layout\.collapsed\.includes\(id\)\), \[layout\]\);/);
  assert.match(d, /<DeskTabProvider whole order=\{layout\.order\} drawn=\{drawn\} editing=\{editing\}>\s*<WidgetStack tab="tradedesk" defaults=\{DEFAULTS\} frames=\{FRAMES\} bare wide=\{WIDE\} spacing="space-y-4"\s*lead=\{<AiContextButton testId="ai-context-copy-tradedesk" [^>]*\/>\}\s*head=\{<DeskHead \/>\} local=\{DESK_LOCAL\} onEditingChange=\{onEditing\} \/>/);
  assert.match(d, /const feed = drawnHere\.some\(isDeskFeedCard\);/);
  assert.match(d, /\{s\.open && feed && <DeskFeedHead \/>\}/, "the feed's bar is drawn (and the feed observed) only in an open section that draws a feed card");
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

test("the first draw knows who polls: a place claimed while drawing, no second draw to learn it (review of #379)", async () => {
  const { claimPoll, joinPoll, leavePoll, pollOwner, pollWatchers, subscribePolls, CLAIM_MS } = await import("../../client/src/lib/pollOwners.ts");
  const key = "/api/trade-desk|1d-claims";
  const head = Symbol("head"), a = Symbol("a"), b = Symbol("b");
  let told = 0;
  const off = subscribePolls(() => { told++; });
  // Three watchers are drawn in one pass: each claims, and each already reads the right answer.
  claimPoll(key, head); claimPoll(key, a); claimPoll(key, b); claimPoll(key, a);
  assert.deepEqual([pollOwner(key) === head, pollOwner(key) === a, pollOwner(key) === b], [true, false, false]);
  assert.equal(told, 0, "a claim tells nobody: it never changes who polls");
  // Their effects join in another order (children first): the owner is the same, so no card is drawn again for it.
  joinPoll(key, a); joinPoll(key, b);
  assert.equal(pollOwner(key), head, "the first to claim still owns the poll while its effect has not run");
  joinPoll(key, head);
  assert.equal(pollOwner(key), head);
  assert.equal(pollWatchers(key), 3);
  leavePoll(key, head);
  assert.equal(pollOwner(key), a, "the next in line polls");
  leavePoll(key, a); leavePoll(key, b);
  assert.equal(pollOwner(key), null);
  // A claim never joined (a draw React threw away) stops counting after CLAIM_MS; a watcher that did join owns it.
  const ghost = Symbol("ghost"), real = Symbol("real");
  const t0 = 1_000_000;
  claimPoll(key, ghost, t0); claimPoll(key, real, t0); joinPoll(key, real);
  assert.equal(pollOwner(key, t0 + 100), ghost);
  assert.equal(pollOwner(key, t0 + CLAIM_MS + 1), real);
  leavePoll(key, ghost); leavePoll(key, real);
  assert.equal(pollOwner(key), null);
  off();
  // The cards are not drawn again by the stack, and the stack draws the tab's own cards without a lazy suspension.
  const d = src("client/src/components/TradeDesk.tsx");
  assert.match(d, /\.map\(\(\[k, C\]\) => \[k, memo\(C\) as unknown as ComponentType<PanelProps>\]\)\);/);
  for (const b of ["PlaybookBody", "IntradayBody", "VixBody", "GammaBody"]) assert.ok(d.includes(`const ${b} = memo(function ${b}(`), `${b} is memoised`);
  for (const k of DESK_CARDS) assert.ok(new RegExp(`"${k}": Desk\\w+Card`).test(d), `${k} is drawn from the loaded module`);
  assert.match(src("client/src/components/WidgetStack.tsx"), /const Panel = \(local\?\.\[id\] \?\? w\.component\) as ComponentType<PanelProps>;/);
  // The picks and the stack are two contexts: Customize and a move do not reach the cards.
  const data = src("client/src/components/tradedesk/deskData.tsx");
  assert.match(data, /const picks = useMemo<DeskTab>\(\(\) => \(\{ whole, range, setRange, pivotSystem, setPivotSystem \}\), \[whole, range, pivotSystem\]\);/);
  assert.match(d, /function DeskSection\([^)]*\) \{\s*const tab = useDeskStack\(\)!;/);
  // A section whose id changes (a split section) reads the new id's own saved choice.
  assert.match(src("client/src/components/QuickDetails.tsx"), /if \(cur\.id !== id\) \{ cur = \{ id, open: initialOpen\(id, startClosed\) \}; setState\(cur\); \}/);
});

test("no banned word in any line the desk's Copy for AI can emit (review of #379)", async () => {
  const pb = await import("../../server/playbook.ts");
  const { protocolBook } = await import("../../shared/protocols.ts");
  const { SIGNED_TICK_VOLUME_NOTE } = await import("../../shared/flowLabels.ts");
  const lines: string[] = [];
  const take = (c: { title: string; read: string | null; readAt?: string | null; states?: string[]; details?: string[] }) => lines.push(c.title, c.read ?? "", c.readAt ?? "", ...(c.states ?? []), ...(c.details ?? []));
  // The feed cards, from the server's own builders over fixtures that reach every squeeze line and every zone.
  const gam = (o: any = {}) => ({ callWall: 720, putWall: 700, callWallGex: 1e9, putWallGex: -1e9, zeroGamma: 712, regime: "negative", totalGex: -1e10, maxPain: 710, pcrOi: 2, profile: [{ strike: 715, gex: 4e8 }, { strike: 705, gex: -5e8 }, { strike: 708, gex: 9e8 }], gammaProfile: [], gexCrossoverStrike: 711, ...o }) as any;
  const pivots: any = { classic: { pp: 715, r1: 721, r2: 730, r3: 740, s1: 704, s2: 699.6, s3: 690 }, camarilla: { h3: 722.5, h4: 729.2, h5: 736, l3: 709.2, l4: 702.5, l5: 689.2 }, fibonacci: {}, priorOhlc: { open: 0, high: 0, low: 0, close: 0 } };
  const cases: Array<{ spot: number; gamma: any; term: number | null; vix: [number | null, number | null]; vvix: number; skew: number }> = [
    { spot: 701, gamma: gam(), term: 1.08, vix: [28, 6], vvix: 130, skew: 160 },
    { spot: 719, gamma: gam({ totalGex: 2e10, regime: "positive", pcrOi: 0.5, zeroGamma: 705 }), term: 0.8, vix: [13, -6], vvix: 80, skew: 120 },
    { spot: 712.2, gamma: gam({ pcrOi: 1 }), term: null, vix: [null, null], vvix: 90, skew: 125 },
    { spot: 716, gamma: gam({ totalGex: 2e10, regime: "positive", zeroGamma: 700 }), term: 1, vix: [18, 0], vvix: 100, skew: 130 },
  ];
  let triggers = 0, zones = 0;
  for (const c of cases) {
    const squeeze = pb.computeSqueezeIndicator({ spot: c.spot, gamma: c.gamma, term: { ratio9dOver30d: c.term } as any, vix: { value: c.vix[0], changePct: c.vix[1] } as any, vvix: { value: c.vvix } as any, skew: { value: c.skew } as any });
    const gammaMap = pb.buildGammaMap(c.gamma, c.spot);
    const playbook = pb.buildDailyPlaybook({ symbol: "SPY", spot: c.spot, pivots, gamma: c.gamma, squeeze, vix: { value: c.vix[0], changePct: c.vix[1] } as any, term: { ratio9dOver30d: c.term } as any, marketScore: 40 } as any);
    triggers += squeeze.triggers.length + squeeze.riskFactors.length; zones += gammaMap.hedgeZones.length;
    const feed = { capturedAt: 1, range: "1d", interval: "1m", dataState: "ok", quotes: { spx: { price: c.spot * 10, changePct: 0.2 }, spy: { price: c.spot, changePct: -0.1 }, vix: { price: 18, changePct: null } }, pivots: { spx: pivots, spy: pivots, vix: pivots }, playbook, squeeze, gammaMap, sections: {} };
    for (const id of DESK_FEED_CARDS) take(deskFeedAi(id, feed, "3:00:00 PM ET"));
    // The server's own words, whether or not a card copies them today.
    lines.push(...squeeze.triggers, ...squeeze.riskFactors, squeeze.label, gammaMap.narrative, ...gammaMap.hedgeZones.map((z: any) => z.note));
  }
  assert.ok(triggers >= 12 && zones >= 8, `the fixtures reach the squeeze lines (${triggers}) and the zones (${zones})`);
  assert.ok(lines.some((l) => /put wall 700/.test(l)) && lines.some((l) => /call wall 720/.test(l)), "both wall lines are among them");
  // Every state line a card can write, and each card's fixed words.
  for (const id of DESK_CARDS) { take(deskAiCard(id, "loading", null)); take(deskAiCard(id, "unavailable", null)); take(deskFeedAi(id, null, null)); }
  lines.push(...Object.values(DESK_AI_CARDS), ...Object.values(DESK_ZONE_LABEL), DESK_ZONE_CODES, SIGNED_TICK_VOLUME_NOTE);
  // The rule book as the Protocols card copies it, the level record's limits and the protocol note.
  for (const p of protocolBook()) lines.push(p.name, p.trigger, p.expected, p.cancel, p.structure);
  const limits = src("server/levelRecord.ts").match(/const LIMITS = \[([\s\S]*?)\];/)![1];
  const note = src("server/protocolEngine.ts").match(/note: `(Each protocol is[^`]*)`/)![1];
  lines.push(limits, note, src("server/ofiPayload.ts").match(/methodNote: "([^"]*)"/)![1]);
  assert.match(limits, /It does not say whether a level holds or breaks next time\./);
  assert.match(note, /^Each protocol is a hand-set rule from the desk owner's description of his own read\./);
  assert.match(SIGNED_TICK_VOLUME_NOTE, /each bar's whole volume gets the sign of its close-to-close change/);
  // The words each card's own line adds around its reply (the text of its useAiCard call, values left out).
  for (const f of ["DeskBoard", "DeskProtocols", "LevelRecordCard", "SetupLogCard", "EventReplayCard", "RegimePredictPanel", "EdgeStatsPanel", "OdteMapCard", "ChartLevelsCard", "PositionSizer"]) {
    const s = src(`client/src/components/${f}.tsx`);
    const at = s.indexOf("useAiCard(useMemo(() => deskAiCard(");
    const call = s.slice(at, s.indexOf("// Built once per reply", at));
    assert.ok(at > 0 && call.length > 40, f);
    lines.push(...[...call.matchAll(/"([^"\n]*)"|`([^`]*)`/g)].map((m) => (m[1] ?? m[2] ?? "").replace(/\$\{[^}]*\}/g, " ")));
  }
  // The house's list with its past forms (shared/gamePlanRules.ts BANNED_WORDS_RE).
  const { BANNED_WORDS_RE } = await import("../../shared/gamePlanRules.ts");
  const bad = lines.filter((l) => BANNED_WORDS_RE.test(l) || BANNED.test(l)).map((l) => `${(l.match(BANNED_WORDS_RE) ?? l.match(BANNED))![0]}: ${l.slice(0, 160)}`);
  assert.deepEqual(bad, [], `${lines.length} lines checked`);
  assert.ok(lines.length > 200, `${lines.length} lines checked`);
  // Only the reader's own typed levels come from this device's storage, and they are labelled as theirs.
  const lv = src("client/src/components/ChartLevelsCard.tsx");
  assert.match(lv, /\.\.\.checks\.map\(\(c\) => `Your level \$\{aiRow\(c\)\}`\)/);
  for (const f of ["TradeDesk", "DeskBoard", "DeskProtocols", "LevelRecordCard", "SetupLogCard", "EventReplayCard", "RegimePredictPanel", "EdgeStatsPanel", "OdteMapCard", "PositionSizer"]) {
    assert.doesNotMatch(src(`client/src/components/${f}.tsx`), /localStorage/, `${f} reads nothing from this device's storage`);
  }
  assert.doesNotMatch(src("client/src/lib/deskStack.ts"), /localStorage/);
});
