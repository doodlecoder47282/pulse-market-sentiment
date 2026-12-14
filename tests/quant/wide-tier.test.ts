// The wide tier and the screen fit (HMDI-5, docs/HMDI_FRAMEWORK.md sections 5.1 and 10): the page's widths, the stack's
// rows of twelve columns, and the pieces Part W4 of the phone scan measures in the browser. Source checks: the layout
// itself is measured by CI at ten widths (tests/ux/phone-layout-scan.mjs, Part W4).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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

test("on the wide tier a list of a name and its figure, or a table, keeps a width, and notes that ran in one thin column go in columns", () => {
  // A label far from its value (review of #380: on Signals and the Trade Desk the two sat up to 2300 px apart at 2560 px).
  assert.match(src("client/src/components/TodayCard.tsx"), /className="space-y-3 3xl:grid 3xl:max-w-\[88rem\] 3xl:grid-cols-2 [^"]*" data-testid="today-levels"/);
  assert.match(src("client/src/components/EventReplayCard.tsx"), /className="hscroll-contain hscroll-hint 3xl:max-w-6xl" data-testid="event-replay-rows"/);
  assert.match(src("client/src/components/RegimePredictPanel.tsx"), /<div className="space-y-1 mb-3 3xl:max-w-5xl">\s*\{top3\.map/);
  assert.match(src("client/src/components/TradeDesk.tsx"), /<div className="rounded-sm border border-border hscroll-contain 3xl:max-w-5xl">\s*<div [^>]*data-testid="gamma-ladder-swipe-hint"/);
  assert.match(src("client/src/components/TradeDesk.tsx"), /"mt-3 rounded-md border border-border bg-card\/20 p-2\.5 3xl:max-w-3xl"/);
  assert.match(src("client/src/components/Heatseeker.tsx"), /<CardContent className="space-y-1\.5 3xl:max-w-5xl">\s*\{rows\.map/);
  assert.match(src("client/src/components/DeskBoard.tsx"), /<div className="grid gap-2 md:grid-cols-2 3xl:max-w-\[88rem\]">/);
  // Notes: two or three columns of short lines, never a paragraph split between two columns.
  assert.match(src("client/src/components/models/ModelPathChart.tsx"), /3xl:columns-2 3xl:gap-x-8 4xl:columns-3 3xl:\[&>\*\]:break-inside-avoid" data-testid="batcave-chart-legend"/);
  assert.match(src("client/src/components/StockProjectionCard.tsx"), /<div className="space-y-2 3xl:grid 3xl:grid-cols-3 3xl:gap-x-6 3xl:gap-y-2 3xl:space-y-0">/);
  // Charts drawn as a picture stop at a width where their labels stay under 20 px (Part W4 gates it in the browser).
  assert.match(src("client/src/components/StockProjectionCard.tsx"), /className="bc-chart w-full 3xl:max-w-4xl"/);
  for (const f of ["client/src/components/models/MultiDayCone.tsx", "client/src/components/models/PivotProjection.tsx"]) assert.match(src(f), /className="block w-full max-w-full 3xl:max-w-4xl"/, f);
});

test("Part W4 gates chart labels in a picture-scaled <svg> and a stretched <canvas>, lopsided rows and error cards", () => {
  const scan = src("tests/ux/phone-layout-scan.mjs");
  assert.match(scan, /const W4_CHART_TEXT = 20, W4_ROW_RATIO = 0\.6;/);
  assert.match(scan, /if \(scale > 1\.05 && size > 20\) chartText\.push/);
  assert.match(scan, /for \(const c of Array\.from\(main\.querySelectorAll\("canvas"\)\)\)/);
  assert.match(scan, /row\.problems = cards\.length \+ \(m\.overflowX > 0 \? 1 : 0\) \+ m\.chartText\.length \+ lopsided\.length;/);
  // The pictures: the whole page with every section open, and the Workspace at every width.
  assert.match(scan, /const W4_OPEN_SHOT_MAX = 16000;/);
  assert.match(scan, /if \(W4_SHOTS\.has\(width\) \|\| view === "workspace"\) await p\.screenshot/);
});
