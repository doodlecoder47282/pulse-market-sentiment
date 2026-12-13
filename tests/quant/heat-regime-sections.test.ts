// Heatseeker (master list V8) and Regime (V10): the main thing first, everything else closed, nothing removed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("Heatseeker: the strike map comes first; the path chart and the lower panels are closed sections", () => {
  const d = src("client/src/pages/dashboard.tsx");
  const tab = d.slice(d.indexOf('<TabsContent value="heatseeker"'), d.indexOf('<TabsContent value="tradedesk"'));
  assert.ok(tab.indexOf("<Heatseeker />") < tab.indexOf('<QuickDetails id="heat-forward" startClosed '), "the strike map is above the path section");
  assert.ok(tab.indexOf("<OdteForward />") > tab.indexOf('<QuickDetails id="heat-forward"'), "the path chart is inside its section");
  // The Signals links that promise the map open the section they land on.
  assert.match(d, /onOpenMap=\{\(\) => \{ openQuickDetails\("heat-forward"\); setActiveTab\("heatseeker"\); \}\}/);
  const h = src("client/src/components/Heatseeker.tsx");
  const view = h.slice(h.indexOf("function HeatseekerView("), h.indexOf("// ─── Sub-components"));
  assert.deepEqual([...view.matchAll(/<QuickDetails id="([a-z-]+)" startClosed /g)].map((m) => m[1]), ["heat-levels", "heat-live", "heat-profiles"]);
  const first = view.indexOf("<QuickDetails ");
  assert.ok(view.indexOf("Heatmap grid") < first, "the strike grid is outside and above the sections");
  for (const panel of ["<PivotBandsLadder ", "<DepthSkewFlow ", "<LiveOdteTracker />", "Greek profile curves", "Sticky zone leaderboard"]) {
    assert.ok(view.indexOf(panel) > first, `${panel} is inside a section`);
  }
  assert.match(view, /pivotBands\.length > 0 && \(\s*<QuickDetails id="heat-levels"/, "no empty section when there are no bands");
});

test("Regime: the read and the four axes are the main view; the rest is closed, and the read leads the tab", () => {
  const r = src("client/src/components/RegimePanel.tsx");
  const body = r.slice(r.indexOf('data-testid="regime-panel"'), r.indexOf("// ---- subcomponents ----"));
  const first = body.indexOf("<QuickDetails ");
  assert.ok(body.indexOf('data-testid="card-masthead"') < body.indexOf("The four axes") && body.indexOf("The four axes") < first);
  assert.deepEqual([...body.matchAll(/<QuickDetails id="([a-z-]+)" startClosed /g)].map((m) => m[1]), ["regime-themes", "regime-web", "regime-seasonality-research"]);
  for (const panel of ['title="Fresh this week"', 'title="Durable trends"', "<CatchupStrip ", "<SectorWeb />", "<UnderperformerWatcher />", "<SeasonalityResearch />"]) {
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
  assert.match(h, /ref=\{gridBoxRef\} className="relative hscroll-contain hscroll-hint max-h-\[70vh\] overflow-y-auto"/);
  assert.match(h, /className="sticky top-0 z-30 grid grid-cols-\[92px_repeat\(4,1fr\)_96px\]/, "the header row stays in view");
  // Layers, bottom to top: the GEX figures (z-10), the rows' pinned Strike cells, the header row, its Strike corner.
  // Scrolled sideways on a phone, the GEX figures had been drawn over the Strike cells (both z-10).
  assert.match(h, /<div className="sticky left-0 z-40 bg-card pr-1">Strike<\/div>/);
  assert.match(h, /<div className="sticky left-0 z-20 flex items-center gap-1\.5 bg-card pr-1 font-mono text-sm tabular-nums">/);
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
