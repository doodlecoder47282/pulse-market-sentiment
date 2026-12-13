// The "Batcave pro heat" block (client/src/index.css) and the card that uses it: what must stay true.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PRICED_MOVE_LIMIT } from "../../shared/levelGlossary";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const css = read("client/src/index.css");
const block = (from: string) => { const a = css.indexOf(from); assert.ok(a >= 0, from); return css.slice(a, css.indexOf("\n}", a)); };
const tokens = (b: string) => new Map([...b.matchAll(/^\s+(--[a-z0-9-]+): ([^;]+);/gm)].map((m) => [m[1], m[2]] as [string, string]));

test("light theme: inside the near-black card every theme colour is the dark theme's own value", () => {
  const dark = tokens(block("\n.dark {"));
  const card = tokens(block("html:not(.dark) .bc-surface {"));
  // The colours the card and its children read (text-foreground, text-muted-foreground, bg-background/40, border-border, text-primary ...).
  for (const t of ["--background", "--foreground", "--border", "--card", "--card-foreground", "--card-border", "--muted", "--muted-foreground", "--primary", "--primary-foreground", "--secondary", "--secondary-foreground", "--accent", "--accent-foreground", "--popover", "--popover-foreground", "--destructive", "--destructive-foreground", "--input", "--ring"]) {
    assert.ok(card.has(t), `${t} is set on the card`);
  }
  for (const [k, v] of card) assert.equal(v, dark.get(k), `${k} matches .dark`);
  assert.match(block("html:not(.dark) .bc-surface {"), /color: hsl\(var\(--card-foreground\)\);/);
  assert.match(css, /\.bc-surface \{ background-color: #070708;/);
});

test("the headline keeps a real colour (the UX audit reads it), and reduced motion stops the pools", () => {
  assert.match(css, /\.bc-fire \{ color: #FFB02E; \}/);
  assert.doesNotMatch(css.slice(css.indexOf("Batcave pro heat")), /[;{]\s*color: transparent;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.bc-heat-pool \{ animation: none; will-change: auto; \}/);
  assert.match(css, /\.bc-row-price \{[^}]*text-transform: none;/, "a missing level reads n/a as written");
});

test("the card: SNIPR rows and the gauge are drawn only for levels that passed; numbers come from one formatter", () => {
  const tc = read("client/src/components/TodayCard.tsx");
  assert.match(tc, /\{sn\.shown\.length > 0 && \(\s*<div className="bc-snipr-body">\s*\{gauge && \(/, "no rows and no gauge without a level that passed");
  assert.match(tc, /current: state === "ok",/);
  assert.match(tc, /move: m\.range\.straddle,/);
  assert.match(tc, /sniprGauge\(spot, belowIsPin \? null : below, aboveIsPin \? null : above\)/, "a pin is not an end of the gauge");
  assert.match(tc, /const num = \(n: number \| null \| undefined\) => levelText\(n, spot\);/);
  for (const id of ["today-wall-above", "today-flip", "today-magnet-below"]) assert.match(tc, new RegExp(`data-testid="${id}">\\{num\\(`), id);
  assert.match(tc, /data-testid="snipr-move-note">\{sn\.detail\}/);
  for (const id of ["signal-headline", "signal-bar", "snipr-card", "snipr-line", "snipr-out-of-range"]) assert.ok(tc.includes(`data-testid="${id}"`), id);
  assert.ok(tc.includes("`snipr-row-${dashed(l.kind)}`"));
});

test("the phone tab strip keeps every tab, its roles and its test ids", () => {
  const d = read("client/src/pages/dashboard.tsx");
  const bar = d.slice(d.indexOf("function MobileTabBar("));
  assert.match(bar, /role="tablist"/);
  assert.match(bar, /role="tab"\s+aria-selected=\{active\}/);
  assert.match(bar, /data-testid=\{`bottomnav-\$\{t\.key\}`\}/);
  assert.match(bar, /scrollbar-none flex snap-x snap-proximity overflow-x-auto/);
  assert.equal([...d.slice(d.indexOf("const MOBILE_TABS"), d.indexOf("const MOBILE_TAB_KEYS")).matchAll(/\{ key: "/g)].length, 13, "twelve tabs and the Workspace (docs/HMDI_FRAMEWORK.md)");
  assert.match(css, /\.bc-tab \{[^}]*min-height: 46px;/);
});

test("the priced move's limit is in view under the SNIPR line, and the not-current line carries the last good time", () => {
  const tc = read("client/src/components/TodayCard.tsx");
  // Straight alpha (owner, 2026-12-08): the limit stays in view as a chip with its odds and their kind ("2 in 5
  // outside · priced, not counted", from the same sentence); the sentence itself is the chip's title and is in the
  // card's Details, with the full SNIPR line (which carries the last good time).
  assert.match(tc, /\{sn\.limit && <p className="bc-snipr-limit" data-testid="snipr-limit" title=\{sn\.limit\}>\{limitChip\}<\/p>\}/);
  assert.match(tc, /const limitChip = sn\.limit \? `\$\{\/\(\\d\+ in \\d\+\)\/\.exec\(sn\.limit\)\?\.\[1\] \?\? "some"\} outside · priced, not counted` : null;/);
  // The odds the chip reads are in the glossary's sentence (CI run 48025281636 drew "some outside": "about a 2 in 5").
  assert.equal(/(\d+ in \d+)/.exec(PRICED_MOVE_LIMIT)?.[1], "2 in 5");
  assert.match(tc, /priced && sn\.limit,/, "the sentence is in the Details");
  assert.match(tc, /priced && `SNIPR: \$\{sn\.line\}`,/, "the full line, with the last good time, is in the Details");
  assert.match(tc, /asOfMs: \(m as any\)\.dataFacts\?\.fetchedAtMs \?\? m\.chainAsOfMs \?\? null,/);
  assert.match(css, /\.bc-snipr-limit \{[^}]*font-size: 12px;/);
});

test("iPhone web view: safe-area insets on the page header and the pill bar's nav; every backdrop-filter has its -webkit- twin", () => {
  const d = read("client/src/pages/dashboard.tsx");
  assert.match(read("client/index.html"), /viewport-fit=cover/);
  assert.match(d, /<header[^>]*\n\s+className="sticky top-0[^"]*"\n\s+style=\{\{ paddingTop: "env\(safe-area-inset-top\)" \}\}/);
  const nav = d.slice(d.indexOf('data-testid="mobile-bottom-nav"') - 500, d.indexOf('data-testid="mobile-bottom-nav"'));
  for (const side of ["bottom", "left", "right"]) assert.ok(nav.includes(`env(safe-area-inset-${side})`), side);
  assert.match(d, /pb-\[calc\(6rem\+env\(safe-area-inset-bottom\)\)\]/, "the page clears the bar and the home indicator");
  const lines = css.split("\n");
  lines.forEach((l, n) => {
    if (/^\s*backdrop-filter:/.test(l)) assert.match(lines[n - 1], /^\s*-webkit-backdrop-filter:/, `index.css line ${n + 1}`);
  });
});
