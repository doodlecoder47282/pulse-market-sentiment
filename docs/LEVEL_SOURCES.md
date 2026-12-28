# Where each tab's levels come from (R-X1)

Owner review, December 20, 2026: "One level, one name, one number on every tab, or the basis named beside it."

First read from the code on December 21, 2026; every name closed and the table below rewritten on December 28, 2026
(phase 2). The live site was down both times. Nothing here was checked against a live payload.
The sample edition and the tests are the only proof. The machine-checked copy of the tables below is
`shared/levelFaces.ts`; `tests/quant/level-book.test.ts` fails when a row stops matching the code.

## The finding

A level's number is decided by two things:

1. **The calculation**: which strike the rule picks.
2. **The set**: which expiries are counted, and when they were read.

Before this change neither was on a card's face. The words "floor" and "ceiling" sat on three different
calculations (one of them the opposite kind of level), and each tab added up its own set of expiries. The same word
carried different numbers with nothing on screen to say why.

## The calculations, and the one name each has

The names are in one table, `shared/levelPlainName.ts` (`LEVEL_CALCS`). No other file names a calculation.

| Calculation id | Plain name | Rule | Computed in |
| --- | --- | --- | --- |
| `net-calming-above` | Ceiling | Largest positive net strike above the price (calls set against puts), within 2% | `shared/odteMap.ts` `composeOdteMap` (`wallAbove`) |
| `net-calming-below` | Floor | Largest positive net strike below the price, within 2% | same (`magnetBelow`) |
| `net-zero` | Turning point | Price where the modelled net hedging changes side, counted over the set's expiries | `shared/odteMap.ts` (`flip`); `server/gammaProfile.ts` `repricedFlipFromRows`; `server/heatseeker.ts` `zeroGamma` |
| `pin-near-price` | Close magnet | Largest positive net strike within 1.5% of the price | `shared/odteMap.ts` (`pin`) |
| `call-side-above` | Call wall | Most call gamma at or above the price; puts are not set against it | `server/gammaProfile.ts` `gexByStrikeFromChain` (`callWall`) |
| `put-side-below` | Put wall | Most put gamma below the price; calls are not set against it | same (`putWall`) |
| `max-pain` | Max pain | Strike where every expiry within 45 days, counted together, pays out least | `server/tickerAlpha.ts` (open interest pooled across expiries) |
| `max-pain-expiry` | Expiry max pain | Strike where one expiry's options pay out least | Outlook's expiry read (`/api/chain-audit`), which the Game plan reads too |
| `map-calming-above` | Calming above | Largest positive net strike at or above the price, wider strike window | `server/heatseeker.ts` (`totals.callWall`); `server/thermalHeatmap.ts` (`callWall`) |
| `map-swing-below` | Swing below | Most negative net strike at or below the price. The opposite of a floor | `server/heatseeker.ts` (`totals.putWall`); `server/thermalHeatmap.ts` (`putWall`) |
| `band-pin`, `band-exhaust`, `band-accel`, `band-flip` | PIN, EXHAUST, ACCEL, FLIP band | Weighted centre of a scored cluster of strikes (hedging size 45, volume 25, open interest 15, time decay 15) | `server/heatseeker.ts` `pivotBands` |
| `stacked-readings` | Stacked level | Price where three or more separate readings land within half a percent | `server/pivotProjection.ts` (tier "magnet") |
| `paired-readings` | Key level | Price where two separate readings land within half a percent | same (tier "key") |
| `running-total-flip` | Running-total flip | Where the strike-by-strike running total changes sign; a cruder count than the turning point | `server/gammaProfile.ts` `cumulativeStrikeFlip` |
| `model-*` | Strongest pin, Second pin, Second level above, Second level below, and the Models chart's other levels | One line each in the table | `server/models.ts` `extractLevels` |
| `saved-pin` | Saved pin | A pin-kind level kept on the Greek map; eleven fixed prices when no file is saved | `server/heatseekerLevels.ts` |
| `strongest-calming`, `strongest-swing` | Strongest calming strike, Strongest swing strike | Largest positive, and largest negative, total on the nearest expiry, on either side of the price | `shared/levelAlerts.ts` |
| `off-exchange` | Off-exchange level | Price where sampled off-exchange dollars added up most | `shared/offExchange.ts` |

Safe default until owner decision R-D7: only the calming kind is called "floor" or "ceiling"; a call-side or put-side
count is a "call wall" or a "put wall". Each open choice is one switch at the top of `shared/levelPlainName.ts`
(`LEVEL_NAME_CHOICES`, `LEVEL_NAME_DEFAULT`): a change there changes every tab.

## The sets

Labels are in `shared/levelPlainName.ts` (`LEVEL_SETS`). The chip beside a group of levels reads
"Session set · 9:35 AM ET, Dec 21, 2026": the set, then when the option data behind it was produced.

| Set | Expiries counted | When it is taken | Served by |
| --- | --- | --- | --- |
| Session set | The nearest expiry only | Read every minute in the session; kept while the option data is unchanged (`server/odteMapHold.ts`) | `server/sharedLevels.ts` `sharedLevels("$SPX", "today")`, the map `/api/odte/map` serves |
| Week set | The week's last expiry only | Same | `sharedLevels("$SPX", "week")`, `/api/odte/map?expiry=week` |
| 45-day set | Every expiry within 45 days, the ticker's own chain (SPY: the desk snapshot) | A ticker's read is kept up to 5 minutes, SPY's up to 1 minute | `/api/gamma-levels` |
| Single-expiry set | One expiry (the nearest unsettled, or the one picked), strikes within 5% to 10% of the price | Worked out on every read: every 5 seconds in the session, every 5 minutes when closed | `/api/heatseeker` |
| 12-expiry set | Up to 12 expiries, strikes within 15% of the price | Worked out on every read | `/api/heatmap/thermal`, asked for 45 days by every card (Regime asked for 60 before) |
| 30-day set | Every expiry within 30 days, added together, on open interest alone | Worked out on every read | `/api/killbox/forward` |
| Month set, 3-month set | Every expiry within 45 and 100 days, by the model's own count: S&P 500 options in index points on the S&P 500 view, SPY's on the SPY view | With each build of the model | `/api/models` |
| View set | The same count on SPY's options over 2 days (0DTE view) or 7 (Week view), converted at the live price ratio on the S&P 500 view, when the shared map names no level | Same | `/api/models` |
| Picked-horizon set | Every expiry inside the horizon picked on the card | When picked | `/api/level-horizons` |
| Picked-expiry set | The one expiry picked on the card, every strike read | When picked; an expiry past the first read is asked for on request and held 15 minutes | `/api/level-book?expiry=` (`server/levelHorizons.ts` `pickedExpiry`) |
| Column sets | The expiries in each column's heading (chain audit) | On every read | `/api/chain-audit` |
| Off-exchange sample | Sampled off-exchange trades, last 30 days | Added to on each quote read | `/api/offexchange/levels` |

## Every level each tab shows

From `shared/levelFaces.ts`, which the tests hold to the code. Two cards with the same name and the same set show one
number; two numbers under one name stand under two different chips (`tests/quant/level-table.test.ts`).

| Tab, card | Names on the face | Set on the chip | Calculations |
| --- | --- | --- | --- |
| Signals, Today | Ceiling, Turning point, Floor, Close magnet | Session set | `net-calming-above`, `net-zero`, `net-calming-below`, `pin-near-price` |
| Signals, Into the close | Close magnet | Session set | `pin-near-price` |
| Signals, Look up a ticker | Call wall, Turning point, Put wall | 45-day set | `call-side-above`, `net-zero`, `put-side-below` |
| Signals, Dealer gamma structure | Call wall, Turning point, Put wall, Expiry max pain | SPY 45-day set | `call-side-above`, `net-zero`, `put-side-below`, `max-pain-expiry` |
| Models, 0DTE view, S&P 500 | Ceiling, Floor, Turning point | Session set | `net-calming-above`, `net-calming-below`, `net-zero` |
| Models, Week view, S&P 500 | Ceiling, Floor, Turning point | Week set | `net-calming-above`, `net-calming-below`, `net-zero` |
| Models, Month view | Call wall, Put wall, Turning point, Strongest pin, Max pain | Month set | `call-side-above`, `put-side-below`, `net-zero`, `model-strongest-pin`, `max-pain` |
| Models, 3 Months view | Call wall, Put wall, Turning point, Strongest pin, Max pain | 3-month set | `call-side-above`, `put-side-below`, `net-zero`, `model-strongest-pin`, `max-pain` |
| Models, 0DTE and Week views when the map names none | Call wall, Put wall, Turning point, Strongest pin | View set | `call-side-above`, `put-side-below`, `net-zero`, `model-strongest-pin` |
| Models, Nearest level | Ceiling, Floor | Session set | `net-calming-above`, `net-calming-below` |
| Models, Opening re-read | Ceiling, Floor, Turning point, Close magnet | Session set | `net-calming-above`, `net-calming-below`, `net-zero`, `pin-near-price` |
| Models, Game plan tiles and ladder | Ceiling, Floor | Session set | `net-calming-above`, `net-calming-below` |
| Models, Game plan expiry line | Calming above, Swing below, Expiry max pain | Single-expiry set | `map-calming-above`, `map-swing-below`, `max-pain-expiry` |
| Models, Board, levels and odds | Ceiling, Floor | Session set | `net-calming-above`, `net-calming-below` |
| Models, Board, expiries | Calming above, Swing below, Expiry max pain | Single-expiry set | `map-calming-above`, `map-swing-below`, `max-pain-expiry` |
| Models, 13-week trajectory | Call wall, Put wall, Turning point, Expiry max pain | SPY 45-day set | `call-side-above`, `put-side-below`, `net-zero`, `max-pain-expiry` |
| Models, Pivot projection | Call wall, Put wall, Turning point | 45-day set | `call-side-above`, `put-side-below`, `net-zero` |
| Models, Pivot projection, stacked tier | Stacked level, Key level | 45-day set | `stacked-readings`, `paired-readings` |
| Models, Chain audit, by days to expiry | Call wall, Put wall, Turning point | Column sets | `call-side-above`, `put-side-below`, `net-zero` |
| Chart, Level banner | Call wall, Put wall, Turning point, Max pain, Expiry max pain | 45-day set | `call-side-above`, `put-side-below`, `net-zero`, `max-pain`, `max-pain-expiry` |
| Chart, Lines on the chart | Call wall, Put wall, Turning point | 45-day set | `call-side-above`, `put-side-below`, `net-zero` |
| Chart, Level banner and lines, S&P 500 | Ceiling, Floor, Turning point, Close magnet | Session set | `net-calming-above`, `net-calming-below`, `net-zero`, `pin-near-price` |
| Chart, Option levels by horizon | Call wall, Turning point, Put wall | Picked-horizon set | `call-side-above`, `net-zero`, `put-side-below` |
| Chart, Option levels for a picked expiry | Call wall, Turning point, Put wall | Picked-expiry set | `call-side-above`, `net-zero`, `put-side-below` |
| Chart, Pivots and stacked levels | Call wall, Put wall, Turning point | 45-day set | `call-side-above`, `put-side-below`, `net-zero` |
| Chart, Pivots and stacked levels, tier | Stacked level, Key level | 45-day set | `stacked-readings`, `paired-readings` |
| Chart, Gamma map | Calming above, Swing below, Turning point | 12-expiry set | `map-calming-above`, `map-swing-below`, `net-zero` |
| Chart, The read for one ticker | Calming above, Swing below, Turning point | 12-expiry set | `map-calming-above`, `map-swing-below`, `net-zero` |
| Chart, Priced range | Calming above, Swing below, Turning point | 12-expiry set | `map-calming-above`, `map-swing-below`, `net-zero` |
| Heatseeker, Map header | Calming above, Turning point, Swing below | Single-expiry set | `map-calming-above`, `net-zero`, `map-swing-below` |
| Heatseeker, Greek heatmap, strike rows | Calming above, Turning point, Swing below | Single-expiry set | `map-calming-above`, `net-zero`, `map-swing-below` |
| Heatseeker, Killbox | Calming above, Swing below, Turning point | 30-day set | `map-calming-above`, `map-swing-below`, `net-zero` |
| Heatseeker, Level odds | Strongest calming strike, Strongest swing strike, Turning point, Close magnet | Session set | `strongest-calming`, `strongest-swing`, `net-zero`, `pin-near-price` |
| Heatseeker, 0DTE Wiener map, level odds | Strongest calming strike, Strongest swing strike, Turning point, Close magnet | Session set | `strongest-calming`, `strongest-swing`, `net-zero`, `pin-near-price` |
| Trade Desk, 0DTE map | Ceiling, Floor, Turning point, Close magnet | Session set | `net-calming-above`, `net-calming-below`, `net-zero`, `pin-near-price` |
| Trade Desk, Gamma fields | Ceiling, Floor, Turning point | Week set | `net-calming-above`, `net-calming-below`, `net-zero` |
| Trade Desk, Gamma fields, the model's own count | Call wall, Put wall, Turning point, Strongest pin | View set | `call-side-above`, `put-side-below`, `net-zero`, `model-strongest-pin` |
| Trade Desk, Gamma fields when the week view was not read | Call wall, Put wall, Turning point | SPY 45-day set | `call-side-above`, `put-side-below`, `net-zero` |
| Trade Desk, Weekly levels | Second level above, Second level below, Max pain | View set | `model-above-ceiling`, `model-below-floor`, `max-pain` |
| Trade Desk, Gamma map | Call wall, Put wall, Turning point | SPY 45-day set | `call-side-above`, `put-side-below`, `net-zero` |
| Workspace, Level bands | PIN band, EXHAUST band, ACCEL band, FLIP band | Single-expiry set | `band-pin`, `band-exhaust`, `band-accel`, `band-flip` |
| Workspace, 0DTE plan board | Ceiling, Floor, Turning point, Close magnet | Session set | `net-calming-above`, `net-calming-below`, `net-zero`, `pin-near-price` |
| Workspace, 0DTE plan board, the week | Ceiling, Floor, Turning point | Week set | `net-calming-above`, `net-calming-below`, `net-zero` |
| Workspace, 0DTE plan board, one expiry and its bands | Calming above, Swing below, Turning point, the four bands | Single-expiry set | `map-calming-above`, `map-swing-below`, `net-zero`, `band-*` |
| Workspace, 0DTE plan board, off-exchange | Off-exchange level (SPY prices, off the ladder) | Off-exchange sample | `off-exchange` |
| Workspace, Price chart, S&P 500 lines | Ceiling, Floor, Turning point, Close magnet | Session set | `net-calming-above`, `net-calming-below`, `net-zero`, `pin-near-price` |
| Workspace, Price chart, level bands | The nearest band each side | Single-expiry set | `band-*` |
| Workspace, GEX heatmap | Calming above, Swing below, Turning point | 12-expiry set | `map-calming-above`, `map-swing-below`, `net-zero` |
| Workspace, Price chart lines | Call wall, Put wall, Turning point | 45-day set | `call-side-above`, `put-side-below`, `net-zero` |
| Workspace, 0DTE Greek map, saved levels | Saved pin | none: Kept prices, not read from a chain: the name says "Saved", and the card gives when they were saved. | `saved-pin` |
| Regime, Exposure map | Calming above, Swing below, Turning point | 12-expiry set | `map-calming-above`, `map-swing-below`, `net-zero` |
| Edge Lab, Key levels | Call wall, Put wall, Turning point | 45-day set | `call-side-above`, `put-side-below`, `net-zero` |
| Edge Lab, S&P 500 levels, today | Ceiling, Turning point, Floor, Close magnet | Session set | `net-calming-above`, `net-zero`, `net-calming-below`, `pin-near-price` |
| Edge Lab, S&P 500 levels, this week | Ceiling, Turning point, Floor, Close magnet | Week set | `net-calming-above`, `net-zero`, `net-calming-below`, `pin-near-price` |
| Edge Lab, Gamma curve | Turning point | 45-day set | `net-zero` |
| Outlook, Expiries | Expiry max pain | Single-expiry set | `max-pain-expiry` |
| Outlook, Option levels by horizon | Call wall, Turning point, Put wall | Picked-horizon set | `call-side-above`, `net-zero`, `put-side-below` |
| Outlook, Option levels for a picked expiry | Call wall, Turning point, Put wall | Picked-expiry set | `call-side-above`, `net-zero`, `put-side-below` |
| Alerts, Level alerts | Ceiling, Floor, Turning point, Close magnet, Strongest calming strike, Strongest swing strike | none: The picker names the levels and prints no number; a sent alert carries its own time. | `net-calming-above`, `net-calming-below`, `net-zero`, `pin-near-price`, `strongest-calming`, `strongest-swing` |

Outlook's nearest levels (resistance, pivot, support, prior-day high and low) come from past daily bars, not options. They
keep their own names and are never called floor or ceiling.
Its prior-quarter and prior-year high, low, close and pivot (`shared/longBarLevels.ts`) are the same kind: from whole
daily bars only, listed in Details, not in the saved weekly record.

### Labelled, not forced to agree

Moving these numbers would change what they measure, so each keeps its number and says its set.

- **Models, Month and 3 Months.** The model's own count on S&P 500 options, in index points (`server/models.ts` `viewChain`).
  Until December 28, 2026 it was SPY's chain, its strikes converted at the live ratio. Reading the shared map instead would
  replace a 45- or 100-day measure with a one-expiry one. The dollar figures beside the levels are that same chain's; the
  weekly record keeps the two measures in two counts.
- **A Models view whose map names only some of the three.** The set and the read time go with each level, not with the
  view: the ceiling, floor and turning point the Signals map names carry its set and time, and a call wall, put wall or
  turning point the model counted itself carries the View set and its own chain's time. Models, the Game plan, the boards
  and the Trade Desk's boxes all take their chips from `shared/modelLevelWords.ts` (`modelSetGroups`, `deskBoxSets`).
- **Edge Lab, S&P 500.** The two walls are SPY's 45-day levels converted; the turning point is read from S&P 500 options.
  The chip says "SPY 45-day set" and the card says where the turning point comes from. For SPY all three are now the Chart
  banner's own numbers.
- **Models, the hedging side.** The Game plan's dealer line counts one expiry and names it; the model strip under it counts the
  view's own set and names that (0DTE and Week: the Signals map's one expiry; Month and 3 Months: every expiry in the view's window).
  On the same expiry the plan repeats the strip's read; on another set the two can say opposite things and both be right.
- **Heatseeker, Killbox.** Its own 30-day set. It counts open interest alone, as every tab does (December 28, 2026); the same levels
  with a quarter of the volume added are a named line in its Details.
- **Trade Desk, gamma fields.** The Models Week view's levels (Week set), or SPY's 45-day read when that view was not read.

### One number that can move

Regime's exposure map asked for 60 days and now asks for 45, like every other card on the 12-expiry set. The S&P 500
and its fund have an expiry every trading day and fill the 12 columns inside three weeks, so their numbers stay. A ticker
with fewer than 12 expiries inside 45 days (one a week makes six or seven) loses the columns from day 46 to day 60, so its
Regime levels can change.

### The reported pairs

- **Close magnet 7,000 on Signals, 6,975 on Models (R-S2).** One calculation (`pin-near-price`), read at two times:
  Signals after the close shows the row saved 30 minutes before the close; Models shows the map as read when the page
  was opened, possibly for the next session's expiry. Not a formula defect. What was missing is the set and the time
  beside each number, and one name. Both cards now say "Close magnet" and carry the chip.
- **Level bands pin 6,974 against the Models levels (R-W13).** A band is called PIN only while the price is within
  0.05% of its centre, so the name follows the price. It is not the map's close magnet. The card now says so, with
  the read time and how often the bands are worked out.
- **Game plan up and down levels against the bands (R-W15, R-M8).** Three sources on one card. The 0DTE panel
  lists every set under its own chip, and the card's expiry line now stands apart under its own chip.
- **NVDA floor 120, turning point 124, ceiling 130, max pain 140 (R-C3).** The 45-day set, call-side and put-side
  counts. The same numbers as the pivot magnets' "45-day" levels and the Signals scan's walls. The banner carries
  the 45-day chip and says call wall and put wall, as every other card on that set does.
- **Outlook's nearest levels (R-O1).** Chart levels from past bars: a different kind of level, named differently.

## The one source: the level book

- `shared/levelBook.ts`: the shared type (`LevelBook`, `LevelBookSet`, `BookLevel`: value, name, basis, set, the time
  the set was taken), the chip's words (`levelSetChip`) and the agreement
  check (`levelConflicts`). Pure; it computes no level.
- `server/levelBook.ts`, `GET /api/level-book?symbol=`: gathers each set through the tab's own function or route
  handler, so the book and a tab cannot hold two numbers for one level. A set that cannot be read is "not read"
  with the reason.
- `client/src/components/levels/LevelSetChip.tsx`: the one chip.
- `shared/planBoard.ts` (the 0DTE plan board's ladder) and `shared/bookLines.ts` (the S&P 500 chart's lines and the level
  bands on any chart) read the book and change no number. SPY's off-exchange prices stay SPY's; nothing is converted.

No formula was changed. No confirmed formula defect was found: every reported pair is a different set, a different
read time or a different calculation under a shared word.

## Proof

- `tests/quant/level-book.test.ts`: the naming table (one name per calculation; only the calming kind is a floor or
  ceiling), the chip in every state, the book's shape, the agreement check on each kind of disagreement including the
  owner's 7,000 and 6,975, every row of `shared/levelFaces.ts` against the code, R-W13 and R-W15.
- `tests/ux/level-agreement.mjs`, run on the sample edition in CI: reads `/api/level-book` and each tab's own reply
  (the option map, the Models views, the opening re-read, the Game plan, Heatseeker, the SPY banner). One set, one
  read time and two numbers is a FAIL. Two reads of one calculation are printed with both times. It reads replies,
  not pixels.
- `tests/quant/level-words-held.ts`: every file whose text holds "ceiling", "floor", "wall", "MOPEX", "pin" or "max pain", with why it may.
- `tests/quant/level-table.test.ts`, on the sample chain and three bent ones (heavy calls below the price, no floor, short
  gamma): one chain, every tab, each level's name, set and number side by side
  (`LEVEL_TABLE=1` prints it). Same name and same set: same number. One name and two numbers: two chips.
- The strict gate in `tests/quant/level-book.test.ts`: any file that writes a level's name out itself fails, with the few
  stored keys and sentences that may stay listed with their reason and exact count.

## Open rows

None. The list is gone from `shared/levelFaces.ts` and the tests fail if one comes back.

## Owner decisions this leaves

Settled: the strike the close is drawn to is the "Close magnet" on every card, the owner's own word (December 20, 2026).
"Magnet" is the table's short form, used where space is tight (Into the close, under that title); "pin" is the trade's term
on a tap. No name of it holds the word "pin", and each definition says it is not the PIN band.

- **R-D7**: may a call-side or put-side count be called "ceiling" or "floor"? Default built: no; they are "call wall" and "put wall".
- **R-D8**: new names for the bands. Default built: PIN, EXHAUST, ACCEL, FLIP stay, each with its tap definition.
- **R-D1**: plain name or the trade's term on the face. Default built: plain name, the term on a tap.
- **R-W12**: the Greek map's kept pins now read "Saved pin", so they are not taken for the PIN band or the Close magnet.

## The first read, December 20, 2026 (kept for the record)

Written before the change above. Where the two differ, the sections above are right.

### Corrections, 2026-12-20 (after an independent trace and a grader's check)

The first version of this page, below, was a quick read and has errors. Where they differ, this section and
`docs/review-2026-12-20/plan-signals-shared.md` (R-X1) are right.

1. **Wrong: "Models, Today view: every expiry within 2 days; Week view: within 7 days."** For SPX, the Today and
   Week views take their ceiling, floor and turning point from the Signals map through `server/sharedLevels.ts`
   (`server/models.ts:1194-1195`). The model's own count is a fallback and is tagged as such. A shared source
   already exists.
2. **Wrong: "Chart, pivot magnets: the SPY chain."** They use the ticker's own chain, expiries within 45 days. The
   SPY chain is used only by the pivot chart on Models. (Since December 28, 2026: S&P 500 options on SPX and SPY's on SPY, `server/pivotLevels.ts`.)
3. **The magnet.** "30 points away" on Signals is the after-close state: the close against the pin saved at
   3:30 PM. Models, when closed, shows the map as read when the page was opened, possibly for the next session's
   expiry. It is not a kept morning read. One definition, two read times; to confirm with an after-close payload.
4. **The bigger finding: "floor" and "ceiling" are three calculations, not three sets of expiries.**
   - Signals, and Models Today and Week on SPX: the largest positive net strike on each side of the price.
   - The Chart banner, the pivot magnets and the Signals scan: the most call gamma above and the most put gamma
     below, over 45 days.
   - The Workspace GEX heatmap, the Chart gamma map and the Regime exposure map: below the price, the strike with
     the most negative total. `shared/levelGlossary.ts` calls this the opposite kind of level to the Signals floor.
5. **So proposal step 2 below ("four level names, everywhere") cannot be done by renaming.** What "floor" and
   "ceiling" are is the owner's decision. Until then the level book carries a definition id with each level and
   renames nothing.
6. **Not traced, now traced:** the Chart's per-ticker levels (the ticker's own chain, 0 to 45 days), the Workspace
   level bands (one expiry; "PIN" there is whichever band centre is within 0.05% of the price, so it sits at the
   price by construction and is not the map's pin), and the GEX sniper board (a price chart fixed at one day of
   5-minute candles, two GEX heatmaps and the 0DTE Greek map). Citations are in the plan file.
7. **The Greek map's labels** ("MOPEX", "lower vomma", "T2 down") are saved levels, and with no saved file the
   server returns eleven fixed prices (`server/heatseekerLevels.ts:28-40`).

---


Read from the code on 2026-12-20 with the live site down. Nothing here was checked against a live payload. Rows
marked "not traced" still need reading.

### The short answer

The tabs do not disagree by accident. Each panel adds up a different set of expiries, on purpose
(`shared/levelScope.ts` says so in its first lines), and one block on Models shows a read kept from the morning.
The reader is not told this on the face of any card: the one-line scope note sits in Details. So the same word
carries different numbers with nothing on screen to say why. That is the owner's complaint, and it is fair.

### The sets in use

| Where it shows | Expiries added up | Source | Names it uses |
| --- | --- | --- | --- |
| Signals, Today card and level list | Nearest expiry only | `shared/odteMap.ts` | ceiling, floor, turning point, pin |
| Signals, Into the close | Today's expiry; the pin within 1.5% of the price | `shared/intoClose.ts` (the map's `landmarks.pin`) | magnet |
| Models, "Pre-market map kept at" | Nearest expiry, as read before the open and kept | `shared/openingRead.ts` (`premarket.levels`) | ceiling, floor, turning point, magnet |
| Models, Today view | Every expiry within 2 days | `server/models.ts` (`DTE_MAX`), `shared/levelScope.ts` | faster above, shelf below, ceiling, floor |
| Models, Week view | Within 7 days | same | same |
| Models, Month view | Within 45 days | same | same |
| Models, 3M view | Within 100 days | same | same |
| Models, Game plan card | The view's own levels, plus Heatseeker's call wall and put wall for the view's expiry, plus Outlook's max pain | `shared/gamePlan.ts` | hold line, floor, ceiling, call wall, put wall, expected |
| Models, Pivot projection | S&P 500 options on SPX, SPY's on SPY, expiries within 45 days | `server/pivotLevels.ts`, `shared/pivotFace.ts` | 45-day floor, 45-day ceiling, 45-day turning point |
| Chart, pivot magnets | The ticker's own options, expiries within 45 days | `server/tickerAlpha.ts` | 45-day floor, 45-day ceiling, 45-day turning point |
| Heatseeker, strike table | One chosen expiry | Heatseeker | calming above, turning point, swing below |
| Regime, exposure map | The 12 nearest expiries, strikes within 15% of the price | `server/thermalHeatmap.ts` | call wall, put wall, flip (ceiling, floor, turning point in pull request #366) |
| Edge Lab, key levels | SPY, every expiry out to 45 days | Edge Lab brief (as its own note on the page says) | ceiling above, floor below, turning point |
| Chart, a ticker's floor, turning point, ceiling, max pain | Not traced | | |
| Workspace, level bands and the pin | Not traced | | |
| Workspace, GEX sniper | Not traced | | |
| Outlook, nearest levels | Chart levels from past daily bars (pivots, prior-day high and low); option levels are a separate list | Outlook | resistance, pivot, support |

### What this explains in the owner's review

- **Magnet 7,000 on Signals, 6,975 on Models (R-S2).** Signals shows the live pin. Models' block looks like the
  morning's kept read. One definition, two read times, no time shown beside either. To confirm with a payload.
- **"Why a 45-day floor and ceiling?" (R-C6).** The pivot magnets take their walls from the 45-day SPY snapshot,
  and the label says 45-day without saying why. Since December 28, 2026 the Models pivot card counts S&P 500 options on
  SPX and SPY's on SPY (`server/pivotLevels.ts`); Chart's magnets use each ticker's own chain.
- **Game plan levels against the bands and the Models levels (R-W15, R-M8, R-M11).** The Game plan card mixes
  three sources on one card: the view's own ceiling and floor, Heatseeker's walls for one expiry, and Outlook's
  max pain. "Floor" and "put wall" are two different numbers from two different sets, side by side.
- **Outlook's nearest levels (R-O1).** They are chart levels from past bars, a different kind of level from the
  option levels on every other tab.
- **The same word for different things.** `odteMap.ts` has both a pin (Signals calls it the magnet) and a "magnet
  below" (the largest positive strike under the price, shown elsewhere as the floor).

### Proposal: one level sheet

The owner asked for one calculation and also for levels by horizon (same day, week, month, year). Both are met by
keeping the horizon sets and making them one named sheet that every tab reads.

1. **Four sets, one name each:** Today (nearest expiry), Week (within 7 days), Month (within 45), Quarter (within
   100). A Year set is new work.
2. **Four level names, everywhere:** ceiling, floor, turning point, pin. "Magnet", "call wall", "put wall",
   "shelf", "faster above", "calming above" and "swing below" become one of the four or leave the face of the card.
3. **Every level block shows its set and its read time as a chip:** "Today · read 3:10 PM ET". A kept morning read
   says "Morning read · 9:20 AM ET" and never sits beside a live one without that chip.
4. **Every tab leads with the Today set.** Other sets appear only under their own name.
5. **Panels on their own basis move to the sheet or say so on their face:** the exposure map (12 expiries), Edge
   Lab (SPY to 45 days), the pivot projection (SPY to 45 days). (Since December 28, 2026: S&P 500 options on SPX and SPY's on SPY, `server/pivotLevels.ts`.)
6. **Chart levels from past bars** (pivots, prior-day high and low) keep their own names and are never called
   floor or ceiling.

Steps 2 and 3 are wording and layout and can be proven by tests without the live site. Steps 4 and 5 change which
numbers show and need a live look before and after.
