// Straight alpha (owner, 2026-12-08): each card shows its straight read; everything else sits in one closed Details
// disclosure per card and goes, with the read, into the tab's "Copy for AI" text. shared/aiContext.ts is the text
// side of that pattern; the wiring checks below hold the Heatseeker tab to it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  AI_CONTEXT_PREAMBLE, CARD_WORD_BUDGET, cleanLines, formatAiCard, formatAiContext, rateWithN, tokenCount, wordCount,
} from "../../shared/aiContext";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("a word holds a letter: numbers, prices and percentages are data, separators are nothing", () => {
  assert.equal(wordCount(""), 0);
  assert.equal(wordCount("Calming above 7,250"), 2);
  assert.equal(wordCount("50%: 7,240–7,260 · 80%: 7,230–7,270"), 0);
  assert.equal(wordCount("62% · n=140"), 1, "n=140 is a word, 62% is not");
  assert.equal(wordCount("$SPX · 0DTE · exp 2026-12-08"), 3);
  assert.equal(wordCount("  read   1:52 PM ET "), 3);
  assert.equal(tokenCount("50%: 7,240–7,260 · 80%: 7,230–7,270"), 4);
  assert.equal(tokenCount("Calming above 7,250 ·"), 3);
  assert.equal(CARD_WORD_BUDGET, 40);
});

test("a rate travels with its n", () => {
  assert.equal(rateWithN("62%", 140), "62% · n=140");
  assert.equal(rateWithN("62%", 1400), "62% · n=1,400");
  assert.equal(rateWithN("62%", null), "62% · n unknown");
  assert.equal(rateWithN("62%", undefined), "62% · n unknown");
  assert.equal(rateWithN("62%", Number.NaN), "62% · n unknown");
});

test("cleanLines drops empties and false, and collapses JSX whitespace", () => {
  assert.deepEqual(cleanLines(["a  b\n  c", null, undefined, false, "  ", "d"]), ["a b c", "d"]);
});

test("a card is written out with its read, time, states, figures (n kept), rules and every Details line", () => {
  const t = formatAiCard({
    id: "x", title: "Map header", read: "Price 7,250.  Calming above 7,300.", readAt: "1:52 PM ET",
    states: ["chain stale", ""], rules: ["Score = 50% |GEX| + 30% OI + 20% charm."],
    figures: [{ label: "Touch rate", value: "62%", n: 140, tag: "graded" }, { label: "Turning point", value: "7,240", tag: "same as Signals" }, { label: "Odds", value: "31%", n: null }],
    details: ["First line.", "  Second   line. "],
  });
  assert.match(t, /^## Map header\nRead: Price 7,250\. Calming above 7,300\.\nRead at: 1:52 PM ET\nData state: chain stale\n/);
  assert.match(t, /- Touch rate: 62% · n=140 \[graded\]/);
  assert.match(t, /- Turning point: 7,240 \[same as Signals\]/);
  assert.match(t, /- Odds: 31% · n unknown/);
  assert.match(t, /Rules:\n- Score = 50%/);
  assert.match(t, /Details \(closed on screen\):\n- First line\.\n- Second line\.$/);
  assert.match(formatAiCard({ id: "y", title: "T" }), /Read at: time not stated/, "a missing time is said, not invented");
});

test("a tab's block: preamble, cards top to bottom, then the cards that were not read on this screen", () => {
  const t = formatAiContext({
    tab: "Heatseeker", copiedAt: "1:55 PM ET on 2026-12-08",
    cards: [{ id: "b", title: "Second", order: 20 }, { id: "a", title: "First", order: 10 }, { id: "c", title: "No order" }],
    notLoaded: [{ id: "a", title: "First", why: "closed" }, { id: "z", title: "Path to the close", why: "its section was closed" }],
  });
  assert.ok(t.startsWith(AI_CONTEXT_PREAMBLE.join(" ")));
  assert.match(t, /Tab: Heatseeker\. Copied at 1:55 PM ET on 2026-12-08\. Cards: 3\./);
  assert.ok(t.indexOf("## First") < t.indexOf("## Second") && t.indexOf("## Second") < t.indexOf("## No order"));
  assert.match(t, /## Not read on this screen\n- Path to the close: its section was closed\n$/);
  assert.doesNotMatch(t, /- First: closed/, "a card that registered is not listed as missing");
  // The desk calls no AI and gives no instruction; the preamble says so and uses no instruction language.
  assert.match(AI_CONTEXT_PREAMBLE.join(" "), /calls no AI, places no orders/);
  assert.doesNotMatch(AI_CONTEXT_PREAMBLE.join(" "), /\bwill\b/);
});

test("wiring: the shared pieces exist and copy only to the clipboard", () => {
  const det = src("client/src/components/CardDetails.tsx");
  assert.match(det, /const KEY = \(id: string\) => `batcave:details:\$\{id\}`;/, "remembered per card on this device");
  assert.match(det, /window\.localStorage\.getItem\(KEY\(id\)\) === "1"/, "closed unless the reader opened it");
  assert.match(det, /aria-expanded=\{open\}/);
  assert.match(det, /\{open && \(/, "closed content is not mounted");
  const ai = src("client/src/components/AiContext.tsx");
  assert.match(ai, /navigator\.clipboard\.writeText\(text\)/);
  assert.doesNotMatch(ai, /fetch\(|apiRequest|anthropic|openai/i, "the button builds text and copies it; nothing is sent");
  assert.match(ai, /"Copy for AI"/);
  // A plain-http page has no navigator.clipboard: the copy command is the fallback, and the button keeps the text
  // it copied and how, which the phone scan reads (CI serves the sample edition over http on the runner's address).
  assert.match(ai, /document\.execCommand\("copy"\)/);
  assert.match(ai, /data-ai-copied=\{copied\?\.text\}/);
  assert.match(ai, /data-ai-path=\{copied\?\.path\}/);
  assert.match(src("tests/ux/phone-layout-scan.mjs"), /getAttribute\("data-ai-copied"\)/);
  assert.match(ai, /formatAiContext\(/);
});

test("wiring: every card on the Heatseeker tab has its Details and registers its context", () => {
  const h = src("client/src/components/Heatseeker.tsx");
  for (const id of ["heat-header", "heat-grid", "heat-bands", "heat-profile", "heat-sticky", "heat-oi-state"]) {
    assert.match(h, new RegExp(`<CardDetails id="${id}"`), `${id} Details`);
    assert.match(h, new RegExp(`id: "${id}"`), `${id} AI context`);
  }
  assert.match(h, /<AiContextButton testId="ai-context-copy-heatseeker" \/>/, "one Copy for AI button on the tab");
  for (const [f, id] of [["OdteForward", "odte-forward"], ["DepthSkewFlow", "heat-depth-skew-flow"], ["LiveOdteTracker", "heat-tracker"], ["Killbox", "killbox"]]) {
    const s = src(`client/src/components/${f}.tsx`);
    assert.match(s, new RegExp(`<CardDetails id="${id}"`), `${f} Details`);
    // Depth · Skew · Flow and the tracker build their AI cards in lib/heatAiCards.ts (from the newest reply, #370).
    const withCards = f === "DepthSkewFlow" || f === "LiveOdteTracker" ? s + src("client/src/lib/heatAiCards.ts") : s;
    assert.match(withCards, new RegExp(`id: "${id}"`), `${f} AI context`);
    assert.match(s, new RegExp(`data-card="${id}"`), `${f} marks its card for the phone scan`);
  }
  const d = src("client/src/pages/dashboard.tsx");
  const tab = d.slice(d.indexOf('<TabsContent value="heatseeker"'), d.indexOf('<TabsContent value="tradedesk"'));
  // The tab's provider (heatseeker/HeatAiProvider.tsx, HMDI-3 part 4) holds the tab's whole Customize stack, the path
  // to the close included (its last card, heatseeker/HeatLiveCards.tsx).
  assert.ok(tab.indexOf("<HeatAiProvider>") >= 0 && tab.indexOf("<HeatAiProvider>") < tab.indexOf("<Heatseeker ") && tab.indexOf("</HeatAiProvider>") > tab.indexOf("<Heatseeker "), "the provider holds every card on the tab");
  assert.match(src("client/src/components/heatseeker/HeatAiProvider.tsx"), /<AiContextProvider tab="Heatseeker" expected=\{expected\}>/);
  assert.match(src("client/src/components/heatseeker/HeatLiveCards.tsx"), /<OdteForward \/>/);
  // Moved, not deleted: sentences that used to be on the main surface are in the Details text.
  for (const s of [
    "The dealer gamma structure panel on Signals and the turning point on the Models pivot chart (its ${levelSetLabel(\"month45\")}) use every expiry out to 45 days",
    "Dealer-positioning assumption (Schwab has no open/close or customer-type data)",
    "Tap any strike to open the contract chart. Hover GEX cells for call/put split.",
    "weighted centers of gamma, volume, OI and charm. Tight zones, not wide ranges.",
    "Score = 50% |GEX| + 30% OI density + 20% charm acceleration.",
    "GEX bars (left, $ per 1% move) · DEX/Vanna/Charm (right). Dashed = your saved levels · solid = the price.",
  ]) assert.ok(h.includes(s), s);
  // Honest states stay on screen as chips.
  assert.match(h, /data-testid="heatseeker-oi-flag" title=\{oiFlag \?\? undefined\}>\{oiChip\}</);
  assert.match(h, /oiFlag, signFragile \? "sign depends on the dealer assumption"/, "the AI states keep the full OI wording");
  // The badge and the chain chip as drawn, in the header's AI states (review, 2026-12-08).
  assert.match(h, /`badge: \$\{liveness\.label\}`, `chain chip: \$\{chainChip\}/);
  assert.match(h, /data-testid="heatseeker-sign-fragile" title="[^"]+">sign assumption-dependent</);
  // Expiry chips are dates, not ISO strings; the full date is in Details and the AI text (owner, 2026-12-06).
  assert.match(h, /\{`\$\{symbol\} · \$\{dte\}DTE · exp \$\{shortDate\(expiry\)\}`\}/);
  assert.match(h, /`Expiry \$\{fullDate\(expiry\)\} \(\$\{dte\}DTE\)\.`/);
  const o = src("client/src/components/OdteForward.tsx");
  assert.match(o, /title=\{`expiry \$\{fullDate\(data\.expiry\)\}`\} data-testid="odte-expiry">\{`\$\{data\.symbol\} · exp \$\{shortDate\(data\.expiry\)\} · \$\{sessionChip\}`\}/);
  // Review, 2026-12-08: the dealer centre's "heuristic" tag is drawn whether the line is on or off (dimmed when off),
  // and an options centre under half a strike from the price says no lean is readable.
  const centres = o.slice(o.indexOf('data-testid="odte-projected-close"'), o.indexOf("ref={setWrap}"));
  assert.match(centres, /\{" "\}<span className="font-sans text-\[11px\] text-pink-300\/90" data-testid="odte-overlay-note">heuristic<\/span><\/span>/);
  assert.doesNotMatch(centres, /showOverlay && <> <span[^>]*odte-overlay-note/);
  assert.match(centres, /proj\.implied\.withinGrid && <>[^\n]*data-testid="odte-proj-no-lean"[^\n]*>no lean readable</);
  // The Wiener read time carries its date when it is not from today (ET).
  // The chain's read time is on the card itself (phones have no hover; confirmation review, 2026-12-08): the
  // compact note writes "4:00 PM ET · 11.7h" (with the day when not today), and the first Details line and the AI
  // "Read at" carry the same time with its full date, from one string.
  assert.match(o, /<AsOfNote asOf=\{data\.chainAsOfMs \?\? null\} label="chain" compact showLabel=\{!data\.chainStale\} \/>/);
  assert.match(src("client/src/components/AsOfNote.tsx"), /\{compact \? asOfStampText\(asOf\) : asOfText\(asOf\)\}/);
  assert.match(src("client/src/lib/asOf.ts"), /return `\$\{etTimeLabel\(t\)\}\$\{day\} · \$\{short\}`;/);
  assert.match(o, /const chainRead = data\.chainAsOfMs \? `\$\{etTimeLabel\(data\.chainAsOfMs\)\} on \$\{fullDate\(etDate\(data\.chainAsOfMs\)\)\}` : null;/);
  assert.match(o, /`Expiry \$\{fullDate\(data\.expiry\)\}; \$\{sessionWords\}; chain read \$\{chainRead \?\? "time unknown"\}/);
  assert.match(o, /readAt: chainRead,/);
  assert.match(o, /n: sc \? sc\.days : null,/, "the level odds print with their n");
  assert.match(o, /data-testid="odte-chain-stale">chain stale</);
  assert.match(o, /`Expiry \$\{fullDate\(data\.expiry\)\}; \$\{sessionWords\}/);
  assert.match(h, /data-testid="pivot-bands-degraded">volume-only</);
  assert.match(h, /<DataAgeChip /);
  assert.match(h, /<LivenessBadge /);
});

test("the phone scan budgets words per Heatseeker card with every Details closed", () => {
  const scan = src("tests/ux/phone-layout-scan.mjs");
  assert.match(scan, /import \{ CARD_WORD_BUDGET, wordCount, tokenCount \} from "\.\.\/\.\.\/shared\/aiContext\.ts";/);
  assert.match(scan, /Part C/);
  assert.match(scan, /heatseeker card words at \$\{vp\.width\}px/);
  assert.match(src(".github/workflows/quant-fixes.yml"), /heatseeker card words at 390px, word budget/, "CI fails when the budget check did not run");
  assert.match(scan, /word budget \$\{CARD_WORD_BUDGET\}/);
  // The worst states (in session, closed, stale an hour) are gated, and each needs the full Wiener map drawn.
  assert.match(scan, /const WORST_VARIANTS = \["session", "closed", "stale1h"\];/);
  assert.match(scan, /heatseeker worst live state at \$\{vp\.width\}px \(\$\{v\}\)/);
  assert.match(scan, /const fullMap = !!fwd && \/Random-walk close 50%:\/\.test\(fwd\.text\) && \/no lean readable\/\.test\(fwd\.text\)/);
  assert.match(src(".github/workflows/quant-fixes.yml"), /grep -c 'heatseeker worst live state at 390px' rep\/demo\/phone-scan\.log\)" -ge 3 \]/, "CI fails when the worst-state cases did not run");
});

test("the header's wall sentences follow the server: net GEX, its side of zero, the display window", () => {
  const srv = src("server/heatseeker.ts");
  assert.match(srv, /const windowPct = dte <= 1 \? 5 : dte <= 14 \? 7 : 10;/);
  assert.match(srv, /if \(s\.strike >= spot && s\.netGex > callWallVal\)/);
  assert.match(srv, /if \(s\.strike <= spot && s\.netGex < putWallVal\)/);
  assert.match(srv, /let callWallVal = 0;\s*let putWallVal = 0;/);
  const h = src("client/src/components/Heatseeker.tsx");
  assert.match(h, /the strike at or above the price with the largest net GEX above zero \(call minus put gamma exposure on open interest, \$ per 1% move\), among strikes within 5% of the price for an expiry today or tomorrow, 7% up to two weeks out and 10% beyond\. None is named when no strike there is above zero\. Not the Signals ceiling\./);
  assert.match(h, /the strike at or below the price with the most negative net GEX, among the same strikes\. None is named when no strike there is below zero\. Not the Signals floor\./);
  assert.doesNotMatch(h, /largest calming strike at or above the price on open interest/);
});
