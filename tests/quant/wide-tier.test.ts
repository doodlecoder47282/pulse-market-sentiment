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
  assert.ok(wide.includes(`${G} { display: flex; flex-wrap: wrap;`), "rows that wrap, so a card alone on its row fills it");
  assert.ok(wide.includes(`${G} > *, ${G} > .bc-wide-flat > * { flex: 0 0 100%;`), "a card takes the row unless given a share");
  for (const k of [4, 5, 6, 7, 8]) assert.ok(wide.includes(`:is([data-w3="${k}"], [data-w3n="${k}"], [data-w3n="${k}"] + *) { flex: 1 1 calc(${k} / 12 * 100% - 1.5rem); }`), `share ${k}`);
  assert.match(wide, /@media \(min-width: 2560px\) \{\n  \.bc-wide-grid[^\n]*\[data-w4="3"\]/);
  assert.ok(!/:has\(|has-\[/.test(wide.replace(/\/\*[\s\S]*?\*\//g, "")));
  // Running text keeps a readable line on the wide tier.
  assert.match(wide, /\.batcave-shell main p:not\(\[class\*="flex"\][^)]*\),\n  \.batcave-shell main \.bc-measure \{ max-width: 66ch; \}/);
  const ws = src("client/src/components/WidgetStack.tsx");
  assert.match(ws, /wide\?: Readonly<Record<string, number \| readonly \[number, number\]>>;/);
  assert.match(ws, /className=\{wide \? `\$\{spacing\} bc-wide-grid` : spacing\}/);
  assert.match(ws, /data-w3n=\{inPair \? undefined : w3\} data-w4n=\{inPair \? undefined : w4\}/);
  assert.match(ws, /const flat = wide\?\.\[ids\[0\]\] != null && wide\?\.\[ids\[1\]\] != null \? " bc-wide-flat" : "";/);
});

test("each Customize tab names its wide shares, at least six of twelve for a card laid out by the window's width", () => {
  const shares = (file: string, name: string): Record<string, number> => {
    const m = src(file).match(new RegExp(`const ${name} = (\\{[^}]*\\}) as const;`));
    assert.ok(m, `${file} ${name}`);
    return JSON.parse(m![1].replace(/,\s*\}/, "}"));
  };
  const tabs: Array<[string, string, number]> = [
    ["client/src/components/Outlook.tsx", "WIDE", 4], // three short cards with no grid of their own
    ["client/src/components/ModelsPanel.tsx", "WIDE", 6],
    ["client/src/components/Heatseeker.tsx", "WIDE", 6],
    ["client/src/components/TradeDesk.tsx", "WIDE", 6],
    ["client/src/pages/dashboard.tsx", "REGIME_WIDE", 5],
    ["client/src/pages/dashboard.tsx", "SIGNALS_WIDE", 6],
  ];
  for (const [file, name, least] of tabs) {
    const s = shares(file, name);
    assert.ok(Object.keys(s).length >= 2, `${name} pairs at least two cards`);
    for (const [id, k] of Object.entries(s)) assert.ok(k >= least && k <= 8, `${file} ${id} ${k}`);
    assert.match(src(file), new RegExp(`wide=\\{${name}\\}`));
  }
  // The sections that hold cards lay them on the same rows.
  assert.match(src("client/src/components/Heatseeker.tsx"), /bodyShown=\{s\.open \|\| reach\} bodyClassName="bc-wide-grid"/);
  assert.match(src("client/src/components/TradeDesk.tsx"), /bodyClassName=\{group === "charts" \? "" : "bc-wide-grid"\}/);
});

test("the desktop tab row marks the ends it can scroll to, and fades there", () => {
  const d = src("client/src/pages/dashboard.tsx");
  assert.match(d, /<div ref=\{stripRef\} className="tabs-scroll-container mb-4 hidden overflow-x-auto lg:block">/);
  assert.match(d, /el\.setAttribute\("data-more", v\); else el\.removeAttribute\("data-more"\);/);
  const css = src("client/src/screens.css");
  for (const side of ["right", "left", "both"]) assert.ok(css.includes(`.tabs-scroll-container[data-more="${side}"] { -webkit-mask-image: linear-gradient(`), side);
});

test("under 1024 px the page ends clear of the pinned tab bar and the home-bar inset", () => {
  const css = src("client/src/screens.css");
  assert.match(css, /@media \(max-width: 1023px\) \{\n  \.batcave-shell main \{ padding-bottom: calc\(6rem \+ env\(safe-area-inset-bottom, 0px\)\); \}\n\}/);
  // The shell keeps the side insets (the notch in landscape), the header the top one, the bar the bottom and side ones.
  const d = src("client/src/pages/dashboard.tsx");
  assert.match(d, /style=\{\{ paddingLeft: "env\(safe-area-inset-left\)", paddingRight: "env\(safe-area-inset-right\)" \}\}/);
  assert.match(d, /style=\{\{ paddingTop: "env\(safe-area-inset-top\)" \}\}/);
  assert.match(d, /paddingBottom: "env\(safe-area-inset-bottom\)",\s*paddingLeft: "env\(safe-area-inset-left\)",\s*paddingRight: "env\(safe-area-inset-right\)",/);
});
