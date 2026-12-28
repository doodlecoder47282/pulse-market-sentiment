// Outlook under the straight-alpha rule (owner, 2026-12-08: "users want a clean effortless screen with straight
// alpha"). The compact forms the cards show (shared/outlookCompact.ts), the honest states they keep apart, and the
// wiring: one Details per card with the moved text word for word, Copy for AI on the tab, the expiry table scrolling
// inside its own box on a phone, and the phone scan's Outlook word budget (Part C3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { outlookWindows, expirySummary, rankLevels, outlookChart, outlookSentence, type OutlookEvent } from "../../shared/outlook";
import {
  CHART_CARD_TITLE, NEAREST_TITLE, dteReadChip, eventsStateChip, fullDatesIn, keyEvent, lastWeekday, nearestRow, nextEvents, nextEventsChip, oiStateChip, priceNowNote, shortEventName,
  strikeCoverageChip, visibleLevelName, visibleOutlookSentence, windowRow, windowRowText, windowSpan,
} from "../../shared/outlookCompact";
import { plainLevelName } from "../../shared/plainLevelName";
import { wordCount } from "../../shared/aiContext";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
// Outlook split into registered cards (HMDI-3): the tab, its one data module and its cards, read as one source.
const outlookSrc = () => ["Outlook.tsx", "outlook/outlookData.tsx", "outlook/OutlookCards.tsx"].map((f) => read(`client/src/components/${f}`)).join("\n");
const ev = (date: string, label: string, type: string): OutlookEvent => ({ date, label, type });
const c = (expiry: string, dte: number, side: "call" | "put", strike: number, oi: number, iv: number) => ({ expiry, dte, tYears: dte / 365, side, strike, oi, iv });

test("a window as one row: its days, the implied range with its ±, and its key event with a count of the rest", () => {
  assert.equal(windowSpan("2026-12-14", "2026-12-20"), "Dec 14–20");
  assert.equal(windowSpan("2026-12-28", "2027-01-03"), "Dec 28–Jan 3");
  assert.equal(windowSpan("2027-02-05", "2027-02-05"), "Feb 5");
  const events = [ev("2026-12-16", "VIX Dec Exp", "vix_exp"), ev("2026-12-18", "Dec Quad Witching", "quad_witching")];
  // The owner's example: "Dec 14–20 · 7,213–7,448 (±117) · Quad witching Dec 18".
  assert.equal(keyEvent(events)!.label, "Dec Quad Witching", "the calendar's importance first, then the date");
  assert.equal(keyEvent([ev("2027-01-08", "Jan Jobs Report (NFP)", "nfp"), ev("2027-01-27", "FOMC Decision", "fomc")])!.label, "FOMC Decision");
  assert.equal(keyEvent([ev("2027-01-20", "x", "other"), ev("2027-01-13", "y", "other")])!.label, "y", "same rank: the earlier");
  assert.equal(keyEvent([]), null);
  const ex = expirySummary([c("2026-12-11", 3, "call", 7330, 300, 0.2), c("2026-12-18", 10, "call", 7330, 900, 0.2), c("2026-12-24", 16, "call", 7330, 100, 0.2)], 7330);
  const ws = outlookWindows("2026-12-08", ex, events, 7330);
  const w2 = ws.find((w) => w.from === "2026-12-14")!;
  const r = windowRow(w2);
  assert.equal(r.span, "Dec 14–20");
  assert.match(r.range!, /^7,\d{3}–7,\d{3} \(±\d+\)$/);
  assert.equal(r.event, "Quad witching Dec 18");
  assert.equal(r.more, 1);
  assert.match(windowRowText(w2), /^Dec 14–20 · 7,\d{3}–7,\d{3} \(±\d+\) · Quad witching Dec 18 \+1 more$/);
  // No price: no range, said as such (never an empty slot read as a range of nothing).
  const noSpot = outlookWindows("2026-12-08", ex, [], null).find((w) => w.from === "2026-12-14")!;
  assert.equal(windowRow(noSpot).range, null);
  assert.match(windowRowText(noSpot), /no implied range/);
});

test("the event calendar's state: reading, not read, listed in part and none listed are four chips, never one", () => {
  assert.equal(eventsStateChip({ loading: false, failed: true, events: 0, warnings: 0 }), "events not read");
  assert.equal(eventsStateChip({ loading: true, failed: false, events: 0, warnings: 0 }), "reading events");
  assert.equal(eventsStateChip({ loading: false, failed: false, events: 3, warnings: 1 }), "events listed in part");
  assert.equal(eventsStateChip({ loading: false, failed: false, events: 0, warnings: 1 }), "no events listed · calendar in part");
  assert.equal(eventsStateChip({ loading: false, failed: false, events: 0, warnings: 0 }), "no events listed");
  assert.equal(eventsStateChip({ loading: false, failed: false, events: 4, warnings: 0 }), null);
  const evs = [ev("2026-12-10", "CPI Release", "cpi"), ev("2026-12-09", "FOMC Decision", "fomc"), ev("2026-12-07", "past", "other"), ev("2026-12-16", "VIX Dec Exp", "vix_exp")];
  assert.equal(nextEventsChip(evs, "2026-12-08"), "Next: FOMC Dec 9 · CPI Dec 10", "the owner's example");
  assert.equal(shortEventName(ev("2026-12-18", "Dec Quad Witching", "quad_witching")), "Quad witching");
  assert.equal(shortEventName(ev("2027-01-08", "Jan Jobs Report (NFP)", "nfp")), "Jobs report");
  assert.equal(shortEventName(ev("2027-01-08", "Something else", "other")), "Something else", "an unknown type keeps its label");
  assert.equal(nextEventsChip([], "2026-12-08"), null);
});

test("open interest and the shorter expiry read as chips: held, unavailable and live kept apart", () => {
  assert.equal(oiStateChip({ source: "held", sessionDate: "2026-12-04" }), "open interest held from Dec 4, 2026");
  assert.equal(oiStateChip({ source: "none", sessionDate: null }), "open interest unavailable");
  assert.equal(oiStateChip({ source: "live", sessionDate: null }), null);
  assert.equal(oiStateChip(null), null);
  assert.equal(dteReadChip(14), "next 14 days only");
  assert.equal(dteReadChip(60), null);
  assert.equal(dteReadChip(null), null);
});

test("the compact forms are short, and none says buy, sell, take or will", () => {
  for (const t of ["Next: FOMC Dec 9 · CPI Dec 10", "no events listed · calendar in part", "open interest held from Dec 4, 2026", "Dec 14–20 · 7,215–7,445 (±115) · Quad witching Dec 18 +1 more"]) {
    assert.ok(wordCount(t) <= 6, `${t}: ${wordCount(t)} words`);
  }
  const compact = read("shared/outlookCompact.ts").split("\n").filter((l) => /return|`|"/.test(l) && !/^\s*\/\//.test(l)).join("\n");
  assert.doesNotMatch(compact, /\b(buy|sell|take|will)\b/i);
});

test("wiring: every Outlook card is marked, has one Details and registers its context; Copy for AI on the tab", () => {
  const o = outlookSrc();
  // The expected cards, each said "hidden" or "collapsed" when Customize (HMDI-3) took it off the screen.
  assert.match(o, /<AiContextProvider tab="Outlook" expected=\{expected\}>/);
  assert.match(o, /const expected = useMemo\(\(\) => OUTLOOK_AI_EXPECTED\.map\(/);
  // One Copy for AI drawn at a time: in the header card on the tab, or in the stack's toolbar while the header is hidden
  // or collapsed.
  assert.equal(o.split("<AiContextButton ").length - 1, 2, "the header's button and the toolbar's, never both");
  assert.match(o, /\{d\.onTab && <AiContextButton testId="ai-context-copy-outlook" \/>\}/);
  assert.match(o, /lead=\{headerShown \? undefined : <AiContextButton testId="ai-context-copy-outlook" \/>\}/);
  for (const id of ["outlook-header", "outlook-chart", "outlook-levels", "outlook-expiries", "outlook-windows"]) {
    assert.match(o, new RegExp(`data-card="${id}"`), `${id} marked for the phone scan`);
    assert.equal(o.split(`<CardDetails id="${id}"`).length - 1, 1, `${id}: one Details`);
    assert.ok(o.indexOf(`<CardDetails id="${id}"`) > o.indexOf(`data-card="${id}"`), `${id}: its Details is inside it`);
  }
  assert.match(o, /data-card="outlook-nearest"/, "the nearest levels are the chart card's key levels, measured on their own");
  assert.doesNotMatch(o, /<QuickDetails /, "never a QuickDetails id (several tests deep-equal those lists)");
  // The labels say what is behind the tap.
  assert.match(o, /label=\{`Details · \$\{levels\.length\} \$\{levels\.length === 1 \? "level" : "levels"\}`\}/);
  assert.match(o, /label=\{`Details · \$\{ahead\.length\} \$\{ahead\.length === 1 \? "expiry" : "expiries"\}`\}/);
});

test("moved, not deleted: the subtitle, legend, list, table, notes and window lines are in the Details; states stay as chips", () => {
  const o = outlookSrc();
  for (const s of [
    "Mapped levels, option expiries, the range option prices imply and scheduled events, from now to the last expiry read. Not a forecast.",
    "range option prices imply (one standard deviation; not a forecast)",
    "The picture and the list beside it show the nearest two lines each way; levels within a few points of each other share one line.",
    "A level is a mapped price, not a target.",
    "The level board could not be read (the request failed); its levels are missing from this list.",
    "The board's levels are for the ${fullDate(board.data.forSession)} session.",
    "Only the next ${dteRead} days of expiries could be read this time (the longer read failed)",
    "Max pain: the strike where that expiry's options pay holders least",
    "This is not a calendar with nothing on it.",
    "This is not a list of no expiries.",
  ]) assert.ok(o.includes(s), s);
  // The header: the title, the SPX price, "last session" (the chain's state chip) and "not a forecast" as chips, the read time.
  const head = o.slice(o.indexOf('data-card="outlook-header"'), o.indexOf('<CardDetails id="outlook-header"'));
  assert.match(head, /<DataStateChip [^\n]*lastSession=\{audit\.data\?\.chainLastSession \?\? null\}/);
  assert.match(head, /data-testid="outlook-not-forecast">not a forecast</);
  assert.match(head, /data-testid="outlook-read-at"/);
  assert.match(head, /<span>SPX \{px\(spot\)\}<\/span>/);
  assert.doesNotMatch(head, /Mapped levels, option expiries/, "the subtitle is in the Details");
  // Price and time: the sentence, the picture and the nearest rows stay; the next events are a chip; legend and lists behind the tap.
  const chartCard = o.slice(o.indexOf('data-card="outlook-chart"'), o.indexOf('<CardDetails id="outlook-chart"'));
  assert.match(chartCard, /data-testid="outlook-sentence"/);
  assert.match(chartCard, /data-testid="outlook-next-events">\{nextChip\}</);
  assert.match(chartCard, /<RangeChart [^\n]*testId="outlook-chart"/);
  assert.match(read("client/src/components/RangeChart.tsx"), /data-testid=\{testId\} data-word-budget="data"/, "the picture is data, not card words");
  assert.doesNotMatch(chartCard, /range option prices imply \(one standard deviation/);
  assert.doesNotMatch(chartCard, /data-testid="outlook-not-drawn"/);
  // Every level and every expiry: only behind the tap; state chips on the card.
  const levelsCard = o.slice(o.indexOf('data-card="outlook-levels"'), o.indexOf('<CardDetails id="outlook-levels"'));
  assert.doesNotMatch(levelsCard, /levels\.map\(/);
  for (const chip of [">board not read<", "{`levels ${spx.levelsState}`}", ">option-map levels left out<", ">collar not read<"]) assert.ok(levelsCard.includes(chip), chip);
  const expCard = o.slice(o.indexOf('data-card="outlook-expiries"'), o.indexOf('<CardDetails id="outlook-expiries"'));
  assert.doesNotMatch(expCard, /<table/);
  for (const chip of ["{oiChip}", "{dteChip}", ">no open interest read<"]) assert.ok(expCard.includes(chip), chip);
  // Windows: one row each; the largest-expiry lines and the range note behind the tap.
  const winCard = o.slice(o.indexOf('data-card="outlook-windows"'), o.indexOf('<CardDetails id="outlook-windows"'));
  // The rows come from the card's face (shared/outlookFace.ts windowsFace), which keeps the card within its budget.
  assert.match(winCard, /const r = face\.rows\[k\];/);
  assert.match(winCard, /data-testid="outlook-windows-line">\{face\.line\}</);
  assert.doesNotMatch(winCard, /windowLines\(w\)|WINDOW_RANGE_NOTE/);
  // Nothing on the cards says buy, sell, take or will (house rule).
  const code = o.split("\n").filter((l) => !/^\s*(\/\/|\{\/\*)/.test(l)).join("\n");
  assert.doesNotMatch(code, /\b(buy|sell|take|will)\b/i);
});

test("the expiry table scrolls sideways inside its own box at 390 px (the implied-move column was cut off)", () => {
  const o = outlookSrc();
  // A grid item is as wide as its widest content unless told otherwise: both cards in the row take min-w-0.
  assert.match(o, /<div className=\{`\$\{CARD\} min-w-0`\} data-testid="outlook-levels"/);
  assert.match(o, /<div className=\{`\$\{CARD\} min-w-0`\} data-testid="outlook-expiries"/);
  assert.match(o, /<div className="hscroll-contain hscroll-hint" data-testid="outlook-expiries-scroll">\s*<table className="w-full min-w-\[420px\] text-xs">/);
});

test("the phone scan budgets words per Outlook card (Part C3), in its own shard, with worst states and the table check", () => {
  const scan = read("tests/ux/phone-layout-scan.mjs");
  assert.match(scan, /const KNOWN_PARTS = \[[^\]]*"C3"[^\]]*\];/);
  assert.match(scan, /if \(PARTS\.has\("C3"\)\) try \{/);
  assert.match(scan, /outlook card words at \$\{vp\.width\}px\$\{tag\}, word budget \$\{CARD_WORD_BUDGET\}/);
  assert.match(scan, /outlookWorst\("stale"\)/);
  assert.match(scan, /outlookWorst\("failed"\)/);
  assert.match(scan, /outlook expiry table at \$\{vp\.width\}px/);
  assert.match(scan, /outlook Copy for AI at 390px/);
  const wf = read(".github/workflows/quant-fixes.yml");
  // Later word-budget parts (Regime Part C5) join the same case: Part C3 is still in it.
  assert.match(wf, /case ",\$SCAN_PARTS," in \*,C,\*\|\*,C2,\*\|\*,C3,\*(\|\*,(C\d|W\d+|X),\*)*\)/, "the base build is served for the before count");
  assert.match(wf, /grep -q 'outlook card words at 390px, word budget' "\$SCAN_LOG"/);
  assert.match(wf, /grep -c 'outlook card words at 390px-worst' "\$SCAN_LOG"\)" -ge 2 \]/);
  assert.match(wf, /grep -q 'outlook expiry table at 390px:' "\$SCAN_LOG"/);
  assert.match(read(".github/ci/tab-plan.mjs"), /\{ shard: "phone-outlook", kind: "demo", scan_parts: "C3", base_demo: "1" \}/);
});

test("review of #353: the worst real level names keep the picture's card and its nearest list at 40 words or fewer", () => {
  // The longest names the board and the option map give, each line joined with others within a few points (so every
  // row carries "+N more"), the pivot nearest above, a level at the price, and the longest "Next" chip.
  const spot = 7330;
  const lv = rankLevels([
    { price: 7345, label: "pivot 7,345 + prior-day high 7,346 + today's open 7,347", source: "level board" },
    { price: 7373, label: "pivot R1 7,373 + prior-week high 7,374 + 20-session high 7,375 + 62-session high 7,376", source: "level board" },
    { price: 7330, label: "straddle low 7,330 + prior-day close 7,330 + month open 7,331 + week open 7,329 + prior-month close 7,330 + magnet below 7,330 + pin 7,330", source: "option map, joined with board levels within a few points" },
    { price: 7300, label: "pivot S1 7,300 + prior-day low 7,299 + opening-range low 7,301", source: "level board" },
    { price: 7288, label: "max pain, Dec 8 expiry", source: "open interest" },
    { price: 7287, label: "prior-week low 7,287 + 20-session low 7,286", source: "level board" },
  ], spot);
  const ex = expirySummary([c("2026-12-11", 3, "call", 7330, 300, 0.2), c("2027-01-15", 38, "call", 7330, 900, 0.2)], spot);
  const ch = outlookChart("2026-12-08", spot, ex, lv, [])!;
  const next = nextEventsChip([ev("2026-12-16", "VIX Dec Exp", "vix_exp"), ev("2026-12-18", "Dec Quad Witching", "quad_witching")], "2026-12-08")!;
  assert.equal(next, "Next: VIX expiry Dec 16 · Quad witching Dec 18");
  const shown = visibleOutlookSentence(ch.levels)!;
  const chartCard = [CHART_CARD_TITLE, next, shown, "Details"].join(" ");
  const px = (n: number) => Math.round(n).toLocaleString("en-US");
  const row = (l: (typeof ch.levels)[number]) => { const r = nearestRow(l); return [r.name, r.more, px(l.price)].filter(Boolean).join(" "); };
  const nearest = [NEAREST_TITLE, ...ch.levels.filter((l) => l.side === "above").map(row), "Price now", ...priceNowNote(ch.levels.filter((l) => l.side === "at")).map((t) => `· ${t}`), px(spot), ...ch.levels.filter((l) => l.side === "below").map(row)].join(" ");
  assert.ok(wordCount(chartCard) <= 40, `chart card ${wordCount(chartCard)} words: ${chartCard}`);
  assert.ok(wordCount(nearest) <= 40, `nearest list ${wordCount(nearest)} words: ${nearest}`);
  // What the card used to draw for the same read: over the budget (the review's 41 and 42 words).
  const fullSentence = outlookSentence(ch.levels, plainLevelName)!;
  assert.match(fullSentence, /It is sitting on a mapped level now\./, "the full sentence stays the AI read");
  const oldRow = (l: (typeof ch.levels)[number]) => [plainLevelName(l.short), l.also > 0 ? `· ${l.also} more here` : null, px(l.price)].filter(Boolean).join(" ");
  const oldNearest = [NEAREST_TITLE, ...ch.levels.filter((l) => l.side === "above").map(oldRow), "Price now", ...ch.levels.filter((l) => l.side === "at").map((l) => `· on ${plainLevelName(l.short)} and ${l.also} more`), px(spot), ...ch.levels.filter((l) => l.side === "below").map(oldRow)].join(" ");
  assert.ok(wordCount(oldNearest) > 40, `the old rows: ${wordCount(oldNearest)} words`);
  // The visible names: no pivot definition, no at-the-price clause; the extra levels as "+N more".
  assert.doesNotMatch(chartCard + nearest, /average of high, low and close|sitting on a mapped level|more here/);
  assert.equal(visibleLevelName("pivot"), "yesterday's pivot");
  assert.equal(visibleLevelName("pivot R1"), "resistance from yesterday's pivot (R1)", "a short tag in brackets stays");
  assert.deepEqual(nearestRow({ short: "pin", also: 2 }), { name: "close magnet", more: "+2 more" });
  assert.deepEqual(priceNowNote([{ short: "zero gamma", also: 6 }]), ["on turning point +6 more"]);
  assert.equal(visibleOutlookSentence([{ side: "at", distPts: 0, short: "pin" }]), null, "only a level at the price: the row says it");
});

test("review of #353: the calendar read in part, the range's own date, the collar and strike-range chips, full dates", () => {
  // The picture's chip is the calendar's own state when no event is named: in part is never folded into none.
  const o = outlookSrc();
  assert.match(o, /const chartEventsChip = nextChip \? null : eventsChip;/);
  assert.match(o, /className=\{cal\.isError \|\| calWarnings\.length \? CHIP_WARN : CHIP_QUIET\} data-testid="outlook-chart-events-state"/);
  assert.match(o, /data-testid="outlook-collar-chip"[^>]*>collar not on file</);
  assert.match(o, /data-testid="outlook-coverage-chip"[^>]*>\{coverageChip\}</);
  assert.match(o, /value: nextEvents\(events, today\)\.map/, "the AI text reads the chip's own sorted list");
  assert.equal(strikeCoverageChip({ complete: false }), "strike range read in part");
  assert.equal(strikeCoverageChip({ complete: true }), null);
  assert.equal(strikeCoverageChip(null), null);
  assert.deepEqual(nextEvents([ev("2026-12-18", "b", "x"), ev("2026-12-09", "a", "x"), ev("2026-12-01", "old", "x")], "2026-12-08").map((e) => e.label), ["a", "b"]);
  assert.equal(fullDatesIn("the strikes on file expired at the 2026-06-30 roll; schedule ends 2027-01-27."), "the strikes on file expired at the Jun 30, 2026 roll; schedule ends Jan 27, 2027.");
  // "by <date>" when the range runs to an expiry before the window's last weekday (Dec 25, 2026 is a holiday: by Dec 24).
  assert.equal(lastWeekday("2026-12-27"), "2026-12-25");
  assert.equal(lastWeekday("2026-12-31"), "2026-12-31");
  const ex = expirySummary([c("2026-12-11", 3, "call", 7330, 300, 0.2), c("2026-12-24", 16, "call", 7330, 100, 0.2), c("2027-01-15", 38, "call", 7330, 900, 0.2)], 7330);
  const ws = outlookWindows("2026-12-08", ex, [], 7330);
  assert.equal(windowRow(ws.find((w) => w.from === "2026-12-21")!).by, "by Dec 24");
  assert.equal(windowRow(ws[0]).by, null, "Dec 11 is the last weekday of Dec 8 to 13");
  assert.match(windowRowText(ws.find((w) => w.from === "2026-12-21")!), /\(±\d+\) by Dec 24/);
  assert.match(o, /\{r\.by && <span className="font-sans text-muted-foreground"> \{r\.by\}<\/span>\}/);
  // Scan: the chart card's in-part chip is checked in the worst state, and the copied text in every worst state.
  const scan = read("tests/ux/phone-layout-scan.mjs");
  assert.match(scan, /\["outlook-chart", \/calendar in part\/\]/);
  assert.match(scan, /outlook Copy for AI at \$\{vp\.width\}px\$\{tag\}/);
});
