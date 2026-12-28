// The wide tier and the screen fit (HMDI-5, docs/HMDI_FRAMEWORK.md sections 5.1 and 10): the page's widths, the stack's
// rows of twelve columns, and the pieces Part W4 of the phone scan measures in the browser. Source checks: the layout
// itself is measured by CI at ten widths (tests/ux/phone-layout-scan.mjs, Part W4).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the wide breakpoints are 1920 and 2560 px, and the page takes up to 1920 and 2480 px there", () => {
  const tw = src("tailwind.config.ts");
  assert.match(tw, /"3xl": "1920px"/);
  assert.match(tw, /"4xl": "2560px"/);
  const d = src("client/src/pages/dashboard.tsx");
  // The header, the regime line and the page share the widths, so the three line up at every width.
  assert.equal((d.match(/max-w-\[1440px\][^"]*3xl:max-w-\[1920px\] 4xl:max-w-\[2480px\]|max-w-\[1440px\] 3xl:max-w-\[1920px\] 4xl:max-w-\[2480px\]/g) ?? []).length, 2);
  assert.match(src("client/src/components/RegimeHeadline.tsx"), /max-w-\[1440px\][^"]* 3xl:max-w-\[1920px\] 4xl:max-w-\[2480px\]/);
  // The reading tabs keep the width they had, centred.
  assert.match(d, /const READING_TAB = "space-y-6 3xl:mx-auto 3xl:max-w-\[1360px\]";/);
  for (const t of ["cosmos", "news", "takefive", "edgelab", "crypto"]) assert.ok(d.includes(`<TabsContent value="${t}" className={READING_TAB}>`), t);
});

test("a stack's wide rows: twelve columns, a share per card, one column while customizing, never :has()", () => {
  const css = src("client/src/screens.css");
  const wide = css.slice(css.indexOf("/* The wide tier, from 1920 px"));
  const G = '.bc-wide-grid:not([hidden], [data-editing="1"], [data-editing="1"] *)';
  assert.ok(wide.includes(`${G} { display: flex; flex-wrap: wrap; column-gap: 1.5rem; row-gap: 1.25rem; align-items: flex-start; }`), "rows that wrap, so a card alone on its row fills it; each card its own height");
  assert.ok(wide.includes(`${G} > *, ${G} > .bc-wide-flat > * { flex: 0 0 100%;`), "a card takes the row unless given a share");
  for (const k of [4, 5, 6, 7, 8]) assert.ok(wide.includes(`:is([data-w3="${k}"], [data-w3n="${k}"], [data-w3n="${k}"] + *) { flex: 1 1 calc(${k} / 12 * 100% - 1.5rem); }`), `share ${k}`);
  assert.match(wide, /@media \(min-width: 2560px\) \{\n  \.bc-wide-grid[^\n]*\[data-w4="3"\]/);
  assert.ok(!/:has\(|has-\[/.test(wide.replace(/\/\*[\s\S]*?\*\//g, "")));
  // Running text keeps a readable line on the wide tier.
  // No specificity, only on the Customize tabs and the Workspace, and never on a paragraph that is a box or has a width.
  // index.css already holds every <main> paragraph to 110ch at this same weight (0,1,2); the conditions add none.
  assert.ok(wide.includes('.batcave-shell main p:where(:not([data-reading] p)):where(:not([class*="flex"], [class*="grid"], [class*="text-center"], [class*="text-right"], [class*="mx-auto"], [class*="border"], [class*="rounded"], [class*="bg-"], [class*="max-w-"])) { max-width: 66ch; }'));
  assert.match(src("client/src/index.css"), /\.batcave-shell main p \{ max-width: 110ch; \}/);
  assert.match(src("client/src/pages/dashboard.tsx"), /data-reading=\{READING_TABS\.has\(activeTab\) \? "1" : undefined\}/);
  const ws = src("client/src/components/WidgetStack.tsx");
  assert.match(ws, /wide\?: Readonly<Record<string, number \| readonly \[number, number\]>>;/);
  assert.match(ws, /className=\{wide \? `\$\{spacing\} bc-wide-grid` : spacing\}/);
  assert.match(ws, /data-w3n=\{inPair \? undefined : w3\} data-w4n=\{inPair \? undefined : w4\}/);
  assert.match(ws, /const flat = wide\?\.\[ids\[0\]\] != null && wide\?\.\[ids\[1\]\] != null \? " bc-wide-flat" : "";/);
});

test("the tabs that pair cards name their shares, six of twelve each, and only cards of about one height are paired", () => {
  const shares = (file: string, name: string): Record<string, number> => {
    const m = src(file).match(new RegExp(`const ${name} = (\\{[^}]*\\}) as const;`));
    assert.ok(m, `${file} ${name}`);
    return JSON.parse(m![1]);
  };
  const tabs: Array<[string, string[][]]> = [
    ["client/src/components/ModelsPanel.tsx", [["models-record", "models-longer"]]],
    ["client/src/components/Heatseeker.tsx", [["heat-profile", "heat-sticky"]]],
    ["client/src/components/TradeDesk.tsx", [["desk-odte-map", "desk-chart-levels"], ["desk-edge", "desk-sizer"]]],
  ];
  for (const [file, pairs] of tabs) {
    const s = shares(file, "WIDE");
    assert.deepEqual(Object.keys(s).sort(), pairs.flat().sort(), file);
    for (const k of Object.values(s)) assert.equal(k, 6);
    assert.match(src(file), /wide=\{WIDE\}/);
  }
  // Signals, Regime and Outlook pair nothing on the wide tier (a chart beside a short list left half a row empty).
  assert.doesNotMatch(src("client/src/pages/dashboard.tsx"), /\swide=\{/);
  assert.doesNotMatch(src("client/src/components/Outlook.tsx"), /\swide=\{/);
  // The sections that hold cards lay them on the same rows.
  assert.match(src("client/src/components/Heatseeker.tsx"), /bodyShown=\{s\.open \|\| reach\} bodyClassName="bc-wide-grid"/);
  assert.match(src("client/src/components/TradeDesk.tsx"), /bodyClassName=\{group === "charts" \? "" : "bc-wide-grid"\}/);
  // A collapsed card has no share: its header takes a row and its neighbour fills its own.
  assert.match(src("client/src/components/WidgetStack.tsx"), /const share = collapsed \? undefined : wide\?\.\[id\];/);
});

test("Models: the record and the longer range share a row while closed; an open one takes the whole row, the record's two cards side by side", () => {
  const cards = src("client/src/components/models/ModelsCards.tsx"), quick = src("client/src/components/QuickDetails.tsx"), css = src("client/src/screens.css");
  assert.match(cards, /<QuickDetails id="models-record" startClosed ownRowOpen bodyClassName="wide:grid wide:grid-cols-2 wide:items-start [^"]*"/);
  assert.match(cards, /<QuickDetails id="models-longer" startClosed ownRowOpen /);
  assert.match(quick, /\$\{ownRowOpen && open \? " bc-wide-own" : ""\}/, "only while open");
  assert.match(quick, /\$\{open && bodyClassName \? /, "a closed body keeps `hidden` (a grid class would draw it)");
  assert.match(css, /@media \(min-width: 1920px\) \{\n[^\n]*> \[data-w3n\] \+ \.bc-section\.bc-wide-own \{ flex: 0 0 100%; \}/);
  assert.ok(css.indexOf(".bc-wide-own {") > css.lastIndexOf('[data-w4n="8"] + *)'), "after the shares, so it wins at 2560 px too");
});

test("the strike map's columns: 72 px as ever, the card's width shared on the wide tier", async () => {
  const { thermalCellWidth, THERMAL_CELL_MIN, THERMAL_CELL_MAX } = await import("../../shared/regimeCompact.ts");
  assert.equal(thermalCellWidth(0, 12, 146), THERMAL_CELL_MIN);
  assert.equal(thermalCellWidth(Number.NaN, 12, 146), THERMAL_CELL_MIN);
  assert.equal(thermalCellWidth(1790, 0, 146), THERMAL_CELL_MIN);
  assert.equal(thermalCellWidth(1790, 12, 146), 137);
  assert.ok(146 + 12 * thermalCellWidth(1790, 12, 146) <= 1790, "never wider than its box");
  assert.equal(thermalCellWidth(900, 12, 146), THERMAL_CELL_MIN, "a narrow box keeps the minimum and scrolls");
  assert.equal(thermalCellWidth(1790, 3, 146), THERMAL_CELL_MAX);
  // Under 1920 px the component passes no room at all.
  assert.match(src("client/src/components/ThermalHeatmap.tsx"), /setRoomW\(window\.innerWidth >= 1920 \? Math\.floor\(box\.clientWidth\) : 0\)/);
});

test("the desktop tab row marks the ends it can scroll to, and fades there", () => {
  const d = src("client/src/pages/dashboard.tsx");
  assert.match(d, /<div ref=\{stripRef\} className="tabs-scroll-container mb-4 hidden overflow-x-auto lg:block">/);
  assert.match(d, /el\.setAttribute\("data-more", v\); else el\.removeAttribute\("data-more"\);/);
  const css = src("client/src/screens.css");
  for (const side of ["right", "left", "both"]) assert.ok(css.includes(`.tabs-scroll-container[data-more="${side}"] { -webkit-mask-image: linear-gradient(`), side);
});

test("from 640 to 1023 px the page ends clear of the pinned tab bar and the home-bar inset (sm:py-6 undid the page's own foot there)", () => {
  const css = src("client/src/screens.css");
  assert.match(css, /@media \(min-width: 640px\) and \(max-width: 1023px\) \{\n  \.batcave-shell main \{ padding-bottom: calc\(6rem \+ env\(safe-area-inset-bottom, 0px\)\); \}\n\}/);
  // The shell keeps the side insets (the notch in landscape), the header the top one, the bar the bottom and side ones.
  const d = src("client/src/pages/dashboard.tsx");
  assert.match(d, /style=\{\{ paddingLeft: "env\(safe-area-inset-left\)", paddingRight: "env\(safe-area-inset-right\)" \}\}/);
  assert.match(d, /style=\{\{ paddingTop: "env\(safe-area-inset-top\)" \}\}/);
  assert.match(d, /paddingBottom: "env\(safe-area-inset-bottom\)",\s*paddingLeft: "env\(safe-area-inset-left\)",\s*paddingRight: "env\(safe-area-inset-right\)",/);
});

test("wide: and ultra: are the wide tier on a tab's own page, never on the Workspace's panels", () => {
  const tw = src("tailwind.config.ts");
  assert.ok(tw.includes(`addVariant("wide", '@media (min-width: 1920px) { main:not([data-wide="1"]) & }');`));
  assert.ok(tw.includes(`addVariant("ultra", '@media (min-width: 2560px) { main:not([data-wide="1"]):not([data-wide="2"]) & }');`));
  // The Workspace marks its <main> data-wide="1" (dashboard.tsx), so a card in a board panel keeps its own layout.
  assert.match(src("client/src/pages/dashboard.tsx"), /data-wide=\{activeTab === "workspace" \? "1" : undefined\}/);
  // A card laid out in columns from 1920 px does it with wide:, not 3xl: (3xl is the page's width and caps only).
  for (const f of ["TodayCard", "DeskBoard", "ActiveFlowSection", "RegimePanel", "RegimePredictPanel", "EventReplayCard", "StockProjectionCard", "Heatseeker", "TradeDesk", "models/GamePlanCard", "models/ModelPathChart", "outlook/OutlookCards"]) {
    const t = src(`client/src/components/${f}.tsx`);
    assert.doesNotMatch(t, /(?<![\w-])[34]xl:(?!!?max-w-|mx-auto|text-balance)/, `${f}: a layout class on 3xl or 4xl`);
  }
});

test("on the wide tier each card is composed for the width: figures beside their chart, tables at their own width, notes in columns", () => {
  // Signals: the two level cards share the row, and from 2560 px the rest card's rows go two across.
  const today = src("client/src/components/TodayCard.tsx");
  assert.match(today, /\$\{sn\.shown\.length > 0 \? "wide:grid-cols-2 wide:items-stretch ultra:grid-cols-\[minmax\(0,2fr\)_minmax\(0,3fr\)\]" : "wide:grid-cols-1 wide:items-start"\}`\} data-testid="today-levels"/);
  assert.match(today, /bc-card bc-rest \$\{sn\.shown\.length > 0 \? "wide:justify-center ultra:grid ultra:grid-cols-2 ultra:content-center /);
  assert.match(today, /: "wide:grid wide:grid-cols-3 wide:gap-x-10/, "SNIPR with no level: the levels three across under it (review of #380)");
  // The projection: the chart is drawn at the card's own width at every size (its words never scale), the six symbols across.
  const proj = src("client/src/components/StockProjectionCard.tsx");
  assert.match(proj, /grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" data-testid="stock-projection-six"/);
  assert.match(src("client/src/components/PricedPathsChart.tsx"), /new ResizeObserver\(read\)/);
  // The releases: the table at the left, the four summaries beside it, and no scroll edge where nothing scrolls.
  const ev = src("client/src/components/EventReplayCard.tsx");
  assert.match(ev, /wide:grid wide:grid-cols-\[minmax\(0,72rem\)_minmax\(0,1fr\)\]/);
  assert.match(ev, /className="hscroll-contain hscroll-hint wide:col-start-1 wide:row-start-1 wide:bg-none" data-testid="event-replay-rows"/);
  // Regime now: the read and the scores side by side. Level bands: tiles, the price's line across the card.
  assert.match(src("client/src/components/RegimePredictPanel.tsx"), /className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-8" data-testid="regime-now-read-row"/);
  const heat = src("client/src/components/Heatseeker.tsx");
  assert.match(heat, /<CardContent className="space-y-1\.5 wide:grid wide:grid-cols-3 wide:gap-2 wide:space-y-0 ultra:grid-cols-4">/);
  assert.match(heat, /data-testid="pivot-bands-spot"/);
  // The Trade Desk: each pivot table beside its chart at the width its systems need; the gamma ladder keeps a width.
  const desk = src("client/src/components/TradeDesk.tsx");
  assert.match(desk, /wide:grid wide:grid-cols-\[minmax\(0,1fr\)_auto\][^"]*" data-testid=\{`pivot-chart-row-\$\{symbol\}`\}/);
  assert.match(desk, /const wideCls = colCount === 3 \? "wide:w-\[52rem\]" : colCount === 2 \? "wide:w-\[36rem\]" : "wide:w-\[24rem\]";/);
  assert.match(desk, /<div className="rounded-sm border border-border hscroll-contain 3xl:max-w-5xl wide:mx-auto">/, "the gamma ladder kept to its width, centred");
  assert.match(desk, /data-testid="gamma-notes"/, "the gamma map's three notes across the card");
  assert.match(readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8"), /wide:grid wide:grid-cols-3[^"]*" data-testid="models-scenarios"/, "the model's three paths across the card");
  // The level board's rows start under the cases whether or not the plain read is drawn.
  assert.match(src("client/src/components/DeskBoard.tsx"), /\$\{spx \? "wide:row-start-3" : "wide:row-start-2"\}/);
  // Outlook: each window a tile across the card.
  assert.match(src("client/src/components/outlook/OutlookCards.tsx"), /wide:grid wide:grid-cols-\[repeat\(auto-fit,minmax\(20rem,1fr\)\)\][^"]*" data-testid="outlook-window-rows"/);
  // Notes: the Models chart's in two or three columns, never a paragraph split between two.
  assert.match(src("client/src/components/models/ModelPathChart.tsx"), /wide:columns-2 wide:gap-x-8 ultra:columns-3 wide:\[&>\*\]:break-inside-avoid" data-testid="batcave-chart-legend"/);
  // Charts drawn as a picture stop at 896 px (labels under 20 px; Part W4 gates it), and their frame stops with them.
  for (const f of ["client/src/components/models/MultiDayCone.tsx", "client/src/components/models/PivotProjection.tsx"]) {
    assert.match(src(f), /className="block w-full max-w-full 3xl:max-w-4xl"/, f);
    assert.match(src(f), /<div className="hscroll-contain rounded border border-border\/40 bg-black\/40 3xl:mx-auto 3xl:max-w-4xl">/, f);
  }
  // Running text in a <div> keeps about 100 characters a line from 1920 px too.
  assert.match(src("client/src/components/WhaleFlowPanel.tsx"), /<CardDetails id="whale-performance" className="mt-2 3xl:max-w-\[66ch\]"/); // the basis note is in the section's Details (R-X3), at the same reading measure
  assert.match(src("client/src/components/OiFollowBlock.tsx"), /<div className="mt-1 text-xs text-muted-foreground 3xl:max-w-\[66ch\]">\{d\.note\}<\/div>/);
  assert.match(src("client/src/components/ContractBuildList.tsx"), /\{d && <div className="mt-2 text-xs text-muted-foreground 3xl:max-w-\[66ch\]">\{d\.note\}<\/div>\}/);
});

test("the Chart tab's pinned pair is pinned only on a screen that holds it whole", () => {
  const css = src("client/src/screens.css");
  assert.ok(!/\[data-widget-pair\] \{[^}]*position: sticky[^}]*\}\n\}\n\/\* The two panels/.test(css), "not pinned in the 1920 px block");
  assert.match(css, /@media \(min-width: 1920px\) and \(min-height: 1320px\) \{\n  \.bc-wide-split:not\(\[data-editing="1"\] \*\) > \[data-widget-pair\] \{ position: sticky; top: 7rem; max-height: calc\(100vh - 8rem\); overflow-y: auto; \}\n\}/);
});

test("no tinted table row: the glass's tint plate is a ::before, which a browser lays out as a cell of its own on a <tr>", () => {
  // index.css plates a tinted box (bg-<colour>/<alpha>, bg-card/, bg-muted/ ...) with an absolute ::before. On a <tr>
  // that pseudo-element becomes an anonymous cell and pushes the row's cells one column right (the Live 0DTE Tracker's
  // tinted rows, on main too). A row's tint goes on its cells ([&>*]:bg-...), which the plate rules do not match.
  const files: string[] = [];
  const walk = (d: string) => { for (const n of readdirSync(d)) { const p = `${d}/${n}`; if (statSync(p).isDirectory()) walk(p); else if (p.endsWith(".tsx")) files.push(p); } };
  walk(new URL("../../client/src", import.meta.url).pathname);
  const tint = /(?<![\w:\[-])bg-(?:[a-z]+(?:-\d+)?\/|\[#|gradient-)/;
  const bad: string[] = [];
  for (const f of files) {
    const t = readFileSync(f, "utf8");
    for (const m of t.matchAll(/<(tr|TableRow)\b/g)) {
      const at = t.indexOf("className=", m.index!);
      if (at < 0 || at > m.index! + 500) continue;
      let k = at + "className=".length, cls = "";
      if (t[k] === '"') cls = t.slice(k + 1, t.indexOf('"', k + 1));
      else if (t[k] === "{") { let depth = 0; for (let e = k; e < t.length; e++) { if (t[e] === "{") depth++; else if (t[e] === "}" && --depth === 0) { cls = t.slice(k, e + 1); break; } } }
      if (tint.test(cls)) bad.push(`${f.split("client/src/")[1]}:${t.slice(0, m.index!).split("\n").length}`);
    }
  }
  assert.deepEqual(bad, []);
  assert.match(src("client/src/components/LiveOdteTracker.tsx"), /isBuy \? "\[&>\*\]:bg-\[rgb\(var\(--bc-ask\)\/0\.05\)\]"/);
});

test("Part W4 gates chart labels, pinned blocks, table rows and line length with every section open", () => {
  const scan = src("tests/ux/phone-layout-scan.mjs");
  assert.match(scan, /const W4_CHART_TEXT = 20, W4_ROW_RATIO = 0\.6;/);
  assert.match(scan, /if \(scale > 1\.05 && size > 20\) chartText\.push/);
  assert.match(scan, /for \(const c of Array\.from\(main\.querySelectorAll\("canvas"\)\)\)/);
  assert.match(scan, /row\.problems = cards\.length \+ \(m\.overflowX > 0 \? 1 : 0\) \+ m\.chartText\.length \+ lopsided\.length \+ row\.tooTall\.length \+ oc\.shifted\.length \+ longOpen\.length;/);
  assert.match(scan, /function w4OpenChecks\(\)/);
  // The pictures: the whole page drawn at its own height with the charts settled, the Workspace at every width, and
  // what a reader sees at the window's real size.
  assert.match(scan, /const W4_OPEN_SHOT_MAX = 16000;/);
  assert.match(scan, /await p\.waitForTimeout\(3000\);\n        await p\.screenshot\(\{ path: `\$\{OUT\}\/39-wide-open-/);
  assert.match(scan, /else if \(W4_SHOTS\.has\(width\)\) await p\.screenshot/);
  // The Workspace picture: the window grown to it first, so no panel is paused off screen (review of #380).
  assert.match(scan, /if \(view === "workspace"\) \{[\s\S]{0,400}await p\.setViewportSize\(\{ width, height: Math\.max\(height, shotH\) \}\)/);
  assert.match(scan, /39-wide-view-\$\{view\}-\$\{width\}-\$\{tag\}\.png/);
});

test("a paragraph's own cap on the wide tier is marked important: index.css's rule for <main> p (110ch) outranks a utility", () => {
  const ml = src("client/src/components/MLProjectionPanel.tsx");
  assert.match(ml, /<p className="[^"]*3xl:!max-w-\[66ch\]" data-testid="text-ml-band-label">/);
  assert.match(ml, /<span className="[^"]*3xl:max-w-\[66ch\]">\{verdictText\}<\/span>/, "a span is not under that rule");
});
