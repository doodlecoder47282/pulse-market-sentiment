# Batcave master fix list

One list of everything asked for: the master list of November and December 2026 and your spoken review of December 20, 2026. Counted against the code on December 28, 2026. The long history, with the wording of every row, is in `docs/archive/MASTER_FIX_LIST_TO_2026-12-28.md`.

**How to keep it true:** change a row only when the code on main meets it, and say what is left in one line. Do not add a log here; logs go in `docs/BATCAVE_STATE.md`.

## Where it stands

| Set | Total | Done | Partly | Not started | Your decision | Dropped |
|---|---|---|---|---|---|---|
| Master list | 145 | 123 | 6 | 12 | 4 | 0 |
| December 20 review | 82 | 54 | 13 | 5 | 8 | 2 |
| Together, repeats counted once | 220 | 170 | 19 | 17 | 12 | 2 |

Of the 48 not finished: **29 need live data, 19 need you, 0 can be built now.**

## 1. Can be built now

Nothing from the two lists. Small things the reviews found, none of them wrong numbers on screen:

- **Models on a phone:** if a refresh fails while older figures are held, the closed fold says "Not read" though its cards still show numbers. A last-session board under a live model is said only on the cards inside.
- **Models, more of the look:** trim the three boxes above the level card so more of the chart is on the first screen.
- **Chart tab, "SVG" engine (not the default):** it still writes level names on the plot.
- **Phone board, Greek map:** the header's "stale" can also mean the price stopped while the chain is fine; the new warning chip does not cover that.
- **768 px board:** a chart with a two-line key scrolls 12 px to the end of Details.
- **Regime, washout record:** a split on a day the fund also moves more than 2%, or a 5-for-1, drops the older rows instead of rescaling them. The line should say "look like they were stored before a split".
- **Signals, last hour:** the Today card has 61 words against 60.
- **Hand-set rules, stated as such:** the market-state label on every tab and the Trade Desk regime score have not been tested on markets with no regime.
- **Unused file:** `DailyPlaybookChart.tsx` is on no tab; only tests read it.
- **Models on a phone:** turning the phone sideways draws the side cards again (opened Details come back). "One card" pictures: check on the owner's iPhone that cards in a closed fold appear in the menu. "Path to the close" is still four stacked cards.

## 2. Needs live data

These are looks, measurements and comparisons. Nothing here is a missing build.

| Row | Tab | What | Left |
|---|---|---|---|
| X9 | Shared | Data chip states age in words before the open | DataStateChip.tsx:71-84 says "last session" with the age; the wording before 9:30 AM has not been seen. |
| X16 | Shared | Do not run out of Schwab requests | Limits of 100, 85 and 60 a minute are in place (server/schwab.ts:376-385); use during a session is not measured. |
| S15 | Signals | Acceptance check, then sign-off | Needs a full live look, then the owner's yes. |
| O7 | Outlook | Full live read of the tab | Not done. |
| C8 | Chart | Full live read of the tab | Started December 5, 2026; the rest and phone width not read. |
| M2 | Models | Evening starting price is live or dated | Look at 4:30 PM ET. |
| M9 | Models | Full live read of the tab | Not done. |
| H3 | Heatseeker | Expected move agrees with Signals | Compare at one moment after the open. |
| H9 | Heatseeker | Full live read of the tab | Not done. |
| T8 | Trade Desk | Lower half of the tab read in full | Not done. |
| T10 | Trade Desk | Full live read of the tab | Not done. |
| R9 | Regime | Full live read of the tab | Not done. |
| N5 | News and the Alpha run | Full live read of the tab | Not done. |
| E7 | Edge Lab | Full live read of the tab | Not done. |
| K2 | Crypto | Test the entry bar against the log | The readout exists (shared/cryptoCandidates.ts); the answer needs the stored log on Railway. |
| K4 | Crypto | Narrow the intake; reason for each cut | Reasons and counts done. The intake is not narrowed: the record on file does not support a tighter rule yet (docs/CRYPTO_DESK.md section 11). |
| K8 | Crypto | Full live read of the tab | Not done. |
| R-X2 | Across every tab | Independent check of every calculation | Written result and fixes on main (docs/CALC_CHECK_2026-12-22.md), the rotation panel now included. Left: seven comparisons on live data. |
| R-S10 | Signals (review) | Whale record of 27%: report by gate | Needs the stored positions. |
| R-C4 | Chart (review) | How often each lean has shown | The count of saved lean calls is built. Its numbers need the live database. |
| R-C15 | Chart (review) | Contract chart: is it exact | Expiry chips, day volume and "estimate" are done. Exactness against Schwab's own contract chart was never compared; the old list rounded this up. |
| R-C16 | Chart (review) | Net premium: longer frames and a record | Built (shared/premiumHistory.ts). Rows start the day the site runs; no backfill exists. |
| R-C20 | Chart (review) | Dark pool levels far from the rest | Distance from the last close and a far mark are on main (levelDistance, shared/activeFlow.ts). The NVDA figures still need a live reply. |
| R-W8 | Workspace (review) | Contract chart volume complete | The day's volume adds up and says what is untimed. Left: a small watch list read from the open, once the Schwab budget is measured (X16). |
| R-W11 | Workspace (review) | Price chart time frames; alerts within a minute | Time frames done; alerts are asked for every 15 seconds (chartOverlays.tsx:90). The delay was traced in code, never timed. |
| R-W14 | Workspace (review) | Whale detections right | The rule agrees with a second calculation on 20,000 made-up cases (workspace-review.test.ts:470). No real detection was compared. Which reading he meant is R-D15. |
| R-W22 | Workspace (review) | How often bands are recalculated | Measure one session first, then recommend. |
| R-M13 | Models (review) | Main path chart needs finishing | Needs a list of faults from a live look. |
| R-M14 | Models (review) | Long-dated flow in the Models analysis | Tracking exists; needs months of rows first. |

**When to look, once the site is live:**

| When | Rows | What to look at |
|---|---|---|
| 8:00 to 9:25 AM ET | X9 | What the data chips say before the open, and whether the age is in words. |
| 9:35 to 9:45 AM ET | H3 | Expected move on Heatseeker and Signals for one expiry, at one moment. |
| 10:00 to 11:00 AM ET | X16, R-W8 | Requests a minute on a fresh load and three quick tab changes (/api/schwab/diag). Then decide whether a contract watch list fits. |
| Any time in the session | R-W11, R-W14 | Time one whale alert from the scan to the chart. Check three detections against the chain by hand. |
| Any time in the session | R-C15 | One contract's five-minute bars against Schwab's own chart. |
| All day, once | R-W22 | Save each level band every few minutes; count how often its centre and kind change. |
| 4:30 PM ET | M2 | Models starting price: live, or dated. |
| Any time the site is up | R-C20 | One NVDA dark pool reply: each level's days against the daily bars. |
| Any time the site is up (stored records) | K2, K4, R-S10 | Crypto: which rules the coins that ran passed and failed, and replay section 6. Whale record by days to expiry, size, side and ticker, with n. |
| Any time the site is up, then weekly | R-X2, R-C16, R-M14 | The calculation check's seven live comparisons; that net premium rows are being saved; months of long-dated rows before any use on Models. |
| One pass in the session, computer and phone | S15, O7, C8, M9, R-M13, H9, T8, T10, R9, N5, E7, K8 | Full read of each tab: overlaps, empty cards, wrong states. On Models, list the main chart's faults. On Trade Desk, the lower half. |


## 3. Needs you

Each has a working default, so nothing waits on it.

| Row | Tab | What | Left |
|---|---|---|---|
| X12 | Shared | Live prices from Schwab's stream | Schwab refuses the stream sign-in; needs the product enabled at developer.schwab.com. |
| S12 | Signals | Trade-level row | Waits on X12. |
| O4 | Outlook | Stretch read with a count of what followed | The Stretch check is on Outlook with counts. It uses sector RSI and SPY against its 50-day average until you name the factors you watched on Friday, November 20, 2026. |
| K7 | Crypto | Friends' entry rules as a comparison | Rules not given. |
| V22 | Visual design pass (section 8) | SPY and QQQ option levels on their rows | Two more chain reads every few minutes. |
| R-X5 | Across every tab | One standard for the look | No written standard or reference board. A draft can be made offline (M); the look is the owner's yes. |
| R-S3 | Signals (review) | Plain names or trade names | Built both ways, one switch (LEVEL_NAME_DEFAULT, shared/levelPlainName.ts:203). The choice is R-D1. |
| R-S11 | Signals (review) | Flow Tide "shows the same thing" | What he meant is not known. |
| R-C9 | Chart (review) | Dark pool dates and a one-year view | Dates done. A year needs about 250 FINRA files kept; 45 days are (shared/activeFlow.ts:419). |
| R-C10 | Chart (review) | Insider filings "not connected" | Message fixed (server/secEdgar.ts:288). SEC_USER_AGENT must be set in Railway. |
| R-W10 | Workspace (review) | Mag 7's own flow, spreads and dark pool | Own flow and inferred spreads done. Dark pool levels for the seven wait on R-D13. |
| R-W16 | Workspace (review) | More boards | Four presets today. |
| R-W17 | Workspace (review) | Replace a tab with the GEX Sniper | No tab removed. |
| R-W21 | Workspace (review) | Layouts for each user | Later, with accounts; the owner said not now. |
| R-M1 | Models (review) | A learned forward model | Priced paths are saved and graded and the test a model must pass is built (server/forecastTrial.ts, on main). Python is not installed on Railway (nixpacks.toml:2; R-D17), and about 60 recorded sessions are needed. |
| R-M9 | Models (review) | Copy image shows past days | The picture was redone; it still draws all five weekdays (shared/weekBoard.ts:294). The day rule is R-D10. |
| R-M11 | Models (review) | Colour on the level card | The card was never found; R-D16. |
| R-M15 | Models (review) | Was that card three days old | Waits on R-D16. |
| R-M16 | Models (review) | Which card he read out | R-D16. |

**The questions, with the default in place:**

| # | For | Question | Default now in place |
|---|---|---|---|
| 1 | R-D7 | Should "floor" and "ceiling" mean only the calming level? | Yes; the call-side and put-side counts are "Call wall" and "Put wall" |
| 2 | R-S3 (R-D1) | Plain level names, or the trade's names, on the face? | Plain; the other name on tap |
| 3 | R-D8 | Plain names for the level bands? | PIN, EXHAUST, ACCEL and FLIP stay |
| 4 | R-M9 (R-D10) | On a Wednesday night, which days does the copied picture show? | All five weekdays, finished ones included |
| 5 | R-M16, R-M11, R-M15 (R-D16) | Which card showed put wall, floor, expect, ceiling and call wall? | Nothing changed; the card was not found |
| 6 | R-M1 (R-D17) | Install Python on Railway so a forecast model can train on Models, at higher memory cost? | Not installed; the card says no model is running |
| 7 | R-D18 | How many graded days before a percentage shows? | 30 days in the weekly record; 50 reaches for rule labels |
| 8 | R-D13 | May FINRA dark pool levels show outside Chart, for example on the Mag 7 panel? | No |
| 9 | R-D15 | Which reading of your whale line did you mean? | None assumed; the detection rule was checked on made-up cases |
| 10 | R-D14 | Put a $25,000 floor on the unusual options list? | No floor |
| 11 | R-D12 | "Bull, base, bear" or neutral words for the priced paths? | Top 25%, Middle, Bottom 25% |
| 12 | R-C10 (R-D5) | Will you set SEC_USER_AGENT in Railway, with a contact email? | Not set when last reported (December 20, 2026); insider filings stay off |
| 13 | R-C9 | Keep a year of FINRA daily files (about 250, for watched tickers) and set the weekly key? | 45 days kept; no weekly key |
| 14 | R-D4 | Which paid trade-by-trade options feed? | None; every spread and side is labelled inferred |
| 15 | X12, S12 | Will you turn on the streaming product at developer.schwab.com? | Off; prices are polled |
| 16 | V22 | Spend two more chain reads every few minutes for SPY and QQQ option levels on Trade Desk? | No; those rows use price history |
| 17 | O4 | Which factors did you watch on Friday, November 20, 2026? | Sector RSI and SPY against its 50-day average |
| 18 | K7 | What are your friends' coin entry rules? | Not compared |
| 19 | K5 | Get a free GeckoTerminal key and a keyed Solana reader? | Keyless, held to 5 calls a minute |
| 20 | R-X5 | Do you want one written look standard with a reference board to approve? | None; each card follows the glass look |
| 21 | R-S11 | What did you mean by Flow Tide "shows the same thing"? | Flow Tide stays on Signals and in the Workspace |
| 22 | R-W16 | Do you want more preset boards? | Four boards |
| 23 | R-W17 | Should the GEX Sniper board replace a tab? | No tab removed |
| 24 | R-W21 | When do you want layouts for each user? | Later, with accounts |
| 25 | V24 | Widen the earnings list past 18 companies? | 18, and the line says so |


## 4. Finished

**Shared (17):** X1 One source for price, levels and expected move; X2 Hold levels still without new option data; X3 One market-state label everywhere; X4 Strip in plain words; X5 One set of level names everywhere; X6 Times the normal way in Eastern time; X7 Record beside every read that uses option levels; X8 Remove hand-set scores or show their inputs; X10 Less page furniture above every tab; X11 Desktop layout from 1,024 px and readable text; X13 Seasonality dates from one calculation; X14 Nothing asks the user to type for a read; X15 Gamma on open interest alone, every tab; X17 Weekly Schwab reconnect survives a reload; X18 No fixed 10 to 1 SPX and SPY conversion; X19 CI whale check does not fail by date; X20 CI ceiling for controls under 24 px lowered.

**Signals (14):** S1 The strip and one regime label; S2 Record for option levels beside the top read; S3 Hold levels still; S4 Remove "Why levels differ" and the path card; S5 Plain line when the ceiling is below the turning point; S6 One "worth a look" list in plain words; S7 Whale list: fix the rule or remove it; S8 Group flow alerts; S9 "No baseline" said once; S10 Call and put flow chart redrawn; S11 Chain table at a readable size; S13 Stock search below the reads; S14 Plain words for old tracked positions; S16 Same-day contracts unusual only for a burst.

**Outlook (5):** O1 Signals names on Outlook; O2 Lead with the read and the if-then path; O3 Levels from the shared source, each with its set; O5 What each coming expiry removes; O6 Record beside the read.

**Chart (9):** C1 The chart first; C2 Pivot labels in plain words; C3 Levels from the shared source, shared names; C4 Chart's chip says "last session" correctly; C5 Old outlook playbook and score removed; C6 "Feed offline" says what is missing; C7 Each level type shows its own record; C9 Pivot codes in whole words; C10 Index symbols and the "major" mark.

**Models (14):** M1 Models levels from the shared source; M3 Plain words for levels and side panel; M4 Times the normal way; M5 Path percentages say where they come from; M6 Oversold read moves to the stretch read; M7 Label fixes of November 25, 2026; M8 Record for ranges and paths; M10 Every chart line explained; M11 Tags clear of paths and axis; M12 No "Connect Schwab" above a built model; M13 Source line says next session after the close; M14 Client guide sent; M15 Pivot summary without codes; M16 Header chips without shorthand.

**Heatseeker (7):** H1 One turning point per named view; H2 Shared names; "spot" becomes "price"; H4 Level odds table moves up; H5 Group the pivot bands; H6 3D view never the default; H7 Full map visible; H8 Greek profile labels stacked.

**Trade Desk (8):** T1 Trigger card's hand-set claims removed; T2 No inputs needed for a read; T3 Times the normal way; T4 "Levels crossed" keeps what matters; T5 Board caveat said once; T6 Shared names and source; T7 Exchange's date, not the browser's; T9 "Prev" clear of "PP".

**Regime (8):** R1 One regime label from stated rules; R2 Washout read at the top with counts; R3 Hand-set scores removed or shown with inputs; R4 Early-warning card in plain words; R5 Greek surface in plain words, or a Lab; R6 One seasonality date calculation; R7 Correlation legend covers no names; R8 "Stretched" badge in all dumps.

**News and the Alpha run (4):** N1 Alpha run gives direction, levels, path, record; N2 Uncategorised headlines hidden; N3 Event calendar nearer the top; N4 Eastern weeks and published jobs dates.

**Edge Lab (6):** E1 "Strong bear" replaced by measured inputs; E2 Daily and weekly levels with the path; E3 Empty tiles removed; E4 Playbook weights said to be hand-set; E5 Cross-asset table carries its close date; E6 Other panels checked.

**Crypto (4):** K1 Remove the 12 inputs; K3 Entry, first sign, target cap, exit, record; K5 Confirm the data sources; K6 Times the normal way.

**Visual design pass (section 8) (27):** V1 Outlook map: at most five labels; V2 Outlook level names in a list; V3 AI Outlook: verdict, three levels, one bar; V4 Record for the verdict; V5 Trade Desk: one line a ticker; V6 Signals: four closed sections; V7 Models: one read, one chart; V8 Heatseeker: strike map first; V9 ML lab: fill it or say so; V10 Regime: one sentence and four dials; V11 Edge Lab: one tool at a time; V12 News grouped, three a topic; V13 Crypto watch list as rows; V14 One shared header strip and card style; V15 Per-ticker heat map; V16 Off-exchange price levels; V17 Chart main view and outlook card layout; V18 One ticker's unusual options as rows; V19 Second calculation of the 0DTE levels; V20 Levels in a trader's sheet; V21 VIX line, calendar, time decay, close read; V23 Morning levels that stay put; V24 Releases and earnings with times; V25 Make gamma map and flow findable; V26 Trim Signals; V27 Grade pasted plans beside ours; V28 Our own importance for Nasdaq releases.

**Across every tab (3):** R-X1 One level, one name, one number, or its basis; R-X3 Record lines behind Details on every tab; R-X4 Weekly graded record of every tab.

**Signals (review) (8):** R-S1 Say what the magnet is; R-S2 Magnet 7,000 against 6,975; R-S4 Ticker lookup leaves Signals; R-S5 Explain "unscored", "burn", "W / L"; R-S6 Long-dated flow followed for months; R-S7 Flow alerts with a tighter gate; R-S8 Is the magnet the same calculation; R-S9 Lookup that did not respond.

**Chart (review) (14):** R-C2 Off-exchange wording with confidence; R-C3 Is NVDA's floor the same calculation; R-C5 Redraw the 60-session cone; R-C6 Levels by horizon; R-C7 Expired contracts leave the list; R-C11 Say why a section is empty; R-C12 "The read" step by step; R-C13 Unusual volume areas: record behind Details; R-C14 One plain line for the priced range; R-C17 Gamma map: mark the level that matters; R-C18 One direction call per ticker; R-C19 Two definitions under one word on Chart; R-C21 Active Flow says what it lists; R-C23 Levels for a chosen expiry.

**Workspace (review) (13):** R-W1 Empty space when a panel folds; R-W2 Unusual flow empty for SPY; R-W4 List every expiry; R-W6 Flow board with something on the left; R-W7 Add a panel: colour, place, dragging; R-W9 One flow summary for a ticker; R-W12 Greek map too wide; unexplained labels; R-W13 When was the band pin set; R-W15 0DTE plan in one view; R-W18 Levels on the Workspace S&P 500 chart; R-W19 Pivots and pin on the price chart; R-W20 Fixed prices reaching other tabs; R-W23 Say equal sizes cannot be seen.

**Outlook (review) (7):** R-O1 Nearest levels: record or drop; R-O2 Price chart in place of the cone; R-O3 Explain "every mapped level"; R-O4 Week-by-week record of each window; R-O5 "Windows ahead" is implied volatility only; R-O6 Picture can be explored; R-O7 Levels from the prior quarter and year.

**Models (review) (9):** R-M2 Remove repeated charts; R-M3 Three paths for six symbols; R-M4 ML lab: fill or remove; R-M5 Were past pivot levels useful; R-M6 Multi-day cone earns its place; R-M7 Less text on Models; R-M8 Models levels against the Game plan's; R-M10 Which level to buy, sell or watch; R-M12 Find the Wiener map from Models.

**Dropped:** R-C1 List every time frame; R-C22 A learned model on Chart.
