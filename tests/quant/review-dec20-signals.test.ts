// The owner's spoken review of December 20, 2026, the Signals items and the cross-tab ones this branch covers:
// R-S3 / R-D1 (level names), R-S4 (the ticker box), R-S5 (whale record words), R-S7 (flow alerts' default view),
// R-X3 (record lines behind a tap) and the Trade Desk wording. R-S1 is in into-close.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEVEL_NAME_DEFAULT, LEVEL_TERMS, levelLabel, levelOtherName, levelPair, levelTerm } from "../../shared/levelPlainName";
import { defineLevel } from "../../shared/levelGlossary";
import { plainLevelName } from "../../shared/plainLevelName";
import { RECORD_TERMS, notScoredChip } from "../../shared/whaleWords";
import { ABNORMAL_RULE } from "../../shared/flowAlerts";
import { PLAYBOOK_LEAN_WORD, releaseLineWithYear } from "../../shared/playbookEvents";
import { wordCount } from "../../shared/aiContext";

const read = (f: string) => readFileSync(f, "utf8");
const HOUSE = /\b(buy|buys|buying|sell|sells|selling|take|takes|taking|will|target|targets|bias|biased)\b/i;

test("R-S3 / R-D1: one naming table, plain on the face and the trade's term one tap away, until the owner picks", () => {
  assert.equal(LEVEL_NAME_DEFAULT, "plain", "the safe default: no stored label and no pinned name moves");
  // Each term belongs to a name the desk defines or draws, differs from it, and carries no house-banned word.
  const faceOnly = new Set(["PIN LEVEL", "THIN SPOT", "ONE TYPICAL MOVE", "YESTERDAY'S PIVOT"]);
  const seen = new Set<string>();
  for (const t of LEVEL_TERMS) {
    assert.ok(!seen.has(t.name), `${t.name} once`); seen.add(t.name);
    assert.ok(faceOnly.has(t.name) || defineLevel(t.name)?.name === t.name || defineLevel(t.name) != null, `${t.name} is a defined level`);
    assert.notEqual(t.trade.toLowerCase(), t.name.toLowerCase());
    assert.doesNotMatch(`${t.name} ${t.trade}`, HOUSE, t.name);
    assert.ok(wordCount(t.trade) <= 6, `${t.trade}: short enough for a label`);
  }
  // The four names the owner sees most.
  assert.equal(levelTerm("Ceiling")?.trade, "call wall");
  assert.equal(levelTerm("floor")?.trade, "put wall");
  assert.equal(levelTerm("TURNING POINT")?.trade, "gamma flip (zero gamma)");
  assert.equal(levelTerm("close magnet")?.trade, "0DTE pin strike");
  assert.equal(levelTerm("max pain"), null, "no entry where the trade's word is the desk's word");
  // It agrees with the table that turns stored labels into plain names (shared/plainLevelName.ts): same pairs, other way.
  for (const [trade, plain] of [["call wall", "ceiling"], ["put wall", "floor"], ["gamma flip", "turning point"]] as const) {
    assert.equal(plainLevelName(trade), plain);
    assert.ok(levelTerm(plain)!.trade.startsWith(trade), `${plain} -> ${trade}`);
  }
  // The switch lives in one function.
  assert.equal(levelLabel("ceiling"), "ceiling");
  assert.equal(levelLabel("ceiling", "trade"), "call wall");
  assert.equal(levelLabel("max pain", "trade"), "max pain");
  assert.equal(levelPair("turning point"), "turning point · gamma flip (zero gamma)");
  assert.equal(levelPair("floor", "trade"), "put wall · floor");
  assert.deepEqual(levelOtherName("CEILING"), { label: "The trade's term", value: "call wall" });
  assert.deepEqual(levelOtherName("CEILING", "trade"), { label: "In plain words", value: "ceiling" });
  assert.equal(levelOtherName("KEY LEVEL"), null);
  // Every tab's tap is the one sheet, and the sheet reads the one table.
  const sheet = read("client/src/components/DefineLevel.tsx");
  assert.match(sheet, /import \{ levelOtherName \} from "@shared\/levelPlainName";/);
  assert.match(sheet, /const other = levelOtherName\(d\.name\);/);
  assert.match(sheet, /data-testid="define-level-term"/);
  // The ticker box used the trade's words alone ("call wall", "gamma flip", "put wall"): it now shows the pair.
  const box = read("client/src/components/TickerScanCard.tsx");
  assert.match(box, /const CEILING = levelPair\("ceiling"\), TURNING = levelPair\("turning point"\), FLOOR = levelPair\("floor"\);/);
  assert.doesNotMatch(box, /label="(call wall|gamma flip|put wall)"/);
  // One table: the terms live in main's naming file beside the Greek map's plain names, not in a second file.
  assert.match(read("shared/levelPlainName.ts"), /export function plainLevelNames[\s\S]+export const LEVEL_TERMS: readonly LevelTerm\[\] = \[/);
  assert.throws(() => read("shared/levelTerms.ts"));
});

test("R-S4: the ticker box is at the top of the Chart tab, inside its Copy for AI, and not on Signals", () => {
  const d = read("client/src/pages/dashboard.tsx");
  const tab = (t: string) => d.slice(d.indexOf(`<TabsContent value="${t}"`), d.indexOf("</TabsContent>", d.indexOf(`<TabsContent value="${t}"`)));
  assert.doesNotMatch(tab("signals"), /TickerScanCard|stock-research-workspace/);
  assert.match(tab("chart"), /<ChartPanelEager onCustomizingChange=\{setWsArranging\} top=\{<div data-testid="stock-research-workspace"><TickerScanCard \/><\/div>\}/);
  assert.equal(d.split("<TickerScanCard").length - 1, 1, "one ticker box in the app");
  const panel = read("client/src/components/ChartPanel.tsx");
  // Inside the provider, above the stack: the card's read is in the Chart tab's copied text.
  assert.ok(panel.indexOf('<AiContextProvider tab="Chart"') < panel.indexOf('data-testid="chart-lookup"') && panel.indexOf('data-testid="chart-lookup"') < panel.indexOf('<WidgetStack tab="chart"'));
  const box = read("client/src/components/TickerScanCard.tsx");
  assert.match(box, /title="Show it on the chart below">Chart<\/button>/);
  assert.match(box, /min-h-\[44px\] w-full min-w-0 flex-1/, "the input is full width with a 44 px touch height on a phone");
  const plan = read(".github/ci/tab-plan.mjs");
  assert.match(plan, /chart: \[C \+ "ChartPanel", C \+ "TickerDesk", C \+ "TickerScanCard"\]/);
  assert.doesNotMatch(plan.slice(plan.indexOf("signals: ["), plan.indexOf("outlook: [")), /TickerScanCard/);
});

test("R-S5: the whale record's terms are plain words, each explained on a tap, none on a hover alone", () => {
  assert.deepEqual(Object.values(RECORD_TERMS).map((t) => t.label), ["Up / down", "Gave back", "no quote", "no index fee"]);
  for (const t of Object.values(RECORD_TERMS)) { assert.ok(t.explain.length > 40); assert.doesNotMatch(`${t.label} ${t.explain}`, /\b(W \/ L|burn|unscored|win%)\b/i); assert.doesNotMatch(t.explain, HOUSE); }
  assert.equal(notScoredChip(3), "3 not scored (no quote)");
  const ui = read("client/src/components/WhaleFlowPanel.tsx");
  for (const k of ["upDown", "gaveBack"]) assert.ok(ui.includes(`{termBtn("${k}")}`), k);
  assert.match(ui, /data-testid="perf-no-quote"/);
  assert.match(ui, /data-testid="perf-no-index-fee"/);
  assert.match(ui, /\{notScoredChip\(unscored\)\}/);
  assert.doesNotMatch(ui, />\s*(W \/ L|win%|burn)\s*</);
  assert.doesNotMatch(ui, /unscored<|no scored exits/);
  assert.doesNotMatch(ui, /title="index option: set INDEX_OPTION_FEE_PER_CONTRACT/, "no hover-only reason");
});

test("R-S7: flow alerts open on abnormal only, and the gate is said in one line", () => {
  const ui = read("client/src/components/FlowAlertsPanel.tsx");
  assert.match(ui, /useState<"abnormal" \| "all">\("abnormal"\)/);
  assert.match(ui, /data-testid="flow-abnormal-rule">Listed: \{ABNORMAL_RULE\}\.<\/p>/);
  assert.match(ABNORMAL_RULE, /^the same contract hit in \d+ or more five-minute steps today \([\d,]+ contracts or more in each\) while the price has not reached its strike$/);
  assert.ok(wordCount(`Listed: ${ABNORMAL_RULE}.`) <= 25, "one line");
  // Signals draws this panel in its put/call flow widget: the default view there is this one.
  assert.match(read("client/src/components/FlowPanel.tsx"), /<FlowAlertsPanel symbol=\{chainSymbol\} onOpenSettings=\{onOpenSettings\} \/>/);
});

test("R-X3: record lines and method notes are one tap away, word for word, on the cards this branch swept", () => {
  // Signals, whale record: the day spread and the price basis are in the section's Details; one chip stays.
  const whale = read("client/src/components/WhaleFlowPanel.tsx");
  const det = whale.indexOf('<CardDetails id="whale-performance"');
  assert.ok(det > 0);
  assert.ok(whale.indexOf('data-testid="performance-day-spread"') > det, "the by-day list is inside Details");
  assert.doesNotMatch(whale, /data-testid="performance-basis"/);
  assert.match(whale, /lines=\{\[spreadText, snap\?\.priceBasisNote \? `Whale rows: \$\{snap\.priceBasisNote\}\./);
  assert.match(whale, /\{fullDate\(d\.day\)\}: \{d\.wins\} of \{d\.n\}/, "days with the year, each count with its n");
  // Chart: each record line sits inside the card's own disclosure, after its summary.
  const inside = (file: string, open: string, ids: string[]) => {
    const s = read(file), a = s.indexOf(open);
    assert.ok(a > 0, `${file}: ${open}`);
    const z = s.indexOf("</details>", a);
    for (const id of ids) { const at = s.indexOf(`data-testid="${id}"`); assert.ok(at > a && at < z, `${file}: ${id} is inside the disclosure`); assert.equal(s.split(`data-testid="${id}"`).length - 1, 1, `${id} once`); }
  };
  inside("client/src/components/TickerRangeCard.tsx", 'data-testid="ticker-range-about"', ["ticker-range-saved", "ticker-range-record", "ticker-range-record-all"]);
  inside("client/src/components/VolumeAreasCard.tsx", 'data-testid="volume-areas-method"', ["volume-areas-basis", "volume-areas-record"]);
  inside("client/src/components/TickerOutlookCard.tsx", 'data-testid="lean-record-details"', ["text-lean-record"]);
  inside("client/src/components/TickerReadCard.tsx", "How these are set, and the record</summary>", ["ticker-read-record"]);
  // Trade Desk: a rule's record is in the rule's own opened body, the replay record in the replay's detail.
  const pr = read("client/src/components/DeskProtocols.tsx");
  assert.ok(pr.indexOf("{open === p.id && (") < pr.indexOf("data-testid={`protocol-record-${p.id}`}"));
  assert.ok(pr.indexOf("{showReplay && (") < pr.indexOf('data-testid="desk-protocols-replay-record"'));
  assert.equal(pr.split("replay record:").length - 1, 1);
});

test("Trade Desk wording: no bullish, bearish, bias or target on the playbook card; releases carry the year; dealers are not said to buy or sell", () => {
  assert.deepEqual(PLAYBOOK_LEAN_WORD, { bullish: "leans up", bearish: "leans down", volatile: "unstable", neutral: "no lean" });
  const desk = read("client/src/components/TradeDesk.tsx");
  assert.match(desk, /\{PLAYBOOK_LEAN_WORD\[playbook\.bias\] \?\? playbook\.bias\}/);
  assert.match(desk, /<Row k="level" v=\{s\.target\} \/>/);
  assert.match(desk, /\{releaseLineWithYear\(np\.event, etDate\(Date\.now\(\)\)\)\}/);
  // What the reader sees: the strings in JSX text and string literals, without code identifiers.
  const shown = desk.split("\n").filter((l) => !/^\s*(\/\/|\*|\{\/\*|import )/.test(l)).join("\n")
    .replace(/\b(e|ev|event)\.target\b|\.target\d?\b|\btarget\d?:|\bs\.target\b|\bTarget\b,?|derivedTargets|eod-derived-targets|playbook\.bias|badge-bias|biasColor|PLAYBOOK_LEAN_WORD/g, "");
  assert.doesNotMatch(shown, /dealers (buy|sell)|they sell|\bbias\b|Bias \/|Targets? \(|\btargets ·|Locked target|stops or targets/i);
  assert.doesNotMatch(shown, /label: "(Bullish|Bearish)"/);
  const pb = read("server/playbook.ts");
  assert.doesNotMatch(pb, /Lean (Bullish|Bearish)|tilted (bullish|bearish)|No Directional Lean/);
  for (const h of ["Inputs lean up: strong agreement", "Inputs lean down: partial agreement", "Balanced inputs: no lean either way", "Unstable: near the turning point, or the VIX is elevated"]) { assert.ok(pb.includes(`"${h}"`), h); assert.doesNotMatch(h, HOUSE); assert.doesNotMatch(h, /—/); }
  // The release line, both label shapes the calendars use, on the day it is shown.
  assert.equal(releaseLineWithYear("Chicago Fed National Activity (sample) · Mon, 12/21, 8:30 AM ET", "2026-12-21"), "Chicago Fed National Activity (sample) · Monday, December 21, 2026, 8:30 AM ET");
  assert.equal(releaseLineWithYear("CPI · Mon 11/23 · 8:30 AM ET", "2026-11-23"), "CPI · Monday, November 23, 2026 · 8:30 AM ET");
  assert.equal(releaseLineWithYear("CPI · Tue 11/24 · 8:30 AM ET", "2026-11-23"), "CPI · Tue 11/24 · 8:30 AM ET", "another day's label is left alone: its year is not known here");
  assert.equal(releaseLineWithYear("FOMC decision · 2:00 PM ET", "2026-12-16"), "FOMC decision · 2:00 PM ET");
  assert.equal(releaseLineWithYear("CPI", "not a day"), "CPI");
});
