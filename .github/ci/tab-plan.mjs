// CI plan for "Batcave quant fixes check": which tabs the browser sweeps cover on this run, and the shards
// (parallel jobs) that run them. Run by the workflow's build job; no dependencies beyond Node and git.
//
//   node .github/ci/tab-plan.mjs --full <0|1> --base <sha> --out <dir>
//
// Full sweep (every tab) when --full 1 (main, quant-fixes, workflow_dispatch full=true), when the base is
// missing, or when any changed file is shared or unmapped. Otherwise (feature-branch push) the tab-by-tab
// sweeps (the phone sweep, the UX audit, the desktop screenshots) cover only the tabs the branch touches.
// Every other check runs on every push whatever the diff: the type check, the full quant suite, the build,
// the route regression, the demo API checks, the demo feature checks, the glass checks, the word budgets
// (Heatseeker Part C, Signals Part C2, Outlook Part C3, the Chart insider filings card Part C4, Regime Part C5, the Chart Active Flow section Part C6), the unusual-activity rows and the Models chart (Parts A and A2),
// the Models opening re-read card (Part D), the Alerts sheet (Part E), the Models Game plan, plan scorecard and paste box
// (Part F), the Workspace presets (Part W), Customize on the fixed tabs (Part W2), Customize on the Chart tab (Part W3), every tab on every screen from 390 to 2560 px (Part W4), Customize on the Models tab (Part W5), the Models week board and its share image (Part W6), Customize on the Heatseeker tab (Part W7), Customize on the Trade Desk tab (Part W8), the Models horizon boards and their share cards (Part W10), flow you can read (Part W11), Copy image on every card (Part W9), the HMDI-2 panels (Part G), Heatseeker in
// the session (Part H), the chart overlays and flow row menus (Part I), the liquid glass as before (Part X), and the chart levels.
//
// A changed file maps to tabs by the import graph (client/src and shared, "@/..." and "@shared/..." aliases,
// relative paths, static and dynamic imports):
//   - reachable from the shell (main.tsx, App.tsx, dashboard.tsx, index.css) other than through a tab's own
//     section of dashboard.tsx                                         -> FULL (shared UI, header, nav, theme)
//   - shared/ code that the server or a CI scan script also imports     -> FULL (its effect can reach any tab)
//   - in the import closure of one or more tab roots (TAB_ROOTS)        -> those tabs
//   - docs, Markdown, unit tests (tests/quant, tests/*.test.ts)          -> no tab (they change no screen)
//   - anything else (server/, script/, tests/ux/, .github/, configs, package files, a file in no closure,
//     a deleted or renamed file)                                       -> FULL
// When unsure, full.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import { MOMENTS, momentOf } from "./run-clock.mjs";

export const TABS = ["signals", "outlook", "chart", "models", "heatseeker", "tradedesk", "regime", "cosmos", "news", "takefive", "edgelab", "crypto", "workspace"];

// The components each tab's section of client/src/pages/dashboard.tsx mounts (and, for the widget stacks, the
// widgets each tab shows by default: CI opens the app with no saved layout). Paths without extension.
// Take Five is not here: its module also gives the shell's floating button, so a change to it is a full sweep.
const C = "client/src/components/";
export const TAB_ROOTS = {
  signals: ["TodayCard", "IntoCloseCard", "TodayCalendarLines", "TickerMovesCard", "ScoreboardCard", "VixLineCard", "CharmLineCard",
    "BreadthCard", "Gauge", "GexChart", "GammaBasisStamp", "UnavailablePanel", "RegimeChip", "CollapsibleCard", "WidgetStack",
    "WhaleFlowPanel", "signals/TrackedSignalsPanel", "FlowPanel", "panels/FlowTidePanel"].map((x) => C + x),
  // Outlook's cards are registered panels in its WidgetStack (HMDI-3); Outlook.tsx imports them, so they are in its closure.
  outlook: [C + "Outlook"],
  // The ticker box sits at the top of the Chart tab (owner review, December 20, 2026, R-S4; it was on Signals).
  chart: [C + "ChartPanel", C + "TickerDesk", C + "TickerScanCard"],
  models: [C + "ModelsPanel", C + "StockProjectionCard", C + "MLProjectionPanel", C + "DailyPlaybookChart"],
  heatseeker: [C + "Heatseeker", C + "OdteForward", C + "heatseeker/LevelOddsCard"],
  tradedesk: [C + "TradeDesk"],
  regime: [C + "WidgetStack", C + "RegimePanel", C + "CanaryStrip", C + "ThermalHeatmap", C + "OfiHistogram"],
  cosmos: [C + "CosmosPanel"],
  news: [C + "NewsPanel"],
  takefive: [],
  edgelab: [C + "EdgeLabPanel"],
  crypto: [C + "CryptoPanel"],
  // The Workspace boards (docs/HMDI_FRAMEWORK.md): its panels come from the one registry, so a change to any panel
  // component reaches it through the registry's imports.
  workspace: ["client/src/workspace/Workspace"],
};
const SHELL_ROOTS = ["client/src/main.tsx", "client/src/App.tsx", "client/src/pages/dashboard.tsx", "client/src/index.css"];
const DASHBOARD = "client/src/pages/dashboard.tsx";
const NEUTRAL = [/^docs\//, /\.md$/i, /^tests\/quant\//, /^tests\/[^/]+\.test\.ts$/];

const EXT = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".css", "/index.ts", "/index.tsx", "/index.js"];
const RE = [
  /\bimport\s+(?:type\s+)?(?:[^'"();]*?\sfrom\s*)?['"]([^'"]+)['"]/g,
  /\bexport\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*(?:as\s+\w+\s*)?from\s*['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  /@import\s+['"]([^'"]+)['"]/g,
];

// The import graph of the checkout at `root` (paths in and out are relative to it, with "/").
function graph(root) {
  const abs = (f) => path.join(root, f);
  const isFile = (f) => existsSync(abs(f)) && statSync(abs(f)).isFile();
  // "./x.js" in TypeScript names x.ts or x.tsx (moduleResolution "bundler"): try the source names too.
  const candidates = (base) => {
    const out = EXT.map((e) => base + e);
    const m = base.match(/^(.*)\.(js|jsx|mjs)$/);
    if (m) out.push(m[1] + ".ts", m[1] + ".tsx");
    return out;
  };
  const resolve = (from, spec) => {
    let base;
    if (spec.startsWith("@/")) base = "client/src/" + spec.slice(2);
    else if (spec.startsWith("@shared/")) base = "shared/" + spec.slice(8);
    else if (spec.startsWith(".")) base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    else return null; // a package
    return candidates(base).find(isFile) ?? null;
  };
  const cache = new Map();
  const edges = (f) => {
    if (cache.has(f)) return cache.get(f);
    let src = "";
    try { src = readFileSync(abs(f), "utf8"); } catch { /* unreadable: no edges */ }
    const out = new Set();
    for (const re of RE) for (const m of src.matchAll(re)) { const r = resolve(f, m[1]); if (r) out.add(r); }
    cache.set(f, out);
    return out;
  };
  const closure = (roots, skip = () => false) => {
    const seen = new Set();
    const stack = roots.filter(isFile);
    while (stack.length) {
      const f = stack.pop();
      if (seen.has(f)) continue;
      seen.add(f);
      for (const g of edges(f)) if (!seen.has(g) && !skip(f, g)) stack.push(g);
    }
    return seen;
  };
  const files = (dir, re) => {
    const out = [];
    if (!existsSync(abs(dir))) return out;
    for (const e of readdirSync(abs(dir), { withFileTypes: true })) {
      const p = path.posix.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules") out.push(...files(p, re)); }
      else if (re.test(e.name)) out.push(p);
    }
    return out;
  };
  const withExt = (r) => EXT.map((e) => r + e).find(isFile) ?? null;
  return { abs, isFile, resolve, edges, closure, files, withExt };
}

// Where each tab root is drawn. For every JSX use (<Ident) in dashboard.tsx of a component imported from a
// root's module, the enclosing section is read by indentation: the nearest <TabsContent value="x">, or a block
// shown only on one tab (hidden={activeTab !== "x"}, {activeTab === "x" && ...}). A root drawn outside its own
// tab's section, or a root that does not resolve to a file, makes the mapping untrustworthy: the plan is full.
export function rootProblems(root = ".") {
  const g = graph(root);
  const problems = [];
  const owners = new Map(); // module file -> tabs it is a root of
  for (const [t, rs] of Object.entries(TAB_ROOTS)) for (const r of rs) {
    const f = g.withExt(r);
    if (!f) { problems.push(`tab root ${r} (${t}) does not resolve to a file`); continue; }
    owners.set(f, [...(owners.get(f) ?? []), t]);
  }
  let src = "";
  try { src = readFileSync(g.abs(DASHBOARD), "utf8"); } catch { problems.push(`${DASHBOARD} unreadable`); return problems; }
  const idents = new Map(); // identifier -> module file
  for (const m of src.matchAll(/\bimport\s+(?!type\b)([^'";]*?)\s+from\s*['"]([^'"]+)['"]/g)) {
    const f = g.resolve(DASHBOARD, m[2]);
    if (!f || !owners.has(f)) continue;
    const spec = m[1].replace(/\s+as\s+/g, " as ");
    const def = spec.match(/^([A-Za-z_$][\w$]*)/);
    if (def) idents.set(def[1], f);
    const named = spec.match(/\{([^}]*)\}/);
    if (named) for (const part of named[1].split(",")) { const n = part.trim().split(/\s+as\s+/).pop(); if (n && !/^type\s/.test(part.trim())) idents.set(n, f); }
  }
  for (const m of src.matchAll(/\bimport\s+(?:[\w$]+\s*,\s*)?\*\s+as\s+([\w$]+)\s+from\s*['"]([^'"]+)['"]/g)) { const f = g.resolve(DASHBOARD, m[2]); if (f && owners.has(f)) problems.push(`${DASHBOARD} imports ${f} as a namespace (${m[1]})`); }
  for (const m of src.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*lazy\(\s*\(\)\s*=>\s*import\(\s*['"]([^'"]+)['"]\s*\)\s*\)/g)) {
    const f = g.resolve(DASHBOARD, m[2]);
    if (f && owners.has(f)) idents.set(m[1], f);
  }
  const lines = src.split("\n");
  const indent = (l) => l.match(/^\s*/)[0].replace(/\t/g, "  ").length;
  const sectionOf = (i) => {
    let cur = indent(lines[i]);
    for (let k = i - 1; k >= 0 && cur > 0; k--) {
      if (!lines[k].trim()) continue;
      const d = indent(lines[k]);
      if (d >= cur) continue;
      cur = d;
      const tc = lines[k].match(/<TabsContent\s+value="(\w+)"/);
      if (tc) return tc[1];
      // Only the two exact "shown on one tab" forms count. Any other test of activeTab met on the way up (!==
      // with &&, === in hidden, ||, a ternary and its else branch) cannot be placed: null, so the plan is full.
      const only = lines[k].match(/\bhidden=\{activeTab !== "(\w+)"\}/) || lines[k].match(/^\s*\{activeTab === "(\w+)" && \(\s*$/);
      if (only) return only[1];
      if (testsTab(lines[k])) return null;
    }
    return null;
  };
  // A test of activeTab on a line, other than a component's own active={activeTab === "x"} prop.
  const testsTab = (l) => /\bactiveTab\b/.test(l.replace(/\bactive=\{activeTab === "[^"]*"\}/g, "").replace(/\bsetActiveTab\b/g, "").replace(/\{\s*activeTab\s*,\s*setActiveTab\s*\}/g, ""));
  // The dashboard as code: comments and string literals blanked (newlines kept, so line numbers hold). A
  // single-quoted string only where code expects a value, so an apostrophe in JSX text is left alone.
  const blank = (m) => m.replace(/[^\n]/g, " ");
  const codeSrc = src
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:\w"'`])\/\/[^\n]*/g, (m, p1) => p1 + blank(m.slice(p1.length)))
    .replace(/"[^"\n]*"/g, (m) => '"' + blank(m.slice(1, -1)) + '"')
    .replace(/`[^`]*`/g, (m) => "`" + blank(m.slice(1, -1)) + "`")
    .replace(/([=(,:\[?{]\s*)'[^'\n]*'/g, (m, p1) => p1 + "'" + blank(m.slice(p1.length + 1, -1)) + "'");
  const code = codeSrc.split("\n");
  const importLine = (l) => /^\s*import\b/.test(l) || /^\s*const\s+[\w$]+\s*=\s*lazy\(/.test(l) || /^\s*[\w$,\s]*\}\s*from\s*['"]/.test(l);
  for (const [id, f] of idents) {
    const esc = id.replace(/\$/g, "\\$");
    const tag = new RegExp(`<${esc}(?![\\w$])`);
    // A root named in code other than its JSX tag (an alias, a prop value, createElement, a spread, a helper
    // call) cannot be placed in a tab: the plan is full.
    const ref = new RegExp(`(?:[=({\\[,:?&|]|\\breturn|\\.\\.\\.)\\s*${esc}(?![\\w$])|^\\s*${esc}\\s*[.(,;)\\]}]`);
    const want = owners.get(f);
    code.forEach((c, i) => {
      if (importLine(lines[i])) return;
      if (ref.test(c)) { problems.push(`${DASHBOARD}:${i + 1} names ${id} (${f}, a root of ${want.join(", ")}) outside a JSX tag`); return; }
      if (!tag.test(c) && !tag.test(lines[i])) return;
      const sec = testsTab(c) ? null : sectionOf(i);
      if (!sec || !want.includes(sec)) problems.push(`${DASHBOARD}:${i + 1} draws <${id}> (${f}, a root of ${want.join(", ")}) ${sec ? `in the ${sec} tab` : "outside any single tab's section"}`);
    });
  }
  return problems;
}

export function planFor(changed, root = ".") {
  const g = graph(root);
  const why = [];
  const problems = rootProblems(root);
  if (problems.length) return { full: true, tabs: [...TABS], why: problems.map((p) => `${p} -> full (the tab map needs updating)`) };
  const tabRootFiles = Object.fromEntries(Object.entries(TAB_ROOTS).map(([t, rs]) => [t, rs.map(g.withExt).filter(Boolean)]));
  const allRoots = new Set(Object.values(tabRootFiles).flat());
  // The shell: everything the app loads outside a tab's own section of the dashboard.
  const shell = g.closure(SHELL_ROOTS, (from, to) => from === DASHBOARD && allRoots.has(to));
  const tabSets = Object.fromEntries(Object.entries(tabRootFiles).map(([t, rs]) => [t, g.closure(rs)]));
  // Shared code the server or a CI scan also imports: its effect is not limited to one tab's screen.
  const serverSide = g.closure([...g.files("server", /\.(ts|tsx|mjs|js)$/), ...g.files("api", /\.(ts|js|mjs)$/), ...g.files("tests/ux", /\.mjs$/)]);
  const tabs = new Set();
  let full = false;
  for (const f of changed) {
    if (NEUTRAL.some((re) => re.test(f))) { why.push(`${f}: no tab (docs or unit tests)`); continue; }
    if (!g.isFile(f)) { full = true; why.push(`${f}: deleted or renamed -> full`); continue; }
    if (shell.has(f)) { full = true; why.push(`${f}: shell (header, nav, shared UI, styles) -> full`); continue; }
    // A plain stylesheet is global wherever it is imported: its rules reach every tab.
    if (/\.css$/.test(f) && !/\.module\.css$/.test(f)) { full = true; why.push(`${f}: global stylesheet -> full`); continue; }
    if (f.startsWith("shared/") && serverSide.has(f)) { full = true; why.push(`${f}: shared code the server or a scan also uses -> full`); continue; }
    const hit = TABS.filter((t) => tabSets[t]?.has(f));
    if (!hit.length) { full = true; why.push(`${f}: not mapped to a tab -> full`); continue; }
    hit.forEach((t) => tabs.add(t));
    why.push(`${f}: ${hit.join(", ")}`);
  }
  return { full, tabs: full ? [...TABS] : TABS.filter((t) => tabs.has(t)), why };
}

// The shards. Each runs on its own runner against its own server; the demo ones on the sample edition.
// Balanced on run 48013074335 (seconds of work): features 278, glass presets 121, bare text 85/90/110 per width,
// Parts A+A2 77, Part C 260 (run 48037441420), Part B 209, demo API checks 66, UX audit about 70 per viewport, chart levels 20,
// desktop screenshots 150.
// Part X compares the head's glass with the base build only when the glass itself changed: the stylesheet, the file that
// keeps data-bc-holds, or Part X's own code in the scan. On any other branch the two builds differ for other reasons
// (a new element, a changed word), so the base is not built into that shard and Part X runs its head-only checks.
export const GLASS_FILES = ["client/src/index.css", "client/src/lib/glassCardMarks.ts"];
export const SCAN_FILE = "tests/ux/phone-layout-scan.mjs";
/** Part X's code in the scan: from its heading to the next part's. "" when the scan has no Part X. */
export function partXOf(scanSource) {
  const a = scanSource.indexOf("// ── Part X:");
  if (a < 0) return "";
  const z = scanSource.indexOf("\n// ── Part ", a + 1);
  return scanSource.slice(a, z < 0 ? scanSource.length : z);
}
/** `changed`: the files changed against the base; `scanBefore` and `scanNow`: the scan's source on the base and now. */
export function glassBaseWanted(changed, scanBefore = "", scanNow = "") {
  if (!Array.isArray(changed)) return false;
  if (changed.some((f) => GLASS_FILES.includes(f))) return true;
  return changed.includes(SCAN_FILE) && partXOf(scanBefore) !== partXOf(scanNow);
}
// The run's clock (run-clock.mjs): one moment for the whole run, in turn by run number. Every sample-edition shard
// counts from it, but for the ones named here, each with the reason.
//   HELD_PARTS      compare the base build with head: the servers are held at the moment, so both pages read one market.
//                   Also Part D: a card's kept shape belongs to a part of the day (modelsStandIn.ts phaseOf), so a clock
//                   that crossed 9:35 AM between two loads failed it.
//                   And Parts W9 and W9W: each picture is checked against words read off the card just before the press,
//                   and in the session the price moved in between.
//   GROWN_PARTS     read a session that has been running (candles, minute bars, premium classified since the open). In
//                   the first minutes there is none to read, on any build, so a run at the open gives them midday.
//                   What a reader sees at the open is Part O's to check, on every run. Each was seen failing for this
//                   on December 28, 2026: I and W3 "only 1 candles for SPY" (they need 20), C5 "warming up: 1 of 5" where
//                   its stale fixture edits 15 bars, G "state none (want ok)" for Net premium, whose own words were
//                   "none added since their first read" (9:33 AM, before any premium could be classified).
//   LATE_PARTS      C2 and W10, at the last hour, for the same reason the other way round: they measure an ordinary hour.
//                   After 3:00 PM the Into the close card leads the Signals tab (C2 measures that state on every run with
//                   the page at 3:25 PM), and the 0DTE picture's priced bands have an hour left to cover, so they cannot
//                   fill the 60% of the chart W10 asks for (24% at 3:05 PM). A run at the last hour gives them midday.
//                   The demo API checks (smoke) too: they want the sample's whales.
//   Part S          always at midday: a session with contracts followed since today and since an earlier day.
//   Part O          always at the open, held at 9:31 AM Eastern.
//   Part H          moves its own server into the session (demo_clock).
export const HELD_PARTS = ["D", "W3", "W5", "W7", "W8", "W9", "W9W", "O"];
export const GROWN_PARTS = ["I", "G", "C5", "W3"];
export const LATE_PARTS = ["C2", "W10"];
export function clockFor(shard, moment) {
  if (shard.kind !== "demo" || shard.demo_clock || !moment) return { run_moment: "", run_held: "" };
  const parts = String(shard.scan_parts ?? "").split(",");
  const has = (list) => parts.some((p) => list.includes(p));
  const run_moment = parts.includes("O") ? "open" : parts.includes("S") ? "midday" : moment === "open" && (has(GROWN_PARTS) || shard.smoke === "1") ? "midday" : moment === "last-hour" && has(LATE_PARTS) ? "midday" : moment;
  return { run_moment, run_held: has(HELD_PARTS) ? "1" : "" };
}
export function shardsFor(tabs, { glassBase = false, moment = "" } = {}) {
  const t = tabs.join(",");
  const s = [
    { shard: "demo-features", kind: "demo", demo_parts: "features" },
    { shard: "demo-glass", kind: "demo", demo_parts: "glass,bare:390" },
    { shard: "demo-bare", kind: "demo", demo_parts: "bare:768,bare:1232" },
    // The demo API checks, Parts A and A2, and the edge light on opened sections (#350, demo part "edges").
    { shard: "demo-api-scan", kind: "demo", smoke: "1", demo_parts: "edges", scan_parts: "A,A2" },
    // Part C (the Heatseeker word budget, seven page loads with the base build's before count, about 260 s).
    { shard: "phone-heatseeker", kind: "demo", scan_parts: "C", base_demo: "1" },
    // Part C2 (the Signals word budget: four page loads on head, two on the base build for the before count).
    { shard: "phone-signals", kind: "demo", scan_parts: "C2", base_demo: "1" },
    // Part C3 (the Outlook word budget: four page loads on head, two on the base build, and the expiry table at 390 px).
    { shard: "phone-outlook", kind: "demo", scan_parts: "C3", base_demo: "1" },
    // Part C4 (the Chart tab's insider filings card, SEC Form 4: six page loads on head; the card is new, so no base).
    { shard: "phone-chart", kind: "demo", scan_parts: "C4" },
    // Part C5 (the Regime word budget: four page loads on head, two on the base build for the before count, every
    // Regime Details opened at 390 px).
    { shard: "phone-regime", kind: "demo", scan_parts: "C5", base_demo: "1" },
    // Part A3 (the nested Models chart on every view and the years zoom, about 330 s) on its own runner.
    { shard: "phone-models", kind: "demo", scan_parts: "A3" },
    // Part D (the Models opening re-read card: the sample reply and each state's fixed example, eleven page loads).
    { shard: "phone-models-reread", kind: "demo", scan_parts: "D" },
    // Part E (the Alerts sheet from the bell: word budget per card, layout, the push row's not-set-up state and the picker).
    { shard: "phone-alerts", kind: "demo", scan_parts: "E" },
    // Part F (the Models Game plan on every view and state, the plan scorecard and the paste box, sixteen page loads).
    { shard: "phone-models-plan", kind: "demo", scan_parts: "F" },
    // Part C6 (the Chart tab's Active Flow section: seven states at 390 px and two at 1232 px, nine page loads; new, so no base).
    { shard: "phone-chart-flow", kind: "demo", scan_parts: "C6" },
    // Part W (the Workspace: each preset at 390, 1024 and 1920 px, ticker linking, saving states, keyboard move).
    { shard: "phone-workspace", kind: "demo", scan_parts: "W" },
    // Part W2 (Customize on the fixed tabs, HMDI-3: Signals, Regime and Outlook at 390, 1024 and 1920 px, Add to a board,
    // the stubbed saving and board version checks; thirteen page loads).
    { shard: "phone-customize", kind: "demo", scan_parts: "W2" },
    // Part W3 (Customize on the Chart tab, HMDI-3 part 2, at 390, 1024 and 1920 px: the default measured against the base
    // build, move, collapse, hide, reset, Copy for AI, Add to a board, the overlays after a collapse and expand of the price
    // chart card; twelve page loads on head, three on the base build).
    { shard: "phone-customize-chart", kind: "demo", scan_parts: "W3", base_demo: "1" },
    // Part W5 (Customize on the Models tab, HMDI-3 part 3, at 390, 1024 and 1920 px: the default measured against the base
    // build with no px of difference, state kept over Customize, move, collapse, hide, reset, Copy for AI, Add to a board;
    // six page loads on head, three on the base build). W4 is kept for the wide widths (HMDI-5).
    { shard: "phone-customize-models", kind: "demo", scan_parts: "W5", base_demo: "1" },
    // Part W6 (the Models week board and its share image at 390, 1024 and 1920 px: the cards beside and under the model
    // on the Week view, the word budget, odds with their n, Copy image read back from the canvas, Customize with the
    // week cards; three page loads).
    { shard: "phone-models-week", kind: "demo", scan_parts: "W6" },
    // Part W10 (the Models horizon boards and their share cards at 390, 1024 and 1920 px: the 0DTE, Month and 3 Months
    // views' cards beside and under the model, the word budget, odds with their expiry, the view buttons and the chart's
    // title, Copy image and Full size read back from the canvas; three page loads, nine views).
    { shard: "phone-models-horizons", kind: "demo", scan_parts: "W10" },
    // Part W7 (Customize on the Heatseeker tab, HMDI-3 part 4, at 390, 1024 and 1920 px: the default measured against the
    // base build under 0.5 px, state kept over Customize, move, collapse, hide, reset, Copy for AI, no map request while
    // every map card is collapsed, Add to a board; six page loads on head, three on the base build). W6 is the Models week board.
    { shard: "phone-customize-heatseeker", kind: "demo", scan_parts: "W7", base_demo: "1" },
    // Part W4 (every tab on every screen, HMDI-5: each tab and the Models Week view as served at 390, 768, 834, 1024, 1180,
    // 1280, 1366, 1440, 1920 and 2560 px, four widths at a time: sideways scroll, clipping, starved text, tap sizes, the
    // width used, line length, the tab strip; then the iPhone and iPad safe areas; ten page loads and four more).
    { shard: "phone-wide", kind: "demo", scan_parts: "W4" },
    // Part W8 (Customize on the Trade Desk tab, HMDI-3 part 5, at 390, 1024 and 1920 px: the default measured against the
    // base build under 0.5 px as the tab opens and with its four sections open, state kept over Customize, move, collapse,
    // hide, reset, Copy for AI, no request for a collapsed card's data, Add to a board, and the Signals links into a
    // collapsed and a hidden card on Heatseeker and on the Trade Desk; thirteen page loads on head, six on the base build).
    { shard: "phone-customize-tradedesk", kind: "demo", scan_parts: "W8", base_demo: "1" },
    // Part W9 (Copy image on every card, owner 2026-12-13: every card of the seven Customize stacks, Flow Tide's Details-row
    // button, the Models week board and a Workspace board's panels at 390 and 1024 px, each picture read back from the file
    // that comes down; eighteen page loads; nothing measured against the base build).
    { shard: "phone-copy-image", kind: "demo", scan_parts: "W9" },
    // Part W9 on the Workspace (W9W): every panel of the four preset boards at 390 and 1024 px and every other panel type
    // added to a board at 1024 px (nine page loads).
    { shard: "phone-copy-image-workspace", kind: "demo", scan_parts: "W9W" },
    // Part W11 (flow you can read, owner 2026-12-13, at 390, 1024 and 1920 px: a Workspace Flow board with Structures and
    // the other flow cards added, and the Chart tab's Active Flow; contract chips in the call/put tokens, no green or red
    // call or put, the TIME column a clock time, five Options flow rows on a phone screen, no banned word on the cards or
    // in Copy for AI, every structure row inferred with a tier). The base build is served for the before pictures only.
    { shard: "phone-flow-read", kind: "demo", scan_parts: "W11", base_demo: "1" },
    // Part R (the range picture, owner's review of 2026-12-20, R-O2 and R-C5: the Outlook picture at 390, 768, 834, 1024, 1440
    // and 1920 px and the Chart tab's range by date at 390 and 1440 px; seven page loads; nothing measured against the base).
    { shard: "phone-range", kind: "demo", scan_parts: "R" },
    // Part R2 (the rule labels on the Game plan's levels, review item R-M10: the personal edition's reply passed in on the
    // sample server, six cases at 390, 768 and 1440 px, the taps, Copy for AI and the Copy image picture without them).
    { shard: "phone-rule-labels", kind: "demo", scan_parts: "R2" },
    // Part G (the HMDI-2 panels: Net premium, Flow Tide, Contract chart, Watchlist, every state at 390 and 1232 px).
    { shard: "phone-panels", kind: "demo", scan_parts: "G" },
    // Part H (Heatseeker in the session at 390 px, CPU 4x slower: the long-task budgets and the tab click to Trade Desk).
    // Its sample server runs on a clock moved into the session (BATCAVE_DEMO_CLOCK, server/demoClock.ts), so it is the
    // only part on this runner: every other part reads the real clock.
    { shard: "phone-heatseeker-perf", kind: "demo", scan_parts: "H", demo_clock: "10:30" },
    // Part X (the liquid glass without :has(): every tab at 390, 1024 and 1920 px in six states). Gated on the head alone:
    // data-bc-holds on exactly the elements that hold a card, the plate rule as the old one, no card wrapper that can
    // fade a plate. The base build is served, and every element compared with it (printed, not gated), only when the
    // glass itself changed (glassBaseWanted); then also long tasks on Models and Cosmos on both builds.
    { shard: "phone-glass", kind: "demo", scan_parts: "X", base_demo: glassBase ? "1" : "" },
    // Part I (the price chart's overlays and the flow row menus, HMDI-4: the Chart tab and a Workspace board at 390 and
    // 1232 px, the switches, the layout inside the plot, the row menu's actions; four page loads and a reload).
    { shard: "phone-overlays", kind: "demo", scan_parts: "I" },
    // Part R1 (the owner's review of December 20, 2026, the Signals items: the ticker box at the top of the Chart tab and
    // not on Signals at 390, 768, 1024, 1440 and 1920 px, a typed ticker shown on the chart, a scan with the level pairs,
    // and the trade's term in the definition sheet; five page loads, nothing measured against the base build).
    { shard: "phone-review", kind: "demo", scan_parts: "R1" },
    // Part O (the open: the main tabs at 390 px at 9:31 AM Eastern, on every run whatever its moment; a card with little
    // to read yet says so, blames no source, and shows no broken figure; one page load).
    { shard: "phone-at-the-open", kind: "demo", scan_parts: "O" },
    // Part S (mid-session, 12:10 PM Eastern on every run: every tab at 390 and 1440 px with every section open, and the Whale
    // Flow list holding a contract followed since today and one from an earlier day; an error card on any tab fails).
    { shard: "phone-mid-session", kind: "demo", scan_parts: "S" },
  ];
  if (tabs.length) {
    s.push({ shard: "phone-sweep", kind: "demo", scan_parts: "B", scan_tabs: t });
    s.push({ shard: "ux-phones", kind: "ux", ux_viewports: "phone-se,phone-15", ux_tabs: t, desktop_shots: "1" });
    s.push({ shard: "ux-tablets", kind: "ux", ux_viewports: "tablet-portrait,tablet-landscape,tablet-13-landscape", ux_tabs: t });
  }
  s.push({ shard: "ux-desktop", kind: "ux", ux_viewports: tabs.length ? "laptop,wide" : "", ux_tabs: t, chart_levels: "1" });
  const keys = ["kind", "demo_parts", "smoke", "scan_parts", "scan_tabs", "base_demo", "demo_clock", "run_moment", "run_held", "ux_viewports", "ux_tabs", "desktop_shots", "chart_levels"];
  return s.map((x) => ({ ...x, ...clockFor(x, moment) })).map((x) => Object.fromEntries([["shard", x.shard], ...keys.map((k) => [k, x[k] ?? ""])]));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (k, d = "") => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  const out = arg("out", "rep");
  mkdirSync(out, { recursive: true });
  const base = arg("base");
  let plan, changed = [], mode;
  if (arg("full") === "1") { mode = "full (requested: main, quant-fixes or workflow_dispatch full=true)"; plan = { full: true, tabs: [...TABS], why: [] }; }
  else {
    try { changed = execFileSync("git", ["diff", "--name-only", "--no-renames", `${base}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean); }
    catch (e) { changed = null; }
    if (!base || changed === null) { mode = "full (no merge base with origin/main)"; plan = { full: true, tabs: [...TABS], why: [] }; }
    else { plan = planFor(changed); mode = plan.full ? "full (a changed file is shared or unmapped)" : `targeted (${plan.tabs.length ? plan.tabs.join(", ") : "no tab touched"})`; }
  }
  // The glass against the base build (Part X): only when the glass files or Part X's code changed against the base.
  let glassBase = false;
  try {
    const diff = changed && changed.length ? changed : execFileSync("git", ["diff", "--name-only", "--no-renames", `${base}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean);
    const mb = execFileSync("git", ["merge-base", base, "HEAD"], { encoding: "utf8" }).trim();
    let before = "";
    try { before = execFileSync("git", ["show", `${mb}:${SCAN_FILE}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }); } catch { before = ""; }
    glassBase = glassBaseWanted(diff, before, readFileSync(SCAN_FILE, "utf8"));
  } catch { glassBase = false; }
  const moment = momentOf(arg("moment"), arg("run-number"));
  const include = shardsFor(plan.tabs, { glassBase, moment });
  const other = include.filter((x) => x.kind === "demo" && x.run_moment !== moment).map((x) => `${x.shard} ${x.run_moment || x.demo_clock}`);
  const text = [`mode: ${mode}`, `tabs swept: ${plan.tabs.join(", ") || "none"}`,
    `always: type check, quant suite, build, route regression, demo API checks, demo feature checks, glass checks (every tab at 390/768/1232) and the edge light, word budgets (Heatseeker Part C, Signals Part C2, Outlook Part C3, Chart insider filings card Part C4, Regime Part C5, Chart Active Flow section Part C6), unusual-activity rows and Models chart (Parts A, A2), Models opening re-read card (Part D), Alerts sheet (Part E), Models Game plan and plan scorecard (Part F), Workspace presets (Part W), Customize on the fixed tabs (Part W2), Customize on the Chart tab (Part W3), every tab on every screen from 390 to 2560 px (Part W4), Customize on the Models tab (Part W5), Models week board and share image (Part W6), Customize on the Heatseeker tab (Part W7), Customize on the Trade Desk tab (Part W8), Models horizon boards and share cards (Part W10), flow you can read (Part W11), Copy image on every card (Part W9), the liquid glass as before on every tab (Part X), HMDI-2 panels (Part G), Heatseeker in the session (Part H), chart overlays and flow row menus (Part I), chart levels`,
    `tab sweeps (only the tabs above): phone sweep (Part B), UX audit (7 viewports), desktop screenshots`,
    ...(plan.full ? [] : [`note: targeted, so the UX budget totals (tests/ux/budget.json, per viewport) cover only the tabs swept above; run workflow_dispatch full=true on the reviewed head before merge`]),
    `glass against the base build (Part X, printed): ${glassBase ? "yes, the glass files or Part X changed" : "no, head-only checks (the glass files did not change)"}`,
    `run clock: ${moment} (${MOMENTS[moment].wall} Eastern, 24-hour; ${MOMENTS[moment].say})${arg("moment") ? ", asked for" : `, run number ${arg("run-number") || "not given"}'s turn`}; held for the base comparisons; at another time: ${other.join(", ") || "none"}; the UX audit and the route regression keep the real clock`,
    `shards: ${include.map((x) => x.shard).join(", ")}`,
    `changed files vs origin/main (${changed ? changed.length : "n/a"}):`, ...plan.why.map((w) => "  " + w)].join("\n");
  writeFileSync(path.join(out, "PLAN.txt"), text + "\n");
  console.log(text);
  if (process.env.GITHUB_OUTPUT) {
    const summary = plan.full ? "full sweep (every tab)" : `targeted sweep: ${plan.tabs.join(", ") || "no tab"} (UX budget totals cover only these tabs)`;
    appendFileSync(process.env.GITHUB_OUTPUT, `full=${plan.full ? "1" : "0"}\ntabs=${plan.tabs.join(",")}\nmode=${summary}\nmatrix=${JSON.stringify({ include })}\n`);
  }
}
