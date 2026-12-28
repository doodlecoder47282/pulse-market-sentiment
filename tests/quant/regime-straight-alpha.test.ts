// Regime under the straight-alpha rule (owner, 2026-12-08: "users want a clean effortless screen with straight
// alpha"). The compact forms the cards show (shared/regimeCompact.ts), the honest states they keep apart, and the
// wiring: one Details per card with the moved text word for word, Copy for AI on the tab, the hand-set conviction
// score off the card face, and the phone scan's Regime word budget (Part C5) in its own shard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CANARY_READ_WORDS, THERMAL_BASIS_CHIP, THERMAL_BASIS_LINE, canarySessionChip, thermalSymbolChip, convictionLine, evidenceShort, fullDatesIn, ofiLineChip,
  readingStatsLine, regimeStateChip, regimeWarningChips, thermalOiChip, thermalPartialChip,
} from "../../shared/regimeCompact";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const BANNED = /\b(buy|sell|take|will)\b/i;

test("an axis reading, short: the pair's move over the window in words; the statistics stay in the Details", () => {
  const ev = "SPY -1.3% vs TLT +3.2% over 4W (ratio RoC -4.3%, HAC z -0.85, bootstrap p 0.467 (BH q 0.913 of 21); 25 non-overlapping windows in 503d)";
  assert.equal(evidenceShort(ev), "SPY -1.3% vs TLT +3.2% over 4 weeks");
  assert.equal(evidenceShort("XLY+XLF+XLI +1.2% vs XLP+XLU+XLV -1.4% over 13W (ratio RoC +2.7%)"), "XLY+XLF+XLI +1.2% vs XLP+XLU+XLV -1.4% over 13 weeks");
  assert.equal(evidenceShort(""), "");
  assert.ok(wordCount(evidenceShort(ev)) <= 6);
  // The n behind each z: the non-overlapping windows, written out in the Details line.
  const s = readingStatsLine("SPY / TLT", { pZ: 0.467, qZ: 0.913, zCrit95: 1.96, independentWindows: 25, sampleDays: 503, fdrFamily: 21 })!;
  assert.match(s, /^SPY \/ TLT: bootstrap p 0\.467, BH q 0\.913 of 21 readings; \|z\| 5% line 1\.96 under a wild-bootstrap null, n = 25 non-overlapping windows in 503 days\.$/);
  assert.equal(readingStatsLine("x", null), null);
});

test("the rotation read's warnings as chips: not read, stale and refresh failed are three chips, never one", () => {
  const chips = regimeWarningChips([
    "Symbols with no data: IWO, IWN",
    "Not refreshed this read (older stored bars used, expected 2026-12-11): SPY 2026-12-10, TLT 2026-12-10 [price history failed, retried], HYG 2026-12-09",
    "Universe refresh error: timeout",
    "something else",
  ]);
  assert.deepEqual(chips, ["not read: 2 symbols", "stale: 3 symbols", "refresh failed", "1 warning"]);
  assert.deepEqual(regimeWarningChips(["Symbols with no data: IWO"]), ["not read: 1 symbol"]);
  assert.deepEqual(regimeWarningChips([]), []);
  assert.deepEqual(regimeWarningChips(null), []);
  // The read's own state: an axis with no readings is "partial", never folded into "balanced".
  const ax = (n: number) => ({ readings: Array.from({ length: n }) });
  assert.equal(regimeStateChip("ok", [ax(2), ax(2), ax(2), ax(1)]), null);
  assert.equal(regimeStateChip("partial", [ax(2), ax(2), ax(2), ax(0)]), "partial: 3 of 4 axes");
  assert.equal(regimeStateChip(undefined, [ax(2), ax(0), ax(2), ax(0)]), "partial: 2 of 4 axes", "an older server without dataState: from the axes");
  assert.equal(regimeStateChip("unavailable", [ax(0), ax(0), ax(0), ax(0)]), "not read");
  assert.equal(fullDatesIn("expected 2026-12-11: SPY 2026-12-10"), "expected Dec 11, 2026: SPY Dec 10, 2026");
});

test("Conviction 5/100 leaves the card face: in the Details with what it is (a hand-set rank, not a probability)", () => {
  assert.equal(convictionLine(5), "Conviction 5/100: a heuristic rank from the q-values (60 points for the z test, 40 for persistence), averaged over the axis's readings, not a probability.");
  const p = read("client/src/components/RegimePanel.tsx");
  const axis = p.slice(p.indexOf("function AxisCard("), p.indexOf("function LeadersLaggardsTable("));
  assert.doesNotMatch(axis, /\{axis\.conviction\}\/100/, "no bare score on the card");
  assert.doesNotMatch(axis, /Conviction\s*<\/span>/, "no conviction bar on the card");
  assert.match(axis, /notRead \? null : convictionLine\(axis\.conviction\)/, "the score moves into the card's Details lines");
  // The server says how conviction is built (the line above is its own words, shortened).
  assert.match(read("server/regime.ts"), /Conviction \(a\s*\n?\s*\* heuristic rank, not a probability\) = 60 \(1 - qZ\) \+ 40 \(1 - qPersist\)/);
});

test("thermal, canary and signed-volume chips: each state its own words", () => {
  assert.equal(thermalOiChip({ source: "held", sessionDate: "2026-12-11" }), "OI held from Dec 11, 2026");
  assert.equal(thermalOiChip({ source: "held", sessionDate: null }), "OI held");
  assert.equal(thermalOiChip({ source: "none", sessionDate: null }), "no OI posted");
  assert.equal(thermalOiChip({ source: "live", sessionDate: null }), null);
  assert.equal(thermalOiChip(null), null);
  assert.equal(thermalPartialChip(12), "partial: 12 unpriced");
  assert.equal(thermalPartialChip(0), null);
  assert.equal(thermalPartialChip(undefined), null);
  // The map's own basis (review of #363): the 12 nearest expiries with a live cell, strikes within 15% of spot.
  assert.equal(THERMAL_BASIS_CHIP, "12 nearest expiries");
  assert.match(THERMAL_BASIS_LINE, /^Basis: the calming above and swing below levels are from the 12 nearest expiries read \(of those within 45 days\), strikes within 15% of spot, weighted by open interest; the turning point is repriced from the same 12 expiries\./);
  const th = read("server/thermalHeatmap.ts");
  assert.match(th, /export const THERMAL_MAX_EXPIRIES = 12;/);
  assert.match(th, /export const THERMAL_STRIKE_BAND_PCT = 0\.15;/);
  assert.match(th, /expiryKeys: expiryList\.map\(\(e\) => e\.key\)/, "the flip uses the same expiries");
  assert.match(read("server/routes.ts"), /const dte = req\.query\.dte \? Math\.max\(1, parseInt\(String\(req\.query\.dte\), 10\) \|\| EXPOSURE_MAP_DTE\) : EXPOSURE_MAP_DTE;/, "one window for every exposure map");
  assert.match(read("shared/tickerHeatmap.ts"), /export const EXPOSURE_MAP_DTE = 45;/);
  // marketSession is the regular session (server/canary.ts isRTH): false in pre-market and after-hours too.
  assert.equal(canarySessionChip(false), "outside regular hours");
  assert.equal(thermalSymbolChip("SPY", true), "Showing SPY: no $SPX OI yet");
  assert.equal(thermalSymbolChip("SPY", false), null, "the reader's own choice gets no chip");
  assert.equal(thermalSymbolChip("$SPX", false), null);
  assert.equal(canarySessionChip(true), null);
  assert.deepEqual(Object.keys(CANARY_READ_WORDS).sort(), ["alarm", "canaries_chirping", "confirming_risk_on", "divergence", "no_data", "quiet"]);
  assert.equal(ofiLineChip("the 2:41 PM bar had no volume"), "line stops at a gap");
  assert.equal(ofiLineChip(null), null);
  for (const t of ["OI held from Dec 11, 2026", "partial: 12 unpriced", THERMAL_BASIS_CHIP, "not read: 2 symbols", "stale: 3 symbols", "partial: 3 of 4 axes", "line stops at a gap"]) {
    assert.ok(wordCount(t) <= 5, `${t}: ${wordCount(t)} words`);
  }
});

test("the compact forms and the moved server line never say buy, sell, take or will, and give no instruction", () => {
  const compact = read("shared/regimeCompact.ts").split("\n").filter((l) => /return|`|"/.test(l) && !/^\s*\/\//.test(l)).join("\n");
  assert.doesNotMatch(compact, BANNED);
  for (const w of Object.values(CANARY_READ_WORDS)) assert.doesNotMatch(w, BANNED);
  const r = read("server/regime.ts");
  assert.ok(!r.includes("Wait for a catalyst"), "the audit's instruction line (plan section 4) is a description now");
  // True to the branch's gate (conviction 20 or more), not a claim about distance from the baseline (review of #363).
  assert.match(r, /No axis leans with conviction of 20\/100 or more, the bar this read uses to name a new regime; any lean an axis shows is below that bar\./);
  assert.match(r, /const active = measured\.filter\(\(a\) => a\.direction !== 0 && a\.conviction >= 20\);/);
  assert.ok(!r.includes("sitting close to their 2-year baselines") && !r.includes("are close to their 2-year baselines"));
});

test("wiring: every Regime card is marked, has one Details and registers its context; Copy for AI on the tab", () => {
  const d = read("client/src/pages/dashboard.tsx");
  const tab = d.slice(d.indexOf('<TabsContent value="regime"'), d.indexOf("</TabsContent>", d.indexOf('<TabsContent value="regime"')));
  assert.match(tab, /<AiContextProvider tab="Regime" expected=\{REGIME_AI_EXPECTED\}>/);
  assert.match(tab, /<div data-card="regime-headline">/);
  assert.match(tab, /lead=\{<AiContextButton testId="ai-context-copy-regime" \/>\}/);
  assert.match(tab, /className="bc-regime space-y-6"/);
  for (const id of ["regime-read", "regime-canary", "regime-thermal", "order-flow", "regime-sections"]) assert.match(d, new RegExp(`\\{ id: "${id}", title: `), id);
  assert.match(read("client/src/components/WidgetStack.tsx"), /\{lead \? <div className="mr-auto" data-widgets-lead="">\{lead\}<\/div> : null\}/);

  const p = read("client/src/components/RegimePanel.tsx");
  assert.match(p, /data-testid="card-masthead" data-card="regime-read"/);
  assert.match(p, /data-card=\{`regime-axis-\$\{axis\.axis\}`\}/);
  assert.match(p, /<CardDetails id="regime-read" lines=\{readLines\} aiExtra=\{themeLines\} ai=\{\{/);
  assert.match(p, /id=\{`regime-axis-\$\{axis\.axis\}`\}/);
  // Moved, not rewritten: the methodology paragraph, the tracker's line and the narrative are in the read's Details.
  assert.match(p, /const METHODOLOGY = "For each axis pair \(e\.g\. SPY\/TLT\), the ratio's log return/);
  assert.match(p, /`Methodology: \$\{METHODOLOGY\}`/);
  assert.match(p, /Regime rotation tracker: where capital is flowing · \$\{data\.universeSize\} symbols · z-scored vs 2-year baseline\./);
  assert.match(p, /const readLines = \[[\s\S]*?data\.narrative,/);
  assert.doesNotMatch(p, /data-testid="text-narrative"/, "the narrative is off the card face");
  assert.doesNotMatch(p, /<summary[^>]*>Methodology<\/summary>/, "no second disclosure for the method");
  // The leaders and laggards are the axis card's Details (one disclosure per card), with the catch-up count as a chip.
  assert.doesNotMatch(p, /toggle-leaders-laggards-/);
  assert.match(p, /label=\{leadersLaggards \? `Details · \$\{leadersLaggards\.all\.length\} names` : "Details"\}/);
  assert.match(p, /\{leadersLaggards && <LeadersLaggardsTable ll=\{leadersLaggards\} \/>\}\s*<\/CardDetails>/);
  // An axis with no readings says not read, never Balanced.
  assert.match(p, /const headline = notRead \? "Not read"/);
  // Read time on the card, with the full date when it is not today.
  assert.match(p, /const readChip = readAtChip\(data\.capturedAt, now\);/);
  // Phone tap targets: the window buttons are 44 px tall under 1024 px.
  assert.match(p, /className="h-11 px-2\.5 text-xs lg:h-7"/);

  const c = read("client/src/components/CanaryStrip.tsx");
  assert.match(c, /data-testid="canary-panel" data-card="regime-canary"/);
  assert.match(c, /<CardDetails id="regime-canary" lines=\{lines\}/);
  // Plain words (R4): the sentence first, then the combined score with its lines, the rule, and the method last.
  assert.match(c, /const lines = \[\s*data\.headline,\s*`Combined stress /);
  assert.match(c, /\.\.\.CANARY_RULE_PLAIN,/);
  assert.match(c, /data\.compositeMethod \? `Method: /);
  assert.doesNotMatch(c, /<EdgeInfo /, "the field manual is in the Details, not a 28 px button");
  assert.match(c, /canary-not-read-\$\{c\.id\}/, "a canary with no data says not read, not a dash");

  const t = read("client/src/components/ThermalHeatmap.tsx");
  assert.match(t, /data-testid="thermal-heatmap" data-card="regime-thermal"/);
  const det = t.indexOf('id="regime-thermal"');
  assert.ok(det > 0);
  for (const moved of ['data-testid="thermal-scale-selector"', 'data-testid="thermal-heatmap-legend"', 'data-testid="thermal-data-table"', 'data-testid="thermal-heatmap-method"']) {
    assert.ok(t.indexOf(moved) > det, `${moved} is inside the map's Details`);
  }
  assert.ok(t.indexOf('data-testid="thermal-levels"') < det, "the walls and flip stay on the card");
  assert.ok(t.indexOf('data-testid="thermal-basis"') < det, "the basis chip stays on the card");
  assert.match(t, /"Dealer side is assumed \(long every call, short every put\), not observed\. A heuristic read of positioning, not a forecast or advice\."/);

  // Review of #363: the held open-interest date stays when every cell is $0; the automatic SPY switch says why on a chip.
  assert.match(t, /\{oiChip && \(!allZero \|\| data\.oiState\?\.source === "held"\) && <span/);
  assert.match(t, /\{thermalSymbolChip\(symbol, autoSwitched\) && <span/);
  // The AI text prints an axis's z as the card does ("0.00σ" for exactly 0, no sign).
  assert.match(p, /function axisZText\(a: AxisSummary\): string \{\s*const sign = a\.direction === 1 \? "\+" : a\.direction === -1 \? "−" : a\.compositeZ > 0 \? "\+" : a\.compositeZ < 0 \? "−" : "";/);
  assert.match(p, /value: a\.readings\.length === 0 \? "not read" : `\$\{axisZText\(a\)\}, /);

  const o = read("client/src/components/OfiHistogram.tsx");
  assert.match(o, /data-testid="ofi-histogram" data-card="order-flow"/);
  assert.ok(o.indexOf('data-testid="ofi-cumulative-note"') > o.lastIndexOf('<CardDetails id="order-flow"'), "the gap note is in the Details");
  assert.match(o, /const readChip = readAtChip\(data\.asOfMs \?\? null, now\);/);
});

test("Board E on the Regime cards: poster capitals and the glass rim in the dark themes on glass only", () => {
  const css = read("client/src/index.css");
  assert.match(css, /html\.dark:not\(\[data-glass="solid"\]\) \.bc-rg-head \{\s*font-family: 'Anton'/);
  assert.match(css, /html\.dark:not\(\[data-glass="solid"\]\) \.bc-rg-num \{\s*font-family: 'Anton'/);
  assert.doesNotMatch(css, /^\.bc-rg-head \{/m, "no unscoped poster rule: Solid and the light theme stay plain");
  assert.match(css, /@media \(max-width: 1023px\) \{\s*\.bc-regime \[data-testid\^="card-details-toggle-"\],/);
  // Signed tick volume is a glass card only in the Regime stack; inside Chart's and Trade Desk's sections it keeps its fill.
  // The registry draws it through tradedesk/DeskOrderFlow.tsx (HMDI-3 part 5): the plain panel on the Trade Desk tab, a
  // card of its own (glass) everywhere else, as on Regime.
  assert.match(read("client/src/workspace/registry.tsx"), /"order-flow": panel\(\(\) => import\("@\/components\/tradedesk\/DeskOrderFlow"\), \(\) => \(\{\}\), "DeskOrderFlowCard"\)/);
  assert.match(read("client/src/components/tradedesk/DeskOrderFlow.tsx"), /if \(!tab\?\.whole\) return <OfiHistogram glass \/>;/);
  // Poster capitals only where it is a glass card (Regime): on Chart and Trade Desk the title keeps the plain look.
  const ofi = read("client/src/components/OfiHistogram.tsx");
  assert.equal((ofi.match(/\$\{glass \? "bc-rg-head " : ""\}/g) || []).length, 2);
  assert.doesNotMatch(ofi, /className="bc-rg-head /);
  assert.match(css, /\[data-testid="card-details-toggle-order-flow"\] \{ min-height: 44px; \}/, "its Details toggle is 44 px on phones on every tab");
  for (const f of ["CanaryStrip", "ThermalHeatmap", "OfiHistogram"]) assert.match(read(`client/src/components/${f}.tsx`), /bc-glass-card rounded-xl border border-card-border/, f);
});

test("the phone scan budgets words per Regime card (Part C5), in its own shard, with worst states", () => {
  const scan = read("tests/ux/phone-layout-scan.mjs");
  assert.match(scan, /const KNOWN_PARTS = \[[^\]]*"C5"[^\]]*\];/);
  assert.match(scan, /if \(PARTS\.has\("C5"\)\) try \{/);
  assert.match(scan, /regimeWorst\("stale"\)/);
  assert.match(scan, /regimeWorst\("failed"\)/);
  assert.match(scan, /x\.words > CARD_WORD_BUDGET/);
  assert.match(scan, /regime every Details open at \$\{vp\.width\}px/);
  assert.match(scan, /regime Copy for AI at 390px/);
  assert.equal(CARD_WORD_BUDGET, 40);
  const wf = read(".github/workflows/quant-fixes.yml");
  assert.match(wf, /\*,C5,\*\)/);
  assert.match(wf, /grep -q 'regime card words at 390px, word budget' "\$SCAN_LOG"/);
  assert.match(wf, /grep -c 'regime card words at 390px-worst' "\$SCAN_LOG"\)" -ge 2 \]/);
  assert.match(read(".github/ci/tab-plan.mjs"), /\{ shard: "phone-regime", kind: "demo", scan_parts: "C5", base_demo: "1" \}/);
});
