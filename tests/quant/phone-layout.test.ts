// Phone row rules (owner's iPhone, 2026-12-07): shared/phoneLayout.ts, and the flow card that follows them.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boxesOverlap, isStarvedText, judgeRow, wordCount, ROW_MAX_HEIGHT_PX, STARVED_MIN_WIDTH_PX } from "../../shared/phoneLayout";

test("words are counted without separators", () => {
  assert.equal(wordCount("236,135 traded at about $3.25 each · 57.5x open interest · last trade below the bid"), 14);
  assert.equal(wordCount("$76.74M"), 1);
  assert.equal(wordCount(" · / "), 0);
  assert.equal(wordCount(null), 0);
});

test("starved text: narrower than 80 px with more than 3 words", () => {
  assert.equal(STARVED_MIN_WIDTH_PX, 80);
  assert.equal(isStarvedText(46, "236,135 traded at about $3.25 each"), true);
  assert.equal(isStarvedText(79.9, "one two three four"), true);
  assert.equal(isStarvedText(80, "one two three four"), false);
  assert.equal(isStarvedText(46, "723 put"), false, "a short label may be narrow");
  assert.equal(isStarvedText(46, "one two three"), false, "three words is the limit, not over it");
  assert.equal(isStarvedText(0, "one two three four"), false, "an element that is not drawn is not judged");
});

test("boxes that only touch do not overlap; boxes that cover each other do", () => {
  const a = { left: 0, top: 0, right: 100, bottom: 20 };
  assert.equal(boxesOverlap(a, { left: 100, top: 0, right: 160, bottom: 20 }), false);
  assert.equal(boxesOverlap(a, { left: 0, top: 20, right: 100, bottom: 40 }), false);
  assert.equal(boxesOverlap(a, { left: 90, top: 5, right: 160, bottom: 25 }), true);
});

test("the row seen on the owner's phone fails all three rules; the stacked row passes", () => {
  const detail = "236,135 traded at about $3.25 each · 57.5x open interest · last trade below the bid";
  const before = judgeRow({ height: 800, texts: [
    { text: "723 put expires Dec 7, 2026 · 0 days out", width: 180, boxes: [{ left: 12, top: 300, right: 192, bottom: 400 }] },
    { text: detail, width: 46, boxes: [{ left: 204, top: 0, right: 250, bottom: 800 }] },
    { text: "$76.74M", width: 86, boxes: [{ left: 240, top: 380, right: 326, bottom: 408 }] },
  ] });
  assert.equal(before.ok, false);
  assert.equal(before.tooTall, true);
  assert.equal(before.starved.length, 1);
  assert.equal(before.overlaps.length, 1);
  const after = judgeRow({ height: 104, texts: [
    { text: "723 put", width: 240, boxes: [{ left: 12, top: 8, right: 100, bottom: 36 }] },
    { text: "$76.74M", width: 86, boxes: [{ left: 292, top: 10, right: 378, bottom: 34 }] },
    { text: "expires Dec 7, 2026 · 0 days out", width: 366, boxes: [{ left: 12, top: 38, right: 240, bottom: 58 }] },
    { text: detail, width: 366, boxes: [{ left: 12, top: 60, right: 378, bottom: 78 }, { left: 12, top: 78, right: 200, bottom: 96 }] },
  ] });
  assert.deepEqual(after, { ok: true, tooTall: false, starved: [], overlaps: [] });
  assert.equal(judgeRow({ height: ROW_MAX_HEIGHT_PX, texts: [] }).tooTall, true, "the limit itself is too tall: under 160");
});

test("the flow card stacks its row on a phone and returns to one line from 768 px", () => {
  const card = readFileSync(new URL("../../client/src/components/TickerFlowCard.tsx", import.meta.url), "utf8");
  // Phone: two columns (name | dollars); the expiry and the detail each span both, so they get the full width.
  assert.match(card, /data-testid="ticker-flow-row" data-tier=\{t\.tier\} className=\{`grid grid-cols-\[minmax\(0,1fr\)_auto\][^`]* md:grid-cols-\[auto_auto_minmax\(0,1fr\)_auto\]/);
  assert.match(card, /data-testid="ticker-flow-row-tier" className=\{`order-5 col-span-2 min-w-0 [^`]*md:col-span-4/, "the tier line has the full width too");
  assert.match(card, /data-testid="ticker-flow-row-expiry" className="order-3 col-span-2 [^"]*md:col-span-1/);
  assert.match(card, /data-testid="ticker-flow-row-detail" className="order-4 col-span-2 [^"]*md:col-span-1/);
  assert.match(card, /data-testid="ticker-flow-row-dollars" className=\{`order-2 justify-self-end/);
  assert.ok(!/grid-cols-\[auto_1fr_auto\]/.test(card), "the three-column row that starved the middle is gone");
  assert.ok(!/absolute/.test(card), "nothing in the row is positioned over anything else");
});

test("rows with a level or ticker on the left and a tag on the right give the sentence its own line on a phone", () => {
  const levels = readFileSync(new URL("../../client/src/components/ChartLevelsCard.tsx", import.meta.url), "utf8");
  // The reader's own levels: level | tag | remove on line one; the note spans all three columns under them.
  assert.match(levels, /className="grid grid-cols-\[minmax\(0,1fr\)_auto_44px\][^"]* sm:grid-cols-\[64px_minmax\(0,1fr\)_auto_28px\]" data-testid=\{`chart-level-\$\{c\.level\}`\}/);
  assert.match(levels, /className="order-4 col-span-3 min-w-0 [^"]*sm:order-2 sm:col-span-1" data-testid=\{`chart-level-note-/);
  // The board's levels: level | tag on line one; the note spans both under them.
  assert.match(levels, /className="grid grid-cols-\[minmax\(0,1fr\)_auto\][^"]* sm:grid-cols-\[64px_minmax\(0,1fr\)_auto\]" data-testid=\{`chart-level-auto-/);
  assert.ok(!/"grid grid-cols-\[64px_minmax\(0,1fr\)_auto(_44px)?\] items-center/.test(levels), "no phone row keeps the note between the level and the tag");
  const log = readFileSync(new URL("../../client/src/components/SetupLogCard.tsx", import.meta.url), "utf8");
  assert.match(log, /className="grid grid-cols-\[minmax\(0,1fr\)_auto\][^"]* sm:grid-cols-\[auto_minmax\(0,1fr\)_auto\]"/);
  assert.match(log, /className="order-3 col-span-2 min-w-0 [^"]*sm:order-2 sm:col-span-1"/);
});

test("every data table on the Regime and Edge Lab tabs that had no scroll box now sits in one", () => {
  for (const f of ["JPMCollarPanel.tsx", "edgelab/IvRvPanel.tsx"]) {
    const src = readFileSync(new URL(`../../client/src/components/${f}`, import.meta.url), "utf8");
    const tables = (src.match(/<table/g) ?? []).length;
    assert.ok(tables >= 1 && (src.match(/hscroll-contain/g) ?? []).length >= tables, f);
  }
});

test("cases the 390 px sweep measured on the sample edition (2026-12-07) are fixed where they were drawn", () => {
  const read = (f: string) => readFileSync(new URL(`../../client/src/components/${f}`, import.meta.url), "utf8");
  // Chart tab, pivot magnets: "+ Quarterly resistance 3, 45-day ceiling" was a 71 px column four lines deep.
  const outlook = read("TickerOutlookCard.tsx");
  assert.match(outlook, /className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0\.5 text-xs"\s+data-testid=\{`pivot-\$\{l\.label\}`\}/);
  assert.match(outlook, /className="order-3 min-w-0 basis-full [^"]*sm:order-2 sm:flex-1 sm:basis-0" data-testid=\{`pivot-stacked-/);
  // Models tab, chain audit tables: "loaded 1:45:55 PM ET" was a 49 px cell three lines deep; the table scrolls in its own box.
  const audit = read("ChainAudit.tsx");
  assert.equal((audit.match(/<span className="whitespace-nowrap text-\[11px\] text-muted-foreground">loaded \{fmtClockET\(data\.asOf\)\} ET<\/span>/g) ?? []).length, 2);
  assert.ok(!/<span className="text-\[11px\] text-muted-foreground">loaded /.test(audit));
  // Cosmos tab: five sub-tab names printed over each other; each tab now keeps its width and the strip scrolls.
  assert.match(read("CosmosPanel.tsx"), /\.cosmos-panel \.cm-sub-tab \{ flex: 0 0 auto; white-space: nowrap; \}/);
});

test("the dealer gamma tiles set their phone width as a flex basis, which the 44 px touch rule cannot override", () => {
  const dash = readFileSync(new URL("../../client/src/pages/dashboard.tsx", import.meta.url), "utf8");
  const tile = /function KeyStat\([\s\S]*?className=\{`([^`]*)`\}/.exec(dash)?.[1] ?? "";
  assert.match(tile, /flex-\[1_1_132px\]/);
  assert.ok(!/\bflex-1\b/.test(tile), "flex-1 (a zero basis) let six tiles share one 310 px row");
  // The rule that beat min-w-[90px]: still there, and still the reason.
  const css = readFileSync(new URL("../../client/src/index.css", import.meta.url), "utf8");
  assert.match(css, /\[role="button"\]:not\(\[data-tap-exempt\]\) \{\s*min-width: 44px !important;/);
});
