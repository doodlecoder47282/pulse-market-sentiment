// The Models tab in plain words (M3, R-M7), the "Connect Schwab" notice over a built model (M12) and the way to the 0DTE
// random-walk map (R-M12). Sample figures only; nothing here was seen live.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as W from "../../shared/modelPlainWords";
import { modelsBuilt } from "../../shared/modelsBuilt";
import { hasBannedWord } from "../../shared/activeFlow";
import { wordCount } from "../../shared/aiContext";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
/** Trade shorthand, Greek letters and the server's stored codes. */
const SHORTHAND = /\b(GEX|DEX|VEX|OI|IV|RV|VRP|ATM|DoD|EM|CDF|charm|vanna|vomma|zomma|gamma|delta|DECEL|recal|sigma|contango|backwardation|quantile|Brier|q10|q50|q90)\b|[σΓγΔ]/i;

test("every state of the plain words: no shorthand, no banned word, no dash for a missing figure", () => {
  const slopes = (["positive", "negative", "flat", "unavailable"] as const).map(W.positionSlopeWords);
  const paths = ["range-bound", "gamma unknown (no path claim)", "liquid path down", "liquid path up", "grind down into pin", "grind up into pin", "", null].map(W.modelRulePath);
  const all = [
    ...slopes, ...paths, ...["y+", "y-", "y?", null].map(W.hedgingWords),
    ...["DECEL", "STEADY", "EXPANDING"].map((l) => W.decaySlopeWords(l, 3.2)),
    ...["Vol Bid Up", "Vol Offered"].map((l) => W.sinceLastSessionWords(l)!),
    ...["$SPX", "SPY", "x"].flatMap((chain) => [W.hedgingSizeLine({ net: -22.2e9, gross: 2428e9, chain }), W.decayChangeLine(1.4, 0.2, chain)!]), W.hedgingSizeLine(null),
    W.vixTermWords(1.084), W.vixTermWords(null), W.signedDollars(-320.4, "M"), W.signedDollars(1.254, "B"), W.signedDollars(null, "B"),
    ...Object.values(W.MATRIX_ROW).flatMap((x) => [x.name, x.means]), ...Object.values(W.MATRIX_ACTION), ...Object.values(W.WEEKS_LINES),
    ...["spx_atm_iv_term", "realized_20d", undefined].flatMap((s) => [W.weeksMeans(s), W.weeksSource(s)]),
    W.WALK_MAP_NAME, W.WALK_MAP_LINE,
  ];
  for (const t of all) { assert.ok(t && !hasBannedWord(t), t); assert.doesNotMatch(t, SHORTHAND, t); assert.doesNotMatch(t, /—|undefined|NaN/, t); }
  assert.equal(new Set(slopes).size, 4, "not read is not flat");
  assert.equal(W.sinceLastSessionWords("Flat"), null);
  assert.deepEqual([W.signedDollars(-320.4, "M"), W.signedDollars(1.254, "B"), W.signedDollars(null, "M")], ["-$320 million", "+$1.25 billion", "not read"]);
  assert.match(W.modelRulePath("grind up into pin"), /^slow drift up$/);
  assert.match(W.modelRulePath("gamma unknown (no path claim)"), /not read/);
});

test("the hand-set table's sentence names the heaviest weight, a tie both ways, and a missing VIX as not read", () => {
  const c = { pUp: 20, pDown: 55, pPin: 25, action: "fade" as const, magnitude: 39 };
  assert.equal(W.matrixSummary(c), "The table's cell for this: hedging slows rallies; most hand-set weight on down (55 of 100); typical move ±39 points.");
  assert.match(W.matrixSummary({ ...c, pUp: 40, pDown: 40, pPin: 20 }), /on up and down \(40 of 100\)/);
  assert.match(W.matrixSummary({ ...c, magnitude: null }), /move not worked out, VIX not read/);
});

test("the 13-week card: three prices and one line on the face, the working in Details with every input or 'not read'", () => {
  const t = { sigmaSource: "spx_atm_iv_term", oneMove: "410", inner: ["6,540", "7,560"] as [string, string], tiltYear: 0.021, eventWeeks: 5, realized: 0.112, vix: 17.2, vix9d: 15.9, vix3m: 19.1, skew: 141.2, tilts: { score: 0.0004, hedging: -0.0002, vixTerm: 0.0003, skew: null, total: 0.0005 } };
  for (const x of [t, { ...t, sigmaSource: "realized_20d", oneMove: null, inner: null, eventWeeks: null, realized: null, vix: null, vix9d: null, vix3m: null, skew: null }]) {
    const lines = W.weeksDetails(x);
    assert.equal(lines.length, 4);
    for (const l of lines) { assert.ok(!hasBannedWord(l), l); assert.doesNotMatch(l, SHORTHAND, l); assert.doesNotMatch(l, /NaN|undefined|null/, l); assert.ok(wordCount(l) <= 60, l); }
  }
  assert.match(W.weeksDetails(t)[2], /skew not read/);
  assert.match(W.weeksDetails(t)[2], /no record/);
  assert.ok(wordCount(["Thirteen weeks ahead, week by week", W.weeksMeans("spx_atm_iv_term")].join(" ")) <= 40, "the face's words");
  assert.match(W.weeksMeans("realized_20d"), /^Recent moves/, "a fallback band is not said to be option prices'");
});

test("the Models files print no shorthand of their own", () => {
  const stored = /^(?:DECEL|charmTarget|charm|vanna)$/;
  for (const f of ["client/src/components/ModelsPanel.tsx", "client/src/components/models/MultiDayCone.tsx", "client/src/components/models/ModelsConnectNotice.tsx"]) {
    const src = read(f).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join("\n");
    // Words between tags: what a reader sees whatever the state.
    for (const m of src.matchAll(/>([^<>{}=;]*[A-Za-z][^<>{}=;]*)</g)) { const t = m[1].trim(); if (t && !stored.test(t) && !/=>|\?|&&/.test(t)) assert.doesNotMatch(t, SHORTHAND, `${f}: "${t}"`); }
  }
  const p = read("client/src/components/ModelsPanel.tsx");
  for (const gone of ["LAST RECAL", "Charm 0", "FLIP DIST", "SCENARIO TILT", "CONE WIDTH", "DATA: PULSE", "M GEX", "84% MARK", "YOU ARE HERE", "CHASE", "STEP OUT", "VRP RATIO"]) assert.ok(!p.includes(gone), gone);
  // The method notes and the basis stamp are in the folded part, not on the header.
  assert.ok(p.indexOf('testId="models-gamma-basis"') > p.indexOf("const strips = ("), "the stamp is with the working");
});

test("M12: no 'Connect Schwab' over a model that has built; nothing said while it reads; the notice when nothing built", async () => {
  const built = { data: { horizons: { daily: null, weekly: { spot: 7000 } } }, failed: false }, empty = { data: { horizons: { daily: null, weekly: null } }, failed: false }, reading = { data: null, failed: false }, failed = { data: null, failed: true };
  assert.equal(modelsBuilt([built]), true);
  assert.equal(modelsBuilt([empty]), false);
  assert.equal(modelsBuilt([failed]), false);
  assert.equal(modelsBuilt([reading]), null);
  const src = read("client/src/components/SchwabRequiredNotice.tsx");
  const kind = new Function("status", "built", src.slice(src.indexOf("{", src.indexOf('"connect" | "reconnect" | "thin" | null')) + 1, src.indexOf("\n}\n", src.indexOf("schwabNoticeKind")))) as (s: unknown, b?: boolean | null) => string | null;
  const off = { connected: false, needsReauth: false }, expired = { connected: true, needsReauth: true }, on = { connected: true, needsReauth: false };
  assert.deepEqual([off, expired, on, null].map((s) => kind(s, true)), ["thin", "thin", null, null], "built: one thin line, never silence over an expired sign-in");
  assert.deepEqual([off, expired, on, null].map((s) => kind(s, null)), [null, null, null, null], "reading: not yet");
  assert.deepEqual([off, expired, on, null].map((s) => kind(s, false)), ["connect", "reconnect", null, null], "not built: as before");
  assert.deepEqual([off, expired, on, null].map((s) => kind(s, undefined)), ["connect", "reconnect", null, null], "every other tab: as before");
  const dash = read("client/src/pages/dashboard.tsx"), tab = dash.slice(dash.indexOf('<TabsContent value="models"'), dash.indexOf('<TabsContent value="heatseeker"'));
  assert.match(tab, /onConnect=\{\(\) => setSettingsOpen\(true\)\}/); assert.doesNotMatch(tab, /<SchwabRequiredNotice /);
  assert.match(read("client/src/components/ModelsPanel.tsx"), /\{onConnect && <ModelsConnectNotice onConnect=\{onConnect\} \/>\}/);
  assert.match(src, /Schwab feed is off\./); assert.match(src, /data-testid="button-reconnect-schwab">Reconnect</);
  // It judges the symbol on screen from the tab's own state and asks for nothing itself.
  const n = read("client/src/components/models/ModelsConnectNotice.tsx");
  assert.match(n, /const \{ symbol, data, isError \} = useModels\(\)/); assert.doesNotMatch(n, /useQuery|\/api\//);
  assert.match(read("client/src/components/models/modelsData.tsx"), /queryKey: \["\/api\/models", symbol, experimental\]/);
});

test("R-M12: Models leads to the random-walk map on Heatseeker, on every view, with a 44 px button", () => {
  const p = read("client/src/components/ModelsPanel.tsx"), dash = read("client/src/pages/dashboard.tsx");
  assert.match(dash, /<ModelsPanel onCustomizingChange=\{setWsArranging\} onOpenWalkMap=\{openHeatPath\} onConnect=\{\(\) => setSettingsOpen\(true\)\} \/>/);
  assert.match(dash, /const openHeatPath = \(\) => \{\s*requestReveal\("heatseeker", "odte-forward"/);
  const head = p.slice(p.indexOf("function ModelsHead("), p.indexOf("function ModelsHead(") + 900);
  assert.match(head, /\{onOpenWalkMap && <WalkMapLink onOpen=\{onOpenWalkMap\} \/>\}/);
  assert.match(p, /data-testid="models-open-walk-map"\s*className="flex min-h-\[44px\]/);
  assert.match(W.WALK_MAP_NAME, /Wiener/, "the name the owner looked for");
  assert.ok(wordCount(`${W.WALK_MAP_NAME} ${W.WALK_MAP_LINE} Open`) <= 20);
});

test("the words are true of every value: a pull that moved, not one that turned; a rise, not a move; no colour rule the rows break", () => {
  // The time-decay pull's change is the figure and whose options it counts; no cut-off set on another chain's dollars.
  assert.deepEqual(["Charm Lifting", "Charm Pressing"].map(W.sinceLastSessionWords), [null, null]);
  assert.equal(W.decayChangeLine(1.4, 0.2, "$SPX"), "time-decay pull changed by +$1.20 billion (S&P 500 options)");
  assert.equal(W.decayChangeLine(-0.1, 0.2, "SPY"), "time-decay pull changed by -$300 million (SPY options)");
  assert.equal(W.decayChangeLine(1, null, "$SPX"), null, "nothing to compare with: nothing said");
  assert.deepEqual((["positive", "negative"] as const).map(W.positionSlopeWords), ["moves up", "moves down"]);
  const p = read("client/src/components/ModelsPanel.tsx");
  assert.match(p, /If the price rises 1%, it changes by/); assert.doesNotMatch(p, /Red: above the price/);
  assert.deepEqual([W.signedDollars(-0.2, "M"), W.signedDollars(0, "M"), W.signedDollars(-0.001, "B"), W.signedDollars(-0.6, "M")], ["$0 million", "$0 million", "$0.00 billion", "-$1 million"], "nothing has no sign");
  // Each wall's size is kept; a level without one adds nothing, and none is made up.
  assert.equal(W.wallSizesLine([{ name: "CALL WALL", gex: 320_400_000 }, { name: "PUT WALL", gex: -90_000_000 }, { name: "PIN", gex: null }]), "Modelled hedging on each, for a 1% move: CALL WALL $320.4 million, PUT WALL $90.0 million.");
  assert.equal(W.wallSizesLine([{ name: "CALL WALL", gex: undefined }]), null);
  assert.match(p, /data-testid="models-wall-sizes"/);
});
