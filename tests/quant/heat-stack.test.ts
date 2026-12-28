// The Heatseeker tab in its Customize stack (HMDI-3 part 4, docs/HMDI_FRAMEWORK.md section 4): the tab's cards are
// registered panels, its reads sit in one data module under the keys they always had, a card that is hidden or
// collapsed is named in "Copy for AI", and two cards on one ticker share one poll.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HEAT_AI_CARDS, HEAT_CARDS, HEAT_LEVEL_CARDS, HEAT_MAP_CARDS, HEAT_SECTIONS, heatAiExpected, heatScopeWords, heatSection } from "../../client/src/lib/heatStack.ts";
import { joinPoll, leavePoll, pollOwner, pollOwns, pollWatchers, subscribePolls } from "../../client/src/lib/pollOwners.ts";
import { MAX_CHAIN_TICKERS, MAX_PANELS, PANELS, STACK_KEYS, chainTickers, checkBoard, checkWidgetLayout, panelMeta } from "../../shared/workspacePanels.ts";
import { addPanelToBoard, effectiveLayout, hideWidget, setCollapsed, stackBlocks } from "../../shared/widgetStack.ts";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const BANNED = /\b(buy|buys|buying|sell|sells|selling|take|takes|taking|will|target|targets|bias)\b/i;
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

test("the Heatseeker cards are registered panels, in the tab's order, with the keys two of them already had", () => {
  assert.deepEqual([...HEAT_CARDS], ["heat-header", "heat-grid", "heat-odds", "heat-bands", "depth-skew-flow", "odte-tracker", "heat-profile", "heat-sticky", "odte-forward"]);
  for (const k of HEAT_CARDS) {
    const m = panelMeta(k);
    assert.ok(m, k);
    assert.ok(m!.tabs.includes("heatseeker"), `${k} is offered on the Heatseeker tab`);
    assert.equal(m!.home, "Heatseeker");
    assert.ok(STACK_KEYS.includes(k));
    assert.ok(!BANNED.test(`${m!.title} ${m!.blurb}`), `${k} words`);
  }
  // The whole map stays the board panel it was (the GEX Sniper preset holds it).
  const whole = panelMeta("greek-map")!;
  assert.deepEqual([whole.ticker, whole.chain, whole.tabs.length], ["board", true, 0]);
  // A saved layout for the tab is checked against these keys.
  assert.deepEqual(checkWidgetLayout("heatseeker", { order: ["heat-grid", "heat-header"], hidden: ["odte-forward"], collapsed: ["heat-grid"] }),
    { ok: true, layout: { order: ["heat-grid", "heat-header"], hidden: ["odte-forward"], collapsed: ["heat-grid"] } });
  assert.match((checkWidgetLayout("heatseeker", { order: ["heat-nope"] }) as any).error, /unknown widget/);
  // A save from before the split holds none of the new cards: every default is shown, each where the defaults put it
  // around the card the save holds (shared/widgetStack.ts effectiveLayout).
  assert.deepEqual(effectiveLayout({ order: ["depth-skew-flow"], hidden: [], collapsed: [] }, [...HEAT_CARDS]).order, [...HEAT_CARDS]);
});

test("chain: each map card reads the board ticker's option chain; the path and the two older panels read none of their own", () => {
  for (const k of ["heat-header", "heat-grid", "heat-bands", "heat-profile", "heat-sticky"]) {
    const m = panelMeta(k)!;
    assert.deepEqual([m.ticker, m.chain], ["board", true], k);
  }
  assert.deepEqual([panelMeta("odte-forward")!.ticker, panelMeta("odte-forward")!.chain], ["market", false]);
  for (const k of ["depth-skew-flow", "odte-tracker"]) assert.deepEqual([panelMeta(k)!.ticker, panelMeta(k)!.chain], ["market", false], `${k} unchanged`);
  // Two map cards on one ticker are one chain; the board's limits hold with the new keys.
  const two = [{ id: "hh1", key: "heat-header", pin: null, pos: {} }, { id: "hg1", key: "heat-grid", pin: null, pos: {} }];
  assert.deepEqual(chainTickers({ ticker: "SPY", panels: two }), ["SPY"]);
  const pins = ["AAPL", "MSFT", "NVDA", "AMZN", "META", "TSLA", "GOOGL", "QQQ"];
  const eight = pins.map((t, i) => ({ id: `hg${i + 1}`, key: "heat-grid", pin: t, pos: {} }));
  assert.equal(chainTickers({ ticker: "SPY", panels: eight }).length, MAX_CHAIN_TICKERS);
  assert.equal(checkBoard({ name: "Heat", ticker: "SPY", preset: null, panels: eight, version: 0 }, "heat-board").ok, true);
  const nine = [...eight, { id: "hh9", key: "heat-header", pin: null, pos: {} }];
  assert.match((checkBoard({ name: "Heat", ticker: "SPY", preset: null, panels: nine, version: 0 }, "heat-board") as any).error, /at most 8 option chains/);
  // The path reads no chain of its own, so it fits on a board that is at the chain limit.
  const withPath = [...eight, { id: "of1", key: "odte-forward", pin: null, pos: {} }];
  assert.equal(checkBoard({ name: "Heat", ticker: "AAPL", preset: null, panels: withPath, version: 0 }, "heat-board").ok, true);
  // 40 panels at most.
  const full = Array.from({ length: MAX_PANELS }, (_, i) => ({ id: `hh${i + 1}`, key: "heat-header", pin: null, pos: {} }));
  const board = { id: "b1", name: "Heat", preset: null, ticker: "SPY", panels: full, version: 0, updatedAt: 0 };
  assert.match((addPanelToBoard(board, "heat-grid") as any).error, /40 panels/);
  assert.equal(addPanelToBoard({ ...board, panels: full.slice(0, 3) }, "heat-grid").ok, true);
  // Every default and minimum size is at least the card's readable height at the normal row height (40 px rows, 12 px gaps).
  for (const k of HEAT_CARDS) {
    const m = panelMeta(k)!;
    for (const h of [m.min.desktop.h, m.def.desktop.h, m.def.phone.h]) assert.ok(h * 40 + (h - 1) * 12 >= m.minPx, `${k}: ${h} rows hold ${m.minPx} px`);
  }
  assert.equal(new Set(PANELS.map((p) => p.key)).size, PANELS.length, "no key twice");
});

test("sections: two cards share one More detail section while they sit together", () => {
  assert.deepEqual(heatSection("live", HEAT_SECTIONS.live.cards), { id: "heat-live", label: "depth, skew, flow and the tracker" });
  assert.deepEqual(heatSection("profiles", HEAT_SECTIONS.profiles.cards), { id: "heat-profiles", label: "exposure curves and sticky zones" });
  // Apart, each has its own toggle, named for the card it holds.
  assert.deepEqual(heatSection("live", ["odte-tracker"]), { id: "heat-live-odte-tracker", label: "the tracker" });
  assert.deepEqual(heatSection("live", ["depth-skew-flow"]), { id: "heat-live-depth-skew-flow", label: "depth, skew and flow" });
  assert.deepEqual(heatSection("profiles", ["heat-sticky"]), { id: "heat-profiles-heat-sticky", label: "sticky zones" });
  // The stack draws the default as seven blocks: four cards, the two sections, the path.
  const frames = [{ id: "heat-live", ids: HEAT_SECTIONS.live.cards }, { id: "heat-profiles", ids: HEAT_SECTIONS.profiles.cards }];
  const blocks = stackBlocks([...HEAT_CARDS], [], frames);
  assert.deepEqual(blocks.map((b) => [b.frame, b.rows.flat().join("+")]), [[null, "heat-header"], [null, "heat-grid"], [null, "heat-odds"], [null, "heat-bands"], ["heat-live", "depth-skew-flow+odte-tracker"], ["heat-profiles", "heat-profile+heat-sticky"], [null, "odte-forward"]]);
  // A card moved between the two: each part of the section is its own block.
  const split = stackBlocks(["depth-skew-flow", "heat-grid", "odte-tracker"], [], frames);
  assert.deepEqual(split.map((b) => [b.frame, b.rows.flat().join("+")]), [["heat-live", "depth-skew-flow"], [null, "heat-grid"], ["heat-live", "odte-tracker"]]);
  for (const s of Object.values(HEAT_SECTIONS)) for (const c of s.cards) assert.ok((HEAT_CARDS as readonly string[]).includes(c));
});

test("Copy for AI: a hidden or collapsed card is named, and a drawn card in a closed section keeps its line", () => {
  const def = { order: [...HEAT_CARDS], hidden: [] as string[], collapsed: [] as string[] };
  // The default: only the three panels that mount when their section is opened, under the ids they register with.
  assert.deepEqual(heatAiExpected(def), [
    { id: "heat-depth-skew-flow", title: "Depth · Skew · Flow", why: "its section was closed, so its data was not read on this screen" },
    { id: "heat-tracker", title: "Live 0DTE tracker", why: "its section was closed, so its data was not read on this screen" },
    { id: "odte-forward", title: "Path to the close (0DTE Wiener map)", why: "its section was closed, so its data was not read on this screen" },
  ]);
  const l = setCollapsed(hideWidget(def, "odte-forward"), "heat-grid", true);
  const e = heatAiExpected(l);
  assert.ok(e.some((x) => x.id === "stack:heat-grid" && x.title === HEAT_AI_CARDS["heat-grid"] && x.why === "collapsed to its header in Customize on this tab"));
  assert.ok(e.some((x) => x.id === "stack:odte-forward" && x.why === "hidden in Customize on this tab"));
  assert.ok(!e.some((x) => x.id === "odte-forward"), "a hidden card is named once");
  // Every card hidden: every card named, none twice.
  const none = heatAiExpected({ order: [], collapsed: [] });
  assert.deepEqual(none.map((x) => x.id), HEAT_CARDS.map((k) => `stack:${k}`));
  for (const t of Object.values(HEAT_AI_CARDS)) assert.ok(!BANNED.test(t) && words(t) <= 40, t);
  // The line a map card shows off the tab.
  assert.equal(heatScopeWords("SPY", true), "SPY, the nearest expiry. Other expiries are on the Heatseeker tab.");
  assert.equal(heatScopeWords("$SPX", false), "$SPX, the nearest expiry. Other tickers and expiries are on the Heatseeker tab.");
  assert.ok(!BANNED.test(heatScopeWords("SPY", true) + heatScopeWords("$SPX", false)));
});

test("one poll per request: the first watcher polls, the next takes over when it leaves", () => {
  const key = "/api/heatseeker|SPY|nearest";
  const a = Symbol("a"), b = Symbol("b"), c = Symbol("c");
  let told = 0;
  const off = subscribePolls(() => { told++; });
  assert.equal(pollOwner(key), null);
  // Nobody watches yet: the first to ask polls from its first draw (no second draw to learn it).
  assert.ok(pollOwns(key, a) && pollOwns(key, b));
  joinPoll(key, a); joinPoll(key, b); joinPoll(key, a);
  assert.deepEqual([pollOwns(key, a), pollOwns(key, b)], [true, false], "two watchers, one poller");
  assert.equal(pollWatchers(key), 2, "a second join by the same watcher changes nothing");
  assert.equal(pollOwner(key), a);
  assert.equal(told, 2);
  // Another ticker is another request with its own poller.
  joinPoll("/api/heatseeker|QQQ|nearest", c);
  assert.equal(pollOwner("/api/heatseeker|QQQ|nearest"), c);
  assert.equal(pollOwner(key), a);
  leavePoll(key, a);
  assert.equal(pollOwner(key), b, "the next in line polls");
  assert.ok(pollOwns(key, b) && !pollOwns(key, a));
  leavePoll(key, a);
  leavePoll(key, b);
  assert.equal(pollOwner(key), null);
  assert.equal(pollWatchers(key), 0);
  leavePoll("/api/heatseeker|QQQ|nearest", c);
  off();
});

test("wiring: the reads are in the data module under the keys they had, and each card is asked for only while drawn", () => {
  const data = src("client/src/components/heatseeker/heatData.tsx");
  assert.match(data, /queryKey: \["\/api\/heatseeker", symbol, pickedExpiry \?\? "nearest"\],/);
  assert.match(data, /queryKey: \["\/api\/heatseeker\/levels"\],/);
  assert.match(data, /queryKey: \["\/api\/odte-tracker"\],/);
  assert.match(data, /refetchInterval: polls \? livePoll\(5_000\) : false,/, "only the watcher that owns the request polls it");
  assert.match(data, /const reads = need\(HEAT_MAP_CARDS\);/);
  assert.match(data, /enabled: reads,/, "no map card drawn: the map is not asked");
  assert.match(data, /enabled: read != null && need\(HEAT_LEVEL_CARDS\),/);
  assert.match(data, /refetchInterval: selected \? 4_000 : false,\s*enabled: !!selected,/, "the drill-down's snapshot is asked only while a strike is open");
  assert.deepEqual([...HEAT_MAP_CARDS], ["heat-header", "heat-grid", "heat-bands", "depth-skew-flow", "heat-profile", "heat-sticky"]);
  assert.deepEqual([...HEAT_LEVEL_CARDS], ["heat-header", "heat-grid", "heat-profile"]);
  // The view no longer reads anything itself.
  const h = src("client/src/components/Heatseeker.tsx");
  assert.doesNotMatch(h, /useQuery</);
  assert.match(h, /<WidgetStack tab="heatseeker" defaults=\{DEFAULTS\} frames=\{FRAMES\} bare wide=\{WIDE\} spacing="space-y-5" head=\{<HeatHead inStack \/>\} onEditingChange=\{onEditing\} \/>/);
  assert.match(h, /const drawn = useMemo\(\(\) => layout\.order\.filter\(\(id\) => !layout\.collapsed\.includes\(id\)\), \[layout\]\);/);
  for (const [k, name] of [["heat-header", "HeatHeaderCard"], ["heat-grid", "HeatGridCard"], ["heat-bands", "HeatBandsCard"], ["heat-profile", "HeatProfileCard"], ["heat-sticky", "HeatStickyCard"]] as const) {
    assert.ok(h.includes(`export function ${name}(`), name);
    assert.ok(h.includes(`card="${k}" ticker={ticker} onBoard={size != null}`), k);
  }
  // The registry draws each card from its module; the whole map keeps its panel.
  const reg = src("client/src/workspace/registry.tsx");
  for (const [k, mod, name] of [["heat-header", "Heatseeker", "HeatHeaderCard"], ["heat-grid", "Heatseeker", "HeatGridCard"], ["heat-bands", "Heatseeker", "HeatBandsCard"], ["heat-profile", "Heatseeker", "HeatProfileCard"], ["heat-sticky", "Heatseeker", "HeatStickyCard"]] as const) {
    assert.ok(reg.includes(`"${k}": panel(() => import("@/components/${mod}"), (p) => ({ ...p }), "${name}"),`), k);
  }
  for (const [k, name] of [["depth-skew-flow", "HeatDsfCard"], ["odte-tracker", "HeatTrackerCard"], ["odte-forward", "HeatForwardCard"]] as const) {
    assert.ok(reg.includes(`"${k}": panel(() => import("@/components/heatseeker/HeatLiveCards"), () => ({}), "${name}"),`), k);
  }
  assert.ok(reg.includes('"greek-map": panel(() => import("@/components/Heatseeker"), (p) => ({ symbol: p.ticker ?? "$SPX", embedded: true })),'));
  // Depth · Skew · Flow still reuses the tab's reply; a closed section mounts neither of its panels.
  const live = src("client/src/components/heatseeker/HeatLiveCards.tsx");
  assert.match(live, /<DepthSkewFlow symbol=\{symbol\} expiry=\{dsfExpiry\} parentPolls=\{dsfExpiry === \(data\.requestedExpiry \?\? null\)\} \/>/);
  assert.match(live, /if \(!h\.map \|\| !h\.sections\.live\.open\) return null;/);
  assert.match(live, /if \(h\?\.whole && \(!h\.shows\("odte-tracker"\) \|\| !h\.sections\.live\.open\)\) return null;/);
  // The page gives the tab its Copy for AI scope and turns the swipe off while customizing.
  const d = src("client/src/pages/dashboard.tsx");
  assert.match(d, /<HeatAiProvider>[\s\S]*<Heatseeker onCustomizingChange=\{setWsArranging\} \/>[\s\S]*<\/HeatAiProvider>/);
  assert.match(src("client/src/components/heatseeker/HeatAiProvider.tsx"), /const expected = useMemo\(\(\) => heatAiExpected\(layout\), \[layout\]\);/);
  // No :has() selector comes with this split (the glass rewrite owns those).
  for (const f of ["client/src/components/Heatseeker.tsx", "client/src/components/heatseeker/heatData.tsx", "client/src/components/heatseeker/HeatLiveCards.tsx", "client/src/components/heatseeker/HeatAiProvider.tsx"]) {
    assert.doesNotMatch(src(f), /:has\(|has-\[/, f);
  }
});
