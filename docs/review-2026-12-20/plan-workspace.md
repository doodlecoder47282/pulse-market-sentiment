# Workspace tab: plan for R-W1 to R-W15, plus what the 59 items missed (R-W16 to R-W23)

Read-only investigation of /home/claude/pulse-market-sentiment (branch docs/owner-review-2026-12-20), 2026-12-20.
The live site is down: nothing below was seen live. Every "Now" is from code I opened; line numbers are from this
branch. Corrected 2026-12-20 after the independent grade (`/tmp/review-plan/grade.md`); the corrections applied
are listed at the end of this file.

Pull requests (what each open branch holds for this tab, from the grade's section 4, which read every branch):
- **#384, `origin/feat/flow-contracts-structures`** (67 files). Big orders (`shared/bigOrders.ts`,
  `server/bigOrders.ts` there): a scanner over about 230 tickers, every expiry out to 1,100 days, buckets 0DTE, 1
  to 7, 8 to 30, 31 to 90 and 90+ days, five flag rules, a hit count per contract, a coverage line, at most 30
  requests a minute; a Workspace panel "Big orders". Structures (`shared/structures.ts` there): verticals,
  calendars, diagonals, straddles, strangles, risk reversals and rolls, always "inferred", no butterflies; a
  Workspace panel "Structures". `UnusualFlowPanel.tsx` is rewritten (519 changed lines): the seven expiry pills
  are still there (`:104,116-123` on that branch) and the $25K sentences survive, reworded
  (`:445,1029,1043,1239` there). `FlowAlertsPanel.tsx` is restyled (119 lines) with the standing alerts and the
  2,000 threshold kept. `panels/ContractChartPanel.tsx` (53 lines) and `OdteContractChart.tsx` (46 lines) change.
- **#382, `origin/feat/models-horizon-boards`** (45 files). `shared/gamePlan.ts` changes by 61 lines (a stale-week
  rule), and the Game plan's Details there already say the ceiling and floor, the walls and max pain are "three
  measures". Collides with R-W15.
- **#383, `origin/feat/copy-image-cards`** (22 files; last commit WIP). A copy-image button on every card; it
  touches `Workspace.tsx`, `WidgetStack.tsx` and `panels/ContractChartPanel.tsx`, so it brushes R-W1, R-W7 and R-W8.
- **#380, `origin/feat/hmdi-wide-screens`** (69 files). No item here is done by it; it touches
  `UnusualFlowPanel.tsx`, `WhaleFlowPanel.tsx`, `TickerHeatmapCard.tsx`, `GamePlanCard.tsx` and
  `tests/quant/workspace-layout.test.ts`, so it collides mechanically with R-W1 and R-W7. Merge it before those.
- **#366, local `feat/thermal-map-restyle`** (one commit; `ThermalHeatmap.tsx`, `EdgeInfo.tsx`). Not the Workspace,
  but it tags the most negative strike below the price "Floor", which bears on R-W18 (see R-D7).

## How the Workspace is built (the ground for R-W1 and R-W7)

- **Page:** `client/src/workspace/Workspace.tsx` (629 lines). No grid library: it draws rectangles on CSS grid and
  moves them with pointer and key events (`shared/workspaceLayout.ts:1-17`).
- **Panels are registered once:** data half in `shared/workspacePanels.ts:98-198` (`PANELS`: key, title, ticker
  mode, sizes, priority, blurb), component half in `client/src/workspace/registry.tsx:38-125`.
- **The four boards the owner walked are presets** (`shared/workspacePanels.ts:361-405`):
  - GEX Sniper ($SPX): Price chart, Price chart pinned SPY, GEX heat map, GEX heat map pinned SPY, 0DTE Greek map.
  - Confluence (SPY): Game plan 0DTE, Price chart, Options flow, GEX heat map, Flow alerts, Flow Tide.
  - Flow (SPY): Options flow, Off-exchange levels, Flow alerts, Net premium, Contract chart.
  - Mag 7 premium (SPY): Mag 7 Basket, Put/Call Flow, seven Net premium panels, Flow Tide.
- **Layout rules** (`shared/workspaceLayout.ts`): 12 columns on desktop, 40 px rows, 12 px gaps (`:21-25`). A moved
  panel pushes whatever it lands on straight down, recursively (`pushFrom`, `:79-85`); nothing is ever pulled up,
  "gaps stay until the user runs Auto-arrange" (`:11-13`). A new panel goes to the first free spot scanning from the
  top left, else the bottom (`firstFit`, `:128-138`; called at `Workspace.tsx:249`).
- **Saving:** boards are saved on the server, one table `workspace_boards` with no user column
  (`server/workspaceBoards.ts:24-35`), 800 ms after a change (`useBoards.ts:27`). Only two things are kept in the
  browser: the active board (`batcave:workspace:board`, `handoff.ts:9`) and Fit height (`batcave:workspace:fit`,
  `Workspace.tsx:40`).
- **There is no minimise on a Workspace panel.** `PanelCard` (`Workspace.tsx:522-629`) has a drag handle, a pin, a
  close button and a resize corner. The "minimise" the owner used is a collapse control inside some hosted cards.
- Pull request #381 (resize crash) is merged: `measureGrid` and `nextGridBox` (`Workspace.tsx:120-147`,
  `workspaceLayout.ts:197-201`), pinned by `tests/quant/workspace-layout.test.ts:520`.

---

### R-W1 · BUG · Panels that collapse leave an empty backdrop
- **Owner's point:** Some panels do not shrink when minimised; an empty glass box is left behind.
- **Now:** On tablet, desktop and wide a panel is a grid item with a fixed row span
  (`Workspace.tsx:552`, `gridRow: y+1 / span h`) and the glass card fills it (`:561`, `flex flex-col`). The panel has
  no minimise of its own. The collapse the owner tapped belongs to the hosted card: Flow alerts is a `Collapsible`
  (`FlowAlertsPanel.tsx:374-504`), Whale Flow has several open/close sections (`WhaleFlowPanel.tsx:268-952`), the
  level bands sit in a `QuickDetails` that starts closed (`Heatseeker.tsx:1081-1085`). When the inside collapses the
  grid item keeps its height, so the glass shows empty. On the phone the panel is as tall as its content
  (`Workspace.tsx:539-552`), so the fault is desktop and tablet only.
- **Cause:** CONFIRMED from the code path (fixed row span, no code that shrinks it). Which panels he saw: needs a live look.
- **Fix:** Two parts, one pull request.
  1. A real minimise on every panel: a header button beside the pin. A minimised panel draws its header only and
     takes one row. Add `min?: boolean` to `BoardPanel` (`shared/workspacePanels.ts:226`), accept it in `checkBoard`
     (`:281-318`), and add a pure `collapseItem` / `expandItem` to `shared/workspaceLayout.ts` that sets the height
     to 1, pulls up the panels stacked directly under it, and on expand restores the saved height and pushes down.
     The saved height stays in `pos`. A minimised panel does not mount its body, so its polling stops.
  2. No empty glass under short content: the card becomes `self-start` with `max-height: 100%` of its grid area, so
     the glass ends where the content ends. Panels that size to `size.heightPx` (charts) are unchanged.
- **Proof:** Extend `tests/quant/workspace-layout.test.ts` (collapse and expand keep no overlap, restore the height,
  stay in bounds; add to the 500-move fuzz at `:238`). Extend `tests/quant/workspace-boards.test.ts` (a body with
  `min` saves and loads; a body from an older client without it loads). Live look needed for part 2.
- **Depends on:** #380 (it changes `tests/quant/workspace-layout.test.ts`) and #383 (it changes `Workspace.tsx`): merge them first or this is rebased. Build before R-W7 (same engine file).
- **Size:** M.
- **While site is down:** PARTLY. Part 1 fully (pure functions and body check). Part 2 needs eyes.
- **Risk:** `checkBoard` drops unknown fields today, so an older open tab would save a board without `min` and
  un-minimise it; acceptable. `tests/ux/phone-layout-scan.mjs` has 44 `ws-panel`/`ws-add` references that read panel
  boxes; re-run it when the site is back.

### R-W2 · BUG · Options flow and "all flagged contracts" empty for SPY
- **Owner's point:** SPY shows no unusual options and nothing under ALL; that cannot be right.
- **Now:** Panel `options-flow` is `UnusualFlowPanel` (`registry.tsx:114`), reading `GET /api/flow/unusual`
  (`UnusualFlowPanel.tsx:911-918`, 60 s poll; `server/routes.ts:1140-1190`, held scan `server/schwabFlow.ts:229-239`).
  The gate is in `buildSchwabFlow` (`server/schwabFlow.ts:81-225`): days to expiry 0 to 90 (`:87`, `:122`), volume at
  least 100 (`:86`, `:131`), volume at least 2 times open interest or a new strike (`:138-140`), a usable mid price
  (`:146`). A contract with zero open interest is skipped while today's open interest is not posted (`:137`), and a
  contract with a missing field is skipped (`:129`); both are counted (`skippedOiNotPosted`,
  `skippedMissingFields`, `:219-220`). "ALL" is the first expiry pill (`UnusualFlowPanel.tsx:106-114`).
- **Can the empty state tell "nothing passed" from "not read"?** Partly. "Not read" is separate: a failed request
  shows "Chain temporarily unavailable" (`:980-992`) and a Schwab failure shows a red "unavailable" note
  (`:994-1010`). But the two skip counts are thrown away in `schwabToUnusual` (`routes.ts:1080-1130`), so "0 passed
  because nothing qualified" and "0 passed because open interest was not posted and N contracts were skipped" read
  the same. The scan size (how many contracts were read) is never shown either.
- **Also wrong, CONFIRMED:** the empty line says no contract "cleared Vol/OI >= 2 and $25K notional filters"
  (`:1044`), the tile says "$ >= 25K" (`:1052`), the footer says "notional >= $25K" (`:1256`), and a fourth place,
  the Copy for AI details line, says "notional $25K or more" (`:482`). There is no
  notional gate in `buildSchwabFlow` (grep for 25,000 in `server/schwabFlow.ts`, `server/unusualFlow.ts`: none). The
  card states a rule the code does not apply. The QTLY (46 to 180 days) and LEAPS (over 180) pills (`:112-113`) can
  never hold more than 90 days, so LEAPS is always empty.
- **Cause:** UNKNOWN for why SPY was empty on the day (needs a live payload). SPY's open interest is very large, so
  "volume at least twice open interest" passes mostly on same-day and next-day contracts; an honest zero is
  possible outside the session. CONFIRMED that the screen cannot say which.
- **Fix:** (1) `server/schwabFlow.ts`: return a tally: contracts read, and how many failed each rule (volume, ratio,
  no price, open interest not posted, missing field). (2) `routes.ts schwabToUnusual`: pass it through.
  (3) `UnusualFlowPanel.tsx`: the empty state says one of: "Read 4,812 SPY contracts at 2:14 PM ET: none traded
  twice its open interest" / "Open interest not posted yet: 1,930 contracts could not be judged" / "Not read".
  (4) Remove the "$25K" phrases in all four places (`UnusualFlowPanel.tsx:482`, `:1044`, `:1052`, `:1256`): the fix
  is to stop the card stating a rule the code does not apply. #384 keeps the sentences, reworded
  (`:445,1029,1043,1239` on that branch), so the removal is written on top of #384. Adding a $25K gate is not part
  of this fix: it would change what is flagged on the strength of a wrong sentence. It is a separate decision
  (R-D14) and needs before and after counts first. (5) Remove the pills that cannot fill, or do R-W4.
  Not yet compared by anyone: #384's Big orders card may be the real answer to "no unusual options for SPY";
  compare the two cards on SPY once it merges.
- **Proof:** New `tests/quant/unusual-flow-gate.test.ts` using `buildSchwabFlow(symbol, { chain })` (the test hook at
  `schwabFlow.ts:83`): a chain where nothing qualifies, one where open interest is not posted, one with a hit; assert
  the tally and the three empty sentences. Live look to learn the real cause for SPY.
- **Depends on:** #384 merged first (it rewrites `UnusualFlowPanel.tsx`, 519 changed lines, and does not fix this). R-D14 only if a gate is wanted. Live site for the cause.
- **Size:** M.
- **While site is down:** PARTLY. The tally, the empty-state words and removing the $25K sentences are provable now (after #384). Adding a $25K gate is not: it changes results and waits on R-D14. The root cause needs the site.
- **Risk:** If the owner later asks for a $25K floor (R-D14), it changes counts that the whale scanner also reads
  through `buildSchwabFlow` (`flowAlertEngine.ts:388`); it would go in the route's mapping or behind an option so
  the scanner is untouched.
  `tests/ux/phone-layout-scan.mjs:4212` builds a `flaggedCount` fixture.

### R-W3 · CHECK · Flow alerts all carry one time and are not notable
- **Owner's point:** He wants only abnormal flow: one contract hit again and again while price has not got there.
- **Now:** `FlowAlertsPanel.tsx` computes alerts in the browser from a 0 to 7 day chain every 30 s (`:303-311`).
  Three kinds remain (`computeAlerts`, `:52-167`): "heavy strike" = 2,000 or more contracts on one strike, every
  expiry and both sides added (`:89-108`); "P/C shift" = ratio moved more than 0.2 between polls (`:110-124`);
  "wall" = 10,000 or more open interest on a strike (`:126-155`). Each alert's time is the chain's read time
  (`:63`, `:98`), and a standing alert keeps the time it first appeared (`shared/flowAlerts.ts:29-42`). The list is
  cut at 15 in strike iteration order, not by size (`:166`). On #384 the standing alerts and the 2,000 threshold
  remain; Big orders there keeps a hit count per contract.
- **Cause:** CONFIRMED. On SPY nearly every strike near the price has 2,000 contracts traded and 10,000 open, so
  the first poll creates many alerts with the same timestamp. They are standing facts about the chain, not events.
- **Fix:** see R-S7 in plan-signals-shared.md: one spec, one threshold, built on #384's per-contract hit count. This block's own rule (3 or more bursts of 5 times the usual step and at least 1,000; walls to Details) is withdrawn.
- **Proof:** as R-S7.
- **Depends on:** R-S7 (the one block), #384 merged first, R-D4 for real sweeps.
- **Size:** M (counted once, in R-S7).
- **While site is down:** PARTLY, the same mark as R-S7: the rule is testable after #384; whether it lists anything useful on SPY is a live question.
- **Risk:** as R-S7 (`tests/accessibility-shell.test.ts:114` pins the Flow alerts header layout).

### R-W4 · NEW · List every expiry, not week buckets
- **Owner's point:** The date choice is "this week, next week, monthly"; he wants every expiry date.
- **Now:** Seven fixed pills, ALL, 0DTE, THIS WK, NEXT WK, MONTHLY, QTLY, LEAPS (`UnusualFlowPanel.tsx:94`,
  `:106-114`; filter at `:187-197`). The scan stops at 90 days (`schwabFlow.ts:87`).
- **Cause:** BY DESIGN (buckets), with a defect: two buckets cannot fill (see R-W2).
- **Fix:** First version: replace the pills with an expiry picker built from the scan's own expiries, each with its
  flagged count ("Dec 22 (14)", "Jan 16, 2027 (3)"), plus ALL. The server adds `expiries: [{ date, dte, flagged,
  read }]` to `/api/flow/unusual`, including expiries read with nothing flagged, so an empty date says "read, none
  flagged". Dates past 90 days appear only when this card reads them (#384's Big orders already reads every expiry; whether
  this card takes its dates from that scan is settled when it merges); until then the picker ends with one line:
  "Expiries after Mar 20, 2027 are not read yet".
- **Proof:** Extend the new `tests/quant/unusual-flow-gate.test.ts`: expiries listed in date order with counts; an
  expiry with zero flagged is present and marked read.
- **Depends on:** R-W2 (same response shape; build together). #384 merged first: not done there (the seven pills remain, `UnusualFlowPanel.tsx:104,116-123` on that branch) and the file is rewritten. R-S6 for dates past 90 days.
- **Size:** S on top of R-W2.
- **While site is down:** YES, once #384 is merged or closed.
- **Risk:** The 0DTE pill auto-switches to Build view (`UnusualFlowPanel.tsx:944-949`); keep that on the same-day expiry.

### R-W5 · NEW · Spreads across the whole chain, grouped by horizon
- **Owner's point:** Show the biggest abnormal spreads this week, this month and out to 2028, beside the model's range.
- **Now:** On `main` spreads are inferred, verticals only (`shared/activeFlow.ts:35-46`, `pairSpreads` `:316`), shown
  on the Chart tab's Active Flow card only (`chart-active-flow`, `shared/workspacePanels.ts:122`); the widest
  regular read is 90 days (`schwabFlow.ts:87`). That is true of `main` only. #384 already reads every expiry and
  pairs calendars, diagonals and rolls, and adds Workspace panels "Big orders" and "Structures"; it has no
  butterflies, no "biggest per horizon" grouping and no Models range beside a group.
- **Cause:** BY DESIGN and a data limit on `main`; partly done by #384.
- **Fix:** see R-S6 in plan-signals-shared.md: one item for the gap #384 leaves (tracking beyond 10 days, butterflies, biggest per horizon, the Models range beside each group, the feed into Models). This block's own far-dated read every 15 to 30 minutes is withdrawn.
- **Proof:** as R-S6.
- **Depends on:** R-S6 (the one block), #384 merged first, R-D4 for real spreads.
- **Size:** L (counted once, in R-S6).
- **While site is down:** as R-S6: NO until #384 is merged, then PARTLY.
- **Risk:** as R-S6. Far-dated chains are large; a 0 to 90 day $SPX request already returns 502 unsplit (`schwabFlow.ts:94`).

### R-W6 · LOOK · The Flow board shows only off-exchange levels
- **Owner's point:** On the Flow board he sees off-exchange levels on the right and nothing on the left.
- **Now:** The Flow preset puts Options flow at the left, 8 columns by 12 rows (about 612 px), and Off-exchange
  levels at the right, 4 by 12 (`shared/workspacePanels.ts:386-394`).
- **Cause:** LIKELY the same fault as R-W2: with no SPY contracts the left panel is a title, one grey line and four
  empty tiles in a 612 px box. Could also be the 90-day chain request failing ("Chain temporarily unavailable",
  `UnusualFlowPanel.tsx:980-992`). Needs a live look.
- **Fix:** R-W2's empty state fills the box with what was read and why nothing is listed. Then re-order the preset
  so the board never opens on an empty pane: Net premium and Flow alerts (after R-S7 with R-W3) first, Options flow second
  row. Off-exchange levels says its sample dates on its face (R-C9).
- **Proof:** `tests/quant/workspace-layout.test.ts:288-333` (presets: no overlap, phone order) updated with the
  new order; `docs/HMDI_FRAMEWORK.md` section 8 (line 201) updated in the same change.
- **Depends on:** R-W2, R-W3. Live look.
- **Size:** S.
- **While site is down:** PARTLY (the preset order). The cause needs the site.
- **Risk:** Saved boards keep their old positions; only "Reset to preset" and new servers get the new order.

### R-W7 · BUG · Add panel: plain list, wrong landing place, dragging sends a panel to the bottom
- **Owner's point:** The add list is colourless, a new panel lands far from where he wants it, and dragging one
  panel throws another to the bottom.
- **Now:** The list is title plus grey blurb, sorted by priority, no grouping (`Workspace.tsx:490-520`). A new panel
  goes to `firstFit` (`:249`): the first hole from the top left, else the bottom. The Contract chart's default is 6
  columns by 15 rows (`workspacePanels.ts:194`), which fits no hole, so it lands at the bottom, off screen, and the
  page does not scroll to it (`addPanel`, `:243-252`; only `openPanel` scrolls, `:276`). A dragged panel pushes
  whatever it overlaps to just under itself, recursively (`workspaceLayout.ts:79-85`), and nothing moves back up.
- **Cause:** CONFIRMED, and BY DESIGN: `workspaceLayout.ts:11-13` says so, and
  `tests/quant/workspace-layout.test.ts:59` and `:80` pin it.
- **Fix:**
  1. Add list: group by home tab (Flow, Levels, Charts, Models, Trade Desk) with a coloured tag per group and the
     ticker mode as a chip ("follows board ticker", "S&P 500 only").
  2. After adding: scroll to the new panel and ring it for two seconds.
  3. Dragging: while a panel is dragged, the panels it displaces swap into the place it left when they fit
     (same-column swap), and on drop the board compacts upward so no gap or orphan is left. New pure
     `compactUp(items, cols)` in `shared/workspaceLayout.ts`, run after `placeItem` on drop only.
  4. Per-user layouts: not now. The table has no user column (`server/workspaceBoards.ts:24-35`). When accounts
     arrive it needs `user_id` on `workspace_boards` and on the widget layouts; `SECURITY.md` already says the
     shared-account design is not multi-user-safe. Recorded as R-W21 below.
- **Proof:** Extend `tests/quant/workspace-layout.test.ts`: compaction leaves no hole a panel above could fill,
  never overlaps, is the same whatever the input order; the fuzz at `:238` runs with compaction on. Live look for feel.
- **Depends on:** R-W1 (same file; build R-W1 first); #380 and #383 merged first (they change `workspace-layout.test.ts` and `Workspace.tsx`); R-X5 for the add list's look.
- **Size:** M.
- **While site is down:** YES for the engine and list; the feel of the drag needs a live look.
- **Risk:** The header comment and tests at `workspace-layout.test.ts:59`, `:80` and `:201` ("saved positions are
  never overwritten") pin today's behaviour and must be rewritten on purpose. Compaction on drop changes saved
  positions of panels the user did not touch; keep Auto-arrange as the only thing that reorders by priority.

### R-W8 · LOOK · Contract chart: volume only partly there
- **Owner's point:** The contract chart shows some volume but not all of it.
- **Now:** `ContractChartPanel.tsx` draws from the stored five-minute record (`/api/net-premium/contract`, `:55-61`),
  which holds a contract only while its chain is being read ("Contracts are recorded only while their chain is
  read", `:72`). Volume traded before the first read of the day is one untimed number, the baseline
  (`shared/netPremium.ts:12`, `:202`); the bars cover only the timed steps. The stored record's finest step is five
  minutes (`OdteContractChart.tsx:103-104`).
- **Cause:** BY DESIGN. The chart cannot place volume it did not watch.
- **Fix:** Say it and draw it. (1) A first grey bar "before first read: 12,400" at the left of the volume pane, so
  the bars add up to the day's total. (2) One line on the face: "Recorded from 10:12 AM ET; 38% of today's volume
  traded before that". (3) Keep watched contracts warm: any contract opened in a Contract chart or flagged by R-W3
  joins a small watch list the server reads each minute, so tomorrow's chart is complete from the open.
  (4) The details pane (`OdteContractChart.tsx:556-664`) gets the same face as the other cards (R-C15).
- **Proof:** Extend `tests/quant/net-premium.test.ts` (`contractBars`, `shared/netPremium.ts:352`: baseline bar plus
  steps equals the day's volume). Live look for the chart.
- **Depends on:** R-C15 (same component: one change; the two were specified separately and one written spec covering both is needed first). #384 changes `panels/ContractChartPanel.tsx` (53 lines) and `OdteContractChart.tsx` (46 lines), and #383 touches the panel too: write this after both merge.
- **Size:** M.
- **While site is down:** PARTLY (the bar maths and words). The watch list needs live reads.
- **Risk:** The watch list adds Schwab requests; it must share the budget with the whale scanner and with #384's scanner (up to 30 a minute). The budget is summed once, in R-S6.

### R-W9 · NEW · A map of flow for the ticker in view
- **Owner's point:** One place that says where the flow is, what kinds, and what it adds up to for this ticker.
- **Now:** Flow is spread over seven panels with separate sources: Options flow (`/api/flow/unusual`), Flow alerts
  (browser), the per-contract build (`/api/flow/contract-alerts`), Net premium, Flow Tide (`/api/flow-tide`), Active
  flow (`/api/active-flow`: whale alerts, whales still open, inferred spreads, dark pool) and Off-exchange levels.
  Nothing sums them.
- **Cause:** BY DESIGN (never built).
- **Fix:** New registry panel `flow-summary`, "Flow summary", ticker mode "board", `chain: false` (it reads what the
  others already fetched, same query keys). Face: five rows, each a count, a dollar figure, a read time and a jump
  to its panel: unusual contracts, repeat hits (R-S7), whale alerts, inferred spreads, off-exchange levels. It was
  designed without #384: once that merges, the summary reads Big orders and Structures too, and the row list is
  settled then. One
  closing line built by a pure rule in a new `shared/flowSummary.ts`: "Calls lead: 4 of 5 sources lean up" or "Mixed".
  A row not read says "not read", never 0. No score, no advice words. Put it first on the Flow preset.
- **Proof:** New `tests/quant/flow-summary.test.ts` (the lean rule, the states, the word budget).
- **Depends on:** R-W2, R-S7 with R-W3 (their outputs feed it), #384 merged first. R-D4 adds sweeps and blocks later.
- **Size:** M.
- **While site is down:** PARTLY: only the composer and its test. Its inputs (R-W2, R-S7 with R-W3) are not settled, so the panel itself is not provable yet.
- **Risk:** Registry tests require every key in `PANELS` to have a component (`workspace-layout.test.ts:425`) and
  no banned word in a title or blurb (`:277`).

### R-W10 · BUG · Mag 7 premium: breadth bar not straight; the put/call flow is SPX's
- **Owner's point:** The breadth bar looks crooked, and the flow shown is SPX, not the seven stocks.
- **Now (bar):** `BreadthBar` (`Mag7Panel.tsx:89-107`): a 96 px by 6 px rounded track holding two flex children,
  green `width: breadth*100%` and red `width: (1-breadth)*100%`, with no height or shrink rule. The colours in code
  are emerald and rose, not yellow and red.
- **Now (flow):** The preset's second panel is `pc-flow`, which is `FlowPanel` (`registry.tsx:41`). It opens with
  Flow alerts for a chain symbol that starts on SPX (`FlowPanel.tsx:1003`, `:1057`) and a picker offering only
  SPX, SPY, QQQ, IWM (`:1071-1076`). The Mag 7 put/call tiles exist (`:1140-1146`) but sit below the alerts, the
  ratio row and the index row, inside a panel 10 rows tall (`workspacePanels.ts:399`).
- **Cause:** Flow: CONFIRMED. Bar: UNKNOWN without a live look. Seven members give widths like 57.14% and 42.86%,
  which round to sub-pixel seams inside a clipped rounded track; the glass theme's tint rules
  (`client/src/index.css:1838-1850`) are a second suspect. I found no rule that turns emerald into yellow.
- **Fix:** (1) Bar: replace the two percentage divs with seven equal segments, one per member, green or red, 2 px
  gaps, square ends; the count beside it stays. It cannot be crooked and it shows which share is up at a glance.
  (2) Flow: a new panel `mag7-flow` for the preset in place of `pc-flow`: the seven put/call tiles first, then per
  name: net premium today, unusual contracts, whale alerts in the last sessions, inferred spreads, all from data the
  desk already reads (the seven are on the whale watch list, `flowAlertEngine.ts:79-82`). (3) Dark pool per name:
  Schwab's sampled off-exchange levels are allowed now; FINRA's are approved for the Chart tab's dark pool section
  only (AGENTS.md, 2026-12-13), so FINRA here waits on the owner's decision R-D13. The panel was designed without
  #384; once that merges it reads Big orders and Structures for the seven names. (4) Iceberg and phantom prints cannot be seen
  in chain totals: R-D4; the panel says "needs the trade feed, not connected".
- **Proof:** New `tests/quant/mag7-flow.test.ts` for the per-name rows and states. Preset tests at
  `workspace-layout.test.ts:288-333` and `:503` (saved Mag 7 board upgrade) updated. Live look for the bar.
- **Depends on:** R-D4 (iceberg, phantom). R-D13 for FINRA on this panel. #384 merged first (Big orders, Structures); R-S6 for long-dated spreads.
- **Size:** M (bar is S; ship it first).
- **While site is down:** PARTLY. The bar redraw and panel logic yes; confirming the crooked bar no.
- **Risk:** `upgradeSavedPanels` (`workspacePanels.ts:206-211`) and `docs/HMDI_FRAMEWORK.md` section 8 pin the
  preset's panels. Seven more per-name reads must not push a board past 8 option chains
  (`MAX_CHAIN_TICKERS`, `:222`); build it from stored records, not new chains.

### R-W11 · NEW + CHECK · GEX sniper price chart has no time frame; do whale alerts reach it in a minute
- **Owner's point:** He cannot change the chart's time frame, and wants whale alerts on the chart within a minute.
- **Now (time frame):** `PriceChartPanel.tsx:20` is hard-coded: `useChartData(symbol, "1D", "5m")`. The Chart tab
  already has the choices: `TIMEFRAMES` 1D, 5D, 1M, 3M, 1Y, 5Y and intervals 1m to 60m, 1d, 1wk
  (`chart/chartData.tsx:28-46`), and the server maps them (`server/ohlc.ts:69-99`).
- **Now (alerts):** The scanner reads SPX, QQQ and SPY every 30 s and each watch-list name every 2 minutes
  (`flowAlertEngine.ts:87`, `:627-634`). A hit is saved at once (`:487` to `whaleFollowThrough.ts:52`). The chart
  reads `/api/active-flow`, which the server holds for 20 s (`activeFlow.ts:29`, `:125`) and the browser polls every
  60 s in the session (`ActiveFlowSection.tsx:25-34`). Markers are placed on the candle of `detectedAt`
  (`shared/chartOverlays.ts:134-150`).
- **Answer to the CHECK:** No, not always. Worst case from the scan that crosses the gate to a marker: about 80 s on
  SPX, QQQ, SPY (20 s hold plus 60 s poll), and about 110 s from the trade itself; on watch-list names up to about
  200 s. Typical is under a minute. Also: the whale gate needs $2.5M traded on one contract, ask side, 1 to 3 days
  to expiry (`flowConfig.ts:70-81`), so same-day (0DTE) contracts never raise a whale alert at all. On the 0DTE
  board that is the bigger gap.
- **Cause:** CONFIRMED (hard-coded frame; polling arithmetic). Real latency needs a live measurement. The CHECK itself is already answered on paper from the intervals (worst case about 80 s on SPX, QQQ and SPY), and that answer can go to the owner today; only the stopwatch figure waits for the site.
- **Fix:** (1) Time frame: a compact frame and interval picker in the panel header, reusing `TIMEFRAMES` and
  `INTERVAL_OPTIONS`; the choice is saved per panel (`BoardPanel.view?: { tf, interval }`, checked in `checkBoard`).
  1D/5m stays the default. (2) Alerts: a light route `GET /api/whales/since?symbol=&after=` that reads only the
  `whale_alerts` table (no Schwab call), polled every 15 s by a chart with the flow overlay on; new markers merge
  into the active-flow list. Worst case drops to about 45 s on the priority names. Show "alerts read 12 s ago" on
  the overlay switch. (3) Say on the overlay that whale alerts cover 1 to 3 day contracts; the 0DTE repeat hits of
  R-W3 get their own marker kind.
- **Proof:** `tests/quant/workspace-layout.test.ts:362` body checks extended for `view`. New
  `tests/quant/whale-since.test.ts` (route returns only rows after the cursor; in-memory database). Extend
  `tests/quant/chart-overlays.test.ts` for merging. A live stopwatch test: scan log time against marker time.
- **Depends on:** R-C1 (Chart tab time frames: share the picker). Live site for the measurement.
- **Size:** M.
- **While site is down:** PARTLY (picker, route, merge). The latency number needs the site.
- **Risk:** `workspace-layout.test.ts:446` pins that candles come from `useChartData`. Dealer levels are keyed by
  time frame (`useChartData.ts:76`), so a frame change refetches levels; and levels are not drawn on $SPX candles at
  all (`shared/chartLevels.ts:29-30`), see R-W18.

### R-W12 · LOOK · 0DTE Greek map too wide; labels nobody can read
- **Owner's point:** The map is too wide to see many levels, and labels like "MOPEX", "lower vomma", "T2 down" mean nothing to him.
- **Now (width):** The panel is the whole Heatseeker view embedded (`registry.tsx:112`; `HeatWhole`,
  `Heatseeker.tsx:1268-1289`): header, heatmap, level bands, live cards, profile, sticky zones, stacked in a
  12-column by 14-row panel (`workspacePanels.ts:185`, `:372`). The heatmap is a six-column grid with a 640 px
  minimum (`Heatseeker.tsx:929-933`), so each strike row spans the full board width.
- **Now (labels), the important finding:** Those labels are not computed. They are the owner's "saved levels" store
  (`server/heatseekerLevels.ts`). When no file exists the server returns eleven hard-coded levels with fixed prices
  (`:28-40`): T2 UP 7270, UPPER VOMMA 7265, UPSIDE 7140, CHARM 7128, NEG gamma 7100, VANNA 7089, ZOMMA 7070, MOPEX
  7025, LOWER VOMMA 6960, DOWNSIDE 6950, T2 DOWN 6885 (`readLevels`, `:46-56`). The file is
  `<cwd>/data/heatseeker-levels.json` (`:10`). The deploy guide mounts the Railway volume at `/app/data`
  (`RAILWAY-DEPLOY.md:35`) and the app runs from `/app` (`server/dbPath.ts:39-41`), so when the volume is mounted
  there the file is on the volume and survives a deploy. The defaults therefore show when no level set was ever
  saved, or when the file was lost; a deploy alone does not bring them back. The client draws
  whichever of them fall inside the strike window, on SPX only (`heatseeker/heatData.tsx:216-221`), as dashed lines
  and row tags (`Heatseeker.tsx:953`, `:1406-1424`). The client comment says "No hard-coded fallback levels ... with
  none saved, no reference lines are drawn" (`heatData.tsx:47-50`); the server does the opposite. The labels the
  owner read out (MOPEX, lower vomma, downside, T2 down, NEG gamma, vanna, zomma) are exactly the defaults near 6,975.
- **Cause:** CONFIRMED in code that the labels are hand-set seeds with fixed numbers; LIKELY that the live site was
  serving the defaults (the labels match one for one; a payload would settle it).
- **Fix:** (1) `server/heatseekerLevels.ts`: no file means no levels (empty list). The store is not moved: it is
  already on the volume when the mount is `/app/data`; it moves only if the live mount is shown to differ. Stale
  fixed numbers must never be drawn as levels.
  (2) The map marks computed levels instead, each with a tap for the definition (`DefineLevel`): the nearest band
  above and the nearest band below, under the one set of band names agreed in R-W13 (not "upside pivot" or
  "downside pivot" unless the owner approves new names, R-D8), and the level book's pin, turning point, ceiling
  and floor, each only on the calculation R-D7 allows that name on.
  (3) The owner's own saved levels remain, drawn in a separate colour and tagged "yours". (4) Width: on a board, a
  "compact" form of the heatmap: strike plus two Greek columns chosen by a switch (GEX and Charm by default), 28 px
  rows, so about twice as many strikes show; the panel default becomes 6 columns by 16 rows so two fit side by side.
- **Proof:** New `tests/quant/heatseeker-levels.test.ts`: a missing file returns no levels; saved levels round-trip;
  no default carries a price. Extend `tests/quant/heat-stack.test.ts` for the compact columns. Live look for width.
- **Depends on:** R-W13 (names), R-D1 (plain names or trade terms), R-D7 and R-D8 for step 2, LEVEL_SOURCES step 2,
  R-X5 for the compact map's look. R-W20 below is this finding's wider reach. Step 1 depends on nothing.
- **Size:** M.
- **While site is down:** YES for step 1 (the store); the names in step 2 wait on R-D7 and R-D8; PARTLY for the layout.
- **Risk:** `server/gammaLevels.ts:48-66` (`userTargets`) and `server/edgeBriefing.ts:434` read the same store: with
  no file they get nulls, which the code already treats as missing (`gammaLevels.ts:63`). `TradeDesk.tsx:1681-1683`
  defines MOPEX and Zomma as model levels; those are a different source (the Models engine) under the same words.

### R-W13 · SAME · Level bands: the pin at 6,974 against a 6,970 to 6,975 close
- **Owner's point:** Is the pin right, when was it set, how often do the bands update, and why do they differ from Models.
- **Now:** The bands are built in `server/heatseeker.ts:513-602` for one expiry (the nearest by default). For each
  strike an intensity is scored: hedging size 45, today's volume 25, open interest 15, time-decay pull 15 (`:521-527`).
  Local peaks of at least 22 become bands; the centre is a weighted average of the peak and its two neighbours
  (`:541-548`), which is why it reads 6,974 and not a round strike. The role is set at `:560,564-566`: FLIP near the
  turning point, ACCEL where net gamma is negative, PIN when the centre is within 0.05% of the price, else EXHAUST.
  (The owner's "XL band" is very likely the ACCEL chip.)
- **When was it set, how often:** There is no "set" time. The bands are rebuilt on every read: the server holds a
  read for 5 s (`routes.ts:4559`) and the browser asks every 5 s in the session, every 5 minutes when closed
  (`heatData.tsx:245-256`). The band card's face shows the expiry but no read time (`Heatseeker.tsx:565-575`), and
  the payload's `asOf` is the server clock, not the chain's time (`heatseeker.ts:608`).
- **Cause:** BY DESIGN, and that is the problem. A band is called PIN only when the price is already within 0.05% of
  it, so the "pin" always sits at the price and moves with it; after the close it sits at the close. It is not a
  forecast of where the day pins. Signals' "pin" and "magnet" are a different thing (`shared/odteMap.ts`
  `landmarks.pin`: the strike where modelled hedging calms moves most). The tap definition says so
  (`shared/levelGlossary.ts:61`), the face does not. Versus Models: on the SPX view the Models Today
  ceiling, floor and turning point are the Signals map (the nearest expiry; `server/sharedLevels.ts:34-46` read at
  `server/models.ts:1194-1195`), not a 2-day sum; the 2-day sum applies only to the model's other levels and to
  the fallback (docs/LEVEL_SOURCES.md has this wrong and is to be corrected). So both use the nearest expiry, and
  the difference is the calculation: the bands are weighted clusters that include today's volume; the Signals map
  picks the largest positive net strike on each side.
- **Fix:** (1) The face carries a chip "Nearest expiry · read 3:10:05 PM ET · updates every 5 s" (level sheet step 3)
  using the chain's own time. (2) Names on the face, one set agreed with R-X1 step 5 (plan-signals-shared.md): PIN becomes "band at the price"
  (a band the price is sitting in); the word pin is kept for the one pin of the level book. EXHAUST, ACCEL and
  FLIP keep their present chip words, each with its tap definition. The first draft's "upside pivot", "downside
  pivot", "fast zone" and "turning point" for bands are dropped unless the owner approves new names (R-D8):
  "pivot" already means floor-trader pivots on Outlook and Chart and the Models `upsidePivot` and `downsidePivot`
  levels, and "turning point" on a FLIP band would put a band centre beside the map's turning point under one word. (3) Add the sheet's pin as its own row with
  its read time, so the owner sees the forecast pin and the price side by side. (4) After the close the card says
  "last session's chain, closed 4:00 PM ET".
- **Is 6,974 correct:** as the centre of the gamma and volume cluster the price closed inside, yes by its own rule;
  as a pin call made before the close, it was never one. The independent check (R-X2) should replay a stored chain
  through `buildHeatseeker` and confirm the centre by hand.
- **Proof:** Extend `tests/quant/level-glossary.test.ts` (`:43-65` pins the four chip words and the 0.05% text) and
  `tests/quant/heat-ai-cards.test.ts`. New fixture test: a chain replayed twice with the price moved shows the
  "band at the price" following it, and the level book's pin not moving.
- **Depends on:** R-X1, R-D1, R-D7, R-D8, LEVEL_SOURCES steps 2 and 3. R-W12 (same card family: one change). R-W22 for how often the bands should update (he asked for a recommendation; this item only reports today's cadence).
- **Size:** M.
- **While site is down:** YES for the read-time chip, the PIN rename and the fixture; other names wait on R-D8. A live look before changing which numbers show.
- **Risk:** `tests/quant/level-glossary.test.ts:52-64` and `EdgeInfo.tsx:123-129` pin the chip words PIN, EXHAUST,
  ACCEL, FLIP; Copy-for-AI text uses them (`Heatseeker.tsx:1065-1071`).

### R-W14 · CHECK · Whale flow: are the detections right
- **Owner's point:** Certain: he wants it verified that the whale detections are correct ("As long as you can verify
  that these are mostly correct ... in identifying, yes, whale flow"). Uncertain: the line before it is garbled:
  "there's some for SPX, but I think we talked about this self like 1217. I feel like the most biggest positions
  don't even like open like, you know, the next day". "1217" reads as the Dec 17 expiry. The likelier reading is
  that the biggest positions are not next-day contracts, which is his long-dated complaint again (R-S6). The other
  reading, which the first draft stated as fact, is that the biggest positions are not still open the next day.
  Which he meant is R-D15.
- **Now:** The rule is one function, `isWhale` (`flowAlertEngine.ts:343-380`): $2.5M or more traded on the contract
  today, ask side, 1 to 3 days to expiry, delta between 0.20 and 0.80, volume at least 15 times open interest or a
  new strike (defaults `flowConfig.ts:70-81`). Premium is "today's traded premium at observed prices" once the
  contract has been seen across scans, else volume times mid on the first scan (`gateInputs`, `:322-341`). Side comes
  from the share of volume that printed at the ask, or the last print only, and the reason says which (`:352-356`).
  A re-fire needs the premium to double (`:421-432`).
- **What is and is not verifiable:** "Whale" here means heavy one-day volume on one contract. It is never one
  trade, and chain totals cannot show who traded or whether they opened or closed. The only test of "still open" is
  next-day open interest, which the desk already tracks (`server/activeFlowOi.ts`, `OiFollowBlock.tsx`,
  `shared/whaleDays.ts`).
- **Cause:** UNKNOWN until checked against stored rows.
- **Fix (a check, then words):** An independent read-only agent runs, on the stored `whale_alerts` rows: (1) replay
  each alert's saved inputs through `isWhale` and count mismatches; (2) for each alert, next-day open interest:
  share where open interest rose by at least half the alert's volume ("held"), share where it did not ("day
  trade or closed"); (3) share fired on the first scan (volume times mid) against observed prices; (4) share whose
  side came from the last print only. Write the result to `docs/`. Parts (1), (3) and (4) answer the certain half of his point and stand under either
  reading. Part (2) and the face line "Of the last 40 alerts, 14 were still open the next day" answer only the
  second reading; they are built only if the owner confirms it (R-D15). Under the first reading the answer is the
  long-dated work in R-S6, and no "held the next day" line is added.
- **Proof:** `tests/quant/flow-gate-review.test.ts`, `flow-attribution.test.ts`, `whale-days.test.ts` exist and pin
  the rule and the day counts; add `tests/quant/whale-held-share.test.ts` for the next-day rule. The check itself
  needs the live database.
- **Depends on:** R-D15 (which reading), R-X2 (the independent check), R-S5 (define "burn", "unscored"), R-S6. The live database.
- **Size:** S for the rule and words; the check is a task, not code.
- **While site is down:** PARTLY (the pure rule and its test). The check needs the stored rows on Railway.
- **Risk:** None to behaviour until the gate changes; the gate's sentence is pinned by `tests/quant/whale-words.test.ts`.

### R-W15 · NEW · Game plan 0DTE: one plan from the bands, Models, dark pool and the VIX
- **Owner's point:** The plan's up and down levels differ from the level bands; he wants them brought together with
  the Models levels, dark pool and VIX conditions, and drawn well.
- **Now:** The panel is the Models tab's Today plan (`workspace/panels/GamePlanPanel.tsx`; `useGamePlan.ts`, one
  fetch every 5 minutes). Its "Up" and "Down" lines are the ladders (`shared/gamePlan.ts:215-231`, `:403-408`):
  every level the Models Today chart draws (on the SPX view the ceiling, floor and turning point are the Signals
  map, nearest expiry, `server/models.ts:1194-1195`; the magnet and the other model levels come from `/api/models`
  over expiries within 2 days), plus pivots, recent highs and lows and the near edge of unusual-volume
  areas (`server/gamePlan.ts:6-9`), nearest first, seven each way, levels within 0.05% merged
  (`gamePlanRules.ts:31-35`). The expiry line adds Heatseeker's call wall and put wall and Outlook's max pain
  (`gamePlan.ts:300-310`). The VIX is read but only printed as a number (`:253`, `:378`). No dark pool level and no
  level band is used.
- **How they differ from the bands:** different maths, and partly different sets. Ladders: the Signals map's
  ceiling, floor and turning point (nearest expiry), the model's other levels over 2 days of expiries from open
  interest, plus chart levels from past bars. Bands: one expiry, weighted clusters of gamma,
  today's volume, open interest and charm (`server/heatseeker.ts:513-602`). They will rarely match to the point.
- **Cause:** BY DESIGN (the card's header lists its sources); the face does not say so.
- **Fix:** First version worth shipping, in order.
  1. One ladder, sources tagged: each rung says where it comes from ("Today set", "band", "chart level"). When a
     band and a ladder level are within 0.05% they merge into one rung with both tags; a rung backed by two sources
     is drawn heavier. Pure change in `shared/gamePlan.ts` (new input `bands`, already fetched by the plan's
     Heatseeker call, `server/gamePlan.ts:53`).
  2. Draw it: a vertical price ladder (price in the middle, rungs above and below to scale, the priced range
     shaded) in place of the two text lines. This is the "little screen of its own": a fifth preset, "Game plan",
     with the plan, the SPX price chart and the level bands.
  3. VIX conditions: a rule table in `shared/gamePlanRules.ts` (versioned like the rest), descriptive first: "VIX
     18.4, down 0.6 today: on past days like this the upper level was reached 41 of 96 times". The counts come from
     the plan scorecard's stored windows (`shared/planGrading.ts`), so nothing is claimed without its record. The
     grade rates building this table before the plan has a record as low value; it follows the record, not leads it.
  4. Dark pool: SPX has no off-exchange prints (`chartOverlays.tsx:89-90`), so no dark pool rung is built in this
     item. The first draft's "SPY's Schwab-sampled levels converted to the index scale" is cut: the chart code
     exists to stop exactly that (`shared/chartLevels.ts:20-30`: SPY-scale levels are not drawn on S&P 500
     candles), and a converted, sampled level shown as an SPX dark pool level is weak ground. FINRA levels here,
     and the converted SPY levels if he still wants them knowing that, wait on the owner (R-D13).
  5. No buy or sell label is added by this item. The first draft added "rule: buy zone" to rungs in one sentence,
     with no rule file, no record source and no test. Labels on Game plan rungs come only through R-M10
     (`shared/levelActionRules.ts`, its record and `tests/quant/level-actions.test.ts`), as a separate `actions`
     field, in the personal edition only.
- **Proof:** Extend `tests/quant/game-plan.test.ts` (merge rule, source tags, word budget of 40 on the face). New
  `tests/quant/game-plan-vix.test.ts`. Preset tests updated. Live look for the drawing.
- **Depends on:** R-X1 and LEVEL_SOURCES steps 1 to 4 (do the sheet first, or this builds a fifth set of levels),
  R-D7, R-M8, R-M11 (same card: one change), R-M10 for any label, R-D13 for any dark pool rung, R-X4 (the record),
  #382 merged first (it changes `shared/gamePlan.ts` by 61 lines and its Details already call the ceiling and
  floor, the walls and max pain "three measures"). Open hand-off: R-M2 (plan-outlook-models.md) sends the Daily
  Playbook's levels "to the level sheet's Today set there (R-W15)", and this item never covered the Daily
  Playbook; one line of spec is needed before R-M2 is built.
- **Size:** L.
- **While site is down:** PARTLY (steps 1 and 3's rule and tests, after #382). Step 2 needs eyes; step 4 waits on R-D13.
- **Risk:** `tests/quant/game-plan.test.ts` pins the face words, the 40-word budget and `GAME_PLAN_RULES_VERSION`;
  saved plans are graded by version, so the rules version must rise and old plans keep their old grading. Guards
  any later label must not trip: every Game plan string passes `BANNED_WORDS_RE` (`shared/gamePlan.ts:504-508`,
  `tests/quant/game-plan.test.ts:212-215`), the scan's `WS_BANNED` (`tests/ux/phone-layout-scan.mjs:3176`) and the
  registry check (`tests/quant/workspace-layout.test.ts:277`).

---

## What the 59 items missed or got wrong (Workspace section of the transcript)

### R-W16 · OWNER · "Do we need to add any more" boards
- **Owner's point:** He asked whether more preset boards are needed ("do we need to add any more"). He did not invite an opinion on boards: "You are allowed to have an opinion on it" followed his remark about user accounts and logins (R-W21).
- **Now:** Four presets (`shared/workspacePanels.ts:361-405`).
- **Cause:** BY DESIGN.
- **Fix:** A recommendation for him to accept or not: do not add boards until the four are right. Add exactly one, "Game plan" (R-W15 step 2), because
  he asked for the plan on a screen of its own. Every other request fits an existing board.
- **Proof:** Preset tests (`workspace-layout.test.ts:288-333`).
- **Depends on:** R-W15. Owner's yes.
- **Size:** S.
- **While site is down:** NO: it waits on the owner's yes.
- **Risk:** `docs/HMDI_FRAMEWORK.md` section 8 lists the presets.

### R-W17 · OWNER · "We could replace a tab because we already have the GEX sniper"
- **Owner's point:** The GEX sniper may make one of the fixed tabs redundant.
- **Now:** The board's 0DTE Greek map is the whole Heatseeker tab embedded (`registry.tsx:112`,
  `Heatseeker.tsx:1268-1289`). AGENTS.md says "Preserve tabs" and lists Heatseeker.
- **Cause:** BY DESIGN.
- **Fix:** No code. A decision for the owner: keep Heatseeker as a tab, or make the GEX Sniper board its home and
  retire the tab. Changing the tab list needs his line in AGENTS.md first. My view: keep the tab until R-W12 and
  R-W13 are done, then decide with both in front of him.
- **Proof:** none.
- **Depends on:** Owner. R-W12, R-W13.
- **Size:** S if approved.
- **While site is down:** NO (a decision).
- **Risk:** `workspace-layout.test.ts:257` and `:407` pin the tab list.

### R-W18 · SAME · Three bases for one level on the GEX Sniper board, and no levels on the SPX chart
- **Owner's point:** "As long as all numbers on each tab are correlated" when they host the same thing.
- **Now:** On one board: the Price chart draws ceiling, floor and turning point from `/api/gamma-levels`
  (`useChartData.ts:75-87`); the GEX heat map names its own three from the thermal read, open interest only,
  expiries to 45 days, refreshed every 5 minutes (`TickerHeatmapCard.tsx:30`, `:53-55`); the Greek map names its own
  from the nearest expiry, every 5 s. On the board's own ticker, $SPX, the price chart draws no dealer levels at
  all: they are SPY-scale and are withheld (`shared/chartLevels.ts:29-30`; `PriceChartPanel.tsx:42-45`).
  docs/LEVEL_SOURCES.md lists both Workspace rows as "not traced"; this traces them.
- **Cause:** CONFIRMED.
- **Fix:** Level sheet steps 3 to 5: each panel shows its set and read time as a chip; the board leads with the
  Today set; the heat map keeps its 45-day basis, and whether its most negative strike may be called "floor" is
  R-D7 (the first draft left ceiling and floor undefined here). For $SPX, draw the level book's Today set on the
  SPX chart: that is `sharedLevels("$SPX", "today")` (`server/sharedLevels.ts:34-46`), the one source the Signals
  card and the Models Today view already read, not a separate count from Heatseeker's read as the first draft said.
- **Proof:** Extend `tests/quant/one-set-of-levels.test.ts`; `tests/quant/chart-level-scale.test.ts` already guards
  SPY-scale levels on index candles and must keep passing.
- **Depends on:** R-X1, R-D7, LEVEL_SOURCES steps 3 to 5.
- **Size:** M.
- **While site is down:** PARTLY (chips and words); which numbers show needs a live look.
- **Risk:** Drawing SPX levels reverses a deliberate guard; the new levels must come from the SPX chain only.

### R-W19 · NEW · Mark the pivots and the pin on the price chart
- **Owner's point:** He wants the upside pivot, downside pivot and likely pin marked on the chart he trades from.
- **Now:** The price chart draws three dealer levels and the off-exchange overlays (`PriceChartPanel.tsx:71-72`).
  The level bands are never drawn on a chart.
- **Cause:** BY DESIGN (never built).
- **Fix:** A fourth overlay switch, "Level bands", in `chartOverlays.tsx`: the nearest band above, the nearest
  below and the level book's pin as shaded bands, labelled with the band names agreed in R-W13 (new names wait on R-D8), read from the Heatseeker query already on the board
  (same key, no new request). Off by default on tickers without a map.
- **Proof:** Extend `tests/quant/chart-overlays.test.ts` (selection, labels, the state when the map is not read).
- **Depends on:** R-W13 (names), R-W11 (same panel), R-W18.
- **Size:** M.
- **While site is down:** YES for the rule; a live look for the drawing.
- **Risk:** Label crowding; `LightweightCandlestick` already reports dropped labels (`chartOverlays.tsx:105-107`).

### R-W20 · BUG · Hard-coded level prices reach other tabs through the same store
- **Owner's point:** (not said, found under R-W12) fixed numbers are being shown as levels.
- **Now:** `readLevelsSync` returns the eleven hard-coded prices when the file is missing
  (`server/heatseekerLevels.ts:60-69`), and `server/gammaLevels.ts:48-66` (`userTargets`) and
  `server/edgeBriefing.ts:434` read them. So whenever no level set has been saved, or the file is lost, 7,025 "MOPEX" and
  6,950 "DOWNSIDE" go into the chart's user targets and the Edge Lab brief as if the owner had set them this week.
  A deploy alone does not cause it: the file is at `<cwd>/data/`, which is the Railway volume when it is mounted
  at `/app/data` (`RAILWAY-DEPLOY.md:35`).
- **Cause:** CONFIRMED in code; whether the live site was on defaults needs the site (`ls data/` on Railway).
- **Fix:** Same change as R-W12 step 1: no file, no levels (the store stays where it is unless the live mount is shown to differ); every saved level shows the date
  it was saved, and one older than 7 days says "saved Dec 2, 2026".
- **Proof:** `tests/quant/heatseeker-levels.test.ts` (new, shared with R-W12).
- **Depends on:** R-W12 (one change). Part of R-X1.
- **Size:** S.
- **While site is down:** YES.
- **Risk:** Anything that assumed eleven levels always exist; `gammaLevels.ts:63` already returns null for a missing one.

### R-W21 · NEW (later) · Layouts per user once there are accounts
- **Owner's point:** Each user's layout must be their own; not now ("we don't need to focus on that right just yet. You are allowed to have an opinion on it").
- **Now:** One shared table, no user column (`server/workspaceBoards.ts:24-35`); the access gate is one shared key.
- **Cause:** BY DESIGN for a personal tool.
- **Fix:** Later, with accounts: `user_id` on `workspace_boards` and the widget layouts, every query scoped by it,
  presets seeded per user. Read `SECURITY.md` first. Nothing to build now; the R-W1 and R-W7 changes add no new
  shared state that would make this harder.
- **Proof:** `tests/quant/workspace-boards.test.ts` extended when built.
- **Depends on:** Accounts. Folded into R-W7 in the master list; listed here so it is not lost.
- **Size:** L.
- **While site is down:** NO (not approved to start).
- **Risk:** Migration of the owner's existing boards.

### R-W22 · CHECK · How often the level bands should be recalculated, and whether they should be held
- **Owner's point:** "How often should they be updated or even calculated out? Obviously the pin should be calculated out while in trade date since that can change a lot ... that's what you're gonna have to figure out for us." Not covered before (grade section 2, U7).
- **Now:** R-W13 reports the present cadence only: the server holds a read for 5 s (`routes.ts:4559`), the browser
  asks every 5 s in the session and every 5 minutes when closed (`heatData.tsx:245-256`), and a band is rebuilt on
  every read with no hold rule. The Signals map does have a hold rule (`holdWhileUnchanged`,
  `server/sharedLevels.ts:43`). No plan says what the cadence or the hold rule for the bands should be.
- **Cause:** BY DESIGN for today's cadence; CONFIRMED that the recommendation he asked for is missing.
- **Fix:** a written recommendation to the owner, before any code: (1) with the site up, measure how often each
  band's centre and role change inside a session; (2) from that, state how often the bands should be recalculated
  and whether they should take a hold rule like the Signals map's; (3) put the answer on the band card's chip
  (R-W13 step 1). No cadence and no hold rule is chosen in this plan: both need the measurement.
- **Proof:** the measurement written to `docs/`; if a hold rule is adopted, a fixture test beside
  `tests/quant/shared-levels.test.ts`.
- **Depends on:** the live site; R-W13; R-X2.
- **Size:** S for the report; M if a hold rule is built.
- **While site is down:** NO.
- **Risk:** a hold rule changes which band shows at a given second, and with it the Copy for AI text.

### R-W23 · CHECK · "Hit again and again at the same volume" cannot be read from chain totals
- **Owner's point:** "if it's getting hit like 3, 5, 10, 20 times at the same volume and the price is still not there". Not covered before (grade section 2, U8).
- **Now:** both flow plans counted repeat hits (R-S7, R-W3). "At the same volume", the same size printed again and
  again, is a different signal. Schwab's chain gives a contract's running volume and its last trade at each read;
  the record keeps the volume added between reads (`contract_vol_5m`, `server/contractVolume.ts:26-42`). The single
  prints and their sizes are not in it. Neither plan said so.
- **Cause:** CONFIRMED (a data limit).
- **Fix:** say it plainly on the card, as part of R-S7's honest-limit line: repeat hits are counted; equal-size
  prints repeated cannot be seen in chain totals. The nearest honest version is R-S7's hit count. The real signal
  needs the trade-by-trade feed (R-D4).
- **Proof:** the wording check added with R-S7 (`tests/quant/plain-reads.test.ts`).
- **Depends on:** R-S7, R-D4.
- **Size:** S.
- **While site is down:** PARTLY: the sentence ships with R-S7, after #384.
- **Risk:** none to behaviour.

### Corrections to existing items
- **R-W1** says panels "do not minimise cleanly". There is no minimise on Workspace panels; the fault is inner
  collapses inside a fixed-height cell.
- **R-W2** asks "a fault or a hidden gate". Add: the card states a $25K rule the code does not apply.
- **R-W11** should add: whale alerts exclude same-day contracts by rule, which matters most on the 0DTE board.
- **R-W12** treats the labels as unexplained Greek levels. They are hand-set seed levels with fixed prices.
- **R-W13** "XL band" is most likely the ACCEL chip. The "pin" there is a different thing from Signals' pin.
- **R-W14** rests on a garbled line with two readings (not next-day contracts, or not still open the next day); the
  fix list must mark it uncertain until the owner answers R-D15.
- **R-W16** "we may have an opinion" was said about accounts (R-W21), not boards.
- For R-W1, R-W12, R-W13 and R-W14 the fix list (`docs/MASTER_FIX_LIST.md`) still states the old reading; its text
  must be corrected, not only this plan.

---

## Order within this tab

1. **R-W12 step 1 with R-W20** (no file, no levels). One small server change, provable now, and it removes numbers
   that may be wrong on screen today. Highest harm, smallest change.
2. **R-W2 with R-W4** (the tally, honest empty state, removing the $25K sentences, the expiry picker), after #384
   merges. A $25K gate is not in it (R-D14). It is also the likely fix for R-W6.
3. **R-W3** is R-S7 (one spec, in plan-signals-shared.md), after #384, on its hit count; R-W23's sentence with it.
4. **R-W1, then R-W7** (minimise, then landing and compaction). Same engine file, pure functions, in that order so
   the layout tests are rewritten once.
5. **R-W11** (time frame picker, the 15 s alert route). Share the picker with R-C1.
6. **R-W10** bar first (S), then the Mag 7 flow panel.
7. **R-W13 with R-W12 steps 2 to 4, R-W18, R-W19** after the level sheet's names are settled (R-D1, R-D7, R-D8,
   LEVEL_SOURCES steps 2 and 3). One family: names, read-time chips, bands on the chart, the compact map.
8. **R-W8** (contract chart volume) with R-C15.
9. **R-W9** (flow summary) once R-W2 and R-W3 give it honest inputs.
10. **R-W15 with R-W16** last: it should read the level sheet, not become a fifth set of levels.
11. **R-W5** is R-S6 (the gap #384 leaves); it and the trade-feed parts of R-W10 wait for #384 and for R-D4.
12. **R-W14** is a check, run as soon as the Railway database can be read; its "held the next day" part waits on
    R-D15. **R-W22** is a measurement with the site up. **R-W6** closes with a live look.
    **R-W16**, **R-W17** and **R-W21** are the owner's.

No flow item on this tab (R-W2, R-W3, R-W4, R-W5, R-W8, R-W9, R-W10) starts before #384 is merged or closed. No
Models item starts before #382 and #383 are settled; on this tab that is R-W15 (the Game plan). R-W1 and R-W7
go after #380 and #383, which change the same Workspace files.

## Things I could not determine

- Why SPY's Options flow was empty on the day (R-W2): honest zero, open interest not posted, or a failed 90-day read.
- Whether the live site was serving the hard-coded Heatseeker levels (R-W12, R-W20). The labels match the defaults
  one for one, but only the server's `data/` folder or a payload proves it.
- What makes the breadth bar look crooked, and why the owner saw yellow where the code says green (R-W10).
- What exactly was blank on the left of the Flow board (R-W6).
- Real whale-alert latency (R-W11); my figures are arithmetic on the intervals, not a measurement.
- Whether the far-dated reads fit the 100 requests a minute budget once #384's scanner (up to 30 a minute), R-W8's watch list, R-M3 and R-C6 are added together (R-S6 holds the sum).
- (Settled by the grade.) The contents of pull requests #380, #382, #383 and #384 are in the pull request paragraph at the top.
- Which device the owner dragged on. Under 600 px there is no drag at all, only Arrange with up and down buttons
  (`Workspace.tsx:13-14`, `:177`).
- Whether whale detections are right (R-W14): needs the stored alerts.

## Corrections applied

Numbers are those in the grade's section "Must fix before this plan is filed".

- 4: R-W12 and R-W20: "not on the Railway volume, so a deploy removes it" deleted; the file is at `<cwd>/data/`, which is the volume when mounted at `/app/data`; defaults show when no level set was ever saved; "the store moves to the volume path" dropped unless the mount differs.
- 5: R-W13 and R-W15: on the SPX view the Models Today ceiling, floor and turning point are the Signals map (`server/models.ts:1194-1195`), not a 2-day sum.
- 6: R-W13 and R-W12: one set of band names ("band at the price"; EXHAUST, ACCEL, FLIP keep their words); "upside pivot", "downside pivot" and "turning point" dropped for bands unless the owner approves (R-D8).
- 7: R-W5's Fix replaced by a pointer to R-S6; its far-dated read design withdrawn.
- 8: R-W3's Fix replaced by a pointer to R-S7; its mark changed from YES to PARTLY.
- 13: R-W15 step 5: buy and sell labels removed; they come only through R-M10; `BANNED_WORDS_RE` and the other guards named.
- 16: R-W14: the owner's point marked as an uncertain reading of a garbled line, with the other reading added (R-D15).
- 17: R-W2 step 4 split: removing the $25K sentences (four places, including `UnusualFlowPanel.tsx:482`) is the fix; a gate is a separate decision (R-D14); #384 keeps the sentences.
- 18: R-W15 step 4: the SPY-to-index conversion cut; left to the owner as a weak estimate under R-D13.
- 19: R-W16: "said we may have an opinion" corrected (it was said about accounts, R-W21).
- 23: the pull request paragraph states what each branch holds; the Order section says no flow item starts before #384 and no Models item before #382 and #383.
- Section 1 of the grade: the volume claim (FALSE) and the 2-day claim (PARTLY) corrected as above; the fourth $25K place added; the pin-band cite corrected to `server/heatseeker.ts:560,564-566`.
- Section 2 of the grade: R-W22 (U7) and R-W23 (U8) added; the note that the fix list text for R-W1, R-W12, R-W13 and R-W14 must itself be corrected.
- Section 3 of the grade: R-W18 reads the Today set from `sharedLevels`, not a separate Heatseeker count, and its floor waits on R-D7; R-W9 and R-W10 read Big orders and Structures after #384; R-W15 notes the Daily Playbook hand-off from R-M2.
- Section 5 of the grade: "While site is down" changed for R-W2 (PARTLY), R-W3 (PARTLY), R-W9 (PARTLY) and R-W16 (NO, waiting on the owner); R-W11's check noted as already answered on paper.
