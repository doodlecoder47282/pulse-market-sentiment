// The Models tab on a phone (owner, December 28, 2026): the nearest level and the chart first, one control, the page's
// state said once, at most four level labels on the chart, and every card still on the page.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PHONE_RECORDS, boardFault, modelsPhoneOrder } from "../../shared/modelsPhone";
import { stackBlocks } from "../../shared/widgetStack";
import { livePriceGap } from "../../shared/modelChartWords";
import { LEAD_CLOSED_NOTE, leadStatus } from "../../shared/modelLead";

const src = (p: string) => readFileSync(new URL(`../../client/src/${p}`, import.meta.url), "utf8");
const FRAMED = ["models-week-vix", "models-today-trend"];
const DEFAULTS = ["models-lead", "models-opening", "models-game-plan", "models-view", ...FRAMED, "models-week-days", ...PHONE_RECORDS];

test("a phone draws the nearest level, then the chart, then the opening re-read and the Game plan; no card is lost", () => {
  const got = modelsPhoneOrder(DEFAULTS, DEFAULTS, FRAMED);
  assert.deepEqual(got.slice(0, 7), ["models-lead", "models-view", ...FRAMED, "models-opening", "models-game-plan", "models-week-days"]);
  assert.deepEqual([...got].sort(), [...DEFAULTS].sort());
  // The model view's frame and the records each stay one unbroken run, so nothing falls out of its box.
  const blocks = stackBlocks(got, [], [{ id: "week", ids: ["models-view", ...FRAMED] }, { id: "records", ids: [...PHONE_RECORDS] }]);
  assert.deepEqual(blocks.filter((b) => b.frame).map((b) => [b.frame, b.rows.length]), [["week", 3], ["records", 6]]);
});

test("the reader's own order is drawn as he made it; a hidden card keeps the phone's order of the rest", () => {
  const moved = ["models-view", ...DEFAULTS.filter((id) => id !== "models-view")];
  assert.deepEqual(modelsPhoneOrder(moved, DEFAULTS, FRAMED), moved);
  const added = [...DEFAULTS, "models-cone"];
  assert.deepEqual(modelsPhoneOrder(added, DEFAULTS, FRAMED), added);
  const hidden = DEFAULTS.filter((id) => id !== "models-opening");
  assert.deepEqual(modelsPhoneOrder(hidden, DEFAULTS, FRAMED).slice(0, 5), ["models-lead", "models-view", ...FRAMED, "models-game-plan"]);
  const noView = DEFAULTS.filter((id) => id !== "models-view");
  assert.deepEqual(modelsPhoneOrder(noView, DEFAULTS, FRAMED), noView);
});

test("folds keep their cards mounted, open while customizing, and are nothing at all from 640 px", () => {
  const fold = src("components/PhoneFold.tsx"), panel = src("components/ModelsPanel.tsx"), stack = src("components/WidgetStack.tsx");
  assert.match(fold, /if \(!phone\) return <>\{children\}<\/>;/);
  assert.match(fold, /open=\{open \|\| forceOpen\}/);
  assert.match(fold, /<div className=\{bodyClassName\}>\{children\}<\/div>/, "always mounted: Copy for AI and the reads go on");
  assert.match(src("hooks/use-phone.ts"), /\(max-width: 639px\)/);
  assert.match(src("hooks/use-phone.ts"), /if \(window\.innerWidth >= NARROWEST_PX\) setPhone\(mql\.matches\)/, "a picture's 1 px window is no phone: the cards are not drawn again");
  assert.match(panel, /<PhoneFold id="records" forceOpen=\{editing\}/);
  assert.equal(panel.split('<PhoneFold id="board" warn={boardFault} forceOpen={customizing}').length - 1, 2, "the side cards' controls too, on the week board and the others");
  assert.match(panel, /<PhoneFold id="events" className="mt-2" forceOpen=\{customizing\}/);
  assert.match(stack, /drawOrder && !editing \? drawOrder\(layout\.order\) : layout\.order/, "Customize shows the saved order");
  assert.match(stack, /toolsHidden && !showState \? "hidden"/, "a save that waits or failed is never put away");
});

test("one control on a phone: five views, one symbol switch, one state line, one button for the tools", () => {
  const panel = src("components/ModelsPanel.tsx"), bar = panel.slice(panel.indexOf("function PhoneControlBar"), panel.indexOf("function WideControlBar"));
  for (const id of ["btn-horizon-${h}", "btn-horizon-years", "btn-symbol-${other}", "btn-models-refresh", "models-tools-toggle", "badge-models-session", "badge-models-updated", "models-page-state"]) assert.ok(bar.includes(id), id);
  assert.match(bar, /aria-label=\{`Showing \$\{now\}\. Switch to \$\{other\}`\}/);
  for (const inTools of ["<WeekImageButton />", 'testId="ai-context-copy-models"', "<WalkMapLink", "<RegimeChip"]) assert.ok(panel.slice(panel.indexOf("const onPhone")).includes(inTools), inTools);
});

test("the page's state is said once on a phone; a word of a card's own stays", () => {
  const state = src("components/models/pageState.tsx"), week = src("components/models/WeekBoardCards.tsx"), plan = src("components/models/GamePlanCard.tsx");
  // Review of 0a093591: a board that is stale beside a live model keeps its word on its cards.
  assert.match(state, /const words = useMemo\(\(\) => \(sample \? \["sample data"\] : NONE\), \[sample\]\);/, "only the sample is lifted off a live page");
  assert.match(state, /closed \? \[\.\.\.words, "closed", "last session", "market closed"\] : words/, "closed only when the model itself is");
  assert.match(state, /const said = useMemo\(\(\) => \(!phone \? NONE :/, "from 640 px nothing is left out");
  assert.match(week, /const chips = small \? face\.chips : face\.chips\.filter\(\(c\) => !said\.includes\(c\)\);/, "a day's own card keeps its word");
  assert.match(plan, /face\.chips\.filter\(\(c\) => !said\.includes\(c\)\)/);
  const closed = leadStatus({ session: "last-close", stale: false, chainStale: null, hasLevels: true, levelsAtMs: Date.UTC(2026, 11, 28, 21), priceAtMs: Date.UTC(2026, 11, 28, 21), priceFrom: "model" } as any);
  assert.ok(closed.line.startsWith(`${LEAD_CLOSED_NOTE} `));
  assert.match(src("components/models/ModelLeadBanner.tsx"), /\{closedSaid && <p className="bc-lead-read pb-2">\{LEAD_CLOSED_NOTE\}<\/p>\}/, "the sentence is behind the tap, not lost");
});

test("a closed fold says what is wrong with the figures inside it", () => {
  assert.equal(boardFault({ state: "ok", notRead: [] }), null);
  assert.equal(boardFault({ failed: "503: the option chain did not answer" })?.startsWith("Not read: "), true);
  assert.equal(boardFault({ state: "not_read", why: "the chain did not answer" }), "Not read: the chain did not answer");
  assert.equal(boardFault({ state: "stale", readAt: "12:10 PM ET" }), "Stale, read 12:10 PM ET");
  assert.equal(boardFault({ state: "partial", notRead: ["VIX"] }), "Not read: VIX");
  assert.equal(boardFault({ state: "stale", readAt: "12:10 PM ET", notRead: ["A", "B", "C"] }), "Stale, read 12:10 PM ET · 3 cards not read");
  assert.match(src("components/PhoneFold.tsx"), /\{warn && <span className="[^"]*text-amber-300"/);
  assert.match(src("components/ModelsPanel.tsx"), /chain\{chainStale \? " stale" : chainLast \? " of the last session" : ""\}/, "a stale chain is said on the closed line too");
});

test("the axis price and the Base path's start: one line on the phone's face when they print two numbers", () => {
  assert.equal(livePriceGap(7416.2, 7416.4, null), null);
  assert.equal(livePriceGap(7416, 7419, Date.UTC(2026, 11, 28, 18, 28)), "Price now 7,416; the paths start at 7,419, read 1:28 PM ET.");
  assert.match(src("components/GlobalEdgeBanner.tsx"), /alerts\.length > 2 \? `and \$\{alerts\.length - 1\} more alerts` : alerts\[1\]\?\.title/, "two alerts: both named");
});

test("the phone's chart: four labels, the price on its axis, each path's end, change and odds in tiles, the rest one tap away", () => {
  const chart = src("components/models/ModelPathChart.tsx");
  assert.match(chart, /if \(wider\.groups\.length > PHONE_LEVELS \|\| wider\.total > plotH \+ 8\) break;/, "the cap counts labels: two names at one price are one");
  assert.match(chart, /if \(phone\) return \([\s\S]{0,400}data-testid="batcave-chart-price"/);
  assert.match(chart, /data-testid="batcave-chart-ends"[\s\S]*\{l\.move1 &&[\s\S]*\{l\.odd &&/);
  assert.ok(chart.indexOf('data-testid="batcave-chart-ends"') < chart.indexOf('data-bc-image-key-end=""'), "Copy image keeps the tiles");
  assert.match(chart, /onClick=\{openLevelList\}[\s\S]{0,200}data-testid="batcave-chart-more-levels">\{more\}</);
  assert.match(chart, /\{phone && ends\.map\(\(e\) => <p key=\{`lp-\$\{e\.path\.kind\}`\}>/, "each path's full line is under How to read this chart");
});
