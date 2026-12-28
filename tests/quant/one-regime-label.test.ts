// One label everywhere (X3): the real components are drawn from one reply to /api/regime/headline and every place must
// print the same words, in every state and for missing, waiting and failed replies. Needs esbuild and react (both in the
// app's own packages); where they are not installed the drawing is skipped and the wiring checks below still run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { marketState, type MarketStateInputs } from "../../shared/marketState";
import { STRIP_LABELS, marketStateFace, stripRead } from "../../shared/stripRead";
import { predictTransition } from "../../server/regimePredictor";
import { SECTOR_FUNDS, readWashout } from "../../shared/washout";
import { CANARY_NAMES, canaryLine } from "../../shared/canaryWords";
import { CANARY_READ_WORDS } from "../../shared/regimeCompact";
import { HEDGING_MAP_WORDS } from "../../shared/greekPlain";
import { catchupTotalLine } from "../../shared/regimeCopy";
import { wordCount } from "../../shared/aiContext";

const ROOT = new URL("../../", import.meta.url).pathname;
const src = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const HOUSE = /\b(buy\w*|sell\w*|take\w*|will|target\w*|bias\w*)\b/i;
const require = createRequire(import.meta.url);
const tools = (() => { try { return { esbuild: require("esbuild"), react: require.resolve("react"), dom: require.resolve("react-dom/server") }; } catch { return null; } })();

type Reply = { data?: unknown; isError?: boolean };
let drawn: null | ((replies: Record<string, Reply>) => Record<string, string>) = null;

/** The places, bundled with a stand-in for react-query that answers from a table (the key's first part) and plain icons. */
async function draw(replies: Record<string, Reply>): Promise<Record<string, string>> {
  if (!drawn) {
    const entry = `
      import * as React from "react"; import { renderToStaticMarkup } from "react-dom/server";
      import RegimeHeadline from "@/components/RegimeHeadline"; import ShellFold from "@/components/ShellFold"; import TabHeadline from "@/components/TabHeadline";
      import WashoutCard from "@/components/regime/WashoutCard"; import RegimePredictPanel from "@/components/RegimePredictPanel"; import EdgeBriefing from "@/components/edgelab/EdgeBriefing"; import CanaryStrip from "@/components/CanaryStrip";
      export function run(replies) {
        globalThis.__replies = replies;
        const h = (C, p) => renderToStaticMarkup(React.createElement(C, p));
        const out = { strip: h(RegimeHeadline), fold: h(ShellFold, { children: null }), regime: h(WashoutCard), desk: h(RegimePredictPanel), edgelab: h(EdgeBriefing, {}), canary: h(CanaryStrip) };
        for (const tab of ["signals", "chart", "models", "heatseeker", "tradedesk", "regime", "cosmos"]) out["tab:" + tab] = h(TabHeadline, { tab });
        return out;
      }`;
    // Every icon name the app imports, each drawn as nothing.
    const icons = new Set<string>();
    for (const f of readdirSync(path.join(ROOT, "client/src"), { recursive: true }) as string[]) if (/\.tsx?$/.test(f))
      for (const m of src(`client/src/${f}`).matchAll(/import\s*(?:type\s*)?\{([^}]+)\}\s*from "lucide-react"/g)) for (const n of m[1].split(",")) { const k = n.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]; if (/^\w+$/.test(k)) icons.add(k); }
    const stand: Record<string, string> = {
      "@tanstack/react-query": `export const useQuery = (o) => { const r = (globalThis.__replies || {})[o.queryKey[0]] || {}; return { data: r.data, isError: !!r.isError, isLoading: r.data === undefined && !r.isError, isFetching: false, error: null, refetch() {} }; };
        export const useQueryClient = () => ({}); export const useMutation = () => ({ mutate() {} }); export class QueryClient { constructor() {} }`,
      "lucide-react": `const I = () => null; ${[...icons].map((n) => `export const ${n} = I;`).join(" ")}`,
    };
    const passthrough = `import * as React from "react"; const mk = (tag) => (p) => React.createElement(tag, { className: p.className, title: p.title, "data-testid": p["data-testid"], "data-card": p["data-card"] }, p.children);`;
    const built = await tools!.esbuild.build({
      stdin: { contents: entry, resolveDir: ROOT, loader: "tsx" }, bundle: true, write: false, format: "cjs", platform: "node", jsx: "automatic", logLevel: "silent",
      define: { "import.meta.env": "{}", "process.env.NODE_ENV": '"production"' },
      plugins: [{ name: "stand-ins", setup(b: any) {
        b.onResolve({ filter: /^(@tanstack\/react-query|lucide-react)$/ }, (a: any) => ({ path: a.path, namespace: "stand" }));
        b.onResolve({ filter: /^@\/components\/ui\// }, (a: any) => ({ path: a.path, namespace: "ui" }));
        b.onResolve({ filter: /^@\/(components\/DefineLevel|components\/EdgeInfo|hooks\/use-toast|lib\/queryClient|components\/MacroTicker)$/ }, (a: any) => ({ path: a.path, namespace: "quiet" }));
        b.onResolve({ filter: /^@(\/|shared\/)/ }, (a: any) => {
          const base = a.path.startsWith("@shared/") ? path.join(ROOT, "shared", a.path.slice(8)) : path.join(ROOT, "client/src", a.path.slice(2));
          for (const e of ["", ".ts", ".tsx", "/index.ts"]) { try { readFileSync(base + e); return { path: base + e }; } catch { /* next */ } }
          return { path: a.path, external: true };
        });
        b.onLoad({ filter: /.*/, namespace: "stand" }, (a: any) => ({ contents: stand[a.path], loader: "js", resolveDir: ROOT }));
        b.onLoad({ filter: /.*/, namespace: "ui" }, () => ({ contents: `${passthrough} export const Card = mk("div"), CardContent = mk("div"), CardHeader = mk("div"), CardTitle = mk("div"), Badge = mk("span"), Button = mk("button"), Skeleton = () => null, Input = () => null; export const Sheet = () => null, SheetContent = Sheet, SheetTitle = Sheet, SheetDescription = Sheet;`, loader: "tsx", resolveDir: ROOT }));
        b.onLoad({ filter: /.*/, namespace: "quiet" }, () => ({ contents: `module.exports = { __esModule: true, default: (p) => p.children ?? null, useMacroQuery: () => ({ isError: false }), NOT_LIVE_LABEL: {}, apiRequest() {}, useToast: () => ({ toast() {} }) };`, loader: "js", resolveDir: ROOT }));
      } }],
    });
    // Under the repo, so nothing is resolved from a shared folder; removed as soon as it is loaded.
    const dir = mkdtempSync(path.join(ROOT, ".one-label-"));
    try { writeFileSync(path.join(dir, "bundle.cjs"), built.outputFiles[0].text); const m = await import(pathToFileURL(path.join(dir, "bundle.cjs")).href); drawn = m.run ?? m.default.run; }
    finally { rmSync(dir, { recursive: true, force: true }); }
  }
  return drawn!(replies);
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const at = (html: string, id: string): string | null => { const m = new RegExp(`data-testid="${id}"[^>]*>([^<]*)<`).exec(html); return m ? m[1].replace(/&#x27;/g, "'") : null; };
const PLACES: Array<[string, string]> = [["strip", "regime-label"], ["regime", "market-state-label-regime"], ["desk", "market-state-label-desk"], ["edgelab", "market-state-label-edgelab"],
  ...["signals", "chart", "models", "heatseeker", "tradedesk", "regime"].map((t) => [`tab:${t}`, `market-state-label-${t}`] as [string, string])];

const base: MarketStateInputs = { vix9d: 18, vix: 20, vix3m: 22, vixChangePct: 0.5, termState: "contango", gexRegime: "short_gamma", gexShare: -0.2, gexTrend: "flat", week: { pct: 0.4, through: "2026-12-24" } };
const CASES: Record<string, Partial<MarketStateInputs>> = {
  vol_expansion: { termState: "backwardation", vixChangePct: 6 }, sharp_fall: { week: { pct: -8.6, through: "2026-12-24" } },
  gamma_squeeze: { gexRegime: "long_gamma", gexShare: 0.4, gexTrend: "rising", vixChangePct: -3 }, pinning: { gexRegime: "long_gamma", gexShare: 0.2 },
  mean_reversion: { vixChangePct: -3 }, trend_continuation: { gexTrend: "rising", vixChangePct: 2 }, neutral: {}, unavailable: { vixChangePct: null },
};
// The scored model says "strong trend" here, whatever the market state is: it must not reach any place's label.
const predict = predictTransition({ audit: { gammaZone: "y-", spot: 5990, gammaFlip: 6100, mainPivot: 6000, scenarioTargets: { oneDayEM: 40 } }, spot: 5990, nowMs: Date.parse("2026-11-06T16:30:00Z") });
const common = (tabLine = "Whale flow: 3 prints.") => ({
  "/api/headline": { data: { tone: "neutral", topLine: tabLine, subLine: "", bullets: [], asOf: 1, whatThisIs: "" } },
  "/api/regime/predict": { data: { ...predict, status: "ready" } },
});

test("every place prints the same label for the same inputs, in all eight states", { skip: tools ? false : "esbuild and react are not installed here" }, async () => {
  assert.deepEqual(Object.keys(CASES).sort(), Object.keys(STRIP_LABELS).sort(), "every state is drawn");
  for (const [want, o] of Object.entries(CASES)) {
    const inputs = { ...base, ...o }, s = marketState(inputs);
    assert.equal(s.key, want);
    const out = await draw({ ...common(), "/api/regime/headline": { data: { regime: s.key, tier: s.tier, inputs, asOf: Date.now() } } });
    for (const [place, id] of PLACES) assert.equal(at(out[place], id), STRIP_LABELS[s.key], `${want}: ${place}`);
    assert.ok(text(out.fold).includes(STRIP_LABELS[s.key]), `${want}: the folded line`);
    for (const [other, label] of Object.entries(STRIP_LABELS)) if (other !== want) for (const [place] of PLACES) assert.ok(!text(out[place]).includes(label), `${want}: ${place} also says ${label}`);
    // Tabs that read no market print none, and the desk card's face names no second state and shows no hand-set number.
    assert.doesNotMatch(out["tab:cosmos"], /market-state/);
    assert.doesNotMatch(text(out.desk), /Strong Trend|strong trend|\d+\s*(\/|of )\s*100/);
  }
});

test("waiting and failed replies read the same everywhere too, and a failed refresh never shows the last label", { skip: tools ? false : "esbuild and react are not installed here" }, async () => {
  const wait = await draw(common());
  const last = { regime: "pinning", tier: "neutral", inputs: base, asOf: 1 };
  const failed = await draw({ ...common(), "/api/regime/headline": { data: last, isError: true } });
  for (const [place, id] of PLACES.filter(([p]) => p !== "strip")) {
    assert.equal(at(wait[place], id), "Being read", place);
    assert.equal(at(failed[place], id), "Not read", place);
  }
  for (const [place, html] of Object.entries(failed)) assert.ok(!text(html).includes(STRIP_LABELS.pinning), place);
  assert.match(text(failed.strip), /unavailable/); assert.match(text(failed.fold), /regime unavailable/);
});

test("the Regime card and the early-warning card as drawn: within 40 words, plain, the washout count beside its n", { skip: tools ? false : "esbuild and react are not installed here" }, async () => {
  const none = readWashout({}, "2026-12-24", "2026-12-23");
  const headline = { data: { regime: "gamma_squeeze", tier: "bullish", inputs: base, asOf: 1 } };
  const asOf = Date.parse("2026-12-24T21:10:00Z");
  const drawnNone = await draw({ ...common(), "/api/regime/headline": headline, "/api/regime/washout": { data: { ...none, asOf } } });
  assert.equal(at(drawnNone.regime, "washout-word"), "Not read");
  assert.match(text(drawnNone.regime), /SPY's daily closes have not come back from Schwab\. After earlier washouts: no record yet\./);
  const record = { episodes: [], n: 9, up5: 4, up20: 7, open: null, checked: 450, unchecked: 0, from: "2025-01-02", to: "2026-12-23", allN: 430, allUp20: 280 };
  const canaries = Object.keys(CANARY_NAMES).map((id, k) => ({ id, label: `${id} (X/Y)`, value: k < 2 ? null : 1.2345, d1Pct: k < 2 ? null : -1.2, z: -1.6, riskOffZ: k < 2 ? null : 1.6, status: k < 2 ? "no_data" : "risk_off", diverging: k >= 2, weight: 1, note: "" }));
  for (const read of Object.keys(CANARY_READ_WORDS)) {
    const out = await draw({ ...common(), "/api/regime/headline": headline,
      "/api/regime/washout": { data: { ...none, asOf, state: "partly", reason: null, through: "2026-12-23", behind: true, unread: [], low: SECTOR_FUNDS.slice(0, 7), high: ["XLU"], from20: -6, from50: -8.2, from200: null, record } },
      "/api/canary": { data: { asOf: "2026-12-24T21:10:00Z", marketSession: false, spy: { d1Pct: 0.3, z: 0.2 }, composite: 2.1, read, headline: "x", canaries } } });
    for (const [name, html] of [["washout", out.regime], ["canary", out.canary]] as const) {
      const t = text(html);
      assert.ok(wordCount(t) <= 40, `${name} ${read}: ${wordCount(t)} words: ${t}`);
      assert.doesNotMatch(t, HOUSE); assert.doesNotMatch(t, /σ|composite|chirp|canary|risk-off|\bz\b/i, t);
    }
    assert.match(text(out.regime), /Higher 20 sessions after earlier washouts: 7 of 9\. few cases/);
  }
});

test("wiring: one key, one set of rules, one table of labels", () => {
  assert.match(src("client/src/components/MarketStateLabel.tsx"), /export const MARKET_STATE_KEY = \["\/api\/regime\/headline"\] as const;/);
  for (const f of ["RegimeHeadline", "ShellFold"]) assert.match(src(`client/src/components/${f}.tsx`), /queryKey: \["\/api\/regime\/headline"\], ?\s*refetchInterval: 60_000,[^\n]*\s*staleTime: 30_000/);
  for (const [f, re] of [["regime/WashoutCard", /useMarketState\(\)/], ["edgelab/EdgeBriefing", /<MarketStateLabel place="edgelab" \/>/], ["TabHeadline", /useMarketState\(market\)/], ["RegimePredictPanel", /<MarketStateLabel place="desk" \/>/]] as const) assert.match(src(`client/src/components/${f}.tsx`), re, f);
  // The labels are written in one file only.
  for (const f of ["server/routes.ts", "server/headline.ts", "client/src/components/RegimeHeadline.tsx", "client/src/components/TabHeadline.tsx", "client/src/components/edgelab/EdgeBriefing.tsx", "client/src/components/regime/WashoutCard.tsx"])
    for (const l of Object.values(STRIP_LABELS)) if (l !== "Not read") assert.ok(!src(f).includes(l), `${f}: ${l}`);
  assert.equal(marketStateFace({ data: { regime: "neutral", inputs: base } }).label, STRIP_LABELS.neutral);
  // The washout check is the first thing on Regime and does not wait for the rotation read.
  assert.match(src("client/src/components/RegimePanel.tsx"), /<WashoutCard \/><\/ErrorBoundary>\s*<RotationRead \/>/);
});

test("the early-warning sentence says SPY is lower only when it was measured lower", () => {
  const i = { stressed: ["crude"], warning: [], composite: 1.8, spyFloor: -0.3, watch: 1.7, calm: -1.7 };
  const line = (o: object) => canaryLine({ ...i, read: "canaries_chirping", spyMove: null, ...o } as any);
  assert.equal(line({}), "Stress is showing in oil. SPY was not read, so the two are not compared.");
  assert.equal(line({ spyMove: -0.31 }), "Stress is showing in oil. SPY is lower too.");
  assert.equal(line({ spyMove: -0.3, stressed: [] }), "No single market is under stress, but the six together are past the watch line. SPY is flat or up.");
  assert.equal(line({ read: "alarm", stressed: ["credit", "crude"], spyMove: 1 }), "2 of 6 markets are under stress while SPY is flat or up: junk bonds against Treasuries and oil.");
  assert.equal(line({ read: "divergence", warning: ["gold"], spyMove: 1 }), "Gold is under stress while SPY is flat or up.");
  assert.match(line({ read: "no_data" }), /^Not read: fewer than 3 of the 6/);
  assert.doesNotMatch(src("server/canary.ts"), /chirping —|confirming lower too/);
});

test("hand-set numbers are behind a tap with what builds them, and never called a probability; the map's codes are explained", () => {
  const p = src("client/src/components/RegimePanel.tsx"), d = src("client/src/components/RegimePredictPanel.tsx");
  assert.doesNotMatch(p, /catchupScore\}\/100|catch-up \{c\.catchupScore\}|>\s*\{t\.conviction\}\s*</);
  assert.match(p, /data-testid=\{`theme-rank-\$\{tone\}-\$\{i\}`\}>[\s\S]{0,260}Rank \{t\.conviction\} of 100: up to 60 points/);
  const why = d.indexOf("{showWhy && (");
  for (const x of ["<CandidateRow key", "Read strength {conf} of 100", "{top3.map("]) assert.ok(d.indexOf(x) > why, `${x} is behind the tap`);
  for (const code of ["GEX", "Vanna", "Charm", "Vomma", "Zomma", "2.5D", "per-date"]) assert.ok(HEDGING_MAP_WORDS.some((l) => l.includes(code)), code);
  assert.doesNotMatch(HEDGING_MAP_WORDS.join(" "), HOUSE);
  assert.match(src("client/src/workspace/registry.tsx"), /"thermal-heatmap": panel\(\(\) => import\("@\/components\/regime\/HedgingMap"\)\)/);
});

test("batch 2: every laggard's score has a tap, all the regimes' scores are listed, and the rule text gives its share lines", () => {
  const p = src("client/src/components/RegimePanel.tsx"), d = src("client/src/components/RegimePredictPanel.tsx");
  assert.match(p, /\{tone === "laggard" && <CatchupPoints c=\{c\}/, "on every laggard row, candidate or not");
  assert.equal(p.match(/<CatchupPoints /g)?.length, 2); assert.match(p, /\$\{top\.length\} of \$\{flagged\.length\}/, "a seventh candidate is counted");
  assert.equal(catchupTotalLine(54), "Total 54 of 100: under the 55 a catch-up candidate needs. The points are hand-set and not checked against what followed.");
  assert.match(catchupTotalLine(55), /^Total 55 of 100: a catch-up candidate, from 55\./);
  assert.match(d, /Scores for all \{data\.candidates\.length\} regimes[^\n]*data\.candidates\.map/); assert.doesNotMatch(d, /together make 100/);
  const i = { vix: 15, vixChangePct: 0, gexRegime: "long_gamma", gexShare: 0.3 } as any;
  assert.match(stripRead("pinning", i).rule, /leaning against moves \(more than 15% net\), the usual VIX curve/);
  assert.match(stripRead("gamma_squeeze", i).rule, /leaning strongly against moves \(more than 25% net\), SPX/);
});

test("batch 2: the map's words are copied for AI under a title the tab expects, and the warming card keeps one title line", () => {
  const m = src("client/src/components/regime/HedgingMap.tsx"), d = src("client/src/pages/dashboard.tsx"), scan = src("tests/ux/phone-layout-scan.mjs"), r = src("client/src/components/RegimePredictPanel.tsx");
  assert.match(m, /ai=\{\{ title: "What the hedging map's codes mean"/);
  for (const [id, title] of [["regime-map-words", "What the hedging map's codes mean"], ["regime-washout", "Market state and washout check"]]) {
    assert.ok(d.includes(`{ id: "${id}", title: "${title}"`), `${id} is named when it is not drawn`); assert.ok(scan.includes(`"${id}": /^## ${title}$/m`), `${id} is looked for in the copied text`);
  }
  const w = r.slice(r.indexOf('data-testid="card-regime-predict-warming"'), r.indexOf("samples build as the regime sampler runs"));
  assert.match(w, />Dealer hedging score: warming up<\/span>/); assert.doesNotMatch(w, /MarketStateLabel place|<p className="text-sm text-muted-foreground">/);
});
