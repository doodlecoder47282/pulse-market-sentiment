// The fixed tabs' Customize stacks (HMDI-3, docs/HMDI_FRAMEWORK.md sections 4 and 6): the collapsed set's migration on
// the server table (server/widgetLayouts.ts), the PUT body check (shared/workspacePanels.ts checkWidgetLayout), the
// layout operations and "Add to a board" (shared/widgetStack.ts), the Outlook cards in the one registry, saving a
// layout (shared/stackSaver.ts) and leaving the Workspace tab with a change waiting (shared/workspaceSync.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { migrateWidgetLayouts, sqliteWidgetLayoutStore } from "../../server/widgetLayouts";
import { MAX_CHAIN_TICKERS, MAX_PANELS, STACK_KEYS, boardLayout, chainTickers, checkBoard, checkWidgetLayout, panelMeta, presetBoard, type Board } from "../../shared/workspacePanels";
import { addPanelToBoard, addWidget, effectiveLayout, hiddenNotice, hideWidget, moveWidget, newBoardWith, revealAction, sameLayout, setCollapsed, stackBlocks, stackRows } from "../../shared/widgetStack";
import { anyOverlap } from "../../shared/workspaceLayout";
import { STACK_SAVE_DEBOUNCE_MS, createStackSaver, type StackPending } from "../../shared/stackSaver";
import { leaveAction } from "../../shared/workspaceSync";

async function memoryDb(): Promise<any> {
  try { const D = createRequire(import.meta.url)("better-sqlite3"); return new D(":memory:"); }
  catch { const { DatabaseSync } = await import("node:sqlite" as string); return new DatabaseSync(":memory:"); }
}

const OLD_DDL = `CREATE TABLE widget_layouts (tab TEXT PRIMARY KEY, order_json TEXT NOT NULL, hidden_json TEXT NOT NULL, updated_at INTEGER NOT NULL);`;
const cols = (db: any) => (db.prepare("PRAGMA table_info(widget_layouts)").all() as Array<{ name: string }>).map((c) => c.name);

// ── The migration ────────────────────────────────────────────────────────────

test("migration: a table from before the collapsed set gets the column, and every saved stack loads with nothing collapsed", async () => {
  const db = await memoryDb();
  db.exec(OLD_DDL);
  db.prepare("INSERT INTO widget_layouts (tab, order_json, hidden_json, updated_at) VALUES (?, ?, ?, ?)").run("regime", JSON.stringify(["canary", "regime-panel"]), JSON.stringify(["order-flow"]), 1000);
  db.prepare("INSERT INTO widget_layouts (tab, order_json, hidden_json, updated_at) VALUES (?, ?, ?, ?)").run("signals", JSON.stringify(["pc-flow"]), JSON.stringify([]), 2000);
  assert.ok(!cols(db).includes("collapsed_json"));
  assert.deepEqual(migrateWidgetLayouts(db), { addedCollapsed: true });
  assert.ok(cols(db).includes("collapsed_json"));
  const st = sqliteWidgetLayoutStore(db);
  assert.deepEqual(st.get("regime"), { order: ["canary", "regime-panel"], hidden: ["order-flow"], collapsed: [] });
  assert.deepEqual(st.get("signals"), { order: ["pc-flow"], hidden: [], collapsed: [] });
  assert.equal(st.get("outlook"), null, "a tab never saved has no layout (it shows its defaults)");
});

test("migration: safe to run again, and on a new database it makes the table with the column", async () => {
  const db = await memoryDb();
  assert.deepEqual(migrateWidgetLayouts(db), { addedCollapsed: false }, "a new table is made with the column");
  assert.deepEqual(migrateWidgetLayouts(db), { addedCollapsed: false });
  const old = await memoryDb();
  old.exec(OLD_DDL);
  assert.deepEqual(migrateWidgetLayouts(old), { addedCollapsed: true });
  assert.deepEqual(migrateWidgetLayouts(old), { addedCollapsed: false }, "the second run changes nothing");
  sqliteWidgetLayoutStore(old);
  sqliteWidgetLayoutStore(old);
  assert.equal(cols(old).filter((c) => c === "collapsed_json").length, 1);
});

test("store: save, read back, replace and reset, with the collapsed set", async () => {
  const st = sqliteWidgetLayoutStore(await memoryDb());
  st.save("outlook", { order: ["outlook-chart", "outlook-header"], hidden: ["outlook-windows"], collapsed: ["outlook-header"] }, 10);
  assert.deepEqual(st.get("outlook"), { order: ["outlook-chart", "outlook-header"], hidden: ["outlook-windows"], collapsed: ["outlook-header"] });
  st.save("outlook", { order: ["outlook-header"], hidden: [], collapsed: [] }, 20);
  assert.deepEqual(st.get("outlook"), { order: ["outlook-header"], hidden: [], collapsed: [] });
  st.reset("outlook");
  assert.equal(st.get("outlook"), null);
});

test("store: a damaged row reads as no layout (unreadable order) or with the damaged list empty", async () => {
  const db = await memoryDb();
  const st = sqliteWidgetLayoutStore(db);
  db.prepare("INSERT INTO widget_layouts (tab, order_json, hidden_json, collapsed_json, updated_at) VALUES (?, ?, ?, ?, ?)").run("regime", "not json", "[]", "[]", 1);
  assert.equal(st.get("regime"), null);
  db.prepare("INSERT INTO widget_layouts (tab, order_json, hidden_json, collapsed_json, updated_at) VALUES (?, ?, ?, ?, ?)").run("signals", JSON.stringify(["pc-flow", 5]), "{", JSON.stringify("x"), 1);
  assert.deepEqual(st.get("signals"), { order: ["pc-flow"], hidden: [], collapsed: [] });
});

test("store: every statement is parameterized", () => {
  const src = readFileSync(new URL("../../server/widgetLayouts.ts", import.meta.url), "utf8");
  const stmts = [...src.matchAll(/prepare\(\s*("|`)([\s\S]*?)\1\s*,?\s*\)/g)];
  assert.ok(stmts.length >= 4);
  for (const m of stmts) assert.ok(!/\$\{/.test(m[2]), `no string building in ${m[2]}`);
});

// ── The PUT body check ───────────────────────────────────────────────────────

test("layout check: the collapsed set takes stack keys only, each once, and only cards in the order", () => {
  const ok = checkWidgetLayout("outlook", { order: ["outlook-chart", "outlook-header"], hidden: ["outlook-windows"], collapsed: ["outlook-header", "outlook-header", "outlook-windows"] });
  assert.deepEqual(ok, { ok: true, layout: { order: ["outlook-chart", "outlook-header"], hidden: ["outlook-windows"], collapsed: ["outlook-header"] } });
  // A client from before the collapsed set sends none: nothing collapsed.
  assert.deepEqual(checkWidgetLayout("regime", { order: ["canary"] }), { ok: true, layout: { order: ["canary"], hidden: [], collapsed: [] } });
  assert.match((checkWidgetLayout("regime", { order: ["canary"], collapsed: "canary" }) as any).error, /collapsed must be a list/);
  assert.match((checkWidgetLayout("regime", { order: ["canary"], collapsed: ["<script>"] }) as any).error, /unknown widget/);
  assert.match((checkWidgetLayout("regime", { order: ["canary"], collapsed: ["price-chart"] }) as any).error, /unknown widget/, "a Workspace-only panel is not a stack widget");
  assert.match((checkWidgetLayout("regime", { order: ["canary"], collapsed: Array.from({ length: MAX_PANELS + 1 }, () => "canary") }) as any).error, /at most 40/);
  assert.match((checkWidgetLayout("nope", { order: [], collapsed: [] }) as any).error, /unknown tab/);
  assert.match((checkWidgetLayout("outlook", null) as any).error, /order/);
});

test("layout check: the Outlook cards are stack keys; the Workspace-only panels are not", () => {
  for (const k of ["outlook-header", "outlook-chart", "outlook-levels", "outlook-expiries", "outlook-windows"]) {
    assert.ok(STACK_KEYS.includes(k), k);
    assert.deepEqual(panelMeta(k)!.tabs, ["outlook"]);
    assert.equal(panelMeta(k)!.ticker, "market");
    assert.equal(panelMeta(k)!.home, "Outlook");
  }
  for (const k of ["price-chart", "flow-tide", "gex-heatmap", "greek-map", "options-flow"]) assert.ok(!STACK_KEYS.includes(k), k);
});

test("layout check: the Chart tab's cards are stack keys on the Chart tab; the HMDI-2 panels it draws keep their keys", () => {
  for (const k of ["watchlist", "chart-price", "chart-active-flow", "chart-insiders", "chart-market", "chart-ticker", "net-premium", "contract-chart"]) {
    assert.ok(STACK_KEYS.includes(k), k);
    assert.deepEqual(panelMeta(k)!.tabs, ["chart"], k);
    assert.equal(panelMeta(k)!.home, "Chart", k);
  }
  // On a board the chart's cards follow the board ticker (the market card has none, the rail keeps its own list).
  assert.deepEqual(["chart-price", "chart-active-flow", "chart-insiders", "chart-ticker", "net-premium", "contract-chart"].map((k) => panelMeta(k)!.ticker), ["board", "board", "board", "board", "board", "board"]);
  assert.equal(panelMeta("chart-market")!.ticker, "market");
  assert.equal(panelMeta("watchlist")!.ticker, "fixed");
  // The chart reads an option chain for its levels and the One ticker workups read one: both count against a board's budget.
  assert.deepEqual(["chart-price", "chart-ticker", "chart-active-flow", "chart-insiders", "chart-market"].map((k) => panelMeta(k)!.chain), [true, true, false, false, false]);
  const ok = checkWidgetLayout("chart", { order: ["chart-price", "watchlist"], hidden: ["chart-market"], collapsed: ["chart-price"] });
  assert.deepEqual(ok, { ok: true, layout: { order: ["chart-price", "watchlist"], hidden: ["chart-market"], collapsed: ["chart-price"] } });
  assert.match((checkWidgetLayout("chart", { order: ["price-chart"] }) as any).error, /unknown widget/, "the Workspace-only chart panel is not a stack key");
});

test("layout check: the Models tab's cards are stack keys on the Models tab, S&P 500 panels with no chain of their own", () => {
  const MODELS = ["models-lead", "models-opening", "models-game-plan", "models-view", "models-scorecard", "models-weekly-record", "models-engine", "models-record", "models-longer", "models-chain-audit"];
  for (const k of MODELS) {
    assert.ok(STACK_KEYS.includes(k), k);
    assert.deepEqual(panelMeta(k)!.tabs, ["models"], k);
    assert.equal(panelMeta(k)!.home, "Models", k);
    // The model covers the S&P 500 only: no card follows a board ticker, and none reads an option chain for one.
    assert.equal(panelMeta(k)!.ticker, "market", k);
    assert.equal(panelMeta(k)!.chain, false, k);
    for (const w of [panelMeta(k)!.title, panelMeta(k)!.blurb]) assert.doesNotMatch(w, /\b(buy|sell|take|will|target|bias)\b/i, `${k}: ${w}`);
  }
  // The server's checks take the new keys and still refuse an unknown one.
  const ok = checkWidgetLayout("models", { order: ["models-view", "models-lead"], hidden: ["models-engine"], collapsed: ["models-view"] });
  assert.deepEqual(ok, { ok: true, layout: { order: ["models-view", "models-lead"], hidden: ["models-engine"], collapsed: ["models-view"] } });
  assert.match((checkWidgetLayout("models", { order: ["models-nope"] }) as any).error, /unknown widget/);
  assert.match((checkWidgetLayout("models", { order: ["models-lead"], collapsed: ["models-gone"] }) as any).error, /unknown widget/);
  assert.match((checkWidgetLayout("models", { order: ["game-plan"] }) as any).error, /unknown widget/, "the Workspace's Today Game plan is not a stack key");
  // A board holding every Models card twice (20 panels) reads no option chain for them: the 8-ticker budget is untouched.
  const two = [...MODELS, ...MODELS].map((key, i) => ({ id: `m${i}`, key, pin: null, pos: {} }));
  const b = checkBoard({ name: "Models", ticker: "QQQ", preset: null, panels: two, version: 0 }, "models-board");
  assert.ok(b.ok, (b as any).error);
  if (b.ok) assert.deepEqual(chainTickers(b.board), []);
  assert.match((checkBoard({ name: "Models", ticker: "SPY", preset: null, panels: [{ id: "x1", key: "models-unknown", pin: null, pos: {} }], version: 0 }, "models-board") as any).error, /unknown panel/);
});

// ── The layout a tab shows, and its operations ───────────────────────────────

const OUT = ["outlook-header", "outlook-chart", "outlook-levels", "outlook-expiries", "outlook-windows"];

test("effective layout: no save is the defaults; a save keeps its order, drops unknown keys and shows a default shipped after it", () => {
  assert.deepEqual(effectiveLayout(null, OUT), { order: OUT, hidden: [], collapsed: [] });
  assert.deepEqual(effectiveLayout(undefined, OUT), { order: OUT, hidden: [], collapsed: [] });
  const saved = { order: ["outlook-chart", "gone-key", "outlook-header"], hidden: ["outlook-windows", "other-gone"], collapsed: ["outlook-header", "outlook-windows", "gone-key"] };
  assert.deepEqual(effectiveLayout(saved, OUT), {
    order: ["outlook-chart", "outlook-levels", "outlook-expiries", "outlook-header"], hidden: ["outlook-windows"], collapsed: ["outlook-header"],
  });
  // A default the save does not know goes where the defaults put it: after the nearest default before it that the save
  // shows, else before the nearest one after it, else at the end. Never to the bottom past cards it belongs beside.
  const D = ["a", "b", "c", "d", "e"], k = () => true;
  assert.deepEqual(effectiveLayout({ order: ["a", "e"], hidden: [] }, D, k).order, ["a", "b", "c", "d", "e"]);
  assert.deepEqual(effectiveLayout({ order: ["e", "a"], hidden: [] }, D, k).order, ["e", "a", "b", "c", "d"]);
  assert.deepEqual(effectiveLayout({ order: ["d"], hidden: ["b"] }, D, k).order, ["a", "c", "d", "e"]);
  assert.deepEqual(effectiveLayout({ order: [], hidden: ["a"] }, D, k).order, ["b", "c", "d", "e"]);
  assert.deepEqual(effectiveLayout({ order: ["x", "c"], hidden: [] }, ["c", "y"], k).order, ["x", "c", "y"]);
  // The Models tab: a layout saved before the week board gets the week cards after the model view, not at the bottom.
  const before = ["models-opening", "models-lead", "models-view", "models-game-plan", "models-scorecard", "models-engine", "models-record", "models-longer", "models-chain-audit"];
  const now = ["models-lead", "models-opening", "models-game-plan", "models-view", "models-week-trend", "models-week-levels", "models-week-range", "models-week-expiries", "models-week-dayodds", "models-week-vix", "models-week-days", "models-scorecard", "models-engine", "models-record", "models-longer", "models-chain-audit"];
  assert.deepEqual(effectiveLayout({ order: before, hidden: [], collapsed: [] }, now).order,
    ["models-opening", "models-lead", "models-view", "models-week-trend", "models-week-levels", "models-week-range", "models-week-expiries", "models-week-dayodds", "models-week-vix", "models-week-days", "models-game-plan", "models-scorecard", "models-engine", "models-record", "models-longer", "models-chain-audit"]);
  // A save from before the collapsed set.
  assert.deepEqual(effectiveLayout({ order: ["canary"], hidden: [] } as any, ["canary"]).collapsed, []);
  // Not a layout at all: the defaults.
  assert.deepEqual(effectiveLayout({ order: "x" } as any, OUT).order, OUT);
});

test("move, hide, add, collapse and expand", () => {
  const l = effectiveLayout(null, OUT);
  assert.deepEqual(moveWidget(l, "outlook-chart", -1).order.slice(0, 2), ["outlook-chart", "outlook-header"]);
  assert.deepEqual(moveWidget(l, "outlook-header", -1).order, OUT, "the first card cannot move up");
  assert.deepEqual(moveWidget(l, "outlook-windows", 1).order, OUT, "the last card cannot move down");
  assert.deepEqual(moveWidget(l, "not-here", 1).order, OUT);
  const c = setCollapsed(l, "outlook-levels", true);
  assert.deepEqual(c.collapsed, ["outlook-levels"]);
  assert.deepEqual(setCollapsed(c, "outlook-levels", true).collapsed, ["outlook-levels"], "collapsing twice keeps one entry");
  assert.deepEqual(setCollapsed(c, "outlook-levels", false).collapsed, []);
  assert.deepEqual(setCollapsed(l, "not-here", true).collapsed, [], "only a card in the order collapses");
  const h = hideWidget(c, "outlook-levels");
  assert.deepEqual(h, { order: ["outlook-header", "outlook-chart", "outlook-expiries", "outlook-windows"], hidden: ["outlook-levels"], collapsed: [] }, "a hidden card is no longer collapsed");
  const back = addWidget(h, "outlook-levels");
  assert.deepEqual(back.order.at(-1), "outlook-levels");
  assert.deepEqual(back.hidden, []);
  assert.ok(sameLayout(addWidget(back, "outlook-levels"), back), "adding a card already there changes nothing");
  // The operations never change the layout they are given.
  assert.deepEqual(l, effectiveLayout(null, OUT));
  // Reset is the defaults again: the same as a layout never saved.
  assert.ok(sameLayout(effectiveLayout(null, OUT), { order: OUT, hidden: [], collapsed: [] }));
});

test("rows: Outlook's levels and expiries share a row while they sit together, first then second", () => {
  const pairs = [["outlook-levels", "outlook-expiries"]] as const;
  assert.deepEqual(stackRows(OUT, pairs), [["outlook-header"], ["outlook-chart"], ["outlook-levels", "outlook-expiries"], ["outlook-windows"]]);
  assert.deepEqual(stackRows(["outlook-expiries", "outlook-levels"], pairs), [["outlook-expiries"], ["outlook-levels"]], "the other way round: a row each");
  assert.deepEqual(stackRows(["outlook-levels", "outlook-chart", "outlook-expiries"], pairs), [["outlook-levels"], ["outlook-chart"], ["outlook-expiries"]]);
  assert.deepEqual(stackRows(["whale-flow", "tracked-signals", "pc-flow"]), [["whale-flow"], ["tracked-signals"], ["pc-flow"]], "no pairs: one card a row");
});

// ── Add to a board ───────────────────────────────────────────────────────────

test("add to a board: the card lands at a free desktop place and the bottom of the phone stack, and the board stays valid", () => {
  for (const key of ["outlook-levels", "whale-flow", "canary", "outlook-chart", "chart-price", "chart-active-flow", "chart-market", "watchlist", "net-premium"]) {
    const g = presetBoard("gex-sniper")!;
    const r = addPanelToBoard({ ...g, version: 3 }, key);
    assert.equal(r.ok, true, key);
    if (!r.ok) continue;
    assert.equal(r.board.version, 3, "the version is kept: the save names it");
    assert.equal(r.board.panels.length, g.panels.length + 1);
    const p = r.board.panels.at(-1)!;
    assert.equal(p.key, key);
    assert.equal(p.id, r.panelId);
    assert.ok(!g.panels.some((x) => x.id === p.id), "a new instance id");
    for (const cls of ["phone", "tablet", "desktop", "wide"] as const) assert.equal(anyOverlap(boardLayout(r.board, cls)), false, `${key} ${cls}: no overlap`);
    const phone = boardLayout(r.board, "phone");
    assert.equal(Math.max(...phone.map((it) => it.y)), phone.find((it) => it.id === p.id)!.y, "last on the phone");
    assert.equal(checkBoard({ ...r.board }, r.board.id).ok, true, "the server takes it");
  }
});

test("add to a board: refused past 40 panels, for an unknown key, and when it would break the 8-chain budget", () => {
  const full: Board = { id: "b1", name: "Full", preset: null, ticker: "SPY", panels: Array.from({ length: MAX_PANELS }, (_, i) => ({ id: `m${i}`, key: "mag7", pin: null, pos: {} })), version: 1, updatedAt: 0 };
  assert.match((addPanelToBoard(full, "canary") as any).error, /40 panels/);
  assert.match((addPanelToBoard(presetBoard("flow")!, "nope") as any).error, /not a panel/);
  // Eight pinned chain panels: one more chain (a ninth ticker) is refused; a market card still fits.
  const pins = ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "QQQ"];
  const eight: Board = { id: "b2", name: "Eight", preset: null, ticker: "SPY", panels: pins.map((t, i) => ({ id: `g${i}`, key: "gex-heatmap", pin: t, pos: {} })), version: 1, updatedAt: 0 };
  assert.equal(chainTickers(eight).length, MAX_CHAIN_TICKERS);
  assert.match((addPanelToBoard(eight, "gex-heatmap") as any).error, /at most 8 option chains/);
  assert.equal(addPanelToBoard(eight, "outlook-levels").ok, true, "a market card reads no board chain");
});

test("a new board for one card: named apart from the boards there, a fresh id, version 0 (a create), at most 30 boards", () => {
  const boards = [presetBoard("gex-sniper")!, { ...presetBoard("flow")!, id: "x", name: "New board" }];
  const r = newBoardWith(boards, "outlook-chart", 1_700_000_000_000);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.board.name, "New board 2");
    assert.equal(r.board.version, 0);
    assert.equal(r.board.preset, null);
    assert.deepEqual(r.board.panels.map((p) => p.key), ["outlook-chart"]);
    assert.ok(!boards.some((b) => b.id === r.board.id));
    assert.equal(checkBoard(r.board, r.board.id).ok, true);
  }
  const thirty = Array.from({ length: 30 }, (_, i) => ({ ...presetBoard("flow")!, id: `b${i}`, name: `B${i}` }));
  assert.match((newBoardWith(thirty, "canary", 1) as any).error, /30 boards/);
});

// ── Outlook in the registry ──────────────────────────────────────────────────

test("Outlook: its cards are registered once, mounted in the tab's stack in the order the tab drew them, ids unchanged", () => {
  const reg = readFileSync(new URL("../../client/src/workspace/registry.tsx", import.meta.url), "utf8");
  for (const [k, name] of [["outlook-header", "OutlookHeaderCard"], ["outlook-chart", "OutlookChartCard"], ["outlook-levels", "OutlookLevelsCard"], ["outlook-expiries", "OutlookExpiriesCard"], ["outlook-windows", "OutlookWindowsCard"]]) {
    assert.ok(reg.includes(`"${k}": panel(() => import("@/components/outlook/OutlookCards"), () => ({}), "${name}")`), k);
  }
  assert.ok(reg.includes(`"outlook-stretch": panel(() => import("@/components/outlook/StretchCard"), () => ({}), "StretchCard")`));
  const cards = readFileSync(new URL("../../client/src/components/outlook/OutlookCards.tsx", import.meta.url), "utf8");
  assert.match(cards, /export const OUTLOOK_CARDS = \["outlook-header", "outlook-chart", "outlook-stretch", "outlook-levels", "outlook-expiries", "outlook-windows"\] as const;/);
  for (const id of ["outlook-header", "outlook-chart", "outlook-nearest", "outlook-levels", "outlook-expiries", "outlook-windows"]) assert.ok(cards.includes(`data-card="${id}"`), id);
  const tab = readFileSync(new URL("../../client/src/components/Outlook.tsx", import.meta.url), "utf8");
  assert.match(tab, /<WidgetStack tab="outlook" defaults=\{DEFAULTS\} pairs=\{PAIRS\}/);
  // The pair shares a row from 768 px (HMDI-5: an iPad in portrait).
  assert.match(tab, /const PAIRS = \[\["outlook-levels", "outlook-expiries", "grid gap-4 md:grid-cols-2"\]\] as const;/);
  // One place computes: the four reads appear once, in outlookData.tsx, and the cards fetch nothing themselves.
  const data = readFileSync(new URL("../../client/src/components/outlook/outlookData.tsx", import.meta.url), "utf8");
  for (const k of ['["/api/chain-audit", SYMBOL]', '["/api/desk/board"]', '["/api/vol-calendar"]', '["/api/jpm-collar"]']) assert.equal(data.split(k).length - 1, 1, k);
  assert.doesNotMatch(cards, /useQuery|apiRequest/);
  assert.doesNotMatch(tab, /useQuery\(|apiRequest/);
});

// ── The Chart tab in the registry (HMDI-3 part 2) ────────────────────────────

const CHART = ["watchlist", "chart-price", "chart-active-flow", "chart-insiders", "chart-market", "chart-ticker", "net-premium", "contract-chart"];
const CHART_FRAMES = [
  { id: "chart-column", rail: "watchlist", ids: ["chart-price", "chart-active-flow", "chart-insiders"] },
  { id: "chart-desk", ids: ["chart-ticker", "net-premium", "contract-chart"] },
];
const CHART_PAIRS = [["net-premium", "contract-chart", "grid grid-cols-1 gap-4 xl:grid-cols-2"]] as const;

test("blocks: the Chart tab's default is the rail beside the chart column, the market card, then the One ticker column with its pair", () => {
  assert.deepEqual(stackBlocks(CHART, CHART_PAIRS, CHART_FRAMES), [
    { frame: "chart-column", rail: "watchlist", rows: [["chart-price"], ["chart-active-flow"], ["chart-insiders"]] },
    { frame: null, rail: null, rows: [["chart-market"]] },
    { frame: "chart-desk", rail: null, rows: [["chart-ticker"], ["net-premium", "contract-chart"]] },
  ]);
  // No frames: one block per row, the same rows stackRows draws.
  assert.deepEqual(stackBlocks(OUT, [["outlook-levels", "outlook-expiries"]]).map((b) => b.rows), stackRows(OUT, [["outlook-levels", "outlook-expiries"]]).map((r) => [r]));
});

test("blocks: moved, hidden and collapsed cards keep their frames only while they sit together", () => {
  // The rail moved below the chart: the chart column has no rail, and the rail leads the rest of the column.
  assert.deepEqual(stackBlocks(["chart-price", "watchlist", "chart-active-flow", "chart-insiders"], CHART_PAIRS, CHART_FRAMES), [
    { frame: "chart-column", rail: null, rows: [["chart-price"]] },
    { frame: "chart-column", rail: "watchlist", rows: [["chart-active-flow"], ["chart-insiders"]] },
  ]);
  // The rail hidden: the column alone. The rail with none of its column after it: a plain card.
  assert.deepEqual(stackBlocks(["chart-price", "chart-active-flow"], [], CHART_FRAMES), [{ frame: "chart-column", rail: null, rows: [["chart-price"], ["chart-active-flow"]] }]);
  assert.deepEqual(stackBlocks(["watchlist", "chart-market", "chart-price"], [], CHART_FRAMES), [
    { frame: null, rail: null, rows: [["watchlist"]] },
    { frame: null, rail: null, rows: [["chart-market"]] },
    { frame: "chart-column", rail: null, rows: [["chart-price"]] },
  ]);
  // A card from another tab between two column cards splits the column; the pair only while first then second.
  assert.deepEqual(stackBlocks(["chart-price", "canary", "chart-insiders", "contract-chart", "net-premium"], CHART_PAIRS, CHART_FRAMES).map((b) => [b.frame, b.rows]), [
    ["chart-column", [["chart-price"]]], [null, [["canary"]]], ["chart-column", [["chart-insiders"]]], ["chart-desk", [["contract-chart"], ["net-premium"]]],
  ]);
  // Collapsing changes no block: a collapsed card keeps its place (drawn as its header).
  const l = setCollapsed(effectiveLayout(null, CHART), "chart-price", true);
  assert.deepEqual(stackBlocks(l.order, CHART_PAIRS, CHART_FRAMES), stackBlocks(CHART, CHART_PAIRS, CHART_FRAMES));
  // Every card is drawn once, whatever the order.
  for (const order of [CHART, [...CHART].reverse(), ["contract-chart", "watchlist", "chart-ticker", "chart-price", "net-premium"]]) {
    const ids = stackBlocks(order, CHART_PAIRS, CHART_FRAMES).flatMap((b) => [...(b.rail ? [b.rail] : []), ...b.rows.flat()]);
    assert.deepEqual([...ids].sort(), [...order].sort());
    assert.deepEqual(ids, order, "in the stack's order");
  }
});

test("Chart: its cards are registered once, mounted in the tab's stack in the order the tab drew them, ids kept", () => {
  const reg = readFileSync(new URL("../../client/src/workspace/registry.tsx", import.meta.url), "utf8");
  for (const [k, mod, name] of [["chart-price", "chart/ChartPriceCard", null], ["chart-active-flow", "chart/ChartCards", "ChartActiveFlowCard"], ["chart-insiders", "chart/ChartCards", "ChartInsidersCard"], ["chart-market", "chart/ChartCards", "ChartMarketCard"], ["chart-ticker", "TickerDesk", null], ["net-premium", "chart/ChartDeskPanels", "ChartNetPremiumPanel"], ["contract-chart", "chart/ChartDeskPanels", "ChartContractPanel"], ["watchlist", "chart/ChartDeskPanels", "ChartWatchlistPanel"]] as const) {
    const line = reg.split("\n").find((l) => l.includes(`${k.includes("-") ? `"${k}"` : k}: panel(`));
    assert.ok(line && line.includes(`import("@/components/${mod}")`) && (name ? line.includes(`"${name}")`) : true), k);
  }
  const tab = readFileSync(new URL("../../client/src/components/ChartPanel.tsx", import.meta.url), "utf8");
  assert.match(tab, /export const CHART_CARDS = \["watchlist", "chart-price", "chart-active-flow", "chart-insiders", "chart-market", "chart-ticker", "net-premium", "contract-chart"\] as const;/);
  assert.match(tab, /<WidgetStack tab="chart" defaults=\{DEFAULTS\} pairs=\{PAIRS\} frames=\{FRAMES\}/);
  // The tab's old shape: the rail beside the column from 1024 px with the testids the scans and the row menus use.
  for (const x of ['lg:grid-cols-[220px_1fr]', 'data-testid="chart-panel"', 'data-testid="chart-watchlist-rail"', 'max-w-[1120px]', 'xl:grid-cols-2']) assert.ok(tab.includes(x), x);
  // Hidden and collapsed cards are named in Copy for AI; the button moves to the toolbar when Active Flow is not drawn.
  assert.match(tab, /"hidden in Customize on this tab"/);
  assert.match(tab, /"collapsed to its header in Customize on this tab"/);
  assert.match(tab, /lead=\{flowShown \? undefined : <AiContextButton testId="ai-context-copy-chart"/);
  // The Chart tab's ids on the tab: the rail, Net premium and the Contract chart keep theirs (the row menus open them).
  const desk = readFileSync(new URL("../../client/src/components/chart/ChartDeskPanels.tsx", import.meta.url), "utf8");
  for (const x of ['instanceId="chart-rail" aiTab="Chart" legacyTestIds', 'instanceId="desk-premium" aiTab="Chart"', 'instanceId="desk-contract" aiTab="Chart"', "{...p} aiTab={aiTab}"]) assert.ok(desk.includes(x), x);
  const menu = readFileSync(new URL("../../client/src/components/FlowRowMenu.tsx", import.meta.url), "utf8");
  for (const x of ['chart: \'[data-testid="chart-panel"]\'', 'flow: \'[data-section="chart-active-flow"]\'', 'netPremium: \'[data-testid="panel-desk-premium-net-premium"]\'', 'contractInstance: "desk-contract"', "isolateTicker: (s) => { if (go(s)) openOnChart(\"flow\"); },"]) assert.ok(menu.includes(x), x);
  // One place computes the chart's reads: the unusual peek, the candles and levels, the insider read and the overlays
  // each appear once, in chart/chartData.tsx, and the cards fetch nothing themselves.
  const data = readFileSync(new URL("../../client/src/components/chart/chartData.tsx", import.meta.url), "utf8");
  for (const k of ['queryKey: ["/api/flow/unusual", activeChart]', "useChartData(activeChart, tf, interval", "useInsiderFilings(activeChart, insiderMonths)", "useChartOverlays(activeChart,"]) assert.equal(data.split(k).length - 1, 1, k);
  for (const f of ["chart/ChartPriceCard.tsx", "chart/ChartCards.tsx", "chart/ChartDeskPanels.tsx", "ChartPanel.tsx"]) {
    const src = readFileSync(new URL(`../../client/src/components/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /useQuery|apiRequest|useChartData\(|useInsiderFilings\(|useChartOverlays\(/, f);
  }
});

test("Models: its cards are registered once, mounted in the tab's stack in the order the tab drew them, every read in one place", () => {
  const reg = readFileSync(new URL("../../client/src/workspace/registry.tsx", import.meta.url), "utf8");
  for (const [k, mod, name] of [["models-lead", "models/ModelsCards", "ModelsLeadCard"], ["models-opening", "models/ModelsCards", "ModelsOpeningCard"], ["models-game-plan", "models/ModelsCards", "ModelsGamePlanCard"], ["models-view", "ModelsPanel", "ModelsViewCard"], ["models-scorecard", "models/ModelsCards", "ModelsScorecardCard"], ["models-weekly-record", "models/WeeklyRecordCard", "ModelsWeeklyRecordCard"], ["models-engine", "models/ModelsCards", "ModelsEngineCard"], ["models-record", "models/ModelsCards", "ModelsRecordCard"], ["models-longer", "models/ModelsCards", "ModelsLongerCard"], ["models-chain-audit", "models/ModelsCards", "ModelsChainAuditCard"]] as const) {
    const line = reg.split("\n").find((l) => l.includes(`"${k}": panel(`));
    assert.ok(line && line.includes(`import("@/components/${mod}")`) && line.includes(`"${name}")`), k);
  }
  const data = readFileSync(new URL("../../client/src/components/models/modelsData.tsx", import.meta.url), "utf8");
  assert.match(data, /export const MODELS_CARDS = \["models-lead", "models-opening", "models-game-plan", "models-view", "models-scorecard", "models-weekly-record", "models-engine", "models-record", "models-longer", "models-chain-audit"\] as const;/);
  const tab = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  // The week board (shared/weekBoard.ts) adds its frame and the Copy image button on the toolbar; the nine cards keep their order.
  assert.match(tab, /<WidgetStack tab="models" defaults=\{DEFAULTS\} frames=\{FRAMES\} bare wide=\{WIDE\} spacing="space-y-3" lead=\{<WeekImageButton \/>\} head=\{<ModelsHead onOpenWalkMap=\{onOpenWalkMap\} onConnect=\{onConnect\} \/>\} imageLabel="One card" onEditingChange=\{customizing\} \{\.\.\.onPhone\} \/>/);
  assert.match(tab, /const customizing = useCallback\(\(on: boolean\) => \{ setEditing\(on\); onCustomizingChange\?\.\(on\); \}/, "the page is still told");
  assert.match(tab, /const onPhone = phone \? \{[\s\S]*\} : null;/, "from 640 px the stack takes nothing of the phone's");
  // The week board and the horizon boards (shared/horizonBoard.ts) follow the model view: the framed cards first, then the bottom cards.
  assert.ok(tab.includes('const DEFAULTS: string[] = MODELS_CARDS.flatMap((id) => (id === "models-view" ? [id, ...WEEK_CARDS.filter((w) => w !== "models-week-days"), ...HORIZON_FRAMED, "models-week-days", ...HORIZON_BENEATH] : [id]));'));
  assert.match(tab, /<ModelsDataProvider drawn=\{drawn\} onTab>/);
  assert.match(tab, /"hidden in Customize on this tab"/);
  assert.match(tab, /"collapsed to its header in Customize on this tab"/);
  assert.match(tab, /<AiContextButton testId="ai-context-copy-models" className="ml-auto" \/>/, "Copy for AI stays where it was");
  const dash = readFileSync(new URL("../../client/src/pages/dashboard.tsx", import.meta.url), "utf8");
  assert.match(dash, /<ModelsPanel onCustomizingChange=\{setWsArranging\} onOpenWalkMap=\{openHeatPath\} onConnect=\{\(\) => setSettingsOpen\(true\)\} \/>/, "the tab swipe is off while customizing");
  // One place reads: the model build, the re-read, the scorecard and the tape appear once, in models/modelsData.tsx, each
  // asked only while a card that needs it is drawn; the cards fetch nothing themselves.
  for (const k of ['queryKey: ["/api/models", symbol, experimental]', 'queryKey: ["/api/models/opening-read"]', 'queryKey: ["/api/models/plan-scorecard", horizon]', 'queryKey: ["/api/ohlc", symbol, "1D", "5m"]', "useGamePlanQuery(horizon, "]) assert.equal(data.split(k).length - 1, 1, k);
  assert.match(data, /enabled: symbol === "\^GSPC" && need\("models-lead", "models-opening", "models-view"\),/);
  assert.match(data, /const planQ = useGamePlanQuery\(horizon, planShown && need\("models-game-plan"\)\);/);
  assert.match(data, /enabled: planShown && need\("models-scorecard"\),/);
  assert.match(data, /enabled: onTab \|\| need\("models-lead", "models-opening", "models-view"\),/);
  const cards = readFileSync(new URL("../../client/src/components/models/ModelsCards.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(cards, /useQuery|apiRequest|useGamePlanQuery\(|useIntradayTape\(/);
  assert.doesNotMatch(tab.slice(tab.indexOf("// ─── The tab: its control bar")), /useQuery|apiRequest/, "the tab's own part reads nothing itself");
  // Off the tab every card says it covers the S&P 500 only, and on a board that it does not follow the board ticker.
  assert.match(data, /The Models tab covers the S&P 500 only/);
  assert.match(data, /It does not follow the board ticker\./);
  for (const k of ["models-lead", "models-opening", "models-game-plan", "models-scorecard", "models-engine", "models-record", "models-longer", "models-chain-audit"]) assert.ok(cards.includes(`card="${k}" onBoard={size != null}`), k);
  assert.ok(tab.includes('card="models-view" onBoard={size != null} scope="switches"'));
});

// ── Review of #373: state kept over Customize, flow rows on collapsed or hidden cards, the HMDI-2 panels off the tab ──

test("Customize on and off keeps a bare stack's cards mounted: one place under one parent in every mode", () => {
  const ws = readFileSync(new URL("../../client/src/components/WidgetStack.tsx", import.meta.url), "utf8");
  const bare = ws.slice(ws.indexOf("    if (bare) {"), ws.indexOf("    return (\n      <div\n        key={id}"));
  // No branch on editing picks a different element for the card: the marker and the panel, in that order, always.
  // Then a hidden end mark (Copy image: where the card's own elements end; display none, the same in every mode).
  assert.match(bare, /return <Fragment key=\{id\}>\{marker\}\{collapsed \? null : panel\}\{end\}<\/Fragment>;/);
  assert.match(bare, /return <div key=\{id\} data-w3=\{w3\} data-w4=\{w4\} className=\{`grid min-w-0 grid-cols-\[minmax\(0,1fr\)\]\$\{editing \? " content-start gap-2" : ""\}`\}>\{marker\}\{collapsed \? null : panel\}\{end\}<\/div>;/);
  assert.match(bare, /const end = collapsed \? null : <span hidden data-widget-end=\{id\} \/>;/);
  assert.doesNotMatch(bare, /bare && !editing/, "the mode no longer changes the card's element");
  assert.match(bare, /<div data-widget=\{id\} data-collapsed=\{collapsed \? "1" : "0"\} hidden=\{!controls && !header\}/);
  // A stack that is not bare keeps its one wrapper, the controls before the panel (the panel's place never moves).
  assert.match(ws, /\{controls\}\n        \{collapsed \? header : panel\}/);
});

test("a flow row's card on the Chart tab: expanded when collapsed, a line when hidden, drawn already otherwise", () => {
  const l = { order: ["chart-price", "net-premium", "contract-chart"], collapsed: ["contract-chart"] };
  assert.equal(revealAction(l, "contract-chart"), "expand");
  assert.equal(revealAction(l, "net-premium"), "shown");
  assert.equal(revealAction(l, "chart-active-flow"), "hidden");
  assert.equal(hiddenNotice("Net premium", "Chart"), "Net premium is hidden on the Chart tab. Turn it on in Customize.");
  assert.ok(!/\b(buy|sell|take|will|target|bias)\b/i.test(hiddenNotice("Contract chart", "Chart")));
  // The menu asks the stack, and scrolls to the card or, failing that, its place in the stack.
  const menu = readFileSync(new URL("../../client/src/components/FlowRowMenu.tsx", import.meta.url), "utf8");
  assert.match(menu, /export const CHART_TARGET_CARDS = \{ chart: "chart-price", flow: "chart-active-flow", netPremium: "net-premium", contract: "contract-chart" \} as const;/);
  assert.match(menu, /\[CHART_TARGETS\[t\], `\[data-widget="\$\{CHART_TARGET_CARDS\[t\]\}"\]:not\(\[hidden\]\)`\]/);
  for (const a of ['openOnChart("flow")', 'openOnChart("chart")', 'openOnChart("netPremium")', 'openOnChart("contract")']) assert.ok(menu.includes(a), a);
  assert.match(menu, /requestContract\(CHART_TARGETS\.contractInstance[\s\S]{0,160}openOnChart\("contract"\)/, "the contract is asked for before its card is expanded");
  const tab = readFileSync(new URL("../../client/src/components/ChartPanel.tsx", import.meta.url), "utf8");
  assert.match(tab, /if \(act === "expand"\) set\(setCollapsed\(layout, ask\.id, false\)\);/);
  assert.match(tab, /if \(!ask \|\| !ready\) return;/, "only once the saved layout is read");
  assert.match(tab, /data-testid="chart-stack-notice"/);
});

test("the HMDI-2 panels are the Chart tab's own only inside the Chart tab; elsewhere the plain panel with its own id", () => {
  const desk = readFileSync(new URL("../../client/src/components/chart/ChartDeskPanels.tsx", import.meta.url), "utf8");
  assert.match(desk, /function useOnChartTab\(p: PanelProps\): boolean \{\n  return !!useChartTab\(\) && !p\.size && !p\.ticker;\n\}/);
  for (const f of ["ChartWatchlistPanel", "ChartNetPremiumPanel", "ChartContractPanel"]) {
    const body = desk.slice(desk.indexOf(`export function ${f}(`), desk.indexOf("\n}\n", desk.indexOf(`export function ${f}(`)));
    assert.match(body, /const onTab = useOnChartTab\(p\);/, f);
    assert.doesNotMatch(body, /p\.size \?/, `${f} does not decide by the size alone`);
    assert.match(body, /\{\.\.\.p\} aiTab=\{aiTab\}/, `${f}: the plain panel keeps its own instance id`);
  }
  // The plain panel's Copy for AI name is the tab it sits on (Workspace on a board).
  assert.match(desk, /return p\.size \? "Workspace" : host \?\? "Workspace";/);
  assert.match(readFileSync(new URL("../../client/src/components/AiContext.tsx", import.meta.url), "utf8"), /export function useAiContextTab\(\): string \| null \{/);
});

// ── Saving a layout (shared/stackSaver.ts), with the review of #372 ──────────


/** A saver on fake timers and a scripted server: each send waits until the test answers it. */
function rig() {
  let now = 0;
  const timers: Array<{ at: number; fn: () => void; id: number }> = [];
  let nextId = 1;
  const sends: Array<{ tab: string; p: StackPending; answer: (err?: string) => void }> = [];
  const savedCalls: Array<{ tab: string; p: StackPending }> = [];
  const saver = createStackSaver({
    send: (tab, p) => new Promise<void>((res, rej) => sends.push({ tab, p, answer: (err) => (err ? rej(new Error(err)) : res()) })),
    saved: (tab, p) => { savedCalls.push({ tab, p }); },
    setTimer: (fn, ms) => { const id = nextId++; timers.push({ at: now + ms, fn, id }); return id; },
    clearTimer: (h) => { const i = timers.findIndex((t) => t.id === h); if (i >= 0) timers.splice(i, 1); },
  });
  const tick = async (ms: number) => {
    now += ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers.splice(timers.indexOf(due), 1);
      due.fn();
      await Promise.resolve();
    }
    for (let k = 0; k < 5; k++) await Promise.resolve();
  };
  const settle = async () => { for (let k = 0; k < 10; k++) await Promise.resolve(); };
  return { saver, sends, savedCalls, tick, settle, timers };
}
const L = (order: string[], collapsed: string[] = []): StackPending => ({ kind: "put", layout: { order, hidden: [], collapsed } });

test("saver: nothing is sent while the edition is unknown; once it is known the change goes after 800 ms", async () => {
  const r = rig();
  r.saver.change("outlook", L(["outlook-chart"]));
  await r.tick(5_000);
  assert.equal(r.sends.length, 0, "edition unknown: nothing sent");
  r.saver.setEdition("personal");
  await r.tick(STACK_SAVE_DEBOUNCE_MS - 1);
  assert.equal(r.sends.length, 0);
  await r.tick(1);
  assert.equal(r.sends.length, 1);
  r.sends[0].answer();
  await r.settle();
  assert.equal(r.saver.get("outlook")!.state, "saved");
  assert.equal(r.saver.get("outlook")!.pending, null);
  assert.equal(r.savedCalls.length, 1, "the landed layout is written to the shared read");
});

test("saver: the demo never sends and its state is always 'demo', never a plain 'not saved'", async () => {
  const r = rig();
  r.saver.change("regime", L(["canary"]));
  r.saver.setEdition("demo");
  assert.equal(r.saver.get("regime")!.state, "demo");
  r.saver.change("regime", L(["canary", "order-flow"]));
  await r.tick(60_000);
  assert.equal(r.sends.length, 0);
  assert.equal(r.saver.get("regime")!.state, "demo");
  assert.equal(r.saver.unsaved(), false, "leaving the demo page never asks");
});

test("saver: a newer change made while a refused send was in flight is still sent (review of #372)", async () => {
  const r = rig();
  r.saver.setEdition("personal");
  r.saver.change("signals", L(["whale-flow"]));
  await r.tick(STACK_SAVE_DEBOUNCE_MS);
  assert.equal(r.sends.length, 1);
  // A newer change while the first is in flight: its own flush finds one in flight and returns.
  r.saver.change("signals", L(["pc-flow", "whale-flow"]));
  await r.tick(STACK_SAVE_DEBOUNCE_MS);
  assert.equal(r.sends.length, 1, "one send at a time");
  r.sends[0].answer('400: {"message":"unknown widget"}');
  await r.settle();
  assert.equal(r.saver.get("signals")!.state, "refused");
  assert.equal(r.saver.get("signals")!.error, "unknown widget");
  await r.tick(STACK_SAVE_DEBOUNCE_MS);
  assert.equal(r.sends.length, 2, "the newer change is sent after the refusal");
  assert.deepEqual((r.sends[1].p as any).layout.order, ["pc-flow", "whale-flow"]);
  r.sends[1].answer();
  await r.settle();
  assert.equal(r.saver.get("signals")!.state, "saved");
  assert.equal(r.saver.get("signals")!.pending, null);
});

test("saver: a refusal with nothing newer waits for the next change; the change stays on screen", async () => {
  const r = rig();
  r.saver.setEdition("personal");
  r.saver.change("signals", L(["whale-flow"]));
  await r.tick(STACK_SAVE_DEBOUNCE_MS);
  r.sends[0].answer('400: {"message":"bad"}');
  await r.settle();
  await r.tick(60_000);
  assert.equal(r.sends.length, 1, "a refusal is not retried");
  assert.equal(r.saver.get("signals")!.state, "refused");
  assert.ok(r.saver.get("signals")!.pending, "kept on screen");
  assert.equal(r.saver.unsaved(), true);
});

test("saver: a failed send retries (2 s, then 5 s) with 'retrying' and lands", async () => {
  const r = rig();
  r.saver.setEdition("personal");
  r.saver.change("outlook", L(["outlook-header"], ["outlook-header"]));
  await r.tick(STACK_SAVE_DEBOUNCE_MS);
  r.sends[0].answer("503: {\"message\":\"busy\"}");
  await r.settle();
  assert.equal(r.saver.get("outlook")!.state, "retrying");
  await r.tick(1_999);
  assert.equal(r.sends.length, 1);
  await r.tick(1);
  assert.equal(r.sends.length, 2);
  r.sends[1].answer("network down");
  await r.settle();
  await r.tick(5_000);
  assert.equal(r.sends.length, 3);
  r.sends[2].answer();
  await r.settle();
  assert.equal(r.saver.get("outlook")!.state, "saved");
});

test("saver: a change made while a send is in flight is held and sent next, not lost when the first lands", async () => {
  const r = rig();
  r.saver.setEdition("personal");
  r.saver.change("regime", L(["canary"]));
  await r.tick(STACK_SAVE_DEBOUNCE_MS);
  r.saver.change("regime", { kind: "reset" });
  r.sends[0].answer();
  await r.settle();
  assert.equal(r.saver.get("regime")!.state, "saving");
  assert.equal(r.saver.get("regime")!.pending?.kind, "reset");
  await r.tick(STACK_SAVE_DEBOUNCE_MS);
  assert.equal(r.sends.length, 2);
  assert.equal(r.sends[1].p.kind, "reset");
});

test("client store: a landed save stops a read still in flight before it writes the cache; Customize waits for the read", () => {
  const src = readFileSync(new URL("../../client/src/components/widgetLayoutStore.ts", import.meta.url), "utf8");
  assert.match(src, /await queryClient\.cancelQueries\(\{ queryKey: layoutKey\(tab\) \}\);\s*queryClient\.setQueryData\(layoutKey\(tab\)/);
  assert.match(src, /const edition = useWorkspaceEdition\(\);/, "the retrying edition read the boards use");
  assert.match(src, /const ready = loaded && edition != null;/);
  assert.match(src, /set: \(next: StackLayout\) => \{ if \(ready\) saver\.change\(/);
  assert.match(src, /reset: \(\) => \{ if \(ready\) saver\.change\(/);
  const stack = readFileSync(new URL("../../client/src/components/WidgetStack.tsx", import.meta.url), "utf8");
  assert.match(stack, /disabled=\{!ready\}/);
  assert.match(stack, /Layout not loaded, retrying\./);
  assert.match(stack, /data-testid=\{`widgets-read-retry-\$\{tab\}`\}[\s\S]{0,120}min-h-\[44px\] min-w-\[44px\]/);
});

// ── Leaving the Workspace tab (review of #372) ───────────────────────────────

test("Workspace: leaving the tab with a change still waiting sends it, not drops it; the demo never sends", () => {
  assert.equal(leaveAction({ demo: false, waiting: 1 }), "flush");
  assert.equal(leaveAction({ demo: false, waiting: 3 }), "flush");
  assert.equal(leaveAction({ demo: false, waiting: 0 }), "none");
  assert.equal(leaveAction({ demo: true, waiting: 2 }), "none");
  const src = readFileSync(new URL("../../client/src/workspace/useBoards.ts", import.meta.url), "utf8");
  // The unmount cleanup clears the 800 ms timer and then sends what was waiting.
  assert.match(src, /if \(timer\.current\) \{ clearTimeout\(timer\.current\); timer\.current = null; \}\s*if \(leaveAction\(\{ demo, waiting: dirty\.current\.size \+ deleted\.current\.size \}\) === "flush"\) \{\s*left\.current = true;\s*void flush\(\);/);
  assert.match(src, /if \(left\.current && !retryable\(\)\) \{ left\.current = false; void queryClient\.invalidateQueries\(\{ queryKey: BOARDS_KEY \}\); \}/);
});
