# High Market Dynamic Intelligence (HMDI) framework

The owner set this framework on 2026-12-13, after watching the Bullflow Terminal walkthrough
(youtube.com/watch?v=iiPLCBoTBaw, 7:23).

**Goal.** Make the terminal easier to use, let the user customize every tab that needs it, and make every tab
fit any screen, from a 390 px phone to a 3440 px ultrawide. The Batcave SNPR look (board E liquid glass, Anton
level names) stays.

This file sits under `docs/OPERATING_FRAMEWORK.md`. Its roles, nine steps and merge rules still apply.
`AGENTS.md` still decides data sources and security. Where this file and an older layout note disagree, this
file wins for layout and customizing.

Revised the same day after the independent scope check. That check found a customizing system already on main
(WidgetStack), and the "Batcave today" column below was corrected against the code.

## 1. Owner decisions (2026-12-13)

| Question | Answer |
|---|---|
| Where customizing lives | "Do what is best for UI and users". The decision is set out in section 4. |
| Where layouts are saved | On the server, so the iPhone app and the Mac show the same boards |
| Ticker | Both: one ticker box drives the board, and any panel can pin its own |
| First presets | GEX Sniper, Confluence, Flow, Mag 7 premium |

## 2. What Bullflow offers next to what we have

The rows cover what the video shows and the tool list in its description. The "Batcave today" column was
checked against main at bca1c9a15.

| Bullflow | What it does | Batcave today | Plan |
|---|---|---|---|
| Terminal board | Add tools, drag, resize, close | `WidgetStack` "Customize" on Signals and Regime: move up or down, hide, reset, add a widget from anywhere, saved on the server (`/api/layout/:tab`, table `widget_layouts`). No free drag or resize, and no multi-panel board. | Extend WidgetStack to the other tabs (HMDI-3). Build the Workspace board (HMDI-1). |
| Auto-arrange | Packs every panel into a grid in one click | None | Build, in the Workspace layout engine |
| Saved dashboards and presets | Named boards switched from a menu; presets for flow, gamma and confluence | One saved layout per tab (WidgetStack) | Build: named Workspace boards and four presets |
| Ticker for all panels, or one | Top box changes every panel; any panel can keep its own | On the Chart tab, one ticker drives the chart and its cards. Other tabs keep their own. A ticker click on any tab opens that ticker on the Chart (`focusChart`). | Build: a board ticker with per-panel pins on Workspace boards, kept apart from the Chart tab's ticker |
| Options flow table | Time, value, ticker, spot, strike, C/P, expiry, side, type, size, score | Signals: Whale Flow (`WhaleFlowPanel`). Chart: unusual option activity (`TickerFlowCard`, `UnusualFlowPanel`). Active Flow is pending in PR #365. | Reuse as panels |
| Flow row actions | Isolate ticker or contract, net premium, option chart, trade now, agent analysis | None | Build (HMDI-4): isolate ticker, isolate contract, open on chart, net premium, contract chart, Copy for AI. No trade action. |
| Flow alerts | Named rules, each with a peak return | Alert bell with level alerts and iPhone push. `FlowAlertsPanel` (UNUSUAL_VOL, BLOCK, MAGNET, PC_SHIFT, WALL) inside the Put/Call Flow widget. `server/flowAlertEngine.ts` whale gate. | Extend later (HMDI-6). Any return figure comes from our own ledger with its n. The existing "BLOCK" label comes from chain snapshots and cannot prove a block, so it is reworded to "large print" in HMDI-4. |
| Net premium chart | Net call and net put premium through the day, with price | `FlowPanel`: intraday call and put volume with the P/C ratio for SPY, QQQ and IWM. `server/flow.ts` estimates bought and sold premium by side for each ticker (`netAggressorPrem`, `classifiedPct`). No premium chart. | Build the chart on the existing `flow.ts` estimate (HMDI-2, section 9) |
| Market Flow Tide | Market-wide call against put premium, cumulative | None | Build (HMDI-2), from the same estimate |
| Chart with overlays | GEX bands, dark pool levels, flow markers, Replay, Indicators | Chart tab: walls, insider markers. Trade Desk stacks SPX, SPY and VIX charts. | Extend (HMDI-4): flow markers labelled "large print" (no sweep detection exists), and dark pool levels, each switchable. Replay and Indicators are not planned: the desk reads levels and flow rather than drawing studies. The owner can ask for them. |
| GEX heat map | Strike by expiry grid with a hover card | `TickerHeatmapCard` (Chart tab, strike by expiry, takes a symbol). `ThermalHeatmap` (Regime, call and put split per cell). Heatseeker is strikes by Greeks for one expiry. | Reuse `TickerHeatmapCard` as the GEX heat map panel. Heatseeker becomes its own 0DTE Greek-map panel. |
| Two charts at once | SPY and SPX stacked | Trade Desk stacks SPX, SPY and VIX. The Chart tab has one chart. | Chart panel, as many on a board as fit (HMDI-1) |
| Option contract chart | One contract: volume by bid, mid and ask, price, OI, premium | `OdteContractChart`: one SPX 0DTE contract, with price line, bid and ask band, and volume by the side of the last trade, opened from Heatseeker and the Live 0DTE Tracker | Extend to any contract (HMDI-2). Reword its "Buy-side vol", "Sell-side vol" and "% BUY/SELL" labels to "at ask" and "at bid". |
| Dark pool | Prints with time, price and size | Off-exchange levels from sampled Schwab last trades, one trade per quote read, with venue code (`server/offExchangeStore.ts`, Chart tab). FINRA daily levels are pending in PR #365. | Keep both and label each by source. The Schwab sample is Schwab data, so it is allowed. FINRA is the approved free official source. Neither is a print feed, and the cards say so. |
| Watchlist | Symbols with last price | Chart tab watchlist rail (`ChartPanel`, `TickerContext`): symbols only, kept in memory, lost on reload | Extend (HMDI-2): save it on the server, add last price and change, and make it a panel |
| Agent trade analysis | Agent that tags each point "Bearish" or "Neutral" and gives a conviction grade | Copy for AI, and the app's AI summaries, facts-first | Different by design: no verdict tags, no conviction grades. A "Read this ticker" panel runs the app's AI on the facts the board holds (HMDI-6). |
| Trade terminal | Places orders | None | Never. The desk never places orders. |

**Where the Batcave is already ahead.** Bullflow is a desktop board, and its own video says small screens get
less. Ours works on a phone first, and has:
- iPhone push alerts;
- plain-language cards with track records and their n;
- the Models game plan and scorecard;
- insider filings;
- Regime;
- the opening re-read.

Each of these becomes a panel.

## 3. Design rules every panel keeps

- **Look.** Board E liquid glass with Anton level names. Colours come from the tokens in `client/src/index.css`:
  calls in the call token, puts in the put token, closed rows muted. No emojis.
- **Words.** At most 40 words on a card face. The rest goes in Details and Copy for AI, through `CardDetails`,
  `useAiCard` and `AiContextButton`.
  - Never: buy, sell, take, will, target, bias.
  - Every rate carries its n.
  - Full dates with the year. Eastern times.
- **Size.** Every control is at least 44 px under 1024 px. Text is at least 13 px from 1024 px up.
- **Width.** No horizontal page scroll. Tables may scroll inside their own box, with the first column held in
  place.
- **States.** Live, stale, none, not read, demo and sample are always distinct. "Not read" is never shown as
  zero.
- **Sources.** Schwab for equities and options. SEC EDGAR for insider filings. Free official sources for dark
  pool only.
- **Schwab budget.**
  - A Workspace board may hold at most 8 distinct chain tickers.
  - Panels pause polling when they are off screen or on a hidden tab.
  - Identical requests share one fetch through react-query keys.

## 4. Decision: where customizing lives

There are two layers, joined by one registry.

1. **Workspace tab (new).** Boards of panels, built and saved by the user, that drag, resize and auto-arrange
   like Bullflow. For power users and big screens. It ships with four presets. Placed right after Signals in
   both nav strips.
2. **Customize on the fixed tabs.** This grows the existing WidgetStack "Customize", which already runs on
   Signals and Regime. Its button name stays. It adds:
   - collapse to header;
   - a per-tab reset;
   - 44 px controls (today they are 32 and 36 px).

   Then it is rolled out to the tabs that need it (table below), one PR per tab in `OPERATING_FRAMEWORK` §5
   order.
3. **The bridge.** Every card's Details menu gets "Add to a board", so a user puts a card on a Workspace board
   without searching a list.

**Why.** Turning every tab into a free board would break the tested phone layouts and the 40-word pins at once.
The two layers give everyday users a clean, designed tab they can reorder, and give experts a Bullflow board.

| Tab | Customize? | Why |
|---|---|---|
| Signals, Regime | Already on | WidgetStack is shipped |
| Outlook, Chart, Models, Heatseeker, Trade Desk | Yes | Several cards, and users differ in what they watch |
| Take Five, News, Edge Lab, Crypto, Cosmos | Not now | Single-purpose tabs, or tabs under their own review (Crypto needs the crypto reviewer). The owner can ask for any of them. |

**The cost to plan for.** Heatseeker (about 1,600 lines), Trade Desk (about 2,200), Models (about 2,240),
Chart (about 620) and Outlook each mount as one component. Before Customize can reach them, each is split into
card components registered in the one registry. That split is the main work of HMDI-3. Each split keeps every
computation where it is.

## 5. The layout engine (Workspace)

### 5.1 Screen classes

| Class | Width | Columns | Behaviour |
|---|---|---|---|
| Phone | under 600 px | 1 | Panels stack. Reordered with up and down buttons (44 px). No long-press drag, because it clashes with the tab swipe and page scroll. Tab swipe is off while arranging. |
| Tablet | 600 to 1023 px | 6 | Drag and resize, snapped to the grid |
| Desktop | 1024 to 1919 px | 12 | Drag and resize |
| Wide | 1920 px and up | 24 | Drag and resize |

- **Page width.** The Workspace tab lifts the page's `max-w-[1440px]` cap (`dashboard.tsx`) and uses the full
  width. The fixed tabs keep 1440 px up to 1919 px; from 1920 px the page takes up to 1920 px (1840 px of content),
  and from 2560 px up to 2480 px (2400 px of content). Tailwind names the two steps `3xl` and `4xl`.
- **The wide tier on the fixed tabs (HMDI-5).** From 1920 px a Customize stack can lay cards on rows of twelve
  columns (`WidgetStack` `wide`; `client/src/screens.css`, "The wide tier"), in the stack's one order.
  - Only cards of about one height share a row (Part `W4` gates it: the shorter at least 60% of the taller), each at
    its own height. Today: Models' record and longer views; Heatseeker's exposure curves and sticky zones; the Trade
    Desk's option map and chart levels, and its edge record and sizer.
  - A card left alone on its row fills it, and a card collapsed to its header gives up its share.
  - Every other card keeps a row and uses the width inside itself: Regime's four axes go four across and its strike
    map's columns share the card; Signals' levels, the Trade Desk level board and the Models game plan lay their own
    content in two columns; the Chart tab's Active Flow tables sit two across and its One ticker column has Net
    premium and the Contract chart beside it.
  - While customizing the stack is one column.
  - A chart drawn as a picture (an `<svg>` with a `viewBox`) stops at a width where its labels stay under 20 px.
  - Each card is composed for the width, never a capped box at the left of an empty card: the projection's three
    figures beside its chart; the releases table beside the four release summaries; "Regime now"'s read beside its
    scores; each Trade Desk pivot table beside its chart; Heatseeker's level bands as tiles with the price's line
    across the card; Outlook's windows as tiles across the card; Signals' two level cards sharing the row. A chart's
    frame stops with the chart and sits centred. Notes that ran as one thin column go in two or three columns.
  - A card's own columns use the `wide:` and `ultra:` variants (`tailwind.config.ts`): 1920 and 2560 px, as `3xl` and
    `4xl`, but never on the Workspace, whose panels are the board's size and not the window's. `3xl` is kept for the
    page's width and for caps.
  - A block pinned beside a column (the Chart tab's Net premium and Contract chart) is pinned only on a screen that
    holds it whole (1,320 px tall), and never taller than the screen below its top.
  - A table row's tint goes on its cells (`[&>*]:bg-...`), never on the `<tr>`: the glass plates a tinted box with an
    absolute `::before`, which on a row becomes a cell of its own and pushes the row one column right.
  - Running text keeps about 100 characters a line on the Customize tabs and the Workspace (the 110ch rule
    `index.css` has had from 1024 px, narrowed to 66ch from 1920 px for plain paragraphs).
  - Take Five, News, Edge Lab, Crypto and Cosmos keep the reading width they had (1360 px), centred, and are
    otherwise as before; News lays its stories two across.
- **Tablet (600 to 1023 px).** Side columns stack: the Chart rail becomes a row of chips above the chart, the Models
  week column goes under the model, Heatseeker's sections are one card to a row. Pairs that fit share a row from
  768 px (Outlook's levels and expiries).
- **The tab row.** One row at every width. When it cannot fit (1024 px, an iPad in landscape) it scrolls, and each end
  with more tabs past it fades out. The phone bar has its own edge fades.
- **Shared panels, separate positions.** The set of panels on a board is shared by every class. Only positions
  and sizes differ per class.
- **Missing classes.** A class with no saved arrangement is built from the next larger saved class by
  auto-arrange. A user's own arrangement is never overwritten.
- **Fixed tabs.** On the fixed tabs, the Customize order is one order for every class, so the iPhone and the
  Mac match.
- **Fit to screen height.** An option on Desktop and Wide: rows stretch so the board fills the screen with no
  page scroll, as Bullflow's does.

### 5.2 Moving and sizing

- **Pointer.** Drag the header to move a panel. Drag the corner to resize it. Panels snap, push others aside and
  never overlap.
- **Keyboard.** Enter picks a panel up, arrows move it, Shift with arrows resizes it, Enter drops it and Escape
  cancels.
- **Auto-arrange.** A pure function in `shared/`. It packs panels by priority, then reading order, never below
  a panel's minimum size. The same input always gives the same layout, and tests pin this.
- **Library.** None is installed. The engine is written in-house on CSS grid and pointer events.

### 5.3 One registry, one panel contract

The existing `WIDGET_REGISTRY` in `WidgetStack.tsx` moves to `client/src/workspace/registry.ts`, and both
WidgetStack and the Workspace import it. No second registry. Each entry has:

| Field | Meaning |
|---|---|
| `key` | Stable id. Existing WidgetStack keys are kept so saved layouts still load. |
| `title` | Anton header text |
| `ticker` | `board` (follows the board ticker and can be pinned), `fixed` (keeps its own list) or `market` (no ticker) |
| `min` / `default` | Width and height in grid units per class |
| `priority` | Used by auto-arrange |
| `component` | Lazy component taking `{ ticker, instanceId, size }` |
| `tabs` | Which fixed tabs it may appear on |

- **Panels take the ticker as a prop.** A Workspace board ticker never changes the global `activeChart`, so it
  never moves the Chart tab.
- **Card ids are prefixed with the panel's `instanceId`.** Two heat maps on one board then don't overwrite each
  other in Copy for AI.
- **Data fetching moves into hooks.** For example, `useChartData(symbol)` feeds `CandlestickChart`, which already
  takes props. No number is computed twice.
- **Easy to reuse:** `TickerHeatmapCard`, `TickerFlowCard`, `UnusualFlowPanel`, `CandlestickChart`, `Mag7Panel`,
  `FlowPanel`.
- **Needs refactoring:**
  - `ChartPanel`: global ticker, data fetched inline, fixed height.
  - `Heatseeker`: internal ticker, fixed card ids.
  - `WhaleFlowPanel`, `ThermalHeatmap`, `ModelsPanel`: no props.

## 6. Saving

- **Fixed tabs.** Extend the existing `widget_layouts` table and `/api/layout/:tab`; there is no new table. Add
  the collapsed set. `PUT` now checks the tab against known tab keys and the widgets against known registry keys.
  Today it accepts any tab string.
- **Workspace boards.** New table `workspace_boards`: id, name, preset key, ticker, panels JSON (key, instance id,
  pinned ticker, per-class position and size), version, `updated_at`. API under `/api/workspace/*`, behind the
  `/api` access gate.
  - Bodies are checked: known panel keys only, at most 40 panels per board, at most 30 boards, names of at most
    40 characters with control characters stripped.
  - Every query is parameterized.
- **Demo.** Demo mode loads presets from a local seed and never writes.
- **Saving behaviour.**
  - Changes save after 800 ms of stillness.
  - A failed save shows "not saved" in the header and retries.
  - Nothing is lost silently.
  - Every preset board can be reset to its preset.

## 7. Ticker linking

- The board header has one ticker box. Every `board` panel follows it.
- A pin on a panel's header keeps that panel on its own ticker, shown as a chip. Unpinning returns the panel to
  the board ticker.
- `market` panels ignore the ticker and say so in Details.
- A flow row's menu can set the board ticker, or open the contract in a Contract chart panel.

## 8. Presets

| Preset | Desktop, in 12 columns | Phone order |
|---|---|---|
| **GEX Sniper** | SPX chart over SPY chart (left, 7 wide). SPX and SPY GEX heat maps (`TickerHeatmapCard`, right, 5 wide). 0DTE Greek map (Heatseeker) below. | SPX chart, SPX heat map, SPY chart, SPY heat map, Greek map |
| **Confluence** | Game plan 0DTE, chart, GEX heat map, options flow, flow alerts, Flow Tide | Game plan, chart, heat map, flow, alerts, Flow Tide |
| **Flow** | Flow summary across the top (R-W9: six kinds of flow for the ticker, each tile a jump to its panel), Active flow (8 wide) with dark pool and Net premium beside it (4 wide), flow alerts beside Unusual activity rows, Options flow, Contract chart | Flow summary, Active flow, Net premium, dark pool, alerts, Unusual activity rows, Options flow, Contract chart |
| **Mag 7 premium** | Net premium for AAPL, MSFT, NVDA, AMZN, GOOGL, META and TSLA, with Flow Tide in the eighth slot | The seven in market-cap order, then Flow Tide |

**Before HMDI-2 lands.** Mag 7 premium is seeded with the existing `Mag7Panel` and `FlowPanel`. Flow Tide,
Net premium and the Contract chart show a labelled slot until their panels merge. No preset is ever empty.

## 9. New panels and their data

The data is estimated, and the panels say so.

| Panel | What it shows | Data |
|---|---|---|
| Net premium | Net call premium and net put premium through the session, with the price line, for 1D and 5D | One source: `server/flow.ts`'s side estimate (`classifyAggressor`) applied to `contract_vol_5m` steps. Premium = contracts added × last × 100. "Net" means premium at the ask minus premium at the bid. The side comes from each step's last trade against the quote at that read: an estimate, not trade by trade. The classified share is shown with its n, and unclassified premium is shown apart. Ten sessions are kept, so there is no 1M view. Coverage (expiries, strikes, first read time) goes in Details. Volume before the first read of the day is shown as "before first read". |
| Flow Tide | The same, summed over the index and mega-cap set read, with the list in Details | Same source. Market-wide steps are about 10 minutes apart when nobody is viewing (the P/C recorder's pace), and Details says so. |
| Contract chart | One contract: volume per step at ask, at bid and between, price line, OI, premium | Extends `OdteContractChart` from SPX 0DTE to any stored contract, with its labels reworded |
| Watchlist | Symbols with last price, change and live or stale | The `TickerContext` watchlist, saved on the server. Schwab quotes. |

**Dependency.** The unmerged branch `feat/flow-collector` reads the full SPY, SPX and QQQ chain every 5 minutes.
HMDI-2 decides whether it is needed, and if so brings it through review first.

## 10. Fit on every screen

- **Widths.** Every fixed tab is scanned at 390, 768, 834, 1024, 1180, 1280, 1366, 1440, 1920 and 2560 px (Part `W4`).
- **Pass rules at each width:**
  - no horizontal page scroll;
  - no clipped text outside a scrolling table;
  - controls at least 44 px under 1024 px;
  - text at least 13 px from 1024 px up;
  - faces at 40 words or fewer;
  - every panel at or above its minimum size.
- **New scan parts.** In `tests/ux/phone-layout-scan.mjs`, each with a letter in `KNOWN_PARTS` and a shard in
  `.github/ci/tab-plan.mjs`:
  - `W`: Workspace and presets.
  - `W2`: Customize on fixed tabs.
  - `W3`: Customize on the Chart tab (HMDI-3 part 2), measured against the base build at 390, 1024 and 1920 px.
  - `W4`: every tab on every screen (HMDI-5), as served, at the ten widths above. Gated on every tab and width: no
    sideways scroll of the page or of a box that is not a table's, a strike grid's or a strip's own; nothing clipped
    or drawn outside its card; no starved text and no text over text; controls at least 44 px under 1024 px; the tab
    row whole. On the Customize tabs and the Workspace: at least 85% of the width used, and from 1920 px no line of
    running text over about 110 characters. On every tab and width: no error card in `<main>`, before the row is
    measured or after its picture is taken. From 1920 px: no label in a picture-scaled chart over 20 px and no
    `<canvas>` chart stretched past the pixels it was drawn with, no row of cards with the shorter under 60% of the
    taller, and a collapsed card taking a row of its own. Each Customize tab again with every "More detail" section
    open, at the window's real size (1920 x 1080, 2560 x 1440): no pinned block taller than the window below its top,
    every table row's first cell under its header's, and no line of running text over about 110 characters. Printed, not gated: line lengths under 1920 px and on the reading
    tabs (they are as before), and controls with text under 13 px. Then the iPhone and iPad safe areas, portrait and
    landscape. Pictures at 768, 834, 1366 and 2560 px (`demo/39-wide-<tab>-<width>.png`), the Workspace at every width, the open-section
    pictures at 1920 and 2560 px, the whole page drawn at its own height with the charts settled
    (`demo/39-wide-open-<tab>-<width>.jpg`), what the window shows mid-page and on the Chart tab's One ticker column
    (`demo/39-wide-view-<tab>-<width>-<where>.png`), numbers in `demo/39-wide.json`.
    - Every scan part: an error card left in `<main>` when a page is closed fails the part, and page errors and the
      error boundary's own console line go to the log with their stacks.
    - Parts `W3`, `W5`, `W7` and `W8` do not compare boxes at 1920 px with a base build from before the wide tier
      (its page is 1440 px wide there); they compare again once the base build has it.
  - `W5`: Customize on the Models tab (HMDI-3 part 3), measured against the base build at 390, 1024 and 1920 px with
    under 0.5 px of difference allowed for each section, and for the whole span from the first section to the last.
  - `W6`: the Models week board (the week cards beside and under the model on the Week view) and its share image, at
    390, 1024 and 1920 px.
  - `W10`: the Models horizon boards (the 0DTE, Month and 3 Months views' cards beside and under the model) and their
    share cards (Copy image at 16:9 and Large image), at 390, 1024 and 1920 px.
  - `W7`: Customize on the Heatseeker tab (HMDI-3 part 4), measured against the base build at 390, 1024 and 1920 px
    with every difference under 0.5 px. Its speed stays under Part `H`'s gates, unchanged.
  - `W8`: Customize on the Trade Desk tab (HMDI-3 part 5), measured against the base build at 390, 1024 and 1920 px
    with every difference under 0.5 px, as the tab opens and with its four sections open. It also checks the links
    from Signals into a card on Heatseeker and on the Trade Desk: a collapsed card is expanded and shown, and a hidden
    one is said in a line.
  - `X` (not a Workspace part): the liquid glass without `:has()`, every tab at 390, 1024 and 1920 px.
    - **Gated on every branch, on the head alone:** `data-bc-holds` on exactly the elements that hold a card, the
      loose-text plate rule picking what the old `:has()` rule picked, no card wrapper with a background transition,
      the glass on. A new tab or card needs nothing for this: `client/src/lib/glassCardMarks.ts` keeps the attribute,
      and a card that draws no box of its own (`bare`) needs no class.
    - **Printed, not gated:** every element's box and style against the base build. The base build is served for this
      part only when `client/src/index.css`, `client/src/lib/glassCardMarks.ts` or Part X's own code changed
      (`.github/ci/tab-plan.mjs`, `glassBaseWanted`). On such a branch the printed count should be 0; read it.
- **Nav.** The new tab is added to `TabKey` in `TickerContext.tsx` (and the duplicate "cosmos" there is removed),
  and to `TABS` and `TAB_ROOTS`.
- **CI time.** The other parts scan 390, 1024 and 1920 px. Part `W4` runs the ten widths on every push, four at a
  time, in its own shard (`phone-wide`, about five minutes).

## 11. How the work runs

1. **HMDI-1, Workspace foundation.** Move the registry. Build the layout engine (pure function plus tests), the
   Workspace tab, the board header with ticker box and pins, and server saving. Lift the page cap on Workspace.
   Ship the four presets from existing panels, with the labelled slots. Add scan part W.
2. **HMDI-2, New panels** (in parallel with HMDI-1): Net premium, Flow Tide, Contract chart for any contract,
   and the saved Watchlist. Standalone components that follow the panel contract, with unit tests for the
   premium sums. They are registered once HMDI-1 is on main.
3. **HMDI-3, Customize on the fixed tabs.** First the WidgetStack upgrade (collapse, reset, 44 px, key checks,
   "Add to a board"). Then one PR per tab, splitting it into registered cards: Outlook, Chart, Models,
   Heatseeker, Trade Desk. Add scan part W2.
4. **HMDI-4, Chart overlays and flow row actions.** Flow markers labelled "large print", dark pool levels by
   source, the row menu, and the "BLOCK" alert reworded.
5. **HMDI-5, Wide screens for the fixed tabs.** Lift the 1440 px cap, with a multi-column card flow on 1920 px
   and up. Add scan part W4.
6. **HMDI-6, later.** Flow-rule alerts with ledger returns, and the "Read this ticker" panel.

HMDI runs beside `OPERATING_FRAMEWORK` §5. A tab's Customize PR counts as part of that tab's work, and doesn't
reopen a tab the owner has signed off.

Every package goes through:
- the scope check where it is new;
- an independent code review;
- every CI check green before the merge;
- no merges from 9:20 to 10:00 AM ET on weekdays;
- a Railway deploy confirmed by its commit status;
- then the owner looks.

## 12. Done means

- A new user can open any preset on a phone or an ultrawide and read it without scrolling sideways.
- An expert can build a board of their own in under a minute.
- The iPhone and the Mac show the same boards.
- Every number on every panel comes from the one place it is computed, with its n.

## 13. Big orders and structures

Owner, Dec 14, 2026: "make sure we can see all strike dates and scan them for UOA" and "should be for every ticker".
The whale rule (1 to 3 days, at or above the ask, $2.5M and more, server/flowAlertEngine.ts) and its alerts stay as they
are. Big orders is a separate read (shared/bigOrders.ts, server/bigOrders.ts).

**Rules.** A contract of any expiry, on either side, is flagged when one chain read shows one of these, and the row
names the rule it met:

| Rule | When |
|---|---|
| Premium | contracts added in one read x last price x 100 is $250K or more on a single name, $1M or more on an index product (SPX, NDX, RUT, VIX, XSP, SPY, QQQ, IWM, DIA) |
| Volume over OI | day volume 5 times the open interest or more, at least 250 contracts; once a day |
| New strike | open interest 0 and at least 250 contracts; once a day |
| Size | one read 10 times the contract's usual read today (median of its other reads with volume, at least 3), at least 250 contracts |
| Burst | the same, 5 to 10 times |

- Side is the last trade at the read against the quote at that read (shared/printSide.ts): at ask, at bid or between.
  Never a lean.
- One order counts once. A read adds only what traded since the previous read (shared/contractBuild.ts applyRead), a
  repeated or older read adds nothing, and the first read of a contract today is a baseline whose timing is unknown.
  Rows are stored once per contract per read (big_orders, key day and occ|read time).
- DTE is calendar days from the Eastern date, as every contract chip shows it. Buckets: 0DTE, 1-7, 8-30, 31-90, 90+.
- Structures among the flags go through the structures reader (shared/structures.ts) on every expiry, so calendars,
  diagonals and rolls show. Each is "inferred". The next day's open interest is the only open or close signal.

**Coverage and cost.** Schwab has no market-wide flow feed: one chain is one request, and the desk keeps to 100 a
minute. So:

- every fresh chain the terminal reads (panels, the whale scan, the flow collector) is flagged once in the chain
  observer, with no extra request;
- tickers on screen (any /api read that names a ticker in the last 3 minutes, at most 10) are read on every expiry each
  minute;
- the rest of a fixed list in code (about 230: indexes and ETFs, the Mag 7, the most active optionable names) is read
  in rotation. A single name is one request for every expiry. SPX, NDX, RUT, XSP, SPY, QQQ, IWM, DIA and VIX read the
  first 30 days each time and the rest every fifth time; the flow collector already reads SPY, SPX and QQQ's far
  expiries;
- the scanner uses at most 30 requests a minute, about a third of the budget, and never takes all requests in the last
  minute past 85 (the desk's background cap; the last 15 are kept for screens). With two tickers on screen a pass over
  the list takes about 8 minutes at 30 a minute; at the live load measured on Dec 3, 2026 (67 a minute without the
  scanner) it gets 18 a minute and a pass takes about 14 minutes. The card works the pass time out at the usable rate;
- the card, Details and Copy for AI say how many tickers were read, how often, the time of the last full pass, and how
  many contracts and expiries the latest reads held. It never implies live coverage of every ticker.

**Limits.** The strikes are the band each chain asks for around the price (10% to 35% either side, at most 300
strikes). Orders on far strikes outside it are not seen. A chain is a snapshot, so several trades between two reads are
one added figure, and the side is the last trade only. A ticker outside the list and off screen is not read until
someone types it into the card.

**Panels.** One registry entry, "flow-big-orders" (a market panel, no chain of its own). The Chart tab's Active Flow
shows the same card for the chart ticker. Scan Part W11 checks it at 390, 1024 and 1920 px.
