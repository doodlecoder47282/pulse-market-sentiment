// Heatseeker (master list V8) and Regime (V10): the main thing first, everything else closed, nothing removed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("Heatseeker: the strike map comes first; the path chart and the lower panels are closed sections", () => {
  const d = src("client/src/pages/dashboard.tsx");
  // The tab is a Customize stack (HMDI-3 part 4): its cards in the order the tab always drew them, the strike map's
  // two cards first and the path to the close last.
  const order = JSON.parse(src("client/src/lib/heatStack.ts").match(/export const HEAT_CARDS = (\[[^\]]+\]) as const;/)![1]);
  assert.deepEqual(order, ["heat-header", "heat-grid", "heat-odds", "heat-bands", "depth-skew-flow", "odte-tracker", "heat-profile", "heat-sticky", "odte-forward"], "the strike map is above the path section");
  const live = src("client/src/components/heatseeker/HeatLiveCards.tsx");
  const path = live.slice(live.indexOf("function ForwardSection("), live.indexOf("export function HeatForwardCard("));
  assert.match(path, /useQuickOpen\("heat-forward", true\)/, "the path section starts closed");
  assert.match(path, /<QuickDetailsFrame id="heat-forward" label="path to the close" open=\{open\} toggle=\{toggle\} className="!mt-6">\s*\{open && \(/, "the path chart is inside its section, mounted only while open");
  assert.ok(path.indexOf("<OdteForward />") > path.indexOf('<QuickDetailsFrame id="heat-forward"'), "the path chart is inside its section");
  // The Signals links that promise the map open the section they land on.
  // The link opens the section, asks the tab's stack to show the card (review of #377) and opens the tab.
  assert.match(d, /const openHeatPath = \(\) => \{\s*requestReveal\("heatseeker", "odte-forward", [^\n]*\);\s*setActiveTab\("heatseeker"\);\s*\};/);
  // The tab's stack opens the path's section once it shows the card (never for a hidden card).
  assert.match(src("client/src/components/Heatseeker.tsx"), /\(id\) => \{ if \(id === "odte-forward"\) openQuickDetails\("heat-forward"\); \}/);
  assert.match(d, /onOpenMap=\{openHeatPath\}/);
  const h = src("client/src/components/Heatseeker.tsx");
  const view = h.slice(h.indexOf("// ─── The cards (data guaranteed inside each body)"), h.indexOf("// ─── Sub-components"));
  // Three closed sections under the strike map, as before: the level bands' own, and the two that hold two cards each.
  assert.deepEqual([...view.matchAll(/<QuickDetails id="([a-z-]+)" startClosed /g)].map((m) => m[1]), ["heat-levels"]);
  const stack = src("client/src/lib/heatStack.ts");
  assert.match(stack, /live: \{ id: "heat-live", cards: \["depth-skew-flow", "odte-tracker"\] \},/);
  assert.match(stack, /profiles: \{ id: "heat-profiles", cards: \["heat-profile", "heat-sticky"\] \},/);
  assert.match(src("client/src/components/heatseeker/heatData.tsx"), /const liveSection = useQuickOpen\("heat-live", true\);\s*const profileSection = useQuickOpen\("heat-profiles", true\);/, "both start closed");
  const first = view.indexOf("<QuickDetails ");
  assert.ok(view.indexOf("Heatmap grid") < first, "the strike grid is outside and above the sections");
  assert.ok(view.indexOf("<PivotBandsLadder ", first) > first, "the level bands are inside their section");
  // A closed section mounts none of its panels: each card draws nothing until its section is open.
  assert.match(view, /\/\/ ── Greek profile curves ─+\s*if \(h\.whole && !h\.sections\.profiles\.open\) return null;/);
  assert.match(view, /\/\/ ── Sticky zone leaderboard ─+\s*if \(h\.whole && !h\.sections\.profiles\.open\) return null;/);
  assert.match(live, /if \(!h\.map \|\| !h\.sections\.live\.open\) return null;[\s\S]*<DepthSkewFlow symbol=/);
  assert.match(live, /if \(h\?\.whole && \(!h\.shows\("odte-tracker"\) \|\| !h\.sections\.live\.open\)\) return null;\s*return <Tracker \/>;/);
  assert.match(live, /const Tracker = memo\(LiveOdteTracker\);/);
  assert.match(view, /pivotBands\.length > 0 && \(\s*<QuickDetails id="heat-levels"/, "no empty section when there are no bands");
});

test("Regime: the read and the four axes are the main view; the rest is closed, and the read leads the tab", () => {
  const r = src("client/src/components/RegimePanel.tsx");
  const body = r.slice(r.indexOf('data-testid="regime-panel"'), r.indexOf("// ---- subcomponents ----"));
  const first = body.indexOf("<QuickDetails ");
  assert.ok(body.indexOf('data-testid="card-masthead"') < body.indexOf("The four axes") && body.indexOf("The four axes") < first);
  assert.deepEqual([...body.matchAll(/<QuickDetails id="([a-z-]+)" startClosed /g)].map((m) => m[1]), ["regime-themes", "regime-web", "regime-seasonality-research"]);
  for (const panel of ['title="Fresh this week"', 'title="Lasting trends"', "<CatchupStrip ", "<SectorWeb />", "<UnderperformerWatcher />", "<SeasonalityResearch />"]) {
    assert.ok(body.indexOf(panel) > first, `${panel} is inside a section`);
  }
  // The tab's "Copy for AI" sits at the left of the stack's toolbar (straight alpha): the default order is unchanged.
  // Customize turns the tab swipe off while it is open (HMDI-3).
  assert.match(src("client/src/pages/dashboard.tsx"), /<WidgetStack tab="regime" defaults=\{\["regime-panel", "canary", "thermal-heatmap", "order-flow"\]\} lead=\{<AiContextButton testId="ai-context-copy-regime" \/>\} onEditingChange=\{setWsArranging\} \/>/);
});

test("CI opens the path section before it checks the chart at phone width", () => {
  const y = src(".github/workflows/quant-fixes.yml");
  const i = y.indexOf('quick-details-toggle-heat-forward"]\').click()');
  assert.ok(i > 0 && i < y.indexOf("0DTE Wiener map at 402px"));
});

test("the two strike grids scroll inside a box that opens on the current price", () => {
  const h = src("client/src/components/Heatseeker.tsx");
  assert.match(h, /ref=\{gridBoxRef\} className=\{`relative min-w-0 flex-1 \$\{wholeMap \? "" : "bc-heat-box hscroll-contain max-h-\[70vh\] overflow-y-auto"\}`\}/);
  assert.match(h, /className=\{`bc-heat-row sticky top-0 z-30 grid \$\{HEAT_COLS_BY_NAMES\[nameRoom\]\}/, "the header row stays in view");
  // The Strike column: 150 px only when a level's name sits on a row; the grid fits its card from 768 px (review of #380).
  assert.match(h, /const HEAT_COLS = "grid-cols-\[92px_repeat\(4,1fr\)_96px\] lg:grid-cols-\[150px_repeat\(4,1fr\)_112px\]"/);
  assert.match(h, /const HEAT_COLS_WIDE = "grid-cols-\[150px_repeat\(4,1fr\)_96px\] lg:grid-cols-\[150px_repeat\(4,1fr\)_112px\]"/);
  // Under 640 px of the card's own width: the strike and four figures, nothing scrolling sideways (screens.css; H7, R-W12).
  assert.doesNotMatch(h, /min-w-\[700px\]/);
  const css = src("client/src/screens.css");
  assert.match(css, /@container \(max-width: 639px\) \{[\s\S]*?\.bc-heat-row, [^{]*\{ grid-template-columns: 52px repeat\(4, minmax\(0, 1fr\)\); \}/);
  assert.match(css, /\[data-cols="greeks"\] \.bc-heat-size, [^{]*\[data-cols="size"\] \.bc-heat-greek \{ display: none; \}/);
  // From 640 to 919 px a figure and its change stand side by side, never over each other, and under 800 px two names on one
  // strike stand one over the other (768 px, CI, December 28, 2026: seven overlaps).
  assert.match(css, /@container \(min-width: 640px\) and \(max-width: 919px\) \{\s*\.bc-heat-delta \{ position: static; margin-left: 4px; transform: none; translate: none; \}/);
  assert.match(css, /@container \(min-width: 640px\) and \(max-width: 799px\) \{[\s\S]*?\.bc-heat-names \{ flex-direction: column;/);
  assert.match(h, /className="bc-heat-names inline-flex /);
  // The map in small beside the box: every strike at once, never through React on a scroll.
  assert.match(h, /\{!wholeMap && <HeatOverview rows=\{rows\} max=\{maxAbsGex\} price=\{spot\} box=\{gridBoxRef\} \/>\}/);
  const small = src("client/src/components/heatseeker/HeatOverview.tsx");
  assert.match(small, /addEventListener\("scroll", ask, \{ passive: true \}\)/);
  assert.match(small, /const ask = \(\) => \{ if \(!raf\) raf = requestAnimationFrame\(place\); \};/, "one frame at most for any number of scroll events");
  // The level chip on a strike row: a 44 px tap target under 1024 px (no tap exemption), and a tap on it never opens the row.
  const chip = h.slice(h.indexOf("function LevelChip("), h.indexOf("const HEAT_COLS ="));
  assert.doesNotMatch(chip, /data-tap-exempt/);
  assert.match(chip, /max-lg:-my-\[14px\] max-lg:py-\[14px\]/);
  // The painted label is the 16 px inside the tap area, never the area itself: painted, it cut the strike's figures (CI, #411).
  const button = chip.slice(chip.indexOf("<button"), chip.indexOf("</button>"));
  assert.doesNotMatch(button.slice(0, button.indexOf("<span")), /LEVEL_CHIP_TONE/);
  assert.match(button, /<span className=\{`block rounded-sm px-1 [^`]*\$\{LEVEL_CHIP_TONE\[side\]\}`\}>/);
  // Two levels on one strike are both named on the row.
  assert.match(h, /names\.map\(\(l\) => \(l\.technical != null \? <LevelChip [^\n]* : <MapLevelChip /);
  assert.match(chip, /onClick=\{\(e\) => \{ e\.stopPropagation\(\);/);
  // Sticky zones: the at-price mark carries no words on the card face (five zones fill its 40 words; "at the price"
  // took it to 43 whenever a zone sat at the price). The words are in its label, its title and the zone's Details line.
  const mark = h.slice(h.indexOf('data-testid="sticky-at-price"') - 200, h.indexOf('data-testid="sticky-at-price"') + 300);
  assert.match(mark, /role="img" aria-label="at the price"/);
  assert.match(mark, /<span className="h-1\.5 w-1\.5 rounded-full bg-foreground\/75" aria-hidden="true" \/>\s*<\/span>/, "no text in the mark");
  assert.match(h, /\$\{Math\.abs\(z\.distancePct\) <= STICKY_AT_PRICE_PCT \? " \(at the price\)" : ""\}/, "the words in Details");
  // Layers, bottom to top: the GEX figures (z-10), the rows' pinned Strike cells, the header row, its Strike corner.
  // Scrolled sideways on a phone, the GEX figures had been drawn over the Strike cells (both z-10).
  assert.match(h, /<div className="sticky left-0 z-40 bg-card pr-1">Strike<\/div>/);
  assert.match(h, /<div className="bc-heat-strike sticky left-0 z-20 flex items-center gap-1\.5 bg-card pr-1 font-mono text-sm leading-\[24px\] tabular-nums">/);
  assert.match(h, /<span className=\{`relative z-10 \$\{labelColor\}`\}>/);
  assert.match(h, /box\.querySelector<HTMLElement>\('\[data-spot-row="1"\]'\)/);
  assert.match(h, /centredFor\.current === key\) return;/, "centred once, never against the reader's own scrolling");
  const t = src("client/src/components/ThermalHeatmap.tsx");
  assert.match(t, /ref=\{boxRef\} className="hscroll-contain max-h-\[70vh\] overflow-y-auto/);
  const box = t.slice(t.indexOf('data-testid="thermal-heatmap-box"'), t.indexOf('data-testid="thermal-heatmap-tooltip"'));
  assert.match(box, /<\/canvas>|\/>\s*<\/div>/, "the scroll box closes before the readout, so the readout does not scroll away");
  assert.match(t, /const y = marginTop \+ \(grid\.nStrikes - 1 - spotIdx\) \* rowH \+ rowH \/ 2;/);
  assert.match(t, /if \(centredFor\.current === key\) return;/);
});
