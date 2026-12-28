# Batcave master fix list

Version 8 · updated 2026-12-01, 3:55 PM ET (version 7: 2:05 PM ET that day; version 6: 10:10 AM ET that day; version 5: 6:05 AM ET that day; version 4: 2:45 AM ET that day; version 3: 2026-11-30; version 2: 2026-11-25; version 1: 3:20 AM ET that day) · the working list for
`docs/OPERATING_FRAMEWORK.md`. Every fix still needed, tab by tab, the order to do them in, and what can
only be checked while the market is open. This file is added to as checks come back; nothing is removed
without a note saying why.

## 2026-12-13: the liquid glass without `:has()` (branch feat/glass-has-rewrite)

The item left open below ("the `:has()` rules themselves"). Done by owner instruction before Monday's open.

What changed: the glass rules in `client/src/index.css` asked "does this element hold a card" with
`:has(.bc-glass-card, .bg-card, .bc-surface)` (19 uses in 13 rules). They now read the attribute `data-bc-holds`, kept
on every element that holds a card by one observer on `<body>` (`client/src/lib/glassCardMarks.ts`, started in
`main.tsx` before the first draw; it runs before the browser draws, so no frame has a stale answer). Same elements,
same specificity. The shared table cell (`ui/table.tsx`) asks for its checkbox padding by attribute; no table in the
app has a checkbox cell. Kept: the feature test `@supports not selector(:has(*))` and the same test in
`ThemeContext.tsx` and `client/index.html`, so a browser without `:has()` stays Solid as before (a test, not a
selector matched against the page).

No visual change, measured: scan Part X (shard `phone-glass`, the base build served). Every tab at 390, 1024 and
1920 px, the head beside the base build on the same replies and one stepped clock: every element's box and computed
background, backdrop-filter, border, corner, shadow, padding, margin, colour, position and z-index, and each
`::before` underlay; as served, every section open, Customize on, a card collapsed, Customize off, reads not
answered, reads failed. Runs 49154818578 and 49157756052: 39 tab-and-width rows, 201 states, about 519,000 elements, 0 differences;
`data-bc-holds` on exactly the elements that hold a card in every state.

Speed (CI, CPU 4x slower, 390 px). Heatseeker in the session (Part H), four runs before and four after: top 1.2 to
3.1 s before, 0.9 to 2.0 s after; scrolled to the tracker 5.6 to 14.2 s before, 1.2 to 4.2 s after (style time 4.6 to
12.0 s before, 0.6 to 2.1 s after); click to Trade Desk 0.44 to 0.79 s before, 0.45 to 0.67 s after. Models scrolled,
same runner, four runs: 1.6 to 2.8 s of long tasks per 15 s before, 0.4 to 1.1 s after; Cosmos at the top 0.20 to
0.30 s before, 0.05 to 0.11 s after. Gates now: top under 6 s (was 8), scrolled under 10 s (was 24), no `:has()` rule
in the page's style sheets.

Not fixed by this: the click back to Heatseeker. It is 1.43 to 2.95 s after, 1.45 to 2.92 s before: React mounting the
tab again, not the style rules. Its budget stays 6 s. Under 2 s in the worst cycle needs the tab kept mounted or
mounted in parts, which changes behaviour and is its own piece of work.

After review of #378 (2026-12-13): Part X gates on the head alone (the marks exact, the plate rule as the old one, no
card wrapper with a background transition, the glass on). Its comparison with the base build is printed, not gated,
and the base build is served for it only when `index.css`, `glassCardMarks.ts` or Part X's own code changed: a
zero-difference gate against main would have failed every later pull request that adds an element or changes a word.
The observer sets every mark again from nothing if a batch throws, walks a tree mounted piece by piece once, and
splits class names on HTML whitespace only.

Guard: `tests/quant/glass-no-has.test.ts` fails if `:has(` or `has-[` comes back into `client/src` outside a
two-entry allow-list, and checks the observer's bookkeeping through 3,000 random changes.

Seen while testing, not caused by this: on a page of random elements in Chrome 158, with no style sheet at all, a
block's height was sometimes left stale after a batch of DOM changes; the old `:has()` rules hid it by restyling
everything. Part X found no such case in the app.

## 2026-12-13: Heatseeker slowed down in the session (tab clicks of 11 to 20 s); fixed, with a CI guard (Part H)

Seen in CI during market hours (2026-12-08): "liquid glass tab heatseeker/tradedesk could not be clicked in 8 s"
(clicks of 11 to 20 s, the button on top), the 768 px Trade Desk click right after Heatseeker; runs outside the
session passed. Branch `feat/heatseeker-perf`.

Reproduced outside market hours: `BATCAVE_DEMO_CLOCK="10:30"` (demo edition only, `server/demoClock.ts`; every other
edition ignores it) moves the sample server's clock to 10:30 AM ET on the latest trading day, so the sample market
moves on every poll and the 0DTE tracker streams its 80 rows; `GET /api/demo/clock` gives the offset and the test moves
the page's clock by it. Measured at 390 x 844 with the CPU 4x slower (CDP), every section of the tab open:

| | before | after |
|---|---|---|
| long tasks in 30 s, top of the tab | 31.3 s (34 tasks, longest 3.1 s) | 1.8 to 3.8 s |
| long tasks in 30 s, scrolled to the tracker | page frozen (1 map poll answered in 30 s) | 4.0 to 14.9 s |
| tab click to Trade Desk, drawn | 7.8 to 24.0 s | 0.28 to 1.27 s |
| click back to Heatseeker, drawn | 8.8 to 42.3 s | 1.0 to 2.8 s (still over 2 s at worst: open) |
| components rendered per map poll | 18,404 (Depth 10,732, Greek profile 3,398, grid 1,804, tracker 1,199) | 1,062 (grid 753) |
| style recalculation in 30 s | 85.7 s | 1.4 to 2.6 s |

The causes, as measured (Part H prints each):
1. recharts measures every axis label it has not seen in a hidden span, writing it with `textContent`, which adds and
   removes a text node. Under the liquid glass "loose text" rules in `client/src/index.css` (a `:has()` in the parent
   position: `main :has(.bc-glass-card, ...) > ...`), Chrome answers any text node added or removed anywhere by
   restyling all of `<main>`. In the session the labels change every poll: 57 s of a 10 s CPU profile were those
   measures. Fix: `client/src/lib/chartMeasureSpan.ts` makes recharts' span before any chart draws and edits its text
   node's data in place (a synthetic 5,700-element page: 13.3 s for 50 measures before, 21 ms after).
2. Chart animations re-ran on every poll (recharts' default): the Greek profile and Depth, Skew, Flow; Line animation
   called `getTotalLength` (3.9 s in 15 s). Off (`isAnimationActive={false}`).
3. Charts and the tracker redrew below the fold. They now draw from the first time they come near the screen and hold
   their last drawing while off it (`client/src/hooks/useOnScreen.ts`); the boxes keep their heights.
4. Depth, Skew, Flow polled the map a second time on the tab's own query key (two timers, so every map drawn twice
   as often); it now reads the tab's answers when the keys match. Its chart redraws only when the rows of the view in
   front or the strike nearest the price change (open interest is set once a day).
5. The 150-row strike grid and the 80-row tracker redrew every row on every poll: rows are memoized (`HeatRow`,
   `TrackerRow`), the tracker's sparklines read each contract's events grouped once per snapshot, the GEX cells read
   the session date once per draw (it built a New York date formatter per cell), the tracker's buy/sell badges stay
   mounted (hidden at no print) instead of mounting and unmounting every poll.
6. The path-to-the-close chart read its width with `getBoundingClientRect` on every new map (1.2 s in 15 s); it takes
   it from its ResizeObserver, and draws from the first time it comes near the screen.
7. The click back to the tab mounted everything at once (3.3 to 3.6 s): the grid now mounts the 31 rows around the price
   with spacers for the rest, and the rest when the browser is idle (the row at the price kept in place); the tracker's
   table is built the first time the card nears the screen. Part H takes the click apart in its hook page.
No reply or figure changed: the same data, drawn less often while it cannot be seen.

"Copy for AI" (review of #370): the Depth · Skew · Flow card and the tracker hold their last reply for drawing while off
screen, and their AI cards were first built from it, so a copy taken at the top of the tab could carry an older reply
or another ticker's. The cards are built from the newest reply (`client/src/lib/heatAiCards.ts`,
`tests/quant/heat-ai-cards.test.ts`); only what is drawn is held.

Wording on screen (house rule): the tracker's badges read "at ask", "at bid", "between" (the contract chart's words,
#369), "Ask-side flags", "BID-SIDE INFERRED"; Depth · Skew · Flow reads "At-ask notional", "At-bid notional", "Live
at-ask vs at-bid notional"; "live tick history begins collecting".

In a Workspace board (#368): an embedded Heatseeker has the same fixes; the observer uses the panel body (the nearest
scroll container) as its root; Part H checks two embedded maps on one board with different tickers, each fetched by one
poller (5 and 5 requests in 30 s). Two panels on the same ticker still poll it twice (each Heatseeker has its own timer).

The guard (CI, own shard `phone-heatseeker-perf`, scan Part H, `.github/ci/tab-plan.mjs`): the sample server on the
moved clock, 390 x 844, CPU 4x slower. Gates: long tasks in 30 s with every section open under 8 s at the top and
under 24 s scrolled to the live section, each window with at least 3 map polls answered and the main thread busy for
less than the window (a frozen page reports almost no long tasks); the click to Trade Desk drawn under 2 s in each of
three cycles, and the click back to Heatseeker drawn under 6 s; two embedded maps on a Workspace board fetched by one
poller each (at most 8 requests in 30 s). The budgets leave about 2x over the worst run after the fix.

Left open: the `:has()` rules themselves. With them taken out of the page, the scrolled window costs 0.8 to 2.1 s
instead of 4.0 to 14.9 s; every text node added or removed in the app still restyles all of `<main>`. (Models and
Cosmos also show 2 to 9 s of long tasks per tab opened in the bare-text shard, in and out of the session; not measured
here, possibly the same cause.) Rewriting them
without a `:has()` in the parent position is a follow-up for the glass checks to verify; no subject-only form keeps
the same plates (a block after a sibling that holds a card needs one).

Still open: the click back to Heatseeker with every section open is 1.0 to 2.8 s at CPU 4x, over 2 s in its worst
cycle (the remaining mount: the grid's first 31 rows, the path chart's panel, the bands and sticky cards).

Checkable only live: the tab on the owner's phone in the session, the tracker scrolled into view for a minute, and
the click to Trade Desk; real Schwab open interest does not move within the day (the sample's does), so the Depth
chart should redraw less live than in CI.

## 2026-12-13, 1:34 AM ET: Active Flow on the Chart tab (whales still open, inferred spreads, inferred dark pool levels)

The owner, Sunday, December 13, 2026, 1:34 AM ET: "for charts tab i would like it to be more specific and defined visual
like this, not exact but use this as a guide, make it batcave style". He sent a screenshot of another tool's "GOOGL Active
Flow" page, used as a layout reference only (header with the date, time and alert count; latest alerts; a "whales still
open" table with %LEFT and P&L; spreads still open; top 3 dark pool levels). His decisions: on the Chart tab under the
chart, for whatever ticker is looked up; spreads inferred and labelled "inferred spread" (prints that share the ticker,
expiry and minute with matched size, paired into verticals); dark pool from "whatever site or sites we can combine that
offer free data that is most accurate", approved for this section only (AGENTS.md, 2026-12-13).

What is on screen (`client/src/components/ActiveFlowSection.tsx`, rules and words in `shared/activeFlow.ts`, assembled
once in `shared/activeFlowAssemble.ts`, served by `GET /api/active-flow?symbol=`, `server/activeFlow.ts`). Four glass
cards under the chart, each at most 40 words on its face, tables counted as data, rows beyond five in Details:
- Header and latest alerts: the ticker and "Active flow" in Anton, the read date and time in ET with the alert count, the
  legend "Blue = call · Amber = put · Grey = closed". One row per whale alert of the last 7 days (whale_alerts): strike
  and C/P large (blue calls, amber puts), expiry large with its year, the time ("Dec 11, 2:31 PM ET") and age, the print
  side the existing classifier read ("ASK 82%": share of attributed contracts at the ask; "ASK": last print only), the
  open interest after it ("OI pend", "OI +8,600", "OI no rise", "OI closed", "OI not read") and the premium pill.
- Whales still open (amber Anton header): whale contracts flagged in the window, not expired. PREM, ENTRY (the whale's
  average fill: day premium over its contracts), MARK (mid of Schwab's latest quote; "~" when there is no two-sided quote
  and the last trade is shown), %LEFT and P&L. %LEFT = (posted open interest now less the posted figure on the whale's
  day) over what opened (the next session's rise, at most the day volume), from posted figures only: a second chain
  observer (`server/activeFlowOi.ts`, table whale_oi_daily) keeps the posted open interest of every followed whale
  contract from chains the open-interest hold judged posted, skipping carried figures, plus contract_oi_next. "OI pend"
  until the session after the whale's has passed; after that a missing figure is "OI not read", never none. P&L only when
  the side is proven: prints on the ask or bid side and open interest rising by at least half the day volume
  (`OPENING_SHARE_MIN`); otherwise "—", with the reason in Details. Grey: open interest back to or under the start (closed).
  The mark is stale (chip) when, in session, the quote is over 10 minutes old. A closed row's P&L is "—" (closed, exit
  price unknown): today's mark is not its exit. Every rate carries its n in Details and Copy for AI ("ASK 91% of 9,850
  contracts", "72% of 8,600 opened"); an attributed read under 55% at the ask is "not the ask side", never "bid".
- Spreads still open (chip "inferred spread"): from the five-minute chain-read steps (contract_vol_5m, which now keeps
  the last trade's time, `trade_ms`, and the posted open interest, `poi`): two strikes of the same ticker, expiry and
  type at most 5% of their midpoint apart, both legs' last trades at most 2 seconds apart (Schwab gives the last trade
  time to the millisecond, but only as of each chain read; the owner asked for "the same minute", this is tighter),
  each at least 250 contracts in its step, sizes within 10%. Listed as open only after both legs' posted open interest
  rose the next session; until then "OI pending". A pair whose legs fell, moved opposite ways or did not rise is left
  off the face and named in Details. Posted figures only (the step's `poi` from a chain judged posted and never a
  carried figure, and contract_oi_next); contract_oi_next.prev_oi is not used. Never presented as a confirmed order.
- Top 3 dark pool levels (chip "inferred"): three boxes, price and 30-day dollars, under the line "Off-exchange volume
  (dark pools and wholesalers), 30 days; inferred, not trade prints." See sources below. States: ok, lagged, none (the
  files were read and list no volume for the symbol), not read (a file missing or failed), index.

Free dark pool sources (researched 2026-12-13):
- FINRA daily Reg SHO file, consolidated NMS (`cdn.finra.org/equity/regsho/daily/CNMSshvolYYYYMMDD.txt`): free, no key.
  Per symbol, the regular-session share volume of every trade reported to a FINRA trade reporting facility (TRFs, ADF,
  ORF), dark pools and broker internalization together, plus the short and short-exempt parts. Posted by 6:00 PM ET on the
  trade date. Can show: how much traded off exchange each day. Cannot show: any trade's price, time or size, or which
  venue. Used: read once per day for all symbols into SQLite (`server/finraOffExchange.ts`, finra_offex_daily).
- FINRA OTC Transparency weekly summary (api.finra.org, otcMarket/weeklySummary): free, but since June 1, 2022 every
  request needs credentials (a free FINRA API account: `FINRA_API_CLIENT_ID`, `FINRA_API_CLIENT_SECRET`, set by the owner
  in Railway). Per symbol per week, share volume in alternative trading systems (ATS, the dark pools) and in other OTC
  trading. About 2 weeks late for Tier 1 (S&P 500, Russell 1000, selected funds), about 4 weeks for the rest. Can show: the
  dark pools' share of off-exchange volume. Cannot show: prices or days. Used as a chip ("ATS 38%, week of ...") when the
  key is set; without it the card says "FINRA weekly: not connected" and nothing is called.
- What the levels really are: inferred, never prints. Each trade day's off-exchange dollars are FINRA's daily
  off-exchange shares times that day's typical price ((high + low + close) / 3, Schwab daily bars). Days are taken
  heaviest first and grouped when their typical prices are within 0.5% (`DARK_GROUP_PCT`); a level's price is the
  dollar-weighted typical price of its days (a VWAP of the heavy days), its dollars their sum over 30 days. Class shares:
  FINRA's file layout gives no rule for the separator (BRK.B, BRK/B, BRK-B), so both sides are written with a dot before
  they are compared; not checked against a live file here. Every FINRA request stops after 30 seconds and reads at most
  16 MB (daily), 2 MB (weekly), 64 KB (token). Indexes (SPX,
  NDX, ...) have no share volume: "Not read: ... an index". The chip shows the lag ("daily, through Dec 11, 2026"; "lagged"
  when the file that should be posted by now is not read yet).

States kept apart on every card: not read (with its reason), none (a real empty: on the scan list, read, nothing in the
window), not scanned (not on the whale scan list), OI pending, OI not read, stale marks, dark pool not connected (weekly)
/ lagged / not read, spreads none inferred vs not read (no chain read for the ticker in the window).

Tests: `tests/quant/active-flow.test.ts` (%LEFT, OI pending, proven P&L, spread pairs true and false, dark pool levels,
FINRA file and weekly formats, no key means nothing called, every state, house words on every string). Sample edition:
`server/activeFlowSample.ts` (?demoState= sample, none, not_read, not_scanned, pending, stale). Phone scan Part C6 (shard
phone-chart-flow): each card's words at 390 px in every state and the request failing, the tables in their own box with
a sticky first column at 390 and 1232 px, large strike and expiry, 44 px controls, no starved text, Copy for AI.

Checkable only live: FINRA's daily files read on Railway (first fill at start-up, then every 30 minutes; the server log
says `[finra]` on a failure); a whale's posted open interest kept the next morning (whale_oi_daily rows) and %LEFT moving
off "OI pend" on Monday, December 14; the last-trade time (`trade_ms`) carried by Schwab's chains, which spread pairing
needs (steps stored before this change have none and are never paired); the FINRA weekly read once a key is set.
## 2026-12-13, 1:29 AM ET: the Game plan card, the plan scorecard and the day-of-week timing test (Models)

The owner, Sunday, December 13, 2026, 1:29 AM ET, pasted the weekly plan a friend sends him ("SPECTR"), which he calls
"pretty accurate", and asked for a summary like it on the Models tab for each of 0DTE, Week, Month and 3M, and to
compare it with ours to see where we can improve. On the scorecard: "do what is best": grade both plans every Friday
(every session for 0DTE) by the same rules; he pastes his friend's plan each week and the app keeps it beside ours. On
"low most likely Monday": test it first, show it only if it beats chance, with n. His example (data only) is kept
verbatim in `shared/gamePlanFixture.ts` (`SPECTR_EXAMPLE`) and `.github/ci/spectr-example.txt`.

Rule set version 1 (2026-12-13), every number and rule in `shared/gamePlanRules.ts`, hand-set, named, written out in
the cards' Details. No score: nothing weighted, added or turned into odds.

The Game plan (`shared/gamePlan.ts`, `server/gamePlan.ts`, GET /api/models/game-plan?view=), one per view, built only
from what the tab already computes (no new math):

| His line | Ours |
|---|---|
| Header | "Game plan · Dec 14–18, 2026", then "Prior close 7,066 · VIX 23.25 · read 1:29 AM ET" (prior close from Schwab's daily bars, VIX from the view) |
| Hold | Hold line: the view's turning point (else its pivot P), "held n of m" only on 0DTE, where the option-level record grades the morning map's turning point; Week, Month and 3M say why there is no record |
| Target, likely high and low | "Priced move: 6,939–7,193" (the end date in the title and in Details): the view's scenario ends (price plus and minus one standard deviation of this view's close); "(VIX estimate)" when it is not option-priced. Never "target" |
| Expected range with odds | "Option-priced odds: 50% a–b · 80% c–d": the central 50% and 80% of the view's option-implied distribution, both read off the one CDF grid /api/models publishes (`audit.impliedCdfGrid`); none when the odds are not option-priced |
| Breakout, breakdown | Ceiling and Floor tiles; the next level past each in Details. The level record counts held and broke within 30 minutes, not "went on to the next level", so no such line is shown |
| Ladders | Every level the view's chart draws (option levels, pivots, recent highs and lows, the near edge of each unusual-volume area), nearest first, up to 7 each way, merged within 0.05% of the price, stretch levels left out; kinds in Details. Its own measured part (at most 20 words) |
| Friday opex | "Walls 7,000–7,400 · max pain 7,350": Heatseeker's dealer walls for the view's expiry, Outlook's max pain for it (expiries to 60 days; a 3M expiry past that says not read). Details label the two measures: these walls are Heatseeker's for one expiry, the Ceiling and Floor tiles the model's over the view's expiries; they can differ and are not forced to agree |
| Dealers short | "Short gamma: moves tend to speed up" from the sign of Heatseeker's net gamma at the price for that expiry, read time in Details; "Dealer gamma unknown" when not read or not material |
| Weekly close if the hold holds | Not built: no tested rule exists. Details say so |

States kept apart: live, partial (a part not read, each part says so on its own line), last session, closed (the copy
built after the close served on a failed build), stale, not read. The face is at most 40 words in every state of every
view (tested, including a made-up worst case at exactly 40), the ladders part at most 20.

The plan scorecard (`shared/planGrading.ts`, `shared/planScorecard.ts`, GET /api/models/plan-scorecard?view=):
- Our plan is saved by itself at the start of each window (SQLite `game_plans`): 0DTE at 9:35 AM ET (to 10:00);
  Week from Saturday until the week's first open (on Friday evening the Week view still prices the week just ended);
  Month from 15 minutes after the monthly expiry's close until the next open; 3M after a calendar quarter's last close.
  A window with no save is not graded.
- His plan: "Paste a plan" on the card: the source name as he types it (never guessed), the view, the text;
  "Read it" shows what was read in the app's words, then "Save". Edit and Delete in the card's Details (SQLite
  `outside_plans`). The parser (`shared/planParser.ts`) is lenient with spacing, case, arrows, dashes and commas and
  uses only plausible index prices (within 50% of the plan's own prior close); other numbers are listed as left out.
  The raw text is kept as given but never rendered as HTML, never sent anywhere and never copied for AI. The demo
  edition parses (POST /api/models/outside-plans/preview is a pure read) but refuses the save, as it refuses all writes.
- Grading, once the window's last session has closed and every daily bar is in, the same rules for both plans on the
  same bars (Schwab daily $SPX; 0DTE on the stored 1-minute bars from the minute after the save, else the day's bar,
  said so):
  - Hold line held: no daily close beyond it, on the far side from the plan's start price, by more than 0.2% of the
    level (14 points at 7,000). A plan that started on its line (within 10 points) is not graded.
  - High, low and close: actual minus stated, in points and %. Ours states the priced move's ends as high and low and
    no close. His conditional close is graded on the branch his own hold line took.
  - Close inside each stated range: ours the 50% and 80% bands; his narrowest range is the inner, the widest the outer.
  - Breakout and breakdown: the level reached (traded at or through), a daily close beyond, and the next level reached
    (graded only when the level was).
  - Ladder levels reached, by the level record's touch rule (reached from its side; within 10 points of the start not
    counted).
- The card: the latest graded window side by side (Ours, SPECTR), drawn ticks and crosses, "Hold held, all weeks: 5/8 ·
  6/8" in column order; every total with n and every past window in Details.
- Our past plans: 0DTE sessions are rebuilt from rows stored by 9:45 AM ET that session only (the morning map in
  `odte_map_days` and the morning priced move in `pulse_predictions`; ladders from completed daily bars before the day);
  the odds bands and unusual-volume areas were not stored then, so rebuilt plans state none. Week, Month and 3M start
  from the first saved plan: no ceiling, floor or priced move of those views was stored before.

The day-of-week timing test (`shared/dowTiming.ts`, `server/dowTiming.ts`, GET /api/models/dow-timing), pre-registered
before it was run: which weekday held each week's high and low, from Schwab's daily $SPX bars over the 20-year window,
overall and split by VIX above or at/below its median at the prior close (the median of the fit weeks), prior week up or
down, monthly expiry week or not. Against two kinds of chance, each week with its own chance (exact binomial tail):
uniform over that week's trading days (holiday weeks have fewer), and the same days in shuffled order (each day's gap
and its high, low and close from its open, in every possible order: at most 120, so exact). The second matters: a random walk puts its
extremes at the ends of a week more often than the middle, so Monday and Friday beat uniform chance with no timing
effect at all. On the Week plan only when a group's top day, picked on the first two thirds of the weeks (p < 0.01
against both, n >= 200), beats both again on the last third (p < 0.01 / 14 groups, n >= 100).

Result: not run on Schwab's bars yet. The build environment has no Schwab connection, so the first read after deploy
computes it (server log line `[dow-timing]`, /api/models/dow-timing, the Week card's Details). Until it passes, the Week
card shows nothing on the face and "Day-of-week timing: no edge found (n=…)" in Details. On synthetic bars (1,039 weeks):
a planted Monday low passes (69% of the last 347 weeks against 22% shuffled-order chance, p < 0.001); a plain random walk
finds no edge; and in the planted set the Friday high beat uniform chance (30% of 692, p = 3.7e-10) but not the
shuffled order (27.7%, p = 0.058), which is why the shuffled-order chance is in the gate.

Could not be built honestly, and why:
- The conditional close ("close X if the hold line holds"): no tested rule.
- "A close above the ceiling has gone on to the next level in n of m": the level record does not count it.
- A record for the Week, Month and 3M turning points: the option-level record grades the 0DTE morning map only.
- Past Week, Month and 3M plans: nothing of those views was stored at the time; their record starts now.
- Rebuilt 0DTE plans carry no odds bands and no areas (not stored then).

CI: phone scan Part F (shard `phone-models-plan`; Part E is the Alerts sheet): the Game plan on every view and in every state at 390 px, the Week
example at 1232 px, Copy for AI, the sample scorecard at 390 and 1232 px with its Details and Edit, the paste flow; and a
demo API check. Tests: `tests/quant/game-plan.test.ts`.

Review of #364 (2026-12-13, not clear: 3 must-fix, 6 should-fix), all applied:
- Parser: a conditional's condition runs past a thousands comma ("6,883 if 7,023 breaks" was read as the hold branch);
  a branch already read is never overwritten; with no hold line stated, the branch follows the level the condition
  names. Tested with breaks, fails, loses and below, and his "if it doesn't".
- Hold line side: the tile says "turning point · above price" or "below price"; Details say what "held" means for a
  line above the price (no daily close above it by more than 0.2%; a lid, not a floor).
- Face room: title without "week of", "Hold", "Priced move: a–b" (the date in the title and Details), "Walls a–b ·
  max pain c", "Short gamma: moves tend to speed up". At most 35 words with the Details toggle in every fixed state
  (tested), down from 40.
- Scorecard face: "Close in range", "High miss", "Low miss", "Paste a plan", the title without "week of", totals as
  "Hold held, all weeks: 4/4 · 4/4" (no names), each source by its first word (at most 12 characters, an ellipsis when
  cut), ours plus at most two sources (the rest in Details). About 33 words with the button and Details (tested,
  including "S P E C T R" and a third source).
- A window with no plan of ours: "Ours: not saved" on the face (the short form, for the word budget), "Ours: not
  saved (no save in its slot)" in Details. The Week slot now also opens on a holiday Monday (still shut on a holiday
  Friday).
- A plan pasted or edited after its window's first session opened is graded and marked "late" on the face, "pasted
  after the window opened" in Details. Chosen over locking edits: a correction to a typo stays possible and is visible.
- Grading fallback time is the session's own open (daylight time handled); the shuffled-order chance counts every
  order of the week's sessions (at most 120: exact, no random numbers); a source name with a word the app keeps off
  its screens is refused; "so the hold line may matter more".

Checkable only live: the first Week plan saved this weekend (server log `[game-plan] saved weekly:2026-12-14`); the
0DTE save at 9:35 AM ET Monday; how many past 0DTE sessions rebuild from stored rows; the timing result on Schwab's bars;
the first grades after the Friday, December 18, 2026 close.

## 2026-12-12, 10:30 PM ET onward: level alerts with iPhone push (branch feat/alerts-push)

**Owner's decision (Saturday, December 12, 2026, 10:30 PM ET):** build the Alerts board from the design canvas
(Alerts artboard), with **iPhone push from the start**. Gap audit item 7.

**Standing rules for alerts:**
- An alert says what the price did at a level: "SPX at Ceiling 7,385, 9:47 AM ET", or "SPX closed back below Floor
  7,285, 1:14 PM ET".
- No "buy", "sell", "take" or "will", no advice, no urgency, no streaks.
- A daily limit, and a held-back box. Over the limit, alerts are held, not sent, and are shown in the app.
- Quiet outside 9:15 AM to 4:15 PM ET on trading days by default.
- Full dates, Eastern times, plain level names, no emojis.
- Credentials are typed by the owner into Railway and Xcode only.

**What was built:**
- **Server.**
  - `server/levelAlertLoop.ts` runs once a minute in the regular session. It reads the SPX quote (with its own
    time) and the levels the Signals card names from the same 0DTE option map: ceiling, floor, turning point,
    magnet (the pin), call wall and put wall. Levels are watched only from a current map.
  - Moving levels (review of #359): the map is read every 5 minutes and moves its levels (once the price crosses the
    ceiling, the next map names a strike further up). A level whose 5-minute hold is pending keeps the price it was
    crossed at until the hold confirms or fails, and after a confirmed cross it keeps that price for 30 minutes so a
    close back is judged against it. Then the map's price is taken, and the old cross is forgotten, so a cross of the
    new price is never called a close back of the old one.
  - Pushes run on a queue after each tick, so a slow APNs answer never holds up the watcher.
  - The loop runs `shared/levelAlerts.ts`, which now also marks a "close back" (a cross the other way after a cross
    in the same session) and takes an event filter.
  - `server/levelAlertStore.ts` adds four SQLite tables: `push_devices`, `level_alert_rules`, `level_alert_log`
    (sent and held, with their words and what push did) and `level_alert_state`.
  - `server/apns.ts` is the APNs sender: an ES256 JWT signed with the .p8, sent over HTTP/2 with Node's `http2` and
    `crypto` and no new server dependency. It retries 429, 500, 503 and network errors three times, and signs the
    token again once on an expired-token answer. For BadDeviceToken it tries the other environment, and it removes
    a token on 410 or when both environments refuse it.
  - With `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID` or `APNS_BUNDLE_ID` missing, nothing is sent and the app
    names what is missing (names only).
  - Routes, all behind the `/api` gate: `GET /api/level-alerts`, `PUT /api/level-alerts/rules`,
    `POST /api/level-alerts/devices` (and `/check`, `/remove`) and `POST /api/level-alerts/test`. Device tokens go
    in request bodies only, never in a logged path. Test pushes are limited to one every 10 seconds and 10 an hour
    (429 with a plain message). At most 5 iPhones can have push on; a sixth is refused with a message. A forced
    `APNS_ENV` wins over the environment a device last worked in.
- **Review of #359 (2026-12-13).** Three must-fixes and the should-fixes were done in the second round:
  - the moving levels above;
  - the merge of main (#360), with the sheet kept as the bell's panel and #360's desk-log look carried in;
  - the test-push limit;
  - the "Once per level, event and direction" chip;
  - the call and put wall descriptions;
  - the push queue and the device cap;
  - the sheet registering its token again on every open;
  - a hardened `npm-add.yml` (`--ignore-scripts`, the branch name passed through env, registry names only);
  - `ios/App/CapApp-SPM/Package.swift` with the push plugin, which the iOS build now checks against `cap sync`.
- **Confirmation review of #359 (2026-12-13).** Two more fixes to moving levels:
  - A level keeps an old price only within its own session. Holds and crosses are cleared when the session
    changes, so a hold open at the close no longer sends "closed above Ceiling 7,385" the next morning when the
    map says 7,420.
  - When the price read on a tick is already past the watched price, that price is kept, so a map re-read landing
    on the crossing tick cannot hide the cross. Tested at all five re-read offsets.
  - Also: pushes left queued by a restart are sent if they are from today, and otherwise marked "Not pushed
    (server restarted)". npm-add refuses `.tgz` names.
- **Client.**
  - The bell now opens a glass **Alerts sheet** (`client/src/components/AlertsSheet.tsx`). It shows:
    - ALERTS and "Sent 3 of 6 today";
    - the rule chips;
    - "Push on this iPhone" with its state (on, off, not set up, permission denied, or "Push works in the iPhone
      app" in a browser), with Turn on, Turn off and Send test;
    - one card per alert sent, at most 40 words, with Details for the rest;
    - the dashed "Held back" box;
    - the desk's own log, under "Desk log";
    - "Choose levels and limits", which opens the picker: levels, events (touch, close through, close back), the
      daily limit from 1 to 12, and the alert hours.
  - `client/src/lib/pushNative.ts` reaches the Capacitor PushNotifications plugin through the native bridge. The
    website bundles no push package.
- **iOS.**
  - `ios/App/App/AppDelegate.swift` forwards the APNs token to the plugin.
  - `capacitor.config.json` sets how a push shows in the foreground.
  - `@capacitor/push-notifications` is requested through `.github/npm-add.txt`: the dev workspace cannot reach the
    npm registry, so CI commits the `package.json` and lock change.
- **Demo and CI.**
  - The demo edition serves a sample: 3 sent, 4 held back, and push "not set up" with the four names.
  - Phone scan **Part E** (shard `phone-alerts`) gates the sheet at 390 px: words per card, the text and the house
    rule, the layout and 44 px controls, and the picker. Screenshots are `30-alerts-*`.
- **Tests.** `tests/quant/level-alerts-push.test.ts` covers:
  - JWT signing with a throwaway key;
  - the payload and headers;
  - retries and token invalidation;
  - HTTP/2 against a local server;
  - "not set up";
  - storage;
  - rules;
  - the loop on fixture quotes (touch, close through, close back, poke and return, not picked, daily limit, quiet
    hours, stale price, old map);
  - the wording against the banned words and the 40-word budget;
  - the push row states;
  - the demo sample.

**Owner's steps (in full in `docs/PUSH_SETUP.md`):**
1. Update the iOS project in Downloads ("Batcave-iOS 4"): `git pull` and `npm install`, or
   `npm install @capacitor/push-notifications@^8.1.3` plus the AppDelegate and config changes.
2. Run `npx cap sync ios`.
3. In Xcode, on the App target, open Signing & Capabilities. Add Push Notifications, then add Background Modes and
   tick Remote notifications. Note the Bundle Identifier.
4. In the Apple Developer account, go to Keys and create an APNs key. Download the .p8 once, and note the Key ID and
   the Team ID.
5. In Railway, add `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID` and `APNS_BUNDLE_ID` (and `APNS_ENV=production`
   only for TestFlight or App Store builds). Change nothing else.
6. Rebuild, then run on the iPhone. Open Alerts, tap Turn on push, then Allow, then Send test.
7. Choose levels and limits.

**Only checkable on the owner's iPhone, or in a live session:**
- the iOS permission prompt and the denied state;
- the APNs token and a real push;
- a push in the foreground;
- the first live alert on Monday, December 14, 2026 (the loop's log in `level_alert_log`, and the card in the sheet).

## 2026-12-12, 10:17 PM ET: notable insider trades on the chart and an AI summary of insider positioning

The owner, Saturday, December 12, 2026, 10:17 PM ET: "insider trades should label person time and date of each
noteable trade to track then give us an AI output summary of what pos looks like by reading the insider info". On the
first draft of the rules ("every purchase, plus sales of $1M or more or 10% or more of holdings"): "is A the best fine
tuned output we can scan for? if not make it better and more defined." For the summary he chose "The app's AI,
facts-first".

Rule set version 1 (2026-12-12), in `shared/insiderNotableRules.ts`. Set by hand, not fitted to data; every threshold
has a name and is written out in the card's Details. A trade is one filing's rows with the same code and trade date.
- `P_ALWAYS`: every open-market purchase (code P) is notable. Tags: "officer purchase" (CEO, CFO, COO, President,
  Chair; not Vice President or Vice Chair) or "director purchase"; `P_CLUSTER` "cluster" (3 or more different insiders
  with purchases at most 30 calendar days apart); `P_ADDS_PCT_MIN` "adds X% to holdings" (at least 10% of the shares
  owned before: the filer's full holding after the trade over every ownership line in Table I, traded or not (the
  filing-end total less the filing's later rows, so a filing with trades on several days gives each its own), minus
  the shares purchased; no % and no "first holding" when the full holding is not known);
  `P_FIRST_LOOKBACK_MONTHS` "first purchase in N months" (no other purchase by the insider in the 12 months before,
  N the months the filings read reach back, at least 3); `P_VALUE_TAG_MIN_USD` "$X" from $100K.
- A sale (code S) is notable only when `S_NOT_PLANNED` (the filing's 10b5-1 box is not checked; a filing without the
  box counts as not planned) and `S_NOT_EXERCISE` (no same-day exercise, code M or X, by the same filer covering the
  shares sold) hold, and at least one of: `S_VALUE_MIN_USD` $1M or more; `S_PCT_OF_HOLDINGS_MIN` 20% or more of the
  shares owned before; `S_OFFICER_VALUE_MIN_USD` an officer and $250K or more; `S_CLUSTER` 3 or more different insiders
  with discretionary sales within 30 days. Tags: "discretionary", "sold X% of holdings", "officer sale", "cluster".
- Planned and exercise-and-sale sales are not notable and still count in the totals; one quiet chip gives the sales left
  out with n ("left out: 2 planned (n=3)"). A sale on a filing without the 10b5-1 box (before April 1, 2023) counts as
  not planned and is tagged "10b5-1 box not on filing". Codes A, M, F, G and the rest are never notable.
- One unit on the face: trades (one filing's rows with the same code and trade date). The headline, the Notable line,
  the chip and the fact summary all count trades, n being the trades with a price; rows are in Details only.
- The time shown is the SEC acceptance time of the filing (`acceptanceDateTime`, Eastern), labelled "filed 4:12 PM ET
  Dec 9, 2026"; Form 4 gives no time of day for the trade.

On the card: "Last 12 months: 5 purchases ($2.4M, n=5) · 3 sales ($38.0M, n=3)" and "Notable: 5 purchases (1 officer),
1 discretionary sale (n=6)" on the face, at most 35 words in the worst state (the last filing date moved to Details),
the summary in its own block (`data-card="chart-insiders-summary"`, its own budget of 70 words, open by default),
a "Notable trades" table in Details. On the chart: a label beside each notable marker ("Rivera D. · CEO · Dec 5 · S";
on phones "DR · Dec 5"; the year added outside the current one), stacked so none overlap or cover the price axis or the
level tags, with a thin leader line when a label sits away from its marker; labels with no room are listed in Details.
Markers are stacked by collision, so markers on neighbouring candles never overlap, and the price scale leaves room for them.

The summary: a fact list and a fixed-rule fact summary first (`shared/insiderSummary.ts`), always shown when there is
no checked AI text. The AI is the app's own (`server/insiderSummaryAi.ts`: ANTHROPIC_API_KEY with the model Edge Lab
uses, else OPENAI_API_KEY), given the facts as JSON only; its text is rejected (the fact summary shows, the reason in
Details and the server log) unless it passes the house-word and no-advice checks, every number is in the facts, it is
2 or 3 sentences, at most 90 words (55 that hold a letter), and has no links; numbers are matched by kind (dollars,
percentages, years, counts) and number words it cannot read are rejected. One call per ticker per facts hash, kept 24
hours in SQLite; a transient failure (rate limited, timed out, HTTP 5xx, network) is tried again after 15 minutes, then
30, then hourly; an authentication failure or a rejected text is kept 24 hours; failures are shown by class only. At
most 30 calls an hour app-wide, retries included. No key: "Fact summary". The sample edition never calls the AI.

Checkable only live: the AI summary on a real ticker once the SEC contact is set (Railway has the AI key for Edge Lab);
whether the acceptance times read from SEC match the filing index pages for a few filings.

## 2026-12-12, 9:45 PM ET: open items and the order from here

Shipped since the owner came back (Saturday, December 12, 2026, 5:43 PM ET), each after an independent review and a
green check, deployed on Railway: #352 polish leftovers, #353 Outlook straight alpha, #355 the 0DTE opening re-read
(Models), #354 insider filings (Chart). Earlier on December 8: #348 Heatseeker, #344 fractal Models, #350 glass on
opened sections, #349 parallel CI, #351 Signals.

Needs the owner:
- Set `SEC_USER_AGENT` (or `BATCAVE_SEC_USER_AGENT`) in Railway, e.g. `Batcave yourname@yourdomain`. Until then the
  Chart card says "SEC contact not set; insider filings not read" and no request goes to SEC. Never pasted in chat.
- Open question: the Today card on Signals is measured as four parts against the 40-word budget (about 80 words in
  all, 99 in its worst state). Keep it, or hold the whole card to 40.

Monday, December 14, 2026, in session (only checkable live):
1. 9:35 to 10:00 AM ET: the opening re-read takes all six reads on time and locks at 10:00 (server log
   `[opening-read] mark …`); Schwab answers `$TNX` and in which units (`confirmed: false` until then); how often
   "contested" and "flow level" fire; whether the 21-point after-lock threshold trips too often or too rarely.
2. Heatseeker in session: tab taps stalled 10 to 20 s in CI runs during market hours (demo-bare "tab could not be
   clicked in 8 s" right after Heatseeker was active). The live tracker polls every 3 s over about 80 rows and the
   tab re-renders on each tick. Profile with CPU throttling at 390 px and fix before it reaches phones.
3. The insider card on a real ticker once the SEC contact is set: filings read, 10b5-1 share, markers on the chart.
4. No merges or deploys 9:20 to 10:00 AM ET.

Straight-alpha cleanup, tabs still to do, in this order: Regime, Edge Lab, Chart (the rest of the tab), Trade Desk,
Cosmos, Crypto (with the crypto reviewer per AGENTS.md), News. Take Five unchanged. Known house-rule breaks to fix on
the way (from the clutter audit): "Conviction 5/100", "Composite 68/100", the ">90% loss-rate arena" line, Models touch
rates whose n shows only in a hover, "Wait for a catalyst", "will"/"likely" in server/playbook.ts.

Follow-ups noted in reviews, not done:
- Phone scan Part A3 trusts the chart's own `data-merged`; it could also check the dates in each "No separate band"
  note (review of #352).
- The insider card shows filers' footnotes verbatim, quoted and attributed, in Details only (accepted in review of
  #354).
- Engine replay numbers from 2026-12-08 (4,720 days; 1-day 81% held vs 81% baseline, not passing; touch odds and
  finish-beyond calibration passed; swing size 0.90% to 1.84% from November 4, 2026) are not yet in
  docs/BATCAVE_STATE.md.

## 2026-12-12, 6:40 PM ET onward: insider filings on the Chart tab (branch feat/insider-tracker)

Owner, Saturday, December 12, 2026, 6:40 PM ET: "make an insider buy and sell tracker for chart tab. So any stock we
look up, it's going to be able to show when insiders were buying and selling and with the most accurate data."
His answers to the follow-up questions, the same evening:
- Data source: SEC EDGAR Form 4 (the official filings, free). A source outside Schwab, approved on Dec 12, 2026 for
  insider filings only (AGENTS.md records it; Schwab stays the only source for every other equity and option figure).
- Labels: the SEC's own words for each transaction: "Purchase" (code P) and "Sale" (code S), with grants, option
  exercises, tax withholding, gifts and the other codes labelled by what they are. This is an approved exception to
  the house rule against the words buy and sell; it describes what insiders filed and is never advice. The words
  "buy", "sell", "take" and "will" appear nowhere else in the UI or the AI text.

Built:
- Server: `server/secEdgar.ts` (the reader), `server/secForm4.ts` (the parser, no XML package), `server/insiderStore.ts`
  (SQLite cache), `server/insiderRoute.ts` (GET /api/insiders?symbol=&months=12|24), `server/insiderSample.ts` (the
  sample edition). Ticker to CIK from sec.gov/files/company_tickers.json (kept a day); the issuer's filings list from
  data.sec.gov/submissions/CIK##########.json (15 minutes; older submissions files read when 24 months need them);
  each Form 4 and 4/A XML from the filing folder, parsed for the reporting owner and relationship, every
  non-derivative row (date, code, shares, price, acquired or disposed, owned after, direct or indirect), derivative
  rows summarised, the Rule 10b5-1 box (aff10b5One: checked, not checked, or not on the form), footnotes, the filing
  date, the accession and a link to the filing on sec.gov. A 4/A replaces the Form 4 it amends (same owner, filed on
  its date of original submission) and the card says so. Parsed filings are kept by accession for good in SQLite.
- SEC fair access: every request carries the declared User-Agent from env `SEC_USER_AGENT` (else `BATCAVE_SEC_USER_AGENT`,
  the news feeds' variable), through one queue of at
  most 10 requests a second shared by every sec.gov request the server makes (the news feeds' SEC reads go through it
  too). Without the variable the server calls nothing and the card reads "SEC contact not set; insider filings not
  read". No email is written in the code.
- States kept apart: not connected (no contact), not read (the request failed, with its reason), none (no Form 4 in
  the window, a real empty), not a filer (ETF, index, crypto, fund or foreign issuer, or a symbol the SEC does not
  list), partial (some filings not parsed, with the count), reading (a long read still running; the page asks again).
  A missing or zero price (grants, gifts) is n/a, never $0.
- Chart tab: one card, "Insider filings (SEC Form 4)", under the chart for any ticker: the read ("Last 12 months:
  4 purchases ($1.7M, n=4) · 4 sales ($38.0M, n=4) · last filed Dec 9, 2026"), the read time, a state chip, the
  10b5-1 share of sales, an amendment chip; "Show 24 months". Its Details hold the rows (traded, filed, name and role,
  code word, shares, price, value, owned after, 10b5-1, link; largest value first), the source and window, the
  other codes, amendments, derivative rows and footnotes in the filer's words. Copy for AI on the Chart tab holds the
  card with every row. The rows table scrolls sideways in its own box at 390 px; controls are 44 px.
- The existing Lightweight chart (the tab's default engine) carries the P and S trade dates as markers: one quiet
  colour each, told apart by shape and letter (circle P below the bar, square S above it), sized by dollar value;
  hover or tap shows who, the code, shares, price and the filing date. The SVG and TradingView engines show the card only.
- Tests: tests/quant/insider-filings.test.ts on written fixtures (server/fixtures/sec: Form 4 XML in the SEC format
  with P, S, M, A, F and G, a 4/A, the 10b5-1 box and footnotes; a submissions JSON; made-up names). No live SEC in
  tests or CI. The sample edition serves the same fixtures for any stock, labelled "sample filings". CI Part C4
  (shard phone-chart) checks the card's words in every state at 390 px, the table, Copy for AI and the markers.

Independent review of #354 (not clear, 4 must-fix), fixed the same night:
- Limits: every SEC reply is read through a byte counter and abandoned past 2 MB (XML) or 16 MB (JSON), with a
  declared length over the cap refused unread; a tag over 4,096 characters stops the XML reader at once, and
  attributes are scanned in one pass (a 40,000-character tag took 2.4 s before).
- SEC values checked before any URL: CIK 1 to 10 digits, accession `##########-##-######`, document name one or two
  plain path parts with no `..`. Entries that fail are dropped (ticker list and submissions alike).
- Amendments: among same-owner filings from the 4/A's date of original submission, the one with its period of
  report; when that is not exactly one, none is replaced and Details says "original not identified".
- A read over the 600-filing cap is cut at a filing date, and the headline opens "Since <date>:" (the first trade date
  covered in full) instead of "Last 12 months:"; Details carries the coverage note.
- Also: `BATCAVE_SEC_USER_AGENT` accepted when `SEC_USER_AGENT` is unset; older submissions files read only as far
  back as the window needs, and one that fails gives "partial" with "Since <date>:" rather than "not read"; the
  route keeps at most 200 answers and drops expired ones; an undated derivative row keeps to the window (filing date
  stands in); code X is "In-the-money or at-the-money exercise"; the sample's amendments are cut to the window.
  CI screenshots renamed `29-chart-insiders-*` (#355 uses `28-`).

Needs the owner's step:
- Set `SEC_USER_AGENT` in Railway (Variables), for example `Batcave yourname@yourdomain` with a real contact email.
  Until it is set the card says "SEC contact not set; insider filings not read" and the server makes no SEC request.
  `BATCAVE_SEC_USER_AGENT` (the news feeds' variable) also works when `SEC_USER_AGENT` is not set; either one is enough.
- Then look up a stock on the Chart tab and open a filing link to check one row against sec.gov.
## 2026-12-12, 6:40 PM ET onward: the 0DTE opening re-read on the Models tab (branch feat/odte-opening-reread)

Owner, Saturday, December 12, 2026, 6:40 PM ET: "make the models tab able to update put and call wall for 0DTE. So
like when we open up at 9:30, say it's 9:35 to maybe 10 o'clock in the morning Eastern, like our pivots and our levels
will be readjusted per supply demand and the gamma levels around the map plus the VIX where it's at with yields, bonds,
and all of that." His answers: cadence, re-read every 5 minutes from 9:35 to 10:00 AM ET, then lock the 10:00 map for
the day; after 10:00 it moves again only if a wall moves a lot, with that threshold set by hand, named and shown.
Inputs: the live 0DTE option chain (gamma by strike, call wall, put wall, turning point); supply and demand from flow
(volume and premium at strikes since the open, from the existing flow and tracker code); VIX; the 10-year yield via
Schwab ($TNX, read the way the VIX is). Schwab is the only source; no new outside sources.

Built:
- Rules, one file, versioned: shared/openingReadRules.ts (version "1 (2026-12-12)"). Each rule is written out in plain
  words and shown in the card's Details and its Copy for AI text. All numbers hand-set, none fitted:
  - Levels: ceiling (the call wall), floor (the put wall), turning point and magnet are the 0DTE map's own
    (shared/odteMap.ts from server/odteForward.ts, the same chain gamma as Heatseeker and the Signals card), held the
    way /api/odte/map holds them. The re-read never moves or recomputes them.
  - Marks: 9:35, 9:40, 9:45, 9:50, 9:55, 10:00 AM ET on trading days (half days too; none on holidays or weekends); a
    mark not read within 4 minutes is missed and said so. The pre-market map is kept every 5 minutes from 9:00 to 9:29.
  - Lock: the 10:00 read is the day's map; when 10:00 was not read the last good read before it is locked, and said.
  - Wall-move threshold (after the lock): the larger of 2 strikes and 0.3% of the price at the lock (about 21 points at
    7,000). The map is read every 5 minutes to the close and is shown as moved only past it; the moved read is then
    the map compared with.
  - Ceiling contested: put volume since the open at the ceiling's strike at least 1 times its call volume there and at
    least 1,000 contracts. Floor contested: the same with calls at the floor.
  - Flow level: the strike within 2% of the price with the most premium since the open in today's expiry (calls plus
    puts, volume times last price times 100, the flow code's measure), named at $1,000,000 or more and 10% or more of
    the premium within that band.
  - VIX up or down 1 point or more since the prior close: "wider ranges" / "narrower ranges". 10-year up or down 5 bp
    or more: "rates rising" / "rates falling". Context only; a quote older than 15 minutes is "not current" and raises
    no flag. $TNX is read by range (see the review below; the units are not confirmed live).
  - Stale: the chain older than 5 minutes when read, or re-served after a failed refresh; in the window, no read for 11
    minutes.
  - No score: flags are context beside the levels; nothing is weighted, added or turned into odds.
- Server: server/openingRead.ts takes each read on a 30-second clock (pre-market slots, the six marks, the checks after
  the lock), from the same forward and the same cached chain (no extra Schwab request for the chain), plus Schwab's
  $VIX and $TNX quotes with their quote times. Every read is kept in SQLite, table odte_opening_reads (one row per day,
  symbol, kind, mark: read time, state, reason, stale, levels, flags, inputs, rules version; the first read of a slot
  stands). The demo edition keeps them in memory only. GET /api/models/opening-read serves the card's state.
- Record: the locked levels of each kept day are graded by the option-level record's touch rule against the stored
  1-minute bars (shared/optionLevelRecord.ts optionLevelPart). The card says "In testing · n=<touches>" until that
  record has touches; no accuracy is claimed.
- Models tab, Today view (SPX): client/src/components/models/OpeningReadCard.tsx, above the chart, in the straight-alpha
  pattern (CardDetails, Copy for AI on the Models tab, readAtText). States, kept apart: market closed or no session
  (pre-market map only), before 9:35, "Opening re-read 9:45 AM ET (3 of 6)", "Locked 10:00 AM ET" (with the threshold),
  "Wall moved after lock 10:40 AM ET", chain not read (with the reason; the last good read stays on screen), VIX or
  10-year not read (levels shown, "VIX not read"), stale. One line against the pre-market map ("Since pre-market:
  ceiling 7,350 → 7,375, floor unchanged"). The chart's ceiling, floor and turning point move to the re-read's
  (shared/openingRead.ts applyOpeningRead) from 9:35; after 10:00 the Models chart keeps the locked map while the
  Signals card and Heatseeker show the live map (said in the Details).
- Words on the card: at most 37 in the worst case of any state (40 allowed), tested per state in
  tests/quant/opening-read.test.ts and measured in CI (phone scan Part D, shard phone-models-reread) on the sample
  reply and on the demo edition's fixed example of each state (/api/models/opening-read?demoState=..., demo only).

Tests: tests/quant/opening-read.test.ts (schedule with the December 24 half day, Christmas and weekends; each rule at
its edges; the threshold; every state; the persistence shape on an in-memory database; no hidden score; the words;
the chart; a read built from the demo chain gives the map's own levels). Full quant suite: the 4 known failures only.

Independent review of PR #355 (2026-12-12, evening): NOT CLEAR, one must-fix. Fixed the same evening:
- MUST: the Models header line, the "model's own count" tags and the lead banner's read time still described the
  served build after the re-read took over. While the re-read is in charge the header now reads "Ceiling, floor and
  turning point are the 0DTE opening re-read's, read at 9:45 AM ET." (re-reading), "..., locked at 10:00 AM ET; the
  Signals card shows the live map and can differ." (locked; "locked at 9:55 AM ET (10:00 AM not read)" on the
  fallback) and "..., read at 10:40 AM ET, after a wall moved past the threshold from the 10:00 AM ET lock; the Signals
  card shows the live map and can differ." (moved). The three replaced levels are no longer tagged as the model's own
  (shared/openingRead.ts openingLevelSource); a level the re-read did not read keeps its tag and is named in the line.
  The lead banner's levels time is the re-read's.
- A failed attempt no longer loses the mark: a mark counts as taken only when read, a later good read within the
  4-minute grace replaces the failed row (tested: a 429 at 9:35:00, then a good read at 9:36).
- The after-lock rule says a wall that appears or disappears counts as moved.
- A VIX or 10-year quote with no time shows "time not stated" and raises no flag.
- $TNX by range: above 0 to 15 the yield, above 15 to 150 ten times the yield, anything else not read (written in the
  rule; still unconfirmed live, confirmed: false).
- The record's Details give the real reason when it cannot be read on the personal edition.
- Supply and demand not read shows a "flow not read" chip on the card.
- Merged main with #353 (Outlook, Part C3): the re-read's screenshots are now SCAN_OUT/28-models-reread-*.

Can only be checked in session (first: Monday, December 14, 2026, 9:35 to 10:00 AM ET, and the hour after):
- The six reads are taken on time and kept (the server log prints "[opening-read] mark 575 ..." and so on), and the
  card counts 1 of 6 to 6 of 6, then locks at 10:00.
- Whether Schwab answers $TNX at all, and in which units (yield or ten times the yield): the 10-year line says "not
  read" with the reason when it does not. The VIX and 10-year quote times on the card.
- Volume and premium since the open at the walls on a live chain (the demo chain's volumes are sample numbers), and
  how often "contested" and "flow level" fire at the hand-set floors.
- Whether the walls move past the 21-point threshold after 10:00 on a normal day, or too often to be useful.
- The chart moving to the re-read's levels while the Signals card shows the live map after the lock.
- Not seen in a browser outside CI's demo-edition screenshots.

## 2026-12-07, 9:12 PM ET onward: the Models tab as nested horizons (branch feat/models-fractal)

Owner, Monday, December 7, 2026, 9:12 PM ET: "can we make models tab more into a fractal of each price projection
using defined areas and pivots to calculate a more precise visual for our path". His answers: nested horizons on
one chart; a path that goes off pivots to the downside area, middle range and upside area; every level readable on
any screen; show how each level is found. 9:20 PM: the look of a long-run log chart (sideways boxes, trend arrows,
turn markers, few large labels), "just bounce them off pivots, make it readable", and a new outermost zoom of years
and decades. Scope: SPX first (SPY works through the same code; stocks and BTC are not wired).

Built:
- One chart, zoomed by the view taps (Today, Week, Month, 3M, Years). Right of NOW, one band per horizon in
  labelled steps (hours, sessions, weeks, months; not to time scale, said on the chart); each horizon's priced range
  as an envelope opening from the price to its date, tagged "Week to Fri 12/11: 7,140 to 7,260". 3M draws all four.
  Envelopes come through one data interface (shared/modelFractal.ts EnvelopeSet: source, label, ranges, inTesting,
  secondary) so the physics engine's ranges (feat/physics-engine) can be drawn beside them as a secondary, "in
  testing" set without changing the chart.
- Range boxes (hollow, hatched, dashed) in the zoomed band: each step's own priced swing from the expiry on its
  date (Schwab chain, at-the-money straddle), else scaled from the nearest expiry by the square root of trading
  time and marked "scaled". Centred on the price. Labelled "Projected ranges from option prices, not prices."
- Real candles left of NOW: 30-minute today, sessions, weeks or months.
- Routes as bold faded arrows that turn only at named levels (option levels, floor pivots, recent highs and lows,
  unusual-volume areas) and end at the priced move with the odds already used; the middle range is a shaded box
  between the nearest level above and below, with the odds of a close inside it that option prices imply (since
  the review below: from the CDF grid /api/models publishes beside each view's own odds). Labelled "Routes through the model's levels, not a
  forecast." Route rules hand-set: stops a quarter of the move apart, at most three (shared/modelFractal.ts).
- New levels: classic floor pivots P, R1, S1, R2, S2 of the prior day, week or month (shared/floorPivots.ts; a
  period with a missing session forms none), recent highs and lows, unusual-volume areas (SPY's, converted to SPX
  at each day's close ratio since the review below; what was used is printed).
- Years zoom: Schwab's 20-year daily window, log axis, sideways stretches (closing high not passed for 3 years or
  more) as red boxes, legs as green arrows, falls of 20% or more as markers; counts carry n and the first date;
  no comparison of the current leg with past ones (shared/priceRegimes.ts, rules hand-set, version 1).
- "How these levels are found" panel (shared/levelDerivation.ts): inputs, rule, hand-set numbers (read from
  shared/modelLevelRules.ts, which server/models.ts now builds its levels with; values unchanged), read time, and
  the record where one is kept (level record for day pivot/R1/S1 and prior highs and lows; option-level record
  for ceiling, floor, turning point; the volume-area record).
- Turn markers from the level record's recent touches on the Today and Week candles (none in the demo edition:
  it keeps no record).

Unchanged: the lead banner, one set of odds, path ends at the priced move (pathEnds version 2), the graded record.
Nothing new is saved or graded: the routes, boxes and envelopes are drawn from figures the tab already had, plus
the new read-only /api/models/fractal and /api/models/history.

Open / not yet seen live:
- Not seen in a browser outside CI's demo-edition screenshots (no local browser in the build session).
- Turn markers only appear where the level record has touches in the visible candles (Today and Week views).
- Week and month pivots, R2 and S2, and the 20-session high and low have no record yet.
- Stocks and BTC: the chart and shared code take any symbol's bars, chain and levels; not wired.
- The years view reaches as far back as Schwab's 20-year window; older history is not read.

Independent review of PR #344 (2026-12-07, late evening), fixed on 2026-12-08:
- MUST 1, wrong prior period after the close and at weekends: "prior" is now counted from the session the chart
  projects (shared/fractalLevels.ts projectedSession = the day band's daySession), never the calendar date. Prior
  day = the trading day before that session and it must have its own bar (an older one is never used; the reason
  names the date); prior week = the Monday-to-Friday week before that session's week; prior month likewise. The
  daily bars are asked up to this evening's close (server/dailyBarsSettled.ts settledEndDateMs); when they still
  lack the session that just closed, its high, low and close are built from its 5-minute bars if those cover the
  whole session, and the chart says so. Tested: Monday 9 PM, Friday 9 PM, Saturday, Sunday, month-end evening,
  the January 18, 2027 holiday Monday, in-session, a partial session, a 1:00 PM half day.
- MUST 2, SPX/SPY ratio from a live quote that included SPY's after-hours trades: each area now converts at its
  own days' ratio from the two regular-session closes (SPX and SPY daily bars); a session not yet in the daily bars
  uses the two 5-minute bars ending at the same time (printed). An area built across days with different ratios
  (an ex-dividend day) covers each day's conversion. The line printed says "converted to SPX points at each day's
  SPX/SPY close ratio" with the range of ratios used. No live quote, no fixed 10.
- MUST 3, middle-range odds from a second chain read and fit: /api/models now publishes audit.impliedCdfGrid
  (P(close <= k) from the same accepted distribution its odds are graded from, the bull and bear targets as exact
  points, only when the odds are option-priced); the box reads its odds from that grid and never above the base
  odds shown (tested over 2,000 random boxes); with no accepted distribution it says "close odds not read". The
  fractal route no longer reads a distribution.
- SHOULD: routes and the middle range use every level drawn (not the ones the gutter has room to name), so they
  are the same on every screen, and the gutter names their levels first; an unusual-volume area is turned at its
  edge nearest the price; envelopes are engine-ready (anchor, lo and hi interpolated separately, end bar placed by
  its date, coverage printed: about 68% for one expected move, 80% for a 10th-90th percentile set; a secondary set
  is clipped and not fitted into the price axis); words fixed in "How these levels are found" (the legend, not
  the tag, says "estimate from the VIX"; far levels are the largest by absolute value; max pain tests listed
  strikes only; a half day counts as a whole session, also said under the chart); full dates in the record line;
  the years line keeps each stretch's low and high (March 23, 2020 stays on it); the fractal reply is polled with
  livePoll (60 seconds in the session, 5 minutes outside); phones keep at least 60% of the plot right of NOW, draw
  only the zoomed envelope and the one inside it (the rest listed), and separate arrowheads where two routes turn
  at one spot (CI fails on two route arrowheads closer than 12 px, and on a phone plot under 60% right of NOW).
- Performance (local Chrome harness, synthetic 3-month data, median of 60 ticks): a price tick re-rendered the
  3-month chart in about 23 ms before and about 2 to 3 ms after; the first drawing with the per-step ranges took
  about 70 ms before and about 15 ms after. Each date's session times are now worked out once (periodRanges about
  69 ms to about 5 ms per call in Node; the 52 envelope points about 40 ms to about 3.5 ms), the envelope outlines
  and routes are kept per reply, and the level list and touches are stable between ticks.

Re-review of PR #344 at 38d24b2b (2026-12-08): the three must-fixes above verified. Then fixed:
- MUST: a session built from 5-minute bars needs every bar, from the one starting 9:30 AM to the one ending at the
  close (1:00 PM on a half day); otherwise the chart says which bars are missing and treats the session as
  missing (the reviewer's probes, 9:35 AM to 3:50 PM and an 11:00 AM to 1:00 PM gap, are tests).
- The odds are dated to the expiry they are priced to (audit.impliedCdfGrid / impliedDistribution expiry) when it
  differs from the chart's last date ("16% implied for Fri 3/12"; the middle range "on Fri 3/12").
- Every route turn is labelled with its level: wide, "WEEK R1 7,480 · +1.5%"; phone, the level's name at the
  turn; a label with no room is named in the legend's list of turns.
- The middle-range odds are checked against the unrounded base F(bull) - F(bear) from the same grid; only the
  display rounding is allowed for, and any excess above 1e-6 is flagged (console warning, data-odds-excess, legend).
- The phone scan fails when the tapped view is not the one drawn.
- Left for the owner: the reviewer's phone-width note (layout unchanged).

Independent review of PR #344 at ebb6e151 (2026-12-08): the logic fixes confirmed; the new on-chart text had
visible regressions in CI's screenshots. Fixed:
- MUST: the wide gutter cut the odds off at 1232 and 768 px ("+0.3% by Tue 12/8 · 39% implied f..."). The change
  and the odds are now two lines ("+0.3% by Tue 12/8", then "39% implied for Wed 12/9"), and every path-end line
  is wrapped to the gutter at every width. The phone scan measures every line of gutter text (path ends, PRICE,
  levels) against the chart block, the window and any clipping box, at every width it scans (gutterOut).
- MUST: the legend lines gave the odds without their date. With the odds' expiry set, each says "a close at or
  above it on Wed 12/9 (the expiry those prices are for)" (likewise "at or below" and "between"); hand-set odds
  name no expiry (shared/modelChartWords.ts pathOddsSentence, tested).
- MUST: turn labels sat on arrowheads and on the base route. Labels now avoid every route point after the first
  (14 px box), each arrowhead's own triangle and points every 4 px along each leg (shared/modelFractal.ts
  routeObstacles); the middle-range label avoids the same. A label with no clear spot is named in the "Turns:"
  list. The phone scan counts labels over an arrowhead or a leg, sampled every 1 px from the drawn marker, and
  fails above 0 (routeHits). The no-op `(phone ? plotR : plotR)` is gone.
- SHOULD: one bar per 5-minute slot when a session is built from 5-minute bars; two bars in one slot that disagree
  leave the session gapped and said (the reviewer's probe, a duplicate with a high of 9999, is a test).
- SHOULD: the middle range is also flagged (console warning, data-odds-excess "shown+N", legend clause) when it
  prints 2 or more points above the base odds shown, even when the grid check passes.
- SHOULD: the scan reads the view and the measurement in one page read.
- SHOULD: one name for areas: a turn at an area's edge is "UNUSUAL-VOLUME AREA LOW EDGE" (or HIGH), the gutter's own
  tag; "How these levels are found" says "unusual-volume areas". On a phone that name is wider than most clear
  spots, so it is more often named in the "Turns:" list than on the chart.

## ON HOLD from 2026-12-01, 3:41 PM ET: the owner's direction, and the plan that replaces the order below

Owner, 3:35 to 3:43 PM ET: a friend asked of the gamma map "show me this information is useful and give me a
prediction". The owner: the terminal should compile it for the user. On the Chart tab, for the loaded ticker,
pair the gamma map's levels with chart levels (the 4-hour timeframe weighted above shorter ones) and chart
patterns; add the PDF Bloomberg derives from option prices for where price finishes; use the SPX model as the
backdrop; the ticker's own performance, Regime-style; the VIX (this week or next); earnings and news, and
which dates the open interest is loaded into. Signals stock research finds nothing for SNDK (a bounded
list) and duplicates the Chart tab: no tab should do another's job. "Whatever we were previously working on,
just put that on hold until we can figure this out, but also keep track of what we're doing."

**The list below is on hold.** Still running because they only read: the 4:25 PM read of how the first
morning levels were graded; measuring the Signals trim (#253).

**The ticker read (TR), after an independent survey and scope check:**

| ID | What | Status |
|---|---|---|
| TR1 (done, #255) | The options market's own distribution for the ticker's weekly expiry (`shared/impliedClose.ts`, used today for SPX same-day only and never graded): the middle 50% and 80% of where it finishes, and the chance of finishing above or below a named level. Labelled the market's pricing, not our forecast. Logged at the first in-session read and graded at expiry: "the 80% range held N of M". The priced move from the straddle is the fallback when the quotes are too thin, said as such. No new Schwab request: the chain is already read. | Building first |
| TR2 (done, #257; play card #259) | The read block at the top of the Chart tab's one-ticker area, composed from what the tab already fetches: TR1's range; regime and turning point; levels each way from the option map and the daily chart, each tagged with its source and ordered by distance ("nearer", never "must break"); the ticker against SPY today, over 5 and over 20 sessions, as numbers; which side of its turning point SPX is on; VIX and VIX9D in one clause; next earnings and today's releases. No score, no lean. | After TR1 |
| TR3 | The lean: a few stated rules, each shown as its own vote with its own record of agreeing with the next close. Never added up into a score or a confidence until the combination itself has a record. Its own table or version tag, apart from the tone-only lean of #238. | After TR2 |
| TR4 | 4-hour levels (swing highs and lows) with a first-touch record like the SPX option levels'. Needs minute history: the costliest addition in requests; history depth from Schwab not yet verified. | After TR3 |
| TR5 | Fold, so the Chart tab (4.9 screens) does not grow: the read block replaces the Outlook card's verdict and scenarios (news detail behind a tap); the projection cone behind a tap; the three desk cards closed below the block. | With TR2 |
| TR6 | Signals stock research: remove it, or make it a search box that opens the ticker on the Chart tab. | Owner decision |

Not to be reused: the 0 to 100 "stack health" score in `server/mtfStack.ts` (hand-set bands), and the Outlook
card's dropped positioning score.

## 2026-12-07, 9:40 PM ET: the price physics engine, first build (SPX), in testing

Owner, 9:18 PM ET: "lets run it with physics spec ... we need A1 calcs and logic". Built from
`docs/PHYSICS_ENGINE_SPEC.md` (PR #331, head 8e201e7c, section 8 included), applied to SPX first. Branch
`feat/physics-engine`. The Models chart's main ranges stay option-priced; the engine shows next to them,
tagged "in testing" with its history score, until it beats its baseline on history.

| ID | What | Status |
|---|---|---|
| PE1 | Data: SPX daily bars from Schwab (20, then 15, then 10 years asked; the longest answer kept and its span stated on screen), SPY daily volume for the terrain test. Stored in `engine_daily_bars`. No other source. | Built; the span Schwab actually gives is seen only after deploy (the build sandbox cannot reach Schwab) |
| PE2 | Regime alarm: size CUSUM on the square root of each day's size, allowance 0.5, line 5, robust baseline of 30 to 250 changes, change date from the last zero, provisional "never narrower" rule; outlier days are notes only (the two-outliers restart rule is removed). Measured on 2,000,000 simulated bell-curve days: one false alarm in about 528 days (textbook for plain bell-curve values about 465; measured 460 to 475). The full procedure with estimated baselines: about 1 in 437. Real-SPX rate: printed by the replay. | Built, tested |
| PE3 | Fat-tail ranges: filtered historical simulation, E0 swing size (59 changes), centred (zero drift in log price), 1, 5, 21, 63 sessions, middle 80% and middle half. A variant scaled by the alarm's swing size replaces it only if it scores better by the paired rule. | Built, tested |
| PE4 | Touch odds: mirror rule (touch = 2 x finish, -a for lower levels) against the history count of reaching that distance; shown only from a method whose buckets pass; none at 3 months. | Built, tested |
| PE5 | Terrain: eta stays 0 unless the slope passes the adjustment rule (Newey-West and block bootstrap, both halves, t of at least 3 either way) AND the 1-day score beats eta 0. Found while building: without controls for the 5 and 20-day swing size the test passed on simulated prices whose volume had no effect; controls added; the placebo now fails on five 20-year seeds and the 10-year test series. | Built; expected to stay 0 |
| PE6 | History replay gate, pass rule stated in `shared/replayGate.ts` before any run; summary saved to `engine_replay`; about 3.2 s of work for ten years of bars (6.6 s for twenty), in the background after each new bar, never on a request. It pauses between steps (each paired comparison and the terrain test pause inside their bootstrap); loops pause every 50 forecast days (every 2 days in the terrain build). On twenty years, measured on a shared, loaded 2-core build machine over five runs: the slowest step's median 8 ms, the longest single step 11 to 36 ms (other work on the machine included), against 51 to 134 ms before (median 70 ms). The numbers are the same as before, to the last digit. | Built; real results after deploy |
| PE7 | GET /api/models/engine?symbol=SPX, typed by `shared/engineTypes.ts` for the Models chart (feat/models-fractal) to draw later; one row per session per horizon in `engine_forecast_log`, graded from stored bars, no rate under 30. | Built |
| PE8 | Models tab: "Physics engine (in testing)" block after the model view (the chart and its levels), muted until a horizon passes. Once a horizon's last close is in (4:00 PM Eastern, 1:00 PM on an early close) and its bar is not stored yet, its range and odds are hidden: "Today's close is in; the next 1-day range appears once the closing bar is stored." | Built; to be seen live |

Independent review of #343 (2026-12-07, late evening), applied on the same branch: before the first history
test the block says so and shows the server's real state (not started, running, or failed with its reason);
history asks wait 20 minutes and back off after failures, a short full answer counts as complete, the full
re-ask is weekly (Saturday 10:00 AM Eastern), and nothing is asked or replayed from 9:15 to 10:00 AM Eastern
on trading days; the terrain's scored check holds the same recent swing sizes (placebo volume no longer
"wins") and v1 never applies a terrain exponent; the alarm line states the measured full-procedure rate
(about 1 in 415 to 440 on simulated days); no verdict under 20 separate stretches (10 per half) and at least
450 bars before any range; the regime line names the horizons using the alarm's swing size; the history test
pauses every 250 days (longest step about 22 ms on ten simulated years); the block sits after the model
view; while the session trades, 1-day odds are hidden and levels today's range reached are marked, and the
record is saved only between the close and the next open; finish-beyond odds have their own calibration
test and show only when it passes; every figure carries its replayed tries.

Not built in v1 (spec phases 3 to 5 and 7): similar past stretches, the Bayesian grid and sampler, the grid
solver, outside-input adjustments, the mixed-process check. Next: read the first real replay at
/api/models/engine after deploy and record its numbers here.

## 2026-12-06, 6:15 to 7:05 AM ET: more of the list, and what was seen live

| PR | What | State at 7:05 AM ET |
|---|---|---|
| #302 | Models P9: every stock projection saved and graded | live; record reads "nothing graded yet" (first saves Monday from 10:00 AM ET) |
| #306, #309 | Header off-hours label, then a short "off hrs" chip under 1536 px | live; header back to 69 px at 1232 px (the full label had pushed it to 88) |
| #307 | Other tabs: five stretched tables sized to content from 1024 px up; paragraphs stop at 110 characters | live; Heatseeker level map 540 px wide (was 1,148). CI's UX audit caught 25 elements off screen on the smallest phone in the first version: the change is laptop-and-up only |
| #308 | Crypto plan: the graded record for coins like this one | live and seen on FEPE (WATCH): plan headed "If it were bought", size $135, loss limit at -5.2% after a 4.8% round trip, record 203 of 1,330 with a known outcome (15.3%), 5.2% worst case |
| #310 | Models P4: earnings date on the projection and the move options price for it | in CI |

Seen live and fixed in the next PR: the plan's size ($135, the engine's, on an earlier pool read) sat beside
"0.5% of its $26,656" ($133). The size line now quotes the pool the size was worked out on.

A 502 "Application failed to respond" was served for under a minute at 6:55 AM ET while Railway restarted
on a deploy; health answered on the new commit on the next poll. Several merges in a row mean several such
windows. Not fixed: batching merges would cut them.

Next: #310 live on a ticker with a report inside ten sessions; Models P5 to P7; Monday-open checks (section 5).

## 2026-12-06, 4:55 to 6:15 AM ET: the night continued unattended (owner: "fully automated")

Owner direction: keep going through the list without waiting; merge on reviewer-clean and CI green; nothing
on Railway, no Schwab sign-in, nothing irreversible without him.

| PR | What | State at 6:15 AM ET |
|---|---|---|
| #298, #299 | Reading column and content-sized tables on the Chart tab; the night's docs | live |
| #300 | Unusual-volume areas as levels: 0.1% steps, 0.6% wide at most, 0.6% clear on each side, dollars placed by one-minute bars, "+$X just around it" on each row | live; SPY read: four areas of about 4 points, 59% of the unusual dollars listed |
| #301 | Header says when the SPY price is an outside-hours trade, with the regular close | live; the long label wrapped to three lines at 1232 px, shortened in the next PR |
| #303 | Areas record: saved after the close, graded on the next visit, beside a control band; compared same side against same side | live; first grades after Monday's close |
| #304 | Crypto plan with nothing typed in (size, 10% loss limit after costs, exit, warnings, summary) | live, not seen: no coin was listed at 6:05 AM ET (desk risk on) |
| #305 | Ticker read: Copy image / Save image | live; buttons present, not clicked |
| #302 | Models P9: every stock projection saved and graded (same-day close, 5th close, 10th close) | in CI after a merge with main |

Reviewer findings worth keeping (all fixed before merge):
- A control for a level must be compared on the same side of the price. An area against its own mirror
  favours the area whenever price drifts, because areas form where price has been.
- A grade must use closed sessions only, and only bars that start on the first session after the save.
- Daily saves of 5- and 10-session bands overlap: judge the sizing on rows divided by the horizon.
- The projection counts the session it is made in as the first, so "1 session out" is that day's close.
- A plan on a coin the desk has not cleared must open by saying so.

For the owner: the Crypto rule book caps a position at 0.5% of the pool, at most $400, so the "$1,000 in"
example is always cut to the cap. Raising it is a rule change and was left alone.

Next: read #302 and the Crypto plan live when a coin is listed; the narrower layout on the other tabs;
Models P4 to P7; the odds line on each Crypto card.

## Night of 2026-12-05 to 12-06: what shipped, what was found, what is next

Workspace note: the build container was replaced. The repository is at `/home/claude/pulse-market-sentiment`
with one worktree per branch; `npm ci` fails there and package installs are refused, so there is no local
type check and CI is the only one. CI runs only on `main` and `feat/**` branches (a `fix/` branch gets no
run), and its report is pushed to the `ci-reports-quant` branch.

| PR | What | State |
|---|---|---|
| #288 to #290 | Crypto tiers and profile table; stock projection on Models (P1 to P3) | live |
| #291 | Option-activity collector: full chain of SPY, $SPX, QQQ every 5 minutes, to 400 days, widest strike band; bid/ask kept per step; next-session open interest (`contract_oi_next`) | live, first collection Monday 12-07 |
| #293 | Gamma map: Copy image / Save image (drawn on a canvas from the card's data); laptop scale 15px; the market strip pinned only at 900 px of height | live |
| #294 | Crypto: listed coins get their top-10 holder read first, retried in 2 minutes; a late read is written to the signal row and counted only if read within 15 minutes and before the peak | live |
| #295 | Unusual-volume areas on the Chart tab (`shared/volumeAreas.ts`), with dates, marked on the copied gamma map | live |
| #296 | Flow audit fixes (below) | live |
| #297 | Dates in full (`shared/fullDate.ts`) | merged |
| #298 | Reading column of 1120 px on the Chart tab; gamma map and areas ladder sized to content; page capped at 1440 px | in CI |

Found, with numbers:
- Crypto profile (live, 12-06 1:50 AM ET): 4,519 graded first signals, 245 winners of 1,618 with a known
  outcome. Attention marks do not separate winners. Two weak separators only: site score (17.8% against
  13.1%) and a low upper-wick share on the early tape (22.8% against 13.4%, n=279). Top-10 holders and the
  launch bundle were recorded on no coin with a known outcome, which is what #294 addresses for holders.
  The launch bundle is still unrecorded.
- Flow audit (owner: "make sure all calcs ... calculated correctly"). Right: off-exchange levels, the
  per-contract unusual list. Wrong, all in the flow scan: a one-cent slack filed a trade at the bid of a
  one-cent-wide market as "at the ask" (scan tag and the alert path's `sideOfPrint`); open interest 0
  before posting read as a new strike; the 15-day sum taken after a 200-row cut; an unknown quote printed
  as "the middle". The side rule is now `shared/flowTag.ts`: on the edge, or within a fifth of the spread
  (at most a cent) and nearer to it. Expect fewer "at the ask" tags and fewer whale alerts; the graded
  whale record mixes the old and new rule from 12-06.
- The owner compared "590 call expires 01/08" with thinkorswim's December 8 chain. The contract was the
  January 8, 2027 one. Expirations now print in full with days out, and each row shows the option price.
- Unusual-volume areas on real SPY bars (12-06, 3:55 AM ET): 744 bars, 32 unusual, $31.4B of $288.1B.
  The two heaviest areas hit the 1.2% width cap and touch, covering most of November 20's range: on a
  trending high-volume day the area is the day's range, too wide to be a level. To tighten before use.
- Measured at 1232x755: the header and strip held 161 px pinned (21%); now 69 px.

Owner directions recorded this night:
- "Unusual volume is how we calculate dark pool areas": price areas from unusual volume. The card says
  what they are not (bar volume is on and off exchange together).
- Not ready to sell under those names: the off-exchange levels are a sample (one trade per quote read);
  the unusual-flow record starts Monday. Redistribution terms (Schwab, OPRA, FINRA) unread.
- The order-flow rebuild framework (bursts, structure matching, confidence score, calendar context,
  next-day open interest, Chart-tab block and Signals picker) stands; #291 is its collection layer.

Not verified: the collector's strike reach on a far SPY expiration (read "Read so far today" Monday);
whether the public Solana RPC answers holder reads; the clipboard path in Safari (the buttons were not
clicked on the owner's machine); the SPY header price against the Chart tab (723.29 at -0.66% against
728.11: most likely the after-hours last with its change from the close, unlabelled; raw fields unread).

Next: merge #298 and read it live; tighten the areas; save and grade areas; Monday-open checks (section 5);
then Models P4 to P9, the Crypto no-input output, and the tab-by-tab list.

## Stock projections on the Models tab: the build list (owner direction, 2026-12-05 evening)

Asked for: a projection for any ticker on the Models tab, in the look of the SPX projection, calculated from the desk's own variables (the path model, VIX, SPX, regime, the stock's basket, notional GEX), with SPX the specialty. Then back to this list.

What the desk's own scorecard said when read live at 8:09 PM ET on 12-05: the SPX direction calls have no demonstrated skill (19% hit over 16 calls, Brier skill -13% against the base rate, 4 sessions; the test it sets itself needs 100). The dealer levels have never been tested on history (no historical chains). The range rests on option prices and is the defensible part. So the stock projection is built on what is sound first, and the direction and path are carried as unproven until graded.

How each stock's projection is calculated, in build order:

| # | Part | Calculation | State |
|---|---|---|---|
| P1 | Width | The stock's own at-the-money implied volatility by expiry, joined in total variance, fat-tailed daily shocks; never VIX imposed on a stock (`server/tickerProjection.ts`, exists) | built, not graded |
| P2 | Market link | Beta of the stock's daily moves to SPY over 60 sessions (with its fit and n). Three paths: the stock if the market finishes at the top, middle or bottom of its own middle half | this change |
| P3 | Levels on the path | Ceiling, floor and turning point from the stock's own gamma map; next chart level up and down | this change (drawn), untested as levels |
| P4 | Earnings and events | The date marked on the path; the priced jump read from the step in implied variance across that expiry | next |
| P5 | Skew | The nearest expiration 3 to 21 days out: the priced chance of finishing below each strike, read from out-of-the-money put and call spreads, gives the 1 in 10 mark on each side by itself (`shared/impliedSides.ts`). Shown as a line with its strike count; no figure when the quotes are uneven or do not reach the marks. The drawn bands are NOT reshaped by it, so the saved record keeps one definition | built as a line 12-06, not seen live on market-hours quotes, not graded |
| P6 | Basket | The same link to the stock's sector fund, beside the market's | next |
| P7 | GEX scaled to the stock | Calls minus puts over calls plus puts, each side summed by itself before any netting (tilt, -100% to +100%; reviewer caught that the first version netted inside each cell and overstated the lean), and net per 1% move as a percent of the stock's average day of trading in dollars, last 20 settled sessions (`shared/gexScale.ts`). Shown as one line with its strike and session counts. The size words use fixed cut-offs (under 1% small, 1 to 5% noticeable, over 5% large; within 15% of zero tilt reads as offset): chosen, not measured. Indexes get the tilt only | built as a line 12-06, not seen live, untested as a signal |
| P8 | Direction | The direction call tilts which path is drawn as the lead; it does not move the bands | after P9 has a record |
| P9 | Grade | Every projection saved at the first read of a session; after 1, 5 and 10 sessions: did the close land inside the middle half and the middle 80%, and which path was nearest. Coverage table per ticker and for all | with P2 |

How it is shown: one chart per ticker in the SPX projection's look (the three paths, the bands shaded behind them, level lines labelled at the right edge, the earnings date marked); one sentence over it; three figures under it (the week's range, the path if the market is strong, the path if it is weak); the record line. Detail behind a tap.

Not claimed anywhere on it: that a path is a forecast. Each path is conditional ("if the market finishes ..."), and the record says how often the bands held.

## Master build resumed: 2026-12-05, 6:30 PM ET

Seen live at the pulse address (6:15 to 6:27 PM ET): the Chart tab's summary tiles and closed workups (#285, #286) on SNDK and SPY at 1280 and 390 wide; the ticker section went from 5,638 to 3,671 px. The Trade Desk tab is 1,629 px and reads in order.

X3 (one regime label), first step, #287: the top strip said "No clear setup" while the Trade Desk line said "Strong trend regime now". They are two measures (the strip: VIX curve and 30-day hedging by fixed rules; the tab lines: a scored trend-or-chop read of option positioning). Every tab line now names the second one "trend-or-chop model: ..." and the Trade Desk line says it is a separate model from the strip's (both look at the VIX curve, so not a different measure). Still open under X3: Regime and Edge Lab carry their own labels; not yet read live.

Also in #287: the level board no longer says a number twice ("SPX 7,297 is at 7,297"); a tile figure that rounds to zero prints 0.0, not -0.0; the fifth tile spans the row on a phone.

Not checked: the Trade Desk brief's RECORD section (needs a brief built in a regular session).

## Where the site runs: corrected 2026-12-04, 11:05 PM ET

The owner uses `pleasant-reprieve-pulse.up.railway.app`. Until 8:12 PM ET on 12-04 that address was the Railway environment "Pulse", which had no branch connected and had sat on the build of 2026-11-23 (#153) for eleven days, while every merge went to a second environment, "production" (`pleasant-reprieve-production-0b71`), that the owner was not looking at. Every "I don't see it" from 11-23 to 12-04 has this cause. The build session had been verifying on the wrong address throughout.

Done on the owner's instruction: Pulse connected to `main` with automatic deploys (8:12 PM ET); "production" deleted (10:58 PM ET; about a week of saved ranges, plans and calls went with it). One environment remains. Live address for every check from here on: `pleasant-reprieve-pulse.up.railway.app`. Its health page gives the running commit; compare it with `main` before reporting anything as live.

Seen on live data at the pulse address, 12-04: SNDK 8:20 PM ET "leans up: a slight lean (59 of 100)", grade B, 11 of 14 inputs read, $VIX3M and $VVIX both read, sector SMH, charm, vanna and the gamma regime rows filled; "What options cost here" 14.8% by Dec 11, exceeded in 94 of 252 five-session stretches. SPY 11:04 PM ET "No clear lean (49 of 100)"; options priced large (2.3%, exceeded in 46 of 252).

Seen broken: just after a restart the feed allowance (100 a minute) was spent and every ticker card stayed empty for five minutes. #281 makes a card ask again in 25 to 40 s, six times at most; not yet watched working after a restart.

Railway usage at 10:57 PM ET, with two environments running: $17.57 this period, $22.37 estimated; memory $11.82 of it. Not yet re-read with one environment.

Not measured yet on this copy: the saved record of calls and triggers (first saves at the 12-07 open), the request breakdown, the sign-in countdown (accurate only after the next sign-in).

## The ticker read: update, 2026-12-04, 10:30 AM ET

Merged since the last update: #278 (sector and volatility votes, the plain-first layout, the Schwab sign-in countdown fix), #279 ("What options cost here": the at-the-money call and put to this week's expiry against how often the ticker moved more than that in the past year).

The disconnect of 12-03 has a likely cause in the code: every access-token refresh restarted the seven-day countdown, so the panel read 6 days 23 hours until the sign-in ran out. Fixed in #278; the countdown is accurate from the next sign-in.

In this change (rules version 3; the saved record starts again):
- Gamma regime, no vote of its own: the gamma map's net over gross. Net long takes weight off trend, momentum and RSI (up to half at a full reading); net short adds to it.
- Charm vote: dealers' delta falling over the next day in the model has them buying (up); rising, selling.
- Vanna vote: net vanna times the direction of the fear gauge today (falling volatility with positive vanna has dealers buying).
- All three rest on the map's own model (dealers long every call, short every put). The card says "in the model" on each, and the two votes carry 4% and 3% of the weight. None can be counted in the ten-year history (no past option chains), so only the saved record will show whether they help.

Not verified: nothing since #275 has been read on live data. Schwab was still disconnected at 7:51 PM ET on 12-03, and no browser was reachable from the build session on the morning of 12-04.

Still not voting: option flow and option pricing.

## The ticker read: update, 2026-12-03, 5:15 PM ET

Owner direction changed today (2:33 PM and 2:54 PM ET): the ticker read is to give a graded direction call, built the way an options specialist would weigh it (volume, RSI, the gamma map, charm, vanna, SPX flows, then VIX, VVIX and the sector), "it doesn't matter if you're right or wrong, it just matters that we're using a system". This reverses the earlier "no score, no direction" rule on the ticker read. Two things are kept: the score is labelled as not a probability, and every call is saved and graded. Also asked (2:57 PM): fewer Schwab requests and less Railway usage. The owner is away and left the choices to the build.

Merged: #274 (direction call: votes, score 0 to 100, grade, saved and graded against the next session's close), #275 (the background option scanner reads each watchlist name every two minutes instead of every minute; one range build a minute per ticker), #276 (history: the close-based votes run over ten years of the ticker's own sessions, counted beside every day's count), #277 (Trade Desk brief: targets must lie beyond the entry; no new entry after the brief's own cutoff).

In this change (rules version 2, so the saved record starts again and is never read across the two rule sets):
- Sector vote: the ticker's sector fund against SPY over 5 sessions (list in shared/sectorFund.ts; a ticker not on it has no sector vote and the card says so).
- Market volatility vote: the 30-day fear gauge against its three-month reading. One request every five minutes serves every ticker.
- Grade held at B while the volatility market is stressed (30-day above three-month, or VVIX 120 or more). Hand-set, said as that on the card.
- History: the sector fund and the three-month gauge join the past calls when their histories load; the count is also given for sessions when the fear gauge closed in today's band (under 16, 16 to 24, 24 or more).

Measured on the live site today:
- Feed requests (settings panel, 2:58 PM ET, before #275): 67 of the 100-a-minute allowance in use, 38 to 40 of them background work with no page open; a ticker view costs about 15.
- 3:56 PM ET: SNDK "Leans up: 66 of 100, grade B"; SPY "No lean: 57".
- Trade Desk brief of about 3:48 PM ET (long from a tag of the put wall 7394, cutoff 3:45 PM): the low after the brief was 7394.42, so the trigger never touched; price then rose to 7406. The idea was right and the brief could not have been taken as written: it was issued after its own cutoff, and one target sat below the entry. Both defects are what #277 fixes.

Not verified, and why: Schwab disconnected at about 4:31 PM ET ("refresh token expired"; the same panel said 6 days 23 hours left at 2:58 PM). The owner has to sign in again from Settings. Cause not known. More than ten deploys went out today and each runs the old and new server side by side for a short time; whether both refreshing the token can invalidate it is not established. Until the reconnect: #275's effect on the request count, #276 and this change on live data, today's plan grades and call grades are all unread. Whether Schwab serves $VIX3M and $VVIX quotes and ten years of $VIX3M daily bars has not been seen on a live response; if it does not, those votes say "not read".

Next, in order: read all of the above live once Schwab is back; the ticker's own implied volatility against its past year and against realized, and put/call skew; dealer gamma sign, charm and vanna as votes only after their sign conventions are checked; option flow and option pricing votes; the beginner-first layout of the card (one sentence, the dial, three reasons for and one against, what would change it, the rest behind a tap). Feed: the next-largest background reader, and fewer deploys a day (changes batched).

Still open on the Trade Desk picker: save and grade each play; half-day times are hard-coded; three other setup types do not route their targets through the same check.

## The ticker read: update, 2026-12-03, 12:10 PM ET

Merged: #269 (settled daily history held an hour; the flow scan polled every five minutes), #270 (docs), #271 (the range card states the strikes the chain returned for the expiry and how the request was sized), #272 (a range that could not be placed is asked for again after about 75 seconds, at most twice per ticker).

What #271 showed on the live site (11:22 AM ET), which replaces two earlier guesses recorded below:
- SNDK's weekly range DOES place once the chain request is sized from the chain's own volatility (110%) and observed strike step: 40 strikes from 87.50 to 111.88, middle 80% 89.38 to 110.00, with the roughness line (8 points).
- The unplaceable reads were the first request for the ticker after a server restart, sized from the default 25% volatility. Every deploy restarts the server, so every post-deploy check hit that cold request. The "strikes are not listed yet" explanation in the 10:15 AM entry was wrong.
- Lesson: when a fix is aimed at a cause that cannot be seen from the page, the first change is to put the measurement on the page. Two fixes (#266, #267) and one wrong explanation came before the one line that showed it.

Next, in order:
1. The desk's own limit of 100 feed requests a minute still trips: on 2026-12-03 two page loads and two ticker picks inside a minute produced "self-throttle" on the range card. Measure what one page load asks the feed for (the feed layer keeps per-request diagnostics: put the per-minute count and the top request kinds on the Method or settings page), then cut the largest. Known large ones per open ticker, from review: the 90-day flow chain, the 45-day ladder of four segments, the 1D chart poll.
2. Cold start: seed the first chain request for a never-seen ticker from something better than a 25% default (the quote, or a second request at once when the first answer's volatility implies a plan more than 1.5 times wider).
3. Zero-vanna levels on the play card.
4. Split the range record into clean and rough reads; a side-picking rule only from the trigger record; 4-hour levels (TR4).

## The ticker read: update, 2026-12-03, 10:15 AM ET

Merged since the table below, each reviewed independently first:

| # | What | Seen live |
|---|---|---|
| #261 | Play-card targets stay within two average daily ranges of the trigger | Yes (SNDK's 144.91 target gone) |
| #262 | The active-flow line (dollars grouped by what each contract's last trade was; no lean word) | Yes |
| #263 | Signals: stock research replaced by a ticker lookup that opens the Chart tab; the older outlook card closed behind a tap (TR5, TR6) | Yes |
| #264 | The play card's record: plans saved at the first in-session read, graded after the close from 5-minute bars | Yes: 4 of 6 graded plans fired, 0 target first, 0 stop first, 4 neither (too few to read) |
| #265 | Signals: what followed past S&P 500 moves like today's, closed until opened | Yes |
| #266 | Priced range: the strike series leaving least past its ends; the whole chain's refusal reason on the card | Yes |
| #267 | Chain requests learn a ticker's real strike step (SNDK lists 0.625) | Deployed; effect on SNDK not separable from the listing limit below |
| #268 | Priced range accepts quotes up to a 15-point correction and says how rough; read and play cards leave chances out from 10; saved ranges record roughness | Deployed; SNDK read clean (no caveat) on 2026-12-03 |
| #269 | Settled daily history held an hour; flow scan polled every five minutes (the self-throttle was hit live on 2026-12-02) | Merging |

What the live reads settled:
- SNDK's swings are real (chart and cards agree at 67.02 to 144.91 over a month; outside coverage describes a selloff of that size). Not a split artifact.
- SNDK's weekly range still cannot be placed on 2026-12-03: the whole chain reads cleanly, but after a 10% one-day rise the week's quoted strikes stop a few points above the price. Most likely the listing, not the request. The card says so and gives the at-the-money move. Not confirmed against the exchange's listing.
- A saved plan can differ slightly from the card beside it (off-exchange levels move between the two reads). The saved one is graded and the card says so.

Still to do on the read, in order:
1. Confirm #269 cut the feed requests: read `page.requests()` and the settings diagnostics after a few ticker switches. Largest remaining costs per open ticker, by the review: the 90-day flow chain, the 45-day ladder (4 segments, shared), the 1D chart poll.
2. Zero-vanna levels on the play card (a server repricing across spot, as `repricedFlipFromChain` does for gamma).
3. Split the range record into clean and rough reads once rows exist (`implied_ranges.rough`).
4. A rule that picks a side, only from the trigger record once 20 or more plans have fired.
5. TR4: 4-hour levels with a first-touch record.
6. The flow line's wording: the owner has not said whether he wants the short "bullish against bearish" style with the explanation behind a tap.

## The ticker read: where it stands (2026-12-01, 6:40 PM ET)

Built and merged the same evening the hold began, each with an independent review before merge:

| # | What | State |
|---|---|---|
| #255 | TR1: the option-implied range for any ticker's last expiry of the week, the priced chance at each gamma-map level, a saved-then-graded record (`shared/impliedRange.ts`, `server/tickerRange.ts`) | Live. Record: not measured yet (first saves from 9:45 AM ET on 2026-12-02) |
| #256 | What followed past moves like today's: counts over ten years of daily closes, with the any-day comparison and the fear gauge split (`shared/dipStudy.ts`) | Live. Read on SNDK and SPY |
| #257 | TR2: the read. Every level on one list tagged by source, "sources agree", priced chance, the ticker against SPY, earnings (`shared/tickerRead.ts`, `server/tickerContext.ts`) | Live. Read on SNDK and SPY |
| #258 | One ticker for the whole Chart tab (the chart showed SPY over SNDK cards); the range reads unevenly spaced strikes | Live |
| #259 | The play card (owner, 6:01 PM, a friend's desk sheet as the model): trigger, stop and targets for both sides by stated rules, the gamma map's shape in words, macro ties, the after-hours price, the main-strike-series retry (`shared/tickerPlay.ts`) | Merging |

Seen live and not yet right:
- SNDK's full priced distribution is still unreadable after the close ("quotes disagree ... up to 44 points near the price"); the card falls back to the straddle. #259 retries on the main strike series. To read again in the session, when quotes are tighter.
- Earlier the same evening I told the owner SNDK "closed 91.78": that was the after-hours price; it closed 93.87. Corrected to him. Lesson: a chain's underlying price outside the session is the latest trade, not the close; the read now says which is which.
- Not verified: whether Schwab's daily bars are split-adjusted (SNDK's 0.625 strike steps suggest a past split). An unadjusted split would show as a huge one-day drop in the past-moves counts.
- Not verified: whether class shares (BRK/B) can be graded or read through `getPriceHistory`.

Still to do on the read, in order:
1. Read #259 live for SNDK, SPY, SPX, a macro-tied name; fix what the read shows.
2. The play card's missing lines from the friend's sheet: zero-vanna levels, the active-flow line (bullish against bearish dollars, 0 to 15 days). A direction pick only with a tested rule.
3. A record for triggers: how often a trigger reached its first target before its stop. Until then the card says "no record yet".
4. TR5: fold the older Outlook card's verdict and scenarios into the read; one outlook per ticker.
5. TR4: 4-hour levels with a first-touch record.
6. TR6 (owner decision, unanswered): remove Signals stock research or make it a search that opens the Chart tab. Recommended: redirect.
7. The dip figure for SPX itself on Signals, where the SPX sheet lives.

Also fixed on the way: the demo smoke test's near-close allowance never applied (it tested for a session state the map does not use), which failed CI at 3:57 PM ET (#254).

## Where things stand (2026-12-01, 2:05 PM ET)

Owner, 12:15 to 12:29 PM: a friend's 9:20 AM post (main pivot 7,335, upside pivot 7,405, target 7,440,
downside pivot 7,291, target 7,275) stays put all day and ours moved: "implement this and make sure these
levels are meaning something". And: why no dark pool levels or updated gamma heat map (both are live on
the Chart tab under the chart; he had not found them: see V25).

Merged and seen live since 10:10 AM (#241 to #249):

| Change | What it did | Seen on the live site |
|---|---|---|
| #241 | Alert strip in the site's words (shared/edgeAlerts.ts) | Yes, 10:07 AM |
| #246 | Sample data: a major's first sweep at minute 15, an earlier sweep not replaced; the smoke check knows a day with no expiry 1 to 3 days out (X19). CI on main had failed at 10:11 AM for this alone | CI green since |
| #242 | SPX level check (V19): a second, separate calculation of ceiling, floor, pin level and turning point | Yes: "match" at 11:16, 11:32 AM, 12:04, 1:27 and 1:44 PM on 467 to 468 contracts, with the levels moving between reads |
| #243 | Level sheet (V20): above and below the price, in order | Yes, 12:04 PM, computer and 375 px |
| #245 | VIX line (V21): VVIX scaled to one day, said as a band for VIX futures | Yes: 19.77, 18.61 to 20.93 at 12:04 PM |
| #247, #249 | Today's releases and earnings (V24). On live data #247 named two bill auctions and an estimate; #249 names timed releases first, drops a duplicate estimate, counts the untimed | Yes, 1:44 PM: "10:00 AM ISM Manufacturing PMI (date is an estimate), already out; and 15 more" |
| #248 | Morning sheet (V23): the session's first levels left as they were, with what happened at each and its record | Yes, 1:27 PM (below) |

**The morning sheet on its first day (taken 9:35 AM ET, SPX 7,373):** ceiling 7,400 (reached in the 9:55 AM
bar), floor 7,360 (reached in the 10:10 AM bar), turning point 7,335 (not reached; low 7,350). Next level
past the ceiling 7,405, past the floor 7,340. The friend's main pivot was 7,335 and his upside pivot 7,405.
The record on today's measure holds one session, so every row reads "too few to read".

**Found by reading live:** Nasdaq's calendar sends its time under `gmt`, not `time`, so 0 of 108 US rows
carried a clock time, and its US filter let in countries containing "us" (Australia, Russia). #250 (queued)
reads the right field, decides Eastern or GMT from releases with a fixed public time, and fixes the filter.

**Signals has grown:** 1,258 words and 3.6 screens at 1:44 PM (996 and 2.8 at 6 AM). See V26.

## Earlier: where things stood (2026-12-01, 10:10 AM ET)

Owner, 9:04 to 9:07 AM: the SPX same-day (0DTE) levels are "the most important and critical" thing on the
terminal and must be "calculated 100% correct"; offer them on Signals in the shape of a friend's sheet
(levels above and below in order, the why, VIX, the calendar); and "what have we gotten done" on dark pools.

Merged and seen live since 6:05 AM (#237 to #240):

| Change | What it did | Seen on the live site |
|---|---|---|
| #237 | Chart gamma strip and level lines in the site's words (Ceiling, Turning point, Floor, Max pain); sizes as dollars per 1% move; the badge short, the model sentence beside it | Yes, 6:51 AM, computer and 375 px |
| #238 | A measured record for the Outlook card's lean (V4): first read of each session with a live in-session price, graded on the next trading day's close from bars fetched after it settled | Yes: "Not measured yet" before the open; at 9:43 AM "1 session recorded, 1 with no lean, none graded" |
| #239 | Chart header says when its price is from ("last chart bar: Nov 30, 3:55 PM ET") when the last bar is not current | Yes, 8:06 AM; gone in session as intended |
| #240 | Level board says which rows include option levels (only SPX) | Yes, 8:45 AM |

Reviewed and queued to merge after 10:00 AM (no merges 9:20 to 10:00): #241 the alert strip in the site's
words; #242 a second, separate calculation that checks the SPX 0DTE ceiling, floor, pin level and turning
point (V19); #243 the level sheet on the Today card (V20).

Opening check, 9:43 AM ET, build aac4c2fa:

- **Off-exchange levels (V16): the assumptions hold.** Of 54 SPY trades sampled since 9:30, 24 carried XADF
  (off exchange); the rest XNAS 13, ARCX 5, BATS 3, IEGX 3, XNYS 3, BATY 1, EDGA 1, MEMX 1. FINN, FINC and
  FINY did not appear: Schwab reports off-exchange trades under XADF. Sizes are shares: $735, 24 trades,
  8,471 shares, $6.2M. NVDA: $157, 6 trades, 2,097 shares.
- **Today card:** SPX 7,370, ceiling 7,400, floor 7,360, turning point 7,339 (calmer side). With volume:
  turning point 7,350, floor 7,365. The friend's sheet for the same morning named 7,400 and 7,360 as its edges.
- **Two-measure morning record (#216):** today is logged both ways, with different levels; graded after the close.
- **Unusual option activity (V18):** live rows (735 put expiring today, 36,439 traded, 17.2 times open interest).
- **Not checked:** the request count in session (X16): it is not shown on these tabs.

## Earlier: where things stood (2026-12-01, 6:05 AM ET)

Seven more changes merged between 2:45 AM and 5:50 AM (#228 to #235, less #231 which was version 4 of this
list). All were seen on the live site (build f3800a0c at 5:58 AM ET).

| Change | What it did | Seen on the live site |
|---|---|---|
| #229 | Today card: what to watch right after the three levels; counting and timing notes one tap away; a with-volume reading that moves a level 10 points stays on the card | Yes: Signals 996 words, 2.8 screens; the comparison was on the card (turning point 12 points apart) |
| #230 | Models: legend, hand-set table and two-odds note open on request | Yes: 1,318 words, 4.4 screens; no shorthand left |
| #228 | Off-exchange price levels from the desk's own sampled trades (V16) | Yes: "No trades have been sampled" before the open, as expected |
| #232, #233 | Per-ticker gamma map on one screen (V15) | Yes: SPY 36 strikes, six expiries, price line between 735 and 734; NVDA ceiling 170, floor 150, turning point 144 |
| #234 | One ticker box drives three cards: gamma map, unusual option activity (new), off-exchange levels | Yes: NVDA switched all three; 375 px wide with no sideways scroll |
| #235 | Chart tab: the chart first, market-wide panels in a closed section; the desk follows the chart's ticker | Yes: QQQ and SPY followed, a crypto pair not followed; 1,130 words, 4.9 screens (1,226 and 5.6 before) |

Owner, 1:43 AM: per-ticker screens like his friend's (a gamma heat map, an active-flow list, dark pool levels)
"for visual effect and ease of navigation", and "we can create our own calculations" for dark pool levels.
What was built is the part Schwab's data supports, each card saying what it rests on:

- **Gamma map (V15):** the thermal endpoint's own numbers, trimmed to the strikes near the price. A cell is the
  net of calls and puts; a ceiling or floor is marked only on its own strike.
- **Unusual option activity:** contracts trading at least twice their open interest, largest dollars first.
  No "sweep", "ask 100%" or "bull" tag: the chain does not say bought or sold, one order or many, or who.
- **Off-exchange levels (V16):** Schwab's quote names the last trade with a venue code; trades through FINRA's
  facilities are added up by price. A sample (one trade per read), regular session only, with its counts.

To check at the 2026-12-01 open (reminders set for 8:05 and 9:42 AM ET; they need the owner's Mac awake):
which venue codes Schwab sends in `lastMICId` and whether `lastSize` is shares (V16); the first morning with
both gamma measures (#216); the request count in session (X16); the flow card with live volume.

Owner decision open: a paid options-flow and dark pool feed (sweeps, ask-side, full dark pool tape), or
Schwab only as built.

## Earlier: where things stood (2026-12-01, 2:45 AM ET)

Nineteen changes merged between the evening of 2026-11-30 and 2:30 AM on 2026-12-01 (#206 to #226, less
#218 and #223, which were rebuilt under new numbers). Three more are in the merge run as this is written (#228,
#229, #230). Every merged change that can show outside market hours was looked at on the live site.

| Change | What it did | Seen on the live site |
|---|---|---|
| #206 | Outlook map: two lines each way, close levels joined, short names | Yes: 5 labels, none touching |
| #208 | AI Outlook audit: score inputs corrected, invented fallback numbers and the language-model text removed, "stated rules" | Yes: "lean 0 · needs 25 either way" |
| #210 | CI: the whale-flow sample check no longer fails on a day the samples drift out of the gate | n/a |
| #209, #217, #221 | Trade Desk: board first, the rest in closed sections; one line per ticker with shared caveats said once; the play maker form starts collapsed | Yes: 4,973 words to 373 |
| #211, #220 | ML lab says plainly when it is not running, and when it could not be read | #211 yes; #220 merged, its state not on screen |
| #212 | Signals and Models: main view first, the rest closed; tracked signals kept current by the server; an unmarked signal is unscored, not a loss | Yes |
| #213, #222 | Heatseeker and Regime: main view first; strike grids in a box that opens on the price | Yes: 7.4 and 11.1 screens to 2.1 and 4.3 |
| #214 | News: headlines grouped by topic, three per topic | Yes |
| #215, #224 | Outlook: one sentence above the picture, level names in a list beside it | Yes |
| #216 | Both gamma measures recorded each morning and graded on the same days from the same minute | Not yet: first comparison after the 2026-12-01 open |
| #218 as #226 | Crypto: the brief keeps its headline, sections start closed | Yes: 1,384 words to 326 |
| #219 | Models: remaining shorthand in plain words | Merged; not read on screen yet |
| #225 | No button, tab or select under 24 px from 1024 px wide | Tried on the open page before merge; not re-read since |
| #207 | This list, version 3 | n/a |

What this stretch taught us:

1. **Moving things behind a tap halves the words but not always the height.** Heatseeker and Regime stayed
   7 and 11 screens after their sections were closed, because one row per strike made two grids 4,900 and
   6,010 px tall. Measure screens as well as words.
2. **A closed section stops whatever only ran while it was open.** Tracked signals were marked and expired
   only when their panel asked. The review caught it; the server now does it on a timer. Ask "what stops
   running" before closing anything.
3. **Closing a form must not unmount it.** The first play maker change would have thrown away typed values.
4. **A count that sits on its ceiling fails at random.** CI's count of controls under 24 px sat at 29 of 29
   and failed two unrelated changes. Fixed at the cause (#225), not by raising the ceiling (X20).
5. **Several changes appending to one test file collide at merge.** New tests go in a file of their own.
6. **A label is checked against the code that computes the figure.** Four of mine said more than the code
   does and were caught in review ("options expiry within a day" is true every day for SPX).

## Earlier: where things stood (2026-11-30, 6:45 PM ET)

Sixteen changes were built on 2026-11-29 and 2026-11-30 (#190 to #205). All are merged and each code change
was seen on the live site. #206 (Outlook map) is built and reviewed and waits on a CI retry (X19).

| Change | What it did | Seen on the live site |
|---|---|---|
| #190 | Signals: "index last priced" and "option quotes fetched" as two times; whale list closed behind its record; uncategorised news hidden by default | Yes |
| #191, #192 | Heatseeker: one pricing clock, then the Signals card's own turning point in the header | Yes: 7,292 on both tabs |
| #193 | Edge Lab says its levels are SPY, all expiries to 45 days | Yes |
| #194, #198 | Signals: a record for the morning ceiling, floor and turning point, every touch listed | Yes |
| #195, #201, #204 | Models and Chart: pivot levels in whole words; no "floor" above the price | Yes |
| #196, #200 | No fixed x10 for SPX; one same-instant SPX/SPY ratio | Yes: floor 7,314.32 where x10 gave 7,300.00 |
| #202 | Models header shorthand in plain words | Yes, computer and phone |
| #203 | The Schwab login link survives a page reload | Yes |
| #199, #205 | This list and the state file | n/a |

What these two days taught us:

1. **The first measured record of the option levels is poor.** Earlier weighting, 8 sessions: the morning
   ceiling was reached 5 times and held 0 (4 broke, 1 not graded); the turning point was reached twice and
   broke twice. Seven touches is too few to call a rate, and the card says so.
2. **The two ways of counting gamma disagree by a lot late in the day.** 2026-11-30, 3:01 PM: turning point
   7,287 on open interest alone, 7,337 with the day's trading added, price 7,350. Next build: record both
   each morning so the record decides which is the headline.
3. **The screens are too long to read.** Signals runs to 7,734 words over twelve screens; Trade Desk to
   4,986. Section 8 is the plan to fix that, tab by tab.
4. **Live checks need the Mac awake.** The overnight pre-open and opening checks were missed when it slept.

## Earlier: where things stood (2026-11-25, 8:10 PM ET)

Thirteen changes were built today (#171 to #183). Twelve are merged; #183 is waiting on its checks.

| Change | What it did | Seen on the live site |
|---|---|---|
| #171 | Signals: contracts expiring today split out; a same-day contract is unusual only for a burst | Yes |
| #172 | Edge Lab and Trade Desk: hand-set scores shown as tallies, not "STRONG BEAR 75/100" | Yes |
| #173 | Models: Greek names replaced on the side panel, header and chart | Yes |
| #174, #179 | Every tab: clock times in Eastern time, the normal way | Yes: Trade Desk 69 to 0, Models 28 to 0 |
| #175 | Outlook, Trade Desk, Edge Lab: one set of level names; no empty tiles | Yes |
| #176 | Seasonality: one date calculation | Not yet: the panel was collapsed |
| #177 | Alpha email: no more "STRONG BEAR · 75%" | Not yet: shows in the next email |
| #178 | Signals: put/call baseline note once; plain words for a quiet tracked position | Baseline note yes; quiet position not on screen |
| #180, #182 | Models reads ceiling, floor and turning point from the same source as Signals | Yes, 5:44 PM ET: turning point 7,208 on both. #180 alone did nothing; #182 fixed it |
| #181 | This list and the state file updated | n/a |
| #183 | Models chart: every line named in whole words, with a "What the lines mean" list | Not yet: waiting on checks |

What today taught us, in order of importance:

1. **A change is not done until it is seen on the live site.** #180 passed five review rounds and did nothing
   once deployed: it switched on only for a case the live app never uses. Looking at the screen found it.
2. **The app runs out of Schwab requests.** Opening three tabs in 18 seconds used 80 of the 100 requests a
   minute. Each deploy restarts the server and empties its cache, and there were twelve deploys today, so
   part of today's "unavailable" messages came from the work itself. New item X16.
3. **Shortening a name is not explaining it.** #173 turned "GAMMA ZERO" into "TURN PT"; the owner asked what
   "TURN PT" was. #183 spells every tag out and adds a legend. One name was also wrong: "thin zone" is the
   heaviest move-adding positioning, now "fast-move zone".
4. **The tabs weight gamma three ways.** New item X15, approved by the owner this evening.

## How this list was made

- A fresh look at every tab on the live site at 1,440px wide, 3:15 to 3:20 AM ET on 2026-11-25
  (market closed, before the open). For each tab: all visible text, text sizes, 24-hour times, counts of
  option jargon, hand-set scores, input boxes, charts, and chart text that overlaps.
- The two full reads of 2026-11-23 and 2026-11-24 (`docs/SCORECARD.md`).
- What the owner asked for on the 2026-11-24 call and in chat.
- What the work on Signals turned up (`docs/tabs/SIGNALS.md`).

What it is not: a look at every tab during a live session, or at charts that only appear after a click or a
search. Those are in section 5. Each tab still gets its own full read, plan and scope check when its turn
comes; this list is the starting point for that, not a substitute.

Item status: OPEN (not started), PART (some of it live), DONE (seen live), OWNER (needs the owner).

## 1. Shared fixes (every tab depends on these)

These are done once and every tab gets them. They come first within the tab that first needs them.

| # | Fix | Why | Status |
|---|---|---|---|
| X1 | One server source for price, ceiling, floor, turning point and expected move, with two named views: Today (nearest expiry) and This week (week's last expiry). Every tab reads it. | Six different turning points and three different one-day moves were on screen on 2026-11-23. Tonight the strip said "dealers short gamma: hedging adds to moves" while the line under the tabs said "calmer side (smaller swings)". | PART: the top card, Outlook, the Trade Desk board and (from #180) the daily and weekly SPX Models read the one option map, Today and This week (`server/sharedLevels.ts`). #180 merged, not yet seen live. Chart, Heatseeker, Edge Lab (SPY levels), Regime and the Alpha run still read their own; graded alerts keep the model's own definitions on purpose (`daily.own`) |
| X2 | Hold levels still when no new option data has arrived. | With the same option data, the top card read ceiling 7,300 / turning point 7,224 / no floor at 6:09 PM, 7,310 / 7,238 / 7,150 at 9:19 PM and 7,250 / 7,208 / 7,150 at 3:16 AM, and went from "bigger-swing side" to "calmer side" overnight. | DONE in code (#170), merged; market-closed behaviour still to be seen live (evening check) |
| X3 | One regime label, from stated rules, used by the strip, every tab's summary line, Regime and Edge Lab. | Strip "Volatility expansion", Signals "Rotation: value-led", Edge Lab "Strong bear 75/100", summary line "heavy chop" or "strong trend". | OPEN |
| X4 | The strip above the tabs in plain words. | Reads "Volatility expansion — VIX backwardation (26.7/28.3/25.5) + dealers short gamma", "NET GEX -16%", "RULE TIER: HIGH", "read 03:17 AM". | DONE: seen live 2026-11-25 noon ("Stress rising: VIX 32.7, up 24.0% today ..."). X3 still decides the label rules |
| X5 | One set of names everywhere: ceiling, turning point, floor, expected move. | Signals and the line under the tabs use them; Outlook says "wall above" and "gamma flip"; Edge Lab "CALL WALL / PUT WALL / ZERO Γ"; Models "DOM MAG", "0-Γ FLIP"; Heatseeker "PIN · WALLS · FLIP". | PART: Signals, the strip, Models (panel, chart, paths, legend in #183), Outlook, Trade Desk board/log/record and Edge Lab tiles use the shared names. Heatseeker, Chart and Regime not done BUILT (feat/last-small-rows, 2026-12-28, not merged): the Trade Desk end-of-day brief, its enhancers' message and the Discord card take their names from the table (shared/eodBriefWords.ts, server/levelPlaybook.ts cardLevelName). |
| X6 | Times the normal way in Eastern time on every tab, no leading zero. | Trade Desk shows 45 24-hour times, Models 22, Crypto 8; the strip says "03:17 AM". | DONE: seen live 2026-11-25 after #174 and #179: Trade Desk 69 to 0, Models 28 to 0, Heatseeker 0 |
| X7 | A record for option levels (how often a ceiling, floor or turning point held or broke), shown beside every read that uses them. | The existing level record counts calendar levels only. No option-level read has a record. | PART: built for the Signals top card (#194, #198), seen live 2026-11-30. Not yet beside the other reads that use option levels (Models, Heatseeker, Outlook) BUILT on feat/last-records (December 28, 2026), not seen live. The Chart banner (SPY), 12-expiry map, Heatseeker strike map and pivot card are saved at 9:45 AM ET each trading day and graded on that session's later 1-minute bars (shared/morningReads.ts). |
| X8 | Remove hand-set scores, or show the measured inputs they were built from. | "x/100" scores on screen tonight: Regime 16, Trade Desk 9, Edge Lab 3, Signals 2. None is graded. | PART: Edge Lab "STRONG BEAR 75/100" replaced by the rule tally and the Trade Desk squeeze number labelled as a hand-set tally (#172, seen live). Regime 16, other Trade Desk and Chart scores remain. Every other score has shown its points since; the last hand-set chips, on the Models pivot card ("score n/100"), are removed (December 28, 2026). To be seen live. The Models size words (large, medium, small), whose cut-offs were set on SPY dollars, are gone: the card shows the dollars, their share of everything counted and whose options. The hand-set table's $1 billion and $100 million lines stay on 0DTE and Week only, where its graded record was built with them |
| X9 | Before the open, the data chip says how old the data is in words. | At 3:16 AM the top card's chip read "OK · Schwab 10h 21m": ten-hour-old data labelled OK. | PART: top card and Chart level card done (#168), seen live at noon as "OK · Schwab 27s"; pre-open and overnight wording still to be seen live; other tabs' chips not changed |
| X10 | Less page furniture: tools start 220px down a 900px window on every tab, and the top card plus stock search repeat above every tab. | Measured tonight on all twelve tabs. | OPEN |
| X11 | Desktop layout from 1,024px. | Below that the phone layout shows. Text size on a computer is fixed (0% under 13px on ten tabs; Cosmos 21%, Take Five 14%). | PART |
| X12 | Live prices from Schwab's stream. | Trade-by-trade buy/sell marking and live quotes depend on it. The client exists; Schwab refuses the sign-in. | OWNER (section 4) |
| X13 | Seasonality dates from one calculation. | The hover date and the "best buy and sell dates" on the same panel are worked out two ways and can differ by days. | DONE in code (#176, cache key v4); not confirmed on screen (panel is collapsed) |
| X14 | Nothing asks the user to type to get a read. | Trade Desk has 36 input boxes, Crypto 12. | OPEN |
| X15 | One gamma weighting on every tab: notional gamma on open interest alone. Owner approved 2026-11-25, 8:02 PM ET ("as long as this is the cleanest and most professional way"). | Every tab already uses the same notional formula (gamma x contracts x 100 x price squared x 1%). What differs is the contract count: Models and the chain audit use open interest; the option map behind the Signals card, Outlook, the Trade Desk board and the daily and weekly Models levels uses open interest plus a quarter of today's volume (`server/odteForward.ts`); the Killbox switches between open interest, volume or both (`server/routes.ts`). Volume is not position: a contract traded twice counts twice. Plan: open interest only for every gamma figure and level; today's volume shown beside it as its own named line. This moves the Today and This-week ceiling, floor and turning point, so it needs a before-and-after table on live data, a full review, and the level record restarted from the change. | PART: the option map (Signals card, Outlook, Trade Desk board, daily and weekly Models) serves open interest alone, with the with-volume reading beside it by name and a labelled fallback when open interest is not posted. Seen live 2026-11-29: Schwab reports the last session's volume as 0 on a Sunday, so the old blend moved levels when no position changed. DONE in code, December 28, 2026: the Killbox (`server/killboxRead.ts`) and the regime headline, the last two that switched, count open interest alone; the Killbox names its with-volume levels in Details and says "no open interest" when none is posted. To be seen live in a session |
| X16 | The app must not run out of Schwab requests in normal use. | Seen live 2026-11-25: "Daily model not built: Schwab SPY chain unavailable, self-throttle (100 requests/min)"; quotes, price history, chains and gamma levels all "Unavailable" within five minutes. By feature after three quick tab changes: Signals flow 14, Mag 7 price history 14, Trade Desk board 8, flow preview 8, snapshot 7, others about 29. Causes: each tab asks for its own symbols on first open; a restart empties the cache; the SPX Models view reads both the SPY and the SPX chain (10 requests where 5 would do). Fixes: keep the cache across restarts, share symbol reads between tabs, deploy in batches outside the session, and the stream (X12). | OPEN. 2026-12-01, 1:00 AM ET, build 1546a5ac: a fresh load and three quick tab changes used 35 of 100 (80 on 2026-11-25), because closed sections make no requests. After hours; repeat in session before closing |
| X17 | The weekly Schwab reconnect must not fail on a reload. | Seen 2026-11-29: a browser that opens the Schwab login in the same tab reloads Batcave on return; the panel then holds a new login link and rejects the callback ("does not match this sign-in"). The server keeps 50 pending links for 15 minutes, so the fix is in the panel: keep the link across a reload (session storage) or accept any pending link the server still holds. The owner reconnected in Safari. | DONE in code and seen live 2026-11-30 (#203, build 7c83742e): the settings panel shows the same login link before and after a page reload (kept in the tab's session storage for its 14-minute window; forgotten on any return from Schwab with a result). No server check changed. To confirm at the next weekly reconnect done inside the Claude app's browser panel |
| X18 | No fixed 10:1 SPX/SPY conversion, and a ratio only from two prices taken at the same instant. | Found by review 2026-11-30: the SPX pivot chart multiplied SPY levels by a fixed 10 (real ratio 10.02, about 14 points low); the playbook and the quarterly trajectory divided the index close by an after-hours SPY price (0.4%, about 30 points). | DONE for the three sites, seen live 2026-11-30: #196 SPX pivot levels at the live ratio (floor 7,314.32 where x10 gave 7,300.00), reason stated when levels are missing; #200 playbook and quarterly trajectory on the same paired ratio; dead fixed-10 helper removed. Open: `spyPerSpxRatio` in the ML features gives no ratio after hours instead of using SPY's regular-session price |
| X19 | CI's whale-flow check on sample data fails on some dates through no fault of the change under test. | 2026-11-30 after the close: all seven of that date's sample sweeps had drifted outside the whale filter's 0.20 to 0.80 delta band (they are placed at the prior close's delta), so the check found none and blocked #206 twice. Passed 2026-11-25, 2026-11-29 and for 2026-12-01. | DONE #246 |
| X20 | CI's count of controls under 24 px sat on its ceiling (29 at tablet landscape) and failed unrelated changes (#212: 32 and 34; #222: 30). | Cause: "min-h-[44px] ... lg:min-h-0" lets controls shrink to their text from 1024 px, and a touch tablet in landscape is that wide. | #225: one stylesheet rule sets a 24 px floor there for buttons, tabs and selects. Open: lower the ceiling in tests/ux/budget.json once a few runs show the new counts BUILT (feat/last-small-rows, 2026-12-28, not merged): three finished CI runs on Dec 28, 2026 measured 1 at each landscape tablet size (Heatseeker's ticker box, 90 x 23 px); the ceiling is 1. |

## 2. Tab by tab

Order of work is fixed by the framework: Signals, Outlook, Chart, Models, Heatseeker, Trade Desk, Regime,
News and the Alpha run, Edge Lab, Crypto.

### 2.1 Signals (in progress)

Job: what the market is doing now, the levels that matter today and this week, and which unusual option
activity is worth a look.

Live now: normal Eastern times; "last session" chip after the close; the plain top read with if-then steps;
the week's levels; unusual volume per contract with a five-minute build (recorder running, no real data
seen yet); the page reloads to the new version after a deploy.

| # | Fix | Status |
|---|---|---|
| S1 | The strip and one regime label (X3, X4). | OPEN |
| S2 | Record for option levels beside the top read (X7). Decide how "held" is scored. | DONE for the morning levels: seen live 2026-11-30 (build fcd897ef). First counts, earlier weighting, 8 sessions 2026-11-09 to 2026-11-27: ceiling reached 5, held 0, broke 4, 1 not graded; turning point reached 2, held 0, broke 2. Too few to read as a rate; the card says so (#198). Record on open interest alone starts 2026-11-30. Open: split touches by whether gamma was positive at the touch; score later maps of the day |
| S3 | Hold levels still without new data (X2). | OPEN |
| S4 | Remove "Why levels differ" and the "Projected path · three reads of the centre" card (it ends "None of these lines is a forecast"). | BUILT (feat/last-small-rows, 2026-12-28, not merged): path card removed (live); the "Why levels differ" line is gone from its five panels, and the set chip's tap says why a level differs |
| S5 | A plain line for the case where the week's ceiling sits below its turning point (seen: 7,250 under 7,278). | Merged (#161); not yet seen live because the case has not recurred |
| S6 | One "worth a look" flow list in place of Fresh whales, UOA clusters and Tracking. Plain words for "CONFLUX", "vol/OI", "gate: $2.5M • 15x • 1-3DTE • AT_ASK", "BURN". | BUILT: one list, one row a contract with why it is listed (#408). The last "vol/OI" and "UOA" on faces, in the scanners' reasons and on the Discord cards are plain words (feat/last-small-rows, 2026-12-28, not merged) |
| S7 | Decide the whale list: its record is 1 of 5 after costs, average -76%, all from one day. Fix the rule or remove the list. | BUILT (feat/last-small-rows, 2026-12-28, not merged): #408 had opened the list again. It is closed by default behind one line: it has no record of its own yet, and its large contracts, counted Nov 24, 2026, were 1 of 5 ahead after costs. No count shows until its three lists are read. The live results table stays |
| S8 | Flow alerts: the remaining kinds (heavy strike, put/call shift, wall) still repeat one line per strike. Group them. | BUILT 2026-12-28 (feat/flow-longdated): one row a contract with its expiry; strikes that only count with every expiry added are folded in one group |
| S9 | Put/call table says "NO BASELINE YET 5/20 sessions" on every row: show it once, not per row. | DONE: seen live ("No baseline yet for these symbols: 6 of the 20 sessions needed are recorded ...") |
| S10 | Call/put flow chart redrawn: labelled series, stops at the close, readable at a glance. | BUILT 2026-12-28 (feat/flow-longdated): thirteen half hours, calls up, puts down, ends at the close; the four older views are behind Details |
| S11 | Chain table at a readable size. | BUILT 2026-12-28 (feat/flow-longdated): the Options flow tables are 13 px and nothing on the put/call card is under 12 px |
| S12 | Trade-level row: empty until the stream works (X12). | OWNER |
| S13 | Move stock search and "scan any ticker" below the reads. | OPEN |
| S14 | "STALE · 11.3H" on tracked positions overnight: say "last price from yesterday's close". | DONE in code (#178); not seen live (no tracked positions on screen at the time) |
| S15 | Acceptance check against the framework checklist, then the owner's sign-off. | OPEN |
| S16 | A same-day contract is unusual only for a burst (one five-minute step at least 5 times its usual step and at least 1,000 contracts); other same-day rows go under "Expiring today: where the activity is". Found at noon 2026-11-25: every listed row was a same-day contract, where volume over open interest means nothing. | DONE: #171, seen live |

### 2.2 Outlook

Job: the plain read for today and this week with its levels.

Seen tonight: "Outlook · SPX · now to Jan 22 ... Not a forecast." A price-and-time ladder ("7,296 straddle
high", "7,250 wall above", "7,237 pivot R1", "7,208 gamma flip"), every mapped level, option expiries
ahead in five windows. One chart, no overlaps, no scores, no inputs.

| # | Fix | Status |
|---|---|---|
| O1 | Same names as Signals (X5): "wall above", "gamma flip", "straddle high", "pivot R1" in plain words. | DONE: seen live, no old names on Outlook |
| O2 | Lead with the read and the if-then path, then the ladder. Today it opens with a description of itself. | BUILT 2026-12-28 (feat/chart-outlook-models), not merged, sample data only: the header leads with the read and an if-then path each way |
| O3 | Levels from the shared source (X1), each marked Today or This week. | PART: Outlook already reads the shared map (nearest expiry) through the level board; levels are not yet marked Today or This week |
| O4 | The stretch read (index washout: how far below its averages, how the VIX curve sits, what expires) with a count of what followed such days. Missing on Friday 2026-11-20. | OPEN, needs the owner's Friday factors BUILT on feat/last-records (December 28, 2026), not seen live. Stretch check on Outlook (shared/stretch.ts) on default factors: sector RSI, SPY against its 50-day average, the VIX curve and the week's expiry. The owner has not confirmed the factors (D4). |
| O5 | What each coming expiry removes, in plain words. | BUILT 2026-12-28 (feat/chart-outlook-models), not merged, sample data only: contracts that end, their share, what is left; "not read" without open interest |
| O6 | Record beside the read (X7). | OPEN |
| O7 | Full live read, plan and scope check at the start of its turn. | OPEN |

### 2.3 Chart

Job: price with the levels that matter drawn on it.

Seen tonight: the chart comes after Mag 7, breadth, put/call flow, signed tick volume and the watchlist.
"FEED OFFLINE" on one panel. Toggles "GREEKS", "FLOW", "GAMMA ON", "GRANULARITY". Earlier reads: an AI
Outlook card with a hand-set 30/40/30 playbook, "gamma flip" and "zero gamma" counted as two agreeing
sources, raw StockTwits posts.

| # | Fix | Status |
|---|---|---|
| C1 | The chart first; the other panels below or moved. | DONE #235, seen live (chart first, market-wide panels closed below it) |
| C2 | Pivot magnet labels ("A+", "Q-S1", "VN2") in plain words (owner). | DONE: seen live 2026-11-29 ("Quarterly support 3", "Busy price 1", "45-day floor"), with a list of what each family is (#188) |
| C3 | Levels from the shared source with the shared names (X1, X5). | DONE in code, December 28, 2026: on the S&P 500 the chart and its strip draw the Session set from the level book, with its chip; other tickers keep their own 45-day set. To be seen live |
| C4 | Its data chip maps "last session" correctly (same fix as the Signals card). | Merged (#168); to be seen live after the close |
| C5 | AI Outlook card: remove the hand-set playbook and score; stop counting one number as two sources; drop raw social posts. | DONE in effect: the ticker read replaced it (#257 to #280); the older card sits closed under "More detail" (#263). Seen live 12-04 |
| C6 | "FEED OFFLINE": say what is missing and why, or fix it. | #282: seen live 12-04 8:14 PM ET saying "reconnect Schwab" while Schwab was linked (the cause was the request allowance). It now gives the feed's own reason, says to connect only when not connected, and asks again. To be seen live |
| C7 | Each level type shows its own record (X7). | OPEN BUILT on feat/last-records (December 28, 2026), not seen live. The banner and the 12-expiry map show their count behind Details. Levels by horizon are still not saved. |
| C8 | Full live read, plan and scope check. | Started 12-05 3:45 AM ET on SNDK at 1280 wide: the summary (call, how to play, options cost) reads well; under it the section ran 5,600 px of paragraphs. #285 puts the five full workups behind closed rows that load when opened. Still to read: the block of read lines between the call and the play card, and phone width |
| C9 | The outlook card printed pivot codes raw ("callWall", "M-S2"). | #204 merged 2026-11-30: whole-word names with the wrong-side rule; the stack-break line counts kinds of level |
| C10 | Outlook card for SPX-family symbols: `SPX` asks Schwab for bars under a symbol it does not answer (no pivots); `^GSPC` is rewritten to `GSPC` before the check that handles it. The card's "major" highlight never applies (the server sends magnet / key / minor). Found by review 2026-11-30. | DONE: the symbol half was already fixed in `server/tickerOutlook.ts` (one index name before anything is asked; bars under `$SPX`); the highlight fixed 12-06 (strong mark for a magnet level, where three or more sources agree; faint for a key level, two; none for minor). Not seen live |

### 2.4 Models

Job: where price is likely to travel today, this week and this month, from the option map.
Owner's view: close to right; it must agree with every other tab.

Seen tonight: 11 charts, 22 24-hour times, heavy jargon (gamma 55 mentions, implied-volatility terms 45,
other Greeks 34). Headings "PIVOT LADDER — BY HORIZON", "VOL STRUCTURE", "STRONG MAG", "UP VOMMA", "DOM MAG".
Side panel text such as "touch not stated: implied distribution not centred on spot (spot sits at its 60%
quantile; the 2x reflection rule needs about 50%)". Chip "LAST SESSION · SPY chain 7h 16m".

| # | Fix | Status |
|---|---|---|
| M1 | Levels from the shared source (X1). It builds SPX levels from a SPY chain; the pivot card multiplies SPY walls by 10. No fixed multiplier. | PART: #180 merged: daily and weekly SPX levels from the shared map with a line saying so; to be seen live beside the Signals card. December 28, 2026: Month, 3 Months and the pivot card count S&P 500 options, nothing converted, with fewer Schwab requests than before (`tests/quant/last-levels.test.ts`). Left: the 13-week trajectory's four anchors are SPY's 45-day read at the live ratio, labelled |
| M2 | Evening starting price: live or dated, never yesterday's bar shown as now. | OPEN, check at 4:30 PM |
| M3 | Plain words for every level name and the side panel; or the term goes. | PART: side panel, header, paths, backtest names (#173, #175, seen live); chart tags in whole words with a legend, "fast-move zone" corrected (#183, built). The specialist chain audit is closed by default. Still Greek: the dealer matrix card, the weekly trajectory card |
| M4 | Times the normal way (X6). | DONE: seen live, 0 24-hour times |
| M5 | Path percentages: say where they come from; remove if hand-set (X8). | OPEN |
| M6 | The buried oversold read (index RSI under 30, shown as "MAGNET DRIFT 50/100") moves to the stretch read (O4). | DONE in code, December 28, 2026: the RSI line is off the pivot card, which points to the washout check on Regime. To be seen live |
| M7 | Label fixes from 2026-11-25 are live (three overlaps gone). | DONE |
| M8 | Record for its ranges and paths. | OPEN |
| M9 | Full live read, plan and scope check. | OPEN |
| M10 | Every chart line explained on the tab itself. Owner, 2026-11-25, on "TURN PT 7,362": nothing says what it is. | DONE: seen live at phone width 2026-11-25 (whole-word tags and "What the lines mean") |
| M11 | Chart tags must not sit on the path lines, and the last date on the axis must not run into a price ("WED 12/16 7,768"). Seen in the owner's phone screenshot. | OPEN |
| M12 | "Connect Schwab to fill this tab" showed above a model that had built (7:15 PM ET). | BUILT 2026-12-28 (feat/chart-outlook-models), not merged, sample data only: no notice above a model that has built; a thin line says the feed is off and when the model was built |
| M13 | After the close the source line says "Today levels" for options expiring Friday; the Signals card says "levels for the next session". | DONE in code (#187): the word comes from the expiry date |
| M14 | Client guide to the Models tab (12-page PDF: layout, every level, how each is calculated, routine, limits). | DONE: sent 2026-11-25. Owner to decide whether clients see the exact target steps and the 9-held, 29-broke record, and to have the disclaimer read |
| M15 | The pivot chart's summary line and tooltip still carried codes ("Drifting toward putWall ... stacked with M-S2, Q-S2"). | DONE: seen live 2026-11-30 (#195 whole words; #201 a put level above the chart's price is not called a floor, the turning point is drawn once) |
| M16 | Header chips still in shorthand: "γ at spot", "GEX", "DEX", "CHARM", "FLIP ZONE", "LONG Γ", "DEX slope", "ROTATION: VALUE-LED -1.9Σ". Seen live 2026-11-30. | PART: seen live 2026-11-30 at desktop and phone width (#202): turning point to time-decay flip, dealer net gamma with its unit (one figure, it was printed twice), change in dealer delta from one day passing, "(priced by options)", regime rows by mechanism. Still shorthand: "DEX:", "DEX slope" (both pinned by tests), the VANNA and CHARM matrix rows, "GZ", "near charm zero", ROTATION |

### 2.5 Heatseeker

Job: the option map by strike: where the walls and the turning point are.
Owner's view: looking good; the strike table is useful; decide on the 3D view; make the full map visible.

Seen tonight: "0DTE WIENER MAP · TODAY", "LONG GAMMA AT SPOT", "1Σ TO THE CLOSE", "EXPECTED HIGH LEFT",
"PIN · WALLS · FLIP", "MORNING ODDS SCORECARD", "CHAIN'S OWN SETTLE DISTRIBUTION". Jargon: gamma 41,
other Greeks 29, 0DTE 14. Two input boxes (ticker, expiry).

| # | Fix | Status |
|---|---|---|
| H1 | One turning point per named view; the map and the card under it showed different ones for one expiry. | DONE: seen live 2026-11-30 (build 3cba171e). #191 one pricing clock (7,293 on both tabs); #192 the header takes the Signals card's turning point for the card's own expiry (7,292 on both). Other expiries keep the tab's own, labelled |
| H2 | Shared names (X5); "SPOT" becomes "price" across the whole tab together. | BUILT 2026-12-28 (`feat/heat-workspace`), not seen live |
| H3 | Its expected move agrees with Signals for the same expiry (118 on both for Nov 27 so far, not checked at one moment). | OPEN, check at open |
| H4 | The level odds table (each level with its distance and touch odds, and a scorecard that beats the base rate) moves up: it is the best record in the terminal. | BUILT 2026-12-28 (`feat/heat-workspace`): the card "Level odds" under the strike map, each level with its record and n; not seen live |
| H5 | Pivot bands: seven "ACCEL, FRESH 100" bands ten points apart with one sentence each. Group them. | BUILT 2026-12-28 (`feat/heat-workspace`): one line a run (`shared/bandGroups.ts`); not seen live |
| H6 | 3D view: keep only if it reads at a glance. | DONE: the map already opens on the grid; the 3D surface is one of three view buttons, never the default |
| H7 | Full map visible (owner). | BUILT 2026-12-28 (`feat/heat-workspace`): 29 px rows, every strike drawn small beside the box, "Whole map" lays every row out, no sideways scroll at 390 px; not seen live |
| H8 | Greek profile labels stacked in rows. | DONE |
| H9 | Full live read, plan and scope check. | OPEN |

### 2.6 Trade Desk

Job: today's plan: levels, scheduled releases, and the if-then rules.

Seen tonight: the longest tab (25,254 characters), 6 charts, 36 input boxes, 45 24-hour times, 9 scores.
Headings "REPLAY ON PAST SESSIONS · NOT THE LIVE RECORD", "PROTOCOL LOG", "LEVELS CROSSED", "LEVEL RECORD",
"SETTLE LEDGER", "$ / 1%", "$ / PT". A trigger card on SPY: "Spot 2.38% below zero-gamma (735.9) — in
negative-gamma zone", "intensity 63/100 · NEUTRAL · 0-2 sessions (imminent)".

| # | Fix | Status |
|---|---|---|
| T1 | Remove or relabel the trigger card's hand-set "intensity" and its claims ("dealers sell into weakness", "bear squeeze if hedges unwind"). | PART: squeeze card labelled "hand-set tally ... not odds, not graded" (#172, seen live); its trigger sentences still make hedging claims |
| T2 | No inputs needed for a read (X14): 36 boxes. Find which are needed at all. | OPEN |
| T3 | Times the normal way (X6): 45. | DONE: seen live, 0 24-hour times |
| T4 | "Levels crossed" log: about 35 lines a session, mostly VIX crossing its open. Keep what matters. | OPEN |
| T5 | The level board repeats one three-line caveat under each of five symbols. Say it once. | DONE: seen live 12-05 6:27 PM ET, the caveat is said once under the list ("1 note on these prices and levels") |
| T6 | Shared names and source (X1, X5): "wall above", "magnet below", SPY 735.9 zero-gamma. | PART: board, log, record and option-map card print the shared names (#175); source still not shared (X1) |
| T7 | Two places use the browser's clock for the date (expiry day and quick picks). | DONE 12-06: Trade Desk's expiration-day check and Heatseeker's expiry quick picks now take the exchange's day (`shared/opexDay.ts`); a Friday the exchange is closed becomes the trading day before it; no 0DTE pick on a closed day. Not seen live |
| T8 | Lower half of the tab has never been read in full. | OPEN |
| T9 | "Prev" label moved clear of "PP" on the price charts. | DONE |
| T10 | Full live read, plan and scope check. | OPEN |

### 2.7 Regime

Job: what kind of market this is and which groups lead or lag.

Seen tonight: 16 "x/100" scores, sigma mentioned 20 times, a "CANARY" card reading "CHIRPING", a Greek
surface with "GRID / 2.5D / PER-DATE / GLOBAL" and "VANNA / CHARM / VOMMA / ZOMMA", "REACTIVE SECTOR WEB".
Its calls matched 139 of 276 (a coin flip). The pullback list was fixed in #153.

| # | Fix | Status |
|---|---|---|
| R1 | One regime label from stated rules (X3); the old one read "value-led, mid-cycle" in a week the index fell 8.6%. | OPEN |
| R2 | The washout read (sector RSI extremes, distance below averages) to the top, with a count of what followed. | OPEN |
| R3 | 16 hand-set scores: remove or show inputs (X8). | OPEN |
| R4 | Canary card in plain words ("chirping", "z vs own 20d vol"). | OPEN |
| R5 | Greek surface: plain words, or move to a Lab. | BUILT (feat/last-small-rows, 2026-12-28, not merged): the map's buttons read Table, 3D, Tilted, Price move, Volatility, Time, Volatility pace, Price + volatility; a tap says what each is with the trade's word (shared/greekPlain.ts) |
| R6 | Seasonality: one date calculation (X13); hover now shows a date. | DONE in code (#176) |
| R7 | Correlation map legend no longer shows names through it. | DONE |
| R8 | "Stretched" badge missing in the all-dumps view. | OPEN |
| R9 | Full live read, plan and scope check. | OPEN |

### 2.8 News and the Alpha run

Owner's view: the news looks good, but it does not say what to trade on. The Alpha run must give a
direction read and levels.

Seen tonight: 204 headlines sorted OTHER 136, GEO 32, FED 19, INFLATION 6, EARNINGS 6, RATES 4, GROWTH 1.
Two thirds are "OTHER".

| # | Fix | Status |
|---|---|---|
| N1 | The Alpha run states direction, today's and the week's levels and the path, from the shared source, with its record. | OPEN |
| N2 | "OTHER" hidden by default, or sorted better: 136 of 204. | DONE in code: uncategorised headlines are left out of the default view, with a one-click switch and no effect on search |
| N3 | The event calendar (the most useful part) nearer the top. | OPEN |
| N4 | Week-ahead buckets use Eastern dates; the first-Friday jobs chip uses the published dates. | DONE (Dec 27, 2026, feat/calendars-2027) |
| N5 | Full live read, plan and scope check. | OPEN |

### 2.9 Edge Lab

Owner asked: a daily to weekly briefing, not a monthly outlook: daily levels and weekly levels, fully computed.

Seen tonight: still headed "STRONG BEAR" with a score. "KEY LEVELS · SPY · SPOT 716.37" with "CALL WALL /
PUT WALL / ZERO Γ / UPSIDE / DOWNSIDE / VOMMA↑ / VOMMA↓ / CHARM", most of them a dash (13 dashes). A
three-path playbook with weights. No chart on first view.

| # | Fix | Status |
|---|---|---|
| E1 | Replace "STRONG BEAR 75/100" (five hand-set votes; it said strong bear on a day SPY rose 4.7%) with the measured inputs. | DONE: "Rule tally leans down · 4 of 5 inputs lean down, 0 lean up" seen live 2026-11-25 |
| E2 | Daily and weekly levels from the shared source (X1), with the path. | BUILT (feat/last-small-rows, 2026-12-28, not merged): the S&P 500's Today and Week sets with their chips and steps are at the top of the briefing (edgelab/IndexLevelSets.tsx, from shared/alphaMarket.ts); SPY's 45-day levels stay below under their own chip |
| E3 | Remove the empty tiles: a dash is not information. | DONE: seen live ("Not read in this run: ceiling above, floor below" in place of dashes) |
| E4 | The playbook's weights are hand-set: say so or remove (X8). | OPEN |
| E5 | Cross-asset table carries its close date. | DONE |
| E6 | Other panels (skew, experiments) not yet read at desktop width. | OPEN |
| E7 | Full live read, plan and scope check. | OPEN |

### 2.10 Crypto

Owner asked: no manual inputs. For each coin worth showing: a buy level, what to look for before entering,
the market cap to sell at, and when to get out. Fewer, better coins. Best available sources.

Seen tonight: "Nothing clears the bar right now. 220 pools tracked." "Record so far: 0 of 50 graded
first-ENTER coins needed." 12 input boxes. 8 24-hour times. Earlier: of 1,342 coins graded, 1,035 rugged.

| # | Fix | Status |
|---|---|---|
| K1 | Remove the 12 inputs (X14); the rules decide. | OPEN |
| K2 | Test the entry bar against the log: which rules did the coins that ran pass and fail at the time. The bar has never produced an Enter. | OPEN |
| K3 | For each coin shown: entry, what to see first, target market cap, exit, with the record beside it. | OPEN |
| K4 | Narrow the intake and state the reason for each cut. | OPEN |
| K5 | Confirm the data sources are the best available. | OPEN |
| K6 | Times the normal way (X6). | DONE in code (#174) |
| K7 | The owner's friends' entry rules as a comparison. | OWNER |
| K8 | Full live read, plan and scope check. | OPEN |

### 2.11 Left as they are

Take Five: fine as it is (owner). Cosmos: not in the owner's list; its own header says "for entertainment,
not a trading signal". Both carry small text on a computer (14% and 21% under 13px), fixed with X11.

## 3. Orchestration

Per tab, the same loop (framework section 4): say back the ask · live read · plan · scope check · find the
cause · fix in one place · test · code review · merge on green CI · look at it live · acceptance check ·
report · owner's sign-off.

Order and what unlocks what:

1. **Finish Signals.** S1 to S15. It carries X2, X3, X4, X7 and X9 for everyone.
2. **Shared source (X1) completed during Outlook**, because Outlook is nothing but levels. After that
   Chart, Models, Heatseeker, Trade Desk and Edge Lab switch to it one by one (O3, C3, M1, H1, T6, E2).
3. **Outlook** adds the stretch read (O4), which Regime (R2) and Models (M6) then reuse.
4. **Chart, Models, Heatseeker, Trade Desk** in that order: mostly switching to the shared source and
   names, plain words, and removing hand-set layers.
5. **Regime** reuses the regime label (X3) and the stretch read.
6. **News and the Alpha run**, **Edge Lab**: both read the shared source and the regime label, so they
   come after those exist.
7. **Crypto** runs on its own track: nothing above blocks it, and it blocks nothing.

Rules of the road: small pull requests; one tab at a time; a problem seen on a later tab is noted here for
that tab's turn unless the owner sends a screenshot or says it is urgent; every change is seen on the live
site before it is called done; branches are named `feat/...` so the checks run.

## 4. Owner decisions and actions

| # | What | Needed for |
|---|---|---|
| D1 | Enable the Schwab product that allows the stream, at developer.schwab.com (the likely cause of the refused sign-in; not confirmed). | X12, S12 |
| D2 | How an option level "held" is scored: reversed by a set number of points, or closed on the same side. | X7, S2 |
| D3 | The whale list: fix the rule or remove it. | S7 |
| D4 | Which factors were watched on Friday 2026-11-20. | O4 |
| D5 | News "OTHER" hidden by default? | N2 |
| D6 | Heatseeker 3D view: keep or cut. | H6 |
| D7 | Friends' meme-coin entry rules. | K7 |
| D8 | Railway volume usage figure (Metrics tab). | housekeeping |
| D9 | Is the wording of the Signals top read at the right level for the reader. | every tab copies it |
| D10 | Client guide: show clients the exact fixed steps the model uses for targets (0.5%, 0.8%, 0.8 and 1.6 times floor to ceiling) and the level record (39 touches, 9 held, 29 broke), or describe them in general terms? Who reads the disclaimer before it goes out? | M14 |
| D11 | Deploys restart the server and use up Schwab requests. Batch changes and deploy outside market hours unless urgent: agreed? | X16 |

## 5. To check at the open and during the session

Results are written here as they come in.

| # | When (ET) | Check | Result |
|---|---|---|---|
| L1 | 9:33 AM | Contract list has rows; no row carries a huge "traded before the first read" at the open (that would mean Schwab's day volume had not reset). | |
| L2 | 9:33 AM | "Open interest not posted" line: does it show, and for how long. | |
| L3 | 9:35 AM | Top card during a live session: chip, sentence, levels, steps. | |
| L15 | 8:00 and 9:20 AM | Before the open: does Schwab re-read the index option chain, and do the option prices (and so the expected move) change between the two times. Decides how the pre-open chip should be worded. | |
| L4 | 9:35 AM | Week block against Heatseeker for the same expiry at the same moment: expected move, ceiling, turning point. | |
| L5 | 10:00 AM | Do the top card's levels move while price moves (the turning point followed price through the session on 2026-11-23). | |
| L6 | 10:00 AM | A contract's five-minute bars against a second source for the same contract. | |
| L7 | session | Chart tab "FEED OFFLINE": still there with the market open? | |
| L8 | session | Flow chart: does it stop at 4:00 PM. | |
| L9 | session | SPY, XLE, XLC daily bars: stuck again? The Regime warning now states the cause. | |
| L10 | session | Each tab at 1,440px with live data: overlaps, empty panels, anything labelled stale that should not be. | |
| L11 | 4:25 PM | Today's daily bars arrive the same evening (did on 2026-11-24). | |
| L12 | 4:30 PM | Models starting price after the close. | |
| L13 | 4:30 PM, 8 PM, next 8 AM | Top card chip turns to "last session"; levels then hold still across the evening and overnight unless the priced move or open interest changes. Note the priced move each time: it read 81 at 6:09 PM and 86 at 9:19 PM on 2026-11-24 from what the chip called one read, which is not yet explained. | |
| L14 | session | Charts behind a click or a search: seasonality, Edge Lab panels, News, Crypto. | |

## 6. Records to beat (2026-11-24)

- Calendar levels: 39 touches, 9 held, 29 broken.
- Option signals: 38 of 161 finished up 30% or more.
- Regime calls: 139 of 276 matched.
- Whale list: 1 of 5 after costs, average -76% (one day).
- Option levels: no record yet.
- Crypto: no Enter issued yet.

## 8. Visual design pass (added 2026-11-30, owner request)

Owner, 2026-11-30: the Outlook map "looks not well thought out", its labels are too close together, the AI
Outlook shows percentages and a forward cone a user who needs an answer cannot use, the ML lab looks empty,
Trade Desk has too much wording under each ticker, and every tab should be designed the way a professional
trader wants a terminal to look.

### 8.1 What each tab looks like today (measured on the live site, 2026-11-30, 6:35 PM ET, desktop)

"Screens" is how many screen-heights the tab runs to. "Symbols" counts Greek letters on the page.

| Tab | Words | Screens | Charts and icons | Percent figures | Symbols | What a reader meets first |
|---|---|---|---|---|---|---|
| Signals | 7,734 | 11.9 | 75 | 76 | 10 | The plain-words read, then eleven more screens |
| Trade Desk | 4,986 | 9.4 | 63 | 202 | 12 | A regime sentence and a volatility note before any level |
| Models | 3,504 | 7.4 | 57 | 171 | 11 | "Heavy chop regime", a volatility note, a rotation code |
| Heatseeker | 2,817 | 7.7 | 30 | 56 | 11 | A levels line, then the Wiener map with a paragraph of method |
| Regime | 1,813 | 9.0 | 55 | 216 | 21 | Formulas ("sum(w z) / sqrt(w' R w)") in the main view |
| Crypto | 1,766 | 2.5 | 37 | 57 | 0 | A watch list with scores |
| Outlook | 896 | 1.2 | 4 | 24 | 0 | The price-and-time map with stacked labels |
| News | 874 | 2.1 | 31 | 3 | 0 | Topic chips and headlines |
| Edge Lab | 776 | 2.0 | 11 | 31 | 3 | Key levels and a regime word |
| Chart | 643 | 2.3 | 47 | 38 | 4 | The AI Outlook: "DETERMINISTIC", "SCORE (HEURISTIC)", a forward cone |
| Cosmos | 533 | 1.8 | 6 | 3 | 0 | Left as it is (section 2.11) |
| Take Five | 387 | 1.4 | 12 | 0 | 0 | Left as it is (section 2.11) |

The ML lab sits inside Models, behind a closed "ML lab and the daily playbook" control. It has not been
opened and read yet (V9).

### 8.1a The same measurement after the first pass (live site, build 1459f3e7, 2026-12-01, 2:41 AM ET, 1247 x 808)

| Tab | Words before | Words now | Screens before | Screens now | Target met |
|---|---|---|---|---|---|
| Signals | 7,734 | 1,189 | 11.9 | 3.0 | No: the Today card is 1,009 of the words (#229 moves its notes behind a tap) |
| Trade Desk | 4,986 | 373 | 9.4 | 1.4 | Yes (under 600 words) |
| Models | 3,504 | 1,755 | 7.4 | 5.6 | No: #230 folds about 600 more words; the model view itself is long |
| Heatseeker | 2,817 | 1,488 | 7.7 | 2.1 | Close |
| Regime | 1,813 | 878 | 9.0 | 4.3 | No: the thermal map and order flow are tall |
| Crypto | 1,766 | 326 | 2.5 | 1.6 | Yes |
| Outlook | 896 | 877 | 1.2 | 2.3 | Text is off the picture; the list beside it adds height |
| News | 874 | 509 | 2.1 | 2.3 | Close |
| Chart | 643 | 774 | 2.3 | 4.1 | Not worked on for length; grew with the audit's plain wording |
| Edge Lab | 776 | not measured (still loading after a restart) | 2.0 | n/a | Already one tool at a time |
| Cosmos | 533 | 550 | 1.8 | 2.9 | Left as it is |
| Take Five | 387 | 372 | 1.4 | 2.2 | Left as it is |

Screens depend on the window: the "before" column was read in a taller window the evening before, so
compare the words first.

### 8.2 The rules every tab is designed to

1. **Answer first.** One sentence at the top says what is happening, in plain words.
2. **Three levels, not thirteen.** The nearest level above, the nearest below, and the one that changes the
   picture. Everything else is behind "show all".
3. **Same place every time.** Price top right, the read top left, levels in a row under it, on every tab.
4. **Colour means state only.** Green above, red below, amber for the turning point and for caution.
5. **Numbers a user can act on.** Prices, and distances in points. Percentages and model terms on request.
6. **Detail on demand.** Method, small print and the record are one tap away, never in the main view.
7. **Calm.** Space between things, few lines, nothing crowded. Target: the main view of a tab fits in two
   screens on a computer and reads in under a minute.

A mock-up of three screens to these rules (AI Outlook, Outlook map, Trade Desk rows) is on the design canvas
"Batcave AI Outlook redesign", made 2026-11-30 with numbers from the live site. Owner has not chosen yet;
the Outlook map and Trade Desk rows were built to it on the owner's instruction to finish the visual pass.

### 8.3 The work, in order

| # | Tab | What changes | Target for the main view | Status |
|---|---|---|---|---|
| V1 | Outlook | The map draws two lines each way, joins levels within a few points, shows short names; full names in the list. | At most five labels, none touching | DONE #206, seen live: 5 labels, none touching |
| V2 | Outlook | Level names move off the chart into a clean list beside it; one sentence above ("between a ceiling 15 points up and a floor 10 down"). | Chart with no text on it but the price | DONE #215 and #224, seen live: the picture carries only the price |
| V3 | Chart (AI Outlook) | Audit the calculations first (C10, and the card's own "heuristic", "no fitted win prob", "coverage untested"). Then: verdict sentence, three levels with distances in points, what would change the read, the 30-day range as one bar instead of the cone, quant terms behind "Show the detail". Works for any ticker. | One screen | Audit DONE #208, seen live. The one-bar range and three-level layout: BUILT 2026-12-28 (feat/chart-outlook-models), not merged, sample data only: see V17 |
| V4 | Chart (AI Outlook) | A record for the verdict, or the plain statement "not measured yet" until there is one. | One line | DONE #238, seen live. The grading rule (next trading day's close) is the builder's choice: the card never stated a time frame. Only sessions when the outlook was read are in the record |
| V5 | Trade Desk | One line per ticker (where it is, next level up, next level down); the full read opens on tap. The regime and volatility notes move below the tickers. | Under 600 words before anything is opened (4,986 today) | DONE #209, #217, #221, seen live: 373 words |
| V6 | Signals | Keep the top card. Everything under it grouped into four closed sections (today's options, this week, flow, records) instead of eleven open screens. | Two screens (11.9 today) | DONE #212 and #229, seen live: 996 words, 2.8 screens (the Today card is 793 of them) |
| V7 | Models | One read at the top; one chart; the level table. The chain audit, pivot chart, scenario matrix, ML lab and playbook each behind their own closed control. Finish M11 (chart labels on a phone) and M16 (remaining shorthand) here. | Two screens (7.4 today) | DONE #212, #219, #230, seen live: 1,318 words, 4.4 screens, no shorthand. Still over two screens: the model view itself is long. M11: no overlapping chart text at 375 px on 2026-11-30; a tag on a path line not measured |
| V8 | Heatseeker | The strike map first, at full width, with its three levels in a row above. The Wiener map's method paragraph and the dealer-convention table behind "How this is worked out". | Two screens (7.7 today) | DONE #213 and #222, seen live: 2.1 screens, the grid opens on the price row |
| V9 | Models (ML lab) | Open it, read what it shows, and either fill it honestly or say on the page that it is not built yet. | n/a | DONE #211 (says it is not running and why) and #220 (failed request). Owner decision open: install the Python service or not |
| V10 | Regime | The regime in one sentence and four dials. Formulas and the per-instrument table behind "Method". | Two screens (9.0 today); no formula in the main view | Structure DONE #213 and #222, seen live: 878 words, 4.3 screens. The formulas are behind "Methodology"; thermal map and order flow still tall |
| V11 | Edge Lab | Read, three levels, cross-asset table. Research tools (IV/RV, skew, backtest) as a row of buttons that open one at a time. | Unchanged length; one tool open at a time | Already one tool open at a time (tabs); not changed. Not re-read live |
| V12 | News | Headlines grouped by topic with the count, three per topic shown. | Two screens | DONE #214, seen live: 509 words, three per topic |
| V13 | Crypto | Watch list as rows like the Trade Desk; score explained once, not on every row. | Two screens | DONE as #226, seen live: 326 words. One-line rows like the Trade Desk not built |
| V14 | Every tab | One shared header strip (price, state, time of the read) and one shared card style, so the eye finds the same thing in the same place. Done as each tab is rebuilt, not as a separate sweep. | n/a | In part: every reworked tab uses the same closed-section control and tab headline. One shared header strip not built BUILT (feat/last-small-rows, 2026-12-28, not merged): SPY's price is on the strip under 640 px too. |
| V15 | New (owner, 2026-12-01) | A per-ticker heat map like the owner's friend's: strikes down, expiries across, the price as a line through it, ceiling, floor and turning point marked at the right edge, trimmed to strikes near the price, any ticker. Schwab chain only. | One screen | DONE #232, #233, #234, seen live. One ticker box on the Chart tab drives it; it follows the chart's ticker (#235) |
| V16 | New (owner, 2026-12-01) | Off-exchange ("dark pool") price levels worked out from the desk's own sampled trades: Schwab's quote names the last trade with its venue code; trades through FINRA's facilities are added up by price. A sample, labelled with its counts. | Three levels and the count they rest on | DONE #228, #234, verified live 2026-12-01 9:43 AM ET: Schwab sends XADF for off-exchange trades and sizes are shares. The sample is thin on day one ("too few to call a level" under 30 trades) |
| V17 | Chart | Main view first for the Chart tab: the chart leads, market-wide panels closed below it; then the outlook card (1,611 px) to the mock-up's layout (verdict, three levels, one range bar). The chart's own banner still reads "POS GAMMA · mean-revert", "CALL WALL", "0Γ FLIP · REGIME PIVOT", "MAX PAIN · EXPIRY GRAVITY": rename to the site's words. | Two screens | Chart first DONE #235; strip and line wording DONE #237; price note DONE #239. Outlook card layout BUILT 2026-12-28 (feat/chart-outlook-models), not merged, sample data only: verdict, three levels, one range bar, the rest behind Details |
| V18 | Chart (one ticker) | Unusual option activity for one ticker as rows to scan. | Eight rows | DONE #234, seen live with volume 2026-12-01 9:43 AM ET |
| V19 | Signals (SPX 0DTE) | Owner 2026-12-01: these levels must be calculated correctly. A second, separate calculation of the ceiling, floor, pin level and turning point from the raw contract inputs (own math, no shared code), compared on every read; the card says "Checked", which level differs, or "Not checked". It shows the two calculations agree on the arithmetic; it does not check the inputs they share or the method's assumptions. | One line | DONE #242, seen live: five reads on 2026-12-01 all "match". Known gap written in the code: a sign change one calculation keeps and the other drops as rounding |
| V20 | Signals (SPX 0DTE) | Owner 2026-12-01: the levels in the shape of a trader's sheet. Phase 1: two columns, above and below the price: the ceiling or floor, what is on the way, up to three levels beyond it in order, in plain words; no trigger, target or arrow wording; the record's own rule for broken and held. | Two short columns | DONE #243, seen live |
| V21 | Signals (SPX 0DTE) | Phase 2 of the sheet, one PR each: a VIX line (level, priced range, next levels); today's calendar and earnings; charm by time of day (needs per-strike charm served); a close read from the level odds with its scorecard. | One line each | PART: VIX line DONE #245; calendar DONE #247, #249 (times pending #250). Charm by time of day and a close read not started |
| V22 | Trade Desk | SPY and QQQ rows carry price-history levels only, so "next level up" can be far (775.64 for SPY on 2026-12-01 while its option ceiling was 740). #240 says so. Adding their own option levels costs two more chain reads every few minutes. | Same rows | Owner decision |
| V23 | Signals (SPX 0DTE) | Owner 2026-12-01: levels that stay put and mean something. The session's first ceiling, turning point and floor as taken (the ledger's first map, read the way the record reads it), each with what a 5-minute bar did at it since and its kind's record. No verdict in session. | Three lines | DONE #248, seen live 1:27 PM ET. Taken at the first read after 9:30 AM, not before the open |
| V24 | Signals | Today's releases with times and earnings. Earnings are a fixed list of 18 large companies (the Mag 7 and 11 others), said on the line. | Two lines | PART: #247, #249 live; times need #250. Owner decision: widen the earnings list |
| V25 | Chart / navigation | The owner did not find the gamma map, the unusual-activity list or the off-exchange levels: they sit under the chart on the Chart tab. Make them findable: a link from Signals, or their own place. | One tap | OPEN, owner to say where |
| V26 | Signals | Trim: 1,258 words, 3.6 screens after the sheet, VIX line, calendar and morning levels. Candidates: the live above/below columns behind a tap once the morning sheet is read first; the with-volume line; the plain read's second sentence. | Two screens | OPEN |
| V27 | Signals | Offered to the owner, not yet asked for: paste a friend's morning levels and grade them by the same rule beside ours. | A count | Owner decision |
| V28 | News | Nasdaq sends no importance, so every Nasdaq release is LOW and the News importance filter hides CPI and payrolls from it. Importance from the release family, labelled as ours. | Same filter | DONE (Dec 27, 2026, feat/calendars-2027) |

Each tab follows the framework's nine steps: live read, plan, scope check, build, code review, acceptance
check on the live site at computer and phone width, owner sign-off.

How we know a tab is done: its main view meets the target in the table, a reader new to it can say what is
happening and name the nearest level each way within a minute, and nothing that was on the tab has been
removed, only moved behind a control.

## 7. Count

Version 3 (2026-11-30). Visual design pass added (section 8): 14 items, V1 to V14. Shared fixes 19 (X17 to X19 added since version 2). Counts below are version 2's and are recounted when the tab rows are next revised.

Version 2 (2026-11-25, 8:10 PM ET). Shared fixes 16. Tab fixes: Signals 16, Outlook 7, Chart 8, Models 14,
Heatseeker 9, Trade Desk 10, Regime 9, News 5, Edge Lab 7, Crypto 8: 93 in all, 109 with the shared ones.
Done: 20 (each row says whether it has been seen on the live site). Part done: 12. Not started or waiting on the owner: 77.
Owner decisions: 11. Live checks waiting: 12.

## 2026-12-06, 7:05 to 7:25 AM ET

Merged: #310 (earnings move on Models), #311 (Crypto plan size line quotes the pool the engine sized on). In CI: #312 (sector link), #313 (P5, the up side and the down side options price).

Seen live at 7:18 AM ET on commit c2251d54, 1232 x 755:
- ORCL: "reports earnings on Dec 14, 2026 (after close), which shows in the close of session 7 here... a typical move of about 12.6%, up or down (one standard deviation is 15.8%)". AVGO: Dec 9, 2026 after close, session 4, typical move about 7.1%. The earnings mark is on both charts. NVDA has no report inside ten sessions and shows no line. The report dates are the calendar's and were not checked against another source.
- Caught the server mid-restart: the card printed the raw 502 reply. Fixed in #313 (says the server is restarting).
- Crypto: no ENTER or WATCH coin on screen, so the #311 size line was not seen live.

Reviewer on #313: one must-fix (after hours the lean was measured from the latest price while the quotes were the close's; a symmetric chain read "up side 8 times as wide" with the price 5% lower). Fixed: widths compared from the middle of what is priced; no figure when the price is outside the curve's middle half; no line for index symbols; the line says which price each figure is measured from. Re-review: closed.

Not verified: P5 on market-hours quotes; whether the 45-day ladder reaches the 1 in 10 marks on high-volatility names.

## 2026-12-06, 7:25 to 8:05 AM ET

Merged: #312 (sector link), #313 (P5 line). In CI: #314 (P7, gamma sized to the stock; reviewer caught netting inside cells, fixed to sum each side first).

Seen live at 7:56 AM ET on commit 46f44a2e, 1232 x 755, weekend quotes:
- Sector line: NVDA 1.03% per 1% in SMH, 70%; AAPL 0.17% per 1% in XLK, 11%; TSLA 1.53% per 1% in XLY, 46%; SPY shows none (it is the market).
- P5 line: AAPL and SPY gave a reading (Dec 9, 2026; 21 and 160 strikes). NVDA (80 strikes) and TSLA (36) said "too uneven to give a clean reading".
- Two faults seen in that read, fixed in the follow-up: (1) SPY's percentages were measured from the after-hours price ($723.29) while the quotes sit around the close (middle priced $730.17), so "-2.2% / +3.1%" sat next to "the down side is 1.5 times as wide". Both distances are now measured from the middle of what is priced, one frame. (2) Strike pairs were a fixed 0.4% of the price apart, one $1 strike on NVDA, so penny noise broke the curve. Pairs are now a quarter of the at-the-money straddle apart (never under 0.4%), so a wide-moving stock is read with wide pairs.

Not verified: whether NVDA and TSLA read cleanly with the wider pairs (weekend quotes; first real read is Monday in the session); AAPL's 0.17 to XLK looks low for a stock that is a large part of that fund and was not checked.

## 2026-12-06, 8:05 to 8:35 AM ET

Merged: #314 (P7), #315 (sides follow-up). Models build list P1 to P7 and P9 are built; P8 waits for P9's record.

Seen live at 8:20 AM ET on commit 3bc867f3, 1232 x 755, weekend quotes:
- P5 after the follow-up: NVDA and TSLA now read (NVDA 11.9% down, 11.0% up from $139.17, 80 strikes; TSLA 7.7% down, 5.7% up, 36 strikes). SPY: 3.1% down, 2.1% up from $730.14, "down side 1.5 times as wide", one frame.
- P7: NVDA calls $114.3 million against puts $411.1 million per 1% move, -56%, 0.5% of an average day ($60.62 billion). TSLA +20%, 1.5%. AAPL +18%, 2.7%. SPY -39%, 16.4% of an average day ($43.08 billion): SPY's options hedge far more than SPY shares, so its share reads large by construction; the line says it is a model.
- AAPL's low link to XLK (0.17) is consistent with the rest: XLK moved 1.86% per 1% in SPY and AAPL 0.49%.

Not verified: any of these on market-hours quotes; NVDA's middle priced ($139.17) sits well above its last trade, which may be weekend quotes and is to be re-read Monday.

T7 fixed in this change (see the Trade Desk table).

## 2026-12-06, 8:35 to 8:55 AM ET

Merged: #316 (T7). In CI: #317 (C10, Outlook level highlight: strong for magnet, faint for key).

Seen live at 8:48 AM ET on commit b4ece62f, 1232 x 755: Heatseeker's picks read "This Friday · Dec 11, 2026" and "Next Friday · Dec 18, 2026"; no 0DTE pick (Sunday); no sideways scroll. Dec 18 is the monthly expiration and the pick did not say so (the monthly entry is dropped as a duplicate, as the old code did). Fixed in this change: the kept pick says "· monthly" and carries the tag.

Not verified: Trade Desk's expiration-day flag on an expiration day (next one is Dec 18, 2026); #317 live.

## 2026-12-06, 8:55 to 9:20 AM ET

Merged: #317 (C10), #318 (a pick that is also the monthly says so).

Seen live at 9:09 AM ET on commit b7506b0a: Heatseeker's picks read "This Friday · Dec 11, 2026" and "Next Friday · Dec 18, 2026 · monthly" with the OPEX badge. #317: no pivot rows were on screen on the Outlook tab when read, so the highlight is not seen live.

Projection card, reader rule (one sentence, the rest behind a tap): the card had grown to four long sentences above the chart (sector, the two sides, option positioning, earnings). Now one short line each (`shared/projectionHeadlines.ts`: the same figures the full lines carry) and the full sentences, with how each is worked out and its limits, behind "how each of those lines is worked out, and its limits" under the chart, closed by default.

## 2026-12-06, 9:20 to 9:45 AM ET

Merged: #319 (projection card: one short line per reading, full sentences behind a tap; reviewer caught the short earnings line rounding with 0.8 where the full line uses the server's figure: the server now sends that figure and both lines quote it).

Seen live at 9:41 AM ET on commit 9f83d57e, 1232 x 755, weekend quotes:
- NVDA: three short lines (sides about even, 11.9% down against 11.0% up by Dec 9, 2026; positioning leans to the put side, small; moved 1.03% per 1% in SMH over 60 sessions). The chart starts 245 px into the card; the full sentences are closed behind "how each of those lines is worked out, and its limits".
- ORCL: four lines, earnings first ("Earnings Dec 14, 2026 (after close): options price a typical move of about 12.6% for it, up or down"), matching the full line's 12.6%.

Monday 2026-12-07, to check in the session (none of this can be checked on a weekend):
1. Models: the sides line and the positioning line on market-hours quotes (NVDA, TSLA, SPY, AAPL); NVDA's middle priced against its last trade.
2. Chart: "Read so far today" on the flow collector (strike reach); the unusual-volume areas saved and graded after the close.
3. Models: projections saved from 10:00 AM ET; Trade Desk and Outlook: first saved direction calls and plans.
4. Outlook: pivot rows with the magnet and key marks (#317, not seen live).
5. Crypto: the plan block's size line on an ENTER or WATCH coin (#311, not seen live).

Still open and not started: the order-flow rebuild on the collector; launch-bundle recording on Crypto; Models P8 (waits for a graded record); the tab-by-tab items marked OPEN above. Owner decisions outstanding: the Crypto $400 position cap; the redistribution terms before charging.

## 2026-12-06, 1:20 to 1:50 PM ET

Options activity, next piece on the collector (#291): what last session's busy contracts did to open interest by the next morning. The collector has been saving this (`contract_oi_next`: every contract that traded 1,000 or more, with its open interest the session it was busy and at the next session's posted read) and nothing read it.

- `shared/oiFollowThrough.ts` (pure, 6 tests): open interest up by a quarter of the volume or more reads "at least X of those contracts were new positions" (a floor, never above the volume traded); down by as much reads "at least X were positions being closed"; in between reads "mostly turned over within the day, or opening and closing offset"; an unknown earlier figure says it cannot be read. The quarter cut-off is chosen, not measured.
- `GET /api/flow/oi-follow`; Chart tab, under the contract-by-contract list: one sentence with the counts, the busiest 12 behind a tap.
- Never said: who traded, whether the opener bought or sold, or why. No green or red on the lines. Reviewer caught the summary saying "mostly opened" on a quarter rule; it now states the quarter.
- Known limit: the recorder stores an open interest of 0 as unknown, so a brand-new strike reads "no earlier figure" (the line says it may be all new).

Not verified: no rows exist until Monday's posted open interest is read, so the block has only been seen empty; whether "open interest during that session" (`prev_oi`) is always the prior close's figure is to be checked against a thinkorswim chain on Monday.

## 2026-12-06, 6:25 to 7:00 PM ET: stocks go to 23 hours a day, 5 days a week

Nasdaq and NYSE Arca start an overnight stock session tonight, Sunday 2026-12-06, 9:00 PM ET (overnight 9:00 PM to 4:00 AM; early 4:00 to 9:30 AM; regular 9:30 AM to 4:00 PM; late 4:00 to 8:00 PM; a one-hour pause 8:00 to 9:00 PM Monday to Thursday; the week ends Friday 8:00 PM; a 9:00 PM to midnight trade carries the next day's trade date). Listed options keep regular hours and the 4:00 PM close stays the official close.

What this means for the desk, read from the code:
- Unchanged, because they are keyed to the regular session and to options: the gamma map, flow and the collector, unusual-volume areas (their bars are requested without extended hours), the projections' width and their saved record, the session calendar.
- Already handled: the header marks a price from outside the regular session and shows the close beside it (#301, #309); the up side and down side line gives no figure when the price has left the middle of where the option quotes were made (#313).
- Fixed in this change: the header pill read CLOSED all night. It now reads OVERNIGHT (or PAUSE) with the session's hours, the trade date, and that options are closed, from `shared/stockSession.ts` (pure, 5 tests, including the holiday rule and Friday's end).

Not verified, to check tonight after 9:00 PM ET and Monday: whether Schwab's quote feed carries overnight trades at all; whether its daily bars or volumes change (a daily bar that starts to include overnight volume would shift the average day of trading used by the positioning line and the unusual-volume baseline); the late session's end on a half day; whether the header's % change jumps at 9:00 PM (overnight trades carry the next trade date, so Schwab may roll the change's base then, and `sources.ts` picks the base by calendar day); whether any line dates an overnight trade by its calendar day where the trade date is meant (`priceSession` in `shared/tickerRead.ts` uses the calendar day; callers prefer the regular-session price, so not confirmed as a live problem). Open, not built: any reading that uses the overnight move itself (for example the overnight change against the range options priced at the close).

## 2026-12-06, 11:00 PM ET: owner direction, touch and look first

Owner: hold the master list; make every tab click and swipe flawlessly on any screen; the Batcave's own look (chosen over a saved design system), with the feel of iOS and the best options sites; numbers and wording in one Batcave style; every level can be tapped for its definition. Phone navigation chosen by the owner: swipe the page, with the bottom strip following.

Read on the live site at 390 x 844 before changing anything: 12 tabs in one bottom strip 895 px wide (five visible), each 44 px tall; the strip scrolls and centres the selected tab and respects the safe area; the page content itself did not respond to a sideways swipe at all.

Step 1 (this change): swipe left or right anywhere on the page to change tab, under 1024 px wide.
- Rules in `shared/swipeNav.ts` (pure, 6 tests): at least twice as far across as up or down; the larger of 56 px and 18% of the screen, or a flick of 32 px at 0.5 px per ms; within 0.7 s; one finger; no wrap-around at the ends.
- Never taken from something a sideways drag already belongs to: a wide table, any chart (canvas, a Recharts chart, or a drawing 120 px or wider: a finger moved across a chart reads its values), a slider, the tab strip, a dialog, a text field, an area with its own touch-action, or anything marked `data-no-swipe`. A swipe that selected text is ignored. Reviewer caught two misfires before merge: the 0DTE contract chart has its own pane swipe (now marked), and a quick scrub across a chart changed tab (charts now blocked).
- The new tab slides in 28 px from the side the finger came from in 180 ms (off under reduced motion) and starts at its top; the strip follows.

Next steps, not built: tap any level for its definition; one style for numbers and level names; a pass over each tab at phone, tablet and laptop sizes.

Step 2 (2026-12-06, 11:40 PM ET): tap a level's name to read what it is.
- `shared/levelGlossary.ts` (pure, 4 tests): for every level name the desk draws, one sentence each on what it means, where the number comes from, and what it is not. The meaning sentences are the Models chart's own (`shared/modelLevelWords.ts`), so the sheet and the legend cannot disagree. A name with no definition stays plain text: no dead taps.
- `client/src/components/DefineLevel.tsx`: the name gets a dotted underline; a tap opens a sheet from the bottom with the name, its price, and the three sentences. The tap area is padded 6 px above and below, inside its own row. Reviewer caught two false sentences before merge (the priced move is outside about two sessions in five, not one in three; the unusual-volume rule is five-minute stretches, not minutes) and five loose ones, all corrected against the code.
- Wired in first: the three level tiles on the Signals card, and every row of the Models level list. Not yet: the gamma map, Heatseeker, Outlook pivots, Trade Desk ladder, Edge Lab chips.

## 2026-12-06 11:35 PM to 2026-12-07 12:15 AM ET: swipe and tap-to-define seen live

Merged: #322 (overnight pill), #323 (swipe), #324 (tap a level's name).

Seen live at 390 x 844 with synthetic touches (not a real thumb), commits 12612f74 and cdc217a9:
- Swipe left walked all 12 tabs in order and stopped at Crypto; swipe right walked back; the strip centred the selected tab each time; the page never scrolled sideways (scroll width 390 throughout).
- Ignored as intended: a right swipe on the first tab, a vertical scroll gesture, a diagonal (120 across, 90 down), an 0.8 s drag, a swipe starting on the Models SVG chart, a swipe starting on the Heatseeker canvas.
- Once, the first right swipe from Crypto did nothing and the second worked; not reproduced in a second attempt. Unexplained.
- Tapping "turning point" on the Signals card opened the sheet (390 x 315, flush to the bottom) with the price 7,308 and the three sentences. Fault seen: the sheet's close button sat on top of the price's last digits. Fixed in this change (right padding).
- Models at phone size showed no level list rows, so the definitions there are not seen live.

First overnight session, seen at 11:37 PM ET Sunday: the header pill read OVERNIGHT with its sentence. SPY still read $723.29, Friday's last after-hours trade, which suggests Schwab's feed is not sending overnight trades here (or nothing printed): not proven. The ticker strip still said "Stocks closed"; fixed in this change (it names the session).

Open from this pass: the status pill is not shown in the phone header; "bundle error" text on the Crypto tab; the Outlook tab read "No SPX price in either read" at 11:36 PM ET.

## 2026-12-07, 12:15 to 12:45 AM ET

Merged: #325. Seen live at 12:30 AM ET on commit fd3d0a15, 390 x 844: the ticker strip reads "OVERNIGHT SESSION". The sheet's price still overlapped the close button by 4 px (the button is 45 px wide on a phone, not 16): the padding is now 56 px, in this change.

Definitions wired into three more places: the ceiling, floor and turning point marks on the Chart tab's gamma map (with the strike), the level chips on Edge Lab, and the "x3" agreement count on the Outlook pivot rows (magnet or key level). The button no longer forces capitals; it follows the text around it. Reviewer caught that the site's touch rule forces every button to 44 x 44 px on a phone, which would have made each marked gamma map row 44 px tall (and had already made the Signals labels 100 x 44): the define button is now exempt, and its own box is padded to at least 24 px (12 px above and below on the tiles, 6 px in dense rows) with an equal negative margin so the layout does not move. The padding is on the real box because the phone UX audit allows no tap target under 24 px and does not see pseudo-elements. Still not wired: Heatseeker's level sentences, the Trade Desk ladder. Not seen live.

CI caught one more on #326 (UX audit, overlapping text 2 > 0 on every device): on the Edge Lab chips the padded name overlapped the number directly under it. The whole chip is now the tap target there (the button holds the name and the number), so there is no padding to overlap. The reviewer then found the same overlap waiting on the Signals tiles (the note under the name on a phone) and a near miss on adjacent gamma map marks, neither visible to CI because it runs without market data: the tiles now use one tap target for name and note, and the map marks a 3 px pad.

## 2026-12-07: level alert rules (pure logic only)

`shared/levelAlerts.ts` (21 tests in `tests/quant/level-alerts.test.ts`) is the decision core for alerts when the price reaches or crosses a level the user picked. Stated plainly: it is pure logic only. It is not wired to the server, nothing calls it yet, and there is no push delivery. Every default below was chosen, not measured.

One function, `evaluateLevelAlerts`, takes the previous state, the levels, one price sample `{price, atMs}` and the time now, and returns the next state, the alert to send and everything held back with its reason. No timers, no I/O, and the state handed in is not changed.

The rules:
- REACHED: the price comes within 0.1% of a level's price, having been further away first. It fires when the price first gets that close, not on every sample while it sits there.
- CROSSED: the price moves to the other side of a level and is there on every price read for the hold time (5 minutes, met exactly at 5 minutes). The hold counts from the first sample on the far side. A poke through and back inside the hold sends nothing and is recorded as held back. A price exactly on the level is neither side: it does not cancel a cross that is waiting out its hold and is not recorded as a return.
- ENTERED: the price moves into a price band (an unusual-volume area), having been outside it first. The band's edges count as inside.
- The first price read for a level only sets it up. Picking a level the price is already at, or a band it is already inside, sends nothing.
- Once per level, per direction, per session. After an alert, the same level and direction can alert again only when the session has changed and the price has since moved at least 0.3% of the level's price away (the hysteresis). The opposite direction is a separate alert. The session is the trade date from `shared/stockSession.ts`, so the overnight session after 9:00 PM ET belongs to the next day.
- A limit of 6 alerts per session, counted on that same session, so the count and the once-per-session rule cannot disagree: an alert between 9:00 PM and midnight counts toward the next trade date. Events that fire in the same evaluation go out as one alert listing each, and that counts once.
- Quiet hours, 8:00 PM up to but not including 8:00 AM, on the exchange clock (`etClock`), never the device's or server's local time.
- Stale guard: when the latest price is more than 90 seconds older than "now", nothing is sent, the state is left alone and the reason reads "the price feed is behind". A price that cannot be read, or one older than the last one read, is refused the same way.
- Only levels the user picked can send. A hit on any other level is held back with the reason and uses none of the session's count.
- Each event carries its kind, the level's name and price, the price, the time ("10:06 AM ET"), a title, and the level's own sentences from `shared/levelGlossary.ts`: what it means, then the glossary's limit on it (for a positioning level, that it is a model and a tendency). A cross is titled "held on every price read for 5 minutes", which is what was seen. A name with no definition says so. A test scans every sentence the module can produce for buy, sell, should, will and guarantee.
- Tracking for a level that is no longer listed is dropped once it has no alert from this session or the one before, so the state does not grow when level ids change every day.

Choices made while building it that the owner has not seen:
- The hold is judged on the samples given. When two samples are more than 90 seconds apart the hold starts again from the later one, because nothing vouches for the gap. So a caller must sample at least every 90 seconds or no cross can ever count.
- An alert held back for quiet hours or the session limit is not sent later. It is recorded and dropped.
- When a level's price changes (the desk recomputes it), its tracking starts again (the next read only sets it up) but what was already sent this session still counts, so a level that drifts does not alert twice the same way in one session.

Not done: storage for the state and the picked levels, the server loop that would feed it prices, any delivery, any screen to pick levels.

## 2026-12-07: definitions on Heatseeker and the Trade Desk board; the gamma map's turning point mark

Not seen live: none of this was opened in a browser, and CI's UX audit runs without market data, so it does not see these rows filled in. The overlap reasoning below is from reading the markup.

The gamma map's "turning point" mark (Chart tab) wrapping onto two lines at 390 px:
- Found by reading `git log -p`: the wrap is older than the definitions. Before #326 the mark was the bare words in a span with nothing to stop a line break at the space, and it still had nothing after. The table is at least 560 px wide and squeezes its columns once the expiry columns need more than that, so the Level column falls back to its narrowest form, one word per line. #326 did not cause the wrap. It did make a wrapped row taller: two lines plus the tap padding (31 px seen) where two lines of bare text would have been about 25 px.
- Not proven: that it wrapped on a live phone before #326. Nobody recorded a row height then.
- Fix: below 640 px the mark reads "turn pt" (`heatMarkShort` in `shared/tickerHeatmap.ts`, tested) and the chip is held on one line. "turn pt" was chosen over "flip" because it fits: it is no longer than "turning", the word that set the Level column's narrowest width before, so it does not widen the table at 320 px. That is by character count and glyph widths, not measured in a browser. The button's spoken label and the sheet's title still say "turning point". From 640 px up the full words are drawn and held on one line. Each mark chip is also held on one line. Two marks on the same strike can still sit on two lines if the column is squeezed; left alone.

Definitions wired in:
- Heatseeker header: "Turning point" (both forms of the badge), "Largest calming level above" and "Largest bigger-swing level below". The last two are new glossary entries, written after reading `server/heatseeker.ts`: the strike at or above the price with the largest net figure above zero, and the strike at or below it with the figure furthest below zero, among strikes within 5%, 7% or 10% of the price by how far out the expiry is. Each says it is not the Signals ceiling or floor. A comment in `Heatseeker.tsx` says the first has "no distance limit"; the code has one, and the definition follows the code.
- Heatseeker level bands: the PIN, EXHAUST, ACCEL and FLIP chips. Four new entries (pin band, exhaust band, accel band, flip band) from the same file: the 45/25/15/15 score, the cut at 22, the peak rule, the weighted centre, and what each kind means.
- Trade Desk level board (`DeskBoard.tsx`), in a ticker's opened detail: the at / up / down lines and the full level list. A label that joins several levels is split (`levelLabelParts` in `shared/levelGlossary.ts`, tested) so each name opens its own definition. Names the glossary knows there: ceiling above, floor below, pin level, turning point, top and bottom of the priced move. Calendar levels (prior-day high, pivots, session ranges) have no entry and stay plain text.

Not wired, and why:
- Heatseeker's strike ladder labels: the user types them, and each row is itself a button, so a definition button inside it would be a button in a button.
- Level names on Heatseeker's exposure chart: drawn inside the chart, not as page text.
- The closed row of the level board: the whole row is a button.
- `TradeDesk.tsx`'s older cards (the SPY gamma ladder's CALL WALL, PUT WALL, RES, SUP, EXT; the Resistance and Support columns' Call Wall, Put Wall, Zero-gamma flip, Cam H3). They do not use the desk's plain names, so nothing resolves, and what they compute was not read against the glossary. Renaming them is a wording decision left to the owner.

Could not verify:
- Any of it on a real screen.
- Overlap on Heatseeker: the tap box reaches 3 px past a badge or band chip, with at least 4 px to the nearest other text by the class names; not measured.
- Overlap on the level board when two tappable names sit in rows one above the other: the rows in the opened detail now have 4 px between them (2 px before), so by the arithmetic the two 24 px tap boxes share 2 px, clear of the audit's 4 px limit. A label with two tappable names gets a 24 px line so wrapped lines cannot collide.
- The existing "pin level" alias points at the strongest pin's definition ("largest calming total on the map"); the board's pin is the largest calming strike within 1.5% of the price. Left as it was; the owner may want a separate entry.

## 2026-12-07: Signals in the approved look (board E, "Professional heat, with SNIPR")

The owner approved board E and said to start with Signals. Applied to the top card of the Signals tab (`client/src/components/TodayCard.tsx`) and the phone tab strip (`MobileTabBar` in `client/src/pages/dashboard.tsx`). No other tab and not the page header.

What was applied:
- Heat only at the top of the card: a zone with three blurred colour pools (red, amber, pink) that drift slowly (13 and 17 second loops, still under reduced motion) and fade into near-black. In it: the price line, a headline of a few words in poster capitals with a light-to-amber-to-red fill, and an amber bar with the level the headline is about and how far it is from the price. Small text in the zone sits on a solid pill or plate, never straight on the colour.
- The headline is positional only (`shared/signalHeadline.ts`, 9 tests): within 0.05% of the turning point "Sitting on the turning point"; within 0.10% of the ceiling or floor "At the ceiling" / "At the floor"; otherwise "Above the turning point" / "Below the turning point"; with no turning point "Between floor and ceiling", "Above the ceiling", "Below the floor", or, when only one of the two was read, "Below the ceiling" / "Above the floor"; with nothing read "Levels not read" and no bar. It never says which side is the calm one: that still comes from the map's read at the price, in the sentence under it.
- Under the heat: the if-then sentence the card already had (`plan.path[0]`, moved up from the level sheet, same source), then the "In plain words" read, unchanged.
- SNIPR card, then a quieter list of the levels SNIPR left out with a row that opens the full ladder further down the card (the existing "What sits above and below the price now, in order" section). These replace the three level tiles. The three level numbers keep their test ids, and tapping a name still opens its definition.
- Phone tab strip: a pill bar, the active tab amber with dark capitals. Still all 12 tabs, sideways scroll with snap, 46 px tall, same test ids, same swipe.
- The card's own background is near-black on every background style (navy, graphite, black), so the heat fades into it. The rest of the page keeps the chosen style.
- Font: Anton, added to the existing Google Fonts link in `client/index.html` (no font allow-list exists on the page or the server). If it does not load, the capitals fall back to Bebas Neue, which the site already loads.
- CSS: one plain block at the end of `client/src/index.css` headed "Batcave pro heat" (`.bc-poster`, `.bc-fire`, `.bc-heat`, `.bc-heat-pool`, `.bc-card` and the rest).

The SNIPR gate (`shared/snipr.ts`). A strict filter, never a relabel. A level is SNIPR only when both hold:
- It is inside the move options price for the rest of today: the distance from the price is at most the priced move. Exactly at the edge counts as inside.
- The option data is current. With the last session's copy, or a copy held after a failed refresh, nothing is SNIPR: no rows, no role colours, no gauge. The line reads "Option data is from the last session, so SNIPR is not shown. The levels below are from that session." (or "Option data is a held copy, not a fresh read, so SNIPR is not shown. The levels below are from that copy."), and the levels are in the quieter list under it with their numbers and distances.

And:
- When the priced move was not read, nothing is SNIPR. The line reads "The move options price for the rest of today could not be read, so SNIPR is not shown. The full ladder is below." and the levels are listed below it, unranked.
- When no level passes, the card holds its line alone ("No level is inside the move options price for the rest of today (±68)").
- A pin standing in for a missing ceiling or floor is named "pin level", with the pin's own words, and is not used for the headline or the gauge. With either end of the gauge unknown, no gauge is drawn.
- The row under it counts the mapped levels outside the priced move, one per price: "Out of range · 13 more levels". With no priced move, or data that is not current, it does not call anything out of range.
- The limit of the priced move is one tap away, in "How these levels are counted": it is the at-the-money call and put for today together, measured from the current price, so late in the day it covers only the time left, and about 2 sessions in 5 move further.

Where the priced move comes from: the `/api/odte/map` response the card already fetches, field `range.straddle` (`shared/odteMap.ts`, `OdteMap.range.straddle`: the at-the-money call and put together). It is the same number the plain read gives as "a move of about N points either way". No new request and no new number.

Left out on purpose: the turning point row no longer repeats "price is on the calmer / bigger-swing side" under its name (the sentence and the plain read above it say it); the distance under each name is now in points, not percent.

Checked by running: the full quant suite (the new tests included), and the new CSS drawn in headless Chrome from a static page with sample numbers at 320, 390 and 1440 px wide (headline wraps inside the card at 320, no sideways overflow, pill bar and SNIPR rows as on the board).

Seen in CI's own screenshots of the built app (run 47772440793, commit a6253b4e): the demo edition at 1440 px with sample data drew the heat zone, "At the ceiling", the amber bar "7,250 ceiling, 7 points above the price", SNIPR with "2 levels inside today's priced move (±25)" (ceiling 7,250 and turning point 7,237), the floor as "none within 2%", and "Out of range · 6 more levels"; the phone shots (393 px) drew the pill bar and the card's unavailable state on near-black. Type check: no errors. UX budget: all checks pass.

CI caught one fault on that run: the poster capitals turned a missing level's "n/a" into "N/A", and the demo check reads that text as drawn. The level numbers no longer force capitals.

After the independent review (same day, same change):
- SNIPR now shows nothing when the option data is not current (it had listed the last session's levels with a note: a relabel, not a gate).
- Light theme: the card is near-black in every theme, and its text below the heat took the light theme's dark colours. Inside the card the theme colours are now the dark theme's own values (`html:not(.dark) .bc-surface` in `index.css`, a copy of the `.dark` block, held to it by `tests/quant/signals-pro-heat.test.ts`). Measured in headless Chrome on a static page with the real theme blocks, light theme, against the card's #070708: ordinary text went from 1.12:1 to 19.29:1, muted text from 3.51:1 to 8.27:1. Dark themes measured unchanged (black: 19.29 and 8.27; navy: 17.78 and 9.14).
- The line says "the move options price for the rest of today", with the 2-in-5 limit one tap away.
- Under reduced motion the heat pools also drop `will-change`.
- Level numbers on the rows and the bar show cents when the price is under 1,000 (`levelText` in `shared/signalHeadline.ts`), so they agree with the distances beside them; index-sized prices stay whole numbers.

Finishing pass (same day, after main gained the level alerts, the wrap and dense props on the definitions, and the crypto Majors model; main merged in, its behaviour kept, the look on top):
- Not current, said plainly with the time: the SNIPR line now reads "Option data is not current: it is from the last session. SNIPR ranks nothing on it. Last good data: 4:54 PM ET on Friday, December 4, 2026. The levels below are from that read, unranked." (or "the last refresh failed" for a held copy). The time is when the option quotes were last fetched well (`dataFacts.fetchedAtMs`, the chain's own time when that was not recorded), in New York time with the full date (`lastGoodText` in `shared/snipr.ts`). When no time was recorded the line says so. State `not_current`, every level in `unranked`, nothing in `shown` or `outOfRange`: tested across both kinds of old data, five sizes of priced move, an index and a stock, and a pin.
- The limit of the priced move is now in view, not only one tap away: under the SNIPR line, "Priced, not counted: at this price options imply about a 2 in 5 chance of the session ending outside that move." It shows only when a priced move is cited (levels inside it, or none inside it). The 2 in 5 is implied by the pricing (the at-the-money call and put together are about 0.8 of one typical move), not a count of past sessions, so it has no n to give, and the sentence says so. Second review: the first wording ("price ends the session outside that move about 2 times in 5") read as a counted record. It is now one sentence in one place (`PRICED_MOVE_LIMIT` in `shared/levelGlossary.ts`), used by the card's line (`SNIPR_LIMIT`), the note one tap away (`SNIPR_MOVE_NOTE`) and the two tap-to-define rows "TOP / BOTTOM OF THE PRICED MOVE", which had said "About two sessions in five end outside a move priced this way". A test holds the three together.
- The one-line read under the headline is in the voice the owner chose ("sharper edge": short lines, the number early, active verbs, the hedge once, no instruction): "Above 7,298, swings tend to stay small. Lose it and the tape tends to speed up." / "Below 7,298, swings tend to run bigger. Clear it and the tape tends to calm down." (`signalRead` in `shared/signalHeadline.ts`). The side is the map's read at the price, as before. With no read of the side: "7,298 is the turning point. The map does not say which side of it is the calm one." With no turning point: "No turning point was read on today's option map." The plan's longer if-then sentences are unchanged and one tap away, under "What to watch, step by step".
- Second review, the read line: each of its two sentences now carries its own hedge (the first pass hedged only the first, which left "the tape speeds up" as a flat claim). And on option data that is not current, judged by the same test SNIPR uses, the line no longer speaks in the present tense: it opens "On the last session's map: below 7,298, swings tend to run bigger. ..." (or "On the last good read of the map: ..." after a failed refresh), and without a turning point "No turning point was read on the last session's option map." Tested for every combination of side, turning point and kind of old data.
- Other lines shortened in the same voice: "No level was read. SNIPR has nothing to rank."; "The move options price for the rest of today could not be read. SNIPR ranks nothing without it. The full ladder is below."
- iPhone web view: the page header already pads by `env(safe-area-inset-top)` and the phone tab bar's `nav` by the bottom, left and right insets, with `viewport-fit=cover`; a test now holds all four. The three older rules in `index.css` that set `backdrop-filter` alone (`.vault-chip`, `.vault-card`, `.take5-panel`) now carry `-webkit-backdrop-filter` too, and a test fails if any `backdrop-filter` line in `index.css` lacks it. The pill bar and the Signals card use no backdrop filter of their own (solid near-black).

Not verified in this pass:
- Nothing here was seen in a browser by the author: the changes are wording, one 12 px line in the SNIPR card, and CSS prefixes. Layout at 390, 768 and 1232 px rests on CI's UX audit, whose phone runs have no market data, so the SNIPR card with rows is not measured at phone width there.
- The "not current" line is four short sentences; how many lines it takes at 390 px was not seen.
- The safe-area insets and the blur on a real iPhone 17 or in the iOS app's web view: not seen.
- That Tailwind's `backdrop-blur` class (header on wide screens, phone nav) emits the `-webkit-` form in the built CSS: expected from Tailwind 3.4 with autoprefixer, not read from a build.

Not verified:
- The light theme: seen only as computed colours in a headless render of a static page, not in the built app and not by eye.
- Phone width with market data: not seen.
- Not seen by the author in a live browser, and not with live Schwab data: only CI screenshots of sample data, and a static page.
- Not seen on a real iPhone.
- The heat zone and SNIPR rows at phone width in the real app: the phone runs in CI have no market data (the UX audit sees the card's "unavailable" state and the pill bar), and the demo's phone shot is scrolled past the card. Phone width was seen only on the static page.
- How readable the headline is over the amber pool on a real screen, and whether the drifting blur is smooth on an older phone.
- The gauge and the "Out of range" count against a live map.

## 2026-12-07: Majors model on the Crypto tab (BTC, ETH, SOL, LTC)

Owner request: the Crypto tab should also carry models for the coins with real value (BTC, LTC, ETH, SOL), worked out with the market tie and macro conditions like the model on the Models tab, with a clean summary for each horizon (day, week, month, 3 months) and the levels in a clean map.

Assumption (placement was not answered): it lives inside the Crypto tab as a "Majors" section at the top; the existing scanner follows under a "New coins" heading. Nothing in the scanner changed.

What was built:
- `shared/coinProjection.ts` (pure; `tests/quant/coin-projection.test.ts`, 16 tests): every number and every sentence.
- `server/sources/cryptoMajors.ts`: `readDailyCandles(coin)` and `parseCoinbaseDailyCandles`, with LTC-USD added for this read only.
- `server/coinProjection.ts`: reads the bars, QQQ's settled closes (BTC only) and the stored macro readings, and hands them to the pure builder. Nothing is saved.
- `server/cryptoContext.ts`: `macroRecent(limit)`, the same six stored series the Crypto context already lists, with their last few readings.
- `GET /api/crypto/majors-model?coin=BTC|ETH|SOL|LTC` (`server/routes.ts`); any other coin answers 400 with the allowed list.
- `client/src/components/CoinProjectionCard.tsx`, mounted in `CryptoPanel.tsx`: coin picker, the header sentence, four horizon summaries (2 x 2 on wide screens, stacked on phones), the map (inline SVG, a separate drawing for phones), the legend, the dated highs and lows, the link sentence, the macro list, and the longer explanations behind "More detail" (closed by default).

Data source: Coinbase Exchange, keyless, `GET https://api.exchange.coinbase.com/products/{BTC|ETH|SOL|LTC}-USD/candles?granularity=86400`. One request returns the latest 300 daily bars as [time, low, high, open, close, volume], newest first; the newest row is today's unfinished bar (a bar runs midnight to midnight UTC). It is the exchange the majors strip already reads, with the same user agent, 8 second timeout and status-only errors. Bars are cached 5 minutes; a failed refresh serves the last read for at most 30 minutes with its real read time, then the model says the history did not come back. The built answer is held a minute, and one up to 10 minutes old is returned at once while a fresh one is built behind it. Each coin is read once at start-up.

Formulas, in words:
- Price: the close of today's unfinished bar (the latest trade), with the time it was read; if that bar is missing, the last completed close, and the header says so.
- One-day size: over the last 60 completed daily closes (59 changes), each day's log change is squared, the squares are averaged and the square root is taken. No average drift is subtracted and none is projected. Refused under 30 closes, when the closes never moved, or when the newest completed bar is more than 2 days old.
- Horizons: 1, 7, 30 and 90 calendar days; the size is multiplied by the square root of the days (crypto trades every day).
- Ranges: today's price times e to the power of plus or minus z times the horizon size; z is 0.674 for the middle half and 1.2816 for the middle 80%. The middle is today's price.
- Link (ETH, SOL, LTC to Bitcoin): ordinary least squares of the coin's daily log changes on Bitcoin's over the last 60 shared closes: the slope, the share of movement explained (r squared) and the count. Refused under 30 changes.
- Market tie (BTC to QQQ): the same, on dates both have a close (QQQ's settled closes from Schwab, read the way the stock projection reads SPY's); a weekend is one change for both. Not read in the demo edition (its stock prices are simulated) or when Schwab cannot answer; the card then says the link is not drawn and why.
- "If Bitcoin is strong / weak" (for BTC: "if QQQ"): the coin's price times e to the power of plus or minus slope times 0.674 times the other series' horizon size. The other series' one-day size is its squared changes over the same window divided by the calendar days the window spans, so weekends count for QQQ.
- Levels: the highest daily high and lowest daily low of the last 7, 30 and 90 completed bars, each with the day it was set (from closes, and said so, if a bar has no high or low). Levels at one price share one label on the map. The map's price axis is a log scale.
- Macro conditions: the stored FRED readings (10Y and 2Y Treasury yield, broad dollar index, high-yield credit spread, Fed balance sheet, consumer price index), each with its value, its date in full and its direction over the last 5 stored readings. They are context only: no weight, not inputs to the ranges, and the card says so.

Checked while building: the full quant suite; the three new source files under TypeScript 6 strict with stand-ins for the libraries that are not installed locally; the card rendered in Chrome from made-up price series at 375, 393, 820, 1180, 1440 and 1920 px wide with the UX audit's own measuring function (no sideways overflow, no clipped, off-screen or overlapping text, no tap target under 24 px, no text under 10 px) in the read, loading and unread states.

Review follow-up (same day): on a phone the card ran to about 2,300 px before the scanner. The four horizon tiles now sit two per row at every width (figures only on a phone, the full sentence from 640 px up), the link is one line (`linkSummary`), and the dated highs and lows, the full link sentence, the macro list and the full horizon sentences are behind the closed "More detail". Measured on the stand-in page: about 1,400 px at 375 and 393 px wide, with the audit's measure function clean, open and closed. The section's subtitle no longer reads as a forecast (`MAJORS_SUBTITLE`).

Not verified:
- Not seen in a browser on the real site, with real prices, the site's own fonts or the real page around it; the Chrome check above used a stand-in page.
- Whether the Coinbase endpoint answers from Railway. It could not be reached from the build sandbox, so the row layout is taken from Coinbase's published documentation, not from a live answer.
- Coinbase reachability from Railway is unconfirmed until the card is seen live with real prices.
- The macro readings are context, not inputs, pending the owner's decision on whether and how they should enter the model.
- The BTC to QQQ link with real Schwab data.
- No saved-and-graded record yet. The ranges are not saved and checked against what happened, as the stock projections are; until they are, "middle 80%" is a size taken from recent movement, not a measured rate. That is the next step.

## 2026-12-07: Majors model audit, and the coin chart redrawn in the style of the Models projection

Owner, 4 AM ET on his phone, looking at the Majors card: "I want this crypto model to be like the models tab projection and verify integrity of calcs on how we weigh price and what output is shown." Two jobs, in that order. Branch `feat/coin-map-audit`.

### Job 1: what was checked, and the result

Every figure was worked out a second time by a separate calculation that shares no code with `shared/coinProjection.ts` (`tests/quant/coin-audit.test.ts`), from one fixed set of 150 daily bars plus an unfinished bar.

| Check | Result |
| --- | --- |
| One-day size: root mean square of the 59 log changes between the last 60 completed closes | Pass. Matches the separate calculation to 12 digits. |
| The unfinished bar is in none of the sums (size, highs and lows, link) | Pass in the normal case. One defect fixed, next row. |
| A bar read just before midnight UTC and served just after it | Defect, fixed. The split between completed and unfinished bars used the clock at serving time, so for up to 5 minutes after midnight UTC (30 minutes if the exchange was failing) a bar read a few minutes short of complete was counted as a completed close, and the header said today's bar "did not come back". The split now uses the time the bars were read. |
| Quantiles: "middle 80%" and "middle half" | Pass. 1.2816 and 0.674 are the normal curve's 90% and 75% points (checked by integrating the curve, no table); 0.674 against 0.67449 moves a price by under 0.05%. They are normal-curve quantiles of a size taken from recent swings, not counted from past outcomes, and the card and its details say so. |
| Horizons scale with time | Pass. Width in log terms grows with the square root of 1, 7, 30 and 90, exactly. |
| Calendar days for a market open seven days a week | Pass. 60 closes span 59 calendar days; nothing is scaled by trading days. |
| Dates ("to Jan 6, 2027", "to Mar 7, 2027") | Pass. New York date plus 1, 7, 30, 90 days; also right in the evening when New York and UTC disagree on the date. |
| No drift | Pass. The middle is today's price at every horizon and the two edges are the same percentage move either way. The card now says so in its second line and on the chart ("Middle"), not only in the details. |
| The figures on the owner's screen at 4:04 AM ET | Pass. One price ($48,673) and one one-day size (3.52%) reproduce the month and 3-month ranges, both middle halves and both pairs of QQQ figures to within rounding. |
| Highs and lows | Pass. The extremes of the last 7, 30 and 90 completed bars. Today's unfinished day is not counted; the details now say so. |
| (a) "If QQQ strong / weak" | It is a slope (least squares of BTC's daily log changes on QQQ's, last 60 shared closes, 59 changes) times the top or bottom of QQQ's own middle half, sized per calendar day. The range itself does not use QQQ: with no QQQ data the four ranges are the same to the cent. Three defects fixed: (1) the phone tiles showed the two figures with no count beside them; the count is now in the legend, the one-line link and each sentence. (2) Nothing checked whether the link was weak or held steady; it is now measured again on each half of the window and the line is drawn only when QQQ explains at least 10% of the coin's daily movement and the two half slopes share a sign with the smaller at least half the larger. Otherwise no line is drawn and the card says why, with the numbers. (3) "Strong / weak" did not say what it meant; the lines are now "if QQQ ends high / low", defined one tap away. The same rules apply to ETH, SOL and LTC against Bitcoin. |
| (a) wording of "context only, not inputs" | Reworded. The macro readings feed neither the ranges nor the what-if lines; the details now say the range uses the coin's own closes and nothing else. |
| (c) stale or failed reads | The price carries its read time (pass). Added: a read older than 15 minutes, or a refresh that failed while an older answer is on screen, is said in amber with the time of the read. Added: the link is refused when the other series' newest shared close is more than 5 days behind the coin's (a stale QQQ history could otherwise be used with only the dates in the details to show it). Missing history, too few bars and an old newest bar were already refused with the reason. |

### Job 2: the chart

`shared/coinChartLayout.ts` (pure, `tests/quant/coin-chart-layout.test.ts`) places everything; `CoinProjectionCard.tsx` measures its own width and draws at one unit per pixel, so 10 px text is 10 px on the screen.

- Three paths from now through day, week, month and 3 months: High of range, Middle, Low of range (the owner's names), a dot at each step and the price at each dot. No targets and none of the words for them.
- Recent highs and lows as labelled lines; every name sits in a column on the right, one 24 px row each, pushed apart when they would collide and joined to its line by a leader. Each name opens its definition (`DefineLevel`, six new glossary entries). A phone names at most the five levels nearest today's price; the rest are listed under the chart with a count. A level type `area` is reserved for volume areas.
- The what-if lines, when drawn, are thin grey dots with their own rows.
- The step axis says it is steps: "steps, not time: 1, 7, 30, 90 days".
- One line per horizon above the chart: the range, then the nearest mark above and below today's price and whether each sits inside the range.
- Wording on the card follows the owner's "sharper edge" voice for headlines, labels and one-line reads; definitions and the longer notes stay in full sentences. Before and after of each string is in the pull request.

Review follow-up (same day, second commit): (1) Bitcoin's bars are cached apart from the coin's, so the completed-day rule now also uses the time Bitcoin's bars were read; QQQ is not affected (held at most an hour, and its daily bar is final from 4:00 PM Eastern). (2) The one-line link is past tense and claims no cause: "Moved about 1.4x QQQ over these days. QQQ's moves line up with about 62% of its daily movement (n = 59 changes on days both trade; ...)". (3) The second line and the glossary say the range assumes 1 in 5 outside and that the desk has not yet counted how often. (4) One phrase for n everywhere, and the details say QQQ closes at 4:00 PM Eastern while the coin's day ends later, so the measured link may be a little understated.

Tests: 3 files, 33 tests (17 updated, 16 new). Full quant suite: fail 4, the same four as on main.

Not verified:
- Not seen in a browser on the real site. The chart was drawn in Chrome from the layout function's output on a stand-in page at 326 px and 760 px wide; the React component itself was type-checked only against stand-ins for the libraries, which are not installed locally. CI is the real type check and UX audit.
- The BTC to QQQ link with real Schwab data, so it is not known whether the live link passes the new rules or the line now reads "not drawn".
- The thresholds (10% explained, half slopes within a factor of two, 5 days) are operating choices, not estimated; the owner may want them looser or the line kept with a warning instead of dropped.
- Still not graded: the ranges are not saved and checked against what happened.

## 2026-12-07: Models tab path chart on a phone, and what its end points are

Owner, on his iPhone at 4:05 AM ET on Monday, December 7, 2026 (market closed, S&P 500 about 7,297): "clean up on how this populates on iPhone and make it easier to read with more defined chart" and "verify integrity of calcs on how we weigh price and what output is shown".

Found (read from `server/models.ts`, `server/impliedScenario.ts`, `shared/horizonExpectedMove.ts`):
- The three path end points are levels, not forecasts. Bull ends on the upside target (the zero-vanna price when it is above the ceiling, else the ceiling times 1.008, or times 1.005 when no zero-vanna price is read); with no upside target, the ceiling; with neither, the price times 1.01. Base ends on the strongest pin (the strike with the largest net positive hedging total within 15% of the price); with none, the turning point; with neither, the price. Bear ends on the downside target (the zero-charm price when it is below the floor, else the floor times 0.992, or times 0.995 when no zero-charm price is read, never lower than two VIX-sized moves under the price); with none, the floor; with neither, the price times 0.99; and never more than 3% (day), 5% (week), 7% (month) or 12% (quarter) under the price. The points in between are straight-line steps toward the end, bent through the second pin or turning point (bull) or the turning point (bear) when that level lies on the way.
- The line that ended on 7,486 was the base path, not the bull path. Its end is the strongest pin, which is searched within 15% of the price with no limit tied to the day's move, so it sat 189 points from the price on a day priced for about 68. That is the definition working as written, not a wrong strike. It is a model question (below), so it was labelled, not changed.
- The axis tick "CLOSE 7,486" was a defect in what was shown: the server writes the last waypoint label as the time plus that path's end value, and the chart took the base path's label for the axis.
- "FASTER ABOVE 7,306" under "TURNING POINT 7,330": the level is the first strike at or above the price where a running total of strike-by-strike hedging figures, counted up from the price, drops below zero. "Above" is right (it is only ever searched upward from the price). The sentence was wrong: it said the positioning "stops calming moves" there, which is untrue when the price is already under the turning point. The two are different counts and can disagree.
- Odds. BULL / BASE / BEAR in the header and audit box: a close at or above the price plus one move of the view, at or below the price minus one, or in between. Read from the option-implied curve for the view's expiry when one is accepted (at least 10 quotes and 60% coverage), else a hand-set split (base 37%, plus or minus 8 points by side of the turning point, tilted by the VIX curve and by a ceiling or floor within 0.5%). Range odds beside the paths: the chance of a close above, between or below two splits set halfway between the path ends; when the base end is outside the other two, the price stands in for it. The size of the move: the same-day at-the-money call plus put for the day view; else the VIX turned into a one-day move times 0.55 (hand-set); other views use the implied curve, else the VIX (9-day VIX for the week; times 0.85, hand-set, for the quarter); else a fixed 1%. No 10:1 SPX/SPY conversion is used: the SPX view on the SPY chain is scaled by the live ratio or is unavailable.

Changed:
- `shared/modelChartLayout.ts` (new, tested): even round axis numbers; which levels are named on the chart; label positions in a right-hand gutter that never come closer than a set gap, each with a leader; the cut where a path leaves the move band; which level a path end is; a time tick with no price in it.
- `shared/modelChartWords.ts` (new, tested): the words at each path end, the legend, the band caption and the plain odds note.
- `client/src/components/models/ModelPathChart.tsx` (new): the chart, drawn as plain SVG with the names as HTML buttons. On a phone the nearest five levels are named (turning point, floor and ceiling always) and the rest are counted and left to the list. Each path has its name, end value and the level it ends on at its right end; it is solid inside the move band and faint past it, with the distance past it in points; the three differ by line style and end marker as well as colour. The price is marked and named. Each level name opens its definition.
- `ModelsPanel.tsx`: the note under the odds is plain sentences with the technical note behind "How this is worked out"; the ladder heading stacks above the side note on a phone; ladder names open definitions; the "Close" row of path ends is named "Path ends".
- `RegimeHeadline.tsx`: solid background (it was a 15% tint over a 40% backdrop, so page text read through it where it pins, on screens 900 px tall and over); on a phone it is one line (label, read time, a More button) that opens to the sentence and facts.
- `shared/modelLevelWords.ts`, `shared/levelGlossary.ts`: the FASTER ABOVE sentence and where its number comes from.

Dropped from the path chart: the hover tooltip, the weekly per-day price prints, the unlabelled purple time-decay flip lines and the yellow flip-zone band. The flip prices are still in the ladder and the right rail.

Checked: CI's demo edition (sample data) draws the real chart; the first run's screenshot showed the names overlapping, because the site's legibility floor lifts `text-[10px]` to 11 or 13 px with a taller line and the rows were sized for 10 px. The label sizes are now set in pixels on the labels and the rows are sized from them. CI now measures the chart on the sample data at 390, 768 and 1232 px (no two names touching, text inside its row, nothing off the right edge, at most five level names on the phone, every name a 24 px tap target, no price on the time axis) and saves a screenshot of each.

Not verified: the new chart has not been seen on the live site, with real prices, or on a real iPhone. CI's UX audit runs without market data, so it sees the Models tab without a chart; the demo check above is what covers the chart.

Review follow-up (same day): the caption calls a level "a marker in the model, not a forecast" (it said "a target", which reads as a price to aim at) and says the shape between a path's start and end is drawn, not estimated. The audit box prints its time-decay flip row with one flip or more (`showFlipRow`; it needed two, so a single flip with no turning point had shown only as a purple line on the old chart). The strip's two read-time notes have different test ids and its phone More button is 36 px tall.

Open for the owner:
- The base path ends on the strongest pin wherever that is within 15% of the price. Keep it (now drawn faint past the move and labelled), limit the search to the move band, or draw a base path only when its end is inside the bull and bear ends.
- With hand-set odds the right rail still prints the base odds "near" the base path's end even when that end is outside the other two (`shared/scenarioRegions.ts`). Not changed here.
- The scenario lines under the ladder still say each path "closes" in a 0.1% band around its end.

## 2026-12-07, live reads

Monday, December 7, 2026. Read by the lead session in a browser on the live site at the sizes stated. Recorded as observed; nothing here was checked on a real iPhone.

- **4:54 AM ET, phone width, commit 44831a12.** Signals showed "AT THE FLOOR", floor 7,290. SNIPR had two levels inside ±56: turning point 7,343 and floor 7,290. Ceiling 7,375 was in the out-of-range card. Pill tab bar with 12 tabs. No sideways overflow. Not checked on a real iPhone.
- **5:16 AM ET, phone width, commit 8409ecbb.** Crypto Majors, BTC $47,993. Ranges: day $45,876 to $50,207, week $42,594 to $54,076, month $37,487 to $61,443, 3 months $31,285 to $73,624. The QQQ what-if was drawn (0.8x, 22%, n = 59; 1.2x in the first half, 0.7x in the second). Rough: crowded right-hand labels near the top, a level line through the week-low price, and "if QQQ ends low" sitting on a line.
- **5:58 AM ET, phone width, commit 18c68aee.** Models chart clean. With the fallback move ±49: magnet path 7,491 (145 past), bull path 7,434 (88 past), bear 7,254 inside.
- **10:06 AM ET, 1232 px.** Priced move ±51. Magnet 7,412 (112 past), bull 7,348 (49 past), bear 7,175 (23 past). The odds events were a close at or above 7,300 and at or below 7,198, so the path ends and the odds describe different prices. Scorecard on the tab: 19% directional hit rate over 16 calls; "no demonstrated skill", n = 4 sessions. Not found in that pass (not called broken): the flow collector's "Read so far today" line; the options-sides lines for NVDA, TSLA, SPY and AAPL; the magnet and key marks on Outlook pivots; the Crypto plan size line.
- **12:51 PM ET, phone width.** S&P 500 7,204 (-1.25% on the day, high 7,266, low 7,204). Signals: "BELOW THE TURNING POINT" 7,289, priced move ±25, SNIPR "No level is inside", "CEILING ABOVE none within 2%", "FLOOR BELOW none within 2%". At the same time the Models tab's intraday chart labelled CEILING 7,211, TURNING POINT 7,290, FLOOR 7,161. The two tabs disagree on whether a ceiling and floor exist near the price. Cause found (#335, open, not merged): two measures, not a defect. Signals (`shared/odteMap.ts`): one expiry, open interest alone, calls set against puts, a strike named only where the result leans against moves, within 2% of the price and at least 1% of the map. Models (`server/models.ts`, `extractLevels`): the Signals levels when they exist, otherwise the largest call strike at or above the price and the largest put strike at or below it, across the expiries up to 2 days out. Each is picked again from the current price, so 7,211 was the Models floor at 10:06 AM and its ceiling at 12:51 PM. #335: Signals rows say "none within 2% on this expiry" and where the morning's level is now, with one line naming both measures; Models rail, ladder chips and intraday chart tag a fallback level "model's own count" (definition behind the tap); the source line says "the expiries up to 2 days out". Not done: the tag on the Models path chart's gutter label (`client/src/components/models/ModelPathChart.tsx`, being edited on two other branches). Also in #335: the CI page check for the setup log and event replay cards waits for their data before counting (it read 0 at random). Crypto: BTC $47,496, 4 new coins on Watch, none on Enter, all agents running.

Also recorded:

- Vercel's commit status shows "Deployment rate limited, retry in 24 hours" on recent commits. Vercel is not the deploy target; Railway serves the site.
- #331 (`docs/PHYSICS_ENGINE_SPEC.md`) is open, reviewed and revised, not merged.
- iOS: the owner runs an older Capacitor project ("Batcave-iOS 4") pointed at https://pleasant-reprieve-pulse.up.railway.app. It loads the live site, so site changes reach it without a rebuild.

Open for the owner:

- Whether Models paths should end at the priced-move edges.
- Coin chart line colours.
- Short prices such as "$62.3k".
- An older SPY scenario chart on the Models tab still uses desk jargon ("Put Wall", "Gamma Flip", "FLUSH LOWER").
- The strip above the Signals card still has the old look.
- The chain chip reads "2026-12-07 chain" instead of a full date.

## 2026-12-07, 10:43 PM ET onward: liquid glass, the clean pass (subtle tint, the material, calmer chrome)

Owner, live on his iPhone: "the liquid glass has to be clean like APPLE". What makes it Apple-like: "whatever will appeal the cleanest". How much colour behind the glass: a subtle tint (a faint warm or cool wash that follows the read; mostly neutral dark glass). It was a strong ember glow (mood warm, Frosted 0.5). Standing taste kept: Batcave's own look, professional, nothing slanted, Anton capitals on names and numbers. Shared tokens, the backdrop and shared surface classes only; no Models component touched (PRs #343 and #344 are open there).

What changed:
- The tint (`shared/glass.ts`, `BACKDROP_POOLS`): about a third of the first palette's colour strength where all three pools meet (the page's shift, red minus blue: warm 57, 50 and 48 in navy, graphite and black, was 165, 152 and 148; calm 42, 49 and 52, was 124, 137 and 142), and less everywhere else because the pools now fall off like a bell. Lower saturation (52 to 63%, was 84 to 100%): warm is a muted amber `rgb(206 142 70)` (never red, hue 30 to 33), calm a slate blue `rgb(64 112 210)` and a muted teal. Opacity 0.24 / 0.08 / 0.09 warm, 0.26 / 0.08 / 0.09 calm, half of warm when the side is not read.
- The pools (`GlassBackdrop.tsx`, `index.css`): bigger (200, 170 and 150 vmax, was 150, 130 and 100), softer (a bell-shaped fall-off from the centre, close to a Gaussian, in place of a flat disc with a linear edge), slower (64, 82 and 98 s per cycle, was 34, 46 and 58) and smaller moves (at most 6 vmax and 6% scale, was 10 vmax and 12%). Still three 128 px canvases, transform only, paused while scrolling, on a hidden tab and under reduced motion.
- The material (`index.css`, "The material"; numbers in `GLASS_MATERIAL`), dark themes on glass only: the outermost card of each stack floats on a soft two-part shadow (`0 1px 2px` at 28% black, `0 14px 36px -14px` at 65%) with a 1 px rim of light inside its top edge (white 7%, an inset line that follows the corners and fades round them); cards with the default border take a 1 px white hairline at 8% in place of the grey; outer cards with the default 12 px corner take 16 px. A card inside a card stays a quiet fill (no shadow, no rim, 12 px). A focus ring on a card is kept (its shadows come first). A card with a coloured border or a corner of its own keeps it. The Signals card takes the hairline and the shadow and keeps 12 px (its heat headline is drawn to that corner).
- Nothing in the material sits under text: no gradient or sheen across the card face (a vertical sheen over the title area would lighten the ground under titles, and every pair checked at its Solid figure would need a lift), the rim is the 1 px line inside the border, the shadow is outside. So the contrast proofs are the fills' alone, and the tests fail if a card rule ever draws a gradient or image over its fill.
- The chrome, the same material and quieter: one hairline colour for every glass edge (`--bc-glass-border`, white 8%, was the text colour at 10%); the blur under the header, the regime strip, the phone tab bar and sheets saturates 120% (was 150%, which made the tint pop through the chrome); the trade environment strip and the tape take the hairline in place of their grey edges; dialogs and sheets take the rim over their own shadow; the phone pill bar takes the hairline and the rim, and its two edge fades now match its glass fill (they were opaque and drew two dark caps on the glass bar). No other glow was found in the shell; the Signals heat headline is unchanged.
- Settings preview: a slice of the page with the faint wash behind one pane drawn in the material at the chosen value (hairline, rim, shadow, 16 px on glass; the card's own border and 12 px at Solid).
- `script/glass-text-lifts.ts`: it looked for "/* Coloured text on glass." while the block starts "/* Coloured text on glass (dark themes", so a rerun added a second block instead of replacing the first. Fixed; the block was regenerated once.

Card blur (backdrop-filter on the outermost card only): measured and left off.
- Measured in headless Chrome at 390 x 844, 3x pixel ratio, CPU slowed 4 times, a page with the real backdrop (same pools, same drift) and 16 glass cards, three runs each: without card blur 228 to 240 frames in 4 s of drift (mean 16.7 to 17.6 ms, 0 to 11 frames over 20 ms) and 226 to 240 while scrolling (0 to 14 over 20 ms); with blur(19px) on each card 93 to 134 frames in 4 s of drift (mean 30 to 43 ms, 55 to 77 over 20 ms) and 108 to 130 while scrolling (59 to 82 over 20 ms). Headless Chrome composites in software, so the numbers are worse than an iPhone's GPU would give, but the direction is plain: about half the frame rate.
- It would show nothing: a blurred copy of a faint bell-shaped wash is the same wash.
- It would break the layering the contrast proofs rest on: each blurred card becomes a stacking context, which lifts the underlays inside it (z-index -1) above the card's own fill and would cover the tint of a card that has one.
- CI keeps failing on any backdrop-filter inside the page content.

Contrast, computed (tests/quant/liquid-glass.test.ts; every slider step, every mood, all three pools stacked at full strength):
- Grey label text straight on a card at Clear, the lowest case on a card: 5.81:1 (black theme, warm), was 5.10.
- The lowest figure overall is unchanged in kind: a dimmed level name on the Models path chart, 4.61:1 (was 4.60; the chart keeps its own near-opaque ground, so the pools barely reach it). Tinted boxes: 4.80:1 in a dialog (no pools under a dialog), unchanged.
- Coloured text lifts on glass (`script/glass-text-lifts.ts`, regenerated): 54 of 212 class-theme colours are drawn lighter on glass (9 of them also more opaque), was 68 (13); the largest step is 18.5 points of lightness, was 26. None added; 14 no longer needed (among them text-red-400, text-rose-400, text-violet-400, text-purple-400, text-slate-400, text-zinc-400, text-emerald-400/80). The rule still holds everywhere (closest: 4.37 against 4.37 at Solid, a lime at 60% in a 20% amber box in a card).
- Light theme: solid, unchanged. Solid: unchanged (every new rule is scoped to "not solid" and the dark themes; CI compares computed styles with main's classes at 390, 768 and 1232 px).

Guards changed: the tint is now held to "subtle" both ways (the page's shift under all three pools between 35 and 65 warm and 30 and 60 calm, a card at Clear between 15 and 35 warm and 10 and 30 cool, no dark pool over 65% saturation or 0.26 opacity, drift of a minute or more, a fall-off with no plateau); a new test holds the material (rules glass-only and dark-only, nothing drawn over a card's fill, a 1 px rim, the hairline only on the default border, the corner only on outer default cards, no blur on cards, a `-webkit-` twin before every backdrop-filter in the stylesheet). CI's colour checks moved from "strong" to "there but faint" (the gutter 10 to 50 warmer than at Solid, a card 6 to 32 warmer at Clear, the calm side 8 to 49 bluer) and it now measures the material on a probe card at each preset (rim and shadow, 16 px, the hairline and no blur on glass; a nested card with no rim and 12 px; at Solid no rim and 12 px).

Not verified: not seen on a real iPhone; the frame figures above are from headless Chrome, not a phone; the spacing between cards is each tab's own (not changed here, so as not to touch the Models components).

## 2026-12-07: liquid glass shell (app-wide surfaces, backdrop, Settings control)

Owner: "make it smooth ... the way ios feels its much more elegant ... we are not to copy here ... a liquid glass thing in settings where we can change the opacity of it". Answers: everything turns to glass, charts included; slow heat behind it that follows the read; a slider and three presets saved on each device; the shell first, each tab's wording and layout later. This is the shell only: no wording, data, logic or tab layout changed.

What changed:
- `shared/glass.ts` (new): one number, 0 (Clear) to 1 (Solid), and the only place that turns it into alphas. Floors (the alpha at Clear; everything is opaque at Solid): dark themes card 0.55, chart 0.68, sheet 0.72, header, tab bar and desktop tab row 0.82; light theme card 0.55, chart 0.68, sheet 0.90, header 0.90. Frosted (0.5) is the default: card 0.775, chart 0.84, sheet 0.86, header 0.91. Also the backdrop colours and the contrast arithmetic.
- `client/src/index.css`, block "Batcave liquid glass": `--bc-glass` on `<html>` drives `--bc-a-surface`, `--bc-a-chart`, `--bc-a-sheet`, `--bc-a-chrome`, `--bc-glass-bg`, `--bc-glass-blur` (26 px at Clear to 12 px at Solid) and `--bc-glass-border`. Classes: `.bc-glass` (blurred, with its `-webkit-` twin), `.bc-glass--sheet`, `.bc-glass-strip`, `.bc-glass-card`, `.bc-chart`.
- Glass with blur (the page scrolls under them, or they float over it): the header, the regime strip, the phone tab bar, every dialog and bottom sheet (the level definition sheet included).
- Glass without blur: the shared card (`ui/card.tsx`, about 130 cards on the 12 tabs) and every plain `bg-card` panel inside the page, the trade environment strip, the tape, the desktop tab row, chart plates (every Recharts chart, the candlestick charts, the Models path chart, the coin and stock projection charts, the 0DTE cone), and in the dark themes the Signals card and the phone pill bar. Only the backdrop is ever behind these, and it is already soft, so a blur would cost one layer per card and show nothing; it would also make every card a stacking context.
- Not glass, on purpose: menus, tooltips and toasts (small text over whatever is under them); pinned table cells (rows scroll under them); the Signals heat headline (it has its own heat); the embedded TradingView chart (another site's frame); heatmap and 3D surface cells (the colour is the data); charts that already sat on their own dark plate (the multi-day cone, the pivot projection, the Outlook chart) keep that plate.
- Loose text is plated. No text sits straight on the backdrop: one structural rule in the stylesheet gives a plate (the page colour at the card alpha) to every block in the page that is not a card, holds no card and is not inside one; a tab with no card at all is plated whole, and a loose sideways scroller (the Cosmos sub-tab row, the one bare text CI found) is given the plate explicitly because it sets its own background. Every box with a translucent fill of its own gets an underlay (a `::before` at z-index -1, drawn beneath the box's fill and beneath the card's fill; no backdrop-filter): a box with a colour tint (an amber warning, a green chip, a tinted Badge or Button, a gradient) gets exactly what was under it at Solid, opaque: the card colour inside a card, the page colour elsewhere, so its text reads exactly as it did; a box in a dark surface colour (`bg-muted/20`, `bg-card/40`, `bg-black/30`) that holds no card gets a plate, the card colour in a card and the page colour elsewhere, at the card alpha in the dark themes and opaque in the light theme; a shared card that carries a background class of its own (`bg-card/40`, `bg-muted/10`) gets the plate under it. Badge and Button carry `hover-elevate` (z-index 0, which would trap the underlay above the tint); on these boxes that is undone and the hover layer stays on top by tree order. A pressed button is a stacking context for a moment (the 0.97 scale), so its underlay is hidden while it is pressed and returns 200 ms after release. A box that is a stacking context of its own (an opacity, a z-index, a blur, an animation) gets none. The rules also cover dialogs, which are portalled out of the shell. A loose button (the "More detail" toggles once their section is open and holds cards) takes the plate at the specificity of the base button style, which made it transparent before, and the "More detail" toggle itself (`.bc-quick-toggle`) carries its own plate on glass: CI found it bare on Heatseeker and Regime once it opened those sections. The Schwab status pill's `hover:opacity-80` (which made it a stacking context on hover, so its underlay covered its tint) is a ring on hover now.
- Coloured text on glass (review rounds 4 and 5, dark themes). A glass surface lets the pools through, so text written straight on it sits on a lighter ground than at Solid; grey and body text are held by the floors, coloured text was held nowhere (rose-500 on a plain card in navy went from 4.66 at Solid to 3.37 at Clear). Now each text colour class the app uses is drawn on glass a little lighter, same hue and saturation, by the smallest step (0.5 points of HSL lightness, never past 85%) that keeps it at min(4.5, the same colour on the same surface at Solid) at every slider step over every backdrop; where 85% is not enough a translucent colour is made a little more opaque instead (red-300/60 in the multi-day cone: 0.6 to 0.7 opacity, 84% lightness; the news source lime #9eff2e/55: 0.55 to 0.6, 71%). 68 of 212 class and theme colours change (red-500 +12, rose-500 +12.5, red-400 +2.5, rose-400 +2; the largest step +26, amber-400 at 60% opacity). No surface floor was raised. The rules are generated into index.css (block "glass text lifts") by `script/glass-text-lifts.ts` from `tests/quant/glass-text.ts`; at Solid none applies. The same lifts apply inside the Signals card (`.bc-surface`), whose near-black glass is one of the surfaces they are checked on: left unlifted, 151 class and theme pairs there fall below the rule.
- `client/src/components/GlassBackdrop.tsx` (new): one fixed layer behind the app, three soft pools placed by their centres (the strong one over the middle of the screen, two toward the bottom corners), 34, 46 and 58 seconds per cycle, transform only, stopped while the tab is hidden and while anything scrolls (it resumes 400 ms after the last scroll event, so the blur under the header, the strip and the tab bar is not redrawn for the drift on top of the scroll), off under reduced motion. In the navy-glow style the two soft lights move from `<body>` to this layer on glass, so they sit under the underlays. Each pool is a 128 x 128 px canvas drawn once per mood and stretched by CSS: 64 KB of texture each, 192 KB for all three, whatever the screen or its pixel ratio (the first build used screen-sized masked layers; a reviewer put those at about 70 MB each on a 3x phone). No mask, no filter, no permanent will-change. Colours follow the strip's own read (`/api/regime/headline`, `inputs.gexRegime`, no extra request): ember and amber when dealer hedging leans with moves, deep blue and teal when it leans against them, the warm colours at about half strength when that side was not read. No red. Strengths (opacity of each pool, dark themes): warm 0.50, 0.15, 0.20; calm 0.55, 0.18, 0.20; not read 0.26, 0.08, 0.10.
- Solid is the look before this change. At the Solid preset, on a device that asks for less transparency or more contrast, and in a browser without `:has()` (Safari before 15.4, Firefox before 121: the plate rules need it), `<html data-glass="solid">` turns off the backdrop, the plates, the underlays, the nested-card fill, the blur and the glass border; what is left are the same opaque colours as before. The header (80% with an 8 px blur from 768 px) and the phone bar (95%, 80% where backdrop-filter is supported, with the blur) are as on main at Solid. The pressed-button brightening, the 180 ms ease, the surface fades and the chart plate's rounded corners are glass only; at Solid a press is main's 0.97 scale over 120 ms.
- Accent text: the blue accent of the navy and graphite themes is dimmer than their grey label text, so on glass it is lifted (6 and 4 points of lightness at Clear, nothing at Solid); the light theme's amber accent is darkened by 8 points at Clear for the same reason. The Models path chart keeps the ground its dimmed level names are checked against (#030712) at 0.92 or more. A card inside a card is a fill of the page colour, so it never adds light under text.
- `client/src/components/GlassPicker.tsx` (new), in both Settings dialogs under Background style: Solid, Frosted, Clear, a slider, a preview with a number and a level name, Reset. Saved as `batcave:glass` in localStorage inside try/catch; `client/index.html` applies it before first paint.
- Reduced transparency or increased contrast on the device forces Solid and hides the backdrop; Settings says so and disables the control.
- The light theme stays solid (review round 5). Its colours were made for an opaque white and many are under 4.5:1 there already, and glass made 33 of them 10 to 30% worse (rose-400 on a plain light card 2.58 to 2.18). ThemeContext sets `data-glass="solid"` in the light theme, index.css holds `--bc-glass` at 1 and hides the backdrop there, and Settings disables the control with "Liquid glass applies to the dark themes. The light theme stays solid." The light-only rules (lifts, opaque strips, the nested-card colour, the amber accent change) are gone. Follow-up, not in this PR: the light theme's own low-contrast colours (dark-theme colours such as rose-400, red-400, amber-500, emerald-500 written without a light variant: 2.0 to 2.7:1 on a white card at Solid).
- Pressed buttons and tabs on glass: the existing 0.97 scale with a slight brightening, 180 ms ease-out. Surface colour changes ease out in 200 ms. At Solid both are as on main.

Contrast, computed (tests/quant/liquid-glass.test.ts, every slider position in steps of 0.01, every mood, all three pools stacked at full strength, which their soft edges never reach):
- Dark themes (navy with and without its glow, graphite, black): body, grey label, accent, amber-500 and Signals amber text on a card, a card inside a card, a plate, a chart, the desktop tab row, the header over the backdrop and over the Signals amber bar, and a sheet over a dimmed white page. Worst of these 4.91:1 (black theme, warm, grey label text on the desktop tab row at Clear).
- Tinted boxes at the strongest tint in use (20% amber, emerald, rose), inside a card, loose on the page and in a dialog, with grey, body and the tint's own text colour (amber-400 and amber-500, emerald-400, rose-400): worst 4.80:1 (black theme, warm, grey label on an amber box in a dialog at Clear). Before the underlay a reviewer measured 3.47:1 at Clear and 4.21:1 at Frosted for the same box inside a card.
- A dimmed level name on the Models path chart (4.7:1 against #030712 by its own rule): 4.60:1 at worst on the kept ground. This is the lowest figure in the dark themes.
- Light theme: solid, so the same as before this change.

What the guards cover (tests/quant/liquid-glass-pairs.test.ts and tests/quant/liquid-glass-text.test.ts, models in tests/quant/glass-pairs.ts and tests/quant/glass-text.ts). Both read the selectors and the generated colours from index.css and check every slider step from 0 to 1 by 0.01 over the backdrops the pools can make, in black, navy, navy with its glow and graphite (the light theme is solid), against min(4.5, the same pair at Solid):
- Every class string in `client/src` that holds a translucent background (1,106: tints, dark surface colours, gradients, `bg-[#hex]/N`), with each text colour in the same string (or body and grey label text where it sets none and holds text), on the JSX tag it is written on (Card, Badge, Button or plain; a constant is tried as each), in a card, in a card inside a card, loose on the page and in a dialog: 4,328 distinct pairs. One box the static model cannot place is listed in the test with the reason (a dimmed closed-position row that only sits inside its group box). The light theme is not swept: it is Solid.
- Every text colour class used anywhere in `client/src` (172, with their `dark:` forms), in the four dark themes, on a plain card, a card inside a card, a plate or strip, a chart plate, the header, the desktop tab row, a sheet and inside the Signals card, and inside every dark surface box in use at its underlay strength, a card with its own background, and every light tint (up to 30%) in use: child text included, because any of these colours may be set on a child. An opaque colour is checked on the two backdrops that make each surface lightest and darkest at each step (exactly the worst case for it); a translucent one on every backdrop (48) at every step, because there the ground's hue matters as well. Left out: a colour under 2:1 at Solid (the surface's own colour: text-background, text-border on a dark card) and a colour darker than the surface under 3:1 (text-black, gray-900: they sit on a bright fill of their own). Every other pair counts, however low its figure at Solid. A test also holds every lift at or under 85% lightness, the same hue, reds red and greens green, and the light theme free of lifts.
- Closest to the rule: 4.46 against 4.46 at Solid (a lime at 70% opacity in a 30% amber box, graphite). The review's examples on a plain card at worst: rose-500 navy 4.83 (4.66 at Solid; it was 3.37 at Clear), red-500 navy 4.72 (4.55; was 3.29), red-400 graphite 4.52 (5.92; was 4.16), rose-400 graphite 4.56 (6.08; was 4.27), orange-500 navy 4.89, indigo-400 and violet-400 graphite 4.53. The round-5 translucent cases on a plain card, navy glow, every backdrop: red-500/80 3.33 (3.28 at Solid), purple-400/60 3.19 (3.16), amber-400/70 4.53 (5.58), red-400/80 4.42 (4.36), foreground/50 4.83 (4.68), amber-500/60 3.62 (3.60), red-400/70 3.64 (3.61), rose-400/70 3.72 (3.70), rose-400/80 4.52 (4.47), amber-400/60 4.44 (4.42).
- Earlier rounds' cases: the ChainAudit badge 5.19 in a card (4.77 at Solid), in its real place 5.35 (5.42); rose-400 on rose-500/20 5.22; rose-400 on rose-500/10 5.90; orange-400 on orange-500/20 5.35; the AnomalyPanel badge 5.48 (3.82 at Solid); the Seasonality cards 6.17 dark, 5.50 light; the Trade Desk regime card 5.31.

Not covered by the arithmetic: tints and text colours set by an inline style rather than a class (heatmap cells, chart SVG fills: the colour is the data); a box made a stacking context by an inline style, and text inside a box that is a stacking context of its own (it has no underlay); hover colours (`hover:text-*`); a box whose classes are built at run time from pieces the scan cannot join; a box's hover state when it has `hover:opacity-*` (its underlay then covers its fill: the box shows the page colour while hovered); a large white block passing under the header in a dark theme (none exists today); the `saturate(150%)` on the blur.

Checked: CI's demo edition, with the read forced to each side in turn. At 390 px for Clear, Frosted and Solid it measures the saved value, the card alpha (0.55, 0.775, 1), that cards do not blur and the header does (not at Solid), three 128 x 128 canvases, no taps on the backdrop, no backdrop-filter anywhere in the page content, the underlays of a tinted plain box, a tinted Badge inside a card and a tinted Button (opaque, the page or card colour, the box no stacking context, the hover layer back on top; none at Solid, where Badge and Button keep z-index 0), no sideways scroll, the colour of the gap beside the cards, and the pixels of one card's padding at Clear against Solid (warmer on the warm side, bluer on the calm side). At Solid, at 390, 768 and 1232 px, it compares computed styles with probes that carry main's own classes (header fill, blur and border, phone bar fill, blur and border, card fill and border, nested card, regime strip, desktop tab row, page colour, no backdrop, no plate) and, at 390 px, the page and card pixels with the theme colours. It drives the Settings control (Clear, then Reset), opens every "More detail" section on each tab and then scans every tab at three widths for bare text, and saves screenshots of Signals, Models and Crypto at each preset (`rep/demo/20-glass-*.png`).

Not verified: not seen on a real iPhone or in the iOS web view; frame rate while scrolling was not measured; the forced-Solid path was not run in a browser (the media queries are in the stylesheet and the tests read them); the light theme was not screenshotted. The Signals heat headline is opaque and the card under it is glass, so there is a plain edge where the headline ends.

Open for the owner:
- Panels take the colour of the chosen Background style (navy by default), so Solid is exactly the look before this change. The alternative is near-black panels on every background style, as on the Signals card.
- The Models tab's black "SPX daily model" panel and the Cosmos panels draw their own solid backgrounds and are not glass yet; they belong to those tabs' passes.

## 2026-12-07: phone layout sweep (rows inside "More detail" sections), Regime card wording, 3-month chart

Owner, with three iPhone screenshots (about 390 px wide): "some tabs and areas where drop down presents itself is just out of wack and words and not positioning correctly".

Fixed (each is a layout change inside the one component named; no colours or surfaces changed):
- Chart tab, "Unusual option activity" (`TickerFlowCard.tsx`): each row was three columns on a phone, the middle one a word wide with the dollar badge over it, about 800 px a row. Under 768 px a row is now three lines: strike and type with the dollars on the right; the expiry and days out; the detail as a full-width sentence. Measured in CI at 390 px on six sample contracts that include the owner's row: 87 to 105 px a row, no text element under 80 px wide with more than 3 words, no text over other text.
- Chart tab, pivot magnets (`TickerOutlookCard.tsx`): "+ Quarterly resistance 3, 45-day ceiling" was a 71 px column four lines deep between the name and the price (measured in CI). The stacked-with line now sits under the name at full width.
- Trade Desk, "Chart levels against the chain" (`ChartLevelsCard.tsx`, both lists) and the setup log's rows (`SetupLogCard.tsx`): the note sat between a fixed-width level and a tag (67 px by arithmetic, seen in CI's phone screenshot). Under 640 px the level and tag share a line and the note is under them.
- Signals, "Dealer Gamma Structure" tiles (`dashboard.tsx` `KeyStat`): six tiles shared one row at 50 px each with their numbers printed over each other. Cause: a tile with a definition is a `role="button"`, and the touch rule in `index.css` sets every button's `min-width` to 44 px `!important`, which beat the tile's `min-w-[90px]`. The phone width is now a flex basis (two tiles a row).
- Cosmos sub-tabs (`CosmosPanel.tsx`): five names printed over each other. Each tab keeps its width and the strip scrolls sideways in its box.
- Models, chain audit tables (`ChainAudit.tsx`): "loaded 1:45:55 PM ET" was a 49 px cell three lines deep in two tables. One line now; the tables already scroll in their own box.
- Regime "JPM collar history" (`JPMCollarPanel.tsx`) and Edge Lab "realized vol cones" (`edgelab/IvRvPanel.tsx`): the only two data tables with no scroll box; each now sits in one.
- Regime axis header (`RegimePanel.tsx`): a balanced axis printed "00.21σ" (a "0" where the sign goes); it prints the reading's sign.

Looked at and left alone:
- Every other table (27 more files): each already sits in an `.hscroll-contain` box, the site's phone layout for tables (swipe sideways); the one inside the unusual-flow dialog sits in the dialog's own scroll area. The UX audit holds sideways page scroll at 0.
- Rows that are a fixed label and flowing text (two columns), or whose middle column is a bar, not text: `TickerReadCard` rows, `DeskProtocols` conditions, `TradeDesk` gamma rows and field rows, `OdteMapCard` rows, `EdgeStatsPanel` rows, `CanaryStrip` rows.
- Rows that already wrap or collapse on a phone: `DeskBoard`, `WhaleFlowPanel`, `Heatseeker` level bands, `ContractBuildList`, `OffExchangeCard`, `TodayPath`.
- `Outlook.tsx` level list (price, name and source, distance): the middle is about 130 px for a name of two to six words; two lines at most. Not changed.
- The heat headline's "7,241" over "11 points above the price": tight leading, no ink touching. The macro tape running under its "Sample" and "Details" chips: by design.
- The 390 px sweep's remaining reports after the fixes: none starved on any of the 12 tabs; the only overlap left on the second run was the gamma tiles above (fixed in the next commit).

Regime "Leaders · Laggards · Catch-up" (`shared/regimeCopy.ts`, new, tested; `server/regime.ts` builds its lines from it):
- "1 buy" is "1 catch-up".
- "Rank #1 — leadership name. +5.0% over window, RSI 57." is "Ranked 1 of 10 in this group: +5.0% over the last 4 weeks. RSI 57 (mid-range)."
- "Catch-up candidate (62/100). RSI 31 (oversold) · -3.2% vs 20DMA · -12.4% from 52W high · gap to leader 6.6pp." is "Catch-up candidate, score 62 of 100. RSI 31 (stretched lower) · 3.2% under its 20-day average · 12.4% under its 52-week high · 6.6 points behind the leader over the last 4 weeks."
- Each group's description names what it holds and the window with its trading days, says what catch-up means and that the score is hand-set and unchecked, and explains RSI in one sentence. "Where factor money is parked", "where the bid is", "the hot sector" and "catch-up buy candidates" are gone: none of them was measured.

Buy / sell wording found elsewhere (not changed; none is a label):
- `WhaleFlowPanel.tsx` "Largest single option buys today" and the Signals section label "the largest option buys": a description of trades. The whale rows also print the scanner's BULLISH / BEARISH word.
- `server/odteAlertEngine.ts` alert text "sell N of M on first touch" and `shared/cryptoPlan.ts` "sell whatever is left after N hours": plan steps. The crypto exit plan is an owner decision (2026-11-03).
- Counts of on-chain buys and sells on the Crypto tab, dealer-hedging explanations ("dealers buy as spot falls"), grading notes ("a limit sell at the target") and the disclaimer on the method page: descriptions, not instructions.

Models tab, 3-month view:
- (a) FAST-MOVE ZONE and FASTER ABOVE are two different measures (the heaviest strike of the kind that adds to moves; the first strike above the price where the running total tips to that kind). When they print the same price they now share one label, "FAST-MOVE ZONE / FASTER ABOVE 7,212", each name still its own tap target (`groupLevelsAtSamePrice`).
- (b) Both dates were right, about different things. The chart's time axis ends on the view's own date: the third Friday three months out, Friday, March 19, 2027. The priced move comes from the listed expiry nearest that date inside the option prices the desk reads for this view, and that window is 100 days (`DTE_MAX.quarterly` in `server/models.ts`). On December 7 the third Friday is 102 days out, so the March 19 expiry is not in the window and the nearest one inside it, February 26, 2027, is priced: a move to a date 21 days before the chart ends. This happens on the first 5 to 12 days of every month (100 of the next 365 days, counted from the calendar). Nothing in the pricing was changed. The note under the odds and the legend under the chart now say it: "The chart runs to Friday, March 19, 2027. The move is priced to Friday, February 26, 2027, the listed expiry nearest that date in the option prices the desk reads: 21 days before the chart's last date. It is the move to that expiry, not to the end of the chart."
- (c) On a 340 px card the label gutter was a fixed 140 px, which left the plot 158 px (46%). The plot now keeps at least 55% (`chartGutterPx`); names that no longer fit on one line wrap by words (`wrapWords`), and when wrapped names are too tall for the gutter the farthest levels go to the list under the chart. Measured in CI at 390 px on the 3-month view: plot 188 of 340 px, no name touching another or running off the chart, every name a 24 px tap target.

CI: `tests/ux/phone-layout-scan.mjs` runs in the demo step. It gates the unusual-activity rows (390, 768 and 1232 px) and the 3-month chart at 390 px, and reports, for every tab at 390 px with every section, row expander and `<details>` opened, each text element under 80 px wide holding more than 3 words on 3 or more lines and each pair of texts drawn over each other (`rep/demo/phone-sweep.json`, with pictures). The rules are `shared/phoneLayout.ts` (tested). The sweep was a report, not a gate, when first added; after review it gates (see "Review fixes" below).

Not verified: nothing here has been seen on the live site, with real prices, or on a real iPhone. The sweep saw only what the sample edition fills; panels that need a live Schwab chain or the record (level record, scoreboard, whale tracking, off-exchange levels, weekly range) were measured empty or with their "not shown" line.

Open for the owner:
- Raise the 3-month chain window from 100 to about 115 days so the third Friday three months out is always inside it. That changes which expiries the 3-month levels count as well as the priced move, so it was not done here.
- The whale rows' BULLISH / BEARISH word and "largest option buys": keep, or reword as the flow card does ("last trade at the ask").

Added the same day, after the owner looked at the SPY list at 3:40 PM ET ("Spx is not even near these levels and this is what picker picks for 10 mins into close"; then "no highlight and clear definition on what to take vs what may not be best"). The scan's rule is unchanged (`TickerFlowCard.tsx`, `shared/tickerFlow.ts`, tested):
- Every row names its ticker and where its strike sits: "724 put" is "SPY 724 put", and the expiry line ends "strike 4.20 above SPY 719.80 (0.6%)". The ticker's price and its read time are printed above the rows ("SPY 719.80 · read Dec 7, 3:40 PM ET · strikes below are SPY strikes"), from the price the scan already returns. No price in the read: the card says so and shows no distance. A re-served read says it is an earlier one.
- A multiple keeps its base: "33.5x open interest" is "33.5x its open interest of 1,411".
- Two groups, "Later expirations" first, then "Expiring today", largest dollars first inside each, at most 8 rows a group (`flowGroups`).
- Under the title: "A list of what traded, not a pick. Same-day contracts near the price trade many times their open interest every afternoon; that alone is routine. Stands out is a filter from stated rules. It is not a pick and not a forecast."
- Tiers (`flowTier`), printed as a word with its reason, never colour alone. STANDS OUT (amber left bar): expires after today, open interest of at least 1,000, traded at least 5 times that open interest, at least $1.00M, and a last trade at or beyond the bid or the ask. ROUTINE (drawn grey): expires today within 1% of the price (or with no price to measure against), or open interest under 500. Every other row has no word. A line above the rows counts them: "Nothing stands out right now. 4 routine rows below."
- Why those numbers: 1,000 is ten times the scan's own 100-contract minimum, so the multiple rests on a real base; 5x is 2.5 times the bar a contract clears to be listed at all; $1.00M is where the card's money format starts writing millions; 1% is about one ordinary day's move in a large index fund; under 500 a few hundred contracts already make a large multiple. All hand-set. None was fitted to data or tested against what followed, and the card says so ("What this can and cannot say").
- With the price on the expiry line a row no longer fits one line at 768 px (CI measured rows 378 px tall with the dollars over the detail), so the row is stacked at every width: name and dollars, expiry and distance, detail, tier. This replaces "from 768 px it is one line again" above.
- Not done here: the lean read as a headline and a strong-lean badge on other cards (the owner's second point) is a separate PR off this branch.

Review fixes, same day (PR #338). The tier rules in the two bullets above are replaced by these:
- **Routine no longer dims large later-expiry trades.** CI's own picture showed "SPY 6,825.5 call · Jan 15, 2027 · 39 days out · $1.23B · 1,204,550 traded · ROUTINE · no open interest before this session": the open-interest-under-500 test caught every new or thin strike, whatever its size. It now applies only to trades under the $1.00M floor. A larger later-expiry trade on a small or new base is judged on the stands-out rules, and its row names the base. The open-interest floor of 1,000 for STANDS OUT is gone: the dollars floor and the multiple carry it, and the base is printed. New rule: STANDS OUT = expires after today, at least $1.00M, at least 5 times its open interest (or no open interest before this session), last trade at or beyond the bid or the ask. ROUTINE = expires today within 1% of the price (or with no price to measure against), or under $1.00M on open interest under 500.
  - "ROUTINE · no open interest before this session" (the $1.23B new-strike call) is now "STANDS OUT · later expiry · new strike: no open interest before this session · last trade at or beyond the ask".
  - A 39-day call, open interest 450, 20,000 traded, $40M, last trade above the ask: was ROUTINE, now "STANDS OUT · later expiry · 44.4x its open interest of 450 · last trade at or beyond the ask". A new strike with 50,000 traded and $25M, last trade at the ask: was ROUTINE, now STANDS OUT with "new strike: no open interest before this session".
  - "ROUTINE · small open interest (410)" (a $912K row) is now "ROUTINE · under $1.00M · small open interest (410)".
- **The same-day reason says what was checked.** "routine near the close" was printed on every same-day row, at 10:05 AM too, and on rows with no price in the read. Now: "expires today, within 1% of the price", or "expires today; no price to measure against" (not called near). From 2:00 PM to 4:00 PM Eastern by the read time it adds "read late in the session (3:40 PM)", and from 4:00 PM "read after the close (5:29 PM)". Hand-set times, by the clock only: an early-close day is not told apart, and the card's rules say so.
- Under the title: "Same-day contracts near the price trade many times their open interest every afternoon" (an uncounted rate) is now "Same-day contracts near the price often trade many times their open interest late in a session; that alone is routine."
- The rules are on the card in one line above the rows: "Stands out: expires later, $1.00M or more, at least 5x its open interest (or none before this session), last trade at or beyond the bid or ask. Routine: expires today within 1% of the price, or under $1.00M on open interest under 500." The toggle "What this can and cannot say" is now "How rows are marked" and holds the full wording.
- On the sample in CI the tiers are now 2 STANDS OUT (the new-strike call, the 720 put) and 3 ROUTINE (the $912K put, the two same-day rows near the price); the line above the rows reads "2 rows stand out. 3 routine rows below." (was "1 row stands out. 4 routine rows below.").
- Regime, empty catch-up list: "No laggard currently meets the gap and oversold rules." is now "No lagging fund is far enough behind the leader and stretched far enough down to flag right now."
- CI, Models 3-month chart at 390 px: the picture was black where the chart should be. Cause: an element screenshot taller than the window under phone emulation, where Chromium resizes the page while it draws (the same thing printed the pinned header across the flow card's picture). The scan now makes the window tall enough for the element, hides pinned bars for the picture and stops animations, and then checks that the chart area of the picture has drawn pixels (at least 1%; the black one had 0%, a drawn one about 7%). It also waits for the 3-month view itself (the daily chart's svg was already there before the click). The sample's 3-month reply never had two levels at one price or a move priced to an option expiry, so the shared NEAREST label and the expiry-gap note had never been drawn in CI ("merged":[]). The scan now passes the sample's own reply through with two facts set on the 3-month view: a key level moved onto the nearest level's price, and the move priced to an expiry 21 days before the chart's last date. It asserts one shared label carrying the NEAREST tag, the note ("The chart runs to ... 21 days before the chart's last date ...") and the legend line.
- Flow rows: the detail and tier lines are set on a 16 px line (they took the card's 18 px), so a row with a two-line reason stays under the 160 px limit (CI measured 158 px at 390 px with the longer reasons).
- CI, every tab at 390 px with everything opened: now a gate, not a report. Its first gated run found one thing: the Models reliability tiles ("0-43 · n=5") were 70 to 77 px wide; each tile is now at least 96 px. A text block under 80 px wide holding more than 3 words (the same rule as the flow rows; it was "on 3 or more lines") or two texts drawn over each other fails the step, and so does a tab that could not be opened.

Re-review, same day (PR #338):
- **A contracts floor for STANDS OUT: at least 5,000 traded, whatever the base** (the old floor: open interest 1,000 at 5x). Dropping the open-interest floor had let small trades through: a deep in-the-money contract reaches $1.00M on the scan's 100-contract minimum. Probes, 39 days out, last trade at the ask: SPY 600 call, 100 traded on open interest 12, $1.26M, was STANDS OUT, now no word; the same as a new strike, now no word; SPY 760 call, 2,000 traded at about $5 on 300, $1.0M, now no word. Still standing out: $1.23B on 1,204,550 contracts (new strike), $40M on 20,000 over 450, $25M on 50,000 (new strike). The card's one-line rules now read "Stands out: expires later, $1.00M or more, 5,000+ contracts, at least 5x its open interest (or none before this session), last trade at or beyond the bid or ask. ..."
- **"Late in the session" by the exchange calendar** (`shared/exchangeCalendar.ts`), not the clock: the session's last 2 hours, so from 11:00 AM on a 1:00 PM early-close day (Friday, November 27 and Thursday, December 24, 2026); "read after the close (1:00 PM)" from that day's close; "read on a day the market was closed" on a weekend or holiday.
- **A strike more than 50% from the price gets no tier** and the note "strike far from the price: check the data" (hand-set; stated on the card). With no price in the read the guard cannot measure and the rules apply as before.
- CI's sample strike "SPY 6,825.5 call" (842.6% from the price) is now "SPY 760 call" (5.0% above SPY 724.10).

## 2026-12-07: the Chart tab's direction call as a headline when it is strong and well supported

Owner: "confident leans need to be highlighted or look good". The call's rules, score, grade and sentences are unchanged; only how it is drawn follows two facts it already carries (`shared/tickerLean.ts` `leanDisplay`, tested; `TickerReadCard.tsx`):
- Strong and grade A (the score 30 points or more from 50, as in the existing "strong" wording, and 75% or more of the read weight agreeing): poster capitals in the lean's colour ("NVDA LEANS DOWN"), the score beside it, a badge "Strong lean down · grade A", and a heavier 0-to-100 bar with a larger marker.
- Any other lean: a smaller poster headline in the normal text colour; the bar as before.
- No lean, or too few inputs: a small grey "No lean" / "No call: too few inputs", the sentence in grey, a thinner bar.
- The counts are now visible on every call ("82% of the read weight agrees; 11 of 14 inputs read"); they were in a screen-reader-only line.
- Still says "a score from stated rules, not a probability". A grade held at B by the volatility rule does not get the headline look.
- The same lean read was looked for on watchlist rows, the desk board and the Signals ticker lookup: it is drawn only in this card (`shared/tickerLean.ts` has one client reader), so there was nowhere else to add a badge.

Not verified: not seen in a browser at all. CI builds and type-checks it; the sample edition makes up its prices, so the card there says no direction call is made and the three looks were checked by unit test only.

Review fix, same day (must-fix and should-fix from an independent review). The strong look could sit on a stale read: at weekends and outside the session `buildTickerLean` builds from the last session's price, so "NVDA LEANS DOWN" and "Strong lean down · grade A" showed beside "leans down right now"; mid-session nothing checked the price's age if quotes stalled; and when a later `/api/ticker-lean` request failed the screen kept the earlier answer with no time. Now (`shared/tickerLean.ts` `leanDisplay(lean, name, { priceTimeMs, nowMs, session?, heldFromMs? })`, `leanSession`, `leanNotLive`, `leanHeld`; `shared/etTime.ts` `etFullLabel`; tested in `tests/quant/lean-display.test.ts`):
- The poster and badge need a live read: the regular session open now, the response's `priceTimeMs` (already sent; the client type now reads it) from today's session and no more than 2 minutes old (`LEAN_LIVE_MAX_AGE_MS`, hand-set), and the latest request not failed. The server's own `livePlayRead` (5 minutes, from 9:45 AM) is for saving the call and is left as it is.
- Otherwise the moderate look, the headline in the past ("NVDA leaned down"), the sentence in the past ("At the last read, NVDA leaned down: a strong lean (18 of 100, where 50 is the middle).") and a line with the read's full date and time and why it is not live: "Read at 3:59 PM Eastern, Friday, December 11, 2026. The market is closed today, so this is the call from the last session's price, not a live read." The same for after the close, before the open, a price from before today's session, an unknown price time, and a stalled quote ("more than 5 minutes old (a live read is 2 minutes or less, a hand-set limit)"). "Right now" only on a live read, in the card and in the shared picture.
- A failed later request: "Held from an earlier fetch at 10:29 AM Eastern, Monday, December 7, 2026: the latest request for the call failed, so this is not a live read." (react-query's `dataUpdatedAt` while `isError`).
- In the session the card asks for the call every 45 seconds (it was every 5 minutes; 60 seconds before the second review), and at once when its tab comes back to the front (`refetchOnWindowFocus: true` on this query; the interval pauses while a tab is hidden and the app's default is not to ask on focus); outside the session every 5 minutes as before. The card's clock ticks every 15 seconds, so a read that goes stale while the page sits open drops the strong look without a new request. Two server caches sit behind the call: the built call itself (`server/tickerLean.ts`, 20 seconds from the end of the build, `LEAN_SERVER_CACHE_MS`) and the ticker context it reads its price from (`server/tickerContext.ts`, 60 seconds for the Chart tab's other uses). The call asks the context for a quote fetched no more than 20 seconds ago (`LEAN_PRICE_FETCH_MAX_MS`): a held context older than that is rebuilt, and the rebuild asks `getQuotes` for a REST copy no older than 20 seconds (`maxAgeMs`, honoured by the Schwab cache and by a shared in-flight call; a streamed quote is live). Worst case our own caching and fetching add to the price's age: 20 (quote) + 20 (held call) + 45 (the card's wait) + 30 (`LEAN_LATENCY_ALLOWANCE_MS`, hand-set: a full 15-second wait for a request-budget slot, and 15 seconds for the rest of the build, the network and a device clock a few seconds fast) = 115 seconds, inside the 2-minute limit (`leanCacheAgeWorstMs`, tested). A slower build (a chain request that times out after 30 seconds) can still show the price as old; the card then says how old, which is true. Before the review the two 60-second caches could add about 3 minutes and the strong look dropped every minute with nothing stalled. Schwab requests per open ticker in the session (counted in `tests/quant/schwab-budget.test.ts`): one viewer, a build every 45 seconds, each 1 quote request for the price (none when the streamer carries it), 1 for the market, volatility and sector quotes (30-second cache) and the 4 option-chain segments to 45 days (60-second cache, shared with other cards, so at most 4 a minute): about 6.7 a minute. Several viewers of one ticker: up to 3 builds a minute, 3 + 2 quote requests and the same 4 chain requests, 9 a minute. The budget is 100 a minute.
- Should-fix: the poster and badge also need at least 8 of the 14 inputs read (`LEAN_POSTER_MIN_READ`, hand-set). Below it, the moderate look and "Only 4 of 14 inputs were read; the strong look needs at least 8 (a hand-set minimum)." A tap definition under the counts, "What the large headline needs", lists all four conditions and says the 8 and the 2 minutes are hand-set, not fitted to data or tested against what followed.

Not verified: still not seen in a browser; checked by unit test (weekend, holiday, after the close, before the open, stalled quote at 2 minutes and just over, unknown time, failed later request, 7 and 8 inputs) and by CI's build and type-check.

Review follow-up, same day: the two server caches above (was 60 seconds each, now 20 for the call and a 20-second price read); the "What the large headline needs" summary keeps a 24 px tap target on wide screens (`lg:min-h-[24px]`, was `lg:min-h-0`); and a shared picture with the call in the past tense is headed by the call's own price and its full read time ("Read 3:59 PM Eastern, Friday, December 11, 2026"), with the latest trade outside regular hours named under it when it differs; it used the context's price with "Dec 11, 3:59 PM ET". A live call's picture is unchanged.

Second review follow-up, same day (six should-fixes): (1) when a shared in-flight quote call was answered from a copy older than a caller's 20-second limit, each such caller made its own request; now they share one follow-up call (`server/inflightShare.ts`, `freshKey`; behaviour tested with a stubbed call in `tests/quant/schwab-budget.test.ts`: no-limit callers unchanged, join when fresh, one follow-up for four concurrent callers). (2) The request rate above is counted in that test against the 100-a-minute budget. (3) The worst case now includes the build and the answer's time (115 seconds, above); the held call is counted from the end of its build, so a slow build is not born expired and does not set off more builds; the card asks every 45 seconds and on focus. (4) The shared picture's note is full sentences and says which price the level lines are measured from when it is not the call's: "This is the price the call was built on. The levels below are measured from the latest trade outside regular hours, 181.10, read at 6:10 PM Eastern, Friday, December 11, 2026." (5) The picture is headed by the call's own price and full read time live or not, and says "Read time not known" when the feed gave none (`shared/tickerLean.ts` `leanShareHead`, tested). (6) The "Every input ... and the record of these calls" summary keeps a 24 px tap target on wide screens.

## 2026-12-07, into the close

Monday, December 7, 2026. The owner, between 3:42 and 3:53 PM ET with the S&P 500 near 7,200 (down about 1.3% on the day): "Spx is not even near these levels and this is what [the end-of-day] picker picks for 10 mins into close are you serious?", "We need it to calculate nasdaq too since that one starts at 3:55", "We need to see the magnet and where MOC will close at so pin". Branch `feat/into-the-close`. Nothing here was seen in a browser or on a phone; CI's type check, build and UX audit are the only checks beyond the unit tests.

### 1. The Trade Desk play picked levels far from the price (confirmed defect, fixed)

Why it happened, read from the code (`server/routes.ts` `buildDeterministicEodBrief`, `client/src/components/TradeDesk.tsx` `EodPlayMaker`):

- **The levels are not today's.** The form fills the call wall, put wall, zero gamma and HVL from the Models tab's weekly view (`/api/models` `horizons.weekly`, falling back to daily, then to the snapshot). Those count the expiries up to 7 days out, among strikes within 15% of the price; "HVL" is that view's strongest pin and "Gamma Flip" is its zero gamma again. They are re-read every 30 seconds, so they are current in time, but they are not the same-day map. For scale: the Models chart's magnet read 7,412 at 10:06 AM ET (live reads above), more than 200 points above the index at 3:45 PM.
- **Two of the four branches test no distance at all.** When no wall is near, the picker falls through to the flip breakout (fragile or negative gamma) or to mean reversion. The first names the gamma flip as its trigger and a wall as its target wherever they are; the second names the HVL as its target wherever it is. On a day down 1.3% with no wall within 8 points, this is the path that names far levels.
- **The one-day move was a sixteenth of its size (second confirmed defect, fixed).** The form sends a one-day IV ("1D IV %": the VIX as at-the-money vol, divided by the square root of 252) and the server divided by the square root of 252 again. The brief printed "1D EM" at about 5 points on the S&P 500, and the picker's "near" tests (a wall within the larger of 8 points and 0.6 of that move; the pin within the larger of 5 points and 0.4 of it) sat on their floors, so a wall 9 points away was not near and the picker fell through to the branches above. The move is now the price times the one-day IV. A wall can now count as near at up to 0.6 of a full day's move, at any hour; the gate below is what holds it to the time left.
- **The one distance guard was 3% and guarded the wrong thing.** `MOC_MAX_ENTRY_PCT = 3` (3% of the index is over 200 points) was applied only when the play was saved to the record, never to what the brief printed.
- **The last entry time was 3:45 PM ET, and the play was still printed after it.** From 3:45 PM the brief led with "PAST THE CUTOFF ... the setup below is for managing a position already open" and then printed the type, structure, entry trigger, target, stop and size as before. At 3:42 PM nothing was said.
- **Fixed clock strings.** Every play ended with a line such as "enter 2:30-3:00 ET, close by 3:55 ET", printed at any hour.

Which branch the owner's brief took cannot be said from here (the inputs of that request were not kept); every one of the paths above was open at that minute.

The gate now (`shared/mocPlay.ts` `timeLeftGate`, rules 2):

- The level a play is built on (zero gamma for the pin, the wall for a wall rejection, the gamma flip for a breakout, the HVL for mean reversion) must sit inside the move options still price for the time left: the at-the-money call and put for today, together. That is the `/api/odte/map` `range.straddle` figure the Signals card's SNIPR gate uses, read on the server from the same forward (`server/intoCloseRecord.ts` `pricedMoveNow`). Exactly at the edge counts as inside.
- No level in reach: "No play for the time left: the nearest level, put wall 7,150, is 50 points away and options price about 12 points by the close (read at 3:42 PM Eastern)." When the play's own level is not the nearest one, both are named.
- Past the last entry time: "No new play: the last entry time was 3:45 PM Eastern and this brief was read at 3:50 PM Eastern, 10 minutes before the close." The time comes from the session calendar (12:45 PM on an early close).
- The priced move not read (option data unavailable, a held copy after a failed refresh, a pre-open read older than 30 minutes, an expiry that is not today's, or one leg unquoted): the play is withheld and the brief says which. With no session open (after the close, weekends, holidays) the play is withheld as well.
- A withheld play prints the reason in place of the setup: no type, structure, trigger, target, stop, size, invalidation, confidence or alternates, and no derived-targets block. The Claude and GPT enhancers, which are prompted to produce a play, are not called. A printed play carries an "In reach" line with the distance, the priced move and its read time; its target and its spread's far strike are held inside the move (section 4), and its alternates are held to the same check.
- The regime summary says what options price for the time left beside the full-day figure. The fixed "enter 2:30-3:00 ET" lines are replaced by the last entry time and the close read from the calendar.

The record (`moc_plays`): `MOC_RULES_VERSION` is 2. A row is saved only for a play the brief printed, and its entry must be inside the priced move. Rows saved under rules 1 stay in the table and are still graded after their session (the grading rule did not change; the grader used to read the current version only, which would have left them ungraded after the bump). The record line counts rules 2 only and says how many rules 1 rows it leaves out. The two are never added together.

Wording, checked today. Not changed here, and open for the owner because the brief is the personal edition's play sheet:

- "Size: 2% max", "0.5-1% (OPEX haircut)", and in the summary "OPEX today, size down 30-50%" and "VIX>25, size down 50%": instructions on position size.
- Invalidation: "VIX spike above 25 -> cut size 50%". Confidence: "scale position accordingly".
- Targets with no level beyond the entry: "manage by the stop and the time limit" (`shared/mocBrief.ts`).
- "Direction: short", "Structure: SPX 7200/7215 call credit spread", "Entry trigger", "Stop": a full trade ticket in all but the word buy or sell.
- The enhancer prompt (`EOD_SYSTEM_PROMPT`, now in `server/eodEnhancer.ts`) tells the models to give entries, sizes and stops. Since section 4 it also tells them to describe and never to tell the reader to buy, sell or take a position, and "No hedging language" became "Hedge every claim; never say 'will'."
- ~~The derived-targets block under the brief prints a touch rate ("62% adj touch") with no count beside it.~~ Fixed in section 4.

Also open: whether the brief should take its levels from today's expiry (the map the Signals card reads) in place of the Models tab's weekly view. The gate makes the play honest either way; the source of the levels is the reason so few are in reach late in the day.

### 2. "Into the close": the magnet and the priced band (built)

`shared/intoClose.ts` (pure, tested), `client/src/components/IntoCloseCard.tsx` (one component, on the Signals tab and at the top of the Trade Desk), `server/intoCloseRecord.ts`, `GET /api/odte/into-close`.

- **Magnet**: today's expiry's pin level (`landmarks.pin` of the map: the strike within 1.5% of the price with the largest calming total). Drawn as MAGNET in poster capitals with the number; the name opens its definition ("CLOSE MAGNET" in `shared/levelGlossary.ts`, which says it is not the closing price and not the Outlook pivots' MAGNET).
- **Band**: "Options price A to B for the close" (was "Priced to end between A and B", section 4), the price plus and minus the at-the-money call and put for today together, with the SNIPR card's own limit under it ("Priced, not counted ...").
- **The card never says where the close is.** It says: "Nobody knows the closing price. The magnet is a tendency in a model and the band is what option prices imply; neither is a forecast."

States:

| When | What is drawn |
|---|---|
| Before 3:00 PM ET on a full session (12:00 PM on an early close) | One quiet line under the Signals card: when the read appears, and the last session's result when one is saved |
| 3:00 PM to the close, magnet inside the priced move | "MAGNET 7,200", "4 points under the price · inside the move still priced", the band, and "Magnet 7,200, 4 points under the price. Inside the move still priced. A magnet is the strike in today's expiry where the modelled dealer hedging calms moves the most, among strikes within 1.5% of the price. This desk is counting how often the close ends near it: 0 sessions so far." On the Signals tab the card sits above the Signals card for that hour |
| Same, magnet outside the move | "NO MAGNET IN RANGE" with the nearest one and what is priced |
| Same, no pin named | "No magnet inside the move still priced: today's expiry names no pin level within 1.5% of the price." |
| Same, the priced move not read | The magnet and its distance; no band; says it cannot tell whether the magnet is in reach |
| Option data not current (held copy, last session's, unpriced map, expiry not today's, map unreadable) | "DATA NOT CURRENT", the reason, the last good time; no magnet and no band |
| After the close | "Closed 7,196. Magnet was 7,200, 4 points away.", from the row saved at 3:30 PM ET, never from the live map. Not graded yet, or no row saved: said as that |
| Holiday or weekend | One quiet line naming the day and when the read next starts |

Saved: one row a session in `into_close_log`, in the ten minutes from 30 minutes before the close (3:30 PM ET; 12:30 PM on an early close): the price, the pin level (or none), the priced move. Only on current option data for today's expiry. After the close the row gets the session's close from the index's 5-minute bars (the bar that starts in the last five minutes). The record line counts sessions that had a magnet inside the priced move when saved; it prints "Record: Y sessions so far. No rate until there are 30." and, from 30, "closed within 0.1% of the magnet in X of Y sessions, and nearer the magnet than the price was 30 minutes before the close in Z of Y". The demo edition keeps no rows.

Known limits: the pin is one strike on a 5-point grid, and close to the expiry the model's gamma piles onto the strike nearest the price, so late in the hour the magnet tends to be the nearest strike. The priced move includes whatever the at-the-money option is already worth in the money (up to half a strike step), so in the last minutes it overstates the move still to come by a point or two. Neither is corrected.

### 3. Closing-imbalance data for NYSE and Nasdaq (research only, no code)

The desk has no imbalance feed. The only mention in the code is an optional typed-in figure for the prior close in `server/masterAlpha.ts` (`prevCloseImbalance_M`). Read on Monday, December 7, 2026.

What the exchanges publish, and when (Eastern):

- **NYSE** ([nyse.com/trade/auctions](https://www.nyse.com/trade/auctions)): at 3:50 PM the entry of market-on-close and limit-on-close orders ends (orders that offset a significant imbalance are still taken) and "Imbalance publication begins and disseminated every 1 second until auction is complete". Published: the total imbalance, the paired quantity and the reference price. 3:59:50 PM: closing D orders can no longer be entered or changed. 4:00 PM: the closing auction. NYSE Arca publishes its imbalance from 3:00 PM and freezes at 3:59 PM; NYSE American freezes at 3:50 PM.
- **Nasdaq** ([Closing Cross FAQ](https://www.nasdaqtrader.com/content/productsservices/Trading/ClosingCrossfaq.pdf), [Opening and Closing Cross FAQ](https://nasdaqtrader.com/content/productsservices/trading/crosses/openclose_faqs.pdf), [Equity Trader Alert 2018-82](https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2018-82)): from 3:50 PM an early set every 10 seconds (paired shares, imbalance side, imbalance shares, current reference price). At 3:55 PM market-on-close entry ends and the full Net Order Imbalance Indicator goes out every second, adding the near and far indicative clearing prices. Limit-on-close orders are taken until 3:58 PM. The cross runs at 4:00 PM at one price, the Nasdaq Official Closing Price. So the owner's "starts at 3:55" is the full indicator and the market-on-close cutoff; a thinner set starts at 3:50.

Schwab: none found. The streamer's documented services are level one quotes, charts, level two books, screeners, account activity and news; the level one equity fields run 0 to 51 and none is an imbalance, paired quantity or indicative closing price ([field list as documented by schwab-py](https://schwab-py.readthedocs.io/en/latest/streaming.html)). This repo requests 18 of those fields (`server/streamStore.ts`: `L1_EQUITY_FIELDS`, `L1_OPTION_FIELDS`, `CHART_EQUITY_FIELDS`), none of them imbalance fields, and no REST field it reads is one. Schwab's own developer portal is behind a login and was not read directly; this rests on the public field lists.

Other lawful sources (each needs the owner's decision; none is added in code):

- **NYSE Order Imbalances**, the exchange's own product ([NYSE market data pricing, dated October 9, 2026](https://www.nyse.com/publicdocs/nyse/data/NYSE_Market_Data_Pricing.pdf)): access $500 a month, redistribution $0, non-display $2,000 a month per category (cap $6,000). NYSE American and NYSE Arca Order Imbalances: $500 access each, non-display $500 per category.
- **Nasdaq**, the indicator rides on TotalView ([Nasdaq price list 2025 to 2027](https://www.nasdaqtrader.com/content/ProductsServices/PriceList/Nasdaq_US_Equities_Price_List_2025_2026_2027.pdf)): 2026 per-user $84 professional or $15 non-professional a month; distributor fees $1,690 internal or $4,230 external a month; an imbalance-only product "FilterView/NOIView" at $803 a month per firm (direct access).
- **Vendors**: Databento carries real-time NYSE, NYSE Arca and NYSE American imbalances "with the required licensing", and says the Order Imbalances feeds "start at $1,000/month" ([post of August 14, 2025](https://databento.com/blog/NYSE-imbalance-feeds); it has an [imbalance schema](https://databento.com/docs/schemas-and-data-formats/imbalance) that also covers Nasdaq TotalView, price not read). Massive (formerly Polygon) sells an "NYSE Order Imbalances" add-on and states it "has no Nasdaq imbalance data and no historical imbalance data" ([its page](https://massive.com/knowledge-base/article/does-massive-have-nasdaq-order-imbalance-data-or-only-nyse); price not on that page).
- **Free or delayed publication**: none found on either exchange's site that a program may read. Not proven absent.
- **Redistribution**: showing exchange imbalance data to anyone but the account holder (the investor edition) is external distribution, and feeding it to a calculation is non-display use; both carry the fees above and an agreement with the exchange. The terms were not read in full.

What could be shown honestly with Schwab alone, each labelled "not an imbalance":

- The last 10 minutes' share of the day's volume in SPY and QQQ, from the minute bars the desk already streams, against the same share on recent sessions. It says how busy the close is, not which side is heavier.
- After the close, the size of the final minute's volume (the closing auction prints in it on the listing exchange; whether Schwab's bar includes that print was not checked).
- How far the index moved between 3:50 PM and the close, beside the magnet card.

Open for the owner (pick one):

- **A.** Stay Schwab only. No imbalance on the desk; build the close-volume lines above, labelled as volume.
- **B.** NYSE only, through a vendor (Databento or Massive): roughly $500 to $1,000 a month and up. No Nasdaq.
- **C.** Both exchanges: NYSE Order Imbalances plus Nasdaq's indicator (TotalView or FilterView/NOIView). The most complete and the most costly: from about $1,300 a month in exchange fees before any vendor or display fees, more if anyone but the owner sees it.
- **D.** Keep typing the figure in by hand from a broker screen, as `masterAlpha` allows today, and show it with the time it was typed.

## 2026-12-07: Models tab: paths end at the priced move, a lead banner, a glow on the nearest level

Owner: "models tab I feel we could make it a bit more defined with better graphics to alert users". His three answers: (1) the first thing the tab alerts to is the nearest level and the distance to it, as a big banner that updates live ("2 points under FASTER ABOVE 7,212. Floor 7,161 is 48 below."); (2) a glow on the level the price is nearest, the rest dimmed; (3) the three path lines end at the priced move so the lines match the odds, and far levels stay as marked levels.

Found (read from `server/models.ts`, `server/impliedScenario.ts`, `server/calibration.ts`):
- The lines and the odds were about different prices. The lines ended on levels (bull: upside target, else ceiling; base: strongest pin within 15% of the price, else turning point; bear: downside target, else floor, capped). The BULL / BASE / BEAR odds were for a close one expected move above the price, in between, or one below. Seen live with a priced move of 51 points: the lines ended 112, 49 and 23 points past it while the odds were for 7,300 and 7,198.
- A second set of odds sat beside the lines ("UPPER / MIDDLE / LOWER range"): three ranges split halfway between those level-based ends. The tab needed a folded note to explain why the same three words carried two numbers.
- What the record grades is the first set only: `pulse_predictions` stores `audit.scenarioTargets` and `audit.scenarioProb`. No table stores a path end.

Changed:
- **Path ends** (`shared/modelPathEnds.ts`, new, tested; `server/models.ts`). Bull path ends at the price plus one expected move of the view (`audit.scenarioTargets.bull`); bear path at the price minus one (`scenarioTargets.bear`); base path is drawn flat at the price (`scenarioTargets.base`). Same rule for day, week, month and 3 months. "Base" for the odds is "neither": a close between the bull and bear ends. The base target the record has always stored is the price, so the line is drawn flat there; it is not drawn to the turning point. Between start and end a path is a straight line. The audit is built first and the paths are drawn to its targets with its odds, so they cannot differ.
- **One set of odds.** Each path's `probability` is the graded odds at its own end; `region` is that close range; the halfway ranges and the "MAGNET" rename are gone. `closeTargets` (the PATH ENDS row) reads the same targets and odds. The implied curve is now accepted on its own quality (at least 10 quotes, 60% coverage) before the paths exist; it used to also need the level-based bull end to be above the bear end.
- **Far levels** (strongest pin, upside target, downside target, ceiling, floor) are marked lines and ladder rows as before. On the chart a level past the move carries "N pts past the move" under its price.
- **Removed**: the faint extension past the move and the hollow end marker (`splitPathAtBand`), `pathAim`, `baseOutsideEnds`, the "magnet path" name, `rangeOdds`, `TWO_ODDS_NOTE`, `HOLDS_PRICE_TAG`.
- **Lead banner** (`shared/modelLead.ts`, new, tested; `client/src/components/models/ModelLeadBanner.tsx`, new). Above the model view, below the view selector: the level nearest the price, the side and the distance in points and percent, then the next level on the other side; "On it" inside one hundredth of one percent of the price (hand-set), with the next level on each side. Under it the level's own definition sentence and the read times. States: live, market closed ("levels from the last session"), not current (a stored build, or option prices past their age limit), no levels read. Poster capitals in the look of the Signals headline; every level name opens its definition. The price is the intraday tape's when that tape is on the view (SPX, day and week) and newer than the model's read, else the model's own. The tape chart and the banner share one request and one 15-second poll; no new loop.
- **A fallback ceiling or floor in the banner.** After merging main (#335): when the nearest level is the model's own ceiling or floor (the Signals card named none), the banner adds "model's own count, not the Signals level", shows that count's sentence, and the name opens that count's definition. The chart's gutter names do not carry the tag yet (not changed here).
- **One price on the chart and the banner.** The chart's price line, its PRICE label and each level's "+N" use the banner's price. The paths and the band still start from the price the model was built at; a legend line says so when the two differ ("The price line is 7,246, read at 1:56 PM ET. The paths and the shaded band start from 7,240, the price when the model was last built at 1:54 PM ET.").
- **Glow** (`ModelPathChart.tsx`, `index.css`). The nearest level's line is solid, full brightness, with a soft band that pulses over 3.2 seconds by opacity only (still under `prefers-reduced-motion`); its name carries a NEAREST tag and a soft patch behind it. Other levels: lines at 60%, names in a solid colour mixed 60/40 toward the background and never under 4.7 to 1 against it. The nearest level is always one of the named ones, so exactly one name carries the tag. The level is the banner's level.
- **Stored builds.** Every build carries `pathEnds: { rule: "priced-move", version: 2 }`. A build stored before the rule has no marker; when one is served (the live build failed), `upgradeLegacyPaths` redraws its paths from the targets and odds it already holds, so it never shows level-ended lines beside the new words.

Wording, before and after:
- Path end label: "BULL PATH 7,348 / to upside target / 49 pts past the move" is now "BULL PATH 7,300 / top of the move" ("estimated top" or "assumed top" when the move is a stand-in). "MAGNET PATH 7,412 / to strongest pin / 112 pts past the move" is now "BASE PATH 7,249 / drawn flat / at the price now".
- Legend: "Bull path runs to the upside target, 7,348. That is 49 points past the session's priced move of 51 either way." is now "Bull path ends at 7,300: the price plus the session's priced move of 51 points. Option prices imply 16% odds of a close at or above it. Not a forecast." The magnet sentence ("It ends outside the bull and bear ends, so the middle odds are not about this line.") is gone; the base line reads "Base path is drawn flat at the price now, 7,249. Option prices imply 68% odds of a close between 7,198 and 7,300. Not a forecast."
- Caption: "Each path is drawn from level to level. ... Solid holds inside the priced move. Faint runs past it." is now "Each path ends at the price its odds are for: one priced move above the price, the price itself, one priced move below. Between now and its end, a path is a straight line: drawn, not estimated. A level is a marker in the model, not a forecast and not a path end."
- PATH ENDS row: "Bull ~7,348 upper range 0%" is now "Bull 7,300 16% at or above"; "Magnet ~7,412 path target, no odds of its own" is now "Base (flat) 7,249 68% in between"; bear likewise "16% at or below".
- Right rail: heading "close ranges (odds priced by options)" is now "odds of the close (priced by options)"; "UPPER range 0% / above 7,380 / closes at or above the target 3% · touches it ..." is now "BULL 16% / 7,300 or higher / touches it at some point: about 32% (roughly twice the close odds; a rule of thumb that holds only when option prices are centred on the price)"; "MIDDLE range" is "BASE 68% / 7,198 to 7,300 / the base path is drawn flat at the price now".
- Scenario lines: "BULL path · UPPER range 0% (...) → clears the turning point 7,330 and the time-decay flip → the ceiling 7,341 → closes 7,341-7,355" is now "BULL path · ends at 7,300, the top of the session's priced move (51 points above the price) · a close at or above it: 16% (what option prices imply, not a forecast) · touches it at some point: about 32% (roughly twice the close odds; a rule of thumb that holds only when option prices are centred on the price) · marked levels past it: ceiling 7,330 (30 pts past the move), ...". The base line no longer says it "chops" in a 0.3% band and "closes" in a 0.1% band.
- Folded note: "Why this tab shows two sets of odds" is now "What each of the three odds is for".
- Odds note in the audit box: one line added, "Each path on the chart ends at the price its odds are for: the bull and bear lines at those two prices, the base line at the current price."
- Server `probabilityEvent`: "risk-neutral P(close in region), regions split halfway between path targets" is now "risk-neutral P(close >= 7300.12 (the bull path's end: the price plus one expected move)); same numbers as audit.scenarioProb".

The graded record: unchanged. The calibration table stores the scenario targets and their odds, which did not move; no saved row holds a path end. The version marker is on the model build, not in the database.

Tests: new `model-path-ends.test.ts`, `model-lead.test.ts`. Updated because they pinned the old rules: `model-chart-layout.test.ts` (the cut at the move, which level a path ends on), `model-chart-words.test.ts` (magnet and "runs to" sentences, the faint caption), `one-set-of-levels.test.ts` (range odds and the two-odds note), `scenario-semantics.test.ts` (halfway regions sent, the MAGNET rename), `models-fold.test.ts` (the folded note's title), `horizon-expected-move.test.ts` (how the implied curve is accepted). CI's Models check now also fails unless the banner is drawn above the chart with a read time and exactly one level carries the NEAREST tag, the banner's level.

Not verified:
- Not seen in a browser by a person. CI draws the tab on sample data at 390, 768 and 1232 px and measures it; nobody has looked at it with live prices or on a real iPhone, and the pulse and the gradient capitals are not something the measurements judge.
- The paths, the move band and the odds are built at the model's own price (rebuilt every 30 minutes); the banner, the chart's price line and the distances beside the levels use the tape's newer price. When the two print differently the legend says which is which and when each was read. The first CI run showed why this matters: the banner said CEILING was nearest at the tape's 7,246 while the chart, then drawn at the model's 7,240, put the turning point 0.9 away. The chart now draws the banner's price.
- Touch odds beside bull and bear are the server's rule of thumb (twice the close-beyond odds, stated only when option prices are centred on the price). Not checked against results.

Open for the owner:
- Where the base path ends. (a) At the price, as now: it matches the base target the record stores and the centre of the range the base odds are for. (b) At the turning point when that is inside the move, else at the price. (c) No base line: shade the band between the bull and bear ends and print the base odds on it.
- The line between start and end. (a) Straight, as now. (b) Curved like the edge of a widening range (fast early, flat late), which is closer to how option prices spread a move over time but is still drawn, not estimated.

Review follow-up (same day, five points):
- **A price that has gone old is not LIVE.** `leadStatus` now takes the time now. In the session, a price more than 2 minutes old (hand-set) turns the pill from LIVE to "PRICE N MIN OLD" and the line says why: the tape on the page stopped answering, or the view has no tape and uses the model's last build (up to 30 minutes old). It re-evaluates on the tab's existing 30-second clock; no new loop. `freshestPrice` still keeps the last tape read; the banner judges its age.
- **Touch odds are labelled for what they are.** "touches it at some point: about 32% (roughly twice the close odds; a rule of thumb that holds only when option prices are centred on the price)". The figure is twice the percent printed beside it, so 16% never sits beside 31% or 33%. It is shown only when the server states touch odds, as before.
- **The base path is "drawn flat at the price now"**, not "holds at the price", which read as a forecast that the price holds (path end label, legend, scenario line, right rail; the PATH ENDS chip reads "Base (flat)").
- **Acceptance of the option-implied curve changed, and what that does to the record.** The curve is now accepted on its own quality (at least 10 quotes, 60% coverage). Before, it also had to pass a check on the old level-based path ends (the bull end above the bear end). On a build where that extra condition used to reject the curve, the graded odds now come from option prices where they used to be the hand-set split. Each record row already stores its targets and its `prob_source`, so rows of the two kinds are told apart as they always were and no record version is needed.
- **Stored copies show no touch figure.** `upgradeLegacyPaths` does not carry `pTouch` or `pCloseBeyond` over: the stored ones were for the old level-based ends, and a stored copy holds no option curve to tell whether the rule of thumb applies at the new ends.

### 4. Review fixes (same day, before merge)

An independent review of the branch found seven things; all are fixed on `feat/into-the-close`. Unit tests in `tests/quant/moc-play.test.ts` and `tests/quant/into-close.test.ts`.

1. **The enhancers could still name a far level.** Their message carried the levels and no priced move, and their system prompt still said "3:00-3:45: Last-entry window". Both now live in `server/eodEnhancer.ts` (`EOD_SYSTEM_PROMPT`, `enhancerBrief`; server-only, and exempt from the no-advice word check like `server/routes.ts`, where they were, because the prompt keeps the owner's size rules). The message carries the move still priced ("about ±12 points ... read at 3:43 PM Eastern"), its two edges, which levels sit inside it and how far past it the others lie, the last entry time and the close, and the rule: a setup only on a level inside the move, every target and spread strike inside it; otherwise "No play" and why only; describe, never tell the reader to buy, sell or take a position. The system prompt says the same and no longer has a fixed entry window. When the deterministic play is withheld the enhancers are still not called.
2. **Targets and spread strikes were not checked.** With the S&P 500 at 7,200, the flip at 7,205 (in reach, 12 points priced) and the call wall at 7,412, a flip breakout printed "SPX 7200/7412 call debit spread" and "Target: call wall 7412". Now (`targetsInMove`, `spreadInMove`): "SPX 7200/7210 call debit spread (far strike held inside the move still priced; 7,412, the far strike the picker named, lies 200 points past the move still priced)" and "Target: the edge of the move still priced, 7,212 (call wall 7,412 lies 200 points past the move still priced)". The graded target is the held one. A target inside the move is named as before, with the next level past it said with its distance. The derived-targets block is dropped when the play is withheld; where it stays, each figure reads "about 45% to be touched within a full day, a rule of thumb (a walk-forward touch rate of 52% on 1,162 observations, adjusted for distance), not a count for the time left", and a level past the move adds "; 200 points past the move still priced". The Trade Desk's derived-target tiles show the same words (they showed "62% adj touch").
3. **Record line date.** "Saved before 2026-12-07 under the earlier rule" was wrong (rules 1 rows were saved on December 7 too). Now "Saved under the earlier rule (an entry anywhere within 3% of the price), kept and not counted here: N."
4. **Abandoned close rows.** A row given up on (graded with no close, `server/intoCloseRecord.ts` when the bars never held the close) was counted as "saved and not graded yet" forever, because `graded_ms` was dropped when reading the table. It is carried now, and such rows are counted apart: "1 session could not be graded: no close was found in the index's 5-minute bars."
5. **Stale relative times.** "Last entry time 3:45 PM Eastern (15 minutes from now)" and the "In reach" line were fixed at build time. Now: "Last entry time 3:45 PM Eastern; the session closes at 4:00 PM Eastern. Read at 3:30 PM Eastern, 15 minutes before the last entry time."; the "In reach" line ends "(about 12 points by the close, read at 3:30 PM Eastern)"; past the last entry time, "this brief was read at 3:50 PM Eastern" in place of "it is now". A line above the brief on the Trade Desk gives the build time (once; the brief does not repeat it): "Read at 3:30 PM Eastern on Monday, December 7, 2026. This brief does not update on its own; every level and time in it is as of then."
6. **Uncounted claims.** "Closes tend to drift toward a magnet this near" is replaced by what is true now: "A magnet is the strike in today's expiry where the modelled dealer hedging calms moves the most, among strikes within 1.5% of the price. This desk is counting how often the close ends near it: N sessions so far." From 30 sessions: "This desk's count: the close ended within 0.1% of the magnet in X of N sessions." The CLOSE MAGNET definition no longer says "often drawn toward it". The gate's last sentence starts with a capital ("Put wall 7,195 is 5 points away, but ...").
7. **The amber bar** read "Priced to end between A and B" in poster type, stronger than the limit line under it. Now "Options price A to B for the close".

### 5. Re-review fixes (same day, before merge)

1. **No invented target.** `targetsInMove` used the edge of the move as a target even when no named level lay beyond the entry (`targetsInMove(7195, "long", [call wall 7180], 7200, 12)` gave 7,212; a short fade toward an HVL above the price gave "the edge of the move still priced, 7,192"). The edge is now the target only when a named level lies beyond the entry and past the edge; otherwise "no named level beyond the entry" and no graded target. The record line says: "The first target is the nearest named level beyond the entry, or the edge of the move still priced when that level lies past it."
2. **Full-day expected-move triggers.** Three plays trigger at the 1D EM edge, a full-day figure: the pin branch's mean-reversion alternate ("1D EM extension hit"), the fragile branch's ("fade any extension past 1D EM"), and the mean-reversion primary ("SPX at >=1D EM extension from HVL"). At 3:40 PM with SPX 7,200, HVL 7,197, 1D IV 0.8% and about 8 points priced, those edges lie about 50 points past the move. The alternates are now dropped when the 1D EM lies past the move, and print the edge as a number otherwise. The primary is withheld (`shared/mocPlay.ts` `triggerGate`) when its trigger (HVL plus or minus the 1D EM) or its stop (the 1D EM edge) lies past the move: "No play for the time left: this play's trigger, HVL plus the 1D EM 7,255, lies 47 points past the move options price for the time left (about 8 points by the close, read at 3:40 PM Eastern)."
3. **Enhancers.** The prompt's "No hedging language." is now "Hedge every claim; never say 'will'." Their text is checked before it is shown (`shared/mocBrief.ts` `flagPastMove`): any price in it within 20% of the index that lies past the move gets a note under the text, "7,412 mentioned above lies 200 points past the move still priced (about 12 points by the close)." The prompt module moved to `server/eodEnhancer.ts`. When the play is withheld, the enhancer panels show "Not asked: ..." in a plain grey box, not the red error box.
4. **Stand-ins.** The walk-forward table measures its wall, magnet and flip rows on volatility-band stand-ins (`dealerLevelsTested: false`); each derived touch figure now says "measured on volatility-band stand-ins for this level, not on dealer levels" when that flag is false.
5. **Stops past the move** say how far: "close above 7,260 (1D EM upper; 52 points past the move still priced)".
6. **Read time.** When the chain carries no receive time, the brief says "read time not known" (it used the brief's own time).
7. The Signals card's pin note and the Models tab's STRONGEST PIN definition no longer say "often drawn toward it and can stick there": "The price with the most calming positioning. Modelled dealer hedging damps moves most near it; how often the price stays there is not counted here." The duplicate read line is gone: the card shows it once above the brief.

### 6. Follow-ups after merge (2026-12-07, `feat/into-the-close-followups`)

After PR #339 merged (fb66aa43). Unit tests in `tests/quant/moc-play.test.ts`.

1. **A play whose spread cannot fit is withheld.** At 3:40 PM with the call wall at 7,205 and about 8 points priced, WALL REJECTION and its FLIP BREAKOUT alternate both read "Structure: no call spread with both strikes inside the move still priced" and still printed a trigger, target, stop and size, and the primary was saved to the record. Now (`shared/mocBrief.ts` `spreadFitsMove`, `spreadGate`, `noSpreadLine`) such a primary is withheld like any other play: not printed, not saved, the enhancers not asked, and the brief says "No play for the time left: no spread fits inside the move options price for the time left (about 8 points by the close, read at 3:40 PM Eastern)." An alternate whose spread does not fit prints its type and that sentence only.
2. **Counts are not prices.** `flagPastMove` noted "6,000 contracts at the 7200 strike" as a price 6,000 past the move. A number followed by contracts, shares, lots, trades or "traded" is now skipped; the strike in the same sentence is still checked. "7.4k" and "7.41K" are read as 7,400 and 7,410.
3. **KEY LEVELS rows** in the deterministic brief now end with the same clause the enhancers are asked to give when a level lies past the move: "212.0; Call Wall 7,412 lies 200 points past the move still priced". Both briefs agree.
4. The Copy button on each brief puts the read line ("Read at 3:30 PM Eastern on Monday, December 7, 2026. ...") ahead of the copied text, so a pasted copy carries its date and time; the shown brief is unchanged. Comments that pointed to `shared/eodEnhancer.ts` now point to `server/eodEnhancer.ts`.

### 7. Spread strikes on the listed grid (2026-12-07, `feat/spread-strike-grid`)

After PR #341 merged (c8ec73ec). An independent review found that the deterministic brief printed and saved "SPX 7203/7205 call credit spread" with the call wall at 7,203: the near strike was not on the SPX strike grid, so the spread could not be traded as listed. Unit tests in `tests/quant/moc-play.test.ts`.

1. **Both strikes on the grid.** `shared/mocBrief.ts` `spreadStrikes` rounds both strikes to the listed increment the code already knows for SPX (5 points near the money, `server/schwabDataPolicy.ts` `strikeSpacingFor`), the far strike at least one step beyond the near one, then holds the far strike inside the move. A debit spread's long strike rounds toward the price. A credit spread's short strike rounds away from the price (a call up, a put down), so it never rounds through the wall the play fades: the first version of this branch rounded the 7,203 call wall down to a short 7,200 call, 3 points in the money at its own trigger (caught in review). With SPX at 7,200 and 8 points priced, 7205/7210 runs past the 7,208 edge, so that play is now withheld; with 30 points priced it reads "SPX 7205/7220 call credit spread". The put wall at 7,197 mirrors it (short 7,195 put, not 7,200).
2. **The fit is judged on the rounded strikes.** A spread that fit only on unlisted strikes (SPX 7,201, about 3.5 points priced, 7201/7204) no longer fits (7200/7205 runs past the edge) and the play is withheld with the existing "No play for the time left: no spread fits ..." sentence.
3. **A fit flag, not a text match.** `verticalSpread` returns the structure with its fit; the brief carries `fits` on each setup in place of the set of non-fitting structure strings.
4. **Text check.** `flagPastMove` skips a count with one word before contracts, shares or lots ("6,500 0DTE contracts"), unless that word is strike, call or put; trades and traded still count only directly after the number, so "7,260 was traded", "7,300 level trades" and "7,260 area traded heavily" are checked as prices. A bare "7k" is no longer read as 7,000 ("7.4k" still reads as 7,400).

## 2026-12-08, 12:52 AM ET: the straight-alpha rule (owner), first applied to Heatseeker

Owner, looking at the Heatseeker card: "we don't need this bs info unless it's straight edge; we should leave it for
our AI to understand, but besides that users want a clean effortless screen with straight alpha. Once you do, clean
that up, then look at each tab to be certain."

**The rule, for this and every later tab pass:**

1. **On screen: only the straight read.** Per card: the headline read, the key number(s) and level(s), the time of
   the read, and, where a figure is a rate or odds, its n in compact form ("62% · n=140"). At most one line of plain
   words under a headline. Large, clean, scannable, generous spacing; the liquid-glass look stays.
2. **Everything else moves off the main surface** into ONE closed "Details" disclosure per card
   (`client/src/components/CardDetails.tsx`, closed by default, remembered per device in
   `batcave:details:<id>`): methodology, definitions, caveat essays, "what this can and cannot say", data-source
   notes, long legends, rule lists, diagnostics, inputs. Nothing true is deleted.
3. **For the AI:** one "Copy for AI" button per tab (`AiContextButton` in `client/src/components/AiContext.tsx`)
   copies every card's full context (the read plus every Details line, figures with their n, rules, read times) as
   one text block built by `shared/aiContext.ts` `formatAiContext` (tested in `tests/quant/ai-context.test.ts`).
   Cards register with `useAiCard` (or the `ai` prop on `CardDetails`); a card whose panel is unmounted in a closed
   section registers from its parent, or is named under "Not read on this screen". The desk calls no LLM.
4. **Honesty is compressed, not deleted.** Never buy/sell; no "will"; a rate never without its n; odds tagged
   "priced" / "implied" or "rule of thumb"; honest data states (stale, closed, held, partial, not read) stay on
   screen as a small chip, never only in Details. A short tag replaces a sentence.
5. **Same data, same numbers.** Wording and layout only; no logic or calculation changes.
6. **Budget.** CI (`tests/ux/phone-layout-scan.mjs` Part C) counts the words each Heatseeker card shows at 390 px
   with every Details closed and fails over `CARD_WORD_BUDGET` (40). A word is a token holding a letter: bare
   prices, ranges and percentages are the data a card exists to show; data grids, tables and charts are marked
   `data-word-budget="data"` and not counted. Add each tab to the check as it is cleaned.

**How to apply it to a tab:** wrap the tab in `<AiContextProvider tab="…" expected={…}>`, give each card
`data-card="<id>"` and one `<CardDetails id lines ai />`, put one `<AiContextButton />` on the tab, inventory every
visible text block first (kept / moved / chip), move text unchanged where possible (most wording pins test the
composer, not where it is drawn), and never add `QuickDetails` ids (several tests pin those lists).

**Heatseeker (branch `feat/clean-heatseeker`):** every card done: map header, Greek heatmap, level bands, Greek
profile, sticky zones, depth/skew/flow, live 0DTE tracker, path to the close (0DTE Wiener map), Killbox view, the
OI-state banner and the drill-down note. The inventory and the before-and-after word counts are in the pull request.
Not changed: the drill-down contract chart (already numbers only, with its own details pane), TabHeadline's look
(already one line with a tap; it now also registers its text for the AI), the Schwab notice.
Expiry chips read as dates ("exp Dec 8", the full date in Details and the AI text), not ISO strings. "Copy for AI"
on a plain-http page (no secure context, so no `navigator.clipboard`) copies with the copy command; the button
keeps the copied text and how it copied it (`data-ai-copied`, `data-ai-path`) for the phone scan.

## 2026-12-20, 7:46 PM ET: owner's spoken review (Signals, Chart, Workspace, Outlook, Models)

The owner walked the terminal by voice (a phone transcript, so some words are approximate) and asked for the points
to be kept in the repo while the live site is down (Railway usage). Nothing here was looked at live when it was
filed: every item is the owner's report, not a confirmed defect, until someone sees it. Ids: R, then the tab letter.
Kind: BUG (looks wrong), SAME (two tabs disagree), WORDS, LOOK, CHECK (is the calculation right), NEW (new
feature), OWNER (the owner's decision or action). Items that need data Batcave does not have say so.

**The owner's main complaint, in one line:** the same level carries different numbers on different tabs, and too
much of each screen is reading; he wants one set of levels, said plainly, drawn well, and proven by a record.

### Across every tab

| Id | Kind | Item |
| --- | --- | --- |
| R-X1 | SAME | One level, one name, one number on every tab, or the basis named beside it. Reported pairs: the close magnet (Signals 7,000, Models 6,975); level bands pin 6,974 against the Models levels; Game plan up and down levels against the level bands; Outlook's nearest levels against the rest; the Chart's NVDA floor 120, turning point 124, ceiling 130, max pain 140 against other tabs. First step is a read-only map of where each tab's levels come from. |
| R-X2 | CHECK | "Make sure all calculations are correct, verified by other agents." Each calculation named below gets an independent check and a written result. |
| R-X3 | LOOK | Record lines and method notes ("10 sessions record", "nothing saved for the record yet") go behind Details on every tab. They stay available. This is the straight-alpha rule of 2026-12-08, not yet applied everywhere. BUILT (feat/last-small-rows, 2026-12-28, not merged): the crypto method and the Trade Desk level record's method line are behind Details. The crypto card keeps one line on its face: not for real money yet, coins graded, and how they ended. |
| R-X4 | NEW | Grade and keep a weekly record of every tab that gives levels or a path: which levels were reached, on which day. Morning reads of the banner, the two maps and the pivot card added on feat/last-records (December 28, 2026). |

### Signals

| Id | Kind | Item |
| --- | --- | --- |
| R-S1 | WORDS | "Into the close: magnet 30 points away" is liked. The card should say what the magnet is. The definition exists (`shared/intoClose.ts` `MAGNET_IS`: the strike in today's expiry where modelled dealer hedging calms moves the most, within 1.5% of the price); it is not on the card's face. |
| R-S2 | SAME | Signals shows the magnet at 7,000 and Models shows 6,975. Part of R-X1. First read of the code (2026-12-20, not seen live): Signals' card uses the live 0DTE map's pin (`shared/intoClose.ts`, `shared/odteMap.ts` `landmarks.pin`); the Models block shows the "Pre-market map kept at" a morning read (`shared/openingRead.ts` `premarket.levels.magnet`). If so, the two are one definition read at two times, and the fix is to show the read time beside each and lead with the live one. To confirm with a saved payload. Separately, `odteMap.ts` also has a "magnet below" label (largest positive strike under the price), which is a different thing under the same word. |
| R-S3 | OWNER | "Use more professional terminology" for the level list. The framework's reader does not know the Greeks, and the names were made plain on purpose (ceiling, floor, turning point). The owner picks: keep the plain names, or show the trade's names with the plain ones on tap. |
| R-S4 | LOOK | "Look up a ticker" jumps straight to Chart, so it does not need to live on Signals. |
| R-S5 | WORDS | Whale flow table: "unscored" should be scored or explained (code: no logged entry ask or exit bid); "burn" and "W / L" mean nothing to the reader (code: burn = peak at least +50%, then closed flat or red). Define on tap or remove. |
| R-S6 | NEW | Is notable long-dated flow tracked (his example: $300M a year out)? The whale gate is 1 to 3 days to expiry. Following large long-dated positions for months is new work and is limited by chain-total data. BUILT 2026-12-28 (feat/flow-longdated): positions 60 days or more out followed day by day until they expire, butterflies included. Not built: the Models range beside a horizon, any feed into Models (R-M14). The range options price to each followed expiry is on feat/last-records (server/longRange.ts). |
| R-S7 | LOOK | Flow alerts are mostly same-day and not useful to look at. Needs a point of focus or a tighter gate (see R-W3). |

### Chart (reached from the NVDA lookup)

| Id | Kind | Item |
| --- | --- | --- |
| R-C1 | NEW | TradingView view: list every time frame. |
| R-C2 | WORDS | "Schwab sampled off-exchange" and "FINRA off-exchange, inferred" read as unsure. Keep the basis, say it with confidence: what was measured, over which days. |
| R-C3 | SAME | NVDA's floor, turning point, ceiling and max pain: the same calculation as other tabs? Part of R-X1. |
| R-C4 | CHECK | The lean is "neutral, 0" on most tickers. Check the thresholds against the stored record and report how often each lean has shown. The count (up, down, none, not made) is on feat/last-records: /api/ticker-lean/counts and the ticker read's Details. |
| R-C5 | LOOK | The 60-session forward cone: "Q50, Q25" are unexplained and the cone is not appealing. Redraw as lines to named levels on a price chart; verify the calculation first. |
| R-C6 | NEW | Pivot magnets: why a 45-day floor and ceiling? He wants levels by horizon: same day, one week, one month, one year. |
| R-C7 | BUG | Active flow on Dec 16 listed contracts expiring Dec 14. Expired contracts should leave the list or be marked expired; a whale "still open" that expires tomorrow should say so; rolled against closed should be told apart where the data allows. |
| R-C8 | NEW | Spreads still open: only near dates. He wants large long-dated spreads (months to two years; verticals, calendars, butterflies), grouped, the biggest per horizon. Spreads are inferred from chain reads today; real pairing needs trade-by-trade data (R-D4). |
| R-C9 | CHECK | Dark pool levels: when were they taken? Show the date. He wants a one-year view with the notable volume spikes. Source is FINRA's daily file over 30 days; the weekly ATS data needs the owner's FINRA key. |
| R-C10 | OWNER | Insider filings read "not connected" on every ticker. The SEC read needs `SEC_USER_AGENT` (or `BATCAVE_SEC_USER_AGENT`) set in Railway. |
| R-C11 | WORDS | Some tickers show no active flow or other sections. Say why on that ticker. |
| R-C12 | WORDS | "The read" should tell an average person how to use the tab, step by step. |
| R-C13 | LOOK | Unusual volume areas: record lines behind Details (R-X3); mostly short dates, long-dated levels matter too. |
| R-C14 | WORDS | "Options price NVDA by the close on Dec 15": "the middle of the middle 80%" does not read. One plain line and how it is used. |
| R-C15 | CHECK | Contract chart: is it exact? It stops at the 18th and shows no volume on Chart. The details pane is not appealing. |
| R-C16 | NEW | Net premium: longer time frames; check the calculation; a record of how price moved when call and put premium narrowed or widened. |
| R-C17 | LOOK | Gamma map: mark the one level that matters most; the glass colours. |

### Workspace

| Id | Kind | Item |
| --- | --- | --- |
| R-W1 | BUG | Some panels do not minimise cleanly and leave an empty backdrop. |
| R-W2 | BUG | Unusual options flow and "all flagged contracts" are empty for SPY. Either a fault or a gate nobody can see; say which. |
| R-W3 | CHECK | Flow alerts all carry the same time and are not notable. He wants abnormal flow only: the same contract hit again and again with price not yet there. |
| R-W4 | NEW | Dates offered are this week, next week, monthly. List every expiry. |
| R-W5 | NEW | Spreads across the whole chain (SPY lists out to 2028 or 2029), grouped: the biggest abnormal spreads this week, this month, this year, set beside the model's range. Same limit as R-C8. |
| R-W6 | LOOK | Switching to Flow shows only off-exchange levels, with nothing on the left. |
| R-W7 | BUG | Add a panel: the list needs colour; a new panel does not land where wanted; dragging one panel sends another to the bottom. Layout must be saved per user once there are accounts (later, not now). |
| R-W8 | LOOK | Contract chart: volume is partly there; make it complete. |
| R-W9 | NEW | A map of flow: where to find it, which kinds, grouped into one summary for the ticker in view. |
| R-W10 | BUG | Mag 7 premium: the yellow and red breadth bar is not straight; the put/call flow shown is SPX's, not the Mag 7's. Wanted: the Mag 7's own flow, spreads and dark pool. "Iceberg" and "phantom print" detection needs trade-by-trade data (R-D4). The seven names' inferred spreads are on feat/last-records (/api/flow/structures/mag7). |
| R-W11 | NEW | GEX sniper: no way to change the price chart's time frame (5 minutes to one month). CHECK: do whale alerts reach the chart within a minute of detection? |
| R-W12 | LOOK | 0DTE Greek map is too wide; stack it so more levels show at once. Labels such as "MOPEX lower" and "vomma downside T2" are unexplained: plain names (upside pivot, downside pivot, pin). |
| R-W13 | SAME | Level bands: pin 6,974 with the close at 6,970 to 6,975. When was the pin set, and how often are bands recalculated in the session? They differ from the Models levels. Part of R-X1. |
| R-W14 | CHECK | Whale flow: confirm detections are right. |
| R-W15 | NEW | Game plan 0DTE: its up and down levels differ from the bands; bring the bands, the Models levels, dark pool levels and VIX conditions into one plan, drawn well. |

### Outlook (owner's score: 5 of 10; look: 3 of 10)

| Id | Kind | Item |
| --- | --- | --- |
| R-O1 | SAME | Nearest levels are a different set (yesterday's pivot, prior-day high). Are they reached? Show the record or drop them. Part of R-X1. |
| R-O2 | LOOK | Replace the cone with a price chart and lines to the levels. |
| R-O3 | WORDS | "Every mapped level, highest first": how it relates to the outlook is not clear. |
| R-O4 | NEW | Record week by week how close each window came (R-X4). |
| R-O5 | WORDS | "Windows ahead" is implied volatility only; say so in one line. |

### Models

| Id | Kind | Item |
| --- | --- | --- |
| R-M1 | OWNER | He expects a machine-learning or language-model forward model here (the "Wiener map" as a full model). See R-D3. |
| R-M2 | LOOK | Daily playbook and other blocks repeat charts with different levels. Remove the repeats. |
| R-M3 | NEW | Ticker projection is lines to the ceiling, turning point and floor. Wanted: bear, base and bull paths for SPX, SPY, QQQ, IWM, NDX and VIX, updating through the session with live candles. |
| R-M4 | LOOK | ML Lab is empty. Fill it or remove it. |
| R-M5 | CHECK | Pivot projection: were past levels useful? Do they include dark pool and unusual-volume levels? |
| R-M6 | LOOK | Multi-day forward cone: he has not used it. Keep only if it earns its place. |
| R-M7 | WORDS | Too much text and run-on sentences. Straight-alpha pass (R-X3). |
| R-M8 | SAME | Models levels differ from the Game plan's. Part of R-X1. |
| R-M9 | BUG | Copy image does not look like the tab, and its days are stale: copied on a Wednesday night it still showed Monday and Tuesday. Open pull requests #382 and #383 touch this. |
| R-M10 | OWNER | Levels above and below give a range, where he wants "which level to buy, which to sell, which to watch". See R-D2. |
| R-M11 | LOOK | The level card (put wall, floor, expected, ceiling, call wall) needs colour and a tie to the 0DTE levels. |

### Owner decisions and actions

| Id | Decision |
| --- | --- |
| R-D1 | Level names: plain (today) or the trade's terms with plain words on tap (R-S3). |
| R-D2 | "Buy" and "sell" on levels (R-M10). DECIDED 2026-12-20, 7:53 PM ET ("okay new rules"): allowed as rule-based labels in the personal edition only; the investor edition stays descriptive. AGENTS.md carries the rule. |
| R-D3 | A machine-learning or language-model forecast (R-C4, R-M1). DECIDED 2026-12-20: allowed on the Models tab, labelled, saved and graded; key in Railway; cost stated when it is turned on. AGENTS.md carries the rule. Not built yet. |
| R-D4 | A paid trade-by-trade options feed (R-C8, R-W5, R-W10, R-S6). DECIDED 2026-12-20: approved in principle for the flow sections. Still the owner's: choose the vendor from a price and licence comparison, subscribe, set the key in Railway. Nothing calls a feed until then. |
| R-D5 | Railway: set `SEC_USER_AGENT` for insider filings (R-C10); the FINRA key for weekly ATS data (R-C9); the usage limit that has the site down. |
| R-D6 | Five pull requests are open and unmerged: #366 (exposure map), #380 (wide screens), #382 (Models boards), #383 (copy image), #384 (flow). #382 to #384 overlap items above. |

### Order proposed

While the site is down, only work that can be proven without it:

1. R-X1: the read-only map of every tab's level sources, and the list of pairs that disagree. No code change.
2. Bugs that tests can prove: R-M9 (copy image dates), R-C7 (expired contracts in active flow), R-S5 (define or
   remove "burn", "unscored", "W / L"), R-S4 (lookup off Signals).
3. Words and Details: R-X3, R-S1, R-C2, R-C14, R-M7, one tab at a time.

When the site is back: R-W1, R-W2, R-W7, R-W10 and every CHECK item need a live look first. NEW items wait for
R-D1 to R-D4.

Count: 59 items (4 across tabs, 7 Signals, 17 Chart, 15 Workspace, 5 Outlook, 11 Models; seven of them are
cases of R-X1) and 6 owner decisions.

### After tracing, checking and grading (2026-12-20, late evening)

Four read-only investigators traced every item through the code, a fifth agent checked and graded them, and a
sixth applied its corrections. The full plan, one defined fix per item, is in `docs/review-2026-12-20/` (start
with its README). Where the tables above and the plan differ, the plan is right. The corrections that matter:

- **R-S1, R-S2:** "30 points away" is the after-close state (the close against the pin saved at 3:30 PM). Models,
  when closed, shows the map as read when the page was opened. It is not a kept morning read.
- **R-X1:** "floor" and "ceiling" are three calculations, one of them the opposite kind of level. A rename cannot
  fix it; what the names mean is owner decision R-D7.
- **R-W1:** a Workspace panel has no minimise. The empty space comes from a collapse inside a card in a fixed cell.
- **R-W12:** the Greek map's labels are saved levels, and with no saved file the server returns eleven fixed
  prices (`server/heatseekerLevels.ts`).
- **R-W13:** "XL band" is the ACCEL band. The band "PIN" is whichever band centre is within 0.05% of the price,
  so it sits at the price by construction; it is not the map's pin.
- **R-W14:** the owner's line is garbled and has two readings (R-D15).
- **R-C1:** withdrawn by the owner in the same breath.
- **R-C7:** confirmed and reproduced: "Latest alerts" has no expiry test.
- **R-C13:** the dates on the unusual volume areas card are trading sessions, not option expiries.
- **R-M9:** by design: the image always draws five weekdays. The day rule is owner decision R-D10.
- **R-S6, R-C8, R-W5:** #384 already builds most of the long-dated scan; one item now covers only the gap.

New ids from the plan: R-X5; R-S8 to R-S11; R-C18 to R-C24; R-W16 to R-W23; R-O6, R-O7; R-M12 to R-M16; owner
decisions R-D7 to R-D18.
## 2026-12-14, 12:00 AM ET onward: Models horizon boards, the share card, a more defined fractal (branch feat/models-horizon-boards)

Owner, Sunday, December 13, 2026, 11:58 PM ET: "the models tab should include everything we need for end user like
the screenshot i gave you also where is the more defined chart/fractal for 0dte week month and 3 month". Then, 12:04 AM:
"image should display these levels on a real chart with real line bands outward to projected areas", and 12:08 AM:
"make this look like the million dollar app it is".

Built:
- The 0DTE, Month and 3 Months views get boards like the Week view's (shared/horizonBoard.ts, server/horizonBoard.ts,
  /api/models/horizon-board?view=daily|monthly|quarterly, models/HorizonBoardCards.tsx): seven registered cards each
  (trend, levels and odds, range, expiries, events, a strip under the chart, a periods card beneath). Real numbers only;
  what the desk does not compute is named in Details (HORIZON_GAPS).
- One share card for all four views (shared/shareChart.ts, client/src/lib/shareCardImage.ts): a headline row, a hero
  chart of Schwab candles with level lines to the right edge and the option-priced 50/75/90% bands widening with the
  square root of trading time, a rail of four stat blocks, a bottom strip and the ladders. Copy image makes the 16:9
  card (2400 by 1350); Large image the 2000 by 1300 picture (4000 by 2600).
- The tab's chart: taller from 1024 px, the view's own horizon drawn strongest, envelope tags with the real end dates
  and the year, the view's 50/75/90% bands, larger day-range boxes; the chart card's title names the horizon; the view
  buttons read 0DTE, Week, Month, 3 Months, Years.
- Fixes: no level is named a target (ABOVE CEILING, BELOW FLOOR, TOP LEVEL ABOVE); the Game plan's Friday-evening and
  holiday-Friday mismatch, with the week board's rule (shared/gamePlan.ts staleWeekOf).

Still open: week-of-month odds (no counted table); earnings across the 3-month window (read a week at a time); quarter
pivots (pivots are built for day, week and month); touch odds (the grids price the close only).
