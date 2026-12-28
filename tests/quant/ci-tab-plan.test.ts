// The CI plan (.github/ci/tab-plan.mjs): which tabs a feature-branch push sweeps, and the shards that run every
// check. A wrong map would skip a tab that changed, so each way it can go wrong plans the full sweep instead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const repo = new URL("../../", import.meta.url).pathname;
const plan = await import(new URL("../../.github/ci/tab-plan.mjs", import.meta.url).href);
const src = (p: string) => readFileSync(path.join(repo, p), "utf8");

// A copy of the client and shared code to change, so each case plans against a tree that differs in one way.
function tree(edit: (root: string) => void): string {
  const root = mkdtempSync(path.join(tmpdir(), "tab-plan-"));
  mkdirSync(path.join(root, "client"), { recursive: true });
  cpSync(path.join(repo, "client/src"), path.join(root, "client/src"), { recursive: true });
  cpSync(path.join(repo, "shared"), path.join(root, "shared"), { recursive: true });
  mkdirSync(path.join(root, "server"), { recursive: true });
  edit(root);
  return root;
}
const write = (root: string, f: string, text: string) => { mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); writeFileSync(path.join(root, f), text); };
const prepend = (root: string, f: string, text: string) => write(root, f, text + readFileSync(path.join(root, f), "utf8"));

test("every tab root resolves and is drawn only inside its own tab's section of the dashboard", () => {
  assert.deepEqual(plan.rootProblems(repo), []);
  const p = plan.planFor(["client/src/components/CosmosPanel.tsx"], repo);
  assert.equal(p.full, false);
  assert.deepEqual(p.tabs, ["cosmos"]);
});

test("a root drawn in another tab's section plans the full sweep (GexChart, a Signals root, put in Regime)", () => {
  const root = tree((r) => {
    const f = path.join(r, "client/src/pages/dashboard.tsx");
    const s = readFileSync(f, "utf8");
    const anchor = '<WidgetStack tab="regime" defaults={["regime-panel", "canary", "thermal-heatmap", "order-flow"]} lead={<AiContextButton testId="ai-context-copy-regime" />} onEditingChange={setWsArranging} />';
    assert.ok(s.includes(anchor), "the Regime section's widget stack is where the test puts the chart");
    writeFileSync(f, s.replace(anchor, `${anchor}\n            <GexChart />`));
  });
  try {
    assert.match(plan.rootProblems(root).join("\n"), /draws <GexChart> .* in the regime tab/);
    const p = plan.planFor(["client/src/components/GexChart.tsx"], root);
    assert.equal(p.full, true);
    assert.equal(p.tabs.length, 13);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// The reviewer's adversarial dashboards (2026-12-08): each places a Signals root (GexChart, TodayCard) where the
// section reading cannot tell which single tab shows it, so a diff to that root must plan the full sweep.
const REGIME = '<WidgetStack tab="regime" defaults={["regime-panel", "canary", "thermal-heatmap", "order-flow"]} lead={<AiContextButton testId="ai-context-copy-regime" />} onEditingChange={setWsArranging} />';
const SHELL = "          {/* ── Outlook tab (lazy)"; // between the tab sections: the shell
const inRegime = (snip: string) => (s: string) => s.replace(REGIME, `${REGIME}\n${snip}`);
const atShell = (snip: string) => (s: string) => s.replace(SHELL, `${snip}\n${SHELL}`);
const ADVERSARIAL: Record<string, (s: string) => string> = {
  "an alias, const GexAlias = GexChart, drawn in Regime": (s) => inRegime("            <GexAlias />")(s.replace("const BreadthCard = lazy", "const GexAlias = GexChart;\nconst BreadthCard = lazy")),
  "a prop, component={GexChart}, in Regime": (s) => inRegime("            <Render component={GexChart} />")(s + "\nfunction Render({ component: C }: any) { return <C />; }\n"),
  "createElement(GexChart) in Regime": inRegime("            {createElement(GexChart)}"),
  "drawn in Signals and in Regime": inRegime("            <GexChart />"),
  "a multi-line ternary across Signals and Regime": atShell(`          {activeTab === "signals" ? (
            <TodayCard />
          ) : activeTab === "regime" ? (
            <GexChart />
          ) : null}`),
  "the inverted &&: activeTab !== signals && (...)": atShell(`          {activeTab !== "signals" && (
            <GexChart />
          )}`),
  "the inverted hidden: hidden={activeTab === signals}": atShell(`          <div hidden={activeTab === "signals"}>
            <GexChart />
          </div>`),
  "an or: (signals || regime) && (...)": atShell(`          {(activeTab === "signals" || activeTab === "regime") && (
            <GexChart />
          )}`),
  "a ternary's else branch: signals ? null : (...)": atShell(`          {activeTab === "signals" ? null : (
            <GexChart />
          )}`),
  "one line in the shell: {activeTab === regime && <GexChart />}": atShell(`          {activeTab === "regime" && <GexChart />}`),
  "JSX kept in a variable, drawn in Regime": (s) => inRegime("            {gexEl}")(s.replace("  const { activeTab, setActiveTab } = useTickers();", "  const { activeTab, setActiveTab } = useTickers();\n  const gexEl = <GexChart />;")),
  // Second review (adv3): what the comment and string blanking, the tag and the name patterns could miss.
  "C: a tag split over lines, <GexChart then its props, in Regime": inRegime("            <GexChart\n              compact\n            />"),
  "D: accept=\"image/*\" before the tag, in Regime": inRegime('            <input type="file" accept="image/*" />\n            <GexChart />'),
  "E: an odd double quote in JSX text, 13\" iPad, then the tag": inRegime('            <span>13" iPad</span> <GexChart size="sm" />'),
  "F: a backtick in JSX text, then the tag lines later": inRegime("            <p>Press ` to toggle</p>\n            <GexChart />"),
  "G: // in JSX text before the tag on the same line": inRegime("            <span>a // b</span><GexChart />"),
  "H: a namespace import, import * as GexNS": (s) => inRegime("            <GexNS.default />")(s.replace("const GexChart = lazy", 'import * as GexNS from "@/components/GexChart";\nconst GexChart = lazy')),
  "J: an alias split over lines, const G2 =\\n  GexChart;": (s) => inRegime("            <G2 />")(s.replace("const BreadthCard = lazy", "const G2 =\n  GexChart;\nconst BreadthCard = lazy")),
  "K: a multi-line array [\\n  GexChart,\\n] mapped in Regime": (s) => inRegime("            {PANELS.map((P, i) => <P key={i} />)}")(s.replace("const BreadthCard = lazy", "const PANELS = [\n  GexChart,\n  CanaryStrip,\n];\nconst BreadthCard = lazy")),
};
for (const [name, edit] of Object.entries(ADVERSARIAL)) {
  test(`a root the section reading cannot place plans the full sweep: ${name}`, () => {
    const root = tree((r) => {
      const f = path.join(r, "client/src/pages/dashboard.tsx");
      const s = readFileSync(f, "utf8");
      assert.ok(s.includes(REGIME) && s.includes(SHELL), "the anchors the cases are written against");
      const out = edit(s);
      assert.notEqual(out, s, "the case changed the dashboard");
      writeFileSync(f, out);
    });
    try {
      assert.ok(plan.rootProblems(root).length > 0);
      for (const f of ["client/src/components/GexChart.tsx", "client/src/components/TodayCard.tsx"]) assert.equal(plan.planFor([f], root).full, true, f);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
}

test("a helper imported by name from a root module and called in the shell plans the full sweep", () => {
  const root = tree((r) => {
    const f = path.join(r, "client/src/pages/dashboard.tsx");
    let s = readFileSync(f, "utf8");
    const imp = 'import TodayCard from "@/components/TodayCard";';
    assert.ok(s.includes(imp));
    s = s.replace(imp, 'import TodayCard, { todayBadge } from "@/components/TodayCard";')
      .replace("  const { activeTab, setActiveTab } = useTickers();", "  const { activeTab, setActiveTab } = useTickers();\n  const badge = todayBadge();\n  todayBadge();");
    writeFileSync(f, s);
    const t = path.join(r, "client/src/components/TodayCard.tsx");
    writeFileSync(t, readFileSync(t, "utf8") + '\nexport function todayBadge() { return "x"; }\n');
  });
  try {
    assert.match(plan.rootProblems(root).join("\n"), /names todayBadge .* outside a JSX tag/);
    assert.equal(plan.planFor(["client/src/components/TodayCard.tsx"], root).full, true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a tab root that no longer resolves plans the full sweep", () => {
  const root = tree((r) => rmSync(path.join(r, "client/src/components/NewsPanel.tsx")));
  try {
    assert.match(plan.rootProblems(root).join("\n"), /NewsPanel \(news\) does not resolve/);
    assert.equal(plan.planFor(["client/src/components/CosmosPanel.tsx"], root).full, true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a .js specifier names the .ts source: shared code the server imports that way plans the full sweep", () => {
  const add = (r: string) => {
    write(r, "shared/ciPlanProbe.ts", "export const probe = 1;\n");
    prepend(r, "client/src/components/CosmosPanel.tsx", 'import { probe } from "@shared/ciPlanProbe.js";\n');
  };
  const clientOnly = tree(add);
  const withServer = tree((r) => { add(r); write(r, "server/routes.ts", 'import { probe } from "../shared/ciPlanProbe.js";\nexport const x = probe;\n'); });
  try {
    assert.deepEqual(plan.planFor(["shared/ciPlanProbe.ts"], clientOnly).tabs, ["cosmos"], "reached from Cosmos through the .js name");
    const p = plan.planFor(["shared/ciPlanProbe.ts"], withServer);
    assert.equal(p.full, true);
    assert.match(p.why.join("\n"), /server or a scan also uses/);
  } finally { for (const r of [clientOnly, withServer]) rmSync(r, { recursive: true, force: true }); }
});

test("a plain stylesheet plans the full sweep wherever it is imported; a CSS module does not", () => {
  const root = tree((r) => {
    write(r, "client/src/components/cosmos-extra.css", ".x { color: red; }\n");
    write(r, "client/src/components/cosmos.module.css", ".y { color: blue; }\n");
    prepend(r, "client/src/components/CosmosPanel.tsx", 'import "./cosmos-extra.css";\nimport s from "./cosmos.module.css";\n');
  });
  try {
    const p = plan.planFor(["client/src/components/cosmos-extra.css"], root);
    assert.equal(p.full, true);
    assert.match(p.why.join("\n"), /global stylesheet/);
    assert.deepEqual(plan.planFor(["client/src/components/cosmos.module.css"], root).tabs, ["cosmos"]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("docs and unit tests touch no tab; the workflow, the server and the scans plan the full sweep", () => {
  assert.deepEqual(plan.planFor(["docs/NEXT_STEPS.md", "tests/quant/ci-tab-plan.test.ts"], repo).tabs, []);
  for (const f of [".github/workflows/quant-fixes.yml", "server/routes.ts", "tests/ux/phone-layout-scan.mjs", "client/src/index.css", "client/src/components/ui/card.tsx"]) {
    assert.equal(plan.planFor([f], repo).full, true, f);
  }
});

test("the full-sweep shards run every check: every demo part, every scan part, the API checks, chart levels and all UX viewports", () => {
  const full = plan.shardsFor(plan.TABS);
  const list = (k: string) => new Set(full.flatMap((s: Record<string, string>) => (s[k] ? s[k].split(",") : [])));
  const flag = (k: string) => full.filter((s: Record<string, string>) => s[k] === "1").length;
  // Demo parts: the workflow's own list of parts.
  const wf = src(".github/workflows/quant-fixes.yml");
  const demoKnown = JSON.parse(wf.match(/if \(!(\[[^\]]+\])\.includes\(x\)\) console\.log\("FAIL unknown demo part "/)![1]);
  assert.deepEqual([...list("demo_parts")].sort(), [...demoKnown].sort());
  for (const p of ["features", "glass", "edges", "bare:390", "bare:768", "bare:1232"]) assert.ok(list("demo_parts").has(p), p);
  // Scan parts: the scan's own list, so a new part fails here until a shard runs it.
  const scanKnown = JSON.parse(src("tests/ux/phone-layout-scan.mjs").match(/const KNOWN_PARTS = (\[[^\]]+\]);/)![1]);
  assert.deepEqual([...list("scan_parts")].sort(), [...scanKnown].sort());
  for (const p of ["A", "A2", "A3", "B", "C", "C2", "C3", "C4", "C5", "C6", "D", "E", "F", "G", "W", "W2", "W3", "W4", "W5", "W6", "W7", "W8", "W9", "W9W", "W10", "W11", "H", "I", "X", "R1", "R", "R2", "O", "S"]) assert.ok(list("scan_parts").has(p), p);
  // UX viewports: the audit's own list.
  const uxKnown = [...src("tests/ux/ux-audit.mjs").matchAll(/\{ name: "([\w-]+)", width:/g)].map((m) => m[1]);
  assert.equal(uxKnown.length, 7);
  assert.deepEqual([...list("ux_viewports")].sort(), [...uxKnown].sort());
  assert.equal(flag("smoke"), 1, "the demo API checks run once");
  assert.equal(flag("chart_levels"), 1, "the chart levels run once");
  assert.equal(flag("desktop_shots"), 1, "the desktop screenshots run once");
  // The base build (the before count) is served exactly where a word-budget part runs: Part C (Heatseeker),
  // Part C2 (Signals, #351), Part C3 (Outlook) and Part C5 (Regime); and for Part W3, which measures the Chart tab's
  // default against it (HMDI-3 part 2: the default as before), Part W5, which measures the Models tab's (part 3), and
  // Part W7, which measures the Heatseeker tab's (part 4), and Part W8, which measures the Trade Desk tab's (part 5).
  // Part X is served it only when the glass itself changed (below).
  // Part W11 (flow you can read) takes its before pictures from it.
  for (const s of full) assert.equal(s.base_demo === "1", (s.scan_parts ?? "").split(",").some((x: string) => ["C", "C2", "C3", "C5", "W3", "W5", "W7", "W8", "W11"].includes(x)), `${s.shard} base_demo`);
  // Every part runs in exactly one shard.
  for (const k of ["demo_parts", "scan_parts", "ux_viewports"]) {
    const all = full.flatMap((s: Record<string, string>) => (s[k] ? s[k].split(",") : []));
    assert.equal(all.length, new Set(all).size, `${k} run once each`);
  }
  for (const s of full) assert.ok(s.kind === "demo" || s.kind === "ux", `${s.shard} kind ${s.kind}`);
  for (const s of plan.shardsFor([])) assert.ok(s.kind === "demo" || s.kind === "ux", `${s.shard} kind ${s.kind}`);
  for (const s of full) for (const k of ["scan_tabs", "ux_tabs"]) if (s[k]) assert.equal(s[k], plan.TABS.join(","), `${s.shard} ${k}`);
});

test("a targeted plan with no tab touched still runs every check that is not a tab sweep", () => {
  const none = plan.shardsFor([]);
  const parts = (k: string) => new Set(none.flatMap((s: Record<string, string>) => (s[k] ? s[k].split(",") : [])));
  for (const p of ["features", "glass", "edges", "bare:390", "bare:768", "bare:1232"]) assert.ok(parts("demo_parts").has(p), p);
  for (const p of ["A", "A2", "A3", "C", "C2", "C3", "C4", "C5", "C6", "D", "E", "F", "G", "W", "H", "I"]) assert.ok(parts("scan_parts").has(p), p);
  assert.ok(!parts("scan_parts").has("B"));
  assert.equal(parts("ux_viewports").size, 0);
  assert.equal(none.filter((s: Record<string, string>) => s.smoke === "1").length, 1);
  assert.equal(none.filter((s: Record<string, string>) => s.chart_levels === "1").length, 1);
});

test("Part C6 (the Chart tab's Active Flow section) has its own shard and its workflow guards", () => {
  const full = plan.shardsFor(plan.TABS);
  const f = full.filter((s: Record<string, string>) => (s.scan_parts ?? "").split(",").includes("C6"));
  assert.equal(f.length, 1);
  assert.equal(f[0].shard, "phone-chart-flow");
  assert.equal(f[0].scan_parts, "C6", "on its own runner");
  assert.equal(f[0].base_demo, "", "a new section: no before count");
  assert.ok(plan.shardsFor([]).some((s: Record<string, string>) => s.shard === "phone-chart-flow"), "runs on every push, whatever the diff");
  const wf = src(".github/workflows/quant-fixes.yml");
  assert.match(wf, /case ",\$SCAN_PARTS," in \*,C6,\*\)/);
  for (const g of ["chart active flow at 390px (", "chart active flow at 1232px (", "chart active flow card chart-flow-", "chart active flow sample rows at 390px", "chart active flow Copy for AI at 390px"]) {
    assert.ok(wf.includes(g), `workflow guard: ${g}`);
  }
  const scan = src("tests/ux/phone-layout-scan.mjs");
  for (const g of ["chart active flow at ${vp.width}px (${st})", "chart active flow card ${id} at", "chart active flow sample rows at ${vp.width}px", "chart active flow Copy for AI at ${vp.width}px"]) assert.ok(scan.includes(g), `scan prints: ${g}`);
  // The structures card replaced "Spreads still open" (flow you can read).
  assert.match(scan, /const FLOW_CARDS = \["chart-flow-alerts", "chart-flow-whales", "chart-flow-structures", "chart-flow-darkpool"\];/);
});

// Part H (Heatseeker in the session, 2026-12-14) measures on a sample server whose clock is moved into the session
// (BATCAVE_DEMO_CLOCK): it runs on its own runner, alone, and no other shard's server moves its clock.
test("Part H runs alone on its own shard, the only one whose sample server's clock is moved into the session", () => {
  for (const tabs of [plan.TABS, []]) {
    const shards = plan.shardsFor(tabs);
    const e = shards.filter((s: Record<string, string>) => (s.scan_parts ?? "").split(",").includes("H"));
    assert.equal(e.length, 1);
    assert.equal(e[0].shard, "phone-heatseeker-perf");
    assert.equal(e[0].kind, "demo");
    assert.equal(e[0].scan_parts, "H");
    assert.equal(e[0].demo_parts, "");
    assert.equal(e[0].smoke, "");
    assert.match(e[0].demo_clock, /^(9:3\d|9:[45]\d|1[0-5]:[0-5]\d)$/);
    for (const s of shards) if (s !== e[0]) assert.equal(s.demo_clock, "", `${s.shard} demo_clock`);
  }
  const wf = src(".github/workflows/quant-fixes.yml");
  assert.match(wf, /DEMO_CLOCK: \$\{\{ matrix\.demo_clock \}\}/);
  assert.match(wf, /BATCAVE_EDITION=demo BATCAVE_DEMO_CLOCK="\$DEMO_CLOCK" RUN_CLOCK_HOLD_FILE="\$HOLD_FILE" PULSE_ML_AUTOSTART=0 node \$NODE_CLOCK dist\/index\.cjs > "\$DEMO_LOG"/);
  assert.match(wf, /case ",\$SCAN_PARTS," in \*,H,\*\)/);
  assert.match(wf, /grep -q 'heatseeker tab click to Trade Desk at 390px in session' "\$SCAN_LOG"/);
  assert.match(wf, /grep -q 'heatseeker tab click back from Trade Desk at 390px in session' "\$SCAN_LOG"/);
  assert.match(wf, /grep -q 'heatseeker in session at 390px, every section open' "\$SCAN_LOG"/);
  assert.match(wf, /grep -q 'heatseeker in session at 390px, scrolled to the live section' "\$SCAN_LOG"/);
  assert.match(wf, /grep -q 'heatseeker embedded twice on a Workspace board at 1024px in session' "\$SCAN_LOG"/);
  const scan = src("tests/ux/phone-layout-scan.mjs");
  assert.ok(scan.includes("heatseeker embedded twice on a Workspace board at ${HEAT_BOARD.width}px in session"), "the scan prints the line the workflow checks");
});

// Part I (HMDI-4, the price chart's overlays and the flow row menus) has its own shard on every push, and the workflow
// checks that each of its lines ran; the scan prints them.
test("Part I (chart overlays and flow row menus) has its own shard and its workflow guards", () => {
  for (const tabs of [plan.TABS, []]) {
    const f = plan.shardsFor(tabs).filter((s: Record<string, string>) => (s.scan_parts ?? "").split(",").includes("I"));
    assert.equal(f.length, 1);
    assert.equal(f[0].shard, "phone-overlays");
    assert.equal(f[0].scan_parts, "I", "on its own runner");
    assert.equal(f[0].kind, "demo");
    assert.equal(f[0].base_demo, "", "new: no before count");
  }
  const wf = src(".github/workflows/quant-fixes.yml");
  assert.match(wf, /case ",\$SCAN_PARTS," in \*,I,\*\)/);
  const scan = src("tests/ux/phone-layout-scan.mjs");
  assert.ok(wf.includes("for w in 390 1232; do for l in"), "both widths");
  for (const l of ["chart overlays at ${w}px:", "chart overlays Details at ${w}px:", "chart overlays toggle at ${w}px:", "flow row menu on the Chart tab at ${w}px:", "workspace price chart overlays at ${w}px:", "workspace overlays and row menu at ${w}px:"]) {
    assert.ok(wf.includes(`"${l}"`), `workflow guard: ${l}`);
  }
  for (const l of ["chart overlays at ${width}px", "chart overlays Details at ${width}px:", "chart overlays toggle at ${width}px:", "flow row menu on the Chart tab at ${width}px:", "workspace price chart overlays at ${width}px:", "workspace overlays and row menu at ${width}px"]) {
    assert.ok(scan.includes(l), `scan prints: ${l}`);
  }
});

test("the phone scan refuses a part it does not know", () => {
  const scan = src("tests/ux/phone-layout-scan.mjs");
  // Part E (the Alerts sheet) has its own shard, and the workflow checks that each of its lines ran.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-alerts" && x.scan_parts === "E"));
  // Part F (the Models Game plan, the plan scorecard and the paste box) has its own shard too.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-models-plan" && x.scan_parts === "F"));
  // Part W (the Workspace presets) has its own shard, and the workflow checks that each of its lines ran.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-workspace" && x.scan_parts === "W"));
  // Part W2 (Customize on the fixed tabs, HMDI-3) has its own shard, and the workflow checks that each of its lines ran.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-customize" && x.scan_parts === "W2"));
  // Part W3 (Customize on the Chart tab, HMDI-3 part 2) has its own shard too.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-customize-chart" && x.scan_parts === "W3"));
  assert.ok(scan.includes('const KNOWN_PARTS = ["A", "A2", "A3", "B", "C", "C2", "C3", "C4", "C5", "C6", "D", "E", "F", "G", "W", "W2", "W3", "W4", "W5", "W6", "W7", "W8", "W9", "W9W", "W10", "W11", "H", "I", "X", "R1", "R", "R2", "O", "S"];'), "W3, W4, W5, W6, W7, W8, W9, W9W, W10, W11 and X are known parts");
  // W5 (Customize on the Models tab, HMDI-3 part 3) has its own shard with the base build served, like W3.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-customize-models" && x.scan_parts === "W5" && x.base_demo === "1"));
  const wf = src(".github/workflows/quant-fixes.yml");
  // W4 (every tab on every screen, HMDI-5): its own shard, measured on the head alone; the workflow checks one line for
  // every tab and width, each safe-area device and the total.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-wide" && x.scan_parts === "W4" && !x.base_demo));
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,W4,*)"), "the workflow checks the W4 lines");
  assert.ok(wf.includes("for w in 390 768 834 1024 1180 1280 1366 1440 1920 2560; do for t in signals workspace outlook chart models models-week heatseeker tradedesk regime cosmos news takefive edgelab crypto; do"), "every tab at the ten widths");
  assert.ok(wf.includes('grep -q "wide fit $t at ${w}px:"'), "one line per tab and width");
  assert.ok(wf.includes("'wide fit, all tabs and widths:'"), "the W4 total");
  assert.ok(wf.includes('grep -q "wide fit $t, every section open, at ${w}px:"') && wf.includes("for w in 1920 2560; do for t in signals outlook chart models heatseeker tradedesk regime; do"), "every Customize tab with its sections open on the wide tier");
  assert.ok(wf.includes("'wide fit collapsed card at 1920px:'") && scan.includes("wide fit collapsed card at 1920px:") && scan.includes("wide fit ${view}, every section open, at ${width}px:"), "the collapsed card line and the open-section lines");
  assert.ok(scan.includes('const W4_OPEN_TABS = ["signals", "outlook", "chart", "models", "heatseeker", "tradedesk", "regime"];') && scan.includes("const W4_CHART_TEXT = 20, W4_ROW_RATIO = 0.6;"), "the wide tier's own gates");
  // An error card in <main> fails any part as it leaves a page, and page errors go to the log.
  assert.ok(scan.includes("FAIL error card drawn in <main> as the page was left") && scan.includes('p.on("pageerror", (e) => noteError("page error"'), "error cards and page errors");
  assert.ok(scan.includes("wide fit ${view} at ${width}px:") && scan.includes("wide fit safe area ${device} (") && scan.includes("wide fit, all tabs and widths:"), "the scan prints the W4 lines");
  assert.ok(scan.includes("const W4_WIDTHS = [[390, 844, true], [768, 1024, true], [834, 1194, true], [1024, 768, false], [1180, 820, true], [1280, 800, false], [1366, 1024, true], [1440, 900, false], [1920, 1080, false], [2560, 1440, false]];"), "the ten widths");
  // W6 (the Models week board and its share image) has its own shard; it measures nothing against the base build.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-models-week" && x.scan_parts === "W6" && !x.base_demo));
  // W10 (the Models horizon boards and their share cards) has its own shard; it measures nothing against the base build.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-models-horizons" && x.scan_parts === "W10" && !x.base_demo));
  for (const l of ["models ${k} board at ${w}px:", "models ${k} image at ${w}px:", "models copy image follows the view at ${w}px:"]) assert.ok(wf.includes(l), l);
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,W6,*)"), "the workflow checks the W6 lines");
  for (const l of ["models week board at ${w}px:", "models week image at ${w}px:", "models week customize at ${w}px:"]) assert.ok(wf.includes(`"${l}"`), l);
  for (const l of ["models week board at ${width}px:", "models week image at ${width}px:", "models week customize at ${width}px:"]) assert.ok(scan.includes(l), l);
  // Review of #374: the own-cover card on a board, and the whole span held to under 0.5 px.
  assert.ok(wf.includes("customize models own-cover card on a board at 1024px:") && scan.includes("customize models own-cover card on a board at ${width}px"), "the own-cover board line");
  assert.ok(scan.includes("if (!(Math.abs(span) < 0.5)) diffs.push(`span ${a} to ${z}:"), "the whole span is compared");
  assert.ok(scan.includes("customize ${tab} at ${width}px") && scan.includes('for (const tab of ["signals", "regime", "outlook"])'), "the scan prints one line per tab and width");
  assert.ok(wf.includes("for w in 390 1024 1920; do for t in signals regime outlook; do grep -q \"customize $t at ${w}px:\""), "the workflow checks each tab at each width");
  for (const l of ["customize add to a board outlook at 1024px:", "customize add to a board regime at 390px:", "customize saving and the board version at 1024px:", "customize workspace change kept on a tab switch at 1024px:", "customize layout not loaded at 390px:"]) assert.ok(wf.includes(`'${l}'`), l);
  assert.ok(scan.includes("customize workspace change kept on a tab switch at 1024px:") && scan.includes('"customize layout not loaded at 390px"'));
  assert.ok(scan.includes("customize add to a board ${tab} at ${width}px") && scan.includes('"customize saving and the board version at 1024px"'));
  // W3: one line per width for the Chart stack, and the Add to a board, overlays and Copy for AI lines.
  assert.ok(scan.includes("customize chart at ${width}px") && scan.includes("customize chart overlays after collapse at ${width}px") && scan.includes("customize chart add to a board at ${width}px"), "the W3 lines");
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,W3,*)"), "the workflow checks the W3 lines");
  assert.ok(wf.includes('case ",$SCAN_PARTS," in *,C,*|*,C2,*|*,C3,*|*,C5,*|*,W3,*|*,W5,*|*,W7,*|*,W8,*|*,W11,*|*,X,*)'), "the base build is served for W3, W5, W7, W8, W11 and X");
  // Part X (the liquid glass as before, without :has()) has its own shard with the base build, and the workflow checks
  // one line per tab and width.
  // Part X gates on the head alone, on every push. The base build is served for it (and compared, printed, not gated)
  // only when the stylesheet, the file that keeps data-bc-holds, or Part X's own code changed: on any other branch the
  // two builds differ for other reasons, and a zero-difference gate would fail every pull request that adds an element.
  const glassShard = (o?: { glassBase: boolean }) => plan.shardsFor([], o).find((x: Record<string, string>) => x.shard === "phone-glass")!;
  assert.equal(glassShard().scan_parts, "X");
  assert.equal(glassShard().base_demo, "", "no base build unless the glass changed");
  assert.equal(glassShard({ glassBase: true }).base_demo, "1");
  for (const o of [undefined, { glassBase: true }]) assert.equal(plan.shardsFor(plan.TABS, o).length, plan.shardsFor(plan.TABS).length, "the same shards either way");
  const scanX = plan.partXOf(scan);
  assert.ok(scanX.startsWith("// ── Part X:") && scanX.includes("function xMeasure(isHead)") && scanX.includes("function xCompare(") && !scanX.includes("// ── Part B:"), "Part X's code, to its end");
  assert.equal(plan.glassBaseWanted(["client/src/index.css"]), true);
  assert.equal(plan.glassBaseWanted(["client/src/lib/glassCardMarks.ts", "docs/NEXT_STEPS.md"]), true);
  assert.equal(plan.glassBaseWanted(["client/src/components/Heatseeker.tsx", "shared/glass.ts"]), false, "another change: head-only checks");
  assert.equal(plan.glassBaseWanted([plan.SCAN_FILE], scan, scan), false, "the scan changed, Part X did not (another part was added)");
  assert.equal(plan.glassBaseWanted([plan.SCAN_FILE], scan.replace("function xCompare(", "function xCompare2("), scan), true, "Part X changed");
  assert.equal(plan.glassBaseWanted([plan.SCAN_FILE], scan.replace("// ── Part B:", "// ── Part B2:"), scan), false);
  assert.equal(plan.glassBaseWanted(null as any), false, "no diff to read: head-only");
  // The gate is the head's own checks; the base comparison is printed.
  assert.ok(scan.includes("res.ok = hd.badMarks.length === 0 && hd.badPlates.length === 0 && hd.badFades.length === 0 && glassOn && hd.marked === hd.holders;"), "what Part X gates on");
  assert.ok(!/res\.ok = [^;]*cmp\.total/.test(scan), "the base comparison does not gate");
  // A base page that falls over is let go, and the head is still measured and gated.
  assert.ok(scan.includes('if (bs && "e" in bs) xLose(st, bs.e);') && scan.includes("[st.head, st.base, st.lost]"), "a dead base page never stops the head's checks");
  assert.match(src("client/src/pages/dashboard.tsx"), /<ErrorBoundary compact label="Rotation"><RegimeChip origin="signals"/);
  assert.ok(scan.includes("differences from the base build (not gated)") && !scan.includes("FAIL glass as before: the base build"), "printed, and no failure when the base is not served");
  assert.ok(scan.includes("glass as before ${t} at ${width}px:") && scan.includes("glass as before, all tabs and widths:"), "the X lines");
  assert.ok(wf.includes('case ",$SCAN_PARTS," in *,X,*)') && wf.includes('grep -q "glass as before $t at ${w}px:" "$SCAN_LOG"'), "the workflow checks the X lines");
  const xTabs = wf.match(/for w in 390 1024 1920; do for t in ([a-z ]+); do\n\s+grep -q "glass as before/)![1].split(" ");
  assert.deepEqual(xTabs, JSON.parse(scan.match(/const tabs = (\[[^\]]+\]);/)![1]), "every tab the scan knows");
  for (const l of ["customize chart at ${w}px:", "customize chart overlays after collapse at ${w}px:", "customize chart add to a board at ${w}px:", "customize chart copy for AI at ${w}px:"]) assert.ok(wf.includes(`"${l}"`), l);
  // W5: four lines per width, each checked by the workflow, and the base build served for it.
  assert.ok(wf.includes('case ",$SCAN_PARTS," in *,C,*|*,C2,*|*,C3,*|*,C5,*|*,W3,*|*,W5,*|'), "the base build is served for W5");
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,W5,*)"), "the workflow checks the W5 lines");
  for (const l of ["customize models at ${w}px:", "customize models keeps card state at ${w}px:", "customize models copy for AI at ${w}px:", "customize models add to a board at ${w}px:"]) assert.ok(wf.includes(`"${l}"`), l);
  for (const l of ["customize models at ${width}px", "customize models keeps card state at ${width}px:", "customize models copy for AI at ${width}px:", "customize models add to a board at ${width}px"]) assert.ok(scan.includes(l), l);
  // W7 (Customize on the Heatseeker tab, HMDI-3 part 4): its own shard with the base build served, five lines per width.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-customize-heatseeker" && x.scan_parts === "W7" && x.base_demo === "1"));
  assert.ok(/case ",\$SCAN_PARTS," in \*,C,\*\|[^)]*\*,W7,\*[|)]/.test(wf), "the base build is served for W7");
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,W7,*)"), "the workflow checks the W7 lines");
  for (const l of ["customize heatseeker at ${w}px:", "customize heatseeker keeps card state at ${w}px:", "customize heatseeker copy for AI at ${w}px:", "customize heatseeker collapsed map reads at ${w}px:", "customize heatseeker add to a board at ${w}px:"]) assert.ok(wf.includes(`"${l}"`), l);
  for (const l of ["customize heatseeker at ${width}px", "customize heatseeker keeps card state at ${width}px:", "customize heatseeker copy for AI at ${width}px:", "customize heatseeker collapsed map reads at ${width}px:", "customize heatseeker add to a board at ${width}px"]) assert.ok(scan.includes(l), l);
  // W8 (Customize on the Trade Desk tab, HMDI-3 part 5): its own shard with the base build served, five lines per width,
  // and the four lines for the Signals links into a collapsed and a hidden card (review of #377).
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-customize-tradedesk" && x.scan_parts === "W8" && x.base_demo === "1"));
  assert.ok(/case ",\$SCAN_PARTS," in \*,C,\*\|[^)]*\*,W8,\*[|)]/.test(wf), "the base build is served for W8");
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,W8,*)"), "the workflow checks the W8 lines");
  // W9 (Copy image on every card): its own shard, nothing measured against the base build, one line per tab and width.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-copy-image" && x.scan_parts === "W9" && !x.base_demo));
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,W9,*)"), "the workflow checks the W9 lines");
  for (const t of ["signals", "regime", "outlook", "chart", "models", "models-week", "models-month", "models-quarter", "heatseeker", "tradedesk", "cosmos", "news", "takefive", "edgelab", "crypto"]) assert.ok(new RegExp(`for t in [^;]*\\b${t}\\b`).test(wf), t);
  assert.ok(wf.includes('"copy image ${t} at ${w}px:"') && wf.includes('"copy image models views at ${w}px:"'));
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-copy-image-workspace" && x.scan_parts === "W9W" && !x.base_demo));
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,W9W,*)") && wf.includes('"copy image workspace-${t} at ${w}px:"') && wf.includes('"copy image workspace-types at 1024px:"'), "the workflow checks the W9W lines");
  for (const l of ["customize tradedesk at ${w}px:", "customize tradedesk keeps card state at ${w}px:", "customize tradedesk copy for AI at ${w}px:", "customize tradedesk copy for AI, every section open at ${w}px:", "customize tradedesk collapsed card reads at ${w}px:", "customize tradedesk add to a board at ${w}px:"]) assert.ok(wf.includes(`"${l}"`), l);
  for (const l of ["customize tradedesk at ${width}px", "customize tradedesk keeps card state at ${width}px:", "customize tradedesk copy for AI at ${width}px:", "customize tradedesk copy for AI, every section open at ${width}px:", "customize tradedesk collapsed card reads at ${width}px:", "customize tradedesk add to a board at ${width}px"]) assert.ok(scan.includes(l), l);
  // W11 (flow you can read): its own shard with the base build served for the before pictures, three lines per width
  // and the phone rows line.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-flow-read" && x.scan_parts === "W11" && x.base_demo === "1"));
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,W11,*)"), "the workflow checks the W11 lines");
  // R (the range picture, owner's review of 2026-12-20: R-O2 and R-C5): its own shard, no base build, one line per width.
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-range" && x.scan_parts === "R" && x.base_demo === ""));
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,R,*)"), "the workflow checks the R lines");
  assert.ok(scan.includes("range picture outlook at ${width}px") && scan.includes("range picture chart at ${width}px"));
  assert.ok(wf.includes('grep -q "range picture outlook at ${w}px:" "$SCAN_LOG"') && wf.includes('grep -q "range picture chart at ${w}px:" "$SCAN_LOG"'));
  for (const l of ["flow read workspace at ${w}px:", "flow read big orders at ${w}px:", "flow read active flow at ${w}px:", "flow read copy for AI at ${w}px:", "flow read alerts abnormal at ${w}px:"]) assert.ok(wf.includes(`"${l}"`), l);
  for (const l of ["flow read workspace at ${width}px:", "flow read big orders at ${width}px:", "flow read active flow at ${width}px:", "flow read copy for AI at ${width}px:", "flow read options flow rows at 390px:", "flow read alerts abnormal at ${width}px:"]) assert.ok(scan.includes(l), l);
  assert.ok(wf.includes("'flow read options flow rows at 390px:'"));
  for (const l of ["customize heatseeker path link on a collapsed card at 1024px", "customize heatseeker path link on a hidden card at 1024px", "customize tradedesk ladder link on a collapsed card at 1024px", "customize tradedesk ladder link on a hidden card at 1024px"]) assert.ok(wf.includes(`'${l}:'`), l);
  assert.ok(scan.includes("const label = `customize ${name} on a ${mode} card at 1024px`;") && scan.includes('"heatseeker path link"') && scan.includes('"tradedesk ladder link"'), "the scan prints the four link lines");
  assert.ok(wf.includes('for w in 390 1024 1920; do for l in "customize chart at ${w}px:"'), "each width");
  // Review of #373: the state-kept, off-tab and flow-row lines.
  for (const l of ["customize chart keeps card state at 1024px", "customize outlook keeps card state at 1024px", "customize chart panels off the tab at 1024px", "customize chart flow row on a collapsed card at 1024px", "customize chart flow row on a hidden card at 1024px"]) {
    assert.ok(wf.includes(`'${l}:'`), l);
    assert.ok(scan.includes(`"${l}"`), l);
  }
  for (const l of ["alerts sheet words at 390px, word budget", "alerts sheet text at 390px:", "alerts sheet layout at 390px:", "alerts picker at 390px:"]) {
    assert.ok(wf.includes(`grep -q '${l}'`), l);
    assert.ok(scan.includes(l.replace("390px", "${vp.width}px")), l);
  }
  assert.match(scan, /for \(const x of PARTS\) if \(!KNOWN_PARTS\.includes\(x\)\) \{ console\.log\(`FAIL phone scan: unknown part/);
});

test("the Workspace is a tab of its own: its root plans only that tab, and every sweep's tab list carries it", () => {
  assert.ok(plan.TABS.includes("workspace"));
  assert.deepEqual(plan.planFor(["client/src/workspace/Workspace.tsx"], repo).tabs, ["workspace"]);
  // A panel of the one registry reaches the stacks on Signals, Outlook, Chart, Models, Heatseeker, Trade Desk and Regime too (WidgetStack draws from it).
  assert.deepEqual(plan.planFor(["client/src/workspace/panels/GamePlanPanel.tsx"], repo).tabs, ["signals", "outlook", "chart", "models", "heatseeker", "tradedesk", "regime", "workspace"]);
  const scanTabs = JSON.parse(src("tests/ux/phone-layout-scan.mjs").match(/const tabs = (\[[^\]]+\]);/)![1]);
  const uxTabs = JSON.parse(src("tests/ux/ux-audit.mjs").match(/const tabs = (\[[^\]]+\]);/)![1]);
  assert.deepEqual([...scanTabs].sort(), [...plan.TABS].sort());
  assert.deepEqual([...uxTabs].sort(), [...plan.TABS].sort());
  const wf = src(".github/workflows/quant-fixes.yml");
  for (const l of ["workspace keyboard move at 1024px:", "workspace saving states at 1024px:", "workspace phone arrange at 390px:"]) assert.ok(wf.includes(l), l);
});

// Part R1: the owner's review of December 20, 2026, the Signals items (the ticker box on the Chart tab, the level terms on tap).
test("R1 (owner review, Signals items): its own shard with no base build, a line per width, and the workflow checks each", () => {
  const scan = readFileSync(new URL("../../tests/ux/phone-layout-scan.mjs", import.meta.url), "utf8");
  const wf = readFileSync(new URL("../../.github/workflows/quant-fixes.yml", import.meta.url), "utf8");
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-review" && x.scan_parts === "R1" && !x.base_demo));
  assert.ok(wf.includes("case \",$SCAN_PARTS,\" in *,R1,*)"), "the workflow checks the R1 lines");
  assert.ok(wf.includes('"review lookup at ${w}px:"') && wf.includes('review level terms at ${w}px:'));
  assert.ok(scan.includes("const label = `review lookup at ${width}px:`;") && scan.includes("const l2 = `review level terms at ${width}px:`;"));
  assert.ok(scan.includes("for (const width of [390, 768, 1024, 1440, 1920])"), "phone, tablet, laptop, desktop and wide");
  // The ticker box is a Chart card now: a change to it runs the Chart tab's checks, and Signals no longer requires it.
  assert.ok(plan.TAB_ROOTS.chart.some((x: string) => x.endsWith("TickerScanCard")) && !plan.TAB_ROOTS.signals.some((x: string) => x.endsWith("TickerScanCard")));
  assert.ok(scan.includes('missingCore.push("ticker-scan is on Signals (it belongs to the Chart tab)")'));
  // Part W8 against the base build: a reworded part is listed in the scan (not marked in the product) with a floor and a
  // ceiling per width, and the span moves by its change alone. The list holds one branch's own changes and is empty on main.
  // Empty: the last change it allowed (S4's line leaving the 0DTE map) is on main.
  const listed = new Function(`${scan.slice(scan.indexOf("const W8_REWORDED = {"), scan.indexOf("\n};\n", scan.indexOf("const W8_REWORDED = {")) + 4)}\nreturn W8_REWORDED;`)() as Record<string, unknown>;
  assert.deepEqual(Object.keys(listed), [], "no other part of the Trade Desk is let off");
  // The function itself, on boxes, with a list of its own (the one #404 used).
  const from = scan.indexOf("const W8_REWORDED = {"), fn = scan.slice(from, scan.indexOf("\nasync function w8Copy", from));
  const said: string[] = [];
  const compare = new Function("console", `${fn}\nreturn w8Compare;`)({ log: (x: string) => said.push(x) });
  const list = {
    odte: { why: "R-X3", inside: "map", by: { 390: [-59, -49], 1920: [-97, -87] } }, map: { why: "holds odte", by: { 390: [-59, -49], 1920: [-95, -85] } },
    sizer: { why: "X14", inside: "research", by: { 390: [-234, -224], 1920: [-113, -103] } }, research: { why: "holds the sizer", by: { 390: [-234, -224], 1920: [-22, -18] } },
  };
  const cmp = (a: string[][], h: object, b: object, w: number, o: object) => compare(a, h, b, w, { list, ...o });
  const box = (top: number, height: number) => ({ top, left: 0, width: 366, height });
  const at = (map: number, odte: number) => ({ close: box(0, 44), map: box(60, map), odte: box(100, odte), research: box(76 + map, 900) });
  const A = [["close"], ["map"], ["odte"], ["research"]], base = at(2427.52, 1160.27);
  const diffs = (d: number, o: object, research = -229) => { const h = at(2427.52 + d, 1160.27 + d); h.research.height += research; return cmp(A, h, base, 390, o).diffs; };
  assert.deepEqual(diffs(-54, { open: true }), [], "the measured change passes");
  assert.ok(diffs(-54, {}, 0).length >= 2, "sections closed: every part is held to 0.5 px");
  assert.ok(diffs(-1100, { open: true }).some((x: string) => /^odte: .*from -59 to -49 px/.test(x)), "a collapsed card fails");
  assert.ok(diffs(5, { open: true }).length > 0, "a taller card fails");
  assert.ok(diffs(-54, { open: true }, -400).some((x: string) => /^research/.test(x)));
  // After the branch merges, both builds hold its change: the same height passes, and the log asks for an empty list.
  said.length = 0;
  assert.deepEqual(diffs(0, { open: true }, 0), []); assert.ok(said.some((x) => /EMPTY THE LIST: at 390px/.test(x)));
  assert.deepEqual(diffs(0.4, { open: true }, 0), [], "the same height to 0.5 px");
  said.length = 0;
  assert.deepEqual(diffs(-54, { open: true }, 0), [], "one part alike, the others inside their bounds");
  assert.ok(said.some((x) => /same height in both builds: research/.test(x)) && !said.some((x) => /EMPTY THE LIST/.test(x)), "still in use, so not asked for");
  for (const d of [-0.6, -48, -60, 0.6]) assert.ok(diffs(d, { open: true }, 0).some((x: string) => /^odte: height/.test(x)), `${d} px is neither the same nor inside the bounds`);
  // The rotation chip's width is its words; its place and height, and every other part's width, are held.
  const chip = (o: object) => ({ ...base, chip: { ...box(0, 44), ...o } }), C = [["chip"], ...A];
  assert.deepEqual(cmp(C, chip({ width: 135 }), chip({ width: 188 }), 390, {}).diffs, []);
  for (const o of [{ left: 9 }, { height: 64 }]) assert.ok(cmp(C, chip(o), chip({}), 390, {}).diffs.some((x: string) => /^chip: (left|height)/.test(x)));
  assert.ok(cmp(A, { ...base, close: { ...base.close, width: 300 } }, base, 390, {}).diffs.some((x: string) => /^close: width/.test(x)));
  // With the empty list, as on main, every part is held to 0.5 px and nothing is asked for.
  said.length = 0;
  assert.ok(diffs(-54, { open: true, list: {} }).some((x: string) => /^odte: height/.test(x))); assert.deepEqual(diffs(0, { open: true, list: {} }, 0), []);
  assert.ok(diffs(-54, { open: true, list: { odte: list.odte } }, 0).some((x: string) => /^map: height/.test(x)), "a part not listed is held even beside one that is");
  assert.equal(said.filter((x) => /EMPTY THE LIST/.test(x)).length, 0);
  // Part W5 (Models) takes a change out of the span only when there is one, so it has no floor that outlives its branch.
  const w5a = scan.indexOf("const W5_ANCHORS = ["), w5b = scan.indexOf("const w5Rows"), w5c = scan.indexOf("const W5_VIEW_MAX"), w5d = scan.indexOf("\nasync function w5Copy", w5c);
  const w5 = new Function(`${scan.slice(scan.indexOf("const chipRoom ="), w5c)}${scan.slice(w5a, w5b)}${scan.slice(w5c, w5d)}\nreturn (boxes) => w5Compare(boxes(W5_ANCHORS), boxes(W5_ANCHORS), 390);`)();
  for (const folded of [false, true]) {
    const same = w5((an: string[][]) => Object.fromEntries(an.map(([k], i) => [k, { top: i * 320, left: 0, width: 366, height: 300, ...(k === "view" ? { topPart: 200, folded, legend: 40, chartH: 100, sideH: 50, stripH: 30, legendPaths: 2, notesFolded: folded, notes: [] } : {}), ...(k === "plan" ? { holdPlace: true, setWord: true } : {}), ...(k === "opening" ? { levelsRead: true } : {}) }])));
    assert.deepEqual([same.diffs, same.parts, same.span], [[], [], 0], "two builds alike, with every state its bounds are for");
  }
  // A card's new set chip (#391) may take its own measured row against a base without it, and nothing once both hold it.
  {
    const run = (grow: number, headChips: number[], baseChips: number[] = [], key = "lead") => { let off = 0; const mk = (g: number, chips: number[]) => (an: string[][]) => { off = 0; return Object.fromEntries(an.map(([k]) => { const height = 300 + (k === key ? g : 0), top = off; off += height + 20; return [k, { top, left: 0, width: 366, height, chips: k === key ? chips : [] }]; })); };
      return new Function("H", "B", `${scan.slice(w5a, w5b)}${scan.slice(w5c - 0, w5d)}\nreturn w5Compare(H(W5_ANCHORS), B(W5_ANCHORS), 390);`.replace(/^/, scan.slice(scan.indexOf("const chipRoom ="), w5c)))(mk(grow, headChips), mk(0, baseChips)); };
    for (const key of ["lead", "opening", "plan"]) {
      assert.deepEqual([run(30, [30], [], key).diffs, run(30, [30], [], key).span], [[], 0], `${key}: the chip's own row`);
      assert.ok(run(32, [30], [], key).diffs.length > 0, `${key}: past the chip's row fails`);
      assert.ok(run(30, [30], [30], key).diffs.length > 0, `${key}: with the chip in both builds nothing is let off`);
      assert.ok(run(30, [], [], key).diffs.length > 0, `${key}: without a chip nothing is let off`);
      assert.ok(run(-10, [30], [], key).diffs.length > 0, `${key}: a shorter card is not the chip's doing`);
    }
  }
  // The Models header strip in fewer words (R-M7): the view may shrink by what the strip did, whatever that is on the day,
  // and only while the base build still has the method stamp and no button; the button itself is held to its measured room.
  {
    const run = (o: { view: number; strip: number; walk?: number; baseWalk?: number | null; method?: boolean }) => {
      const mk = (head: boolean) => (an: string[][]) => { let off = 0; return Object.fromEntries(an.map(([k]) => { const height = 900 + (head && k === "view" ? o.view : 0), top = off + (head && k !== "copy" && k !== "bar" ? o.walk ?? 83.63 : 0); off += height + 20;
        return [k, { top, left: 0, width: 366, height, ...(k === "bar" ? { walk: head ? o.walk ?? 83.63 : o.baseWalk ?? null } : {}), ...(k === "view" ? { strip: { height: head ? 200 + o.strip : 200, method: head ? !!o.method : true, price: true } } : {}) }]; })); };
      return new Function("H", "B", `${scan.slice(scan.indexOf("const chipRoom ="), w5c)}${scan.slice(w5a, w5b)}${scan.slice(w5c, w5d)}\nreturn w5Compare(H(W5_ANCHORS), B(W5_ANCHORS), 390);`)(mk(true), mk(false));
    };
    for (const d of [-156, -140.87, -56]) assert.deepEqual([run({ view: d, strip: d }).diffs, run({ view: d, strip: d }).span], [[], 0], `${d} px, all of it the strip's`);
    for (const [n, o] of [["the view lost more than its strip", { view: -160, strip: -140 }], ["the view grew", { view: 20, strip: 20 }], ["the stamp is still there", { view: -56, strip: -56, method: true }], ["the button is taller than measured", { view: -56, strip: -56, walk: 90 }], ["the base has the button", { view: -56, strip: -56, baseWalk: 83.63 }]] as const) assert.ok(run(o).diffs.length > 0, n);
  }
  // The outlook card open under the chart (V17): Copy for AI moves by the card and nothing else, inside the card's own bounds.
  {
    const a = scan.indexOf("const W3_ANCHORS = ["), b = scan.indexOf("];", a) + 2, c = scan.indexOf("const W3_OUTLOOK ="), d = scan.indexOf("\n}\n", c) + 2;
    const run = (h: number, o: { extra?: number; baseFolded?: boolean } = {}) => {
      const mk = (card: number, folded: boolean, extra: number) => { const m: Record<string, unknown> = {}; let off = 0; for (const [k] of new Function(`${scan.slice(a, b)} return W3_ANCHORS;`)() as string[][]) { m[k] = { top: off, left: 0, width: 366, height: 100 }; off += 120; if (k === "chart") { m.__outlook = { folded, top: off, height: card }; off += card + 20 + extra; } } return m; };
      return new Function("console", "H", "B", `${scan.slice(c, d)}\n${scan.slice(a, b)}\nreturn w3Compare(H, B, 1024);`)({ log() {} }, mk(h, false, o.extra ?? 0), mk(39, o.baseFolded ?? true, 0)) as string[];
    };
    assert.deepEqual(run(433), []);
    for (const [n, x] of [["taller than measured", run(460)], ["something else under it", run(433, { extra: 12 })], ["the base has it open too", run(433, { baseFolded: false })]] as const) assert.ok(x.length > 0, n);
  }
  // The key of level names under the chart: the card may grow by the key's own height, only while the base has none.
  {
    const a = scan.indexOf("const W3_ANCHORS = ["), b = scan.indexOf("];", a) + 2, c = scan.indexOf("const W3_OUTLOOK ="), d = scan.indexOf("\n}\n", c) + 2;
    const run = (grew: number, key: number | null, baseKey: number | null = null, who = "chart") => {
      const mk = (g: number, ky: number | null) => { const m: Record<string, unknown> = { __key: ky == null ? null : { height: ky } }; let off = 0; for (const [k] of new Function(`${scan.slice(a, b)} return W3_ANCHORS;`)() as string[][]) { const height = 400 + (k === who ? g : 0); m[k] = { top: off, left: 0, width: 366, height }; off += height + 16; } return m; };
      return new Function("console", "H", "B", `${scan.slice(c, d)}\n${scan.slice(a, b)}\nreturn w3Compare(H, B, 390);`)({ log() {} }, mk(grew, key), mk(0, baseKey)) as string[];
    };
    assert.deepEqual([run(80, 80), run(0, 80, 80), run(0, null)], [[], [], []]);
    for (const [n, x] of [["taller than its key", run(100, 80)], ["the plot shrank under it", run(60, 80)], ["no key", run(80, null)], ["the base has the key too", run(80, 80, 80)], ["another card", run(80, 80, null, "copy")]] as const) assert.ok(x.length > 0, n);
  }
  // Part W7 (Heatseeker): the same allowance for the header's chip alone, and it ends once both builds hold it.
  {
    const a = scan.indexOf("const W7_ANCHORS = ["), b = scan.indexOf("const w7Rows", a), c = scan.indexOf("const w7Notes ="), d = scan.indexOf("\nasync function w7Copy", c);
    assert.ok(a > 0 && b > a && c > b && d > c);
    const w7 = (grow: number, headChips: number[], baseChips: number[] = [], key = "header") => {
      const mk = (g: number, chips: number[]) => (an: string[][]) => { let off = 0; return Object.fromEntries(an.map(([k]) => { const height = 200 + (k === key ? g : 0), top = off; off += height + 16; return [k, { top, left: 0, width: 366, height, chips: k === key ? chips : [] }]; })); };
      const chip = scan.slice(scan.indexOf("const chipRoom ="), scan.indexOf("\n", scan.indexOf("const chipRoom =")));
      return new Function("H", "B", `${chip}\n${scan.slice(a, b)}${scan.slice(c, d)}\nreturn { ...w7Compare(H(W7_ANCHORS), B(W7_ANCHORS)), notes: w7Notes };`)(mk(grow, headChips), mk(0, baseChips));
    };
    const own = w7(30, [30]);
    assert.deepEqual([own.diffs, own.span], [[], 0], "header: the chip's own row"); assert.match(own.notes.join(), /^header: 30 px taller/);
    for (const [n, x] of [["past the chip's row", w7(32, [30])], ["the chip in both builds", w7(30, [30], [30])], ["no chip", w7(30, [])], ["a shorter header", w7(-10, [30])], ["a chip on another card", w7(30, [30], [], "grid")], ["a chip on another card", w7(30, [30], [], "live")]] as const) assert.ok(x.diffs.length > 0, `${n} fails`);
    assert.deepEqual(w7(0, [30], [30]).diffs, [], "two builds alike");
  }
  // Two cards side by side at 1920 px (CI's own heights, run 52244626567): the taller one shrinks under its neighbour, and
  // the section stops at the neighbour. The sizer beside the edge loop is the same case in the last section.
  const wide = (o: { odte: number; map: number; sizer: number; research: number; push?: number; gap?: number }) => {
    const b = (top: number, left: number, width: number, height: number) => ({ top, left, width, height });
    const below = 100 + o.map + 16 + (o.gap ?? 0);
    return { close: b(0, 42, 1835, 26), map: b(100, 42, 1835, o.map), odte: b(150, 50, 896.75, o.odte), levels: b(150 + (o.push ?? 0), 963, 896.75, 823.75), research: b(below, 42, 1835, o.research), edge: b(below + 800, 50, 896.75, 415.5), sizer: b(below + 800, 963, 896.75, o.sizer) };
  };
  const W = [["close"], ["map"], ["odte"], ["levels"], ["research"], ["edge"], ["sizer"]];
  const was = wide({ odte: 914, map: 989, sizer: 435.75, research: 1263.88 }), now = { odte: 821.63, map: 898.75, sizer: 328, research: 1243.63 };
  const at1920 = (o: object, open = true) => cmp(W, wide({ ...now, ...o }), was, 1920, { open });
  assert.deepEqual(at1920({}).diffs, [], "CI's own figures pass"); assert.equal(at1920({}).span, 0);
  assert.ok(at1920({ gap: 1 }).diffs.some((x: string) => /^research: gap to the section before/.test(x)), "a gap that moved fails");
  assert.ok(at1920({ push: 1 }).diffs.some((x: string) => /^levels: /.test(x)), "a neighbour that moved fails");
  assert.ok(at1920({ map: 903 }).diffs.some((x: string) => /^map: space under its lowest card/.test(x)), "inside its bounds, but not following its cards, fails");
  assert.ok(at1920({ research: 1245 }).diffs.some((x: string) => /^research: space under/.test(x)), "the last section too");
  assert.ok(at1920({}, false).diffs.length > 0, "no list, no room");
  assert.ok(scan.includes("w8Compare(W8_ANCHORS, now.boxes, before.boxes, width) :"), "the tab as it opens gets no list");
  assert.ok(scan.includes('if (!by || Math.abs(delta) < 0.5) note(k, "height", y.height, x.height);'), "every other part's height is held to 0.5 px");
  // Cards that print figures from the sample's prices get one server's replies on both builds, never a looser bound.
  assert.ok(scan.includes('const W8_SHARED = new Set(["/api/trade-desk", "/api/odte/map", "/api/odte/map/ledger"]);') && scan.includes("W8_SHARED.has(new URL(u).pathname)"));
  assert.ok(scan.includes("const span = spanH != null && spanB != null ? f(Math.abs(spanH - spanB - allowed)) : null;"), "the span is gated");
  assert.doesNotMatch(scan, /data-face-rev/);
  for (const f of ["TradeDesk", "DeskProtocols", "IntoCloseCard"]) assert.doesNotMatch(readFileSync(new URL(`../../client/src/components/${f}.tsx`, import.meta.url), "utf8"), /data-face-rev/, `${f}: the product carries no scan switch`);
  // R1 also holds the scanned box folded on a later visit, and the chart in view after Enter.
  assert.ok(scan.includes("const foldCap = width === 390 ? 300 : width === 768 ? 240 : null;") && scan.includes("const chartInView = !!view && view.top >= view.head - 1 && view.bottom <= view.screen;"));
  assert.ok(scan.includes('const W3_DEFAULTS = ["ticker-scan", "watchlist", "chart-price",'));
});

// 2026-12-21, run 50816754997: the base build's sample server was compared seconds after it started while head's had
// been warmed. Its first Models page had no pre-market read yet, so the Opening re-read card was 48 px shorter.
test("a base-versus-head shard starts both sample servers together and warms both the same way", () => {
  const wf = src(".github/workflows/quant-fixes.yml");
  const head = wf.indexOf('node $NODE_CLOCK dist/index.cjs > "$DEMO_LOG"'), baseStart = wf.indexOf("PORT=5074"), t0 = wf.indexOf("SERVER_T0=$(date +%s)");
  assert.ok(head > 0 && head < baseStart && baseStart < t0, "the base server starts beside the head's, before the shared start time is taken");
  assert.equal(wf.split("PORT=5074").length, 2, "started once");
  assert.match(wf, /PORT=5074 HOST=127\.0\.0\.1 BATCAVE_EDITION=demo BATCAVE_DEMO_CLOCK="\$DEMO_CLOCK" RUN_CLOCK_HOLD_FILE="\$HOLD_FILE" PULSE_ML_AUTOSTART=0 node \$NODE_CLOCK dist/, "on the same clock setting");
  assert.equal(wf.split('for pth in "${WARM_PATHS[@]}"').length, 3, "one list of routes, read on both servers");
  assert.match(wf, /WARM_PATHS=\([^)]*\/api\/models\/opening-read/);
  assert.match(wf, /curl -s -o \/dev\/null -m 60 "\$BASE_DEMO_URL\$pth"/);
  const scanAt = wf.indexOf('BASE_DEMO="$BASE_DEMO_URL" SCAN_OUT=');
  assert.ok(wf.indexOf('"$BASE_DEMO_URL$pth"') < scanAt, "warmed before the scan");
  // The scan's own account of a difference: it reads the anchors as the measures do, and never swallows its error.
  const scan = src("tests/ux/phone-layout-scan.mjs");
  assert.match(scan, /async function cmpDiag\(anchors\) \{[\s\S]{0,900}sel\.startsWith\("\^"\)/);
  assert.doesNotMatch(scan, /evaluate\(cmpDiag, \w+\)\.catch\(\(\) => null\)/);
});

// Part R2: the rule labels on levels (review item R-M10), with the personal edition's reply passed in on the sample server.
test("R2 (rule labels on levels): its own shard with no base build, a line per width and case, and the workflow checks each", () => {
  const scan = src("tests/ux/phone-layout-scan.mjs"), wf = src(".github/workflows/quant-fixes.yml");
  assert.ok(plan.shardsFor([]).some((x: Record<string, string>) => x.shard === "phone-rule-labels" && x.scan_parts === "R2" && !x.base_demo));
  assert.ok(wf.includes('case ",$SCAN_PARTS," in *,R2,*)'), "the workflow checks the R2 lines");
  for (const k of Object.keys(JSON.parse(src("tests/ux/level-actions.json")))) assert.ok(wf.includes(k), k);
  assert.ok(scan.includes("const label = `rule labels at ${width}px (${name}):`;"));
});
