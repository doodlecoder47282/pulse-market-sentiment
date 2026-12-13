# High Market Dynamic Intelligence (HMDI) framework

The owner set this framework on 2026-12-13, after watching the Bullflow Terminal walkthrough
(youtube.com/watch?v=iiPLCBoTBaw, 7:23).

**Goal.** Make the terminal easier to use, let the user customize every tab that needs it, and make every tab
fit any screen, from a 390 px phone to a 3440 px ultrawide. The Batcave SNPR look (board E liquid glass, Anton
level names) stays.

This file sits under `docs/OPERATING_FRAMEWORK.md`. Its roles, nine steps and merge rules still apply.
`AGENTS.md` still decides data sources and security. When this file and an older layout note disagree, this
file wins for layout and customizing.

## 1. Owner decisions (2026-12-13)

| Question | Answer |
|---|---|
| Where customizing lives | "Do what is best for UI and users". The decision is in section 4: a new Workspace tab with free-form boards, plus an Arrange mode on the fixed tabs. |
| Where layouts are saved | On the server, so the iPhone app and the Mac show the same boards. Each screen size keeps its own arrangement. |
| Ticker | Both: one ticker box drives the board, and any panel can pin its own ticker. |
| First presets | GEX Sniper, Confluence, Flow, Mag 7 premium. |

## 2. What Bullflow offers next to what we have

The table covers what the video shows (0:30 to 7:20) and the list of tools in its description. The Batcave
column records state on main as of 2026-12-13.

| Bullflow | What it does | Batcave today | Plan |
|---|---|---|---|
| Terminal board | Add tools, drag, resize, close (0:57 to 1:42) | Fixed tabs only | Build: Workspace tab (section 5) |
| Auto-arrange | Packs every panel into a tidy grid in one click (1:04) | None | Build: auto-arrange in the layout engine |
| Saved dashboards | Named boards, switched from a menu (3:00) | None | Build: server-saved boards |
| Presets | Ready-made boards for flow, gamma and confluence (3:17, 7:12) | None | Build: 4 presets (section 7) |
| Ticker for all panels, or one panel | Top box changes every panel; a panel can keep its own (2:42) | One ticker per tab, no link | Build: board ticker plus per-panel pin |
| Options flow table | Time, value, ticker, spot, strike, C/P, expiry, side, type (block or sweep), price, size, SigScore | Trade Desk flow, Chart Active Flow (PR #365) | Reuse, as panels |
| Flow row actions | Isolate ticker or contract, net premium chart, option chart, trade now, agent analysis (2:07) | None | Build: row menu with isolate ticker, isolate contract, open on chart, net premium, contract chart, Copy for AI. No trade action. |
| Flow alerts | Named rules ("Urgent Repeater", "Position Building Repeater"), each with a peak return | Alert bell with level alerts and iPhone push (PR #359) | Extend: flow-rule alerts. Any return figure comes from our own ledger and carries its n. |
| Net premium chart | Net call against net put premium through the day, with price (1:04, 4:51) | None as a chart | Build: Net premium panel (Schwab chains) |
| Market Flow Tide | Market-wide call against put premium, cumulative (3:49) | None | Build: Flow Tide panel |
| Chart with overlays | GEX bands, dark pool levels ("DP $3189M"), flow markers ("$5.5M Call Sweep", "$989K Put Sweep"), Replay, Indicators | Chart tab with walls, insider markers, Active Flow under the chart | Extend: flow markers and dark pool levels drawn on the chart, each labelled and switchable |
| GEX heat map | Strike by expiry grid with a hover card (net GEX, calls net, puts net) | Heatseeker | Reuse, as a panel |
| Two charts at once | SPY and SPX charts stacked (6:07) | One chart | Build: chart panel, as many as the board holds |
| Option contract chart | One contract: bid, mid and ask volume bars, price line, vol, OI, premium | None | Build: Contract chart panel |
| Dark pool table and alerts | Prints with time, price and size | Inferred levels from FINRA daily files (PR #365) | Keep it honest: free sources carry no prints, so we show levels and lag labels, never fake prints |
| Watchlist | Symbols with last price (5:38) | None | Build: Watchlist panel, saved on the server |
| Agent trade analysis | Chat agent that tags each point "Bearish" or "Neutral" and ends with a "conviction grade" | Copy for AI, the app's AI summaries, facts-first | Different by design: facts with their n, no verdict tags, no conviction grades. Panel: "Read this ticker", which runs the app's AI on the facts the board already holds. |
| Trade terminal | Places orders through a broker | None | Never. The desk never places orders (`AGENTS.md`). |

**Where the Batcave is already ahead.** Bullflow is a desktop board, and the video says small screens get
less (5:10). Ours has to work on a phone first. We already have:
- iPhone push alerts;
- plain-language cards with track records and their n;
- the Models game plan and scorecard;
- insider filings on the chart;
- Regime;
- the opening re-read.

None of that is lost. Each becomes a panel.

## 3. Design rules every panel keeps

- **Look.** Board E liquid glass with Anton level names, following the colour tokens in `client/src/index.css`.
  Calls are blue, puts are amber, closed is grey, as Active Flow uses them. No emojis.
- **Words.** At most 40 words on a card face. Everything else goes in Details and Copy for AI.
  - The face uses `CardDetails`, `useAiCard` and `AiContextButton`.
  - Words never used: buy, sell, take, will, target, bias.
  - Every rate carries its n.
  - Dates are written in full, with the year. Times are Eastern.
- **Touch.** Every control is at least 44 px on touch screens.
- **Fit.** No horizontal scroll on the page. A table may scroll inside its own box, with its first column held
  in place.
- **States.** Live, stale, none, not read, demo and sample states are always distinct. "Not read" is never shown
  as zero.
- **Sources.** Schwab for equities and options. SEC EDGAR for insider filings. Free official sources for dark pool
  only. Nothing else without the owner's yes in `AGENTS.md`.

## 4. Decision: where customizing lives

There are two layers.

1. **Workspace tab (new).** Boards of panels, built and saved by the user, that drag, resize and auto-arrange
   like Bullflow. This is for power users and big screens. It ships with four presets.
2. **Arrange mode on the fixed tabs.** Signals, Outlook, Chart, Models, Heatseeker, Trade Desk, Regime and the
   rest keep their designed layouts, but each tab gets an Arrange button. In Arrange mode the user can:
   - move a card up or down, or to the other column on wide screens;
   - hide or show a card;
   - collapse a card to its header;
   - reset the tab to its default layout.

   Free drag-and-resize stays in the Workspace tab, where it belongs.

**Why.** Turning every tab into a free board would break the tested phone layouts and the 40-word pins in one
step, before the Monday open. Two layers give the customizing the owner asked for, keep the designed tabs
readable for a new user, and still give experts a Bullflow-style board.

## 5. The layout engine

### 5.1 Screen classes

Each board keeps one arrangement per class.

| Class | Width | Columns | Behaviour |
|---|---|---|---|
| Phone | under 600 px | 1 | Panels stack. The user reorders with up and down buttons (44 px) or a long-press drag. Height follows content. No free resize. |
| Tablet | 600 to 1023 px | 6 | Drag and resize, snapped to the grid |
| Desktop | 1024 to 1919 px | 12 | Drag and resize |
| Wide | 1920 px and up | 24 | Drag and resize. Room for 2 to 3 times as many panels. |

- A class with no saved arrangement is built from the next larger saved class by auto-arrange. The user's own
  arrangement is never overwritten.
- Row height is a fixed unit, 24 px at 1×. A panel never goes below its minimum width and height.

### 5.2 Moving and sizing

- **Pointer.** Drag the panel header to move it. Drag the corner handle to resize. Panels snap to the grid, push
  the others aside and never overlap.
- **Keyboard.** Focus a header and press Enter to pick it up. Arrow keys move it, Shift with arrows resizes it,
  Enter drops it and Escape cancels.
- **Auto-arrange.**
  - Panels are packed by each panel's priority, then reading order, into rows that fill the width.
  - Nothing is narrower than its minimum.
  - The result is the same on every run for the same input; tests pin this.
- **Close.** Closing a panel removes it from the board. "Add panel" opens a searchable list of every panel in
  the registry.

### 5.3 Library

No new dependency unless it clearly wins. Network installs are blocked in agent sessions, so a new package
goes through the `npm-add` workflow. The engine is small enough to write in-house:
- CSS grid placement;
- pointer events;
- a pure, tested packing function in `shared/`.

### 5.4 Panel contract

Every panel is registered in one registry file, `client/src/workspace/registry.ts`, with:

| Field | Meaning |
|---|---|
| `key` | Stable id, for example `chart`, `gex-heatmap`, `flow-table` |
| `title` | Anton header text |
| `ticker` | `board` (follows the board ticker and can be pinned), `fixed` (keeps a list, such as Mag 7) or `market` (market-wide, no ticker) |
| `min` / `default` | Width and height in grid units for each class |
| `priority` | Used by auto-arrange |
| `component` | Lazy-loaded component taking `{ ticker, pinned, size, onPinTicker }` |
| `phone` | Whether the panel shows on phones. Every panel must, in its own phone form. |
| `wordBudget` | Default 40 |
| `testId` | For the phone and width scans |

Each panel renders the same card it renders on its home tab. There are no second copies of a computation:
the panel calls the same hook or endpoint as the tab. A number is computed in one place only.

## 6. Saving

- **Table.** `workspace_boards`, with id, name, preset key, ticker, panels JSON (key, pinned ticker, per-class
  position and size), `version` and `updated_at`.
- **Tab layouts.** `tab_layouts`, keyed by tab key, holds Arrange-mode order, hidden and collapsed sets for each
  class.
- **API.** `/api/workspace/*`, behind the `/api` access gate.
  - Request bodies are checked: known panel keys only, at most 40 panels per board, at most 30 boards, names of
    at most 40 characters with control characters stripped.
  - All SQL is parameterized.
- **Demo.** Demo mode reads presets from a local seed and never writes.
- **Saving behaviour.** A layout change saves after 800 ms of stillness. A save that fails shows "not saved" on
  the board header and retries. Changes are never lost silently.
- **Reset.** Every preset board can be reset to its preset.

## 7. Ticker linking

- The board header has one ticker box. Every `board` panel follows it.
- A pin on a panel's header keeps that panel on its own ticker. The panel header then shows the ticker chip.
  Unpinning returns the panel to the board ticker.
- `market` panels (Flow Tide, Regime) ignore the ticker and say so in Details.
- Clicking a row in a flow table can, through its row menu, set the board ticker or isolate the contract in a
  Contract chart panel.

## 8. Presets

| Preset | Desktop layout, in 12 columns | Phone order |
|---|---|---|
| **GEX Sniper** | SPX chart with walls and GEX levels (left, 7 wide); SPY chart under it; SPX GEX heat map and SPY GEX heat map (right, 5 wide, side by side or stacked) | SPX chart, SPX heat map, SPY chart, SPY heat map |
| **Confluence** | Chart with walls (top left); GEX heat map (top middle); options flow (top right); Flow Tide (bottom left); flow alerts (bottom right); Models game plan for 0DTE | Game plan, chart, heat map, flow, Flow Tide, alerts |
| **Flow** | Options flow (top, 8 wide); dark pool levels (top right, 4 wide); Contract chart (bottom left); Net premium (bottom middle); flow alerts (bottom right) | Flow, Net premium, dark pool, Contract chart, alerts |
| **Mag 7 premium** | Net premium for AAPL, MSFT, NVDA, AMZN, GOOGL, META and TSLA, in a 4 by 2 grid with Flow Tide in the eighth slot | The seven in market-cap order, then Flow Tide |

The user can add, remove and resize panels on any preset. "Reset to preset" restores it.

## 9. New panels to build

| Panel | What it shows | Data |
|---|---|---|
| Net premium | Net call premium and net put premium through the session, with the price line. 1D, 5D and 1M. | Schwab chains already observed: per contract, five-minute volume change times mark, by side when the side is known. Unattributed premium is shown separately and never assigned to a side. |
| Flow Tide | The same for the whole market: the sum over the index and mega-cap set observed, with the list in Details | Same source |
| Contract chart | One option contract: volume per bucket by bid, mid and ask side, the price line, OI and premium | Stored five-minute steps for that contract |
| Watchlist | The user's symbols with last price, change and a one-word state (live or stale) | Schwab quotes. The list is saved on the server. |
| Chart overlays | Flow markers ("$5.5M call sweep") and dark pool levels on the price chart, each with a switch and a legend. Sweep and block labels only when the data proves them; otherwise "large print". | Existing alert store and FINRA levels |
| Read this ticker | The app's AI, facts-first, on what the board holds for the ticker. No verdict tags, every rate with its n. | Existing AI summary path, with its rate cap |

If Schwab data cannot support a field the video shows (for example the SigScore column, or a true sweep and
block split), the panel leaves it out and Details says why. Nothing is invented to match Bullflow.

## 10. Fit on every screen

- **Widths.** Every panel and every fixed tab is scanned at 390, 768, 1024, 1232, 1440, 1920 and 2560 px.
- **Pass rules at each width:**
  - no horizontal page scroll;
  - no clipped text except inside a scrolling table;
  - every touch control at least 44 px under 1024 px;
  - every face at 40 words or fewer;
  - every panel at or above its minimum size.
- **New scan parts** in `tests/ux/phone-layout-scan.mjs`. Each gets its own letter in `KNOWN_PARTS` and a shard in
  `.github/ci/tab-plan.mjs`.
  - `W`: Workspace and presets.
  - `W2`: Arrange mode.
  - `W3`: the wide widths.

## 11. How the work runs

The packages, in order. The first two run in parallel.

1. **HMDI-1, Workspace foundation.**
   - Registry, layout engine (pure packing function plus tests), Workspace tab, board header with ticker box and
     pins.
   - Server saving and the four presets, built from panels that already exist. Any preset slot whose panel is
     not built yet shows a labelled empty slot with "Panel arrives in the next update".
   - Scan part W.
2. **HMDI-2, New panels.** Net premium, Flow Tide, Contract chart and Watchlist, as standalone components that
   follow the panel contract, with unit tests for the premium sums. Each is registered once HMDI-1 is on main.
3. **HMDI-3, Arrange mode** on the fixed tabs, with scan part W2.
4. **HMDI-4, Chart overlays and flow row actions.**
5. **HMDI-5, Wide screens.** The 1920 and 2560 pass on every tab, with scan part W3. Then the light-theme
   contrast pass.

Every package follows the roles and the nine steps of `docs/OPERATING_FRAMEWORK.md`:
- independent code review;
- every CI check green before the merge;
- no merges from 9:20 to 10:00 AM ET on weekdays;
- a Railway deploy confirmed by its commit status;
- then the owner looks.

## 12. Done means

The goal is met when:
- a new user can open any preset on a phone or an ultrawide and read it without scrolling sideways;
- an expert can build a board of their own in under a minute;
- the iPhone and the Mac show the same boards;
- every number on every panel comes from the one place it is computed, with its n.
