// Phone layout scan (owner's iPhone, 2026-12-07: "some tabs and areas where drop down presents itself is just
// out of wack"). Run by CI against the sample edition (DEMO_BASE), with type stripping so the rules come from
// shared/phoneLayout.ts and are the same ones the unit tests check.
//
//   Part A (gate)   The Chart tab's "Unusual option activity" list at 390 px, on fixed sample contracts that
//                   include the owner's row (723 put, 236,135 traded, $76.74M). Every row: under 160 px tall,
//                   no text element narrower than 80 px holding more than 3 words, no text over other text.
//                   Also measured at 768 and 1232 px (no sideways scroll, no overlap). The tiers on the sample:
//                   2 stand out (one of them a new strike), 3 routine.
//   Part A2 (gate)  The Models chart on the 3-month view at 390 px. The sample's /api/models reply is passed
//                   through with two facts set (injectQuarterly): a key level moved onto the nearest level's
//                   price, so one shared label carries NEAREST, and the move priced to an expiry 21 days before
//                   the chart's last date, so the expiry-gap note is drawn. Both are asserted, and the
//                   screenshot's chart area is checked for drawn pixels (it came out black on 2026-12-07).
//   Part A3 (gate)  The nested-horizon Models chart (owner, 2026-12-07) on each view: Today, Week, Month and 3 months
//                   at 390 and 1232 px (3 months also at 320 and 768), and the years zoom. Each: the envelopes of every
//                   band drawn (Week two, 3 months four; a phone draws the zoomed one and the one inside it), range
//                   boxes, the routes as arrows with no two arrowheads on each other, no two svg texts over each other,
//                   every line of gutter text inside the chart block (gutterOut), no turn or middle-range label on an
//                   arrowhead or a route leg (routeHits),
//                   nothing under 10 px, arrow and box labels at least 12 px, at least 60% of the plot right of NOW on
//                   a phone, and drawn pixels in the screenshot.
//                   The years zoom is checked on the sample server's own history (its span printed) and on a fixed
//                   36-year fixture passed in its place (YEARS_FIXTURE: made-up closes shaped to hold sideways
//                   stretches, legs and falls, for layout only), which must show boxes, arrows and markers.
//   Part C (gate)   Heatseeker at 390 px with every card's Details closed: each card at most CARD_WORD_BUDGET (40)
//                   words (shared/aiContext.ts), printed per card; 1232 px and the base build (BASE_DEMO) measured
//                   for the before and after, with screenshots (SCAN_OUT/24-heatseeker-*.png). "Copy for AI" holds
//                   every card on screen.
//   Part C2 (gate)  Signals the same way, each marked card on its own words, with two worst live states (one with
//                   the page clock at 3:25 PM Eastern for the Into-the-close card); SCAN_OUT/26-signals-*. Also the
//                   Today card whole (at most 60 words, 75 in a worst state) and, at 390 x 844, the phone's folded strip
//                   line drawn with the heat card's top within 300 px under it.
//   Part C3 (gate)  Outlook the same way, with two worst states (last session, a shorter expiry read, no event
//                   listed; and the chain and calendar reads failed), and the expiry table at 390 px with its Details
//                   open: inside its card and the screen, its last column reachable; SCAN_OUT/27-outlook-*.
//   Part C4 (gate)  Chart: the insider filings card (SEC Form 4) at 390 px with its Details closed, in every state
//                   (not a filer, the sample read, partial, not read, not connected), its rows table inside the card
//                   and the screen, 44 px controls, Copy for AI, the 1-year chart's markers and their tooltip; the
//                   notable line, the summary block on its own budget of 70 words, the notable trades table, and the
//                   notable-trade labels beside their markers at 390 and 1232 px with no two labels overlapping and
//                   none over the price axis; SCAN_OUT/29-chart-insiders-*.
//   Part C6 (gate)  Chart: the Active Flow section (owner, 2026-12-13) at 390 px with every Details closed, in every state
//                   (the sample, none, not read, not scanned, OI pending, stale, and the request failing): each of its four
//                   cards (latest alerts, whales still open, inferred spreads, dark pool levels) at most CARD_WORD_BUDGET
//                   words, tables counted as data; each table scrolls in its own box inside its card and the screen with a
//                   sticky first column and its last column reachable; strike and expiry large; 44 px controls; no starved
//                   text; at 1232 px the same tables laid out with no sideways page scroll; Copy for AI holds the four
//                   cards with no buy, sell, take or will; SCAN_OUT/30-chart-flow-*.
//   Part C5 (gate)  Regime the same way: every card ([data-card]) at 390 px with its Details closed at most CARD_WORD_BUDGET,
//                   as served and in two worst states (the rotation read stale and partial with an axis not read, the
//                   canary off-session with canaries not read, the thermal chain stale with open interest held and
//                   contracts unpriced, signed volume partial; and every read failed), each state's chips kept apart,
//                   44 px controls on the cards, every Details opened at 390 px, Copy for AI holding every card;
//                   SCAN_OUT/30-regime-*.
//   Part D (gate)   The Models opening re-read card (owner, 2026-12-12) at 390 px with its Details closed: at most
//                   CARD_WORD_BUDGET words in every state (the sample reply as served, then each state from the demo
//                   edition's fixed examples, /api/models/opening-read?demoState=), the chart showing the re-read's
//                   ceiling where the re-read is in charge, and Copy for AI holding the card; SCAN_OUT/28-models-reread-*.
//   Part E (gate)   The Alerts sheet (owner, 2026-12-12: the Alerts board with iPhone push), opened from the bell at
//                   390 px on the demo edition's sample (3 sent, 4 held back, push not set up): every card face (rules,
//                   push row, each alert, the held-back box) at most CARD_WORD_BUDGET words with Details closed; the count
//                   line, the four missing APNs names and "Push works in the iPhone app"; no word the house rule keeps out
//                   anywhere in the sheet; the sheet inside the screen with no sideways scroll and no starved text; every
//                   control at least 44 px; then "Choose levels and limits" opens the picker (6 levels, 3 events, the limit,
//                   the hours) and a Save on the read-only demo says "Not saved". 1232 px is measured for information.
//                   SCAN_OUT/30-alerts-*.
//   Part F (gate)   The Models Game plan (owner, 2026-12-13) on every view and in every state at 390 px (face at most
//                   CARD_WORD_BUDGET words, the ladders part at most 20, no banned word, Copy for AI), the "Plans vs
//                   outcome" scorecard with the sample at 390 and 1232 px (at most 40 words, marks drawn, Details with
//                   every past week and Edit and Delete), and the paste box flow (type, read, confirm, the demo's
//                   read-only refusal on save, Edit opening the form); SCAN_OUT/29-models-plan-*, -scorecard-*, -paste-*.
//   Part G (gate)   The HMDI-2 panels (Net premium and the Contract chart under the Chart tab's flow cards, the Watchlist
//                   rail, Flow Tide in Signals' option flow section) at 390 px in every state and at 1232 px as served and
//                   worst: each face at most CARD_WORD_BUDGET words with Details closed, no house-banned word, every
//                   percentage with its n, full dates with the year, 44 px controls, nothing outside its card, "not read"
//                   never $0; Net premium's 5D view, Copy for AI and Details; the Contract chart's side labels and marks;
//                   the Watchlist's add and remove on the read-only demo; SCAN_OUT/31-panels-*.
//   Part W (gate)   The Workspace (docs/HMDI_FRAMEWORK.md): each of the four presets at 390, 1024 and 1920 px with the
//                   window grown to the whole board (every panel mounted): no sideways page scroll, no text clipped
//                   in its own box, every Workspace control at least 44 px under 1024 px (hosted cards' at least 24, as
//                   the UX audit), the Workspace's own faces (board header, panel headers, slots, the price chart
//                   panel) at most CARD_WORD_BUDGET words with no banned word (the hosted cards' words are printed for
//                   information: their budgets come with each tab's Customize split, HMDI-3; the Game plan's are Part
//                   F's), the Workspace's text at least 13 px from 1024 px, and every panel at or
//                   above its minimum size, in grid units and in pixels, none overlapping. Then: a board ticker change
//                   moves the unpinned panels (and what they draw) and not the pinned ones or the Chart tab; the demo
//                   says "demo: not saved" and sends no write; with saving on (the edition and the boards route stubbed)
//                   the presets save, a failed save says "not saved, retrying" and recovers to "saved"; keyboard pick
//                   up, move, resize, drop and Escape at 1024 px; the phone's Arrange buttons at 390 px with the tab
//                   swipe off; Fit height at 1920 px. SCAN_OUT/31-workspace-*.png (each preset at each width).
//   Part W2 (gate)  Customize on the fixed tabs (HMDI-3): Signals, Regime and Outlook at 390, 1024 and 1920 px. The default
//                   stack is the tab as before (order; Outlook's card ids in sequence, levels and expiries side by side
//                   from 1024 px, Copy for AI in the header); Customize turns the tab swipe off; move, collapse (header
//                   only, Expand button), hide and reset each seen; the stack's own controls 44 px under 1024 px, text
//                   13 px from 1024 px, words within CARD_WORD_BUDGET with no banned word; no sideways scroll; one order
//                   at every width. "Add to a board" lands on the Workspace (demo: GEX Sniper and a new board); with
//                   saving on (stubbed) a collapse saves after 800 ms with its collapsed set, and a board save names its
//                   version, says a 409 in words and lands on the second try; a Workspace change made under 800 ms
//                   before a tab switch is still sent; a layout read that fails keeps Customize off and says
//                   "Layout not loaded, retrying" with a 44 px Try again. SCAN_OUT/33-customize-*.
//   Part W3 (gate)  Customize on the Chart tab (HMDI-3 part 2) at 390, 1024 and 1920 px: the default measured against the base
//                   build (each section's left, width and gap to the one before; the rail beside the chart column from 1024
//                   px, Net premium and the Contract chart side by side from 1280 px, Copy for AI above Active Flow); move,
//                   collapse (not mounted), hide and reset; "demo: not saved"; the stack's controls 44 px under 1024 px and
//                   13 px text from 1024 px; no sideways scroll; Copy for AI naming the collapsed and hidden cards; Add to a
//                   board onto a Workspace board, drawn there; the overlays drawn again after a collapse and expand of the
//                   price chart card, which reads nothing while collapsed. Review of #373: Customize on and Done keeps every
//                   card mounted (the chart's view, timeframe and granularity, the Contract chart's pick, the typed ticker;
//                   Outlook's cards too); Net premium on another tab's stack is the plain panel; a flow row's action expands a
//                   collapsed Contract chart onto its contract and says when Net premium is hidden. SCAN_OUT/35-customize-chart-*.
//   Part W5 (gate)  Customize on the Models tab (HMDI-3 part 3) at 390, 1024 and 1920 px (W4 is kept for the wide widths):
//                   the default measured against the base build as W3 does, once every card has loaded and the sizes hold
//                   still, with under 0.5 px of difference allowed for each (and for the whole span from the first section
//                   to the last); the Week view, an opened section and the chain audit's tables
//                   kept over a Customize round trip, with the same card elements; move, collapse (the Game plan not
//                   mounted, and its read not asked on a view change), hide and reset; "demo: not saved"; the stack's
//                   controls 44 px under 1024 px and 13 px text from 1024 px; no sideways scroll; Copy for AI naming the
//                   collapsed and the hidden card; Add to a board onto a Workspace board, drawn there and saying it covers
//                   the S&P 500 only (and a card with a cover of its own, the Model record, saying its own). SCAN_OUT/36-customize-models-*.
//   Part W6 (gate)  The Models week board and its share image (owner, 2026-12-13) at 390, 1024 and 1920 px on the Week view:
//                   the seven week cards drawn; the side cards in a column beside the model from 1024 px and stacked under
//                   it at 390 px, the VIX strip under the model, the day cards beneath (one row from 1024 px); no sideways
//                   scroll; no starved text; every face at most 40 words; every odds figure backed (counted with n=, or
//                   option-priced with its expiry's full date); no banned word on the cards, in their Copy for AI blocks
//                   or in the image's text; "Copy image" makes the 16:9 share card (2400 by 1350 px) and "Large image" the
//                   4000 by 2600 px picture, each with drawn pixels, no text under 22 device px, a chart with candles and
//                   at least the 50% band, level lines to the plot's right edge and no overlapping labels, and says which
//                   way it was handed over; move, collapse, hide and reset with the week cards, Customize keeping the
//                   cards mounted; the Today view draws no week card. SCAN_OUT/36-models-week-<width>.png,
//                   36-models-week-image-<width>.png, 36-models-week-image-full-<width>.png, 36-models-week.json.
//   Part W10 (gate) The Models horizon boards and their share cards (owner, 2026-12-13 and 12-14) at 390, 1024 and 1920 px
//                   on the 0DTE, Month and 3 Months views: the seven cards of each drawn and placed (beside the chart block
//                   from 1024 px, stacked at 390 px), no sideways scroll, no starved text, faces at most 40 words, odds with
//                   their expiry, no banned word on screen or in Copy for AI, the view button and the chart's title naming
//                   the view with its date, and Copy image and Large image as in W6. SCAN_OUT/41-models-<view>-<width>.png,
//                   41-models-<view>-image-<width>.png, 41-models-<view>-image-full-<width>.png, 41-models-horizons.json.
//   Part W7 (gate)  Customize on the Heatseeker tab (HMDI-3 part 4) at 390, 1024 and 1920 px (W6 is the Models week board):
//                   the default measured against the base build once the map has loaded and the sizes hold still (each
//                   section's left, width, height and gap, and the whole span, under 0.5 px; the push-down under the
//                   Customize row reported); the picked expiry, "all strikes", the strike box's scroll, the open live
//                   section and the tracker's sort and sideways scroll kept over a Customize round trip, with the same
//                   card elements; move, collapse (the heatmap not mounted), hide and reset; "demo: not saved"; the
//                   stack's controls 44 px under 1024 px and 13 px text from 1024 px; no sideways scroll; Copy for AI
//                   naming the collapsed and the hidden card; 0 map requests while every card that reads the map is
//                   collapsed; Add to a board onto a Workspace board, showing data there. SCAN_OUT/37-customize-heatseeker-*.
//   Part W8 (gate)  Customize on the Trade Desk tab (HMDI-3 part 5) at 390, 1024 and 1920 px: the default measured against
//                   the base build once the board has loaded and the sizes hold still, as the tab opens and again with
//                   its four sections open (each part's left, width, height and gap, and the whole span, under 0.5 px;
//                   the push-down under the Customize row reported); the 5D window, the Fib pivots, the 0DTE map's units,
//                   an opened board ticker, typed text, a table's sideways scroll and the open sections kept over a
//                   Customize round trip, with the same card elements; move, collapse (the level board not mounted), hide
//                   and reset; "demo: not saved"; the stack's controls 44 px under 1024 px and 13 px text from 1024 px; no
//                   sideways scroll; Copy for AI naming the collapsed and the hidden card and the cards in closed
//                   sections; 0 requests for a collapsed card's own data; Add to a board onto a Workspace board, showing
//                   data there; the Signals links into the Heatseeker path and the Trade Desk 0DTE map with that card
//                   collapsed (expanded and shown) and hidden (said in a line). SCAN_OUT/38-customize-tradedesk-*.
//   Part W9 (gate)  Copy image on every card (owner, 2026-12-13 and 2026-12-14) at 390 and 1024 px: on every tab, the
//                   Customize stacks' cards from the toolbar's Image list and each tab's other cards (Cosmos, News, Take Five,
//                   Edge Lab and Crypto from their own Image list), every section open, Models on each view; Flow Tide and
//                   Net premium at 1D and 5D and the price chart at two timeframes, each pair two different pictures holding
//                   their own state. Each picture comes down as a file (headless Chromium has no image clipboard) and is read
//                   back: a PNG under 7.5 MB, not blank, captured (not the text fallback), holding the card asked for, with its
//                   header, wordmark and notice, no banned word around it and nothing private. Part W9W (its own runner):
//                   every panel of the four preset boards (header button and board list) and every other panel type added
//                   to a board at 1024 px. SCAN_OUT/40-copy-image-*.
//   Part R (gate)   The range picture (owner's review of 2026-12-20, R-O2 and R-C5): the Outlook picture at 390, 768,
//                   834, 1024, 1440 and 1920 px and the Chart tab's range by date at 390 and 1440 px. One picture shown (the
//                   narrow one under 640 px), daily candles left of now, the band or bands ahead, a tag for every level
//                   drawn, no tag printed on another or cut off, every tag and mark inside the picture, the picture
//                   inside its card and the screen, no text under 10 px, none of the house's banned words; on Chart the
//                   old letter codes are gone. SCAN_OUT/40-range-*.
//   Part W11 (gate) Flow you can read (owner, 2026-12-13) at 390, 1024 and 1920 px: a Workspace Flow board with Structures,
//                   Unusual activity, Whale flow, Flow Tide and the 0DTE tracker added, and the Chart tab's Active Flow:
//                   every flow card and the Structures panel drawn; contract chips with the strike in the call or put
//                   token colour; no call or put drawn green or red; the Options flow TIME column a clock time; at 390 px
//                   at least five Options flow rows on the screen; no house-banned word on the cards or in Copy for AI;
//                   every structure row "inferred" with a tier. W9 and W10 are kept for other branches.
//                   SCAN_OUT/42-flow-<card>-<width>.png (and -before from the base build), 42-flow-read.json.
//   Part H (gate)   Heatseeker in the session (2026-12-14), on its own runner: the sample server's clock is moved into the
//                   session (BATCAVE_DEMO_CLOCK, server/demoClock.ts) and the page's clock by the same offset. At 390 x 844
//                   with the CPU 4x slower: long tasks over 30 s with every section open, at the top (HEAT_PERF.longTaskMs)
//                   and scrolled to the live section (HEAT_PERF.liveLongTaskMs); the tab click to Trade Desk drawn under
//                   HEAT_PERF.clickMs in each of three cycles; no :has() rule in the page's style sheets. Renders per poll and
//                   a CPU profile are printed, not gated. Then two embedded Heatseekers on one Workspace board (two tickers) at
//                   1024 px: each map fetched by one poller only. SCAN_OUT/32-heatseeker-perf.json.
//   Part I (gate)   The price chart's overlays and the flow row menus (HMDI-4) at 390 and 1232 px, on fixtures built
//                   around the sample server's candles: on the Chart tab's chart and a Workspace price chart panel, six
//                   whale alert markers of nine (the cap), every marker and label inside the plot and never over the price
//                   scale, none on another (insider ones included), labels by width and the levels by source ("FINRA
//                   off-exchange (inferred)", "Schwab sampled off-exchange"), the three switches at 44 px under 1024 px,
//                   kept over a reload, Details with the rule's n, no house-banned word (nor sweep or block); the row
//                   menu on the Active Flow alerts (44 px, keyboard with Tab back to its button, isolate contract, Copy for AI, Contract chart on
//                   the row's contract, Net premium, the chart) and on a Workspace board's options flow (sets the board
//                   ticker, uses or adds a pinned Contract chart and Net premium); SCAN_OUT/34-overlays-*.
//   Part X (gate)   The liquid glass without :has() (index.css reads data-bc-holds, lib/glassCardMarks.ts): every tab at
//                   390, 1024 and 1920 px, as served, every section open, Customize on, a card collapsed, reads not
//                   answered, reads failed. Gated, on the head alone: data-bc-holds on exactly the elements that hold a
//                   card, the plate rule picking what the old rule picked, no card wrapper with a background
//                   transition, the glass on. Printed, not gated, and only when the glass files or this part changed
//                   (the base build served): every element's box (0 px) and computed background, backdrop-filter,
//                   border, corner, shadow, padding, margin and colour against the base build, and long tasks on
//                   Models and Cosmos on both builds.
//                   SCAN_OUT/38-glass-as-before.json.
//   Part B (gate)   Every tab at 390 px with every "More detail" section, row expander and <details> opened: each
//                   text element under 80 px wide that holds more than 3 words, and each pair of texts drawn
//                   over each other, is listed with a cropped screenshot (SCAN_OUT/phone-sweep.json) and fails
//                   the step. A tab that could not be opened fails it too.
//
// CI runs the parts on parallel runners: SCAN_PARTS picks the parts (default all) and SCAN_TABS the tabs Part B
// sweeps (default every tab; a feature-branch push sweeps only the tabs its diff touches, .github/ci/tab-plan.mjs).
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { clockBrowser, clockWords } from "../../.github/ci/run-clock.mjs";
import { chartPicture } from "./chart-picture.mjs";
import { judgeRow, isStarvedText } from "../../shared/phoneLayout.ts";
import { CARD_WORD_BUDGET, wordCount, tokenCount } from "../../shared/aiContext.ts";
import { isRegularSessionOpen } from "../../shared/exchangeCalendar.ts";

const base = process.env.DEMO_BASE;
const OUT = process.env.SCAN_OUT || "rep/demo";
const SWEEP = `${OUT}/phone-sweep`;
mkdirSync(SWEEP, { recursive: true });
const tabs = ["signals", "outlook", "chart", "models", "heatseeker", "tradedesk", "regime", "cosmos", "news", "takefive", "edgelab", "crypto", "workspace"];
const PARTS = new Set((process.env.SCAN_PARTS || "A,A2,A3,B,C,C2,C3,C4,C5,C6,D,E,F,G,W,W2,W3,W4,W5,W6,W7,W8,W9,W9W,W10,W11,H,I,X,R1,R,R2,O,S").split(",").map((x) => x.trim()).filter(Boolean));
const KNOWN_PARTS = ["A", "A2", "A3", "B", "C", "C2", "C3", "C4", "C5", "C6", "D", "E", "F", "G", "W", "W2", "W3", "W4", "W5", "W6", "W7", "W8", "W9", "W9W", "W10", "W11", "H", "I", "X", "R1", "R", "R2", "O", "S"];
for (const x of PARTS) if (!KNOWN_PARTS.includes(x)) { console.log(`FAIL phone scan: unknown part "${x}" in SCAN_PARTS (known: ${KNOWN_PARTS.join(", ")})`); process.exit(1); }
const sweepTabs = process.env.SCAN_TABS ? process.env.SCAN_TABS.split(",").map((x) => x.trim()).filter(Boolean) : tabs;
for (const t of sweepTabs) if (!tabs.includes(t)) { console.log(`FAIL phone sweep: unknown tab "${t}" in SCAN_TABS`); process.exit(1); }
console.log(`phone scan parts: ${[...PARTS].join(", ")}${PARTS.has("B") ? `; Part B tabs: ${sweepTabs.join(", ")}` : ""}`);

// The owner's row first; then the longest wording each part can take and a call. Every strike within 50% of the
// price: a farther one gets no tier (shared/tickerFlow.ts FAR_STRIKE_NOTE).
// Today in New York, not UTC: after 7:00 PM Eastern the UTC date is already tomorrow (CI printed "expires Dec 8"
// on a read of Dec 7, 7:13 PM ET).
const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
// Expiries n calendar days after today (moved past a weekend), so no fixture contract shows "expired" on a later run
// (review of PR #384: the Options flow pictures carried a fixed Dec 18 expiry). dte is worked out from the same date.
const fixtureExpiry = (n) => {
  let t = Date.parse(`${day}T12:00:00Z`) + n * 86_400_000;
  while ([0, 6].includes(new Date(t).getUTCDay())) t += 86_400_000;
  const iso = new Date(t).toISOString().slice(0, 10);
  return { expiration: iso, dte: Math.round((t - Date.parse(`${day}T12:00:00Z`)) / 86_400_000) };
};
const FLOW_SAMPLE = {
  provider: "schwab", symbol: "SPY", spot: 724.1, asOf: Math.floor(Date.now() / 1000), dataState: "ok",
  contracts: [
    { type: "P", strike: 723, expiration: day, dte: 0, volume: 236135, openInterest: 4107, volOiRatio: 57.5, isNewStrike: false, notional: 76743875, tag: "BELOW_BID", sideKnown: true },
    { type: "C", strike: 760, ...fixtureExpiry(39), volume: 1204550, openInterest: 0, volOiRatio: 0, isNewStrike: true, notional: 1234567890, tag: "ABOVE_ASK", sideKnown: true },
    { type: "C", strike: 725, expiration: day, dte: 0, volume: 188020, openInterest: 9120, volOiRatio: 20.6, isNewStrike: false, notional: 41364400, tag: "AT_ASK", sideKnown: true },
    { type: "P", strike: 720, ...fixtureExpiry(11), volume: 72240, openInterest: 12040, volOiRatio: 6.0, isNewStrike: false, notional: 31063200, tag: "AT_BID", sideKnown: true },
    { type: "C", strike: 730, ...fixtureExpiry(24), volume: 31877, openInterest: 15020, volOiRatio: 2.1, isNewStrike: false, notional: 9881870, tag: "AT_BID", sideKnown: true },
    { type: "P", strike: 700, ...fixtureExpiry(74), volume: 1200, openInterest: 410, volOiRatio: 2.9, isNewStrike: false, notional: 912000, tag: "BELOW_BID", sideKnown: false },
  ],
};

const b = clockBrowser(await chromium.launch());
console.log(`run clock: ${clockWords()}`);
let failed = false;
// Every page of every part: an exception the page did not catch, and a console error that carries one (the app's error
// boundary logs what it caught, with the component stack), go to the log with their stacks, once each. And when a
// context is closed (closeCtx), an error card drawn inside <main> fails the scan: a tab that fell over after its row
// was measured passed every gate while its picture showed only "hit an error" (review of #380, the Workspace).
const scanErrSeen = new Set();
function noteError(kind, text) {
  const t = String(text).split("\n").slice(0, 14).join("\n    ");
  const key = `${kind}|${t.slice(0, 240)}`;
  if (scanErrSeen.has(key) || scanErrSeen.size >= 60) return;
  scanErrSeen.add(key);
  console.log(`NOTE ${kind}: ${t}`);
}
{
  const make = b.newContext.bind(b);
  b.newContext = async (o) => {
    const ctx = await make(o);
    ctx.on("page", (p) => {
      p.on("pageerror", (e) => noteError("page error", (e && e.stack) || e));
      p.on("console", (m) => { if (m.type() === "error" && /ErrorBoundary|Uncaught|Error:/.test(m.text())) noteError("console error", m.text()); });
    });
    return ctx;
  };
}
// The error cards drawn inside <main> (client/src/components/ErrorBoundary.tsx marks them): the boundary's label and message.
const errorCards = (p) => p.evaluate(() => Array.from(document.querySelectorAll("main [data-error-boundary]")).map((el) => `${el.getAttribute("data-error-boundary")}: ${(el.getAttribute("data-error-message") || "").slice(0, 200)}`)).catch(() => []);

// The 3-month view on the sample data had no two levels at one price and a move priced by the VIX fallback, so
// the shared NEAREST label and the expiry-gap note were never drawn in CI (review, 2026-12-07). The reply is
// the sample server's own; only these two facts are set on the 3-month view.
const LEAD_SKIP = new Set(["t1Up", "t2Up", "t1Down", "t2Down"]);
const injected = { merged: null, expiry: null, viewEnd: null };
function injectQuarterly(h) {
  const lv = (h.levels || []).filter((l) => l && Number.isFinite(l.price) && !LEAD_SKIP.has(l.kind));
  const nearest = lv.slice().sort((a, c) => Math.abs(a.price - h.spot) - Math.abs(c.price - h.spot))[0];
  // A key level (always named on the chart) moved onto the nearest one's price: the two share one label, and
  // whichever of them the banner names, the shared label is the one tagged NEAREST.
  const partner = nearest && ["callWall", "putWall", "zeroGamma"].map((k) => lv.find((l) => l.kind === k)).find((l) => l && l.kind !== nearest.kind);
  if (partner) { partner.price = nearest.price; injected.merged = [nearest.kind, partner.kind]; }
  const end = h.targetIso;
  if (h.audit && /^\d{4}-\d{2}-\d{2}$/.test(end || "")) {
    const d = new Date(`${end}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 21);
    const expiry = d.toISOString().slice(0, 10);
    const em = h.audit.expectedMove || {};
    h.audit.expectedMove = { ...em, oneSigma: em.oneSigma ?? h.audit.scenarioTargets?.horizonEM, source: "implied-atm", expiry };
    // A move priced from option prices comes with odds from the same prices (server/models.ts): set both, so the
    // note does not say "not read from option prices" beside "comes from the same option prices".
    h.audit.scenarioProbSource = "risk-neutral-implied";
    injected.expiry = expiry; injected.viewEnd = end;
  }
}

// The live 0DTE tracker (Heatseeker) draws its controls only while it streams, in the session. Outside it the sweep
// saw the idle card and never the controls (its size label squeezed to 70 px showed up only in
// session runs). So when the server's snapshot is not streaming, the sweep is given a streaming one built around its
// price: the same controls and table at any time of day. A streaming snapshot is passed through as it is.
// Part H asks for the tracker's full width in the session (`radius` 20: ATM +-20 strikes, 80 rows, as
// server/odteTracker.ts STRIKE_RADIUS) and counts which source answered (`seen`: server or fixture).
async function routeLiveTracker(ctx, { radius = 0, seen = null } = {}) {
  await guardRoute(ctx, (u) => new URL(u).pathname === "/api/odte-tracker", async (r) => {
    let d = null;
    try { const res = await r.fetch(); d = await res.json(); } catch { d = null; }
    if (d && d.connected && Array.isArray(d.contracts) && d.contracts.length) { if (seen) seen.server++; return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(d) }); }
    if (seen) seen.fixture++;
    const spot = Number.isFinite(d?.spot) && d.spot > 0 ? d.spot : 7330;
    const now = Date.now(), expiry = new Date(now).toISOString().slice(0, 10), atm = Math.round(spot / 5) * 5;
    const contracts = [];
    const steps = radius > 0 ? Array.from({ length: 2 * radius }, (_, i) => (i - radius) * 5) : [-10, -5, 0, 5, 10];
    for (const k of steps) for (const side of ["call", "put"]) {
      const strike = atm + k, last = Math.max(0.5, 6 - Math.abs(k) * 0.3 + (side === "put" ? 0.4 : 0));
      const volume = 400 + Math.abs(k) * 37, deltaVol = 20 + Math.abs(k);
      contracts.push({ key: `SPXW_${strike}${side === "call" ? "C" : "P"}_${expiry}`, symbol: "$SPX", strike, side, expiry, bid: last - 0.1, ask: last + 0.1, mid: last, last, prevLast: last - 0.05,
        volume, deltaVol, openInterest: 1200 + Math.abs(k) * 50, notional: Math.round(deltaVol * last * 100), classification: k === 0 ? "buy" : k > 0 ? "neutral" : "sell", buyFlag: k === 0, distance: strike - spot, lastTradeTime: now - 30000 });
    }
    const body = { asOf: now, symbol: d?.symbol ?? "$SPX", spot, expiry, dte: 0, contracts, events: [], tracked: [], connected: true, note: "sample: streaming state for the layout sweep" };
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
}

// A route handler still awaiting route.fetch() when its context closes throws TargetClosedError, and an error thrown
// in a route handler is not caught by anything here: it ended the phone-heatseeker shard once, after its 390 and 1232
// px runs had passed (a worst-state fixture's /api/odte/forward fetch was in flight when heatCards closed the context).
// So every context is closed with its routes removed first, not waiting for handlers in flight and ignoring their errors.
// The same for any other error in a handler: a route.fetch() the server reset (ECONNRESET) ended the shard once
// (run of 2026-12-08, 10:12 AM ET). So every handler that reads with route.fetch goes through guardRoute: on an error the
// request goes on to the server untouched (or is dropped quietly if the page is gone), and the check that needed the
// fixture reports it as not applied instead of the whole scan stopping. A handler that only asks for a fixed state uses
// passOn below: the browser reads it, so there is no such error.
async function guardRoute(ctx, match, handler) {
  await ctx.route(match, async (route, request) => {
    try { await handler(route, request); }
    catch (e) {
      // Said in the log, so a fixture that did not apply is visible; the check that needed it gates on its own flag.
      console.log(`NOTE route handler error on ${(() => { try { return new URL(request.url()).pathname; } catch { return request.url(); } })()}: ${String((e && e.message) || e).split("\n")[0]}`);
      await route.continue().catch(() => {});
    }
  });
}
// A card's read is passed on by the browser itself, with the fixed state asked for. It used to be read by route.fetch
// (Node's connection pool), which now and then reused a connection the sample server was just closing (idle for about
// 6 s): "read ECONNRESET", swallowed, so the page's request was never answered and the card read "loading" until the
// 45 s wait ran out (December 27, 2026). A browser asks again on a new connection when a reused one is reset.
const passOn = (route, url) => route.continue({ url });
// The wide tier (HMDI-5, Part W4): from 1920 px a Customize tab's page is wider than on a build from before it (1440 px
// there), on purpose. Parts W3, W5, W7 and W8 measure a tab's default against the base build at 390, 1024 and 1920 px.
// While the base build is from before the wide tier, its page at 1920 px is the narrower one and every box differs by
// design, so at that width the boxes are not compared (said in the log); at 390 and 1024 px they are, as ever. Once
// the base build has the wide tier too (this change on main), the two pages are the same width and 1920 px is compared
// again. Nothing else in those parts changes.
const pageWidth = (p) => p.evaluate(() => Math.round(document.querySelector("main")?.getBoundingClientRect().width ?? 0)).catch(() => 0);
function wideTierIsNew(label, width, baseW, headW) {
  const is = width >= 1920 && baseW > 0 && headW - baseW > 100;
  if (is) console.log(`NOTE ${label}: the base build is from before the wide tier (its page is ${baseW} px wide, this build's ${headW} px), so the default's boxes are not compared with it at this width (HMDI-5 widens the page on purpose); the card order, the shape and every other check stand`);
  return is;
}
async function closeCtx(ctx) {
  // An error card on the page as the part leaves it (a part that draws one on purpose marks its context errorsMeant).
  if (!ctx.errorsMeant) for (const p of ctx.pages()) {
    const cards = await errorCards(p);
    if (cards.length) { failed = true; console.log(`FAIL error card drawn in <main> as the page was left (${(() => { try { return new URL(p.url()).hash || p.url(); } catch { return "?"; } })()}, ${p.viewportSize()?.width ?? "?"}px): ${cards.join("; ")}`); }
  }
  await ctx.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {});
  await ctx.close().catch(() => {});
}

async function open(vp, routeFlow, routeModels = false) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  if (routeFlow) await guardRoute(ctx, "**/api/flow/unusual*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(FLOW_SAMPLE) }));
  if (routeFlow) await routeLiveTracker(ctx);
  if (routeModels) await guardRoute(ctx, (u) => new URL(u).pathname === "/api/models", async (r) => {
    const res = await r.fetch();
    let body = await res.text();
    try { const j = JSON.parse(body); if (j?.horizons?.quarterly) { injectQuarterly(j.horizons.quarterly); body = JSON.stringify(j); } } catch { /* passed through as sent */ }
    const headers = Object.fromEntries(Object.entries(res.headers()).filter(([k]) => !/^(content-length|content-encoding|transfer-encoding)$/i.test(k)));
    await r.fulfill({ status: res.status(), headers, body });
  });
  const p = await ctx.newPage();
  await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  return { ctx, p };
}
// The Models tab on a phone keeps its tools, its side cards and its records behind a tap (client/src/components/PhoneFold.tsx).
// The checks measure every card, so each fold is opened as it is drawn, once (a fold closed afterwards stays closed), and
// the tools too. "models phone layout" (Part W5) looks at the tab as it is first served, with `folds: false`.
async function openPhoneFolds(p) {
  await p.evaluate(() => {
    if (innerWidth >= 640 || window.__phoneFolds) return;
    const seen = (window.__phoneFolds = new WeakSet());
    const open = () => {
      for (const d of document.querySelectorAll("details[data-phone-fold]")) if (!seen.has(d)) { seen.add(d); d.open = true; }
      const t = document.querySelector('[data-testid="models-tools-toggle"]');
      if (t && !seen.has(t)) { seen.add(t); if (t.getAttribute("aria-expanded") === "false") t.click(); }
    };
    open();
    new MutationObserver(open).observe(document.body, { childList: true, subtree: true });
  }).catch(() => {});
}
async function gotoTab(p, t, { folds = true } = {}) {
  await tapTab(p, t);
  if (t === "models" && folds) await openPhoneFolds(p);
}
async function tapTab(p, t) {
  const top = p.locator(`[data-testid="tab-${t}"]`).first(), bottom = p.locator(`[data-testid="bottomnav-${t}"]`).first();
  if (await top.isVisible().catch(() => false)) return top.click({ timeout: 5000 });
  if (await bottom.isVisible().catch(() => false)) return bottom.click({ timeout: 5000 });
  await p.locator('[data-testid="bottomnav-more"]').click({ timeout: 5000 });
  await p.locator(`[data-testid="moresheet-${t}"]`).click({ timeout: 5000 });
}

// An element screenshot taller than the window, under phone emulation, made Chromium resize the page while it
// drew: the 3-month chart came out black (2026-12-07) and the pinned header was printed across the flow card.
// So: a window tall enough for the element, pinned bars hidden for the picture, animations stopped.
async function shoot(p, loc, path) {
  const vp = p.viewportSize();
  const h = await loc.evaluate((el) => Math.ceil(el.getBoundingClientRect().height));
  const grow = h + 120 > vp.height;
  if (grow) { await p.setViewportSize({ width: vp.width, height: h + 160 }); await p.waitForTimeout(800); }
  await loc.evaluate((el) => {
    window.__scanHidden = [];
    for (const x of Array.from(document.querySelectorAll("body *"))) {
      if (x.contains(el) || el.contains(x)) continue;
      const pos = getComputedStyle(x).position;
      if (pos === "fixed" || pos === "sticky") { window.__scanHidden.push([x, x.style.visibility]); x.style.visibility = "hidden"; }
    }
    el.scrollIntoView({ block: "center" });
  });
  await p.waitForTimeout(600);
  const buf = await loc.screenshot({ path, animations: "disabled" });
  await loc.evaluate(() => { for (const [x, v] of window.__scanHidden || []) x.style.visibility = v; window.__scanHidden = []; });
  if (grow) { await p.setViewportSize(vp); await p.waitForTimeout(500); }
  return buf;
}

// A PNG (8-bit, non-interlaced, as Playwright writes them) to its size and the share of pixels whose brightest
// channel is over `lit` in rows y0..y1: a black picture of a chart has almost none.
function litShare(png, y0, y1, lit = 80) {
  let pos = 8, w = 0, h = 0, bpp = 0;
  const idat = [];
  while (pos < png.length) {
    const len = png.readUInt32BE(pos), type = png.toString("ascii", pos + 4, pos + 8), data = png.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bpp = { 2: 3, 6: 4, 0: 1, 4: 2 }[data[9]] ?? 3; }
    if (type === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = w * bpp;
  const cur = Buffer.alloc(stride), prev = Buffer.alloc(stride);
  let litN = 0, n = 0, flat = true, first = null;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, up = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = row[i];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const q = a + up - c, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      cur[i] = v & 255;
    }
    if (y >= y0 && y < Math.min(h, y1)) for (let x = 0; x < w; x++) { n++; const o = x * bpp; if (Math.max(cur[o], cur[o + Math.min(1, bpp - 1)], cur[o + Math.min(2, bpp - 1)]) > lit) litN++; }
    if (!first) first = Buffer.from(cur.subarray(0, bpp));
    for (let i = 0; flat && i < stride; i++) if (cur[i] !== first[i % bpp]) flat = false;
    cur.copy(prev);
  }
  return { w, h, share: n ? litN / n : 0, flat };
}

// Runs in the page. For every element under `root` that holds text of its own: the text, the element's width,
// and one box per drawn line of that text (Range rects), so a wrapped span is not taken for a block.
function collectTexts(rootSel) {
  const out = [];
  for (const root of Array.from(document.querySelectorAll(rootSel))) {
    const rr = root.getBoundingClientRect();
    const texts = [];
    for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
      if (el.ownerSVGElement || el.tagName === "svg") continue;
      const nodes = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim());
      if (!nodes.length) continue;
      if (typeof el.checkVisibility === "function" && !el.checkVisibility({ visibilityProperty: true })) continue;
      const boxes = [];
      for (const n of nodes) {
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of Array.from(range.getClientRects())) if (r.width > 1 && r.height > 1) boxes.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
      if (!boxes.length) continue;
      const er = el.getBoundingClientRect();
      texts.push({ text: nodes.map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim(), width: er.width, boxes, lines: new Set(boxes.map((x) => Math.round(x.top))).size, tid: el.closest("[data-testid]")?.getAttribute("data-testid") ?? null });
    }
    out.push({ height: rr.height, width: rr.width, right: rr.right, texts });
  }
  return { rows: out, overflowX: document.documentElement.scrollWidth > innerWidth, vw: innerWidth };
}

// ── Part A: the unusual-option-activity list ──────────────────────────────
if (PARTS.has("A")) for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["tablet", { width: 768, height: 1024 }], ["laptop", { width: 1232, height: 800 }]]) {
  try {
    const { ctx, p } = await open(vp, true);
    await gotoTab(p, "chart");
    await p.locator('[data-testid="quick-details-toggle-ticker-flow"]').waitFor({ timeout: 60000 });
    if ((await p.locator('[data-testid="quick-details-ticker-flow"]').getAttribute("data-open")) !== "1") await p.locator('[data-testid="quick-details-toggle-ticker-flow"]').click();
    await p.locator('[data-testid="ticker-flow-row"]').first().waitFor({ timeout: 30000 });
    await p.locator('[data-testid="ticker-flow-card"]').scrollIntoViewIfNeeded();
    await p.waitForTimeout(800);
    const m = await p.evaluate(collectTexts, '[data-testid="ticker-flow-row"]');
    const verdicts = m.rows.map((r) => judgeRow(r));
    const bad = verdicts.filter((v) => !v.ok);
    const offRight = m.rows.filter((r) => r.right > m.vw + 1).length;
    // Later expirations come first, every row names the ticker, and the ticker's price is printed above the rows.
    const rowCtx = await p.evaluate(() => ({
      groups: Array.from(document.querySelectorAll('[data-testid^="ticker-flow-group-"]')).map((g) => g.getAttribute("data-testid").replace("ticker-flow-group-", "")),
      heads: Array.from(document.querySelectorAll('[data-testid="ticker-flow-row-head"]')).map((h) => h.textContent.trim()),
      price: (document.querySelector('[data-testid="ticker-flow-price"]') || {}).textContent || "",
      expiry: (document.querySelector('[data-testid="ticker-flow-row-expiry"]') || {}).textContent || "",
      notPick: !!document.querySelector('[data-testid="ticker-flow-not-a-pick"]'),
      tiers: Array.from(document.querySelectorAll('[data-testid="ticker-flow-row"]')).map((r) => r.getAttribute("data-tier")),
      standsOut: (document.querySelector('[data-tier="stands-out"] [data-testid="ticker-flow-row-tier"]') || {}).textContent || "",
      summary: (document.querySelector('[data-testid="ticker-flow-tier-summary"]') || {}).textContent || "",
      rules: (document.querySelector('[data-testid="ticker-flow-tier-rules"]') || {}).textContent || "",
      toggle: (document.querySelector('[data-testid="ticker-flow-method"] summary') || {}).textContent || "",
      tierLines: Array.from(document.querySelectorAll('[data-testid="ticker-flow-row"]')).map((r) => ({ head: (r.querySelector('[data-testid="ticker-flow-row-head"]') || {}).textContent?.trim() || "", tier: (r.querySelector('[data-testid="ticker-flow-row-tier"]') || {}).textContent?.replace(/\s+/g, " ").trim() || "" })),
    }));
    // Tiers on the sample (review, 2026-12-07): the $1.23B new-strike 760 call and the 720 put stand out; the $912K
    // put on 410 open interest and the two same-day rows near the price are routine. A same-day reason says what
    // was checked and never "near the close".
    const tierOf = (head) => (rowCtx.tierLines.find((x) => x.head === head) || {}).tier || "";
    const tiersOk = rowCtx.tiers.filter((t) => t === "stands-out").length === 2 && rowCtx.tiers.filter((t) => t === "routine").length === 3
      && /^STANDS OUT · later expiry · new strike: no open interest before this session · last trade at or beyond the ask$/.test(tierOf("SPY 760 call"))
      && /^STANDS OUT · later expiry · 6\.0x its open interest of 12,040 · last trade at or beyond the bid$/.test(tierOf("SPY 720 put"))
      && /^ROUTINE · under \$1\.00M · small open interest \(410\)$/.test(tierOf("SPY 700 put"))
      && ["SPY 723 put", "SPY 725 call"].every((hd) => /^ROUTINE · expires today, within 1% of the price( · read (late in the session|after the close) \(\d{1,2}:\d{2} [AP]M\)| · read on a day the market was closed)?$/.test(tierOf(hd)))
      && !rowCtx.tierLines.some((x) => /near the close/.test(x.tier))
      && /^2 rows stand out\. 3 routine rows below\.$/.test(rowCtx.summary.trim()) && /^Stands out: expires later/.test(rowCtx.rules.trim()) && rowCtx.toggle.trim() === "How rows are marked";
    const ctxOk = rowCtx.groups.join(",") === "later,today" && rowCtx.heads.every((h) => /^SPY [\d,.]+ (call|put)$/.test(h)) && /SPY 724\.10/.test(rowCtx.price) && /(above|below) SPY 724\.10 \(\d+\.\d%\)/.test(rowCtx.expiry) && rowCtx.notPick
      && tiersOk && /^STANDS OUT/.test(rowCtx.standsOut);
    // The row is stacked at every width, so every width is held to the same three rules.
    const ok = ctxOk && m.rows.length === FLOW_SAMPLE.contracts.length && !m.overflowX && offRight === 0
      && bad.length === 0;
    await shoot(p, p.locator('[data-testid="ticker-flow-card"]'), `${OUT}/20-flow-rows-${name}.png`);
    console.log(`${ok ? "PASS" : "FAIL"} unusual option activity rows at ${vp.width}px: ${m.rows.length} rows, heights ${m.rows.map((r) => Math.round(r.height)).join("/")}px, starved ${verdicts.reduce((s, v) => s + v.starved.length, 0)}, overlaps ${verdicts.reduce((s, v) => s + v.overlaps.length, 0)}, too tall ${verdicts.filter((v) => v.tooTall).length}, off right ${offRight}, overflowX ${m.overflowX}, groups ${rowCtx.groups.join(">")}, ticker and price on rows ${ctxOk}, tiers ${tiersOk}${bad.length ? " " + JSON.stringify(bad.slice(0, 3)) : ""}`);
    if (!tiersOk) console.log("  tiers seen: " + JSON.stringify({ summary: rowCtx.summary, rules: rowCtx.rules.slice(0, 60), toggle: rowCtx.toggle, rows: rowCtx.tierLines }));
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL unusual option activity rows at ${vp.width}px: ` + String((e && e.message) || e).split("\n")[0]); }
}

// ── Part A2: the Models path chart on the 3-month view at 390 px ──────────
// The plot keeps at least 55% of the chart's width, no name runs off the chart or touches another, every
// name is a 24 px tap target, two levels at one price share one label (and here that label is the NEAREST
// one), and the note says when the move is priced to an expiry other than the chart's last date.
if (PARTS.has("A2")) try {
  const { ctx, p } = await open({ width: 390, height: 844 }, false, true);
  await gotoTab(p, "models");
  await p.locator('[data-testid="batcave-chart"] svg').waitFor({ timeout: 60000 });
  await p.locator('[data-testid="btn-horizon-quarterly"]').click({ timeout: 8000 });
  // Wait for the 3-month view itself, not any chart: the daily chart's svg is already there before the click.
  const built = await p.waitForFunction(() => /The chart runs to /.test(document.querySelector('[data-testid="models-scenario-footnote"]')?.textContent || "")
    && !!document.querySelector('[data-testid="batcave-chart"] svg') && document.querySelectorAll('[data-testid^="batcave-chart-level-"]').length > 0, null, { timeout: 45000 }).then(() => true).catch(() => false);
  await p.locator('[data-testid="batcave-chart"]').scrollIntoViewIfNeeded();
  await p.waitForTimeout(1200);
  const g = await p.evaluate(() => {
    const chart = document.querySelector('[data-testid="batcave-chart"]');
    const cr = chart.getBoundingClientRect();
    const plot = chart.querySelector('[data-testid="batcave-chart-plot"]').getBoundingClientRect();
    const boxes = Array.from(chart.querySelectorAll('[data-testid^="batcave-chart-level-"], [data-testid^="batcave-chart-end-"], [data-testid="batcave-chart-price"]')).map((el) => {
      const r = el.getBoundingClientRect();
      const kids = Array.from(el.querySelectorAll("span")).map((k) => k.getBoundingClientRect());
      return { id: el.getAttribute("data-testid"), top: r.top, bottom: r.bottom, left: r.left, right: Math.max(r.right, ...kids.map((k) => k.right)), textBottom: Math.max(...kids.map((k) => k.bottom)), text: el.innerText.replace(/\s+/g, " "), nearest: el.getAttribute("data-nearest") === "true", tag: !!el.querySelector('[data-testid="batcave-chart-nearest-tag"]') };
    }).sort((a, c) => a.top - c.top);
    let touching = 0, spill = 0;
    // Two labels touch when they share a column: a phone carries the price on the price axis, across the plot from the names.
    for (let i = 0; i < boxes.length; i++) { if (boxes[i].textBottom > boxes[i].bottom + 1) spill++; if (boxes.slice(0, i).some((x) => x.left < boxes[i].right && boxes[i].left < x.right && boxes[i].top < x.bottom + 1)) touching++; }
    const prices = boxes.filter((x) => x.id.startsWith("batcave-chart-level-")).map((x) => (x.text.match(/\d{1,3}(?:,\d{3})*(?:\.\d+)?(?= [+-])/) || [""])[0]);
    const buttons = Array.from(chart.querySelectorAll("button")).map((x) => x.getBoundingClientRect());
    const merged = boxes.filter((x) => x.id.includes("+"));
    return { chartW: Math.round(cr.width), plotW: Math.round(plot.width), share: plot.width / cr.width, labels: boxes.length, touching, spill,
      offRight: boxes.filter((x) => x.right > Math.min(innerWidth, cr.right) + 1).length, belowChart: boxes.filter((x) => x.bottom > cr.bottom + 1).length,
      small: buttons.filter((r) => r.width < 24 || r.height < 24).length, samePriceTwice: prices.length - new Set(prices).size,
      merged: merged.map((x) => x.text), mergedNearest: merged.filter((x) => x.nearest && x.tag).length,
      nearestTags: chart.querySelectorAll('[data-testid="batcave-chart-nearest-tag"]').length,
      legendGap: (document.querySelector('[data-testid="batcave-chart-legend"]')?.textContent || "").replace(/\s+/g, " ").match(/It is priced to the [^.]*expiry, \d+ days? (before|after) the chart's last date \([^)]*\)\./)?.[0] ?? "",
      overflowX: document.documentElement.scrollWidth > innerWidth };
  });
  // textContent, not innerText: the footnote sits inside the closed "Every level, the odds" block, which innerText skips.
  const note = (await p.locator('[data-testid="models-scenario-footnote"]').first().textContent().catch(() => "")).replace(/\s+/g, " ");
  const noteGap = (note.match(/The chart runs to [^.]+\. The move is priced to [^:]+: \d+ days? (before|after) the chart's last date\. It is the move to that expiry, not to the end of the chart\./) || [""])[0];
  // The picture, then a check that the chart area in it is drawn: the plot, the lines and the names light up
  // pixels; the black picture of 2026-12-07 had none. The chart is the first 460 px of the block on a phone.
  const shot = await shoot(p, p.locator('[data-testid="batcave-chart-block"]'), `${OUT}/21-models-chart-3m-phone.png`);
  const chartH = Math.round(await p.locator('[data-testid="batcave-chart"]').evaluate((el) => el.getBoundingClientRect().height));
  const px = litShare(shot, 0, chartH);
  const layoutOk = g.share >= 0.55 && g.touching === 0 && g.spill === 0 && g.offRight === 0 && g.belowChart === 0 && g.small === 0 && g.samePriceTwice === 0 && !g.overflowX;
  const shownOk = built && g.merged.length >= 1 && g.mergedNearest === 1 && g.nearestTags === 1 && !!noteGap && !!g.legendGap && /21 days before/.test(noteGap) && px.share >= 0.01;
  const ok = layoutOk && shownOk;
  console.log(`${ok ? "PASS" : "FAIL"} models path chart at 390px, 3-month view: ` + JSON.stringify({ ...g, built, injected, chartLitShare: Number(px.share.toFixed(4)), shot: `${px.w}x${px.h}`, noteGap }));
  console.log("models note on that view: " + note.slice(0, 900));
  if (!ok) failed = true;
  await closeCtx(ctx);
} catch (e) { failed = true; console.log("FAIL models path chart at 390px (3-month view): " + String((e && e.message) || e).split("\n")[0]); }

// ── Part A3: the nested-horizon chart on every view, and the years zoom ──────
// A made-up 36-year series of daily closes for the layout check only: anchor closes joined in log steps.
function yearsFixture() {
  const anchors = [["1990-01-02", 350], ["2000-03-24", 1520], ["2002-10-09", 780], ["2007-10-09", 1560], ["2009-03-09", 680], ["2013-03-28", 1570],
    ["2020-02-19", 3380], ["2020-03-23", 2240], ["2020-08-18", 3390], ["2022-01-03", 4790], ["2022-10-12", 3580], ["2024-01-19", 4840], ["2026-12-04", 7200]];
  const dates = [], closes = [];
  for (let k = 1; k < anchors.length; k++) {
    const [d0, c0] = anchors[k - 1], [d1, c1] = anchors[k];
    const t0 = Date.parse(d0 + "T12:00:00Z"), t1 = Date.parse(d1 + "T12:00:00Z");
    for (let t = t0; t < t1 || (k === anchors.length - 1 && t <= t1); t += 86400000) {
      const dow = new Date(t).getUTCDay();
      if (dow === 0 || dow === 6) continue;
      const f = (t - t0) / (t1 - t0);
      const wobble = 1 + 0.01 * Math.sin(t / 86400000 / 9);
      dates.push(new Date(t).toISOString().slice(0, 10)); closes.push(+(Math.exp(Math.log(c0) + f * (Math.log(c1) - Math.log(c0))) * wobble).toFixed(2));
    }
  }
  return { symbol: "^GSPC", display: "SPX", state: "ok", reason: null, asOfMs: Date.now(), dates, closes, requested: "FIXTURE for the layout check (made-up closes)" };
}
function svgTextCheck(sel) {
  const root = document.querySelector(sel);
  if (!root) return { found: false };
  const texts = Array.from(root.querySelectorAll("svg text")).map((t) => ({ r: t.getBoundingClientRect(), fs: parseFloat(getComputedStyle(t).fontSize), s: (t.textContent || "").trim(), big: !!t.closest('[data-testid="batcave-chart-leg-label"], [data-testid="batcave-chart-chop-label"], [data-testid="batcave-years-label"]') }));
  let overlaps = 0; const pairs = [];
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i].r, c = texts[j].r;
    if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 2 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 2) { overlaps++; if (pairs.length < 4) pairs.push(texts[i].s + " x " + texts[j].s); }
  }
  const q = (s) => root.querySelectorAll(s).length;
  return { found: true, texts: texts.length, overlaps, pairs, tiny: texts.filter((t) => t.fs < 10).length, bigSmall: texts.filter((t) => t.big && t.fs < 12).length,
    envelopes: q('[data-testid^="batcave-chart-envelope-"]:not([data-testid^="batcave-chart-envelope-tag"])'), tags: Array.from(root.querySelectorAll('[data-testid^="batcave-chart-envelope-tag-"]')).map((t) => (t.textContent || "").replace(/\s+/g, " ").trim()),
    rangeBoxes: q('[data-testid="batcave-chart-range-candle"]'), realCandles: q('[data-testid="batcave-chart-real-candle"]'), legs: q('[data-testid="batcave-chart-route-leg"]'), chop: q('[data-testid="batcave-chart-chop-box"]'),
    yBoxes: q('[data-testid="batcave-years-box"]'), yLegs: q('[data-testid="batcave-years-leg"]'), yTurns: q('[data-testid="batcave-years-turn"]'), yLabels: q('[data-testid="batcave-years-label"]'),
    // Route arrowheads drawn on top of each other (review of PR #344: bull and base at the first level): two leg
    // ends closer than 12 px. And the share of the plot right of NOW (a phone keeps at least 60%).
    arrowOverlaps: (() => {
      const ends = Array.from(root.querySelectorAll('[data-testid="batcave-chart-route-leg"]')).map((l) => ({ r: l.getAttribute("data-route"), x: +l.getAttribute("x2"), y: +l.getAttribute("y2") }));
      let n = 0; for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) if (Math.hypot(ends[i].x - ends[j].x, ends[i].y - ends[j].y) < 12) n++;
      return n;
    })(),
    // Gutter text inside the chart block (re-review of PR #344: at 1232 and 768 px "39% implied f..." was cut off at
    // the block's edge): every drawn line of every path-end, PRICE and level label, measured as text (Range rects),
    // inside the block, the window and every box that clips it.
    ...(() => {
      const block = root.closest('[data-testid="batcave-chart-block"]') || root;
      let lim = block.getBoundingClientRect();
      lim = { left: Math.max(0, lim.left), top: lim.top, right: Math.min(innerWidth, lim.right), bottom: lim.bottom };
      for (let q = block.parentElement; q && q !== document.body; q = q.parentElement) {
        const cs = getComputedStyle(q);
        if (cs.overflowX !== "visible" || cs.overflowY !== "visible") { const c = q.getBoundingClientRect(); lim = { left: Math.max(lim.left, c.left), top: Math.max(lim.top, c.top), right: Math.min(lim.right, c.right), bottom: Math.max(lim.top, Math.min(lim.bottom, c.bottom)) }; }
      }
      const out = [];
      let lines = 0;
      for (const lab of Array.from(root.querySelectorAll('[data-testid^="batcave-chart-end-"], [data-testid="batcave-chart-price"], [data-testid^="batcave-chart-level-"]'))) {
        const walker = document.createTreeWalker(lab, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const r of Array.from(range.getClientRects())) {
            if (r.width <= 1 || r.height <= 1) continue;
            lines++;
            if (r.left < lim.left - 1 || r.right > lim.right + 1 || r.top < lim.top - 1 || r.bottom > lim.bottom + 1) out.push(`${n.textContent.trim().slice(0, 40)} (right ${Math.round(r.right)} > ${Math.round(lim.right)})`);
          }
        }
      }
      return { gutterLines: lines, gutterOut: out.length, gutterOutText: out.slice(0, 4) };
    })(),
    // Labels on the routes (re-review of PR #344: a turn label over an arrowhead, another over the base route): each
    // turn label and the middle-range label, as drawn (its background rect), against points every 1 px along every
    // leg (half the leg's stroke plus 1 px around them) and over every arrowhead's triangle (1 px around), sized from
    // the marker itself. Counted per label and leg.
    ...(() => {
      const labels = Array.from(root.querySelectorAll('[data-testid="batcave-chart-leg-label"] > rect, [data-testid="batcave-chart-chop-label"] > rect')).map((r) => ({ x: +r.getAttribute("x"), y: +r.getAttribute("y"), w: +r.getAttribute("width"), h: +r.getAttribute("height"), t: (r.parentElement.textContent || "").trim() }));
      const legs = Array.from(root.querySelectorAll('[data-testid="batcave-chart-route-leg"]')).map((l) => {
        const id = ((l.getAttribute("marker-end") || "").match(/url\(#([^)]+)\)/) || [])[1];
        const m = id ? root.querySelector(`marker[id="${id}"]`) : null;
        const vb = m ? (m.getAttribute("viewBox") || "0 0 10 10").split(/\s+/).map(Number) : [0, 0, 10, 10];
        const sc = m ? +m.getAttribute("markerWidth") / vb[2] : 0, refX = m ? +m.getAttribute("refX") : 0;
        // The leg is a stroke (4.2 px), so a point on its centre line paints half the stroke either side of it: the
        // leg's pad is that half plus 1 px (review of #344); the arrowhead is a filled triangle and keeps 1 px.
        const sw = +l.getAttribute("stroke-width") || 0;
        return { r: l.getAttribute("data-route"), x1: +l.getAttribute("x1"), y1: +l.getAttribute("y1"), x2: +l.getAttribute("x2"), y2: +l.getAttribute("y2"), tip: (vb[2] - refX) * sc, back: refX * sc, half: (vb[3] / 2) * sc, pad: sw / 2 + 1 };
      });
      const inR = (b, x, y, pad = 1) => x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad;
      let n = 0; const pairs = [];
      for (const b of labels) for (const g of legs) {
        const L = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
        if (!L) continue;
        const ux = (g.x2 - g.x1) / L, uy = (g.y2 - g.y1) / L;
        let hit = false;
        for (let d = 0; d <= L && !hit; d += 1) hit = inR(b, g.x1 + ux * d, g.y1 + uy * d, g.pad);
        for (let back = -g.tip; back <= g.back && !hit; back += 1) {
          const w = (g.half * (back + g.tip)) / (g.back + g.tip);
          for (let side = -w; side <= w && !hit; side += 1) hit = inR(b, g.x2 - ux * back - uy * side, g.y2 - uy * back + ux * side);
        }
        if (hit) { n++; if (pairs.length < 4) pairs.push(`${b.t.slice(0, 40)} x ${g.r} leg`); }
      }
      return { routeLabels: labels.length, routeHits: n, routeHitPairs: pairs };
    })(),
    view: root.dataset.view ?? null,
    futureShare: (() => {
      const plot = root.querySelector('[data-testid="batcave-chart-plot"]'), now = root.querySelector('[data-testid="batcave-chart-now"]');
      if (!plot || !now) return null;
      const x = +plot.getAttribute("x"), w = +plot.getAttribute("width"), nx = +now.getAttribute("x1");
      return w > 0 ? Number(((x + w - nx) / w).toFixed(3)) : null;
    })(),
    overflowX: document.documentElement.scrollWidth > innerWidth };
}
const VIEW_BANDS = { daily: 1, weekly: 2, monthly: 3, quarterly: 4 };
if (PARTS.has("A3")) for (const [view, widths] of [["daily", [390, 1232]], ["weekly", [390, 1232]], ["monthly", [390, 1232]], ["quarterly", [320, 390, 768, 1232]]]) {
  for (const width of widths) {
    try {
      const { ctx, p } = await open({ width, height: width < 768 ? 844 : 900 }, false);
      await gotoTab(p, "models");
      await p.locator('[data-testid="batcave-chart"] svg').waitFor({ timeout: 60000 });
      // One retry after scrolling the tap into view (CI, 2026-12-08: one 8 s click timeout at 1232 px, the other views fine).
      const tap = p.locator(`[data-testid="btn-horizon-${view}"]`).first();
      await tap.click({ timeout: 8000 }).catch(async (e) => {
        console.log(`note: ${view} tap at ${width}px retried after: ${String((e && e.message) || e).split("\n")[0]}`);
        await tap.scrollIntoViewIfNeeded().catch(() => {});
        await p.waitForTimeout(1500);
        await tap.click({ timeout: 15000 });
      });
      // The tapped view must be the one drawn: a missed wait fails here, not as a check of the previous view.
      const viewDrawn = await p.waitForFunction((v) => document.querySelector('[data-testid="batcave-chart"]')?.getAttribute("data-view") === v, view, { timeout: 45000 }).then(() => true).catch(() => false);
      if (!viewDrawn) throw new Error(`the chart did not switch to the ${view} view (data-view is ${await p.locator('[data-testid="batcave-chart"]').first().getAttribute("data-view").catch(() => "missing")})`);
      await p.locator('[data-testid="batcave-chart-range-candle"]').first().waitFor({ timeout: 45000 }).catch(() => {});
      await p.waitForTimeout(1500);
      // The view and the measurement come from one read in the page (review of PR #344).
      const g = await p.evaluate(svgTextCheck, '[data-testid="batcave-chart"]');
      if (g.view !== view) throw new Error(`data-view is ${g.view} in the measurement, not ${view}`);
      const shot = await shoot(p, p.locator('[data-testid="batcave-chart-block"]'), `${OUT}/24-models-${view}-${width}.png`);
      const chartH = Math.round(await p.locator('[data-testid="batcave-chart"]').evaluate((el) => el.getBoundingClientRect().height));
      const px = litShare(shot, 0, chartH);
      // Envelope polygons: one per band drawn (Week two, 3 months four), plus a tag for each. A phone draws the zoomed
      // envelope and the one inside it (the rest listed under the chart), keeps at least 60% of the plot right of NOW,
      // and no two route arrowheads sit on each other at any width.
      // A horizon drawn as one band with the one inside it (its end is not later: on a week ending on the monthly
      // expiry the month ends with the week) is named in data-merged and in the legend; it is not a band lost.
      const merged = ((await p.locator('[data-testid="batcave-chart"]').first().getAttribute("data-merged").catch(() => null)) ?? "").split(",").filter(Boolean);
      const bands = VIEW_BANDS[view] - merged.length;
      const mergedNoted = !merged.length || await p.getByText(/^(No separate band for |(Today's|The week's|The month's|The 3-month) range ended )/).count().catch(() => 0) >= merged.length;
      const phoneW = width < 560, want = phoneW ? Math.min(2, bands) : bands;
      const ok = g.found && g.envelopes >= want && (!phoneW || g.envelopes <= 2) && g.tags.length >= want && g.rangeBoxes >= 1 && g.legs >= 3 && g.overlaps === 0 && g.tiny === 0 && g.bigSmall === 0 && !g.overflowX && px.share >= 0.02
        && g.arrowOverlaps === 0 && (!phoneW || (g.futureShare != null && g.futureShare >= 0.6))
        && g.gutterLines > 0 && g.gutterOut === 0 && g.routeHits === 0 && bands >= 1 && mergedNoted;
      console.log(`${ok ? "PASS" : "FAIL"} models nested chart, ${view} view at ${width}px: ` + JSON.stringify({ ...g, litShare: Number(px.share.toFixed(4)), merged, mergedNoted }));
      if (!ok) failed = true;
      await closeCtx(ctx);
    } catch (e) { failed = true; console.log(`FAIL models nested chart, ${view} view at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); }
  }
}
if (PARTS.has("A3")) for (const [mode, widths] of [["sample", [390, 1232]], ["fixture", [320, 390, 768, 1232]]]) {
  for (const width of widths) {
    try {
      const ctx0 = await b.newContext({ viewport: { width, height: 900 }, isMobile: width < 1024, hasTouch: width < 1024, deviceScaleFactor: 1 });
      if (mode === "fixture") await guardRoute(ctx0, (u) => new URL(u).pathname === "/api/models/history", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(yearsFixture()) }));
      const p = await ctx0.newPage();
      await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
      await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
      await gotoTab(p, "models");
      await p.locator('[data-testid="btn-horizon-years"]').click({ timeout: 60000 });
      await p.locator('[data-testid="batcave-years-chart"] svg').waitFor({ timeout: 60000 });
      await p.waitForTimeout(1200);
      const g = await p.evaluate(svgTextCheck, '[data-testid="batcave-years-block"]');
      const span = (await p.locator('[data-testid="batcave-years-span"]').innerText().catch(() => "")).trim();
      const counts = (await p.locator('[data-testid="batcave-years-counts"]').innerText().catch(() => "")).trim();
      const shot = await shoot(p, p.locator('[data-testid="batcave-years-block"]'), `${OUT}/25-models-years-${mode}-${width}.png`);
      const chartH = Math.round(await p.locator('[data-testid="batcave-years-chart"]').evaluate((el) => el.getBoundingClientRect().bottom - el.closest('[data-testid="batcave-years-block"]').getBoundingClientRect().top));
      const px = litShare(shot, 0, chartH);
      // At least three price ticks on the log axis besides the note and the year ticks (a 3-year span drew none, CI 2026-12-07).
      const priceTicks = await p.evaluate(() => Array.from(document.querySelectorAll('[data-testid="batcave-years-chart"] svg text')).map((t) => (t.textContent || "").trim()).filter((x) => /^[\d,.]+$/.test(x) && !/^(19|20)\d\d$/.test(x)).length);
      const base0 = priceTicks >= 3 && g.found && g.overlaps === 0 && g.tiny === 0 && g.bigSmall === 0 && !g.overflowX && g.yLegs >= 1 && px.share >= 0.02 && /^[A-Z][a-z]+ \d+, \d{4} to [A-Z][a-z]+ \d+, \d{4}, [\d,]+ daily closes/.test(span) && /sideways stretch/.test(counts);
      const ok = mode === "fixture" ? base0 && g.yBoxes >= 2 && g.yLegs >= 2 && g.yTurns >= 4 && g.yLabels >= 2 : base0;
      console.log(`${ok ? "PASS" : "FAIL"} models years zoom (${mode}) at ${width}px: ` + JSON.stringify({ ...g, priceTicks, span, counts: counts.slice(0, 220), litShare: Number(px.share.toFixed(4)) }));
      if (!ok) failed = true;
      await closeCtx(ctx0);
    } catch (e) { failed = true; console.log(`FAIL models years zoom (${mode}) at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); }
  }
}

// ── Part C: Heatseeker, words per card with every Details closed ──────────
// The straight-alpha rule (owner, 2026-12-08; docs/MASTER_FIX_LIST.md): a card shows its read, its key numbers and
// levels, the read time and honest state chips; everything else is in its one closed Details. This holds the screen
// to it: on the Heatseeker tab at 390 px, with the tab's own "More detail" sections opened (so every card is drawn)
// and every card's Details left closed, each card may show at most CARD_WORD_BUDGET words. A word is a token holding
// a letter (shared/aiContext.ts wordCount): bare prices, ranges and percentages are the data a card is for and are
// not counted; the data grids, tables and charts marked data-word-budget="data" are not counted either. Tokens
// with numbers are printed beside the words. Gate: head at 390 px. Also measured: head at 1232 px, and the base
// build (BASE_DEMO, origin/main) at both widths when it is served, for the before and after; screenshots of each.
// The Copy for AI button is pressed at 390 px and the text it copied is read back (from the button, and from the
// clipboard too where the page is secure enough to allow it): every card on screen must be in it.
// The worst states (reviews, 2026-12-08): the sample edition's replies with every chip a card can carry set at once.
// Each must still fit the word budget, and the Wiener map must render in full (its close range and the "no lean
// readable" tag are in the card's text), or the case fails.
//   session  in the session: stale chain read 3 minutes ago (badge and chip), OI posting pending, the sign chip, a
//            partial net DEX, net GEX flat at the price, the Signals turning point; on the Wiener map 389 minutes
//            left, chain stale, side not determined, an options centre under half a strike from the price, the
//            dealer centre with its heuristic tag, and a graded scorecard.
//   closed   market closed: badge "closed", chip "last session" with an 11-hour age, OI date unknown, the sign chip,
//            partial net DEX, net GEX flat at the price, this map's own turning point in a flat zone (approximate);
//            the Wiener map for the next session from a chain read the day before (so its date is shown).
//   stale1h  in the session with a chain an hour and 12 minutes old ("chain 1h 12m"), the session's other chips.
const WORST_VARIANTS = ["session", "closed", "stale1h"];
const WORST = {};
function worstFixture(variant) {
  return async (ctx) => {
    const st = (WORST[variant] = { applied: { header: false, forward: false, ledger: false }, forwardStatus: null, forwardError: null });
    const now = Date.now();
    const closed = variant === "closed";
    const chainAge = closed ? 11 * 3600_000 + 43 * 60_000 : variant === "stale1h" ? 72 * 60_000 : 3 * 60_000;
    const json = async (route, edit) => {
      const r = await route.fetch();
      let body = null;
      try { body = await r.json(); } catch { body = null; }
      if (!r.ok() || !body) return route.fulfill({ response: r });
      edit(body);
      return route.fulfill({ status: r.status(), contentType: "application/json", body: JSON.stringify(body) });
    };
    await guardRoute(ctx, (u) => /\/api\/heatseeker$/.test(u.pathname) && u.search.length > 0, (route) => json(route, (d) => {
      if (!d.totals) return;
      d.chainStale = !closed; d.chainLastSession = closed; d.chainAsOfMs = now - chainAge;
      d.oiBasis = closed ? { ...(d.oiBasis ?? {}), note: d.oiBasis?.note ?? "", sessionDate: null, postingPending: false }
        : { ...(d.oiBasis ?? { note: "" }), sessionDate: d.oiBasis?.sessionDate ?? day, postingPending: true };
      d.dealerSensitivity = { assumption: "", conventions: [], note: "", ...(d.dealerSensitivity ?? {}), regimeSignRobust: false };
      d.totals.dexState = "partial";
      d.totals.gexSignAtSpot = null;
      if (d.totals.netGex == null) d.totals.netGex = -1.72e9;
      if (closed) {
        d.sharedTurningPoint = null;
        d.totals.zeroGamma = d.totals.zeroGamma ?? d.spot ?? 7330;
        d.totals.zeroGammaInValley = true;
      } else if (!d.sharedTurningPoint) d.sharedTurningPoint = { view: "today", value: d.totals.zeroGamma ?? d.spot ?? 7330, readAtMs: now };
      st.applied.header = true;
    }));
    await guardRoute(ctx, (u) => u.pathname === "/api/odte/forward", async (route) => {
      const r = await route.fetch();
      st.forwardStatus = r.status();
      let d = null;
      try { d = await r.json(); } catch { d = null; }
      if (d && !r.ok()) st.forwardError = d.error ?? null;
      if (!r.ok() || !d || !d.wiener || d.wiener.state !== "ok" || !d.wiener.bands?.length) return route.fulfill({ response: r });
      const w = d.wiener, spot = w.spot ?? d.spot;
      d.expiry = day;
      if (closed) {
        // A chain read the day before: the card shows its day beside the time.
        w.horizon = "next_session";
        d.session = { ...(d.session ?? {}), state: "closed", minutesToClose: 0 };
        d.chainStale = false; d.chainAsOfMs = now - 25 * 3600_000;
      } else {
        w.horizon = "rest_of_today";
        d.session = { ...(d.session ?? {}), state: "intraday", minutesToClose: 389 };
        d.chainStale = true; d.chainAsOfMs = now - (variant === "stale1h" ? 72 * 60_000 : 12 * 60_000);
      }
      d.regime = "indeterminate"; d.gexValid = true;
      if (!w.expected) w.expected = { high: Math.round(spot + 20), low: Math.round(spot - 20), range: 40 };
      d.impliedClose = { state: "ok", reason: null, method: "fixture", sigma: w.sigmaToClose, mean: spot + 1, median: spot + 1, bucket: 5,
        buckets: [], diagnostics: { strikes: 40, clipped: 0, renormalised: 0, lowTail: 0, highTail: 0 } };
      d.closeComparison = null;
      if (!d.path?.length) d.path = w.bands.map((b) => ({ minute: b.minute, et: b.et, median: spot + 4 }));
      st.applied.forward = true;
      return route.fulfill({ status: r.status(), contentType: "application/json", body: JSON.stringify(d) });
    });
    await guardRoute(ctx, (u) => u.pathname === "/api/odte/map/ledger", (route) => json(route, (d) => {
      const bucket = (n) => ({ n, buckets: [], brier: 0.21, brierBaseRate: 0.23 });
      d.wienerScorecard = { days: 60, minDays: 50, tested: true, touch: bucket(600), close: bucket(600) };
      st.applied.ledger = true;
    }));
  };
}

async function heatCards(vp, server, tag, fixture = null) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: server }).catch(() => {});
  if (fixture) await fixture(ctx);
  const p = await ctx.newPage();
  await p.goto(`${server}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "heatseeker");
  await p.waitForTimeout(6000);
  for (let pass = 0; pass < 4; pass++) {
    const closed = p.locator('[role="tabpanel"][data-state="active"] [data-testid^="quick-details-toggle-"][aria-expanded="false"]:visible');
    const n = await closed.count().catch(() => 0);
    if (!n) break;
    // Every toggle of this pass, each held as a handle: with `closed.first()` a toggle that could not be clicked
    // (covered by the tab bar, say) stayed first and took every later try, so the sections under it stayed shut (in
    // session at 390 px the Wiener map's section never opened: "odte-forward missing"). A toggle the pointer cannot
    // reach is opened with a DOM click instead.
    const handles = await closed.elementHandles().catch(() => []);
    for (const h of handles) {
      await h.click({ timeout: 3000 }).catch(() => h.evaluate((x) => x.click()).catch(() => {}));
      await h.dispose().catch(() => {});
    }
    await p.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(2500);
  }
  const m = await p.evaluate(() => {
    const panel = document.querySelector('[role="tabpanel"][data-state="active"]') || document.querySelector("main");
    const sel = '[data-card], .bc-glass-card, [data-testid="odte-forward-panel"]';
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
    const all = Array.from(panel.querySelectorAll(sel)).filter(shown);
    const top = all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
    const textOf = (root) => {
      const out = [];
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const el = n.parentElement;
        if (!el || !n.textContent.trim()) continue;
        if (el.closest('[data-word-budget="data"], svg, canvas, script, style, [aria-hidden="true"]')) continue;
        if (!shown(el)) continue;
        out.push(n.textContent);
      }
      return out.join(" ").replace(/\s+/g, " ").trim();
    };
    const cards = top.map((el) => ({
      id: el.getAttribute("data-card") || el.getAttribute("data-testid") || "",
      text: textOf(el),
      detailsOpen: el.querySelectorAll('[data-testid^="card-details-"][data-open="1"]').length,
      hasDetails: el.querySelectorAll('[data-testid^="card-details-toggle-"]').length,
    }));
    return { cards, panelText: textOf(panel), overflowX: document.documentElement.scrollWidth - innerWidth };
  });
  // Words outside any card (the tab headline, the pickers, the section toggles), so a before-and-after counts both.
  const cardWords = m.cards.reduce((s, c) => s + wordCount(c.text), 0);
  const rows = m.cards.map((c, i) => ({ id: c.id || `card-${i + 1} "${c.text.slice(0, 32)}"`, words: wordCount(c.text), tokens: tokenCount(c.text), detailsOpen: c.detailsOpen, hasDetails: c.hasDetails, text: c.text.slice(0, 400) }));
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.screenshot({ path: `${OUT}/24-heatseeker-${vp.width}${tag}.png`, fullPage: true }).catch(() => {});
  // The ladder scrolled down and sideways, so a review can see that the rows' pinned Strike cells pass under the
  // pinned header row (review of #348: they looked to paint over it). Picture only; nothing is gated on it.
  if (!tag) {
    const box = p.locator('[data-testid="heatseeker-grid-box"]').first();
    if (await box.count().catch(() => 0)) {
      await box.evaluate((el) => { el.scrollTop = Math.min(el.scrollHeight - el.clientHeight, el.scrollTop + 90); el.scrollLeft = Math.min(el.scrollWidth - el.clientWidth, 120); }).catch(() => {});
      await p.waitForTimeout(300);
      await box.screenshot({ path: `${OUT}/24-heatseeker-${vp.width}-grid-scrolled.png` }).catch(() => {});
    }
  }
  // The sample edition is served on the runner's address over plain http, which is not a secure context: the
  // browser offers no navigator.clipboard there, so the button copies with the older copy command and a script
  // cannot read the clipboard back (run 48000086343 read "0 characters" for that reason). The button keeps the
  // text it copied and how (data-ai-copied, data-ai-path); that is what is checked, and when the clipboard can be
  // read (a secure page) it must hold the same text.
  let copied = null, copy = null;
  const btn = p.locator('[data-testid="ai-context-copy-heatseeker"]').first();
  if (await btn.count().catch(() => 0)) {
    await btn.click({ timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(800);
    copy = await p.evaluate(async () => {
      const el = document.querySelector('[data-testid="ai-context-copy-heatseeker"]');
      let clip = null;
      try { clip = window.isSecureContext && navigator.clipboard ? await navigator.clipboard.readText() : null; } catch { clip = null; }
      return { dom: el ? el.getAttribute("data-ai-copied") : null, path: el ? el.getAttribute("data-ai-path") : null, label: el ? el.textContent.trim() : null, secure: window.isSecureContext, clip };
    }).catch((e) => ({ error: String((e && e.message) || e).split("\n")[0] }));
    copied = copy.dom ?? null;
  }
  await closeCtx(ctx);
  return { rows, outside: Math.max(0, wordCount(m.panelText) - cardWords), panelWords: wordCount(m.panelText), overflowX: m.overflowX, copied, copy };
}
const wordRows = {};
if (PARTS.has("C")) try {
  const runs = [[{ width: 390, height: 844 }, base, ""], [{ width: 1232, height: 800 }, base, ""],
    ...WORST_VARIANTS.map((v) => [{ width: 390, height: 844 }, base, `-worst-${v}`, worstFixture(v)])];
  if (process.env.BASE_DEMO) runs.push([{ width: 390, height: 844 }, process.env.BASE_DEMO, "-base"], [{ width: 1232, height: 800 }, process.env.BASE_DEMO, "-base"]);
  for (const [vp, server, tag, fixture] of runs) {
    let r;
    try { r = await heatCards(vp, server, tag, fixture ?? null); }
    catch (e) { const gated = !tag || tag.startsWith("-worst"); console.log(`${gated ? "FAIL" : "INFO"} heatseeker card words at ${vp.width}px${tag}: ` + String((e && e.message) || e).split("\n")[0]); if (gated) failed = true; continue; }
    if (tag.startsWith("-worst")) {
      // Gate: the header and the Wiener map with every chip of this state at once, each within the budget, and the
      // Wiener map drawn in full (its close range and the "no lean readable" tag in its text). Only a forward that
      // answers "no expiry" (a day without a 0DTE chain) excuses the map, and that is said.
      const v = tag.slice("-worst-".length), st = WORST[v] ?? { applied: {}, forwardStatus: null };
      wordRows[`${vp.width}${tag}`] = { ...r, applied: st.applied, forwardStatus: st.forwardStatus };
      const noExpiry = st.forwardStatus === 503 && /no_(live_)?expiries/.test(String(st.forwardError ?? ""));
      const want = ["heat-header", ...(noExpiry ? [] : ["odte-forward"])];
      const rowsW = want.map((id) => r.rows.find((x) => x.id === id) ?? { id, words: null, text: "" });
      const fwd = r.rows.find((x) => x.id === "odte-forward");
      const fullMap = !!fwd && /Random-walk close 50%:/.test(fwd.text) && /no lean readable/.test(fwd.text) && /heuristic/.test(fwd.text);
      const okW = st.applied.header && rowsW.every((x) => x.words != null && x.words <= CARD_WORD_BUDGET) && (noExpiry || (st.applied.forward && st.applied.ledger && fullMap));
      console.log(`${okW ? "PASS" : "FAIL"} heatseeker worst live state at ${vp.width}px (${v}), word budget ${CARD_WORD_BUDGET}: ${rowsW.map((x) => `${x.id} ${x.words ?? "missing"} words (headroom ${x.words == null ? "n/a" : CARD_WORD_BUDGET - x.words})`).join(", ")}; Wiener map drawn in full ${fullMap}; fixture applied ${JSON.stringify(st.applied)}, forward ${st.forwardStatus}${noExpiry ? " (no 0DTE expiry today)" : ""}`);
      for (const x of r.rows) console.log(`  ${x.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(x.words).padStart(3)} words ${String(x.tokens).padStart(4)} tokens  [${x.id}] ${x.text.slice(0, 240)}`);
      if (!okW) failed = true;
      continue;
    }
    wordRows[`${vp.width}${tag}`] = r;
    const over = r.rows.filter((x) => x.words > CARD_WORD_BUDGET);
    const openD = r.rows.filter((x) => x.detailsOpen > 0);
    const gate = !tag && vp.width === 390;
    const ok = r.rows.length > 0 && over.length === 0 && openD.length === 0 && r.overflowX <= 0;
    const label = tag ? "INFO" : gate ? (ok ? "PASS" : "FAIL") : (ok ? "PASS" : "INFO");
    console.log(`${label} heatseeker card words at ${vp.width}px${tag ? " (base, origin/main)" : ""}, word budget ${CARD_WORD_BUDGET} per card, every Details closed: ${r.rows.length} cards, ${r.panelWords} words on the tab (${r.outside} outside cards), over budget ${over.length}, Details open ${openD.length}, overflowX ${r.overflowX}`);
    for (const x of r.rows) console.log(`  ${x.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(x.words).padStart(3)} words ${String(x.tokens).padStart(4)} tokens  ${x.hasDetails ? "Details" : "no Details"}  [${x.id}] ${x.text.slice(0, 110)}`);
    if (gate && !ok) failed = true;
    if (!tag && vp.width === 390) {
      // The copied text holds every card on screen, with its Details, and nothing claims the desk called an AI.
      const t = r.copied || "";
      const ids = { "heat-header": "## Map header", "heat-grid": "## Greek heatmap", "heat-odds": "## Level odds", "heat-bands": "## Level bands", "heat-profile": "## Greek profile", "heat-sticky": "## Sticky zones", "odte-forward": "## Path to the close", "heat-depth-skew-flow": "## Depth · Skew · Flow", "heat-tracker": "## Live 0DTE tracker" };
      const shownIds = r.rows.map((x) => x.id).filter((id) => ids[id]);
      const missing = shownIds.filter((id) => !t.includes(ids[id]));
      const c = r.copy || {};
      const clipOk = c.clip == null || c.clip === t;
      const okC = t.length > 500 && missing.length === 0 && /Details \(closed on screen\):/.test(t) && /calls no AI/.test(t) && (c.path === "clipboard" || c.path === "copy-command") && clipOk;
      console.log(`${okC ? "PASS" : "FAIL"} heatseeker Copy for AI at 390px: ${t.length} characters, ${(t.match(/^## /gm) || []).length} cards, missing ${JSON.stringify(missing)}, copied by ${c.path ?? "nothing"} (button reads "${c.label ?? ""}"), secure page ${c.secure ?? "n/a"}, clipboard ${c.clip == null ? "not readable here" : c.clip === t ? "holds the same text" : "differs"}${c.error ? `, error ${c.error}` : ""}`);
      if (!okC) failed = true;
      writeFileSync(`${OUT}/24-heatseeker-ai-context.txt`, t);
    }
  }
} catch (e) { failed = true; console.log("FAIL heatseeker card words: " + String((e && e.message) || e).split("\n")[0]); }
if (PARTS.has("C")) writeFileSync(`${OUT}/24-heatseeker-words.json`, JSON.stringify(wordRows, null, 1));

// ── Part C2: Signals, words per card with every Details closed ────────────
// The same rule as Part C, for the opening tab (owner, 2026-12-08). Signals is a column of cards, and the Today
// card is a surface holding three marked parts (its heat zone "today-hero", its SNIPR levels "today-levels" and its
// morning sheet "today-morning"), so each marked card ([data-card]) is measured on its OWN words: every text node is
// counted once, for the nearest [data-card] around it, and text in no card is printed as "outside" (the section
// toggles, the tab headline). The two strips above the tabs are measured too ("shell-*"). Same word rule
// (shared/aiContext.ts wordCount), same data marks (data-word-budget="data"). Gate: head at 390 px and the worst
// live state at 390 px, each card at most CARD_WORD_BUDGET; the headroom left in the worst state is printed.
// Before and after: every card group is also measured by its test id (whole text), on head and on the base build.
// Worst live state, from the sample edition's own replies with these set: the Today map from the last session
// (the read line then opens "On the last session's map:"), the level check failed, the blended-count fallback, a
// third of the contracts unpriced, no floor, this morning's three levels with one reached and the record counted;
// the calendar with a source read in part and three tracked earnings; the rotation read partial; the VIX quote not
// current with the 9-day above the 30-day and VVIX over its line (both alerts drawn); a scanned ticker. A second
// worst run fixes the page clock at 3:25 PM Eastern on today's date with a current map, so the Into-the-close card
// is drawn with a magnet and a band.
const SIG = { applied: {}, };
function etMs(day, hh, mm) {
  // The Eastern offset for that date (EST -5 or EDT -4), found by formatting a UTC guess back to New York time.
  for (const off of [5, 4]) {
    const t = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), hh + off, mm);
    const s = new Date(t).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour12: false, hour: "2-digit", minute: "2-digit" });
    if (s === `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`) return t;
  }
  return Date.now();
}
function signalsWorst({ close = false } = {}) {
  return async (ctx) => {
    SIG.applied = { map: false, record: false, calendar: false, regime: false, snapshot: false };
    const json = async (route, edit) => {
      const r = await route.fetch();
      let body = null;
      try { body = await r.json(); } catch { body = null; }
      if (!r.ok() || !body) return route.fulfill({ response: r });
      edit(body);
      return route.fulfill({ status: r.status(), contentType: "application/json", body: JSON.stringify(body) });
    };
    await ctx.addInitScript(() => { try { localStorage.setItem("batcave.scan.symbol", "QQQ"); } catch { /* storage blocked */ } });
    // The page's clock at 3:25 PM Eastern (Date and Date.now alike; timers still run). Run 48025281636 replaced
    // Date.now with a function that called itself, and the page never drew.
    if (close) {
      const t = etMs(day, 15, 25);
      if (ctx.clock && typeof ctx.clock.setFixedTime === "function") await ctx.clock.setFixedTime(t);
      else await ctx.addInitScript((ms) => { const real = Date.now.bind(Date); const off = ms - real(); Date.now = () => real() + off; }, t);
    }
    await guardRoute(ctx, (u) => u.pathname === "/api/odte/map" && /SPX/.test(decodeURIComponent(u.search)) && !/expiry=week/.test(u.search), (route) => json(route, (d) => {
      if (!d.landmarks || !Number.isFinite(d.spot)) return;
      const spot = d.spot;
      if (close) {
        d.dataState = "ok"; d.expiry = day; d.chainStale = false; d.chainLastSession = false;
        d.session = { ...(d.session ?? {}), state: "intraday" };
        d.landmarks.pin = Math.round(spot - 4); d.range = { ...(d.range ?? {}), straddle: 20 };
        if (d.dataFacts) d.dataFacts.fetchedAtMs = etMs(day, 15, 24);
      } else {
        d.dataState = "stale_session"; d.chainLastSession = true;
      }
      d.levelCheck = { state: "differs", rows: [], contracts: 600, worstStrike: null, turningPointVolChoicePts: null, basis: "fixture", sentence: "Check failed: the second calculation does not agree (fixture). The levels shown may be wrong." };
      d.weightFallback = "open interest not posted (fixture)";
      d.dataFacts = { ...(d.dataFacts ?? {}), contractsPriced: 800, contractsUnpriced: 400 };
      d.landmarks.magnetBelow = null;
      const taken = etMs(day, 9, 31);
      d.morning = { state: "ok", levels: { takenAtMs: taken, chainAsOfMs: null, spot, weightingKind: "open_interest", ceiling: Math.round(spot + 20), turningPoint: Math.round(spot + 4), floor: Math.round(spot - 25), beyondAbove: null, beyondBelow: null } };
      d.todaySoFar = { spot, path: [{ min: 9 * 60 + 35, high: spot + 21, low: spot - 3, close: spot + 2 }, { min: 9 * 60 + 40, high: spot + 3, low: spot - 6, close: spot }] };
      SIG.applied.map = true;
    }));
    await guardRoute(ctx, (u) => u.pathname === "/api/odte/level-record", (route) => { SIG.applied.record = true; return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      state: "ok",
      current: { measure: "open interest alone", record: { sessions: 3, firstSession: "2026-12-02", lastSession: "2026-12-04", total: { touches: 5, held: 2, broke: 1, neither: 1, ungraded: 1 }, byLevel: [{ key: "ceiling", touches: 2, held: 1, broke: 1, neither: 0, ungraded: 0 }], kinds: { ceiling: { named: 3, startedNear: 0 } } } },
      earlier: { measure: "open interest plus a quarter of the day's volume", record: { sessions: 8, firstSession: "2026-11-20", lastSession: "2026-12-01", total: { touches: 29, held: 11, broke: 17, neither: 1, ungraded: 0 } } },
    }) }); });
    await guardRoute(ctx, (u) => u.pathname === "/api/econ-week", (route) => json(route, (d) => {
      if (!Array.isArray(d.days)) return;
      let today = d.days.find((x) => x.iso === day);
      if (!today) { today = { iso: day, events: [] }; d.days.push(today); }
      const at = (hh, mm) => Math.floor(etMs(day, hh, mm) / 1000);
      const ev = (title, hh, mm, extra = {}) => ({ kind: "ECON", title, longTitle: title, importance: "HIGH", when: at(hh, mm), timeLabel: `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, "0")}${hh >= 12 ? "pm" : "am"} et`, ...extra });
      today.events = [...(today.events ?? []).filter((e) => e.kind === "EARN"), ev("Nonfarm Payrolls", 8, 30), ev("Unemployment Rate", 8, 30), ev("ISM Services PMI", 10, 0), ev("JOLTS Job Openings", 10, 0), ev("Fed speech", 14, 0), ev("3-Month Bill Auction", 11, 30), ev("Consumer Credit", 15, 0),
        { kind: "EARN", title: "AVGO", ticker: "AVGO", note: "AC", importance: "HIGH", when: at(16, 5), timeLabel: "after close" },
        { kind: "EARN", title: "COST", ticker: "COST", note: "BMO", importance: "HIGH", when: at(8, 0), timeLabel: "before open" },
        { kind: "EARN", title: "ORCL", ticker: "ORCL", note: "AC", importance: "HIGH", when: at(16, 5), timeLabel: "after close" }];
      d.sources = [...(d.sources ?? []).filter((s) => !/fixture/.test(s.name)), { name: "Nasdaq calendar (fixture)", state: "partial" }];
      SIG.applied.calendar = true;
    }));
    await guardRoute(ctx, (u) => u.pathname === "/api/regime" && /w4/.test(u.search), (route) => json(route, (d) => {
      d.dataState = "partial";
      if (Array.isArray(d.axes) && d.axes[0]) { d.axes[0].direction = -1; d.axes[0].stage = "early"; d.axes[0].lead = { id: "spy_tlt", label: "SPY / TLT", z: -3.42 }; }
      SIG.applied.regime = true;
    }));
    await guardRoute(ctx, (u) => u.pathname === "/api/snapshot", (route) => json(route, (d) => {
      if (!d.vol) return;
      const v = (x, val) => ({ ...(x ?? {}), value: val, stale: true });
      d.vol.vix = v(d.vol.vix, 18.4); d.vol.vix9d = v(d.vol.vix9d, 20.1); d.vol.vvix = v(d.vol.vvix, 131.2);
      if (d.term) d.term.ratio9dOver30d = 20.1 / 18.4;
      SIG.applied.snapshot = true;
    }));
  };
}

// Card groups by test id: the same groups on the base build (origin/main), for the before and after.
const SIG_GROUPS = {
  "tab-headline": '[data-answer-tab="signals"]',
  "today card (whole)": '[data-testid="today-card"], [data-testid="today-card-loading"], [data-testid="today-card-unavailable"]',
  "into-close line": '[data-testid="into-close-line"]',
  "into-close card": '[data-testid="into-close-card"]',
  "VIX line": '[data-testid="today-vix-line"]',
  "time-decay line": '[data-testid="today-charm-line"]',
  "calendar": '[data-testid="today-calendar"]',
  "scoreboard": '[data-testid="scoreboard"], [data-testid="scoreboard-unavailable"]',
  "look up a ticker (base only)": '[data-testid="ticker-lookup"]',
  "ticker box": '[data-testid="ticker-scan-card"]',
  "rotation chip": '[data-testid="regime-chip-signals"]',
  "alert banner": '[data-testid="global-edge-banner"]',
  "shell: market state strip": '[data-testid="regime-headline"]',
  "shell: trade environment strip": '[data-testid="trade-environment-strip"]',
  "shell: folded line (phone)": '[data-testid="shell-fold"]',
};
// The Today card as a whole (owner, 2026-12-12: board E is about 57 words): checked beside the per-part budget.
const TODAY_WHOLE_MAX = 60, TODAY_WHOLE_WORST_MAX = 75;
// The three strips fold into one line (ShellFold.tsx, at every width from X10); the heat card starts within this many px under it.
const HEAT_UNDER_FOLD_MAX = 300;
async function signalsCards(vp, server, tag, fixture = null) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: server }).catch(() => {});
  if (fixture) await fixture(ctx);
  const p = await ctx.newPage();
  await p.goto(`${server}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "signals").catch(() => {});
  await p.waitForTimeout(7000);
  let m;
  try {
  m = await p.evaluate((groups) => {
    const main = document.querySelector("main");
    if (!main) throw new Error(`no <main> on the page; it reads: ${(document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 200)}`);
    const shells = [["shell-regime-headline", document.querySelector('[data-testid="regime-headline"]')], ["shell-trade-environment", document.querySelector('[data-testid="trade-environment-strip"]')], ["shell-fold", document.querySelector('[data-testid="shell-fold"]')]];
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
    const nodes = (root) => {
      const out = [];
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const el = n.parentElement;
        if (!el || !n.textContent.trim()) continue;
        if (el.closest('[data-word-budget="data"], svg, canvas, script, style, [aria-hidden="true"]')) continue;
        if (!shown(el)) continue;
        out.push([el, n.textContent]);
      }
      return out;
    };
    const own = new Map(), order = [];
    let outside = [];
    for (const [el, t] of nodes(main)) {
      const c = el.closest("[data-card]");
      if (!c || !main.contains(c)) { outside.push(t); continue; }
      const id = c.getAttribute("data-card");
      if (!own.has(id)) { own.set(id, { text: [], detailsOpen: 0, hasDetails: 0 }); order.push(id); }
      own.get(id).text.push(t);
    }
    for (const [id, el] of shells) if (el && shown(el)) { own.set(id, { text: nodes(el).map((x) => x[1]), detailsOpen: 0, hasDetails: 1 }); order.unshift(id); }
    const cards = order.map((id) => {
      const el = document.querySelector(`[data-card="${id}"]`);
      return { id, text: own.get(id).text.join(" ").replace(/\s+/g, " ").trim(),
        detailsOpen: el ? el.querySelectorAll(':scope [data-testid^="card-details-"][data-open="1"]').length : 0,
        hasDetails: el ? el.querySelectorAll('[data-testid^="card-details-toggle-"]').length : own.get(id).hasDetails };
    });
    const grp = {};
    for (const [name, sel] of Object.entries(groups)) {
      const els = Array.from(document.querySelectorAll(sel)).filter(shown);
      if (!els.length) continue;
      grp[name] = els.map((e) => nodes(e).map((x) => x[1]).join(" ")).join(" ").replace(/\s+/g, " ").trim();
    }
    // Where the heat card starts, against the folded strip line above it (page coordinates).
    const box = (sel) => { const el = document.querySelector(sel); if (!el || !shown(el)) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY) }; };
    const nav = document.querySelector('[data-testid="mobile-bottom-nav"]');
    const geo = { fold: box('[data-testid="shell-fold"]'), heat: box('[data-testid="today-heat"]'), snipr: box('[data-testid="snipr-card"]'), header: box("header"), viewH: innerHeight, navTop: nav && shown(nav) ? Math.round(nav.getBoundingClientRect().top) : innerHeight };
    return { cards, outside: outside.join(" ").replace(/\s+/g, " ").trim(), groups: grp, mainText: nodes(main).map((x) => x[1]).join(" "), overflowX: document.documentElement.scrollWidth - innerWidth, geo };
  }, SIG_GROUPS);
  } catch (e) {
    await p.screenshot({ path: `${OUT}/26-signals-${vp.width}${tag}-error.png`, fullPage: true }).catch(() => {});
    await closeCtx(ctx);
    throw e;
  }
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.screenshot({ path: `${OUT}/26-signals-${vp.width}${tag}.png`, fullPage: true }).catch(() => {});
  let copy = null;
  const btn = p.locator('[data-testid="ai-context-copy-signals"]').first();
  if (await btn.count().catch(() => 0)) {
    await btn.click({ timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(800);
    copy = await p.evaluate(() => {
      const el = document.querySelector('[data-testid="ai-context-copy-signals"]');
      return { dom: el ? el.getAttribute("data-ai-copied") : null, path: el ? el.getAttribute("data-ai-path") : null, label: el ? el.textContent.trim() : null };
    }).catch((e) => ({ error: String((e && e.message) || e).split("\n")[0] }));
  }
  await closeCtx(ctx);
  const rows = m.cards.map((c) => ({ id: c.id, words: wordCount(c.text), tokens: tokenCount(c.text), detailsOpen: c.detailsOpen, hasDetails: c.hasDetails, text: c.text.slice(0, 400) }));
  const groups = Object.fromEntries(Object.entries(m.groups).map(([k, t]) => [k, { words: wordCount(t), text: t.slice(0, 300) }]));
  return { rows, outside: { words: wordCount(m.outside), text: m.outside.slice(0, 400) }, mainWords: wordCount(m.mainText), groups, overflowX: m.overflowX, copy, geo: m.geo };
}
// The title each card is copied under (AiContext.tsx): a card on screen must be in the copied text.
const SIG_TITLES = [[/^shell-fold$/, "## Market state strip"], [/^today-vix$/, "## VIX"], [/^today-charm$/, "## Time-decay hedging by hour"], [/^today-calendar$/, "## Today's calendar"], [/^today-/, "## Today ·"], [/^into-close-/, "## Into the close"], [/^scoreboard$/, "## Scoreboard"], [/^ticker-scan$/, "## Look up a ticker"], [/^signals-rotation$/, "## Rotation chip"], [/^edge-/, "## Alert: "], [/^shell-regime-headline$/, "## Market state strip"], [/^shell-trade-environment$/, "## Trade environment strip"]];
const sigRows = {};
if (PARTS.has("C2")) try {
  const runs = [[{ width: 390, height: 844 }, base, ""], [{ width: 1232, height: 800 }, base, ""], [{ width: 390, height: 844 }, base, "-worst", signalsWorst()], [{ width: 390, height: 844 }, base, "-worst-close", signalsWorst({ close: true })]];
  if (process.env.BASE_DEMO) runs.push([{ width: 390, height: 844 }, process.env.BASE_DEMO, "-base"], [{ width: 390, height: 844 }, process.env.BASE_DEMO, "-base-worst", signalsWorst()]);
  for (const [vp, server, tag, fixture] of runs) {
    let r;
    const gated = !tag || tag.startsWith("-worst");
    try { r = await signalsCards(vp, server, tag, fixture ?? null); }
    catch (e) { console.log(`${gated ? "FAIL" : "INFO"} signals card words at ${vp.width}px${tag}: ` + String((e && e.message) || e).split("\n")[0]); if (gated) failed = true; continue; }
    sigRows[`${vp.width}${tag}`] = { ...r, applied: fixture ? { ...SIG.applied } : null };
    const isBase = tag.startsWith("-base");
    const over = isBase ? [] : r.rows.filter((x) => x.words > CARD_WORD_BUDGET);
    const openD = r.rows.filter((x) => x.detailsOpen > 0);
    const gate = gated && vp.width === 390;
    // The cards that must be on the tab in every state (review of #351), so a page that drew only some cards fails.
    const ids = new Set(r.rows.map((x) => x.id));
    // The morning sheet is in the Today card's Details (owner, 2026-12-12). The strips above the tabs are folded into
    // one line at every width (ShellFold.tsx; X10).
    const core = ["today-hero", "today-card", "today-levels", "today-vix", "today-calendar", "scoreboard", "signals-rotation", "shell-fold"];
    const missingCore = isBase ? [] : [...core.filter((id) => !ids.has(id)), ...(ids.has("into-close-line") || ids.has("into-close-card") ? [] : ["into-close-line or into-close-card"])];
    // Owner review, December 20, 2026 (R-S4): the ticker box moved to the Chart tab (Part R1 checks it there); it is a
    // failure for it to be drawn on Signals again.
    if (!isBase && ids.has("ticker-scan")) missingCore.push("ticker-scan is on Signals (it belongs to the Chart tab)");
    if (missingCore.length) console.log(`  missing core cards at ${vp.width}px${tag}: ${missingCore.join(", ")}`);
    // The Today card whole: at most 60 words, 75 in a worst state (the per-part budget above still holds).
    const whole = r.groups["today card (whole)"]?.words ?? null;
    const wholeMax = tag.startsWith("-worst") ? TODAY_WHOLE_WORST_MAX : TODAY_WHOLE_MAX;
    const wholeOk = isBase || (whole != null && whole <= wholeMax);
    console.log(`${isBase ? "INFO" : wholeOk ? "PASS" : gate ? "FAIL" : "INFO"} signals Today card whole at ${vp.width}px${tag}: ${whole ?? "not drawn"} words (at most ${wholeMax})`);
    // At 390 x 844: the strips are one folded line and the heat card starts within 300 px under it.
    let heatOk = true;
    if (vp.width === 390 && !isBase) {
      const g = r.geo || {};
      const gap = g.fold && g.heat ? g.heat.top - g.fold.bottom : null;
      heatOk = !tag ? gap != null && gap >= 0 && gap <= HEAT_UNDER_FOLD_MAX : true;
      console.log(`${!tag ? (heatOk ? "PASS" : "FAIL") : "INFO"} signals heat card under the folded line at 390x844${tag}: folded line ${g.fold ? `${g.fold.top}-${g.fold.bottom} px` : "not drawn"}, heat card top ${g.heat ? `${g.heat.top} px` : "not drawn"} (${gap == null ? "n/a" : `${gap} px under the line`}, at most ${HEAT_UNDER_FOLD_MAX}), SNIPR card ${g.snipr ? `${g.snipr.top}-${g.snipr.bottom} px` : "not drawn"}, first screen ends at ${g.navTop ?? "?"} px`);
    }
    const ok = isBase || (missingCore.length === 0 && r.rows.length > 0 && over.length === 0 && openD.length === 0 && r.overflowX <= 0 && wholeOk && heatOk && (!tag.startsWith("-worst") || ["map", "record", "calendar", "regime", "snapshot"].every((k) => SIG.applied[k])));
    const label = isBase ? "INFO" : gate ? (ok ? "PASS" : "FAIL") : ok ? "PASS" : "INFO";
    const worstHead = tag.startsWith("-worst") ? `, least headroom ${Math.min(...r.rows.map((x) => CARD_WORD_BUDGET - x.words))} words (fixture applied ${JSON.stringify(SIG.applied)})` : "";
    console.log(`${label} signals card words at ${vp.width}px${tag}, word budget ${CARD_WORD_BUDGET} per card, every Details closed: ${r.rows.length} cards, ${r.mainWords} words on the tab (${r.outside.words} outside cards), over budget ${over.length}, Details open ${openD.length}, overflowX ${r.overflowX}${worstHead}`);
    if (!isBase) for (const x of r.rows) console.log(`  ${x.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(x.words).padStart(3)} words ${String(x.tokens).padStart(4)} tokens  headroom ${String(CARD_WORD_BUDGET - x.words).padStart(3)}  ${x.hasDetails ? "Details" : "no Details"}  [${x.id}] ${x.text.slice(0, 200)}`);
    console.log(`  outside cards: ${r.outside.words} words: ${r.outside.text.slice(0, 240)}`);
    for (const [k, g] of Object.entries(r.groups)) console.log(`  group ${String(g.words).padStart(4)} words  [${k}] ${g.text.slice(0, 140)}`);
    if (gate && !ok) failed = true;
    if (!tag && vp.width === 390) {
      const t = r.copy?.dom || "";
      const missing = r.rows.map((x) => x.id).filter((id) => { const hit = SIG_TITLES.find(([re]) => re.test(id)); return !hit || !t.includes(hit[1]); });
      const okC = t.length > 500 && missing.length === 0 && /Details \(closed on screen\):/.test(t) && /calls no AI/.test(t) && /Tab: Signals\./.test(t) && (r.copy?.path === "clipboard" || r.copy?.path === "copy-command");
      console.log(`${okC ? "PASS" : "FAIL"} signals Copy for AI at 390px: ${t.length} characters, ${(t.match(/^## /gm) || []).length} cards, missing ${JSON.stringify(missing)}, copied by ${r.copy?.path ?? "nothing"} (button reads "${r.copy?.label ?? ""}")${r.copy?.error ? `, error ${r.copy.error}` : ""}`);
      if (!okC) failed = true;
      writeFileSync(`${OUT}/26-signals-ai-context.txt`, t);
    }
  }
} catch (e) { failed = true; console.log("FAIL signals card words: " + String((e && e.message) || e).split("\n")[0]); }
if (PARTS.has("C2")) writeFileSync(`${OUT}/26-signals-words.json`, JSON.stringify(sigRows, null, 1));

// ── Part C3: Outlook, words per card with every Details closed ────────────
// The same rule as Parts C and C2, for the Outlook tab (owner, 2026-12-08; plan section 3.2). Each marked card
// ([data-card]) is measured on its OWN words: every text node is counted once, for the nearest [data-card] around it
// (the "Price and time" card holds its nearest-levels list, "outlook-nearest", measured on its own as Signals' Today
// card parts are), and text in no card is printed as "outside". Same word rule (shared/aiContext.ts wordCount), same
// data marks (data-word-budget="data": the picture). Gate: head at 390 px and two worst states at 390 px, each card
// at most CARD_WORD_BUDGET; the headroom left in each worst state is printed.
//   worst         the chain from the last session (17 hours old), only the next 21 days of expiries read (the longer
//                 read failed) with open interest held from a past session and a partial strike range; the board's
//                 quote stale, its levels partial and its option map stale, the market closed; no event listed with
//                 the calendar read in part; the collar request failed.
//   worst-failed  the chain audit and the event calendar requests both failed (no picture, no expiry, no event).
// At 390 px on head the expiry table's Details is opened and the table must sit inside its card and the screen,
// scrolling sideways in its own box with its last column ("implied move") reachable (CI run 48075772808 drew it cut
// off at the right edge). Before and after: every card group is also measured by its test id, on head and on the
// base build. Copy for AI must hold every card on screen.
const OUTLOOK_ST = { applied: {} };
function outlookWorst(variant) {
  return async (ctx) => {
    const failed = variant === "failed";
    OUTLOOK_ST.applied = failed ? { audit: false, calendar: false } : { audit: false, board: false, calendar: false, collar: false };
    const fail = (key, path) => ctx.route((u) => u.pathname === path, (route) => { OUTLOOK_ST.applied[key] = true; return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal", message: "request failed (fixture)" }) }); });
    const json = async (route, edit) => {
      const r = await route.fetch();
      let body = null;
      try { body = await r.json(); } catch { body = null; }
      if (!r.ok() || !body) return route.fulfill({ response: r });
      edit(body);
      return route.fulfill({ status: r.status(), contentType: "application/json", body: JSON.stringify(body) });
    };
    if (failed) { await fail("audit", "/api/chain-audit"); await fail("calendar", "/api/vol-calendar"); return; }
    const prev = new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    await guardRoute(ctx, (u) => u.pathname === "/api/chain-audit", (route) => json(route, (d) => {
      if (!d.audit || !Array.isArray(d.audit.expiries)) return;
      const t = Date.now() - (17 * 60 + 4) * 60_000;
      d.chainLastSession = true; d.chainStale = false; d.chainAsOfMs = t; d.asOf = t;
      // Only the next 21 days read: the rows past that are dropped and each share is of the shorter chain.
      const kept = d.audit.expiries.filter((e) => e.dte <= 21);
      const total = kept.reduce((n, e) => n + (e.oi || 0), 0);
      for (const e of kept) e.oiShare = total > 0 ? e.oi / total : null;
      d.audit.expiries = kept; d.audit.dteRead = 21;
      d.audit.oiState = { source: "held", sessionDate: prev, contractsWithOi: 1200, note: `No new open interest until the next session posts it; 1,200 contracts use the open interest Schwab carried on ${prev} (last session), held until new figures post.` };
      d.audit.chainCoverage = { belowPct: 0.4, abovePct: 0.4, complete: false };
      OUTLOOK_ST.applied.audit = kept.length > 0;
    }));
    await guardRoute(ctx, (u) => u.pathname === "/api/desk/board", (route) => json(route, (d) => {
      const t = (d.tickers || []).find((x) => x.symbol === "$SPX");
      if (!t) return;
      t.quoteState = "stale"; t.quoteReason = "the quote is older than two minutes in session, or was re-served after a failed refresh";
      t.levelsState = "partial"; t.levelsReason = "the quote is not current, so its high and low may be behind";
      d.sessionOpen = false; d.forSession = d.forSession || day;
      if (d.cases) { d.cases.optionsState = "stale"; d.cases.optionsReason = "the option map is from the last session (fixture)"; }
      OUTLOOK_ST.applied.board = true;
    }));
    await guardRoute(ctx, (u) => u.pathname === "/api/vol-calendar", (route) => json(route, (d) => {
      d.events = [];
      d.warnings = ["FOMC schedule ends 2027-01-27: meetings after that date inside the next 90 days are not listed. (fixture)"];
      OUTLOOK_ST.applied.calendar = true;
    }));
    await fail("collar", "/api/jpm-collar");
  };
}
const OUTLOOK_GROUPS = {
  "header": '[data-testid="outlook-header"]',
  "price and time": '[data-testid="outlook-chart-card"]',
  "every mapped level": '[data-testid="outlook-levels"]',
  "option expiries": '[data-testid="outlook-expiries"]',
  "windows": '[data-testid="outlook-windows"], [data-testid="outlook"] > div.grid.gap-3, [data-testid="outlook"] > p',
  "whole tab": '[data-testid="outlook"]',
};
async function outlookCards(vp, server, tag, fixture = null, checkTable = false) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: server }).catch(() => {});
  if (fixture) await fixture(ctx);
  const p = await ctx.newPage();
  await p.goto(`${server}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "outlook").catch(() => {});
  await p.locator('[data-testid="outlook-spot"][data-ready="1"]').first().waitFor({ timeout: 30000 }).catch(() => {});
  await p.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(2500);
  let m;
  try {
    m = await p.evaluate((groups) => {
      const root = document.querySelector('[data-testid="outlook"]');
      if (!root) throw new Error(`no Outlook tab on the page; it reads: ${(document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 200)}`);
      const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
      const nodes = (r0) => {
        const out = [];
        const tw = document.createTreeWalker(r0, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) {
          const el = n.parentElement;
          if (!el || !n.textContent.trim()) continue;
          if (el.closest('[data-word-budget="data"], svg, canvas, script, style, [aria-hidden="true"]')) continue;
          if (!shown(el)) continue;
          out.push([el, n.textContent]);
        }
        return out;
      };
      const own = new Map(), order = [];
      const outside = [];
      for (const [el, t] of nodes(root)) {
        const c = el.closest("[data-card]");
        if (!c || !root.contains(c)) { outside.push(t); continue; }
        const id = c.getAttribute("data-card");
        if (!own.has(id)) { own.set(id, []); order.push(id); }
        own.get(id).push(t);
      }
      const cards = order.map((id) => {
        const el = document.querySelector(`[data-card="${id}"]`);
        return { id, text: own.get(id).join(" ").replace(/\s+/g, " ").trim(),
          detailsOpen: el ? el.querySelectorAll('[data-testid^="card-details-"][data-open="1"]').length : 0,
          hasDetails: el ? el.querySelectorAll('[data-testid^="card-details-toggle-"]').length : 0 };
      });
      const grp = {};
      for (const [name, sel] of Object.entries(groups)) {
        const els = Array.from(document.querySelectorAll(sel)).filter(shown);
        if (!els.length) continue;
        grp[name] = els.map((e) => nodes(e).map((x) => x[1]).join(" ")).join(" ").replace(/\s+/g, " ").trim();
      }
      return { cards, outside: outside.join(" ").replace(/\s+/g, " ").trim(), groups: grp, rootText: nodes(root).map((x) => x[1]).join(" "), overflowX: document.documentElement.scrollWidth - innerWidth };
    }, OUTLOOK_GROUPS);
  } catch (e) {
    await p.screenshot({ path: `${OUT}/27-outlook-${vp.width}${tag}-error.png`, fullPage: true }).catch(() => {});
    await ctx.close();
    throw e;
  }
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.screenshot({ path: `${OUT}/27-outlook-${vp.width}${tag}.png`, fullPage: true }).catch(() => {});
  let copy = null;
  const btn = p.locator('[data-testid="ai-context-copy-outlook"]').first();
  if (await btn.count().catch(() => 0)) {
    await btn.click({ timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(800);
    copy = await p.evaluate(async () => {
      const el = document.querySelector('[data-testid="ai-context-copy-outlook"]');
      let clip = null;
      try { clip = window.isSecureContext && navigator.clipboard ? await navigator.clipboard.readText() : null; } catch { clip = null; }
      return { dom: el ? el.getAttribute("data-ai-copied") : null, path: el ? el.getAttribute("data-ai-path") : null, label: el ? el.textContent.trim() : null, clip };
    }).catch((e) => ({ error: String((e && e.message) || e).split("\n")[0] }));
  }
  // The expiry table at a phone's width, with its Details opened (head) or as drawn (the base build has no Details).
  let table = null;
  if (checkTable) {
    const tog = p.locator('[data-testid="card-details-toggle-outlook-expiries"]').first();
    if (await tog.count().catch(() => 0)) { await tog.click({ timeout: 5000 }).catch(() => {}); await p.waitForTimeout(800); }
    table = await p.evaluate(() => {
      const card = document.querySelector('[data-testid="outlook-expiries"]');
      const sc = card && card.querySelector('[data-testid="outlook-expiries-scroll"], .overflow-x-auto');
      const lv = document.querySelector('[data-testid="outlook-levels"]');
      if (!card || !sc) return { found: false };
      const th = Array.from(sc.querySelectorAll("th")).pop();
      const r = sc.getBoundingClientRect(), c = card.getBoundingClientRect();
      sc.scrollLeft = sc.scrollWidth;
      const t = th ? th.getBoundingClientRect() : null;
      const out = { found: true, vw: innerWidth, cardRight: Math.round(c.right), levelsRight: lv ? Math.round(lv.getBoundingClientRect().right) : null, boxRight: Math.round(r.right), scrollWidth: sc.scrollWidth, clientWidth: sc.clientWidth,
        lastHead: th ? th.textContent.trim() : null, lastHeadReachable: !!t && t.right <= r.right + 1 && t.left >= r.left - 1, overflowX: document.documentElement.scrollWidth - innerWidth };
      sc.scrollLeft = 0;
      return out;
    }).catch((e) => ({ found: false, error: String((e && e.message) || e).split("\n")[0] }));
    const card = p.locator('[data-testid="outlook-expiries"]').first();
    if (await card.count().catch(() => 0)) {
      await shoot(p, card, `${OUT}/27-outlook-${vp.width}${tag}-expiries-open.png`).catch(() => {});
      await card.evaluate((el) => { const sc = el.querySelector('[data-testid="outlook-expiries-scroll"], .overflow-x-auto'); if (sc) sc.scrollLeft = sc.scrollWidth; }).catch(() => {});
      await shoot(p, card, `${OUT}/27-outlook-${vp.width}${tag}-expiries-scrolled.png`).catch(() => {});
    }
    // Then every Outlook Details opened (Part B's expander pass opens every other toggle: it marks one button and
    // clicks the next), so the moved text itself is checked at this width: no card past the screen's edge and no
    // starved text (shared/phoneLayout.ts isStarvedText), with a full-page picture.
    for (let k = 0; k < 8; k++) {
      const closedT = p.locator('[data-testid^="card-details-toggle-outlook-"][aria-expanded="false"]').first();
      if (!(await closedT.count().catch(() => 0))) break;
      await closedT.click({ timeout: 5000 }).catch(() => {});
      await p.waitForTimeout(300);
    }
    await p.waitForTimeout(800);
    const open = await p.evaluate(() => {
      const root = document.querySelector('[data-testid="outlook"]');
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
      const cards = Array.from(root.querySelectorAll("[data-card]")).map((el) => ({ id: el.getAttribute("data-card"), right: Math.round(el.getBoundingClientRect().right) }));
      const texts = [];
      for (const el of Array.from(root.querySelectorAll("*"))) {
        if (el.ownerSVGElement || el.tagName === "svg") continue;
        const t = Array.from(el.childNodes).filter((x) => x.nodeType === 3 && x.textContent.trim()).map((x) => x.textContent).join(" ").replace(/\s+/g, " ").trim();
        if (!t || !vis(el)) continue;
        const rr = document.createRange(); rr.selectNodeContents(el);
        const lines = new Set(Array.from(rr.getClientRects()).filter((x) => x.width > 0 && x.height > 0).map((x) => Math.round(x.top))).size;
        texts.push({ width: el.getBoundingClientRect().width, text: t.slice(0, 80), lines, clipped: el.scrollWidth > el.clientWidth + 1 });
      }
      return { vw: innerWidth, open: root.querySelectorAll('[data-testid^="card-details-body-outlook-"]').length, toggles: root.querySelectorAll('[data-testid^="card-details-toggle-outlook-"]').length, cards, texts, overflowX: document.documentElement.scrollWidth - innerWidth };
    }).catch((e) => ({ error: String((e && e.message) || e).split("\n")[0] }));
    if (!open.error) {
      open.past = open.cards.filter((c) => c.right > open.vw);
      // Same rule as Part B (review of #352): a short chip on one line at its own width is not starved ("read 1:02 AM ET"
      // at 79 px); wrapped or cut short is.
      open.starved = open.texts.filter((x) => isStarvedText(x.width, x.text) && (x.lines > 1 || x.clipped)).map((x) => `${Math.round(x.width)}px "${x.text}"`);
      delete open.texts;
    }
    table.allOpen = open;
    await p.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
    await p.screenshot({ path: `${OUT}/27-outlook-${vp.width}${tag}-all-open.png`, fullPage: true }).catch(() => {});
  }
  await ctx.close();
  const rows = m.cards.map((c) => ({ id: c.id, words: wordCount(c.text), tokens: tokenCount(c.text), detailsOpen: c.detailsOpen, hasDetails: c.hasDetails, text: c.text.slice(0, 400) }));
  const groups = Object.fromEntries(Object.entries(m.groups).map(([k, t]) => [k, { words: wordCount(t), text: t.slice(0, 300) }]));
  return { rows, outside: { words: wordCount(m.outside), text: m.outside.slice(0, 400) }, tabWords: wordCount(m.rootText), groups, overflowX: m.overflowX, copy, table };
}
// The title each card is copied under (Outlook.tsx): a card on screen must be in the copied text.
const OUTLOOK_TITLES = { "outlook-header": "## Outlook header", "outlook-chart": "## Price and time", "outlook-nearest": "## Price and time", "outlook-stretch": "## Stretch check", "outlook-levels": "## Every mapped level, highest first", "outlook-expiries": "## Option expiries ahead", "outlook-windows": "## Windows ahead" };
// House rules for what the cards show and what is copied (owner): no buy, sell, take or will.
const OUTLOOK_BANNED = /\b(buy|sell|take|will)\b/i;
const outlookRows = {};
if (PARTS.has("C3")) try {
  const runs = [[{ width: 390, height: 844 }, base, "", null, true], [{ width: 1232, height: 800 }, base, ""],
    [{ width: 390, height: 844 }, base, "-worst", outlookWorst("stale")], [{ width: 390, height: 844 }, base, "-worst-failed", outlookWorst("failed")]];
  if (process.env.BASE_DEMO) runs.push([{ width: 390, height: 844 }, process.env.BASE_DEMO, "-base", null, true], [{ width: 390, height: 844 }, process.env.BASE_DEMO, "-base-worst", outlookWorst("stale")]);
  for (const [vp, server, tag, fixture, checkTable] of runs) {
    let r;
    const isBase = tag.startsWith("-base");
    const gated = !isBase;
    try { r = await outlookCards(vp, server, tag, fixture ?? null, !!checkTable); }
    catch (e) { console.log(`${gated ? "FAIL" : "INFO"} outlook card words at ${vp.width}px${tag}: ` + String((e && e.message) || e).split("\n")[0]); if (gated) failed = true; continue; }
    const applied = fixture ? { ...OUTLOOK_ST.applied } : null;
    outlookRows[`${vp.width}${tag}`] = { ...r, applied };
    const over = isBase ? [] : r.rows.filter((x) => x.words > CARD_WORD_BUDGET);
    const openD = r.rows.filter((x) => x.detailsOpen > 0);
    const gate = gated && vp.width === 390;
    const ids = new Set(r.rows.map((x) => x.id));
    // The cards that must be on the tab in each state, so a page that drew only some cards fails.
    const core = tag === "-worst-failed" ? ["outlook-header", "outlook-chart", "outlook-stretch", "outlook-levels", "outlook-expiries", "outlook-windows"]
      : ["outlook-header", "outlook-chart", "outlook-nearest", "outlook-stretch", "outlook-levels", "outlook-expiries", "outlook-windows"];
    const missingCore = isBase ? [] : core.filter((id) => !ids.has(id));
    // Each worst state must show its states as chips, kept apart (not read, none listed, last session, partial).
    const text = (id) => (r.rows.find((x) => x.id === id) || { text: "" }).text;
    const want = isBase ? [] : tag === "-worst" ? [["outlook-header", /last session/i], ["outlook-header", /quote stale/], ["outlook-expiries", /next 21 days only/], ["outlook-expiries", /open interest held from/], ["outlook-windows", /no events listed · calendar in part/], ["outlook-chart", /calendar in part/], ["outlook-levels", /levels partial/], ["outlook-levels", /collar not read/]]
      : tag === "-worst-failed" ? [["outlook-header", /unavailable/i], ["outlook-chart", /could not be read/], ["outlook-expiries", /This is not a list of no expiries/], ["outlook-windows", /events not read/]]
      : [["outlook-chart", /Next: /]];
    const missingState = want.filter(([id, re]) => !re.test(text(id))).map(([id, re]) => `${id} ${re}`);
    const banned = isBase ? [] : r.rows.filter((x) => OUTLOOK_BANNED.test(x.text)).map((x) => x.id);
    const fixtureOk = !fixture || Object.values(OUTLOOK_ST.applied).every(Boolean);
    const ok = isBase || (missingCore.length === 0 && missingState.length === 0 && banned.length === 0 && r.rows.length > 0 && over.length === 0 && openD.length === 0 && r.overflowX <= 0 && fixtureOk);
    const label = isBase ? "INFO" : gate ? (ok ? "PASS" : "FAIL") : ok ? "PASS" : "INFO";
    const worstHead = tag.startsWith("-worst") ? `, least headroom ${Math.min(...r.rows.map((x) => CARD_WORD_BUDGET - x.words))} words (fixture applied ${JSON.stringify(OUTLOOK_ST.applied)})` : "";
    console.log(`${label} outlook card words at ${vp.width}px${tag}, word budget ${CARD_WORD_BUDGET} per card, every Details closed: ${r.rows.length} cards, ${r.tabWords} words on the tab (${r.outside.words} outside cards), over budget ${over.length}, Details open ${openD.length}, overflowX ${r.overflowX}${worstHead}`);
    if (missingCore.length) console.log(`  missing core cards at ${vp.width}px${tag}: ${missingCore.join(", ")}`);
    if (missingState.length) console.log(`  missing state chips at ${vp.width}px${tag}: ${missingState.join("; ")}`);
    // The house rule on the copied text too, in every state (review of #353): the preamble says the desk gives no buy
    // or sell instruction, so the cards' own text is checked.
    if (tag.startsWith("-worst")) {
      const at = r.copy?.dom || "";
      const bannedW = at.slice(at.indexOf("Tab: Outlook.")).match(new RegExp(OUTLOOK_BANNED.source, "gi")) || [];
      const okW = at.length > 200 && /Tab: Outlook\./.test(at) && bannedW.length === 0;
      console.log(`${okW ? "PASS" : "FAIL"} outlook Copy for AI at ${vp.width}px${tag}: ${at.length} characters, ${(at.match(/^## /gm) || []).length} cards, buy/sell/take/will ${JSON.stringify(bannedW)}`);
      if (!okW) failed = true;
      writeFileSync(`${OUT}/27-outlook-ai-context${tag}.txt`, at);
    }
    if (banned.length) console.log(`  buy, sell, take or will on screen in: ${banned.join(", ")}`);
    if (!isBase) for (const x of r.rows) console.log(`  ${x.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(x.words).padStart(3)} words ${String(x.tokens).padStart(4)} tokens  headroom ${String(CARD_WORD_BUDGET - x.words).padStart(3)}  ${x.hasDetails ? "Details" : "no Details"}  [${x.id}] ${x.text.slice(0, 220)}`);
    console.log(`  outside cards: ${r.outside.words} words: ${r.outside.text.slice(0, 240)}`);
    for (const [k, g] of Object.entries(r.groups)) console.log(`  group ${String(g.words).padStart(4)} words  [${k}] ${g.text.slice(0, 140)}`);
    if (gate && !ok) failed = true;
    if (r.table) {
      const t = r.table;
      const ao = t.allOpen || { error: "not run" };
      const okOpen = isBase || (!ao.error && ao.open === ao.toggles && ao.toggles >= 5 && ao.past.length === 0 && ao.starved.length === 0 && ao.overflowX <= 0);
      const okT = t.found && t.cardRight <= t.vw && (t.levelsRight == null || t.levelsRight <= t.vw) && t.boxRight <= t.cardRight && t.lastHeadReachable && t.overflowX <= 0 && okOpen;
      console.log(`${isBase ? "INFO" : okT ? "PASS" : "FAIL"} outlook expiry table at ${vp.width}px${tag}${isBase ? " (base, origin/main)" : ""}: inside the card and the screen, last column reachable: ${JSON.stringify(t)}`);
      if (!isBase && !okT) failed = true;
    }
    if (!tag && vp.width === 390) {
      const t = r.copy?.dom || "";
      const missing = [...new Set(r.rows.map((x) => x.id))].filter((id) => !OUTLOOK_TITLES[id] || !t.includes(OUTLOOK_TITLES[id]));
      // The preamble says the desk gives no buy or sell instruction: the rule is checked on the cards' own text.
      const cardsText = t.slice(t.indexOf("Tab: Outlook."));
      const bannedAi = (cardsText.match(new RegExp(OUTLOOK_BANNED.source, "gi")) || []);
      const c = r.copy || {};
      const clipOk = c.clip == null || c.clip === t;
      const okC = t.length > 500 && missing.length === 0 && bannedAi.length === 0 && /Details \(closed on screen\):/.test(t) && /calls no AI/.test(t) && /Tab: Outlook\./.test(t) && (c.path === "clipboard" || c.path === "copy-command") && clipOk;
      console.log(`${okC ? "PASS" : "FAIL"} outlook Copy for AI at 390px: ${t.length} characters, ${(t.match(/^## /gm) || []).length} cards, missing ${JSON.stringify(missing)}, buy/sell/take/will ${JSON.stringify(bannedAi)}, copied by ${c.path ?? "nothing"} (button reads "${c.label ?? ""}"), clipboard ${c.clip == null ? "not readable here" : c.clip === t ? "holds the same text" : "differs"}${c.error ? `, error ${c.error}` : ""}`);
      if (!okC) failed = true;
      writeFileSync(`${OUT}/27-outlook-ai-context.txt`, t);
    }
  }
} catch (e) { failed = true; console.log("FAIL outlook card words: " + String((e && e.message) || e).split("\n")[0]); }
if (PARTS.has("C3")) writeFileSync(`${OUT}/27-outlook-words.json`, JSON.stringify(outlookRows, null, 1));
// ── Part C4: Chart, the insider filings card (SEC Form 4), words with Details closed ──
// The Chart tab had no word-budget part; this one measures its insider filings card (owner, 2026-12-12) under the
// same rule as Parts C and C2: the card ([data-card="chart-insiders"]) at 390 px with its Details closed holds at
// most CARD_WORD_BUDGET words (shared/aiContext.ts wordCount; data marks excluded). Runs, each gated at 390 px:
//   default       the tab as it opens (SPY: an ETF, "not a US filer")
//   nvda          a stock (NVDA) on the sample filings: the full read, then "Show 24 months" must say 24 months
//   worst-partial the reply edited to the longest read: 3 of 148 filings not parsed, read yesterday (date on the
//                 chip), 13 purchases ($1.2B, n=12) and 114 sales, 2 sales on filings without the 10b5-1 box, an amendment
//   worst-failed  /api/insiders answers 500: "not read" with its reason, never "none"
//   not-connected the reply as a server without SEC_USER_AGENT: "SEC contact not set; insider filings not read"
// Then, on NVDA at 390 px: the 1-year chart carries the insider markers (data-insider-markers > 0, screenshot); the
// Details opened, the rows table sits inside its card and the screen and scrolls sideways in its own box with its last
// column reachable; every control in the card is at least 44 px tall; Copy for AI holds the card with its rows and no
// "buy", "sell", "take" or "will" outside the shared preamble. At 1232 px the newest marker is hovered and its tooltip
// must name who, the code, shares, price and the filing date. Screenshots: SCAN_OUT/29-chart-insiders-*.
const INS = { applied: null };
function insiderFixture(kind) {
  return async (ctx) => {
    INS.applied = false;
    await guardRoute(ctx, (u) => u.pathname === "/api/insiders", async (route) => {
      if (kind === "failed") { INS.applied = true; return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "insider filings read failed (fixture)" }) }); }
      const r = await route.fetch();
      let d = null;
      try { d = await r.json(); } catch { d = null; }
      if (!r.ok() || !d) return route.fulfill({ response: r });
      const empty = { trades: [], derivatives: [], footnotes: [], amendments: [], failed: [], filingsRead: 0, filingsInWindow: 0, lastFiled: null, readAtMs: null, issuer: null, byCode: {}, plan: { sales: 0, checked: 0, unchecked: 0, notStated: 0 } };
      if (kind === "not-connected") d = { ...d, ...empty, state: "not_connected", reason: "SEC_USER_AGENT is not set on the server", sample: false };
      if (kind === "partial" && d.state === "ok") {
        d.state = "partial";
        d.failed = [1, 2, 3].map((i) => ({ accession: `0009999999-26-00090${i}`, reason: "not parsed: unclosed <nonDerivativeTable> (fixture)" }));
        d.filingsInWindow = 148; d.filingsRead = 145;
        d.reason = "3 of 148 filings could not be read or parsed";
        d.readAtMs = Date.now() - 26 * 3600_000;
        d.totals = { P: { count: 13, shares: 1840000, value: 1.23e9, n: 12, unpriced: 1 }, S: { count: 114, shares: 2410000, value: 4.86e8, n: 114, unpriced: 0 } };
        d.tradeTotals = d.totals;
        d.plan = { sales: 114, checked: 97, unchecked: 15, notStated: 2 };
        // The longest notable line and "left out" chip, and the longest AI text the server's check lets through
        // (at most 55 words that hold a letter), shown under the AI chip: the summary block's worst case.
        if (d.notable) {
          d.notable = { ...d.notable, counts: { purchases: 12, officerPurchases: 3, directorPurchases: 9, sales: 9 }, saleTrades: { total: 114, planned: 97, exercise: 8, discretionary: 9 } };
        }
        if (d.summary) d.summary = { ...d.summary, ai: { state: "ok", text: INS_AI_WORST, reason: null, provider: "anthropic", model: "fixture", atMs: Date.now() } };
        INS.applied = true;
      } else if (kind === "not-connected") INS.applied = true;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(d) });
    });
  };
}
const INS_BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|take|takes|taking|will)\b/i;
// A faithful AI summary of the worst fixture's figures, under the 55 letter-words server/insiderSummaryAi.ts lets through.
const INS_AI_WORST = "Insiders look mixed over a partial read: 12 notable purchases, 3 of them by officers, sit beside 9 notable discretionary sales. Of 114 sales, 97 were planned under Rule 10b5-1 and 8 were paired with a same-day exercise, so most of the sales were not discretionary.";
const INS_SUMMARY_BUDGET = 70;
const INS_FACE_TARGET = 35;
async function insiderCard(vp, tag, { symbol = null, fixture = null, extra = false } = {}) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base }).catch(() => {});
  if (fixture) await fixture(ctx);
  const p = await ctx.newPage();
  const out = { tag, width: vp.width };
  try {
    await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await gotoTab(p, "chart");
    if (symbol) await p.locator(`[data-testid="watchlist-${symbol}"]`).first().click({ timeout: 20000 });
    const card = p.locator('[data-card="chart-insiders"]').first();
    await card.waitFor({ timeout: 60000 });
    // Wait for a settled state (not loading, not reading).
    for (let i = 0; i < 40; i++) { const st = await card.getAttribute("data-state").catch(() => null); if (st && st !== "loading" && st !== "reading") break; await p.waitForTimeout(500); }
    await p.waitForTimeout(800);
    const m = await card.evaluate((el) => {
      const shown = (x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof x.checkVisibility !== "function" || x.checkVisibility({ visibilityProperty: true })); };
      const parts = [];
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      // Each marked card on its own words: the summary block ([data-card="chart-insiders-summary"]) has its own budget.
      const sum = el.querySelector('[data-card="chart-insiders-summary"]');
      const sparts = [];
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const e = n.parentElement;
        if (!e || !n.textContent.trim() || e.closest('[data-word-budget="data"], svg, canvas, script, style, [aria-hidden="true"]') || !shown(e)) continue;
        if (e.closest("[data-card]") !== el) { if (sum && sum.contains(e)) sparts.push(n.textContent); continue; }
        parts.push(n.textContent);
      }
      const summary = sum ? { text: sparts.join(" ").replace(/\s+/g, " ").trim(), chip: (sum.querySelector('[data-testid="insider-summary-chip"]')?.textContent || "").trim(), ai: sum.getAttribute("data-ai"), aiState: sum.getAttribute("data-ai-state"), open: sum.getAttribute("data-open"), toggle: Math.round(sum.querySelector('[data-testid="insider-summary-toggle"]')?.getBoundingClientRect().height || 0), right: Math.round(sum.getBoundingClientRect().right) } : null;
      const notable = (el.querySelector('[data-testid="insider-notable-line"]')?.textContent || "").trim();
      // 44 px on a phone (the owner's rule); from 1024 px the house floor for every control is 24 px (index.css).
      const floor = innerWidth < 1024 ? 44 : 24;
      const small = Array.from(el.querySelectorAll("button, a")).filter(shown).map((x) => ({ t: (x.textContent || "").trim().slice(0, 30), h: Math.round(x.getBoundingClientRect().height) })).filter((x) => x.h < floor);
      const r = el.getBoundingClientRect();
      return { text: parts.join(" ").replace(/\s+/g, " ").trim(), summary, notable, state: el.getAttribute("data-state"), detailsOpen: el.querySelectorAll('[data-testid^="card-details-"][data-open="1"]').length, small, right: r.right, vw: innerWidth, overflowX: document.documentElement.scrollWidth - innerWidth };
    });
    Object.assign(out, m, { words: wordCount(m.text), tokens: tokenCount(m.text), applied: fixture ? INS.applied : null });
    if (m.summary) out.summary = { ...m.summary, words: wordCount(m.summary.text) };
    await card.scrollIntoViewIfNeeded().catch(() => {});
    await card.screenshot({ path: `${OUT}/29-chart-insiders-${vp.width}${tag}.png` }).catch(() => {});
    if (extra) {
      // The chart on one year first (so the Details below are read and shot after the labels are laid out): insider
      // markers drawn, none overlapping; at 1232 px the newest is hovered for its tooltip.
      await p.locator('[data-testid="tf-1Y"]').click({ timeout: 10000 });
      const lw = p.locator('[data-chart-engine="lightweight"]').first();
      await lw.waitFor({ timeout: 30000 });
      await p.waitForFunction(() => Number(document.querySelector('[data-chart-engine="lightweight"]')?.getAttribute("data-insider-markers") || 0) > 0, null, { timeout: 30000 }).catch(() => {});
      await p.waitForTimeout(1200);
      out.markers = Number(await lw.getAttribute("data-insider-markers").catch(() => 0)) || 0;
      await p.waitForFunction(() => Number(document.querySelector('[data-chart-engine="lightweight"]')?.getAttribute("data-insider-labels") || 0) > 0, null, { timeout: 15000 }).catch(() => {});
      out.labels = await lw.evaluate((el) => {
        let boxes = [], marks = [];
        try { boxes = JSON.parse(el.getAttribute("data-insider-label-boxes") || "[]"); } catch { boxes = []; }
        try { marks = JSON.parse(el.getAttribute("data-insider-marker-boxes") || "[]"); } catch { marks = []; }
        return { marks, placed: Number(el.getAttribute("data-insider-labels") || 0), dropped: Number(el.getAttribute("data-insider-labels-dropped") || 0), pane: Number(el.getAttribute("data-insider-pane-width") || 0), paneH: Number(el.getAttribute("data-insider-pane-height") || 0), mode: el.getAttribute("data-insider-label-mode"), boxes };
      }).catch(() => null);
      out.legend = await p.locator('[data-testid="insider-marker-legend"]').innerText().catch(() => "");
      await lw.scrollIntoViewIfNeeded().catch(() => {});
      if (vp.width >= 1024) {
        await p.waitForFunction(() => (document.querySelector('[data-chart-engine="lightweight"] .bc-chart')?.getAttribute("data-insider-last-x") || "") !== "", null, { timeout: 15000 }).catch(() => {});
        const pos = await lw.evaluate((el) => { const c = el.querySelector(".bc-chart"); const r = c.getBoundingClientRect(); return { x: r.left + Number(c.getAttribute("data-insider-last-x") || -1), y: r.top + r.height * 0.4, ok: c.getAttribute("data-insider-last-x") !== "" }; });
        if (pos.ok) { await p.mouse.move(pos.x - 30, pos.y); await p.waitForTimeout(200); await p.mouse.move(pos.x, pos.y, { steps: 4 }); await p.waitForTimeout(800); }
        out.hoverAt = pos;
        out.tooltip = await p.locator('[data-testid="insider-marker-tooltip"]').innerText().catch(() => "");
      }
      await lw.screenshot({ path: `${OUT}/29-chart-insiders-${vp.width}${tag}-markers.png` }).catch(() => {});
    }
    if (extra && vp.width === 390) {
      // Copy for AI, before anything is opened.
      const btn = p.locator('[data-testid="ai-context-copy-chart"]').first();
      await btn.click({ timeout: 5000 }).catch(() => {});
      await p.waitForTimeout(800);
      out.copy = await p.evaluate(() => { const el = document.querySelector('[data-testid="ai-context-copy-chart"]'); return { text: el?.getAttribute("data-ai-copied") || "", path: el?.getAttribute("data-ai-path"), label: (el?.textContent || "").trim() }; }).catch(() => ({ text: "", path: null, label: "" }));
      // The rows table with Details open.
      await p.locator('[data-testid="card-details-toggle-chart-insiders"]').click({ timeout: 5000 });
      await p.locator('[data-testid="insider-table-box"]').waitFor({ timeout: 10000 });
      out.table = await card.evaluate((el) => {
        const box = el.querySelector('[data-testid="insider-table-box"]');
        const b = box.getBoundingClientRect(), c = el.getBoundingClientRect();
        const before = { scrollWidth: box.scrollWidth, clientWidth: box.clientWidth };
        box.scrollLeft = box.scrollWidth;
        const ths = box.querySelectorAll("th");
        const last = ths[ths.length - 1].getBoundingClientRect();
        const toggle = el.querySelector('[data-testid="card-details-toggle-chart-insiders"]').getBoundingClientRect().height;
        const links = Array.from(el.querySelectorAll('[data-testid="insider-row-link"]')).map((a) => Math.round(a.getBoundingClientRect().height));
        const rows = el.querySelectorAll('[data-testid="insider-row"]').length;
        const nb = el.querySelector('[data-testid="insider-notable-box"]');
        const nr = nb ? nb.getBoundingClientRect() : null;
        const notableT = nb ? { rows: el.querySelectorAll('[data-testid="insider-notable-row"]').length, left: Math.round(nr.left), right: Math.round(nr.right), heads: Array.from(nb.querySelectorAll("th")).map((x) => x.textContent), filed: (nb.querySelector('[data-testid="insider-notable-row"] td:nth-child(4)')?.textContent || "") } : null;
        return { notableT, boxLeft: Math.round(b.left), boxRight: Math.round(b.right), cardRight: Math.round(c.right), vw: innerWidth, ...before, lastLeft: Math.round(last.left), lastRight: Math.round(last.right), lastText: ths[ths.length - 1].textContent, toggle: Math.round(toggle), links, rows, overflowX: document.documentElement.scrollWidth - innerWidth };
      });
      // Labels the chart had no room for are listed in Details.
      out.droppedLine = await card.evaluate((el) => Array.from(el.querySelectorAll('[data-testid="insider-detail-lines"] li')).map((li) => li.textContent || "").find((t) => /not labelled on the chart for lack of room/.test(t)) || "").catch(() => "");
      await p.evaluate(() => { const box = document.querySelector('[data-testid="insider-table-box"]'); if (box) box.scrollLeft = 0; });
      await card.screenshot({ path: `${OUT}/29-chart-insiders-${vp.width}${tag}-details.png` }).catch(() => {});
      await p.locator('[data-testid="card-details-toggle-chart-insiders"]').click({ timeout: 5000 }).catch(() => {});
      // 24 months.
      await p.locator('[data-testid="insider-months-toggle"]').click({ timeout: 5000 });
      await p.waitForFunction(() => /^Last 24 months/.test(document.querySelector('[data-testid="insider-headline"]')?.textContent || ""), null, { timeout: 20000 }).catch(() => {});
      out.months24 = await p.locator('[data-testid="insider-headline"]').innerText().catch(() => "");
      await p.locator('[data-testid="insider-months-toggle"]').click({ timeout: 5000 }).catch(() => {});
    }
  } catch (e) {
    out.error = String((e && e.message) || e).split("\n")[0];
    await p.screenshot({ path: `${OUT}/29-chart-insiders-${vp.width}${tag}-error.png`, fullPage: true }).catch(() => {});
  }
  await ctx.close();
  return out;
}
const insRows = [];
if (PARTS.has("C4")) try {
  const runs = [
    [{ width: 390, height: 844 }, "", {}, (r) => r.state === "not_filer" && /not a US filer/.test(r.text)],
    [{ width: 390, height: 844 }, "-nvda", { symbol: "NVDA", extra: true }, (r) => (r.state === "ok" || r.state === "partial") && /Last 12 months: \d+ purchases? \(.*n=\d+\) · \d+ sales? \(.*n=\d+\)/.test(r.text)],
    [{ width: 390, height: 844 }, "-worst-partial", { symbol: "NVDA", fixture: insiderFixture("partial") }, (r) => r.state === "partial" && r.applied && /partial: 3 of 148 unparsed/.test(r.text)],
    [{ width: 390, height: 844 }, "-worst-failed", { symbol: "NVDA", fixture: insiderFixture("failed") }, (r) => r.state === "not_read" && r.applied && /not read/.test(r.text) && !/no Form 4/.test(r.text)],
    [{ width: 390, height: 844 }, "-not-connected", { symbol: "NVDA", fixture: insiderFixture("not-connected") }, (r) => r.state === "not_connected" && r.applied && r.text.includes("SEC contact not set; insider filings not read")],
    [{ width: 1232, height: 800 }, "-nvda", { symbol: "NVDA", extra: true }, (r) => r.state === "ok" || r.state === "partial"],
  ];
  for (const [vp, tag, opts, stateOk] of runs) {
    const r = await insiderCard(vp, tag, opts);
    insRows.push({ ...r, text: (r.text || "").slice(0, 400) });
    const gate = vp.width === 390;
    const ok = !r.error && r.words <= CARD_WORD_BUDGET && r.detailsOpen === 0 && (r.overflowX ?? 1) <= 0 && r.small?.length === 0 && stateOk(r);
    // The face's own target, under the shared 40 (review of #361): at most INS_FACE_TARGET words in the worst state.
    if (tag === "-worst-partial") {
      const okF = (r.words ?? 99) <= INS_FACE_TARGET;
      console.log(`${okF ? "PASS" : "FAIL"} chart insider face target at ${vp.width}px${tag}: ${r.words ?? "?"} words, target ${INS_FACE_TARGET}`);
      if (gate && !okF) failed = true;
    }
    console.log(`${ok ? "PASS" : gate ? "FAIL" : "INFO"} chart insider card words at ${vp.width}px${tag}, word budget ${CARD_WORD_BUDGET}, Details closed: ${r.words ?? "?"} words ${r.tokens ?? "?"} tokens, headroom ${CARD_WORD_BUDGET - (r.words ?? 0)}, state ${r.state ?? "?"}${opts.fixture ? `, fixture applied ${r.applied}` : ""}, under 44 px ${JSON.stringify(r.small ?? [])}, overflowX ${r.overflowX ?? "?"}${r.error ? `, error ${r.error}` : ""}`);
    console.log(`  [chart-insiders] ${(r.text || "").slice(0, 300)}`);
    if (gate && !ok) failed = true;
    if (r.summary || (opts.symbol && (r.state === "ok" || r.state === "partial"))) {
      const sm = r.summary;
      const wantAi = opts.fixture && r.applied && r.state === "partial";
      const okS = !!sm && sm.words <= INS_SUMMARY_BUDGET && sm.open === "1" && sm.toggle >= 44 && sm.right <= (r.vw ?? 9999) + 1 && /^Notable: (none|\d+)/.test(r.notable || "")
        && (wantAi ? sm.ai === "1" && sm.chip === "AI summary · from the filings · not advice" : sm.chip === "Fact summary" || sm.chip === "AI summary · from the filings · not advice")
        && !INS_BANNED.test((sm.text || "").replace(/^AI summary · from the filings · not advice/, ""));
      console.log(`${okS ? "PASS" : gate ? "FAIL" : "INFO"} chart insider summary block at ${vp.width}px${tag}, own budget ${INS_SUMMARY_BUDGET}: ${sm ? `${sm.words} words (headroom ${INS_SUMMARY_BUDGET - sm.words}), chip "${sm.chip}", AI state ${sm.aiState}, open ${sm.open}, toggle ${sm.toggle}px` : "missing"}; notable line "${r.notable || ""}"`);
      if (sm) console.log(`  [chart-insiders-summary] ${(sm.text || "").slice(0, 400)}`);
      if (gate && !okS) failed = true;
    }
    if (r.labels) {
      // No two markers overlap (stacked by collision, not by candle).
      const mk = r.labels.marks || [];
      const mPairs = [];
      for (let i = 0; i < mk.length; i++) for (let j = i + 1; j < mk.length; j++) {
        const a = mk[i], c = mk[j];
        if (Math.hypot(a.x - c.x, a.y - c.y) < a.r + c.r - 0.5) mPairs.push(`${a.code}@${Math.round(a.x)},${Math.round(a.y)} x ${c.code}@${Math.round(c.x)},${Math.round(c.y)}`);
      }
      const okMk = mk.length > 0 && mPairs.length === 0;
      console.log(`${okMk ? "PASS" : "FAIL"} chart insider markers do not overlap at ${vp.width}px: ${mk.length} markers in the plot, overlapping pairs ${JSON.stringify(mPairs.slice(0, 6))}`);
      if (!okMk) failed = true;
    }
    if (r.labels && r.droppedLine != null && vp.width === 390) {
      const n = r.labels.dropped;
      const listed = r.droppedLine ? r.droppedLine.replace(/^.*listed here instead: /, "").replace(/\.$/, "").split("; ").filter(Boolean).length : 0;
      const okD = listed === n;
      console.log(`${okD ? "PASS" : "FAIL"} chart insider dropped labels in Details at ${vp.width}px: ${n} dropped on the chart, ${listed} listed in Details${r.droppedLine ? `: "${r.droppedLine.slice(0, 200)}"` : ""}`);
      if (!okD) failed = true;
    }
    if (r.labels) {
      const L = r.labels, bx = L.boxes || [];
      const pairs = [];
      for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) {
        const a = bx[i], c = bx[j];
        if (a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h) pairs.push(`${a.key} x ${c.key}`);
      }
      const outside = bx.filter((b) => b.x < 0 || b.y < 0 || b.x + b.w > L.pane + 0.5 || (L.paneH && b.y + b.h > L.paneH + 0.5)).map((b) => b.key);
      const wantMode = vp.width < 640 ? "short" : "wide";
      const okL = L.placed > 0 && L.placed === bx.length && pairs.length === 0 && outside.length === 0 && L.mode === wantMode;
      console.log(`${okL ? "PASS" : "FAIL"} chart insider notable labels at ${vp.width}px: ${L.placed} drawn (${L.mode}), ${L.dropped} dropped to Details, overlaps ${JSON.stringify(pairs)}, outside the pane (${L.pane}px, price axis to its right) ${JSON.stringify(outside)}: ${bx.map((b) => b.text || b.key).join(" | ").slice(0, 300)}`);
      if (!okL) failed = true;
    }
    if (r.table) {
      const t = r.table;
      const okT = t.rows > 0 && t.boxRight <= t.cardRight + 1 && t.cardRight <= t.vw + 1 && t.boxLeft >= 0 && t.lastRight <= t.boxRight + 1 && t.lastLeft >= t.boxLeft - 1 && t.lastText === "Filing" && t.toggle >= 44 && t.links.every((h) => h >= 44) && t.overflowX <= 0;
      const nt = t.notableT;
      const okN = !!nt && nt.rows > 0 && nt.left >= 0 && nt.right <= t.cardRight + 1 && nt.heads.join("|") === "Name|Role|Traded|Filed (SEC acceptance)|Code|Shares|Value|Tags" && /^\d{1,2}:\d{2} (AM|PM) ET [A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(nt.filed);
      console.log(`${okN ? "PASS" : "FAIL"} chart insider notable trades table at ${vp.width}px: ${nt ? `${nt.rows} rows, box ${nt.left}-${nt.right} in card to ${t.cardRight}, columns ${nt.heads.join(", ")}, first filed "${nt.filed}"` : "missing"}`);
      if (!okN) failed = true;
      console.log(`${okT ? "PASS" : "FAIL"} chart insider table at ${vp.width}px: ${t.rows} rows, box ${t.boxLeft}-${t.boxRight} in card to ${t.cardRight} (screen ${t.vw}), scrolls ${t.scrollWidth}>${t.clientWidth}, last column "${t.lastText}" at ${t.lastLeft}-${t.lastRight} after scrolling, Details toggle ${t.toggle}px, link heights min ${Math.min(...t.links)}px, overflowX ${t.overflowX}`);
      if (!okT) failed = true;
    }
    if (r.months24 != null) {
      const ok24 = /^Last 24 months/.test(r.months24);
      console.log(`${ok24 ? "PASS" : "FAIL"} chart insider 24 months at ${vp.width}px: "${r.months24}"`);
      if (!ok24) failed = true;
    }
    if (r.copy) {
      const t = r.copy.text || "";
      const body = t.split("\n").filter((l) => !/calls no AI, places no orders/.test(l)).join("\n");
      const bad = body.split("\n").filter((l) => INS_BANNED.test(l));
      const okC = t.length > 400 && /Tab: Chart\./.test(t) && /## Insider filings \(SEC Form 4\) · NVDA/.test(t) && /Details \(closed on screen\):/.test(t) && /Row: (Sale \(S\)|Purchase \(P\))/.test(t) && /Notable: Purchase \(P\): .*filed \d{1,2}:\d{2} (AM|PM) ET/.test(t) && /(Fact summary|AI summary \(from the filings, checked against the facts, not advice\)): /.test(t) && bad.length === 0 && (r.copy.path === "clipboard" || r.copy.path === "copy-command");
      console.log(`${okC ? "PASS" : "FAIL"} chart insider Copy for AI at ${vp.width}px: ${t.length} characters, copied by ${r.copy.path ?? "nothing"} (button reads "${r.copy.label}"), lines with a word the house rule keeps out: ${JSON.stringify(bad.slice(0, 3))}`);
      if (!okC) failed = true;
      writeFileSync(`${OUT}/29-chart-insiders-ai-context.txt`, t);
    }
    if (r.markers != null) {
      const okM = r.markers > 0 && /Purchase/.test(r.legend) && /Sale/.test(r.legend);
      const tip = (r.tooltip || "").replace(/\s+/g, " ");
      const okTip = vp.width < 1024 || (/\((P|S)\) · /.test(tip) && /\b(shares|sh) at /.test(tip) && /filed [A-Z][a-z]{2} \d{1,2}, \d{4}/.test(tip));
      console.log(`${okM && okTip ? "PASS" : "FAIL"} chart insider markers at ${vp.width}px on the 1-year chart: ${r.markers} placed, legend "${r.legend}"${vp.width >= 1024 ? `, tooltip on hover "${tip.slice(0, 160)}" (hovered at ${JSON.stringify(r.hoverAt ?? null)})` : ""}`);
      if (!(okM && okTip)) failed = true;
    }
  }
} catch (e) { failed = true; console.log("FAIL chart insider card: " + String((e && e.message) || e).split("\n")[0]); }
if (PARTS.has("C4")) writeFileSync(`${OUT}/29-chart-insiders.json`, JSON.stringify(insRows, null, 1));

// ── Part C6: Chart, the Active Flow section (owner, 2026-12-13) ────────────
// The section under the chart ([data-section="chart-active-flow"]): four glass cards, each on its own words with its
// Details closed (at most CARD_WORD_BUDGET, tables and the level boxes marked data-word-budget="data"). Each state comes
// from the sample edition's fixed examples (GET /api/active-flow?demoState=), passed in place of the section's reply;
// "failed" answers 500 and must read "not read", never "none". At 390 px: tables inside their card and the screen,
// scrolling in their own box, first column sticky, last column reachable; strike at least 18 px and expiry at least
// 16 px; every control at least 44 px; no text element under 80 px wide holding more than 3 words. At 1232 px: the
// same, no sideways page scroll. Copy for AI (sample, 390 px) holds the four cards. Screenshots: SCAN_OUT/30-chart-flow-*.
const FLOW_STATES = ["sample", "none", "not_read", "not_scanned", "pending", "stale", "failed"];
// The structures card (shared/structures.ts) replaced "Spreads still open" (flow you can read, Part W11).
const FLOW_CARDS = ["chart-flow-alerts", "chart-flow-whales", "chart-flow-structures", "chart-flow-darkpool"];
const FLOW_BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|sold|take|takes|taken|taking|took|will|target\w*|bias\w*)\b/i;
async function flowSection(vp, state) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base }).catch(() => {});
  const fx = { applied: false };
  await guardRoute(ctx, (u) => new URL(u).pathname === "/api/active-flow" && !new URL(u).searchParams.has("demoState"), async (route, req) => {
    if (state === "failed") { fx.applied = true; return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "active flow read failed (fixture)" }) }); }
    const sym = new URL(req.url()).searchParams.get("symbol") || "SPY";
    const r = await route.fetch({ url: `${base}/api/active-flow?symbol=${encodeURIComponent(sym)}&demoState=${state}` });
    fx.applied = r.ok();
    await route.fulfill({ status: r.status(), contentType: "application/json", body: await r.text() });
  });
  const p = await ctx.newPage();
  const out = { state, width: vp.width };
  try {
    await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await gotoTab(p, "chart");
    const sec = p.locator('[data-section="chart-active-flow"]').first();
    await sec.waitFor({ timeout: 60000 });
    await p.waitForTimeout(1200);
    await sec.scrollIntoViewIfNeeded().catch(() => {});
    const m = await sec.evaluate((root, ids) => {
      const shown = (x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof x.checkVisibility !== "function" || x.checkVisibility({ visibilityProperty: true })); };
      const cards = {};
      for (const id of ids) {
        const el = root.querySelector(`[data-card="${id}"]`);
        if (!el) { cards[id] = null; continue; }
        const parts = [];
        const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) {
          const e = n.parentElement;
          if (!e || !n.textContent.trim() || e.closest('[data-word-budget="data"], svg, canvas, script, style, [aria-hidden="true"]') || !shown(e)) continue;
          if (e.closest("[data-card]") !== el) continue;
          parts.push(n.textContent);
        }
        const cr = el.getBoundingClientRect();
        const tables = Array.from(el.querySelectorAll('[data-testid$="-box"][data-word-budget="data"]')).filter(shown).map((box) => {
          const br = box.getBoundingClientRect();
          const th0 = box.querySelector("th"), td0 = box.querySelector("tbody td");
          const before = { scrollWidth: box.scrollWidth, clientWidth: box.clientWidth };
          box.scrollLeft = box.scrollWidth;
          // The last column drawn (a column hidden on a phone, its figures under the chip, is not one).
          const ths = Array.from(box.querySelectorAll("th")).filter((h) => h.getBoundingClientRect().width > 0);
          const last = ths[ths.length - 1].getBoundingClientRect();
          // The sticky column must stay at the box's left edge after scrolling.
          const stickLeft = td0 ? Math.round(td0.getBoundingClientRect().left - br.left) : null;
          box.scrollLeft = 0;
          return { id: box.getAttribute("data-testid"), left: Math.round(br.left), right: Math.round(br.right), cardRight: Math.round(cr.right), ...before,
            lastLeft: Math.round(last.left), lastRight: Math.round(last.right), lastText: ths[ths.length - 1].textContent,
            sticky: !!th0 && getComputedStyle(th0).position === "sticky" && (!td0 || getComputedStyle(td0).position === "sticky"), stickLeft,
            rows: box.querySelectorAll("tbody tr").length };
        });
        cards[id] = { text: parts.join(" ").replace(/\s+/g, " ").trim(), state: el.getAttribute("data-state"), right: Math.round(cr.right), left: Math.round(cr.left), tables,
          detailsOpen: el.querySelectorAll('[data-testid^="card-details-"][data-open="1"]').length };
      }
      const floor = innerWidth < 1024 ? 44 : 24;
      const small = Array.from(root.querySelectorAll("button, a")).filter(shown).map((x) => ({ t: (x.textContent || "").trim().slice(0, 30), h: Math.round(x.getBoundingClientRect().height) })).filter((x) => x.h < floor);
      // Text elements with their own words: width and text, judged by shared/phoneLayout.ts isStarvedText.
      const texts = [];
      for (const e of root.querySelectorAll("*")) {
        if (!shown(e)) continue;
        const own = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
        if (own) texts.push({ text: own, width: Math.round(e.getBoundingClientRect().width) });
      }
      const px = (sel) => Array.from(root.querySelectorAll(sel)).filter(shown).map((x) => parseFloat(getComputedStyle(x).fontSize));
      // The contract chip (flow/FlowBits.tsx) carries the strike and the expiry on every row: one chip, 14 px on a phone, 13 px from 1024 px.
      return { cards, small, texts, strikePx: px('[data-testid="contract-chip-strike"]'), expiryPx: px('[data-testid="contract-chip"] .bc-chip__d'),
        closedRows: root.querySelectorAll('[data-testid="flow-whale-row"][data-status="closed"]').length,
        unproven: Array.from(root.querySelectorAll('[data-testid="flow-whale-row"][data-proven="0"] [data-testid="flow-pnl"]')).map((x) => x.textContent),
        levels: root.querySelectorAll('[data-testid="flow-dark-level"]').length,
        sections: { whales: root.getAttribute("data-whales"), spreads: root.getAttribute("data-structures"), dark: root.getAttribute("data-dark") },
        overflowX: document.documentElement.scrollWidth - innerWidth, vw: innerWidth };
    }, FLOW_CARDS);
    Object.assign(out, m, { applied: fx.applied });
    await shoot(p, sec, `${OUT}/30-chart-flow-${state}-${vp.width}.png`).catch(() => {});
    if (state === "sample" && vp.width === 390) {
      const btn = p.locator('[data-testid="ai-context-copy-chart"]').first();
      await btn.click({ timeout: 5000 }).catch(() => {});
      await p.waitForTimeout(800);
      out.copy = await p.evaluate(() => { const el = document.querySelector('[data-testid="ai-context-copy-chart"]'); return { text: el?.getAttribute("data-ai-copied") || "", path: el?.getAttribute("data-ai-path"), label: (el?.textContent || "").trim() }; }).catch(() => ({ text: "", path: null, label: "" }));
      // The whales' Details: the rows beyond the five on the face.
      await p.locator('[data-testid="card-details-toggle-chart-flow-whales"]').click({ timeout: 5000 }).catch(() => {});
      await p.waitForTimeout(400);
      out.moreRows = await p.locator('[data-testid="flow-whales-more"] tbody tr').count().catch(() => 0);
      await shoot(p, p.locator('[data-card="chart-flow-whales"]').first(), `${OUT}/30-chart-flow-${state}-${vp.width}-whales-details.png`).catch(() => {});
    }
  } catch (e) {
    out.error = String((e && e.message) || e).split("\n")[0];
    await p.screenshot({ path: `${OUT}/30-chart-flow-${state}-${vp.width}-error.png`, fullPage: true }).catch(() => {});
  }
  await closeCtx(ctx);
  return out;
}
const flowRows = [];
if (PARTS.has("C6")) try {
  const want = {
    sample: { whales: "ok", spreads: "ok", dark: "ok" }, none: { whales: "none", spreads: "none", dark: "ok" },
    not_read: { whales: "not_read", spreads: "not_read", dark: "not_read" }, not_scanned: { whales: "not_scanned", spreads: "not_read", dark: "ok" },
    pending: { whales: "ok", spreads: "ok", dark: "ok" }, stale: { whales: "ok", spreads: "ok", dark: "lagged" },
    failed: { whales: "not_read", spreads: "not_read", dark: "not_read" },
  };
  const runs = [...FLOW_STATES.map((s) => [{ width: 390, height: 844 }, s]), [{ width: 1232, height: 900 }, "sample"], [{ width: 1232, height: 900 }, "not_read"]];
  for (const [vp, st] of runs) {
    const r = await flowSection(vp, st);
    flowRows.push({ ...r, texts: undefined, copy: r.copy ? { ...r.copy, text: (r.copy.text || "").slice(0, 200) } : undefined });
    const gate = true;
    const label = `chart active flow at ${vp.width}px (${st})`;
    if (r.error) { console.log(`FAIL ${label}: ${r.error}`); failed = true; continue; }
    const w = want[st];
    const stateOk = r.sections.whales === w.whales && r.sections.spreads === w.spreads && r.sections.dark === w.dark && r.applied;
    // Each card on its own words.
    let cardsOk = true;
    for (const id of FLOW_CARDS) {
      const c = r.cards[id];
      const words = c ? wordCount(c.text) : 99;
      const ok = !!c && words <= CARD_WORD_BUDGET && c.detailsOpen === 0 && !FLOW_BANNED.test(c.text);
      if (!ok) cardsOk = false;
      console.log(`${ok ? "PASS" : "FAIL"} chart active flow card ${id} at ${vp.width}px (${st}), word budget ${CARD_WORD_BUDGET}, Details closed: ${c ? `${words} words, ${tokenCount(c.text)} tokens, headroom ${CARD_WORD_BUDGET - words}` : "missing"}`);
      if (c) console.log(`  [${id}] ${c.text.slice(0, 300)}`);
    }
    // Tables: inside the card and the screen, own scroll, sticky first column, last column reachable.
    const tables = FLOW_CARDS.flatMap((id) => r.cards[id]?.tables ?? []);
    const badT = tables.filter((t) => !(t.left >= 0 && t.right <= t.cardRight + 1 && t.cardRight <= r.vw + 1 && t.sticky && t.lastRight <= t.right + 1 && t.lastLeft >= t.left - 1 && (t.stickLeft == null || Math.abs(t.stickLeft) <= 2)));
    const starved = r.texts.filter((x) => isStarvedText(x.width, x.text)).map((x) => `${x.text.slice(0, 40)} (${x.width}px)`);
    // The chip's strike and date: at least 14 px on a phone, 13 px from 1024 px (review of PR #384: 12 was too small).
    const chipMin = vp.width < 640 ? 14 : 13;
    const bigOk = r.strikePx.every((x) => x >= chipMin) && r.expiryPx.every((x) => x >= chipMin);
    const ok = cardsOk && stateOk && badT.length === 0 && starved.length === 0 && r.small.length === 0 && r.overflowX <= 0 && bigOk;
    console.log(`${ok ? "PASS" : gate ? "FAIL" : "INFO"} ${label}: states ${JSON.stringify(r.sections)} (want ${JSON.stringify(w)}, fixture applied ${r.applied}), ${tables.length} tables ${JSON.stringify(tables.map((t) => `${t.id} ${t.rows} rows box ${t.left}-${t.right} card to ${t.cardRight} scrolls ${t.scrollWidth}>${t.clientWidth} last "${t.lastText}" ${t.lastLeft}-${t.lastRight} sticky ${t.sticky} ${t.stickLeft}`))}, strike px ${Math.min(...r.strikePx, 99)}, expiry px ${Math.min(...r.expiryPx, 99)}, under 44 px ${JSON.stringify(r.small)}, starved ${JSON.stringify(starved.slice(0, 5))}, overflowX ${r.overflowX}`);
    if (!ok) failed = true;
    if (st === "sample") {
      const okS = r.closedRows >= 1 && r.unproven.length >= 1 && r.unproven.every((x) => x === "—") && r.levels === 3 && tables.some((t) => t.id === "flow-whales-table-box" && t.rows === 5);
      console.log(`${okS ? "PASS" : "FAIL"} chart active flow sample rows at ${vp.width}px: ${r.closedRows} closed (grey), unproven P&L ${JSON.stringify(r.unproven)}, ${r.levels} dark pool levels${r.moreRows != null ? `, ${r.moreRows} more whale rows in Details` : ""}`);
      if (!okS || (r.moreRows != null && r.moreRows < 1)) failed = true;
    }
    if (r.copy) {
      const t = r.copy.text || "";
      const body = t.split("\n").filter((l) => !/calls no AI, places no orders/.test(l)).join("\n");
      const bad = body.split("\n").filter((l) => FLOW_BANNED.test(l));
      const okC = /## Active flow · latest whale alerts · SPY/.test(t) && /## Active flow · whales still open · SPY/.test(t) && /## Active flow · inferred structures · SPY/.test(t) && /## Active flow · dark pool levels \(inferred from off-exchange volume\) · SPY/.test(t)
        && /Whale: /.test(t) && /Structure: .*inferred/.test(t) && /Inferred, not trade prints/.test(t) && bad.length === 0 && (r.copy.path === "clipboard" || r.copy.path === "copy-command");
      console.log(`${okC ? "PASS" : "FAIL"} chart active flow Copy for AI at ${vp.width}px: ${t.length} characters, copied by ${r.copy.path ?? "nothing"}, lines with a word the house rule keeps out ${JSON.stringify(bad.slice(0, 3))}`);
      if (!okC) failed = true;
      writeFileSync(`${OUT}/30-chart-flow-ai-context.txt`, t);
    }
  }
} catch (e) { failed = true; console.log("FAIL chart active flow: " + String((e && e.message) || e).split("\n")[0]); }
if (PARTS.has("C6")) writeFileSync(`${OUT}/30-chart-flow.json`, JSON.stringify(flowRows, null, 1));

// ── Part C5: Regime, words per card with every Details closed ─────────────
// The same rule as Parts C, C2 and C3, for the Regime tab (owner, 2026-12-08; plan section 3.3). Each marked card
// ([data-card]: the tab headline, this week's read, the four axes, the canary, the thermal map and signed tick volume)
// is measured on its OWN words (every text node counted once, for the nearest [data-card] around it), with the same
// word rule (shared/aiContext.ts wordCount); text in no card (the stack's toolbar, the section rows) is printed as
// "outside". Gate: head at 390 px, as served and in two worst states, each card at most CARD_WORD_BUDGET (40); the
// headroom left in each worst state is printed (the build aims at about 5 words).
//   worst         the rotation read from the last session (its read time on another day), 2 symbols not read and 3 stale,
//                 the size axis not read (partial: 3 of 4 axes); the canary off-session with two canaries not read and
//                 one diverging; the thermal chain stale, open interest held from the last session and 12 contracts
//                 unpriced (partial); signed tick volume partial with 3 of the last 15 bars missing volume and the
//                 cumulative line stopped at a gap.
//   worst-failed  the rotation, canary, thermal and signed-volume requests all failed (each card says unavailable or
//                 request failed, never quiet or zero).
// Each worst state must show its states as chips, kept apart. At 390 px on head every Regime Details is then opened:
// no card past the screen's edge and no starved text. Before and after: every card group is also measured by its test
// id, on head and on the base build (origin/main), as served and in the worst state. Copy for AI must hold every card on
// screen, with no buy, sell, take or will in the cards' own text. SCAN_OUT/30-regime-*.
const REGIME_ST = { applied: {} };
function regimeWorst(variant) {
  return async (ctx) => {
    const failed = variant === "failed";
    REGIME_ST.applied = { regime: false, canary: false, thermal: false, ofi: false };
    const paths = { regime: "/api/regime", canary: "/api/canary", thermal: "/api/heatmap/thermal", ofi: "/api/ofi" };
    const edit = (key, fn) => guardRoute(ctx, (u) => new URL(u).pathname === paths[key], async (route) => {
      if (failed) { REGIME_ST.applied[key] = true; return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "internal", message: "request failed (fixture)" }) }); }
      const r = await route.fetch();
      let body = null;
      try { body = await r.json(); } catch { body = null; }
      if (!r.ok() || !body) return route.fulfill({ response: r });
      fn(body);
      return route.fulfill({ status: r.status(), contentType: "application/json", body: JSON.stringify(body) });
    });
    const prev = new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    await edit("regime", (d) => {
      if (!Array.isArray(d.axes)) return;
      d.capturedAt = Math.floor(Date.parse(`${prev}T21:10:00Z`) / 1000);
      const a = d.axes.find((x) => x.axis === "size") || d.axes[d.axes.length - 1];
      a.readings = []; a.direction = 0; a.lead = null; a.conviction = 0; a.narrative = "Not read: no price history.";
      d.dataState = "partial";
      d.headline = "No clear rotation on the axes read";
      d.narrative = `No axis passes the test once it is corrected for the 18 readings looked at. What a card shows below is within what chance gives. Not read (missing price history): ${a.label}.`; // server/regime.ts buildNarrative
      d.warnings = [...(d.warnings || []), "Symbols with no data: IWO, IWN", `Not refreshed this read (older stored bars used, expected ${day}): SPY ${prev}, TLT ${prev}, HYG ${prev} [price history request failed (fixture)]`];
      d.missingSymbols = ["IWO", "IWN"];
      REGIME_ST.applied.regime = true;
    });
    await edit("canary", (d) => {
      if (!Array.isArray(d.canaries) || d.canaries.length < 3) return;
      d.marketSession = false; d.asOf = `${prev}T21:00:00.000Z`; d.read = "divergence";
      for (const c of d.canaries.slice(0, 2)) Object.assign(c, { status: "no_data", value: null, d1Pct: null, z: null, riskOffZ: null, diverging: false });
      d.canaries[2].diverging = true;
      REGIME_ST.applied.canary = true;
    });
    await edit("thermal", (d) => {
      if (!d.chain || !d.method) return;
      d.chain.stale = true; d.chain.lastSession = false; d.chain.asOfMs = Date.now() - 17 * 60_000; d.chain.staleReason = "the chain refresh failed, so this copy is 17 minutes old (fixture)";
      d.oiState = { source: "held", sessionDate: prev, contractsWithOi: 1200, note: `No new open interest until the next session posts it; 1,200 contracts use the open interest Schwab carried on ${prev} (fixture).` };
      d.method.contractsNoSigma = 12;
      REGIME_ST.applied.thermal = true;
    });
    await edit("ofi", (d) => {
      if (!Array.isArray(d.bars) || d.bars.length < 15) return;
      d.dataState = "partial"; d.lastSession = false; d.sessionOpen = true; d.trendComplete = false; d.trendWindowMissingBars = 3; d.volumeMissingBars = 3;
      d.asOfMs = Date.now() - 60_000; d.dataStateReason = "3 minute bars arrived without volume (fixture)"; d.cumulativeNote = "the 2:41 PM bar had no volume (fixture)";
      REGIME_ST.applied.ofi = true;
    });
  };
}
const REGIME_GROUPS = {
  "tab headline": '[data-testid="headline-regime"]',
  "this week's read": '[data-testid="card-masthead"], [data-testid="regime-unavailable"]',
  "axis risk": '[data-testid="axis-card-risk"]',
  "axis growth": '[data-testid="axis-card-growth"]',
  "axis cyclical": '[data-testid="axis-card-cyclical"]',
  "axis size": '[data-testid="axis-card-size"]',
  "canary": '[data-testid="canary-panel"], [data-testid="canary-error"]',
  "thermal": '[data-testid="thermal-heatmap"]',
  "order flow": '[data-testid="ofi-histogram"]',
  "whole tab": '[role="tabpanel"][data-state="active"]',
};
async function regimeCards(vp, server, tag, fixture = null, openAll = false) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: server }).catch(() => {});
  if (fixture) await fixture(ctx);
  const p = await ctx.newPage();
  await p.goto(`${server}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "regime").catch(() => {});
  await p.locator('[data-testid="card-masthead"], [data-testid="regime-unavailable"]').first().waitFor({ timeout: 30000 }).catch(() => {});
  await p.locator('[data-testid="ofi-histogram"]').first().waitFor({ timeout: 20000 }).catch(() => {});
  await p.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(2500);
  let m;
  try {
    m = await p.evaluate((groups) => {
      const root = document.querySelector('[role="tabpanel"][data-state="active"]');
      if (!root) throw new Error(`no Regime tab on the page; it reads: ${(document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 200)}`);
      const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
      const nodes = (r0) => {
        const out = [];
        const tw = document.createTreeWalker(r0, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) {
          const el = n.parentElement;
          if (!el || !n.textContent.trim()) continue;
          if (el.closest('[data-word-budget="data"], svg, canvas, script, style, [aria-hidden="true"]')) continue;
          if (!shown(el)) continue;
          out.push([el, n.textContent]);
        }
        return out;
      };
      const own = new Map(), order = [];
      const outside = [];
      for (const [el, t] of nodes(root)) {
        const c = el.closest("[data-card]");
        if (!c || !root.contains(c)) { outside.push(t); continue; }
        const id = c.getAttribute("data-card");
        if (!own.has(id)) { own.set(id, []); order.push(id); }
        own.get(id).push(t);
      }
      const cards = order.map((id) => {
        const el = root.querySelector(`[data-card="${id}"]`);
        return { id, text: own.get(id).join(" ").replace(/\s+/g, " ").trim(),
          detailsOpen: el ? el.querySelectorAll('[data-testid^="card-details-"][data-open="1"]').length : 0,
          hasDetails: el ? el.querySelectorAll('[data-testid^="card-details-toggle-"]').length : 0 };
      });
      const grp = {};
      for (const [name, sel] of Object.entries(groups)) {
        const els = Array.from(document.querySelectorAll(sel)).filter(shown);
        if (!els.length) continue;
        grp[name] = els.map((e) => nodes(e).map((x) => x[1]).join(" ")).join(" ").replace(/\s+/g, " ").trim();
      }
      // Controls on the cards under 44 px tall (the owner's rule on a phone; 24 px from 1024 px, index.css).
      const floor = innerWidth < 1024 ? 44 : 24;
      const small = Array.from(root.querySelectorAll("[data-card] button, [data-card] [role='button'], [data-card] summary"))
        .filter((x) => shown(x) && !x.disabled && x.getBoundingClientRect().height < floor)
        .map((x) => `${(x.getAttribute("data-testid") || x.textContent || "").trim().slice(0, 40)} ${Math.round(x.getBoundingClientRect().height)}px`);
      return { cards, outside: outside.join(" ").replace(/\s+/g, " ").trim(), groups: grp, rootText: nodes(root).map((x) => x[1]).join(" "), overflowX: document.documentElement.scrollWidth - innerWidth, small };
    }, REGIME_GROUPS);
  } catch (e) {
    await p.screenshot({ path: `${OUT}/30-regime-${vp.width}${tag}-error.png`, fullPage: true }).catch(() => {});
    await closeCtx(ctx);
    throw e;
  }
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.screenshot({ path: `${OUT}/30-regime-${vp.width}${tag}.png`, fullPage: true }).catch(() => {});
  let copy = null;
  const btn = p.locator('[data-testid="ai-context-copy-regime"]').first();
  if (await btn.count().catch(() => 0)) {
    await btn.click({ timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(800);
    copy = await p.evaluate(async () => {
      const el = document.querySelector('[data-testid="ai-context-copy-regime"]');
      let clip = null;
      try { clip = window.isSecureContext && navigator.clipboard ? await navigator.clipboard.readText() : null; } catch { clip = null; }
      return { dom: el ? el.getAttribute("data-ai-copied") : null, path: el ? el.getAttribute("data-ai-path") : null, label: el ? el.textContent.trim() : null, clip };
    }).catch((e) => ({ error: String((e && e.message) || e).split("\n")[0] }));
  }
  // Every Regime card's Details opened at a phone's width (Part B's sweep opens them too; this one is the Regime gate):
  // no card past the screen's edge and no starved text, with a full-page picture.
  let allOpen = null;
  if (openAll) {
    for (let k = 0; k < 12; k++) {
      const closedT = p.locator('[role="tabpanel"][data-state="active"] [data-testid^="card-details-toggle-"][aria-expanded="false"]').first();
      if (!(await closedT.count().catch(() => 0))) break;
      await closedT.click({ timeout: 5000 }).catch(() => {});
      await p.waitForTimeout(300);
    }
    await p.waitForTimeout(800);
    allOpen = await p.evaluate(() => {
      const root = document.querySelector('[role="tabpanel"][data-state="active"]');
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
      const cards = Array.from(root.querySelectorAll("[data-card]")).map((el) => ({ id: el.getAttribute("data-card"), right: Math.round(el.getBoundingClientRect().right) }));
      const texts = [];
      for (const el of Array.from(root.querySelectorAll("[data-testid^='card-details-body-'] *, [data-testid^='card-details-body-']"))) {
        if (el.ownerSVGElement || el.tagName === "svg") continue;
        const t = Array.from(el.childNodes).filter((x) => x.nodeType === 3 && x.textContent.trim()).map((x) => x.textContent).join(" ").replace(/\s+/g, " ").trim();
        if (!t || !vis(el)) continue;
        texts.push({ width: el.getBoundingClientRect().width, text: t.slice(0, 80) });
      }
      return { vw: innerWidth, open: root.querySelectorAll('[data-testid^="card-details-body-"]').length, toggles: root.querySelectorAll('[data-testid^="card-details-toggle-"]').length, cards, texts, overflowX: document.documentElement.scrollWidth - innerWidth };
    }).catch((e) => ({ error: String((e && e.message) || e).split("\n")[0] }));
    if (!allOpen.error) {
      allOpen.past = allOpen.cards.filter((c) => c.right > allOpen.vw);
      allOpen.starved = allOpen.texts.filter((x) => isStarvedText(x.width, x.text)).map((x) => `${Math.round(x.width)}px "${x.text}"`);
      delete allOpen.texts;
    }
    await p.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
    await p.screenshot({ path: `${OUT}/30-regime-${vp.width}${tag}-all-open.png`, fullPage: true }).catch(() => {});
  }
  await closeCtx(ctx);
  const rows = m.cards.map((c) => ({ id: c.id, words: wordCount(c.text), tokens: tokenCount(c.text), detailsOpen: c.detailsOpen, hasDetails: c.hasDetails, text: c.text.slice(0, 400) }));
  const groups = Object.fromEntries(Object.entries(m.groups).map(([k, t]) => [k, { words: wordCount(t), text: t.slice(0, 300) }]));
  return { rows, outside: { words: wordCount(m.outside), text: m.outside.slice(0, 400) }, tabWords: wordCount(m.rootText), groups, overflowX: m.overflowX, small: m.small, copy, allOpen };
}
// The title each card is copied under (RegimePanel.tsx, CanaryStrip.tsx, ThermalHeatmap.tsx, OfiHistogram.tsx,
// TabHeadline.tsx, WashoutCard.tsx, HedgingMap.tsx): a card on screen must be in the copied text.
const REGIME_TITLES = { "regime-washout": /^## Market state and washout check$/m, "regime-map-words": /^## What the hedging map's codes mean$/m, "regime-headline": /^## Tab headline$/m, "regime-read": /^## This week's read$/m, "regime-canary": /^## Canary \(cross-asset\)$/m, "regime-thermal": /^## Thermal dealer exposure map$/m, "order-flow": /^## Signed tick volume \(order flow\)$/m };
const regimeTitle = (id) => REGIME_TITLES[id] ?? (id.startsWith("regime-axis-") ? /^## Axis: /m : null);
const REGIME_BANNED = /\b(buy|sell|take|will)\b/i;
const regimeRows = {};
if (PARTS.has("C5")) try {
  const runs = [[{ width: 390, height: 844 }, base, "", null, true], [{ width: 1232, height: 800 }, base, ""],
    [{ width: 390, height: 844 }, base, "-worst", regimeWorst("stale")], [{ width: 390, height: 844 }, base, "-worst-failed", regimeWorst("failed")]];
  if (process.env.BASE_DEMO) runs.push([{ width: 390, height: 844 }, process.env.BASE_DEMO, "-base"], [{ width: 390, height: 844 }, process.env.BASE_DEMO, "-base-worst", regimeWorst("stale")]);
  for (const [vp, server, tag, fixture, openAll] of runs) {
    let r;
    const isBase = tag.startsWith("-base");
    try { r = await regimeCards(vp, server, tag, fixture ?? null, !!openAll); }
    catch (e) { console.log(`${isBase ? "INFO" : "FAIL"} regime card words at ${vp.width}px${tag}: ` + String((e && e.message) || e).split("\n")[0]); if (!isBase) failed = true; continue; }
    const applied = fixture ? { ...REGIME_ST.applied } : null;
    regimeRows[`${vp.width}${tag}`] = { ...r, applied };
    const over = isBase ? [] : r.rows.filter((x) => x.words > CARD_WORD_BUDGET);
    const openD = r.rows.filter((x) => x.detailsOpen > 0);
    const gate = !isBase && vp.width === 390;
    const ids = new Set(r.rows.map((x) => x.id));
    const core = tag === "-worst-failed" ? ["regime-read", "regime-canary", "regime-thermal", "order-flow"]
      : ["regime-headline", "regime-read", "regime-axis-risk", "regime-axis-growth", "regime-axis-cyclical", "regime-axis-size", "regime-canary", "regime-thermal", "order-flow"];
    const missingCore = isBase ? [] : core.filter((id) => !ids.has(id));
    const text = (id) => (r.rows.find((x) => x.id === id) || { text: "" }).text;
    // Each worst state shows its states as chips, kept apart (not read, stale, partial, closed, unavailable).
    const want = isBase ? [] : tag === "-worst" ? [["regime-read", /partial: 3 of 4 axes/], ["regime-read", /stale: 3 symbols/], ["regime-read", /not read: 2 symbols/], ["regime-read", /read 4:10 PM ET on [A-Z][a-z]{2} \d{1,2}, \d{4}/],
        ["regime-axis-size", /not read/i], ["regime-canary", /not read/], ["regime-canary", /outside regular hours/], ["regime-canary", / on [A-Z][a-z]{2} \d{1,2}, \d{4}/],
        ["regime-thermal", /stale/i], ["regime-thermal", /OI held from [A-Z][a-z]{2} \d{1,2}, \d{4}/], ["regime-thermal", /partial: 12 unpriced/],
        ["order-flow", /partial/i], ["order-flow", /trend withheld: 3 of last 15 bars/], ["order-flow", /line stops at a gap/]]
      : tag === "-worst-failed" ? [["regime-read", /unavailable/], ["regime-canary", /unavailable/], ["regime-thermal", /unavailable/], ["order-flow", /request failed/i]]
      : [["regime-read", /read \d{1,2}:\d{2} [AP]M ET/], ["regime-thermal", /12 nearest expiries/]]; // shared/regimeCompact.ts THERMAL_BASIS_CHIP
    const missingState = want.filter(([id, re]) => !re.test(text(id))).map(([id, re]) => `${id} ${re}`);
    // Never "balanced" for an axis that was not read (worst): the size axis says not read.
    const balancedNotRead = tag === "-worst" && /Balanced|No clear rotation/i.test(text("regime-axis-size"));
    const banned = isBase ? [] : r.rows.filter((x) => REGIME_BANNED.test(x.text)).map((x) => x.id);
    const fixtureOk = !fixture || Object.values(REGIME_ST.applied).every(Boolean);
    const smallOk = isBase || vp.width >= 1024 || r.small.length === 0;
    const ok = isBase || (missingCore.length === 0 && missingState.length === 0 && !balancedNotRead && banned.length === 0 && r.rows.length > 0 && over.length === 0 && openD.length === 0 && r.overflowX <= 0 && fixtureOk && smallOk);
    const label = isBase ? "INFO" : gate ? (ok ? "PASS" : "FAIL") : ok ? "PASS" : "INFO";
    const least = r.rows.length ? Math.min(...r.rows.map((x) => CARD_WORD_BUDGET - x.words)) : null;
    const worstHead = tag.startsWith("-worst") ? `, least headroom ${least} words (fixture applied ${JSON.stringify(REGIME_ST.applied)})` : `, least headroom ${least} words`;
    console.log(`${label} regime card words at ${vp.width}px${tag}, word budget ${CARD_WORD_BUDGET} per card, every Details closed: ${r.rows.length} cards, ${r.tabWords} words on the tab (${r.outside.words} outside cards), over budget ${over.length}, Details open ${openD.length}, overflowX ${r.overflowX}, under 44 px ${JSON.stringify(r.small)}${worstHead}`);
    if (!isBase && least != null && least < 5) console.log(`  NOTE least headroom under 5 words at ${vp.width}px${tag}`);
    if (missingCore.length) console.log(`  missing core cards at ${vp.width}px${tag}: ${missingCore.join(", ")}`);
    if (missingState.length) console.log(`  missing state chips at ${vp.width}px${tag}: ${missingState.join("; ")}`);
    if (balancedNotRead) console.log(`  the size axis was not read but reads as no rotation at ${vp.width}px${tag}`);
    if (banned.length) console.log(`  buy, sell, take or will on screen in: ${banned.join(", ")}`);
    if (tag.startsWith("-worst")) {
      const at = r.copy?.dom || "";
      const bannedW = at.slice(at.indexOf("Tab: Regime.")).match(new RegExp(REGIME_BANNED.source, "gi")) || [];
      const okW = at.length > 200 && /Tab: Regime\./.test(at) && bannedW.length === 0;
      console.log(`${okW ? "PASS" : "FAIL"} regime Copy for AI at ${vp.width}px${tag}: ${at.length} characters, ${(at.match(/^## /gm) || []).length} cards, buy/sell/take/will ${JSON.stringify(bannedW)}`);
      if (!okW) failed = true;
      writeFileSync(`${OUT}/30-regime-ai-context${tag}.txt`, at);
    }
    if (!isBase) for (const x of r.rows) console.log(`  ${x.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(x.words).padStart(3)} words ${String(x.tokens).padStart(4)} tokens  headroom ${String(CARD_WORD_BUDGET - x.words).padStart(3)}  ${x.hasDetails ? "Details" : "no Details"}  [${x.id}] ${x.text.slice(0, 220)}`);
    console.log(`  outside cards: ${r.outside.words} words: ${r.outside.text.slice(0, 240)}`);
    for (const [k, g] of Object.entries(r.groups)) console.log(`  group ${String(g.words).padStart(4)} words  [${k}] ${g.text.slice(0, 140)}`);
    if (gate && !ok) failed = true;
    if (r.allOpen) {
      const ao = r.allOpen;
      const okOpen = !ao.error && ao.open === ao.toggles && ao.toggles >= 8 && ao.past.length === 0 && ao.starved.length === 0 && ao.overflowX <= 0;
      console.log(`${okOpen ? "PASS" : "FAIL"} regime every Details open at ${vp.width}px${tag}: ${JSON.stringify(ao)}`);
      if (!okOpen) failed = true;
    }
    if (!tag && vp.width === 390) {
      const t = r.copy?.dom || "";
      const missing = [...new Set(r.rows.map((x) => x.id))].filter((id) => { const re = regimeTitle(id); return !re || !re.test(t); });
      const axisCards = r.rows.filter((x) => x.id.startsWith("regime-axis-")).length;
      const axisCopied = (t.match(/^## Axis: /gm) || []).length;
      const cardsText = t.slice(t.indexOf("Tab: Regime."));
      const bannedAi = (cardsText.match(new RegExp(REGIME_BANNED.source, "gi")) || []);
      const c = r.copy || {};
      const clipOk = c.clip == null || c.clip === t;
      const okC = t.length > 500 && missing.length === 0 && axisCopied >= axisCards && bannedAi.length === 0 && /Details \(closed on screen\):/.test(t) && /calls no AI/.test(t) && /Tab: Regime\./.test(t) && /## Not read on this screen/.test(t) && (c.path === "clipboard" || c.path === "copy-command") && clipOk;
      console.log(`${okC ? "PASS" : "FAIL"} regime Copy for AI at 390px: ${t.length} characters, ${(t.match(/^## /gm) || []).length} cards (${axisCopied} axes for ${axisCards} on screen), missing ${JSON.stringify(missing)}, buy/sell/take/will ${JSON.stringify(bannedAi)}, copied by ${c.path ?? "nothing"} (button reads "${c.label ?? ""}"), clipboard ${c.clip == null ? "not readable here" : c.clip === t ? "holds the same text" : "differs"}${c.error ? `, error ${c.error}` : ""}`);
      if (!okC) failed = true;
      writeFileSync(`${OUT}/30-regime-ai-context.txt`, t);
    }
  }
} catch (e) { failed = true; console.log("FAIL regime card words: " + String((e && e.message) || e).split("\n")[0]); }
if (PARTS.has("C5")) writeFileSync(`${OUT}/30-regime-words.json`, JSON.stringify(regimeRows, null, 1));

// ── Part D: the Models opening re-read card (owner, 2026-12-12) ────────────
// The 0DTE opening re-read on the Models tab's Today view (shared/openingRead.ts). The card's own words at 390 px
// with its Details closed, at most CARD_WORD_BUDGET (40), in every state: the sample server's own reply at whatever
// hour CI runs, then each state from the demo edition's fixed examples (GET /api/models/opening-read?demoState=,
// served only in the demo edition; shared/openingReadFixture.ts), passed in place of the card's reply. For the
// states where the re-read is in charge the chart must show the re-read's ceiling. Copy for AI must hold the card
// with its Details and rules. Screenshots: SCAN_OUT/28-models-reread-<state>-<width>.png.
const READ_STATES = ["sample", "before", "rereading", "locked", "moved", "chain_not_read", "stale", "context_missing", "closed"];
const readRows = {};
async function openingCard(vp, state) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  if (state !== "sample") await guardRoute(ctx, (u) => u.pathname === "/api/models/opening-read" && !u.searchParams.has("demoState"), (route) => passOn(route, `${base}/api/models/opening-read?demoState=${state}`));
  const p = await ctx.newPage();
  let fxRead = null; // the fixed example the card was given, read from the page's own reply
  if (state !== "sample") p.on("response", (r) => { if (new URL(r.url()).pathname === "/api/models/opening-read") fxRead = r.json().catch(() => null); });
  await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "models");
  const card = p.locator('[data-testid="models-opening-read"]').first();
  await card.waitFor({ timeout: 60000 });
  await p.waitForFunction(() => { const c = document.querySelector('[data-testid="models-opening-read"]'); return c && !/^(loading)$/.test(c.getAttribute("data-state") || ""); }, null, { timeout: 45000 }).catch(() => {});
  await p.locator('[data-testid="batcave-chart"] svg').waitFor({ timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const m = await p.evaluate(() => {
    const c = document.querySelector('[data-testid="models-opening-read"]');
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
    const out = [];
    const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim()) continue;
      if (el.closest('[data-word-budget="data"], svg, canvas, script, style, [aria-hidden="true"]')) continue;
      if (!shown(el)) continue;
      out.push(n.textContent);
    }
    const chart = document.querySelector('[data-testid="batcave-chart"]');
    return {
      text: out.join(" ").replace(/\s+/g, " ").trim(),
      state: c.getAttribute("data-state"), mark: c.getAttribute("data-mark"), inCharge: c.getAttribute("data-in-charge") === "1", missing: c.getAttribute("data-context-missing"),
      detailsOpen: c.querySelectorAll('[data-testid^="card-details-"][data-open="1"]').length, hasDetails: c.querySelectorAll('[data-testid^="card-details-toggle-"]').length,
      chartText: chart ? (chart.textContent || "").replace(/\s+/g, " ") : null,
      overflowX: document.documentElement.scrollWidth - innerWidth,
    };
  });
  await shoot(p, card, `${OUT}/28-models-reread-${state}-${vp.width}.png`).catch(() => {});
  await p.evaluate(() => document.querySelector('[data-testid="models-opening-read"]')?.scrollIntoView({ block: "start" }));
  await p.screenshot({ path: `${OUT}/28-models-reread-${state}-${vp.width}-page.png` }).catch(() => {});
  let copy = null;
  if (vp.width === 390 && (state === "rereading" || state === "sample")) {
    const btn = p.locator('[data-testid="ai-context-copy-models"]').first();
    if (await btn.count().catch(() => 0)) {
      await btn.click({ timeout: 5000 }).catch(() => {});
      await p.waitForTimeout(800);
      copy = await p.evaluate(() => { const el = document.querySelector('[data-testid="ai-context-copy-models"]'); return el ? { text: el.getAttribute("data-ai-copied"), path: el.getAttribute("data-ai-path") } : null; }).catch(() => null);
    }
  }
  const fx = await fxRead;
  await ctx.close();
  return { ...m, words: wordCount(m.text), tokens: tokenCount(m.text), fx, copy };
}
if (PARTS.has("D")) for (const [state, widths] of READ_STATES.map((s) => [s, s === "rereading" || s === "moved" ? [390, 1232] : [390]])) {
  for (const width of widths) {
    const label = `models opening re-read at ${width}px (${state})`;
    try {
      const r = await openingCard({ width, height: width < 768 ? 844 : 900 }, state);
      const want = state === "sample" ? null : state === "context_missing" ? "rereading" : state;
      const ceiling = r.fx?.inCharge ? r.fx?.shown?.levels?.ceiling ?? null : null;
      const fmt = ceiling == null ? null : Math.round(ceiling).toLocaleString("en-US");
      const chartOk = ceiling == null || (r.chartText != null && (r.chartText.includes(fmt) || r.chartText.includes(String(Math.round(ceiling)))));
      const stateOk = want == null || (r.state === want && (state !== "context_missing" || r.missing === "VIX,10-year yield"));
      const ok = r.words <= CARD_WORD_BUDGET && r.detailsOpen === 0 && r.hasDetails >= 1 && r.overflowX <= 0 && stateOk && chartOk && !/\b(buy|sell|take|will)\b/i.test(r.text);
      readRows[`${width}-${state}`] = { ...r, chartText: undefined, fx: r.fx ? { state: r.fx.state, fixture: r.fx.fixture } : null };
      console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${r.words} words (headroom ${CARD_WORD_BUDGET - r.words}), ${r.tokens} tokens, card state ${r.state}${r.mark ? ` mark ${r.mark}` : ""}${want ? ` (want ${want})` : ""}, in charge ${r.inCharge}, chart ceiling ${fmt ?? "n/a"} ${ceiling == null ? "" : chartOk ? "drawn" : "NOT drawn"}, Details open ${r.detailsOpen}, overflowX ${r.overflowX}`);
      if (!chartOk) console.log(`  the chart names: ${(r.chartText ?? "no chart").slice(0, 700)}`);
      console.log(`  ${r.text.slice(0, 400)}`);
      if (!ok) failed = true;
      if (r.copy) {
        const t = r.copy.text || "";
        const okC = /## Opening re-read/.test(t) && /Details \(closed on screen\):/.test(t) && /Rule, wall-move threshold:/.test(t) && /calls no AI/.test(t) && (r.copy.path === "clipboard" || r.copy.path === "copy-command");
        console.log(`${okC ? "PASS" : "FAIL"} models opening re-read Copy for AI at ${width}px (${state}): ${t.length} characters, copied by ${r.copy.path ?? "nothing"}`);
        if (!okC) failed = true;
        writeFileSync(`${OUT}/28-models-reread-ai-context-${state}.txt`, t);
      }
    } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
  }
}
if (PARTS.has("D")) writeFileSync(`${OUT}/28-models-reread-words.json`, JSON.stringify(readRows, null, 1));

// The room each card keeps while it reads (shared/modelsStandIn.ts): the opening re-read, the Game plan and Plans vs
// outcome each hold the height of the state they drew last, so nothing below them jumps when the read lands. For every
// fixed state, at a phone, a tablet and a desktop width: the tab opens with the three reads held back, the three
// loading cards are measured, the reads are let through, and the drawn cards are measured. Each pair must be within
// 4 px, the page must not shift, and each card must have kept its new state for the next opening.
const ROOM_CARDS = [["opening", "models-opening-read"], ["plan:daily", "models-game-plan"], ["score:daily", "models-plan-scorecard"]];
const ROOM_OPENING = READ_STATES.filter((s) => s !== "sample"), ROOM_PLAN = ["ok", "partial", "last_session", "closed", "stale", "not_read"];
const ROOM_PX = 4, ROOM_SHIFT = 0.02;
async function roomKept(width) {
  const ctx = await b.newContext({ viewport: { width, height: width < 768 ? 844 : width < 1024 ? 1180 : 900 }, isMobile: width < 1024, hasTouch: width < 1024, deviceScaleFactor: 1 });
  let forced = null, gate = Promise.resolve();
  const isCardRead = (u) => /^\/api\/models\/(opening-read|game-plan|plan-scorecard)$/.test(u.pathname);
  // The last read of each card, for a wait that runs out: when it was asked, and how it ended.
  const reads = new Map(), t0 = Date.now(), sec = () => ((Date.now() - t0) / 1000).toFixed(1);
  const ended = (q, how) => { const x = reads.get(new URL(q.url()).pathname); if (x && x.q === q) x.how = `${how} at ${sec()} s`; };
  await ctx.route(isCardRead, async (route) => {
    const u = new URL(route.request().url()), f = forced;
    if (f) u.searchParams.set("demoState", u.pathname.endsWith("opening-read") ? f.opening : u.pathname.endsWith("game-plan") ? f.plan : "sample");
    await gate;
    try { await passOn(route, u.href); } catch (e) { ended(route.request(), `not passed on (${String((e && e.message) || e).split("\n")[0]})`); }
  });
  const p = await ctx.newPage();
  p.on("request", (q) => { const u = new URL(q.url()); if (isCardRead(u)) reads.set(u.pathname, { q, at: sec(), how: "not answered" }); });
  p.on("response", (q) => ended(q.request(), `status ${q.status()}, body not finished`));
  p.on("requestfinished", (q) => { void q.response().then((x) => ended(q, `answered ${x?.status()}`)).catch(() => {}); });
  p.on("requestfailed", (q) => ended(q, `failed (${q.failure()?.errorText})`));
  await p.addInitScript(() => { window.__roomShift = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__roomShift.push([e.startTime, e.value]); }).observe({ type: "layout-shift", buffered: true }); } catch {} });
  const read = () => p.evaluate((cards) => cards.map(([, id]) => { const c = document.querySelector(`[data-testid="${id}"]`); return c ? { h: Math.round(c.getBoundingClientRect().height * 10) / 10, state: c.getAttribute("data-state"), shape: c.getAttribute("data-shape") } : null; }), ROOM_CARDS);
  const settled = (loading) => p.waitForFunction(([cards, want]) => cards.every(([, id]) => { const c = document.querySelector(`[data-testid="${id}"]`); return c && (c.getAttribute("data-state") === "loading") === want; }), [ROOM_CARDS, loading], { timeout: 45000 }).catch(async (e) => {
    const cards = await read().catch(() => null);
    const tab = await p.evaluate(() => document.querySelector('[role="tabpanel"][data-state="active"]')?.id.split("-").pop() ?? "none").catch(() => "not read");
    throw new Error(`waited for every card ${loading ? "loading" : "drawn"} (${forced ? `opening ${forced.opening}, plan ${forced.plan}` : "first opening"}): ${ROOM_CARDS.map(([, id], i) => `${id} ${cards ? cards[i]?.state ?? "absent" : "not read"}`).join(", ")}; last reads: ${[...reads].map(([k, x]) => `${k} asked at ${x.at} s, ${x.how}`).join("; ") || "none"}; now ${sec()} s, tab ${tab}, ${p.url()}; ${String((e && e.message) || e).split("\n")[0]}`);
  });
  const open = async () => {
    await p.goto(`${base}/#/`, { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
    await p.reload({ waitUntil: "load", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 1500 }).catch(() => {});
    await p.locator('[data-testid="tab-models"], [data-testid="bottomnav-more"]').first().waitFor({ state: "attached", timeout: 30000 });
    await gotoTab(p, "models");
  };
  const out = [];
  try {
    await open(); await settled(false); await p.waitForTimeout(500); // the first opening keeps each card's state and when it was drawn
    for (let i = 0; i < ROOM_OPENING.length; i++) {
      forced = { opening: ROOM_OPENING[i], plan: ROOM_PLAN[i % ROOM_PLAN.length] };
      await p.evaluate((f) => {
        const k = "bc-models-shapes", m = JSON.parse(localStorage.getItem(k) || "{}"), d = (m.opening ?? m["plan:daily"] ?? {}).d;
        localStorage.setItem(k, JSON.stringify({ ...m, opening: { s: f.opening, d }, "plan:daily": { s: f.plan, d }, "score:daily": { s: "graded", d } }));
      }, forced);
      let release; gate = new Promise((r) => { release = r; });
      try {
        await open(); await settled(true);
        await p.locator('[data-testid="batcave-chart"] svg').first().waitFor({ timeout: 45000 }).catch(() => {}); // the model's own read has landed
        await p.waitForTimeout(700);
        const before = await read(), t = await p.evaluate(() => performance.now());
        release(); await settled(false); await p.waitForTimeout(700);
        const after = await read();
        const shift = await p.evaluate((from) => window.__roomShift.filter(([at]) => at >= from).reduce((a, [, v]) => a + v, 0), t);
        const kept = await p.evaluate(() => { const m = JSON.parse(localStorage.getItem("bc-models-shapes") || "{}"); return [m.opening?.s, m["plan:daily"]?.s, m["score:daily"]?.s]; });
        out.push({ ...forced, before, after, shift, kept });
      } finally { release(); }
    }
  } finally { await ctx.close(); }
  return out;
}
// The reads above over a server that resets every connection the second time it is used, as one closing an idle connection
// does: each must still be answered, with the fixed state asked for.
if (PARTS.has("D")) try {
  let resets = 0;
  const srv = createServer((q, s) => {
    if (!q.url.startsWith("/api/")) { s.setHeader("content-type", "text/html"); return s.end("<p>reads</p>"); }
    if (q.socket.usedOnce) { resets++; return q.socket.resetAndDestroy(); }
    q.socket.usedOnce = true;
    return s.end(q.url);
  });
  await new Promise((done) => srv.listen(0, "127.0.0.1", done));
  const ctx = await b.newContext();
  try {
    await ctx.route((u) => u.pathname === "/api/read", async (route) => { const u = new URL(route.request().url()); u.searchParams.set("demoState", "ok"); try { await passOn(route, u.href); } catch { /* counted as never answered */ } });
    const p = await ctx.newPage();
    await p.goto(`http://127.0.0.1:${srv.address().port}/`);
    const got = [];
    for (let i = 0; i < 6; i++) got.push(await p.evaluate((n) => Promise.race([fetch(`/api/read?n=${n}`).then((x) => x.text(), (e) => `failed: ${e.message}`), new Promise((x) => setTimeout(() => x("never answered"), 5000))]), i));
    const ok = resets > 0 && got.every((x, i) => x === `/api/read?n=${i}&demoState=ok`);
    console.log(`${ok ? "PASS" : "FAIL"} models card reads over reset connections: ${got.filter((x) => x.startsWith("/api/read")).length} of ${got.length} answered, ${resets} connections reset${ok ? "" : ` (${got.join(", ")})`}`);
    if (!ok) failed = true;
  } finally { await ctx.close(); srv.closeAllConnections(); srv.close(); }
} catch (e) { failed = true; console.log("FAIL models card reads over reset connections: " + String((e && e.message) || e).split("\n")[0]); }

// A reply that never comes: the opening re-read says "not read" with the reason once its 25 s are up, then asks again by
// itself (client/src/components/models/modelsReads.ts) and draws when the answer comes.
if (PARTS.has("D")) try {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  try {
    let asked = 0;
    await ctx.route((u) => u.pathname === "/api/models/opening-read", async (route) => { if (++asked > 1) await route.continue().catch(() => {}); });
    const p = await ctx.newPage();
    await p.goto(`${base}/#/`, { waitUntil: "load", timeout: 60000 });
    await gotoTab(p, "models");
    const card = p.locator('[data-testid="models-opening-read"]').first();
    await card.waitFor({ timeout: 60000 });
    const first = await card.getAttribute("data-state");
    await p.locator('[data-testid="models-opening-read"][data-state="unavailable"]').waitFor({ timeout: 35000 }).catch(() => {});
    const words = ((await card.textContent()) || "").replace(/\s+/g, " ").trim(), state = await card.getAttribute("data-state");
    if (state === "unavailable") await p.locator('[data-testid="models-opening-read"]:not([data-state="unavailable"]):not([data-state="loading"])').waitFor({ timeout: 45000 }).catch(() => {});
    const last = await card.getAttribute("data-state");
    const ok = first === "loading" && state === "unavailable" && /not read: no answer in 25 seconds/.test(words) && asked >= 2 && !["loading", "unavailable"].includes(last);
    console.log(`${ok ? "PASS" : "FAIL"} models opening re-read with no answer at 390px: ${first}, then ${state} ("${words.slice(0, 120)}"), then ${last}; asked ${asked} times`);
    if (!ok) failed = true;
  } finally { await ctx.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {}); await ctx.close(); }
} catch (e) { failed = true; console.log("FAIL models opening re-read with no answer at 390px: " + String((e && e.message) || e).split("\n")[0]); }

if (PARTS.has("D")) for (const width of [390, 820, 1280]) {
  try {
    for (const r of await roomKept(width)) {
      const want = [r.opening, r.plan, "graded"];
      const off = r.before.map((x, i) => (x && r.after[i] ? Math.abs(x.h - r.after[i].h) : Infinity));
      const ok = off.every((d) => d <= ROOM_PX) && r.shift <= ROOM_SHIFT && want.every((s, i) => r.before[i]?.shape === s && r.kept[i] === s);
      console.log(`${ok ? "PASS" : "FAIL"} models cards keep their room at ${width}px (opening ${r.opening}, plan ${r.plan}): ${ROOM_CARDS.map(([, id], i) => `${id} ${r.before[i]?.h ?? "absent"} -> ${r.after[i]?.h ?? "absent"} px (held as ${r.before[i]?.shape}, kept ${r.kept[i]})`).join("; ")}; page shift ${r.shift.toFixed(3)} (at most ${ROOM_PX} px and ${ROOM_SHIFT})`);
      if (!ok) failed = true;
    }
  } catch (e) { failed = true; console.log(`FAIL models cards keep their room at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); }
}

// The priced paths card (owner review, R-M3; server/pricedPaths.ts): the six symbols, each read or "not read" with why in
// the Details; the chart with today's candles and the three paths' ends apart and inside the card; at most 40 words on the
// face; a tap draws another symbol. And the model view's repeats folded, with one set of odds or none (shared/viewOdds.ts).
if (PARTS.has("D")) for (const width of [390, 820, 1440]) {
  const label = `models priced paths at ${width}px`;
  const ctx = await b.newContext({ viewport: { width, height: width < 768 ? 844 : 1000 }, isMobile: width < 1024, hasTouch: width < 1024, deviceScaleFactor: 1 });
  try {
    const p = await ctx.newPage();
    await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 4000 }).catch(() => {});
    await gotoTab(p, "models");
    const card = p.locator('[data-testid="stock-projection"]').first();
    await card.waitFor({ timeout: 60000 });
    await card.scrollIntoViewIfNeeded().catch(() => {});
    const drawn = (sym) => p.waitForFunction((s) => { const c = document.querySelector('[data-testid="stock-projection"]'); return c?.getAttribute("data-symbol") === s && c.getAttribute("data-state") !== "loading" && (c.getAttribute("data-state") !== "ok" || !!c.querySelector('[data-testid="stock-projection-chart"]')) && !/reading…/.test(c.querySelector('[data-testid="stock-projection-six"]')?.textContent || ""); }, sym, { timeout: 60000 }).catch(() => {});
    const measure = () => p.evaluate(() => {
      const c = document.querySelector('[data-testid="stock-projection"]'), cr = c.getBoundingClientRect();
      const words = [];
      const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) { const e = n.parentElement; if (!e || !n.textContent.trim() || e.closest('[data-word-budget="data"], svg, script, style, [aria-hidden="true"]') || !e.checkVisibility({ visibilityProperty: true })) continue; words.push(n.textContent); }
      const chart = c.querySelector('[data-testid="stock-projection-chart"]');
      const texts = chart ? Array.from(chart.querySelectorAll("text")).map((t) => ({ t: t.textContent, r: t.getBoundingClientRect(), px: parseFloat(getComputedStyle(t).fontSize) })) : [];
      const ends = texts.filter((x) => /^(Top 25%|Middle|Bottom 25%)$/.test(x.t));
      return { state: c.getAttribute("data-state"), text: words.join(" ").replace(/\s+/g, " ").trim(), candles: Number(chart?.getAttribute("data-candles") ?? 0), ends: ends.map((x) => x.t).join("/"),
        endsApart: ends.every((x, i) => i === 0 || x.r.top - ends[i - 1].r.top >= 24), out: texts.filter((x) => x.r.right > cr.right + 0.5 || x.r.left < cr.left - 0.5).map((x) => x.t), small: texts.filter((x) => x.px < 11).length,
        tiles: Array.from(c.querySelectorAll('[data-testid^="stock-projection-preset-"]')).map((t) => ({ n: t.getAttribute("data-testid").slice(24), s: t.getAttribute("data-state"), h: t.getBoundingClientRect().height })),
        overflowX: document.documentElement.scrollWidth - innerWidth };
    });
    await drawn("SPX");
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="stock-projection-chart"]')?.getAttribute("data-candles") ?? 0) > 0, null, { timeout: 20000 }).catch(() => {});
    const a = await measure();
    await shoot(p, card, `${OUT}/42-models-priced-paths-${width}.png`).catch(() => {});
    await p.locator('[data-testid="stock-projection-preset-VIX"]').click({ timeout: 5000 });
    await drawn("VIX");
    const v = await measure();
    await shoot(p, card, `${OUT}/42-models-priced-paths-vix-${width}.png`).catch(() => {});
    const vixWhy = v.state === "ok" || /VIX not read: \S/.test(v.text);
    const bad = [];
    if (a.tiles.map((t) => t.n).join() !== "SPX,SPY,QQQ,IWM,NDX,VIX") bad.push(`tiles ${a.tiles.map((t) => t.n).join()}`);
    if (a.tiles.some((t) => t.n !== "VIX" && t.s !== "ok")) bad.push(`not read: ${a.tiles.filter((t) => t.s !== "ok").map((t) => t.n).join()}`);
    if (a.tiles.some((t) => t.h < 44)) bad.push("a tile under 44 px");
    if (a.state !== "ok" || a.ends !== "Top 25%/Middle/Bottom 25%" || !a.endsApart || a.candles < 1) bad.push(`chart ${a.state}, ends ${a.ends}, apart ${a.endsApart}, candles ${a.candles}`);
    if (a.out.length || a.small) bad.push(`words outside the card ${a.out.join()}, under 11 px ${a.small}`);
    for (const [n, m] of [["SPX", a], ["VIX", v]]) { if (wordCount(m.text) > CARD_WORD_BUDGET) bad.push(`${n} face ${wordCount(m.text)} words`); if (/\b(buy|sell|take|will|target|bias)\b/i.test(m.text)) bad.push(`${n} banned word`); if (m.overflowX > 0) bad.push(`${n} sideways scroll ${m.overflowX}`); if (!/Priced paths, not forecasts/.test(m.text)) bad.push(`${n} does not say what the paths are`); }
    if (!vixWhy) bad.push("VIX neither read nor said why");
    console.log(`${bad.length ? "FAIL" : "PASS"} ${label}: SPX ${wordCount(a.text)} words, ${a.candles} candles; VIX ${v.state}, ${wordCount(v.text)} words${bad.length ? `; ${bad.join("; ")}` : ""}`);
    console.log(`  ${a.text}\n  ${v.text}`);
    if (bad.length) failed = true;
    const fold = await p.evaluate(() => { const d = document.querySelector('[data-testid="models-working"]'); return d ? { open: d.open, h: Math.round(d.getBoundingClientRect().height), rail: !!d.querySelector('[data-testid="models-levels-rail"]') } : null; });
    await p.locator('[data-testid="btn-horizon-quarterly"]').click({ timeout: 8000 });
    await p.waitForFunction(() => /3 months to/.test(document.querySelector('[data-testid="models-chart-title"]')?.textContent || "") || document.querySelector('[data-testid="models-chart-title"]')?.getAttribute("data-view") === "quarterly", null, { timeout: 45000 }).catch(() => {});
    await p.waitForTimeout(1500);
    const od = await p.evaluate(() => {
      const t = (s) => Array.from(document.querySelectorAll(s)).map((e) => (e.textContent || "").replace(/\s+/g, " ")).join(" | ");
      return { head: t('[data-testid="models-headline-odds"]'), chips: t('[data-testid^="close-chip-odds-"]'), chart: t('[data-testid^="batcave-chart-end-"]'), lines: t('[data-testid="models-scenarios"]'), why: t('[data-testid="batcave-chart-odds-why"]') };
    });
    // One rule: the headline says the odds are not read exactly when the chips, the lines and the chart print none.
    const none = /not read/.test(od.head);
    const pctIn = (s) => /\d%/.test(s.replace(/[+-]\d+(\.\d+)?%/g, ""));
    const oddsOk = !!od.head && [od.chips, od.lines].every((s) => none ? !pctIn(s) && /odds not read/.test(s) : pctIn(s)) && (none ? !/implied|hand-set/.test(od.chart) && /Odds not read/.test(od.why) : !od.why);
    const foldOk = !!fold && !fold.open && fold.h <= 60 && fold.rail;
    console.log(`${oddsOk && foldOk ? "PASS" : "FAIL"} models one odds rule and the fold at ${width}px, 3 Months: headline "${od.head.trim()}"; chips "${od.chips}"; repeats folded ${JSON.stringify(fold)}${oddsOk ? "" : ` ${JSON.stringify(od)}`}`);
    if (!oddsOk || !foldOk) failed = true;
    // Both charts of the 3 Months view drawn at the page's own size. (One picture of the whole view needs a window over 4,000
    // px tall, and at 390 px the charts came out black in it while the page drew them: run 51000604778. So a phone's are taken
    // one by one, and a blank one fails.) At 390 px the 13-week picture then came out blank once more (run 52221174057): one flat
    // colour, the page's background, with not even the model view's own drawn, within about a second of the view's board read landing above it and moving
    // the page. So each picture waits for the chart's lines and for the board's cards, a failed picture is named apart from a
    // blank chart (chart-picture.mjs), and how far the chart moved while the board landed is printed.
    const topOf = () => p.evaluate(() => { const c = document.querySelector('[data-testid="weekly-trajectory-chart"]'); return c ? Math.round(c.getBoundingClientRect().top + scrollY) : null; });
    const reading = () => p.evaluate(() => Array.from(document.querySelectorAll('[data-board-card="quarterly"]')).filter((c) => c.getAttribute("data-state") === "loading").length);
    const cardsReading = await reading(), topReading = await topOf();
    await p.waitForFunction(() => { const c = Array.from(document.querySelectorAll('[data-board-card="quarterly"]')); return c.length >= 6 && c.every((x) => x.getAttribute("data-state") !== "loading"); }, null, { timeout: 30000 })
      .catch(() => { failed = true; console.log(`FAIL models 3 Months board cards still reading after 30 s at ${width}px`); });
    console.log(`NOTE models 3 Months board at ${width}px: ${cardsReading} cards reading when first looked at; the 13-week chart moved ${topReading == null ? "n/a" : (await topOf()) - topReading} px as they were drawn`);
    const charts = [];
    // Each chart's own lines: the model's routes (or its plain paths), the 13-week chart's curves; never an icon or a marker.
    for (const [name, id, lineSel] of [["model", "batcave-chart", '[data-testid="batcave-chart-route-leg"], [data-testid="batcave-chart-route-path"]'], ["13-week", "weekly-trajectory-chart", ".recharts-line-curve[d]"]]) {
      const el = p.locator(`[data-testid="${id}"]`).first();
      const count = () => p.evaluate(([i, l]) => Array.from(document.querySelector(`[data-testid="${i}"]`)?.querySelectorAll(l) ?? []).filter((e) => (e.getAttribute("d") || "").length > 8 || (e.tagName === "line" && Math.hypot(e.getAttribute("x2") - e.getAttribute("x1"), e.getAttribute("y2") - e.getAttribute("y1")) > 1)).length, [id, lineSel]);
      await p.waitForFunction(([i, l]) => Array.from(document.querySelector(`[data-testid="${i}"]`)?.querySelectorAll(l) ?? []).filter((e) => (e.getAttribute("d") || "").length > 8 || (e.tagName === "line" && Math.hypot(e.getAttribute("x2") - e.getAttribute("x1"), e.getAttribute("y2") - e.getAttribute("y1")) > 1)).length >= 3, [id, lineSel], { timeout: 15000 }).catch(() => {});
      await el.scrollIntoViewIfNeeded({ timeout: 8000 }).catch(() => {});
      await p.waitForTimeout(500);
      const box = await el.boundingBox().catch(() => null), lines = await count();
      const take = async (suffix) => {
        let shotError = null;
        const png = await el.screenshot({ path: `${OUT}/42-models-3m-${name}-chart-${width}${suffix}.png`, animations: "disabled" }).catch((e) => { shotError = String((e && e.message) || e).split("\n")[0]; return null; });
        const after = await el.boundingBox().catch(() => null);
        return { h: box?.height ?? 0, lines, shotError, lit: png ? litShare(png, 0, Math.floor(box?.height ?? 0)).share : 0, flat: !!png && litShare(png, 0, 1).flat, movedPx: box && after ? Math.abs(after.y - box.y) : 0 };
      };
      const r = chartPicture(await take(""));
      charts.push({ name, ...r });
      // The first picture decides. A second one, a second later, only says whether the chart came back.
      if (!r.ok) { await p.waitForTimeout(1000); console.log(`  ${name} chart again after 1 s: ${chartPicture(await take("-again")).words}`); }
    }
    const drawnOk = charts.every((x) => x.ok);
    console.log(`${drawnOk ? "PASS" : "FAIL"} models 3 Months charts drawn at ${width}px: ${charts.map((x) => `${x.name} ${x.words}`).join("; ")} (at least 1%)`);
    if (!drawnOk) failed = true;
    if (width >= 820) await shoot(p, p.locator('[data-testid="batcave-model-view"]').first(), `${OUT}/42-models-view-${width}.png`).catch(() => {});
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
  finally { await ctx.close(); }
}

// ── Part E: the Alerts sheet (owner, 2026-12-12) ───────────────────────────
// Opened from the bell on the sample edition. Each face marked data-alert-card (the rules card, the push row, each
// alert card, the held-back box) is counted on its own with Details closed, as Parts C to D count cards. The house
// rule on alert words (shared/levelAlertWords.ts ALERT_BANNED, kept in step here) is applied to every word in the
// sheet, open and closed. Screenshots: the sheet at the top and scrolled to the end, and the picker.
const ALERTS_BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|sold|take|takes|taking|took|will|won't|should|hurry|urgent|streaks?|miss|act now|last chance|opportunity|profit|guaranteed?)\b/i;
async function alertsSheet(vp) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const out = { width: vp.width };
  try {
    await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await p.locator('[data-testid="button-alerts"]').first().click({ timeout: 15000 });
    const sheet = p.locator('[data-testid="alerts-sheet"]');
    await sheet.waitFor({ timeout: 15000 });
    await p.waitForFunction(() => { const t = document.querySelector('[data-testid="alerts-count"]')?.textContent || ""; return /^Sent \d/.test(t) || t === "Not read"; }, null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(900); // the slide-in animation
    const m = await sheet.evaluate((el) => {
      const shown = (x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof x.checkVisibility !== "function" || x.checkVisibility({ visibilityProperty: true })); };
      const textOf = (root) => {
        const parts = [];
        const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) {
          const e = n.parentElement;
          if (!e || !n.textContent.trim() || e.closest('[data-word-budget="data"], svg, script, style, [aria-hidden="true"], .sr-only') || !shown(e)) continue;
          parts.push(n.textContent);
        }
        return parts.join(" ").replace(/\s+/g, " ").trim();
      };
      const cards = Array.from(el.querySelectorAll("[data-alert-card]")).map((c) => ({ kind: c.getAttribute("data-alert-card"), text: textOf(c), right: Math.round(c.getBoundingClientRect().right) }));
      // Starved text: an element under 80 px wide holding more than 3 words (shared/phoneLayout.ts isStarvedText).
      const texts = [];
      for (const x of Array.from(el.querySelectorAll("*"))) {
        if (!shown(x) || x.closest("svg")) continue;
        const own = Array.from(x.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").trim();
        if (own) texts.push({ width: x.getBoundingClientRect().width, text: own });
      }
      const floor = innerWidth < 1024 ? 44 : 24;
      const small = Array.from(el.querySelectorAll("button, a, select")).filter(shown).map((x) => ({ t: (x.textContent || x.getAttribute("aria-label") || "").trim().slice(0, 30), h: Math.round(x.getBoundingClientRect().height) })).filter((x) => x.h < floor);
      const r = el.getBoundingClientRect();
      return {
        cards, texts, small, all: textOf(el), left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth,
        sheetOverflowX: el.scrollWidth - el.clientWidth, docOverflowX: document.documentElement.scrollWidth - innerWidth,
        count: el.querySelector('[data-testid="alerts-count"]')?.textContent || "",
        pushState: el.querySelector('[data-testid="alerts-push"]')?.getAttribute("data-push-state") || "",
        pushLine: el.querySelector('[data-testid="alerts-push-line"]')?.textContent || "",
        held: el.querySelector('[data-testid="alerts-held"]')?.textContent || "",
        chips: el.querySelectorAll('[data-testid="alerts-chips"] > span').length,
        sent: el.querySelectorAll('[data-alert-card="sent"]').length,
      };
    });
    Object.assign(out, m);
    out.starved = m.texts.filter((t) => isStarvedText(t.width, t.text)).map((t) => `${Math.round(t.width)}px "${t.text.slice(0, 40)}"`);
    delete out.texts;
    await sheet.screenshot({ path: `${OUT}/30-alerts-${vp.width}.png` }).catch(() => {});
    // Every Details and the held list opened: the words behind them follow the house rule too.
    for (const sel of ['[data-testid="alert-card-details-toggle"]', '[data-testid="alerts-held-toggle"]', '[data-testid="alerts-desk-toggle"]']) {
      for (const btn of await sheet.locator(sel).all()) await btn.click({ timeout: 3000 }).catch(() => {});
    }
    await p.waitForTimeout(300);
    out.allOpen = await sheet.evaluate((el) => el.innerText.replace(/\s+/g, " "));
    await sheet.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await p.waitForTimeout(300);
    await sheet.screenshot({ path: `${OUT}/30-alerts-${vp.width}-end.png` }).catch(() => {});
    // The picker.
    await sheet.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await p.locator('[data-testid="alerts-choose"]').click({ timeout: 5000 });
    await p.locator('[data-testid="alerts-picker"]').waitFor({ timeout: 10000 });
    await sheet.evaluate((el) => { el.scrollTop = 0; });
    await p.waitForTimeout(300);
    out.picker = await sheet.evaluate((el) => ({
      levels: el.querySelectorAll('[data-testid^="picker-level-"]').length,
      events: el.querySelectorAll('[data-testid^="picker-event-"]').length,
      limit: el.querySelector('[data-testid="picker-limit"]')?.textContent || "",
      from: el.querySelector('[data-testid="picker-from"]')?.selectedOptions?.[0]?.textContent || "",
      to: el.querySelector('[data-testid="picker-to"]')?.selectedOptions?.[0]?.textContent || "",
      small: Array.from(el.querySelectorAll('[data-testid="alerts-picker"] button, [data-testid="alerts-picker"] select')).map((x) => Math.round(x.getBoundingClientRect().height)).filter((h) => h < (innerWidth < 1024 ? 44 : 24)).length,
      overflowX: el.scrollWidth - el.clientWidth,
      text: el.innerText.replace(/\s+/g, " "),
    }));
    await sheet.screenshot({ path: `${OUT}/30-alerts-${vp.width}-picker.png` }).catch(() => {});
    // A save on the read-only demo must say it was not saved, never pass silently.
    await p.locator('[data-testid="picker-level-magnet"]').click({ timeout: 5000 });
    await p.locator('[data-testid="picker-save"]').click({ timeout: 5000 });
    await p.locator('[data-testid="picker-error"]').waitFor({ timeout: 10000 }).catch(() => {});
    out.saveError = await p.locator('[data-testid="picker-error"]').textContent().catch(() => "");
    await sheet.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await sheet.screenshot({ path: `${OUT}/30-alerts-${vp.width}-picker-end.png` }).catch(() => {});
  } catch (e) {
    out.error = String((e && e.message) || e).split("\n")[0];
    await p.screenshot({ path: `${OUT}/30-alerts-${vp.width}-error.png`, fullPage: true }).catch(() => {});
  }
  await closeCtx(ctx);
  return out;
}
const alertRows = [];
if (PARTS.has("E")) try {
  for (const vp of [{ width: 390, height: 844 }, { width: 1232, height: 800 }]) {
    const r = await alertsSheet(vp);
    alertRows.push({ ...r, all: (r.all || "").slice(0, 2000), allOpen: (r.allOpen || "").slice(0, 4000) });
    const gate = vp.width === 390;
    const over = (r.cards || []).filter((c) => wordCount(c.text) > CARD_WORD_BUDGET);
    const okWords = !r.error && (r.cards || []).length >= 5 && over.length === 0;
    console.log(`${okWords ? "PASS" : gate ? "FAIL" : "INFO"} alerts sheet words at ${vp.width}px, word budget ${CARD_WORD_BUDGET}, Details closed: ${(r.cards || []).map((c) => `${c.kind} ${wordCount(c.text)}`).join(", ") || "no cards"}${r.error ? `, error ${r.error}` : ""}`);
    for (const c of r.cards || []) console.log(`  [alerts ${c.kind}] ${c.text.slice(0, 240)}`);
    if (gate && !okWords) failed = true;
    const banned = [...new Set(((r.allOpen || "") + " " + (r.all || "") + " " + (r.picker?.text || "")).match(new RegExp(ALERTS_BANNED.source, "gi")) || [])];
    const okText = !r.error && /^Sent \d+ of \d+ (today|on [A-Z][a-z]{2} \d{1,2}, \d{4})$/.test(r.count) && r.sent >= 3 && /^Held back · \d+/.test(r.held) && r.chips >= 6
      && r.pushState === "browser" && r.pushLine.includes("Push works in the iPhone app.") && ["APNS_KEY_P8", "APNS_KEY_ID", "APNS_TEAM_ID", "APNS_BUNDLE_ID"].every((n) => r.pushLine.includes(n)) && banned.length === 0;
    console.log(`${okText ? "PASS" : gate ? "FAIL" : "INFO"} alerts sheet text at ${vp.width}px: count "${r.count}", ${r.sent} sent cards, held "${(r.held || "").slice(0, 60)}", ${r.chips} chips, push ${r.pushState} "${(r.pushLine || "").slice(0, 160)}", words the house rule keeps out ${JSON.stringify(banned)}`);
    if (gate && !okText) failed = true;
    const okLayout = !r.error && r.left >= 0 && r.right <= r.vw + 1 && r.sheetOverflowX <= 0 && r.docOverflowX <= 0 && (r.small || []).length === 0 && (r.starved || []).length === 0 && (r.cards || []).every((c) => c.right <= r.vw + 1);
    console.log(`${okLayout ? "PASS" : gate ? "FAIL" : "INFO"} alerts sheet layout at ${vp.width}px: sheet ${r.left}-${r.right} (screen ${r.vw}), sideways scroll ${r.sheetOverflowX} in the sheet and ${r.docOverflowX} on the page, under ${vp.width < 1024 ? 44 : 24} px ${JSON.stringify(r.small ?? [])}, starved ${JSON.stringify(r.starved ?? [])}`);
    if (gate && !okLayout) failed = true;
    const pk = r.picker || {};
    const okPicker = !r.error && pk.levels === 6 && pk.events === 3 && /^\d+$/.test(pk.limit || "") && /AM|PM/.test(pk.from || "") && /AM|PM/.test(pk.to || "") && pk.small === 0 && pk.overflowX <= 0 && /^Not saved: /.test(r.saveError || "");
    console.log(`${okPicker ? "PASS" : gate ? "FAIL" : "INFO"} alerts picker at ${vp.width}px: ${pk.levels ?? "?"} levels, ${pk.events ?? "?"} events, limit ${pk.limit ?? "?"}, hours ${pk.from ?? "?"} to ${pk.to ?? "?"}, controls under the floor ${pk.small ?? "?"}, sideways scroll ${pk.overflowX ?? "?"}, save on the read-only demo "${(r.saveError || "").slice(0, 120)}"`);
    if (gate && !okPicker) failed = true;
  }
} catch (e) { failed = true; console.log("FAIL alerts sheet: " + String((e && e.message) || e).split("\n")[0]); }
if (PARTS.has("E")) writeFileSync(`${OUT}/30-alerts.json`, JSON.stringify(alertRows, null, 1));
// ── Part F: the Models Game plan, the plan scorecard and the paste box (owner, 2026-12-13) ──────────────────────
// The Game plan card on each view (shared/gamePlan.ts) at 390 px with its Details closed: the face at most
// CARD_WORD_BUDGET (40) words and the ladders part (data-word-budget="ladders") at most 20, in the sample server's
// own reply for every view and in each state from the demo edition's fixed examples (/api/models/game-plan?demoState=),
// passed in place of the card's reply; no banned word; Copy for AI holding the card. The "Plans vs outcome" card
// (shared/planScorecard.ts) with the sample scorecard (/api/models/plan-scorecard?demoState=sample): at most 40 words
// with the paste box closed, the latest week side by side with its marks drawn. The paste box: his example typed in,
// "Read it" shows what was read in the app's words, "Save" answers the demo's read-only refusal, and Edit from the
// Details opens the form with the plan's text. Screenshots: SCAN_OUT/29-models-plan-*, 29-models-scorecard-*,
// 29-models-paste-*.
const PLAN_BANNED = /\b(buy|buys|buying|sell|sells|selling|take|takes|taking|will|target|targets|bias|respect|respects)\b/i;
const SPECTR_TEXT = `SPECTR SPX WEEKLY GAME PLAN · DEC 14–18
Friday close 7,066 · VIX 23.25
Bias: higher into Friday. Low most likely Monday near 7,023, high most likely Friday near 7,212.
Hold: 7,023
Target: 7,212
Weekly close: 7,187 if 7,023 holds, 6,883 if it doesn't
Breakout: weekly close above 7,195 opens 7,272
Breakdown: daily close below 6,883 opens 6,821
Upside: 7,098 → 7,128 → 7,171 → 7,212 → 7,238 → 7,272 → 7,300
Downside: 7,000 → 6,975 → 6,883 → 6,857 → 6,821 → 6,775 → 6,752
Expected range: 6,950–7,203 (50% odds) · 6,848–7,291 (25% odds)
Friday opex: put wall 7,000 · call wall 7,400 · max pain 7,350
Dealers are short this week. Hedging flows can speed up moves both ways, so respect the hold line.`;
const planRows = {};
async function planPage(vp, { view, planState = null, sample = false }) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  if (planState) await guardRoute(ctx, (u) => u.pathname === "/api/models/game-plan" && !u.searchParams.has("demoState"), async (route, request) => {
    const v = new URL(request.url()).searchParams.get("view") || view;
    await passOn(route, `${base}/api/models/game-plan?view=${v}&demoState=${planState}`);
  });
  if (sample) await guardRoute(ctx, (u) => u.pathname === "/api/models/plan-scorecard" && !u.searchParams.has("demoState"), async (route, request) => {
    const v = new URL(request.url()).searchParams.get("view") || view;
    await passOn(route, `${base}/api/models/plan-scorecard?view=${v}&demoState=sample`);
  });
  const p = await ctx.newPage();
  await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "models");
  await p.locator(`[data-testid="btn-horizon-${view}"]`).first().click({ timeout: 15000 }).catch(() => {});
  const card = p.locator('[data-testid="models-game-plan"]').first();
  await card.waitFor({ timeout: 60000 });
  await p.waitForFunction((v) => { const c = document.querySelector('[data-testid="models-game-plan"]'); return c && c.getAttribute("data-view") === v && !/^(loading)$/.test(c.getAttribute("data-state") || ""); }, view, { timeout: 90000 }).catch(() => {});
  await p.waitForTimeout(1500);
  return { ctx, p, card };
}
async function cardWords(p, testid) {
  return p.evaluate((tid) => {
    const c = document.querySelector(`[data-testid="${tid}"]`);
    if (!c) return null;
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
    const face = [], ladders = [];
    const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim()) continue;
      if (el.closest('svg, canvas, script, style, [aria-hidden="true"]')) continue;
      if (!shown(el)) continue;
      (el.closest('[data-word-budget="ladders"]') ? ladders : face).push(n.textContent);
    }
    return {
      face: face.join(" ").replace(/\s+/g, " ").trim(), ladders: ladders.join(" ").replace(/\s+/g, " ").trim(),
      state: c.getAttribute("data-state"), view: c.getAttribute("data-view"), fixture: c.getAttribute("data-fixture"),
      detailsOpen: c.querySelectorAll('[data-testid^="card-details-"][data-open="1"]').length, hasDetails: c.querySelectorAll('[data-testid^="card-details-toggle-"]').length,
      marks: c.querySelectorAll("svg[data-mark]").length, overflowX: document.documentElement.scrollWidth - innerWidth,
    };
  }, testid);
}
async function copyForAi(p) {
  const btn = p.locator('[data-testid="ai-context-copy-models"]').first();
  if (!(await btn.count().catch(() => 0))) return null;
  await btn.click({ timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(800);
  return p.evaluate(() => { const el = document.querySelector('[data-testid="ai-context-copy-models"]'); return el ? { text: el.getAttribute("data-ai-copied"), path: el.getAttribute("data-ai-path") } : null; }).catch(() => null);
}
const PLAN_CASES = [
  ...["daily", "weekly", "monthly", "quarterly"].map((view) => ({ view, planState: null, widths: [390] })),
  ...["ok", "partial", "last_session", "closed", "stale", "not_read"].map((s) => ({ view: "weekly", planState: s, widths: s === "ok" ? [390, 1232] : [390] })),
  { view: "daily", planState: "last_session", widths: [390] },
];
if (PARTS.has("F")) for (const c of PLAN_CASES) for (const width of c.widths) {
  const label = `models game plan at ${width}px (${c.view}, ${c.planState ?? "sample"})`;
  try {
    const { ctx, p, card } = await planPage({ width, height: width < 768 ? 844 : 900 }, { view: c.view, planState: c.planState });
    const m = await cardWords(p, "models-game-plan");
    const fw = wordCount(m.face), lw = wordCount(m.ladders);
    const want = c.planState ?? null;
    const ok = m && fw <= CARD_WORD_BUDGET && lw <= 20 && m.detailsOpen === 0 && m.hasDetails >= 1 && m.overflowX <= 0 && m.view === c.view && (want == null || m.state === want) && !PLAN_BANNED.test(`${m.face} ${m.ladders}`);
    await shoot(p, card, `${OUT}/29-models-plan-${c.view}-${c.planState ?? "sample"}-${width}.png`).catch(() => {});
    planRows[`${width}-${c.view}-${c.planState ?? "sample"}`] = { ...m, words: fw, ladderWords: lw };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: face ${fw} words (headroom ${CARD_WORD_BUDGET - fw}), ladders ${lw} words, state ${m.state}${want ? ` (want ${want})` : ""}, view ${m.view}, Details open ${m.detailsOpen}, overflowX ${m.overflowX}`);
    console.log(`  ${m.face.slice(0, 420)}`);
    console.log(`  ladders: ${m.ladders.slice(0, 200)}`);
    if (!ok) failed = true;
    if (width === 390 && c.view === "weekly" && c.planState === "ok") {
      const copy = await copyForAi(p);
      const t = copy?.text || "";
      // Only the Game plan's own section is checked for the house words (the tab's other cards are not this card).
      const sec = (t.split(/\n(?=## )/).find((x) => x.startsWith("## Game plan (Week)")) || "");
      const okC = sec.length > 0 && /Odds bands, option-priced/.test(sec) && /No conditional close/.test(sec) && !PLAN_BANNED.test(sec) && (copy?.path === "clipboard" || copy?.path === "copy-command");
      console.log(`${okC ? "PASS" : "FAIL"} models game plan Copy for AI at 390px: ${t.length} characters, copied by ${copy?.path ?? "nothing"}`);
      if (!okC) failed = true;
      writeFileSync(`${OUT}/29-models-plan-ai-context.txt`, t);
    }
    await ctx.close();
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
}
// The scorecard, the sample: the latest week side by side.
if (PARTS.has("F")) for (const width of [390, 1232]) {
  const label = `models plan scorecard at ${width}px (sample)`;
  try {
    const { ctx, p } = await planPage({ width, height: width < 768 ? 844 : 900 }, { view: "weekly", planState: "ok", sample: true });
    const card = p.locator('[data-testid="models-plan-scorecard"]').first();
    await card.waitFor({ timeout: 60000 });
    await p.waitForFunction(() => { const c = document.querySelector('[data-testid="models-plan-scorecard"]'); return c && c.getAttribute("data-fixture") === "sample"; }, null, { timeout: 45000 }).catch(() => {});
    const m = await cardWords(p, "models-plan-scorecard");
    const w = wordCount(m.face);
    const names = await p.locator('[data-testid="scorecard-name"]').allInnerTexts().catch(() => []);
    const ok = w <= CARD_WORD_BUDGET && m.detailsOpen === 0 && m.hasDetails >= 1 && m.overflowX <= 0 && m.marks >= 4 && names.join(",").toUpperCase() === "OURS,SPECTR" && /Hold held, all weeks: \d+\/\d+ · \d+\/\d+/.test(m.face) && !PLAN_BANNED.test(m.face);
    await shoot(p, card, `${OUT}/29-models-scorecard-${width}.png`).catch(() => {});
    planRows[`${width}-scorecard`] = { ...m, words: w, names };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${w} words (headroom ${CARD_WORD_BUDGET - w}), columns ${names.join(" | ")}, marks drawn ${m.marks}, Details open ${m.detailsOpen}, overflowX ${m.overflowX}`);
    console.log(`  ${m.face.slice(0, 420)}`);
    if (!ok) failed = true;
    if (width === 390) {
      // The Details: every past week and the pasted plans with Edit and Delete.
      await p.locator('[data-testid="card-details-toggle-models-plan-scorecard-weekly"]').click({ timeout: 5000 });
      await p.waitForTimeout(500);
      const det = await p.evaluate(() => {
        const d = document.querySelector('[data-testid="card-details-body-models-plan-scorecard-weekly"]');
        return { text: d ? (d.textContent || "").replace(/\s+/g, " ") : "", edits: document.querySelectorAll('[data-testid^="outside-plan-edit-"]').length, deletes: document.querySelectorAll('[data-testid^="outside-plan-delete-"]').length };
      });
      await shoot(p, card, `${OUT}/29-models-scorecard-details-390.png`).catch(() => {});
      const okD = /Week of Dec 7–11, 2026: high/.test(det.text) && det.edits >= 1 && det.deletes >= 1 && !PLAN_BANNED.test(det.text) && !/respect the hold line/.test(det.text);
      console.log(`${okD ? "PASS" : "FAIL"} models plan scorecard Details at 390px: ${det.text.length} characters, ${det.edits} Edit and ${det.deletes} Delete buttons`);
      if (!okD) failed = true;
      // Edit opens the form with the plan's own text.
      await p.locator('[data-testid^="outside-plan-edit-"]').first().click({ timeout: 5000 });
      const ta = p.locator('[data-testid="outside-plan-text"]').first();
      await ta.waitFor({ timeout: 10000 });
      const val = await ta.inputValue();
      const src = await p.locator('[data-testid="outside-plan-source"]').first().inputValue();
      const okE = /Hold: 7,023/.test(val) && src === "SPECTR";
      console.log(`${okE ? "PASS" : "FAIL"} models outside plan edit at 390px: the form opened with ${val.length} characters of text, source ${src}`);
      if (!okE) failed = true;
      await p.locator('[data-testid="outside-plan-cancel"]').click({ timeout: 5000 }).catch(() => {});
    }
    await ctx.close();
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
}
// The paste box: type, read, confirm, save (the demo refuses the save: read-only).
if (PARTS.has("F")) try {
  const label = "models outside plan paste at 390px";
  const { ctx, p } = await planPage({ width: 390, height: 844 }, { view: "weekly" });
  const card = p.locator('[data-testid="models-plan-scorecard"]').first();
  await card.waitFor({ timeout: 60000 });
  await p.locator('[data-testid="outside-plan-open"]').click({ timeout: 10000 });
  await p.locator('[data-testid="outside-plan-source"]').fill("SPECTR");
  await p.locator('[data-testid="outside-plan-text"]').fill(SPECTR_TEXT);
  await shoot(p, card, `${OUT}/29-models-paste-1-typed-390.png`).catch(() => {});
  await p.locator('[data-testid="outside-plan-read"]').click({ timeout: 5000 });
  const parsed = p.locator('[data-testid="outside-plan-parsed"]').first();
  await parsed.waitFor({ timeout: 20000 });
  const lines = await parsed.locator("li").allInnerTexts();
  const head = await parsed.locator("p").first().innerText();
  const okRead = (await parsed.getAttribute("data-ok")) === "1" && lines.includes("Hold line 7,023") && lines.includes("Range 6,950 to 7,203 (stated odds 50%)") && lines.includes("Breakout 7,195 (weekly close), next 7,272") && /week of Dec 14–18, 2026/.test(head) && !lines.some((l) => PLAN_BANNED.test(l));
  await shoot(p, card, `${OUT}/29-models-paste-2-read-390.png`).catch(() => {});
  console.log(`${okRead ? "PASS" : "FAIL"} ${label}: read ${lines.length} lines (${head}); ${lines.slice(0, 6).join(" | ")}`);
  if (!okRead) failed = true;
  await p.locator('[data-testid="outside-plan-save"]').click({ timeout: 5000 });
  const msg = p.locator('[data-testid="outside-plan-message"]').first();
  await msg.waitFor({ timeout: 15000 });
  const said = await msg.innerText();
  const okSave = /^Not saved: .*read-only demo/i.test(said);
  await shoot(p, card, `${OUT}/29-models-paste-3-save-390.png`).catch(() => {});
  console.log(`${okSave ? "PASS" : "FAIL"} models outside plan save at 390px (demo refuses writes): "${said}"`);
  if (!okSave) failed = true;
  const ow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(`${ow <= 0 ? "PASS" : "FAIL"} models outside plan form inside the screen at 390px: overflowX ${ow}`);
  if (ow > 0) failed = true;
  await ctx.close();
} catch (e) { failed = true; console.log("FAIL models outside plan paste at 390px: " + String((e && e.message) || e).split("\n")[0]); }
if (PARTS.has("F")) writeFileSync(`${OUT}/29-models-plan-words.json`, JSON.stringify(planRows, null, 1));
// ── Part H: Heatseeker in the session, 390 px, CPU 4x slower ──────────────
// In the session the sample market moves every poll, so every poll draws the tab again; on 2026-12-08 (CI in market
// hours) a tab click took 11 to 20 s and "liquid glass tab heatseeker/tradedesk could not be clicked in 8 s" failed
// the bare-text shard, while runs outside the session passed. This part puts the sample server in the session at any
// hour (BATCAVE_DEMO_CLOCK, server/demoClock.ts; this shard's server is started with it) and moves the page's clock
// by the same offset (GET /api/demo/clock), so the page polls at the session's pace. The tracker goes through
// routeLiveTracker at its full width (80 rows): the server's own stream when it streams, else the fixture.
// At 390 x 844 with the CPU 4x slower (CDP Emulation.setCPUThrottlingRate), Heatseeker with every section closed and
// then every section open (as an owner who opened them once sees it; QuickDetails remembers):
//   - long-task time (PerformanceObserver "longtask") over HEAT_PERF.windowMs (30 s). Gates, every section open: at the
//     top of the tab under HEAT_PERF.longTaskMs, and scrolled to the live section (Depth · Skew · Flow and the tracker on
//     screen) under HEAT_PERF.liveLongTaskMs; in each window at least 3 map polls answered and the main thread busy for
//     less than the window (a page that froze reported almost no long tasks: the observer itself was starved). With
//     every section closed it is reported.
//   - tab clicks Heatseeker -> Trade Desk (gate: click done and Trade Desk drawn under HEAT_PERF.clickMs, every cycle)
//     and back to Heatseeker (gate: drawn under HEAT_PERF.backClickMs, every cycle; taken apart in the hook page);
//   - renders per poll, by card ([data-card]), from React's commit hook in a second, instrumented page (reported).
// The budgets, from the runs of 2026-12-13 (feat/heatseeker-perf, CI runners): before the fix, every section open,
// 31.3 s of long tasks in 30 s at the top, the page frozen scrolled to the live section (1 poll answered in 30 s), and
// tab clicks of 7.8 to 24.0 s; after it, 1.7 to 3.8 s at the top, 4.0 to 14.9 s scrolled, clicks 0.28 to 1.27 s. The
// top budget (8 s) leaves about 2x over the worst run after the fix; the scrolled one (24 s) about 1.6x, with the polls
// and main-thread checks catching a frozen page as before; the click budget is the one asked for (2 s). The click back to Heatseeker was 3.3 to 3.6 s after the first fixes
// and 1.0 to 2.8 s after the grid's two passes (2026-12-13): its budget, 6 s, is about 2x the worst. What is left scrolled is mostly the liquid glass rules in index.css:
// with their 14 :has() rules taken out of the page the same window costs 0.8 to 2.1 s (printed as a diagnostic).
// 2026-12-13, the glass without :has() (index.css reads data-bc-holds, lib/glassCardMarks.ts; feat/glass-has-rewrite).
// Four runs before it (main and its branches): top 1.2 to 3.1 s, scrolled 5.6 to 14.2 s (style 4.6 to 12.0 s of it),
// click to Trade Desk 0.44 to 0.79 s, click back 1.45 to 2.92 s. Four runs with it: top 0.9 to 2.0 s, scrolled 1.2 to
// 4.2 s (style 0.6 to 2.1 s), click to Trade Desk 0.45 to 0.67 s, click back 1.43 to 2.95 s. So the scrolled budget
// comes down from 24 s to 10 s (about 2.4x the slowest run with it) and the top one from 8 s to 6 s (about 3x). The
// click back did not change: it is React mounting the tab again, not the style rules, and a slow runner still takes
// 2.8 to 2.95 s for it, so its budget stays at 6 s. The page's style sheets must hold no :has() rule (gated below).
const HEAT_PERF = { width: 390, height: 844, cpu: 4, windowMs: 30_000, clickMs: 2_000, backClickMs: 6_000, longTaskMs: 6_000, liveLongTaskMs: 10_000, cycles: 3 };
const HEAT_SECTIONS = ["heat-levels", "heat-live", "heat-profiles", "heat-forward"];

// In the page, before its scripts: "now" moved by the sample server's offset (Date.now() and new Date() only).
function shiftPageClock(off) {
  const Real = Date;
  function D(...a) { if (!new.target) return new Real(Real.now() + off).toString(); return a.length ? new Real(...a) : new Real(Real.now() + off); }
  D.prototype = Real.prototype; D.now = () => Real.now() + off; D.parse = Real.parse; D.UTC = Real.UTC;
  window.Date = D;
}
function longTaskLog() {
  window.__lt = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true }); } catch { /* no longtask entries in this browser */ }
}
// React's commit hook (the one React DevTools uses; react-dom calls it in production builds too). For each commit, the
// components that rendered, by the card ([data-card]) or section they sit in. Only fibers React worked on this commit
// are walked: a fiber is new this commit when its other copy was current more recently than it (stamps by commit).
function reactCommitHook() {
  const stamp = new WeakMap();
  let n = 0;
  window.__commits = [];
  window.__commitOn = false;
  const COMP = new Set([0, 1, 2, 11, 14, 15]);
  const regionOf = (f, cur) => {
    if (f.tag !== 5) return cur;
    const pr = f.memoizedProps || {};
    if (pr["data-card"]) return pr["data-card"];
    const id = pr["data-testid"];
    if (typeof id === "string" && /^(quick-details-heat|heatseeker-(header|ticker-picker|expiry-picker)|odte-forward)/.test(id)) return id;
    if (pr.role === "tabpanel" && typeof pr.id === "string") return "tab:" + pr.id.replace(/^.*-content-/, "");
    return cur;
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    isDisabled: false, supportsFiber: true, renderers: new Map(),
    inject(r) { const id = this.renderers.size + 1; this.renderers.set(id, r); return id; },
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, checkDCE() {},
    onCommitFiberRoot(_id, root) {
      n++;
      const t = performance.now();
      const counts = {}, names = {};
      let comps = 0, hosts = 0;
      const stack = [[root.current, "shell"]];
      while (stack.length) {
        const [f, reg0] = stack.pop();
        const s = stamp.get(f), sa = f.alternate ? stamp.get(f.alternate) : undefined;
        const fresh = s === undefined || (sa !== undefined && sa > s);
        if (!fresh) continue;
        stamp.set(f, n);
        const reg = regionOf(f, reg0);
        if (COMP.has(f.tag) && (!f.alternate || (f.flags & 1))) {
          comps++; counts[reg] = (counts[reg] || 0) + 1;
          const ty = f.type && (f.type.type || f.type.render || f.type);
          const nm = (f.type && f.type.displayName) || (ty && (ty.displayName || ty.name)) || "?";
          names[nm] = (names[nm] || 0) + 1;
        } else if (f.tag === 5 || f.tag === 6) hosts++;
        for (let c = f.child; c; c = c.sibling) stack.push([c, reg]);
      }
      if (window.__commitOn) window.__commits.push({ t, walk: performance.now() - t, comps, hosts, counts, names });
    },
  };
  // Each forced measure (getBoundingClientRect, getTotalLength, getComputedStyle) timed, by the script line that called it.
  window.__forced = {};
  for (const [proto, name] of [[Element.prototype, "getBoundingClientRect"], [window.SVGGeometryElement && SVGGeometryElement.prototype, "getTotalLength"], [window, "getComputedStyle"]]) {
    if (!proto || typeof proto[name] !== "function") continue;
    const orig = proto[name];
    proto[name] = function (...a) {
      if (!window.__commitOn) return orig.apply(this, a);
      const t0 = performance.now();
      const r = orig.apply(this, a);
      const dt = performance.now() - t0;
      const line = (new Error().stack || "").split("\n").slice(2, 3).join("").trim().replace(/^at /, "").replace(/https?:\/\/[^/]+\/assets\//, "");
      const k = `${name} <- ${line}`;
      const e = window.__forced[k] || (window.__forced[k] = { n: 0, ms: 0 });
      e.n++; e.ms += dt;
      return r;
    };
  }
  // DOM changes by card: nodes added or removed and attributes or text changed.
  window.__mut = {};
  window.__added = {};
  const cardOf = (n) => { const el = n && (n.nodeType === 1 ? n : n.parentElement); const c = el && el.closest && el.closest("[data-card]"); return c ? c.getAttribute("data-card") : "other"; };
  const start = () => new MutationObserver((list) => {
    if (!window.__commitOn) return;
    for (const m of list) {
      const k = cardOf(m.target), e = window.__mut[k] || (window.__mut[k] = { added: 0, removed: 0, attrs: 0, text: 0 });
      if (m.type === "childList") {
        e.added += m.addedNodes.length; e.removed += m.removedNodes.length;
        // What was added, by kind: a text node by its parent, an element by its tag and first classes.
        for (const n of m.addedNodes) {
          const d = n.nodeType === 3 ? `text in <${(m.target.nodeName || "").toLowerCase()} ${String(m.target.className || "").slice(0, 40)}>` : `<${n.nodeName.toLowerCase()} ${String(n.className && n.className.baseVal != null ? n.className.baseVal : n.className || "").slice(0, 40)}>`;
          const key = `${k}: ${d}`;
          window.__added[key] = (window.__added[key] || 0) + 1;
        }
      }
      else if (m.type === "attributes") e.attrs++; else e.text++;
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  if (document.documentElement) start(); else document.addEventListener("DOMContentLoaded", start);
}

async function heatPerfContext(offsetMs, { hook = false, open = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: HEAT_PERF.width, height: HEAT_PERF.height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  if (offsetMs) await ctx.addInitScript(shiftPageClock, offsetMs);
  await ctx.addInitScript(longTaskLog);
  if (hook) await ctx.addInitScript(reactCommitHook);
  if (open) await ctx.addInitScript((ids) => { try { for (const id of ids) localStorage.setItem(`batcave:quick:${id}`, "1"); } catch { /* storage blocked */ } }, HEAT_SECTIONS);
  const seen = { server: 0, fixture: 0 };
  await routeLiveTracker(ctx, { radius: 20, seen });
  const polls = { on: false, heat: 0, tracker: 0, api: 0 };
  const p = await ctx.newPage();
  p.on("response", (r) => {
    if (!polls.on) return;
    let path = ""; try { path = new URL(r.url()).pathname; } catch { return; }
    if (!path.startsWith("/api/")) return;
    polls.api++;
    if (path === "/api/heatseeker") polls.heat++;
    if (path === "/api/odte-tracker") polls.tracker++;
  });
  await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(2000);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: HEAT_PERF.cpu });
  await cdp.send("Performance.enable").catch(() => {});
  return { ctx, p, cdp, seen, polls };
}
// A tab click: how long Playwright's click took (it waits for the page to take the click) and how long until the
// tab's panel is the active one and two frames have been drawn after it.
async function heatTabClick(p, t) {
  const top = p.locator(`[data-testid="tab-${t}"]`).first(), bottom = p.locator(`[data-testid="bottomnav-${t}"]`).first();
  const btn = (await top.isVisible().catch(() => false)) ? top : bottom;
  const t0 = Date.now();
  let clickMs = null, error = null;
  try { await btn.click({ timeout: 25000 }); clickMs = Date.now() - t0; } catch (e) { error = String((e && e.message) || e).split("\n")[0].slice(0, 160); }
  await p.waitForFunction((x) => !!document.querySelector(`[role="tabpanel"][data-state="active"][id$="-content-${x}"]`), t, { timeout: 25000, polling: 50 }).catch((e) => { error = error ?? "panel not shown: " + String(e.message).split("\n")[0].slice(0, 120); });
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
  return { clickMs, shownMs: Date.now() - t0, error };
}
async function heatOpenSections(p) {
  let opened = 0;
  for (let pass = 0; pass < 4; pass++) {
    const closed = p.locator('[role="tabpanel"][data-state="active"] [data-testid^="quick-details-toggle-"][aria-expanded="false"]');
    const handles = await closed.elementHandles().catch(() => []);
    if (!handles.length) break;
    for (const h of handles) { await h.evaluate((x) => x.click()).catch(() => {}); await h.dispose().catch(() => {}); opened++; }
    await p.waitForTimeout(2500);
  }
  return opened;
}
const cdpMetrics = async (cdp) => Object.fromEntries(((await cdp.send("Performance.getMetrics").catch(() => ({ metrics: [] }))).metrics || []).map((m) => [m.name, m.value]));
// Long tasks, CDP main-thread times and polls over `ms` on the open tab.
async function heatWindow(p, cdp, polls, ms) {
  const m0 = await cdpMetrics(cdp);
  await p.evaluate(() => { window.__lt = []; if ("__commitOn" in window) { window.__commits = []; window.__mut = {}; window.__added = {}; window.__forced = {}; window.__commitOn = true; } });
  polls.on = true; polls.heat = 0; polls.tracker = 0; polls.api = 0;
  await p.waitForTimeout(ms);
  polls.on = false;
  const r = await p.evaluate(() => { window.__commitOn = false; return { lt: window.__lt.slice(), commits: (window.__commits || []).slice(), mut: window.__mut || null, added: window.__added || null, forced: window.__forced || null, rows: { grid: document.querySelectorAll('[data-testid^="row-heatmap-"]').length, tracker: document.querySelectorAll('[data-testid^="row-odte-"]').length }, nodes: document.getElementsByTagName("*").length }; });
  const m1 = await cdpMetrics(cdp);
  const d = (k) => Math.round(((m1[k] ?? 0) - (m0[k] ?? 0)) * 1000);
  const lt = r.lt.map(([s, dd]) => dd);
  return {
    longTaskMs: Math.round(lt.reduce((a, x) => a + x, 0)), longTasks: lt.length, maxTaskMs: Math.round(Math.max(0, ...lt)),
    lt: r.lt, commits: r.commits, mut: r.mut, added: r.added, forced: r.forced, rows: r.rows, nodes: r.nodes,
    polls: { heat: polls.heat, tracker: polls.tracker, api: polls.api },
    cdp: { taskMs: d("TaskDuration"), scriptMs: d("ScriptDuration"), layoutMs: d("LayoutDuration"), styleMs: d("RecalcStyleDuration"), layouts: Math.round((m1.LayoutCount ?? 0) - (m0.LayoutCount ?? 0)), styles: Math.round((m1.RecalcStyleCount ?? 0) - (m0.RecalcStyleCount ?? 0)) },
  };
}
const heatLine = (w) => `long tasks ${w.longTaskMs} ms in ${w.longTasks} (longest ${w.maxTaskMs} ms); main thread ${w.cdp.taskMs} ms (script ${w.cdp.scriptMs}, layout ${w.cdp.layoutMs} in ${w.cdp.layouts}, style ${w.cdp.styleMs} in ${w.cdp.styles}); polls heatseeker ${w.polls.heat}, tracker ${w.polls.tracker}, all /api ${w.polls.api}; rows grid ${w.rows.grid}, tracker ${w.rows.tracker}; ${w.nodes} elements`;

// Diagnostic: a CPU profile of the open tab, the functions with the most self time (with the code around each, the
// build being minified) and the time per script file.
async function heatProfile(p, cdp, ms) {
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 500 }).catch(() => {});
  await cdp.send("Profiler.start");
  await p.waitForTimeout(ms);
  const { profile } = await cdp.send("Profiler.stop");
  const self = new Map();
  const byId = new Map(profile.nodes.map((nd) => [nd.id, nd]));
  const dt = profile.timeDeltas || [];
  (profile.samples || []).forEach((id, i) => { self.set(id, (self.get(id) || 0) + (dt[i + 1] ?? dt[i] ?? 0)); });
  const fn = new Map(), files = new Map();
  for (const [id, us] of self) {
    const cf = byId.get(id)?.callFrame; if (!cf) continue;
    const file = cf.url ? cf.url.replace(/^.*\//, "") : `(${cf.functionName || "program"})`;
    files.set(file, (files.get(file) || 0) + us);
    const k = `${cf.functionName || "(anon)"} ${file}:${cf.lineNumber + 1}:${cf.columnNumber + 1}`;
    const e = fn.get(k) || { us: 0, url: cf.url, line: cf.lineNumber, col: cf.columnNumber };
    e.us += us; fn.set(k, e);
  }
  const src = new Map();
  const around = async (url, line, col) => {
    if (!url || !/^https?:/.test(url)) return "";
    if (!src.has(url)) src.set(url, await fetch(url).then((r) => r.text()).catch(() => ""));
    const l = (src.get(url) || "").split("\n")[line] || "";
    return l.slice(Math.max(0, col - 30), col + 110).replace(/\s+/g, " ");
  };
  // Who called the native functions that force style and layout (getBoundingClientRect, getTotalLength, ...).
  const parent = new Map();
  for (const nd of profile.nodes) for (const c of nd.children || []) parent.set(c, nd.id);
  const callers = new Map();
  for (const [id, us] of self) {
    const cf = byId.get(id)?.callFrame;
    if (!cf || cf.url || !/^(getBoundingClientRect|getTotalLength|getComputedStyle|offset|getBBox|scroll)/.test(cf.functionName)) continue;
    const chain = [];
    for (let q = parent.get(id); q != null && chain.length < 4; q = parent.get(q)) { const f = byId.get(q)?.callFrame; if (f) chain.push(f); }
    const pf = chain.find((f) => f.url) || chain[0];
    if (!pf) continue;
    const k = `${cf.functionName} <- ${pf.functionName || "(anon)"} ${pf.url.replace(/^.*\//, "")}:${pf.lineNumber + 1}:${pf.columnNumber + 1}`;
    const e = callers.get(k) || { us: 0, url: pf.url, line: pf.lineNumber, col: pf.columnNumber };
    e.us += us; callers.set(k, e);
  }
  const top = [...fn.entries()].sort((a, c) => c[1].us - a[1].us).slice(0, 25);
  const out = [];
  for (const [k, e] of top) out.push({ ms: Math.round(e.us / 1000), fn: k, code: await around(e.url, e.line, e.col) });
  const forced = [];
  for (const [k, e] of [...callers.entries()].sort((a, c) => c[1].us - a[1].us).slice(0, 10)) forced.push({ ms: Math.round(e.us / 1000), fn: k, code: await around(e.url, e.line, e.col) });
  return { forced, files: [...files.entries()].sort((a, c) => c[1] - a[1]).slice(0, 12).map(([f, us]) => `${f} ${Math.round(us / 1000)} ms`), top: out };
}

// Long tasks laid against the commits inside them: each task's time shared among the cards whose components rendered
// in it, by how many rendered; a task with no commit in it is "no React commit" (timers, style and layout, paint).
function heatAttribute(w) {
  const by = {};
  for (const [s, d] of w.lt) {
    const cs = w.commits.filter((c) => c.t >= s - 1 && c.t <= s + d + 1);
    const tot = cs.reduce((a, c) => a + c.comps, 0);
    if (!tot) { by["(no React commit)"] = (by["(no React commit)"] || 0) + d; continue; }
    for (const c of cs) for (const [reg, k] of Object.entries(c.counts)) by[reg] = (by[reg] || 0) + d * (k / tot);
  }
  return Object.entries(by).sort((a, c) => c[1] - a[1]).map(([r, ms]) => `${r} ${Math.round(ms)}`).join(", ");
}
function heatRenders(w) {
  const per = Math.max(1, w.polls.heat);
  const reg = {}, names = {};
  let comps = 0, hosts = 0, walk = 0;
  for (const c of w.commits) {
    comps += c.comps; hosts += c.hosts; walk += c.walk;
    for (const [r, k] of Object.entries(c.counts)) reg[r] = (reg[r] || 0) + k;
    for (const [nm, k] of Object.entries(c.names)) names[nm] = (names[nm] || 0) + k;
  }
  const fmt = (o, n) => Object.entries(o).sort((a, c) => c[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${Math.round(v / per)}`).join(", ");
  return { commits: w.commits.length, perPoll: Math.round(comps / per), hostsPerPoll: Math.round(hosts / per), walkMs: Math.round(walk), byCard: fmt(reg, 14), byName: fmt(names, 18) };
}

const heatPerfOut = {};
if (PARTS.has("H")) try {
  const clk = await fetch(`${base}/api/demo/clock`).then((r) => r.json()).catch(() => null);
  const offsetMs = clk?.shifted ? clk.offsetMs : 0;
  const inSession = isRegularSessionOpen(Date.now() + offsetMs);
  console.log(`heatseeker in-session check: sample server clock ${clk?.shifted ? `moved to ${clk.date} ${clk.wall} ET (offset ${Math.round(offsetMs / 1000)} s)` : "not moved"}; in the session ${inSession}; CPU ${HEAT_PERF.cpu}x slower; ${HEAT_PERF.width}x${HEAT_PERF.height}`);
  if (!inSession) { failed = true; console.log("FAIL heatseeker in-session check: the sample server is not in the session (start it with BATCAVE_DEMO_CLOCK, e.g. 10:30)"); }
  else {
    const { ctx, p, cdp, seen, polls } = await heatPerfContext(offsetMs);
    const toHeat = await heatTabClick(p, "heatseeker");
    console.log(`heatseeker tab click from Signals: click ${toHeat.clickMs ?? "failed"} ms, drawn ${toHeat.shownMs} ms${toHeat.error ? ", " + toHeat.error : ""}`);
    await p.waitForTimeout(8000);
    const closedW = await heatWindow(p, cdp, polls, HEAT_PERF.windowMs);
    console.log(`heatseeker in session at 390px, every section closed, ${HEAT_PERF.windowMs / 1000} s: ${heatLine(closedW)}`);
    const c0 = await heatTabClick(p, "tradedesk");
    await p.waitForTimeout(3000);
    const c0b = await heatTabClick(p, "heatseeker");
    console.log(`heatseeker tab click to Trade Desk, sections closed: click ${c0.clickMs ?? "failed"} ms, drawn ${c0.shownMs} ms; back to Heatseeker: click ${c0b.clickMs ?? "failed"} ms, drawn ${c0b.shownMs} ms${c0.error || c0b.error ? ", " + (c0.error || c0b.error) : ""}`);
    await p.waitForTimeout(4000);
    const opened = await heatOpenSections(p);
    await p.waitForTimeout(8000);
    const openW = await heatWindow(p, cdp, polls, HEAT_PERF.windowMs);
    const okLt = openW.longTaskMs < HEAT_PERF.longTaskMs && openW.polls.heat >= 3 && openW.cdp.taskMs < HEAT_PERF.windowMs;
    console.log(`${okLt ? "PASS" : "FAIL"} heatseeker in session at 390px, every section open (${opened} opened), long-task budget ${HEAT_PERF.longTaskMs} ms per ${HEAT_PERF.windowMs / 1000} s: ${heatLine(openW)}; tracker answered by ${seen.server ? `the server (${seen.server})` : ""}${seen.server && seen.fixture ? " and " : ""}${seen.fixture ? `the fixture (${seen.fixture})` : ""}`);
    if (!okLt) failed = true;
    // The same, scrolled down to the live section (Depth · Skew · Flow and the tracker on screen).
    await p.evaluate(() => { const el = document.querySelector('[data-card="heat-depth-skew-flow"]') || document.querySelector('[data-card="heat-tracker"]'); if (el) el.scrollIntoView({ block: "start" }); });
    await p.waitForTimeout(6000);
    const liveW = await heatWindow(p, cdp, polls, HEAT_PERF.windowMs);
    const okLive = liveW.longTaskMs < HEAT_PERF.liveLongTaskMs && liveW.polls.heat >= 3 && liveW.cdp.taskMs < HEAT_PERF.windowMs;
    console.log(`${okLive ? "PASS" : "FAIL"} heatseeker in session at 390px, scrolled to the live section (Depth, Skew, Flow and the tracker on screen), long-task budget ${HEAT_PERF.liveLongTaskMs} ms per ${HEAT_PERF.windowMs / 1000} s: ${heatLine(liveW)}`);
    if (!okLive) failed = true;
    heatPerfOut.live = { ...liveW, lt: undefined, commits: undefined };
    const prof = await heatProfile(p, cdp, 10000).catch((e) => ({ error: String(e.message).split("\n")[0] }));
    console.log(`heatseeker CPU profile, scrolled to the live section, 10 s: ${prof.error ?? prof.files.join(", ")}`);
    for (const x of prof.top ?? []) console.log(`  ${String(x.ms).padStart(5)} ms  ${x.fn}  | ${x.code}`);
    console.log("heatseeker forced style and layout, by caller:");
    for (const x of prof.forced ?? []) console.log(`  ${String(x.ms).padStart(5)} ms  ${x.fn}  | ${x.code}`);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(3000);
    const clicks = [];
    for (let i = 0; i < HEAT_PERF.cycles; i++) {
      const go = await heatTabClick(p, "tradedesk");
      await p.waitForTimeout(3000);
      const back = await heatTabClick(p, "heatseeker");
      clicks.push({ go, back });
      await p.waitForTimeout(10000);
    }
    const worst = Math.max(...clicks.map((c) => (c.go.error ? Infinity : c.go.shownMs)));
    const okC = worst < HEAT_PERF.clickMs;
    console.log(`${okC ? "PASS" : "FAIL"} heatseeker tab click to Trade Desk at 390px in session, every section open, under ${HEAT_PERF.clickMs} ms: ${clicks.map((c, i) => `#${i + 1} click ${c.go.clickMs ?? "failed"} ms, drawn ${c.go.shownMs} ms (back: click ${c.back.clickMs ?? "failed"} ms, drawn ${c.back.shownMs} ms)${c.go.error ? " " + c.go.error : ""}`).join("; ")}`);
    if (!okC) failed = true;
    // The click back to Heatseeker (the tab mounts again with every section open): gated at HEAT_PERF.backClickMs.
    const worstBack = Math.max(...clicks.map((c) => (c.back.error ? Infinity : c.back.shownMs)));
    const okB = worstBack < HEAT_PERF.backClickMs;
    console.log(`${okB ? "PASS" : "FAIL"} heatseeker tab click back from Trade Desk at 390px in session, every section open, under ${HEAT_PERF.backClickMs} ms: ${clicks.map((c, i) => `#${i + 1} click ${c.back.clickMs ?? "failed"} ms, drawn ${c.back.shownMs} ms${c.back.error ? " " + c.back.error : ""}`).join("; ")}`);
    if (!okB) failed = true;
    heatPerfOut.closed = { ...closedW, lt: undefined, commits: undefined };
    heatPerfOut.open = { ...openW, lt: undefined, commits: undefined };
    heatPerfOut.clicks = clicks; heatPerfOut.toHeat = toHeat; heatPerfOut.closedClick = { go: c0, back: c0b }; heatPerfOut.profile = prof; heatPerfOut.tracker = seen;
    await closeCtx(ctx);
    // Renders per poll, by card, in a second page with React's commit hook (it adds work of its own, so the timings
    // above come from the page without it).
    const h = await heatPerfContext(offsetMs, { hook: true, open: true });
    await heatTabClick(h.p, "heatseeker");
    await h.p.waitForTimeout(10000);
    const hw = await heatWindow(h.p, h.cdp, h.polls, 20_000);
    const rr = heatRenders(hw);
    console.log(`heatseeker renders per poll (every section open, 20 s, ${hw.polls.heat} heatseeker polls, ${hw.polls.tracker} tracker polls, ${rr.commits} commits, hook walk ${rr.walkMs} ms): ${rr.perPoll} components and ${rr.hostsPerPoll} elements per heatseeker poll`);
    console.log(`  by card: ${rr.byCard}`);
    console.log(`  by component: ${rr.byName}`);
    console.log(`  long-task ms by card: ${heatAttribute(hw)} (of ${hw.longTaskMs} ms)`);
    console.log(`  DOM changes per heatseeker poll by card (added/removed/attributes/text): ${Object.entries(hw.mut || {}).sort((a, c) => (c[1].added + c[1].removed + c[1].attrs + c[1].text) - (a[1].added + a[1].removed + a[1].attrs + a[1].text)).slice(0, 10).map(([k, v]) => { const n = Math.max(1, hw.polls.heat); return `${k} ${Math.round(v.added / n)}/${Math.round(v.removed / n)}/${Math.round(v.attrs / n)}/${Math.round(v.text / n)}`; }).join(", ")}`);
    console.log(`  hook page: ${heatLine(hw)}`);
    heatPerfOut.renders = rr;
    const forcedLine = (w) => Object.entries(w.forced || {}).sort((a, c) => c[1].ms - a[1].ms).slice(0, 8).map(([k, v]) => `${Math.round(v.ms)} ms in ${v.n}: ${k.slice(0, 160)}`);
    for (const x of forcedLine(hw)) console.log(`  forced measure: ${x}`);
    // The same page scrolled to the live section (Depth · Skew · Flow and the tracker on screen).
    await h.p.evaluate(() => { const el = document.querySelector('[data-card="heat-depth-skew-flow"]') || document.querySelector('[data-card="heat-tracker"]'); if (el) el.scrollIntoView({ block: "start" }); });
    await h.p.waitForTimeout(6000);
    const hw2 = await heatWindow(h.p, h.cdp, h.polls, 20_000);
    const rr2 = heatRenders(hw2);
    console.log(`heatseeker renders per poll, scrolled to the live section (20 s, ${hw2.polls.heat} heatseeker polls, ${hw2.polls.tracker} tracker polls, ${rr2.commits} commits): ${rr2.perPoll} components and ${rr2.hostsPerPoll} elements per heatseeker poll`);
    console.log(`  by card: ${rr2.byCard}`);
    console.log(`  long-task ms by card: ${heatAttribute(hw2)} (of ${hw2.longTaskMs} ms)`);
    console.log(`  DOM changes per heatseeker poll by card (added/removed/attributes/text): ${Object.entries(hw2.mut || {}).sort((a, c) => (c[1].added + c[1].removed + c[1].attrs + c[1].text) - (a[1].added + a[1].removed + a[1].attrs + a[1].text)).slice(0, 10).map(([k, v]) => { const n = Math.max(1, hw2.polls.heat); return `${k} ${Math.round(v.added / n)}/${Math.round(v.removed / n)}/${Math.round(v.attrs / n)}/${Math.round(v.text / n)}`; }).join(", ")}`);
    for (const x of forcedLine(hw2)) console.log(`  forced measure: ${x}`);
    for (const [k, v] of Object.entries(hw2.added || {}).sort((a, c) => c[1] - a[1]).slice(0, 12)) console.log(`  added per heatseeker poll: ${(v / Math.max(1, hw2.polls.heat)).toFixed(1)}  ${k}`);
    console.log(`  hook page scrolled: ${heatLine(hw2)}`);
    heatPerfOut.rendersLive = rr2;
    // The click back to Heatseeker, taken apart: what rendered and where the long tasks went from the click until 6 s
    // after the tab was drawn (reported).
    await h.p.evaluate(() => window.scrollTo(0, 0));
    await heatTabClick(h.p, "tradedesk");
    await h.p.waitForTimeout(4000);
    await h.p.evaluate(() => { window.__lt = []; window.__commits = []; window.__mut = {}; window.__added = {}; window.__forced = {}; window.__commitOn = true; });
    const back = await heatTabClick(h.p, "heatseeker");
    await h.p.waitForTimeout(6000);
    const bw = await h.p.evaluate(() => { window.__commitOn = false; return { lt: window.__lt.slice(), commits: window.__commits.slice() }; });
    const bReg = {};
    let bComps = 0;
    for (const c of bw.commits) { bComps += c.comps; for (const [r, k] of Object.entries(c.counts)) bReg[r] = (bReg[r] || 0) + k; }
    const bLt = bw.lt.reduce((a, x) => a + x[1], 0);
    console.log(`heatseeker click back from Trade Desk, taken apart (hook page): click ${back.clickMs ?? "failed"} ms, drawn ${back.shownMs} ms; ${bw.commits.length} commits, ${bComps} components; long tasks ${Math.round(bLt)} ms in ${bw.lt.length} (longest ${Math.round(Math.max(0, ...bw.lt.map((x) => x[1])))} ms)`);
    console.log(`  components by card: ${Object.entries(bReg).sort((a, c) => c[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    console.log(`  long-task ms by card: ${heatAttribute({ lt: bw.lt, commits: bw.commits })}`);
    // Every style rule whose selector holds :has( is looked for in the page's style sheets (and taken out).
    const cut = await h.p.evaluate(() => {
      let n = 0;
      const walk = (list, del) => { for (let i = list.length - 1; i >= 0; i--) { const r = list[i]; if (r.cssRules && !r.selectorText) walk(r.cssRules, (j) => r.deleteRule(j)); else if (r.selectorText && r.selectorText.includes(":has(")) { del(i); n++; } } };
      for (const sh of Array.from(document.styleSheets)) { try { walk(sh.cssRules, (i) => sh.deleteRule(i)); } catch { /* cross-origin sheet */ } }
      return n;
    });
    // The glass rules read data-bc-holds now (lib/glassCardMarks.ts): no style rule in the page may hold a :has(). If one
    // is found, the same window without it is printed, as before.
    console.log(`${cut === 0 ? "PASS" : "FAIL"} heatseeker page style sheets hold no :has() rule: ${cut} found`);
    heatPerfOut.hasRules = cut;
    if (cut !== 0) {
      failed = true;
      await h.p.waitForTimeout(6000);
      const hw3 = await heatWindow(h.p, h.cdp, h.polls, 20_000);
      console.log(`  diagnostic, scrolled, ${cut} :has() rules taken out: ${heatLine(hw3)}`);
      for (const x of forcedLine(hw3)) console.log(`  forced measure: ${x}`);
    }
    await closeCtx(h.ctx);
  }
} catch (e) { failed = true; console.log("FAIL heatseeker in-session check stopped: " + String((e && e.message) || e).split("\n")[0]); }
if (PARTS.has("H")) writeFileSync(`${OUT}/32-heatseeker-perf.json`, JSON.stringify(heatPerfOut, null, 1));

// ── Part G: the HMDI-2 panels (Net premium, Flow Tide, Contract chart, Watchlist) ──
// Each panel ([data-testid="panel-<instanceId>-<kind>"]) at 390 px with its Details closed, in every state, and at 1232 px
// as served and in its worst state: at most CARD_WORD_BUDGET words (data marks excluded), no house-banned word on the
// face, every percentage beside its n, full dates with the year, controls at least 44 px under 1024 px, nothing out of
// its card or the screen, no sideways page scroll, "not read" never shown as $0. States come from the sample server
// (sample data) and from its own reply edited in the route (live, stale, today not read, closed, nothing added, not
// read, the request failed; Flow Tide partial; Watchlist quotes mixed and failed). Then Copy for AI on Net premium,
// the Contract chart's side labels and drawn chart, and the Watchlist's add and remove on the read-only demo (not
// saved, said so). Screenshots: SCAN_OUT/31-panels-*.
const PANEL_BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|sold|take|takes|taking|took|will|target|targets|bias)\b/i;
const PANEL_IDS = { premium: "panel-desk-premium-net-premium", contract: "panel-desk-contract-contract-chart", watch: "panel-chart-rail-watchlist", tide: "panel-signals-tide-flow-tide" };
const gRows = [];
const zeroSides = { ask: 0, bid: 0, between: 0, noquote: 0 };
function premiumFixture(kind) {
  return (d) => {
    if (kind === "notread") return { ...d, state: "not_read", rollup: null, freshness: null, sample: false, lastReadMs: null, reason: "no contract record (fixture)" };
    const base = { ...d, sample: false };
    if (kind === "live") return { ...base, freshness: "live", lastReadMs: Date.now() - 2 * 60_000, lastReadKind: "read" };
    // Stale after a restart: only the newest step's start is known, and the chip says "step from", not "read".
    if (kind === "stale") return { ...base, freshness: "stale", lastReadMs: Date.now() - 40 * 60_000, lastReadKind: "step_start" };
    if (kind === "earlier") return { ...base, freshness: "earlier_session" };
    if (kind === "closed") return { ...base, freshness: "closed" };
    if (kind === "partial") return { ...base, freshness: "earlier_session", missing: ["IWM", "AAPL", "TSLA"] };
    if (kind === "none" && d.rollup) {
      const s0 = { steps: 0, classifiedSteps: 0, total: 0, classified: 0, unclassified: 0, classifiedPct: null, netCall: 0, netPut: 0, call: zeroSides, put: zeroSides, unpricedContracts: 0, points: [] };
      return { ...base, state: "none", freshness: "closed", reason: "contracts were recorded, but no volume was added after their first read",
        rollup: { ...d.rollup, ...s0, beforeFirstRead: { calls: 48200, puts: 21950 }, sessions: d.rollup.sessions.map((s) => ({ ...s, ...s0 })) } };
    }
    return d;
  };
}
// Route a JSON reply through an edit (or answer 500 for "failed").
async function routeEdit(ctx, pathname, kind, edit) {
  const st = { applied: false };
  await guardRoute(ctx, (u) => new URL(u).pathname === pathname, async (route) => {
    if (kind === "failed") { st.applied = true; return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "fixture: the read failed" }) }); }
    const r = await route.fetch();
    let d = null;
    try { d = await r.json(); } catch { d = null; }
    if (!r.ok() || !d) return route.fulfill({ response: r });
    st.applied = true;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(edit(d)) });
  });
  return st;
}
async function panelPage(vp, tab, routes = async () => null) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base }).catch(() => {});
  const applied = await routes(ctx);
  const p = await ctx.newPage();
  // Every wait bounded: a panel that fails to draw fails its line instead of holding the shard to its timeout.
  p.setDefaultTimeout(45000);
  // "load", not "networkidle": the app polls, so the network is rarely idle and each page would wait out the timeout.
  await p.goto(`${base}/#/`, { waitUntil: "load", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await p.locator(`[data-testid="tab-${tab}"], [data-testid="bottomnav-${tab}"], [data-testid="bottomnav-more"]`).first().waitFor({ timeout: 30000 }).catch(() => {});
  await gotoTab(p, tab);
  if (tab === "signals") await p.locator('[data-testid="quick-details-toggle-signals-flow"]').first().click({ timeout: 15000 }).catch(() => {});
  return { ctx, p, applied };
}
async function panelMeasure(p, tid) {
  const card = p.locator(`[data-testid="${tid}"]`).first();
  await card.waitFor({ timeout: 60000 });
  await card.scrollIntoViewIfNeeded().catch(() => {});
  for (let i = 0; i < 60; i++) { const st = await card.getAttribute("data-state").catch(() => null); if (st && st !== "loading") break; await p.waitForTimeout(500); }
  await p.waitForTimeout(1500);
  const m = await card.evaluate((c) => {
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
    const face = [];
    const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || el.closest('[data-word-budget="data"], svg, canvas, script, style, [aria-hidden="true"]') || !shown(el)) continue;
      face.push(n.textContent);
    }
    // Every text on the face, data included, for the banned-word, $0 and date checks.
    const all = [];
    const tw2 = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = tw2.nextNode(); n; n = tw2.nextNode()) { const el = n.parentElement; if (el && n.textContent.trim() && !el.closest("svg, script, style") && shown(el)) all.push(n.textContent); }
    const floor = innerWidth < 1024 ? 44 : 24;
    const small = Array.from(c.querySelectorAll("button, a[href], select, input, [role=button]")).filter(shown).map((x) => ({ t: ((x.textContent || "").trim() || x.getAttribute("aria-label") || x.getAttribute("data-testid") || "").slice(0, 30), h: Math.round(x.getBoundingClientRect().height), w: Math.round(x.getBoundingClientRect().width) })).filter((x) => x.h < floor || x.w < Math.min(floor, 24));
    const cr = c.getBoundingClientRect();
    // Anything drawn outside the card, other than inside a box that clips or scrolls (the chart's two panes, a table).
    const clips = (el) => { for (let q = el.parentElement; q && q !== c; q = q.parentElement) { const cs = getComputedStyle(q); if (cs.overflowX !== "visible" || cs.overflow !== "visible") return true; } return false; };
    const escaped = Array.from(c.querySelectorAll("*")).filter((el) => !el.closest("svg") && shown(el) && !clips(el)).filter((el) => { const r = el.getBoundingClientRect(); return r.right > cr.right + 1 || r.left < cr.left - 1; }).slice(0, 5).map((el) => `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? `[${el.getAttribute("data-testid")}]` : ""}`);
    return { face: face.join(" ").replace(/\s+/g, " ").trim(), all: all.join(" ").replace(/\s+/g, " ").trim(), state: c.getAttribute("data-state"), detailsOpen: c.querySelectorAll('[data-testid^="card-details-"][data-open="1"]').length,
      small, escaped, cardLeft: Math.round(cr.left), cardRight: Math.round(cr.right), vw: innerWidth, overflowX: document.documentElement.scrollWidth - innerWidth };
  });
  return { card, m };
}
// The checks every panel face passes, and the line printed.
function judgePanel(label, m, { wantState = null, extra = null } = {}) {
  const words = wordCount(m.face);
  const pctNoN = /\d+% of/.test(m.all) && !/\(n=[\d,]+\)/.test(m.all);
  const notReadZero = m.state === "not_read" && /(^|[^\d.])\$0(?![\d.])/.test(m.all);
  const badDate = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}\b(?!, \d{4})(?! to )/.test(m.all.replace(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2} \d{1,2}:\d{2}/g, ""));
  const ex = extra ? extra(m) : { ok: true, note: "" };
  const ok = words <= CARD_WORD_BUDGET && m.detailsOpen === 0 && !PANEL_BANNED.test(m.all) && !pctNoN && !notReadZero && !badDate && m.small.length === 0 && m.escaped.length === 0
    && m.overflowX <= 0 && m.cardLeft >= 0 && m.cardRight <= m.vw + 1 && (wantState == null || m.state === wantState) && ex.ok;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${words} words (headroom ${CARD_WORD_BUDGET - words}), state ${m.state}${wantState ? ` (want ${wantState})` : ""}, banned ${PANEL_BANNED.test(m.all) ? JSON.stringify(m.all.match(PANEL_BANNED)[0]) : "none"}, % without n ${pctNoN}, not read as $0 ${notReadZero}, date without year ${badDate}, under 44 px ${JSON.stringify(m.small)}, outside the card ${JSON.stringify(m.escaped)}, overflowX ${m.overflowX}${ex.note ? `, ${ex.note}` : ""}`);
  console.log(`  [face] ${m.face.slice(0, 360)}`);
  if (!ok) failed = true;
  gRows.push({ label, words, ...m });
  return ok;
}
let gLines = 0;
async function gCase({ tab, tid, name, width, routes, wantState, extra, after }) {
  const label = `panels ${name} at ${width}px`;
  gLines++;
  try {
    const { ctx, p, applied } = await panelPage({ width, height: width < 768 ? 844 : 900 }, tab, routes);
    const { card, m } = await panelMeasure(p, tid);
    const ok = judgePanel(label + (applied && !applied.applied ? " (fixture NOT applied)" : ""), m, { wantState, extra });
    if (applied && !applied.applied) { failed = true; console.log(`FAIL ${label}: the fixture was not applied`); }
    await shoot(p, card, `${OUT}/31-panels-${name.replace(/[^a-z0-9]+/gi, "-")}-${width}.png`).catch(() => {});
    if (after) await after(p, card, width);
    await closeCtx(ctx);
    return ok;
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); return false; }
}
const PREMIUM_STATES = [["sample", "ok"], ["live", "ok"], ["stale", "ok"], ["earlier", "ok"], ["closed", "ok"], ["none", "none"], ["notread", "not_read"], ["failed", "not_read"]];
if (PARTS.has("G")) {
  // Net premium (Chart tab, under the flow cards), every state at 390 px; sample and today-not-read at 1232 px.
  for (const [kind, want] of PREMIUM_STATES) for (const width of kind === "sample" || kind === "earlier" ? [390, 1232] : [390]) {
    await gCase({ tab: "chart", tid: PANEL_IDS.premium, name: `net premium ${kind}`, width, wantState: want,
      routes: kind === "sample" ? undefined : (ctx) => routeEdit(ctx, "/api/net-premium", kind, premiumFixture(kind)),
      extra: (m) => {
        const t = m.all;
        if (want === "not_read") return { ok: /Not read/.test(t) && !/classified/.test(t), note: "says not read, no figures" };
        if (want === "none") return { ok: /none added since their first read/.test(t) && /before first read/.test(t), note: "nothing added, before first read shown" };
        const chip = { sample: /sample data/, live: /live · read \d{1,2}:\d{2} (AM|PM) ET/, stale: /stale · last step from \d{1,2}:\d{2} (AM|PM) ET/, earlier: /today not read · [A-Z][a-z]{2} \d{1,2}, \d{4}/, closed: /closed · [A-Z][a-z]{2} \d{1,2}, \d{4}/ }[kind];
        return { ok: /estimate/.test(t) && /Net call/.test(t) && /Net put/.test(t) && /classified \d+% of \$[\d.]+[KMB]? \(n=[\d,]+\)/.test(t) && /unclassified/.test(t) && chip.test(t), note: `chip ${chip}` };
      },
      after: kind === "sample" && width === 390 ? async (p, card) => {
        // 5D: five sessions, the chip names them with the year.
        await p.locator('[data-testid="desk-premium-net-premium-range-5D"]').click({ timeout: 5000 });
        await p.waitForFunction(() => /sessions, .* to [A-Z][a-z]{2} \d{1,2}, \d{4}/.test(document.querySelector('[data-testid="desk-premium-net-premium-state"]')?.textContent || ""), null, { timeout: 20000 }).catch(() => {});
        await p.waitForTimeout(800);
        const m5 = (await panelMeasure(p, PANEL_IDS.premium)).m;
        gLines++;
        judgePanel("panels net premium sample 5D at 390px", m5, { wantState: "ok", extra: (m) => ({ ok: /sample data · 5 sessions, [A-Z][a-z]{2} \d{1,2} to [A-Z][a-z]{2} \d{1,2}, \d{4}/.test(m.all), note: "5D chip names five sessions" }) });
        await shoot(p, card, `${OUT}/31-panels-net-premium-sample-5D-390.png`).catch(() => {});
        // Copy for AI: the panel's own button holds its card with the n and the before-first-read line, no banned word.
        const btn = p.locator('[data-testid="ai-context-copy-desk-premium"]').first();
        await btn.click({ timeout: 5000 }).catch(() => {});
        await p.waitForTimeout(800);
        const copy = await p.evaluate(() => { const el = document.querySelector('[data-testid="ai-context-copy-desk-premium"]'); return { text: el?.getAttribute("data-ai-copied") || "", path: el?.getAttribute("data-ai-path") }; }).catch(() => ({ text: "", path: null }));
        const body = copy.text.split("\n").filter((l) => !/calls no AI, places no orders/.test(l));
        const bad = body.filter((l) => PANEL_BANNED.test(l));
        const okC = /## Net premium · SPY/.test(copy.text) && /Classified share of premium: \d+% · n=[\d,]+/.test(copy.text) && /Before first read: [\d,]+ contracts/.test(copy.text) && /Sample data/.test(copy.text) && bad.length === 0 && (copy.path === "clipboard" || copy.path === "copy-command");
        gLines++;
        console.log(`${okC ? "PASS" : "FAIL"} panels net premium Copy for AI at 390px: ${copy.text.length} characters by ${copy.path ?? "nothing"}, lines with a banned word ${JSON.stringify(bad.slice(0, 3))}`);
        if (!okC) failed = true;
        writeFileSync(`${OUT}/31-panels-net-premium-ai-context.txt`, copy.text);
        // The Details, opened: every line in the screen, no banned word.
        await p.locator('[data-testid="card-details-toggle-desk-premium-net-premium"]').click({ timeout: 5000 });
        await p.waitForTimeout(500);
        const det = await p.evaluate(() => { const d = document.querySelector('[data-testid="card-details-body-desk-premium-net-premium"]'); const r = d?.getBoundingClientRect(); return { text: (d?.textContent || "").replace(/\s+/g, " "), right: r ? Math.round(r.right) : 9999, vw: innerWidth, ox: document.documentElement.scrollWidth - innerWidth }; });
        const okD = /Coverage: [\d,]+ contracts, \d+ expiries from [A-Z][a-z]{2} \d{1,2}, \d{4}/.test(det.text) && /first step \(starts \d{1,2}:\d{2} (AM|PM) ET\)/.test(det.text) && /Sessions in the record: \d+ of at most 10/.test(det.text) && !PANEL_BANNED.test(det.text) && det.right <= det.vw + 1 && det.ox <= 0;
        gLines++;
        console.log(`${okD ? "PASS" : "FAIL"} panels net premium Details at 390px: ${det.text.length} characters, right edge ${det.right} of ${det.vw}, overflowX ${det.ox}`);
        if (!okD) failed = true;
        await shoot(p, card, `${OUT}/31-panels-net-premium-details-390.png`).catch(() => {});
      } : undefined });
  }
  // Flow Tide (Signals, option flow section): sample at 390 and 1232; partial (3 of 10 not read, today not read) at 390 and 1232; not read at 390.
  for (const [kind, want, widths] of [["sample", "ok", [390, 1232]], ["partial", "ok", [390, 1232]], ["notread", "not_read", [390]]]) for (const width of widths) {
    await gCase({ tab: "signals", tid: PANEL_IDS.tide, name: `flow tide ${kind}`, width, wantState: want,
      routes: kind === "sample" ? undefined : (ctx) => routeEdit(ctx, "/api/flow-tide", kind, premiumFixture(kind)),
      extra: (m) => kind === "partial" ? { ok: /3 of 10 not read/.test(m.all), note: "partial chip" } : kind === "notread" ? { ok: /Not read/.test(m.all), note: "not read" } : { ok: /Net call/.test(m.all) && /sample data/.test(m.all), note: "sample" } });
  }
  // Contract chart (Chart tab): sample at 390 and 1232 (side labels, the chart drawn), not read at 390.
  for (const [kind, want, widths] of [["sample", null, [390, 1232]], ["notread", "not_read", [390]]]) for (const width of widths) {
    await gCase({ tab: "chart", tid: PANEL_IDS.contract, name: `contract chart ${kind}`, width, wantState: want,
      routes: kind === "notread" ? (ctx) => routeEdit(ctx, "/api/net-premium/contracts", kind, (d) => ({ ...d, state: "not_read", contracts: [], day: null, total: 0, sample: false, reason: "no record (fixture)" })) : undefined,
      extra: (m) => kind === "notread" ? { ok: /Not read/.test(m.all), note: "not read" }
        : { ok: (m.state === "ok" || m.state === "none") && /at ask/i.test(m.all) && /at bid/i.test(m.all) && /between/.test(m.all) && !/buy-side|sell-side|BUY|SELL/.test(m.all), note: "at ask / at bid / between labels" },
      after: kind === "sample" ? async (p) => {
        const lines = await p.evaluate((tid) => document.querySelectorAll(`[data-testid="${tid}"] .recharts-line path, [data-testid="${tid}"] .recharts-bar-rectangle`).length, PANEL_IDS.contract);
        const opts = await p.locator('[data-testid="desk-contract-contract-chart-pick"] [role="option"]').count().catch(() => 0);
        gLines++;
        console.log(`${lines > 0 && opts > 1 ? "PASS" : "FAIL"} panels contract chart drawn at ${width}px: ${lines} line and bar marks, ${opts} contracts to pick from`);
        if (!(lines > 0 && opts > 1)) failed = true;
      } : undefined });
  }
  // Watchlist (Chart tab rail): sample at 390 and 1232; quotes mixed (live, stale, not read, closed) and failed at 390.
  // Rows with a price become live or stale in turn, every third one not read; a row with no price stays not read.
  const mixed = (d) => ({ ...d, sample: false, marketOpen: true, rows: d.rows.map((r, i) => (r.last != null && i % 3 === 0 ? { ...r, state: "live", ageSec: 3 } : r.last != null && i % 3 === 1 ? { ...r, state: "stale", ageSec: 400 } : { ...r, state: "not_read", last: null, change: null, changePct: null, reason: "no quote from Schwab (fixture)" })) });
  for (const [kind, widths] of [["sample", [390, 1232]], ["mixed", [390]], ["failed", [390]]]) for (const width of widths) {
    await gCase({ tab: "chart", tid: PANEL_IDS.watch, name: `watchlist ${kind}`, width,
      routes: kind === "sample" ? undefined : (ctx) => routeEdit(ctx, "/api/watchlist/quotes", kind, mixed),
      extra: (m) => kind === "mixed" ? { ok: /\d+ live · \d+ stale · \d+ not read/.test(m.all) && /not read/.test(m.all), note: "mixed states apart" }
        : kind === "failed" ? { ok: /quotes not read/.test(m.all) && !/\$0/.test(m.all), note: "quotes not read" }
        : { ok: /sample prices/.test(m.all) && /demo: not saved/.test(m.all), note: "sample and demo save state" },
      after: kind === "sample" && width === 390 ? async (p) => {
        // Add a ticker and remove it on the read-only demo: the row comes and goes, the save state says not saved.
        await p.locator('[data-testid="input-add-ticker"]').fill("ZZZT");
        await p.locator('[data-testid="button-add-ticker"]').click({ timeout: 5000 });
        const added = await p.locator('[data-testid="watchlist-ZZZT"]').waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
        const save = await p.locator('[data-testid="chart-rail-watchlist-save"]').innerText().catch(() => "");
        await p.locator('[data-testid="remove-ZZZT"]').click({ timeout: 5000 }).catch(() => {});
        await p.waitForTimeout(500);
        const gone = (await p.locator('[data-testid="watchlist-ZZZT"]').count()) === 0;
        const rows = await p.locator('[data-testid^="watchlist-"][data-quote-state]').count();
        gLines++;
        const okW = added && gone && /demo: not saved/.test(save) && rows === 7;
        console.log(`${okW ? "PASS" : "FAIL"} panels watchlist add and remove at 390px: added ${added}, removed ${gone}, save state "${save}", ${rows} rows`);
        if (!okW) failed = true;
      } : undefined });
  }
  const want = PREMIUM_STATES.length + 2 + 5 + 3 + 4 + 3 + 3;
  console.log(`${gLines >= want ? "PASS" : "FAIL"} panels part G ran ${gLines} checks (want at least ${want})`);
  if (gLines < want) failed = true;
  writeFileSync(`${OUT}/31-panels.json`, JSON.stringify(gRows.map((r) => ({ ...r, all: undefined })), null, 1));
}

// ── Part W: the Workspace (docs/HMDI_FRAMEWORK.md) ─────────────────────────
// The four presets at 390, 1024 and 1920 px, then the board's behaviour: ticker linking, saving states, keyboard
// move, the phone's Arrange buttons, Add panel, the Schwab budget, board actions and Fit height. Every line below is
// grepped by the workflow, so a step that did not run fails the shard.
const WS_PRESETS = [["preset-gex-sniper", "gex-sniper"], ["preset-confluence", "confluence"], ["preset-flow", "flow"], ["preset-mag7-premium", "mag7-premium"]];
const WS_BANNED = /\b(buy|buys|buying|sell|sells|selling|take|takes|taking|will|target|targets|bias)\b/i;
// The Workspace's own faces (gated on the word budget and the 13 px floor); every other panel hosts a card from a
// fixed tab, whose own budget comes with that tab's Customize split (HMDI-3): printed for information here. The Game
// plan is hosted: its face and ladders budgets are Part F's.
const WS_OWN = new Set(["price-chart", "net-premium", "flow-tide", "contract-chart", "watchlist", "flow-summary", "levels-near-price"]);
const wsRows = {};
async function wsOpen(vp, setup = null) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  if (setup) await setup(ctx);
  const p = await ctx.newPage();
  const writes = [];
  p.on("request", (r) => { if (/\/api\/workspace\//.test(r.url()) && r.method() !== "GET") writes.push({ method: r.method(), url: r.url(), at: Date.now() }); });
  await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "workspace");
  await p.locator('[data-testid="ws-root"]').waitFor({ timeout: 60000 });
  return { ctx, p, writes };
}
async function wsPick(p, id) {
  await p.selectOption('[data-testid="ws-board-select"]', id);
  await p.waitForFunction((x) => document.querySelector('[data-testid="ws-root"]')?.getAttribute("data-board-id") === x, id, { timeout: 15000 });
  await p.waitForTimeout(500);
}
/** The window grown to the whole board, so every panel is on screen and mounted; `fn` runs; the window goes back. */
// On a phone a panel stops at 80% of the screen (80vh). The window is grown to the whole board to mount every panel,
// so the cap is held at 80% of the real phone screen for the measure and the picture.
const WS_PHONE_CAP = Math.round(0.8 * 844);
const WS_EMPTY_MAX = 120;
async function wsPhoneCap(p, on) {
  await p.evaluate(([on, cap]) => {
    let st = document.getElementById("ws-scan-cap");
    if (!on) { st?.remove(); return; }
    if (!st) { st = document.createElement("style"); st.id = "ws-scan-cap"; document.head.appendChild(st); }
    st.textContent = `[data-testid="ws-panel"] { max-height: ${cap}px !important; }`;
  }, [on, WS_PHONE_CAP]);
}
async function wsWhole(p, fn, settleMs = 6000) {
  const vp = p.viewportSize();
  if (vp.width < 600) await wsPhoneCap(p, true);
  await p.evaluate(() => window.scrollTo(0, 0));
  // Grown until the page stops growing: on the phone a panel takes its content's height once it mounts.
  for (let k = 0; k < 4; k++) {
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    const cur = p.viewportSize().height;
    if (h + 100 > cur) await p.setViewportSize({ width: vp.width, height: Math.min(h + 300, 14000) });
    await p.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(k === 0 ? settleMs : 2500);
    if ((await p.evaluate(() => document.documentElement.scrollHeight)) + 100 <= p.viewportSize().height) break;
  }
  try { return await fn(); } finally { await p.setViewportSize(vp); await p.waitForTimeout(600); if (vp.width < 600) await wsPhoneCap(p, false); }
}
function wsMeasure(own) {
  const ownSet = new Set(own);
  const root = document.querySelector('[data-testid="ws-root"]');
  const grid = document.querySelector('[data-testid="ws-grid"]');
  const vw = innerWidth;
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
  const shownText = (el) => {
    if (!el) return "";
    const out = [];
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const pe = n.parentElement;
      if (!pe || !n.textContent.trim()) continue;
      if (pe.closest('svg, canvas, script, style, select, option, [aria-hidden="true"], .sr-only, [data-word-budget="data"]')) continue;
      if (!vis(pe)) continue;
      out.push(n.textContent);
    }
    return out.join(" ").replace(/\s+/g, " ").trim();
  };
  const inXScroller = (el) => { for (let q = el.parentElement; q && q !== root; q = q.parentElement) { const cs = getComputedStyle(q); if ((cs.overflowX === "auto" || cs.overflowX === "scroll") && q.scrollWidth > q.clientWidth + 1) return true; } return false; };
  const chromeOf = (el) => !!el.closest('[data-testid="ws-header"], [data-testid="ws-panel"] > header') || (() => { const s = el.closest('[data-testid="ws-panel"]'); return !!s && ownSet.has(s.getAttribute("data-panel-key")); })();
  const clipped = [], beyond = [], small = [], smallHosted = [], tiny = [], tinyHosted = [];
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (el.ownerSVGElement || el.tagName === "svg" || el.tagName === "OPTION") continue;
    const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own && vis(el)) {
      const cs = getComputedStyle(el);
      const t = el.textContent.trim().slice(0, 50);
      // The same rule as the UX audit's clippedText (tests/ux/ux-audit.mjs), so the two agree.
      if ((cs.overflowX === "hidden" || cs.overflow === "hidden") && el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== "ellipsis") clipped.push(t);
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && !inXScroller(el)) beyond.push(t);
      const fs = parseFloat(cs.fontSize);
      if (vw >= 1024 && fs < 12.95 && !el.closest('[aria-hidden="true"], .sr-only')) (chromeOf(el) ? tiny : tinyHosted).push(`${fs}px "${t}"`);
    }
    if (vw < 1024 && el.matches('button, [role="button"], [role="tab"], input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"]), select, a[href], summary') && !el.matches('[data-tap-exempt], [role="switch"], [role="checkbox"], [role="radio"]') && vis(el)) {
      const r = el.getBoundingClientRect();
      const label = `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? `[${el.getAttribute("data-testid")}]` : ""} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`;
      // The chart library's own attribution link (TradingView's logo on lightweight-charts, the same on the Chart tab)
      // is drawn by the library inside the chart: printed for information, not gated.
      if (el.matches("a#tv-attr-logo")) smallHosted.push(`${label} (chart library attribution)`);
      else if (chromeOf(el)) { if (r.width < 43.5 || r.height < 43.5) small.push(label); }
      else if (r.width < 24 || r.height < 24) small.push(label); else if (r.width < 43.5 || r.height < 43.5) smallHosted.push(label);
    }
  }
  const cols = Number(root.getAttribute("data-cols")), gridW = grid.getBoundingClientRect().width;
  const panels = Array.from(root.querySelectorAll('[data-testid="ws-panel"]')).map((s) => {
    const r = s.getBoundingClientRect();
    const d = (k) => Number(s.getAttribute(`data-${k}`));
    const gap = d("gap"), rowPx = d("row-px"), minW = Math.min(d("min-w"), cols), minH = d("min-h");
    const colW = (gridW - gap * (cols - 1)) / cols;
    const minPxW = cols === 1 ? gridW : colW * minW + gap * (minW - 1), minPxH = rowPx * minH + gap * (minH - 1);
    const body = s.querySelector('[data-testid^="ws-panel-body-"]');
    // Empty room: the body's height under its lowest drawn content (0 when the body scrolls: it is full).
    let emptyPx = 0;
    if (body) {
      const br = body.getBoundingClientRect();
      let low = br.top;
      for (const d of Array.from(body.querySelectorAll("*"))) { const r = d.getBoundingClientRect(); if (r.width > 0 && r.height > 0) low = Math.max(low, r.bottom); }
      emptyPx = body.scrollHeight > body.clientHeight + 2 ? 0 : Math.max(0, Math.round(br.bottom - low));
    }
    // Text drawn over other text inside the panel (each line box clipped to the boxes that cut it, as Part B does).
    const leaves = [];
    for (const el of Array.from(s.querySelectorAll("*"))) {
      if (el.ownerSVGElement || el.tagName === "svg" || el.tagName === "OPTION" || el.closest(".sr-only")) continue;
      const nodes = Array.from(el.childNodes).filter((x) => x.nodeType === 3 && x.textContent.trim());
      if (!nodes.length || !vis(el)) continue;
      let abs = false;
      const clips = [];
      // Absolute, fixed and sticky layers (a pinned table header over the rows scrolled under it) are left out, as in Part B.
      for (let q = el; q && q !== s.parentElement; q = q.parentElement) { const cs = getComputedStyle(q); if (cs.position === "absolute" || cs.position === "fixed" || cs.position === "sticky") abs = true; if (q !== el && (cs.overflowX !== "visible" || cs.overflowY !== "visible")) clips.push(q.getBoundingClientRect()); }
      if (abs) continue;
      const boxes = [];
      for (const x of nodes) {
        const range = document.createRange();
        range.selectNodeContents(x);
        for (const r of Array.from(range.getClientRects())) {
          let bx = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          for (const c of clips) bx = { left: Math.max(bx.left, c.left), top: Math.max(bx.top, c.top), right: Math.min(bx.right, c.right), bottom: Math.min(bx.bottom, c.bottom) };
          if (bx.right - bx.left <= 2 || bx.bottom - bx.top <= 2) continue;
          const trim = (bx.bottom - bx.top) * 0.18;
          boxes.push({ left: bx.left, top: bx.top + trim, right: bx.right, bottom: bx.bottom - trim });
        }
      }
      if (boxes.length) leaves.push({ el, boxes, text: el.textContent.trim().slice(0, 30) });
    }
    const overlaps = [];
    for (let i = 0; i < leaves.length && overlaps.length < 6; i++) for (let j = i + 1; j < leaves.length; j++) {
      const A = leaves[i], B = leaves[j];
      if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
      if (A.boxes.some((a) => B.boxes.some((c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 2 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 2))) { overlaps.push(`"${A.text}" x "${B.text}"`); if (overlaps.length >= 6) break; }
    }
    return {
      emptyPx, overlaps, minPx: d("min-px"),
      id: s.getAttribute("data-panel-id"), key: s.getAttribute("data-panel-key"), ticker: s.getAttribute("data-ticker"), pinned: s.getAttribute("data-pinned") === "1",
      x: d("x"), y: d("y"), w: d("w"), h: d("h"), minW, minH, pxW: Math.round(r.width), pxH: Math.round(r.height), minPxW: Math.round(minPxW), minPxH: Math.round(minPxH),
      top: r.top + scrollY, left: r.left, bottom: r.bottom + scrollY, right: r.right,
      // On the phone a panel is as tall as its content (capped), so only its width is held to the grid there.
      // A card drawn only as tall as its content (R-W1, data-fit-content) keeps its place: the place is measured then.
      sizeOk: cols === 1 ? r.width >= gridW - 1.5 : d("w") >= minW && d("h") >= minH && r.width >= minPxW - 1.5 && (s.getAttribute("data-fit-content") === "1" ? rowPx * d("h") + gap * (d("h") - 1) : r.height) >= minPxH - 1.5,
      fitContent: s.getAttribute("data-fit-content") === "1",
      onScreen: s.getAttribute("data-on-screen") === "1", paused: !!s.querySelector('[data-testid="ws-panel-paused"]'),
      head: shownText(s.querySelector("header")), body: shownText(body), bodyOverflowX: body ? body.scrollWidth - body.clientWidth : 0,
      slot: !!s.querySelector('[data-testid="ws-slot"]'),
    };
  });
  let overlap = 0;
  for (let i = 0; i < panels.length; i++) for (let j = i + 1; j < panels.length; j++) {
    const a = panels[i], c = panels[j];
    if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) overlap++;
  }
  return {
    overflowX: document.documentElement.scrollWidth - innerWidth, cls: root.getAttribute("data-cls"), cols, board: root.getAttribute("data-board-id"),
    save: root.getAttribute("data-save-state"), header: shownText(document.querySelector('[data-testid="ws-header"]')),
    answer: (document.querySelector('[data-testid="ws-answer"]') || {}).textContent || "",
    panels, overlap, clipped: clipped.slice(0, 12), clippedN: clipped.length, beyond: beyond.slice(0, 12), beyondN: beyond.length,
    small: small.slice(0, 12), smallN: small.length, smallHosted: smallHosted.slice(0, 8), smallHostedN: smallHosted.length,
    tiny: tiny.slice(0, 12), tinyN: tiny.length, tinyHostedN: tinyHosted.length, tinyHosted: tinyHosted.slice(0, 6),
  };
}
const wsPanelState = (p) => p.evaluate(() => Array.from(document.querySelectorAll('[data-testid="ws-panel"]')).map((s) => ({ id: s.getAttribute("data-panel-id"), key: s.getAttribute("data-panel-key"), ticker: s.getAttribute("data-ticker"), pinned: s.getAttribute("data-pinned") === "1", x: +s.getAttribute("data-x"), y: +s.getAttribute("data-y"), w: +s.getAttribute("data-w"), h: +s.getAttribute("data-h"), grabbed: s.getAttribute("data-grabbed") === "1" })));
const wsOverlap = (ps) => { for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) { const a = ps[i], c = ps[j]; if (a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h) return `${a.id} x ${c.id}`; } return null; };
const wsSave = (p) => p.evaluate(() => { const el = document.querySelector('[data-testid="ws-save-state"]'); return el ? { state: el.getAttribute("data-state"), text: el.textContent.trim() } : null; });
const wsWaitSave = (p, want, ms) => p.waitForFunction((w) => document.querySelector('[data-testid="ws-save-state"]')?.getAttribute("data-state") === w, want, { timeout: ms }).then(() => true).catch(() => false);
async function wsSetTicker(p, t) {
  await p.fill('[data-testid="ws-ticker-input"]', t);
  await p.click('[data-testid="ws-ticker-go"]');
  await p.waitForFunction((x) => document.querySelector('[data-testid="ws-root"]')?.getAttribute("data-ticker") === x, t, { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(400);
}

if (PARTS.has("W")) for (const width of [390, 1024, 1920]) {
  let ctx = null;
  try {
    const vp = { width, height: width < 768 ? 844 : width < 1920 ? 768 : 1080 };
    const o = await wsOpen(vp);
    ctx = o.ctx;
    const p = o.p;
    for (const [id, key] of WS_PRESETS) {
      const label = `workspace preset ${key} at ${width}px`;
      try {
        await wsPick(p, id);
        const ow0 = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        const m = await wsWhole(p, () => p.evaluate(wsMeasure, [...WS_OWN]));
        const vpNow = p.viewportSize();
        if (width < 600) await wsPhoneCap(p, true);
        await p.setViewportSize({ width: vpNow.width, height: Math.min(14000, (await p.evaluate(() => document.documentElement.scrollHeight)) + 40) });
        await p.waitForTimeout(3500);
        await p.screenshot({ path: `${OUT}/31-workspace-${key}-${width}.png`, fullPage: true }).catch(() => {});
        await p.setViewportSize(vpNow);
        if (width < 600) await wsPhoneCap(p, false);
        await p.waitForTimeout(500);
        const headWords = wordCount(m.header);
        // Review of #392: a Flow summary tile is one fixed height; no line of it may be cut at the tile's foot.
        const cutTiles = await p.evaluate(() => Array.from(document.querySelectorAll('[data-testid*="-flow-summary-tile-"]')).map((t) => ({ id: t.getAttribute("data-testid"), h: [t.scrollHeight, t.clientHeight], w: [t.scrollWidth, t.clientWidth] })));
        if (key === "flow" || cutTiles.length) {
          const cut = cutTiles.filter((t) => t.h[0] > t.h[1] + 1 || t.w[0] > t.w[1] + 1);
          const okTiles = cut.length === 0 && (key !== "flow" || cutTiles.length === 6);
          console.log(`${okTiles ? "PASS" : "FAIL"} ${label}: Flow summary tiles ${cutTiles.length} (6 on the Flow preset), cut ${cut.map((t) => `${t.id} ${t.w[0]}x${t.h[0]} px in ${t.w[1]}x${t.h[1]}`).join("; ") || "none"}`);
          if (!okTiles) failed = true;
        }
        const rows = m.panels.map((x) => {
          const ownFace = WS_OWN.has(x.key);
          const words = wordCount(`${x.head} ${x.body}`), headW = wordCount(x.head);
          const phoneOk = width >= 600 || (x.emptyPx <= WS_EMPTY_MAX && x.pxH <= WS_PHONE_CAP + 2);
          return { ...x, own: ownFace, words, headWords: headW, phoneOk, ok: x.sizeOk && phoneOk && x.overlaps.length === 0 && headW <= CARD_WORD_BUDGET && (!ownFace || words <= CARD_WORD_BUDGET) && !(ownFace && WS_BANNED.test(`${x.head} ${x.body}`)) && !WS_BANNED.test(x.head) && !x.paused };
        });
        const bad = rows.filter((r) => !r.ok);
        const ok = ow0 <= 0 && m.overflowX <= 0 && m.overlap === 0 && m.clippedN === 0 && m.beyondN === 0 && m.smallN === 0 && m.tinyN === 0 && headWords <= CARD_WORD_BUDGET && !WS_BANNED.test(m.header) && bad.length === 0 && m.board === id && rows.length > 0;
        wsRows[`${key}-${width}`] = { ...m, headWords, rows };
        console.log(`${ok ? "PASS" : "FAIL"} ${label}: class ${m.cls} (${m.cols} columns), ${rows.length} panels, header ${headWords} words, overflowX ${Math.max(ow0, m.overflowX)}, overlaps ${m.overlap}, clipped text ${m.clippedN}, text past the screen ${m.beyondN}, text overlaps ${rows.reduce((n, r) => n + r.overlaps.length, 0)}, ${width < 600 ? `phone panels with over ${WS_EMPTY_MAX} px empty or past the 80% cap ${rows.filter((r) => !r.phoneOk).length}, ` : ""}controls under 44 px ${m.smallN}${width < 1024 ? ` (hosted cards 24 to 44 px: ${m.smallHostedN})` : ""}, Workspace text under 13 px ${m.tinyN}${width >= 1024 ? ` (hosted cards under 13 px: ${m.tinyHostedN})` : ""}, panels under their minimum ${rows.filter((r) => !r.sizeOk).length}, save state ${m.save}`);
        console.log(`  header: ${m.header.slice(0, 200)}`);
        for (const r of rows) console.log(`  ${r.ok ? "ok  " : "BAD "} [${r.id}] ${r.key}${width < 600 ? ` (phone: ${r.pxH} px tall, empty ${r.emptyPx} px)` : ""}${r.overlaps.length ? ` OVERLAPS ${r.overlaps.join("; ")}` : ""}${r.ticker ? ` ${r.ticker}${r.pinned ? " (pinned)" : ""}` : ""}: ${r.x},${r.y} ${r.w}x${r.h} units (min ${r.minW}x${r.minH}), ${r.pxW}x${r.pxH} px (min ${r.minPxW}x${r.minPxH}), face ${r.words} words${r.own ? ` (Workspace face, budget ${CARD_WORD_BUDGET})` : " (hosted card, for information)"}, header ${r.headWords}${r.paused ? ", PAUSED" : ""}${r.bodyOverflowX > 0 ? `, scrolls sideways in its box by ${r.bodyOverflowX} px` : ""}${r.slot ? ", slot" : ""}`);
        for (const x of [...m.clipped.map((t) => `clipped "${t}"`), ...m.beyond.map((t) => `past the screen "${t}"`), ...m.small.map((t) => `small control ${t}`), ...m.tiny.map((t) => `small text ${t}`)]) console.log(`  ${x}`);
        if (m.smallHostedN) console.log(`  hosted controls 24 to 44 px (information): ${m.smallHosted.join("; ")}`);
        if (m.tinyHostedN) console.log(`  hosted text under 13 px (information): ${m.tinyHosted.join("; ")}`);
        if (!ok) failed = true;
      } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
    }

    // The GEX Sniper board on a phone, as a reader opens it: the Greek map's price row is in the panel with no scroll
    // inside it, under one line of controls; every panel's name is level with its buttons; the price charts carry their
    // level names in the key under the plot, one row a price, none written over the candles.
    if (width < 600) try {
      await wsPick(p, "preset-gex-sniper");
      const at = [];
      for (const key of ["price-chart", "greek-map"]) {
        const el = p.locator(`[data-testid="ws-panel"][data-panel-key="${key}"]`).first();
        await el.scrollIntoViewIfNeeded().catch(() => {});
        await el.locator(key === "greek-map" ? '[data-spot-row="1"]' : '[data-testid="chart-level-key"]').first().waitFor({ state: "attached", timeout: 45000 }).catch(() => {});
        await p.waitForTimeout(2500);
        await el.evaluate((e) => window.scrollBy(0, e.getBoundingClientRect().top - 170));
        await p.waitForTimeout(400);
        at.push(await el.evaluate((e) => {
          const r = e.getBoundingClientRect(), q = (s) => e.querySelector(s)?.getBoundingClientRect(), mid = (x) => x.top + x.height / 2;
          const name = q('header [data-testid^="ws-panel-handle-"] > span'), close = q('header [data-testid^="ws-panel-close-"]');
          const row = q('[data-spot-row="1"]'), box = q('[data-testid="heatseeker-grid-box"]'), line = q('[data-testid="heat-head-line"]');
          const names = Array.from(e.querySelectorAll('[data-testid="chart-level-key"] li[data-kind="price"] [data-part="prices"]')).map((x) => x.textContent);
          const lw = e.querySelector('[data-chart-engine="lightweight"]');
          return { off: name && close ? Math.round((mid(name) - mid(close)) * 10) / 10 : null, h: Math.round(r.height), row: row ? [Math.round(row.top - r.top), Math.round(row.bottom - r.top)] : null, box: box ? [Math.round(box.top - r.top), Math.round(box.bottom - r.top)] : null, line: line ? Math.round(line.height) : null, scrolled: e.querySelector('[data-testid^="ws-panel-body-"]').scrollTop, keys: names, titles: lw?.hasAttribute("data-plot-titles") ? JSON.parse(lw.getAttribute("data-plot-titles")) : null };
        }));
        await shoot(p, el, `${OUT}/31-workspace-phone-open-${key}.png`).catch(() => {});
      }
      const [c, g] = at;
      const okC = c.keys.length > 0 && new Set(c.keys).size === c.keys.length && Array.isArray(c.titles) && c.titles.length > 0 && c.titles.every((t) => t === "");
      const okG = !!g.row && !!g.box && g.scrolled === 0 && g.row[0] >= g.box[0] && g.row[1] <= Math.min(g.box[1], g.h) && g.line != null && g.line <= 60;
      const okT = at.every((x) => x.off != null && Math.abs(x.off) <= 1.5);
      console.log(`${okC && okG && okT ? "PASS" : "FAIL"} workspace GEX Sniper as opened at ${width}px: price row at ${g.row} in a ${g.h} px panel (map box ${g.box}, controls ${g.line} px); chart key ${c.keys.join(", ") || "none"}, names on the plot ${JSON.stringify(c.titles)}; panel names off their buttons' middle by ${at.map((x) => x.off).join(" and ")} px`);
      if (!(okC && okG && okT)) failed = true;
    } catch (e) { failed = true; console.log(`FAIL workspace GEX Sniper as opened at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); }

    // Ticker linking on GEX Sniper: unpinned board panels follow the box, pinned ones keep their ticker.
    try {
      await wsPick(p, "preset-gex-sniper");
      const before = await wsPanelState(p);
      await wsSetTicker(p, "QQQ");
      const after = await wsPanelState(p);
      const followers = after.filter((x) => ["price-chart", "gex-heatmap", "greek-map"].includes(x.key) && !x.pinned);
      const pinned = after.filter((x) => x.pinned);
      const okT = followers.length === 3 && followers.every((x) => x.ticker === "QQQ") && pinned.length === 2 && pinned.every((x) => x.ticker === (before.find((y) => y.id === x.id) || {}).ticker && x.ticker === "SPY");
      // What the unpinned chart draws follows too (the prop reaches the card): its head names QQQ.
      const drawn = await p.waitForFunction(() => /QQQ/.test(document.querySelector('[data-panel-id="gs-1"] [data-testid="ws-chart-head"]')?.textContent || ""), null, { timeout: 30000 }).then(() => true).catch(() => false);
      const pinnedDrawn = await p.evaluate(() => document.querySelector('[data-panel-id="gs-2"] [data-testid="ws-chart-head"]')?.textContent || "(not on screen)");
      const okAll = okT && drawn && !/QQQ/.test(pinnedDrawn);
      console.log(`${okAll ? "PASS" : "FAIL"} workspace ticker linking at ${width}px: board ticker QQQ; unpinned ${followers.map((x) => `${x.id} ${x.ticker}`).join(", ")}; pinned ${pinned.map((x) => `${x.id} ${x.ticker}`).join(", ")}; unpinned chart draws QQQ ${drawn}; pinned chart head "${pinnedDrawn.slice(0, 40)}"`);
      if (!okAll) failed = true;
      if (width === 1024) {
        // Pin one to its ticker, move the board on: the pinned one stays; unpin: it follows again.
        await p.click('[data-testid="ws-panel-pin-gs-1"]');
        await wsSetTicker(p, "IWM");
        const s1 = (await wsPanelState(p)).find((x) => x.id === "gs-1");
        await p.click('[data-testid="ws-panel-pin-gs-1"]');
        await p.waitForTimeout(400);
        const s2 = (await wsPanelState(p)).find((x) => x.id === "gs-1");
        const okP = s1.pinned && s1.ticker === "QQQ" && !s2.pinned && s2.ticker === "IWM";
        console.log(`${okP ? "PASS" : "FAIL"} workspace pin toggle at 1024px: pinned ${s1.pinned} on ${s1.ticker} while the board is IWM; unpinned follows ${s2.ticker}`);
        if (!okP) failed = true;
        // The Chart tab's own ticker is not moved by the board ticker.
        await gotoTab(p, "chart");
        const sym = await p.locator('[data-testid="text-chart-symbol"]').first().textContent({ timeout: 30000 }).catch(() => null);
        const okC = (sym || "").trim() === "SPY";
        console.log(`${okC ? "PASS" : "FAIL"} workspace board ticker leaves the Chart tab alone at 1024px: Chart tab shows "${(sym || "").trim()}"`);
        if (!okC) failed = true;
        await gotoTab(p, "workspace");
        await p.locator('[data-testid="ws-root"]').waitFor({ timeout: 30000 });
      }
    } catch (e) { failed = true; console.log(`FAIL workspace ticker linking at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); }

    if (width === 1024) {
      // Keyboard: Enter picks up, arrows move, Shift+arrows resize, Enter drops; Escape puts back.
      try {
        await wsPick(p, "preset-gex-sniper");
        const s0 = await wsPanelState(p);
        const h1 = p.locator('[data-testid="ws-panel-handle-gs-1"]');
        await h1.focus();
        await p.keyboard.press("Enter");
        const grabbed = (await wsPanelState(p)).find((x) => x.id === "gs-1").grabbed;
        await p.keyboard.press("ArrowDown");
        await p.keyboard.press("Shift+ArrowLeft");
        await p.keyboard.press("Enter");
        await p.waitForTimeout(300);
        const s1 = await wsPanelState(p);
        const g1 = s1.find((x) => x.id === "gs-1"), g2 = s1.find((x) => x.id === "gs-2");
        const okMove = grabbed && g1.x === 0 && g1.y === 1 && g1.w === 6 && g1.h === 9 && g2.y >= 10 && !wsOverlap(s1);
        const h3 = p.locator('[data-testid="ws-panel-handle-gs-3"]');
        await h3.focus();
        await p.keyboard.press("Enter");
        await p.keyboard.press("ArrowLeft");
        await p.keyboard.press("ArrowLeft");
        const mid = (await wsPanelState(p)).find((x) => x.id === "gs-3");
        await p.keyboard.press("Escape");
        await p.waitForTimeout(300);
        const s2 = await wsPanelState(p);
        const g3 = s2.find((x) => x.id === "gs-3"), g3o = s0.find((x) => x.id === "gs-3");
        const tab = await p.evaluate(() => !!document.querySelector('[data-testid="ws-root"]'));
        const okEsc = mid.x === g3o.x - 2 && g3.x === g3o.x && g3.y === g3o.y && !g3.grabbed && tab;
        const ok = okMove && okEsc;
        console.log(`${ok ? "PASS" : "FAIL"} workspace keyboard move at 1024px: picked up ${grabbed}; after Down and Shift+Left gs-1 at ${g1.x},${g1.y} ${g1.w}x${g1.h} (want 0,1 6x9), gs-2 pushed to row ${g2.y}, overlap ${wsOverlap(s1) ?? "none"}; Escape put gs-3 back to ${g3.x},${g3.y} from ${mid.x} (was ${g3o.x},${g3o.y}); still on the Workspace ${tab}`);
        if (!ok) failed = true;
        // Reset to preset puts it back.
        await p.click('[data-testid="ws-board-menu"]');
        await p.click('[data-testid="ws-board-reset"]');
        await p.click('[data-testid="ws-board-reset-confirm"]');
        await p.waitForTimeout(400);
        const r = (await wsPanelState(p)).find((x) => x.id === "gs-1");
        const okR = r.x === 0 && r.y === 0 && r.w === 7 && r.h === 9;
        console.log(`${okR ? "PASS" : "FAIL"} workspace reset to preset at 1024px: gs-1 at ${r.x},${r.y} ${r.w}x${r.h}`);
        if (!okR) failed = true;
      } catch (e) { failed = true; console.log(`FAIL workspace keyboard move at 1024px: ` + String((e && e.message) || e).split("\n")[0]); }

      // Auto-arrange: one layout for one board, every panel at or above its minimum, none overlapping.
      try {
        await wsPick(p, "preset-confluence");
        await p.click('[data-testid="ws-autoarrange"]');
        await p.waitForTimeout(400);
        const a1 = await wsPanelState(p);
        await p.click('[data-testid="ws-autoarrange"]');
        await p.waitForTimeout(400);
        const a2 = await wsPanelState(p);
        const ok = JSON.stringify(a1) === JSON.stringify(a2) && !wsOverlap(a1) && a1[0]?.key === "game-plan";
        console.log(`${ok ? "PASS" : "FAIL"} workspace auto-arrange at 1024px: ${a1.map((x) => `${x.key} ${x.x},${x.y} ${x.w}x${x.h}`).join("; ")}; same twice ${JSON.stringify(a1) === JSON.stringify(a2)}; overlap ${wsOverlap(a1) ?? "none"}`);
        if (!ok) failed = true;
      } catch (e) { failed = true; console.log(`FAIL workspace auto-arrange at 1024px: ` + String((e && e.message) || e).split("\n")[0]); }

      // Add panel: the searchable list; then the Schwab budget refuses a ninth option chain.
      try {
        await wsPick(p, "preset-flow");
        const n0 = (await wsPanelState(p)).length;
        await p.click('[data-testid="ws-add"]');
        await p.fill('[data-testid="ws-add-search"]', "heat");
        const hasHeat = await p.locator('[data-testid="ws-add-gex-heatmap"]').isVisible().catch(() => false);
        const hasMag = await p.locator('[data-testid="ws-add-mag7"]').count();
        await p.click('[data-testid="ws-add-gex-heatmap"]');
        await p.waitForTimeout(500);
        const s = await wsPanelState(p);
        const okA = hasHeat && hasMag === 0 && s.length === n0 + 1 && s.some((x) => x.key === "gex-heatmap") && !wsOverlap(s);
        console.log(`${okA ? "PASS" : "FAIL"} workspace add panel at 1024px: search "heat" lists the heat map ${hasHeat}, hides Mag 7 ${hasMag === 0}; panels ${n0} -> ${s.length}, overlap ${wsOverlap(s) ?? "none"}`);
        if (!okA) failed = true;
        // Seven Unusual activity panels (each reads its ticker's chain) pinned to seven tickers on the Flow board, then
        // a ninth ticker refused. (Net premium reads the stored record, not a chain, so it no longer counts: HMDI-2.)
        await wsPick(p, "preset-flow");
        const addKey = async (k) => { await p.click('[data-testid="ws-add"]'); await p.fill('[data-testid="ws-add-search"]', ""); await p.click(`[data-testid="ws-add-${k}"]`); await p.waitForTimeout(300); };
        for (const [i, t] of ["NVDA", "AAPL", "MSFT", "GOOGL", "AMZN", "META", "TSLA"].entries()) {
          await wsSetTicker(p, t);
          await addKey("ticker-flow");
          await p.click(`[data-testid="ws-panel-pin-tf${i + 1}"]`);
          await p.waitForTimeout(200);
        }
        await wsSetTicker(p, "SPY");
        // Eight chains now (seven pins and SPY). Pin the board's options flow to SPY, then move the board to IWM:
        // the unpinned flow alerts would make a ninth chain, so the change is refused and the board stays on SPY.
        await p.click('[data-testid="ws-panel-pin-f-1"]');
        await p.waitForTimeout(200);
        const before = (await wsPanelState(p)).length;
        await p.fill('[data-testid="ws-ticker-input"]', "IWM");
        await p.click('[data-testid="ws-ticker-go"]');
        await p.waitForTimeout(500);
        const after = (await wsPanelState(p)).length;
        const notice = (await p.locator('[data-testid="ws-notice"]').textContent({ timeout: 3000 }).catch(() => "")) || "";
        const tick = await p.evaluate(() => document.querySelector('[data-testid="ws-root"]')?.getAttribute("data-ticker"));
        const okB = after === before && tick === "SPY" && /at most 8 option chains/.test(notice);
        console.log(`${okB ? "PASS" : "FAIL"} workspace Schwab budget at 1024px: a ninth chain refused (board ticker stays ${tick}, panels ${before} -> ${after}): "${notice.slice(0, 160)}"`);
        if (!okB) failed = true;
        await p.click('[data-testid="ws-add-close"]').catch(() => {});
      } catch (e) { failed = true; console.log(`FAIL workspace add panel at 1024px: ` + String((e && e.message) || e).split("\n")[0]); }

      // Board actions: new (control characters dropped), rename, delete with a confirm.
      try {
        const count = () => p.locator('[data-testid="ws-board-select"] option').count();
        const n0 = await count();
        await p.click('[data-testid="ws-board-menu"]');
        await p.click('[data-testid="ws-board-new"]');
        await p.fill('[data-testid="ws-name-input"]', "Scan\u0007 board");
        await p.click('[data-testid="ws-name-save"]');
        await p.waitForTimeout(400);
        const name1 = await p.locator('[data-testid="ws-board-select"] option:checked').textContent();
        const empty = await p.locator('[data-testid="ws-empty"]').isVisible().catch(() => false);
        await p.click('[data-testid="ws-board-menu"]');
        await p.click('[data-testid="ws-board-rename"]');
        await p.fill('[data-testid="ws-name-input"]', "x".repeat(41));
        await p.click('[data-testid="ws-name-save"]');
        const tooLong = await p.locator('[data-testid="ws-name-bad"]').isVisible().catch(() => false);
        await p.fill('[data-testid="ws-name-input"]', "Renamed board");
        await p.click('[data-testid="ws-name-save"]');
        await p.waitForTimeout(300);
        const name2 = await p.locator('[data-testid="ws-board-select"] option:checked').textContent();
        await p.click('[data-testid="ws-board-menu"]');
        await p.click('[data-testid="ws-board-delete"]');
        const asked = await p.locator('[data-testid="ws-board-delete-confirm"]').isVisible();
        await p.click('[data-testid="ws-board-delete-confirm"]');
        await p.waitForTimeout(400);
        const n2 = await count();
        const ok = name1 === "Scan board" && empty && tooLong && name2 === "Renamed board" && asked && n2 === n0;
        console.log(`${ok ? "PASS" : "FAIL"} workspace board actions at 1024px: new "${name1}" (empty ${empty}), a 41-character name refused ${tooLong}, renamed "${name2}", delete asked first ${asked}, boards ${n0} -> ${n0 + 1} -> ${n2}`);
        if (!ok) failed = true;
      } catch (e) { failed = true; console.log(`FAIL workspace board actions at 1024px: ` + String((e && e.message) || e).split("\n")[0]); }

      // The demo: "demo: not saved", and not one write sent in all of the above.
      const sv = await wsSave(p);
      const okD = sv?.state === "demo" && /demo: not saved/.test(sv.text) && o.writes.length === 0;
      console.log(`${okD ? "PASS" : "FAIL"} workspace demo never writes at 1024px: save state "${sv?.text}", writes sent ${o.writes.length}`);
      if (!okD) failed = true;
    }

    if (width === 390) {
      // Phone: Arrange shows 44 px up and down buttons; the tab swipe is off while arranging.
      try {
        await wsPick(p, "preset-gex-sniper");
        await p.evaluate(() => window.scrollTo(0, 0));
        const order0 = (await wsPanelState(p)).map((x) => x.id);
        await p.click('[data-testid="ws-arrange-phone"]');
        await p.waitForTimeout(300);
        const swipeOff = await p.evaluate(() => document.querySelector("main")?.hasAttribute("data-no-swipe") ?? false);
        const sizes = await p.evaluate(() => ["up", "down"].map((d) => { const el = document.querySelector(`[data-testid="ws-panel-${d}-gs-1"]`); const r = el?.getBoundingClientRect(); return r ? [Math.round(r.width), Math.round(r.height)] : null; }));
        await p.click('[data-testid="ws-panel-down-gs-1"]');
        await p.waitForTimeout(400);
        const order1 = (await wsPanelState(p)).map((x) => x.id);
        await p.click('[data-testid="ws-arrange-phone"]');
        await p.waitForTimeout(300);
        const swipeBack = await p.evaluate(() => !document.querySelector("main")?.hasAttribute("data-no-swipe"));
        const ok = swipeOff && swipeBack && sizes[1] && sizes[1][0] >= 44 && sizes[1][1] >= 44 && order1[0] === order0[1] && order1[1] === order0[0];
        console.log(`${ok ? "PASS" : "FAIL"} workspace phone arrange at 390px: swipe off while arranging ${swipeOff}, back on after ${swipeBack}; up/down buttons ${JSON.stringify(sizes)} px; order ${order0.join(",")} -> ${order1.join(",")}`);
        if (!ok) failed = true;
      } catch (e) { failed = true; console.log(`FAIL workspace phone arrange at 390px: ` + String((e && e.message) || e).split("\n")[0]); }
    }

    await closeCtx(ctx);
    ctx = null;
  } catch (e) { failed = true; console.log(`FAIL workspace at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// Fit height at 1920 x 1080 and 1440 x 900: every panel at least its readable height (data-min-px, header included);
// a board that cannot fit at those heights scrolls and says "Fit: board taller than screen"; one that fits does not.
if (PARTS.has("W")) for (const vp of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }]) {
  let ctx = null;
  try {
    const o = await wsOpen(vp);
    ctx = o.ctx;
    const p = o.p;
    await p.click('[data-testid="ws-fit"]');
    for (const [id, key] of WS_PRESETS) {
      await wsPick(p, id);
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.waitForTimeout(800);
      const f = await p.evaluate(() => {
        const r = document.querySelector('[data-testid="ws-root"]'), g = document.querySelector('[data-testid="ws-grid"]').getBoundingClientRect();
        // The panel's place on the grid (a card drawn only as tall as its content keeps it: R-W1, data-fit-content).
        const placePx = (x) => { const d = (k) => Number(x.getAttribute(`data-${k}`)); return d("row-px") * d("h") + d("gap") * (d("h") - 1); };
        const panels = Array.from(document.querySelectorAll('[data-testid="ws-panel"]')).map((x) => ({ id: x.getAttribute("data-panel-id"), key: x.getAttribute("data-panel-key"), h: Math.round(x.getAttribute("data-fit-content") === "1" ? placePx(x) : x.getBoundingClientRect().height), min: Number(x.getAttribute("data-min-px")) }));
        return { fit: r.getAttribute("data-fit"), taller: r.getAttribute("data-fit-taller") === "1", chip: !!document.querySelector('[data-testid="ws-fit-taller"]'), row: Number(r.getAttribute("data-row-px")), bottom: Math.round(g.bottom), vh: innerHeight, panels, overflowX: document.documentElement.scrollWidth - innerWidth };
      });
      const short = f.panels.filter((x) => x.h < x.min - 1);
      // The charts are drawn in Fit mode, not empty strips (review of #368): lit pixels in the first chart's area.
      let lit = null;
      if (key === "gex-sniper") {
        await p.waitForTimeout(2500);
        const png = await p.locator('[data-panel-id="gs-1"] .bc-chart').first().screenshot({ timeout: 10000 }).catch(() => null);
        lit = png ? litShare(png, 0, 10000, 60).share : 0;
      }
      const ok = (lit == null || lit >= 0.01) && f.fit === "1" && short.length === 0 && f.overflowX <= 0 && f.chip === f.taller && (f.taller ? f.bottom > f.vh - 26 : f.bottom <= f.vh + 2);
      console.log(`${ok ? "PASS" : "FAIL"} workspace fit height ${key} at ${vp.width}x${vp.height}: rows ${f.row} px, board bottom ${f.bottom} px in a ${f.vh} px window, ${f.taller ? "taller than the screen (chip shown " + f.chip + ")" : "fits"}; panels under their readable height ${short.length}${short.length ? ` (${short.map((x) => `${x.key} ${x.h}/${x.min}`).join(", ")})` : ""}; tallest minimum ${Math.max(...f.panels.map((x) => x.min))} px${lit == null ? "" : `; SPX chart drawn (lit share ${lit.toFixed(3)})`}`);
      if (!ok) failed = true;
      if (key === "gex-sniper") {
        await p.setViewportSize({ width: vp.width, height: Math.max(vp.height, f.bottom + 60) });
        await p.waitForTimeout(4000);
        await p.screenshot({ path: `${OUT}/31-workspace-gex-sniper-${vp.width}-fit.png`, fullPage: true }).catch(() => {});
        await p.setViewportSize(vp);
        await p.waitForTimeout(500);
      }
    }
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL workspace fit height at ${vp.width}x${vp.height}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// The desktop tab strip with the Workspace in it (13 tabs) at 1024, 1232 and 1440 px: every label keeps its padding
// and a gap to the next (the strip scrolls sideways instead), and the page does not scroll sideways.
if (PARTS.has("W")) for (const width of [1024, 1232, 1440]) {
  let ctx = null;
  try {
    const o = await wsOpen({ width, height: 800 });
    ctx = o.ctx;
    const t = await o.p.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('[data-testid="tabs-dashboard"] [role="tab"]'));
      const label = (el) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return { left: b.left, right: b.right }; };
      const rows = tabs.map((el) => { const b = el.getBoundingClientRect(), l = label(el); return { id: el.getAttribute("data-testid"), left: b.left, right: b.right, padL: l.left - b.left, padR: b.right - l.right, l }; });
      let minGap = Infinity, minPad = Infinity;
      for (let i = 0; i < rows.length; i++) { minPad = Math.min(minPad, rows[i].padL, rows[i].padR); if (i) minGap = Math.min(minGap, rows[i].l.left - rows[i - 1].l.right); }
      const strip = document.querySelector(".tabs-scroll-container");
      const ws = document.querySelector('[data-testid="tab-workspace"]').getBoundingClientRect(), sr = strip.getBoundingClientRect();
      return { n: rows.length, minGap: Math.round(minGap), minPad: Math.round(minPad), scrolls: strip.scrollWidth > strip.clientWidth + 1, wsInView: ws.left >= sr.left - 1 && ws.right <= sr.right + 1, overflowX: document.documentElement.scrollWidth - innerWidth };
    });
    const ok = t.n === 13 && t.minGap >= 16 && t.minPad >= 10 && t.wsInView && t.overflowX <= 0;
    console.log(`${ok ? "PASS" : "FAIL"} workspace tab strip at ${width}px: ${t.n} tabs, smallest gap between labels ${t.minGap} px, smallest padding ${t.minPad} px, strip scrolls ${t.scrolls}, Workspace tab in view ${t.wsInView}, page overflowX ${t.overflowX}`);
    if (!ok) failed = true;
    await o.p.locator('[data-testid="tabs-dashboard"]').screenshot({ path: `${OUT}/31-workspace-tabstrip-${width}.png` }).catch(() => {});
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL workspace tab strip at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// Saving on (the personal edition): the edition and the boards route are stubbed in the browser, so the demo server
// stays read-only. A new server gets the four presets after the 800 ms wait; a failed save says "not saved, retrying"
// and recovers to "saved" on its own.
if (PARTS.has("W")) try {
  const stub = { fail: false, puts: [], firstPutAt: null };
  let mountAt = 0;
  const { ctx, p } = await wsOpen({ width: 1024, height: 768 }, async (c) => {
    await guardRoute(c, (u) => new URL(u).pathname === "/api/health", async (r) => {
      const res = await r.fetch();
      let j = {};
      try { j = await res.json(); } catch { /* keep {} */ }
      await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...j, edition: "personal" }) });
    });
    await guardRoute(c, (u) => new URL(u).pathname.startsWith("/api/workspace/boards"), async (r, req) => {
      const path = new URL(req.url()).pathname;
      if (req.method() === "GET") { if (!mountAt) mountAt = Date.now(); return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ boards: [], limits: {} }) }); }
      stub.puts.push({ path, at: Date.now(), failed: stub.fail });
      if (!stub.firstPutAt) stub.firstPutAt = Date.now();
      if (stub.fail) return r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "stub failure for the scan" }) });
      let body = {};
      try { body = req.postDataJSON() || {}; } catch { body = {}; }
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ board: { ...body, id: path.split("/").pop(), version: stub.puts.length, updatedAt: Date.now() } }) });
    });
  });
  const seeded = await wsWaitSave(p, "saved", 15000);
  const seedPuts = stub.puts.length;
  const waited = stub.firstPutAt && mountAt ? stub.firstPutAt - mountAt : null;
  stub.fail = true;
  await p.locator('[data-testid="ws-panel-handle-gs-1"]').focus();
  await p.keyboard.press("Enter"); await p.keyboard.press("ArrowDown"); await p.keyboard.press("Enter");
  const saving = await wsWaitSave(p, "saving", 2000);
  const retrying = await wsWaitSave(p, "retrying", 6000);
  const retryText = (await wsSave(p))?.text || "";
  const errLine = (await p.locator('[data-testid="ws-save-error"]').textContent({ timeout: 2000 }).catch(() => "")) || "";
  stub.fail = false;
  const recovered = await wsWaitSave(p, "saved", 15000);
  const ok = seeded && seedPuts >= 4 && waited != null && waited >= 600 && saving && retrying && retryText === "not saved, retrying" && /Last save failed/.test(errLine) && recovered;
  console.log(`${ok ? "PASS" : "FAIL"} workspace saving states at 1024px: presets saved ${seeded} (${seedPuts} writes, first ${waited ?? "?"} ms after the read), then "saving" ${saving}, "${retryText}" ${retrying} ("${errLine.slice(0, 80)}"), back to saved ${recovered}; writes ${stub.puts.length} (${stub.puts.filter((x) => x.failed).length} refused by the stub)`);
  if (!ok) failed = true;
  await closeCtx(ctx);
} catch (e) { failed = true; console.log("FAIL workspace saving states at 1024px: " + String((e && e.message) || e).split("\n")[0]); }
// Owner review 2026-12-20 at 1440 x 900 (R-W7, R-W1):
// - a drag: GEX Sniper's first heat map dropped on the first price chart; the panels it does not land on keep their
//   places and the board grows no taller (it used to send the panels under it down the board);
// - Add panel: the list in coloured groups, one per home tab; a new panel lands at the top of the board in view;
// - every panel type on a board, every minimise or collapse control inside each clicked: no card stands more than
//   56 px taller than its content (an empty backdrop), and each folded card says so (data-fit-content).
if (PARTS.has("W")) {
  let ctx = null;
  const W = 1440;
  try {
    const o = await wsOpen({ width: W, height: 900 });
    ctx = o.ctx;
    const p = o.p;
    // The drag.
    try {
      await wsPick(p, "preset-gex-sniper");
      await p.evaluate(() => window.scrollTo(0, 0));
      const s0 = await wsPanelState(p);
      const g = await p.evaluate(() => { const el = document.querySelector('[data-testid="ws-grid"]'); const r = el.getBoundingClientRect(); const pn = document.querySelector('[data-testid="ws-panel"]'); return { w: r.width, cols: Number(document.querySelector('[data-testid="ws-root"]').getAttribute("data-cols")), gap: Number(pn.getAttribute("data-gap")) }; });
      const step = (g.w - g.gap * (g.cols - 1)) / g.cols + g.gap;
      const from = s0.find((x) => x.id === "gs-3"), onto = s0.find((x) => x.id === "gs-1");
      const hb = await p.locator('[data-testid="ws-panel-handle-gs-3"]').boundingBox();
      const sx = hb.x + Math.min(40, hb.width / 2), sy = hb.y + hb.height / 2;
      await p.mouse.move(sx, sy);
      await p.mouse.down();
      const dx = (onto.x - from.x) * step;
      for (let k = 1; k <= 8; k++) { await p.mouse.move(sx + (dx * k) / 8, sy); await p.waitForTimeout(40); }
      await p.mouse.up();
      await p.waitForTimeout(500);
      const s1 = await wsPanelState(p);
      const moved = s1.find((x) => x.id === "gs-3"), hit = s1.find((x) => x.id === "gs-1");
      const kept = ["gs-2", "gs-4", "gs-5"].filter((id) => { const a = s0.find((x) => x.id === id), b2 = s1.find((x) => x.id === id); return a && b2 && a.x === b2.x && a.y === b2.y; });
      const rows0 = Math.max(...s0.map((x) => x.y + x.h)), rows1 = Math.max(...s1.map((x) => x.y + x.h));
      const okD = moved.x === onto.x && moved.y === onto.y && kept.length === 3 && hit.y === onto.y && rows1 <= rows0 && !wsOverlap(s1);
      console.log(`${okD ? "PASS" : "FAIL"} workspace drag keeps the others in place at ${W}px: gs-3 (heat map) ${from.x},${from.y} -> ${moved.x},${moved.y}; gs-1 (price chart) it landed on ${onto.x},${onto.y} -> ${hit.x},${hit.y}; untouched panels in place ${kept.length} of 3 (${kept.join(", ")}); board rows ${rows0} -> ${rows1}; overlap ${wsOverlap(s1) ?? "none"}`);
      if (!okD) failed = true;
    } catch (e) { failed = true; console.log(`FAIL workspace drag keeps the others in place at ${W}px: ` + String((e && e.message) || e).split("\n")[0]); }
    // The review's case (R-W7): on Confluence, Game plan (c-1, 5 wide) dropped on the Price chart (c-2, 7 wide). The
    // chart swaps into Game plan's old place (narrowed to fit), nothing else moves, the board grows no taller (it went
    // from 39 to 48 rows, the chart to row 39, before).
    try {
      await wsPick(p, "preset-confluence");
      await p.evaluate(() => window.scrollTo(0, 0));
      const s0 = await wsPanelState(p);
      const g = await p.evaluate(() => { const el = document.querySelector('[data-testid="ws-grid"]'); const r = el.getBoundingClientRect(); const pn = document.querySelector('[data-testid="ws-panel"]'); return { w: r.width, cols: Number(document.querySelector('[data-testid="ws-root"]').getAttribute("data-cols")), gap: Number(pn.getAttribute("data-gap")) }; });
      const step = (g.w - g.gap * (g.cols - 1)) / g.cols + g.gap;
      const from = s0.find((x) => x.id === "c-1"), onto = s0.find((x) => x.id === "c-2");
      const hb = await p.locator('[data-testid="ws-panel-handle-c-1"]').boundingBox();
      const sx = hb.x + Math.min(40, hb.width / 2), sy = hb.y + hb.height / 2;
      await p.mouse.move(sx, sy);
      await p.mouse.down();
      const dx = (onto.x - from.x) * step;
      for (let k = 1; k <= 8; k++) { await p.mouse.move(sx + (dx * k) / 8, sy); await p.waitForTimeout(40); }
      await p.mouse.up();
      await p.waitForTimeout(500);
      const s1 = await wsPanelState(p);
      const moved = s1.find((x) => x.id === "c-1"), hit = s1.find((x) => x.id === "c-2");
      const rest = s0.filter((x) => x.id !== "c-1" && x.id !== "c-2");
      const kept = rest.filter((a) => { const b2 = s1.find((x) => x.id === a.id); return b2 && a.x === b2.x && a.y === b2.y; });
      const rows0 = Math.max(...s0.map((x) => x.y + x.h)), rows1 = Math.max(...s1.map((x) => x.y + x.h));
      const far = s1.filter((x) => x.id !== "c-1").map((x) => ({ x, was: s0.find((y) => y.id === x.id) })).filter(({ x, was }) => was && Math.abs(x.y - was.y) > was.h + moved.h);
      const okC = moved.x === onto.x && moved.y === onto.y && hit.y === from.y && kept.length === rest.length && rows1 <= rows0 && far.length === 0 && !wsOverlap(s1);
      console.log(`${okC ? "PASS" : "FAIL"} workspace drag on Confluence at ${W}px: Game plan ${from.x},${from.y} -> ${moved.x},${moved.y}; the Price chart it landed on ${onto.x},${onto.y} ${onto.w}x${onto.h} -> ${hit.x},${hit.y} ${hit.w}x${hit.h}; untouched panels in place ${kept.length} of ${rest.length}; board rows ${rows0} -> ${rows1}; moved past its height ${far.length}; overlap ${wsOverlap(s1) ?? "none"}`);
      if (!okC) failed = true;
      await p.click('[data-testid="ws-board-menu"]');
      await p.click('[data-testid="ws-board-reset"]');
      await p.click('[data-testid="ws-board-reset-confirm"]');
      await p.waitForTimeout(400);
    } catch (e) { failed = true; console.log(`FAIL workspace drag on Confluence at ${W}px: ` + String((e && e.message) || e).split("\n")[0]); }
    // Add panel: coloured groups; a new panel at the top, in view.
    try {
      await wsPick(p, "preset-gex-sniper");
      await p.click('[data-testid="ws-board-menu"]');
      await p.click('[data-testid="ws-board-reset"]');
      await p.click('[data-testid="ws-board-reset-confirm"]');
      await p.waitForTimeout(400);
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.click('[data-testid="ws-add"]');
      const groups = await p.evaluate(() => Array.from(document.querySelectorAll('[data-testid="ws-addlist-group"]')).map((gq) => {
        const btn = gq.querySelector('button[data-testid^="ws-add-"]');
        return { home: gq.getAttribute("data-home"), n: gq.querySelectorAll('button[data-testid^="ws-add-"]').length, edge: btn ? getComputedStyle(btn).borderLeftColor : "", width: btn ? parseFloat(getComputedStyle(btn).borderLeftWidth) : 0 };
      }));
      const colours = new Set(groups.map((x) => x.edge)).size;
      await p.click('[data-testid="ws-add-game-plan"]');
      await p.waitForTimeout(1500);
      const s2 = await wsPanelState(p);
      const added = s2.find((x) => x.key === "game-plan");
      const view = added ? await p.evaluate((id) => { const r = document.querySelector(`[data-panel-id="${id}"]`).getBoundingClientRect(); return { top: Math.round(r.top), vh: innerHeight }; }, added.id) : null;
      const okA = groups.length >= 6 && colours >= 6 && groups.every((x) => x.width >= 2) && !!added && added.y === 0 && !!view && view.top >= -2 && view.top < view.vh && !wsOverlap(s2);
      console.log(`${okA ? "PASS" : "FAIL"} workspace new panel near the top at ${W}px: the list in ${groups.length} groups (${groups.map((x) => `${x.home} ${x.n}`).join(", ")}), ${colours} edge colours; Game plan placed at ${added ? `${added.x},${added.y} ${added.w}x${added.h}` : "nowhere"}, its top ${view ? view.top : "?"} px in a ${view ? view.vh : "?"} px window; overlap ${wsOverlap(s2) ?? "none"}`);
      if (!okA) failed = true;
    } catch (e) { failed = true; console.log(`FAIL workspace new panel near the top at ${W}px: ` + String((e && e.message) || e).split("\n")[0]); }
    // Every panel type, collapsed.
    try {
      await p.click('[data-testid="ws-add"]').catch(() => {});
      const keys = await p.evaluate(() => Array.from(document.querySelectorAll('[data-testid="ws-addlist-groups"] button[data-testid^="ws-add-"]')).map((x) => x.getAttribute("data-testid").slice("ws-add-".length)));
      await p.click('[data-testid="ws-add-close"]').catch(() => {});
      const all = [];
      for (let i = 0; i < keys.length; i += 20) {
        const batch = keys.slice(i, i + 20);
        await p.click('[data-testid="ws-board-menu"]');
        await p.click('[data-testid="ws-board-new"]');
        await p.fill('[data-testid="ws-name-input"]', `Collapse scan ${i / 20 + 1}`);
        await p.click('[data-testid="ws-name-save"]');
        await p.waitForTimeout(400);
        for (const k of batch) {
          await p.click('[data-testid="ws-add"]');
          await p.click(`[data-testid="ws-add-${k}"]`);
          await p.waitForTimeout(150);
        }
        const rows = await wsWhole(p, async () => {
          // Every fold control (marked data-ws-fold, with aria-expanded): first each closed one opened (so every control
          // is used, not only those open as served), then every open one, and every open <details>, folded. The folds
          // twice: a fold can show a fold control that was hidden (a section inside a section).
          const clicked = {};
          const found = await p.evaluate(() => {
            const n = {};
            for (const s of Array.from(document.querySelectorAll('[data-testid="ws-panel"]'))) {
              const body = s.querySelector('[data-testid^="ws-panel-body-"]');
              if (!body) continue;
              const ctl = Array.from(body.querySelectorAll('[data-ws-fold][aria-expanded="false"]'));
              for (const b of ctl) b.click();
              n[s.getAttribute("data-panel-id")] = body.querySelectorAll("[data-ws-fold]").length;
            }
            return n;
          });
          await p.waitForTimeout(1500);
          const places0 = await wsPanelState(p);
          for (let pass = 0; pass < 2; pass++) {
            const n = await p.evaluate(() => {
              const n = {};
              for (const s of Array.from(document.querySelectorAll('[data-testid="ws-panel"]'))) {
                const body = s.querySelector('[data-testid^="ws-panel-body-"]');
                if (!body) continue;
                const ctl = [...Array.from(body.querySelectorAll('[data-ws-fold][aria-expanded="true"]')), ...Array.from(body.querySelectorAll("details[open] > summary"))];
                for (const b of ctl) b.click();
                n[s.getAttribute("data-panel-id")] = ctl.length;
              }
              return n;
            });
            for (const [k, v] of Object.entries(n)) clicked[k] = (clicked[k] || 0) + v;
            await p.waitForTimeout(1500);
          }
          const places1 = await wsPanelState(p);
          const shrunk = new Set(places1.filter((a) => { const b0 = places0.find((x) => x.id === a.id); return b0 && a.h < b0.h; }).map((a) => a.id));
          return p.evaluate((clicked) => Array.from(document.querySelectorAll('[data-testid="ws-panel"]')).map((s) => {
            const body = s.querySelector('[data-testid^="ws-panel-body-"]');
            const sr = s.getBoundingClientRect();
            let low = body.getBoundingClientRect().top;
            for (const d of Array.from(body.querySelectorAll("*"))) { const r = d.getBoundingClientRect(); if (r.width > 0 && r.height > 0) low = Math.max(low, r.bottom); }
            const scrolls = body.scrollHeight > body.clientHeight + 2;
            // A scroll affordance: a scrollbar drawn beside the content (its width taken from the body).
            const bar = body.offsetWidth - body.clientWidth > 0;
            return {
              scrolls, bar, scrollPx: body.scrollHeight - body.clientHeight,
              id: s.getAttribute("data-panel-id"), key: s.getAttribute("data-panel-key"), collapsed: clicked[s.getAttribute("data-panel-id")] || 0,
              placeholder: !!body.querySelector("[data-ws-placeholder]"), errorCard: !!body.querySelector('[data-testid="error-boundary"], [role="alert"][data-error]'),
              fit: s.getAttribute("data-fit-content") === "1", cardPx: Math.round(sr.height), empty: scrolls ? 0 : Math.max(0, Math.round(sr.bottom - low)),
            };
          }), clicked).then((rows) => rows.map((r) => ({ ...r, controls: found[r.id] || 0, shrunk: shrunk.has(r.id), hides: r.scrolls && (r.fit || shrunk.has(r.id)) })));
        }, 6000);
        all.push(...rows);
      }
      const drawn = all.filter((r) => !r.placeholder);
      const bad = drawn.filter((r) => r.empty > 56);
      const hides = drawn.filter((r) => r.hides);
      const types = new Set(all.map((r) => r.key)).size;
      const nCtl = all.reduce((n, r) => n + r.collapsed, 0);
      const nFound = all.reduce((n, r) => n + r.controls, 0);
      // A fold changes no saved place (re-check of #380: a shrink that was saved while the fold itself was not came back
      // after a reload drawn expanded in the short place, scrolling, with its controls doing nothing).
      const nShrunk = all.filter((r) => r.shrunk).length;
      const okC = types === keys.length && keys.length > 0 && bad.length === 0 && hides.length === 0 && nShrunk === 0;
      console.log(`${okC ? "PASS" : "FAIL"} workspace collapse every panel type at ${W}px: ${types} of ${keys.length} panel types on ${Math.ceil(keys.length / 20)} boards, ${nFound} fold controls (data-ws-fold) found in ${all.filter((r) => r.controls > 0).length} panels, each opened then folded: ${nCtl} folds clicked in ${all.filter((r) => r.collapsed > 0).length} panels; places changed by a fold ${nShrunk} (must be 0); ${all.filter((r) => r.fit).length} cards drawn to their content; empty backdrop over 56 px: ${bad.length}${bad.length ? ` (${bad.map((r) => `${r.key} ${r.empty} px of ${r.cardPx}`).join(", ")})` : ""}; a card drawn to its content, or a place shrunk on a fold, that hides content: ${hides.length}${hides.length ? ` (${hides.map((r) => `${r.key} ${r.scrollPx} px`).join(", ")})` : ""}; not drawn yet ${all.length - drawn.length}`);
      for (const r of all) console.log(`  ${(r.empty > 56 || r.hides) && !r.placeholder ? "BAD " : "ok  "} ${r.key}: ${r.collapsed} folded${r.shrunk ? " (place shrunk)" : ""}, card ${r.cardPx} px, empty under content ${r.empty} px${r.scrollPx > 2 ? `, scrolls ${r.scrollPx} px` : ""}${r.fit ? ", drawn to its content" : ""}${r.placeholder ? ", not drawn yet" : ""}`);
      if (!okC) failed = true;
      // R-W1 resize: a card drawn to its content is resized from where it is drawn. A move under half a row changes
      // nothing (it used to jump to its whole place); a row up makes it a row shorter at once.
      // A card drawn to its content, on the presets in turn (the boards above have had their folds give up space).
      const findFit = () => p.evaluate(() => { const s = Array.from(document.querySelectorAll('[data-testid="ws-panel"][data-fit-content="1"]')).find((x) => { const step = Number(x.getAttribute("data-row-px")) + Number(x.getAttribute("data-gap")); return Math.ceil((x.getBoundingClientRect().height + Number(x.getAttribute("data-gap"))) / step) > Number(x.getAttribute("data-min-h")) + 1; }); if (!s) return null; s.scrollIntoView({ block: "center" }); return s.getAttribute("data-panel-id"); });
      let fitId = null;
      for (const [pid] of WS_PRESETS) {
        await wsPick(p, pid);
        fitId = await wsWhole(p, findFit, 4000);
        if (fitId) { await p.locator(`[data-panel-id="${fitId}"]`).scrollIntoViewIfNeeded().catch(() => {}); await p.waitForTimeout(1500); fitId = await findFit(); }
        if (fitId) break;
      }
      if (!fitId) { failed = true; console.log(`FAIL workspace resize from the drawn height at ${W}px: no card drawn to its content on any preset`); }
      else {
        await p.waitForTimeout(400);
        const sec = p.locator(`[data-panel-id="${fitId}"]`);
        const h0 = (await sec.boundingBox()).height;
        const st = await p.evaluate((id) => { const s = document.querySelector(`[data-panel-id="${id}"]`); return { row: Number(s.getAttribute("data-row-px")), gap: Number(s.getAttribute("data-gap")), h: Number(s.getAttribute("data-h")) }; }, fitId);
        const step = st.row + st.gap;
        const hb = await p.locator(`[data-testid="ws-panel-resize-${fitId}"]`).boundingBox();
        const sx = hb.x + hb.width / 2, sy = hb.y + hb.height / 2;
        await p.mouse.move(sx, sy); await p.mouse.down();
        await p.mouse.move(sx, sy + Math.round(step * 0.3)); await p.waitForTimeout(150);
        const hSmall = (await sec.boundingBox()).height;
        await p.mouse.move(sx, sy - step); await p.waitForTimeout(150);
        const hUp = (await sec.boundingBox()).height;
        await p.mouse.up(); await p.waitForTimeout(400);
        const st1 = await p.evaluate((id) => Number(document.querySelector(`[data-panel-id="${id}"]`).getAttribute("data-h")), fitId);
        const okR = Math.abs(hSmall - h0) <= 4 && hUp < h0 - 1 && hUp > h0 - 2 * step && st1 < st.h;
        await p.click('[data-testid="ws-board-menu"]').catch(() => {});
        await p.click('[data-testid="ws-board-reset"]').catch(() => {});
        await p.click('[data-testid="ws-board-reset-confirm"]').catch(() => {});
        console.log(`${okR ? "PASS" : "FAIL"} workspace resize from the drawn height at ${W}px: ${fitId} drawn ${Math.round(h0)} px (place ${st.h} rows of ${step} px); a move of ${Math.round(step * 0.3)} px: ${Math.round(hSmall)} px; a row up: ${Math.round(hUp)} px; place after ${st1} rows`);
        if (!okR) failed = true;
      }
    } catch (e) { failed = true; console.log(`FAIL workspace collapse every panel type at ${W}px: ` + String((e && e.message) || e).split("\n")[0]); }
    await closeCtx(ctx);
    ctx = null;
  } catch (e) { failed = true; console.log(`FAIL workspace owner review checks at ${W}px: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// Review of #380: on the Flow preset (sample data) no full-width empty band stands between panels. Since #384 Flow
// alerts opens on "Abnormal only" and the unusual-activity rows on "None flagged"; drawn to their content, the two cards
// left about 200 px of empty board across the page above Options flow. Every panel is drawn (the window grown to the
// board); a band is a run of the board's height that no drawn card covers, over WS_BAND_MAX px.
const WS_BAND_MAX = 40;
if (PARTS.has("W")) for (const [width, height] of [[1440, 900], [1920, 1080]]) {
  let ctx = null;
  try {
    const o = await wsOpen({ width, height });
    ctx = o.ctx;
    await wsPick(o.p, "preset-flow");
    const r = await wsWhole(o.p, () => o.p.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid="ws-panel"]')).map((el) => { const b = el.getBoundingClientRect(); return { key: el.getAttribute("data-panel-key"), top: b.top + scrollY, bottom: b.bottom + scrollY }; }).sort((a, b) => a.top - b.top);
      const bands = [];
      let reach = cards.length ? cards[0].bottom : 0, above = cards.length ? cards[0].key : "";
      for (const c of cards.slice(1)) {
        if (c.top - reach > 0) bands.push({ px: Math.round(c.top - reach), above, below: c.key });
        if (c.bottom > reach) { reach = c.bottom; above = c.key; }
      }
      return { n: cards.length, bands };
    }));
    const bad = r.bands.filter((x) => x.px > WS_BAND_MAX);
    const ok = r.n >= 5 && bad.length === 0;
    console.log(`${ok ? "PASS" : "FAIL"} workspace Flow preset with no empty band at ${width}px: ${r.n} panels; gaps across the board ${r.bands.map((x) => `${x.px} px under ${x.above}`).join(", ") || "none"}; over ${WS_BAND_MAX} px: ${bad.length}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL workspace Flow preset with no empty band at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// Review of #392: the price chart panel's Details row was cut in half at the card's foot at 1440 px (the chart's height
// came from a fixed allowance). On GEX Sniper and Confluence at 1024, 1440 and 1920 px every price chart's Details
// toggle sits wholly inside its card, and the card's body does not scroll to reach it.
if (PARTS.has("W")) for (const [width, height] of [[1024, 768], [1440, 900], [1920, 1080]]) {
  let ctx = null;
  try {
    const o = await wsOpen({ width, height });
    ctx = o.ctx;
    const rows = [];
    for (const preset of ["preset-gex-sniper", "preset-confluence"]) {
      await wsPick(o.p, preset);
      const ids = await o.p.evaluate(() => Array.from(document.querySelectorAll('[data-testid="ws-panel"][data-panel-key="price-chart"]')).map((el) => el.getAttribute("data-panel-id")));
      for (const id of ids) {
        const card = `[data-testid="ws-panel"][data-panel-id="${id}"]`;
        await o.p.locator(card).scrollIntoViewIfNeeded().catch(() => {});
        await o.p.locator(`${card} [data-testid="card-details-toggle-${id}-chart"]`).waitFor({ timeout: 45000 }).catch(() => {});
        await o.p.locator(`${card} [data-testid^="lightweight-"]`).first().waitFor({ timeout: 45000 }).catch(() => {});
        await o.p.waitForTimeout(1200);
        rows.push(await o.p.evaluate(([card, id, preset]) => {
          const c = document.querySelector(card), t = c?.querySelector(`[data-testid="card-details-toggle-${id}-chart"]`), body = c?.querySelector(`[data-testid="ws-panel-body-${id}"]`);
          if (!c || !t || !body) return { preset, id, missing: true };
          const cr = c.getBoundingClientRect(), tr = t.getBoundingClientRect(), br = body.getBoundingClientRect();
          return { preset, id, missing: false, below: Math.round((tr.bottom - Math.min(cr.bottom, br.bottom)) * 10) / 10, above: Math.round((br.top - tr.top) * 10) / 10, rowH: Math.round(tr.height), scrolls: body.scrollHeight - body.clientHeight, chartH: Math.round(c.querySelector('[data-testid^="lightweight-"]')?.getBoundingClientRect().height ?? 0) };
        }, [card, id, preset]));
      }
    }
    const bad = rows.filter((x) => x.missing || x.below > 0.5 || x.above > 0.5 || x.scrolls > 1 || x.rowH < 20);
    const ok = rows.length >= 3 && bad.length === 0;
    console.log(`${ok ? "PASS" : "FAIL"} workspace price chart Details row inside its card at ${width}px: ${rows.length} charts; ${rows.map((x) => (x.missing ? `${x.id} not drawn` : `${x.id} row ${x.rowH} px, past the card's foot ${x.below} px, body scrolls ${x.scrolls} px, chart ${x.chartH} px`)).join("; ")}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL workspace price chart Details row inside its card at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

if (PARTS.has("W")) writeFileSync(`${OUT}/31-workspace.json`, JSON.stringify(wsRows, null, 1));

// ── Part W2: Customize on the fixed tabs (HMDI-3, docs/HMDI_FRAMEWORK.md section 4) ───────────────────────────
// Signals, Regime and Outlook at 390, 1024 and 1920 px on the sample edition: the default stack is the tab as it was
// (the order, and on Outlook the card ids in the same sequence, levels and expiries side by side from 1024 px, Copy
// for AI in the header); then Customize: move, collapse, hide and reset, each seen in the stack; the stack's own
// controls at least 44 px under 1024 px and their text at least 13 px from 1024 px; the controls' own words at most
// CARD_WORD_BUDGET with no banned word; no sideways page scroll; the tab swipe off while customizing; the demo's
// "demo: not saved". At 1024 px the order is the same at 390 and 1920 px (one order for every class). Then "Add to a
// board": on the demo, a card onto GEX Sniper (1024 px) and onto a new board (390 px), each opened on the Workspace
// with the card on it; with saving on (the edition and the routes stubbed in the browser), a collapse saved after the
// 800 ms wait with its collapsed set, and a board save that names its version, is refused with 409 once (said in
// words) and lands on the second try. SCAN_OUT/33-customize-*.
const W2_TABS = {
  signals: { defaults: ["whale-flow", "flow-long-dated", "tracked-signals", "pc-flow"], quick: "signals-flow" },
  regime: { defaults: ["regime-panel", "canary", "thermal-heatmap", "order-flow"] },
  outlook: { defaults: ["outlook-header", "outlook-chart", "outlook-stretch", "outlook-levels", "outlook-expiries", "outlook-windows"] },
};
// The Outlook tab's card ids in the order the tab drew them before the split (Part C3's core list).
// Leaving the Workspace this soon after a change is inside its 800 ms wait (the change would have been dropped).
const STACK_LEAVE_MS = 800;
const W2_OUTLOOK_CARDS = ["outlook-header", "outlook-chart", "outlook-nearest", "outlook-stretch", "outlook-levels", "outlook-expiries", "outlook-windows"];
const w2Rows = {};
async function w2Open(vp, tab, setup = null) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base }).catch(() => {});
  const quick = W2_TABS[tab]?.quick;
  if (quick) await ctx.addInitScript((id) => { try { localStorage.setItem(`batcave:quick:${id}`, "1"); } catch { /* storage blocked */ } }, quick);
  if (setup) await setup(ctx);
  const p = await ctx.newPage();
  await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, tab);
  await p.locator(`[data-testid="widgets-${tab}"]`).first().waitFor({ timeout: 30000 });
  if (tab === "outlook") await p.locator('[data-testid="outlook-spot"][data-ready="1"]').first().waitFor({ timeout: 30000 }).catch(() => {});
  await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(2500);
  return { ctx, p };
}
// The stack as drawn: its order, collapsed cards, editing flag, save chip, the page's sideways scroll and the swipe flag.
async function w2State(p, tab) {
  return p.evaluate((tab) => {
    const root = document.querySelector(`[data-testid="widgets-${tab}"]`);
    const items = root ? Array.from(root.querySelectorAll("[data-widget]")).filter((el) => el.closest(`[data-testid="widgets-${tab}"]`) === root) : [];
    return {
      order: items.map((el) => el.getAttribute("data-widget")),
      collapsed: items.filter((el) => el.getAttribute("data-collapsed") === "1").map((el) => el.getAttribute("data-widget")),
      editing: root?.getAttribute("data-editing") === "1",
      save: document.querySelector(`[data-testid="widgets-save-${tab}"]`)?.textContent?.trim() ?? null,
      overflowX: document.documentElement.scrollWidth - innerWidth,
      mainNoSwipe: document.querySelector("main")?.hasAttribute("data-no-swipe") ?? false,
      rootNoSwipe: root?.hasAttribute("data-no-swipe") ?? false,
    };
  }, tab);
}
// The stack's own controls (toolbar, each card's control row, collapsed headers, the add list, the board menu; not the
// lead, which is the tab's Copy for AI, nor the cards): buttons under 44 px, text under 13 px, and the words of each part.
async function w2Controls(p, tab) {
  return p.evaluate((tab) => {
    const root = document.querySelector(`[data-testid="widgets-${tab}"]`);
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
    const parts = [
      root.querySelector(`[data-testid="widgets-toolbar-${tab}"]`),
      ...root.querySelectorAll('[data-testid^="widget-controls-"]'),
      ...root.querySelectorAll('[data-testid^="widget-collapsed-"]'),
      root.querySelector(`[data-testid="widgets-addbox-${tab}"]`),
    ].filter(Boolean);
    const inLead = (el) => !!el.closest("[data-widgets-lead]");
    const small = [], tiny = [], words = [];
    for (const part of parts) {
      for (const bt of part.querySelectorAll("button")) {
        if (inLead(bt) || !vis(bt)) continue;
        const r = bt.getBoundingClientRect();
        if (r.height < 44 || r.width < 44) small.push(`${bt.getAttribute("data-testid") || bt.getAttribute("aria-label") || bt.textContent.trim().slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      let text = "";
      for (const el of part.querySelectorAll("*")) {
        if (inLead(el) || el.closest("svg")) continue;
        const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent).join(" ").trim();
        if (!own || !vis(el)) continue;
        text += " " + own;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 13) tiny.push(`${fs}px "${own.slice(0, 30)}"`);
      }
      words.push({ id: part.getAttribute("data-testid") || "add-list", text: text.replace(/\s+/g, " ").trim() });
    }
    return { small, tiny, words };
  }, tab);
}
async function w2Click(p, testid) {
  await p.locator(`[data-testid="${testid}"]`).first().click({ timeout: 8000 });
  await p.waitForTimeout(500);
}
// Outlook as drawn: the card ids in sequence, where the levels and expiries cards sit, and where Copy for AI is.
async function w2OutlookShape(p) {
  return p.evaluate(() => {
    const root = document.querySelector('[data-testid="outlook"]');
    const ids = Array.from(root.querySelectorAll("[data-card]")).map((el) => el.getAttribute("data-card"));
    const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), left: Math.round(r.left), right: Math.round(r.right) }; };
    return { ids, levels: box('[data-testid="outlook-levels"]'), expiries: box('[data-testid="outlook-expiries"]'), copyInHeader: !!document.querySelector('[data-testid="outlook-header"] [data-testid="ai-context-copy-outlook"]'), copies: document.querySelectorAll('[data-testid="ai-context-copy-outlook"]').length };
  });
}
const w2Words = (parts) => parts.map((x) => ({ id: x.id, words: wordCount(x.text), text: x.text.slice(0, 160) }));
if (PARTS.has("W2")) for (const width of [390, 1024, 1920]) {
  for (const tab of ["signals", "regime", "outlook"]) {
    const conf = W2_TABS[tab];
    const label = `customize ${tab} at ${width}px`;
    let ctx;
    try {
      const vp = { width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 };
      const o = await w2Open(vp, tab);
      ctx = o.ctx;
      const p = o.p;
      const row = { width, tab };
      // 1. The default stack: the tab as it was.
      const d = await w2State(p, tab);
      row.defaultOrder = d.order;
      const defOk = d.order.join(",") === conf.defaults.join(",") && d.collapsed.length === 0 && !d.editing && d.overflowX <= 0 && !d.mainNoSwipe;
      let shapeOk = true;
      if (tab === "outlook") {
        const s = await w2OutlookShape(p);
        row.outlook = s;
        const pairOk = !!s.levels && !!s.expiries && (width >= 1024 ? Math.abs(s.levels.top - s.expiries.top) <= 2 && s.expiries.left >= s.levels.right - 1 : s.expiries.top >= s.levels.bottom - 1);
        shapeOk = s.ids.join(",") === W2_OUTLOOK_CARDS.join(",") && pairOk && s.copyInHeader && s.copies === 1;
      }
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.screenshot({ path: `${OUT}/33-customize-${tab}-${width}-default.png`, fullPage: true }).catch(() => {});
      // 2. Customize: the swipe off, the controls' sizes and words.
      await w2Click(p, `widgets-toggle-${tab}`);
      const e0 = await w2State(p, tab);
      const c0 = await w2Controls(p, tab);
      const swipeOff = e0.editing && e0.rootNoSwipe && e0.mainNoSwipe;
      // 3. Move the first card down.
      const first = e0.order[0], second = e0.order[1];
      await w2Click(p, `widget-down-${first}`);
      const m = await w2State(p, tab);
      const moved = m.order[0] === second && m.order[1] === first && m.order.length === conf.defaults.length;
      // One order for every screen class (checked once a tab, at 1024 px): the same order at 390 and 1920 px.
      let sameOrder = null;
      if (width === 1024) {
        const at = {};
        for (const w of [390, 1920]) { await p.setViewportSize({ width: w, height: w < 1024 ? 844 : 1080 }); await p.waitForTimeout(900); at[w] = (await w2State(p, tab)).order.join(","); }
        await p.setViewportSize(vp); await p.waitForTimeout(700);
        sameOrder = at[390] === m.order.join(",") && at[1920] === m.order.join(",");
        row.orderAcrossClasses = at;
      }
      // 4. Collapse the card now second (the first default): its panel is not drawn, only the control row.
      const toCollapse = m.order[1];
      await w2Click(p, `widget-collapse-${toCollapse}`);
      const c = await w2State(p, tab);
      const collapsedEmpty = await p.evaluate((id) => { const el = document.querySelector(`[data-widget="${id}"]`); return el ? { cards: el.querySelectorAll("[data-card]").length, h: Math.round(el.getBoundingClientRect().height) } : null; }, toCollapse);
      const collapsedOk = c.collapsed.includes(toCollapse) && !!collapsedEmpty && collapsedEmpty.cards === 0 && collapsedEmpty.h < 260;
      // 5. Hide the last card: off the stack, offered in the add list.
      const last = c.order[c.order.length - 1];
      await w2Click(p, `widget-hide-${last}`);
      const h = await w2State(p, tab);
      await w2Click(p, `widgets-add-${tab}`);
      const offered = await p.locator(`[data-testid="widget-add-${last}"]`).count();
      const c1 = await w2Controls(p, tab);
      const hidOk = !h.order.includes(last) && h.order.length === conf.defaults.length - 1 && offered === 1;
      const saveText = h.save;
      const midOverflow = (await w2State(p, tab)).overflowX;
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.screenshot({ path: `${OUT}/33-customize-${tab}-${width}-editing.png`, fullPage: true }).catch(() => {});
      // 6. Done: the collapsed card is its header with an Expand button; the swipe is back.
      await w2Click(p, `widgets-toggle-${tab}`);
      const done = await w2State(p, tab);
      const head = await p.evaluate((id) => {
        const el = document.querySelector(`[data-testid="widget-collapsed-${id}"]`);
        const btn = document.querySelector(`[data-testid="widget-expand-${id}"]`);
        if (!el || !btn) return null;
        const r = btn.getBoundingClientRect();
        return { text: el.textContent.replace(/\s+/g, " ").trim(), btnW: Math.round(r.width), btnH: Math.round(r.height), font: getComputedStyle(el.querySelector(".bc-poster") || el).fontFamily };
      }, toCollapse);
      const c2 = await w2Controls(p, tab);
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.screenshot({ path: `${OUT}/33-customize-${tab}-${width}-collapsed.png`, fullPage: false }).catch(() => {});
      const headOk = !!head && (width >= 1024 || (head.btnH >= 44 && head.btnW >= 44)) && !done.editing && !done.mainNoSwipe && !done.rootNoSwipe;
      // 7. Reset: the defaults again (order, nothing collapsed, nothing hidden).
      await w2Click(p, `widgets-toggle-${tab}`);
      await w2Click(p, `widgets-reset-${tab}`);
      await p.waitForTimeout(600);
      const r = await w2State(p, tab);
      await w2Click(p, `widgets-toggle-${tab}`);
      const after = await w2State(p, tab);
      const resetOk = r.order.join(",") === conf.defaults.join(",") && r.collapsed.length === 0 && after.order.join(",") === conf.defaults.join(",") && !after.mainNoSwipe;
      let shapeBack = true;
      if (tab === "outlook") { const s2 = await w2OutlookShape(p); shapeBack = s2.ids.join(",") === W2_OUTLOOK_CARDS.join(",") && s2.copyInHeader; }
      // The controls in every state seen: sizes, text and words.
      const small = width < 1024 ? [...new Set([...c0.small, ...c1.small, ...c2.small])] : [];
      const tiny = width >= 1024 ? [...new Set([...c0.tiny, ...c1.tiny, ...c2.tiny])] : [];
      const words = w2Words([...new Map([...c0.words, ...c1.words, ...c2.words].map((x) => [`${x.id}|${x.text}`, x])).values()]);
      // The add list is a menu of every panel's name, not a face: its words are printed, not gated.
      const over = words.filter((x) => !x.id.startsWith("widgets-addbox-") && x.words > CARD_WORD_BUDGET);
      const banned = words.filter((x) => WS_BANNED.test(x.text)).map((x) => x.id);
      const maxWords = Math.max(0, ...words.filter((x) => !x.id.startsWith("widgets-addbox-")).map((x) => x.words));
      const demoOk = saveText === "demo: not saved";
      const ok = defOk && shapeOk && swipeOff && moved && (sameOrder ?? true) && collapsedOk && hidOk && headOk && resetOk && shapeBack && small.length === 0 && tiny.length === 0 && over.length === 0 && banned.length === 0 && demoOk && midOverflow <= 0 && e0.overflowX <= 0;
      Object.assign(row, { moved, sameOrder, collapsed: toCollapse, collapsedEmpty, hidden: last, saveText, head, resetOrder: r.order, small, tiny, words, ok });
      w2Rows[`${tab}-${width}`] = row;
      console.log(`${ok ? "PASS" : "FAIL"} ${label}: default ${defOk ? "as before" : `differs (${d.order.join(", ")})`}${tab === "outlook" ? `, Outlook cards ${shapeOk ? "in sequence, levels and expiries " + (width >= 1024 ? "side by side" : "stacked") + ", Copy for AI in the header" : `differ ${JSON.stringify(row.outlook)}`}` : ""}; swipe off while customizing ${swipeOff}; moved ${moved}${sameOrder == null ? "" : `, same order at 390 and 1920 px ${sameOrder}`}; collapsed ${toCollapse} ${collapsedOk} (${collapsedEmpty ? `${collapsedEmpty.h} px` : "missing"}), header with Expand ${headOk}${head ? ` (${head.btnW}x${head.btnH})` : ""}; hid ${last} ${hidOk}; reset ${resetOk}; save "${saveText}"; controls under 44 px ${small.length}, text under 13 px ${tiny.length}, words at most ${maxWords} (budget ${CARD_WORD_BUDGET}), banned ${banned.length}; overflowX ${Math.max(e0.overflowX, midOverflow)}`);
      for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
      for (const x of tiny.slice(0, 8)) console.log(`  under 13 px: ${x}`);
      for (const x of words) console.log(`  ${x.id.startsWith("widgets-addbox-") ? "list" : x.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(x.words).padStart(3)} words [${x.id}] ${x.text}`);
      if (!ok) failed = true;
      await closeCtx(ctx);
    } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
  }
}

// "Add to a board" on the demo: the card goes onto a board and the Workspace opens on that board with the card on it.
for (const [width, tab, key, pick, want] of [[1024, "outlook", "outlook-levels", "widget-board-pick-preset-gex-sniper", "preset-gex-sniper"], [390, "regime", "canary", "widget-board-new", null]]) {
  if (!PARTS.has("W2")) break;
  const label = `customize add to a board ${tab} at ${width}px`;
  let ctx;
  try {
    const o = await w2Open({ width, height: width < 1024 ? 844 : 768 }, tab);
    ctx = o.ctx;
    const p = o.p;
    await w2Click(p, `widgets-toggle-${tab}`);
    await w2Click(p, `widget-board-${key}`);
    await p.locator(`[data-testid="widget-board-menu-${key}"] [data-testid="widget-board-new"]`).waitFor({ timeout: 15000 });
    const menu = await w2Controls(p, tab);
    const menuText = (await p.locator(`[data-testid="widget-board-menu-${key}"]`).textContent()) || "";
    await w2Click(p, pick);
    const res = p.locator(`[data-testid="widget-board-result-${key}"]`);
    await res.waitFor({ timeout: 10000 });
    const resText = ((await res.textContent()) || "").replace(/\s+/g, " ").trim();
    const resOk = (await res.getAttribute("data-ok")) === "1";
    await shoot(p, p.locator(`[data-testid="widget-controls-${key}"]`).first(), `${OUT}/33-customize-board-${tab}-${width}.png`).catch(() => {});
    await w2Click(p, "widget-board-open");
    await p.locator('[data-testid="ws-root"]').waitFor({ timeout: 30000 });
    await p.waitForTimeout(1500);
    const ws = await p.evaluate((key) => {
      const root = document.querySelector('[data-testid="ws-root"]');
      return { board: root?.getAttribute("data-board-id") ?? null, has: document.querySelectorAll(`[data-testid="ws-panel"][data-panel-key="${key}"]`).length, tab: document.querySelector('[role="tabpanel"][data-state="active"]')?.getAttribute("id") ?? null, overflowX: document.documentElement.scrollWidth - innerWidth };
    }, key);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/33-customize-board-${tab}-${width}-workspace.png`, fullPage: false }).catch(() => {});
    const boardOk = want ? ws.board === want : /^b[0-9a-z]+/.test(ws.board || "") && !/^preset-/.test(ws.board || "");
    const small = width < 1024 ? menu.small : [];
    const bannedM = WS_BANNED.test(`${menuText} ${resText}`);
    const ok = resOk && /demo: boards are not saved/i.test(resText) && boardOk && ws.has >= 1 && small.length === 0 && !bannedM && ws.overflowX <= 0;
    w2Rows[`board-${tab}-${width}`] = { resText, ws, small, menuWords: wordCount(menuText), resultWords: wordCount(resText), ok };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: "${resText}" (${wordCount(resText)} words; menu ${wordCount(menuText)} words), the Workspace opened on ${ws.board} with ${ws.has} ${key} panel(s), controls under 44 px ${small.length}, banned ${bannedM}, overflowX ${ws.overflowX}`);
    for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// Saving on (the personal edition), stubbed in the browser so the demo server stays read-only: a collapse is saved
// after the 800 ms wait with its collapsed set; a board save names the version it was made from, a 409 is said in words
// and the boards are read again, and the second try lands; the Workspace then shows the card on that board.
if (PARTS.has("W2")) {
  const label = "customize saving and the board version at 1024px";
  let ctx;
  try {
    const stub = { layoutPuts: [], boardPuts: [], version: 4, stored: null, clickAt: 0 };
    const board0 = { id: "preset-gex-sniper", name: "GEX Sniper", preset: "gex-sniper", ticker: "$SPX", panels: [], version: 4, updatedAt: 1 };
    const o = await w2Open({ width: 1024, height: 768 }, "outlook", async (c) => {
      await guardRoute(c, (u) => new URL(u).pathname === "/api/health", async (r) => {
        const res = await r.fetch();
        let j = {};
        try { j = await res.json(); } catch { /* keep {} */ }
        await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...j, edition: "personal" }) });
      });
      await guardRoute(c, (u) => new URL(u).pathname === "/api/layout/outlook", async (r, req) => {
        if (req.method() === "GET") return r.fulfill({ status: 200, contentType: "application/json", body: "null" });
        let body = null;
        try { body = req.postDataJSON(); } catch { body = null; }
        stub.layoutPuts.push({ method: req.method(), body, at: Date.now() });
        return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
      });
      await guardRoute(c, (u) => new URL(u).pathname.startsWith("/api/workspace/boards"), async (r, req) => {
        const cur = stub.stored ?? { ...board0, version: stub.version };
        if (req.method() === "GET") return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ boards: [cur], limits: {} }) });
        let body = {};
        try { body = req.postDataJSON() || {}; } catch { body = {}; }
        stub.boardPuts.push({ version: body.version, keys: (body.panels || []).map((x) => x.key), at: Date.now(), status: 0 });
        if (stub.boardPuts.length === 1) {
          stub.version = 5;
          return r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "version_conflict", message: "This board was changed on another device.", board: { ...board0, version: 5 } }) });
        }
        if (body.version !== stub.version) return r.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "version_conflict", message: "This board was changed on another device.", board: cur }) });
        stub.version += 1;
        stub.boardPuts[stub.boardPuts.length - 1].status = 200;
        stub.stored = { ...body, id: "preset-gex-sniper", version: stub.version, updatedAt: Date.now() };
        return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ board: stub.stored }) });
      });
    });
    ctx = o.ctx;
    const p = o.p;
    await w2Click(p, "widgets-toggle-outlook");
    stub.clickAt = Date.now();
    await w2Click(p, "widget-collapse-outlook-windows");
    const savingSeen = (await w2State(p, "outlook")).save;
    await p.waitForFunction(() => document.querySelector('[data-testid="widgets-save-outlook"]')?.textContent?.trim() === "saved", null, { timeout: 10000 }).catch(() => {});
    const savedText = (await w2State(p, "outlook")).save;
    const put = stub.layoutPuts.find((x) => x.method === "PUT");
    const waited = put ? put.at - stub.clickAt : null;
    const layoutOk = !!put && Array.isArray(put.body?.collapsed) && put.body.collapsed.includes("outlook-windows") && put.body.order?.length === W2_TABS.outlook.defaults.length && waited >= 600 && savedText === "saved" && savingSeen === "saving";
    // The board: refused once (409), said in words, read again; the second try names the new version and lands.
    await w2Click(p, "widget-board-outlook-chart");
    await p.locator('[data-testid="widget-board-pick-preset-gex-sniper"]').waitFor({ timeout: 15000 });
    await w2Click(p, "widget-board-pick-preset-gex-sniper");
    const res = p.locator('[data-testid="widget-board-result-outlook-chart"]');
    await res.waitFor({ timeout: 10000 });
    const first = { ok: await res.getAttribute("data-ok"), text: ((await res.textContent()) || "").replace(/\s+/g, " ").trim() };
    await p.waitForTimeout(1500);
    await w2Click(p, "widget-board-pick-preset-gex-sniper");
    await p.waitForFunction(() => document.querySelector('[data-testid="widget-board-result-outlook-chart"]')?.getAttribute("data-ok") === "1", null, { timeout: 10000 }).catch(() => {});
    const second = { ok: await res.getAttribute("data-ok"), text: ((await res.textContent()) || "").replace(/\s+/g, " ").trim() };
    await w2Click(p, "widget-board-open");
    await p.locator('[data-testid="ws-root"]').waitFor({ timeout: 30000 });
    await p.waitForTimeout(1500);
    const ws = await p.evaluate(() => ({ board: document.querySelector('[data-testid="ws-root"]')?.getAttribute("data-board-id") ?? null, has: document.querySelectorAll('[data-testid="ws-panel"][data-panel-key="outlook-chart"]').length }));
    const versions = stub.boardPuts.map((x) => x.version);
    const boardOk = first.ok === "0" && /changed on another device/.test(first.text) && second.ok === "1" && /Saved/.test(second.text) && versions[0] === 4 && versions[1] === 5 && stub.boardPuts.every((x) => x.keys.includes("outlook-chart")) && ws.board === "preset-gex-sniper" && ws.has >= 1;
    const ok = layoutOk && boardOk;
    w2Rows.saving = { savingSeen, savedText, waited, put, first, second, versions, ws, ok };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: layout "${savingSeen}" then "${savedText}", PUT ${waited ?? "none"} ms after the click with collapsed ${JSON.stringify(put?.body?.collapsed ?? null)}; board saves named versions ${JSON.stringify(versions.slice(0, 2))}: first "${first.text}", then "${second.text}"; the Workspace opened on ${ws.board} with ${ws.has} outlook-chart panel(s)`);
    if (!ok) failed = true;
    // Leaving the Workspace less than 800 ms after a change (review of #372): the change is sent on the way out, not
    // dropped with its timer. A keyboard move on the board, then straight to the Outlook tab.
    const before = stub.boardPuts.length;
    const handle = p.locator('[data-testid^="ws-panel-handle-"]').first();
    await handle.focus();
    await p.keyboard.press("Enter"); await p.keyboard.press("ArrowDown"); await p.keyboard.press("Enter");
    const movedAt = Date.now();
    await gotoTab(p, "outlook");
    const leftAt = Date.now();
    await p.waitForFunction(() => !!document.querySelector('[data-testid="widgets-outlook"]'), null, { timeout: 15000 }).catch(() => {});
    for (let k = 0; k < 20 && stub.boardPuts.length === before; k++) await p.waitForTimeout(250);
    const sent = stub.boardPuts.slice(before);
    const okLeave = sent.length >= 1 && sent[0].status === 200 && sent[0].version === stub.version - 1 && leftAt - movedAt < STACK_LEAVE_MS && sent[0].keys.includes("outlook-chart");
    w2Rows.leave = { switchedAfterMs: leftAt - movedAt, sent };
    console.log(`${okLeave ? "PASS" : "FAIL"} customize workspace change kept on a tab switch at 1024px: left the Workspace ${leftAt - movedAt} ms after a move; ${sent.length} save(s) sent after leaving${sent[0] ? ` (version ${sent[0].version}, answered ${sent[0].status}, ${sent[0].at - leftAt} ms after the switch)` : ""}`);
    if (!okLeave) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}
// The saved layout not read (the request fails): the stack shows its defaults, Customize stays off (a change built on
// the defaults would overwrite the layout saved on another device), and a line says so with a 44 px Try again.
if (PARTS.has("W2")) {
  const label = "customize layout not loaded at 390px";
  let ctx;
  try {
    const o = await w2Open({ width: 390, height: 844 }, "regime", async (c) => {
      await guardRoute(c, (u) => new URL(u).pathname === "/api/layout/regime", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "layout read failed (fixture)" }) }));
    });
    ctx = o.ctx;
    const p = o.p;
    await p.locator('[data-testid="widgets-read-regime"]').waitFor({ timeout: 30000 }).catch(() => {});
    const m = await p.evaluate(() => {
      const line = document.querySelector('[data-testid="widgets-read-regime"]');
      const btn = document.querySelector('[data-testid="widgets-read-retry-regime"]');
      const tog = document.querySelector('[data-testid="widgets-toggle-regime"]');
      const r = btn ? btn.getBoundingClientRect() : null;
      const order = Array.from(document.querySelectorAll('[data-testid="widgets-regime"] [data-widget]')).map((el) => el.getAttribute("data-widget"));
      return { text: line ? line.textContent.replace(/\s+/g, " ").trim() : null, btn: r ? [Math.round(r.width), Math.round(r.height)] : null, disabled: !!tog && tog.disabled, order, overflowX: document.documentElement.scrollWidth - innerWidth };
    });
    await p.locator('[data-testid="widgets-toggle-regime"]').click({ timeout: 1500, force: true }).catch(() => {});
    await p.waitForTimeout(400);
    const editing = await p.evaluate(() => document.querySelector('[data-testid="widgets-regime"]')?.getAttribute("data-editing") === "1");
    await shoot(p, p.locator('[data-testid="widgets-toolbar-regime"]').first().locator("xpath=.."), `${OUT}/33-customize-regime-390-not-loaded.png`).catch(() => {});
    const ok = !!m.text && /Layout not loaded, retrying/.test(m.text) && !!m.btn && m.btn[0] >= 44 && m.btn[1] >= 44 && m.disabled && !editing && m.order.join(",") === W2_TABS.regime.defaults.join(",") && !WS_BANNED.test(m.text) && m.overflowX <= 0;
    w2Rows.notLoaded = { ...m, editing, ok };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: "${m.text}" (${wordCount(m.text || "")} words), Try again ${m.btn ? m.btn.join("x") : "missing"}, Customize off ${m.disabled} (a tap opened it: ${editing}), defaults shown ${m.order.join(",") === W2_TABS.regime.defaults.join(",")}, overflowX ${m.overflowX}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}
if (PARTS.has("W2")) writeFileSync(`${OUT}/33-customize.json`, JSON.stringify(w2Rows, null, 1));

// ── Part H, continued: Heatseeker embedded in a Workspace board (HMDI-1), in the session ───────────────────────
// Two "0DTE Greek map" panels (Heatseeker, embedded) on one board with different tickers: the GEX Sniper preset's
// panel follows the board (moved to SPY), a second one added and pinned to $SPX. Every Heatseeker section open (each
// map's Depth · Skew · Flow and tracker mounted), the window grown to the whole board (a panel off screen is paused),
// CPU 4x slower. Gate: each ticker's map is fetched by one poller only (at most HEAT_BOARD.maxPolls requests in 30 s,
// at least 3): Depth · Skew · Flow reads its own Heatseeker's query instead of polling the same map again. Long tasks
// are reported.
const HEAT_BOARD = { width: 1024, height: 768, windowMs: 30_000, maxPolls: 8 };
if (PARTS.has("H")) try {
  const clk = await fetch(`${base}/api/demo/clock`).then((r) => r.json()).catch(() => null);
  const offsetMs = clk?.shifted ? clk.offsetMs : 0;
  if (!isRegularSessionOpen(Date.now() + offsetMs)) throw new Error("the sample server is not in the session");
  const seen = { server: 0, fixture: 0 };
  const { ctx, p } = await wsOpen({ width: HEAT_BOARD.width, height: HEAT_BOARD.height }, async (c) => {
    if (offsetMs) await c.addInitScript(shiftPageClock, offsetMs);
    await c.addInitScript(longTaskLog);
    await c.addInitScript((ids) => { try { for (const id of ids) localStorage.setItem(`batcave:quick:${id}`, "1"); } catch { /* storage blocked */ } }, HEAT_SECTIONS);
    await routeLiveTracker(c, { radius: 20, seen });
  });
  const reqs = [];
  let counting = false;
  p.on("request", (r) => { if (!counting) return; try { const u = new URL(r.url()); if (u.pathname === "/api/heatseeker") reqs.push(`${u.searchParams.get("symbol") ?? "(none)"}|${u.searchParams.get("expiry") ?? "nearest"}`); } catch { /* not a URL */ } });
  await wsPick(p, "preset-gex-sniper");
  const greek = async () => (await wsPanelState(p)).filter((x) => x.key === "greek-map");
  const before = new Set((await greek()).map((x) => x.id));
  await p.click('[data-testid="ws-add"]');
  await p.fill('[data-testid="ws-add-search"]', "");
  await p.click('[data-testid="ws-add-greek-map"]');
  await p.waitForTimeout(500);
  await p.click('[data-testid="ws-add-close"]').catch(() => {});
  const added = (await greek()).find((x) => !before.has(x.id));
  if (added) await p.click(`[data-testid="ws-panel-pin-${added.id}"]`);
  await wsSetTicker(p, "SPY");
  const panels = await greek();
  // The whole board on screen, so both maps are mounted (a panel off screen is paused).
  const h = await p.evaluate(() => document.documentElement.scrollHeight);
  await p.setViewportSize({ width: HEAT_BOARD.width, height: Math.min(h + 300, 8000) });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: HEAT_PERF.cpu });
  await p.waitForTimeout(12000);
  await p.evaluate(() => { window.__lt = []; });
  counting = true;
  await p.waitForTimeout(HEAT_BOARD.windowMs);
  counting = false;
  const lt = await p.evaluate(() => window.__lt.map((x) => x[1]));
  const by = {};
  for (const k of reqs) by[k] = (by[k] || 0) + 1;
  const keys = Object.keys(by);
  const tickers = new Set(panels.map((x) => x.ticker));
  const maps = await p.evaluate(() => document.querySelectorAll('[data-testid="ws-panel"][data-panel-key="greek-map"] [data-card="heat-grid"]').length);
  const dsf = await p.evaluate(() => document.querySelectorAll('[data-testid="ws-panel"][data-panel-key="greek-map"] [data-card="heat-depth-skew-flow"]').length);
  const ok = panels.length === 2 && tickers.size === 2 && maps === 2 && keys.length >= 2 && keys.every((k) => by[k] >= 3 && by[k] <= HEAT_BOARD.maxPolls);
  console.log(`${ok ? "PASS" : "FAIL"} heatseeker embedded twice on a Workspace board at ${HEAT_BOARD.width}px in session, one poller per map: panels ${panels.map((x) => `${x.id} ${x.ticker}${x.pinned ? " (pinned)" : ""}`).join(", ")}; maps drawn ${maps}, Depth cards ${dsf}; map requests in ${HEAT_BOARD.windowMs / 1000} s ${JSON.stringify(by)} (at most ${HEAT_BOARD.maxPolls} each); long tasks ${Math.round(lt.reduce((a, x) => a + x, 0))} ms in ${lt.length} (reported); tracker by ${seen.server ? "the server" : ""}${seen.fixture ? " the fixture" : ""}`);
  if (!ok) failed = true;
  heatPerfOut.board = { panels, by, maps, dsf, longTaskMs: Math.round(lt.reduce((a, x) => a + x, 0)) };
  writeFileSync(`${OUT}/32-heatseeker-perf.json`, JSON.stringify(heatPerfOut, null, 1));
  await closeCtx(ctx);
} catch (e) { failed = true; console.log("FAIL heatseeker embedded on a Workspace board stopped: " + String((e && e.message) || e).split("\n")[0]); }

// ── Part I: the price chart's overlays and the flow row menus (HMDI-4) ─────────────────────────────────────────
// The Chart tab's chart and a Workspace price chart panel at 390 and 1232 px, on fixtures built around the sample
// server's own candles: nine whale alerts on today's candles (two on one candle, so the stack is drawn; six drawn
// by the cap), FINRA levels inside the price range and one outside it, Schwab sampled levels close to the FINRA ones
// (so the labels have to make room). Gates: the three switches (44 px under 1024 px, pressed), six markers, every
// marker and label inside the plot (never over the price scale), no two labels or markers on each other (insider
// ones included), the label texts by width ("$5.5M call flow" on a phone, "$5.5M call flow, whale alert" from 560 px of
// plot; a whale alert is a day's premium, many trades, so no label says print)
// and the key by source, no name on the plot, the Details rule with its n, no house-banned word (nor sweep or block) on the
// switches, the labels or in Details; a switch off clears its overlay, survives a reload and on again redraws it.
// Then the row menu on the Active Flow alerts: 44 px button and items inside the screen, the keyboard (Enter opens
// on the first item, arrows move, Escape closes and gives focus back), isolate contract and back, Copy for AI for
// the row, the Contract chart showing that contract, Net premium, the chart and the flow section scrolled to.
// On a Workspace board (the Flow preset): a pinned options-flow row sets the board ticker, opens a Contract chart
// (the board's own when it shows the ticker, else one added and pinned) showing the row's contract, and Net premium.
// SCAN_OUT/34-overlays-*.png.
const OV_BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|sold|take|takes|taken|taking|took|will|target|targets|bias|sweep|sweeps|block|blocks)\b/i;
const OV_SWEEP_NOTE = /nothing here detects a sweep or a block/g;
const ovRows = [];
const ovOcc = (root, exp, type, strike) => `${root.padEnd(6, " ")}${exp.slice(2, 4)}${exp.slice(5, 7)}${exp.slice(8, 10)}${type}${String(Math.round(strike * 1000)).padStart(8, "0")}`;
// The overlay fixtures for one ticker, from the sample server's own 1D candles and Active Flow reply.
async function ovFixtures(route, sym) {
  const o = await route.fetch({ url: `${base}/api/ohlc?symbol=${encodeURIComponent(sym)}&tf=1D&interval=5m` });
  const oj = await o.json();
  const c = (oj.candles || []).filter((x) => Number.isFinite(x.t) && Number.isFinite(x.h) && Number.isFinite(x.l));
  if (c.length < 20) throw new Error(`only ${c.length} candles for ${sym}`);
  const lo = Math.min(...c.map((x) => x.l)), hi = Math.max(...c.map((x) => x.h)), span = hi - lo || 1;
  const at = (f) => c[Math.min(c.length - 1, Math.max(0, Math.round(f * (c.length - 1))))];
  const a = await route.fetch({ url: `${base}/api/active-flow?symbol=${encodeURIComponent(sym)}&demoState=sample` });
  const r = await a.json();
  const tpl = r.whales.alerts[0];
  const root = sym.replace(/^[$^]/, "").toUpperCase();
  const exp = tpl.expiry;
  const k0 = Math.round(c[c.length - 1].c);
  // Nine alerts, two on one candle; premiums so the cap leaves three out.
  const spec = [[0.1, "C", 2.6e6], [0.2, "P", 5.5e6], [0.2, "C", 3.1e6], [0.35, "P", 2.55e6], [0.5, "C", 7.2e6], [0.6, "P", 2.52e6], [0.7, "C", 4.4e6], [0.8, "P", 2.7e6], [0.9, "C", 9.9e6]];
  const alerts = spec.map(([f, type, premium], i) => {
    const strike = k0 + (type === "C" ? 1 : -1) * (i + 1);
    return { ...tpl, id: 900 + i, occ: ovOcc(root, exp, type, strike), type, strike, premium, detectedAt: (at(f).t + 60 + i) * 1000 };
  });
  const lvl = (f, dollars) => ({ price: Math.round((lo + f * span) * 100) / 100, dollars, shares: Math.round(dollars / (lo + f * span)), days: [r.darkPool.through || "2026-12-11"] });
  const darkPool = { ...r.darkPool, state: "ok", levels: [lvl(0.25, 9e8), lvl(0.5, 7e8), lvl(0.75, 5e8), { ...lvl(0.5, 3e8), price: Math.round(hi * 1.3 * 100) / 100 }] };
  const off = {
    state: "ok", reason: null, symbol: root, asOfMs: Date.now(), windowDays: 30, basis: "fixture", facilities: { FINN: "FINRA/Nasdaq TRF Carteret" }, watching: true, step: 1,
    levels: [0.3, 0.505, 0.8].map((f, i) => ({ price: Math.round((lo + f * span) * 100) / 100, notional: 4e7 - i * 1e7, shares: 60000 - i * 9000, trades: 140 - i * 30 })),
    sample: { prints: 1900, offExchangePrints: 412, offExchangeNotional: 9e7, firstMs: c[0].t * 1000, lastMs: c[c.length - 1].t * 1000, days: 6 }, venues: [],
  };
  return { flow: { ...r, whales: { ...r.whales, state: "ok", alerts }, darkPool }, off, candles: c.length, alerts: alerts.map((x) => x.occ) };
}
async function ovRoutes(ctx) {
  const st = { flow: 0, off: 0, unusual: 0, errors: [] };
  const cache = new Map();
  const fx = async (route, sym) => { if (!cache.has(sym)) cache.set(sym, ovFixtures(route, sym)); return cache.get(sym); };
  await guardRoute(ctx, (u) => new URL(u).pathname === "/api/active-flow" && !new URL(u).searchParams.has("demoState"), async (route, req) => {
    const sym = new URL(req.url()).searchParams.get("symbol") || "SPY";
    try { const f = await fx(route, sym); st.flow++; return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(f.flow) }); }
    catch (e) { st.errors.push(String(e.message || e)); return route.continue(); }
  });
  await guardRoute(ctx, (u) => new URL(u).pathname === "/api/offexchange/levels", async (route, req) => {
    const sym = new URL(req.url()).searchParams.get("symbol") || "SPY";
    try { const f = await fx(route, sym); st.off++; return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(f.off) }); }
    catch (e) { st.errors.push(String(e.message || e)); return route.continue(); }
  });
  // Unusual option activity with option symbols on every row (the server's own reply when it has them).
  await guardRoute(ctx, (u) => new URL(u).pathname === "/api/flow/unusual", async (route, req) => {
    const sym = (new URL(req.url()).searchParams.get("symbol") || "SPY").toUpperCase();
    let d = null;
    try { const res = await route.fetch(); d = await res.json(); } catch { d = null; }
    if (d && Array.isArray(d.contracts) && d.contracts.length && d.contracts.every((x) => typeof x.occ === "string" && x.occ) && d.summary) { st.unusual++; return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(d) }); }
    const root = sym.replace(/^[$^]/, "");
    const contracts = FLOW_SAMPLE.contracts.map((x) => ({ ...x, occ: ovOcc(root, x.expiration, x.type, x.strike), bid: 1.2, ask: 1.3, last: 1.25, mid: 1.25, iv: 21, sentiment: "NEUTRAL" }));
    const callN = contracts.filter((x) => x.type === "C").reduce((s2, x) => s2 + x.notional, 0), putN = contracts.filter((x) => x.type === "P").reduce((s2, x) => s2 + x.notional, 0);
    st.unusual++;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...FLOW_SAMPLE, symbol: sym, contracts,
      summary: { flaggedCount: contracts.length, callNotional: callN, putNotional: putN, callPutNotionalRatio: callN ? putN / callN : null, aboveAskNotional: 0, belowBidNotional: 0, netSentimentNotional: 0, topTag: "AT_ASK" } }) });
  });
  return st;
}
// Runs in the page: the chart's overlay layout as the chart reported it (shared/chartOverlays.ts, LightweightCandlestick).
function ovMeasure(sel) {
  const w = document.querySelector(sel);
  if (!w) return null;
  const J = (k) => { try { return JSON.parse(w.getAttribute(k) || "[]"); } catch { return []; } };
  const cont = w.querySelector(".bc-chart");
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  return {
    markersN: Number(w.getAttribute("data-flow-markers") || "0"), markers: J("data-flow-marker-boxes"), flowLabels: J("data-flow-label-boxes"),
    flowDropped: Number(w.getAttribute("data-flow-labels-dropped") || "0"), lines: J("data-level-lines"),
    // The names given to the chart library to write on the plot (null: the chart said nothing), and the key under it.
    titles: w.hasAttribute("data-plot-titles") ? J("data-plot-titles") : null,
    key: Array.from(w.querySelectorAll('[data-testid="chart-level-key"] li')).map((li) => { const r = li.getBoundingClientRect(), o = w.getBoundingClientRect(); return { kind: li.getAttribute("data-kind"), names: li.querySelector('[data-part="names"]').textContent, prices: li.querySelector('[data-part="prices"]').textContent.split(" · "), text: li.textContent.trim(), inside: r.left >= o.left && r.right <= o.right + 0.5 && r.bottom <= o.bottom + 0.5 }; }),
    insLabels: J("data-insider-label-boxes"), insMarkers: J("data-insider-marker-boxes"),
    pane: { w: Number(w.getAttribute("data-overlay-pane-width") || "0"), h: Number(w.getAttribute("data-overlay-pane-height") || "0") },
    contW: cont ? cont.clientWidth : 0, shown: shown(w),
  };
}
// The layout gates on one measure: inside the plot, nothing on anything else, texts by width and source.
function ovJudge(m, { wantMarkers = null } = {}) {
  const bad = [];
  if (!m) return ["chart not found"];
  if (!(m.pane.w > 50 && m.pane.h > 50)) bad.push(`pane ${m.pane.w}x${m.pane.h}`);
  if (!(m.contW > m.pane.w)) bad.push(`no price scale right of the plot (container ${m.contW}, plot ${m.pane.w})`);
  if (wantMarkers != null && m.markersN !== wantMarkers) bad.push(`${m.markersN} markers (want ${wantMarkers})`);
  const boxes = [...m.flowLabels.map((b) => ({ ...b, kind: "flow label" })), ...m.insLabels.map((b) => ({ ...b, kind: "insider label" }))];
  for (const b of boxes) if (b.kind !== "insider label" && !(b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= m.pane.w + 0.5 && b.y + b.h <= m.pane.h + 0.5)) bad.push(`${b.kind} "${b.text}" outside the plot (${b.x},${b.y} ${b.w}x${b.h} in ${m.pane.w}x${m.pane.h})`);
  for (const p of m.markers) if (!(p.x - p.r >= -1 && p.x + p.r <= m.pane.w + 1 && p.y - p.r >= -1 && p.y + p.r <= m.pane.h + 1)) bad.push(`marker at ${p.x},${p.y} outside the plot`);
  const hit = (a, c) => a.x < c.x + c.w - 0.5 && c.x < a.x + a.w - 0.5 && a.y < c.y + c.h - 0.5 && c.y < a.y + a.h - 0.5;
  const dots = [...m.markers, ...m.insMarkers].map((p, i) => ({ text: `marker ${i}`, x: p.x - p.r, y: p.y - p.r, w: 2 * p.r, h: 2 * p.r }));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (hit(boxes[i], boxes[j]) && !(boxes[i].kind === "insider label" && boxes[j].kind === "insider label")) bad.push(`"${boxes[i].text}" on "${boxes[j].text}"`);
  for (const b of boxes.filter((x) => x.kind !== "insider label")) for (const d of dots) if (hit(b, d)) bad.push(`"${b.text}" on a marker`);
  for (let i = 0; i < m.markers.length; i++) for (let j = i + 1; j < m.markers.length; j++) { const a = m.markers[i], c = m.markers[j]; if (Math.abs(a.x - c.x) < a.r + c.r && Math.abs(a.y - c.y) < a.r + c.r) bad.push(`markers ${i} and ${j} overlap`); }
  for (const a of m.markers) for (const c of m.insMarkers) if (Math.abs(a.x - c.x) < a.r + c.r && Math.abs(a.y - c.y) < a.r + c.r) bad.push("a flow marker on an insider marker");
  const short = m.pane.w < 560;
  // The label names the contract (flow you can read): "$2.6M 710P Dec 14", ", whale alert" from 560 px of plot.
  for (const b of m.flowLabels) if (!(short ? /^\$[\d.]+[KMB] [\d.]+[CP] [A-Z][a-z]{2} \d{1,2}$/ : /^\$[\d.]+[KMB] [\d.]+[CP] [A-Z][a-z]{2} \d{1,2}, whale alert$/).test(b.text)) bad.push(`flow label "${b.text}" (${short ? "short" : "wide"} form expected)`);
  // The basis said plainly (owner review, Dec 20, 2026, R-C2): "FINRA off-exchange volume", "Schwab off-exchange trades".
  // Every level is named in the key under the chart and none on the plot, where a name covered the last candles.
  if (!m.titles) bad.push("the chart did not say what it writes on the plot");
  else if (m.titles.some((t) => t !== "")) bad.push(`names on the plot ${JSON.stringify(m.titles.filter((t) => t !== ""))}`);
  for (const [source, name] of [["finra", "FINRA off-exchange volume"], ["schwab", "Schwab off-exchange trades"]]) {
    const on = m.lines.filter((l) => l.source === source && l.y != null && l.y >= 0 && l.y <= m.pane.h).length, rows = m.key.filter((r) => r.kind === source);
    if (rows.length !== (on ? 1 : 0) || rows.some((r) => r.names !== name || r.prices.length !== on || !r.prices.every((x) => /^[\d,]+(\.\d{1,2})?$/.test(x)))) bad.push(`key for ${on} ${source} line(s): ${JSON.stringify(rows.map((r) => r.text))}`);
  }
  const named = m.key.filter((r) => r.kind === "price").map((r) => r.prices.join());
  if (new Set(named).size !== named.length) bad.push(`one price on two rows of the key: ${named.join(" ")}`);
  for (const r of m.key) if (!r.inside || !r.names) bad.push(`key row "${r.text}" cut or unnamed`);
  for (const t of [...m.flowLabels, ...m.key].map((x) => x.text)) if (OV_BANNED.test(t) || /\bprints?\b/i.test(t)) bad.push(`banned or "print" in "${t}"`);
  return bad;
}
async function ovToggles(p, scope) {
  return p.evaluate((s) => Array.from(document.querySelectorAll(`${s} [data-testid^="overlay-toggle-"]`)).map((x) => { const r = x.getBoundingClientRect(); return { key: x.getAttribute("data-testid").replace("overlay-toggle-", ""), pressed: x.getAttribute("aria-pressed"), state: x.getAttribute("data-state"), text: (x.textContent || "").trim(), h: Math.round(r.height), w: Math.round(r.width), right: Math.round(r.right), vw: innerWidth }; }), scope);
}
// Waits for the chart's reported overlay state: "drawn" (markers and off-exchange levels in the key), "levels", "none" (no marker),
// "six" (six markers), "finraOff" and "finraOn" (FINRA lines gone or back).
const ovWait = (p, sel, kind, ms = 30000) => p.waitForFunction(([s, k]) => {
  const w = document.querySelector(s);
  if (!w) return false;
  const J = (a) => { try { return JSON.parse(w.getAttribute(a) || "[]"); } catch { return []; } };
  const n = Number(w.getAttribute("data-flow-markers") || 0);
  const levels = !!w.querySelector('[data-testid="chart-level-key"] li:is([data-kind="finra"], [data-kind="schwab"])');
  if (k === "drawn") return n > 0 && levels;
  if (k === "markers") return n > 0;
  if (k === "levels") return levels;
  if (k === "none") return w.getAttribute("data-flow-markers") === "0";
  if (k === "six") return n === 6;
  if (k === "finraOff") return !J("data-level-lines").some((l) => l.source === "finra");
  if (k === "finraOn") return J("data-level-lines").some((l) => l.source === "finra");
  return false;
}, [sel, kind], { timeout: ms }).then(() => true).catch(() => false);
const inView = (p, sel) => p.evaluate((s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return r.top > -40 && r.top < innerHeight - 40; }, sel);
async function ovMenuOpen(p, btnLoc) {
  await btnLoc.scrollIntoViewIfNeeded().catch(() => {});
  try { await btnLoc.click({ timeout: 8000 }); }
  catch (e) {
    // What sits on the button, for the log line.
    const at = await btnLoc.evaluate((el) => {
      const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const d = (x) => x ? `${x.tagName.toLowerCase()}${x.getAttribute("data-testid") ? `[${x.getAttribute("data-testid")}]` : ""}.${String(x.className || "").slice(0, 60)}` : "none";
      return `button at ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} in ${innerWidth}x${innerHeight}, on top ${d(top)}, connected ${el.isConnected}`;
    }).catch((x) => `not found: ${String(x.message || x).split("\n")[0]}`);
    throw new Error(`menu button click failed (${at}): ${String(e.message || e).split("\n").filter((l) => /intercept|visible|stable|enabled|outside|retrying|detached|resolved/i.test(l)).slice(-4).join(" | ")}`);
  }
  await p.locator('[data-testid="flow-row-menu-list"]').waitFor({ timeout: 5000 });
  await p.waitForTimeout(250);
}
async function ovMenuMeasure(p) {
  return p.evaluate(() => {
    const m = document.querySelector('[data-testid="flow-row-menu-list"]');
    if (!m) return null;
    const r = m.getBoundingClientRect();
    const items = Array.from(m.querySelectorAll('[role="menuitem"]')).map((x) => { const b = x.getBoundingClientRect(); return { key: x.getAttribute("data-testid").replace("flow-row-action-", ""), text: (x.textContent || "").trim(), h: Math.round(b.height), fs: parseFloat(getComputedStyle(x).fontSize) }; });
    return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, items, focused: document.activeElement?.getAttribute("data-testid") || null };
  });
}
async function ovAction(p, btnLoc, key) {
  await ovMenuOpen(p, btnLoc);
  await p.locator(`[data-testid="flow-row-action-${key}"]`).click({ timeout: 5000 });
  await p.waitForTimeout(400);
}
const ovNorm = (s) => String(s || "").replace(/\s+/g, "").toUpperCase();

// The Chart tab: overlays, switches, Details, the row menu on the Active Flow alerts.
if (PARTS.has("I")) for (const width of [390, 1232]) {
  const vp = { width, height: width < 1024 ? 844 : 900 };
  const label = `chart overlays at ${width}px`;
  const ctx = await b.newContext({ viewport: vp, isMobile: width < 1024, hasTouch: width < 1024, deviceScaleFactor: 1 });
  try {
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base }).catch(() => {});
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem("ov-init")) { localStorage.removeItem("batcave:chart-overlays"); sessionStorage.setItem("ov-init", "1"); } } catch { /* storage blocked */ } });
    const st = await ovRoutes(ctx);
    const p = await ctx.newPage();
    p.setDefaultTimeout(45000);
    await p.goto(`${base}/#/`, { waitUntil: "load", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await gotoTab(p, "chart");
    const W = '[data-testid="lightweight-SPY"]';
    await p.locator('[data-testid="chart-overlay-toggles"]').waitFor({ timeout: 60000 });
    const drawn = await ovWait(p, W, "drawn", 45000);
    await p.waitForTimeout(1500);
    await p.locator(W).scrollIntoViewIfNeeded().catch(() => {});
    await p.waitForTimeout(800);
    const m = await p.evaluate(ovMeasure, W);
    const tg = await ovToggles(p, '[data-testid="chart-overlay-toggles"]');
    const floor = width < 1024 ? 44 : 24;
    const bad = ovJudge(m, { wantMarkers: 6 });
    const sources = new Set((m?.lines || []).map((l) => l.source));
    const offPane = (m?.lines || []).filter((l) => l.y == null || l.y < 0 || l.y > m.pane.h).length;
    if (!drawn) bad.push("overlays not drawn within 45 s");
    if (!(sources.has("finra") && sources.has("schwab"))) bad.push(`level sources ${[...sources].join(",")}`);
    if (offPane < 1) bad.push("the off-chart FINRA level is not off the plot");
    if (tg.length !== 3 || !tg.every((x) => x.pressed === "true" && x.h >= floor && x.right <= x.vw + 1 && !OV_BANNED.test(x.text))) bad.push(`switches ${JSON.stringify(tg)}`);
    if (st.errors.length || !st.flow || !st.off) bad.push(`fixture flow ${st.flow} off ${st.off} errors ${JSON.stringify(st.errors.slice(0, 2))}`);
    const ok = bad.length === 0;
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${m?.markersN} whale alert markers drawn (cap 6 of 9), ${m?.flowLabels.length} labels placed, ${m?.flowDropped} dropped; ${m?.key.length} key rows (${[...sources].join(", ")}), names on the plot ${JSON.stringify(m?.titles)}, ${offPane} line(s) off the plot; plot ${m?.pane.w}x${m?.pane.h} in a ${m?.contW} px chart; switches ${tg.map((x) => `${x.key} ${x.h}px "${x.text}"`).join("; ")}${bad.length ? `; problems ${JSON.stringify(bad.slice(0, 8))}` : ""}`);
    if (!ok) failed = true;
    console.log(`  flow labels: ${(m?.flowLabels || []).map((x) => x.text).join(" | ")}`);
    console.log(`  level key: ${(m?.key || []).map((x) => x.text).join(" | ")}`);
    ovRows.push({ label, m, tg, bad });
    await shoot(p, p.locator(W).first(), `${OUT}/34-overlays-chart-${width}.png`).catch(() => {});

    // Details: the rule with its n, both sources, the off-chart level, no banned word, dates with the year.
    await p.locator('[data-testid="card-details-toggle-chart-overlays"]').click({ timeout: 8000 });
    await p.waitForTimeout(400);
    const det = await p.locator('[data-testid="card-details-body-chart-overlays"]').innerText({ timeout: 8000 }).catch(() => "");
    const detBad = [];
    if (!/n=9 in this chart's window/.test(det)) detBad.push("the rule's n");
    if (!/FINRA off-exchange volume/.test(det) || !/Schwab off-exchange trades/.test(det)) detBad.push("a source name");
    if (!/Outside this chart's price range, not drawn: FINRA off-exchange volume/.test(det)) detBad.push("the off-chart level");
    if (OV_BANNED.test(det.replace(OV_SWEEP_NOTE, ""))) detBad.push(`banned "${det.replace(OV_SWEEP_NOTE, "").match(OV_BANNED)[0]}"`);
    if (/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}\b(?!, \d{4})/.test(det)) detBad.push("a date without its year");
    const detWords = wordCount(det);
    console.log(`${detBad.length ? "FAIL" : "PASS"} chart overlays Details at ${width}px: ${detWords} words${detBad.length ? `; missing or wrong ${JSON.stringify(detBad)}` : ""}`);
    if (detBad.length) failed = true;
    await p.locator('[data-testid="card-details-toggle-chart-overlays"]').click({ timeout: 8000 }).catch(() => {});

    // The switches: off clears, kept over a reload, on redraws.
    const tBad = [];
    await p.locator('[data-testid="overlay-toggle-flow"]').click();
    if (!(await ovWait(p, W, "none", 8000))) tBad.push("markers stayed after switching off");
    const stored = await p.evaluate(() => { try { return localStorage.getItem("batcave:chart-overlays"); } catch { return null; } });
    if (!/"flow":false/.test(stored || "")) tBad.push(`stored ${stored}`);
    await p.reload({ waitUntil: "load" }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await gotoTab(p, "chart");
    await p.locator('[data-testid="overlay-toggle-flow"]').waitFor({ timeout: 60000 });
    await ovWait(p, W, "levels", 45000);
    const after = await p.evaluate(() => document.querySelector('[data-testid="overlay-toggle-flow"]')?.getAttribute("aria-pressed"));
    const mOff = await p.evaluate(ovMeasure, W);
    if (after !== "false" || (mOff && mOff.markersN !== 0)) tBad.push(`after a reload: pressed ${after}, ${mOff?.markersN} markers`);
    await p.locator('[data-testid="overlay-toggle-flow"]').click();
    if (!(await ovWait(p, W, "six", 15000))) tBad.push("markers not back after switching on");
    await p.locator('[data-testid="overlay-toggle-finra"]').click();
    if (!(await ovWait(p, W, "finraOff", 8000))) tBad.push("FINRA lines stayed after switching off");
    await p.locator('[data-testid="overlay-toggle-finra"]').click();
    if (!(await ovWait(p, W, "finraOn", 8000))) tBad.push("FINRA lines not back");
    console.log(`${tBad.length ? "FAIL" : "PASS"} chart overlays toggle at ${width}px: whale alerts off (stored ${stored}), kept over a reload, on again; FINRA off and on${tBad.length ? `; problems ${JSON.stringify(tBad)}` : ""}`);
    if (tBad.length) failed = true;

    // The row menu on the Active Flow alerts.
    const mBad = [];
    const sec = '[data-section="chart-active-flow"]';
    await p.locator(sec).waitFor({ timeout: 60000 });
    const rowSel = '[data-testid="flow-alerts-table"] [data-testid="flow-alert-row"]';
    const btn = () => p.locator(`${rowSel} [data-testid="flow-row-menu-button"]`).first();
    await p.locator(rowSel).first().waitFor({ timeout: 30000 });
    const rowsBefore = await p.locator(rowSel).count();
    const occ = await btn().getAttribute("data-occ");
    const bb = await btn().boundingBox();
    if (!bb || bb.height < floor - 0.5 || bb.width < floor - 0.5) mBad.push(`menu button ${bb ? `${Math.round(bb.width)}x${Math.round(bb.height)}` : "missing"}`);
    await ovMenuOpen(p, btn());
    const mm = await ovMenuMeasure(p);
    if (!mm || mm.items.length !== 6) mBad.push(`items ${mm?.items.length}`);
    else {
      if (!(mm.left >= 0 && mm.right <= mm.vw + 1 && mm.top >= 0 && mm.bottom <= mm.vh + 1)) mBad.push(`menu outside the screen ${JSON.stringify(mm)}`);
      if (!mm.items.every((x) => x.h >= floor - 0.5)) mBad.push(`items under ${floor} px ${JSON.stringify(mm.items.map((x) => x.h))}`);
      if (width >= 1024 && !mm.items.every((x) => x.fs >= 12.95)) mBad.push("item text under 13 px");
      if (mm.items.some((x) => OV_BANNED.test(x.text) || /\btrade\b/i.test(x.text))) mBad.push(`a banned word or a trade action in ${JSON.stringify(mm.items.map((x) => x.text))}`);
      if (mm.focused !== "flow-row-action-isolate-ticker") mBad.push(`focus on open ${mm.focused}`);
    }
    await p.keyboard.press("ArrowDown");
    const f2 = await p.evaluate(() => document.activeElement?.getAttribute("data-testid"));
    await p.keyboard.press("Escape");
    await p.waitForTimeout(200);
    const fBack = await p.evaluate(() => ({ open: !!document.querySelector('[data-testid="flow-row-menu-list"]'), focus: document.activeElement?.getAttribute("data-testid") }));
    if (f2 !== "flow-row-action-isolate-contract" || fBack.open || fBack.focus !== "flow-row-menu-button") mBad.push(`keyboard: down to ${f2}, Escape ${JSON.stringify(fBack)}`);
    // Tab leaves the menu for the row's button, never the page body.
    await ovMenuOpen(p, btn());
    await p.keyboard.press("Tab");
    await p.waitForTimeout(200);
    const tBack = await p.evaluate(() => ({ open: !!document.querySelector('[data-testid="flow-row-menu-list"]'), focus: document.activeElement?.getAttribute("data-testid") ?? document.activeElement?.tagName }));
    if (tBack.open || tBack.focus !== "flow-row-menu-button") mBad.push(`Tab: ${JSON.stringify(tBack)}`);
    // Enter on the button opens it too.
    await btn().focus();
    await p.keyboard.press("Enter");
    const kOpen = await p.locator('[data-testid="flow-row-menu-list"]').isVisible().catch(() => false);
    await p.keyboard.press("Escape");
    if (!kOpen) mBad.push("Enter did not open the menu");
    // Isolate the contract, then every contract again.
    await ovAction(p, btn(), "isolate-contract");
    const iso = await p.evaluate((s) => Array.from(document.querySelectorAll(s)).map((x) => x.getAttribute("data-occ")), rowSel);
    const isoNote = await p.locator('[data-testid="flow-alerts-isolated"]').isVisible().catch(() => false);
    if (!(iso.length >= 1 && iso.length < rowsBefore && iso.every((x) => x === occ) && isoNote)) mBad.push(`isolate: ${iso.length} rows of ${rowsBefore}, note ${isoNote}`);
    await p.locator('[data-testid="flow-alerts-isolated-clear"]').click();
    await p.waitForTimeout(300);
    const back = await p.locator(rowSel).count();
    if (back !== rowsBefore) mBad.push(`every contract again: ${back} rows of ${rowsBefore}`);
    // Copy for AI for the row.
    await ovAction(p, btn(), "copy");
    const copied = await btn().getAttribute("data-ai-copied").catch(() => null);
    const cBody = (copied || "").split("\n").filter((l) => !/calls no AI, places no orders/.test(l)).join("\n");
    if (!copied || !/one flow row/.test(copied) || !/Active flow · whale alert/.test(copied) || OV_BANNED.test(cBody)) mBad.push(`copy ${JSON.stringify((copied || "").slice(0, 160))}`);
    if (copied) writeFileSync(`${OUT}/34-overlays-row-ai-${width}.txt`, copied);
    // The Contract chart under the flow cards, on this contract.
    await ovAction(p, btn(), "contract-chart");
    const pick = await p.waitForFunction((o) => { const s = document.querySelector('[data-testid="desk-contract-contract-chart-pick"]'); const v = s?.getAttribute("data-value") || ""; return s && v.replace(/\s+/g, "").toUpperCase() === o ? v : false; }, ovNorm(occ), { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
    await p.waitForTimeout(1200);
    const ccView = await inView(p, '[data-testid="panel-desk-contract-contract-chart"]');
    if (!pick || !ccView) {
      const why = await p.evaluate(() => { const c = document.querySelector('[data-testid="panel-desk-contract-contract-chart"]'); const sel = c?.querySelector("select"); return { state: c?.getAttribute("data-state"), value: sel?.value ?? null, options: sel ? Array.from(sel.options).slice(0, 3).map((o) => o.value) : [], text: (c?.textContent || "").replace(/\s+/g, " ").slice(0, 200) }; }).catch(() => null);
      mBad.push(`contract chart: picked ${pick}, on screen ${ccView}, panel ${JSON.stringify(why)}`);
    }
    await shoot(p, p.locator('[data-testid="panel-desk-contract-contract-chart"]').first(), `${OUT}/34-overlays-contract-${width}.png`).catch(() => {});
    // Net premium, the chart, the flow section.
    await ovAction(p, btn(), "net-premium");
    await p.waitForTimeout(1500);
    const npView = await inView(p, '[data-testid="panel-desk-premium-net-premium"]');
    await ovAction(p, btn(), "open-chart");
    await p.waitForTimeout(1500);
    const chView = await inView(p, '[data-testid="chart-panel"]');
    await ovAction(p, btn(), "isolate-ticker");
    await p.waitForTimeout(1500);
    const flView = await inView(p, sec);
    if (!npView || !chView || !flView) mBad.push(`scrolled to: net premium ${npView}, chart ${chView}, flow ${flView}`);
    const okM = mBad.length === 0;
    console.log(`${okM ? "PASS" : "FAIL"} flow row menu on the Chart tab at ${width}px: button ${bb ? `${Math.round(bb.width)}x${Math.round(bb.height)}` : "?"}, ${mm?.items.length} items (${(mm?.items || []).map((x) => `${x.text} ${x.h}px`).join("; ")}), isolate ${iso.length} of ${rowsBefore} rows, copied ${copied ? copied.length : 0} characters, contract chart on ${pick}${mBad.length ? `; problems ${JSON.stringify(mBad)}` : ""}`);
    if (!okM) failed = true;
  } catch (e) { failed = true; console.log(`FAIL ${label} stopped: ` + String((e && e.message) || e).split("\n").slice(0, 8).join(" | ").slice(0, 900)); }
  await closeCtx(ctx);
}

// A Workspace board (the Flow preset): a Price chart panel's overlays, then the row menu of the options-flow panel.
if (PARTS.has("I")) for (const width of [390, 1232]) {
  const vp = { width, height: width < 1024 ? 844 : 900 };
  const label = `workspace overlays and row menu at ${width}px`;
  let ctx = null;
  const pageErrors = [];
  try {
    let st = null;
    const o = await wsOpen(vp, async (c) => { st = await ovRoutes(c); });
    ctx = o.ctx;
    const p = o.p;
    p.setDefaultTimeout(45000);
    p.on("pageerror", (e) => pageErrors.push(String((e && e.message) || e).slice(0, 200)));
    const floor = width < 1024 ? 44 : 24;
    const bad = [];
    // A price chart on the board, with its overlays.
    await wsPick(p, "preset-confluence");
    const pc = '[data-testid="ws-panel"][data-panel-key="price-chart"]';
    await p.locator(pc).first().scrollIntoViewIfNeeded().catch(() => {});
    const W = `${pc} [data-testid="lightweight-SPY"]`;
    const drawn = await ovWait(p, W, "markers", 45000);
    await p.waitForTimeout(1500);
    const m = await p.evaluate(ovMeasure, W);
    const pb = ovJudge(m, { wantMarkers: 6 });
    if (!drawn) pb.push("overlays not drawn");
    const tg = await ovToggles(p, pc);
    // Four switches here: the Chart tab's three and the Workspace's level bands. Each says its state; one that is off says "off".
    const stateOk = (x) => (x.pressed === "true" ? ["drawn", "none", "not_read", "too_few", "not_applicable", "reading", "not_scanned"].includes(x.state) : x.pressed === "false" && x.state === "off");
    if (tg.map((x) => x.key).join(",") !== "flow,finra,schwab,bands" || !tg.every((x) => x.h >= floor && stateOk(x) && !OV_BANNED.test(x.text))) pb.push(`switches ${JSON.stringify(tg)}`);
    // The bands' switch works: on, it settles on drawn, or on none or not read with its reason; then off again.
    const bandsSel = `${pc} [data-testid="overlay-toggle-bands"]`;
    await p.locator(bandsSel).first().click().catch(() => pb.push("the bands switch could not be clicked"));
    await p.waitForFunction((s) => /^(drawn|none|not_read)$/.test(document.querySelector(s)?.getAttribute("data-state") || ""), bandsSel, { timeout: 30000 }).catch(() => {});
    const bandsOn = (await ovToggles(p, pc)).find((x) => x.key === "bands");
    if (!bandsOn || bandsOn.pressed !== "true" || !/^(drawn|none|not_read)$/.test(bandsOn.state || "")) pb.push(`bands switched on ${JSON.stringify(bandsOn)}`);
    await p.locator(bandsSel).first().click().catch(() => {});
    await p.waitForTimeout(500);
    const words = await p.evaluate((s) => { const el = document.querySelector(s); if (!el) return ""; const out = []; const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = tw.nextNode(); n; n = tw.nextNode()) { const e = n.parentElement; if (!e || !n.textContent.trim() || e.closest('svg, canvas, [aria-hidden="true"], .sr-only, [data-word-budget="data"], header')) continue; const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0) out.push(n.textContent); } return out.join(" "); }, pc);
    const wc = wordCount(words);
    if (wc > CARD_WORD_BUDGET) pb.push(`price chart face ${wc} words`);
    console.log(`${pb.length ? "FAIL" : "PASS"} workspace price chart overlays at ${width}px: ${m?.markersN} whale alert markers, ${m?.flowLabels.length} labels (${(m?.flowLabels || []).map((x) => x.text).join(" | ")}), ${m?.key.length} key rows, plot ${m?.pane.w}x${m?.pane.h} in ${m?.contW} px; face ${wc} words (budget ${CARD_WORD_BUDGET}); switches ${tg.map((x) => `${x.key} ${x.h}px`).join(", ")}, bands when on "${bandsOn?.state}"${pb.length ? `; problems ${JSON.stringify(pb.slice(0, 8))}` : ""}`);
    if (pb.length) failed = true;
    await shoot(p, p.locator(pc).first(), `${OUT}/34-overlays-workspace-chart-${width}.png`).catch(() => {});

    // The Flow preset: pin the options-flow panel to IWM, board back on SPY.
    await wsPick(p, "preset-flow");
    await wsSetTicker(p, "IWM");
    await p.click('[data-testid="ws-panel-pin-f-1"]');
    await p.waitForTimeout(300);
    await wsSetTicker(p, "SPY");
    const of = '[data-testid="ws-panel"][data-panel-id="f-1"]';
    const btn = () => p.locator(`${of} [data-testid="flow-row-menu-button"]`).first();
    // A board panel off screen is paused (unmounted), and an action scrolls to the panel it opens: the options-flow
    // panel is brought back on screen, and its rows waited for, before each menu.
    const back = async () => { await p.locator(of).scrollIntoViewIfNeeded().catch(() => {}); await btn().waitFor({ timeout: 45000 }); await p.waitForTimeout(600); };
    await back();
    await p.waitForTimeout(900);
    const occ = await btn().getAttribute("data-occ");
    const bb = await btn().boundingBox();
    if (!bb || bb.height < floor - 0.5) bad.push(`menu button ${bb ? Math.round(bb.height) : "missing"} px`);
    // The panel's own state at this point, for the log when the menu cannot be opened.
    const panelNow = () => p.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return "panel not found"; const r = el.getBoundingClientRect(); return `f-1 ${el.getAttribute("data-ticker")} pinned ${el.getAttribute("data-pinned")} on screen ${el.getAttribute("data-on-screen")} at ${Math.round(r.top)} (${Math.round(r.height)} px), scrollY ${Math.round(scrollY)}, menus ${el.querySelectorAll('[data-testid="flow-row-menu-button"]').length}, text "${(el.textContent || "").replace(/\s+/g, " ").slice(0, 160)}"`; }, of).catch((e) => String(e.message || e).slice(0, 80));
    const before0 = await panelNow();
    try { await ovMenuOpen(p, btn()); }
    catch (e) { throw new Error(`${String(e.message || e).slice(0, 300)}; before: ${before0}; now: ${await panelNow()}`); }
    const mm = await ovMenuMeasure(p);
    const setLabel = (mm?.items || []).find((x) => x.key === "isolate-ticker")?.text;
    if (!mm || mm.items.length !== 6 || !(mm.left >= 0 && mm.right <= mm.vw + 1 && mm.top >= 0 && mm.bottom <= mm.vh + 1) || !mm.items.every((x) => x.h >= floor - 0.5) || setLabel !== "Set board ticker to IWM") bad.push(`menu ${JSON.stringify(mm)}`);
    await p.keyboard.press("Escape");
    // Isolate the contract in the options-flow table.
    // Rows or, under 640 px of panel, stacked cards (flow you can read): both carry data-flow-row.
    const rows = `${of} [data-flow-row="1"]`;
    const nBefore = await p.locator(rows).count();
    await back(); await ovAction(p, btn(), "isolate-contract");
    const nIso = await p.locator(rows).count();
    if (!(nIso === 1 && nBefore > 1)) bad.push(`isolate: ${nIso} of ${nBefore} rows`);
    await p.locator('[data-testid="unusual-flow-isolated-clear"]').click({ timeout: 5000 }).catch(() => bad.push("no way back from the isolated contract"));
    await p.waitForTimeout(300);
    // Net premium for IWM (board on SPY): one added, pinned to IWM.
    const count = async (k, t) => (await wsPanelState(p)).filter((x) => x.key === k && x.ticker === t).length;
    const np0 = await count("net-premium", "IWM");
    await back(); await ovAction(p, btn(), "net-premium");
    await p.waitForTimeout(1500);
    const np1 = await count("net-premium", "IWM");
    if (np1 !== np0 + 1) bad.push(`net premium for IWM: ${np0} then ${np1} panels`);
    // Contract chart for IWM (board on SPY): one added and pinned, showing the row's contract.
    const cc0 = (await wsPanelState(p)).filter((x) => x.key === "contract-chart").map((x) => x.id);
    await back(); await ovAction(p, btn(), "contract-chart");
    await p.waitForTimeout(800);
    const added = (await wsPanelState(p)).find((x) => x.key === "contract-chart" && !cc0.includes(x.id));
    const pickAdded = added ? await p.waitForFunction(([id, o]) => { const s = document.querySelector(`[data-testid="${id}-contract-chart-pick"]`); const v = s?.getAttribute("data-value") || ""; return s && v.replace(/\s+/g, "").toUpperCase() === o ? v : false; }, [added.id, ovNorm(occ)], { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null) : null;
    if (!added || added.ticker !== "IWM" || !added.pinned || !pickAdded) bad.push(`contract chart added ${JSON.stringify(added)}, picked ${pickAdded}`);
    // Set the board ticker to IWM from the row: the board's own Contract chart (f-5) now shows IWM and is used.
    await back(); await ovAction(p, btn(), "isolate-ticker");
    await p.waitForTimeout(600);
    const tk = await p.evaluate(() => document.querySelector('[data-testid="ws-root"]')?.getAttribute("data-ticker"));
    if (tk !== "IWM") bad.push(`board ticker ${tk}`);
    const n0 = (await wsPanelState(p)).length;
    await back(); await ovAction(p, btn(), "contract-chart");
    await p.waitForTimeout(800);
    const n1 = (await wsPanelState(p)).length;
    const firstCc = (await wsPanelState(p)).find((x) => x.key === "contract-chart" && x.ticker === "IWM");
    const pickOwn = firstCc ? await p.waitForFunction(([id, o]) => { const s = document.querySelector(`[data-testid="${id}-contract-chart-pick"]`); const v = s?.getAttribute("data-value") || ""; return s && v.replace(/\s+/g, "").toUpperCase() === o ? v : false; }, [firstCc.id, ovNorm(occ)], { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null) : null;
    if (n1 !== n0 || !pickOwn) bad.push(`contract chart again: panels ${n0} then ${n1}, ${firstCc?.id} picked ${pickOwn}`);
    if (st && (st.errors.length || !st.unusual)) bad.push(`fixture unusual ${st.unusual} errors ${JSON.stringify(st.errors.slice(0, 2))}`);
    if (pageErrors.length) bad.push(`page errors ${JSON.stringify(pageErrors.slice(0, 3))}`);
    console.log(`${bad.length ? "FAIL" : "PASS"} ${label}: menu "${setLabel}", ${mm?.items.length} items at ${Math.min(...(mm?.items || []).map((x) => x.h))} px or more; isolate ${nIso} of ${nBefore}; Net premium IWM panels ${np0} then ${np1}; Contract chart added ${added ? `${added.id} ${added.ticker}${added.pinned ? " (pinned)" : ""}` : "none"} on ${pickAdded}; board ticker ${tk}; then ${firstCc?.id} used (${n0} panels before, ${n1} after) on ${pickOwn}${bad.length ? `; problems ${JSON.stringify(bad)}` : ""}`);
    if (bad.length) failed = true;
    await p.screenshot({ path: `${OUT}/34-overlays-workspace-flow-${width}.png`, fullPage: width >= 1024 }).catch(() => {});
  } catch (e) { failed = true; console.log(`FAIL ${label} stopped: ` + String((e && e.message) || e).split("\n").slice(0, 8).join(" | ").slice(0, 900) + (pageErrors.length ? ` | page errors ${JSON.stringify(pageErrors.slice(0, 3))}` : "")); }
  if (ctx) await closeCtx(ctx);
}
if (PARTS.has("I")) writeFileSync(`${OUT}/34-overlays.json`, JSON.stringify(ovRows, null, 1));

// ── Part W3: Customize on the Chart tab (HMDI-3 part 2, docs/HMDI_FRAMEWORK.md section 4) ────────────────────────
// The Chart tab split into registered cards in its WidgetStack, at 390, 1024 and 1920 px on the sample edition:
//   1. the default as before: the card order; the tab's sections measured against the base build (BASE_DEMO, origin/main)
//      at the same width, each section's left and width within 2 px and its gap to the one before within 3 px (the
//      structural sections' heights within 6 px too); the rail beside the chart column from 1024 px, Net premium and the
//      Contract chart side by side from 1280 px; Copy for AI above Active Flow; no sideways scroll;
//   2. Customize: the tab swipe off; move, collapse (the card not mounted: no Active Flow section inside it), hide (offered
//      again in the add list) and reset, each seen; "demo: not saved"; the stack's own controls 44 px under 1024 px and
//      their text 13 px from 1024 px, their words within CARD_WORD_BUDGET with no banned word; one order at every width;
//   3. Copy for AI after Done: built from the cards drawn now, naming the collapsed and the hidden card, the button moved
//      to the toolbar while Active Flow is collapsed;
//   4. Add to a board: a Chart card onto a Workspace board (a preset or a new one), opened there and drawn;
//   5. the overlays (Part I's fixtures) drawn, then the price chart card collapsed (not mounted: no chart, and no candle
//      read on a window-focus refetch or a poll), then expanded: the overlays drawn again within the plot.
// SCAN_OUT/35-customize-chart-*.
const W3_DEFAULTS = ["ticker-scan", "watchlist", "chart-price", "chart-active-flow", "chart-insiders", "chart-market", "chart-ticker", "net-premium", "contract-chart"];
// The tab's sections in reading order: what the before-and-after measure compares (the base build has no stack).
const W3_ANCHORS = [
  ["rail", '[data-testid="chart-watchlist-rail"]', false],
  ["symbol", '[data-testid="text-chart-symbol"]', true],
  ["chart", '[data-testid="lightweight-SPY"]', true],
  ["copy", '[data-testid="ai-context-copy-chart"]', true],
  ["flow", '[data-testid="active-flow"]', false],
  ["insiders", '[data-card="chart-insiders"]', false],
  ["market", '[data-testid="quick-details-chart-context"]', true],
  ["desk", '[data-testid="ticker-desk"]', false],
  ["premium", '[data-testid="panel-desk-premium-net-premium"]', false],
  ["contract", '[data-testid="panel-desk-contract-contract-chart"]', false],
];
// Base against head (W3, W5, W7, W8) is measured with digits of one width, on BOTH builds: the site's face (DM Sans) has
// no tabular figures, so font-variant-numeric alone changes nothing in it, and the Game plan's "Option-priced odds: ... 80%
// 7,407-7,483" wrapped when the second page load read 7,406, a 6 being wider than a 7 (17.87 px, run 50958212132). The digits are
// DM Sans's own, centred on one width (client/src/assets/fonts); every other character, and every comparison and bound, is
// as before. The style is on only while a build is measured: the page's sideways scroll, the pictures and every other
// check see the page as a reader does.
const EVEN_DIGITS = [["400", "100 500"], ["600", "501 1000"]].map(([f, w]) => `@font-face{font-family:"Scan Even Digits";src:url(data:font/woff;base64,${readFileSync(new URL(`../../client/src/assets/fonts/batcave-even-digits-${f}.woff`, import.meta.url)).toString("base64")}) format("woff");font-weight:${w};unicode-range:U+30-39}`).join("")
  + `:root{--font-sans:"Scan Even Digits","DM Sans","Inter",ui-sans-serif,system-ui,sans-serif !important}body{font-variant-numeric:tabular-nums}.bc-even-digits{font-family:var(--font-sans) !important}`;
let evenSaid = false;
async function evenDigits(p, measure) {
  const on = await p.evaluate(async (css) => {
    const natural = document.documentElement.scrollWidth - innerWidth;
    const st = document.createElement("style"); st.id = "scan-even-digits"; st.textContent = css; document.head.append(st);
    await Promise.all([document.fonts.load('400 13px "Scan Even Digits"', "0123456789"), document.fonts.load('600 13px "Scan Even Digits"', "0123456789")]);
    const w = (t) => { const e = document.createElement("span"); e.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;font:400 13px var(--font-sans)"; e.textContent = t; document.body.append(e); const r = e.getBoundingClientRect().width; e.remove(); return r; };
    const even = Math.abs(w("1111111111") - w("0000000000")) < 0.1;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 250))));
    return { natural, even };
  }, EVEN_DIGITS);
  if (!on.even) { failed = true; console.log("FAIL base against head: the digits are not of one width while measured"); }
  else if (!evenSaid) { evenSaid = true; console.log("PASS base against head: digits of one width on both builds while measured"); }
  try {
    const m = await measure();
    if (m && typeof m.overflowX === "number") m.overflowX = on.natural;
    return m;
  } finally { await p.evaluate(() => document.getElementById("scan-even-digits")?.remove()).catch(() => {}); }
}
const w3Rows = {};
async function w3Open(vp, url, setup = null) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: url }).catch(() => {});
  if (setup) await setup(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(45000);
  await p.goto(`${url}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "chart");
  await p.locator('[data-testid="chart-panel"]').first().waitFor({ timeout: 45000 });
  // Settled: the chart drawn, Active Flow and the insider card past "loading", the cards under the desk drawn.
  await p.waitForFunction(() => {
    const flow = document.querySelector('[data-testid="active-flow"]'), ins = document.querySelector('[data-card="chart-insiders"]');
    return !!document.querySelector('[data-testid="lightweight-SPY"]') && !!flow && flow.getAttribute("data-state") !== "loading" && !!ins && ins.getAttribute("data-state") !== "loading" && !!document.querySelector('[data-testid="panel-desk-contract-contract-chart"]') && !!document.querySelector('[data-testid="panel-desk-premium-net-premium"]');
  }, null, { timeout: 45000 }).catch(() => {});
  // The panels under the desk past "loading", then the sections' sizes still for two reads in a row (the base build's
  // Net premium and Contract chart were measured mid-load once: 232 and 287 px against 501 and 920 px a run before).
  await p.waitForFunction(() => ['[data-testid="panel-desk-premium-net-premium"]', '[data-testid="panel-desk-contract-contract-chart"]'].every((s) => { const el = document.querySelector(s); return !!el && el.getAttribute("data-state") !== "loading"; }), null, { timeout: 30000 }).catch(() => {});
  await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(2500);
  // Web fonts loaded before anything is measured, on the base build and on head alike (a fallback font wraps differently).
  await p.evaluate(() => document.fonts.ready.then(() => document.fonts.status)).catch(() => {});
  let prev = "";
  for (let k = 0; k < 12; k++) {
    const cur = JSON.stringify((await p.evaluate(w3Measure, W3_ANCHORS).catch(() => ({ boxes: {} }))).boxes);
    if (cur === prev) break;
    prev = cur;
    await p.waitForTimeout(1000);
  }
  return { ctx, p };
}
// Runs in the page: each section's box in page coordinates.
function w3Measure(anchors) {
  const boxes = {};
  for (const [k, sel] of anchors) {
    const el = document.querySelector(sel);
    if (!el) { boxes[k] = null; continue; }
    const r = el.getBoundingClientRect();
    boxes[k] = { top: Math.round(r.top + scrollY), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) };
  }
  // The overlay switches over the chart (not a section): their height, so a renamed switch that wraps differently is told
  // apart from a moved section (owner review, Dec 20, 2026, R-C2: the source names were shortened).
  const lg = document.querySelector('[data-overlay-legend="1"]');
  // The outlook card (V17): folded to one row on a base build from before it was opened under the chart, the card itself on head.
  const oc = document.querySelector('[data-testid="card-ticker-outlook"]'), of = document.querySelector('[data-testid="quick-details-chart-older-outlook"]'), ob = (of ?? oc)?.getBoundingClientRect();
  boxes.__outlook = ob ? { folded: !!of, top: Math.round(ob.top + scrollY), height: Math.round(ob.height) } : null;
  boxes.__legend = lg ? { height: Math.round(lg.getBoundingClientRect().height) } : null;
  // The key of level names under the plot (its rows and the room above them), when the build draws one.
  const ky = document.querySelector('[data-testid="lightweight-SPY"] [data-testid="chart-level-key"]'), kyR = ky?.getBoundingClientRect(), kyUp = ky?.previousElementSibling?.getBoundingClientRect();
  boxes.__key = kyR ? { height: Math.round(kyR.height + Math.max(0, kyUp ? kyR.top - kyUp.bottom : 0)) } : null;
  // The level banner above the chart, and whether it carries the set chip (owner review 2026-12-20, R-X1).
  const gb = document.querySelector('[data-testid="gamma-context-banner"]');
  const chipRow = gb?.querySelector('[data-testid="gamma-banner-set"]');
  // The chip's row as measured, with the banner's own gap between rows (its space-y), so the allowance is that row and no more.
  boxes.__banner = gb ? { height: Math.round(gb.getBoundingClientRect().height), chip: !!gb.querySelector('[data-testid="gamma-banner-set-chip"]'), chipRow: chipRow ? Math.round(chipRow.getBoundingClientRect().height + (parseFloat(getComputedStyle(chipRow).marginTop) || 0)) : 0 } : null;
  // The last part of the One ticker card before Net premium (its workups): Net premium must follow it at the same
  // distance however tall the parts above it are (owner review, Dec 20, 2026, R-C11 and R-C12 added a coverage strip
  // and the three-step read inside the card).
  const dd = document.querySelector('[data-testid="ticker-desk-detail"]');
  // The blocks PR #389 added to or changed in the One ticker card, each with the space it holds: its height and the gap
  // that comes with it (the bar's row gap for the strip, the next block's top margin for the three steps).
  const px = (v) => parseFloat(v) || 0;
  const strip = document.querySelector('[data-testid="chart-coverage"]'), steps = document.querySelector('[data-testid="ticker-read-steps"]'), areas = document.querySelector('[data-testid="volume-areas-card"]');
  boxes.__deskParts = {
    strip: strip ? strip.getBoundingClientRect().height + px(getComputedStyle(strip.parentElement).rowGap) : null,
    steps: steps ? steps.getBoundingClientRect().height + (steps.nextElementSibling ? px(getComputedStyle(steps.nextElementSibling).marginTop) : 0) : null,
    areas: areas ? areas.getBoundingClientRect().height : null,
  };
  boxes.__deskDetail = dd ? { bottom: Math.round(dd.getBoundingClientRect().bottom + scrollY) } : null;
  return { boxes, overflowX: document.documentElement.scrollWidth - innerWidth };
}
// The head's sections against the base build's: left and width, the gap to the section before, the structural heights.
// ── Base-versus-head diagnostics (W3, W5, W7, W8) ────────────────────────────────────────────────────────────────
// Runs in the page: for each anchor its height, its text (innerText) and its children's heights, with the page's own
// clock, the sample server's clock (GET /api/demo/clock) and the fonts' state. Taken on the base build and on head;
// printed only when a comparison fails, so a difference names the text (or the child) that moved. Not a gate.
async function cmpDiag(anchors) {
  const name = (el) => `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? `[${el.getAttribute("data-testid")}]` : el.getAttribute("data-card") ? `[card ${el.getAttribute("data-card")}]` : ""}`;
  const boxes = {};
  for (const [k, sel] of anchors) {
    // "^" before a selector: the parent of what it matches (as w3Measure and w5Measure read it).
    const el = sel.startsWith("^") ? document.querySelector(sel.slice(1))?.parentElement : document.querySelector(sel);
    if (!el) { boxes[k] = null; continue; }
    boxes[k] = {
      h: Math.round(el.getBoundingClientRect().height * 100) / 100,
      text: String(el.innerText || "").slice(0, 20000),
      kids: Array.from(el.children).map((c) => ({ name: name(c), h: Math.round(c.getBoundingClientRect().height * 100) / 100 })),
    };
  }
  let server = null;
  try { const r = await fetch("/api/demo/clock"); server = r.ok ? await r.json() : `HTTP ${r.status}`; } catch (e) { server = "not read"; }
  return { page: new Date().toISOString(), server, fonts: document.fonts ? document.fonts.status : "n/a", boxes };
}
const cmpDiagStore = new Map();
// A snapshot that could not be taken says why (a swallowed error left "no base snapshot" as the only word on 2026-12-21).
const cmpDiagFailed = (e) => ({ error: String((e && e.message) || e).split("\n")[0] });
// Prints what differs between the base build's snapshot and head's: each box whose height differs (both heights), the
// first 20 lines of text that differ (with a line diff over the whole span), or, when no text differs, each child whose
// height differs.
function cmpDiagPrint(label, b, h) {
  if (!b || !h || b.error || h.error) {
    console.log(`  diag ${label}: ${[!b ? "no base snapshot" : b.error ? `base snapshot failed: ${b.error}` : null, !h ? "no head snapshot" : h.error ? `head snapshot failed: ${h.error}` : null].filter(Boolean).join("; ")}`);
    return;
  }
  const srv = (x) => (x && typeof x === "object" ? JSON.stringify(x).slice(0, 160) : String(x));
  console.log(`  diag ${label}: base page clock ${b.page}, server clock ${srv(b.server)}, fonts ${b.fonts}; head page clock ${h.page}, server clock ${srv(h.server)}, fonts ${h.fonts}`);
  const lines = (t) => String(t || "").split("\n").map((x) => x.trim()).filter(Boolean);
  const diffLines = (bt, ht) => {
    const bc = new Map(), hc = new Map();
    for (const x of lines(bt)) bc.set(x, (bc.get(x) || 0) + 1);
    for (const x of lines(ht)) hc.set(x, (hc.get(x) || 0) + 1);
    const out = [];
    for (const [x, n] of bc) if ((hc.get(x) || 0) < n) out.push(`- ${x}`);
    for (const [x, n] of hc) if ((bc.get(x) || 0) < n) out.push(`+ ${x}`);
    return out;
  };
  const keys = Object.keys(h.boxes);
  let spanB = "", spanH = "";
  for (const k of keys) {
    const x = b.boxes[k], y = h.boxes[k];
    if (x) spanB += x.text + "\n";
    if (y) spanH += y.text + "\n";
    if (!x || !y) { if (!!x !== !!y) console.log(`  diag ${label} ${k}: ${x ? "missing on head" : "drawn only on head"}`); continue; }
    if (Math.abs(x.h - y.h) < 0.5) continue;
    console.log(`  diag ${label} ${k}: height ${x.h} on the base build, ${y.h} on head`);
    const d = diffLines(x.text, y.text);
    if (d.length) for (const line of d.slice(0, 20)) console.log(`    text ${line.slice(0, 200)}`);
    else {
      console.log(`    no text differs in ${k}; children whose height differs:`);
      const n = Math.max(x.kids.length, y.kids.length);
      let shown = 0;
      for (let i = 0; i < n && shown < 20; i++) {
        const a = x.kids[i], c = y.kids[i];
        if (!a || !c || a.name !== c.name || Math.abs(a.h - c.h) >= 0.5) { console.log(`    child ${i}: ${a ? `${a.name} ${a.h}` : "none"} on the base build, ${c ? `${c.name} ${c.h}` : "none"} on head`); shown++; }
      }
    }
  }
  const all = diffLines(spanB, spanH);
  console.log(`  diag ${label} span: ${all.length} text line(s) differ over the whole span${all.length ? ":" : ""}`);
  for (const line of all.slice(0, 20)) console.log(`    span ${line.slice(0, 200)}`);
}

// The outlook card's height with Details closed, least and most, by width: measured at the scan's own column widths
// (340, 697 and 1,130 px) as 545 or 573 (the call on one line or two), 433 and 469 px, about 10 px either way. The same
// harness gave the card before its words were cut 582, 456 and 493 px, which is what run 52312997055 measured there.
const W3_OUTLOOK = { 390: [535, 584], 1024: [423, 444], 1920: [459, 480] };
function w3Compare(h, bs, width) {
  const diffs = [];
  let ph = null, pb = null, pk = null;
  // Flow you can read (Part W11) changed what is inside the flow cards (Active Flow, the One ticker card's flow rows,
  // Net premium's top contracts, the Contract chart's picker), so their heights differ from the base build by design.
  // A section after one of them keeps its place either below it (the same gap) or beside it (the same offset from its
  // top): either passes.
  const FLOW_GROWN = new Set(["flow", "desk", "premium", "contract"]);
  for (const [k, , structural] of W3_ANCHORS) {
    const x = h[k], y = bs[k];
    if (!x || !y) { if (!!x !== !!y) diffs.push(`${k}: ${x ? "drawn only on head" : "missing on head"}`); continue; }
    if (Math.abs(x.left - y.left) > 2 || Math.abs(x.width - y.width) > 2) diffs.push(`${k}: left+width ${y.left}+${y.width} before, ${x.left}+${x.width} now`);
    // The level names moved off the plot into a key under it: while only head has the key, the chart card may be taller by
    // the key's own height as measured on the page, and by nothing else. With a key in both builds nothing is allowed.
    const keyRoom = k === "chart" && h.__key && !bs.__key ? h.__key.height : 0;
    if (keyRoom) console.log(`  chart at ${width}px: ${x.height - y.height} px taller, the key under it is ${keyRoom} px`);
    if (structural && Math.abs(x.height - y.height - keyRoom) > 6) diffs.push(`${k}: height ${y.height} before, ${x.height} now${keyRoom ? `, the key ${keyRoom}` : ""}`);
    if (k === "rail") continue;
    if (ph && pb) {
      const gh = x.top - (ph.top + ph.height), gb = y.top - (pb.top + pb.height);
      const besideSame = FLOW_GROWN.has(pk) && Math.abs((x.top - ph.top) - (y.top - pb.top)) <= 3;
      // The chart under the overlay switches: a change in the gap equal to the switches' own change in height passes.
      const legendOnly = k === "chart" && h.__legend && bs.__legend && h.__legend.height !== bs.__legend.height && Math.abs((gh - gb) - (h.__legend.height - bs.__legend.height)) <= 3;
      // The level banner gained one row, its set chip (R-X1): a wider gap passes only when it equals the banner's own
      // growth, the growth is no more than that row as measured on the page (its height and its gap, 2 px of rounding)
      // and the chip is drawn on head and not on the base build.
      const bannerGrew = h.__banner && bs.__banner ? h.__banner.height - bs.__banner.height : 0;
      const chipRowOnly = k === "chart" && h.__banner?.chip === true && bs.__banner?.chip === false && bannerGrew > 0 && h.__banner.chipRow > 0 && bannerGrew <= h.__banner.chipRow + 2 && Math.abs((gh - gb) - bannerGrew) <= 3;
      // Net premium after the One ticker card's parts (PR #389 added the coverage strip and the three steps and changed the
      // volume areas card). It passes only when all three hold: the strip and the steps are on head and not on base; Net
      // premium moved down inside the frame by exactly what those three blocks grew (3 px); and it still sits the same
      // distance (3 px) under the card's last part. Any other growth, move or re-spacing fails. (The gap itself runs to
      // the frame's bottom, below Net premium and the Contract chart, so the move is measured from the frame's top.)
      const P = h.__deskParts, Q = bs.__deskParts;
      let followsSame = false;
      if (k === "premium" && pk === "desk" && P && Q && h.__deskDetail && bs.__deskDetail) {
        const grew = (P.strip ?? 0) - (Q.strip ?? 0) + (P.steps ?? 0) - (Q.steps ?? 0) + (P.areas ?? 0) - (Q.areas ?? 0);
        const moved = (x.top - ph.top) - (y.top - pb.top);
        const under = (x.top - h.__deskDetail.bottom) - (y.top - bs.__deskDetail.bottom);
        const onlyHead = P.strip != null && P.steps != null && Q.strip == null && Q.steps == null && P.areas != null && Q.areas != null;
        followsSame = onlyHead && Math.abs(moved - grew) <= 3 && Math.abs(under) <= 3;
        console.log(`  One ticker card at ${width}px: Net premium moved ${moved} px, the strip, steps and volume areas grew ${grew.toFixed(1)} px, distance under the last part changed ${under} px`);
      }
      // The outlook card stands open under the chart (V3, V17): it was one folded row. Copy for AI, the next part, may move
      // down by the card's height less that row's, and by nothing else: the card starts where the row did, the space under
      // it is the row's (3 px each), and the card is no taller than W3_OUTLOOK for the width. Once both builds have the card
      // open, or both have it folded, nothing is allowed here.
      const oh = h.__outlook, ob = bs.__outlook;
      const outlookOpen = k === "copy" && pk === "chart" && !!oh && !!ob && ob.folded && !oh.folded
        && Math.abs((oh.top - (ph.top + ph.height)) - (ob.top - (pb.top + pb.height))) <= 3
        && Math.abs((x.top - (oh.top + oh.height)) - (y.top - (ob.top + ob.height))) <= 3
        && oh.height >= W3_OUTLOOK[width][0] && oh.height <= W3_OUTLOOK[width][1];
      if (k === "copy" && oh && ob && ob.folded && !oh.folded) console.log(`  outlook card at ${width}px: ${oh.height} px open (bounds ${W3_OUTLOOK[width].join(" to ")}), the folded row was ${ob.height} px; Copy for AI moved ${gh - gb} px${outlookOpen ? ", which is the card" : ""}`);
      if (Math.abs(gh - gb) > 3 && !besideSame && !legendOnly && !chipRowOnly && !followsSame && !outlookOpen) diffs.push(`${k}: gap to the section before ${gb} before, ${gh} now`);
    }
    ph = x; pb = y; pk = k;
  }
  // The rail: beside the chart column from 1024 px (its top level with the column's), above it on a phone.
  if (h.rail && bs.rail && h.symbol && bs.symbol) {
    const rh = width >= 1024 ? h.rail.top - h.symbol.top : h.symbol.top - (h.rail.top + h.rail.height);
    const rb = width >= 1024 ? bs.rail.top - bs.symbol.top : bs.symbol.top - (bs.rail.top + bs.rail.height);
    if (Math.abs(rh - rb) > 3) diffs.push(`rail: offset to the chart header ${rb} before, ${rh} now`);
  }
  return diffs;
}
// Runs in the page: the tab's shape without the base build (the rail beside the column, the pair side by side).
function w3Shape() {
  const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom + scrollY), width: Math.round(r.width) }; };
  return {
    rail: box('[data-testid="chart-watchlist-rail"]'), symbol: box('[data-testid="text-chart-symbol"]'), desk: box('[data-testid="ticker-desk"]'),
    premium: box('[data-testid="panel-desk-premium-net-premium"]'), contract: box('[data-testid="panel-desk-contract-contract-chart"]'),
    // Copy for AI straight above Active Flow, in the same column (the card draws no box of its own on the tab).
    copyInFlow: (() => { const f = document.querySelector('[data-testid="active-flow"]'), c = document.querySelector('[data-testid="ai-context-copy-chart"]'); return !!f && !!c && !c.closest("[data-widgets-lead]") && c.parentElement?.nextElementSibling === f; })(),
    copyInLead: !!document.querySelector('[data-widgets-lead] [data-testid="ai-context-copy-chart"]'),
    copies: document.querySelectorAll('[data-testid="ai-context-copy-chart"]').length,
    vw: innerWidth,
  };
}
function w3ShapeOk(s, width) {
  if (!s.rail || !s.symbol || !s.desk || !s.premium || !s.contract) return false;
  const railOk = width >= 1024 ? s.rail.right <= s.symbol.left && Math.abs(s.rail.width - 220) <= 2 : s.rail.bottom <= s.symbol.top;
  // The wide tier (HMDI-5): from 1920 px the One ticker column takes the page's width, and Net premium and the
  // Contract chart sit beside the reading column, one over the other. A build from before it keeps the centred
  // 1120 px column with the two side by side under it (the form below, as at 1280 px).
  if (width >= 1920 && s.desk.width > 1121) {
    const besideOk = s.premium.left >= s.desk.left + s.desk.width * 0.5 && Math.abs(s.premium.left - s.contract.left) <= 2 && s.contract.top >= s.premium.bottom - 1 && s.contract.right <= s.desk.right + 1;
    return railOk && besideOk;
  }
  const deskOk = s.desk.width <= 1121 && Math.abs((s.desk.left + s.desk.right) / 2 - s.vw / 2) <= 30;
  const pairOk = width >= 1280 ? Math.abs(s.premium.top - s.contract.top) <= 2 && s.contract.left >= s.premium.right - 1 : s.contract.top >= s.premium.bottom - 1;
  return railOk && deskOk && pairOk;
}
async function w3Copy(p) {
  const btn = p.locator('[data-testid="ai-context-copy-chart"]').first();
  await btn.scrollIntoViewIfNeeded().catch(() => {});
  await btn.click({ timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(800);
  return p.evaluate(() => document.querySelector('[data-testid="ai-context-copy-chart"]')?.getAttribute("data-ai-copied") || "").catch(() => "");
}
if (PARTS.has("W3")) for (const width of [390, 1024, 1920]) {
  const label = `customize chart at ${width}px`;
  const vp = { width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 };
  let ctx;
  try {
    // 1. The default: the base build's Chart tab at this width first (before), then the head's (now).
    let before = null, baseW = 0;
    if (process.env.BASE_DEMO) {
      const o = await w3Open(vp, process.env.BASE_DEMO);
      before = await evenDigits(o.p, () => o.p.evaluate(w3Measure, W3_ANCHORS)).catch(() => null);
      cmpDiagStore.set(`w3-${width}`, await evenDigits(o.p, () => o.p.evaluate(cmpDiag, W3_ANCHORS)).catch(cmpDiagFailed));
      baseW = await pageWidth(o.p);
      await o.p.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
      await o.p.screenshot({ path: `${OUT}/35-customize-chart-${width}-before.png`, fullPage: true }).catch(() => {});
      await closeCtx(o.ctx);
    }
    const o = await w3Open(vp, base);
    ctx = o.ctx;
    const p = o.p;
    const row = { width };
    const now = await evenDigits(p, () => p.evaluate(w3Measure, W3_ANCHORS));
    const nowDiag = await evenDigits(p, () => p.evaluate(cmpDiag, W3_ANCHORS)).catch(cmpDiagFailed);
    const d = await w2State(p, "chart");
    const s0 = await p.evaluate(w3Shape);
    const missing = W3_ANCHORS.filter(([k]) => !now.boxes[k]).map(([k]) => k);
    const wideNew = wideTierIsNew(label, width, baseW, await pageWidth(p));
    const diffs = before && !wideNew ? w3Compare(now.boxes, before.boxes, width) : [];
    if (diffs.length) cmpDiagPrint(`W3 chart at ${width}px`, cmpDiagStore.get(`w3-${width}`), nowDiag);
    Object.assign(row, { order: d.order, before: before?.boxes ?? null, now: now.boxes, diffs, shape: s0 });
    const shapeOk = w3ShapeOk(s0, width) && s0.copyInFlow && s0.copies === 1;
    // In CI the base build is served for this part (the before); a run without it cannot say the default is unchanged.
    const baseOk = !!before || !process.env.CI;
    const defOk = d.order.join(",") === W3_DEFAULTS.join(",") && d.collapsed.length === 0 && !d.editing && now.overflowX <= 0 && !d.mainNoSwipe && missing.length === 0 && diffs.length === 0 && shapeOk && baseOk;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/35-customize-chart-${width}-default.png`, fullPage: true }).catch(() => {});
    // 2. Customize: the swipe off, the controls' sizes and words.
    await w2Click(p, "widgets-toggle-chart");
    const e0 = await w2State(p, "chart");
    const c0 = await w2Controls(p, "chart");
    const swipeOff = e0.editing && e0.rootNoSwipe && e0.mainNoSwipe;
    // Move the rail down: the chart leads, the rail after it (drawn beside the rest of the column).
    await w2Click(p, "widget-down-watchlist");
    const m = await w2State(p, "chart");
    // (The ticker box is the tab's first card; the rail and the chart are the two after it.)
    const moved = m.order[0] === "ticker-scan" && m.order[1] === "chart-price" && m.order[2] === "watchlist" && m.order.length === W3_DEFAULTS.length;
    let sameOrder = null;
    if (width === 1024) {
      const at = {};
      for (const w of [390, 1920]) { await p.setViewportSize({ width: w, height: w < 1024 ? 844 : 1080 }); await p.waitForTimeout(900); at[w] = (await w2State(p, "chart")).order.join(","); }
      await p.setViewportSize(vp); await p.waitForTimeout(700);
      sameOrder = at[390] === m.order.join(",") && at[1920] === m.order.join(",");
      row.orderAcrossClasses = at;
    }
    // Collapse Active Flow: only its control row is drawn, its section is not mounted.
    await w2Click(p, "widget-collapse-chart-active-flow");
    const c = await w2State(p, "chart");
    const collapsedEmpty = await p.evaluate(() => { const el = document.querySelector('[data-widget="chart-active-flow"]'); return el ? { sections: el.querySelectorAll('[data-section="chart-active-flow"], [data-testid="active-flow"]').length, h: Math.round(el.getBoundingClientRect().height) } : null; });
    const collapsedOk = c.collapsed.includes("chart-active-flow") && !!collapsedEmpty && collapsedEmpty.sections === 0 && collapsedEmpty.h < 260;
    // Hide the last card: off the stack, offered in the add list.
    await w2Click(p, "widget-hide-contract-chart");
    const h = await w2State(p, "chart");
    await w2Click(p, "widgets-add-chart");
    const offered = await p.locator('[data-testid="widget-add-contract-chart"]').count();
    const c1 = await w2Controls(p, "chart");
    const hidOk = !h.order.includes("contract-chart") && h.order.length === W3_DEFAULTS.length - 1 && offered === 1;
    const saveText = h.save;
    const midOverflow = (await w2State(p, "chart")).overflowX;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/35-customize-chart-${width}-editing.png`, fullPage: true }).catch(() => {});
    // Done: the collapsed card is its header with an Expand button; the swipe is back; Copy for AI moved to the toolbar.
    await w2Click(p, "widgets-toggle-chart");
    const done = await w2State(p, "chart");
    const head = await p.evaluate(() => {
      const el = document.querySelector('[data-testid="widget-collapsed-chart-active-flow"]'), btn = document.querySelector('[data-testid="widget-expand-chart-active-flow"]');
      if (!el || !btn) return null;
      const r = btn.getBoundingClientRect();
      return { text: el.textContent.replace(/\s+/g, " ").trim(), btnW: Math.round(r.width), btnH: Math.round(r.height) };
    });
    const c2 = await w2Controls(p, "chart");
    const s1 = await p.evaluate(w3Shape);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/35-customize-chart-${width}-collapsed.png`, fullPage: false }).catch(() => {});
    const headOk = !!head && (width >= 1024 || (head.btnH >= 44 && head.btnW >= 44)) && !done.editing && !done.mainNoSwipe && !done.rootNoSwipe && s1.copyInLead && s1.copies === 1;
    // 3. Copy for AI now: the cards drawn, read live, and the collapsed and hidden cards named.
    const copied = await w3Copy(p);
    const notRead = (copied.split("## Not read on this screen")[1] || "");
    const aiBad = [];
    if (!/Active flow \(latest whale alerts, whales still open, spreads still open, top 3 dark pool levels\): collapsed to its header in Customize on this tab/.test(copied)) aiBad.push("the collapsed Active flow not named");
    if (!/Contract chart: hidden in Customize on this tab/.test(copied)) aiBad.push("the hidden Contract chart not named");
    if (/Active flow · latest whale alerts/.test(copied)) aiBad.push("a collapsed card's read was copied");
    if (!/Insider filings \(SEC Form 4\) · /.test(copied)) aiBad.push("the insider card's live read is missing");
    if (!/Chart overlays · /.test(copied)) aiBad.push("the chart's overlay read is missing");
    if (WS_BANNED.test(notRead)) aiBad.push(`banned word in the lines this part adds: ${notRead.match(WS_BANNED)[0]}`);
    const aiOk = aiBad.length === 0;
    row.copy = { words: wordCount(copied), notRead: notRead.trim().slice(0, 600), bad: aiBad };
    console.log(`${aiOk ? "PASS" : "FAIL"} customize chart copy for AI at ${width}px: ${wordCount(copied)} words copied from the cards drawn; button in the toolbar while Active Flow is collapsed ${s1.copyInLead}; ${aiBad.length ? `problems ${JSON.stringify(aiBad)}` : "the collapsed and the hidden card named, no read of either copied"}`);
    for (const l of notRead.trim().split("\n").filter(Boolean)) console.log(`  not read: ${l}`);
    if (!aiOk) failed = true;
    // 4. Reset: the defaults again (order, nothing collapsed or hidden), Copy for AI back above Active Flow.
    await w2Click(p, "widgets-toggle-chart");
    await w2Click(p, "widgets-reset-chart");
    await p.waitForTimeout(600);
    const r = await w2State(p, "chart");
    await w2Click(p, "widgets-toggle-chart");
    await p.locator('[data-testid="active-flow"]').first().waitFor({ timeout: 20000 }).catch(() => {});
    const after = await w2State(p, "chart");
    const s2 = await p.evaluate(w3Shape);
    const resetOk = r.order.join(",") === W3_DEFAULTS.join(",") && r.collapsed.length === 0 && after.order.join(",") === W3_DEFAULTS.join(",") && !after.mainNoSwipe && s2.copyInFlow && s2.copies === 1 && w3ShapeOk(s2, width);
    const small = width < 1024 ? [...new Set([...c0.small, ...c1.small, ...c2.small])] : [];
    const tiny = width >= 1024 ? [...new Set([...c0.tiny, ...c1.tiny, ...c2.tiny])] : [];
    const words = w2Words([...new Map([...c0.words, ...c1.words, ...c2.words].map((x) => [`${x.id}|${x.text}`, x])).values()]);
    const over = words.filter((x) => !x.id.startsWith("widgets-addbox-") && x.words > CARD_WORD_BUDGET);
    const banned = words.filter((x) => WS_BANNED.test(x.text)).map((x) => x.id);
    const maxWords = Math.max(0, ...words.filter((x) => !x.id.startsWith("widgets-addbox-")).map((x) => x.words));
    const demoOk = saveText === "demo: not saved";
    const ok = defOk && swipeOff && moved && (sameOrder ?? true) && collapsedOk && hidOk && headOk && resetOk && small.length === 0 && tiny.length === 0 && over.length === 0 && banned.length === 0 && demoOk && midOverflow <= 0 && e0.overflowX <= 0;
    Object.assign(row, { moved, sameOrder, collapsedEmpty, saveText, head, resetOrder: r.order, small, tiny, words, ok });
    w3Rows[`chart-${width}`] = row;
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: default ${defOk ? "as before" : "differs"} (order ${d.order.join(", ")}; ${before ? `${diffs.length} difference(s) from the base build` : `base build not served${process.env.CI ? " (required in CI)" : ""}: shape checked alone`}; rail ${width >= 1024 ? "beside the column" : "above it"}, Net premium and the Contract chart ${width >= 1280 ? "side by side" : "stacked"} ${w3ShapeOk(s0, width)}; Copy for AI above Active Flow ${s0.copyInFlow}${missing.length ? `; missing ${missing.join(", ")}` : ""}); swipe off while customizing ${swipeOff}; moved ${moved}${sameOrder == null ? "" : `, same order at 390 and 1920 px ${sameOrder}`}; collapsed chart-active-flow ${collapsedOk} (${collapsedEmpty ? `${collapsedEmpty.h} px` : "missing"}), header with Expand ${headOk}${head ? ` (${head.btnW}x${head.btnH})` : ""}; hid contract-chart ${hidOk}; reset ${resetOk}; save "${saveText}"; controls under 44 px ${small.length}, text under 13 px ${tiny.length}, words at most ${maxWords} (budget ${CARD_WORD_BUDGET}), banned ${banned.length}; overflowX ${Math.max(now.overflowX, e0.overflowX, midOverflow)}`);
    for (const x of diffs) console.log(`  differs: ${x}`);
    if (before) for (const [k] of W3_ANCHORS) { const x = now.boxes[k], y = before.boxes[k]; console.log(`  ${k.padEnd(8)} before ${y ? `${y.left}+${y.width} x ${y.height}` : "missing"}, now ${x ? `${x.left}+${x.width} x ${x.height}` : "missing"}`); }
    for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
    for (const x of tiny.slice(0, 8)) console.log(`  under 13 px: ${x}`);
    for (const x of words) console.log(`  ${x.id.startsWith("widgets-addbox-") ? "list" : x.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(x.words).padStart(3)} words [${x.id}] ${x.text}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// The views behind a switch on the Chart tab, opened and drawn (review of PR #389: they had only ever been tested as
// words): net premium 1M, 3M and 1Y, every level horizon, the one-year volume levels, the off-exchange year and the
// contract's details pane, at 390 and 1440 px. Each view must be drawn (or say why it is not read), fit its card, stay
// inside the word budget where it is a card, hold no banned word, and keep its switch at 44 px under 1024 px. Pictures 35-chart-views-*.
if (PARTS.has("W3")) for (const width of [390, 1440]) {
  const label = `chart longer views at ${width}px`;
  let ctx;
  try {
    const o = await w3Open({ width, height: width < 1024 ? 844 : 900 }, base, (c) => c.addInitScript(() => { try { for (const id of ["chart-older-outlook", "ticker-map"]) localStorage.setItem(`batcave:quick:${id}`, "1"); } catch { /* storage blocked */ } }));
    ctx = o.ctx;
    const p = o.p;
    const PREM = '[data-testid="panel-desk-premium-net-premium"]', HOR = '[data-testid="level-horizons"]', AREAS = '[data-testid="volume-areas-card"]', DARK = '[data-testid="flow-dark-card"]', CON = '[data-testid="panel-desk-contract-contract-chart"]';
    // [name, card, the switch, what says it is on, what must be drawn or said, word budget applies]
    const views = [
      ...["1M", "3M", "1Y"].map((r) => [`premium-${r}`, PREM, `[data-testid="desk-premium-net-premium-range-${r}"]`, '[data-testid="desk-premium-net-premium-history-chart"] svg path, [data-testid="desk-premium-net-premium-history-not-read"]', true]),
      ...["day", "week", "month", "year"].map((k) => [`horizon-${k}`, HOR, `[data-testid="level-horizons-${k}"]`, `[data-testid="level-horizons"][data-horizon="${k}"][data-state="ok"] [data-testid="level-horizons-tiles"], [data-testid="level-horizons"][data-horizon="${k}"] [data-testid="level-horizons-not-read"]`, false]),
      ["volume-year", AREAS, '[data-testid="volume-areas-view-year"]', '[data-testid="volume-areas-long-line"]', false],
      ["offexchange-year", DARK, '[data-testid="flow-dark-view-year"]', '[data-testid="flow-dark-year"]', true],
      ["contract-details", CON, '[data-testid="desk-contract-button-pane-details"]', '[data-testid="desk-contract-button-swipe-to-chart"]', false],
    ];
    const bad = [], said = [];
    for (const [name, card, sw, drawn, budget] of views) {
      const btn = p.locator(sw).first();
      await btn.scrollIntoViewIfNeeded({ timeout: 15000 }).catch(() => {});
      const clicked = await btn.click({ timeout: 15000 }).then(() => true, () => false);
      const up = clicked && await p.locator(drawn).first().waitFor({ state: "visible", timeout: 30000 }).then(() => true, () => false);
      await p.waitForTimeout(400);
      const m = await p.evaluate(([c, x]) => {
        const el = document.querySelector(c), b2 = document.querySelector(x);
        if (!el) return null;
        const r = el.getBoundingClientRect(), out = [], words = [];
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          const n = w.currentNode, e = n.parentElement;
          if (!n.textContent.trim() || e.closest('[aria-hidden="true"], script, style, svg, .sr-only') || (e.closest("details:not([open])") && !e.closest("summary"))) continue;
          if (getComputedStyle(e).visibility === "hidden") continue;
          const g = document.createRange(); g.selectNodeContents(n);
          const q = g.getBoundingClientRect();
          if (q.width && !e.closest(".hscroll-contain, [role=\"listbox\"]") && (q.right > r.right + 1 || q.left < r.left - 1)) out.push(n.textContent.trim().slice(0, 40));
          if (!e.closest('[data-word-budget="data"]')) words.push(n.textContent.trim());
        }
        const t = b2 ? b2.getBoundingClientRect() : { height: 0, width: 0 };
        return { text: el.innerText, faceText: words.join(" "), out, tapH: Math.round(t.height), tapW: Math.round(t.width), overflowX: document.documentElement.scrollWidth - innerWidth };
      }, [card, sw]).catch(() => null);
      if (!up || !m) { bad.push(`${name}: ${clicked ? "not drawn" : "its switch could not be pressed"}`); continue; }
      const n = wordCount(m.faceText);
      if (budget && n > CARD_WORD_BUDGET) bad.push(`${name}: ${n} words over ${CARD_WORD_BUDGET}: ${m.faceText.slice(0, 260)}`);
      if (m.out.length) bad.push(`${name}: text outside its card: ${m.out.slice(0, 3).join(" | ")}`);
      if (m.overflowX > 0) bad.push(`${name}: the page scrolls sideways ${m.overflowX} px`);
      if (width < 1024 && (m.tapH < 44 || m.tapW < 44)) bad.push(`${name}: switch ${m.tapW}x${m.tapH}`);
      if (/\b(buy|sell|take|will|target|bias)(s|ing|ed)?\b/i.test(m.text)) bad.push(`${name}: a banned word`);
      said.push(`${name} ${n} words`);
      await p.locator(card).first().screenshot({ path: `${OUT}/35-chart-views-${width}-${name}.png` }).catch(() => {});
    }
    // One expiry the reader picks (R-C23): the second date listed, its levels drawn under its own chip or said not read;
    // and the outlook card around it: the face inside the word budget with Details closed, nothing past its edge.
    {
      const sel = p.locator('[data-testid="level-horizons-expiry"]').first();
      const dates = await sel.locator("option").evaluateAll((os) => os.map((x) => x.value).filter((v) => /^\d{4}-\d{2}-\d{2}$/.test(v))).catch(() => []);
      if (!dates.length) bad.push("expiry picker: no date listed");
      else {
        const day = dates[Math.min(1, dates.length - 1)];
        await sel.selectOption(day);
        const up = await p.locator(`[data-testid="level-horizons"][data-expiry="${day}"][data-state="ok"] [data-testid="level-horizons-tiles"], [data-testid="level-horizons"][data-expiry="${day}"] [data-testid="level-horizons-not-read"]`).first().waitFor({ state: "visible", timeout: 30000 }).then(() => true, () => false);
        const box = await sel.boundingBox();
        if (!up) bad.push(`expiry picker: ${day} not drawn`);
        if (width < 1024 && box && box.height < 44) bad.push(`expiry picker ${Math.round(box.height)} px tall`);
        const c = await p.evaluate(() => {
          const el = document.querySelector('[data-testid="card-ticker-outlook"]'); if (!el) return null;
          const lv = el.querySelector('[data-testid="level-horizons"]'), r = el.getBoundingClientRect(), words = [], out = [];
          const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          while (w.nextNode()) { const n = w.currentNode, e = n.parentElement; if (!n.textContent.trim() || e.closest("details:not([open]), [data-word-budget='data'], option")) continue; const g = document.createRange(); g.selectNodeContents(n); const q = g.getBoundingClientRect(); if (q.width && (q.right > r.right + 1 || q.left < r.left - 1)) out.push(n.textContent.trim().slice(0, 40)); words.push(n.textContent.trim()); }
          // The levels block counts too (its tiles, switches and chip), with the date the picker shows.
          const pick = lv?.querySelector("select"); if (pick) words.push(pick.selectedOptions[0]?.textContent.trim() || "");
          return { face: words.join(" "), out, call: el.getAttribute("data-call"), bar: !!el.querySelector('[data-testid="outlook-range-bar"]') };
        });
        if (!c) bad.push("outlook card: not drawn"); else {
          if (wordCount(c.face) > CARD_WORD_BUDGET) bad.push(`outlook card: ${wordCount(c.face)} words over ${CARD_WORD_BUDGET}: ${c.face.slice(0, 260)}`);
          if (c.out.length) bad.push(`outlook card: text outside it: ${c.out.slice(0, 3).join(" | ")}`);
          said.push(`outlook ${wordCount(c.face)} words, call ${c.call}, bar ${c.bar ? "drawn" : "not read"}`);
        }
        await p.locator('[data-testid="card-ticker-outlook"]').first().screenshot({ path: `${OUT}/35-chart-views-${width}-outlook-card.png` }).catch(() => {});
      }
    }
    const strip = await p.evaluate(() => { const t = [...document.querySelectorAll('[data-testid="chart-coverage"] button')].map((x) => Math.round(x.getBoundingClientRect().top)); return { chips: t.length, rows: new Set(t).size }; });
    if (strip.chips !== 6 || strip.rows > 2) bad.push(`coverage strip: ${strip.chips} chips in ${strip.rows} rows`);
    for (const [name, card] of [["steps", '[data-testid="ticker-read-card"]'], ["gamma-map", '[data-testid="ticker-heatmap-card"]'], ["coverage", '[data-testid="chart-coverage"]']]) await p.locator(card).first().screenshot({ path: `${OUT}/35-chart-views-${width}-${name}.png`, timeout: 15000 }).catch(() => {});
    if (bad.length) failed = true;
    console.log(`${bad.length ? "FAIL" : "PASS"} ${label}: ${said.length} of ${views.length} views drawn (${said.join(", ")}); coverage strip ${strip.chips} chips in ${strip.rows} row(s)`);
    for (const x of bad) console.log(`  ${x}`);
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// Add to a board: a Chart card onto a Workspace board, opened there and drawn (the demo keeps it for the visit).
const W3_DRAWN = { "chart-active-flow": '[data-testid="active-flow"]', "chart-price": '[data-chart-card="price"]', "chart-insiders": '[data-card="chart-insiders"]' };
for (const [width, key, pick, want] of [[390, "chart-active-flow", "widget-board-new", null], [1024, "chart-price", "widget-board-pick-preset-gex-sniper", "preset-gex-sniper"], [1920, "chart-insiders", "widget-board-pick-preset-flow", "preset-flow"]]) {
  if (!PARTS.has("W3")) break;
  const label = `customize chart add to a board at ${width}px`;
  let ctx;
  try {
    const o = await w3Open({ width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 }, base);
    ctx = o.ctx;
    const p = o.p;
    await w2Click(p, "widgets-toggle-chart");
    await p.locator(`[data-testid="widget-board-${key}"]`).scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, `widget-board-${key}`);
    await p.locator(`[data-testid="widget-board-menu-${key}"] [data-testid="widget-board-new"]`).waitFor({ timeout: 15000 });
    const menu = await w2Controls(p, "chart");
    const menuText = (await p.locator(`[data-testid="widget-board-menu-${key}"]`).textContent()) || "";
    await w2Click(p, pick);
    const res = p.locator(`[data-testid="widget-board-result-${key}"]`);
    await res.waitFor({ timeout: 10000 });
    const resText = ((await res.textContent()) || "").replace(/\s+/g, " ").trim();
    const resOk = (await res.getAttribute("data-ok")) === "1";
    await shoot(p, p.locator(`[data-testid="widget-controls-${key}"]`).first(), `${OUT}/35-customize-chart-board-${width}.png`).catch(() => {});
    await w2Click(p, "widget-board-open");
    await p.locator('[data-testid="ws-root"]').waitFor({ timeout: 30000 });
    await p.waitForTimeout(1500);
    const panel = p.locator(`[data-testid="ws-panel"][data-panel-key="${key}"]`).last();
    await panel.scrollIntoViewIfNeeded().catch(() => {});
    const drawn = await panel.locator(W3_DRAWN[key]).first().waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
    const ws = await p.evaluate((key) => {
      const root = document.querySelector('[data-testid="ws-root"]');
      const panels = document.querySelectorAll(`[data-testid="ws-panel"][data-panel-key="${key}"]`);
      return { board: root?.getAttribute("data-board-id") ?? null, has: panels.length, overflowX: document.documentElement.scrollWidth - innerWidth };
    }, key);
    await shoot(p, panel, `${OUT}/35-customize-chart-board-${width}-workspace.png`).catch(() => {});
    const boardOk = want ? ws.board === want : /^b[0-9a-z]+/.test(ws.board || "") && !/^preset-/.test(ws.board || "");
    const small = width < 1024 ? menu.small : [];
    const bannedM = WS_BANNED.test(`${menuText} ${resText}`);
    const ok = resOk && /demo: boards are not saved/i.test(resText) && boardOk && ws.has >= 1 && drawn && small.length === 0 && !bannedM && ws.overflowX <= 0;
    w3Rows[`board-${width}`] = { key, resText, ws, drawn, small, menuWords: wordCount(menuText), resultWords: wordCount(resText), ok };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${key}: "${resText}" (${wordCount(resText)} words; menu ${wordCount(menuText)} words), the Workspace opened on ${ws.board} with ${ws.has} ${key} panel(s), drawn there ${drawn}, controls under 44 px ${small.length}, banned ${bannedM}, overflowX ${ws.overflowX}`);
    for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// The overlays after a collapse and expand of the price chart card (Part I's fixtures): drawn, then the card collapsed (not
// mounted: no chart, and its candle read is not asked again on a window-focus refetch, which it is while drawn), then
// expanded: drawn again, inside the plot, with the same markers.
for (const width of [390, 1024, 1920]) {
  if (!PARTS.has("W3")) break;
  const label = `customize chart overlays after collapse at ${width}px`;
  let ctx;
  try {
    let st = null;
    const reqs = [];
    const o = await w3Open({ width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 }, base, async (c) => {
      await c.addInitScript(() => { try { if (!sessionStorage.getItem("ov-init")) { localStorage.removeItem("batcave:chart-overlays"); sessionStorage.setItem("ov-init", "1"); } } catch { /* storage blocked */ } });
      st = await ovRoutes(c);
      c.on("request", (q) => { try { const u = new URL(q.url()); if (u.pathname === "/api/ohlc" && u.searchParams.get("symbol") === "SPY" && u.searchParams.get("tf") === "1D" && u.searchParams.get("interval") === "5m") reqs.push(Date.now()); } catch { /* not a URL */ } });
    });
    ctx = o.ctx;
    const p = o.p;
    const W = '[data-testid="lightweight-SPY"]';
    const drawn1 = await ovWait(p, W, "drawn", 45000);
    await p.waitForTimeout(1200);
    await p.locator(W).scrollIntoViewIfNeeded().catch(() => {});
    await p.waitForTimeout(600);
    const m1 = await p.evaluate(ovMeasure, W);
    const bad1 = ovJudge(m1, { wantMarkers: 6 });
    if (!drawn1) bad1.push("overlays not drawn within 45 s");
    // The window-focus probe while drawn: the chart's candle read (stale after 8 s) is asked again.
    await p.evaluate(() => window.scrollTo(0, 0));
    // Waits until the last candle read is 9 s old (its stale time is 8 s; at most 30 s), then sends the focus event.
    const probe = async () => {
      const since = Date.now();
      while (Date.now() - since < 30000) {
        const wait = Math.max(since, reqs.length ? reqs[reqs.length - 1] : 0) + 9000 - Date.now();
        if (wait <= 0) break;
        await p.waitForTimeout(Math.min(wait, 9000));
      }
      const mark = Date.now();
      await p.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
      await p.waitForTimeout(2000);
      return { during: reqs.filter((t) => t >= since).length, afterFocus: reqs.filter((t) => t >= mark).length, ms: Date.now() - since };
    };
    const open1 = await probe();
    // Collapse the price chart card.
    await w2Click(p, "widgets-toggle-chart");
    await w2Click(p, "widget-collapse-chart-price");
    await w2Click(p, "widgets-toggle-chart");
    await p.evaluate(() => window.scrollTo(0, 0));
    const gone = await p.evaluate(() => ({ chart: document.querySelectorAll('[data-testid^="lightweight-"], [data-chart-card="price"]').length, header: !!document.querySelector('[data-testid="widget-collapsed-chart-price"]') }));
    const shut = await probe();
    await p.screenshot({ path: `${OUT}/35-customize-chart-overlays-${width}-collapsed.png`, fullPage: false }).catch(() => {});
    // Expand: drawn again.
    await w2Click(p, "widget-expand-chart-price");
    const drawn2 = await ovWait(p, W, "drawn", 45000);
    await p.waitForTimeout(1200);
    await p.locator(W).scrollIntoViewIfNeeded().catch(() => {});
    await p.waitForTimeout(600);
    const m2 = await p.evaluate(ovMeasure, W);
    const bad2 = ovJudge(m2, { wantMarkers: 6 });
    if (!drawn2) bad2.push("overlays not drawn again within 45 s");
    const tg = await ovToggles(p, '[data-testid="chart-overlay-toggles"]');
    const floor = width < 1024 ? 44 : 24;
    if (tg.length !== 3 || !tg.every((x) => x.pressed === "true" && x.h >= floor)) bad2.push(`switches ${JSON.stringify(tg)}`);
    await shoot(p, p.locator(W).first(), `${OUT}/35-customize-chart-overlays-${width}.png`).catch(() => {});
    const pollOk = open1.afterFocus >= 1 && shut.during === 0 && gone.chart === 0 && gone.header;
    const fixtureOk = !!st && st.flow > 0 && st.off > 0 && st.errors.length === 0;
    const ok = bad1.length === 0 && bad2.length === 0 && pollOk && fixtureOk && m1?.markersN === m2?.markersN;
    w3Rows[`overlays-${width}`] = { m1, m2, bad1, bad2, open1, shut, gone, ok };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: before ${m1?.markersN} markers and ${m1?.key.length} key rows${bad1.length ? ` (problems ${JSON.stringify(bad1.slice(0, 4))})` : ""}; collapsed: chart not mounted ${gone.chart === 0}, header ${gone.header}, candle reads while collapsed ${shut.during} over ${Math.round((shut.ms || 0) / 1000)} s with a focus event (drawn: ${open1.afterFocus} on the focus refetch); expanded: ${m2?.markersN} markers and ${m2?.key.length} key rows inside the plot${bad2.length ? ` (problems ${JSON.stringify(bad2.slice(0, 4))})` : ""}; fixtures ${fixtureOk ? "applied" : JSON.stringify(st)}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}
// Review of #373. 1. Customize on and Done keeps every card mounted: the chart's timeframe, granularity and view, the
// Contract chart's pick and the One ticker box's typed text survive, and the cards' elements are the same ones (a mark
// set on them before is still there). The same for Outlook's cards (a stack that is not bare), for parity.
if (PARTS.has("W3")) {
  const label = "customize chart keeps card state at 1024px";
  let ctx;
  try {
    const o = await w3Open({ width: 1024, height: 768 }, base);
    ctx = o.ctx;
    const p = o.p;
    await p.locator('[data-testid="tf-5D"]').click({ timeout: 10000 });
    await p.waitForTimeout(600);
    await p.locator('[data-testid="iv-15m"]').click({ timeout: 10000 });
    await p.waitForTimeout(600);
    const pickSel = '[data-testid="desk-contract-contract-chart-pick"]';
    await p.locator(pickSel).scrollIntoViewIfNeeded().catch(() => {});
    // The picker is a coloured list (flow you can read): its options carry data-value, the list the chosen one.
    await p.waitForFunction((s) => (document.querySelector(s)?.querySelectorAll('[role="option"]').length ?? 0) >= 3, pickSel, { timeout: 30000 }).catch(() => {});
    const want = await p.evaluate((s) => { const el = document.querySelector(s); const o = el ? el.querySelectorAll('[role="option"]') : []; return o.length >= 3 ? o[2].getAttribute("data-value") : null; }, pickSel);
    if (want) await p.locator(`${pickSel} [role="option"][data-value="${want}"]`).click().catch(() => {});
    await p.locator('[data-testid="ticker-desk-symbol"]').fill("QQQ").catch(() => {});
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.locator('[data-testid="engine-greeks"]').click({ timeout: 10000 });
    await p.waitForTimeout(1200);
    const MARKS = ['[data-testid="view-selector"]', '[data-testid="active-flow"]', '[data-card="chart-insiders"]', '[data-testid="panel-desk-contract-contract-chart"]', '[data-testid="panel-desk-premium-net-premium"]', '[data-testid="ticker-desk-symbol"]', '[data-testid="chart-watchlist-rail"] > :not([hidden])'];
    const marked = await p.evaluate((sels) => sels.map((s) => { const el = document.querySelector(s); if (el) el.__w3mark = 1; return !!el; }), MARKS);
    await w2Click(p, "widgets-toggle-chart");
    await p.waitForTimeout(800);
    const midEditing = (await w2State(p, "chart")).editing;
    await w2Click(p, "widgets-toggle-chart");
    await p.waitForTimeout(800);
    const st = await p.evaluate(([sels, pickSel]) => ({
      kept: sels.map((s) => { const el = document.querySelector(s); return !!el && el.__w3mark === 1; }),
      greeks: /bg-cyan-500\/20/.test(document.querySelector('[data-testid="engine-greeks"]')?.className || ""),
      pick: document.querySelector(pickSel)?.getAttribute("data-value") ?? null,
      typed: document.querySelector('[data-testid="ticker-desk-symbol"]')?.value ?? null,
    }), [MARKS, pickSel]);
    await p.locator('[data-testid="engine-price"]').click({ timeout: 10000 });
    await p.waitForTimeout(800);
    const tv = await p.evaluate(() => ({ tf: /bg-cyan-500\/20/.test(document.querySelector('[data-testid="tf-5D"]')?.className || ""), iv: /border-cyan-500\/50/.test(document.querySelector('[data-testid="iv-15m"]')?.className || "") }));
    const bad = [];
    MARKS.forEach((s, i) => { if (!marked[i]) bad.push(`not found before: ${s}`); else if (!st.kept[i]) bad.push(`drawn again: ${s}`); });
    if (!midEditing) bad.push("Customize did not open");
    if (!st.greeks) bad.push("the Greeks view was lost");
    if (!tv.tf || !tv.iv) bad.push(`timeframe 5D ${tv.tf}, granularity 15m ${tv.iv}`);
    if (!want) bad.push("no contract to pick"); else if (st.pick !== want) bad.push(`contract pick ${st.pick} (want ${want})`);
    if (st.typed !== "QQQ") bad.push(`typed ticker "${st.typed}"`);
    const ok = bad.length === 0;
    w3Rows.keepState = { marked, st, tv, want, bad, ok };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: after Customize on and Done, the same ${st.kept.filter(Boolean).length} of ${MARKS.length} card elements; Greeks view ${st.greeks}, 5D ${tv.tf}, 15m ${tv.iv}, contract ${st.pick === want ? "kept" : `changed to ${st.pick}`}, typed ticker "${st.typed}"${bad.length ? `; problems ${JSON.stringify(bad)}` : ""}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}
if (PARTS.has("W3")) {
  const label = "customize outlook keeps card state at 1024px";
  let ctx;
  try {
    const o = await w2Open({ width: 1024, height: 768 }, "outlook");
    ctx = o.ctx;
    const p = o.p;
    const n = await p.evaluate(() => { const els = Array.from(document.querySelectorAll('[data-testid="outlook"] [data-card]')); els.forEach((el) => { el.__w3mark = 1; }); return els.length; });
    await w2Click(p, "widgets-toggle-outlook");
    await p.waitForTimeout(800);
    await w2Click(p, "widgets-toggle-outlook");
    await p.waitForTimeout(800);
    const kept = await p.evaluate(() => Array.from(document.querySelectorAll('[data-testid="outlook"] [data-card]')).filter((el) => el.__w3mark === 1).length);
    const ok = n > 0 && kept === n;
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${kept} of ${n} Outlook card elements the same after Customize on and Done`);
    if (!ok) failed = true;
    // 3. An HMDI-2 panel the Chart tab draws, added to another tab's stack, is the plain panel with its own id and that
    // tab's Copy for AI name (not the Chart tab's desk-premium card).
    const label3 = "customize chart panels off the tab at 1024px";
    await w2Click(p, "widgets-toggle-outlook");
    await w2Click(p, "widgets-add-outlook");
    await w2Click(p, "widget-add-net-premium");
    await w2Click(p, "widgets-toggle-outlook");
    const own = p.locator('[data-testid="widgets-outlook"] [data-testid="panel-net-premium-net-premium"]');
    await own.waitFor({ timeout: 30000 }).catch(() => {});
    await own.scrollIntoViewIfNeeded().catch(() => {});
    const copyBtn = p.locator('[data-testid="ai-context-copy-net-premium"]').first();
    await copyBtn.click({ timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(800);
    const off = await p.evaluate(() => ({
      own: !!document.querySelector('[data-testid="widgets-outlook"] [data-testid="panel-net-premium-net-premium"]'),
      desk: document.querySelectorAll('[data-testid="panel-desk-premium-net-premium"]').length,
      copied: document.querySelector('[data-testid="ai-context-copy-net-premium"]')?.getAttribute("data-ai-copied") || "",
    }));
    const tabLine = (off.copied.match(/Tab: [^.]*\./) || [""])[0];
    // The panel names the tab it sits on, then itself (panels/PremiumCard.tsx: "<tab> · Net premium <ticker>").
    const ok3 = off.own && off.desk === 0 && /^Tab: Outlook · Net premium [A-Z$]+\.$/.test(tabLine);
    console.log(`${ok3 ? "PASS" : "FAIL"} ${label3}: Net premium on Outlook's stack drawn as its own panel ${off.own} (the Chart tab's desk-premium card ${off.desk}), its Copy for AI says "${tabLine || `none in ${off.copied.length} characters`}"`);
    if (!ok3) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// 2. A flow row's action on a card that is collapsed or hidden on the Chart tab (Part I's fixtures for the alert rows):
// "Contract chart" with the Contract chart collapsed expands it and shows the row's contract; "Net premium" with Net
// premium hidden leaves it hidden and says so in a line.
if (PARTS.has("W3")) {
  const label = "customize chart flow row on a collapsed card at 1024px";
  const label2 = "customize chart flow row on a hidden card at 1024px";
  let ctx;
  try {
    const o = await w3Open({ width: 1024, height: 768 }, base, async (c) => { await ovRoutes(c); });
    ctx = o.ctx;
    const p = o.p;
    await w2Click(p, "widgets-toggle-chart");
    await p.locator('[data-testid="widget-collapse-contract-chart"]').scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, "widget-collapse-contract-chart");
    await w2Click(p, "widgets-toggle-chart");
    const before = await w2State(p, "chart");
    const rowSel = '[data-testid="flow-alerts-table"] [data-testid="flow-alert-row"]';
    const btn = () => p.locator(`${rowSel} [data-testid="flow-row-menu-button"]`).first();
    await p.locator(rowSel).first().waitFor({ timeout: 45000 });
    const occ = await btn().getAttribute("data-occ");
    await ovAction(p, btn(), "contract-chart");
    const pick = await p.waitForFunction((o) => { const s = document.querySelector('[data-testid="desk-contract-contract-chart-pick"]'); const v = s?.getAttribute("data-value") || ""; return s && v.replace(/\s+/g, "").toUpperCase() === o ? v : false; }, ovNorm(occ), { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
    await p.waitForTimeout(1500);
    const after = await w2State(p, "chart");
    const view = await inView(p, '[data-testid="panel-desk-contract-contract-chart"]');
    const ok = before.collapsed.includes("contract-chart") && !after.collapsed.includes("contract-chart") && !!pick && !!view && after.save === "demo: not saved";
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: collapsed before ${before.collapsed.includes("contract-chart")}, expanded by the row's action ${!after.collapsed.includes("contract-chart")}, the row's contract shown ${!!pick}${pick ? ` (${pick})` : ""}, on screen ${view}, save "${after.save}"`);
    if (!ok) failed = true;
    // Hidden: the card stays hidden and the tab says so.
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "widgets-toggle-chart");
    await p.locator('[data-testid="widget-hide-net-premium"]').scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, "widget-hide-net-premium");
    await w2Click(p, "widgets-toggle-chart");
    await ovAction(p, btn(), "net-premium");
    const notice = p.locator('[data-testid="chart-stack-notice"]');
    await notice.waitFor({ timeout: 10000 }).catch(() => {});
    const text = ((await notice.textContent().catch(() => "")) || "").replace(/\s+/g, " ").trim();
    const h = await w2State(p, "chart");
    const ok2 = text === "Net premium is hidden on the Chart tab. Turn it on in Customize." && !h.order.includes("net-premium") && !WS_BANNED.test(text) && h.overflowX <= 0;
    await shoot(p, notice.first(), `${OUT}/35-customize-chart-hidden-notice.png`).catch(() => {});
    console.log(`${ok2 ? "PASS" : "FAIL"} ${label2}: "${text}" (${wordCount(text)} words), Net premium still hidden ${!h.order.includes("net-premium")}, overflowX ${h.overflowX}`);
    if (!ok2) failed = true;
    w3Rows.flowRow = { occ, pick, before: before.collapsed, after: after.collapsed, view, notice: text, ok, ok2 };
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}
if (PARTS.has("W3")) writeFileSync(`${OUT}/35-customize-chart.json`, JSON.stringify(w3Rows, null, 1));

// ── Part W5: Customize on the Models tab (HMDI-3 part 3, docs/HMDI_FRAMEWORK.md section 4) ───────────────────────
// The Models tab split into registered cards in its WidgetStack, at 390, 1024 and 1920 px on the sample edition:
//   1. the default as before: the card order; the tab's sections measured against the base build (BASE_DEMO, origin/main)
//      at the same width once every card has loaded and the sizes hold still, as Part W3 does: each section's left and
//      width, its gap to the section before and the structural sections' heights, and the whole span from the first
//      section's top to the last one's, each with under 0.5 px of difference allowed; no sideways scroll;
//   2. state kept over a Customize round trip: the Week view, the record section opened, the chain audit's tables opened,
//      and the same card elements after Customize on and Done;
//   3. Customize: the tab swipe off; move, collapse (the Game plan not mounted anywhere, and its read not asked when the
//      view changes while the scorecard's is), hide (offered again in the add list) and reset, each seen; "demo: not saved";
//      the stack's own controls 44 px under 1024 px and their text 13 px from 1024 px, words within CARD_WORD_BUDGET and
//      no banned word; one order at every width; no sideways scroll;
//   4. Copy for AI after Done: the cards drawn read live, the collapsed Game plan and the hidden chain audit named under
//      "Not read on this screen", no read of the collapsed card copied;
//   5. Add to a board: a Models card onto a Workspace board (a new one, Confluence, Flow), opened there, drawn, and saying
//      it covers the S&P 500 only and does not follow the board ticker; and the Model record, a card with a cover of its
//      own, saying its own (SPX) there.
// SCAN_OUT/36-customize-models-*.
// The week board's cards (shared/weekBoard.ts WEEK_CARDS) sit after the model view; on the Today view they draw nothing.
const W6_CARDS = ["models-week-trend", "models-week-levels", "models-week-range", "models-week-expiries", "models-week-dayodds", "models-week-vix", "models-week-days"];
// The horizon boards (shared/horizonBoard.ts, Part W10): the framed cards straight after the model view, then the week's
// day cards and each view's periods card (the frame takes the run of its cards that sit together in the order).
const W10_KINDS = ["trend", "levels", "range", "expiries", "events", "strip", "periods"];
const W10_VIEWS = { daily: "today", monthly: "month", quarterly: "quarter" };
const W10_FRAMED = Object.values(W10_VIEWS).flatMap((k) => W10_KINDS.filter((x) => x !== "periods").map((x) => `models-${k}-${x}`));
const W10_BENEATH = Object.values(W10_VIEWS).map((k) => `models-${k}-periods`);
const W5_DEFAULTS = ["models-lead", "models-opening", "models-game-plan", "models-view", ...W6_CARDS.filter((x) => x !== "models-week-days"), ...W10_FRAMED, "models-week-days", ...W10_BENEATH, "models-scorecard", "models-weekly-record", "models-engine", "models-record", "models-longer", "models-chain-audit"];
// The order the page shows the cards in for a view: that view's framed cards are drawn inside the model view (its side
// column and the strip under the chart), so they come straight after it; the rest follow in the defaults' order.
function w5Order(view) {
  const key = { daily: "today", weekly: "week", monthly: "month", quarterly: "quarter" }[view];
  const inside = view === "weekly" ? W6_CARDS.filter((x) => x !== "models-week-days") : W10_FRAMED.filter((x) => x.startsWith(`models-${key}-`));
  const rest = W5_DEFAULTS.filter((id) => !inside.includes(id));
  const at = rest.indexOf("models-view") + 1;
  return [...rest.slice(0, at), ...inside, ...rest.slice(at)];
}
// A phone draws the chart straight after the nearest level (shared/modelsPhone.ts); while customizing, the saved order.
function w5Drawn(view, width) {
  const order = w5Order(view), after = ["models-opening", "models-game-plan"];
  if (width >= 640) return order;
  const rest = order.filter((id) => !after.includes(id)), framed = [...W6_CARDS.filter((x) => x !== "models-week-days"), ...W10_FRAMED];
  let at = rest.indexOf("models-view") + 1;
  while (framed.includes(rest[at])) at++;
  return [...rest.slice(0, at), ...after, ...rest.slice(at)];
}
// The tab's sections in reading order (the base build has no stack). "^" measures the element's parent (the control bar
// holds the Refresh button and has no id of its own). Structural: its height is compared too (the others hold live words).
const W5_ANCHORS = [
  ["copy", '[data-testid="ai-context-copy-models"]', true],
  ["bar", '^[data-testid="btn-models-refresh"]', false],
  ["lead", '[data-testid="models-lead"]', false],
  ["opening", '[data-testid="models-opening-read"]', false],
  ["plan", '[data-testid="models-game-plan"]', false],
  ["view", '[data-testid="batcave-model-view"]', false],
  // New with the horizon boards (Part W10): the 0DTE path card under the model on the Today view. Drawn on head only.
  ["periods", '[data-testid="models-today-periods"]', false, "head-only"],
  ["score", '[data-testid="models-plan-scorecard"]', false],
  // New with the weekly record (R-X4): drawn on head only.
  ["weekly", '[data-testid="models-weekly-record"]', false, "head-only"],
  ["engine", '[data-testid="models-engine"]', false],
  ["record", '[data-testid="quick-details-models-record"]', true],
  ["longer", '[data-testid="quick-details-models-longer"]', true],
  ["audit", '[data-testid="chain-audit-section"]', true],
  ["after", '[data-testid="stock-projection"]', false],
];
const w5Rows = {};
// Runs in the page: each section's box in page coordinates, to the hundredth of a px (the whole tab sits a fraction of a
// px lower under the Customize row, so coordinates rounded one by one would differ by 1 px where nothing moved).
function w5Measure(anchors) {
  const boxes = {};
  for (const [k, sel] of anchors) {
    const el = sel.startsWith("^") ? document.querySelector(sel.slice(1))?.parentElement : document.querySelector(sel);
    if (!el) { boxes[k] = null; continue; }
    const r = el.getBoundingClientRect();
    const c = (v) => Math.round(v * 100) / 100;
    boxes[k] = { top: c(r.top + scrollY), left: c(r.left), width: c(r.width), height: c(r.height) };
    // The set chips the card holds (R-X1, #391), each with the row it can take: the pill as drawn and the gap of the line it
    // wraps on. Used only against a base build whose card holds none (chipRoom).
    boxes[k].chips = Array.from(el.querySelectorAll("button[data-level-set][data-taken-at]")).filter((x) => x.getClientRects().length).map((x) => { let q = x.parentElement; while (q && q !== el && getComputedStyle(q).flexWrap !== "wrap") q = q.parentElement; return c((x.firstElementChild ?? x).getBoundingClientRect().height + (q && q !== el ? parseFloat(getComputedStyle(q).rowGap) || 0 : 0)); });
    // The Game plan's Hold tile names a hold line outside the ceiling or floor (review of #382): one more note line.
    if (k === "plan") boxes[k].holdPlace = /\b(below floor|above ceiling)\b/.test(el.textContent || "");
    // Owner review R-S2: the Game plan's read line names the level set ("live map 4:00 PM ET"), and the opening card
    // names its levels' read under its tiles; each can take one more line on a narrow screen.
    if (k === "plan") boxes[k].setWord = /(live map|re-read) (\w{3} \d{1,2}, )?\d{1,2}:\d{2} (AM|PM) ET/.test(el.querySelector('[data-testid="game-plan-sub"]')?.textContent || "");
    // The model view's top (its chart block, side cards and strip) and whether its repeats are folded (R-M2, R-M7): what a
    // fold may take off the view is what the base build drew under that top, measured on the base build itself.
    // The model's header strip by itself, and whether it still holds the method stamp and the source line that R-M7 took off it.
    if (k === "view") { const s = el.querySelector('[data-testid="text-model-label"]')?.closest(".border-b"); boxes[k].strip = s ? { height: c(s.getBoundingClientRect().height), method: /DATA: PULSE/.test(s.textContent), price: /(SPOT|Price)\s*[\d,]+/.test(s.textContent) } : null; }
    if (k === "view") { const hs = ["models-week-top", "models-board-top", "models-week-below", "models-board-below"].map((t) => { const x = el.querySelector(`[data-testid="${t}"]`); return x && !x.parentElement.closest('[data-testid="models-board-top"]') ? x.getBoundingClientRect().height : 0; }); boxes[k].topPart = c(hs.reduce((a, v) => a + v, 0)); boxes[k].folded = !!el.querySelector('[data-testid="models-working"]:not([open])');
      // The chart's notes, folded under "How to read this chart" in that top: the legend's height, its path lines, and the
      // notes it holds (in the page whether or not the fold is open).
      const lg = el.querySelector('[data-testid="batcave-chart-legend"]');
      boxes[k].legend = c(lg?.getBoundingClientRect().height ?? 0);
      // The parts of that top, each by itself: the chart, what the side column holds, and the strip.
      // The cards sit in wrappers with no box of their own (display: contents), so a wrapper is looked through to what it holds.
      const drawn = (x) => (x ? Array.from(x.children).flatMap((k) => (getComputedStyle(k).display === "contents" ? drawn(k) : [k.getBoundingClientRect()])).filter((q) => q.height > 0) : []);
      const span = (x) => { const q = drawn(x); return q.length ? c(Math.max(...q.map((v) => v.bottom)) - Math.min(...q.map((v) => v.top))) : 0; };
      boxes[k].chartH = c(el.querySelector('[data-testid="batcave-chart"]')?.getBoundingClientRect().height ?? 0);
      boxes[k].sideH = span(el.querySelector('[data-week-col="side"], [data-board-col="side"]'));
      boxes[k].stripH = span(el.querySelector('[data-testid="models-week-below"], [data-testid="models-board-below"]'));
      boxes[k].legendPaths = lg ? Array.from(lg.children).filter((x) => x.matches("div.flex")).length : 0;
      boxes[k].notesFolded = !!lg?.querySelector('[data-testid="batcave-chart-how"]:not([open])');
      boxes[k].notes = Array.from(lg?.querySelectorAll('p[data-testid$="-note"]:not([data-testid="batcave-chart-price-note"])') ?? []).map((x) => x.getAttribute("data-testid")).sort(); }
    // The button to the random-walk map (R-M12) under the control bar: the room it takes, from the bar's bottom to its own.
    if (k === "bar") { const wl = document.querySelector('[data-testid="models-open-walk-map"]')?.getBoundingClientRect(); boxes[k].walk = wl ? c(wl.bottom - r.bottom) : null; }
    if (k === "opening") boxes[k].levelsRead = !!el.querySelector('[data-testid="opening-read-levels-read"]');
  }
  return { boxes, phoneBar: !!document.querySelector('[data-testid="models-phone-bar"]'), overflowX: document.documentElement.scrollWidth - innerWidth };
}
async function w5Open(vp, url, setup = null) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: url }).catch(() => {});
  if (setup) await setup(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(45000);
  await p.goto(`${url}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "models");
  await p.locator('[data-testid="models-panel"]').first().waitFor({ timeout: 45000 });
  // Settled: the model view drawn, the re-read, the Game plan and the scorecard past "loading", the engine and the banner drawn.
  await p.waitForFunction(() => {
    const past = (s) => { const el = document.querySelector(s); return !!el && el.getAttribute("data-state") !== "loading"; };
    return !!document.querySelector('[data-testid="batcave-model-view"]') && !!document.querySelector('[data-testid="models-lead"]') && !!document.querySelector('[data-testid="models-engine"]')
      && past('[data-testid="models-opening-read"]') && past('[data-testid="models-game-plan"]') && past('[data-testid="models-plan-scorecard"]') && !!document.querySelector('[data-testid="stock-projection"]');
  }, null, { timeout: 60000 }).catch(() => {});
  await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(2500);
  // The sections' sizes still for two reads in a row.
  // Web fonts loaded before anything is measured, on the base build and on head alike (a fallback font wraps differently).
  await p.evaluate(() => document.fonts.ready.then(() => document.fonts.status)).catch(() => {});
  let prev = "";
  for (let k = 0; k < 15; k++) {
    const cur = JSON.stringify((await p.evaluate(w5Measure, W5_ANCHORS).catch(() => ({ boxes: {} }))).boxes);
    if (cur === prev) break;
    prev = cur;
    await p.waitForTimeout(1000);
  }
  return { ctx, p };
}
// The head's sections against the base build's (W3's measure, w3Compare), with under 0.5 px of difference allowed for
// each: every difference is taken on the unrounded boxes. The whole span (the last section's top less the first one's)
// is held to the same 0.5 px, so small differences cannot add up down the tab.
// Per-width bounds of the two parts the horizon boards change on purpose (review of #382: tight and one-directional,
// about 10% over the largest measured: the model view 1,508 / 505 / 996 px in run 50730996445 and 1,269 / 410 / 976 px
// in run 50758243767; the 0DTE path card 1,231 / 435 / 381 and 1,231 / 473 / 400 px).
// The room a card's new set chips can take against a base build without them: their own rows as measured on the page, and no
// more. It is nothing once both builds hold the chips, so it leaves no allowance behind on main.
const chipRoom = (x, y) => (x?.chips?.length && !y?.chips?.length ? x.chips.reduce((n, v) => n + v, 0) + 0.5 : 0);
const W5_VIEW_MAX = { 390: 1660, 1024: 560, 1920: 1100 };
const W5_PATH_MAX = { 390: 1360, 1024: 525, 1920: 440 };
// The weekly record card (R-X4), new on this branch: its height with the gap above it, as CI measured it (run job
// 161604786184), half a pixel either way. A base that has the card too takes nothing out.
const W5_WEEKLY = { 390: 221.5, 1024: 183.85, 1920: 207.85 };
// The Models words and the map button (R-M7, R-M12), against a base build without the button: the button's room as CI
// measured it (run 52312997055, job 161790633088: 83.63 / 48.54 / 60.55 px), half a line either way. What the shorter
// header strip took off the model view has no number of its own: the base strip's method stamp is one to two lines longer
// until the day's open interest is posted ("today's posting may not be in yet": -156 / -83 / -85.75 px at 9:21 AM, -140.87
// and -56 px at noon), so the view may shrink by exactly what the strip did, measured on both pages, and by nothing else.
// A base that has the button allows neither.
const W5_WALK = { 390: [82, 85.5], 1024: [47, 50], 1920: [59, 62] };
function w5Compare(h, bs, width = 1024) {
  const diffs = [];
  let max = 0;
  let ph = null, pb = null;
  const walkNew = h.bar?.walk != null && bs.bar?.walk == null, walk = walkNew ? h.bar.walk : 0;
  const px = (v) => Math.round(Math.abs(v));
  const f = (v) => Math.round(v * 100) / 100;
  for (const [k, , structural, headOnly] of W5_ANCHORS) {
    const x = h[k], y = bs[k];
    // A section new on head (the 0DTE path card): allowed there; the next section's gap is taken from it on head.
    if (headOnly && x && !y) { ph = x; continue; }
    if (!x || !y) { if (!!x !== !!y) diffs.push(`${k}: ${x ? "drawn only on head" : "missing on head"}`); continue; }
    const dl = px(x.left - y.left), dw = px(x.width - y.width);
    max = Math.max(max, dl, dw);
    if (dl > 0 || dw > 0) diffs.push(`${k}: left+width ${y.left}+${y.width} before, ${x.left}+${x.width} now`);
    if (structural) { const dh = px(x.height - y.height); max = Math.max(max, dh); if (dh > 0) diffs.push(`${k}: height ${y.height} before, ${x.height} now`); }
    if (ph && pb) {
      // The button stands between the control bar and the next section, and is named by itself under `parts`.
      const gh = x.top - (ph.top + ph.height) - (ph === h.bar ? walk : 0), gb = y.top - (pb.top + pb.height);
      const dg = px(gh - gb);
      max = Math.max(max, dg);
      if (dg > 0) diffs.push(`${k}: gap to the section before ${f(gb)} before, ${f(gh)} now`);
    }
    ph = x; pb = y;
  }
  // The whole span, first section drawn on both to the last one drawn on both.
  const both = W5_ANCHORS.filter(([, , , headOnly]) => !headOnly).map(([k]) => k).filter((k) => h[k] && bs[k]);
  let span = null;
  // What the horizon boards change on purpose on the Today view, taken out of the span, each measured on its own and
  // bounded (review of #382): the control bar's height (the view buttons read "0DTE", "Week", "Month", "3 Months",
  // "Years"; at most 60 px), the model view's height (the taller chart, its title and the 0DTE board inside it, the tape
  // and a method note behind a tap; it only grows, at most W5_VIEW_MAX for the width), the 0DTE path card after the model
  // view (its height and gap; head only; at most W5_PATH_MAX), and the Game plan's height only
  // when its Hold tile names a hold line below the floor or above the ceiling (one note line, at most 24 px). Anything
  // past a bound stays in the span and fails it.
  const parts = [];
  const dBar = h.bar && bs.bar ? h.bar.height - bs.bar.height : 0;
  if (dBar !== 0) parts.push(["control bar", dBar, dBar >= 0 && dBar <= 60]);
  const dView = h.view && bs.view ? h.view.height - bs.view.height : 0;
  // The model view grew (the taller chart, its title, the board) and lost the tape and a method note behind a tap.
  // Two folds new on head, each measured by itself: the repeats outside the view's top (it only shrinks, and the fold's own
  // row is still drawn), and the chart's notes inside the top. The strip also moved up into the
  // room the notes left under the chart, so the top may shrink by at most what its legend lost and the strip's own room; and
  // only with every path line still on the face, every note the base drew still in the fold, the chart as tall as before and
  // the side cards and the strip each holding what they held (one line of live words allowed); anything else lost fails.
  const foldNew = !!h.view?.folded && !bs.view?.folded;
  if (walkNew) parts.push(["button to the random-walk map", walk, walk >= (W5_WALK[width] ?? [0, 0])[0] && walk <= (W5_WALK[width] ?? [0, 0])[1]]);
  const sh = h.view?.strip, sb = bs.view?.strip;
  const stripShorter = !!sh && !!sb && sb.method && !sh.method && sh.price && sb.price && sh.height >= 20 && dView < 0 && Math.abs(dView - (sh.height - sb.height)) < 0.5;
  if (dView !== 0 && walkNew && !foldNew) parts.push(["model view, its header strip in fewer words", dView, stripShorter]);
  else if (dView !== 0 && foldNew) {
    const dTop = h.view.topPart - bs.view.topPart, dRest = dView - dTop, dLegend = h.view.legend - bs.view.legend;
    const notesKept = h.view.notesFolded && !bs.view.notesFolded && h.view.legendPaths > 0 && h.view.legendPaths === bs.view.legendPaths && bs.view.notes.every((n) => h.view.notes.includes(n));
    const partsKept = bs.view.chartH > 0 && Math.abs(h.view.chartH - bs.view.chartH) < 0.5 && bs.view.sideH > 0 && h.view.sideH >= bs.view.sideH - 24 && bs.view.stripH > 0 && h.view.stripH >= bs.view.stripH - 24;
    if (dRest !== 0) parts.push([`model view, its repeats folded (the base drew ${f(bs.view.height - bs.view.topPart)} px of them)`, dRest, dRest < 0 && h.view.height - h.view.topPart >= 40]);
    if (dTop !== 0) parts.push([`model view's chart notes folded and its strip moved up beside the side cards (legend ${f(dLegend)} px; chart ${bs.view.chartH} to ${h.view.chartH}, side cards ${bs.view.sideH} to ${h.view.sideH}, strip ${bs.view.stripH} to ${h.view.stripH})`, dTop, notesKept && partsKept && dTop < 0 && dTop >= dLegend - (h.view.stripH + 40)]);
  }
  else if (dView !== 0) parts.push(["model view", dView, dView >= 0 && dView <= (W5_VIEW_MAX[width] ?? 1600)]);
  const dPath = h.periods && h.view && !bs.periods ? h.periods.top + h.periods.height - (h.view.top + h.view.height) : 0;
  if (dPath !== 0) parts.push(["0DTE path card", dPath, dPath > 0 && dPath <= (W5_PATH_MAX[width] ?? 1300)]);
  const dWeekly = h.weekly && h.score && !bs.weekly ? h.weekly.top + h.weekly.height - (h.score.top + h.score.height) : 0;
  if (dWeekly !== 0) parts.push(["weekly record card", dWeekly, Math.abs(dWeekly - W5_WEEKLY[width]) <= 0.5]);
  const dPlan = h.plan && bs.plan ? h.plan.height - bs.plan.height : 0;
  const planLines = (h.plan?.holdPlace ? 1 : 0) + (h.plan?.setWord ? 1 : 0);
  const planRoom = chipRoom(h.plan, bs.plan), leadRoom = chipRoom(h.lead, bs.lead), openRoom = chipRoom(h.opening, bs.opening);
  const dLead = h.lead && bs.lead ? h.lead.height - bs.lead.height : 0;
  if (dLead !== 0 && leadRoom) parts.push(["nearest level card's set chip", dLead, dLead > 0 && dLead <= leadRoom]);
  if (dPlan !== 0 && (planLines || planRoom)) parts.push([`Game plan ${[planRoom ? "set chips" : "", h.plan.holdPlace ? "hold line note" : "", h.plan.setWord ? "level set on its read line" : ""].filter(Boolean).join(" and ")}`, dPlan, dPlan > 0 && dPlan <= 24 * planLines + planRoom]);
  // The engine's face shows this view's range alone (R-M7): it may only shrink, and keeps at least its heading row.
  const dEng = h.engine && bs.engine ? h.engine.height - bs.engine.height : 0;
  if (dEng !== 0 && foldNew) parts.push(["engine face", dEng, dEng < 0 && h.engine.height >= 40]);
  const dOpen = h.opening && bs.opening ? h.opening.height - bs.opening.height : 0;
  if (dOpen !== 0 && openRoom) parts.push(["opening card's set chip", dOpen, dOpen > 0 && dOpen <= openRoom]);
  else if (dOpen !== 0 && h.opening.levelsRead) parts.push(["opening card's levels read line", dOpen, dOpen > 0 && dOpen <= 36]);
  const allowed = parts.filter(([, , okd]) => okd).reduce((n, [, v]) => n + v, 0);
  for (const [name, v, okd] of parts) if (!okd) diffs.push(`${name} changed ${f(v)} px, past its bound`);
  if (both.length >= 2) {
    const a = both[0], z = both[both.length - 1];
    span = (h[z].top - h[a].top) - allowed - (bs[z].top - bs[a].top);
    if (!(Math.abs(span) < 0.5)) diffs.push(`span ${a} to ${z}: ${f(bs[z].top - bs[a].top)} before, ${f(h[z].top - h[a].top)} now`);
  }
  // Not compared (the Customize row sits above the tab, as on the Chart tab): how far the whole tab moved down.
  const shift = h.copy && bs.copy ? f(h.copy.top - bs.copy.top) : null;
  return { diffs, max, shift, span: span == null ? null : f(span), allowed: f(allowed), parts: parts.map(([n, v, okd]) => `${n} ${f(v)}${okd ? "" : " (past its bound)"}`) };
}
async function w5Copy(p) {
  const btn = p.locator('[data-testid="ai-context-copy-models"]').first();
  await btn.scrollIntoViewIfNeeded().catch(() => {});
  await btn.click({ timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(800);
  return p.evaluate(() => document.querySelector('[data-testid="ai-context-copy-models"]')?.getAttribute("data-ai-copied") || "").catch(() => "");
}
if (PARTS.has("W5")) for (const width of [390, 1024, 1920]) {
  const label = `customize models at ${width}px`;
  const vp = { width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 };
  let ctx;
  try {
    // 1. The default: the base build's Models tab at this width first (before), then the head's (now).
    let before = null, baseW = 0;
    if (process.env.BASE_DEMO) {
      const o = await w5Open(vp, process.env.BASE_DEMO);
      before = await evenDigits(o.p, () => o.p.evaluate(w5Measure, W5_ANCHORS)).catch(() => null);
      cmpDiagStore.set(`w5-${width}`, await evenDigits(o.p, () => o.p.evaluate(cmpDiag, W5_ANCHORS)).catch(cmpDiagFailed));
      baseW = await pageWidth(o.p);
      await o.p.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
      await o.p.screenshot({ path: `${OUT}/36-customize-models-${width}-before.png`, fullPage: true }).catch(() => {});
      await closeCtx(o.ctx);
    }
    const reqs = [];
    const o = await w5Open(vp, base, async (c) => {
      c.on("request", (q) => { try { const u = new URL(q.url()); if (u.pathname === "/api/models/game-plan" || u.pathname === "/api/models/plan-scorecard") reqs.push({ path: u.pathname, view: u.searchParams.get("view"), at: Date.now() }); } catch { /* not a URL */ } });
    });
    ctx = o.ctx;
    const p = o.p;
    const row = { width };
    const now = await evenDigits(p, () => p.evaluate(w5Measure, W5_ANCHORS));
    const nowDiag = await evenDigits(p, () => p.evaluate(cmpDiag, W5_ANCHORS)).catch(cmpDiagFailed);
    const d = await w2State(p, "models");
    const missing = W5_ANCHORS.filter(([k]) => !now.boxes[k]).map(([k]) => k);
    const wideNew = wideTierIsNew(`customize models at ${width}px`, width, baseW, await pageWidth(p));
    // The phone's own layout (owner, December 28, 2026: the level and the chart first) against a base build without it: the
    // boxes moved on purpose, so they are not compared; every section must still be there, in the phone's order.
    const phoneNew = width < 640 && !!before && !before.phoneBar && now.phoneBar;
    if (phoneNew) console.log(`NOTE customize models at ${width}px: the base build has no phone layout, so the default's boxes are not compared with it; the sections, the card order and every other check stand`);
    const cmp = before && !wideNew && !phoneNew ? w5Compare(now.boxes, before.boxes, width) : { diffs: [], max: null, parts: [] };
    if (cmp.diffs.length) cmpDiagPrint(`W5 models at ${width}px`, cmpDiagStore.get(`w5-${width}`), nowDiag);
    Object.assign(row, { order: d.order, before: before?.boxes ?? null, now: now.boxes, diffs: cmp.diffs, maxPx: cmp.max, shift: cmp.shift ?? null });
    // In CI the base build is served for this part (the before); a run without it cannot say the default is unchanged.
    const baseOk = !!before || !process.env.CI;
    const defOk = d.order.join(",") === w5Drawn("daily", width).join(",") && d.collapsed.length === 0 && !d.editing && now.overflowX <= 0 && !d.mainNoSwipe && missing.length === 0 && cmp.diffs.length === 0 && baseOk;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/36-customize-models-${width}-default.png`, fullPage: true }).catch(() => {});
    // 2. State over a Customize round trip: the Week view, the record opened, the chain audit's tables opened.
    await w2Click(p, "btn-horizon-weekly");
    await p.waitForFunction(() => { const c = document.querySelector('[data-testid="models-game-plan"]'); return c && c.getAttribute("data-view") === "weekly" && c.getAttribute("data-state") !== "loading"; }, null, { timeout: 30000 }).catch(() => {});
    await p.locator('[data-testid="quick-details-toggle-models-record"]').scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, "quick-details-toggle-models-record");
    await p.evaluate(() => { const el = document.querySelector('[data-testid="chain-audit-details"]'); if (el) el.open = true; });
    await p.waitForTimeout(800);
    // (The opening re-read is drawn on the Today view only, so it is not on screen in the Week view.)
    const MARKS = ['[data-testid="models-lead"]', '[data-testid="models-game-plan"]', '[data-testid="batcave-model-view"]', '[data-testid="models-plan-scorecard"]', '[data-testid="models-engine"]', '[data-testid="quick-details-models-record"]', '[data-testid="chain-audit-details"]'];
    const marked = await p.evaluate((sels) => sels.map((s) => { const el = document.querySelector(s); if (el) el.__w5mark = 1; return !!el; }), MARKS);
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "widgets-toggle-models");
    await p.waitForTimeout(800);
    const midEditing = (await w2State(p, "models")).editing;
    await w2Click(p, "widgets-toggle-models");
    await p.waitForTimeout(800);
    const kept = await p.evaluate((sels) => ({
      kept: sels.map((s) => { const el = document.querySelector(s); return !!el && el.__w5mark === 1; }),
      view: document.querySelector('[data-testid="models-game-plan"]')?.getAttribute("data-view") ?? null,
      record: document.querySelector('[data-testid="quick-details-models-record"]')?.getAttribute("data-open") ?? null,
      audit: document.querySelector('[data-testid="chain-audit-details"]')?.open ?? null,
    }), MARKS);
    const keepBad = [];
    MARKS.forEach((s, i) => { if (!marked[i]) keepBad.push(`not found before: ${s}`); else if (!kept.kept[i]) keepBad.push(`drawn again: ${s}`); });
    if (!midEditing) keepBad.push("Customize did not open");
    if (kept.view !== "weekly") keepBad.push(`view ${kept.view}`);
    if (kept.record !== "1") keepBad.push("the record section closed");
    if (kept.audit !== true) keepBad.push("the chain audit's tables closed");
    const keepOk = keepBad.length === 0;
    console.log(`${keepOk ? "PASS" : "FAIL"} customize models keeps card state at ${width}px: after Customize on and Done, the same ${kept.kept.filter(Boolean).length} of ${MARKS.length} card elements; Week view ${kept.view === "weekly"}, record open ${kept.record === "1"}, chain audit tables open ${kept.audit === true}${keepBad.length ? `; problems ${JSON.stringify(keepBad)}` : ""}`);
    if (!keepOk) failed = true;
    // Back to the default view, the record and the tables closed again.
    await w2Click(p, "quick-details-toggle-models-record");
    await p.evaluate(() => { const el = document.querySelector('[data-testid="chain-audit-details"]'); if (el) el.open = false; });
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "btn-horizon-daily");
    await p.waitForFunction(() => { const c = document.querySelector('[data-testid="models-game-plan"]'); return c && c.getAttribute("data-view") === "daily" && c.getAttribute("data-state") !== "loading"; }, null, { timeout: 30000 }).catch(() => {});
    // 3. Customize: the swipe off, the controls' sizes and words.
    await w2Click(p, "widgets-toggle-models");
    const e0 = await w2State(p, "models");
    const c0 = await w2Controls(p, "models");
    const swipeOff = e0.editing && e0.rootNoSwipe && e0.mainNoSwipe;
    // Move the banner down: the opening re-read leads, the banner after it.
    await w2Click(p, "widget-down-models-lead");
    const m = await w2State(p, "models");
    const moved = m.order[0] === "models-opening" && m.order[1] === "models-lead" && m.order.length === W5_DEFAULTS.length;
    let sameOrder = null;
    if (width === 1024) {
      const at = {};
      for (const w of [390, 1920]) { await p.setViewportSize({ width: w, height: w < 1024 ? 844 : 1080 }); await p.waitForTimeout(900); at[w] = (await w2State(p, "models")).order.join(","); }
      await p.setViewportSize(vp); await p.waitForTimeout(700);
      sameOrder = at[390] === m.order.join(",") && at[1920] === m.order.join(",");
      row.orderAcrossClasses = at;
    }
    // Collapse the Game plan: its card is not mounted anywhere on the tab, and its read is not asked when the view changes
    // (the scorecard's, drawn, is).
    await p.locator('[data-testid="widget-collapse-models-game-plan"]').scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, "widget-collapse-models-game-plan");
    const c = await w2State(p, "models");
    const planCards = await p.evaluate(() => document.querySelectorAll('[data-testid="models-game-plan"]').length);
    const mark = Date.now();
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "btn-horizon-monthly");
    await p.waitForTimeout(3000);
    const planReads = reqs.filter((r) => r.at >= mark && r.path === "/api/models/game-plan").length;
    const scoreReads = reqs.filter((r) => r.at >= mark && r.path === "/api/models/plan-scorecard" && r.view === "monthly").length;
    await w2Click(p, "btn-horizon-daily");
    await p.waitForTimeout(1200);
    const collapsedOk = c.collapsed.includes("models-game-plan") && planCards === 0 && planReads === 0 && scoreReads >= 1;
    // Hide the chain audit: off the stack, offered in the add list.
    await p.locator('[data-testid="widget-hide-models-chain-audit"]').scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, "widget-hide-models-chain-audit");
    const h = await w2State(p, "models");
    const auditGone = await p.evaluate(() => !document.querySelector('[data-testid="chain-audit-section"]'));
    await w2Click(p, "widgets-add-models");
    const offered = await p.locator('[data-testid="widget-add-models-chain-audit"]').count();
    const c1 = await w2Controls(p, "models");
    const hidOk = !h.order.includes("models-chain-audit") && h.order.length === W5_DEFAULTS.length - 1 && offered === 1 && auditGone;
    const saveText = h.save;
    const midOverflow = (await w2State(p, "models")).overflowX;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/36-customize-models-${width}-editing.png`, fullPage: true }).catch(() => {});
    // Done: the collapsed card is its header with an Expand button; the swipe is back.
    await w2Click(p, "widgets-toggle-models");
    const done = await w2State(p, "models");
    const head = await p.evaluate(() => {
      const el = document.querySelector('[data-testid="widget-collapsed-models-game-plan"]'), btn = document.querySelector('[data-testid="widget-expand-models-game-plan"]');
      if (!el || !btn) return null;
      const r = btn.getBoundingClientRect();
      return { text: el.textContent.replace(/\s+/g, " ").trim(), btnW: Math.round(r.width), btnH: Math.round(r.height) };
    });
    const c2 = await w2Controls(p, "models");
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/36-customize-models-${width}-collapsed.png`, fullPage: false }).catch(() => {});
    const headOk = !!head && (width >= 1024 || (head.btnH >= 44 && head.btnW >= 44)) && !done.editing && !done.mainNoSwipe && !done.rootNoSwipe;
    // 4. Copy for AI now: the cards drawn, read live, and the collapsed and hidden cards named.
    const copied = await w5Copy(p);
    const notRead = (copied.split("## Not read on this screen")[1] || "");
    const aiBad = [];
    if (!/- Game plan \(Hold line, ceiling, floor, the priced move, the odds, the ladders and the Week's timing line\): collapsed to its header in Customize on this tab/.test(notRead)) aiBad.push("the collapsed Game plan not named");
    if (!/- Full chain audit \(exposure by strike, skew, term structure and volatility premium\): hidden in Customize on this tab/.test(notRead)) aiBad.push("the hidden chain audit not named");
    if (/^## Game plan \(/m.test(copied)) aiBad.push("a collapsed card's read was copied");
    if (!/^## Plans vs outcome/m.test(copied)) aiBad.push("the scorecard's live read is missing");
    if (!/^## Opening re-read/m.test(copied)) aiBad.push("the opening re-read's live read is missing");
    if (WS_BANNED.test(notRead)) aiBad.push(`banned word in the lines this part adds: ${notRead.match(WS_BANNED)[0]}`);
    const aiOk = aiBad.length === 0;
    row.copy = { words: wordCount(copied), notRead: notRead.trim().slice(0, 600), bad: aiBad };
    console.log(`${aiOk ? "PASS" : "FAIL"} customize models copy for AI at ${width}px: ${wordCount(copied)} words copied from the cards drawn; ${aiBad.length ? `problems ${JSON.stringify(aiBad)}` : "the collapsed Game plan and the hidden chain audit named, no read of either copied"}`);
    for (const l of notRead.trim().split("\n").filter(Boolean)) console.log(`  not read: ${l}`);
    if (!aiOk) failed = true;
    // Reset: the defaults again (order, nothing collapsed or hidden), the Game plan drawn again.
    await w2Click(p, "widgets-toggle-models");
    await w2Click(p, "widgets-reset-models");
    await p.waitForTimeout(600);
    const r = await w2State(p, "models");
    await w2Click(p, "widgets-toggle-models");
    await p.locator('[data-testid="models-game-plan"]').first().waitFor({ timeout: 20000 }).catch(() => {});
    const after = await w2State(p, "models");
    const back = await p.evaluate(() => ({ plan: document.querySelectorAll('[data-testid="models-game-plan"]').length, audit: document.querySelectorAll('[data-testid="chain-audit-section"]').length }));
    const resetOk = r.order.join(",") === w5Order("daily").join(",") && r.collapsed.length === 0 && after.order.join(",") === w5Drawn("daily", width).join(",") && !after.mainNoSwipe && back.plan === 1 && back.audit === 1;
    const small = width < 1024 ? [...new Set([...c0.small, ...c1.small, ...c2.small])] : [];
    const tiny = width >= 1024 ? [...new Set([...c0.tiny, ...c1.tiny, ...c2.tiny])] : [];
    const words = w2Words([...new Map([...c0.words, ...c1.words, ...c2.words].map((x) => [`${x.id}|${x.text}`, x])).values()]);
    const over = words.filter((x) => !x.id.startsWith("widgets-addbox-") && x.words > CARD_WORD_BUDGET);
    const banned = words.filter((x) => WS_BANNED.test(x.text)).map((x) => x.id);
    const maxWords = Math.max(0, ...words.filter((x) => !x.id.startsWith("widgets-addbox-")).map((x) => x.words));
    const demoOk = saveText === "demo: not saved";
    const ok = defOk && swipeOff && moved && (sameOrder ?? true) && collapsedOk && hidOk && headOk && resetOk && small.length === 0 && tiny.length === 0 && over.length === 0 && banned.length === 0 && demoOk && midOverflow <= 0 && e0.overflowX <= 0 && done.overflowX <= 0;
    Object.assign(row, { keep: { kept, bad: keepBad }, moved, sameOrder, collapsed: { planCards, planReads, scoreReads }, saveText, head, resetOrder: r.order, small, tiny, words, ok });
    w5Rows[`models-${width}`] = row;
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: default ${defOk ? "as before" : "differs"} (order ${d.order.join(", ")}; ${before ? `${cmp.diffs.length} difference(s) from the base build (under 0.5 px each allowed), largest ${cmp.max} px, whole span ${cmp.span} px (with ${cmp.allowed} px of this branch's own changes taken out: ${cmp.parts.length ? cmp.parts.join(", ") : "none"}), the tab ${cmp.shift} px lower under the Customize row` : `base build not served${process.env.CI ? " (required in CI)" : ""}`}${missing.length ? `; missing ${missing.join(", ")}` : ""}); swipe off while customizing ${swipeOff}; moved ${moved}${sameOrder == null ? "" : `, same order at 390 and 1920 px ${sameOrder}`}; collapsed models-game-plan ${collapsedOk} (cards drawn ${planCards}, plan reads on a view change ${planReads}, scorecard reads ${scoreReads}), header with Expand ${headOk}${head ? ` (${head.btnW}x${head.btnH})` : ""}; hid models-chain-audit ${hidOk}; reset ${resetOk}; save "${saveText}"; controls under 44 px ${small.length}, text under 13 px ${tiny.length}, words at most ${maxWords} (budget ${CARD_WORD_BUDGET}), banned ${banned.length}; overflowX ${Math.max(now.overflowX, e0.overflowX, midOverflow, done.overflowX)}`);
    for (const x of cmp.diffs) console.log(`  differs: ${x}`);
    if (before) for (const [k] of W5_ANCHORS) { const x = now.boxes[k], y = before.boxes[k]; console.log(`  ${k.padEnd(8)} before ${y ? `${y.left}+${y.width} x ${y.height}` : "missing"}, now ${x ? `${x.left}+${x.width} x ${x.height}` : "missing"}`); }
    for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
    for (const x of tiny.slice(0, 8)) console.log(`  under 13 px: ${x}`);
    for (const x of words) console.log(`  ${x.id.startsWith("widgets-addbox-") ? "list" : x.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(x.words).padStart(3)} words [${x.id}] ${x.text}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// The Models tab as a phone is first served it (owner, December 28, 2026): the nearest level, then the chart; one bar for the
// view and the symbol; the tools, the side cards and the records each behind one tap; "sample data" and "closed" once on the
// page; at most four level labels on the chart, the rest one tap away in the list; every section still on the page.
if (PARTS.has("W5")) for (const width of [320, 390]) {
  const label = `models phone layout at ${width}px`;
  const ctx = await b.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  try {
    const p = await ctx.newPage();
    await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await gotoTab(p, "models", { folds: false });
    await p.locator('[data-testid="batcave-chart-range-candle"]').first().waitFor({ timeout: 60000 }).catch(() => {});
    await p.waitForFunction(() => /sample data/.test(document.querySelector('[data-testid="models-page-state"]')?.textContent || ""), null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(1500);
    const read = () => p.evaluate((anchors) => {
      const q = (s) => document.querySelector(s), top = (s) => { const r = q(s)?.getBoundingClientRect(); return r && r.height > 0 ? Math.round(r.top + scrollY) : null; };
      const shown = (el) => !!el && el.checkVisibility({ visibilityProperty: true });
      const said = { "sample data": 0, closed: 0 };
      const tw = document.createTreeWalker(q('[data-testid="models-panel"]'), NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) { const t = n.textContent.replace(/^[\s·]+|\s+$/g, "").toLowerCase(); if (t in said && shown(n.parentElement) && !n.parentElement.closest('[data-testid="week-day-card"]')) said[t]++; }
      const bar = q('[data-testid="models-phone-bar"]'), panel = q('[data-testid="models-panel"]').getBoundingClientRect();
      return { bar: top('[data-testid="models-phone-bar"]'), lead: top('[data-testid="models-lead"]'), chart: top('[data-testid="batcave-chart"]'), opening: top('[data-testid="models-opening-read"]'), plan: top('[data-testid="models-game-plan"]'),
        fromPanel: Math.round((q('[data-testid="batcave-chart"]')?.getBoundingClientRect().top ?? 0) - panel.top), page: document.documentElement.scrollHeight, said,
        labels: document.querySelectorAll('[data-testid^="batcave-chart-level-"]').length, ends: document.querySelectorAll('[data-testid="batcave-chart-ends"] [data-testid^="batcave-chart-end-"]').length,
        tools: shown(q('[data-testid="widgets-toggle-models"]')), folds: Array.from(document.querySelectorAll('[data-testid="models-panel"] details[data-phone-fold]')).map((d) => [d.getAttribute("data-phone-fold"), d.open]),
        small: Array.from(bar?.querySelectorAll("button") ?? []).filter((x) => { const r = x.getBoundingClientRect(); return r.height < 44 || x.scrollWidth > x.clientWidth + 1; }).map((x) => x.textContent || x.getAttribute("aria-label")),
        gone: anchors.filter(([, s]) => !q(s.replace("^", ""))).map(([k]) => k), overflowX: document.documentElement.scrollWidth - innerWidth };
    }, W5_ANCHORS);
    const m = await read(), bad = [];
    if (!(m.bar != null && m.bar < m.lead && m.lead < m.chart && m.chart < m.opening && m.opening < m.plan)) bad.push(`order: bar ${m.bar}, lead ${m.lead}, chart ${m.chart}, opening ${m.opening}, plan ${m.plan}`);
    if (width === 390 && !(m.fromPanel <= 480)) bad.push(`the chart starts ${m.fromPanel} px into the tab's panel (at most 480)`);
    if (!(m.labels >= 1 && m.labels <= 4)) bad.push(`${m.labels} level labels on the chart`);
    if (m.ends !== 3) bad.push(`${m.ends} path tiles`);
    if (m.said["sample data"] !== 1 || m.said.closed > 1) bad.push(`said: ${JSON.stringify(m.said)}`);
    if (m.tools || !["board", "records"].every((id) => m.folds.some(([k, o]) => k === id && !o))) bad.push(`not folded: tools ${m.tools}, folds ${JSON.stringify(m.folds)}`);
    if (m.small.length) bad.push(`controls under 44 px or cut: ${m.small.join(", ")}`);
    if (m.gone.length) bad.push(`missing: ${m.gone.join(", ")}`);
    if (m.overflowX > 0) bad.push(`sideways scroll ${m.overflowX}`);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/36-models-phone-${width}.png`, fullPage: true }).catch(() => {});
    await p.locator('[data-testid="models-tools-toggle"]').click({ timeout: 8000 });
    for (const id of ["models-week-image-copy", "models-week-image-full", "widgets-image-models", "widgets-toggle-models", "ai-context-copy-models"]) if (!(await p.locator(`[data-testid="${id}"]`).first().isVisible())) bad.push(`the tools do not show ${id}`);
    if (await p.locator('[data-testid="batcave-chart-more-levels"]').count()) {
      await p.locator('[data-testid="batcave-chart-more-levels"]').click({ timeout: 8000 });
      if (!(await p.locator('[data-testid="models-working"]').evaluate((d) => d.open))) bad.push("the rest of the levels did not open");
    }
    // Customize with the folds as served: every card's controls are on the page, none behind a closed fold.
    await p.evaluate(() => { for (const d of document.querySelectorAll("details[data-phone-fold]")) d.open = false; window.scrollTo(0, 0); });
    await p.waitForTimeout(300);
    await p.locator('[data-testid="widgets-toggle-models"]').click({ timeout: 8000 });
    await p.waitForTimeout(1000);
    const cust = await p.evaluate(() => { const c = Array.from(document.querySelectorAll('[data-testid="widgets-models"] [data-testid^="widget-controls-"]')); return { all: c.length, behind: c.filter((x) => !x.checkVisibility({ visibilityProperty: true })).map((x) => x.getAttribute("data-testid").slice(16)) }; });
    if (!cust.all || cust.behind.length) bad.push(`Customize: ${cust.behind.length} of ${cust.all} cards' controls behind a closed fold (${cust.behind.slice(0, 4).join(", ")})`);
    await p.locator('[data-testid="widgets-toggle-models"]').click({ timeout: 8000 });
    console.log(`${bad.length ? "FAIL" : "PASS"} ${label}: page ${m.page} px, the chart ${m.fromPanel} px into the panel, ${m.labels} level labels, said ${JSON.stringify(m.said)}, folds ${m.folds.map(([k]) => k).join(", ")}${bad.length ? `; ${bad.join("; ")}` : ""}`);
    if (bad.length) failed = true;
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
  await closeCtx(ctx);
}

// A closed fold never hides a fault: with the figures board failing, or stale, the fold says so in its own line, and a
// stale board's cards keep their word (the bar says only how current the model is).
if (PARTS.has("W5")) for (const [state, want] of [["failed", /^Not read: \S/], ["stale", /^Stale/]]) {
  const label = `models phone fold says its fault at 390px (${state})`;
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  ctx.errorsMeant = true;
  try {
    await ctx.route((u) => u.pathname === "/api/models/horizon-board", async (route) => {
      if (state === "failed") return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "the option chain did not answer" }) });
      const r = await route.fetch(), j = await r.json();
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...j, state: "stale" }) });
    });
    const p = await ctx.newPage();
    await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await gotoTab(p, "models", { folds: false });
    const warn = p.locator('[data-testid="phone-fold-warn-board"]');
    await warn.waitFor({ timeout: 60000 }).catch(() => {});
    const text = ((await warn.textContent({ timeout: 2000 }).catch(() => "")) || "").trim();
    // The fold's line comes with the reply; the cards are drawn a moment later (0 of 5 on fb558665, 5 on ad6d91b2). They are
    // waited for, and none in 20 seconds still fails.
    if (state === "stale") await p.waitForFunction(() => Array.from(document.querySelectorAll('details[data-phone-fold="board"] [data-testid="week-face-chip"]')).some((x) => x.textContent === "stale"), null, { timeout: 20000 }).catch(() => {});
    const m = await p.evaluate(() => { const d = document.querySelector('details[data-phone-fold="board"]'); return { closed: !!d && !d.open, chips: Array.from(d?.querySelectorAll('[data-testid="week-face-chip"]') ?? []).filter((x) => x.textContent === "stale").length }; });
    const ok = m.closed && want.test(text) && (state === "failed" || m.chips > 0);
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: closed ${m.closed}, the fold says "${text}", ${m.chips} cards say stale`);
    if (!ok) failed = true;
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
  await closeCtx(ctx);
}

// Add to a board: a Models card onto a Workspace board, opened there, drawn, and saying it covers the S&P 500 only.
const W5_DRAWN = { "models-game-plan": '[data-testid="models-game-plan"]', "models-view": '[data-testid="batcave-model-view"]', "models-scorecard": '[data-testid="models-plan-scorecard"]', "models-record": '[data-testid="quick-details-models-record"]' };
// The last case is a card with a cover of its own (review of #374): the Model record has no index switch, so its line
// says SPX, not "picks its own index".
for (const [width, key, pick, want, own] of [[390, "models-game-plan", "widget-board-new", null], [1024, "models-view", "widget-board-pick-preset-confluence", "preset-confluence"], [1920, "models-scorecard", "widget-board-pick-preset-flow", "preset-flow"], [1024, "models-record", "widget-board-new", null, true]]) {
  if (!PARTS.has("W5")) break;
  const label = own ? `customize models own-cover card on a board at ${width}px` : `customize models add to a board at ${width}px`;
  let ctx;
  try {
    const o = await w5Open({ width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 }, base);
    ctx = o.ctx;
    const p = o.p;
    await w2Click(p, "widgets-toggle-models");
    await p.locator(`[data-testid="widget-board-${key}"]`).scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, `widget-board-${key}`);
    await p.locator(`[data-testid="widget-board-menu-${key}"] [data-testid="widget-board-new"]`).waitFor({ timeout: 15000 });
    const menu = await w2Controls(p, "models");
    const menuText = (await p.locator(`[data-testid="widget-board-menu-${key}"]`).textContent()) || "";
    await w2Click(p, pick);
    const res = p.locator(`[data-testid="widget-board-result-${key}"]`);
    await res.waitFor({ timeout: 10000 });
    const resText = ((await res.textContent()) || "").replace(/\s+/g, " ").trim();
    const resOk = (await res.getAttribute("data-ok")) === "1";
    await shoot(p, p.locator(`[data-testid="widget-controls-${key}"]`).first(), `${OUT}/36-customize-models-board-${width}${own ? "-own" : ""}.png`).catch(() => {});
    await w2Click(p, "widget-board-open");
    await p.locator('[data-testid="ws-root"]').waitFor({ timeout: 30000 });
    await p.waitForTimeout(1500);
    const panel = p.locator(`[data-testid="ws-panel"][data-panel-key="${key}"]`).last();
    await panel.scrollIntoViewIfNeeded().catch(() => {});
    const drawn = await panel.locator(W5_DRAWN[key]).first().waitFor({ timeout: 45000 }).then(() => true).catch(() => false);
    const scope = ((await panel.locator('[data-testid="models-card-scope"]').first().textContent({ timeout: 5000 }).catch(() => "")) || "").replace(/\s+/g, " ").trim();
    const ws = await p.evaluate((key) => {
      const root = document.querySelector('[data-testid="ws-root"]');
      const panels = document.querySelectorAll(`[data-testid="ws-panel"][data-panel-key="${key}"]`);
      return { board: root?.getAttribute("data-board-id") ?? null, has: panels.length, overflowX: document.documentElement.scrollWidth - innerWidth };
    }, key);
    await shoot(p, panel, `${OUT}/36-customize-models-board-${width}${own ? "-own" : ""}-workspace.png`).catch(() => {});
    const boardOk = want ? ws.board === want : /^b[0-9a-z]+/.test(ws.board || "") && !/^preset-/.test(ws.board || "");
    const small = width < 1024 ? menu.small : [];
    const bannedM = WS_BANNED.test(`${menuText} ${resText} ${scope}`);
    const scopeOk = (own ? scope === "The Models tab covers the S&P 500 only (SPX). It does not follow the board ticker." : /^The Models tab covers the S&P 500 only \(.+\)\. It does not follow the board ticker\.$/.test(scope)) && wordCount(scope) <= CARD_WORD_BUDGET;
    const ok = resOk && /demo: boards are not saved/i.test(resText) && boardOk && ws.has >= 1 && drawn && scopeOk && small.length === 0 && !bannedM && ws.overflowX <= 0;
    w5Rows[own ? `board-${width}-own` : `board-${width}`] = { key, resText, ws, drawn, scope, small, menuWords: wordCount(menuText), resultWords: wordCount(resText), ok };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${key}: "${resText}" (${wordCount(resText)} words; menu ${wordCount(menuText)} words), the Workspace opened on ${ws.board} with ${ws.has} ${key} panel(s), drawn there ${drawn}, its line "${scope}" (${wordCount(scope)} words), controls under 44 px ${small.length}, banned ${bannedM}, overflowX ${ws.overflowX}`);
    for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}
if (PARTS.has("W5")) writeFileSync(`${OUT}/36-customize-models.json`, JSON.stringify(w5Rows, null, 1));

// ── Part W6: the Models week board and its share image (owner, Sunday, December 13, 2026) ────────────────────────
// On the sample edition's Week view at 390, 1024 and 1920 px (shared/weekBoard.ts, models/WeekBoardCards.tsx,
// lib/weekBoardImage.ts). Three lines per width, each grepped by the workflow:
//   "models week board at <w>px"      the seven cards drawn; the side column beside the model's chart block from 1024 px and
//                                     under it at 390 px; the two columns ending where the taller ends, then the VIX strip
//                                     under the chart and the model's lower sections at the full width;
//                                     the day cards beneath, in one row from 1024 px;
//                                     no sideways scroll; no starved text that wraps or clips; each face at most 40 words;
//                                     every odds figure backed (n=, or option-priced with the expiry's full date); no banned
//                                     word; Copy for AI holding each card's block; the Today view draws no week card.
//   "models week image at <w>px"      Copy image: the status line says which way it went; the canvas is 4000 by 2600 px
//                                     with drawn pixels; no text under 22 px; no banned word in the text drawn; the title's
//                                     full dates with the year, the Eastern as-of time, the mark and the notice are on it.
//   "models week customize at <w>px"  Customize keeps the cards mounted; move, collapse (not mounted), hide (offered again)
//                                     and reset with the week cards; controls 44 px under 1024 px.
const w6Rows = {};
// The house's words with their past forms (shared/gamePlanRules.ts BANNED_WORDS_RE, review of #376).
const W6_BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|sold|take|takes|taking|took|will|target|targets|targeted|bias|biased|respect|respects)\b/i;
// "Share closed" (the share sheet closed without sharing, client/src/lib/imageHandOff.ts) is an answer too.
const W6_SAID = ["Image copied", "Image ready to share", "Image saved", "Share closed"];
// Runs in the page: the board as drawn.
function w6Measure(cards) {
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
  const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) }; };
  const words = (root) => {
    const out = [];
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent.trim() || el.closest('svg, canvas, script, style, [aria-hidden="true"]') || !shown(el)) continue;
      out.push(n.textContent);
    }
    return out.join(" ").replace(/\s+/g, " ").trim();
  };
  const endOf = (sel) => { const el = document.querySelector(sel); if (!el) return null; let b = 0; for (const c of Array.from(el.children)) { const r = c.getBoundingClientRect(); if (r.height > 0) b = Math.max(b, r.bottom + scrollY); } return Math.round(b); };
  const drawn = {};
  for (const id of cards) { const el = document.querySelector(`[data-testid="${id}"][data-week-card]`); drawn[id] = el ? el.getAttribute("data-state") : null; }
  const faces = Array.from(document.querySelectorAll("[data-week-face]")).map((el) => ({
    id: el.getAttribute("data-week-face"), text: words(el), basis: el.getAttribute("data-odds-basis"), n: el.getAttribute("data-odds-n"), odds: el.querySelectorAll('[data-odds="1"]').length,
  }));
  // Every odds figure sits in a face that says how it is backed.
  const loose = Array.from(document.querySelectorAll('[data-week-card] [data-odds="1"]')).filter((el) => !el.closest("[data-week-face][data-odds-basis]")).length;
  const texts = [];
  for (const root of Array.from(document.querySelectorAll("[data-week-card]"))) for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
    if (el.ownerSVGElement || el.tagName === "svg") continue;
    const nodes = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (!nodes.length || !shown(el)) continue;
    const tops = new Set();
    for (const n of nodes) { const range = document.createRange(); range.selectNodeContents(n); for (const r of Array.from(range.getClientRects())) if (r.width > 1 && r.height > 1) tops.add(Math.round(r.top)); }
    texts.push({ text: nodes.map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim(), width: el.getBoundingClientRect().width, lines: tops.size, clipped: el.scrollWidth > el.clientWidth + 1 });
  }
  const dayTops = Array.from(document.querySelectorAll('[data-testid="week-day-card"]')).map((el) => Math.round(el.getBoundingClientRect().top + scrollY));
  const frame = document.querySelector('[data-testid="models-week-frame"]');
  const viewEl = document.querySelector('[data-testid="batcave-model-view"]');
  return {
    drawn, faces, loose, texts, dayTops,
    week: frame?.getAttribute("data-week") ?? null,
    inside: frame?.getAttribute("data-inside") ?? null,
    // What the frame holds beyond the model view (nothing, off the Week view).
    frameExtra: frame && viewEl ? Math.round(frame.getBoundingClientRect().height - viewEl.getBoundingClientRect().height) : -1,
    main: box('[data-testid="models-week-top"] > [data-week-col="main"]'), side: box('[data-testid="models-week-top"] > [data-week-col="side"]'),
    top: box('[data-testid="models-week-top"]'), rest: box('[data-testid="models-week-rest"]'),
    // Where each column's own content ends (the grid stretches both boxes to the taller one).
    mainEnd: endOf('[data-testid="models-week-top"] > [data-week-col="main"]'), sideEnd: endOf('[data-testid="models-week-top"] > [data-week-col="side"]'),
    view: box('[data-testid="batcave-model-view"]'), vix: box('[data-testid="models-week-vix"]'), trend: box('[data-testid="models-week-trend"]'),
    odds: box('[data-testid="models-week-dayodds"]'), days: box('[data-testid="models-week-days"]'), score: box('[data-testid="models-plan-scorecard"]'),
    all: Array.from(document.querySelectorAll("[data-week-card]")).map((el) => words(el)).join(" "),
    overflowX: document.documentElement.scrollWidth - innerWidth,
  };
}
// The share card (shared/shareChart.ts, client/src/lib/shareCardImage.ts), for Parts W6 and W10: press "Copy image" or
// "Large image", wait for the status line, read the picture back from the canvas the demo keeps, save it.
async function shareImageTake(p, which, file) {
  const btn = p.locator(`[data-testid="models-week-image-${which}"]`).first();
  await btn.scrollIntoViewIfNeeded().catch(() => {});
  const btnBox = await btn.boundingBox().catch(() => null);
  await p.evaluate(() => { if (window.__bcWeekImage) window.__bcWeekImage.outcome = null; const el = document.querySelector('[data-testid="models-week-image-said"]'); if (el) el.removeAttribute("data-outcome"); }).catch(() => {});
  await btn.click({ timeout: 8000 });
  await p.waitForFunction(() => !!document.querySelector('[data-testid="models-week-image-said"]')?.getAttribute("data-outcome") && !!window.__bcWeekImage?.outcome, null, { timeout: 90000 }).catch(() => {});
  const said = await p.evaluate(() => { const el = document.querySelector('[data-testid="models-week-image-said"]'); return el ? { text: el.textContent.trim(), outcome: el.getAttribute("data-outcome"), shown: el.getBoundingClientRect().width > 1 && !el.classList.contains("sr-only") } : null; });
  const img = await p.evaluate(() => {
    const h = window.__bcWeekImage;
    if (!h || !h.last || !h.last.canvas) return null;
    const c = h.last.canvas, g = c.getContext("2d");
    const bg = g.getImageData(3, c.height - 3, 1, 1).data;
    let n = 0, lit = 0;
    const colors = new Set();
    for (let y = 20; y < c.height; y += 37) {
      const line = g.getImageData(0, y, c.width, 1).data;
      for (let x = 0; x < c.width; x += 11) {
        const i = x * 4; n++;
        if (Math.abs(line[i] - bg[0]) + Math.abs(line[i + 1] - bg[1]) + Math.abs(line[i + 2] - bg[2]) > 24) lit++;
        colors.add(`${line[i] >> 4},${line[i + 1] >> 4},${line[i + 2] >> 4}`);
      }
    }
    return { width: c.width, height: c.height, file: h.last.file, format: h.last.format, texts: h.last.texts, chart: h.last.chart, fits: h.last.fits ?? null, minTextPx: h.minTextPx, outcome: h.outcome, share: n ? lit / n : 0, colors: colors.size, bg: Array.from(bg), url: c.toDataURL("image/png") };
  });
  let png = null;
  if (img?.url) { png = Buffer.from(img.url.split(",")[1], "base64"); writeFileSync(file, png); }
  const pngSize = png && png.length > 24 && png.toString("ascii", 1, 4) === "PNG" ? { w: png.readUInt32BE(16), h: png.readUInt32BE(20) } : null;
  return { said, img, png, pngSize, btnBox, file };
}
// The checks every share card passes: the status line, the size, drawn pixels on a dark ground, no text under 22 device
// px, no banned or private word, the headline, the as-of time in Eastern, the notice and the mark; the chart with candles
// and at least the 50% band, every level line reaching the plot's right edge, no two labels on the scale overlapping.
function shareImageJudge(t, [W, H], width, extra) {
  const { said, img, pngSize, btnBox } = t;
  const bad = [];
  const texts = (img?.texts ?? []).map((x) => x.text);
  const all = texts.join(" \n ");
  if (!said || !W6_SAID.includes(said.text) || !said.shown) bad.push(`status "${said?.text ?? "none"}"`);
  if (!img) bad.push("no picture read back");
  if (img && (img.width !== W || img.height !== H)) bad.push(`canvas ${img.width} by ${img.height}, wanted ${W} by ${H}`);
  if (!pngSize || pngSize.w !== W || pngSize.h !== H) bad.push(`PNG ${pngSize ? `${pngSize.w} by ${pngSize.h}` : "not read"}`);
  if (img && !(img.share > 0.03 && img.colors >= 12)) bad.push(`blank: ${(img.share * 100).toFixed(1)}% drawn, ${img.colors} colours`);
  if (img && !(img.bg[0] + img.bg[1] + img.bg[2] < 120)) bad.push("not a dark ground");
  // The 16:9 card reads at Discord's 550 px preview: no text under 48 device px (24 layout px, about 11 px there; review
  // of #382). The full picture keeps 22.
  const minPx = W === 2400 ? 48 : 22;
  const small = (img?.texts ?? []).filter((x) => x.px < minPx);
  if (small.length || (img && img.minTextPx !== minPx)) bad.push(`${small.length} text(s) under ${minPx} px: ${small.slice(0, 3).map((x) => `${x.px}px "${x.text}"`).join(", ")}`);
  // The 16:9 card cuts nothing (third review of #382): no line drawn on it holds "…".
  const cutTexts = W === 2400 ? texts.filter((x) => /…/.test(x)) : [];
  if (cutTexts.length) bad.push(`${cutTexts.length} cut line(s): ${cutTexts.slice(0, 3).map((x) => `"${x}"`).join(", ")}`);
  const banned = texts.filter((x) => W6_BANNED.test(x));
  if (banned.length) bad.push(`banned: ${banned.slice(0, 3).join(" | ")}`);
  if (texts.some((x) => /@|api[_ -]?key|token|password|account/i.test(x))) bad.push("private text");
  const has = {
    price: texts.includes("SPX") && texts.some((x) => /^[\d,]{5,}$/.test(x)),
    asOf: /As of \d{1,2}:\d{2} (AM|PM) ET, [A-Z][a-z]+, [A-Z][a-z]+ \d{1,2}, \d{4}/.test(all),
    notice: texts.includes("Schwab data · option-priced figures are not forecasts · Not financial advice."),
    mark: texts.includes("BATCAVE"),
    sample: texts.some((x) => /^SAMPLE DATA/.test(x)),
    ...Object.fromEntries(Object.entries(extra).map(([k, f]) => [k, f(all, texts)])),
  };
  for (const [k, v] of Object.entries(has)) if (!v) bad.push(`not on it: ${k}`);
  const c = img?.chart;
  if (!c) bad.push("no chart drawn");
  else {
    if (!(c.candles > 0)) bad.push("no candles");
    // The 50% band at least; where the view's odds are not option-priced the picture must say so instead (no band is made up).
    if (!c.bands.includes(0.5) && !texts.some((x) => /^Option-priced bands not drawn: /.test(x))) bad.push(`bands ${JSON.stringify(c.bands)}: no 50% band and no reason drawn`);
    const short = c.levelLines.filter((l) => Math.abs(l.x2 - c.plotRight) > 0.5);
    if (!c.levelLines.length || short.length) bad.push(`level lines: ${c.levelLines.length}, ${short.length} short of the right edge`);
    let over = 0;
    for (let i = 0; i < c.labels.length; i++) for (let j = i + 1; j < c.labels.length; j++) { const a = c.labels[i], b = c.labels[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5) over++; }
    if (over) bad.push(`${over} label overlap(s) on the scale`);
    // No level's name runs past the panel's edge (owner, December 28, 2026: "Now, turning point +1 more").
    const past = c.labels.filter((l) => c.panelRight != null && l.x + l.w > c.panelRight - 4);
    if (past.length) bad.push(`${past.length} level name(s) past the panel: ${past.slice(0, 3).map((l) => `"${l.text}"`).join(", ")}`);
    // A clip mark never covers a path end or a band label (fourth review of #382: "ower 7,488").
    const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const m of c.clipBoxes ?? []) for (const t of c.tagBoxes ?? []) if (meet(m, t)) bad.push(`clip mark "${m.text}" covers "${t.text}"`);
    // Band labels keep their order (fourth review of #382): 90% above 75% above 50%, never swapped.
    const bt = (c.bandTags ?? []).slice().sort((a, b) => b.coverage - a.coverage);
    for (let i = 1; i < bt.length; i++) if (!(bt[i - 1].y < bt[i].y)) bad.push(`band label ${Math.round(bt[i - 1].coverage * 100)}% drawn below ${Math.round(bt[i].coverage * 100)}%`);
    // A real chart (third review of #382): the 90% band (else each step's priced range) fills at least 60% of the plot's height.
    if (c.bandShare == null || !(c.bandShare >= 0.6)) bad.push(`the widest band fills ${c.bandShare == null ? "no" : `${Math.round(c.bandShare * 100)}% of the`} plot height, wanted at least 60%`);
  }
  // Every line in a rail block or a step card ends at least 8 px above its panel's bottom (review of #382: the last rail
  // row ran into the panel's edge).
  const fits = img?.fits ?? null;
  const tight = (fits ?? []).filter((f) => f.panelBottom - f.bottom < 8);
  if (!fits || !fits.length) bad.push("no panel text boxes read back");
  else if (tight.length) bad.push(`${tight.length} line(s) under 8 px from the panel bottom: ${tight.slice(0, 3).map((f) => `"${f.text}" ${(f.panelBottom - f.bottom).toFixed(1)}px in ${f.panel}`).join(", ")}`);
  const minGap = fits && fits.length ? Math.min(...fits.map((f) => f.panelBottom - f.bottom)) : null;
  if (!(width >= 1024 || !btnBox || (btnBox.height >= 44 && btnBox.width >= 44))) bad.push(`button ${Math.round(btnBox.width)}x${Math.round(btnBox.height)}`);
  const line = `panel text at least ${minGap != null ? minGap.toFixed(1) : "n/a"} px above its panel bottom; status "${said?.text ?? "none"}"; ${img ? `${img.width} by ${img.height}` : "no canvas"}, ${t.png ? Math.round(t.png.length / 1024) : 0} KB, drawn ${img ? (img.share * 100).toFixed(1) : 0}%; ${texts.length} texts; chart ${c ? `${c.candles} candles, bands ${c.bands.join("/")} filling ${c.bandShare != null ? Math.round(c.bandShare * 100) : "n/a"}% of the height, ${c.levelLines.length} level lines, ${c.labels.length} scale labels` : "none"}; ${bad.length ? `problems ${bad.length}` : "every check passed"}; saved ${t.file}`;
  return { ok: bad.length === 0, bad, line, row: img ? { width: img.width, height: img.height, file: img.file, format: img.format, share: img.share, colors: img.colors, said, has, chart: c, texts: img.texts } : null };
}
async function w6Week(p) {
  await p.evaluate(() => window.scrollTo(0, 0));
  await w2Click(p, "btn-horizon-weekly");
  // The board's first build reads the week's chains, the daily history and the calendars.
  await p.waitForFunction((cards) => cards.every((id) => { const el = document.querySelector(`[data-testid="${id}"][data-week-card]`); return !!el && el.getAttribute("data-state") !== "loading"; }), W6_CARDS, { timeout: 180000 }).catch(() => {});
  await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(1500);
}
if (PARTS.has("W6")) for (const width of [390, 1024, 1920]) {
  const vp = { width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 };
  let ctx;
  try {
    const o = await w5Open(vp, base);
    ctx = o.ctx;
    const p = o.p;
    const row = { width };
    // The Today view first: no week card, and the side column takes no room.
    const today = await p.evaluate(w6Measure, W6_CARDS);
    const todayOk = Object.values(today.drawn).every((x) => x == null) && today.week === "0" && today.inside === "0" && Math.abs(today.frameExtra) <= 1 && !today.top && !today.rest;
    await w6Week(p);
    const m = await p.evaluate(w6Measure, W6_CARDS);
    const missing = W6_CARDS.filter((id) => m.drawn[id] == null);
    const unread = W6_CARDS.filter((id) => m.drawn[id] === "loading" || m.drawn[id] === "unavailable");
    // Where the cards sit.
    const wide = width >= 1024;
    const place = [];
    if (!m.view || !m.trend || !m.vix || !m.days || !m.odds || !m.main || !m.side || !m.rest || !m.top) place.push("a card's box is missing");
    else {
      const inSide = m.trend.left >= m.side.left && m.trend.right <= m.side.right && m.odds.bottom <= m.side.bottom + 1;
      if (!inSide) place.push("the side cards are not in the side column");
      if (wide) {
        if (!(m.side.left >= m.main.right - 1)) place.push(`the side column is not beside the model's chart block (side left ${m.side.left}, block right ${m.main.right})`);
        if (!(Math.abs(m.side.top - m.main.top) <= 3)) place.push(`the side column does not start level with the chart block (${m.side.top} against ${m.main.top})`);
        if (!(m.side.width >= 300 && m.side.width <= 340)) place.push(`the side column is ${m.side.width} px wide`);
        if (new Set(m.dayTops).size !== 1 || m.dayTops.length !== 5) place.push(`the day cards are not one row of five (tops ${m.dayTops.join(", ")})`);
      } else {
        if (!(m.side.top >= m.main.bottom - 1)) place.push(`the side cards are not under the model's chart block (side top ${m.side.top}, block bottom ${m.main.bottom})`);
        if (!(Math.abs(m.side.width - m.main.width) <= 2)) place.push("the side cards are not one column the model's width");
        if (new Set(m.dayTops).size !== 5) place.push(`the day cards are not stacked (tops ${m.dayTops.join(", ")})`);
      }
      // The two columns end where the taller of them ends, and the model's lower sections follow at the full width.
      if (!(m.top.bottom >= Math.max(m.main.bottom, m.side.bottom) - 1 && (width < 640 ? m.vix.top >= m.odds.bottom - 1 && m.vix.bottom <= m.side.bottom + 1 : m.vix.top >= m.top.bottom - 1) && m.rest.top >= m.vix.bottom - 1 && m.rest.top - m.vix.bottom <= 40)) place.push(`the VIX strip and the lower sections do not follow the two columns (columns end ${m.top.bottom}, VIX ${m.vix.top} to ${m.vix.bottom}, rest top ${m.rest.top})`);
      if (!(m.rest.width >= m.view.width - 4)) place.push(`the model's lower sections are ${m.rest.width} px wide, the model ${m.view.width}`);
      if (!(m.vix.width >= m.view.width - 40)) place.push(`the VIX strip under the chart is ${m.vix.width} px wide, the model ${m.view.width}`);
      if (!(m.days.top >= m.view.bottom)) place.push("the day cards are not beneath the model");
      if (m.score && !(m.score.top >= m.days.bottom)) place.push("the scorecard is not after the day cards");
    }
    // Room left empty beside the shorter column (reported: it is the difference of two real heights, not a rule).
    const emptyBeside = wide && m.mainEnd != null && m.sideEnd != null ? Math.abs(m.mainEnd - m.sideEnd) : 0;
    const starved = m.texts.filter((x) => isStarvedText(x.width, x.text) && (x.lines > 1 || x.clipped)).map((x) => `${Math.round(x.width)}px "${x.text.slice(0, 50)}"`);
    const faceWords = m.faces.map((f) => ({ id: f.id, words: wordCount(f.text), text: f.text }));
    const over = faceWords.filter((f) => f.words > CARD_WORD_BUDGET);
    const oddsBad = [];
    if (m.loose) oddsBad.push(`${m.loose} odds figure(s) outside a face that says how they are backed`);
    for (const f of m.faces.filter((x) => x.odds > 0)) {
      if (f.basis === "counted") { if (!/\bn=\d[\d,]*\b/.test(f.text) || !(Number(f.n) > 0)) oddsBad.push(`${f.id}: counted odds with no n on the face`); }
      else if (f.basis === "option-priced") { if (!/option-priced/.test(f.text) || !/\b[A-Z][a-z]{2} \d{1,2}, \d{4}\b/.test(f.text)) oddsBad.push(`${f.id}: option-priced odds with no expiry date on the face`); }
      else oddsBad.push(`${f.id}: odds with no backing named`);
    }
    // The expiries table's first column ("Mon Dec 14") on one line.
    const wrapped = m.texts.filter((x) => /^(Mon|Tue|Wed|Thu|Fri) [A-Z][a-z]{2} \d{1,2}$/.test(x.text) && x.lines > 1).map((x) => x.text);
    if (wrapped.length) place.push(`an expiry's name wraps: ${wrapped.join(", ")}`);
    const oddsFigures = m.faces.reduce((n, f) => n + f.odds, 0);
    const counted = m.faces.filter((f) => f.basis === "counted").length;
    const banned = W6_BANNED.test(m.all) ? m.all.match(W6_BANNED)[0] : null;
    // The year on screen: the dates the cards show carry it.
    const yearOk = /\b20\d{2}\b/.test(m.faces.find((f) => f.id === "models-week-days")?.text || "") && m.faces.filter((f) => /^models-week-day-/.test(f.id)).every((f) => /\b20\d{2}\b/.test(f.text));
    // Copy for AI: each week card's block.
    const copied = await w5Copy(p);
    const aiTitles = ["VIX (week board)", "Trend by timeframe (week board)", "Week levels and odds (week board)", "Week range (week board)", "This week's expiries (week board)", "Week low and high day odds (week board)", "Day by day (week board)"];
    const aiMissing = aiTitles.filter((t) => !copied.includes(`## ${t}`));
    const aiWeek = copied.split(/\n(?=## )/).filter((x) => aiTitles.some((t) => x.startsWith(`## ${t}`))).join("\n");
    const aiBanned = W6_BANNED.test(aiWeek) ? aiWeek.match(W6_BANNED)[0] : null;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/36-models-week-${width}.png`, fullPage: true }).catch(() => {});
    writeFileSync(`${OUT}/36-models-week-ai-${width}.txt`, aiWeek);
    const boardOk = todayOk && missing.length === 0 && unread.length === 0 && m.week === "1" && place.length === 0 && m.overflowX <= 0 && starved.length === 0 && over.length === 0 && oddsBad.length === 0 && oddsFigures > 0 && counted > 0 && !banned && yearOk && aiMissing.length === 0 && !aiBanned;
    Object.assign(row, { drawn: m.drawn, place, starved, faceWords, oddsBad, oddsFigures, banned, aiMissing, today: { drawn: today.drawn, week: today.week, frameExtra: today.frameExtra }, boxes: { view: m.view, main: m.main, side: m.side, rest: m.rest, vix: m.vix, trend: m.trend, days: m.days }, emptyBeside, overflowX: m.overflowX });
    console.log(`${boardOk ? "PASS" : "FAIL"} models week board at ${width}px: ${W6_CARDS.length - missing.length} of ${W6_CARDS.length} cards drawn${unread.length ? ` (not read: ${unread.join(", ")})` : ""}; ${wide ? "side column beside the model's chart block, VIX strip and lower sections full width" : "side cards stacked under the model's chart block"} ${place.length === 0}${wide ? ` (${emptyBeside} px empty under the shorter column: the chart block ends at ${m.mainEnd}, the side cards at ${m.sideEnd}; model ${m.view ? m.view.bottom - m.view.top : 0} px tall)` : ""}${place.length ? ` ${JSON.stringify(place)}` : ""}; overflowX ${m.overflowX}; starved ${starved.length}; faces ${faceWords.length}, most ${Math.max(0, ...faceWords.map((f) => f.words))} words (budget ${CARD_WORD_BUDGET}), over ${over.length}; odds figures ${oddsFigures}, unbacked ${oddsBad.length}; banned ${banned ?? "none"}; full dates with the year ${yearOk}; Copy for AI blocks ${aiTitles.length - aiMissing.length} of ${aiTitles.length}${aiBanned ? `, banned ${aiBanned}` : ""}; Today view draws no week card ${todayOk}`);
    for (const f of faceWords) console.log(`  ${f.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(f.words).padStart(3)} words [${f.id}] ${f.text.slice(0, 260)}`);
    for (const x of starved.slice(0, 10)) console.log(`  starved: ${x}`);
    for (const x of oddsBad) console.log(`  odds: ${x}`);
    if (!boardOk) failed = true;

    // Copy image: the 16:9 card (the default copy) and the full picture.
    const shot = await shareImageTake(p, "copy", `${OUT}/36-models-week-image-${width}.png`);
    const full = await shareImageTake(p, "full", `${OUT}/36-models-week-image-full-${width}.png`);
    const judged = shareImageJudge(shot, [2400, 1350], width, {
      horizon: (all) => /Week of [A-Z][a-z]{2} \d{1,2}–([A-Z][a-z]{2} )?\d{1,2}, \d{4}/.test(all),
      levels: (all, texts) => texts.some((t) => /^(Ceiling|Floor|Hold line)$/.test(t)),
      days: (all, texts) => texts.filter((t) => /^(MON|TUE|WED|THU|FRI) [A-Z]{3} \d{1,2}$/.test(t)).length === 5,
    });
    const judgedFull = shareImageJudge(full, [4000, 2600], width, {});
    const imgOk = judged.ok && judgedFull.ok;
    Object.assign(row, { image: judged.row, imageFull: judgedFull.row });
    console.log(`${imgOk ? "PASS" : "FAIL"} models week image at ${width}px: card ${judged.line}; full picture ${judgedFull.line}`);
    for (const t of [...judged.bad, ...judgedFull.bad].slice(0, 12)) console.log(`  image: ${t}`);
    if (!imgOk) failed = true;

    // Customize with the week cards: the same card elements after on and Done; move, collapse, hide, reset.
    const MARKS = ['[data-testid="batcave-model-view"]', '[data-testid="models-week-trend"]', '[data-testid="models-week-days"]', '[data-testid="models-week-vix"]'];
    const marked = await p.evaluate((sels) => sels.map((s) => { const el = document.querySelector(s); if (el) el.__w6mark = 1; return !!el; }), MARKS);
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "widgets-toggle-models");
    const e0 = await w2State(p, "models");
    const c0 = await w2Controls(p, "models");
    const midOverflow = e0.overflowX;
    await p.screenshot({ path: `${OUT}/36-models-week-${width}-editing.png`, fullPage: true }).catch(() => {});
    await w2Click(p, "widgets-toggle-models");
    const kept = await p.evaluate((sels) => sels.map((s) => { const el = document.querySelector(s); return !!el && el.__w6mark === 1; }), MARKS);
    const keepOk = marked.every(Boolean) && kept.every(Boolean) && e0.editing;
    await w2Click(p, "widgets-toggle-models");
    await p.locator('[data-testid="widget-down-models-week-trend"]').scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, "widget-down-models-week-trend");
    const mv = await w2State(p, "models");
    const moved = mv.order.indexOf("models-week-levels") + 1 === mv.order.indexOf("models-week-trend") && mv.order.length === W5_DEFAULTS.length;
    await p.locator('[data-testid="widget-collapse-models-week-range"]').scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, "widget-collapse-models-week-range");
    const col = await w2State(p, "models");
    const rangeCards = await p.evaluate(() => document.querySelectorAll('[data-testid="models-week-range"][data-week-card]').length);
    const collapsedOk = col.collapsed.includes("models-week-range") && rangeCards === 0;
    await p.locator('[data-testid="widget-hide-models-week-dayodds"]').scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, "widget-hide-models-week-dayodds");
    const hid = await w2State(p, "models");
    await p.locator('[data-testid="widgets-add-models"]').scrollIntoViewIfNeeded().catch(() => {});
    await w2Click(p, "widgets-add-models");
    const offered = await p.locator('[data-testid="widget-add-models-week-dayodds"]').count();
    const c1 = await w2Controls(p, "models");
    const hidOk = !hid.order.includes("models-week-dayodds") && hid.order.length === W5_DEFAULTS.length - 1 && offered === 1 && (await p.evaluate(() => !document.querySelector('[data-testid="models-week-dayodds"][data-week-card]')));
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "widgets-toggle-models");
    const done = await w2State(p, "models");
    const head = await p.locator('[data-testid="widget-collapsed-models-week-range"]').count();
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "widgets-toggle-models");
    await w2Click(p, "widgets-reset-models");
    await p.waitForTimeout(600);
    await w2Click(p, "widgets-toggle-models");
    await p.waitForFunction((cards) => cards.every((id) => !!document.querySelector(`[data-testid="${id}"][data-week-card]`)), W6_CARDS, { timeout: 30000 }).catch(() => {});
    const after = await w2State(p, "models");
    const back = await p.evaluate(w6Measure, W6_CARDS);
    const resetOk = after.order.join(",") === w5Drawn("weekly", width).join(",") && after.collapsed.length === 0 && !after.editing && !after.mainNoSwipe && W6_CARDS.every((id) => back.drawn[id] != null);
    const small = width < 1024 ? [...new Set([...c0.small, ...c1.small])] : [];
    const tiny = width >= 1024 ? [...new Set([...c0.tiny, ...c1.tiny])] : [];
    const ctlBanned = [...c0.words, ...c1.words].filter((x) => W6_BANNED.test(x.text)).map((x) => x.id);
    const custOk = keepOk && moved && collapsedOk && hidOk && head === 1 && resetOk && small.length === 0 && tiny.length === 0 && ctlBanned.length === 0 && midOverflow <= 0 && done.overflowX <= 0 && after.overflowX <= 0 && e0.save !== null;
    Object.assign(row, { customize: { kept, moved, collapsedOk, hidOk, resetOrder: after.order, small, tiny } });
    console.log(`${custOk ? "PASS" : "FAIL"} models week customize at ${width}px: Customize on and Done keeps ${kept.filter(Boolean).length} of ${MARKS.length} card elements${kept.every(Boolean) ? "" : ` (${MARKS.map((x, i) => (kept[i] ? null : `${x.slice(14, -2)} ${marked[i] ? "drawn again" : "not on the page before"}`)).filter(Boolean).join(", ")})`}; moved models-week-trend down ${moved}; collapsed models-week-range ${collapsedOk} (cards drawn ${rangeCards}, header ${head}); hid models-week-dayodds ${hidOk} (offered ${offered}); reset ${resetOk}; controls under 44 px ${small.length}, text under 13 px ${tiny.length}, banned ${ctlBanned.length}; overflowX ${Math.max(midOverflow, done.overflowX, after.overflowX)}`);
    for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
    for (const x of tiny.slice(0, 8)) console.log(`  under 13 px: ${x}`);
    if (!custOk) failed = true;
    w6Rows[`week-${width}`] = row;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL models week board at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}
if (PARTS.has("W6")) writeFileSync(`${OUT}/36-models-week.json`, JSON.stringify(w6Rows, (k, v) => (k === "url" ? undefined : v), 1));

// ── Part W10: the Models horizon boards and their share cards (owner, Sunday, December 13, 2026, 11:58 PM ET) ───────
// On the sample edition's 0DTE, Month and 3 Months views at 390, 1024 and 1920 px (shared/horizonBoard.ts,
// models/HorizonBoardCards.tsx, lib/shareCardImage.ts). Two lines per view and width, each grepped by the workflow:
//   "models <view> board at <w>px"  the seven cards drawn; the side cards in a column beside the model's chart block from
//                                   1024 px and under it at 390 px, the strip under the chart, the periods card beneath;
//                                   no sideways scroll; no starved text; each face at most 40 words; every odds figure
//                                   backed (option-priced with the expiry's full date); no banned word on screen or in
//                                   Copy for AI; the view button and the chart's title name the view with its real date.
//   "models <view> image at <w>px"  Copy image (16:9, 2400 by 1350) and Large image (4000 by 2600): status line, drawn
//                                   pixels, no text under 22 px, no banned word in the text drawn, the headline, the
//                                   chart with candles and at least the 50% band, level lines to the right edge, no
//                                   overlapping labels. SCAN_OUT/41-models-<view>-<width>.png, 41-models-<view>-image-<width>.png,
//                                   41-models-<view>-image-full-<width>.png, 41-models-horizons.json.
const w10Rows = {};
const W10_WORD = { daily: "0DTE", monthly: "Month", quarterly: "3 Months" };
const W10_TITLES = {
  daily: ["Intraday trend", "Today's levels and odds", "Today's priced range", "Today's expiry", "Today's events", "VIX and VIX1D", "Path to the close"],
  monthly: ["Trend by timeframe", "Month levels and odds", "Month range", "Expiries this month", "The month's events", "VIX", "Week by week"],
  quarterly: ["Trend by timeframe", "3-month levels and odds", "3-month range", "Monthly expiries", "Major events", "Years context", "Month by month"],
};
function w10Measure(arg) {
  const { cards, view } = arg;
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
  const box = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) }; };
  const words = (root) => { const out = []; const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = tw.nextNode(); n; n = tw.nextNode()) { const el = n.parentElement; if (!el || !n.textContent.trim() || el.closest('svg, canvas, script, style, [aria-hidden="true"]') || !shown(el)) continue; out.push(n.textContent); } return out.join(" ").replace(/\s+/g, " ").trim(); };
  const drawn = {};
  for (const id of cards) { const el = document.querySelector(`[data-testid="${id}"][data-board-card]`); drawn[id] = el ? el.getAttribute("data-state") : null; }
  const faces = Array.from(document.querySelectorAll("[data-board-face]")).map((el) => ({ id: el.getAttribute("data-board-face"), text: words(el), basis: el.getAttribute("data-odds-basis"), expiry: el.getAttribute("data-odds-expiry"), end: el.closest("[data-board-end]")?.getAttribute("data-board-end") ?? null, odds: el.querySelectorAll('[data-odds="1"]').length }));
  const loose = Array.from(document.querySelectorAll('[data-board-card] [data-odds="1"]')).filter((el) => !el.closest("[data-board-face][data-odds-basis]")).length;
  const texts = [];
  for (const root of Array.from(document.querySelectorAll("[data-board-card]"))) for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
    if (el.ownerSVGElement || el.tagName === "svg") continue;
    const nodes = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (!nodes.length || !shown(el)) continue;
    const tops = new Set();
    for (const n of nodes) { const range = document.createRange(); range.selectNodeContents(n); for (const r of Array.from(range.getClientRects())) if (r.width > 1 && r.height > 1) tops.add(Math.round(r.top)); }
    texts.push({ text: nodes.map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim(), width: el.getBoundingClientRect().width, lines: tops.size, clipped: el.scrollWidth > el.clientWidth + 1 });
  }
  const frame = document.querySelector('[data-testid="models-week-frame"]');
  const btn = document.querySelector(`[data-testid="btn-horizon-${view}"]`);
  return {
    drawn, faces, loose, texts,
    board: frame?.getAttribute("data-board") ?? null, inside: frame?.getAttribute("data-board-inside") ?? null,
    main: box('[data-testid="models-board-top"] > [data-board-col="main"]'), side: box('[data-testid="models-board-top"] > [data-board-col="side"]'),
    top: box('[data-testid="models-board-top"]'), below: box('[data-testid="models-board-below"]'), rest: box('[data-testid="models-board-rest"]'), view: box('[data-testid="batcave-model-view"]'),
    periods: box(`[data-testid="${cards[cards.length - 1]}"]`),
    button: btn ? btn.textContent.replace(/\s+/g, " ").trim() : null,
    chartTitle: document.querySelector('[data-testid="models-chart-title"]')?.textContent?.trim() ?? null,
    chartH: Math.round(document.querySelector('[data-testid="batcave-chart"]')?.getBoundingClientRect().height ?? 0),
    bands: document.querySelectorAll('[data-testid^="batcave-chart-band-"]').length,
    weekCards: document.querySelectorAll("[data-week-card]").length,
    all: Array.from(document.querySelectorAll("[data-board-card]")).map((el) => words(el)).join(" "),
    overflowX: document.documentElement.scrollWidth - innerWidth,
  };
}
if (PARTS.has("W10")) for (const width of [390, 1024, 1920]) {
  const vp = { width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 };
  let ctx;
  try {
    const o = await w5Open(vp, base);
    ctx = o.ctx;
    const p = o.p;
    for (const [view, key] of Object.entries(W10_VIEWS)) {
      const cards = W10_KINDS.map((k) => `models-${key}-${k}`);
      const row = { width, view };
      try {
        await p.evaluate(() => window.scrollTo(0, 0));
        if (view !== "daily") await w2Click(p, `btn-horizon-${view}`);
        else { await w2Click(p, "btn-horizon-weekly"); await p.waitForTimeout(600); await w2Click(p, "btn-horizon-daily"); }
        await p.waitForFunction((ids) => ids.every((id) => { const el = document.querySelector(`[data-testid="${id}"][data-board-card]`); return !!el && el.getAttribute("data-state") !== "loading"; }), cards, { timeout: 180000 }).catch(() => {});
        await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
        await p.waitForTimeout(1500);
        const m = await p.evaluate(w10Measure, { cards, view });
        const missing = cards.filter((id) => m.drawn[id] == null);
        const unread = cards.filter((id) => m.drawn[id] === "loading" || m.drawn[id] === "unavailable");
        const wide = width >= 1024;
        const place = [];
        if (m.board !== view || m.inside !== "1") place.push(`frame board ${m.board}, inside ${m.inside}`);
        if (!m.main || !m.side || !m.view || !m.below || !m.rest || !m.periods) place.push("a box is missing");
        else {
          if (wide) {
            if (!(m.side.left >= m.main.right - 1)) place.push(`the side column is not beside the chart block (side left ${m.side.left}, block right ${m.main.right})`);
            if (!(Math.abs(m.side.top - m.main.top) <= 3)) place.push("the side column does not start level with the chart block");
            if (!(m.side.width >= 300 && m.side.width <= 340)) place.push(`the side column is ${m.side.width} px wide`);
          } else if (!(m.side.top >= m.main.bottom - 1)) place.push("the side cards are not under the chart block");
          // From 1024 px the strip sits under the chart block, in its column, inside the two-column part; on a phone last of the side cards, in their fold.
          if (wide ? !(m.below.top >= m.main.bottom - 1 && Math.abs(m.below.left - m.main.left) <= 1 && Math.abs(m.below.right - m.main.right) <= 1 && m.below.bottom <= m.top.bottom + 1) : !(m.below.top >= m.side.top && m.below.bottom <= m.side.bottom + 1 && m.side.bottom - m.below.bottom <= 24)) place.push(`the strip does not sit ${wide ? "under the chart block in its column" : "last of the side cards"}`);
          if (!(m.rest.top >= Math.max(m.top.bottom, m.below.bottom) - 1)) place.push("the lower sections do not follow the strip");
          if (!(m.periods.top >= m.view.bottom)) place.push("the periods card is not beneath the model");
        }
        if (m.weekCards) place.push(`${m.weekCards} week card(s) drawn on the ${view} view`);
        const starved = m.texts.filter((x) => isStarvedText(x.width, x.text) && (x.lines > 1 || x.clipped)).map((x) => `${Math.round(x.width)}px "${x.text.slice(0, 50)}"`);
        const faceWords = m.faces.map((f) => ({ id: f.id, words: wordCount(f.text), text: f.text }));
        const over = faceWords.filter((f) => f.words > CARD_WORD_BUDGET);
        const oddsBad = [];
        if (m.loose) oddsBad.push(`${m.loose} odds figure(s) outside a face that says how they are backed`);
        for (const f of m.faces.filter((x) => x.odds > 0)) {
          if (f.basis === "counted") { if (!/\bn=\d[\d,]*\b/.test(f.text)) oddsBad.push(`${f.id}: counted odds with no n`); }
          else if (f.basis === "option-priced") { if (!/option-priced/.test(f.text) || !/\b[A-Z][a-z]{2} \d{1,2}, \d{4}\b/.test(f.text)) oddsBad.push(`${f.id}: option-priced odds with no expiry date`); }
          else oddsBad.push(`${f.id}: odds with no backing named`);
        }
        // 0DTE (review of #382): every option-priced face reads the session's own expiry, never the next day's.
        if (view === "daily") for (const f of m.faces.filter((x) => x.basis === "option-priced")) if (!f.end || f.expiry !== f.end) oddsBad.push(`${f.id}: 0DTE odds for ${f.expiry}, the card's session is ${f.end}`);
        const oddsDates = view === "daily" ? m.faces.filter((x) => x.basis === "option-priced").map((f) => `${f.expiry}/${f.end}`) : [];
        const oddsFigures = m.faces.reduce((n, f) => n + f.odds, 0);
        // A view whose odds are not option-priced says so on its levels card (the demo's 3 Months view): no odds and no
        // bands are drawn then, and that is the honest state, not a fault.
        const oddsNotRead = /Odds not read: /.test(m.faces.find((f) => f.id === `models-${key}-levels`)?.text || "");
        const banned = W6_BANNED.test(m.all) ? m.all.match(W6_BANNED)[0] : null;
        const named = m.button === W10_WORD[view] && /^Model chart: /.test(m.chartTitle || "") && /\d{4}/.test(m.chartTitle || "") && (view !== "daily" || /0DTE/.test(m.chartTitle || ""));
        const copied = await w5Copy(p);
        const aiTitles = W10_TITLES[view].map((t) => `${t} (${W10_WORD[view]} board)`);
        const aiMissing = aiTitles.filter((t) => !copied.includes(`## ${t}`));
        const aiPart = copied.split(/\n(?=## )/).filter((x) => aiTitles.some((t) => x.startsWith(`## ${t}`))).join("\n");
        const aiBanned = W6_BANNED.test(aiPart) ? aiPart.match(W6_BANNED)[0] : null;
        // The chart on its own, scrolled into view first (a full-page picture can leave a section far down the page undrawn).
        const block = p.locator('[data-testid="batcave-chart-block"]').first();
        await block.scrollIntoViewIfNeeded().catch(() => {});
        await p.waitForTimeout(600);
        await shoot(p, block, `${OUT}/41-models-${key}-chart-${width}.png`).catch(() => {});
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.screenshot({ path: `${OUT}/41-models-${key}-${width}.png`, fullPage: true }).catch(() => {});
        writeFileSync(`${OUT}/41-models-${key}-ai-${width}.txt`, aiPart);
        const ok = missing.length === 0 && unread.length === 0 && place.length === 0 && m.overflowX <= 0 && starved.length === 0 && over.length === 0 && oddsBad.length === 0 && (oddsFigures > 0 || oddsNotRead) && !banned && named && (m.bands >= 1 || oddsNotRead) && aiMissing.length === 0 && !aiBanned;
        Object.assign(row, { drawn: m.drawn, place, starved, faceWords, oddsBad, oddsFigures, banned, aiMissing, button: m.button, chartTitle: m.chartTitle, chartH: m.chartH, bands: m.bands, boxes: { view: m.view, main: m.main, side: m.side, below: m.below, rest: m.rest, periods: m.periods }, overflowX: m.overflowX });
        console.log(`${ok ? "PASS" : "FAIL"} models ${key} board at ${width}px: ${cards.length - missing.length} of ${cards.length} cards drawn${unread.length ? ` (not read: ${unread.join(", ")})` : ""}; ${wide ? "side column beside the chart block" : "side cards under the chart block"} ${place.length === 0}${place.length ? ` ${JSON.stringify(place)}` : ""}; overflowX ${m.overflowX}; starved ${starved.length}; faces ${faceWords.length}, most ${Math.max(0, ...faceWords.map((f) => f.words))} words (budget ${CARD_WORD_BUDGET}), over ${over.length}; odds figures ${oddsFigures}, unbacked ${oddsBad.length}${view === "daily" ? `, 0DTE odds date = session date ${oddsDates.length ? oddsDates.join(" ") : "(no option-priced face)"}` : ""}; banned ${banned ?? "none"}; button "${m.button}", chart title "${m.chartTitle}" (chart ${m.chartH} px tall, ${m.bands} option-priced band(s)${oddsNotRead ? "; the view's odds are not option-priced, said on its levels card" : ""}); Copy for AI blocks ${aiTitles.length - aiMissing.length} of ${aiTitles.length}${aiBanned ? `, banned ${aiBanned}` : ""}`);
        for (const f of faceWords) console.log(`  ${f.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(f.words).padStart(3)} words [${f.id}] ${f.text.slice(0, 240)}`);
        for (const x of [...starved, ...oddsBad].slice(0, 10)) console.log(`  problem: ${x}`);
        if (!ok) failed = true;
        // Copy image: the 16:9 card and the full picture of this view.
        const shot = await shareImageTake(p, "copy", `${OUT}/41-models-${key}-image-${width}.png`);
        const full = await shareImageTake(p, "full", `${OUT}/41-models-${key}-image-full-${width}.png`);
        const extra = { horizon: (all) => (view === "daily" ? /0DTE · [A-Z][a-z]+, [A-Z][a-z]+ \d{1,2}, \d{4}/ : new RegExp(`${W10_WORD[view]} · [A-Z][a-z]{2} \\d{1,2}, \\d{4} to [A-Z][a-z]{2} \\d{1,2}, \\d{4}`)).test(all) };
        const j1 = shareImageJudge(shot, [2400, 1350], width, extra), j2 = shareImageJudge(full, [4000, 2600], width, extra);
        const imgOk = j1.ok && j2.ok;
        Object.assign(row, { image: j1.row, imageFull: j2.row });
        console.log(`${imgOk ? "PASS" : "FAIL"} models ${key} image at ${width}px: card ${j1.line}; full picture ${j2.line}`);
        for (const t of [...j1.bad, ...j2.bad].slice(0, 12)) console.log(`  image: ${t}`);
        if (!imgOk) failed = true;
      } catch (e) { failed = true; console.log(`FAIL models ${key} board at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); }
      w10Rows[`${key}-${width}`] = row;
    }
    // Copy image follows the view (owner, Monday, December 14, 2026, 1:43 AM ET: "when copy of image from models on 3 month
    // the output is only week"): each view in turn, the picture's own text read back, its horizon line and its chart's
    // title naming that view with its dates; no button on the years zoom; on SPY the button says SPX only and makes nothing.
    if (width !== 1920) {
      const want = {
        daily: { head: /^0DTE · [A-Z][a-z]+, [A-Z][a-z]+ \d{1,2}, \d{4}$/, chart: /^(Today|Next session [A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2}, \d{4})$/, file: "batcave-spx-today-", word: "0DTE" },
        weekly: { head: /^Week of [A-Z][a-z]{2} \d{1,2}(, \d{4})?–([A-Z][a-z]{2} )?\d{1,2}, \d{4}$/, chart: /^Week to [A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2}, \d{4}$/, file: "batcave-spx-week-", word: "Week" },
        monthly: { head: /^Month · [A-Z][a-z]{2} \d{1,2}, \d{4} to [A-Z][a-z]{2} \d{1,2}, \d{4}$/, chart: /^Month to [A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2}, \d{4}$/, file: "batcave-spx-month-", word: "Month" },
        quarterly: { head: /^3 Months · [A-Z][a-z]{2} \d{1,2}, \d{4} to [A-Z][a-z]{2} \d{1,2}, \d{4}$/, chart: /^3 months to [A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2}, \d{4}$/, file: "batcave-spx-quarter-", word: "3 Months" },
      };
      const bad = [];
      const seen = {};
      try {
        for (const [view, w] of Object.entries(want)) {
          await p.evaluate(() => window.scrollTo(0, 0));
          await w2Click(p, `btn-horizon-${view}`);
          await p.waitForFunction((v) => document.querySelector('[data-testid="models-week-image"]')?.getAttribute("data-view") === v, view, { timeout: 20000 }).catch(() => {});
          const label = ((await p.locator('[data-testid="models-week-image-copy"]').first().textContent().catch(() => "")) || "").trim();
          if (label !== `Copy ${w.word} image`) bad.push(`${view}: button says "${label}"`);
          const t = await shareImageTake(p, "copy", `${OUT}/41-models-follow-${view}-${width}.png`);
          const texts = (t.img?.texts ?? []).map((x) => x.text);
          const head = texts.find((x) => w.head.test(x)) ?? null, chart = texts.find((x) => w.chart.test(x)) ?? null;
          seen[view] = { head, chart, file: t.img?.file ?? null };
          if (!head) bad.push(`${view}: no horizon line naming the view (texts start ${JSON.stringify(texts.slice(0, 6))})`);
          if (!chart) bad.push(`${view}: the chart's title does not name the view`);
          if (!(t.img?.file ?? "").startsWith(w.file)) bad.push(`${view}: file ${t.img?.file}`);
        }
        await w2Click(p, "btn-horizon-years");
        await p.waitForTimeout(800);
        const yearsBtn = await p.locator('[data-testid="models-week-image-copy"]').count();
        if (yearsBtn) bad.push("the years zoom shows a Copy image button");
        await w2Click(p, "btn-horizon-quarterly");
        await w2Click(p, "btn-symbol-SPY");
        await p.waitForTimeout(800);
        const spy = await p.evaluate(() => { const b = document.querySelector('[data-testid="models-week-image-copy"]'); return b ? { text: b.textContent.trim(), disabled: b.disabled } : null; });
        if (!spy || !spy.disabled || spy.text !== "Copy image: SPX only") bad.push(`SPY: button ${JSON.stringify(spy)}`);
        await w2Click(p, "btn-symbol-SPX");
        Object.assign(w10Rows, { [`follow-${width}`]: { seen, yearsBtn, spy, bad } });
      } catch (e) { bad.push(String((e && e.message) || e).split("\n")[0]); }
      console.log(`${bad.length ? "FAIL" : "PASS"} models copy image follows the view at ${width}px: ${Object.entries(seen).map(([v, x]) => `${v} "${x.head}" / "${x.chart}"`).join("; ")}; years zoom: no button; SPY: says SPX only${bad.length ? `; problems ${JSON.stringify(bad)}` : ""}`);
      if (bad.length) failed = true;
    }
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL models horizons at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}
if (PARTS.has("W10")) writeFileSync(`${OUT}/41-models-horizons.json`, JSON.stringify(w10Rows, (k, v) => (k === "url" ? undefined : v), 1));
// ── Part W7: Customize on the Heatseeker tab (HMDI-3 part 4, docs/HMDI_FRAMEWORK.md section 4) ───────────────────
// The Heatseeker tab split into registered cards in its WidgetStack, at 390, 1024 and 1920 px on the sample edition:
//   1. the default as before: the card order; the tab's sections measured against the base build (BASE_DEMO, origin/main)
//      at the same width once the map has loaded and the sizes hold still, as Parts W3 and W5 do: each section's left,
//      width and height, its gap to the section before, and the span from the first to the last, each under 0.5 px of
//      difference; how far the tab sits lower under the new Customize row is reported; no sideways scroll;
//   2. state kept over a Customize round trip: the picked expiry, "all strikes" on the heatmap, the strike box's scroll
//      position, the live section open, the tracker's sort and its sideways scroll, and the same card elements;
//   3. Customize: the tab swipe off; move, collapse (the heatmap not mounted anywhere), hide (offered again in the add
//      list) and reset, each seen; "demo: not saved"; the stack's own controls 44 px under 1024 px and their text 13 px
//      from 1024 px, words within CARD_WORD_BUDGET and no banned word; one order at every width; no sideways scroll;
//   4. Copy for AI after Done: the cards drawn read live, the collapsed heatmap and the hidden path named under "Not
//      read on this screen", no read of the collapsed card copied;
//   5. the map not asked while no map card is drawn: with every card that reads it collapsed, a ticker change makes 0
//      /api/heatseeker requests; after Reset the same ticker is read;
//   6. Add to a board: a Heatseeker card onto a Workspace board (a new one, Confluence, Flow), opened there, showing data
//      for the board's ticker with its one line.
// SCAN_OUT/37-customize-heatseeker-*.
const W7_DEFAULTS = ["heat-header", "heat-grid", "heat-odds", "heat-bands", "depth-skew-flow", "odte-tracker", "heat-profile", "heat-sticky", "odte-forward"];
const W7_MAP = ["heat-header", "heat-grid", "heat-bands", "depth-skew-flow", "heat-profile", "heat-sticky"];
// The tab's sections in reading order (the base build has no stack).
const W7_ANCHORS = [
  ["copy", '[data-testid="ai-context-copy-heatseeker"]'],
  ["ticker", '[data-testid="heatseeker-ticker-picker"]'],
  ["expiry", '[data-testid="heatseeker-expiry-picker"]'],
  ["header", '[data-testid="heatseeker-header"]'],
  ["grid", '[data-testid="heatseeker-grid-card"]'],
  ["odds", '[data-testid="level-odds-card"]'],
  ["bands", '[data-testid="quick-details-heat-levels"]'],
  ["live", '[data-testid="quick-details-heat-live"]'],
  ["curves", '[data-testid="quick-details-heat-profiles"]'],
  ["path", '[data-testid="quick-details-heat-forward"]'],
];
const w7Rows = {};
// Runs in the page: each section's box in page coordinates, unrounded to the hundredth of a px.
function w7Measure(anchors) {
  const boxes = {};
  for (const [k, sel] of anchors) {
    const el = document.querySelector(sel);
    if (!el) { boxes[k] = null; continue; }
    const r = el.getBoundingClientRect();
    const c = (v) => Math.round(v * 100) / 100;
    boxes[k] = { top: c(r.top + scrollY), left: c(r.left), width: c(r.width), height: c(r.height) };
    // The set chips the card holds (R-X1, #391), each with the row it can take: the pill as drawn and the gap of the line it
    // wraps on. Used only against a base build whose card holds none (chipRoom).
    boxes[k].chips = Array.from(el.querySelectorAll("button[data-level-set][data-taken-at]")).filter((x) => x.getClientRects().length).map((x) => { let q = x.parentElement; while (q && q !== el && getComputedStyle(q).flexWrap !== "wrap") q = q.parentElement; return c((x.firstElementChild ?? x).getBoundingClientRect().height + (q && q !== el ? parseFloat(getComputedStyle(q).rowGap) || 0 : 0)); });
  }
  // Each strike row of the grid: its height, and its level chip (the Strike cell's second element) if any, with whether
  // the chip wraps onto two lines (main's chip has no nowrap in its 92 px column).
  const heatRows = Array.from(document.querySelectorAll('[data-testid^="row-heatmap-"]')).map((row) => {
    const chip = row.firstElementChild ? row.firstElementChild.children[1] || null : null;
    return { strike: row.getAttribute("data-testid"), h: Math.round(row.getBoundingClientRect().height * 100) / 100, chip: !!chip, wraps: chip ? chip.getClientRects().length > 1 || chip.getBoundingClientRect().height > 24 : false };
  });
  // The strike grid's scroll box (it stops at 70% of the window): what it holds and what it shows.
  const gb = document.querySelector('[data-testid="heatseeker-grid-box"]');
  const gridBox = gb ? { holds: gb.scrollHeight, shows: gb.clientHeight } : null;
  return { boxes, heatRows, gridBox, overflowX: document.documentElement.scrollWidth - innerWidth, rows: heatRows.length };
}
async function w7Open(vp, url, setup = null) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: url }).catch(() => {});
  // The tracker streaming at any time of day (the same sample on the base build and on head).
  await routeLiveTracker(ctx, { radius: 20 });
  if (setup) await setup(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(45000);
  await p.goto(`${url}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "heatseeker");
  await p.locator('[data-testid="heatseeker-header"]').first().waitFor({ timeout: 60000 });
  // Settled: the strike grid's second pass done (every row mounted).
  await p.waitForFunction(() => document.querySelectorAll('[data-testid^="row-heatmap-"]').length > 0 && !document.querySelector('[data-testid="heatseeker-rows-pending"]'), null, { timeout: 30000 }).catch(() => {});
  await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(2500);
  // The sections' sizes still for two reads in a row.
  // Web fonts loaded before anything is measured, on the base build and on head alike (a fallback font wraps differently).
  await p.evaluate(() => document.fonts.ready.then(() => document.fonts.status)).catch(() => {});
  let prev = "";
  for (let k = 0; k < 15; k++) {
    const cur = JSON.stringify((await p.evaluate(w7Measure, W7_ANCHORS).catch(() => ({ boxes: {} }))).boxes);
    if (cur === prev) break;
    prev = cur;
    await p.waitForTimeout(1000);
  }
  return { ctx, p };
}
// Head against the base build: each section's left, width and height, its gap to the section before, and the span from
// the first section's top to the last one's bottom. Differences are taken on the unrounded boxes; each must be under 0.5 px.
// The strike grid's card is checked row by row against the base build (review of #380): R-W12 (owner review
// 2026-12-20) names saved levels in plain words on their strike rows, on one line in a 150 px Strike column. Main's
// chip has no nowrap in its 92 px column, so a two-word name wraps to two lines there and its row is taller. A row
// without a chip must match main exactly; a row with a chip may only be shorter, and only where main's chip wraps.
// The card may differ by what those rows take off the scroll box as shown, and nothing more: a grid taller than its box
// (70% of the window) keeps its height when its rows get shorter, until they no longer fill it. Every other section and
// the gaps stay strict.
const w7Notes = [];
// A strike row's height (Heatseeker.tsx HEAT_ROW_PX: a 24 px cell, 2 px either side, a 1 px rule), one whose level name is
// on its own line under the strike (narrow cards), and the most one more row of controls above the grid takes.
const W7_ROW = 29, W7_ROW_NAMED = 58, W7_GRID_HEAD = 40;
const w7RowsAreNew = (hRows, bRows) => hRows.length > 0 && bRows.length > 0 && Math.min(...hRows.map((r) => r.h)) < Math.min(...bRows.map((r) => r.h)) - 0.5;
// A card this tab gained (master list H4, the level odds): while the base build does not draw it, it takes exactly its own
// height and one stack gap, and every section after it is held as if it were not there. Drawn by both: compared like any.
const W7_NEW = new Set(["odds"]);
function w7Compare(h, bs, hRows = [], bRows = [], bBox = null, hBox = null) {
  const diffs = [];
  let max = 0;
  let gridDelta = 0, chipDelta = 0;
  let ph = null, pb = null, fh = null, fb = null;
  let added = null;
  const f = (v) => Math.round(v * 100) / 100;
  const note = (k, what, before, now) => { const d = Math.abs(now - before); max = Math.max(max, d); if (d >= 0.5) diffs.push(`${k}: ${what} ${f(before)} before, ${f(now)} now`); };
  for (const [k] of W7_ANCHORS) {
    const x = h[k], y = bs[k];
    if (x && !y && W7_NEW.has(k) && ph) {
      const grid = h.grid;
      if (grid) { note(k, "left", grid.left, x.left); note(k, "width", grid.width, x.width); }
      const gap = x.top - (ph.top + ph.height);
      added = { gap, height: x.height };
      w7Notes.push(`${k}: a new card, ${f(x.height)} px tall, ${f(gap)} px under the one before it`);
      ph = x;
      continue;
    }
    if (!x || !y) { if (!!x !== !!y) diffs.push(`${k}: ${x ? "drawn only on head" : "missing on head"}`); continue; }
    note(k, "left", y.left, x.left); note(k, "width", y.width, x.width);
    if (k === "grid" && w7RowsAreNew(hRows, bRows)) {
      // The shorter rows (feat/heat-workspace), against a base build with the tall ones. Every row is held to its own
      // height, not to the base's: W7_ROW, or a named row on a narrow card with its name on a line of its own. The card
      // may differ by its scroll box as shown and by what stands above it (one more row of controls, W7_GRID_HEAD), and
      // by nothing else. Once both builds have the short rows this branch is never entered and the strict one below holds.
      for (const r of hRows) if (!(Math.abs(r.h - W7_ROW) < 0.5 || (r.chip && r.h > W7_ROW && r.h <= W7_ROW_NAMED))) diffs.push(`grid row ${r.strike}: height ${f(r.h)}, meant to be ${W7_ROW}${r.chip ? ` to ${W7_ROW_NAMED} with its level name` : ""}`);
      const box = hBox && bBox ? hBox.shows - bBox.shows : 0, head = x.height - y.height - box;
      const most = x.width < 640 ? W7_GRID_HEAD : 1; // CI, 2026-12-28: 0 to 0.5 px at 1024 and 1920
      // No strike the base build shows may be missing here (more are fine: a strike a level is named on is always kept).
      // In the session the sample's price moves between the two reads and with it the ends of the strike window, so up to
      // three may leave past either end; one missing between the strikes still shown fails, whatever the hour.
      const no = (r) => Number(String(r.strike).replace(/\D/g, "")), kept = new Set(hRows.map((r) => r.strike)), lo = Math.min(...hRows.map(no)), hi = Math.max(...hRows.map(no));
      const gone = bRows.filter((r) => !kept.has(r.strike)), inside = gone.filter((r) => no(r) > lo && no(r) < hi), lost = (gone.length > 3 ? gone : inside).map((r) => r.strike);
      if (lost.length) diffs.push(`grid: ${lost.length} strike row(s) lost: ${lost.slice(0, 5).join(", ")}`);
      if (!hBox || !bBox) diffs.push("grid: its scroll box was not measured");
      if (head < -0.5 || head > most + 0.5) diffs.push(`grid: ${f(head)} px more above and below its box than before (0 to ${most} meant)`);
      gridDelta = x.height - y.height;
      w7Notes.push(`grid: rows ${W7_ROW} px (${bRows[0]?.h} before), ${hRows.length} strikes (${bRows.length} before); its box ${f(box)} px and its controls ${f(head)} px different`);
    } else if (k === "grid") {
      // Row by row: what the chip rows may take off, and any row that differs without leave.
      let allowed = 0;
      const byStrike = new Map(bRows.map((r) => [r.strike, r]));
      for (const r of hRows) {
        const o = byStrike.get(r.strike);
        if (!o) continue;
        const d = r.h - o.h;
        if (Math.abs(d) < 0.5) continue;
        if (o.chip && o.wraps && d < 0) { allowed += d; w7Notes.push(`${r.strike}: ${f(o.h)} px before (its level name on two lines), ${f(r.h)} now (one line)`); }
        else diffs.push(`grid row ${r.strike}: height ${f(o.h)} before, ${f(r.h)} now${o.chip ? (o.wraps ? " (taller)" : " (its chip on one line before)") : " (no level chip)"}`);
      }
      if (hRows.length !== bRows.length) diffs.push(`grid: ${bRows.length} strike rows before, ${hRows.length} now`);
      // Exact, not a margin: main's rows overfill the box by (holds - shows) px, and only what goes past that shows.
      if (bBox && bBox.holds > bBox.shows) allowed = Math.min(0, allowed + (bBox.holds - bBox.shows));
      gridDelta = allowed;
      note(k, "height less what the chip rows took off", y.height, x.height - allowed);
    } else {
      // The header's set chip: its own row as measured, only against a base without it.
      const d = x.height - y.height, room = k === "header" ? chipRoom(x, y) : 0;
      if (room && d >= 0.5 && d <= room) { chipDelta += d; w7Notes.push(`header: ${f(d)} px taller, inside its set chip's own row (${f(room)} px as measured)`); }
      else note(k, "height", y.height, x.height);
    }
    if (ph && pb) note(k, "gap to the section before", y.top - (pb.top + pb.height), x.top - (ph.top + ph.height));
    // The new card's own gap is the stack's, the one the section after it has in both builds.
    if (added && !added.checked) { added.checked = true; if (pb) note("odds", "gap to the section before", y.top - (pb.top + pb.height), added.gap); }
    if (!fh) { fh = x; fb = y; }
    ph = x; pb = y;
  }
  const spanH = fh && ph ? ph.top + ph.height - fh.top : null, spanB = fb && pb ? pb.top + pb.height - fb.top : null;
  const span = spanH != null && spanB != null ? f(Math.abs(spanH - gridDelta - chipDelta - (added ? added.gap + added.height : 0) - spanB)) : null;
  if (span != null && span >= 0.5) diffs.push(`span from the first section to the last: ${f(spanB)} before, ${f(spanH)} now (${f(gridDelta)} px of it the strike grid)`);
  // Not compared: how far the whole tab moved down under the Customize row.
  const shift = h.copy && bs.copy ? f(h.copy.top - bs.copy.top) : null;
  return { diffs, max: f(max), span, shift };
}
async function w7Copy(p) {
  const btn = p.locator('[data-testid="ai-context-copy-heatseeker"]').first();
  await btn.scrollIntoViewIfNeeded().catch(() => {});
  await btn.click({ timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(800);
  return p.evaluate(() => document.querySelector('[data-testid="ai-context-copy-heatseeker"]')?.getAttribute("data-ai-copied") || "").catch(() => "");
}
// A stack control that may sit below the fold: brought into view, then clicked.
async function w7Click(p, testid) {
  await p.locator(`[data-testid="${testid}"]`).first().scrollIntoViewIfNeeded().catch(() => {});
  await w2Click(p, testid);
}
// Runs in the page: the state a Customize round trip must keep.
function w7State() {
  const grid = document.querySelector('[data-testid="heatseeker-grid-box"]');
  const tracker = document.querySelector('[data-card="heat-tracker"] .hscroll-contain');
  const sort = document.querySelector('[data-testid="sort-odte-strike"] svg');
  return {
    expiry: document.querySelector('[data-testid="heatseeker-expiry"]')?.getAttribute("title") ?? null,
    strikes: document.querySelector('[data-testid="toggle-hide-zero-vol"]')?.textContent?.trim() ?? null,
    gridTop: grid ? Math.round(grid.scrollTop) : null,
    live: document.querySelector('[data-testid="quick-details-heat-live"]')?.getAttribute("data-open") ?? null,
    sort: sort ? String(sort.getAttribute("class") || "").split(/\s+/).filter((c) => /^lucide-(arrow|chevrons)/.test(c)).join(" ") : null,
    trackerLeft: tracker ? Math.round(tracker.scrollLeft) : null,
    trackerRows: document.querySelectorAll('[data-testid^="row-odte-"]').length,
  };
}
if (PARTS.has("W7")) for (const width of [390, 1024, 1920]) {
  const label = `customize heatseeker at ${width}px`;
  const vp = { width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 };
  let ctx;
  try {
    // 1. The default: the base build's Heatseeker tab at this width first (before), then the head's (now).
    let before = null, baseW = 0;
    if (process.env.BASE_DEMO) {
      const o = await w7Open(vp, process.env.BASE_DEMO);
      before = await evenDigits(o.p, () => o.p.evaluate(w7Measure, W7_ANCHORS)).catch(() => null);
      cmpDiagStore.set(`w7-${width}`, await evenDigits(o.p, () => o.p.evaluate(cmpDiag, W7_ANCHORS)).catch(cmpDiagFailed));
      baseW = await pageWidth(o.p);
      await o.p.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
      await o.p.screenshot({ path: `${OUT}/37-customize-heatseeker-${width}-before.png`, fullPage: true }).catch(() => {});
      await closeCtx(o.ctx);
    }
    const reqs = [];
    const o = await w7Open(vp, base, async (c) => {
      c.on("request", (q) => { try { const u = new URL(q.url()); if (u.pathname === "/api/heatseeker") reqs.push({ symbol: u.searchParams.get("symbol"), at: Date.now() }); } catch { /* not a URL */ } });
    });
    ctx = o.ctx;
    const p = o.p;
    const row = { width };
    const now = await evenDigits(p, () => p.evaluate(w7Measure, W7_ANCHORS));
    const nowDiag = await evenDigits(p, () => p.evaluate(cmpDiag, W7_ANCHORS)).catch(cmpDiagFailed);
    const d = await w2State(p, "heatseeker");
    // The level bands' section is drawn only when the read has bands: it is compared when either build draws it.
    const missing = W7_ANCHORS.filter(([k]) => !now.boxes[k] && k !== "bands").map(([k]) => k);
    const wideNew = wideTierIsNew(`customize heatseeker at ${width}px`, width, baseW, await pageWidth(p));
    w7Notes.length = 0;
    const cmp = before && !wideNew ? w7Compare(now.boxes, before.boxes, now.heatRows, before.heatRows, before.gridBox, now.gridBox) : { diffs: [], max: null, span: null, shift: null };
    for (const x of w7Notes) console.log(`NOTE customize heatseeker at ${width}px: ${x}`);
    if (cmp.diffs.length) cmpDiagPrint(`W7 heatseeker at ${width}px`, cmpDiagStore.get(`w7-${width}`), nowDiag);
    Object.assign(row, { order: d.order, before: before?.boxes ?? null, now: now.boxes, diffs: cmp.diffs, maxPx: cmp.max, spanPx: cmp.span, shift: cmp.shift });
    // In CI the base build is served for this part (the before); a run without it cannot say the default is unchanged.
    const baseOk = !!before || !process.env.CI;
    const defOk = d.order.join(",") === W7_DEFAULTS.join(",") && d.collapsed.length === 0 && !d.editing && now.overflowX <= 0 && !d.mainNoSwipe && missing.length === 0 && cmp.diffs.length === 0 && baseOk;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/37-customize-heatseeker-${width}-default.png`, fullPage: true }).catch(() => {});

    // 2. State over a Customize round trip. The expiry first (a new expiry is a new read, which draws the cards again).
    const firstExpiry = (await p.evaluate(w7State)).expiry;
    const other = await p.evaluate(() => { const s = document.querySelector('[data-testid="select-expiry-custom"]'); return s ? Array.from(s.options).map((x) => x.value).filter(Boolean) : []; });
    let picked = null;
    for (const v of other.slice(1, 4)) {
      await p.locator('[data-testid="select-expiry-custom"]').selectOption(v).catch(() => {});
      const okNow = await p.waitForFunction((was) => { const t = document.querySelector('[data-testid="heatseeker-expiry"]')?.getAttribute("title"); return !!t && t !== was && document.querySelectorAll('[data-testid^="row-heatmap-"]').length > 0; }, firstExpiry, { timeout: 15000 }).then(() => true).catch(() => false);
      if (okNow) { picked = v; break; }
    }
    // None of them drew a map (the sample chain holds one usable expiry): back to the nearest, and said so below.
    if (!picked && other.length > 1) { await w2Click(p, "btn-expiry-auto").catch(() => {}); await p.waitForFunction(() => document.querySelectorAll('[data-testid^="row-heatmap-"]').length > 0, null, { timeout: 20000 }).catch(() => {}); }
    await p.waitForTimeout(1500);
    await w7Click(p, "toggle-hide-zero-vol");
    await p.evaluate(() => { const g = document.querySelector('[data-testid="heatseeker-grid-box"]'); if (g) g.scrollTop = Math.min(140, g.scrollHeight - g.clientHeight); });
    await w7Click(p, "quick-details-toggle-heat-live");
    await p.locator('[data-card="heat-tracker"]').first().scrollIntoViewIfNeeded().catch(() => {});
    await p.locator('[data-testid^="row-odte-"]').first().waitFor({ timeout: 20000 }).catch(() => {});
    await p.locator('[data-testid="depth-skew-flow"]').first().waitFor({ timeout: 20000 }).catch(() => {});
    await w7Click(p, "sort-odte-strike").catch(() => {});
    await p.evaluate(() => { const t = document.querySelector('[data-card="heat-tracker"] .hscroll-contain'); if (t) t.scrollLeft = Math.min(120, t.scrollWidth - t.clientWidth); });
    await p.waitForTimeout(800);
    const MARKS = ['[data-testid="heatseeker-header"]', '[data-testid="heatseeker-grid-card"]', '[data-testid="heatseeker-grid-box"]', '[data-testid="depth-skew-flow"]', '[data-card="heat-tracker"]', '[data-testid="quick-details-heat-live"]', '[data-testid="quick-details-heat-forward"]'];
    const marked = await p.evaluate((sels) => sels.map((s) => { const el = document.querySelector(s); if (el) el.__w7mark = 1; return !!el; }), MARKS);
    const s0 = await p.evaluate(w7State);
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "widgets-toggle-heatseeker");
    await p.waitForTimeout(800);
    const midEditing = (await w2State(p, "heatseeker")).editing;
    await w2Click(p, "widgets-toggle-heatseeker");
    await p.waitForTimeout(800);
    const s1 = await p.evaluate(w7State);
    const keptMarks = await p.evaluate((sels) => sels.map((s) => { const el = document.querySelector(s); return !!el && el.__w7mark === 1; }), MARKS);
    const keepBad = [];
    MARKS.forEach((s, i) => { if (!marked[i]) keepBad.push(`not found before: ${s}`); else if (!keptMarks[i]) keepBad.push(`drawn again: ${s}`); });
    if (!midEditing) keepBad.push("Customize did not open");
    if (other.length > 1 && !picked) keepBad.push("no other expiry could be picked");
    if (s1.expiry !== s0.expiry || (picked && s1.expiry === firstExpiry)) keepBad.push(`expiry ${s0.expiry} then ${s1.expiry}`);
    if (!/^all strikes/.test(s0.strikes || "") || s1.strikes !== s0.strikes) keepBad.push(`strike filter "${s0.strikes}" then "${s1.strikes}"`);
    if (s0.gridTop == null || Math.abs(s1.gridTop - s0.gridTop) > 1) keepBad.push(`strike box scroll ${s0.gridTop} then ${s1.gridTop}`);
    if (s0.live !== "1" || s1.live !== "1") keepBad.push("the live section closed");
    if (!/lucide-arrow/.test(s0.sort || "") || s1.sort !== s0.sort) keepBad.push(`tracker sort "${s0.sort}" then "${s1.sort}"`);
    if (s0.trackerLeft == null || Math.abs(s1.trackerLeft - s0.trackerLeft) > 1) keepBad.push(`tracker sideways scroll ${s0.trackerLeft} then ${s1.trackerLeft}`);
    if (s0.trackerRows === 0 || s1.trackerRows !== s0.trackerRows) keepBad.push(`tracker rows ${s0.trackerRows} then ${s1.trackerRows}`);
    const keepOk = keepBad.length === 0;
    console.log(`${keepOk ? "PASS" : "FAIL"} customize heatseeker keeps card state at ${width}px: after Customize on and Done, the same ${keptMarks.filter(Boolean).length} of ${MARKS.length} card elements; expiry ${picked ? `picked (${s1.expiry})` : "one in the sample chain"}, "${s1.strikes}", strike box scroll ${s1.gridTop} px, live section open ${s1.live === "1"}, tracker sort ${s1.sort} with ${s1.trackerRows} rows, tracker sideways scroll ${s1.trackerLeft} px${keepBad.length ? `; problems ${JSON.stringify(keepBad)}` : ""}`);
    if (!keepOk) failed = true;
    // Back to the default: the live section closed, the nearest expiry.
    await w7Click(p, "quick-details-toggle-heat-live");
    await p.evaluate(() => window.scrollTo(0, 0));
    if (picked) { await w2Click(p, "btn-expiry-auto"); await p.waitForFunction((was) => document.querySelector('[data-testid="heatseeker-expiry"]')?.getAttribute("title") === was && document.querySelectorAll('[data-testid^="row-heatmap-"]').length > 0, firstExpiry, { timeout: 20000 }).catch(() => {}); }

    // 3. Customize: the swipe off, the controls' sizes and words.
    await w2Click(p, "widgets-toggle-heatseeker");
    const e0 = await w2State(p, "heatseeker");
    const c0 = await w2Controls(p, "heatseeker");
    const swipeOff = e0.editing && e0.rootNoSwipe && e0.mainNoSwipe;
    // Move the header card down: the heatmap leads, the header after it.
    await w7Click(p, "widget-down-heat-header");
    const m = await w2State(p, "heatseeker");
    const moved = m.order[0] === "heat-grid" && m.order[1] === "heat-header" && m.order.length === W7_DEFAULTS.length;
    let sameOrder = null;
    if (width === 1024) {
      const at = {};
      for (const w of [390, 1920]) { await p.setViewportSize({ width: w, height: w < 1024 ? 844 : 1080 }); await p.waitForTimeout(900); at[w] = (await w2State(p, "heatseeker")).order.join(","); }
      await p.setViewportSize(vp); await p.waitForTimeout(700);
      sameOrder = at[390] === m.order.join(",") && at[1920] === m.order.join(",");
      row.orderAcrossClasses = at;
    }
    // Collapse the heatmap: its card is not mounted anywhere on the tab (no strike row is drawn).
    await w7Click(p, "widget-collapse-heat-grid");
    const c = await w2State(p, "heatseeker");
    const gridLeft = await p.evaluate(() => ({ cards: document.querySelectorAll('[data-testid="heatseeker-grid-card"]').length, rows: document.querySelectorAll('[data-testid^="row-heatmap-"]').length, header: document.querySelectorAll('[data-testid="heatseeker-header"]').length }));
    const collapsedOk = c.collapsed.includes("heat-grid") && gridLeft.cards === 0 && gridLeft.rows === 0 && gridLeft.header === 1;
    // Hide the path to the close: off the stack, offered in the add list.
    await w7Click(p, "widget-hide-odte-forward");
    const h = await w2State(p, "heatseeker");
    const pathGone = await p.evaluate(() => !document.querySelector('[data-testid="quick-details-heat-forward"]'));
    await w7Click(p, "widgets-add-heatseeker");
    const offered = await p.locator('[data-testid="widget-add-odte-forward"]').count();
    const c1 = await w2Controls(p, "heatseeker");
    const hidOk = !h.order.includes("odte-forward") && h.order.length === W7_DEFAULTS.length - 1 && offered === 1 && pathGone;
    const saveText = h.save;
    const midOverflow = (await w2State(p, "heatseeker")).overflowX;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/37-customize-heatseeker-${width}-editing.png`, fullPage: true }).catch(() => {});
    // Done: the collapsed card is its header with an Expand button; the swipe is back.
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "widgets-toggle-heatseeker");
    const done = await w2State(p, "heatseeker");
    const head = await p.evaluate(() => {
      const el = document.querySelector('[data-testid="widget-collapsed-heat-grid"]'), btn = document.querySelector('[data-testid="widget-expand-heat-grid"]');
      if (!el || !btn) return null;
      const r = btn.getBoundingClientRect();
      return { text: el.textContent.replace(/\s+/g, " ").trim(), btnW: Math.round(r.width), btnH: Math.round(r.height) };
    });
    const c2 = await w2Controls(p, "heatseeker");
    await p.screenshot({ path: `${OUT}/37-customize-heatseeker-${width}-collapsed.png`, fullPage: false }).catch(() => {});
    const headOk = !!head && (width >= 1024 || (head.btnH >= 44 && head.btnW >= 44)) && !done.editing && !done.mainNoSwipe && !done.rootNoSwipe;
    // 4. Copy for AI now: the cards drawn, read live, and the collapsed and hidden cards named.
    const copied = await w7Copy(p);
    const notRead = (copied.split("## Not read on this screen")[1] || "");
    const aiBad = [];
    if (!/- Greek heatmap \(GEX, DEX, Vanna, Charm, open interest and volume for every strike\): collapsed to its header in Customize on this tab/.test(notRead)) aiBad.push("the collapsed heatmap not named");
    if (!/- Path to the close \(0DTE Wiener map\): hidden in Customize on this tab/.test(notRead)) aiBad.push("the hidden path not named");
    if (/^## Greek heatmap/m.test(copied)) aiBad.push("a collapsed card's read was copied");
    if (!/^## Map header/m.test(copied)) aiBad.push("the header's live read is missing");
    if (!/^## Sticky zones/m.test(copied)) aiBad.push("the sticky zones' live read is missing");
    if (WS_BANNED.test(notRead)) aiBad.push(`banned word in the lines this part adds: ${notRead.match(WS_BANNED)[0]}`);
    const aiOk = aiBad.length === 0;
    row.copy = { words: wordCount(copied), notRead: notRead.trim().slice(0, 800), bad: aiBad };
    console.log(`${aiOk ? "PASS" : "FAIL"} customize heatseeker copy for AI at ${width}px: ${wordCount(copied)} words copied from the cards drawn; ${aiBad.length ? `problems ${JSON.stringify(aiBad)}` : "the collapsed heatmap and the hidden path named, no read of either copied"}`);
    for (const l of notRead.trim().split("\n").filter(Boolean)) console.log(`  not read: ${l}`);
    if (!aiOk) failed = true;
    // 5. No map card drawn: the map is not asked. Every card that reads it collapsed, then another ticker picked.
    await w2Click(p, "widgets-toggle-heatseeker");
    for (const id of W7_MAP.filter((x) => x !== "heat-grid")) await w7Click(p, `widget-collapse-${id}`);
    const allC = await w2State(p, "heatseeker");
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(1500);
    const mark = Date.now();
    await w2Click(p, "btn-heatseeker-symbol-SPY");
    await p.waitForTimeout(6500);
    const readsCollapsed = reqs.filter((r) => r.at >= mark).length;
    const mapLeft = await p.evaluate(() => document.querySelectorAll('[data-testid="heatseeker-header"], [data-testid="heatseeker-grid-card"], [data-testid="depth-skew-flow"], [data-testid="greek-profile-card"], [data-testid="sticky-zones-card"]').length);
    // Reset: the defaults again (order, nothing collapsed or hidden), and the ticker picked meanwhile is read.
    const mark2 = Date.now();
    await w2Click(p, "widgets-reset-heatseeker");
    await p.waitForTimeout(600);
    const r = await w2State(p, "heatseeker");
    await w2Click(p, "widgets-toggle-heatseeker");
    await p.locator('[data-testid="heatseeker-grid-card"]').first().waitFor({ timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(800);
    const after = await w2State(p, "heatseeker");
    const readsAfter = reqs.filter((x) => x.at >= mark2 && x.symbol === "SPY").length;
    const back = await p.evaluate(() => ({ grid: document.querySelectorAll('[data-testid="heatseeker-grid-card"]').length, header: document.querySelectorAll('[data-testid="heatseeker-header"]').length, path: document.querySelectorAll('[data-testid="quick-details-heat-forward"]').length, shown: document.querySelector('[data-testid="heatseeker-expiry"]')?.textContent ?? "" }));
    const zeroOk = W7_MAP.every((id) => allC.collapsed.includes(id)) && readsCollapsed === 0 && mapLeft === 0 && readsAfter >= 1 && /^SPY /.test(back.shown);
    console.log(`${zeroOk ? "PASS" : "FAIL"} customize heatseeker collapsed map reads at ${width}px: with the ${W7_MAP.length} cards that read the map collapsed, picking SPY made ${readsCollapsed} /api/heatseeker request(s) in 6.5 s and left ${mapLeft} map card(s) mounted; after Reset SPY was read ${readsAfter} time(s) and the header shows "${back.shown}"`);
    if (!zeroOk) failed = true;
    const resetOk = r.order.join(",") === W7_DEFAULTS.join(",") && r.collapsed.length === 0 && after.order.join(",") === W7_DEFAULTS.join(",") && !after.mainNoSwipe && back.grid === 1 && back.header === 1 && back.path === 1;
    const small = width < 1024 ? [...new Set([...c0.small, ...c1.small, ...c2.small])] : [];
    const tiny = width >= 1024 ? [...new Set([...c0.tiny, ...c1.tiny, ...c2.tiny])] : [];
    const words = w2Words([...new Map([...c0.words, ...c1.words, ...c2.words].map((x) => [`${x.id}|${x.text}`, x])).values()]);
    const over = words.filter((x) => !x.id.startsWith("widgets-addbox-") && x.words > CARD_WORD_BUDGET);
    const banned = words.filter((x) => WS_BANNED.test(x.text)).map((x) => x.id);
    const maxWords = Math.max(0, ...words.filter((x) => !x.id.startsWith("widgets-addbox-")).map((x) => x.words));
    const demoOk = saveText === "demo: not saved";
    const ok = defOk && swipeOff && moved && (sameOrder ?? true) && collapsedOk && hidOk && headOk && resetOk && small.length === 0 && tiny.length === 0 && over.length === 0 && banned.length === 0 && demoOk && midOverflow <= 0 && e0.overflowX <= 0 && done.overflowX <= 0 && after.overflowX <= 0;
    Object.assign(row, { keep: { before: s0, after: s1, bad: keepBad }, moved, sameOrder, collapsed: gridLeft, zero: { readsCollapsed, mapLeft, readsAfter }, saveText, head, resetOrder: r.order, small, tiny, words, ok });
    w7Rows[`heatseeker-${width}`] = row;
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: default ${defOk ? "as before" : "differs"} (order ${d.order.join(", ")}; ${before ? `${cmp.diffs.length} difference(s) from the base build, largest ${cmp.max} px, span ${cmp.span} px, the tab ${cmp.shift} px lower under the Customize row` : `base build not served${process.env.CI ? " (required in CI)" : ""}`}${missing.length ? `; missing ${missing.join(", ")}` : ""}); swipe off while customizing ${swipeOff}; moved ${moved}${sameOrder == null ? "" : `, same order at 390 and 1920 px ${sameOrder}`}; collapsed heat-grid ${collapsedOk} (cards drawn ${gridLeft.cards}, strike rows ${gridLeft.rows}), header with Expand ${headOk}${head ? ` (${head.btnW}x${head.btnH})` : ""}; hid odte-forward ${hidOk}; reset ${resetOk}; save "${saveText}"; controls under 44 px ${small.length}, text under 13 px ${tiny.length}, words at most ${maxWords} (budget ${CARD_WORD_BUDGET}), banned ${banned.length}; overflowX ${Math.max(now.overflowX, e0.overflowX, midOverflow, done.overflowX, after.overflowX)}`);
    for (const x of cmp.diffs) console.log(`  differs: ${x}`);
    if (before) for (const [k] of W7_ANCHORS) { const x = now.boxes[k], y = before.boxes[k]; console.log(`  ${k.padEnd(8)} before ${y ? `${y.left}+${y.width} x ${y.height} at ${y.top}` : "missing"}, now ${x ? `${x.left}+${x.width} x ${x.height} at ${x.top}` : "missing"}`); }
    for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
    for (const x of tiny.slice(0, 8)) console.log(`  under 13 px: ${x}`);
    for (const x of words) console.log(`  ${x.id.startsWith("widgets-addbox-") ? "list" : x.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(x.words).padStart(3)} words [${x.id}] ${x.text}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// Add to a board: a Heatseeker card onto a Workspace board, opened there, showing data for the board's ticker.
const W7_DRAWN = { "heat-header": '[data-testid="heatseeker-price"]', "heat-grid": '[data-testid^="row-heatmap-"]', "heat-sticky": '[data-testid="sticky-zones-card"]' };
for (const [width, key, pick, want] of [[390, "heat-header", "widget-board-new", null], [1024, "heat-grid", "widget-board-pick-preset-confluence", "preset-confluence"], [1920, "heat-sticky", "widget-board-pick-preset-flow", "preset-flow"]]) {
  if (!PARTS.has("W7")) break;
  const label = `customize heatseeker add to a board at ${width}px`;
  let ctx;
  try {
    const o = await w7Open({ width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 }, base);
    ctx = o.ctx;
    const p = o.p;
    await w2Click(p, "widgets-toggle-heatseeker");
    await w7Click(p, `widget-board-${key}`);
    await p.locator(`[data-testid="widget-board-menu-${key}"] [data-testid="widget-board-new"]`).waitFor({ timeout: 15000 });
    const menu = await w2Controls(p, "heatseeker");
    const menuText = (await p.locator(`[data-testid="widget-board-menu-${key}"]`).textContent()) || "";
    await w2Click(p, pick);
    const res = p.locator(`[data-testid="widget-board-result-${key}"]`);
    await res.waitFor({ timeout: 10000 });
    const resText = ((await res.textContent()) || "").replace(/\s+/g, " ").trim();
    const resOk = (await res.getAttribute("data-ok")) === "1";
    await shoot(p, p.locator(`[data-testid="widget-controls-${key}"]`).first(), `${OUT}/37-customize-heatseeker-board-${width}.png`).catch(() => {});
    await w2Click(p, "widget-board-open");
    await p.locator('[data-testid="ws-root"]').waitFor({ timeout: 30000 });
    await p.waitForTimeout(1500);
    const panel = p.locator(`[data-testid="ws-panel"][data-panel-key="${key}"]`).last();
    await panel.scrollIntoViewIfNeeded().catch(() => {});
    const drawn = await panel.locator(W7_DRAWN[key]).first().waitFor({ timeout: 45000 }).then(() => true).catch(() => false);
    const scope = ((await panel.locator('[data-testid="heat-card-scope"]').first().textContent({ timeout: 5000 }).catch(() => "")) || "").replace(/\s+/g, " ").trim();
    // Data, not a frame: a price in the header, strike rows in the heatmap, ranked zones (or the empty-chain line).
    const data = await panel.evaluate((el, key) => {
      if (key === "heat-header") return (el.querySelector('[data-testid="heatseeker-price"]')?.textContent || "").trim();
      if (key === "heat-grid") return String(el.querySelectorAll('[data-testid^="row-heatmap-"]').length);
      return String(el.querySelectorAll('[data-testid="sticky-zones-card"] .font-mono.text-xl').length || (el.querySelector('[data-testid="sticky-zones-empty"]') ? "empty chain" : ""));
    }, key).catch(() => "");
    const dataOk = key === "heat-header" ? /^\d[\d,.]*$/.test(data) : key === "heat-grid" ? Number(data) > 0 : data !== "" && data !== "0";
    const ws = await p.evaluate((key) => {
      const root = document.querySelector('[data-testid="ws-root"]');
      const panels = document.querySelectorAll(`[data-testid="ws-panel"][data-panel-key="${key}"]`);
      return { board: root?.getAttribute("data-board-id") ?? null, has: panels.length, overflowX: document.documentElement.scrollWidth - innerWidth };
    }, key);
    await shoot(p, panel, `${OUT}/37-customize-heatseeker-board-${width}-workspace.png`).catch(() => {});
    const boardOk = want ? ws.board === want : /^b[0-9a-z]+/.test(ws.board || "") && !/^preset-/.test(ws.board || "");
    const small = width < 1024 ? menu.small : [];
    const bannedM = WS_BANNED.test(`${menuText} ${resText} ${scope}`);
    const scopeOk = /^\S+, the nearest expiry\. Other expiries are on the Heatseeker tab\.$/.test(scope) && wordCount(scope) <= CARD_WORD_BUDGET;
    const ok = resOk && /demo: boards are not saved/i.test(resText) && boardOk && ws.has >= 1 && drawn && dataOk && scopeOk && small.length === 0 && !bannedM && ws.overflowX <= 0;
    w7Rows[`board-${width}`] = { key, resText, ws, drawn, data, scope, small, menuWords: wordCount(menuText), resultWords: wordCount(resText), ok };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${key}: "${resText}" (${wordCount(resText)} words; menu ${wordCount(menuText)} words), the Workspace opened on ${ws.board} with ${ws.has} ${key} panel(s), drawn there ${drawn} with data ${dataOk} (${data || "none"}), its line "${scope}" (${wordCount(scope)} words), controls under 44 px ${small.length}, banned ${bannedM}, overflowX ${ws.overflowX}`);
    for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}
if (PARTS.has("W7")) writeFileSync(`${OUT}/37-customize-heatseeker.json`, JSON.stringify(w7Rows, null, 1));

// ── Part W8: Customize on the Trade Desk tab (HMDI-3 part 5, docs/HMDI_FRAMEWORK.md section 4) ───────────────────
// The Trade Desk tab split into registered cards in its WidgetStack, at 390, 1024 and 1920 px on the sample edition:
//   1. the default as before: the card order; the tab's sections measured against the base build (BASE_DEMO, origin/main)
//      at the same width once the board has loaded and the sizes hold still, as Parts W5 and W7 do, twice: as the tab
//      opens (its four sections closed) and with the four sections open (every card drawn): each part's left, width and
//      height, its gap to the part before, and the span from the first to the last, each under 0.5 px of difference;
//      how far the tab sits lower under the new Customize row is reported; no sideways scroll;
//   2. state kept over a Customize round trip, with every section open: the 5D window and the Fib pivots, the 0DTE
//      map's units, a ticker opened on the level board, text typed into the chart-levels box and the sizer, a table's
//      sideways scroll, the open sections, and the same card elements;
//   3. Customize: the tab swipe off; move, collapse (the level board not mounted), hide (offered again in the add list)
//      and reset, each seen; "demo: not saved"; the stack's own controls 44 px under 1024 px and their text 13 px from
//      1024 px, words within CARD_WORD_BUDGET and no banned word; one order at every width; no sideways scroll;
//   4. Copy for AI after Done: the cards drawn read live, the collapsed board and the hidden sizer named under "Not
//      read on this screen" with the cards in closed sections, no read of the collapsed card copied; and with every
//      section open, all sixteen cards copied with no banned word anywhere in the tab's copied text;
//   5. a collapsed card reads nothing: with the level board collapsed, 0 /api/desk/board requests over 35 s (it polls
//      every 30 s while drawn); expanded, it is read again;
//   6. Add to a board: a Trade Desk card onto a Workspace board (a new one, Confluence, Flow), opened there, showing
//      data with its one line;
//   7. links from Signals into a card (review of #377): the "Heatseeker map" link with the path to the close collapsed
//      (expanded and shown) and hidden (a line says so), and the "Trade Desk ladder" link with the 0DTE map collapsed
//      and hidden, at 1024 px.
// Each card's words on its face are printed (reported: the tab's own word pass is not this part's).
// SCAN_OUT/38-customize-tradedesk-*.
const W8_DEFAULTS = ["desk-close", "desk-board", "desk-playbook", "desk-intraday", "order-flow", "desk-vix", "desk-gamma", "desk-protocols", "desk-level-record", "desk-setups", "desk-odte-map", "desk-chart-levels", "desk-events", "desk-regime-ahead", "desk-edge", "desk-sizer"];
const W8_SECTIONS = ["desk-charts", "desk-rules", "desk-map", "desk-research"];
// The tab's parts in reading order (the base build has no stack): as it opens, then with every section open.
const W8_ANCHORS = [
  ["chip", '[data-testid="regime-chip-tradedesk"]'],
  ["close", '[data-card^="desk-into-close"]'],
  ["board", '[data-testid="desk-board"], [data-testid="desk-board-unavailable"]'],
  ["charts", '[data-testid="quick-details-desk-charts"]'],
  ["rules", '[data-testid="quick-details-desk-rules"]'],
  ["map", '[data-testid="quick-details-desk-map"]'],
  ["research", '[data-testid="quick-details-desk-research"]'],
];
const W8_OPEN_ANCHORS = [
  ...W8_ANCHORS.slice(0, 4),
  ["playbook", '[data-testid="card-playbook"], [data-testid="unavailable-playbook"]'],
  ["squeeze", '[data-testid="card-squeeze"], [data-testid="unavailable-squeeze"]'],
  ["spx", '[data-testid="chart-^GSPC"]'],
  ["spy", '[data-testid="chart-SPY"]'],
  ["flow", '[data-testid="quick-details-desk-charts"] [data-card="order-flow"]'],
  ["vix", '[data-testid="chart-^VIX"]'],
  ["gamma", '[data-testid="card-gamma-map"], [data-testid="unavailable-gamma-map"]'],
  W8_ANCHORS[4],
  ["protocols", '[data-testid="desk-protocols"], [data-testid="desk-protocols-unavailable"]'],
  ["record", '[data-testid="level-record"], [data-testid="level-record-unavailable"]'],
  ["setups", '[data-testid="setup-log-card"]'],
  W8_ANCHORS[5],
  ["odte", '[data-testid="odte-map-card"]'],
  ["levels", '[data-testid="chart-levels-card"]'],
  W8_ANCHORS[6],
  ["events", '[data-testid="event-replay-card"]'],
  ["regime", '[data-testid^="card-regime-predict"]'],
  ["edge", '[data-testid^="card-edge-stats"]'],
  ["sizer", '[data-testid="card-position-sizer"]'],
];
// Each card's face on the tab, for the word count that is printed.
const W8_FACES = {
  "desk-close": '[data-card^="desk-into-close"]', "desk-board": '[data-testid="desk-board"]', "desk-playbook": '[data-testid="card-playbook"]',
  "desk-intraday": '[data-testid="chart-^GSPC"]', "order-flow": '[data-testid="quick-details-desk-charts"] [data-card="order-flow"]', "desk-vix": '[data-testid="chart-^VIX"]',
  "desk-gamma": '[data-testid="card-gamma-map"]', "desk-protocols": '[data-testid="desk-protocols"]', "desk-level-record": '[data-testid="level-record"]',
  "desk-setups": '[data-testid="setup-log-card"]', "desk-odte-map": '[data-testid="odte-map-card"]', "desk-chart-levels": '[data-testid="chart-levels-card"]',
  "desk-events": '[data-testid="event-replay-card"]', "desk-regime-ahead": '[data-testid^="card-regime-predict"]', "desk-edge": '[data-testid^="card-edge-stats"]',
  "desk-sizer": '[data-testid="card-position-sizer"]',
};
const w8Rows = {};
// The regime read warms up over a server's first minutes ("warming up", then the full read), so on two servers started
// at different times the same card is in two states (first run: 126 px on the base build, 481 px on head at 1024 px).
// One reply, the head server's as this part starts, is served to both builds: the card is then the same card on both.
let w8Regime = null;
if (PARTS.has("W8")) {
  w8Regime = await fetch(`${base}/api/regime/predict?symbol=%5EGSPC&horizonMinutes=20`).then((r) => (r.ok ? r.text() : null)).catch(() => null);
  let state = null;
  try { state = w8Regime ? JSON.parse(w8Regime).status ?? null : null; } catch { w8Regime = null; }
  console.log(`customize tradedesk regime read: ${w8Regime ? `the head server's reply (status ${state}) is served to both builds` : "not read from the head server; each build shows its own"}`);
}
// The playbook, squeeze, gamma map, price charts and 0DTE map print figures worked out from the sample's option prices,
// and those prices can differ between the two builds (the sample uses the terminal's own rate and dividend yield,
// shared/pricingInputs.ts). A line that wraps on one build's figure and not on the other's is not a layout change. So the
// head server's reply to each of these reads, taken once per address, is served to both builds: the same figures and the
// same server sentences on both, and what is left to compare is how each build draws them.
const W8_SHARED = new Set(["/api/trade-desk", "/api/odte/map", "/api/odte/map/ledger"]);
const w8Replies = new Map();
function w8Reply(pathAndQuery) {
  if (!w8Replies.has(pathAndQuery)) w8Replies.set(pathAndQuery, fetch(`${base}${pathAndQuery}`).then((r) => (r.ok ? r.text() : null)).catch(() => null).then((t) => {
    console.log(`customize tradedesk shared read ${pathAndQuery}: ${t ? "the head server's reply is served to both builds" : "not read from the head server; each build shows its own"}`);
    return t;
  }));
  return w8Replies.get(pathAndQuery);
}
// Runs in the page: each part's box in page coordinates, to the hundredth of a px; and how far the first card sits
// under the top of the tab's own block (its parent: the desk's root on the base build, the stack on head).
function w8Measure(anchors) {
  const boxes = {};
  const first = document.querySelector('[data-card^="desk-into-close"]');
  const inner = first && first.parentElement ? Math.round((first.getBoundingClientRect().top - first.parentElement.getBoundingClientRect().top) * 100) / 100 : null;
  for (const [k, sel] of anchors) {
    const el = document.querySelector(sel);
    if (!el) { boxes[k] = null; continue; }
    const r = el.getBoundingClientRect();
    const c = (v) => Math.round(v * 100) / 100;
    boxes[k] = { top: c(r.top + scrollY), left: c(r.left), width: c(r.width), height: c(r.height) };
  }
  return { boxes, inner, overflowX: document.documentElement.scrollWidth - innerWidth };
}
async function w8Open(vp, url, { open = false, setup = null } = {}) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: url }).catch(() => {});
  if (open) await ctx.addInitScript((ids) => { try { for (const id of ids) localStorage.setItem(`batcave:quick:${id}`, "1"); } catch { /* storage blocked */ } }, W8_SECTIONS);
  if (w8Regime) await guardRoute(ctx, (u) => new URL(u).pathname === "/api/regime/predict", (r) => r.fulfill({ status: 200, contentType: "application/json", body: w8Regime }));
  await guardRoute(ctx, (u) => W8_SHARED.has(new URL(u).pathname), async (r) => {
    const u = new URL(r.request().url()), body = await w8Reply(u.pathname + u.search);
    if (body == null) await r.continue(); else await r.fulfill({ status: 200, contentType: "application/json", body });
  });
  if (setup) await setup(ctx);
  const p = await ctx.newPage();
  p.setDefaultTimeout(45000);
  await p.goto(`${url}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "tradedesk");
  await p.locator('[data-testid="desk-board"], [data-testid="desk-board-unavailable"]').first().waitFor({ timeout: 60000 });
  const anchors = open ? W8_OPEN_ANCHORS : W8_ANCHORS;
  // Every section open: each card drawn (or its own "unavailable" state), the feed's skeleton gone.
  if (open) {
    for (const [, sel] of anchors) await p.locator(sel).first().waitFor({ state: "attached", timeout: 30000 }).catch(() => {});
    await p.waitForFunction(() => !document.querySelector('[data-testid="trade-desk-skeleton"], [data-testid="card-regime-predict-loading"], [data-testid="card-edge-stats-loading"]'), null, { timeout: 30000 }).catch(() => {});
  }
  await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(2500);
  // The parts' sizes still for two reads in a row.
  // Web fonts loaded before anything is measured, on the base build and on head alike (a fallback font wraps differently).
  await p.evaluate(() => document.fonts.ready.then(() => document.fonts.status)).catch(() => {});
  let prev = "";
  for (let k = 0; k < 15; k++) {
    const cur = JSON.stringify((await p.evaluate(w8Measure, anchors).catch(() => ({ boxes: {} }))).boxes);
    if (cur === prev) break;
    prev = cur;
    await p.waitForTimeout(1000);
  }
  return { ctx, p };
}
// The parts whose height differs from the base build by design on the branch that reworded them. The list is here, in the
// scan, and nowhere in the product. It is used only where every section is open (the cards are not on screen in the tab as
// it opens, so there nothing may move by 0.5 px); a part or a width not named here is held to 0.5 px. A branch that changes
// how a card is drawn names it here with a floor and a ceiling on the change in px at each width, as CI measured it, and
// names the section that holds it too:
//   odte: { why: "R-X3", inside: "map", by: { 390: [-59, -49], 1024: [-74, -64] } },
// Once that branch is on main both builds draw the card alike: the part is then the same height in both and passes, and the
// log asks for this list to be emptied. Empty it in the next pull request.
// S4: the "Why levels differ" line is gone from the 0DTE map (its set chip says it). Its height was measured on the line itself
// in the card at each width before the first CI run (103.0, 69.8 and 71.3 px), 5 px either way. From 1920 px the taller Levels
// card stands beside the map, so the section keeps its height there.
const W8_REWORDED = {
};
// The parts that stand one under the other at every width; every other part is a card inside the section named before it.
const W8_STACKED = new Set(["chip", "close", "board", "charts", "rules", "map", "research"]);
// Head against the base build. Differences are taken on the measured boxes; each must be under 0.5 px, but, with every
// section open, for the heights of the parts in W8_REWORDED: such a part is the same height in both builds (under 0.5 px, as
// any other part: its change is then in both), or its change lies inside its two bounds.
//   every part         its left, width and height
//   a stacked part     its gap from the bottom of the stacked part before it
//   a card             its place after the part before it
//   an open section    the space from its lowest card to its own bottom: two cards can share a row (from 1920 px), so the
//                      lowest one is not always the last, and the section must follow whichever it is
//   the span           from the first part's top to the last stacked part's bottom: it moves by the listed changes only
function w8Compare(anchors, h, bs, width, { open = false, list = W8_REWORDED } = {}) {
  const diffs = [];
  const reworded = [];
  const alike = []; // listed parts that are the same height in both builds
  let prevMoved = false;
  let allowed = 0;
  let max = 0;
  let ph = null, pb = null, fh = null, fb = null;
  const f = (v) => Math.round(v * 100) / 100;
  const note = (k, what, before, now) => { const d = Math.abs(now - before); max = Math.max(max, d); if (d >= 0.5) diffs.push(`${k}: ${what} ${f(before)} before, ${f(now)} now`); };
  let sec = null; // the stacked part last seen: its two boxes, and the lowest bottom of the cards seen in it
  const endSection = () => { if (sec && sec.lowH != null) note(sec.k, "space under its lowest card", sec.b.top + sec.b.height - sec.lowB, sec.h.top + sec.h.height - sec.lowH); };
  for (const [k] of anchors) {
    const x = h[k], y = bs[k];
    if (!x || !y) { if (!!x !== !!y) diffs.push(`${k}: ${x ? "drawn only on head" : "missing on head"}`); continue; }
    note(k, "left", y.left, x.left);
    // The rotation chip is a pill as wide as its words, and the words follow the read: its place and height are held.
    if (k !== "chip") note(k, "width", y.width, x.width);
    else if (Math.abs(x.width - y.width) >= 0.5) console.log(`  customize tradedesk at ${width}px: rotation chip ${f(y.width)} px wide before, ${f(x.width)} now (its words; its place and height are compared)`);
    const rule = open ? list[k] : null, by = rule?.by[width] ?? null, delta = x.height - y.height;
    let moved = false;
    if (by && Math.abs(delta) < 0.5) alike.push(k);
    if (!by || Math.abs(delta) < 0.5) note(k, "height", y.height, x.height);
    else {
      moved = true;
      if (delta < by[0] - 0.01 || delta > by[1] + 0.01) diffs.push(`${k}: height ${f(y.height)} before, ${f(x.height)} now, a change of ${f(delta)} px (reworded, ${rule.why}: from ${by[0]} to ${by[1]} px at ${width}px)`);
      // A part inside another listed part moves that part with it: counted once, on the outer one.
      if (!(rule.inside && list[rule.inside]?.by[width] && anchors.some(([a]) => a === rule.inside))) allowed += delta;
      reworded.push(`${k} (${rule.why}): height ${f(y.height)} before, ${f(x.height)} now, a change of ${f(delta)} px, allowed ${by[0]} to ${by[1]}`);
    }
    if (W8_STACKED.has(k)) {
      endSection();
      if (sec) note(k, "gap to the section before", y.top - (sec.b.top + sec.b.height), x.top - (sec.h.top + sec.h.height));
      sec = { k, h: x, b: y, lowH: null, lowB: null };
    } else {
      // A card placed inside the part before, or beside it, is measured from that part's top when that part's height moved:
      // its bottom moved, its top did not.
      if (ph && pb) {
        if (prevMoved && x.top < ph.top + ph.height && y.top < pb.top + pb.height) note(k, "offset from the top of the part before", y.top - pb.top, x.top - ph.top);
        else note(k, "gap to the part before", y.top - (pb.top + pb.height), x.top - (ph.top + ph.height));
      }
      if (sec) { sec.lowH = Math.max(sec.lowH ?? -Infinity, x.top + x.height); sec.lowB = Math.max(sec.lowB ?? -Infinity, y.top + y.height); }
    }
    prevMoved = moved;
    if (!fh) { fh = x; fb = y; }
    ph = x; pb = y;
  }
  endSection();
  const spanH = fh && sec ? sec.h.top + sec.h.height - fh.top : null, spanB = fb && sec ? sec.b.top + sec.b.height - fb.top : null;
  // The span is still gated: it may move by the listed parts' own changes and by nothing else.
  const span = spanH != null && spanB != null ? f(Math.abs(spanH - spanB - allowed)) : null;
  if (span != null && span >= 0.5) diffs.push(`span from the first part to the last: ${f(spanB)} before, ${f(spanH)} now${allowed ? `, of which ${f(allowed)} px is the reworded parts'` : ""}`);
  for (const r of reworded) console.log(`  customize tradedesk at ${width}px: reworded part, height bounded and not compared with the base: ${r}`);
  if (alike.length) console.log(`  customize tradedesk at ${width}px: listed in W8_REWORDED but the same height in both builds: ${alike.join(", ")}`);
  if (alike.length && !reworded.length) console.log(`  EMPTY THE LIST: at ${width}px no part in W8_REWORDED differs from the base build any more, so the change it allowed is in both. Set W8_REWORDED to {} in tests/ux/phone-layout-scan.mjs.`);
  // Not compared: how far the whole tab moved down under the Customize row (taken on the first part both builds draw).
  const first = anchors.map(([k]) => k).find((k) => h[k] && bs[k]);
  const shift = first ? f(h[first].top - bs[first].top) : null;
  return { diffs, max: f(max), span, shift, drawn: anchors.filter(([k]) => h[k]).length };
}
async function w8Copy(p) {
  const btn = p.locator('[data-testid="ai-context-copy-tradedesk"]').first();
  await btn.scrollIntoViewIfNeeded().catch(() => {});
  await btn.click({ timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(800);
  return p.evaluate(() => document.querySelector('[data-testid="ai-context-copy-tradedesk"]')?.getAttribute("data-ai-copied") || "").catch(() => "");
}
// Runs in the page: the state a Customize round trip must keep.
function w8State() {
  const val = (sel) => document.querySelector(sel)?.value ?? null;
  const on = (sel) => /text-amber-(300|500)/.test(document.querySelector(sel)?.className || "");
  const table = document.querySelector('[data-testid="event-replay-rows"]');
  return {
    window5d: on('[data-testid="toggle-window-5d"]'),
    pivotsFib: on('[data-testid="toggle-pivots-fib"]'),
    fibLegend: !!document.querySelector('[data-testid="pivot-row-SPY-F-R1"]'),
    unitsPt: on('[data-testid="odte-map-units-pt"]'),
    boardOpen: document.querySelectorAll('[data-testid^="desk-board-detail-"]').length,
    draft: val('[data-testid="chart-levels-input"]'),
    account: val('[data-testid="input-account-size"]'),
    tableLeft: table ? Math.round(table.scrollLeft) : null,
    sections: ["desk-charts", "desk-rules", "desk-map", "desk-research"].map((id) => document.querySelector(`[data-testid="quick-details-${id}"]`)?.getAttribute("data-open") ?? "-").join(""),
  };
}
if (PARTS.has("W8")) for (const width of [390, 1024, 1920]) {
  const label = `customize tradedesk at ${width}px`;
  const vp = { width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 };
  let ctx, ctx2;
  try {
    // 1. The default: the base build's Trade Desk tab at this width first (before), as it opens and with every section
    //    open; then the head's (now).
    let before = null, beforeOpen = null, baseW = 0;
    if (process.env.BASE_DEMO) {
      const o = await w8Open(vp, process.env.BASE_DEMO);
      before = await evenDigits(o.p, () => o.p.evaluate(w8Measure, W8_ANCHORS)).catch(() => null);
      cmpDiagStore.set(`w8-${width}`, await evenDigits(o.p, () => o.p.evaluate(cmpDiag, W8_ANCHORS)).catch(cmpDiagFailed));
      baseW = await pageWidth(o.p);
      await o.p.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
      await o.p.screenshot({ path: `${OUT}/38-customize-tradedesk-${width}-before.png`, fullPage: true }).catch(() => {});
      await closeCtx(o.ctx);
      const o2 = await w8Open(vp, process.env.BASE_DEMO, { open: true });
      beforeOpen = await evenDigits(o2.p, () => o2.p.evaluate(w8Measure, W8_OPEN_ANCHORS)).catch(() => null);
      cmpDiagStore.set(`w8open-${width}`, await evenDigits(o2.p, () => o2.p.evaluate(cmpDiag, W8_OPEN_ANCHORS)).catch(cmpDiagFailed));
      await o2.p.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
      await o2.p.screenshot({ path: `${OUT}/38-customize-tradedesk-${width}-before-open.png`, fullPage: true }).catch(() => {});
      await closeCtx(o2.ctx);
    }
    // Every section open on head: the second measure, the card faces' words, and the state kept over Customize.
    const o2 = await w8Open(vp, base, { open: true });
    ctx2 = o2.ctx;
    const q = o2.p;
    const nowOpen = await evenDigits(q, () => q.evaluate(w8Measure, W8_OPEN_ANCHORS));
    const nowOpenDiag = await evenDigits(q, () => q.evaluate(cmpDiag, W8_OPEN_ANCHORS)).catch(cmpDiagFailed);
    const dOpen = await w2State(q, "tradedesk");
    const wideNew = wideTierIsNew(label, width, baseW, await pageWidth(q));
    const cmpOpen = beforeOpen && !wideNew ? w8Compare(W8_OPEN_ANCHORS, nowOpen.boxes, beforeOpen.boxes, width, { open: true }) : { diffs: [], max: null, span: null, shift: null, drawn: W8_OPEN_ANCHORS.filter(([k]) => nowOpen.boxes[k]).length };
    if (cmpOpen.diffs.length) cmpDiagPrint(`W8 trade desk, every section open, at ${width}px`, cmpDiagStore.get(`w8open-${width}`), nowOpenDiag);
    await q.evaluate(() => window.scrollTo(0, 0));
    await q.screenshot({ path: `${OUT}/38-customize-tradedesk-${width}-open.png`, fullPage: true }).catch(() => {});
    const faces = await q.evaluate((sels) => Object.fromEntries(Object.entries(sels).map(([k, s]) => { const el = document.querySelector(s); return [k, el ? (el.innerText || "").replace(/\s+/g, " ").trim() : null]; })), W8_FACES);
    const faceWords = Object.fromEntries(Object.entries(faces).map(([k, t]) => [k, t == null ? null : wordCount(t)]));
    console.log(`customize tradedesk card faces at ${width}px (words on each card's face as the tab draws it, every section open, card Details closed; reported, the wording is the tab's own): ${Object.entries(faceWords).map(([k, n]) => `${k} ${n ?? "not drawn"}`).join(", ")}`);

    // Copy for AI with every section open: every card on the tab copied from its own read, nothing left "not read",
    // and no banned word anywhere in the copied text (the shared opening lines, which every tab's copy starts with and
    // which say what the terminal does not do, are not this tab's and are left out of the check).
    const copiedOpen = await w8Copy(q);
    const bodyOpen = copiedOpen.slice(Math.max(0, copiedOpen.indexOf("Tab: Trade Desk.")));
    const cardsOpen = [...bodyOpen.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    const wantOpen = ["Into the close", "Level board (the index's two cases and the nearest levels by ticker)", "Playbook and squeeze (the model's scenarios, key levels and the squeeze tally)", "Intraday charts (S&P 500 and SPY with pivots)", "Signed tick volume (order flow)", "VIX chart (intraday with pivots)", "Gamma map (dealer hedge zones on the SPY chain)", "Protocols (the if-then rule book and the level-hit log)", "Level record (what the index did at each kind of level, counts only)", "Setup log (the rule book, the log and its graded summary)", "0DTE map (the day's option map by strike)", "Your chart levels (your own levels against the option map)", "Release replay (past scheduled releases against the record)", "Regime now (the regime read and what drives it)", "Edge loop (the graded record of alerts and regime calls)", "Position sizer (your own inputs; nothing is sent to a broker)"];
    const missingOpen = wantOpen.filter((t) => !cardsOpen.includes(t));
    // The house's words with their past forms (shared/gamePlanRules.ts BANNED_WORDS_RE, as Part W6 checks them).
    const bannedOpen = bodyOpen.split("\n").filter((l) => W6_BANNED.test(l)).map((l) => `${l.match(W6_BANNED)[0]}: ${l.slice(0, 200)}`);
    const notReadOpen = /^## Not read on this screen/m.test(bodyOpen);
    const copyOpenOk = copiedOpen.length > 0 && missingOpen.length === 0 && bannedOpen.length === 0 && !notReadOpen;
    console.log(`${copyOpenOk ? "PASS" : "FAIL"} customize tradedesk copy for AI, every section open at ${width}px: ${wordCount(bodyOpen)} words from ${cardsOpen.length} cards; cards missing ${missingOpen.length}${missingOpen.length ? ` ${JSON.stringify(missingOpen)}` : ""}; a "not read" list ${notReadOpen}; lines with a banned word ${bannedOpen.length} of ${bodyOpen.split("\n").length}`);
    for (const x of bannedOpen.slice(0, 20)) console.log(`  banned word, ${x}`);
    if (!copyOpenOk) failed = true;

    // 2. State over a Customize round trip.
    const feedOn = (await q.locator('[data-testid="toggle-window-5d"]').count()) > 0;
    if (feedOn) {
      await w7Click(q, "toggle-window-5d");
      await q.locator('[data-testid="chart-SPY"]').first().waitFor({ timeout: 30000 }).catch(() => {});
      await w7Click(q, "toggle-pivots-fib").catch(() => {});
    }
    await w7Click(q, "odte-map-units-pt").catch(() => {});
    await q.locator('[data-testid="desk-board-rows"] li button').first().scrollIntoViewIfNeeded().catch(() => {});
    await q.locator('[data-testid="desk-board-rows"] li button').first().click({ timeout: 8000 }).catch(() => {});
    await q.locator('[data-testid="chart-levels-input"]').first().fill("7686, 7643").catch(() => {});
    await q.locator('[data-testid="input-account-size"]').first().fill("31000").catch(() => {});
    await q.evaluate(() => { const t = document.querySelector('[data-testid="event-replay-rows"]'); if (t) t.scrollLeft = Math.min(120, t.scrollWidth - t.clientWidth); });
    await q.waitForTimeout(800);
    const MARKS = ['[data-testid="desk-board"]', '[data-testid="quick-details-desk-charts"]', '[data-testid="chart-SPY"]', '[data-testid="odte-map-card"]', '[data-testid="chart-levels-card"]', '[data-testid="event-replay-card"]', '[data-testid="card-position-sizer"]'].filter((s) => feedOn || !/chart-SPY/.test(s));
    const marked = await q.evaluate((sels) => sels.map((s) => { const el = document.querySelector(s); if (el) el.__w8mark = 1; return !!el; }), MARKS);
    const s0 = await q.evaluate(w8State);
    await q.evaluate(() => window.scrollTo(0, 0));
    await w2Click(q, "widgets-toggle-tradedesk");
    await q.waitForTimeout(800);
    const midEditing = (await w2State(q, "tradedesk")).editing;
    await w2Click(q, "widgets-toggle-tradedesk");
    await q.waitForTimeout(800);
    const s1 = await q.evaluate(w8State);
    const keptMarks = await q.evaluate((sels) => sels.map((s) => { const el = document.querySelector(s); return !!el && el.__w8mark === 1; }), MARKS);
    const keepBad = [];
    MARKS.forEach((s, i) => { if (!marked[i]) keepBad.push(`not found before: ${s}`); else if (!keptMarks[i]) keepBad.push(`drawn again: ${s}`); });
    if (!midEditing) keepBad.push("Customize did not open");
    if (feedOn && (!s0.window5d || !s1.window5d)) keepBad.push(`5D window ${s0.window5d} then ${s1.window5d}`);
    if (feedOn && (!s0.pivotsFib || !s1.pivotsFib || s0.fibLegend !== s1.fibLegend)) keepBad.push(`Fib pivots ${s0.pivotsFib} then ${s1.pivotsFib}`);
    if (!s0.unitsPt || !s1.unitsPt) keepBad.push(`0DTE map units ${s0.unitsPt} then ${s1.unitsPt}`);
    if (s0.boardOpen !== 1 || s1.boardOpen !== 1) keepBad.push(`board ticker open ${s0.boardOpen} then ${s1.boardOpen}`);
    if (s0.draft !== "7686, 7643" || s1.draft !== s0.draft) keepBad.push(`chart-levels text "${s0.draft}" then "${s1.draft}"`);
    if (s0.account !== "31000" || s1.account !== s0.account) keepBad.push(`sizer account "${s0.account}" then "${s1.account}"`);
    if (s0.tableLeft == null || Math.abs(s1.tableLeft - s0.tableLeft) > 1) keepBad.push(`release table sideways scroll ${s0.tableLeft} then ${s1.tableLeft}`);
    if (s0.sections !== "1111" || s1.sections !== "1111") keepBad.push(`sections open ${s0.sections} then ${s1.sections}`);
    const keepOk = keepBad.length === 0;
    console.log(`${keepOk ? "PASS" : "FAIL"} customize tradedesk keeps card state at ${width}px: after Customize on and Done, the same ${keptMarks.filter(Boolean).length} of ${MARKS.length} card elements; ${feedOn ? `window 5D ${s1.window5d}, Fib pivots ${s1.pivotsFib}` : "the feed did not answer on the sample, so its picks are not drawn"}, 0DTE map in $ / pt ${s1.unitsPt}, board tickers open ${s1.boardOpen}, chart-levels text "${s1.draft}", sizer account "${s1.account}", release table sideways scroll ${s1.tableLeft} px, sections open ${s1.sections}${keepBad.length ? `; problems ${JSON.stringify(keepBad)}` : ""}`);
    if (!keepOk) failed = true;
    await closeCtx(ctx2); ctx2 = null;

    // The tab as it opens (its sections closed): the first measure, then Customize.
    const reqs = [];
    const o = await w8Open(vp, base, { setup: async (c) => {
      c.on("request", (r) => { try { const u = new URL(r.url()); if (u.pathname === "/api/desk/board") reqs.push(Date.now()); } catch { /* not a URL */ } });
    } });
    ctx = o.ctx;
    const p = o.p;
    const row = { width };
    const now = await evenDigits(p, () => p.evaluate(w8Measure, W8_ANCHORS));
    const nowDiag = await evenDigits(p, () => p.evaluate(cmpDiag, W8_ANCHORS)).catch(cmpDiagFailed);
    const d = await w2State(p, "tradedesk");
    // The regime chip is drawn only once its read lands: it is compared when either build draws it.
    const missing = W8_ANCHORS.filter(([k]) => !now.boxes[k] && k !== "chip").map(([k]) => k);
    const cmp = before && !wideNew ? w8Compare(W8_ANCHORS, now.boxes, before.boxes, width) : { diffs: [], max: null, span: null, shift: null };
    if (cmp.diffs.length) cmpDiagPrint(`W8 trade desk at ${width}px`, cmpDiagStore.get(`w8-${width}`), nowDiag);
    // How far the tab's first card moved down inside the tab's own block: the Customize row and the gap under it. (The
    // parts' page positions also move with the headline above the tab, whose words differ from one server to the next.)
    const pushDown = before && before.inner != null && now.inner != null ? Math.round((now.inner - before.inner) * 100) / 100 : null;
    Object.assign(row, { pushDown, order: d.order, before: before?.boxes ?? null, now: now.boxes, diffs: cmp.diffs, maxPx: cmp.max, spanPx: cmp.span, shift: cmp.shift, open: { before: beforeOpen?.boxes ?? null, now: nowOpen.boxes, diffs: cmpOpen.diffs, maxPx: cmpOpen.max, spanPx: cmpOpen.span, shift: cmpOpen.shift }, faceWords, keep: { before: s0, after: s1, bad: keepBad } });
    // In CI the base build is served for this part (the before); a run without it cannot say the default is unchanged.
    const baseOk = (!!before && !!beforeOpen) || !process.env.CI;
    const openOrderOk = dOpen.order.join(",") === W8_DEFAULTS.join(",");
    const defOk = d.order.join(",") === W8_DEFAULTS.join(",") && openOrderOk && d.collapsed.length === 0 && !d.editing && now.overflowX <= 0 && nowOpen.overflowX <= 0 && !d.mainNoSwipe && missing.length === 0 && cmp.diffs.length === 0 && cmpOpen.diffs.length === 0 && baseOk;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/38-customize-tradedesk-${width}-default.png`, fullPage: true }).catch(() => {});

    // 3. Customize: the swipe off, the controls' sizes and words.
    await w2Click(p, "widgets-toggle-tradedesk");
    const e0 = await w2State(p, "tradedesk");
    const c0 = await w2Controls(p, "tradedesk");
    const swipeOff = e0.editing && e0.rootNoSwipe && e0.mainNoSwipe;
    // Move the level board up: it leads, Into the close after it.
    await w7Click(p, "widget-up-desk-board");
    const m = await w2State(p, "tradedesk");
    const moved = m.order[0] === "desk-board" && m.order[1] === "desk-close" && m.order.length === W8_DEFAULTS.length;
    let sameOrder = null;
    if (width === 1024) {
      const at = {};
      for (const w of [390, 1920]) { await p.setViewportSize({ width: w, height: w < 1024 ? 844 : 1080 }); await p.waitForTimeout(900); at[w] = (await w2State(p, "tradedesk")).order.join(","); }
      await p.setViewportSize(vp); await p.waitForTimeout(700);
      sameOrder = at[390] === m.order.join(",") && at[1920] === m.order.join(",");
      row.orderAcrossClasses = at;
    }
    // Collapse the level board: its card is not mounted anywhere on the tab.
    await w7Click(p, "widget-collapse-desk-board");
    const mark = Date.now();
    const c = await w2State(p, "tradedesk");
    const boardLeft = await p.evaluate(() => document.querySelectorAll('[data-testid="desk-board"], [data-testid="desk-board-unavailable"]').length);
    const collapsedOk = c.collapsed.includes("desk-board") && boardLeft === 0;
    // Hide the sizer: off the stack, offered in the add list.
    await w7Click(p, "widget-hide-desk-sizer");
    const h = await w2State(p, "tradedesk");
    await w7Click(p, "widgets-add-tradedesk");
    const offered = await p.locator('[data-testid="widget-add-desk-sizer"]').count();
    const c1 = await w2Controls(p, "tradedesk");
    const hidOk = !h.order.includes("desk-sizer") && h.order.length === W8_DEFAULTS.length - 1 && offered === 1;
    const saveText = h.save;
    const midOverflow = (await w2State(p, "tradedesk")).overflowX;
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/38-customize-tradedesk-${width}-editing.png`, fullPage: true }).catch(() => {});
    // Done: the collapsed card is its header with an Expand button; the swipe is back.
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "widgets-toggle-tradedesk");
    const done = await w2State(p, "tradedesk");
    const head = await p.evaluate(() => {
      const el = document.querySelector('[data-testid="widget-collapsed-desk-board"]'), btn = document.querySelector('[data-testid="widget-expand-desk-board"]');
      if (!el || !btn) return null;
      const r = btn.getBoundingClientRect();
      return { text: el.textContent.replace(/\s+/g, " ").trim(), btnW: Math.round(r.width), btnH: Math.round(r.height) };
    });
    const c2 = await w2Controls(p, "tradedesk");
    await p.screenshot({ path: `${OUT}/38-customize-tradedesk-${width}-collapsed.png`, fullPage: false }).catch(() => {});
    const headOk = !!head && (width >= 1024 || (head.btnH >= 44 && head.btnW >= 44)) && !done.editing && !done.mainNoSwipe && !done.rootNoSwipe;
    // 4. Copy for AI now: the cards drawn, read live, and the collapsed, hidden and closed-section cards named.
    const copied = await w8Copy(p);
    const notRead = (copied.split("## Not read on this screen")[1] || "");
    const aiBad = [];
    if (!/- Level board \(the index's two cases and the nearest levels by ticker\): collapsed to its header in Customize on this tab/.test(notRead)) aiBad.push("the collapsed level board not named");
    if (!/- Position sizer \(your own inputs; nothing is sent to a broker\): hidden in Customize on this tab/.test(notRead)) aiBad.push("the hidden sizer not named");
    if (!/- 0DTE map \(the day's option map by strike\): its section was closed, so its data was not read on this screen/.test(notRead)) aiBad.push("a card in a closed section not named");
    if (/^## Level board/m.test(copied)) aiBad.push("a collapsed card's read was copied");
    if (!/^## Into the close/m.test(copied)) aiBad.push("the Into the close card's live read is missing");
    if (!/^Tab: Trade Desk\./m.test(copied)) aiBad.push("the copied text is not the Trade Desk tab's");
    if (WS_BANNED.test(notRead)) aiBad.push(`banned word in the lines this part adds: ${notRead.match(WS_BANNED)[0]}`);
    const aiOk = aiBad.length === 0;
    row.copy = { words: wordCount(copied), notRead: notRead.trim().slice(0, 1600), bad: aiBad };
    console.log(`${aiOk ? "PASS" : "FAIL"} customize tradedesk copy for AI at ${width}px: ${wordCount(copied)} words copied from the cards drawn; ${aiBad.length ? `problems ${JSON.stringify(aiBad)}` : "the collapsed level board, the hidden sizer and the cards in closed sections named, no read of the collapsed card copied"}`);
    for (const l of notRead.trim().split("\n").filter(Boolean)) console.log(`  not read: ${l}`);
    if (!aiOk) failed = true;
    // 5. A collapsed card reads nothing: the board polls every 30 s while drawn; collapsed, no request in 35 s.
    const waitMs = Math.max(0, 35_000 - (Date.now() - mark));
    await p.waitForTimeout(waitMs);
    const readsCollapsed = reqs.filter((t) => t >= mark + 300).length;
    const mark2 = Date.now();
    await w7Click(p, "widget-expand-desk-board");
    await p.locator('[data-testid="desk-board"], [data-testid="desk-board-unavailable"]').first().waitFor({ timeout: 30000 }).catch(() => {});
    // The cached reply is older than its 15 s of freshness by now, so the card asks again as it mounts (or on its 30 s poll).
    let readsAfter = 0;
    for (let k = 0; k < 36 && readsAfter === 0; k++) { await p.waitForTimeout(1000); readsAfter = reqs.filter((t) => t >= mark2).length; }
    const backDrawn = await p.evaluate(() => document.querySelectorAll('[data-testid="desk-board"], [data-testid="desk-board-unavailable"]').length);
    const zeroOk = readsCollapsed === 0 && readsAfter >= 1 && backDrawn === 1;
    console.log(`${zeroOk ? "PASS" : "FAIL"} customize tradedesk collapsed card reads at ${width}px: with the level board collapsed, ${readsCollapsed} /api/desk/board request(s) in ${Math.round((mark2 - mark) / 1000)} s (it polls every 30 s while drawn); expanded, it was drawn again (${backDrawn}) and read ${readsAfter} time(s)`);
    if (!zeroOk) failed = true;
    // Reset: the defaults again (order, nothing collapsed or hidden).
    await p.evaluate(() => window.scrollTo(0, 0));
    await w2Click(p, "widgets-toggle-tradedesk");
    await w2Click(p, "widgets-reset-tradedesk");
    await p.waitForTimeout(600);
    const r = await w2State(p, "tradedesk");
    await w2Click(p, "widgets-toggle-tradedesk");
    await p.waitForTimeout(800);
    const after = await w2State(p, "tradedesk");
    const resetOk = r.order.join(",") === W8_DEFAULTS.join(",") && r.collapsed.length === 0 && after.order.join(",") === W8_DEFAULTS.join(",") && !after.mainNoSwipe;
    const small = width < 1024 ? [...new Set([...c0.small, ...c1.small, ...c2.small])] : [];
    const tiny = width >= 1024 ? [...new Set([...c0.tiny, ...c1.tiny, ...c2.tiny])] : [];
    const words = w2Words([...new Map([...c0.words, ...c1.words, ...c2.words].map((x) => [`${x.id}|${x.text}`, x])).values()]);
    const over = words.filter((x) => !x.id.startsWith("widgets-addbox-") && x.words > CARD_WORD_BUDGET);
    const banned = words.filter((x) => WS_BANNED.test(x.text)).map((x) => x.id);
    const maxWords = Math.max(0, ...words.filter((x) => !x.id.startsWith("widgets-addbox-")).map((x) => x.words));
    const demoOk = saveText === "demo: not saved";
    const ok = defOk && swipeOff && moved && (sameOrder ?? true) && collapsedOk && hidOk && headOk && resetOk && small.length === 0 && tiny.length === 0 && over.length === 0 && banned.length === 0 && demoOk && midOverflow <= 0 && e0.overflowX <= 0 && done.overflowX <= 0 && after.overflowX <= 0;
    Object.assign(row, { moved, sameOrder, collapsed: boardLeft, zero: { readsCollapsed, readsAfter }, saveText, head, resetOrder: r.order, small, tiny, words, ok });
    w8Rows[`tradedesk-${width}`] = row;
    const cmpLine = (c, n) => `${c.diffs.length} difference(s) from the base build over ${n} parts, largest ${c.max} px, span ${c.span} px`;
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: default ${defOk ? "as before" : "differs"} (order ${d.order.join(", ")}; ${before && beforeOpen ? `as it opens ${cmpLine(cmp, W8_ANCHORS.length)}; every section open ${cmpLine(cmpOpen, W8_OPEN_ANCHORS.length)}; the tab's cards ${pushDown} px lower under the Customize row` : `base build not served${process.env.CI ? " (required in CI)" : ""}`}${missing.length ? `; missing ${missing.join(", ")}` : ""}); swipe off while customizing ${swipeOff}; moved ${moved}${sameOrder == null ? "" : `, same order at 390 and 1920 px ${sameOrder}`}; collapsed desk-board ${collapsedOk} (cards drawn ${boardLeft}), header with Expand ${headOk}${head ? ` (${head.btnW}x${head.btnH})` : ""}; hid desk-sizer ${hidOk}; reset ${resetOk}; save "${saveText}"; controls under 44 px ${small.length}, text under 13 px ${tiny.length}, words at most ${maxWords} (budget ${CARD_WORD_BUDGET}), banned ${banned.length}; overflowX ${Math.max(now.overflowX, nowOpen.overflowX, e0.overflowX, midOverflow, done.overflowX, after.overflowX)}`);
    for (const x of cmp.diffs) console.log(`  differs as it opens: ${x}`);
    for (const x of cmpOpen.diffs) console.log(`  differs with every section open: ${x}`);
    if (before) for (const [k] of W8_ANCHORS) { const x = now.boxes[k], y = before.boxes[k]; console.log(`  ${k.padEnd(9)} before ${y ? `${y.left}+${y.width} x ${y.height} at ${y.top}` : "missing"}, now ${x ? `${x.left}+${x.width} x ${x.height} at ${x.top}` : "missing"}`); }
    if (beforeOpen) for (const [k] of W8_OPEN_ANCHORS) { const x = nowOpen.boxes[k], y = beforeOpen.boxes[k]; console.log(`  open ${k.padEnd(9)} before ${y ? `${y.left}+${y.width} x ${y.height} at ${y.top}` : "missing"}, now ${x ? `${x.left}+${x.width} x ${x.height} at ${x.top}` : "missing"}`); }
    for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
    for (const x of tiny.slice(0, 8)) console.log(`  under 13 px: ${x}`);
    for (const x of words) console.log(`  ${x.id.startsWith("widgets-addbox-") ? "list" : x.words > CARD_WORD_BUDGET ? "OVER" : "ok  "} ${String(x.words).padStart(3)} words [${x.id}] ${x.text}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx2) await closeCtx(ctx2); if (ctx) await closeCtx(ctx); }
}

// Add to a board: a Trade Desk card onto a Workspace board, opened there, showing data with its one line.
const W8_DRAWN = { "desk-odte-map": '[data-testid="odte-map-card"]', "desk-events": '[data-testid="event-replay-card"]', "desk-setups": '[data-testid="setup-log-card"]' };
for (const [width, key, pick, want] of [[390, "desk-odte-map", "widget-board-new", null], [1024, "desk-events", "widget-board-pick-preset-confluence", "preset-confluence"], [1920, "desk-setups", "widget-board-pick-preset-flow", "preset-flow"]]) {
  if (!PARTS.has("W8")) break;
  const label = `customize tradedesk add to a board at ${width}px`;
  let ctx;
  try {
    const o = await w8Open({ width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 }, base);
    ctx = o.ctx;
    const p = o.p;
    await w2Click(p, "widgets-toggle-tradedesk");
    await w7Click(p, `widget-board-${key}`);
    await p.locator(`[data-testid="widget-board-menu-${key}"] [data-testid="widget-board-new"]`).waitFor({ timeout: 15000 });
    const menu = await w2Controls(p, "tradedesk");
    const menuText = (await p.locator(`[data-testid="widget-board-menu-${key}"]`).textContent()) || "";
    await w2Click(p, pick);
    const res = p.locator(`[data-testid="widget-board-result-${key}"]`);
    await res.waitFor({ timeout: 10000 });
    const resText = ((await res.textContent()) || "").replace(/\s+/g, " ").trim();
    const resOk = (await res.getAttribute("data-ok")) === "1";
    await shoot(p, p.locator(`[data-testid="widget-controls-${key}"]`).first(), `${OUT}/38-customize-tradedesk-board-${width}.png`).catch(() => {});
    await w2Click(p, "widget-board-open");
    await p.locator('[data-testid="ws-root"]').waitFor({ timeout: 30000 });
    await p.waitForTimeout(1500);
    const panel = p.locator(`[data-testid="ws-panel"][data-panel-key="${key}"]`).last();
    await panel.scrollIntoViewIfNeeded().catch(() => {});
    const drawn = await panel.locator(W8_DRAWN[key]).first().waitFor({ timeout: 45000 }).then(() => true).catch(() => false);
    const scope = ((await panel.locator('[data-testid="desk-card-scope"]').first().textContent({ timeout: 5000 }).catch(() => "")) || "").replace(/\s+/g, " ").trim();
    // Data, not a frame: the map's price in its header, past release rows, the log's count tiles.
    if (key === "desk-odte-map") await panel.locator('[data-testid="odte-map-card"]').filter({ hasText: /spot [\d,]+/ }).first().waitFor({ timeout: 30000 }).catch(() => {});
    if (key === "desk-events") await panel.locator('[data-testid="event-replay-rows"] tbody tr').first().waitFor({ timeout: 30000 }).catch(() => {});
    if (key === "desk-setups") await panel.locator('[data-testid="setup-log-counts"]').first().waitFor({ timeout: 30000 }).catch(() => {});
    const data = await panel.evaluate((el, key) => {
      if (key === "desk-odte-map") return ((el.querySelector('[data-testid="odte-map-card"]')?.textContent || "").match(/spot [\d,]+/) || [""])[0];
      if (key === "desk-events") return String(el.querySelectorAll('[data-testid="event-replay-rows"] tbody tr').length);
      return String(el.querySelectorAll('[data-testid="setup-log-counts"] > div').length);
    }, key).catch(() => "");
    const dataOk = key === "desk-odte-map" ? /^spot \d/.test(data) : Number(data) > 0;
    const ws = await p.evaluate((key) => {
      const root = document.querySelector('[data-testid="ws-root"]');
      const panels = document.querySelectorAll(`[data-testid="ws-panel"][data-panel-key="${key}"]`);
      return { board: root?.getAttribute("data-board-id") ?? null, has: panels.length, ticker: panels[panels.length - 1]?.getAttribute("data-ticker") ?? null, overflowX: document.documentElement.scrollWidth - innerWidth };
    }, key);
    await shoot(p, panel, `${OUT}/38-customize-tradedesk-board-${width}-workspace.png`).catch(() => {});
    const boardOk = want ? ws.board === want : /^b[0-9a-z]+/.test(ws.board || "") && !/^preset-/.test(ws.board || "");
    const small = width < 1024 ? menu.small : [];
    const bannedM = WS_BANNED.test(`${menuText} ${resText} ${scope}`);
    const scopeOk = /^The S&P 500 index, as on the Trade Desk tab\. It does not follow the board ticker\.$/.test(scope) && wordCount(scope) <= CARD_WORD_BUDGET;
    const ok = resOk && /demo: boards are not saved/i.test(resText) && boardOk && ws.has >= 1 && ws.ticker === "" && drawn && dataOk && scopeOk && small.length === 0 && !bannedM && ws.overflowX <= 0;
    w8Rows[`board-${width}`] = { key, resText, ws, drawn, data, scope, small, menuWords: wordCount(menuText), resultWords: wordCount(resText), ok };
    console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${key}: "${resText}" (${wordCount(resText)} words; menu ${wordCount(menuText)} words), the Workspace opened on ${ws.board} with ${ws.has} ${key} panel(s) on no ticker (${JSON.stringify(ws.ticker)}), drawn there ${drawn} with data ${dataOk} (${data || "none"}), its line "${scope}" (${wordCount(scope)} words), controls under 44 px ${small.length}, banned ${bannedM}, overflowX ${ws.overflowX}`);
    for (const x of small.slice(0, 8)) console.log(`  under 44 px: ${x}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}

// Links from Signals into a card on another tab (review of #377), at 1024 px: the link's card collapsed, then hidden.
// The layout is the demo's own (held on screen, not saved), so it is set in Customize on that tab first.
for (const [tab, name, link, card, shown, hiddenLine] of [
  ["heatseeker", "heatseeker path link", "today-open-map", "odte-forward", '[data-testid="quick-details-heat-forward"]', "Path to the close is hidden on the Heatseeker tab. Turn it on in Customize."],
  ["tradedesk", "tradedesk ladder link", "today-open-desk", "desk-odte-map", '[data-testid="odte-map-card"]', "0DTE map is hidden on the Trade Desk tab. Turn it on in Customize."],
]) {
  if (!PARTS.has("W8")) break;
  for (const mode of ["collapsed", "hidden"]) {
    const label = `customize ${name} on a ${mode} card at 1024px`;
    let ctx;
    try {
      const o = tab === "tradedesk" ? await w8Open({ width: 1024, height: 768 }, base) : await w7Open({ width: 1024, height: 768 }, base);
      ctx = o.ctx;
      const p = o.p;
      await w2Click(p, `widgets-toggle-${tab}`);
      await w7Click(p, mode === "collapsed" ? `widget-collapse-${card}` : `widget-hide-${card}`);
      await p.evaluate(() => window.scrollTo(0, 0));
      await w2Click(p, `widgets-toggle-${tab}`);
      const set = await w2State(p, tab);
      const setOk = mode === "collapsed" ? set.collapsed.includes(card) : !set.order.includes(card);
      await gotoTab(p, "signals");
      // The link is in the Today card's Details (kept in the page while the Details is closed).
      const clicked = await p.waitForFunction((id) => { const el = document.querySelector(`[data-testid="${id}"]`); if (!el) return false; el.click(); return true; }, link, { timeout: 30000 }).then(() => true).catch(() => false);
      await p.waitForFunction((x) => !!document.querySelector(`[role="tabpanel"][data-state="active"][id$="-content-${x}"]`), tab, { timeout: 20000 }).catch(() => {});
      await p.locator(`[data-testid="widgets-${tab}"]`).first().waitFor({ timeout: 30000 }).catch(() => {});
      let ok, said;
      if (mode === "collapsed") {
        const drawn = await p.locator(shown).first().waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
        await p.waitForTimeout(2500);
        const after = await w2State(p, tab);
        const view = await p.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top), inView: r.top < innerHeight && r.bottom > 0, open: el.closest('[data-testid^="quick-details-"]')?.getAttribute("data-open") ?? null }; }, shown);
        const notice = await p.locator(`[data-testid="${tab}-stack-notice"]`).count();
        ok = setOk && clicked && drawn && !after.collapsed.includes(card) && after.order.includes(card) && !!view && view.inView && view.open === "1" && notice === 0;
        said = `the card was expanded (collapsed now ${after.collapsed.includes(card)}), drawn ${drawn}, its section open ${view?.open === "1"}, in view ${view?.inView} (top ${view?.top} px), no notice (${notice})`;
      } else {
        const line = p.locator(`[data-testid="${tab}-stack-notice"]`).first();
        const seen = await line.waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
        const text = seen ? ((await line.textContent()) || "").replace(/\s+/g, " ").trim() : "";
        const after = await w2State(p, tab);
        const stillHidden = !after.order.includes(card) && (await p.locator(shown).count()) === 0;
        const close = seen ? await p.locator(`[data-testid="${tab}-stack-notice-close"]`).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), fs: parseFloat(getComputedStyle(el.parentElement).fontSize) }; }).catch(() => null) : null;
        ok = setOk && clicked && seen && text === hiddenLine && stillHidden && wordCount(text) <= CARD_WORD_BUDGET && !WS_BANNED.test(text) && !!close && close.fs >= 13 && after.overflowX <= 0;
        said = `the tab says "${text}" (${wordCount(text)} words, ${close?.fs} px), the card still hidden ${stillHidden}, overflowX ${after.overflowX}`;
      }
      await p.screenshot({ path: `${OUT}/38-customize-${tab}-link-${mode}.png`, fullPage: false }).catch(() => {});
      w8Rows[`link-${tab}-${mode}`] = { setOk, clicked, said, ok };
      console.log(`${ok ? "PASS" : "FAIL"} ${label}: with ${card} ${mode} in Customize (${setOk}), the Signals link "${link}" was clicked (${clicked}) and opened the tab: ${said}`);
      if (!ok) failed = true;
      await closeCtx(ctx);
    } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
  }
}
if (PARTS.has("W8")) writeFileSync(`${OUT}/38-customize-tradedesk.json`, JSON.stringify(w8Rows, null, 1));
// ── Part W9: Copy image on every card (owner, Sunday, December 13, 2026) ─────────────────────────────────────────────
// At 390 and 1024 px on the sample edition: on each tab with a Customize stack (Signals, Regime, Outlook, Chart, Models,
// Heatseeker, Trade Desk), every card the toolbar's "Image" list offers is pressed, with two of the cards inside them;
// Flow Tide's own button at the right of its Details row on Signals; Models again on the Week view (the week board);
// and every panel of a Workspace board (Confluence, with Flow Tide) from its header. CI's headless Chromium refuses the
// image clipboard and has no share sheet, so each picture comes down as a file: it is read back and must be a PNG
// under Discord's 8 MB limit, sized as the page says, not blank (a share of its pixels away from the ground and the
// card's panel), captured (not the text fallback), holding the card asked for (strings read from that card on the page
// found in the captured node's text, window.__bcCardImage), with the header (name, the Eastern time with the full
// date and year), the wordmark and the notice, no house-banned word around the card and nothing private.
// One line per tab and width ("copy image <tab> at <w>px"), grepped by the workflow; examples in
// SCAN_OUT/40-copy-image-<tab>-<card>-<width>.png and every picture's facts in SCAN_OUT/40-copy-image.json.
const W9_TABS = ["signals", "regime", "outlook", "chart", "models", "heatseeker", "tradedesk"];
const W9_SAID = ["Image saved", "Image copied", "Image ready to share"];
// The account's own text (an email, the access key, a password field, the sign-out control). A variable's name a card
// asks the owner to set (NASA_API_KEY on Cosmos) is not a secret and is not matched.
const W9_PRIVATE = /[\w.+-]+@[\w-]+\.[a-z]{2,}\b|access[ _-]?key|password|BATCAVE_ACCESS_KEY|Sign out/i;
// The cards whose pictures are kept for the report (tab, the list's id or a button's test id, the file's card name).
const W9_KEEP = { "signals:card-image-signals-tide-flow-tide": "flow-tide", "chart:net-premium": "net-premium", "chart:chart-price": "chart-price", "heatseeker:heat-grid": "heat-grid",
  "heatseeker:heat-header": "heat-header", "regime:thermal-heatmap": "thermal-heatmap", "tradedesk:desk-odte-map": "odte-map", "chart:chart-ticker": "chart-ticker", "models:models-record": "models-record", "models-week:models-view": "week-board", "models-week:models-week-days": "week-days", "tradedesk:desk-board": "desk-board", "tradedesk:desk-close": "desk-close",
  "workspace:flow-tide": "flow-tide", "workspace:options-flow": "options-flow", "regime:regime-panel": "regime-panel", "outlook:outlook-header": "outlook-header",
  "signals:flow-tide-5d": "flow-tide-5d", "chart:net-premium-1d": "net-premium-1d", "chart:net-premium-5d": "net-premium-5d", "chart:chart-price-first": "chart-price-first-tf", "chart:chart-price-1m": "chart-price-1m",
  "models:models-view": "today-view", "models-month:models-view": "month-view", "models-quarter:models-view": "quarter-view",
  "workspace:confluence-flow-tide": "confluence-flow-tide", "workspace:gex-sniper-greek-map": "gex-sniper-greek-map", "workspace:flow-net-premium": "flow-net-premium", "workspace:mag7-premium-net-premium": "mag7-net-premium",
  "outlook:outlook-chart": "outlook-chart", "tradedesk:desk-playbook": "desk-playbook",
  "workspace:type-ticker-flow": "type-ticker-flow", "workspace:type-whale-flow": "type-whale-flow", "workspace:type-desk-sizer": "type-desk-sizer" };
const w9Rows = [];
// Runs in the page: strings that only the card asked for holds (its heading and its longest short texts).
function w9CardStrings([kind, tab, id, what]) {
  let nodes = [];
  if (kind === "stack") {
    const root = document.querySelector(`[data-testid="widgets-${tab}"]`);
    const mark = root && Array.from(root.querySelectorAll("[data-widget]")).find((el) => el.getAttribute("data-widget") === id && el.closest(`[data-testid="widgets-${tab}"]`) === root);
    if (mark) {
      // A bare stack's hidden marker: the card is what lies between it and its hidden end mark.
      if (mark.hasAttribute("hidden")) { for (let n = mark.nextElementSibling; n && n.getAttribute("data-widget-end") !== id && !n.hasAttribute("data-widget"); n = n.nextElementSibling) nodes.push(n); }
      else nodes = Array.from(mark.children).filter((k) => !k.matches('[data-testid^="widget-controls-"]'));
      nodes = nodes.filter((n) => n.getClientRects().length > 0);
    }
  } else if (kind === "inner") nodes = Array.from(document.querySelectorAll(`[data-card="${id}"]`)).slice(0, 1);
  // A panel off screen is paused (the list brings it on screen before its picture): nothing to compare it with yet.
  else if (kind === "ws") { const b = document.querySelector(`[data-testid="ws-panel-body-${id}"]`); nodes = b && !b.querySelector('[data-testid="ws-panel-paused"]') ? Array.from(b.children) : []; }
  else if (kind === "details") { const btn = document.querySelector(`[data-testid="${id}"]`); const c = btn && btn.closest("[data-card]"); nodes = c ? [c] : []; }
  // The caveats the card marks (data-bc-image-caveat: "not a forecast"), which its picture must keep.
  if (what === "caveats") return nodes.flatMap((n) => Array.from(n.querySelectorAll("[data-bc-image-caveat]"))).map((e) => (e.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean);
  const out = [];
  const seen = new Set();
  for (const n of nodes) {
    const tw = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    for (let t = tw.nextNode(); t; t = tw.nextNode()) {
      const el = t.parentElement, s = (t.textContent || "").replace(/\s+/g, " ").trim();
      if (!el || s.length < 4 || s.length > 40 || seen.has(s) || el.closest("svg, [aria-hidden='true'], [data-bc-image-skip], [hidden], details:not([open]) > :not(summary), [role='tooltip'], .recharts-tooltip-wrapper")) continue;
      const r = el.getBoundingClientRect();
      // Drawn: a closed <details> keeps its content laid out but not drawn (content-visibility), so ask the browser.
      if (!(r.width > 0 && r.height > 0) || getComputedStyle(el).visibility === "hidden" || (typeof el.checkVisibility === "function" && !el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }))) continue;
      seen.add(s); out.push(s);
    }
  }
  return out.sort((a, b) => b.length - a.length).slice(0, 3);
}
// Runs in the page: the picture read back (from the file that came down) and the capture's facts.
async function w9Read(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const bmp = await createImageBitmap(new Blob([u], { type: "image/png" }));
  const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
  const grounds = [[6, 10, 18], [13, 20, 34]];
  let n = 0, lit = 0;
  const colors = new Set();
  const stepY = Math.max(1, Math.floor(c.height / 160)), stepX = Math.max(1, Math.floor(c.width / 120));
  for (let y = Math.floor(c.height * 0.12); y < c.height * 0.9; y += stepY) {
    const line = g.getImageData(0, y, c.width, 1).data;
    for (let x = 0; x < c.width; x += stepX) {
      const i = x * 4; n++;
      if (grounds.every((q) => Math.abs(line[i] - q[0]) + Math.abs(line[i + 1] - q[1]) + Math.abs(line[i + 2] - q[2]) > 24)) lit++;
      colors.add(`${line[i] >> 4},${line[i + 1] >> 4},${line[i + 2] >> 4}`);
    }
  }
  const corner = Array.from(g.getImageData(2, 2, 1, 1).data);
  const h = window.__bcCardImage?.last ?? null;
  c.width = 0; c.height = 0;
  return { width: bmp.width, height: bmp.height, share: n ? lit / n : 0, colors: colors.size, corner, hook: h ? { ...h } : null, count: window.__bcCardImage?.count ?? 0 };
}
// Presses one Copy image control and judges the picture that comes down.
async function w9Press(p, { tab, width, kind, id, title, click, keepId = null }) {
  const before = await p.evaluate(() => window.__bcCardImage?.count ?? 0);
  // The pointer off every card first: a chart's hover readout ("Strike 748") is not the card (it goes at the press).
  await p.mouse.move(1, 1).catch(() => {});
  await p.waitForTimeout(150);
  const want = await p.evaluate(w9CardStrings, [kind, tab === "models-week" ? "models" : tab, id]).catch(() => []);
  const caveats = await p.evaluate(w9CardStrings, [kind, tab === "models-week" ? "models" : tab, id, "caveats"]).catch(() => []);
  const dl = p.waitForEvent("download", { timeout: 90000 }).catch(() => null);
  const t0 = Date.now();
  let saidSel = null;
  try { saidSel = await click(); } catch (e) { return { tab, width, id, ok: false, why: [`not pressed: ${String(e?.message || e).split("\n")[0]}`] }; }
  const d = await dl;
  await p.waitForFunction((n) => (window.__bcCardImage?.count ?? 0) > n && !!window.__bcCardImage.last?.outcome, before, { timeout: 30000 }).catch(() => {});
  const ms = Date.now() - t0;
  const said = saidSel ? await p.evaluate((sel) => { const el = document.querySelector(sel); return el ? { text: el.textContent.trim(), outcome: el.getAttribute("data-outcome"), shown: !el.classList.contains("sr-only") && el.getBoundingClientRect().width > 1 } : null; }, saidSel).catch(() => null) : null;
  const why = [];
  let buf = null;
  if (!d) why.push("no file came down");
  else { try { buf = readFileSync(await d.path()); } catch { why.push("the file was not read"); } }
  const png = buf && buf.length > 24 && buf.toString("ascii", 1, 4) === "PNG" ? { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null;
  if (buf && !png) why.push("not a PNG");
  const r = buf ? await p.evaluate(w9Read, buf.toString("base64")).catch((e) => ({ error: String(e?.message || e) })) : null;
  const h = r?.hook ?? null;
  if (!h || r.count <= before) why.push("the capture's facts were not left");
  if (buf && buf.length > 7.5 * 1024 * 1024) why.push(`${(buf.length / 1048576).toFixed(2)} MB, over 7.5 MB`);
  if (png && h && (png.w !== h.width || png.h !== h.height)) why.push(`PNG ${png.w} by ${png.h}, the page said ${h.width} by ${h.height}`);
  if (png && png.w < 700) why.push(`only ${png.w} px wide`);
  if (r && !r.error && !(r.share >= 0.015 && r.colors >= 4)) why.push(`blank: ${(r.share * 100).toFixed(1)}% drawn, ${r.colors} colours`);
  if (r && r.corner && r.corner[0] + r.corner[1] + r.corner[2] > 120) why.push("the ground is not dark");
  if (h?.fallback) why.push(`the text fallback (${h.reason}; captured ${JSON.stringify(h.nodes ?? [])})`);
  const texts = h?.texts ?? [];
  const all = texts.join(" \n ");
  if (h && !texts.some((t) => t === h.title)) why.push("the card's name is not in the header");
  if (h && !/As of \d{1,2}:\d{2} (AM|PM) ET, [A-Z][a-z]{2} \d{1,2}, \d{4}/.test(all)) why.push("no Eastern time with the full date and year");
  if (h && !(texts.includes("BATCAVE") && texts.some((t) => /Not financial advice\.$/.test(t)))) why.push("no wordmark and notice");
  if (h && !texts.includes("SAMPLE DATA")) why.push("no sample data ribbon on the demo edition");
  // Our own words only: the frame (time, ribbon, wordmark, source, notice, cut pill) and the status line. The card's name
  // and ticker in the header come from the page (a coin's name, a headline) and are the person's content, not ours.
  const pageWords = new Set([h?.title, h?.ticker, h?.ticker ? String(h.ticker).toUpperCase() : null].filter(Boolean).map((x) => String(x).replace(/\s+/g, " ").trim()));
  const ownTexts = h?.fallback ? texts.filter((t) => /^(As of |BATCAVE$|SAMPLE DATA$|Continues in the app$)|Not financial advice\.$/.test(t)) : texts.filter((t) => !pageWords.has(t.replace(/\s+/g, " ").trim()));
  // Readable in a chat (owner, 2026-12-20: the pictures are read in Discord at about 550 px wide): the card's body text
  // (the size four fifths of its letters are at or above) is at least 11 px there.
  if (h && !h.fallback && h.text550 && !(h.text550.body >= 11)) why.push(`body text ${h.text550.body} px at 550 px wide (smallest ${h.text550.min} px; ${h.reflowed ? "laid out at a chat's width" : "drawn as it stands"})`);
  // A caveat that qualifies the card's numbers is never cut: each one the card marks is in the picture, on the card
  // or drawn in the frame under it.
  const lostCaveats = caveats.filter((c) => !(h?.caveats ?? []).includes(c));
  const frameCaveats = (h?.caveatsInFrame ?? []).filter((c) => !texts.some((t) => c.startsWith(t) || t.startsWith(c.split(" ").slice(0, 3).join(" "))));
  // No control that does nothing in a paste (Copy for AI, Image, a Details toggle) is drawn in the picture.
  if (h && !h.fallback && (h.controlsDrawn ?? []).length) why.push(`controls drawn: ${h.controlsDrawn.join(", ")}`);
  if (h && !h.fallback && (lostCaveats.length || frameCaveats.length)) why.push(`caveat cut: ${JSON.stringify([...lostCaveats, ...frameCaveats])}`);
  const banned = [...ownTexts, ...(said?.text ? [said.text] : [])].filter((t) => W6_BANNED.test(t));
  if (banned.length) why.push(`banned word in our own frame or status words: ${banned.join(" | ")}`);
  const nodeText = (h?.nodeText || "").replace(/\s+/g, " ").toLowerCase();
  // Strings read on the page just before the press; a clock that ticks between may miss one of three.
  const missing = want.filter((s) => !nodeText.includes(s.replace(/\s+/g, " ").toLowerCase()));
  if (h && want.length && want.length - missing.length < (want.length >= 3 ? 2 : 1)) why.push(`the captured card does not hold ${JSON.stringify(missing)} (captured ${JSON.stringify(h.nodes ?? [])})`);
  if (h && W9_PRIVATE.test(`${all} ${h.nodeText || ""}`)) why.push(`private text: ${(`${all} ${h.nodeText || ""}`).match(W9_PRIVATE)[0]}`);
  const nodeBanned = W6_BANNED.test(h?.nodeText || "") ? (h.nodeText.match(W6_BANNED) || [])[0] : null;
  if (said && !(W9_SAID.includes(said.text) && said.shown)) why.push(`said "${said.text}"`);
  if (h && h.outcome !== "saved" && h.outcome !== "copied" && h.outcome !== "shared") why.push(`outcome ${h.outcome}`);
  // Kept for the report: the named ones, and the first two cards of each tab with no stack.
  const keep = W9_KEEP[`${tab}:${keepId ?? id}`] ?? (kind === "dom" && /^tab-[12]-/.test(id) && !W9_STACKS.has(tab) ? id.slice(0, 40) : null);
  if (buf && keep) writeFileSync(`${OUT}/40-copy-image-${tab.startsWith("models") ? "models" : tab}-${keep}-${width}.png`, buf);
  return { tab, width, id, title, ok: why.length === 0, why, ms, bytes: buf?.length ?? 0, png, share: r?.share ?? null, colors: r?.colors ?? null, nodeBanned, want,
    hash: w9Hash(buf), nodeText: h?.nodeText ?? "", viewText: (h?.nodeText ?? "").replace(/\s+/g, " ").slice(0, 400),
    facts: h ? { width: h.width, height: h.height, scale: h.scale, cardWidth: h.cardWidth, cardHeight: h.cardHeight, cut: h.cut, fallback: h.fallback, fonts: h.fonts, skipped: h.skipped, ms: h.ms, outcome: h.outcome,
      reflowed: h.reflowed, charts: h.charts, reflowWhy: h.reflowWhy ?? null, text550: h.text550, caveats: h.caveats, caveatsInFrame: h.caveatsInFrame } : null, buf: keep ? null : buf };
}
// CI's headless Chromium refuses the image clipboard and has no share sheet; both are made to say so here, whatever
// the runner's build, so every picture comes down as a file to be read back.
async function w9NoClipboard(p) {
  await p.evaluate(() => {
    try { if (navigator.clipboard) Object.defineProperty(navigator.clipboard, "write", { configurable: true, value: () => Promise.reject(new DOMException("refused", "NotAllowedError")) }); } catch { /* none to refuse */ }
    try { Object.defineProperty(navigator, "share", { configurable: true, value: undefined }); } catch { /* none to take away */ }
  }).catch(() => {});
}
// The stack's list, then each card in it.
async function w9Stack(p, tab, width, label = tab, only = null) {
  const rows = [];
  const open = async () => {
    const b = p.locator(`[data-testid="widgets-image-${tab}"]`).first();
    await b.scrollIntoViewIfNeeded().catch(() => {});
    if ((await b.getAttribute("aria-expanded")) !== "true") await b.click({ timeout: 8000 });
    await p.locator(`[data-testid="widgets-image-menu-${tab}"]`).waitFor({ timeout: 8000 });
  };
  await p.evaluate(() => window.scrollTo(0, 0));
  // The list is read once, from the cards drawn when it opens: on Models the model view and the nearest level draw
  // after their reads, so they are waited for (at 1024 px they were not yet drawn in two runs of #383).
  if (tab === "models") {
    await p.locator('[data-testid="batcave-chart"]').first().waitFor({ timeout: 45000 }).catch(() => {});
    await p.waitForFunction(() => !/reading…/.test(document.querySelector('[data-testid="models-opening-read"]')?.textContent ?? ""), null, { timeout: 30000 }).catch(() => {});
  }
  // Edge Lab's briefing is one card while it is built and nine once it is drawn, so a list read before then names cards
  // that are gone by the second press (in the session it takes longer to build).
  if (tab === "edgelab") await p.waitForFunction(() => document.querySelector('[data-testid="edge-briefing-panel"]') && !document.querySelector('[data-testid="briefing-skeleton"]'), null, { timeout: 60000 }).catch(() => {});
  const tb = await p.locator(`[data-testid="widgets-image-${tab}"]`).first().boundingBox().catch(() => null);
  await open();
  const items = await p.evaluate((tab) => Array.from(document.querySelectorAll(`[data-testid="widgets-image-menu-${tab}"] [data-testid^="widgets-image-item-"]`)).map((el) => {
    const r = el.getBoundingClientRect();
    return { id: el.getAttribute("data-testid").slice("widgets-image-item-".length), title: el.textContent.trim(), h: Math.round(r.height), inner: el.className.includes("pl-6") };
  }), tab);
  await p.keyboard.press("Escape").catch(() => {});
  // The stack's cards, two of the cards inside them, then the tab's other cards (ids "tab-<n>"), at most W9_TAB_CAP.
  const isTab = (x) => x.id.startsWith("tab-");
  const stackItems = items.filter((x) => !x.inner && !isTab(x) && (!only || only(x))), innerItems = only ? [] : items.filter((x) => x.inner).slice(0, 2);
  const tabItems = only ? [] : items.filter(isTab).slice(0, W9_TAB_CAP);
  for (const it of [...stackItems, ...innerItems, ...tabItems]) {
    const sub = it.inner ? it.id.split("--").slice(1).join("--") : it.id;
    rows.push(await w9Press(p, { tab: label, width, kind: isTab(it) ? "dom" : it.inner ? "inner" : "stack", id: sub, title: it.title, click: async () => {
      await open();
      await p.locator(`[data-testid="widgets-image-item-${it.id}"]`).click({ timeout: 8000 });
      return `[data-testid="widgets-image-said-${tab}"]`;
    } }));
    await p.waitForTimeout(300);
  }
  const small = width < 1024 ? [...(tb && (tb.height < 44 || tb.width < 44) ? [`toolbar ${Math.round(tb.width)}x${Math.round(tb.height)}`] : []), ...items.filter((x) => x.h < 44).map((x) => `${x.id} ${x.h}px`)] : [];
  return { rows, offered: items.length, small };
}
// Every section a tab can open, opened (QuickDetails ids; the Trade Desk's four), so every card is drawn and pressed.
const W9_QUICK = ["chart-context", "chart-older-outlook", "coin-projection-detail", "coin-projection-macro-detail", "crypto-context", "crypto-structure", "heat-forward", "heat-levels", "models-detail", "models-longer", "models-record", "oi-follow-lines",
  "regime-seasonality-research", "regime-themes", "regime-web", "signals-detail", "signals-flow", "stock-projection-detail", "ticker-flow", "ticker-map", "ticker-moves", "ticker-offexchange", "ticker-range", "today-spx-moves", ...W8_SECTIONS];
const W9_STACKS = new Set(["signals", "regime", "outlook", "chart", "models", "heatseeker", "tradedesk"]);
// A tab's run: which tab, and for Models which view (each pressed again on its own view).
const W9_VIEWS = { "models-week": "btn-horizon-weekly", "models-month": "btn-horizon-monthly", "models-quarter": "btn-horizon-quarterly" };
const W9_TAB_RUNS = ["signals", "regime", "outlook", "chart", "models", "models-week", "models-month", "models-quarter", "heatseeker", "tradedesk", "cosmos", "news", "takefive", "edgelab", "crypto"];
const W9_PRESETS = ["gex-sniper", "confluence", "flow", "mag7-premium"];
// Cards found on a tab beyond its stack (the "tab-" entries) pressed per run, so a long tab stays inside the shard's time.
const W9_TAB_CAP = 24;
async function w9Open(vp, tab, browser = b) {
  const ctx = await browser.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.addInitScript((ids) => { try { for (const id of ids) localStorage.setItem(`batcave:quick:${id}`, "1"); } catch { /* storage blocked */ } }, W9_QUICK);
  const p = await ctx.newPage();
  p.setDefaultTimeout(45000);
  await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, tab);
  await p.locator(W9_STACKS.has(tab) ? `[data-testid="widgets-${tab}"]` : `[data-testid="tab-image-bar-${tab}"]`).first().waitFor({ timeout: 60000 });
  await p.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(3000);
  return { ctx, p };
}
// One card pressed in two states of its own switch (a timeframe): the pictures differ and each holds its state.
async function w9Switch(p, { tab, width, label, press, flip, mark, keep }) {
  const a = await press(`${label}-a`, null);
  await flip();
  await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const z = await press(`${label}-b`, keep);
  const why = [];
  if (!a.hash || !z.hash || a.hash === z.hash) why.push("the two pictures are the same");
  const ma = mark(a.nodeText || ""), mz = mark(z.nodeText || "");
  if (!(ma.ok && mz.ok)) why.push(`the captured cards do not show their own state (${ma.said}; ${mz.said})`);
  return { tab, width, id: `${label} (two states)`, title: label, ok: why.length === 0 && a.ok && z.ok, why: [...why, ...a.why, ...z.why], ms: a.ms + z.ms, bytes: Math.max(a.bytes, z.bytes), png: z.png, share: z.share, facts: z.facts, states: [ma.said, mz.said] };
}
const w9Hash = (buf) => (buf ? createHash("sha1").update(buf).digest("hex").slice(0, 12) : null);
const w9Views = {};
for (const width of [390, 1024]) {
  const vp = { width, height: width < 1024 ? 844 : 768 };
  const runs = [...(PARTS.has("W9") ? W9_TAB_RUNS.map((t) => ({ tab: t, label: t })) : []),
    ...(PARTS.has("W9W") ? [...W9_PRESETS.map((id) => ({ tab: "workspace", board: id, label: `workspace-${id}` })), ...(width === 1024 ? [{ tab: "workspace", types: true, label: "workspace-types" }] : [])] : [])];
  const wsSeen = new Set();
  for (const run of runs) {
    let ctx;
    const label = run.label;
    try {
      let p, rows = [], offered = 0, small = [];
      if (run.tab === "workspace") {
        const o = await wsOpen(vp); ctx = o.ctx; p = o.p;
        const boardPanels = () => p.evaluate(() => Array.from(document.querySelectorAll('[data-testid="ws-panel"]')).map((el) => ({ id: el.getAttribute("data-panel-id"), key: el.getAttribute("data-panel-key") })));
        let targets = [];
        if (run.types) {
          // Every panel type no preset holds, added to boards on screen (the demo keeps them on screen only), 30 a board.
          await p.click('[data-testid="ws-add"]');
          const keys = await p.evaluate(() => Array.from(document.querySelectorAll('[data-testid^="ws-add-"]')).map((el) => el.getAttribute("data-testid").slice(7)).filter((k) => !["search", "close", "list"].includes(k)));
          await p.click('[data-testid="ws-add-close"]').catch(() => {});
          const missing = keys.filter((k) => !wsSeen.has(k));
          offered = keys.length;
          for (const [bi, chunk] of [missing.slice(0, 30), missing.slice(30, 60), missing.slice(60)].entries()) {
            if (!chunk.length) continue;
            await wsPick(p, ["preset-flow", "preset-confluence", "preset-gex-sniper"][bi]);
            const have = new Set((await boardPanels()).map((x) => x.id));
            for (const k of chunk) {
              await p.click('[data-testid="ws-add"]').catch(() => {});
              await p.fill('[data-testid="ws-add-search"]', "").catch(() => {});
              await p.click(`[data-testid="ws-add-${k}"]`, { timeout: 5000 }).catch(() => small.push(`could not add ${k}`));
              await p.waitForTimeout(250);
            }
            const added = (await boardPanels()).filter((x) => !have.has(x.id) && chunk.includes(x.key));
            for (const k of chunk) if (!added.some((x) => x.key === k)) small.push(`${k} not on the board`);
            for (const pn of added) {
              await w9NoClipboard(p);
              await p.evaluate(() => window.scrollTo(0, 0));
              rows.push(Object.assign(await w9Press(p, { tab: "workspace", width, kind: "ws", id: pn.id, keepId: `type-${pn.key}`, title: pn.key, click: async () => {
                await p.locator('[data-testid="widgets-image-workspace"]').first().click({ timeout: 8000 });
                await p.locator(`[data-testid="widgets-image-item-${pn.id}"]`).click({ timeout: 8000 });
                return '[data-testid="widgets-image-said-workspace"]';
              } }), { id: pn.key }));
              await p.waitForTimeout(250);
            }
          }
        } else {
          await wsPick(p, `preset-${run.board}`);
          await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
          await p.waitForTimeout(2500);
          targets = await boardPanels();
          offered = targets.length;
          for (const [i, pn] of targets.entries()) {
            wsSeen.add(pn.key);
            const btn = p.locator(`[data-testid="ws-panel-image-${pn.id}"]`).first();
            const header = (await btn.count()) > 0 && i % 2 === 0;
            await w9NoClipboard(p);
            if (header) {
              // The panel's own header button (every other panel), on screen and drawn first.
              await btn.scrollIntoViewIfNeeded().catch(() => {});
              await p.waitForFunction((id) => document.querySelector(`[data-panel-id="${id}"]`)?.getAttribute("data-on-screen") === "1", pn.id, { timeout: 10000 }).catch(() => {});
              await p.waitForTimeout(2000);
              const bb = await btn.boundingBox().catch(() => null);
              if (width < 1024 && bb && (bb.height < 44 || bb.width < 44)) small.push(`ws-panel-image-${pn.id} ${Math.round(bb.width)}x${Math.round(bb.height)}`);
            } else await p.evaluate(() => window.scrollTo(0, 0));
            const row = await w9Press(p, { tab: "workspace", width, kind: "ws", id: pn.id, keepId: `${run.board}-${pn.key}`, title: pn.key, click: async () => {
              if (header) { await btn.click({ timeout: 8000 }); return `[data-testid="ws-panel-image-${pn.id}-said"]`; }
              await p.locator('[data-testid="widgets-image-workspace"]').first().click({ timeout: 8000 });
              await p.locator(`[data-testid="widgets-image-item-${pn.id}"]`).click({ timeout: 8000 });
              return '[data-testid="widgets-image-said-workspace"]';
            } });
            row.id = `${pn.key}${header ? " (header)" : " (board list)"}`;
            rows.push(row);
            await p.waitForTimeout(250);
          }
        }
      } else {
        const tab = run.tab.startsWith("models") ? "models" : run.tab;
        const o = await w9Open(vp, tab); ctx = o.ctx; p = o.p;
        if (W9_VIEWS[run.tab]) {
          await w2Click(p, W9_VIEWS[run.tab]);
          await p.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
          if (run.tab === "models-week") await w6Week(p); else await p.waitForTimeout(4000);
        }
        await w9NoClipboard(p);
        const press = (opts) => w9Press(p, { tab: run.tab, width, ...opts });
        if (run.tab === "signals") {
          // Flow Tide's own button at the right of its Details row, at 1D and at 5D.
          const id = "card-image-signals-tide-flow-tide";
          const btn = p.locator(`[data-testid="${id}"]`).first();
          await btn.scrollIntoViewIfNeeded().catch(() => {});
          await p.waitForFunction(() => document.querySelector('[data-testid="panel-signals-tide-flow-tide"]')?.getAttribute("data-state") !== "loading", null, { timeout: 30000 }).catch(() => {});
          await p.waitForTimeout(1500);
          const bb = await btn.boundingBox().catch(() => null);
          const rowBox = await p.locator('[data-testid="card-details-toggle-signals-tide-flow-tide"]').first().boundingBox().catch(() => null);
          const one = (keepId) => press({ kind: "details", id, keepId, title: "Flow Tide", click: async () => { await btn.click({ timeout: 8000 }); return `[data-testid="${id}-said"]`; } });
          const r = await w9Switch(p, { tab: "signals", width, label: "flow-tide 1D to 5D",
            press: (_l, keep) => one(keep ?? id), keep: "flow-tide-5d",
            flip: async () => { await p.locator('[data-testid="signals-tide-flow-tide-range-5D"]').first().click({ timeout: 8000 }); },
            mark: (t) => ({ ok: true, said: /times ET, 20\d\d/.test(t) ? "5D (times ET with the year)" : "1D" }) });
          // The first picture is 1D (no year caption), the second 5D (the caption with the year).
          if (!(r.states[0] === "1D" && r.states[1].startsWith("5D"))) { r.ok = false; r.why.push(`states ${r.states.join(" then ")}`); }
          if (!bb || !rowBox || bb.height > rowBox.height + 1 || Math.abs(bb.y + bb.height - (rowBox.y + rowBox.height)) > 1 || (width < 1024 && (bb.height < 44 || bb.width < 44))) { r.ok = false; r.why.push(`the Details row button is ${bb ? `${Math.round(bb.width)}x${Math.round(bb.height)}` : "missing"} in a ${rowBox ? Math.round(rowBox.height) : "?"} px row`); }
          rows.push(r);
          await p.evaluate(() => window.scrollTo(0, 0));
        }
        if (run.tab === "chart") {
          // Net premium at 1D and 5D from its Details row; the price chart at its first timeframe and at 1M from the list.
          const npId = await p.evaluate(() => document.querySelector('[data-testid^="card-image-"][data-testid$="-net-premium"]')?.getAttribute("data-testid") ?? null);
          if (npId) {
            const card = npId.slice("card-image-".length);
            const btn = p.locator(`[data-testid="${npId}"]`).first();
            await btn.scrollIntoViewIfNeeded().catch(() => {});
            await p.waitForTimeout(1500);
            rows.push(await w9Switch(p, { tab: "chart", width, label: "net-premium 1D to 5D", keep: "net-premium-5d",
              press: (_l, keep) => press({ kind: "details", id: npId, keepId: keep ?? "net-premium-1d", title: "Net premium", click: async () => { await btn.click({ timeout: 8000 }); return `[data-testid="${npId}-said"]`; } }),
              flip: async () => { await p.locator(`[data-testid="${card}-range-5D"]`).first().click({ timeout: 8000 }); },
              mark: (t) => ({ ok: true, said: /times ET, 20\d\d/.test(t) ? "5D" : "1D" }) }));
            const last = rows[rows.length - 1];
            if (!(last.states[0] === "1D" && last.states[1] === "5D")) { last.ok = false; last.why.push(`states ${last.states.join(" then ")}`); }
          } else small.push("no Net premium Details-row button on the Chart tab");
          await p.evaluate(() => window.scrollTo(0, 0));
          const tfNow = await p.evaluate(() => Array.from(document.querySelectorAll('[data-testid^="tf-"]')).find((el) => /bg-cyan/.test(el.className))?.textContent?.trim() ?? null);
          const viaList = (keep) => press({ kind: "stack", id: "chart-price", keepId: keep, title: "Chart with overlays", click: async () => {
            const tb = p.locator('[data-testid="widgets-image-chart"]').first();
            await tb.scrollIntoViewIfNeeded().catch(() => {});
            await tb.click({ timeout: 8000 });
            await p.locator('[data-testid="widgets-image-item-chart-price"]').click({ timeout: 8000 });
            return '[data-testid="widgets-image-said-chart"]';
          } });
          const candles = (t) => (t.match(/(\d[\d,]*) candles/) || [])[1] ?? null;
          const r = await w9Switch(p, { tab: "chart", width, label: `chart-price ${tfNow ?? "?"} to 1M`, keep: "chart-price-1m",
            press: (_l, keep) => viaList(keep ?? "chart-price-first"),
            flip: async () => { const t = p.locator('[data-testid="tf-1M"]').first(); await t.scrollIntoViewIfNeeded().catch(() => {}); await t.click({ timeout: 8000 }); await p.waitForTimeout(2000); await p.evaluate(() => window.scrollTo(0, 0)); },
            mark: (t) => ({ ok: !!candles(t), said: `${candles(t) ?? "no"} candles` }) });
          if (r.states[0] === r.states[1]) { r.ok = false; r.why.push(`the same candle count at ${tfNow} and 1M`); }
          rows.push(r);
        }
        const s = await w9Stack(p, tab, width, run.tab, W9_VIEWS[run.tab] ? (it) => /^models-/.test(it.id) && !it.inner : null);
        rows.push(...s.rows);
        offered = s.offered; small.push(...s.small);
        if (tab === "models") { const v = s.rows.find((r) => r.id === "models-view"); if (v) w9Views[`${run.tab}:${width}`] = v.viewText ?? ""; }
      }
      for (const r of rows) { if (r.buf) { r.keepBuf = r.buf; } }
      const okN = rows.filter((r) => r.ok).length;
      const fails = rows.filter((r) => !r.ok);
      const ok = rows.length > 0 && fails.length === 0 && small.length === 0;
      const biggest = rows.reduce((a, r) => (r.bytes > (a?.bytes ?? 0) ? r : a), null);
      if (biggest?.keepBuf) writeFileSync(`${OUT}/40-copy-image-${label}-largest-${width}.png`, biggest.keepBuf);
      for (const r of rows) { delete r.buf; delete r.keepBuf; delete r.nodeText; w9Rows.push({ ...r, run: label }); }
      const kb = (r) => `${Math.round(r.bytes / 1024)} KB`;
      console.log(`${ok ? "PASS" : "FAIL"} copy image ${label} at ${width}px: ${okN} of ${rows.length} pictures good (${offered} offered); cards ${rows.map((r) => r.id).join(", ")}; largest ${biggest ? `${biggest.id} ${kb(biggest)} ${biggest.png ? `${biggest.png.w} by ${biggest.png.h}` : ""}` : "none"}; slowest ${Math.max(0, ...rows.map((r) => r.ms))} ms; problems ${small.length}`);
      for (const r of rows) console.log(`  ${r.ok ? "ok  " : "BAD "} ${r.id} "${r.title}": ${kb(r)}${r.png ? ` ${r.png.w}x${r.png.h}` : ""}, drawn ${r.share != null ? (r.share * 100).toFixed(1) : "?"}%, ${r.ms} ms${r.facts ? `, card ${r.facts.cardWidth}x${r.facts.cardHeight} at ${r.facts.scale}x${r.facts.cut ? ", cut" : ""}, fonts ${r.facts.fonts?.embedded?.length ?? 0} in (${(r.facts.fonts?.missing ?? []).join(", ") || "none out"}), ${r.facts.skipped} left out, ${r.facts.reflowed ? `laid out at a chat's width (${r.facts.charts} charts redrawn)` : `as drawn${r.facts.reflowWhy ? ` (held wide by ${r.facts.reflowWhy})` : ""}`}, text at 550 px: body ${r.facts.text550?.body ?? "?"} px, smallest ${r.facts.text550?.min ?? "?"} px${r.facts.caveatsInFrame?.length ? `, caveat under the card: ${r.facts.caveatsInFrame.join(" / ")}` : ""}` : ""}${r.states ? `, states ${r.states.join(" then ")}` : ""}${r.nodeBanned ? `, card text holds "${r.nodeBanned}"` : ""}${r.why.length ? ` :: ${r.why.join("; ")}` : ""}`);
      for (const x of small) console.log(`  problem: ${x}`);
      if (!ok) failed = true;
      await closeCtx(ctx);
    } catch (e) { failed = true; console.log(`FAIL copy image ${label} at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
  }
  // Models: the model view's picture is a different one on each view (each its own view's model).
  if (PARTS.has("W9")) {
    const views = ["models", "models-week", "models-month", "models-quarter"].map((v) => [v, w9Views[`${v}:${width}`] ?? null]);
    const got = views.filter(([, t]) => t);
    const distinct = new Set(got.map(([, t]) => t)).size === got.length && got.length === views.length;
    console.log(`${distinct ? "PASS" : "FAIL"} copy image models views at ${width}px: the model view's picture on ${got.length} of ${views.length} views, each its own (${views.map(([v, t]) => `${v}: ${t ? JSON.stringify(t.slice(0, 60)) : "none"}`).join("; ")})`);
    if (!distinct) failed = true;
  }
}
// Safari and the iPhone (review of #383): the same pictures on WebKit for a handful of cards: Flow Tide (an SVG chart,
// its Details-row button), the price chart (a canvas chart), the Greek heatmap (a table) and the Models view (a long
// card cut at its key part), at 390 px. A blank, tainted or fallback picture fails, as on Chromium. CI installs WebKit
// for this shard only; where it is not installed the line says so (SKIP) and the step's own check fails.
if (PARTS.has("W9")) {
  let wk = null;
  try { const pw = await import("playwright"); wk = clockBrowser(await pw.webkit.launch()); } catch (e) { console.log(`SKIP copy image on WebKit: WebKit did not start (${String(e?.message || e).split("\n")[0]})`); }
  if (wk) {
    const width = 390, rows = [];
    for (const [tab, ids] of [["signals", ["flow-tide"]], ["chart", ["chart-price"]], ["heatseeker", ["heat-grid"]], ["models", ["models-view"]]]) {
      let ctx;
      try {
        const o = await w9Open({ width, height: 844 }, tab, wk); ctx = o.ctx; const p = o.p;
        await w9NoClipboard(p);
        if (tab === "signals") {
          const id = "card-image-signals-tide-flow-tide";
          const btn = p.locator(`[data-testid="${id}"]`).first();
          await btn.scrollIntoViewIfNeeded().catch(() => {});
          await p.waitForTimeout(2000);
          rows.push(await w9Press(p, { tab: "webkit-signals", width, kind: "details", id, keepId: "flow-tide", title: "Flow Tide", click: async () => { await btn.click({ timeout: 8000 }); return `[data-testid="${id}-said"]`; } }));
        } else {
          const s2 = await w9Stack(p, tab, width, `webkit-${tab}`, (it) => ids.includes(it.id));
          rows.push(...s2.rows);
        }
      } catch (e) { rows.push({ tab: `webkit-${tab}`, width, id: tab, title: tab, ok: false, why: [String(e?.message || e).split("\n")[0]], bytes: 0, ms: 0 }); }
      if (ctx) await closeCtx(ctx);
    }
    await wk.close().catch(() => {});
    for (const r of rows) {
      if (r.buf) writeFileSync(`${OUT}/40-copy-image-webkit-${String(r.tab).replace(/^webkit-/, "")}-${String(r.id).slice(0, 30)}-${width}.png`, r.buf);
      delete r.buf; delete r.keepBuf; delete r.nodeText; w9Rows.push({ ...r, run: "webkit" });
    }
    const ok = rows.length === 4 && rows.every((r) => r.ok);
    console.log(`${ok ? "PASS" : "FAIL"} copy image on WebKit at ${width}px: ${rows.filter((r) => r.ok).length} of ${rows.length} pictures good (Flow Tide, the price chart, the Greek heatmap, the Models view)`);
    for (const r of rows) console.log(`  ${r.ok ? "ok  " : "BAD "} ${r.tab} ${r.id}: ${Math.round((r.bytes || 0) / 1024)} KB${r.png ? ` ${r.png.w}x${r.png.h}` : ""}${r.facts ? `, ${r.facts.reflowed ? "reflowed" : "as drawn"}, text at 550 px: body ${r.facts.text550?.body ?? "?"} px, smallest ${r.facts.text550?.min ?? "?"} px` : ""}${r.why?.length ? ` :: ${r.why.join("; ")}` : ""}`);
    if (!ok) failed = true;
  }
}
if (PARTS.has("W9") || PARTS.has("W9W")) writeFileSync(`${OUT}/40-copy-image${PARTS.has("W9W") && !PARTS.has("W9") ? "-workspace" : ""}.json`, JSON.stringify(w9Rows, null, 1));
// ── Part W11: flow you can read (owner, 2026-12-13) ─────────────────────────────────────────────────────────────
// At 390, 1024 and 1920 px, on the sample server: a Workspace board (the Flow preset with Structures, Unusual activity,
// Whale flow, Flow Tide and the 0DTE tracker added) and the Chart tab's Active Flow. Gates: every flow card and the
// Structures panel draw; contract chips present, each strike in its call or put colour read from the tokens
// (--bc-call, --bc-put); no call or put drawn green or red; the Options flow TIME column a clock time ("last trade");
// at 390 px at least five Options flow rows on the screen; no house-banned word on the cards or in Copy for AI;
// every structure row says "inferred" and a tier; Big orders (Dec 14, 2026) shows rows in three DTE buckets or more with
// 0DTE and one past 30 days, an order at the bid, a spread across expiries, the coverage line and a working DTE filter,
// and Active Flow carries its Big orders card. Screenshots SCAN_OUT/42-flow-<card>-<width>.png (and -before from
// the base build when it is served); SCAN_OUT/42-flow-read.json.
const W11_BANNED = /\b(buy\w*|bought|sell\w*|sold|sale|sales|take|takes|taken|taking|took|will|target\w*|bias\w*)\b/i;
const W11_ADD = ["flow-big-orders", "flow-long-dated", "flow-structures", "ticker-flow", "whale-flow", "flow-tide", "odte-tracker"];
const W11_CARDS = ["options-flow", "flow-alerts", "net-premium", "contract-chart", ...W11_ADD];
const w11Rows = [];
/** In the page: chips and their colours, green or red calls and puts, banned words, structure rows, the TIME column. */
function w11Measure([keys, bannedSrc]) {
  const tok = (n) => { const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim().split(/\s+/).map(Number); return v.length === 3 ? `rgb(${v[0]}, ${v[1]}, ${v[2]})` : null; };
  const want = { C: tok("--bc-call"), P: tok("--bc-put") };
  const shown = (x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof x.checkVisibility !== "function" || x.checkVisibility({ visibilityProperty: true })); };
  const hue = (c) => {
    const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(c || ""); if (!m) return null;
    if (m[4] != null && Number(m[4]) < 0.2) return null;
    const [r, g, bl] = [m[1], m[2], m[3]].map((x) => Number(x) / 255), mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), d = mx - mn;
    if (d < 0.12 || mx < 0.25) return null;
    let h = mx === r ? ((g - bl) / d) % 6 : mx === g ? (bl - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360;
    return h;
  };
  const out = { cards: {}, chips: 0, chipBad: [], greenRed: [], banned: [], structures: [], times: [], want };
  for (const k of keys) {
    const el = document.querySelector(`[data-testid="ws-panel"][data-panel-key="${k}"]`);
    if (!el) { out.cards[k] = null; continue; }
    const text = (el.innerText || "").replace(/\s+/g, " ").trim();
    out.cards[k] = { chars: text.length, text: text.slice(0, 160), failed: /panel could not be drawn|Something went wrong/i.test(text) };
    const b = text.match(new RegExp(bannedSrc, "i"));
    if (b) out.banned.push(`${k}: "${b[0]}" in "${text.slice(Math.max(0, b.index - 40), b.index + 40)}"`);
  }
  const root = document.querySelector('[data-testid="ws-root"]') || document.body;
  for (const c of Array.from(root.querySelectorAll('[data-testid="contract-chip"], [data-testid="contract-chart-chip"]')).filter(shown)) {
    out.chips++;
    const t = c.getAttribute("data-type"), k = c.querySelector('[data-testid="contract-chip-strike"]');
    const col = k ? getComputedStyle(k).color : null;
    if (!k || col !== want[t]) out.chipBad.push(`${(c.textContent || "").trim().slice(0, 30)} ${col} want ${want[t]}`);
  }
  // A call or a put drawn green or red: any shown element whose own text names one (a strike like 740C, CALL, puts).
  for (const e of Array.from(root.querySelectorAll("*")).filter(shown)) {
    const own = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").trim();
    if (!own || !/^(\d+(\.\d+)?[CP]\b|calls?\b|puts?\b|CALLS?\b|PUTS?\b)/i.test(own)) continue;
    const h = hue(getComputedStyle(e).color);
    if (h != null && ((h >= 85 && h <= 170) || h <= 15 || h >= 335)) out.greenRed.push(`"${own.slice(0, 30)}" ${getComputedStyle(e).color}`);
  }
  for (const r of Array.from(document.querySelectorAll('[data-testid="structure-row"]')).filter(shown)) {
    out.structures.push({ label: r.getAttribute("aria-label") || "", tier: (r.querySelector('[data-testid="structure-tier"]')?.textContent || "").trim(), kind: (r.querySelector('[data-testid="structure-kind"]')?.textContent || "").trim(), face: r.getAttribute("data-face") });
  }
  out.times = Array.from(document.querySelectorAll('[data-panel-key="options-flow"] [data-testid="flow-last-trade"]')).filter(shown).map((x) => (x.textContent || "").trim()).slice(0, 12);
  out.overflowX = document.documentElement.scrollWidth - innerWidth;
  return out;
}
async function w11Copy(p, id) {
  const btn = p.locator(`[data-testid="${id}"]`).first();
  await btn.scrollIntoViewIfNeeded().catch(() => {});
  await btn.click({ timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(900);
  return p.evaluate((x) => document.querySelector(`[data-testid="${x}"]`)?.getAttribute("data-ai-copied") || "", id).catch(() => "");
}
const w11Bad = (t) => (t || "").split("\n").filter((l) => !/calls no AI, places no orders/.test(l) && W11_BANNED.test(l));
// The Options flow reply for the board: the sample server's chain flags almost nothing outside a sweep (its volume
// stays under open interest), so the rows are the Part A sample (FLOW_SAMPLE) completed as the server sends them,
// with a last trade time each (Schwab tradeTimeInLong) so the TIME column has a clock time to show.
function w11Unusual() {
  const asOf = Math.floor(Date.now() / 1000);
  const occ = (c) => `SPY   ${c.expiration.slice(2, 4)}${c.expiration.slice(5, 7)}${c.expiration.slice(8, 10)}${c.type}${String(Math.round(c.strike * 1000)).padStart(8, "0")}`;
  const contracts = [...FLOW_SAMPLE.contracts, ...FLOW_SAMPLE.contracts.map((c) => ({ ...c, strike: c.strike + (c.type === "C" ? 5 : -5), notional: Math.round(c.notional * 0.4), volume: Math.round(c.volume * 0.4) }))].map((c, i) => {
    const mid = c.volume > 0 ? c.notional / (c.volume * 100) : 1;
    return { ...c, occ: occ(c), bid: Math.max(0.01, +(mid - 0.05).toFixed(2)), ask: +(mid + 0.05).toFixed(2), last: +mid.toFixed(2), mid: +mid.toFixed(2), iv: 18 + i, sentiment: "NEUTRAL", tradeTimeMs: Date.now() - (i + 1) * 97_000 };
  });
  const calls = contracts.filter((c) => c.type === "C").reduce((n, c) => n + c.notional, 0), puts = contracts.filter((c) => c.type === "P").reduce((n, c) => n + c.notional, 0);
  return { provider: "schwab", symbol: "SPY", spot: FLOW_SAMPLE.spot, asOf, dataState: "ok", contracts,
    summary: { flaggedCount: contracts.length, callNotional: calls, putNotional: puts, callPutNotionalRatio: puts > 0 ? calls / puts : null,
      // The side totals as the server makes them from the same rows (the tiles must agree with the rows).
      aboveAskNotional: contracts.filter((c) => /ASK/.test(c.tag)).reduce((n, c) => n + c.notional, 0), belowBidNotional: contracts.filter((c) => /BID/.test(c.tag)).reduce((n, c) => n + c.notional, 0),
      netSentimentNotional: contracts.reduce((n, c) => n + (/ASK/.test(c.tag) ? (c.type === "C" ? 1 : -1) : /BID/.test(c.tag) ? (c.type === "P" ? 1 : -1) : 0) * c.notional, 0), topTag: "AT_ASK" } };
}
// Flow alerts' default view (owner review, Dec 20, 2026, R-S7 and R-W3): contracts hit again and again with the price
// short of the strike. The sample record has no repeated hits, so the contract record is given here around the sample
// chain's own price: a call hit three times and a put twice (listed, each with its own last time), and a call already
// in the money hit four times (not listed: the price is there).
async function w11ContractAlerts(url) {
  const ch = await fetch(`${url}/api/market/option-chain/SPY?dte=7`).then((r) => r.json()).catch(() => null);
  const spot = Number(ch?.underlying?.last ?? ch?.underlyingPrice ?? 600);
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const open = Date.parse(`${day}T14:30:00Z`);
  const exp = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
  const k = (f) => Math.round(spot * f);
  const steps = (ix, vol) => ix.map((i) => ({ step: open + i * 300_000, volume: vol }));
  const occ = (side, strike) => `SPY   ${exp.slice(2, 4)}${exp.slice(5, 7)}${exp.slice(8, 10)}${side}${String(strike * 1000).padStart(8, "0")}`;
  const row = (side, strike, st, premium) => ({ occ: occ(side, strike), expiry: exp, strike, side, volume: st.reduce((a, x) => a + x.volume, 0) + 400, openInterest: 900, multiple: 6, premium, steps: st, build: { line: "", baseline: 0, timed: 0, shape: "" } });
  return { symbol: "SPY", day, asOfMs: Date.now(), watchingSinceMs: open, rule: "a contract has traded at least 3 times its own open interest and at least 500 contracts", note: "sample",
    alerts: [row("C", k(1.02), steps([3, 14, 31], 1400), 2_400_000), row("P", k(0.97), steps([8, 22], 1200), 1_100_000), row("C", k(0.97), steps([2, 5, 9, 12], 1500), 3_900_000)], todayMostActive: [] };
}
async function w11Board(vp, url) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: url }).catch(() => {});
  await routeLiveTracker(ctx);
  await guardRoute(ctx, "**/api/flow/unusual*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(w11Unusual()) }));
  const ca = await w11ContractAlerts(url);
  await guardRoute(ctx, "**/api/flow/contract-alerts*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(ca) }));
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e.message || e).slice(0, 160)));
  await p.goto(`${url}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "workspace");
  await p.locator('[data-testid="ws-root"]').waitFor({ timeout: 60000 });
  await wsPick(p, "preset-flow");
  return { ctx, p, errors };
}
if (PARTS.has("W11")) for (const width of [390, 1024, 1920]) {
  const vp = { width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 };
  const row = { width };
  let ctx;
  try {
    // Before: the base build's Flow board and Active Flow, pictures only (Structures is new on this branch).
    if (process.env.BASE_DEMO) {
      try {
        const o = await w11Board(vp, process.env.BASE_DEMO);
        await o.p.locator('[data-testid="ws-panel"][data-panel-key="options-flow"]').first().scrollIntoViewIfNeeded().catch(() => {});
        await o.p.waitForTimeout(6000);
        await shoot(o.p, o.p.locator('[data-testid="ws-panel"][data-panel-key="options-flow"]').first(), `${OUT}/42-flow-options-flow-${width}-before.png`).catch(() => {});
        await gotoTab(o.p, "chart");
        const sec = o.p.locator('[data-section="chart-active-flow"]').first();
        await sec.waitFor({ timeout: 45000 }).catch(() => {});
        await o.p.waitForTimeout(2500);
        await shoot(o.p, sec, `${OUT}/42-flow-active-flow-${width}-before.png`).catch(() => {});
        await closeCtx(o.ctx);
      } catch (e) { console.log(`NOTE flow read before pictures at ${width}px: ` + String((e && e.message) || e).split("\n")[0]); }
    }
    const o = await w11Board(vp, base);
    ctx = o.ctx;
    const p = o.p;
    // Each pick closes the Add list, so it is opened again for the next (as Part W adds its panels).
    for (const k of W11_ADD) {
      await p.click('[data-testid="ws-add"]');
      await p.fill('[data-testid="ws-add-search"]', "");
      await p.click(`[data-testid="ws-add-${k}"]`, { timeout: 8000 });
      await p.waitForTimeout(400);
    }
    await p.click('[data-testid="ws-add-close"]', { timeout: 2000 }).catch(() => {});
    const keys = (await wsPanelState(p)).map((x) => x.key);
    // The whole board mounted (every panel on screen), its reads answered.
    const m = await wsWhole(p, async () => {
      await p.waitForFunction(() => document.querySelectorAll('[data-testid="structure-row"]').length > 0 && document.querySelectorAll('[data-panel-key="options-flow"] [data-testid="flow-last-trade"]').length > 0, null, { timeout: 45000 }).catch(() => {});
      await p.waitForTimeout(1500);
      const r = await p.evaluate(w11Measure, [W11_CARDS, W11_BANNED.source]);
      for (const k of W11_CARDS) {
        const loc = p.locator(`[data-testid="ws-panel"][data-panel-key="${k}"]`).first();
        if (await loc.count()) await loc.screenshot({ path: `${OUT}/42-flow-${k}-${width}.png`, animations: "disabled" }).catch(() => {});
      }
      return r;
    }, 8000);
    // Big orders (owner, Dec 14, 2026: "make sure we can see all strike dates and scan them for UOA"): rows in at least
    // three DTE buckets with 0DTE and one past 30 days, an order at the bid, a spread across expiries (inferred), the
    // coverage line, chips in the call and put colours; a DTE filter that hides and shows rows.
    const bo = p.locator('[data-testid="ws-panel"][data-panel-key="flow-big-orders"]').first();
    await bo.scrollIntoViewIfNeeded().catch(() => {});
    await p.waitForSelector('[data-panel-key="flow-big-orders"] [data-testid="big-orders-row"]', { timeout: 30000 }).catch(() => {});
    const bigRead = () => bo.evaluate((el) => {
      const rows = Array.from(el.querySelectorAll('[data-testid="big-orders-row"]'));
      const structs = Array.from(el.querySelectorAll('[data-testid="structure-row"]')).map((r) => ({ label: r.getAttribute("aria-label") || "", kind: (r.querySelector('[data-testid="structure-kind"]')?.textContent || "").trim() }));
      return {
        rows: rows.length, buckets: Array.from(new Set(rows.map((r) => r.getAttribute("data-bucket")))), sides: Array.from(new Set(rows.map((r) => r.getAttribute("data-side")))),
        premiums: rows.map((r) => Number(r.getAttribute("data-premium"))), structs,
        // By horizon (the default since Dec 20, 2026): ranked within each horizon; the horizons present.
        horizons: Array.from(el.querySelectorAll('[data-testid^="big-orders-horizon-"]')).map((h) => ({ id: h.getAttribute("data-testid").replace("big-orders-horizon-", ""), count: Number(h.getAttribute("data-count")), premiums: Array.from(h.querySelectorAll('[data-testid="big-orders-row"]')).map((r) => Number(r.getAttribute("data-premium"))), occs: Array.from(h.querySelectorAll('[data-testid="big-orders-row"]')).map((r) => r.getAttribute("data-occ") || "") })),
        coverage: (el.querySelector('[data-testid="big-orders-coverage"]')?.textContent || "").trim(),
        bucketCounts: Object.fromEntries(Array.from(el.querySelectorAll('[data-testid^="big-orders-bucket-"]')).map((b) => [b.getAttribute("data-testid").replace("big-orders-bucket-", ""), Number(b.getAttribute("data-count"))])),
        chips: el.querySelectorAll('[data-testid="contract-chip"]').length, search: !!el.querySelector('[data-testid="big-orders-search"]'),
      };
    }).catch((e) => ({ error: String(e && e.message || e).slice(0, 120) }));
    const big = await bigRead();
    await shoot(p, bo, `${OUT}/42-flow-big-orders-${width}.png`).catch(() => {});
    // The filter: "Within 7 days" off hides its rows, on again shows them.
    await p.locator('[data-panel-key="flow-big-orders"] [data-testid="big-orders-bucket-0-7"]').first().click({ timeout: 4000 }).catch(() => {});
    await p.waitForTimeout(300);
    const bigOff = await bigRead();
    await p.locator('[data-panel-key="flow-big-orders"] [data-testid="big-orders-bucket-0-7"]').first().click({ timeout: 4000 }).catch(() => {});
    {
      const bb = [];
      const bk = big.buckets || [];
      if (!big.rows) bb.push(`no rows ${big.error || ""}`);
      if (bk.length < 3 || !bk.includes("0-7") || !bk.some((x) => x === "31-90" || x === "91-365" || x === "365+")) bb.push(`buckets ${JSON.stringify(bk)}`);
      if (!(big.sides || []).includes("bid")) bb.push("no order at the bid");
      if (!(big.structs || []).some((x) => /calendar|diagonal|roll/.test(x.kind) && /inferred/.test(x.label))) bb.push(`no spread across expiries ${JSON.stringify((big.structs || []).slice(0, 2))}`);
      if (!/^(Sample data\. )?Read on every expiry today: \d+ of \d+ list tickers; .*on-screen tickers every \d+ min; .*ET\.$/.test(big.coverage || "")) bb.push(`coverage "${big.coverage}"`);
      const hz = big.horizons || [];
      if (hz.length) {
        // The horizons are the DTE filter's ranges (review of PR #384), one row per contract in each.
        if (hz.map((h) => h.id).sort().join(",") !== ["0-7", "8-30", "31-90", "91-365", "365+"].sort().join(",")) bb.push(`horizons ${JSON.stringify(hz.map((h) => h.id))}`);
        for (const h of hz) if (new Set(h.occs).size !== h.occs.length) bb.push(`one contract twice in ${h.id}`);
        if (hz.some((h) => h.premiums.some((v, i, a) => i > 0 && a[i - 1] < v))) bb.push("not ranked by premium within a horizon");
      } else if ((big.premiums || []).some((v, i, a) => i > 0 && a[i - 1] < v)) bb.push("not ranked by premium");
      if ((bigOff.buckets || []).includes("0-7")) bb.push("the within-7-days filter did not hide its rows");
      if (!big.search) bb.push("no ticker search");
      console.log(`${bb.length ? "FAIL" : "PASS"} flow read big orders at ${width}px: horizons ${JSON.stringify((big.horizons || []).map((h) => `${h.id} ${h.count}`))}, ${big.rows} rows in buckets ${JSON.stringify(big.buckets)} (counts ${JSON.stringify(big.bucketCounts)}), sides ${JSON.stringify(big.sides)}, ${(big.structs || []).length} spreads (${(big.structs || []).map((x) => x.kind).join(", ")}), ${big.chips} chips; "${big.coverage}"${bb.length ? `; problems ${JSON.stringify(bb)}` : ""}`);
      if (bb.length) failed = true;
      row.bigOrders = { ...big, problems: bb };
    }
    // Flow alerts (R-S7, R-W3): abnormal only by default, each row its own time, the rest behind "All alerts".
    const fa = p.locator('[data-testid="ws-panel"][data-panel-key="flow-alerts"]').first();
    await fa.scrollIntoViewIfNeeded().catch(() => {});
    await p.waitForSelector('[data-panel-key="flow-alerts"] [data-testid="flow-abnormal-row"]', { timeout: 20000 }).catch(() => {});
    const ab = await fa.evaluate((el) => ({
      rows: Array.from(el.querySelectorAll('[data-testid="flow-abnormal-row"]')).map((r) => ({ hits: Number(r.getAttribute("data-hits")), time: (r.querySelector('[data-testid="flow-abnormal-time"]')?.textContent || "").trim() })),
      pressed: el.querySelector('[data-testid="flow-alerts-view-abnormal"]')?.getAttribute("aria-pressed"),
      all: !!el.querySelector('[data-testid="flow-alerts-view-all"]'),
      rule: (el.querySelector('[data-testid="flow-abnormal-rule"]')?.textContent || "").trim(),
    })).catch((e) => ({ error: String(e && e.message || e).slice(0, 120) }));
    await shoot(p, fa, `${OUT}/42-flow-alerts-abnormal-${width}.png`).catch(() => {});
    {
      const ab2 = [];
      if (!ab.rows || ab.rows.length !== 2) ab2.push(`rows ${JSON.stringify(ab.rows || ab.error)} (want the call x3 and the put x2; the call in the money is not listed)`);
      if (ab.rows && ab.rows.length && new Set(ab.rows.map((r) => r.time)).size !== ab.rows.length) ab2.push("rows share one time");
      if (ab.rows && ab.rows.some((r) => !/^step starting \d{1,2}:\d{2} [AP]M ET$/.test(r.time))) ab2.push("a row without its own time");
      if (ab.pressed !== "true" || !ab.all) ab2.push(`view toggle abnormal ${ab.pressed}, all ${ab.all}`);
      console.log(`${ab2.length ? "FAIL" : "PASS"} flow read alerts abnormal at ${width}px: ${ab.rows ? ab.rows.length : 0} rows (${(ab.rows || []).map((r) => `x${r.hits} ${r.time}`).join("; ")}); "${ab.rule}"${ab2.length ? `; problems ${JSON.stringify(ab2)}` : ""}`);
      if (ab2.length) failed = true;
      row.abnormal = { ...ab, problems: ab2 };
    }
    // Phone: the Options flow rows on the real screen, the panel brought to the top.
    let onScreen = null;
    if (width === 390) {
      const of = p.locator('[data-testid="ws-panel"][data-panel-key="options-flow"]').first();
      await of.scrollIntoViewIfNeeded().catch(() => {});
      await p.waitForSelector('[data-panel-key="options-flow"] [data-flow-row="1"]', { timeout: 30000 }).catch(() => {});
      await of.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 56)).catch(() => {});
      await p.waitForTimeout(800);
      onScreen = await of.evaluate((el) => {
        const pr = el.getBoundingClientRect();
        const rows = Array.from(el.querySelectorAll('[data-flow-row="1"]')).filter((r) => { const b = r.getBoundingClientRect(); return b.height > 0 && b.top >= Math.max(0, pr.top) && b.bottom <= Math.min(innerHeight, pr.bottom) + 1; });
        return { rows: rows.length, cards: !!el.querySelector('[data-testid="flow-cards"]'), panelTop: Math.round(pr.top), panelH: Math.round(pr.height) };
      }).catch(() => null);
      await shoot(p, of, `${OUT}/42-flow-options-flow-phone-screen-${width}.png`).catch(() => {});
    }
    // The board's Copy for AI with the whole board mounted: a panel off screen is not mounted and the copy names it
    // under "Not read on this screen" instead of its read (Workspace expected list).
    const copyWs = await wsWhole(p, () => w11Copy(p, "ai-context-copy-workspace"), 3000);
    // The Chart tab's Active Flow, with its Structures card.
    await gotoTab(p, "chart");
    const sec = p.locator('[data-section="chart-active-flow"]').first();
    await sec.waitFor({ timeout: 60000 });
    await p.waitForTimeout(2500);
    await sec.scrollIntoViewIfNeeded().catch(() => {});
    const af = await sec.evaluate((root) => {
      const shown = (x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const rows = Array.from(root.querySelectorAll('[data-testid="structure-row"]')).filter(shown).map((r) => ({ label: r.getAttribute("aria-label") || "", tier: (r.querySelector('[data-testid="structure-tier"]')?.textContent || "").trim() }));
      const chips = Array.from(root.querySelectorAll('[data-testid="contract-chip"]')).filter(shown).length;
      const bigCard = root.querySelector('[data-card="chart-flow-big-orders"]');
      // Clipped cells (re-check of PR #384: "2:31 PI" at 1024, "OI penc" at 390): in the alerts and whales tables every
      // cell drawn sits inside its box at the box's resting scroll, and no cell's own text runs past the cell.
      const clipped = [];
      for (const box of Array.from(root.querySelectorAll('[data-testid="flow-alerts-table-box"], [data-testid="flow-whales-table-box"]')).filter(shown)) {
        box.scrollLeft = 0;
        const br = box.getBoundingClientRect();
        for (const c of Array.from(box.querySelectorAll("th, td")).filter(shown)) {
          const r = c.getBoundingClientRect();
          if (r.right > br.right + 1 || c.scrollWidth > c.clientWidth + 1) clipped.push(`${box.getAttribute("data-testid").replace("-table-box", "")}: "${(c.innerText || "").replace(/\s+/g, " ").trim().slice(0, 24)}" ${Math.round(r.left)}-${Math.round(r.right)} in ${Math.round(br.left)}-${Math.round(br.right)}`);
        }
        if (box.scrollWidth > box.clientWidth + 1) clipped.push(`${box.getAttribute("data-testid")} scrolls ${box.scrollWidth}>${box.clientWidth}`);
      }
      return { clipped, rows, chips, card: !!root.querySelector('[data-card="chart-flow-structures"]'), big: bigCard ? { rows: bigCard.querySelectorAll('[data-testid="big-orders-row"]').length, coverage: (bigCard.querySelector('[data-testid="big-orders-coverage"]')?.textContent || "").trim(), state: bigCard.getAttribute("data-state") } : null, text: (root.innerText || "").replace(/\s+/g, " ") };
    });
    await shoot(p, sec, `${OUT}/42-flow-active-flow-${width}.png`).catch(() => {});
    await shoot(p, p.locator('[data-card="chart-flow-structures"]').first(), `${OUT}/42-flow-structures-active-${width}.png`).catch(() => {});
    await shoot(p, p.locator('[data-card="chart-flow-big-orders"]').first(), `${OUT}/42-flow-big-orders-active-${width}.png`).catch(() => {});
    const copyChart = await w11Copy(p, "ai-context-copy-chart");
    const afBanned = af.text.match(W11_BANNED);
    // Gates.
    const missing = W11_CARDS.filter((k) => !m.cards[k] || m.cards[k].chars < 20 || m.cards[k].failed);
    const sRows = [...m.structures, ...af.rows];
    const sBad = sRows.filter((s) => !/inferred/.test(s.label) || !/tier [ABC]/.test(s.label) || !/^tier [ABC]$/.test(s.tier));
    const clock = m.times.some((t) => /\b\d{1,2}:\d{2} [AP]M\b/.test(t));
    const bad = [];
    if (missing.length) bad.push(`not drawn: ${missing.join(", ")}`);
    if (!keys.includes("flow-structures")) bad.push("Structures panel not added");
    if (m.chips < 5 || m.chipBad.length) bad.push(`chips ${m.chips}, off colour ${JSON.stringify(m.chipBad.slice(0, 4))}`);
    if (m.greenRed.length) bad.push(`green or red calls/puts ${JSON.stringify(m.greenRed.slice(0, 6))}`);
    if (!clock) bad.push(`TIME column ${JSON.stringify(m.times.slice(0, 4))}`);
    if (!m.structures.length || !af.rows.length || sBad.length) bad.push(`structures board ${m.structures.length}, Active Flow ${af.rows.length}, bad ${JSON.stringify(sBad.slice(0, 2))}`);
    if (m.banned.length || afBanned) bad.push(`banned on screen ${JSON.stringify(m.banned.slice(0, 3))}${afBanned ? ` Active Flow "${afBanned[0]}"` : ""}`);
    if (m.overflowX > 0) bad.push(`overflowX ${m.overflowX}`);
    if (o.errors.length) bad.push(`page errors ${JSON.stringify(o.errors.slice(0, 2))}`);
    console.log(`${bad.length ? "FAIL" : "PASS"} flow read workspace at ${width}px: ${W11_CARDS.length - missing.length} of ${W11_CARDS.length} flow cards drawn; ${m.chips} contract chips (call ${m.want.C}, put ${m.want.P}), off colour ${m.chipBad.length}; green or red calls and puts ${m.greenRed.length}; TIME ${JSON.stringify(m.times.slice(0, 3))}; ${m.structures.length} structure rows on the board, ${af.rows.length} in Active Flow (${[...new Set(sRows.map((s) => s.tier))].join(", ")})${bad.length ? `; problems ${JSON.stringify(bad)}` : ""}`);
    if (bad.length) failed = true;
    const afBig = !!af.big && /every expiry/.test(af.big.coverage);
    console.log(`${af.card && af.rows.length && af.chips > 0 && !afBanned && afBig ? "PASS" : "FAIL"} flow read active flow at ${width}px: Structures card ${af.card}, ${af.rows.length} rows (${af.rows.map((r) => r.label.replace(/^\S+ /, "")).slice(0, 3).join(" | ")}), ${af.chips} chips; Big orders card ${af.big ? `${af.big.rows} rows, "${af.big.coverage}"` : "missing"}${afBanned ? `, banned "${afBanned[0]}"` : ""}`);
    if (!(af.card && af.rows.length && af.chips > 0) || afBanned || !afBig) failed = true;
    console.log(`${af.clipped.length ? "FAIL" : "PASS"} flow read active flow tables not clipped at ${width}px: ${af.clipped.length} clipped${af.clipped.length ? ` ${JSON.stringify(af.clipped.slice(0, 6))}` : ""}`);
    if (af.clipped.length) failed = true;
    const cBad = [...w11Bad(copyWs), ...w11Bad(copyChart)];
    const copyChecks = { boardLong: copyWs.length > 200, chartLong: copyChart.length > 200, boardStructure: /Structure/.test(copyWs), chartStructure: /Structure: /.test(copyChart), chartInferred: /inferred/.test(copyChart), boardBigOrder: /Big order: /.test(copyWs), boardCoverage: /Read on every expiry today: \d+ of \d+ list tickers/.test(copyWs), noBanned: cBad.length === 0 };
    const copyMiss = Object.entries(copyChecks).filter(([, v]) => !v).map(([k]) => k);
    const copyOk = copyMiss.length === 0;
    const notRead = (copyWs.split("## Not read on this screen")[1] || "").trim().split("\n").filter(Boolean).length;
    console.log(`${copyOk ? "PASS" : "FAIL"} flow read copy for AI at ${width}px: board ${copyWs.length} characters (${notRead} panels named as not read), chart ${copyChart.length}; lines with a banned word ${JSON.stringify(cBad.slice(0, 3))}${copyMiss.length ? `; missing ${JSON.stringify(copyMiss)}` : ""}`);
    if (!copyOk) failed = true;
    if (width === 390) {
      const okR = !!onScreen && onScreen.rows >= 5 && onScreen.cards;
      console.log(`${okR ? "PASS" : "FAIL"} flow read options flow rows at 390px: ${onScreen ? `${onScreen.rows} rows on the screen (stacked cards ${onScreen.cards}), panel at ${onScreen.panelTop} px, ${onScreen.panelH} px tall` : "not measured"}`);
      if (!okR) failed = true;
    }
    Object.assign(row, { cards: m.cards, chips: m.chips, chipBad: m.chipBad, greenRed: m.greenRed, times: m.times, structures: m.structures, activeFlow: af.rows, onScreen, copyBad: cBad });
    writeFileSync(`${OUT}/42-flow-copy-${width}.txt`, `${copyWs}\n\n---- chart ----\n\n${copyChart}`);
  } catch (e) { failed = true; row.error = String((e && e.message) || e).split("\n")[0]; console.log(`FAIL flow read workspace at ${width}px: ${row.error}`); }
  if (ctx) await closeCtx(ctx);
  w11Rows.push(row);
}
if (PARTS.has("W11")) {
  // The per-read record on the sample server (Dec 14, 2026: "Save every chain read"): printed for the report, not gated.
  const rs = await fetch(`${base}/api/flow/reads-stats`).then((r) => r.json()).catch((e) => ({ error: String(e && e.message || e) }));
  console.log(`NOTE flow read per-read record on the sample server: ${JSON.stringify(rs)}`);
  writeFileSync(`${OUT}/42-flow-read.json`, JSON.stringify({ rows: w11Rows, readsStats: rs }, null, 1));
}
// ── Part R2: the rule labels on the Game plan's levels (review item R-M10) ──────────────────────────────────────────
//
// "rule: buy zone", "rule: sell zone", "rule: watch" (shared/levelActionRules.ts) are the personal edition's only, and
// this server is the sample edition, whose own reply must carry none. So six replies the rules themselves made
// (tests/ux/level-actions.json, kept equal to the rules by tests/quant/level-actions.test.ts) are passed in place of the
// card's reply at 390, 768 and 1440 px: at most 40 words, every row a 44 px tap or more with nothing cut, a tap opens
// the rule, its limit and its record. Copy for AI holds no label, and the card's picture is the same height with the
// labels on the page as without them. SCAN_OUT/43-rule-labels-*.
const R2_CASES = { "today-long": "daily", "today-pocket": "daily", "today-short": "daily", "week-long": "weekly", "week-short": "weekly", "week-none": "weekly" };
const R2_WORDS = /rule: (buy|sell|watch)|buy zone|sell zone|rule labels/i;
const r2Rows = {};
async function r2Page(width, name, reply) {
  const view = R2_CASES[name];
  const ctx = await b.newContext({ viewport: { width, height: width < 768 ? 844 : 900 }, isMobile: width < 1024, hasTouch: width < 1024, deviceScaleFactor: 1 });
  await ctx.route((u) => u.pathname === "/api/models/game-plan" && u.searchParams.get("view") === view, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(reply) }));
  const p = await ctx.newPage();
  await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  await gotoTab(p, "models");
  await p.locator(`[data-testid="btn-horizon-${view}"]`).first().click({ timeout: 15000 }).catch(() => {});
  await p.waitForFunction((v) => { const c = document.querySelector('[data-testid="models-game-plan"]'); return c && c.getAttribute("data-view") === v && c.getAttribute("data-state") !== "loading"; }, view, { timeout: 90000 });
  await p.waitForTimeout(1200);
  return { ctx, p, card: p.locator('[data-testid="models-game-plan"]').first() };
}
async function r2Picture(p, width) {
  await w9NoClipboard(p);
  const s = await w9Stack(p, "models", width, "rule-labels", (x) => x.id === "models-game-plan");
  return s.rows[0] ?? null;
}
if (PARTS.has("R2")) {
  const replies = JSON.parse(readFileSync(new URL("./level-actions.json", import.meta.url), "utf8"));
  for (const width of [390, 768, 1440]) for (const name of Object.keys(R2_CASES)) {
    const label = `rule labels at ${width}px (${name}):`;
    try {
      const reply = replies[name], want = reply.actions.rows;
      const { ctx, p, card } = await r2Page(width, name, reply);
      const box = p.locator('[data-testid="level-actions"]').first();
      await box.waitFor({ timeout: 15000 });
      const m = await box.evaluate((el) => ({
        text: el.innerText.replace(/\s+/g, " ").trim(),
        rows: Array.from(el.querySelectorAll('[data-testid^="level-action-toggle-"]')).map((x) => ({ h: Math.round(x.getBoundingClientRect().height), text: x.innerText.replace(/\s+/g, " ").trim() })),
        cut: Array.from(el.querySelectorAll("*")).filter((x) => x.scrollWidth > x.clientWidth + 1 && x.clientWidth > 0 && getComputedStyle(x).display !== "inline").length,
        overflowX: document.documentElement.scrollWidth - innerWidth,
      }));
      const words = wordCount(m.text);
      await shoot(p, card, `${OUT}/43-rule-labels-${name}-${width}.png`).catch(() => {});
      let opened = "", tapOk = true;
      for (const r of want) {
        await p.locator(`[data-testid="level-action-toggle-${r.role}"]`).click({ timeout: 5000 });
        const t = await p.locator(`[data-testid="level-action-body-${r.role}"]`).innerText({ timeout: 5000 }).catch(() => "");
        if (!(t.includes(r.rule) && t.includes(r.record) && t.includes("not an instruction"))) tapOk = false;
        opened = opened || t.replace(/\s+/g, " ");
      }
      if (want.length && (name === "today-long" || name === "week-short")) await shoot(p, card, `${OUT}/43-rule-labels-${name}-open-${width}.png`).catch(() => {});
      const ok = words <= CARD_WORD_BUDGET && m.rows.length === want.length && m.rows.every((r, i) => r.h >= 44 && r.text.includes(want[i].label)) && tapOk && m.cut === 0 && m.overflowX <= 0
        && (want.length > 0 || m.text.includes(reply.actions.reason));
      r2Rows[`${width}-${name}`] = { ...m, words, opened };
      console.log(`${ok ? "PASS" : "FAIL"} ${label} ${words} words, ${m.rows.length} rows (want ${want.length}), heights ${m.rows.map((r) => r.h).join("/") || "none"}, cut ${m.cut}, overflowX ${m.overflowX}, taps ${tapOk ? "open" : "do not open"}`);
      console.log(`  ${m.text.slice(0, 300)}`);
      if (!ok) failed = true;
      if (width === 390 && name === "week-long") {
        const t = (await copyForAi(p))?.text || "";
        const okC = t.includes("Game plan (Week)") && !R2_WORDS.test(t);
        console.log(`${okC ? "PASS" : "FAIL"} rule labels Copy for AI at 390px: ${t.length} characters, ${R2_WORDS.test(t) ? "a label in the text" : "no label in the text"}`);
        if (!okC) failed = true;
        const withL = await r2Picture(p, width);
        const bare = await r2Page(width, name, { ...reply, actions: null });
        const without = await r2Picture(bare.p, width);
        await bare.ctx.close();
        const a = withL?.facts, z = without?.facts;
        if (withL?.buf) writeFileSync(`${OUT}/43-rule-labels-picture-390.png`, withL.buf);
        const okP = !!a && !!z && !a.fallback && !z.fallback && !withL.why.length && a.cardHeight === z.cardHeight && a.cardWidth === z.cardWidth;
        console.log(`${okP ? "PASS" : "FAIL"} rule labels Copy image at 390px: card ${a?.cardWidth}x${a?.cardHeight} with the labels on the page, ${z?.cardWidth}x${z?.cardHeight} without; ${(withL?.why ?? ["no picture"]).join("; ") || "nothing wrong"}`);
        if (!okP) failed = true;
      }
      await ctx.close();
    } catch (e) { failed = true; console.log(`FAIL ${label} ` + String((e && e.message) || e).split("\n")[0]); }
  }
  // The sample edition's own reply, on every view: null, and nothing drawn.
  try {
    const got = [];
    for (const v of ["daily", "weekly", "monthly", "quarterly"]) for (const q of ["", "&demoState=ok"]) { const j = await (await fetch(`${base}/api/models/game-plan?view=${v}${q}`)).json(); got.push(j.actions === null && !R2_WORDS.test(JSON.stringify(j))); }
    const { ctx, p } = await planPage({ width: 390, height: 844 }, { view: "weekly" });
    const drawn = await p.locator('[data-testid="level-actions"]').count();
    await ctx.close();
    const ok = got.every(Boolean) && drawn === 0;
    console.log(`${ok ? "PASS" : "FAIL"} rule labels sample edition: ${got.filter(Boolean).length} of ${got.length} replies without labels, ${drawn} drawn`);
    if (!ok) failed = true;
  } catch (e) { failed = true; console.log("FAIL rule labels sample edition: " + String((e && e.message) || e).split("\n")[0]); }
  writeFileSync(`${OUT}/43-rule-labels.json`, JSON.stringify(r2Rows, null, 1));
}
// ── Part X: the liquid glass as before, without :has() ──────────────────────────────────────────────────────
// The glass rules in index.css read "this element holds a card" from the attribute data-bc-holds (kept by
// client/src/lib/glassCardMarks.ts) where they used :has(.bc-glass-card, .bg-card, .bc-surface). Nothing may look
// different. On every tab at 390, 1024 and 1920 px, the head build beside the base build (BASE_DEMO, origin/main), both
// drawing the same replies (each /api GET is read once from the head's sample server and given to both pages):
//   - every element in the shell and in any open dialog, in document order: the same element, the same box (0 px), and
//     the same computed background, backdrop-filter, border, corner, shadow, padding, margin, colour, position and
//     z-index, and the same ::before underlay on a box with a background class;
//   - on the head: data-bc-holds on exactly the elements that hold a card (what :has() answered), the loose-text
//     plate rule picking exactly the elements the old rule picked, and no card wrapper with a background transition.
// The head's checks are the gate, on every branch. The comparison with the base build is printed, not gated: on a branch
// that adds an element or changes a word the two builds are different apps. The base build is served only when
// client/src/index.css, client/src/lib/glassCardMarks.ts or this part changed (.github/ci/tab-plan.mjs, glassBaseWanted);
// on such a branch the printed count is the thing to read, and it should be 0.
// States: as served; every "More detail", card Details and <details> open; Customize on, a card collapsed, Customize off
// again (the tabs with a stack); each tab while its reads have not answered (loading), and after they failed.
// Both pages read one clock that moves in ten-minute steps (xSteppedClock), so "read 8 s ago" says the same on both.
// Each state waits (bounded) for the page to hold still on both builds, and is measured again up to GLASS_X.tries times
// before a difference counts. Then, not gated: long tasks on Models and Cosmos at 390 px with the CPU 4x slower, on the
// base build and on the head. SCAN_OUT/38-glass-as-before.json.
const GLASS_X = { widths: [390, 1024, 1920], settleMs: 15000, tries: 4, perfMs: 15000, perfTabs: ["models", "cosmos"], t0: Date.now(), clockStepMs: 10 * 60_000 };
const xOut = { rows: [], speed: {} };

// Each /api GET read once from the head's server, then answered from memory to every page. `pair` is one width's two
// pages: "pass" answers everything (and notes the path), "hold" leaves a path not seen before unanswered, "fail"
// answers it 500.
function xApi(origin) {
  const store = new Map();
  const read = (key) => {
    if (!store.has(key)) store.set(key, fetch(origin + key).then(async (r) => ({ status: r.status, contentType: r.headers.get("content-type") || "application/json", body: Buffer.from(await r.arrayBuffer()) })).catch((e) => { store.delete(key); throw e; }));
    return store.get(key);
  };
  const failBody = { status: 500, contentType: "application/json", body: JSON.stringify({ message: "fixture: the read failed" }) };
  return async (ctx, pair) => {
    await guardRoute(ctx, (u) => { try { return new URL(u).pathname.startsWith("/api/"); } catch { return false; } }, async (route, request) => {
      if (request.method() !== "GET") return route.continue();
      const u = new URL(request.url());
      const key = u.pathname + u.search;
      if (pair.mode === "pass") pair.seen.add(key);
      else if (!pair.seen.has(key)) {
        if (pair.mode === "hold") await new Promise((res) => pair.held.push(res));
        if (pair.closed) return route.abort().catch(() => {});
        return route.fulfill(failBody);
      }
      const r = await read(key);
      return route.fulfill({ status: r.status, contentType: r.contentType, body: r.body });
    });
  };
}
// In the page, before its scripts: "now" held on one value for every page of this part, moving only in steps of
// GLASS_X.clockStepMs from the moment the part began. The two builds are measured a few hundred ms apart; with the real
// clock a "read 8 s ago" on one was "read 9 s ago" on the other (and the header clock a second on), each a few px wider
// (the second CI run: 84 such differences, none of them the glass). Timers and animation frames run as usual.
function xSteppedClock({ t0, step }) {
  const Real = Date;
  const now = () => t0 + Math.floor((Real.now() - t0) / step) * step;
  function D(...a) { if (!new.target) return new Real(now()).toString(); return a.length ? new Real(...a) : new Real(now()); }
  D.prototype = Real.prototype; D.now = now; D.parse = Real.parse; D.UTC = Real.UTC;
  window.Date = D;
}
async function xOpen(vp, url, attach, pair) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  await ctx.addInitScript(xSteppedClock, { t0: GLASS_X.t0, step: GLASS_X.clockStepMs });
  await attach(ctx, pair);
  const p = await ctx.newPage();
  p.setDefaultTimeout(30000);
  // "load", not "networkidle": the app polls.
  await p.goto(`${url}/#/`, { waitUntil: "load", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  // Nothing in flight when a style is read: a colour half way through its 200 ms ease is not the rule's colour.
  await p.evaluate(() => { const st = document.createElement("style"); st.id = "x-still"; st.textContent = "*, *::before, *::after { transition: none !important; animation: none !important; }"; document.head.appendChild(st); }).catch(() => {});
  return { ctx, p };
}
// Runs in the page: a short print of what is drawn, to tell when it has stopped changing.
function xPrint() {
  const m = document.querySelector(".batcave-shell") || document.body;
  return `${document.getElementsByTagName("*").length}:${document.documentElement.scrollHeight}:${(m.textContent || "").length}:${document.fonts ? document.fonts.status : ""}`;
}
// Bounded: two prints the same, 500 ms apart, on every page given.
async function xSettle(pages, maxMs = GLASS_X.settleMs) {
  const t0 = Date.now();
  let prev = null;
  while (Date.now() - t0 < maxMs) {
    await pages[0].waitForTimeout(500);
    const cur = (await Promise.all(pages.map((p) => p.evaluate(xPrint).catch(() => "?")))).join(" / ");
    if (cur === prev) return true;
    prev = cur;
  }
  return false;
}
// Runs in the page: every element of the shell and of any open dialog, in document order (an <svg> and a tab panel
// that is not the open one are taken whole, not walked; so is a chart's wrapper).
function xMeasure(isHead) {
  const CARD = ".bc-glass-card, .bg-card, .bc-surface";
  const SKIP = `${CARD}, .sr-only, .absolute, .fixed, .pointer-events-none, [hidden], :empty, script, style`;
  const PLATE_NOW = `.batcave-shell :is(main, main > *, main [data-bc-holds]) > :not(${SKIP}):not([data-bc-holds]):not(:is(${CARD}) *)`;
  const PROPS = ["background-color", "background-image", "backdrop-filter", "box-shadow", "color", "position", "z-index",
    "border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "border-top-style", "border-right-style", "border-bottom-style", "border-left-style",
    "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
    "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius",
    "padding-top", "padding-right", "padding-bottom", "padding-left", "margin-top", "margin-right", "margin-bottom", "margin-left"];
  const BEFORE = ["content", "position", "background-color", "z-index", "visibility", "border-top-left-radius", "inset"];
  const html = document.documentElement, main = document.querySelector(".batcave-shell main");
  const holds = new Set();
  for (const c of document.querySelectorAll(CARD)) for (let q = c.parentElement; q && !holds.has(q); q = q.parentElement) holds.add(q);
  const table = [], idx = new Map();
  const intern = (s) => { let i = idx.get(s); if (i == null) { i = table.length; table.push(s); idx.set(s, i); } return i; };
  const label = [], parent = [], rect = [], style = [], flag = [], text = [];
  const badMarks = [], badPlates = [], badFades = [], wrappers = [];
  const count = { cards: 0, chrome: 0, sections: 0, holders: 0, plates: 0, underlays: 0 };
  const sy = window.scrollY, sx = window.scrollX;
  const r2 = (v) => Math.round(v * 100) / 100;
  const name = (el) => `<${el.localName}${el.getAttribute("data-testid") ? ` ${el.getAttribute("data-testid")}` : ""}${el.getAttribute("data-card") ? ` card ${el.getAttribute("data-card")}` : ""} class="${String(el.getAttribute("class") || "").slice(0, 70)}">`;
  const walk = (el, up) => {
    const i = label.length;
    const cls = el.getAttribute("class") || "";
    // The shared table cell's class was renamed with this change (ui/table.tsx: the checkbox padding asks by attribute);
    // no cell in the app has a checkbox, so the two names are one element here.
    label.push(intern(`${el.localName}|${cls.replace("[&:has([role=checkbox])]:pr-0", "[&[data-checkbox-cell]]:pr-0")}|${el.getAttribute("data-testid") || ""}|${el.getAttribute("data-state") || ""}`));
    let own = "";
    for (const nd of el.childNodes) if (nd.nodeType === 3) own += nd.data;
    text.push(intern(own.replace(/\s+/g, " ").trim().slice(0, 60)));
    parent.push(up);
    const r = el.getBoundingClientRect();
    rect.push(r2(r.left + sx), r2(r.top + sy), r2(r.width), r2(r.height));
    const cs = getComputedStyle(el);
    let sig = "";
    for (const pr of PROPS) sig += cs.getPropertyValue(pr) + "¦";
    let under = false;
    if (cls.includes("bg-")) {
      const bs = getComputedStyle(el, "::before");
      sig += "::before ";
      for (const pr of BEFORE) sig += bs.getPropertyValue(pr) + "¦";
      under = bs.getPropertyValue("content") !== "none" && bs.getPropertyValue("z-index") === "-1";
    }
    style.push(intern(sig));
    const isCard = el.matches(CARD), h = holds.has(el);
    const isChrome = el.matches(".bc-glass, .bc-glass-strip, .bc-glass--sheet, .bc-tabbar, .bc-quick-toggle");
    const isSection = el.matches('.bc-section, details, section, [data-card], [data-widget], [role="tabpanel"], [role="dialog"], [data-testid^="quick-details-"]');
    // The loose-text plate as the old rule picked it: a child of <main>, of a child of <main>, or of a block in <main>
    // that holds a card; not a card, holding none, inside none.
    const pe = el.parentElement;
    const placed = !!main && !!pe && (pe === main || pe.parentElement === main || (holds.has(pe) && main.contains(pe) && pe !== main)) && !el.matches(SKIP) && !pe.closest(CARD);
    const plate = placed && !h;
    // A block that holds a card and sits where a loose block would: the plate rule passes over it only because of its mark.
    if (placed && h) wrappers.push(el);
    if (isHead && el.matches(PLATE_NOW) !== plate && badPlates.length < 8) badPlates.push(`${name(el)} plate before ${plate}, now ${el.matches(PLATE_NOW)}`);
    if (isCard) count.cards++; if (isChrome) count.chrome++; if (isSection) count.sections++; if (h) count.holders++; if (plate) count.plates++; if (under) count.underlays++;
    flag.push((isCard ? 1 : 0) | (isChrome ? 2 : 0) | (isSection ? 4 : 0) | (h ? 8 : 0) | (plate ? 16 : 0) | (under ? 32 : 0));
    // A chart is taken whole: what recharts draws inside its wrapper (the plot, and a tooltip box that follows the
    // pointer) is the chart's own drawing, not a glass surface. The wrapper is the chart plate and is measured.
    if (el.localName === "svg" || el.classList.contains("recharts-wrapper")) return;
    if (el.getAttribute("role") === "tabpanel" && el.getAttribute("data-state") === "inactive") return;
    for (const c of el.children) walk(c, i);
  };
  // The whole document, not only what is walked: the attribute on exactly the elements under <body> that hold a card.
  const marked = document.querySelectorAll("[data-bc-holds]");
  let holders = 0;
  for (const el of holds) { if (el === document.body || el === html) continue; holders++; if (isHead && !el.hasAttribute("data-bc-holds") && badMarks.length < 8) badMarks.push(`${name(el)} holds a card and is not marked`); }
  if (isHead) for (const el of marked) if (!holds.has(el) && badMarks.length < 8) badMarks.push(`${name(el)} is marked and holds no card`);
  for (const root of [document.querySelector(".batcave-shell"), ...Array.from(document.querySelectorAll('[role="dialog"]')).filter((d) => !d.closest(".batcave-shell"))]) if (root) walk(root, -1);
  // A wrapper is marked in the microtask after it is put in the page. If something reads a style inside that same task
  // (a layout effect), the wrapper is styled as a loose block for that moment; with a transition on its background,
  // shadow or corner the plate would then fade away on screen instead of never being drawn. So no wrapper may carry
  // one. Read with this part's own "no transitions" sheet switched off for the reading.
  const stillSheet = document.getElementById("x-still");
  if (isHead && stillSheet) {
    stillSheet.disabled = true;
    const secs = (v) => (v.endsWith("ms") ? parseFloat(v) / 1000 : parseFloat(v)) || 0;
    for (const el of wrappers) {
      const cs = getComputedStyle(el);
      const props = cs.transitionProperty.split(",").map((x) => x.trim()), durs = cs.transitionDuration.split(",").map((x) => secs(x.trim()));
      const hit = props.filter((pr, k) => /^(all|background|background-color|box-shadow|border-radius|border-(top|bottom)-(left|right)-radius)$/.test(pr) && durs[k % durs.length] > 0);
      if (hit.length && badFades.length < 8) badFades.push(`${name(el)} transition ${hit.join(", ")}`);
    }
    stillSheet.disabled = false;
  }
  return {
    n: label.length, label, parent, rect, style, flag, text, table, count, badMarks, badPlates, badFades, wrappers: wrappers.length, props: PROPS.concat(BEFORE.map((x) => "::before " + x)),
    glass: { dark: html.classList.contains("dark"), solid: html.getAttribute("data-glass") === "solid", value: getComputedStyle(html).getPropertyValue("--bc-glass").trim() },
    marked: marked.length, holders, fonts: document.fonts ? `${document.fonts.status} ${Array.from(document.fonts).filter((f) => f.status === "loaded").length}` : "",
    overflowX: html.scrollWidth - innerWidth,
  };
}
const xPath = (m, i) => { const out = []; for (let k = i; k >= 0 && out.length < 4; k = m.parent[k]) { const [tag, cls, tid] = m.table[m.label[k]].split("|"); out.unshift(tid ? `${tag}[${tid}]` : `${tag}.${cls.split(/\s+/).slice(0, 2).join(".")}`); } return out.join(" > "); };
// The head's elements against the base build's: the same elements in the same order, each box and each style.
function xCompare(bs, hd) {
  const diffs = [];
  let total = 0;
  const n = Math.min(bs.n, hd.n);
  for (let i = 0; i < n; i++) {
    if (bs.table[bs.label[i]] !== hd.table[hd.label[i]]) return { total: 1, structural: true, diffs: [`not the same element at ${i} of ${bs.n}/${hd.n}: before ${bs.table[bs.label[i]].slice(0, 120)} (${xPath(bs, i)}), now ${hd.table[hd.label[i]].slice(0, 120)} (${xPath(hd, i)})`] };
  }
  if (bs.n !== hd.n) return { total: 1, structural: true, diffs: [`${bs.n} elements before, ${hd.n} now; the first one more: ${bs.n > hd.n ? xPath(bs, n) : xPath(hd, n)}`] };
  // The words first: two pages that do not say the same thing were not drawn from the same state (a read still loading
  // on one of them), and their boxes cannot be compared.
  for (let i = 0; i < n; i++) {
    const x = bs.table[bs.text[i]], y = hd.table[hd.text[i]];
    if (x !== y) { total++; if (diffs.length < 6) diffs.push(`words ${xPath(hd, i)}: "${x}" before, "${y}" now`); }
  }
  for (let i = 0; i < n; i++) {
    const a = bs.rect.slice(4 * i, 4 * i + 4), c = hd.rect.slice(4 * i, 4 * i + 4);
    if (a[0] !== c[0] || a[1] !== c[1] || a[2] !== c[2] || a[3] !== c[3]) { total++; if (diffs.length < 12) diffs.push(`box ${xPath(hd, i)}: ${a[0]},${a[1]} ${a[2]}x${a[3]} before, ${c[0]},${c[1]} ${c[2]}x${c[3]} now`); }
    const s = bs.table[bs.style[i]], t = hd.table[hd.style[i]];
    if (s !== t) {
      total++;
      if (diffs.length < 12) {
        const x = s.replace("::before ", "").split("¦"), y = t.replace("::before ", "").split("¦");
        const which = hd.props.map((pr, k) => (x[k] !== y[k] ? `${pr}: ${String(x[k]).slice(0, 70)} before, ${String(y[k]).slice(0, 70)} now` : null)).filter(Boolean);
        diffs.push(`style ${xPath(hd, i)}: ${which.slice(0, 4).join("; ")}`);
      }
    }
  }
  return { total, structural: false, diffs };
}
// One state on both builds: settle, measure, compare; measured again (bounded) before a difference counts.
async function xState(st, name, { open = false } = {}) {
  const pages = [st.head.p, ...(st.base ? [st.base.p] : [])];
  let res = null;
  let prevDiff = null;
  for (let k = 0; k < GLASS_X.tries; k++) {
    // Everything that draws only once it has been on screen (charts, Workspace panels) is brought on screen on both
    // pages, and a section that appeared closed after the last pass is opened, before the pages are compared.
    if (open) await xOpenEvery(pages);
    await Promise.all(pages.map((p) => p.evaluate(xSweep).catch(() => {})));
    if (open) await xOpenEvery(pages);
    const still = await xSettle(pages, k === 0 ? GLASS_X.settleMs : 5000);
    const [hd, bs] = await Promise.all([st.head.p.evaluate(xMeasure, true), st.base ? st.base.p.evaluate(xMeasure, false).catch((e) => { xLose(st, e); return null; }) : null]);
    const cmp = bs ? xCompare(bs, hd) : { total: 0, structural: false, diffs: [] };
    const glassOn = hd.glass.dark && !hd.glass.solid && (!bs || (bs.glass.dark && !bs.glass.solid));
    res = { name, tries: k + 1, still, elements: hd.n, count: hd.count, marked: hd.marked, holders: hd.holders, differences: cmp.total, diffs: cmp.diffs, badMarks: hd.badMarks, badPlates: hd.badPlates, badFades: hd.badFades, wrappers: hd.wrappers, compared: !!bs, glassOn, glass: hd.glass, fonts: hd.fonts, baseCount: bs?.count ?? null };
    // The gate is what must stay true on every branch from here on: the marks exact, the rule picking what the old one
    // picked, no wrapper that can fade a plate, the glass on. The base build is a different app on any branch that adds an
    // element or changes a word, so its differences are printed, not gated (it is served only when the glass itself changed).
    res.ok = hd.badMarks.length === 0 && hd.badPlates.length === 0 && hd.badFades.length === 0 && glassOn && hd.marked === hd.holders;
    res.same = cmp.total === 0;
    if (res.ok && res.same) break;
    // A structural difference (another element at the same place) seen twice in a row is the branch's own change, not a
    // read still loading: measuring it twice more only spends time (the comparison is printed, not gated).
    if (res.ok && cmp.structural && prevDiff === cmp.diffs[0]) break;
    prevDiff = cmp.structural ? cmp.diffs[0] : null;
    await st.head.p.waitForTimeout(1500);
  }
  if (!res.ok || !res.same) {
    const tag = `${st.width}-${st.tab}-${name.replace(/[^a-z]+/gi, "-").toLowerCase()}`;
    await st.head.p.screenshot({ path: `${OUT}/38-glass-${tag}-now.png`, fullPage: true }).catch(() => {});
    if (st.base) await st.base.p.screenshot({ path: `${OUT}/38-glass-${tag}-before.png`, fullPage: true }).catch(() => {});
  }
  st.states.push(res);
  return res;
}
// Runs in the page: every closed "More detail", card Details and <details> in the open tab opened.
function xOpenAll() {
  const root = document.querySelector('[role="tabpanel"][data-state="active"]') || document.querySelector("main") || document.body;
  let n = 0;
  for (const bt of root.querySelectorAll('[data-testid^="quick-details-toggle-"][aria-expanded="false"], [data-testid^="card-details-toggle-"][aria-expanded="false"]')) { bt.click(); n++; }
  for (const d of root.querySelectorAll("details:not([open])")) { d.open = true; n++; }
  return n;
}
// Runs in the page: the page scrolled through once, a screen at a time, and back to the top.
async function xSweep() {
  const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40)));
  const step = Math.max(200, Math.round(innerHeight * 0.8));
  for (let y = 0, n = 0; y < document.documentElement.scrollHeight && n < 60; y += step, n++) { window.scrollTo(0, y); await frame(); }
  window.scrollTo(0, 0);
  await frame();
}
// Opened until a pass finds nothing closed on either page (bounded).
async function xOpenEvery(pages) {
  for (let pass = 0; pass < 5; pass++) {
    const n = await Promise.all(pages.map((p) => p.evaluate(xOpenAll).catch(() => 0)));
    if (!n.some((x) => x > 0)) break;
    await xSettle(pages, 4000);
  }
}
const xStopped = (what, e) => ({ name: `stopped${what}: ` + String((e && e.message) || e).split("\n")[0].slice(0, 160), ok: false, tries: 0, still: false, elements: 0, count: { cards: 0, chrome: 0, sections: 0, holders: 0, plates: 0, underlays: 0 }, marked: 0, holders: 0, differences: 0, diffs: [], badMarks: [], badPlates: [], badFades: [], wrappers: 0, compared: false, same: true, glassOn: false, glass: { value: "" }, fonts: "" });
// The base build's page is compared with, never gated on, so when it cannot be used the head is measured alone, and the
// log says so. It is given the head server's replies: when a branch takes a field out of one, the old app can fall over
// on it (December 28, 2026: /api/regime without compositeZ blanked the old page, and every tab "stopped" on its click).
function xLose(st, e) {
  if (!st.base) return;
  console.log(`  NOTE glass as before: the base build's page stopped at ${st.tab ?? "the first tab"}, ${st.width ?? "?"}px (${String((e && e.message) || e).split("\n")[0].slice(0, 160)}); from here the head is measured alone at this width`);
  st.lost = st.base; st.base = null;
}
const xBoth = async (st, fn) => {
  const base = st.base ? fn(st.base.p).then((v) => ({ v }), (e) => ({ e })) : null;
  const out = [await fn(st.head.p)], bs = base ? await base : null;
  if (bs && "e" in bs) xLose(st, bs.e); else if (bs) out.push(bs.v);
  return out;
};
const xClick = (st, sel) => xBoth(st, (p) => p.evaluate((s) => { const el = document.querySelector(s); if (el) el.click(); return !!el; }, sel).catch(() => false));
async function xTab(st, t) {
  await xBoth(st, async (p) => { await gotoTab(p, t); await p.waitForFunction((x) => !!document.querySelector(`[role="tabpanel"][data-state="active"][id$="-content-${x}"]`), t, { timeout: 20000 }); });
}
async function xWidth(width, attach) {
  const vp = { width, height: width < 1024 ? 844 : width >= 1920 ? 1080 : 768 };
  const lineOf = (t, states) => {
    const bad = states.filter((s) => !s.ok), last = states[states.length - 1] ?? null;
    const sum = (f) => states.reduce((a, s) => a + f(s), 0);
    const ok = states.length > 0 && bad.length === 0;
    const compared = states.some((x) => x.compared), diffN = sum((x) => x.differences);
    console.log(`${ok ? "PASS" : "FAIL"} glass as before ${t} at ${width}px: gated on the head, in ${states.length} states (${states.map((x) => x.name).join(", ")}): ${sum((x) => x.holders)} elements hold a card and ${sum((x) => x.marked)} carry data-bc-holds, ${sum((x) => x.badMarks.length)} wrong marks, ${sum((x) => x.badPlates.length)} plates the old rule would not pick the same, ${sum((x) => x.badFades.length)} of ${sum((x) => x.wrappers)} card wrappers with a background transition, glass ${last ? (last.glassOn ? `on (${last.glass.value})` : "OFF") : "not read"}; ${sum((x) => x.elements)} elements measured, of them ${sum((x) => x.count.cards)} cards, ${sum((x) => x.count.plates)} loose-text plates, ${sum((x) => x.count.underlays)} underlays, ${sum((x) => x.count.chrome)} bars and strips, ${sum((x) => x.count.sections)} sections; not gated: ${compared ? `${diffN} differences from the base build` : "base build not served (the glass files did not change), nothing compared"}`);
    for (const x of bad) {
      console.log(`  ${x.name}: after ${x.tries} tries${x.still ? "" : " (the page did not hold still)"}`);
      for (const d of [...x.badMarks.map((y) => "mark " + y), ...x.badPlates.map((y) => "rule " + y), ...x.badFades.map((y) => "fade " + y)].slice(0, 12)) console.log(`    ${d}`);
    }
    for (const x of states.filter((y) => y.differences > 0)) {
      console.log(`  NOTE ${x.name}: ${x.differences} differences from the base build after ${x.tries} tries${x.still ? "" : " (the page did not hold still)"}; fonts ${x.fonts}`);
      for (const d of x.diffs.slice(0, 12)) console.log(`    ${d}`);
    }
    if (!ok) failed = true;
    xOut.rows.push({ tab: t, width, ok, states });
  };
  // 1. Every tab with its data: as served, everything open, Customize.
  let st = null;
  try {
    const pair = { mode: "pass", seen: new Set(), held: [], closed: false };
    st = { pair, head: await xOpen(vp, base, attach, pair), base: process.env.BASE_DEMO ? await xOpen(vp, process.env.BASE_DEMO, attach, pair) : null, states: [] };
    for (const t of tabs) {
      st.states = []; st.tab = t; st.width = width;
      try {
        await xTab(st, t);
        await xState(st, "as served");
        await xState(st, "every section open", { open: true });
        if ((await xClick(st, `[data-testid="widgets-toggle-${t}"]`)).every(Boolean)) {
          await xState(st, "Customize on", { open: true });
          const col = await xBoth(st, (p) => p.evaluate(() => { const el = document.querySelector('[role="tabpanel"][data-state="active"] [data-testid^="widget-collapse-"]'); if (el) el.click(); return el ? el.getAttribute("data-testid") : null; }).catch(() => null));
          if (col.every(Boolean)) await xState(st, "a card collapsed", { open: true });
          await xClick(st, `[data-testid="widgets-toggle-${t}"]`);
          await xState(st, "Customize off, the card still collapsed", { open: true });
        }
      } catch (e) { st.states.push(xStopped("", e)); }
      st.byTab = st.byTab || {}; st.byTab[t] = st.states;
    }
  } catch (e) { failed = true; console.log(`FAIL glass as before at ${width}px stopped: ` + String((e && e.message) || e).split("\n")[0]); }
  const withData = st?.byTab ?? {};
  if (st) { st.pair.closed = true; for (const o of [st.head, st.base, st.lost]) if (o) await closeCtx(o.ctx); }
  // 2. Every tab before its reads answer (loading), then with them failed. Signals is the tab the page opens on: its
  //    reads are the ones answered, so it is drawn as served here.
  const noData = {};
  st = null;
  try {
    const pair = { mode: "pass", seen: new Set(), held: [], closed: false };
    st = { pair, head: await xOpen(vp, base, attach, pair), base: process.env.BASE_DEMO ? await xOpen(vp, process.env.BASE_DEMO, attach, pair) : null, states: [] };
    await xSettle([st.head.p, ...(st.base ? [st.base.p] : [])]);
    pair.mode = "hold";
    for (const t of tabs) {
      st.states = []; st.tab = t; st.width = width;
      try { await xTab(st, t); await xState(st, "reads not answered"); }
      catch (e) { st.states.push(xStopped(" (loading)", e)); }
      noData[t] = st.states;
    }
    pair.mode = "fail";
    for (const res of pair.held.splice(0)) res();
    await st.head.p.waitForTimeout(1500);
    for (const t of tabs) {
      st.states = []; st.tab = t; st.width = width;
      try { await xTab(st, t); await xState(st, "reads failed"); }
      catch (e) { st.states.push(xStopped(" (failed reads)", e)); }
      noData[t] = [...(noData[t] ?? []), ...st.states];
    }
  } catch (e) { failed = true; console.log(`FAIL glass as before at ${width}px (loading and failed reads) stopped: ` + String((e && e.message) || e).split("\n")[0]); }
  if (st) { st.pair.closed = true; for (const res of st.pair.held.splice(0)) res(); for (const o of [st.head, st.base, st.lost]) if (o) await closeCtx(o.ctx); }
  for (const t of tabs) lineOf(t, [...(withData[t] ?? []), ...(noData[t] ?? [])]);
}
// Not gated: long tasks over GLASS_X.perfMs on a tab at 390 px with the CPU 4x slower, at the top and scrolled half way
// down, and the tab click, on one build.
async function xSpeed(url) {
  const out = {};
  const ctx = await b.newContext({ viewport: { width: HEAT_PERF.width, height: HEAT_PERF.height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  try {
    await ctx.addInitScript(longTaskLog);
    const p = await ctx.newPage();
    await p.goto(`${url}/#/`, { waitUntil: "load", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(4000);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: HEAT_PERF.cpu });
    await cdp.send("Performance.enable").catch(() => {});
    const polls = { on: false, heat: 0, tracker: 0, api: 0 };
    p.on("response", (r) => { if (polls.on && /\/api\//.test(r.url())) polls.api++; });
    for (const t of GLASS_X.perfTabs) {
      const t0 = Date.now();
      await gotoTab(p, t);
      await p.waitForFunction((x) => !!document.querySelector(`[role="tabpanel"][data-state="active"][id$="-content-${x}"]`), t, { timeout: 25000, polling: 50 });
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
      const shownMs = Date.now() - t0;
      await p.waitForTimeout(6000);
      const top = await heatWindow(p, cdp, polls, GLASS_X.perfMs);
      await p.evaluate(() => window.scrollTo(0, Math.round((document.documentElement.scrollHeight - innerHeight) / 2)));
      await p.waitForTimeout(3000);
      const mid = await heatWindow(p, cdp, polls, GLASS_X.perfMs);
      await p.evaluate(() => window.scrollTo(0, 0));
      const slim = (w) => ({ longTaskMs: w.longTaskMs, longTasks: w.longTasks, maxTaskMs: w.maxTaskMs, cdp: w.cdp, nodes: w.nodes, api: w.polls.api });
      out[t] = { shownMs, top: slim(top), scrolled: slim(mid) };
    }
  } catch (e) { out.error = String((e && e.message) || e).split("\n")[0]; }
  await closeCtx(ctx);
  return out;
}
if (PARTS.has("X")) {
  console.log(`glass as before: ${process.env.BASE_DEMO ? "the base build (origin/main) is served, each state is compared with it (printed, not gated)" : "the base build is not served (it is only when index.css, lib/glassCardMarks.ts or this part changed): the head's own checks only"}`);
  const attach = xApi(base);
  await Promise.all(GLASS_X.widths.map((w) => xWidth(w, attach).catch((e) => { failed = true; console.log(`FAIL glass as before at ${w}px stopped: ` + String((e && e.message) || e).split("\n")[0]); })));
  const all = xOut.rows.flatMap((r) => r.states);
  console.log(`glass as before, all tabs and widths: ${xOut.rows.length} tab-and-width rows, ${all.length} states, ${all.filter((x) => !x.ok).length} states failing the head's checks (gated), ${all.some((x) => x.compared) ? `${all.reduce((a, x) => a + x.differences, 0)} differences from the base build (not gated)` : "base build not compared"}, ${all.reduce((a, x) => a + x.elements, 0)} elements measured`);
  const before = process.env.BASE_DEMO ? await xSpeed(process.env.BASE_DEMO) : null;
  const now = await xSpeed(base);
  xOut.speed = { before, now };
  const sp = (o, t) => (o && o[t] ? `tab click drawn ${o[t].shownMs} ms; top: long tasks ${o[t].top.longTaskMs} ms in ${o[t].top.longTasks} (longest ${o[t].top.maxTaskMs} ms), style ${o[t].top.cdp.styleMs} ms in ${o[t].top.cdp.styles}, main thread ${o[t].top.cdp.taskMs} ms; scrolled: long tasks ${o[t].scrolled.longTaskMs} ms in ${o[t].scrolled.longTasks} (longest ${o[t].scrolled.maxTaskMs} ms), style ${o[t].scrolled.cdp.styleMs} ms in ${o[t].scrolled.cdp.styles}, main thread ${o[t].scrolled.cdp.taskMs} ms; ${o[t].top.nodes} elements` : `not measured${o?.error ? ` (${o.error})` : ""}`);
  for (const t of GLASS_X.perfTabs) {
    console.log(`glass speed ${t} at ${HEAT_PERF.width}px, CPU ${HEAT_PERF.cpu}x slower, ${GLASS_X.perfMs / 1000} s windows (not gated):`);
    console.log(`  before (base build): ${sp(before, t)}`);
    console.log(`  now (head): ${sp(now, t)}`);
  }
  writeFileSync(`${OUT}/38-glass-as-before.json`, JSON.stringify({ rows: xOut.rows.map((r) => ({ ...r, states: r.states.map((s) => ({ ...s })) })), speed: xOut.speed }, null, 1));
}

// ── Part W4: every tab on every screen (HMDI-5, docs/HMDI_FRAMEWORK.md sections 10 and 11) ───────────────────────
// Owner: every tab fits any screen, iPhone, iPad, laptop and desktop. Each tab (the Models tab also on its Week view)
// as served, at ten widths: iPhone 390; iPad portrait 768 and 834; 1024; iPad landscape 1180 and 1366; a 13-inch laptop
// 1280 and 1440; desktop 1920 and 2560 px. Per tab and width, measured in the page (w4Measure):
//   - sideways scroll: the document, and any inner box that scrolls sideways and is not a table's own box, a chart's
//     strike grid or a strip of tabs or chips (W4_SCROLL_OK);
//   - clipped: text or a chart, table or control cut by a box that does not scroll, with no ellipsis; and anything drawn
//     outside its card's edge;
//   - starved text (shared/phoneLayout.ts isStarvedText: under 80 px wide with more than 3 words, wrapped or cut) and
//     text drawn over other text;
//   - tap targets under 44 px (gated below 1024 px; printed for the two touch landscape widths);
//   - controls with text under 13 px from 1024 px (printed, not gated);
//   - the share of the window's width the content uses, and the empty margin left and right;
//   - the longest line of running text in characters (W4_LINE_MAX);
//   - the tab strip: every label whole, one row, and when it cannot fit it scrolls with an edge fade.
// Gate: none of the first four on any tab at any width; at least W4_USED_MIN of the width used on the Customize tabs and
// the Workspace (up to 1920 px; W4_USED_WIDE at 2560 px, where the stack stops at about 2400 px); on those tabs from
// W4_LINE_FROM px no line of running text over W4_LINE_MAX characters (elsewhere the lines are printed); the tab strip whole. Then the iPhone and iPad safe areas (the Capacitor shell): the
// notch and home-bar insets set in the browser (Emulation.setSafeAreaInsetsOverride; where the browser has no such
// command, every env(safe-area-inset-*) in the served page, styles and scripts is given its px value), portrait and landscape, with
// everything drawn inside them. Pictures at 768, 834, 1366 and 2560 px, and the Workspace at every width:
// SCAN_OUT/39-wide-<tab>-<width>.png; the numbers
// in SCAN_OUT/39-wide.json; the table at the end of the log.
const W4_WIDTHS = [[390, 844, true], [768, 1024, true], [834, 1194, true], [1024, 768, false], [1180, 820, true], [1280, 800, false], [1366, 1024, true], [1440, 900, false], [1920, 1080, false], [2560, 1440, false]];
const W4_TABS = ["signals", "workspace", "outlook", "chart", "models", "models-week", "heatseeker", "tradedesk", "regime", "cosmos", "news", "takefive", "edgelab", "crypto"];
const W4_FIRST = { workspace: '[data-testid="ws-panel"]', outlook: '[data-testid="outlook-header"]', chart: '[data-testid="card-ticker-outlook"]', models: '[data-testid="batcave-model-view"]' };
const W4_STACKS = new Set(["signals", "workspace", "outlook", "chart", "models", "models-week", "heatseeker", "tradedesk", "regime"]);
const W4_SHOTS = new Set([768, 834, 1366, 2560]);
const W4_USED_MIN = 0.85, W4_USED_WIDE = 0.85, W4_LINE_MAX = 112, W4_POOL = Number(process.env.W4_POOL) || 4;
// On the wide tier (from 1920 px): no label inside a chart over W4_CHART_TEXT px where the chart is drawn larger than it
// was laid out (an <svg> scaled as a picture), no <canvas> chart stretched past the pixels it was drawn with, and in a
// row that cards share the shorter is at least W4_ROW_RATIO of the taller.
const W4_CHART_TEXT = 20, W4_ROW_RATIO = 0.6;
// The Customize tabs measured again from 1920 px with every "More detail" section open (pictures 39-wide-open-<tab>-<width>.jpg).
const W4_OPEN_TABS = ["signals", "outlook", "chart", "models", "heatseeker", "tradedesk", "regime"];
// The whole page in the picture (the tallest, Models and the Trade Desk with every section open, run to about 10,000 px).
const W4_OPEN_SHOT_MAX = 16000;
// Boxes that scroll sideways on purpose: a table's own box, a strip of tabs or chips, a chart's own strike grid.
const W4_SCROLL_OK = 'table, [role="table"], [role="grid"], [role="tablist"], [data-scroll-x], .hscroll-contain';
// Running text is held to W4_LINE_MAX characters a line from this width on the Customize tabs and the Workspace: the
// wide tier (HMDI-5) is where their page grew. Below it, and on the reading tabs (whose page is as wide as before at
// every width), the lines are as they were (the default look at 390, 1024 and 1440 px is not changed): printed, not gated.
const W4_LINE_FROM = 1920;
const w4Rows = [], w4Open = [];

// Runs in the page. Everything in <main> but the desktop tab strip, as drawn.
function w4Measure({ scrollOk }) {
  const vw = innerWidth, main = document.querySelector("main");
  if (!main) return { error: "no <main>" };
  const strip = document.querySelector(".tabs-scroll-container");
  const CARD = "[data-card], .bc-glass-card, .bg-card, .bc-surface";
  const styles = new WeakMap();
  const cs = (el) => { let c = styles.get(el); if (!c) { c = getComputedStyle(el); styles.set(el, c); } return c; };
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
  const name = (el) => { const near = el.closest("[data-testid], [data-card], [data-widget]"); return `${near ? near.getAttribute("data-testid") || near.getAttribute("data-card") || near.getAttribute("data-widget") : "?"} <${el.tagName.toLowerCase()}>`; };
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  // The boxes that cut an element's drawing, nearest first: itself and each ancestor with overflow set.
  const chains = new WeakMap();
  const chain = (el) => {
    if (!el || el === document.body || el === document.documentElement) return [];
    let c = chains.get(el);
    if (c) return c;
    const st = cs(el), ox = st.overflowX, oy = st.overflowY, up = chain(el.parentElement);
    c = ox === "visible" && oy === "visible" ? up : [{ el, r: el.getBoundingClientRect(), x: ox !== "visible", y: oy !== "visible", scrolls: ox === "auto" || ox === "scroll", ellipsis: st.textOverflow === "ellipsis" }, ...up];
    chains.set(el, c);
    return c;
  };
  // Pinned (fixed or sticky) or hidden from readers (decoration): not judged.
  const skips = new WeakMap();
  const skip = (el) => {
    if (!el || el === document.body) return false;
    let v = skips.get(el);
    if (v != null) return v;
    const pos = cs(el).position;
    v = pos === "fixed" || pos === "sticky" || el.getAttribute("aria-hidden") === "true" || el.classList.contains("sr-only") || skip(el.parentElement);
    skips.set(el, v);
    return v;
  };
  // One drawn box cut by the chain. `hit` is the box that cut part of it off without scrolling.
  const cut = (b, ch) => {
    let hit = null;
    for (const c of ch) {
      if (c.y && (b.bottom <= c.r.top + 1 || b.top >= c.r.bottom - 1)) return { box: null, hit: null };
      if (c.x) {
        if (b.right <= c.r.left + 2 || b.left >= c.r.right - 2) return { box: null, hit: null };
        if (!c.scrolls && !hit && (c.r.left - b.left > 2 || b.right - c.r.right > 2)) hit = c;
        b = { ...b, left: Math.max(b.left, c.r.left), right: Math.min(b.right, c.r.right) };
      }
      if (c.y) b = { ...b, top: Math.max(b.top, c.r.top), bottom: Math.min(b.bottom, c.r.bottom) };
    }
    return { box: b, hit };
  };
  const MEDIA = new Set(["CANVAS", "IMG", "VIDEO", "TABLE", "INPUT", "SELECT", "TEXTAREA", "BUTTON"]);
  const texts = [], clipped = [], ellipsis = [], outside = [], lines = [];
  let left = Infinity, right = -Infinity, widest = 0, n = 0;
  const seenClip = new Set();
  for (const el of Array.from(main.querySelectorAll("*"))) {
    if (el.ownerSVGElement || el.tagName === "SCRIPT" || el.tagName === "STYLE" || el.tagName === "OPTION") continue;
    if (strip && strip.contains(el)) continue;
    const nodes = Array.from(el.childNodes).filter((x) => x.nodeType === 3 && x.textContent.trim());
    const media = MEDIA.has(el.tagName) || el.tagName === "svg";
    const card = el.matches(CARD);
    if (!nodes.length && !media && !card) continue;
    if (!vis(el) || skip(el)) continue;
    const raw = [];
    if (nodes.length) for (const x of nodes) { const range = document.createRange(); range.selectNodeContents(x); for (const r of Array.from(range.getClientRects())) if (r.width > 1 && r.height > 1) raw.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }); }
    else { const r = el.getBoundingClientRect(); raw.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }); }
    const ch = nodes.length ? chain(el) : chain(el.parentElement);
    const boxes = [];
    let hit = null;
    for (const b of raw) { const c = cut(b, ch); if (c.box && c.box.right - c.box.left > 2 && c.box.bottom - c.box.top > 2) { boxes.push(c.box); if (c.hit && !hit) hit = c.hit; } }
    if (!boxes.length) continue;
    const bl = Math.min(...boxes.map((x) => x.left)), br = Math.max(...boxes.map((x) => x.right));
    left = Math.min(left, bl); right = Math.max(right, br);
    const what = `${name(el)}${nodes.length ? ` "${clean(nodes.map((x) => x.textContent).join(" ")).slice(0, 60)}"` : ""}`;
    if (hit && !card && !seenClip.has(el)) {
      seenClip.add(el);
      // An ellipsis is a label cut on purpose, with a mark that says so: listed, not a finding.
      (hit.ellipsis && nodes.length && (hit.el === el || hit.el.contains(el)) ? ellipsis : clipped).push(`${what} cut by ${name(hit.el)} (${Math.round(hit.r.width)}px wide)`);
    }
    const home = (card ? el.parentElement : el)?.closest(CARD);
    if (home && !card) { const hr = home.getBoundingClientRect(); const over = Math.max(hr.left - bl, br - hr.right); if (over > 3) outside.push(`${what} ${Math.round(over)}px outside its card`); }
    if (!nodes.length) continue;
    const text = clean(nodes.map((x) => x.textContent).join(" "));
    const near = el.closest("[data-testid]");
    texts.push({ id: n++, text: text.slice(0, 140), width: el.getBoundingClientRect().width, tid: near ? near.getAttribute("data-testid") : null, tag: el.tagName.toLowerCase(), clipped: el.scrollWidth > el.clientWidth + 1,
      lines: new Set(boxes.map((x) => Math.round(x.top))).size,
      boxes: boxes.map((x) => { const trim = (x.bottom - x.top) * 0.18; return { left: x.left, top: x.top + trim + scrollY, right: x.right, bottom: x.bottom - trim + scrollY }; }) });
    // Running text: the element's own words and those of its inline children, line by line. Characters on a line are
    // its drawn width over the element's average character width. Tables, code and the strip are not running text.
    const all = clean(el.innerText);
    if (all.length > 60 && all.split(" ").length >= 10 && !el.closest("table, pre, code")) {
      const parts = [];
      let chars = 0, sum = 0;
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        if (!t.textContent.trim()) continue;
        let inline = true;
        for (let q = t.parentElement; q && q !== el; q = q.parentElement) { const d = cs(q).display; if (d !== "inline" && d !== "contents") { inline = false; break; } }
        if (!inline) continue;
        const range = document.createRange(); range.selectNodeContents(t);
        const rs = Array.from(range.getClientRects()).filter((r) => r.width > 0.5 && r.height > 1);
        if (!rs.length) continue;
        chars += clean(t.textContent).length + 1;
        for (const r of rs) { sum += r.width; parts.push(r); }
      }
      if (chars > 40 && sum > 0) {
        parts.sort((a, c) => a.top - c.top);
        const rowsOf = [];
        for (const r of parts) { const mid = (r.top + r.bottom) / 2; const row = rowsOf.find((x) => mid > x.top && mid < x.bottom); if (row) { row.w += r.width; row.top = Math.min(row.top, r.top); row.bottom = Math.max(row.bottom, r.bottom); } else rowsOf.push({ top: r.top, bottom: r.bottom, w: r.width }); }
        const per = sum / chars;
        const most = Math.round(Math.max(...rowsOf.map((x) => x.w)) / per);
        if (most > widest) widest = most;
        lines.push({ chars: most, rows: rowsOf.length, px: Math.round(Math.max(...rowsOf.map((x) => x.w))), font: parseFloat(cs(el).fontSize), what: `${name(el)} "${all.slice(0, 70)}"` });
      }
    }
  }
  // Boxes that scroll sideways.
  const scrollers = [];
  for (const el of Array.from(main.querySelectorAll("*"))) {
    if (el.scrollWidth <= el.clientWidth + 1 || el.clientWidth < 8) continue;
    if (strip && strip.contains(el)) continue;
    const ox = cs(el).overflowX;
    if ((ox !== "auto" && ox !== "scroll") || !vis(el) || skip(el)) continue;
    const meant = el.matches(scrollOk) || !!el.querySelector(scrollOk);
    scrollers.push({ meant, what: `${name(el)} class="${String(el.getAttribute("class") || "").slice(0, 60)}" holds ${el.scrollWidth}px in ${el.clientWidth}px` });
  }
  // Controls: tap size (the whole page: the header and the bars are tapped too) and text size.
  const taps = [], smallText = [];
  for (const el of Array.from(document.querySelectorAll('button, a[href], [role="button"], [role="tab"], input, select, textarea, summary'))) {
    if (!vis(el) || el.closest('[aria-hidden="true"]') || el.classList.contains("sr-only")) continue;
    // The chart library's own attribution mark is not the page's control.
    if (el.matches('[role="switch"], [role="checkbox"], [role="radio"], input[type="checkbox"], input[type="radio"], input[type="range"], input[type="hidden"], [data-tap-exempt], a[href*="tradingview.com"]')) continue;
    const r = el.getBoundingClientRect();
    const st = cs(el);
    // A link in a line of text is read with the line (WCAG 2.5.8, inline).
    const inlineLink = el.tagName === "A" && st.display === "inline";
    if (!inlineLink && (r.width < 43.5 || r.height < 43.5)) taps.push(`${name(el)} "${clean(el.innerText || el.getAttribute("aria-label") || el.getAttribute("placeholder")).slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    let least = Infinity;
    for (const q of [el, ...Array.from(el.querySelectorAll("*"))]) { if (q.ownerSVGElement) continue; if (Array.from(q.childNodes).some((x) => x.nodeType === 3 && x.textContent.trim()) && vis(q)) least = Math.min(least, parseFloat(cs(q).fontSize)); }
    if (el.matches("input, select, textarea")) least = Math.min(least, parseFloat(st.fontSize));
    if (least < 12.95) smallText.push(`${name(el)} "${clean(el.innerText || el.getAttribute("aria-label") || el.getAttribute("placeholder")).slice(0, 30)}" ${least}px`);
  }
  // Text in a chart drawn as a picture: an <svg> scaled up past the size it was laid out at, its labels with it.
  const chartText = [];
  for (const t of Array.from(main.querySelectorAll("svg text"))) {
    if (!vis(t)) continue;
    const m = typeof t.getScreenCTM === "function" ? t.getScreenCTM() : null;
    if (!m) continue;
    const scale = Math.hypot(m.a, m.b), size = parseFloat(cs(t).fontSize) * scale;
    if (scale > 1.05 && size > 20) chartText.push(`${name(t)} "${clean(t.textContent).slice(0, 30)}" ${Math.round(size)}px (drawn at ${scale.toFixed(2)} times its size)`);
  }
  // A chart drawn on a <canvas> stretched past the pixels it was drawn with: its labels are stretched with it. A canvas
  // that draws its own text at the size it is shown (the charts' own: backing store = shown size x device pixels) is 1.
  const dpr = window.devicePixelRatio || 1;
  for (const c of Array.from(main.querySelectorAll("canvas"))) {
    if (!vis(c) || !c.width || !c.height) continue;
    const r = c.getBoundingClientRect();
    if (r.width < 200 || r.height < 60) continue;
    const scale = Math.max(r.width / (c.width / dpr), r.height / (c.height / dpr));
    if (scale > 1.05) chartText.push(`${name(c)} <canvas> ${Math.round(r.width)}x${Math.round(r.height)} drawn from ${c.width}x${c.height} at ${dpr}x (stretched ${scale.toFixed(2)} times, its labels with it)`);
  }
  // Rows of the wide tier: the cards that share a row, by name, with their heights.
  const wideRows = [];
  const cardName = (k) => k.getAttribute("data-widget") || (k.previousElementSibling && k.previousElementSibling.hidden ? k.previousElementSibling.getAttribute("data-widget") : null) || k.getAttribute("data-card") || k.getAttribute("data-testid") || (k.querySelector("[data-card], [data-testid]") ? k.querySelector("[data-card], [data-testid]").getAttribute("data-card") || k.querySelector("[data-card], [data-testid]").getAttribute("data-testid") : k.tagName.toLowerCase());
  for (const g of Array.from(main.querySelectorAll(".bc-wide-grid, [data-wide-rows]"))) {
    const d = cs(g).display;
    if ((d !== "flex" && d !== "grid") || !vis(g)) continue;
    const kids = [];
    for (const k of Array.from(g.children)) { if (k.classList.contains("bc-wide-flat")) kids.push(...Array.from(k.children)); else kids.push(k); }
    const by = [];
    for (const k of kids) { if (!vis(k)) continue; const r = k.getBoundingClientRect(); const row = by.find((x) => Math.abs(x.top - r.top) < 6); if (row) row.items.push({ k, h: r.height }); else by.push({ top: r.top, items: [{ k, h: r.height }] }); }
    for (const row of by) if (row.items.length > 1) { const hs = row.items.map((x) => x.h); wideRows.push({ names: row.items.map((x) => cardName(x.k)), heights: hs.map((x) => Math.round(x)), ratio: Math.round((Math.min(...hs) / Math.max(...hs)) * 100) / 100 }); }
  }
  const mr = main.getBoundingClientRect(), ms = cs(main);
  return { vw, overflowX: document.documentElement.scrollWidth - vw, height: document.documentElement.scrollHeight, texts, clipped, ellipsis, outside, scrollers, taps, smallText, chartText, wideRows,
    left: Number.isFinite(left) ? Math.round(left) : null, right: Number.isFinite(right) ? Math.round(right) : null, widest, lines: lines.sort((a, c) => c.chars - a.chars).slice(0, 40),
    main: { left: Math.round(mr.left), width: Math.round(mr.width), maxWidth: ms.maxWidth, padLeft: parseFloat(ms.paddingLeft) } };
}
// Runs in the page: the strip of tabs in use (the row above the content from 1024 px, the bar at the bottom below it).
async function w4Strip() {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
  const desk = document.querySelector(".tabs-scroll-container"), bar = document.querySelector(".bc-tabbar-strip");
  const box = desk && vis(desk) ? desk : bar && vis(bar) ? bar : null;
  if (!box) return { kind: "none", problems: ["no tab strip drawn"] };
  const kind = box === desk ? "row" : "bar";
  const tabs = Array.from(box.querySelectorAll('[role="tab"]')).filter(vis);
  const wait = () => new Promise((r) => setTimeout(r, 250));
  const scrolls = box.scrollWidth > box.clientWidth + 1;
  const rows = new Set(tabs.map((t) => Math.round(t.getBoundingClientRect().top))).size;
  const br = box.getBoundingClientRect();
  const problems = [];
  const cutLabels = [];
  for (const t of tabs) {
    const r = t.getBoundingClientRect(), range = document.createRange();
    range.selectNodeContents(t);
    const tr = range.getBoundingClientRect();
    if (t.scrollWidth > t.clientWidth + 1 || tr.left < r.left - 1 || tr.right > r.right + 1 || tr.top < r.top - 1 || tr.bottom > r.bottom + 1) cutLabels.push(t.textContent.trim());
    else if (!scrolls && (r.left < br.left - 1 || r.right > br.right + 1)) cutLabels.push(t.textContent.trim());
  }
  if (cutLabels.length) problems.push(`labels cut: ${cutLabels.join(", ")}`);
  if (rows > 1) problems.push(`wrapped onto ${rows} rows`);
  if (br.left < -1 || br.right > innerWidth + 1) problems.push("strip wider than the window");
  // When it scrolls, each end that has more shows a fade (a gradient over the edge, or the strip's own mask).
  let fades = null;
  if (scrolls) {
    const fade = (side) => {
      const m = getComputedStyle(box).maskImage || getComputedStyle(box).webkitMaskImage;
      if (m && m !== "none" && box.getAttribute("data-more") && new RegExp(`${side}|both`).test(box.getAttribute("data-more"))) return true;
      const el = (box.parentElement || document).querySelector(`.bc-tabbar-fade--${side}, [data-tabs-fade="${side}"]`);
      if (!el) return false;
      const st = getComputedStyle(el), r = el.getBoundingClientRect();
      return st.display !== "none" && st.visibility !== "hidden" && parseFloat(st.opacity) > 0.5 && r.width >= 8 && r.height >= 8 && st.backgroundImage !== "none";
    };
    const was = box.scrollLeft;
    // The fade follows the scroll event, which a busy page can answer late: up to 2 s for it, then it is missing.
    const until = async (side) => { for (let k = 0; k < 8; k++) { await wait(); if (fade(side)) return true; } return false; };
    box.scrollTo({ left: 0, behavior: "instant" });
    const atStart = await until("right");
    box.scrollTo({ left: box.scrollWidth, behavior: "instant" });
    const atEnd = await until("left");
    const endAt = { scrollLeft: box.scrollLeft, more: box.scrollWidth - box.clientWidth, mark: box.getAttribute("data-more") };
    box.scrollTo({ left: was, behavior: "instant" });
    fades = { atStart, atEnd };
    if (!atStart || !atEnd) problems.push(`scrolls with no edge fade (${!atStart ? "right end at the start" : ""}${!atStart && !atEnd ? ", " : ""}${!atEnd ? `left end at the end: scrolled to ${endAt.scrollLeft} of ${endAt.more} px, marked ${endAt.mark ?? "nothing"}` : ""})`);
  }
  return { kind, tabs: tabs.length, scrolls, rows, holds: box.scrollWidth, shows: box.clientWidth, fades, problems };
}
// Runs in the page at the window's real size, every section open (Part W4 from 1920 px).
// - A block pinned to the page (position: sticky, no box of its own scrolling around it) fits the window below its top:
//   one taller hides its foot until the page has scrolled past it.
// - In every table each row's first cell starts where the header's first cell does: a box drawn on a <tr> (a ::before
//   with position absolute) is laid out by the browser as a cell of its own and pushes the row's cells one column right.
function w4OpenChecks() {
  const main = document.querySelector("main");
  const name = (el) => { const near = el.closest("[data-testid], [data-card], [data-widget]"); return near ? near.getAttribute("data-testid") || near.getAttribute("data-card") || near.getAttribute("data-widget") : el.tagName.toLowerCase(); };
  const sticky = [], shifted = [];
  if (!main) return { sticky, shifted };
  for (const el of Array.from(main.querySelectorAll("*"))) {
    const st = getComputedStyle(el);
    if (st.position !== "sticky") continue;
    const r = el.getBoundingClientRect();
    if (r.height < 150 || r.width < 2) continue;
    let inBox = false;
    // A box that scrolls or hides its overflow holds the pin; one that only clips (overflow: clip) does not.
    const holds = (v) => v === "auto" || v === "scroll" || v === "hidden";
    for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) { const qs = getComputedStyle(q); if (holds(qs.overflowY) || holds(qs.overflowX)) { inBox = true; break; } }
    if (inBox) continue;
    const top = Math.round(parseFloat(st.top) || 0);
    sticky.push({ what: name(el), height: Math.round(r.height), top, vh: innerHeight, fits: r.height <= innerHeight - top + 1 });
  }
  for (const t of Array.from(main.querySelectorAll("table"))) {
    const tr = t.getBoundingClientRect();
    if (tr.width < 2 || tr.height < 2) continue;
    if (Array.from(t.querySelectorAll("td, th")).some((c) => c.rowSpan > 1)) continue;
    const head = (t.tHead && t.tHead.rows[0]) || Array.from(t.rows).find((x) => x.querySelector("th"));
    if (!head || !head.cells.length) continue;
    const h0 = head.cells[0].getBoundingClientRect();
    if (h0.width < 1) continue;
    for (const row of Array.from(t.rows)) {
      if (row === head || (t.tHead && t.tHead.contains(row)) || !row.cells.length) continue;
      const c = row.cells[0].getBoundingClientRect();
      if (c.width < 1 || c.height < 1) continue;
      if (Math.abs(c.left - h0.left) > 2) { shifted.push(`${name(t)}: a row's first cell starts ${Math.round(c.left - h0.left)} px from the header's ("${String(row.cells[0].textContent || "").replace(/\s+/g, " ").trim().slice(0, 20)}")`); }
    }
  }
  return { sticky, shifted };
}
async function w4Settle(p, maxMs = 9000) {
  const t0 = Date.now();
  let prev = null;
  while (Date.now() - t0 < maxMs) {
    await p.waitForTimeout(600);
    const cur = await p.evaluate(() => `${document.getElementsByTagName("*").length}:${document.documentElement.scrollHeight}:${(document.querySelector("main")?.textContent || "").length}`).catch(() => "?");
    if (cur === prev) return true;
    prev = cur;
  }
  return false;
}
const w4Overlaps = (items) => {
  const out = [];
  const sorted = items.map((it) => ({ it, top: Math.min(...it.boxes.map((x) => x.top)), bottom: Math.max(...it.boxes.map((x) => x.bottom)) })).sort((a, c) => a.top - c.top);
  const meet = (A, B) => A.boxes.some((a) => B.boxes.some((c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 4 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 4));
  for (let i = 0; i < sorted.length && out.length < 20; i++) for (let j = i + 1; j < sorted.length && sorted[j].top < sorted[i].bottom - 4; j++) {
    if (meet(sorted[i].it, sorted[j].it)) { out.push(`[${sorted[i].it.tid}] "${sorted[i].it.text.slice(0, 40)}" x "${sorted[j].it.text.slice(0, 40)}"`); if (out.length >= 20) break; }
  }
  return out;
};
async function w4Width([width, height, touch]) {
  const ctx = await b.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1 });
  await routeLiveTracker(ctx);
  const p = await ctx.newPage();
  const log = [];
  try {
    await p.goto(`${base}/#/`, { waitUntil: "load", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    for (const view of W4_TABS) {
      const row = { tab: view, width, touch, error: null };
      try {
        if (view === "models-week") await p.locator('[data-testid="btn-horizon-weekly"]').first().click({ timeout: 8000 });
        else { await gotoTab(p, view); await p.waitForFunction((x) => !!document.querySelector(`[role="tabpanel"][data-state="active"][id$="-content-${x}"]`), view, { timeout: 25000, polling: 100 }); }
        // The Workspace asks the server for its boards first: until they come the page is still and empty, and "settled" was
        // measured there (768 and 834 px, December 28, 2026: 0 texts, the window's own height). A board that never comes
        // still fails below, as no width used.
        // The same holds for the tabs whose cards come in a file of their own: Outlook was measured blank at 1440 px, and Models
        // with 4 texts at 1280 px (run 52349306818), because a blank page is still too. Their own first card must come.
        if (W4_FIRST[view]) {
          const what = view === "workspace" ? "panel" : "card";
          const t0 = Date.now(), came = await p.locator(W4_FIRST[view]).first().waitFor({ timeout: 25000 }).then(() => true).catch(() => false);
          log.push(`INFO wide fit ${view} at ${width}px: ${came ? `its first ${what} was drawn ${Date.now() - t0} ms after the tab opened` : `no ${what} was drawn in 25 s`}`);
          if (!came && view !== "workspace") throw new Error(`no ${what} was drawn in 25 s`);
        }
        await p.waitForTimeout(1500);
        await w4Settle(p);
        // Panels built when they come near the screen are brought into view once, then the page is measured from the top.
        await p.evaluate(async () => { const H = document.documentElement.scrollHeight; for (let y = 0; y < H; y += Math.round(innerHeight * 0.8)) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } window.scrollTo(0, 0); }).catch(() => {});
        await w4Settle(p, 6000);
        const cardsBefore = await errorCards(p);
        const m = await p.evaluate(w4Measure, { scrollOk: W4_SCROLL_OK });
        if (m.error) throw new Error(m.error);
        const strip = await p.evaluate(w4Strip);
        const starved = m.texts.filter((it) => isStarvedText(it.width, it.text) && (it.lines > 1 || it.clipped)).map((it) => `[${it.tid}] <${it.tag}> ${Math.round(it.width)}px x ${it.lines} lines "${it.text.slice(0, 60)}"`);
        const overlaps = w4Overlaps(m.texts);
        const stray = m.scrollers.filter((x) => !x.meant).map((x) => x.what);
        const lineGate = width >= W4_LINE_FROM && W4_STACKS.has(view);
        const long = m.lines.filter((x) => x.chars > W4_LINE_MAX && lineGate).map((x) => `${x.chars} characters (${x.px}px at ${x.font}px) ${x.what}`);
        const used = m.left == null ? 0 : (m.right - m.left) / m.vw;
        const need = W4_STACKS.has(view) ? (width > 1920 ? W4_USED_WIDE : W4_USED_MIN) : 0;
        Object.assign(row, { overflowX: m.overflowX, scrollers: stray, scrollersMeant: m.scrollers.length - stray.length, clipped: m.clipped, outside: m.outside, ellipsis: m.ellipsis.length, starved, overlaps,
          taps: m.taps, smallText: m.smallText, used: Math.round(used * 1000) / 10, marginLeft: m.left, marginRight: m.left == null ? null : m.vw - m.right, widest: m.widest, long, strip, main: m.main, height: m.height, texts: m.texts.length });
        const tapGate = width < 1024 ? m.taps.length : 0;
        row.chartText = width >= 1920 ? m.chartText : [];
        row.lopsided = width >= 1920 ? m.wideRows.filter((x) => x.ratio < W4_ROW_RATIO).map((x) => `${x.names.join(" beside ")}: ${x.heights.join(" and ")} px (${x.ratio})`) : [];
        row.wideRows = m.wideRows;
        // Review of #380: from 768 px the Greek grid fits its card, no sideways scroll, the OI · Vol column inside it.
        row.heatGrid = view === "heatseeker" && width >= 768 ? await p.evaluate(() => {
          const g = document.querySelector('[data-testid="heatseeker-grid-box"]');
          if (!g) return null;
          const head = g.querySelector(".sticky.top-0");
          const last = head ? head.lastElementChild : null;
          const gr = g.getBoundingClientRect(), lr = last ? last.getBoundingClientRect() : null;
          return { sideways: Math.max(0, g.scrollWidth - g.clientWidth), oiCut: lr ? Math.max(0, Math.round(lr.right - gr.right)) : null, strikePx: head ? Math.round(head.firstElementChild.getBoundingClientRect().width) : null };
        }) : null;
        const heatBad = row.heatGrid ? (row.heatGrid.sideways > 1 ? 1 : 0) + (row.heatGrid.oiCut > 1 ? 1 : 0) : 0;
        row.problems = heatBad + row.chartText.length + row.lopsided.length + (m.overflowX > 0 ? 1 : 0) + stray.length + m.clipped.length + m.outside.length + starved.length + overlaps.length + tapGate + long.length + strip.problems.length + (used < need ? 1 : 0);
        if (view === "workspace") {
          // The Workspace pauses a panel more than a screen away ("Paused off screen"): the window is grown to the
          // picture's height first, so every panel in it is drawn (review of #380), then put back.
          const shotH = Math.min(m.height, width > 1920 ? 1700 : 2400);
          await p.setViewportSize({ width, height: Math.max(height, shotH) });
          await p.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
          await p.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
          await p.waitForTimeout(4000);
          await p.screenshot({ path: `${OUT}/39-wide-${view}-${width}.png`, fullPage: true, clip: { x: 0, y: 0, width, height: shotH }, animations: "disabled" }).catch(() => {});
          await p.setViewportSize({ width, height });
          await p.waitForTimeout(500);
        } else if (W4_SHOTS.has(width)) await p.screenshot({ path: `${OUT}/39-wide-${view}-${width}.png`, fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(m.height, width > 1920 ? 1700 : 2400) }, animations: "disabled" }).catch(() => {});
        // An error card before the row was measured, or once its picture is taken (the page is given a moment to fall over).
        await p.waitForTimeout(600);
        row.errorCards = [...new Set([...cardsBefore, ...(await errorCards(p))])];
        row.problems += row.errorCards.length;
      } catch (e) { row.error = String((e && e.message) || e).split("\n")[0]; row.problems = 1; }
      w4Rows.push(row);
      const ok = !row.error && row.problems === 0;
      if (!ok) failed = true;
      log.push(`${ok ? "PASS" : "FAIL"} wide fit ${view} at ${width}px: ${row.error ? `error ${row.error}` : `error cards ${row.errorCards.length}, sideways scroll ${row.overflowX > 0 ? `${row.overflowX}px` : "none"}, stray scrollers ${row.scrollers.length} (${row.scrollersMeant} meant), clipped ${row.clipped.length}, outside its card ${row.outside.length}, starved ${row.starved.length}, overlaps ${row.overlaps.length}${width >= 1920 ? `, chart labels over ${W4_CHART_TEXT} px ${row.chartText.length}, shared rows ${row.wideRows.length} (${row.lopsided.length} with the shorter card under ${W4_ROW_RATIO * 100}% of the taller)` : ""}, taps under 44 px ${row.taps.length}${width < 1024 ? "" : " (not gated here)"}, controls with text under 13 px ${width >= 1024 ? row.smallText.length : "n/a"} (not gated), width used ${row.used}%${W4_STACKS.has(view) ? ` (at least ${Math.round((width > 1920 ? W4_USED_WIDE : W4_USED_MIN) * 100)}%)` : ""}, empty margin ${row.marginLeft} and ${row.marginRight} px, longest line ${row.widest} characters (${width >= W4_LINE_FROM && W4_STACKS.has(view) ? `${row.long.length} over ${W4_LINE_MAX}` : width >= W4_LINE_FROM ? "not gated: a reading tab, its page as wide as before" : "not gated under " + W4_LINE_FROM + " px"}), tab strip ${row.strip.kind} ${row.strip.scrolls ? "scrolls" : "fits"}${row.strip.problems.length ? `: ${row.strip.problems.join("; ")}` : ""}, ellipsis ${row.ellipsis}, ${row.texts} texts`}`);
      if (!row.error) {
        if (row.heatGrid) log.push(`  ${row.heatGrid.sideways > 1 || row.heatGrid.oiCut > 1 ? "FAIL" : "ok"} Greek grid: sideways scroll ${row.heatGrid.sideways} px, OI · Vol column past the box ${row.heatGrid.oiCut} px, Strike column ${row.heatGrid.strikePx} px`);
        for (const x of row.errorCards) log.push(`  error card ${x}`);
        for (const x of row.chartText.slice(0, 6)) log.push(`  chart label ${x}`);
        for (const x of row.lopsided) log.push(`  lopsided row ${x}`);
        if (width >= 1920) for (const x of row.wideRows) log.push(`  shared row ${x.names.join(" beside ")}: ${x.heights.join(" and ")} px (${x.ratio})`);
        for (const x of row.scrollers.slice(0, 6)) log.push(`  stray scroller ${x}`);
        for (const x of row.clipped.slice(0, 8)) log.push(`  clipped ${x}`);
        for (const x of row.outside.slice(0, 8)) log.push(`  outside ${x}`);
        for (const x of row.starved.slice(0, 8)) log.push(`  starved ${x}`);
        for (const x of row.overlaps.slice(0, 8)) log.push(`  overlap ${x}`);
        if (width < 1024 || touch) for (const x of row.taps.slice(0, 8)) log.push(`  tap ${x}`);
        for (const x of row.long.slice(0, 5)) log.push(`  long line ${x}`);
        if (width >= 1024) for (const x of row.smallText.slice(0, 4)) log.push(`  small control text ${x}`);
      }
    }
    // The wide tier again with every "More detail" section open: the cards the tab keeps one tap away are where most of
    // its shared rows are. Gated: no error card, no sideways scroll, no chart label over W4_CHART_TEXT px, no lopsided row.
    // Printed: clipped, outside its card, starved (those are gated as served, above).
    if (width >= 1920) for (const view of W4_OPEN_TABS) {
      const row = { tab: view, width, open: true, error: null };
      try {
        await gotoTab(p, view);
        await p.waitForFunction((x) => !!document.querySelector(`[role="tabpanel"][data-state="active"][id$="-content-${x}"]`), view, { timeout: 25000, polling: 100 });
        if (view === "models") await p.locator('[data-testid="btn-horizon-daily"]').first().click({ timeout: 8000 }).catch(() => {});
        await p.waitForTimeout(1000);
        let opened = 0;
        for (let pass = 0; pass < 4; pass++) {
          const n = await p.evaluate(() => { const els = Array.from(document.querySelectorAll('main [data-testid^="quick-details-toggle-"][aria-expanded="false"]')).filter((el) => el.getBoundingClientRect().height > 0); els.forEach((el) => el.click()); return els.length; });
          opened += n;
          if (!n) break;
          await p.waitForTimeout(1500);
        }
        await w4Settle(p);
        await p.evaluate(async () => { const H = document.documentElement.scrollHeight; for (let y = 0; y < H; y += Math.round(innerHeight * 0.8)) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo(0, 0); }).catch(() => {});
        await w4Settle(p, 8000);
        const cardsBefore = await errorCards(p);
        const m = await p.evaluate(w4Measure, { scrollOk: W4_SCROLL_OK });
        if (m.error) throw new Error(m.error);
        const lopsided = m.wideRows.filter((x) => x.ratio < W4_ROW_RATIO).map((x) => `${x.names.join(" beside ")}: ${x.heights.join(" and ")} px (${x.ratio})`);
        // At the window's real size (not a full-page picture): every block pinned to the page fits the screen below its
        // top, every table's rows start under its header, and no line of running text runs past W4_LINE_MAX characters.
        const oc = await p.evaluate(w4OpenChecks);
        const longOpen = m.lines.filter((x) => x.chars > W4_LINE_MAX).map((x) => `${x.what}: ${x.chars} characters (${x.px} px at ${x.font} px)`);
        // What a reader sees on the screen: one picture mid-page, and on the Chart tab the One ticker column at its
        // start and 1,600 px into it (the panels beside it pinned or not).
        const shot = async (y, tag) => { await p.evaluate((t) => window.scrollTo(0, t), y); await p.waitForTimeout(900); await p.screenshot({ path: `${OUT}/39-wide-view-${view}-${width}-${tag}.png`, animations: "disabled" }).catch(() => {}); };
        await shot(Math.round(m.height * 0.4), "mid");
        if (view === "chart") {
          const deskTop = await p.evaluate(() => { const el = document.querySelector('[data-testid="ticker-desk"]'); return el ? Math.round(el.getBoundingClientRect().top + scrollY) : null; });
          if (deskTop != null) { await shot(Math.max(0, deskTop - 140), "desk"); await shot(deskTop + 1600, "desk-deep"); }
        }
        await p.evaluate(() => window.scrollTo(0, 0));
        // The whole page. Charts that draw in with an animation (Recharts) start it when they first come near the screen,
        // which the scroll above did a moment ago: they are given 3 s to finish before the picture. (Making the window
        // as tall as the page first left the cards that draw again at a new size in their placeholders.)
        const fullH = Math.min(m.height, W4_OPEN_SHOT_MAX);
        await p.waitForTimeout(3000);
        await p.screenshot({ path: `${OUT}/39-wide-open-${view}-${width}.jpg`, type: "jpeg", quality: 72, fullPage: true, clip: { x: 0, y: 0, width, height: fullH }, animations: "disabled" }).catch(() => {});
        await p.waitForTimeout(600);
        if (view === "heatseeker" && width === 1920) await p.locator('[data-testid="quick-details-heat-profiles"]').first().screenshot({ path: `${OUT}/39-wide-heatseeker-profiles-1920.png`, animations: "disabled", timeout: 15000 }).catch(() => {});
        await p.waitForTimeout(600);
        const cards = [...new Set([...cardsBefore, ...(await errorCards(p))])];
        Object.assign(row, { opened, errorCards: cards, overflowX: m.overflowX, chartText: m.chartText, wideRows: m.wideRows, lopsided, clipped: m.clipped, outside: m.outside, height: m.height, sticky: oc.sticky, tooTall: oc.sticky.filter((x) => !x.fits).map((x) => `${x.what} ${x.height} px tall, pinned ${x.top} px from the top of a ${x.vh} px window`), shifted: oc.shifted, longOpen, widest: m.widest });
        row.problems = cards.length + (m.overflowX > 0 ? 1 : 0) + m.chartText.length + lopsided.length + row.tooTall.length + oc.shifted.length + longOpen.length;
      } catch (e) { row.error = String((e && e.message) || e).split("\n")[0]; row.problems = 1; }
      w4Open.push(row);
      const ok = !row.error && row.problems === 0;
      if (!ok) failed = true;
      log.push(`${ok ? "PASS" : "FAIL"} wide fit ${view}, every section open, at ${width}px: ${row.error ? `error ${row.error}` : `${row.opened} sections opened, page ${row.height} px tall, error cards ${row.errorCards.length}, sideways scroll ${row.overflowX > 0 ? `${row.overflowX}px` : "none"}, chart labels over ${W4_CHART_TEXT} px ${row.chartText.length}, shared rows ${row.wideRows.length} (${row.lopsided.length} with the shorter card under ${W4_ROW_RATIO * 100}% of the taller), pinned blocks ${row.sticky.length} (${row.tooTall.length} taller than the window below their top), table rows out of line with their header ${row.shifted.length}, longest line ${row.widest} characters (${row.longOpen.length} over ${W4_LINE_MAX}); printed: clipped ${row.clipped.length}, outside its card ${row.outside.length}`}`);
      if (!row.error) {
        for (const x of row.errorCards) log.push(`  error card ${x}`);
        for (const x of row.chartText.slice(0, 8)) log.push(`  chart label ${x}`);
        for (const x of row.wideRows) log.push(`  shared row ${x.names.join(" beside ")}: ${x.heights.join(" and ")} px (${x.ratio})${x.ratio < W4_ROW_RATIO ? " LOPSIDED" : ""}`);
        for (const x of row.sticky) log.push(`  pinned block ${x.what}: ${x.height} px tall, top ${x.top} px, ${x.vh} px window (${x.fits ? "fits" : "TOO TALL"})`);
        for (const x of row.shifted.slice(0, 8)) log.push(`  table row out of line ${x}`);
        for (const x of row.longOpen) log.push(`  long line ${x}`);
        for (const x of row.clipped.slice(0, 4)) log.push(`  clipped (printed) ${x}`);
        for (const x of row.outside.slice(0, 4)) log.push(`  outside (printed) ${x}`);
      }
    }
    // A card collapsed to its header gives up its share of the row (WidgetStack): on Models at 1920 px the record's
    // header takes the row, and the longer views beside it take their own.
    if (width === 1920) {
      let line = "";
      try {
        await gotoTab(p, "models");
        await p.waitForTimeout(1500);
        // The two share a row while closed; an open one takes the whole row (QuickDetails `ownRowOpen`), and the pass above
        // left every section open.
        for (const id of ["models-record", "models-longer"]) {
          const t = p.locator(`[data-testid="quick-details-toggle-${id}"]`).first();
          if ((await t.getAttribute("aria-expanded", { timeout: 8000 })) === "true") await t.click({ timeout: 8000 });
        }
        await p.waitForTimeout(500);
        const box = (sel) => p.evaluate((q) => { const el = document.querySelector(q); if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; }, sel);
        const stack = await box('[data-testid="widgets-models"]');
        const before = { record: await box('[data-testid="quick-details-models-record"]'), longer: await box('[data-testid="quick-details-models-longer"]') };
        await p.locator('[data-testid="widgets-toggle-models"]').click({ timeout: 8000 });
        await p.locator('[data-testid="widget-collapse-models-record"]').click({ timeout: 8000 });
        await p.locator('[data-testid="widgets-toggle-models"]').click({ timeout: 8000 });
        await p.waitForTimeout(1200);
        const head = await box('[data-testid="widget-collapsed-models-record"]'), longer = await box('[data-testid="quick-details-models-longer"]');
        const sideBySide = !!before.record && !!before.longer && Math.abs(before.record.top - before.longer.top) < 6 && before.longer.left > before.record.left + 100;
        const ok = !!stack && !!head && !!longer && sideBySide && head.width >= stack.width * 0.95 && longer.width >= stack.width * 0.95 && longer.top >= head.top + head.height - 1;
        if (!ok) failed = true;
        line = `${ok ? "PASS" : "FAIL"} wide fit collapsed card at 1920px: on Models the record and the longer views share a row before (${sideBySide}; ${before.record?.width} and ${before.longer?.width} px of ${stack?.width}); with the record collapsed its header is ${head?.width} px wide and the longer views ${longer?.width} px, under it (${!!head && !!longer && longer.top >= head.top + head.height - 1})`;
        await p.locator('[data-testid="widgets-toggle-models"]').click({ timeout: 8000 });
        await p.locator('[data-testid="widgets-reset-models"]').click({ timeout: 8000 });
        await p.locator('[data-testid="widgets-toggle-models"]').click({ timeout: 8000 });
      } catch (e) { failed = true; line = `FAIL wide fit collapsed card at 1920px stopped: ${String((e && e.message) || e).split("\n")[0]}`; }
      log.push(line);
    }
  } catch (e) { failed = true; log.push(`FAIL wide fit at ${width}px stopped: ` + String((e && e.message) || e).split("\n")[0]); }
  await closeCtx(ctx);
  console.log(log.join("\n"));
}
// The safe areas of the Capacitor shell: the insets an iPhone and an iPad report, set in the browser.
const W4_SAFE = [
  ["iPhone portrait", 390, 844, { top: 59, left: 0, right: 0, bottom: 34 }],
  ["iPhone landscape", 844, 390, { top: 0, left: 59, right: 59, bottom: 21 }],
  ["iPad portrait", 834, 1194, { top: 24, left: 0, right: 0, bottom: 20 }],
  ["iPad landscape", 1194, 834, { top: 24, left: 0, right: 0, bottom: 20 }],
];
// Runs in the page: everything drawn sits inside the insets. Sideways for all of it; top and bottom for what is pinned.
function w4Safe(inset) {
  const vw = innerWidth, vh = innerHeight;
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
  const name = (el) => { const near = el.closest("[data-testid]"); return `${near ? near.getAttribute("data-testid") : "?"} <${el.tagName.toLowerCase()}> "${String(el.innerText || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 30)}"`; };
  const pinned = (el) => { for (let q = el; q && q !== document.body; q = q.parentElement) { const pos = getComputedStyle(q).position; if (pos === "fixed") return true; } return false; };
  const cutX = (el, r) => { let l = r.left, rt = r.right; for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) { if (getComputedStyle(q).overflowX !== "visible") { const c = q.getBoundingClientRect(); l = Math.max(l, c.left); rt = Math.min(rt, c.right); } } return [l, rt]; };
  const side = [], pin = [];
  const env = document.createElement("div");
  env.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
  document.body.appendChild(env);
  const es = getComputedStyle(env), read = { top: parseFloat(es.paddingTop), right: parseFloat(es.paddingRight), bottom: parseFloat(es.paddingBottom), left: parseFloat(es.paddingLeft) };
  env.remove();
  let n = 0;
  for (const el of Array.from(document.querySelectorAll("body *"))) {
    if (el.ownerSVGElement || el.closest('[aria-hidden="true"]')) continue;
    const own = Array.from(el.childNodes).some((x) => x.nodeType === 3 && x.textContent.trim());
    if (!own && !el.matches("button, a[href], input, select, canvas, img")) continue;
    if (!vis(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) continue;
    const [l, rt] = cutX(el, r);
    if (rt - l <= 2) continue;
    n++;
    if (l < inset.left - 0.5 || rt > vw - inset.right + 0.5) side.push(`${name(el)} ${Math.round(l)} to ${Math.round(rt)}`);
    if (pinned(el) && (r.top < inset.top - 0.5 || r.bottom > vh - inset.bottom + 0.5)) pin.push(`${name(el)} ${Math.round(r.top)} to ${Math.round(r.bottom)}`);
  }
  return { read, n, side, pin, overflowX: document.documentElement.scrollWidth - vw };
}
// Runs in the page, scrolled to the end: the last thing drawn in <main> (pinned things apart) rests above the bar at the bottom.
function w4SafeEnd(inset) {
  const nav = document.querySelector('[data-testid="mobile-bottom-nav"]');
  const navTop = nav && nav.getBoundingClientRect().height > 0 && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect().top : innerHeight - inset.bottom;
  const pinned = (el) => { for (let q = el; q && q !== document.body; q = q.parentElement) { const pos = getComputedStyle(q).position; if (pos === "fixed" || pos === "sticky") return true; } return false; };
  let last = 0, what = "";
  for (const el of Array.from(document.querySelectorAll("main *"))) {
    if (el.ownerSVGElement || !Array.from(el.childNodes).some((x) => x.nodeType === 3 && x.textContent.trim())) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 2 && r.height > 2 && r.bottom > last && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })) && !pinned(el)) {
      // Cut by a box that scrolls or hides its overflow: what shows ends at that box.
      let bottom = r.bottom;
      for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) if (getComputedStyle(q).overflowY !== "visible") bottom = Math.min(bottom, q.getBoundingClientRect().bottom);
      if (bottom > last) { last = bottom; const near = el.closest("[data-testid]"); what = `${near ? near.getAttribute("data-testid") : "?"} "${(el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 30)}"`; }
    }
  }
  return { navTop: Math.round(navTop), last: Math.round(last), what, atEnd: Math.abs(document.documentElement.scrollHeight - innerHeight - scrollY) < 2 };
}
async function w4SafeArea([device, width, height, inset]) {
  const ctx = await b.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const out = { device, width, height, inset, tabs: [], error: null };
  try {
    // The browser's own override where it has one; otherwise each env(safe-area-inset-*) the app is served becomes its px.
    const cdp = await ctx.newCDPSession(p);
    out.how = await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: inset }).then(() => "browser override", () => "rewritten");
    if (out.how === "rewritten") {
      out.rewritten = 0;
      await guardRoute(ctx, (u) => { try { const x = new URL(u); return x.origin === new URL(base).origin && !x.pathname.startsWith("/api/"); } catch { return false; } }, async (route, request) => {
        if (request.method() !== "GET") return route.continue();
        const res = await route.fetch();
        const type = res.headers()["content-type"] || "";
        if (!/html|css|javascript/.test(type)) return route.fulfill({ response: res });
        // Values only. In the style sheet a class's own name is written with its brackets escaped ("env\\(": not matched),
        // so only declarations are rewritten. In a script, an env() inside a Tailwind class name (after a "[" in the same
        // string, as in pb-[calc(6rem+env(safe-area-inset-bottom))]) is left as it is: rewriting it made the element's
        // class a different one from the sheet's, and five such classes stopped applying while the test ran (review of
        // #380: that, not the page, was why the first runs saw the page's foot under the tab bar at 390 px).
        const isScript = /javascript/.test(type);
        const text = await res.text();
        const body = text.replace(/env\(\s*safe-area-inset-(top|right|bottom|left)\s*(?:,[^()]*)?\)/g, (m0, side, at) => {
          if (isScript) { const lead = text.slice(Math.max(0, at - 120), at); const q = Math.max(lead.lastIndexOf('"'), lead.lastIndexOf("'"), lead.lastIndexOf("`"), lead.lastIndexOf(" ")); if (lead.slice(q + 1).includes("[")) { out.kept = (out.kept || 0) + 1; return m0; } }
          out.rewritten++;
          return `${inset[side]}px`;
        });
        const headers = Object.fromEntries(Object.entries(res.headers()).filter(([k]) => !/^(content-length|content-encoding|transfer-encoding)$/i.test(k)));
        await route.fulfill({ status: res.status(), headers, body });
      });
    }
    await p.goto(`${base}/#/`, { waitUntil: "load", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    for (const t of ["signals", "chart", "heatseeker", "takefive"]) {
      await gotoTab(p, t);
      await p.waitForTimeout(1500);
      await w4Settle(p, 6000);
      const top = await p.evaluate(w4Safe, inset);
      // To the end of the page: panels built as they come near the screen make it longer, so until it holds still.
      for (let k = 0, h = -1; k < 8; k++) {
        const cur = await p.evaluate(() => { window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }); return document.documentElement.scrollHeight; });
        await p.waitForTimeout(700);
        if (cur === h) break;
        h = cur;
      }
      const end = await p.evaluate(w4Safe, inset);
      const rest = await p.evaluate(w4SafeEnd, inset);
      await p.evaluate(() => window.scrollTo(0, 0));
      out.tabs.push({ tab: t, read: top.read, measured: top.n + end.n, side: [...new Set([...top.side, ...end.side])], pinned: [...new Set([...top.pin, ...end.pin])], overflowX: Math.max(top.overflowX, end.overflowX), rest });
    }
  } catch (e) { out.error = String((e && e.message) || e).split("\n")[0]; }
  await closeCtx(ctx);
  return out;
}
if (PARTS.has("W4")) {
  const queue = [...W4_WIDTHS];
  await Promise.all(Array.from({ length: W4_POOL }, async () => { while (queue.length) await w4Width(queue.shift()); }));
  const safe = [];
  for (const d of W4_SAFE) {
    const s = await w4SafeArea(d);
    safe.push(s);
    const [device, width, height, inset] = d;
    const readOk = !s.error && s.tabs.length > 0 && (s.how === "rewritten" ? s.rewritten >= 8 : s.tabs.every((t) => t.read.top === inset.top && t.read.left === inset.left && t.read.right === inset.right && t.read.bottom === inset.bottom));
    const ok = readOk && s.tabs.every((t) => t.side.length === 0 && t.pinned.length === 0 && t.overflowX <= 0 && t.rest.last <= t.rest.navTop + 1);
    if (!ok) failed = true;
    console.log(`${ok ? "PASS" : "FAIL"} wide fit safe area ${device} (${width} x ${height}, insets top ${inset.top} left ${inset.left} right ${inset.right} bottom ${inset.bottom}): ${s.error ? `error ${s.error}` : `${s.how === "rewritten" ? `${s.rewritten} env(safe-area-inset-*) values in the served styles and scripts given their px, ${s.kept || 0} inside class names left alone (this browser has no override)` : readOk ? "the page reads the insets (browser override)" : `the page reads ${JSON.stringify(s.tabs[0]?.read)}`}; ${s.tabs.map((t) => `${t.tab}: ${t.measured} drawn, ${t.side.length} outside the side insets, ${t.pinned.length} pinned outside the top or bottom inset, last line ends at ${t.rest.last} px with the bar's top at ${t.rest.navTop} px${t.rest.last > t.rest.navTop + 1 ? ` (${t.rest.what}${t.rest.atEnd ? "" : ", page not at its end"})` : ""}, sideways scroll ${t.overflowX > 0 ? t.overflowX + "px" : "none"}`).join("; ")}`}`);
    for (const t of s.tabs) { for (const x of t.side.slice(0, 5)) console.log(`  ${t.tab} side ${x}`); for (const x of t.pinned.slice(0, 5)) console.log(`  ${t.tab} pinned ${x}`); }
  }
  // The table: one row per tab, one cell per width: findings, the share of the width used, the smaller empty margin.
  const cell = (r) => {
    if (!r) return "not run";
    if (r.error) return "error";
    const f = [r.errorCards.length ? `error card ${r.errorCards.length}` : "", r.overflowX > 0 ? `scroll ${r.overflowX}` : "", r.scrollers.length ? `scroller ${r.scrollers.length}` : "", r.clipped.length ? `clip ${r.clipped.length}` : "", r.outside.length ? `out ${r.outside.length}` : "", r.starved.length ? `starved ${r.starved.length}` : "",
      r.overlaps.length ? `overlap ${r.overlaps.length}` : "", r.width < 1024 && r.taps.length ? `tap ${r.taps.length}` : "", r.long.length ? `line ${r.widest}ch` : "", r.chartText.length ? `chart text ${r.chartText.length}` : "", r.lopsided.length ? `lopsided ${r.lopsided.length}` : "", r.strip.problems.length ? "strip" : ""].filter(Boolean).join(" ");
    return `${f || "ok"} / ${Math.round(r.used)}% / ${Math.min(r.marginLeft ?? 0, r.marginRight ?? 0)}`;
  };
  console.log(`wide fit table (findings / width used / smaller empty margin in px):`);
  console.log(`| tab | ${W4_WIDTHS.map(([w]) => w).join(" | ")} |`);
  console.log(`|---|${W4_WIDTHS.map(() => "---").join("|")}|`);
  for (const t of W4_TABS) console.log(`| ${t} | ${W4_WIDTHS.map(([w]) => cell(w4Rows.find((r) => r.tab === t && r.width === w))).join(" | ")} |`);
  const bad = w4Rows.filter((r) => r.problems > 0).length;
  console.log(`wide fit, all tabs and widths: ${w4Rows.length} of ${W4_TABS.length * W4_WIDTHS.length} tab-and-width rows measured, ${bad} with findings, ${safe.filter((s) => s.error).length} safe-area runs in error`);
  if (w4Rows.length !== W4_TABS.length * W4_WIDTHS.length) { failed = true; console.log("FAIL wide fit: not every tab and width was measured"); }
  writeFileSync(`${OUT}/39-wide.json`, JSON.stringify({ rows: w4Rows, open: w4Open, safe }, null, 1));
}

// ── Part B: every tab, everything opened, at 390 px ───────────────────────
// Then the tabs with a card's Details (Heatseeker) and the widest-packed one (Trade Desk) again at 320 px, the smallest
// phone, with everything opened: reported, not gated (a smaller screen than the gate's, so a finding there is a lead to
// look at, not a regression).
const sweep = [];
// Part B runs the tabs in SCAN_TABS: the 390 px pass gates; the 320 px pass (#350) is a report on those of its two tabs.
if (PARTS.has("B")) for (const [W, TABS, GATE] of [[390, sweepTabs, true], [320, sweepTabs.filter((x) => x === "heatseeker" || x === "tradedesk"), false]]) try {
  const { ctx, p } = await open({ width: W, height: 844 }, true);
  for (const t of TABS) {
    const entry = { tab: t, width: W, opened: 0, details: 0, starved: [], overlaps: [], error: null };
    try {
      await gotoTab(p, t);
      await p.waitForTimeout(5000);
      // "More detail" sections can hold more of them: open until none is left closed (bounded).
      for (let pass = 0; pass < 3; pass++) {
        const closed = p.locator('[data-testid^="quick-details-toggle-"][aria-expanded="false"]:visible:not([data-scan-opened]), [data-testid^="toggle-leaders-laggards-"]:visible:not([data-scan-opened])');
        const n = await closed.count().catch(() => 0);
        if (!n) break;
        // Each toggle is taken as a handle before it is marked: a locator is resolved again at every call, and the
        // mark takes the toggle out of the locator's set, so marking then clicking `closed.first()` had clicked the
        // next toggle and left this one shut (every other toggle stayed closed: 2 of 5 on Outlook).
        for (let k = 0; k < n; k++) {
          const h = await closed.first().elementHandle({ timeout: 2000 }).catch(() => null);
          if (!h) break;
          await h.evaluate((x) => x.setAttribute("data-scan-opened", "1")).catch(() => {});
          await h.click({ timeout: 5000 }).catch(() => h.evaluate((x) => x.click()).catch(() => {}));
          await h.dispose().catch(() => {});
          entry.opened++;
        }
        await p.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
        await p.waitForTimeout(2000);
      }
      // Other collapsibles in the page body (row expanders, "more" lines, the regime headline): one pass, bounded.
      const others = p.locator('main button[aria-expanded="false"]:not([aria-haspopup]):not([data-testid^="quick-details-toggle-"]):visible');
      const nOthers = Math.min(40, await others.count().catch(() => 0));
      // The same here: the mark takes the button out of `others`, so the button is held as a handle while it is clicked.
      for (let k = 0; k < nOthers; k++) {
        const h = await others.first().elementHandle({ timeout: 2000 }).catch(() => null);
        if (!h) break;
        await h.evaluate((x) => x.setAttribute("aria-haspopup", "scan-tried")).catch(() => {});
        await h.click({ timeout: 3000 }).catch(() => h.evaluate((x) => x.click()).catch(() => {}));
        await h.dispose().catch(() => {});
        entry.expanders = (entry.expanders ?? 0) + 1;
      }
      if (nOthers) await p.waitForTimeout(1500);
      // Panels that are built the first time they come near the screen (Heatseeker's charts and tracker table,
      // client/src/hooks/useOnScreen.ts) are brought into view once, so the sweep measures them as a reader sees them.
      await p.evaluate(async () => { const H = document.documentElement.scrollHeight; for (let y = 0; y < H; y += Math.round(innerHeight * 0.8)) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo(0, 0); }).catch(() => {});
      await p.waitForTimeout(1500);
      entry.details = await p.evaluate(() => { const d = Array.from(document.querySelectorAll("main details:not([open]), details:not([open])")); d.forEach((x) => { x.open = true; }); return d.length; });
      await p.waitForTimeout(1500);
      const found = await p.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
        const fixedOrAbs = (el) => { for (let q = el; q && q !== document.body; q = q.parentElement) { const pos = getComputedStyle(q).position; if (pos === "fixed" || pos === "sticky") return true; /* page chrome and pinned headers; a badge positioned over text is kept */ } return false; };
        // Every box that cuts this element's drawing: its own (line clamp, truncate) and each ancestor's (scrollers, clipped cards).
        const clips = (el) => { const out = []; for (let q = el; q && q !== document.body; q = q.parentElement) { const cs = getComputedStyle(q); if (cs.overflowX !== "visible" || cs.overflowY !== "visible") out.push(q.getBoundingClientRect()); } return out; };
        const items = [];
        let n = 0;
        for (const el of Array.from(document.querySelectorAll("body *"))) {
          if (el.ownerSVGElement || el.tagName === "svg" || el.tagName === "SCRIPT" || el.tagName === "STYLE" || el.tagName === "OPTION") continue;
          const nodes = Array.from(el.childNodes).filter((x) => x.nodeType === 3 && x.textContent.trim());
          if (!nodes.length || !vis(el) || fixedOrAbs(el)) continue;
          // The macro tape is a marquee that runs under its own pinned "Sample" and "Details" chips by design
          // (it has its own check in the demo step): not a row to judge.
          if (el.closest('[data-testid="macro-ticker-tape"]')) continue;
          const cl = clips(el);
          const boxes = [];
          for (const x of nodes) {
            const range = document.createRange();
            range.selectNodeContents(x);
            for (const r of Array.from(range.getClientRects())) {
              let b = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
              for (const c of cl) b = { left: Math.max(b.left, c.left), top: Math.max(b.top, c.top), right: Math.min(b.right, c.right), bottom: Math.min(b.bottom, c.bottom) };
              if (b.right - b.left <= 2 || b.bottom - b.top <= 2) continue; // not drawn: scrolled or clamped out of its box
              // A line of text is drawn inside its font's box; tight leading lets two such boxes share a few px with no ink touching.
              const trim = (b.bottom - b.top) * 0.18;
              boxes.push({ left: b.left, top: b.top + trim + scrollY, right: b.right, bottom: b.bottom - trim + scrollY });
            }
          }
          if (!boxes.length) continue;
          const id = `scan-${n++}`;
          el.setAttribute("data-scan-id", id);
          const near = el.closest("[data-testid]");
          items.push({ id, text: nodes.map((x) => x.textContent).join(" ").replace(/\s+/g, " ").trim().slice(0, 140), width: el.getBoundingClientRect().width, boxes, lines: new Set(boxes.map((x) => Math.round(x.top))).size, clipped: el.scrollWidth > el.clientWidth + 1, tid: near ? near.getAttribute("data-testid") : null, tag: el.tagName.toLowerCase() });
        }
        return { items, overflowX: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight };
      });
      entry.textElements = found.items.length;
      entry.docOverflowX = found.overflowX;
      entry.pageHeight = found.height;
      // The same rule as Part A and shared/phoneLayout.ts: under 80 px wide with more than 3 words (review,
      // 2026-12-07: it was "on 3 or more lines" and report-only).
      // On one line a short chip is at its own width, not squeezed ("read 6:10 PM ET" is 79 px): starved means wrapped,
      // or cut short on one line (truncate / nowrap: its text is wider than its box).
      entry.starved = found.items.filter((it) => isStarvedText(it.width, it.text) && (it.lines > 1 || it.clipped)).map((it) => ({ id: it.id, in: it.tid, tag: it.tag, width: Math.round(it.width), lines: it.lines, text: it.text }));
      // Overlaps: sort by top, compare neighbours only (as tests/ux/ux-audit.mjs does).
      const sorted = found.items.map((it) => ({ it, top: Math.min(...it.boxes.map((x) => x.top)), bottom: Math.max(...it.boxes.map((x) => x.bottom)) })).sort((a, c) => a.top - c.top);
      const meet = (A, B) => A.boxes.some((a) => B.boxes.some((c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 4 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 4));
      for (let i = 0; i < sorted.length && entry.overlaps.length < 30; i++) {
        for (let j = i + 1; j < sorted.length && sorted[j].top < sorted[i].bottom - 4; j++) {
          if (meet(sorted[i].it, sorted[j].it)) { entry.overlaps.push({ a: sorted[i].it.text.slice(0, 50), b: sorted[j].it.text.slice(0, 50), in: sorted[i].it.tid, ids: [sorted[i].it.id, sorted[j].it.id] }); if (entry.overlaps.length >= 30) break; }
        }
      }
      // The leaders and laggards are in each axis card's Details (straight alpha): the first axis card, opened above.
      if (t === "regime") await p.locator('[data-testid^="axis-card-"]').first().screenshot({ path: `${OUT}/22-regime-leaders-phone.png`, timeout: 8000 }).catch(() => {});
      if (t === "signals") await p.locator('[data-testid="stat-net-gex"]').first().locator("xpath=..").screenshot({ path: `${OUT}/23-signals-gamma-tiles-phone.png`, timeout: 8000 }).catch(() => {});
      // A picture of each finding with the screen around it (full width, 60 px above and below), at most ten a tab.
      const byId = new Map(found.items.map((it) => [it.id, it]));
      const shots = [...entry.starved.map((s) => [s.id]), ...entry.overlaps.map((o) => o.ids)].slice(0, 10);
      await p.evaluate(() => window.scrollTo(0, 0));
      for (const [k, ids] of shots.entries()) {
        const bx = ids.flatMap((id) => byId.get(id)?.boxes ?? []);
        if (!bx.length) continue;
        const y0 = Math.max(0, Math.min(...bx.map((x) => x.top)) - 60), y1 = Math.min(found.height, Math.max(...bx.map((x) => x.bottom)) + 60);
        await p.screenshot({ path: `${SWEEP}/${t}${W === 390 ? "" : `-${W}`}-${k + 1}.png`, fullPage: true, clip: { x: 0, y: y0, width: W, height: Math.max(40, y1 - y0) } }).catch(() => {});
      }
      await p.screenshot({ path: `${SWEEP}/${t}-open-${W}.png`, fullPage: true }).catch(() => {});
    } catch (e) { entry.error = String((e && e.message) || e).split("\n")[0]; }
    sweep.push(entry);
    const tabOk = !entry.error && entry.starved.length === 0 && entry.overlaps.length === 0;
    if (!tabOk && GATE) failed = true;
    console.log(`${tabOk ? "PASS" : GATE ? "FAIL" : "NOTE"} phone sweep ${t}${W === 390 ? "" : ` at ${W}px`}: opened ${entry.opened} sections, ${entry.expanders ?? 0} expanders and ${entry.details} details, ${entry.textElements ?? 0} texts, starved ${entry.starved.length}, overlaps ${entry.overlaps.length}, overflowX ${entry.docOverflowX ?? "?"}${entry.error ? ", error " + entry.error : ""}`);
    for (const s of entry.starved.slice(0, 12)) console.log(`  starved ${s.width}px x ${s.lines} lines in [${s.in}] <${s.tag}> "${s.text.slice(0, 70)}"`);
    for (const o of entry.overlaps.slice(0, 12)) console.log(`  overlap in [${o.in}] "${o.a}" x "${o.b}"`);
  }
  await closeCtx(ctx);
} catch (e) { if (GATE) failed = true; console.log(`${GATE ? "FAIL" : "NOTE"} phone sweep at ${W}px stopped: ` + String((e && e.message) || e).split("\n")[0]); }
if (PARTS.has("B")) writeFileSync(`${OUT}/phone-sweep.json`, JSON.stringify(sweep, null, 1));
// ── Part R1: the owner's review of December 20, 2026, the Signals items ─────────────────────────────────────────
// At 390, 768, 1024, 1440 and 1920 px on the sample edition:
//   1. the ticker box (R-S4: "Look up a ticker" jumps straight to Chart, so it need not live on Signals): not drawn on
//      Signals; drawn at the top of the Chart tab above the chart, inside the screen with no sideways scroll, its input
//      and both buttons at least 44 px tall at every width (tablets and touch laptops are wider than a phone), its face (nothing scanned) within CARD_WORD_BUDGET with no
//      house-banned word; a typed ticker and Enter shows that ticker on the chart with the chart's header in view; a scan draws
//      its reads, the level tiles named with the plain name and the trade's term from the one table
//      (shared/levelPlainName.ts), no label over two lines; on a later visit the scan is one folded line (the card at
//      most 300 px tall at 390 px and 240 px at 768 px) and Clear removes it;
//   2. the level terms on tap (R-S3, owner decision R-D1 still open): at 390 and 1440 px a level name on Signals opens
//      the definition sheet, which shows the trade's term. A sample state that draws no turning point
//      is said as a NOTE (nothing to tap), never passed silently.
// SCAN_OUT/41-review-*.
const R1_BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|sold|take|takes|taking|took|will|target|targets|bias)\b/i;
const r1Rows = {};
if (PARTS.has("R1")) for (const width of [390, 768, 1024, 1440, 1920]) {
  const label = `review lookup at ${width}px:`;
  let ctx = null;
  try {
    const vp = { width, height: width < 768 ? 844 : width < 1024 ? 1024 : 900 };
    ctx = await b.newContext({ viewport: vp, isMobile: width < 1024, hasTouch: width < 1024, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    p.setDefaultTimeout(45000);
    await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await gotoTab(p, "signals").catch(() => {});
    await p.locator('[data-testid="today-block"]').first().waitFor({ state: "attached", timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(1500);
    const onSignals = await p.locator('[data-testid="ticker-scan-card"]').count();
    // The level terms on tap, from a level name on the Signals tab.
    if (width === 390 || width === 1440) {
      const l2 = `review level terms at ${width}px:`;
      const name = p.locator('[data-testid="define-level-turning-point"]:visible').first();
      if (await name.count()) {
        await name.scrollIntoViewIfNeeded().catch(() => {});
        await name.click({ timeout: 8000 });
        const sheet = p.locator('[data-testid="define-level-sheet"]');
        await sheet.waitFor({ timeout: 8000 });
        const term = (await sheet.locator('[data-testid="define-level-term"]').textContent().catch(() => "")) || "";
        const box = await sheet.boundingBox();
        const inScreen = !!box && box.x >= -1 && box.x + box.width <= width + 1;
        await p.waitForTimeout(400);
        await p.screenshot({ path: `${OUT}/41-review-level-term-${width}.png` }).catch(() => {});
        const okT = /^The trade's term\s*gamma flip \(zero gamma\)$/i.test(term.trim()) && inScreen && !R1_BANNED.test(term);
        r1Rows[`terms-${width}`] = { term, inScreen, ok: okT };
        console.log(`${okT ? "PASS" : "FAIL"} ${l2} the sheet shows "${term.replace(/\s+/g, " ").trim()}", inside the screen ${inScreen}`);
        if (!okT) failed = true;
        await p.locator('[data-testid="define-level-got-it"]').click({ timeout: 5000 }).catch(() => {});
        await sheet.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
      } else {
        r1Rows[`terms-${width}`] = { term: null, ok: null };
        console.log(`NOTE ${l2} no turning point is drawn on Signals in this sample state, so there was no name to tap; the sheet was not checked at this width`);
      }
    }
    await gotoTab(p, "chart");
    const card = p.locator('[data-testid="ticker-scan-card"]');
    await card.waitFor({ timeout: 45000 });
    await p.locator('[data-testid="text-chart-symbol"]').first().waitFor({ timeout: 45000 });
    await p.waitForTimeout(1500);
    const m = await p.evaluate(() => {
      const card = document.querySelector('[data-testid="ticker-scan-card"]');
      const r = card.getBoundingClientRect();
      const sym = document.querySelector('[data-testid="text-chart-symbol"]');
      const h = (sel) => { const e = card.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().height * 10) / 10 : null; };
      let text = "";
      const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const e = n.parentElement; if (!e || e.closest('[data-word-budget="data"], svg, script, style, [aria-hidden="true"]')) continue; text += " " + n.textContent; }
      return {
        left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), height: Math.round(r.height),
        symTop: sym ? Math.round(sym.getBoundingClientRect().top + scrollY) : null,
        input: h('[data-testid="ticker-scan-input"]'), chart: h('[data-testid="ticker-lookup-go"]'), scan: h('[data-testid="ticker-scan-go"]'),
        text: text.replace(/\s+/g, " ").trim(), overflowX: document.documentElement.scrollWidth - innerWidth,
      };
    });
    const words = wordCount(m.text);
    const small = [["input", m.input], ["Chart", m.chart], ["Scan", m.scan]].filter(([, v]) => v == null || v < 44).map(([k, v]) => `${k} ${v}`);
    await shoot(p, card, `${OUT}/41-review-lookup-${width}.png`).catch(() => {});
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: `${OUT}/41-review-chart-top-${width}.png` }).catch(() => {});
    // A typed ticker and Enter: the chart under the box shows it.
    await p.locator('[data-testid="ticker-scan-input"]').fill("nvda");
    await p.locator('[data-testid="ticker-scan-input"]').press("Enter");
    const opened = await p.waitForFunction(() => (document.querySelector('[data-testid="text-chart-symbol"]')?.textContent || "").trim() === "NVDA", null, { timeout: 20000 }).then(() => true).catch(() => false);
    // Pressing Enter shows what it did: the chart's own header is on the screen, under the pinned bar.
    await p.waitForTimeout(600);
    const view = await p.evaluate(() => { const e = document.querySelector('[data-testid="text-chart-symbol"]'); const r = e ? e.getBoundingClientRect() : null; const hd = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0; return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), head: Math.round(hd), screen: innerHeight } : null; });
    const chartInView = !!view && view.top >= view.head - 1 && view.bottom <= view.screen;
    await p.screenshot({ path: `${OUT}/41-review-chart-after-enter-${width}.png` }).catch(() => {});
    // A scan: its reads in the card, the level tiles named from the one table.
    await p.locator('[data-testid="ticker-scan-input"]').fill("QQQ");
    await p.locator('[data-testid="ticker-scan-go"]').click();
    const scanned = await p.locator('[data-testid="ticker-scan-structure"]').waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
    const tiles = scanned ? ((await p.locator('[data-testid="ticker-scan-structure"]').textContent()) || "").toLowerCase() : "";
    const pairs = ["call wall", "turning point", "gamma flip (zero gamma)", "put wall"].filter((x) => !tiles.includes(x));
    // The scan's walls are side counts: a "ceiling" or a "floor" among its tiles is a wrong name (shared/levelPlainName.ts).
    for (const x of ["ceiling", "floor"]) if (tiles.includes(x)) pairs.push(`${x} (a side count is not one)`);
    // No level label over two lines (it wrapped to three at 390 px): the label and the trade's term are a line each.
    const tall = scanned ? await p.evaluate(() => Array.from(document.querySelectorAll('[data-testid="ticker-scan-reads"] [data-word-budget="data"] > div > div:first-child')).filter((e) => e.getBoundingClientRect().height > 2 * parseFloat(getComputedStyle(e).lineHeight || "15") + 2).map((e) => e.textContent.trim().slice(0, 40))) : [];
    const after = scanned ? await p.evaluate(() => { const c = document.querySelector('[data-testid="ticker-scan-card"]'); const r = c.getBoundingClientRect(); return { right: Math.round(r.right), overflowX: document.documentElement.scrollWidth - innerWidth }; }) : null;
    if (scanned) await shoot(p, card, `${OUT}/41-review-lookup-${width}-scanned.png`).catch(() => {});
    // A later visit: the scanned ticker comes back as one line, its reads folded, so the chart is not pushed down; its
    // height is capped at 390 and 768 px (it was 982 px at 390). Clear takes the scan away, for the next visit too.
    await p.reload({ waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 3000 }).catch(() => {});
    await gotoTab(p, "chart");
    const lineBack = await p.locator('[data-testid="ticker-scan-line"]').waitFor({ timeout: 45000 }).then(() => true).catch(() => false);
    await p.waitForTimeout(800);
    const folded = await p.evaluate(() => { const c = document.querySelector('[data-testid="ticker-scan-card"]'); const small = Array.from(c ? c.querySelectorAll('[data-testid="ticker-scan-toggle"], [data-testid="ticker-scan-clear"]') : []).filter((e) => e.getBoundingClientRect().height < 44).length; return c ? { height: Math.round(c.getBoundingClientRect().height), reads: document.querySelectorAll('[data-testid="ticker-scan-reads"]').length, small } : null; });
    const foldCap = width === 390 ? 300 : width === 768 ? 240 : null;
    await shoot(p, card, `${OUT}/41-review-lookup-${width}-folded.png`).catch(() => {});
    await p.locator('[data-testid="ticker-scan-clear"]').first().click({ timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(300);
    const cleared = (await p.locator('[data-testid="ticker-scan-line"]').count()) === 0 && (await p.evaluate(() => localStorage.getItem("batcave.scan.symbol"))) == null;
    const foldOk = lineBack && !!folded && folded.reads === 0 && folded.small === 0 && (foldCap == null || folded.height <= foldCap) && cleared;
    const inScreen = m.left >= 0 && m.right <= width && (!after || after.right <= width);
    const above = m.symTop != null && m.bottom <= m.symTop;
    const banned = R1_BANNED.test(m.text);
    const ok = onSignals === 0 && inScreen && above && m.overflowX <= 0 && (!after || after.overflowX <= 0) && small.length === 0 && words <= CARD_WORD_BUDGET && !banned && opened && chartInView && scanned && pairs.length === 0 && tall.length === 0 && foldOk;
    r1Rows[`lookup-${width}`] = { ...m, words, small, onSignals, opened, view, chartInView, scanned, missingPairs: pairs, tall, after, folded, foldCap, cleared, ok };
    console.log(`${ok ? "PASS" : "FAIL"} ${label} on Signals ${onSignals} (0 wanted), on Chart above the chart ${above} (card ${m.top} to ${m.bottom}, symbol at ${m.symTop}), inside the screen ${inScreen} (left ${m.left}, right ${m.right}), overflowX ${m.overflowX}${after ? `/${after.overflowX} scanned` : ""}, face ${words} words of ${CARD_WORD_BUDGET} ("${m.text.slice(0, 120)}"), banned word ${banned}, controls under 44 px ${small.length ? small.join(", ") : "none"} (input ${m.input}, Chart ${m.chart}, Scan ${m.scan}), NVDA and Enter shown on the chart ${opened} and the chart in view ${chartInView} (its header ${view ? `${view.top}-${view.bottom} px under the bar at ${view.head}, screen ${view.screen}` : "not drawn"}), QQQ scan drawn ${scanned}, level names missing ${pairs.length ? pairs.join("; ") : "none"}, labels over two lines ${tall.length ? tall.join("; ") : "none"}, on a later visit folded to one line ${lineBack && !!folded && folded.reads === 0} at ${folded ? folded.height : "?"} px${foldCap ? ` (cap ${foldCap})` : ""} with its two controls 44 px ${!!folded && folded.small === 0}, Clear removes it ${cleared}`);
    if (!ok) failed = true;
    await closeCtx(ctx);
  } catch (e) { failed = true; console.log(`FAIL ${label} ` + String((e && e.message) || e).split("\n")[0]); if (ctx) await closeCtx(ctx); }
}
if (PARTS.has("R1")) writeFileSync(`${OUT}/41-review.json`, JSON.stringify(r1Rows, null, 1));

// ── Part R: the range picture (owner's review of 2026-12-20, R-O2 and R-C5) ─────────────────────────────────────────
// client/src/components/RangeChart.tsx on the sample edition: the Outlook tab's picture at five widths and the Chart
// tab's range by date (behind "More detail") at two. Measured on the page as drawn; a picture of each card is saved.
const R_BANNED = /\b(buy\w*|bought|sell\w*|sold|take|takes|taken|taking|took|will|target\w*|bias\w*)\b/i;
function rangeMeasure([tid, cardSel]) {
  const host = document.querySelector(`[data-testid="${tid}"]`);
  if (!host) return { found: false };
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const pics = Array.from(host.querySelectorAll("[data-range-picture]")).filter(shown);
  const pic = pics[0];
  if (!pic) return { found: true, pictures: 0 };
  const box = pic.getBoundingClientRect();
  const inside = (el, pad = 1) => { const r = el.getBoundingClientRect(); return r.left >= box.left - pad && r.right <= box.right + pad && r.top >= box.top - pad && r.bottom <= box.bottom + pad; };
  const pills = Array.from(pic.querySelectorAll("[data-range-pill]")).map((el) => ({ el, r: el.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top);
  let pillOverlaps = 0, pillCut = 0, pillOutside = 0;
  const namesCut = [];
  for (let k = 0; k < pills.length; k++) {
    if (k > 0 && pills[k].r.top < pills[k - 1].r.bottom - 0.5) pillOverlaps++;
    if (pills[k].el.scrollHeight > pills[k].el.clientHeight + 1) pillCut++;
    // A tag's name cut short: past its two lines on the narrow picture, behind an ellipsis on the wide one.
    const nm = pills[k].el.querySelector("[data-range-pill-name]");
    if (nm && (nm.scrollHeight > nm.clientHeight + 1 || nm.scrollWidth > nm.clientWidth + 1)) namesCut.push(nm.textContent.trim());
    if (!inside(pills[k].el)) pillOutside++;
  }
  const now = pic.querySelector("[data-range-now]");
  const marks = Array.from(pic.querySelectorAll("[data-range-mark] > span"));
  const texts = Array.from(pic.querySelectorAll("span")).filter((el) => shown(el) && Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim()));
  const card = cardSel ? document.querySelector(cardSel) : null;
  const cr = card ? card.getBoundingClientRect() : null;
  return {
    found: true, pictures: pics.length, kind: pic.getAttribute("data-range-picture"), vw: innerWidth,
    candles: +pic.getAttribute("data-candles"), bands: +pic.getAttribute("data-bands"), levels: +pic.getAttribute("data-levels"), marks: +pic.getAttribute("data-marks"), edge: +pic.getAttribute("data-edge"),
    drawnCandles: pic.querySelectorAll("svg rect[fill-opacity]").length, pills: pills.length, pillOverlaps, pillCut, pillOutside,
    nowInside: !!now && inside(now), nowText: now ? now.textContent : "",
    marksOutside: marks.filter((el) => { const r = el.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1; }).length,
    tiny: texts.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 10).length,
    // A number or word that starts or ends past the picture's own edge is cut there (the picture clips what leaves it).
    namesCut: namesCut.slice(0, 6),
    // The time axis: no date or word printed on another (4 px between them at least), and the last date with its year.
    axis: (() => {
      const els = Array.from(pic.querySelectorAll("[data-range-axis] > span")).filter(shown).map((el) => ({ t: el.textContent.trim(), r: el.getBoundingClientRect() })).sort((a, b) => a.r.left - b.r.left);
      const over = [];
      for (let k = 1; k < els.length; k++) if (els[k].r.left < els[k - 1].r.right + 4) over.push(`${els[k - 1].t} x ${els[k].t}`);
      return { texts: els.map((e) => e.t), over };
    })(),
    // A mark's date is on the axis or in the mark's own tag: never neither.
    marksDated: Array.from(pic.querySelectorAll("[data-range-mark]")).filter((el) => { const d = el.getAttribute("data-range-mark-date"); return (d && el.textContent.includes(d)) || Array.from(pic.querySelectorAll("[data-range-axis] > span")).some((a) => a.getAttribute("data-range-iso") === el.getAttribute("data-range-mark")); }).length,
    textCut: texts.filter((el) => { const r = el.getBoundingClientRect(); return r.left < box.left - 0.5 || r.right > box.right + 0.5; }).map((el) => el.textContent.trim()).slice(0, 6),
    text: texts.map((el) => el.textContent.trim()).join(" | "),
    width: Math.round(box.width), height: Math.round(box.height),
    inCard: !cr || (box.left >= cr.left - 1 && box.right <= cr.right + 1), onScreen: box.left >= 0 && box.right <= innerWidth + 1,
    overflowX: document.documentElement.scrollWidth - innerWidth,
    cardText: card ? card.innerText.replace(/\s+/g, " ").trim() : "",
  };
}
function rangeBad(m, width, wantBands) {
  const bad = [];
  if (!m.found) return ["the picture is not on the page"];
  if (m.pictures !== 1) bad.push(`${m.pictures} pictures shown (one expected)`);
  else {
    if (m.kind !== (width < 640 ? "narrow" : "wide")) bad.push(`the ${m.kind} picture at ${width}px`);
    if (m.candles < 10 || m.drawnCandles !== m.candles) bad.push(`${m.drawnCandles} candles drawn of ${m.candles}`);
    if (m.bands !== wantBands) bad.push(`${m.bands} bands (${wantBands} expected)`);
    if (m.marks < 1) bad.push("no dated mark");
    if (m.levels < 1 || m.pills !== m.levels) bad.push(`${m.pills} tags for ${m.levels} levels`);
    if (m.pillOverlaps) bad.push(`${m.pillOverlaps} tags printed on another`);
    if (m.pillCut) bad.push(`${m.pillCut} tags cut off`);
    if (m.pillOutside) bad.push(`${m.pillOutside} tags outside the picture`);
    if (!m.nowInside || !/^now [\d,.]+$/.test(m.nowText)) bad.push(`the "now" tag: "${m.nowText}", inside ${m.nowInside}`);
    if (m.marksOutside) bad.push(`${m.marksOutside} marks past the picture's edge`);
    if (m.tiny) bad.push(`${m.tiny} texts under 10 px`);
    if (m.axis.over.length) bad.push(`axis text printed on other text: ${m.axis.over.join(", ")}`);
    if (!m.axis.texts.includes("now") || !/, \d{4}$/.test(m.axis.texts[m.axis.texts.length - 1] || "")) bad.push(`the axis reads "${m.axis.texts.join(" | ")}" (now, and a last date with its year, expected)`);
    if (m.kind === "narrow" && m.axis.texts.length !== 2) bad.push(`${m.axis.texts.length} texts on the narrow axis (now and one date expected)`);
    if (m.marksDated !== m.marks) bad.push(`${m.marksDated} of ${m.marks} marks carry a date`);
    if (m.namesCut.length) bad.push(`tag names cut: ${m.namesCut.join(", ")}`);
    if (m.textCut.length) bad.push(`text cut at the picture's edge: ${m.textCut.join(", ")}`);
    if (!m.inCard || !m.onScreen || m.overflowX > 0) bad.push(`inside its card ${m.inCard}, on the screen ${m.onScreen}, overflowX ${m.overflowX}`);
    if (R_BANNED.test(m.text)) bad.push(`banned word in the picture: ${m.text.match(R_BANNED)[0]}`);
  }
  return bad;
}
const rangeRows = {};
if (PARTS.has("R")) for (const width of [390, 768, 834, 1024, 1440, 1920]) {
  const label = `range picture outlook at ${width}px`;
  let ctx = null;
  try {
    ctx = await b.newContext({ viewport: { width, height: 900 }, isMobile: width < 1024, hasTouch: width < 1024, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await gotoTab(p, "outlook").catch(() => {});
    await p.locator('[data-testid="outlook-spot"][data-ready="1"]').first().waitFor({ timeout: 30000 }).catch(() => {});
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="outlook-chart"] [data-range-picture]')?.getAttribute("data-candles") || 0) > 0, null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(1200);
    const m = await p.evaluate(rangeMeasure, ["outlook-chart", '[data-testid="outlook-chart-card"]']);
    rangeRows[`outlook-${width}`] = m;
    const bad = rangeBad(m, width, 1);
    // The picture answers a finger (R-O6): a candle on the left, the range or a level on the right, and the arrow keys.
    {
      const plot = p.locator('[data-testid="outlook-chart"] [data-range-plot]:visible').first(), said = p.locator('[data-testid="outlook-chart"] [data-testid="range-readout"]:visible').first();
      const r = await plot.boundingBox();
      if (!r) bad.push("no plot to tap");
      else {
        const press = async (fx, fy) => { await (width < 1024 ? plot.tap({ position: { x: r.width * fx, y: r.height * fy } }) : plot.click({ position: { x: r.width * fx, y: r.height * fy } })); return [await said.getAttribute("data-kind"), (await said.textContent()) || ""]; };
        const [k1, t1] = await press(0.1, 0.4), [k2, t2] = await press(0.72, 0.02);
        if (k1 !== "candle" || !/^[A-Z][a-z]{2} \d{1,2}, \d{4}: opened /.test(t1)) bad.push(`a tap on a candle said ${k1}: "${t1}"`);
        if (k2 === "none" || !/\d/.test(t2)) bad.push(`a tap on the range said ${k2}: "${t2}"`);
        await plot.press("ArrowRight");
        if (((await said.textContent()) || "") === t2 && k2 === "range") bad.push("the arrow key moved nothing");
        // A row of the list, tapped after the picture was, is what the line under the picture says.
        const row = p.locator('[data-testid="outlook-nearest"] li[data-lit]').first();
        // A finger taps (and lets go with a second tap); a mouse is over the row first, and its click must not put it out.
        const kind = () => said.getAttribute("data-kind"), finger = width < 1024;
        if (finger) await row.tap(); else await row.click();
        if ((await kind()) !== "level" || (await row.getAttribute("data-lit")) !== "1") bad.push(`a row ${finger ? "tapped" : "clicked"} after the picture was not lit`);
        if (finger) await row.tap(); else await row.click();
        if (((await kind()) === "level") === finger) bad.push(finger ? "a second tap did not let go of the row" : "a second click put the row out");
        await p.locator('[data-testid="outlook-span-week"]').first().click();
        if ((await p.locator('[data-testid="outlook-span-week"]').first().getAttribute("aria-pressed")) !== "true") bad.push("the span switch did not answer");
      }
    }
    // The list beside the picture names each level's set and one read time (R-O1).
    const sets = await p.evaluate(() => ({ chips: document.querySelectorAll('[data-testid="outlook-nearest"] [data-testid^="outlook-set-"]:not([data-testid="outlook-set-time"]):not([data-testid="outlook-set-dropped"])').length, time: (document.querySelector('[data-testid="outlook-set-time"]')?.textContent || "").trim() }));
    if (m.found && (sets.chips < 1 || !/^as of \d{1,2}:\d\d [AP]M ET/.test(sets.time))) bad.push(`set chips ${sets.chips}, read time "${sets.time}"`);
    if (bad.length) failed = true;
    console.log(`${bad.length ? "FAIL" : "PASS"} ${label}: ${m.kind ?? "no"} picture ${m.width ?? 0} x ${m.height ?? 0} px, ${m.candles ?? 0} candles, ${m.bands ?? 0} band, ${m.marks ?? 0} dated marks, ${m.pills ?? 0} level tags (${m.edge ?? 0} off the scale), ${sets.chips} set chips, "${sets.time}"${bad.length ? `: ${bad.join("; ")}` : ""}`);
    await shoot(p, p.locator('[data-testid="outlook-chart-card"]').first(), `${OUT}/40-range-outlook-${width}.png`).catch(() => {});
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
  if (ctx) await ctx.close().catch(() => {});
}
if (PARTS.has("R")) for (const width of [390, 1440]) {
  const label = `range picture chart at ${width}px`;
  let ctx = null;
  try {
    ctx = await b.newContext({ viewport: { width, height: 900 }, isMobile: width < 1024, hasTouch: width < 1024, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    await gotoTab(p, "chart").catch(() => {});
    // The outlook card stands open under the chart; its range by date is in its Details.
    const tog = p.locator('[data-testid="card-details-toggle-ticker-outlook"]').first();
    await tog.waitFor({ timeout: 30000 });
    await tog.scrollIntoViewIfNeeded().catch(() => {});
    if ((await tog.getAttribute("aria-expanded")) !== "true") await tog.click({ timeout: 8000 });
    // The candles come with the range; the levels with the card's own option read, which can answer later. Until then the
    // card must say so: a picture with no level and no word about it fails.
    const quiet = [];
    for (let k = 0, t0 = Date.now(); Date.now() - t0 < 60000; k++) {
      const s = await p.evaluate(() => { const pic = document.querySelector('[data-testid="chart-projection"] [data-range-picture]'); return { candles: Number(pic?.getAttribute("data-candles") || 0), levels: Number(pic?.getAttribute("data-levels") || 0), drawn: !!pic, says: document.querySelector('[data-testid="chart-range-levels"]')?.textContent.trim() || "" }; });
      if (s.drawn && !s.levels && !s.says) quiet.push(k);
      if (s.candles > 0 && s.levels > 0) break;
      await p.waitForTimeout(500);
    }
    await p.waitForTimeout(1200);
    const m = await p.evaluate(rangeMeasure, ["chart-projection", '[data-testid="chart-range-by-date"]']);
    rangeRows[`chart-${width}`] = m;
    const bad = rangeBad(m, width, 2);
    if (quiet.length) bad.push("the picture stood without levels and did not say they were being read");
    // The words around it: plain, with the last date in full; the old letter codes and method words are off the face.
    if (m.found && /\bq\d\d\b|Q50|Q25|Student|forward cone|not ML/i.test(m.cardText)) bad.push("an old code or method word on the face");
    if (m.found && !/Range by date, from (option prices|past price swings)/i.test(m.cardText)) bad.push("no plain title");
    if (m.found && !/By [A-Z][a-z]{2} \d{1,2}, \d{4}: /.test(m.cardText)) bad.push("no dated end line with the year");
    if (m.found && !/priced for 8 closes in 10/.test(m.cardText)) bad.push("the outer band is not said in plain words");
    // A frequency is never stated as a fact: the bands are "priced to hold", and the face says they are not graded.
    if (m.found && (/closes? (in 10 )?land inside/.test(m.cardText) || !/priced to hold half of closes/.test(m.cardText) || !/priced, not graded/.test(m.cardText))) bad.push("a band's share is stated as a fact, or \"priced, not graded\" is missing");
    if (m.found && /that way|other way/.test(m.text)) bad.push("a tag reads \"that way\" or \"other way\"");
    if (m.found && R_BANNED.test(m.cardText)) bad.push(`banned word on the card: ${m.cardText.match(R_BANNED)[0]}`);
    if (bad.length) failed = true;
    console.log(`${bad.length ? "FAIL" : "PASS"} ${label}: ${m.kind ?? "no"} picture ${m.width ?? 0} x ${m.height ?? 0} px, ${m.candles ?? 0} candles, ${m.bands ?? 0} bands, ${m.marks ?? 0} dated marks, ${m.pills ?? 0} level tags (${m.edge ?? 0} off the scale)${bad.length ? `: ${bad.join("; ")}` : ""}`);
    await shoot(p, p.locator('[data-testid="chart-range-by-date"]').first(), `${OUT}/40-range-chart-${width}.png`).catch(() => {});
  } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
  if (ctx) await ctx.close().catch(() => {});
}
if (PARTS.has("R")) writeFileSync(`${OUT}/40-range.json`, JSON.stringify(rangeRows, null, 1));

// ── Part O: the open ───────────────────────────────────────────────────────
// The main tabs at 390 px with the sample market and the page held at 9:31 AM Eastern on a trading day, a minute into
// the session (.github/ci/run-clock.mjs), on every run. A card with little to read yet says that: it does not blame the
// source, does not stay on "loading", draws no broken figure and does not fall over. Screenshots: SCAN_OUT/41-open-*.png.
const OPEN_TABS = ["signals", "outlook", "chart", "models", "heatseeker", "tradedesk", "regime", "workspace"];
const OPEN_BROKEN = /\bNaN\b|\bundefined\b|-?\bInfinity\b|Invalid Date|\[object Object\]/;
const OPEN_BLAME = /could not be fetched|request failed|no answer in \d+ seconds|not connected/i;
// The one line that says "not connected" and means it: FINRA's weekly file needs its own credentials, which the sample has none of.
const OPEN_KNOWN = /^FINRA weekly: not connected$/;
// What a card must say a minute into the session: where to look, and the words.
const OPEN_SAYS = {
  regime: [["order flow", '[data-card="order-flow"]', /warming up: [0-4] of 5 minute bars/]],
  models: [["opening re-read", '[data-testid="models-opening-read"]', /Pre-market map[\s\S]*before 9:35 AM ET/i]],
  chart: [["Net premium", `[data-testid="${PANEL_IDS.premium}"]`, /none added since their first read|classified \d+% of \$[\d.]+[KMB]? \(n=[\d,]+\)|Not read/]],
};
if (PARTS.has("O")) {
  const { ctx, p } = await open({ width: 390, height: 844 });
  for (const t of OPEN_TABS) {
    const label = `at the open ${t} at 390px`;
    try {
      await gotoTab(p, t);
      await p.waitForTimeout(3000);
      const root = "main";
      const busy = () => p.evaluate((q) => Array.from(document.querySelectorAll(`${q} [data-state="loading"]`)).filter((el) => el.getClientRects().length).map((el) => el.getAttribute("data-testid") || el.getAttribute("data-card") || el.tagName.toLowerCase()), root);
      for (let i = 0; i < 40 && (await busy()).length; i++) await p.waitForTimeout(1000);
      await p.waitForTimeout(2000);
      const still = await busy();
      const says = OPEN_SAYS[t] ?? [];
      for (const [, sel] of says) await p.locator(sel).first().scrollIntoViewIfNeeded({ timeout: 20000 }).catch(() => {});
      await p.waitForTimeout(1000);
      const m = await p.evaluate(([q, sels]) => {
        const el = document.querySelector(q);
        return { text: el ? String(el.innerText || "").replace(/[ \t]+/g, " ") : "", at: new Date().toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }), says: sels.map((s) => document.querySelector(s)?.innerText?.replace(/\s+/g, " ").trim() ?? null) };
      }, [root, says.map((x) => x[1])]);
      const lines = m.text.split("\n").map((x) => x.trim()).filter(Boolean);
      const bad = [];
      for (const [re, what] of [[OPEN_BROKEN, "a broken figure"], [OPEN_BLAME, "a source blamed"]]) { const hit = lines.filter((x) => re.test(x) && !OPEN_KNOWN.test(x)); if (hit.length) bad.push(`${what}: ${JSON.stringify(hit.slice(0, 4))}`); }
      if (still.length) bad.push(`still loading after 45 s: ${still.join(", ")}`);
      const fell = await errorCards(p);
      if (fell.length) bad.push(`error card: ${fell.join("; ")}`);
      if (lines.length < 5) bad.push(`almost nothing on the tab (${lines.length} lines)`);
      if (!/^9:3[1-9] AM$/.test(m.at)) bad.push(`the page's clock reads ${m.at}, not the open`);
      says.forEach(([name, , re], i) => { if (!re.test(m.says[i] ?? "")) bad.push(`${name} says ${JSON.stringify((m.says[i] ?? "nothing: not on the tab").slice(0, 200))}, want ${re}`); });
      if (bad.length) failed = true;
      console.log(`${bad.length ? "FAIL" : "PASS"} ${label}: page clock ${m.at} ET, ${lines.length} lines${says.length ? `, ${says.map(([name], i) => `${name}: ${JSON.stringify((m.says[i] ?? "").slice(0, 120))}`).join("; ")}` : ""}${bad.length ? `; ${bad.join("; ")}` : ""}`);
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.screenshot({ path: `${OUT}/41-open-${t}.png`, fullPage: true }).catch(() => {});
    } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
  }
  await closeCtx(ctx);
}

// ── Part S: mid-session ────────────────────────────────────────────────────
// Every tab at 390 and 1440 px at 12:10 PM Eastern on a trading day (.github/ci/run-clock.mjs), with every "More detail"
// section open. The Whale Flow list holds a contract the sample server flagged today and the same kind of row from the
// session before: that second row is a copy of the server's own, so it has the server's fields and types (its date is a
// number; read as text it took the whole card down on December 28, 2026, and no run had a followed contract to show it).
// An error card on any tab fails. Screenshots: SCAN_OUT/42-mid-*.png.
const MID_TABS = ["signals", "outlook", "chart", "models", "heatseeker", "tradedesk", "regime", "cosmos", "news", "takefive", "edgelab", "crypto", "workspace"];
if (PARTS.has("S")) {
  const etDay = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const FOLLOWS = "/api/flow/followups";
  // The server's scan flags its first contracts within a minute or two of starting.
  let own = null;
  for (let i = 0; i < 60 && !own; i++) {
    const j = await fetch(`${base}${FOLLOWS}?status=ACTIVE`).then((r) => r.json()).catch(() => null);
    own = (j?.positions ?? []).find((x) => Number.isFinite(x?.entry?.detectedAt) && etDay(x.entry.detectedAt) === day) ?? null;
    if (!own) await new Promise((r) => setTimeout(r, 3000));
  }
  let before = Date.now() - 86_400_000;
  while (!isRegularSessionOpen(before)) before -= 86_400_000;
  const older = own ? { ...own, id: `${own.id ?? own.occ}-earlier`, strike: own.strike + 5, occ: String(own.occ).replace(/\d{8}$/, (n) => String(Number(n) + 5000).padStart(8, "0")), entry: { ...own.entry, detectedAt: before } } : null;
  if (!own) { failed = true; console.log("FAIL mid-session: the sample server followed no contract flagged today within 3 minutes"); }
  for (const width of [390, 1440]) {
    const ctx = await b.newContext({ viewport: { width, height: 900 }, isMobile: width < 1024, hasTouch: width < 1024, deviceScaleFactor: 1 });
    if (own) await guardRoute(ctx, (u) => u.pathname === FOLLOWS && u.searchParams.get("status") === "ACTIVE", async (route) => {
      const r = await route.fetch(), j = await r.json();
      const rest = (j.positions ?? []).filter((x) => x.occ !== own.occ && x.occ !== older.occ);
      await route.fulfill({ status: r.status(), contentType: "application/json", body: JSON.stringify({ ...j, positions: [own, older, ...rest] }) });
    });
    const p = await ctx.newPage();
    await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
    for (const t of MID_TABS) {
      const label = `mid-session ${t} at ${width}px`;
      try {
        await gotoTab(p, t);
        await p.waitForTimeout(2500);
        let opened = 0;
        for (let i = 0; i < 3; i++) {
          const n = await p.evaluate(() => { const l = Array.from(document.querySelectorAll('main [data-testid^="quick-details-toggle-"][aria-expanded="false"]')).filter((el) => el.getClientRects().length); l.forEach((el) => el.click()); return l.length; });
          opened += n;
          if (!n) break;
          await p.waitForTimeout(1500);
        }
        await p.waitForTimeout(2500);
        const bad = [];
        let list = "";
        if (t === "signals" && own) {
          const key = (x) => `${x.symbol}-${x.type}-${x.strike}-${x.expiration}`;
          // The list is folded behind the line that gives its record (S7): open it as a reader would.
          await p.locator('[data-testid="look-toggle"][aria-expanded="false"]').first().click({ timeout: 30000 }).catch(() => {});
          await p.locator('[data-testid="look-list"]').first().waitFor({ timeout: 30000 }).catch(() => {});
          await p.evaluate(() => { const more = Array.from(document.querySelectorAll('[data-testid="look-list"] ~ button, [data-testid="look-list"] + * button')).find((x) => /show all/i.test(x.textContent || "")); more?.click(); });
          await p.waitForTimeout(500);
          const rows = await p.evaluate((ks) => ks.map((k) => { const el = document.querySelector(`[data-testid="look-row"][data-key="${k}"]`); return el ? el.querySelector('[data-testid="look-why"]')?.textContent ?? "" : null; }), [key(own), key(older)]);
          list = `, followed since today: ${JSON.stringify(rows[0])}, since ${etDay(before)}: ${JSON.stringify(rows[1])}`;
          if (rows[0] == null) bad.push("the contract followed since today is not listed");
          if (!/flagged [A-Z][a-z]{2} \d{1,2}, \d{4}/.test(rows[1] ?? "")) bad.push("the contract from an earlier day is not listed with its date");
        }
        const fell = await errorCards(p);
        if (fell.length) bad.push(`error card: ${fell.join("; ")}`);
        if (bad.length) failed = true;
        console.log(`${bad.length ? "FAIL" : "PASS"} ${label}: ${opened} sections opened, error cards ${fell.length}${list}${bad.length ? `; ${bad.join("; ")}` : ""}`);
        if (t === "signals") await p.screenshot({ path: `${OUT}/42-mid-${t}-${width}.png`, fullPage: true }).catch(() => {});
      } catch (e) { failed = true; console.log(`FAIL ${label}: ` + String((e && e.message) || e).split("\n")[0]); }
    }
    await closeCtx(ctx);
  }
}
await b.close();
process.exit(failed ? 1 : 0);
