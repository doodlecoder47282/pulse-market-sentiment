// Trade Desk, master list V5: the level board is the main view; everything else starts closed, one tap away.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("a section can start closed at every width, and the reader's own choice still wins", () => {
  const q = src("client/src/components/QuickDetails.tsx");
  const init = q.slice(q.indexOf("function initialOpen"), q.indexOf("interface Props"));
  assert.ok(init.indexOf('if (saved === "1") return true;') < init.indexOf("if (startClosed) return false;"), "a saved choice is read before the default");
  assert.match(q, /useState\(\(\) => initialOpen\(id, startClosed\)\)/);
  assert.match(q, /hidden=\{!open\}>\{open && children\}/, "a closed section does not mount its panels, so it makes no requests");
});

test("the desk shows the level board and four closed sections holding every other panel", () => {
  const d = src("client/src/components/TradeDesk.tsx");
  const body = d.slice(d.indexOf("export default function TradeDesk()"), d.indexOf("function DeskCharts()"));
  // The feed's query lives in the charts section's own component: the board never waits on it, and a closed
  // section really makes no requests.
  assert.ok(!/useQuery|isLoading/.test(body), "the desk itself holds no feed query and no loading gate");
  const charts = d.slice(d.indexOf("function DeskCharts()"), d.indexOf("function TradeDeskFeed("));
  assert.match(charts, /queryKey: \["\/api\/trade-desk", range\]/);
  const firstSection = body.indexOf("<QuickDetails ");
  assert.ok(body.indexOf("<DeskBoard />") > 0 && body.indexOf("<DeskBoard />") < firstSection, "the board is outside and above the sections");
  assert.deepEqual([...body.matchAll(/<QuickDetails id="([a-z-]+)" startClosed /g)].map((m) => m[1]), ["desk-charts", "desk-rules", "desk-map", "desk-research"]);
  // Nothing was removed: every panel the desk had is still rendered, inside a section.
  for (const panel of ["<DeskCharts />", "<DeskProtocols />", "<LevelRecordCard />", "<SetupLogCard />", "<OdteMapCard />", "<ChartLevelsCard />", "<EventReplayCard />", "<RegimePredictPanel />", "<EdgeStatsPanel />", "<PositionSizer />"]) {
    assert.ok(body.indexOf(panel) > firstSection, `${panel} is inside a section`);
  }
  // The page checks in CI open the sections they look inside.
  const ci = src(".github/workflows/quant-fixes.yml");
  for (const id of ["desk-map", "desk-rules", "desk-research"]) assert.ok(ci.includes(`await openDesk("${id}");`), `CI opens ${id}`);
});

test("the Signals link to the full ladder opens the section that holds it", () => {
  assert.match(src("client/src/pages/dashboard.tsx"), /onOpenDesk=\{\(\) => \{ openQuickDetails\("desk-map"\); setActiveTab\("tradedesk"\); \}\}/);
  const q = src("client/src/components/QuickDetails.tsx");
  assert.match(q, /export function openQuickDetails\(id: string\): void/);
  assert.match(q, /window\.addEventListener\("batcave:quick-open", on\)/);
});

test("the play maker form starts closed, stays mounted so typed values survive, and reads nothing until opened", () => {
  const d = src("client/src/components/TradeDesk.tsx");
  const f = d.slice(d.indexOf("function EodPlayMaker() {"), d.indexOf("// Derive live values from the two endpoints"));
  assert.match(f, /const \[isCollapsed, setIsCollapsed\] = useState\(true\);/);
  assert.equal((f.match(/enabled: !isCollapsed,/g) ?? []).length, 3, "all three reads wait for the form to be opened");
  assert.match(d, /featureAllowed\("eod-trade-setup", edition\) && \(\s*<section>\s*<EodPlayMaker \/>/, "not inside a section that unmounts it");
});
