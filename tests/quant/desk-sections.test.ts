// Trade Desk, master list V5: the level board is the main view; everything else starts closed, one tap away.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { DESK_CARDS, DESK_SECTIONS, DESK_SECTION_KEYS, deskSectionOf } from "../../client/src/lib/deskStack.ts";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("a section can start closed at every width, and the reader's own choice still wins", () => {
  const q = src("client/src/components/QuickDetails.tsx");
  const init = q.slice(q.indexOf("function initialOpen"), q.indexOf("interface Props"));
  assert.ok(init.indexOf('if (saved === "1") return true;') < init.indexOf("if (startClosed) return false;"), "a saved choice is read before the default");
  assert.match(q, /useState\(\(\) => \(\{ id, open: initialOpen\(id, startClosed\) \}\)\)/);
  assert.match(q, /hidden=\{!open\}>\{open && children\}/, "a closed section does not mount its panels, so it makes no requests");
});

test("the desk shows the level board and four closed sections holding every other panel", () => {
  const d = src("client/src/components/TradeDesk.tsx");
  // HMDI-3 part 5: the tab's panels are cards of its Customize stack; the four sections are the stack's frames.
  const body = d.slice(d.indexOf("export default function TradeDesk("), d.indexOf("function DeskHead()"));
  // The feed's query is observed by the feed's own cards (tradedesk/deskData.tsx): the board never waits on it, and a
  // closed section really makes no requests.
  assert.ok(!/useQuery|isLoading/.test(body), "the desk itself holds no feed query and no loading gate");
  assert.doesNotMatch(d, /useQuery<TradeDeskPayload>/, "the feed is read in the data module");
  const data = src("client/src/components/tradedesk/deskData.tsx");
  assert.match(data, /queryKey: \["\/api\/trade-desk", range\]/);
  assert.match(body, /<WidgetStack tab="tradedesk" defaults=\{DEFAULTS\} frames=\{FRAMES\} bare wide=\{WIDE\} spacing="space-y-4"/);
  // The board is outside and above the sections, and the sections keep their ids, order and words.
  assert.deepEqual([...DESK_CARDS].slice(0, 2), ["desk-close", "desk-board"]);
  assert.equal(deskSectionOf("desk-board"), null);
  assert.deepEqual(DESK_SECTION_KEYS.map((k) => DESK_SECTIONS[k].id), ["desk-charts", "desk-rules", "desk-map", "desk-research"]);
  assert.deepEqual(DESK_SECTION_KEYS.map((k) => DESK_SECTIONS[k].label), [
    "intraday charts, pivots, the gamma map, squeeze and the playbook",
    "the rule book, the setup log, and how the levels have done",
    "today's option map, and your own chart levels against it",
    "past releases, the regime read, the edge record and the sizer",
  ]);
  assert.match(d, /const s = useQuickOpen\(id, true\);/, "every section starts closed at every width");
  assert.match(d, /if \(tab\?\.whole\) return sec && !sec\.open \? null : <>\{children\}<\/>;/, "a closed section mounts none of its cards' panels");
  // Nothing was removed: every panel the desk had is still rendered, as a card inside a section.
  for (const panel of ["<DeskProtocols />", "<LevelRecordCard />", "<SetupLogCard />", "<OdteMapCard />", "<ChartLevelsCard />", "<EventReplayCard />", "<RegimePredictPanel />", "<EdgeStatsPanel />", "<PositionSizer />", "<PlaybookCard ", "<SqueezeDial ", "<GammaMapCard ", "<IntradayChart"]) {
    assert.ok(d.includes(panel), `${panel} is still drawn`);
  }
  assert.deepEqual(DESK_SECTION_KEYS.flatMap((k) => [...DESK_SECTIONS[k].cards]), [...DESK_CARDS].slice(2), "every other card is inside a section");
  // The page checks in CI open the sections they look inside.
  const ci = src(".github/workflows/quant-fixes.yml");
  for (const id of ["desk-map", "desk-rules", "desk-research"]) assert.ok(ci.includes(`await openDesk("${id}");`), `CI opens ${id}`);
});

test("the Signals link to the full ladder opens the section that holds it", () => {
  const dash = src("client/src/pages/dashboard.tsx");
  // The tab's stack is asked to show the 0DTE map card (expanded if it is collapsed, a line if it is hidden: review of
  // #377) and the tab is opened. The stack opens the section block that holds the card, and only when it shows it.
  assert.match(dash, /const openDeskMap = \(\) => \{\s*requestReveal\("tradedesk", "desk-odte-map", \[[^\n]*\]\);\s*setActiveTab\("tradedesk"\);\s*\};/);
  assert.match(dash, /onOpenDesk=\{openDeskMap\} onOpenMap=\{openHeatPath\}/);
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
