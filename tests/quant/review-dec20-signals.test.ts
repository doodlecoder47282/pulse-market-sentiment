// The owner's spoken review of December 20, 2026, the Signals items and the cross-tab ones this branch covers:
// R-S3 / R-D1 (level names), R-S4 (the ticker box), R-S5 (whale record words), R-S7 (flow alerts' default view),
// R-X3 (record lines behind a tap) and the Trade Desk wording. R-S1 is in into-close.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEVEL_CALC_TERMS, LEVEL_NAME_DEFAULT, LEVEL_TERMS, levelLabel, levelOtherName, levelTerm, levelTermFor } from "../../shared/levelPlainName";
import { defineLevel } from "../../shared/levelGlossary";
import { plainLevelName } from "../../shared/plainLevelName";
import { RECORD_TERMS, notScoredChip } from "../../shared/whaleWords";
import { ABNORMAL_RULE } from "../../shared/flowAlerts";
import { PLAYBOOK_LEAN_WORD, releaseLineWithYear } from "../../shared/playbookEvents";
import { wordCount } from "../../shared/aiContext";
import { STACK_KEYS, panelMeta } from "../../shared/workspacePanels";
import { effectiveLayout } from "../../shared/widgetStack";
import { CARD_IMAGE_SCHWAB_ONLY, cardImageFooter } from "../../shared/cardImage";
import { quoteAge } from "../../shared/signalsCompact";

const read = (f: string) => readFileSync(f, "utf8");
const HOUSE = /\b(buy|buys|buying|sell|sells|selling|take|takes|taking|will|target|targets|bias|biased)\b/i;

test("R-S3 / R-D1: one naming table, plain on the face and the other name one tap away, each term keyed on its calculation", () => {
  assert.equal(LEVEL_NAME_DEFAULT, "plain", "the safe default: no stored label and no pinned name moves");
  const seen = new Set<string>();
  for (const t of LEVEL_TERMS) {
    assert.ok(!seen.has(t.name), `${t.name} once`); seen.add(t.name);
    // Every entry can be shown: the definition sheet resolves the name to itself (an aliased name never reaches the table).
    assert.equal(defineLevel(t.name)?.name, t.name, `${t.name} is a defined level under its own name`);
    assert.notEqual(t.trade.toLowerCase(), t.name.toLowerCase());
    assert.doesNotMatch(`${t.name} ${t.trade}`, HOUSE, t.name);
    assert.ok(wordCount(t.trade) <= 6, `${t.trade}: short enough for a label`);
  }
  assert.ok(!seen.has("PIN LEVEL") && !seen.has("CEILING") && !seen.has("FLOOR"));
  // Whose word it is: this model's own names are never shown as the trade's term.
  const model = LEVEL_TERMS.filter((t) => t.kind === "model").map((t) => t.trade).sort();
  assert.deepEqual(model, ["charm flip", "charm level", "charm zone", "lower vomma level", "negative-gamma entry", "upper vomma level", "vanna flip", "zomma level"]);
  assert.deepEqual(levelOtherName("FAR LEVEL ABOVE"), { label: "This model's name", value: "upper vomma level" });
  assert.equal(levelLabel("FAR LEVEL ABOVE", "trade"), "FAR LEVEL ABOVE", "a model's own name never replaces the plain one");
  assert.equal(levelTerm("FAST-MOVE ZONE")?.trade, "largest negative-gamma strike");
  assert.deepEqual(levelOtherName("TURNING POINT"), { label: "The trade's term", value: "gamma flip (zero gamma)" });
  assert.deepEqual(levelOtherName("TURNING POINT", undefined, "trade"), { label: "In plain words", value: "turning point" });
  assert.equal(levelTerm("close magnet")?.trade, "0DTE pin strike");
  assert.equal(levelTerm("max pain"), null, "no entry where the trade's word is the desk's word");
  assert.equal(levelOtherName("KEY LEVEL"), null);
  // Ceiling and floor: the term follows the calculation, and with none stated there is no term to show.
  assert.deepEqual(LEVEL_CALC_TERMS.side, { CEILING: "call wall", FLOOR: "put wall" });
  assert.equal(levelTerm("ceiling"), null);
  assert.equal(levelOtherName("FLOOR"), null);
  assert.deepEqual(levelOtherName("FLOOR", "side"), { label: "The trade's term", value: "put wall" });
  assert.deepEqual(levelOtherName("FLOOR", "net"), { label: "In the trade's words", value: "largest positive net-gamma strike below the price" });
  assert.deepEqual(levelOtherName("Ceiling", "net"), { label: "In the trade's words", value: "largest positive net-gamma strike above the price" });
  assert.doesNotMatch(LEVEL_CALC_TERMS.net.FLOOR, /put wall/);
  assert.equal(levelLabel("ceiling"), "ceiling");
  assert.equal(levelLabel("ceiling", "trade", "side"), "call wall");
  assert.equal(levelLabel("ceiling", "trade"), "ceiling");
  assert.equal(levelTermFor("TURNING POINT"), "gamma flip (zero gamma)");
  // The stored-label table agrees for the side calculation: a label saved as "call wall" reads "ceiling".
  for (const [trade, plain] of [["call wall", "ceiling"], ["put wall", "floor"]] as const) { assert.equal(plainLevelName(trade), plain); assert.equal(levelTermFor(plain, "side"), trade); }
  // Every tab's tap is the one sheet, and the sheet reads the one table; the caller says which calculation it draws.
  const sheet = read("client/src/components/DefineLevel.tsx");
  assert.match(sheet, /import \{ levelOtherName, type LevelCalc \} from "@shared\/levelPlainName";/);
  assert.match(sheet, /const other = levelOtherName\(d\.name, calc\);/);
  assert.match(sheet, /data-testid="define-level-term"/);
  // The Signals card's ceiling and floor are the net calculation; the ticker scan's are the call and put side.
  assert.equal(read("client/src/components/TodayCard.tsx").split('<DefineLevel wrap calc="net" ').length - 1, 2);
  const box = read("client/src/components/TickerScanCard.tsx");
  assert.match(box, /ceiling: levelTermFor\("CEILING", "side"\) \?\? "", turning: levelTermFor\("TURNING POINT"\) \?\? "", floor: levelTermFor\("FLOOR", "side"\)/);
  assert.match(box, /<Stat label="ceiling" alt=\{LEVELS\.ceiling\}/);
  assert.doesNotMatch(box, /label="(call wall|gamma flip|put wall)"/);
  // One table: the terms live in main's naming file beside the Greek map's plain names, not in a second file.
  assert.match(read("shared/levelPlainName.ts"), /export function plainLevelNames[\s\S]+export const LEVEL_TERMS: readonly LevelTerm\[\] = \[/);
  assert.throws(() => read("shared/levelTerms.ts"));
});

test("R-S4: the ticker box is the Chart stack's first card (not on Signals), folds its scan, and brings the chart into view", () => {
  const d = read("client/src/pages/dashboard.tsx");
  assert.doesNotMatch(d, /TickerScanCard|stock-research-workspace/, "the page mounts it nowhere by hand: it is a registered card");
  const panel = read("client/src/components/ChartPanel.tsx");
  assert.match(panel, /export const CHART_LOOKUP = "ticker-scan";\nconst DEFAULTS: string\[\] = \[CHART_LOOKUP, \.\.\.CHART_CARDS\];/);
  assert.match(panel, /\[CHART_LOOKUP\]: "Look up a ticker",/, "named in Copy for AI when hidden or collapsed");
  assert.equal((read("client/src/workspace/registry.tsx").match(/"ticker-scan": panel\(\(\) => import\("@\/components\/TickerScanCard"\)/g) ?? []).length, 1);
  const meta = panelMeta("ticker-scan")!;
  assert.deepEqual([meta.title, meta.tabs, meta.home, meta.ticker], ["Look up a ticker", ["chart"], "Chart", "market"]);
  assert.ok(STACK_KEYS.includes("ticker-scan"));
  // Copy image: a decided source, Schwab's alone (/api/scan).
  assert.ok(CARD_IMAGE_SCHWAB_ONLY.includes("ticker-scan"));
  assert.equal(cardImageFooter({ key: "ticker-scan" }), "Schwab data · Not financial advice.");
  // A save from before the card existed gets it at the top, above the watchlist.
  assert.deepEqual(effectiveLayout({ order: ["chart-price", "watchlist"], hidden: [], collapsed: [] }, ["ticker-scan", "watchlist", "chart-price"]).order, ["chart-price", "ticker-scan", "watchlist"]);
  assert.deepEqual(effectiveLayout(null, ["ticker-scan", "watchlist", "chart-price"]).order, ["ticker-scan", "watchlist", "chart-price"]);
  const box = read("client/src/components/TickerScanCard.tsx");
  // The scan is folded to one line on arrival, opened by the reader, and removed by Clear (storage too).
  assert.match(box, /const \[open, setOpen\] = useState\(false\);/);
  assert.match(box, /\{d && open && \(\n\s*<div id="ticker-scan-reads"/);
  assert.match(box, /if \(symbol\) localStorage\.setItem\(KEY, symbol\); else localStorage\.removeItem\(KEY\);/);
  assert.match(box, /const clear = \(\) => \{ setSymbol\(""\); setOpen\(false\); \};/);
  for (const id of ["ticker-scan-line", "ticker-scan-toggle", "ticker-scan-clear"]) assert.ok(box.includes(`data-testid="${id}"`), id);
  // Chart (and Enter) brings the chart's header into view.
  assert.match(box, /focusChart\(chartSym\);[\s\S]{0,700}window\.scrollTo\(/);
  // Every control 44 px at every width; the title beside the box (no justify-between).
  const head = box.slice(box.indexOf("<CardHeader"), box.indexOf("</CardHeader>"));
  assert.doesNotMatch(head, /justify-between|sm:min-h-\[36px\]/);
  // A set height on every button: from 1024 px the site's own `button { min-height: 24px !important }` beats min-h-[44px].
  // In px, not h-11: the root font is 15 px on a desktop, where 2.75rem drew 41.3 px (run 50991070261).
  const buttons = box.match(/<button[^\n]*/g) ?? [];
  assert.equal(buttons.length, 5);
  for (const b of buttons) assert.match(b, /className="h-\[44px\] /, b.slice(0, 80));
  assert.match(head, /className="min-h-\[44px\] w-full min-w-0 flex-1/, "the input");
  assert.equal(quoteAge(15_453_000), "4 h old"); assert.equal(quoteAge(12_000), "12 s old"); assert.equal(quoteAge(300_000), "5 min old"); assert.equal(quoteAge(null), "");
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
  assert.doesNotMatch(read("client/src/components/TickerReadCard.tsx"), /stop \$\{fx\(p\.stop\)\}, first target/, "the moved line carries no stop or target wording");
  assert.match(read("client/src/components/TickerReadCard.tsx"), /invalidation \$\{fx\(p\.stop\)\}, first level \$\{fx\(p\.target\)\}/);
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
  assert.equal(releaseLineWithYear("Chicago Fed National Activity (sample) · Mon, 12/21, 8:30 AM ET", "2026-12-21"), "Chicago Fed National Activity (sample) · Dec 21, 2026, 8:30 AM ET");
  assert.equal(releaseLineWithYear("CPI · Mon 11/23 · 8:30 AM ET", "2026-11-23"), "CPI · Nov 23, 2026 · 8:30 AM ET");
  assert.equal(releaseLineWithYear("CPI · Tue 11/24 · 8:30 AM ET", "2026-11-23"), "CPI · Tue 11/24 · 8:30 AM ET", "another day's label is left alone: its year is not known here");
  assert.equal(releaseLineWithYear("FOMC decision · 2:00 PM ET", "2026-12-16"), "FOMC decision · 2:00 PM ET");
  assert.equal(releaseLineWithYear("CPI", "not a day"), "CPI");
});

// ux-tablets, run 50999869563: layout shift 0.131 on Cosmos. The Sky Calendar is asked for after the sky read, and its
// small loading box grew into the card, pushing the rest down 428 px. Measured in a browser with a slow reply: 0 px now.
test("Cosmos: the Sky Calendar card is drawn whole while it loads, with a set body height, so nothing under it moves", () => {
  const s = read("client/src/components/CosmosPanel.tsx");
  const p = s.slice(s.indexOf("function OutlookPanel()"), s.indexOf("function LiveSkyTab("));
  assert.doesNotMatch(p, /if \(isLoading\) \{/, "no separate loading box");
  assert.match(p, /if \(!isLoading && \(error \|\| !data\)\) \{/);
  assert.match(p, /data-state=\{active \? "ok" : "loading"\} aria-busy=\{!active\}/);
  assert.match(p, /height: 380, overflowY: "auto"/);
  assert.doesNotMatch(p, /maxHeight/);
  assert.match(p, /\{active \? <OutlookMarkdown [\s\S]{0,120}role="status" aria-label="Reading the sky calendar"/);
});
