// Quick view: every tab answers first; supporting panels sit behind one tap on
// phones; the CI audit times the answer. Source guards (the quant suite does not
// render React); the rendered behaviour is checked by tests/ux/ux-audit.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("QuickDetails starts closed under 1024 px, remembers the reader's choice, and does not mount closed content", () => {
  const q = src("client/src/components/QuickDetails.tsx");
  assert.match(q, /window\.innerWidth >= 1024/);
  assert.match(q, /\{open && children\}/, "closed sections do not mount, so their requests do not run");
  assert.match(q, /try \{ window\.localStorage\.setItem/);
  assert.match(q, /min-h-\[44px\]/, "the toggle is a full tap target");
});

test("the answer stays outside the collapsed detail on Signals, Models and Crypto", () => {
  const d = src("client/src/pages/dashboard.tsx");
  const sig = d.slice(d.indexOf('<TabsContent value="signals"'), d.indexOf("</TabsContent>", d.indexOf('<TabsContent value="signals"')));
  const cut = sig.indexOf('<QuickDetails id="signals-detail"');
  assert.ok(cut > 0);
  // V6: the flow widgets and the detail both start closed at every width; the Today card is the main view.
  assert.match(sig, /<QuickDetails id="signals-flow" startClosed label="option flow: /);
  assert.match(sig, /<QuickDetails id="signals-detail" startClosed /);
  assert.ok(sig.indexOf('<QuickDetails id="signals-flow"') < sig.indexOf('<WidgetStack tab="signals"') && sig.indexOf('<WidgetStack tab="signals"') < cut);
  for (const keep of ['<TabHeadline tab="signals"', "<WidgetStack tab=\"signals\""]) {
    const at = sig.indexOf(keep);
    assert.ok(at > 0 && at < cut, `${keep} stays above the fold`);
  }
  // The Today card is the first thing on the opening tab: above the stock search and everything in the tab body.
  const today = d.indexOf("<TodayCard");
  assert.ok(today > 0 && today < d.indexOf('<TabsContent value="signals"'), "Today comes first");
  // Owner review, December 20, 2026 (R-S4): the ticker box moved to the Chart tab, which it opens.
  assert.doesNotMatch(sig, /TickerScanCard/, "no ticker box on Signals");
  assert.match(d, /<div hidden=\{activeTab !== "signals"\} className="mb-4" data-testid="today-block">/);
  const models = d.slice(d.indexOf('<TabsContent value="models"'), d.indexOf("</TabsContent>", d.indexOf('<TabsContent value="models"')));
  // Owner review, Sunday, December 20, 2026: one chart per view (R-M2, the daily playbook stays on the Trade Desk) and
  // the empty ML lab off the default layout (R-M4): neither is drawn under the Models tab's stack.
  assert.ok(models.includes("<ModelsPanel") && !models.includes("<DailyPlaybookChart") && !models.includes("<MLProjectionPanel") && !models.includes('id="models-detail"'));
  // HMDI-3 part 3: the record and the longer range are cards of the tab's stack (models/ModelsCards.tsx), after the
  // model view card (ModelsPanel.tsx) in the tab's order.
  const mp = src("client/src/components/ModelsPanel.tsx");
  const mc = src("client/src/components/models/ModelsCards.tsx");
  const order = JSON.parse(src("client/src/components/models/modelsData.tsx").match(/export const MODELS_CARDS = (\[[^\]]+\]) as const;/)![1]);
  assert.deepEqual([...mc.matchAll(/<QuickDetails id="(models-[a-z]+)" startClosed /g)].map((m) => m[1]), ["models-record", "models-longer"]);
  assert.ok(mp.includes('<ErrorBoundary label="BATCAVE Model View">') && order.indexOf("models-view") < order.indexOf("models-record") && order.indexOf("models-record") < order.indexOf("models-longer"), "the model view stays outside and above");
  for (const panel of ["<BacktestPanel ", "<MLAccuracyCard ", "<MultiDayCone ", "<PivotProjection ", "<ChainAudit />", "<MLProjectionPanel />"]) assert.ok(mc.includes(panel), `${panel} is still rendered`);
  // The cone and the ML lab are cards of their own, off the default order (R-M4, R-M6), still under Customize, Add.
  assert.ok(!order.includes("models-cone") && !order.includes("models-ml-lab") && /"models-cone": panel\(/.test(src("client/src/workspace/registry.tsx")) && /"models-ml-lab": panel\(/.test(src("client/src/workspace/registry.tsx")));
  const c = src("client/src/components/CryptoPanel.tsx");
  assert.ok(c.indexOf("<DeskBrief") < c.indexOf('<QuickDetails id="crypto-context"'));
  assert.ok(c.indexOf("<AutopsyCard") < c.indexOf('<QuickDetails id="crypto-context"'));
});

test("answer lines carry the marker the audit times", () => {
  assert.match(src("client/src/components/TabHeadline.tsx"), /data-answer-tab=\{tab\} data-ready="1"/);
  assert.match(src("client/src/components/CryptoPanel.tsx"), /data-answer-tab="crypto" data-ready=\{feed \|\| feedError \? "1" : "0"\}/);
  const audit = src("tests/ux/ux-audit.mjs");
  assert.match(audit, /entry\.answerMs = /);
  const budget = JSON.parse(src("tests/ux/budget.json"));
  assert.equal(typeof budget.perTab.answerMs, "number");
  assert.deepEqual(budget.answerExempt, ["edgelab"], "exemptions are named, so a second missing answer cannot hide behind a count");
  assert.match(audit, /entry\.switchMs = Date\.now\(\) - c0;\n    entry\.answerMs = await answerP;/, "switchMs is taken from the network settling, not after the answer wait");
  assert.match(audit, /quick-details-toggle-/, "collapsed sections are opened and measured too");
});

test("headline answer lines: dealer levels from what was read; missing inputs are named", async () => {
  const { levelsLine } = await import("../../shared/headlineLines");
  const m = { spot: 6834.4, dataState: "ok", chainStale: false, band: { atSpot: "long" }, landmarks: { wallAbove: 6850, magnetBelow: 6810, flip: 6800 } };
  assert.equal(levelsLine(m), "SPX 6,834 · ceiling 6,850 · turning point 6,800 · floor 6,810 · calmer side (smaller swings in the model)");
  assert.equal(levelsLine({ ...m, band: { atSpot: "indeterminate" }, landmarks: { wallAbove: null, magnetBelow: null, flip: null } }), "SPX 6,834 · no ceiling within 2% · no turning point in range · no floor within 2% · side not read");
  assert.equal(levelsLine({ ...m, landmarks: { wallAbove: null, magnetBelow: 6810, flip: 6800, pin: 6850 } }), "SPX 6,834 · ceiling 6,850 · turning point 6,800 · floor 6,810 · calmer side (smaller swings in the model)", "the pin fills a missing level, named as on the Today card");
  assert.equal(levelsLine({ ...m, landmarks: { wallAbove: 6850, magnetBelow: null, flip: null, pin: 6820 } }), "SPX 6,834 · ceiling 6,850 · no turning point in range · floor 6,820 · calmer side (smaller swings in the model)");
  assert.equal(levelsLine({ ...m, dataState: "no_gex", reason: "not priced (closed market or no implied vols)" }), "SPX 6,834 · dealer levels not formed (not priced (closed market or no implied vols))");
  assert.match(String(levelsLine({ ...m, chainStale: true })), /chain stale$/);
  assert.match(String(levelsLine({ ...m, dataState: "stale_session" })), /session closed, last map of the day$/, "a closed session is not a stale chain");
  for (const bad of [null, undefined, { ...m, spot: 0 }, { ...m, spot: NaN }]) assert.equal(levelsLine(bad as any), null);
  // The market tabs lead with the answer, not a description of the tab.
  const h = src("server/headline.ts");
  assert.doesNotMatch(h, /topLine: "0DTE SPX live Greek scanner/);
  assert.doesNotMatch(h, /topLine: "Whale flow —/);
  assert.match(h, /topLine: levels \?\? levelsMissing/);
  assert.match(h, /mapWhy/, "the missing-levels line carries the map's own reason");
  assert.doesNotMatch(h, /topLine: headlineRegime \|\| \(known \? `\$\{cap\(regimeWord\(currentRegime\)\)\} regime; the 20-minute/, "Trade Desk does not lead with forecast wording");
  assert.match(h, /the predictor did not answer/);
});

test("tracked signals expire and are re-marked by the server, not by an open panel", async () => {
  const t = await import("../../server/signalTracker.ts");
  t._clearAll();
  const past = t.track({ source: "manual", symbol: "SPY", type: "CALL", strike: 700, expiration: "2026-11-27", entry: { mark: 1 } } as any);
  const future = t.track({ source: "manual", symbol: "SPY", type: "CALL", strike: 700, expiration: "2099-01-15", entry: { mark: 1 } } as any);
  const noDate = t.track({ source: "manual", symbol: "QQQ" } as any);
  const now = Date.parse("2026-11-30T20:00:00Z");
  assert.equal(t.expirePast(now), 1);
  assert.equal(t.getById(past.id)?.status, "EXPIRED");
  assert.equal(t.getById(past.id)?.statusAt, now);
  assert.equal(t.getById(future.id)?.status, "OPEN");
  assert.equal(t.getById(noDate.id)?.status, "OPEN");
  assert.equal(t.expirePast(now), 0, "already expired signals are not touched again");
  t._clearAll();
  const s = readFileSync(new URL("../../server/signalTracker.ts", import.meta.url), "utf8");
  assert.match(s, /expirePast\(\); \} catch/);
  assert.match(s, /if \(!isSessionOpen\(\) \|\| marking \|\| now - lastMarkMs < TRACKED_MARK_EVERY_MS\) return;/, "marks: in session only, every five minutes, never two runs at once");
  assert.equal(t.TRACKED_MARK_EVERY_MS, 300_000);
  const r = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(r, /if \(typeof s\.live\?\.pctChange !== "number" \|\| !Number\.isFinite\(s\.live\.pctChange\)\) \{ noMark\+\+; continue; \}/, "a signal with no mark is not a loss");
  assert.match(r, /excludedNoQuote: noMark,/);
  assert.match(readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8"), /startTrackedSignalRefresh\(isRegularSessionOpen\)/);
});

test("small controls are at least 24 px on wide touch screens (the UX budget counts anything smaller)", () => {
  const r = (f: string) => readFileSync(new URL(`../../client/src/components/${f}`, import.meta.url), "utf8");
  assert.match(r("PlainRead.tsx"), /min-h-\[44px\] w-full items-center justify-between gap-3 text-left lg:min-h-\[28px\]/);
  assert.match(r("FlowAlertsPanel.tsx"), /min-h-\[24px\] min-w-\[24px\][^"]*"\s*aria-label="Dismiss alert"/);
  assert.match(r("signals/TrackButton.tsx"), /className=\{`min-h-\[24px\] rounded border/);
});

test("wide screens: no button, tab or select can be styled under 24 px", () => {
  const css = readFileSync(new URL("../../client/src/index.css", import.meta.url), "utf8");
  assert.match(css, /@media \(min-width: 1024px\) \{\s*button:not\(\[role="checkbox"\]\):not\(\[role="radio"\]\):not\(\[role="switch"\]\),\s*\[role="button"\],\s*\[role="tab"\],\s*select \{\s*min-height: 24px !important;\s*min-width: 24px !important;/);
});

test("Crypto: the desk read and the lists are the main view; the brief's sections, the market context and the structure notes start closed", () => {
  const c = readFileSync(new URL("../../client/src/components/CryptoPanel.tsx", import.meta.url), "utf8");
  assert.match(c, /<QuickDetails id="crypto-context" startClosed /);
  assert.match(c, /<QuickDetails id="crypto-structure" startClosed [^>]*>\s*<MemeStructureSection \/>\s*<\/QuickDetails>/);
  const b = readFileSync(new URL("../../client/src/components/CryptoAlphaBrief.tsx", import.meta.url), "utf8");
  assert.match(b, /const \[open, setOpen\] = useState\(false\);/);
  assert.ok(b.indexOf('data-testid="crypto-alpha-brief-headline"') < b.indexOf("{open && ("), "the headline shows while the sections are closed");
});

test("the tab lines carry no second name for the market: the strip's label leads them, and hedging is named as its own measure", () => {
  const h = readFileSync(new URL("../../server/headline.ts", import.meta.url), "utf8");
  // X3 and R1: "strong trend" or "heavy chop" beside the strip's market state read as a contradiction.
  assert.doesNotMatch(h, /regimeWord|trend-or-chop model:|Trend-or-chop model:|"(strong|weak) trend"|"(heavy|light) chop"/);
  assert.match(h, /a separate measure from the market state/);
  const t = readFileSync(new URL("../../client/src/components/TabHeadline.tsx", import.meta.url), "utf8");
  assert.match(t, /const MARKET_TABS: readonly Tab\[\] = \["signals", "chart", "models", "heatseeker", "tradedesk", "regime"\];/);
  assert.match(t, /<MarketStateText face=\{face\} place=\{tab\}/);
});
