# Where each tab's levels come from (R-X1)

Owner review, December 20, 2026: "One level, one name, one number on every tab, or the basis named beside it."

Read from the code on December 21, 2026, with the live site down. Nothing here was checked against a live payload.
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
| `pin-near-price` | Pin level | Largest positive net strike within 1.5% of the price | `shared/odteMap.ts` (`pin`) |
| `call-side-above` | Heaviest call strike | Most call gamma at or above the price; puts are not set against it | `server/gammaProfile.ts` `gexByStrikeFromChain` (`callWall`) |
| `put-side-below` | Heaviest put strike | Most put gamma below the price; calls are not set against it | same (`putWall`) |
| `max-pain` | Max pain | Strike where every expiry within 45 days, counted together, pays out least | `server/tickerAlpha.ts` (open interest pooled across expiries) |
| `max-pain-expiry` | Expiry max pain | Strike where one expiry's options pay out least | Outlook's expiry read (`/api/chain-audit`), which the Game plan reads too |
| `map-calming-above` | Calming above | Largest positive net strike at or above the price, wider strike window | `server/heatseeker.ts` (`totals.callWall`); `server/thermalHeatmap.ts` (`callWall`) |
| `map-swing-below` | Swing below | Most negative net strike at or below the price. The opposite of a floor | `server/heatseeker.ts` (`totals.putWall`); `server/thermalHeatmap.ts` (`putWall`) |
| `band-pin`, `band-exhaust`, `band-accel`, `band-flip` | PIN, EXHAUST, ACCEL, FLIP band | Weighted centre of a scored cluster of strikes (hedging size 45, volume 25, open interest 15, time decay 15) | `server/heatseeker.ts` `pivotBands` |
| `stacked-readings` | Stacked level | Price where three or more separate readings land within half a percent | `server/pivotProjection.ts` (tier "magnet") |
| `saved-pin` | Saved pin | A pin-kind level kept on the Greek map; eleven fixed prices when no file is saved | `server/heatseekerLevels.ts` |
| `strongest-calming`, `strongest-swing` | Strongest calming strike, Strongest swing strike | Largest positive, and largest negative, total on the nearest expiry, on either side of the price | `shared/levelAlerts.ts` |
| `off-exchange` | Off-exchange level | Price where sampled off-exchange dollars added up most | `shared/offExchange.ts` |

Safe default until owner decision R-D7: only the calming kind is called "floor" or "ceiling", as the Signals card and
the glossary already use the words.

## The sets

Labels are in `shared/levelPlainName.ts` (`LEVEL_SETS`). The chip beside a group of levels reads
"Session set · 9:35 AM ET, Dec 21, 2026": the set, then when the option data behind it was produced.

| Set | Expiries counted | When it is taken | Served by |
| --- | --- | --- | --- |
| Session set | The nearest expiry only | Read every minute in the session; kept while the option data is unchanged (`server/odteMapHold.ts`) | `server/sharedLevels.ts` `sharedLevels("$SPX", "today")`, the map `/api/odte/map` serves |
| Week set | The week's last expiry only | Same | `sharedLevels("$SPX", "week")`, `/api/odte/map?expiry=week` |
| 45-day set | Every expiry within 45 days, the ticker's own chain (SPY: the desk snapshot) | A ticker's read is kept up to 5 minutes, SPY's up to 1 minute | `/api/gamma-levels` |
| Single-expiry set | One expiry (the nearest unsettled, or the one picked), strikes within 5% to 10% of the price | Worked out on every read: every 5 seconds in the session, every 5 minutes when closed | `/api/heatseeker` |
| 12-expiry set | Up to 12 expiries, strikes within 15% of the price | Worked out on every read | `/api/heatmap/thermal` (not in the book yet, see below) |
| Off-exchange sample | Sampled off-exchange trades, last 30 days | Added to on each quote read | `/api/offexchange/levels` |

## Every level each tab shows

Verdict: **SAME** (same calculation and set: must show one number), **DIFFERENT** (a different measure: must carry a
different name or set chip), **DEFECT** (confirmed and still open, with the change that closes it).

| Tab, card | Name on the face | Calculation | Set (expiries, time) | Function | Verdict |
| --- | --- | --- | --- | --- | --- |
| Signals, Today | Ceiling, Floor, Turning point, Pin level | `net-calming-above`, `net-calming-below`, `net-zero`, `pin-near-price` | Session | `composeOdteMap` via `/api/odte/map` | SAME as the book. Chip added |
| Signals, Today, Details: this week's levels | Ceiling, Floor, Turning point | same three | Week | `/api/odte/map?expiry=week` | SAME as the book's Week set |
| Signals, Into the close | Magnet | `pin-near-price` | Session. Live from 60 minutes before the close; after the close it is the row saved 30 minutes before the close | `shared/intoClose.ts`, map `landmarks.pin` | DEFECT (name): one calculation under "Pin level" and "Magnet". Open |
| Signals, Scan | call wall, gamma flip, put wall | `call-side-above`, `net-zero`, `put-side-below` | 45-day | `server/tickerScan.ts` | DEFECT (name): the Chart banner's numbers under a third name. Open |
| Models, Today view, S&P 500 | CEILING, FLOOR, turning point | `net-calming-*`, `net-zero` | Session. From 9:35 AM ET the view draws the opening re-read's levels, locked at 10:00 AM ET, while Signals keeps reading the map every minute | `server/models.ts` reads `sharedLevels("$SPX", "today")`; the browser lays the opening re-read over it | Same calculation, the re-read's time from 9:35 AM ET: two reads, so two numbers are possible and each needs its time |
| Models, Week view, S&P 500 | CEILING, FLOOR, turning point | same | Week | `sharedLevels("$SPX", "week")` | SAME as the Signals week levels |
| Models, views when the map names none | CEILING or FLOOR · MODEL'S OWN COUNT | `call-side-above`, `put-side-below` | Expiries within 2 days (daily) or 7 (weekly) | `server/models.ts` `extractLevels` | DIFFERENT, tagged. DEFECT (name): a call-side count carries "ceiling". Open |
| Models, Month and 3M views | CEILING, FLOOR and the model's other levels | the model's own | Within 45 and 100 days | `server/models.ts` | DIFFERENT. Not in the book yet |
| Models, Opening re-read | Ceiling, Floor, Turning point, Magnet | `net-calming-*`, `net-zero`, `pin-near-price` | Session. After 9:35 AM ET the kept re-read; before it and when closed, the map as read within the last minute | `server/openingRead.ts` | SAME numbers. DEFECT (name): "Magnet" for the pin level. Open |
| Models, Game plan | hold line, ceiling, floor; call wall, put wall; max pain | view levels; `map-calming-above`, `map-swing-below`; max pain of one expiry | Three sources on one card: the view's set, Heatseeker's single-expiry map, Outlook's read to 60 days | `server/gamePlan.ts` | DEFECT (name): Heatseeker's pair under "call wall" and "put wall"; no chip per source. Open |
| Chart, level banner | Ceiling, Turning point, Floor, Max pain | `call-side-above`, `net-zero`, `put-side-below`, `max-pain` | 45-day | `/api/gamma-levels` | DEFECT (name): a call-side and put-side count carry "ceiling" and "floor". Chip added, so the basis is now named beside them. Rename open |
| Chart, pivot magnets | 45-day ceiling, 45-day floor, 45-day turning point | same as the banner | 45-day | `server/pivotProjection.ts` | SAME numbers as the banner. DEFECT (name): a second name. Open |
| Workspace, level bands | PIN, EXHAUST, ACCEL, FLIP | `band-*` | Single-expiry set | `server/heatseeker.ts` `pivotBands` | DIFFERENT. Chip added; the card says when it was read and how often bands are worked out (R-W13) |
| Heatseeker, map header | Calming above, Turning point, Swing below | `map-calming-above`, `net-zero`, `map-swing-below` | Single-expiry set. On the Session or Week set's own expiry it shows that set's turning point | `/api/heatseeker` | DIFFERENT from Ceiling and Floor, named so |
| Models, Game plan tiles and ladder | Ceiling, Floor (no tag) | `net-calming-*` when the view took them from the map; else `call-side-above`, `put-side-below` (the model's own count) | The view's | `shared/gamePlan.ts` `rungName` | DEFECT (name): the fallback count is printed as plain Ceiling and Floor, so the plan can show a floor while Signals says none within 2%. Open |
| Models, Game plan expiry line; Outlook, expiries | max pain | `max-pain-expiry` | One expiry | `/api/chain-audit` | DIFFERENT measure from the Chart banner's pooled max pain under one name. Open |
| Models, pivot projection | 45-day ceiling, floor, turning point | `call-side-above`, `put-side-below`, `net-zero` | SPY's 45-day set, multiplied to S&P 500 points by the paired price ratio read at that moment | `server/routes.ts` (pivot projection) | DEFECT (name). Open |
| Trade Desk, gamma fields | Call Wall, Put Wall (tooltip: FLOOR), Zero Gamma | `call-side-above`, `put-side-below`, `net-zero` | SPY, the desk snapshot (45 days) | the snapshot | DEFECT (name): the Chart banner's SPY numbers under other names. Open |
| Heatseeker, Killbox | Call wall, put wall, flip | `map-calming-above`, `map-swing-below`, `net-zero` | Its own expiry | `/api/killbox/forward` | DEFECT (name). Open |
| Chart, pivot magnets, stacked tier | magnet, key level | `stacked-readings` | Past bars and the 45-day set | `server/pivotProjection.ts` | DEFECT (name): "magnet" here is not the close magnet. Open |
| Level alerts | Ceiling, Floor, Turning point; Magnet; Call wall, Put wall | Session set's three; `pin-near-price`; `strongest-calming`, `strongest-swing` | Session | `shared/levelAlerts.ts` | Three agree. DEFECT (name) on Magnet and on the wall pair. Open |
| Workspace, 0DTE Greek map | Pin 1 to 3, Upside pivot, Downside pivot | `saved-pin` and saved levels | Saved, not read from the chain | `shared/levelPlainName.ts` `plainLevelNames` | DEFECT (name): "Pin" beside the PIN band and the Pin level. Open, the owner's word (R-W12) |
| Workspace, All levels near price (its own panel) | the book's names | every calculation the book holds | each set under its own chip | `/api/level-book` | SAME as the book by construction (R-W15) |
| Workspace, GEX heatmap | ceiling, floor, turning point | `map-calming-above`, `map-swing-below`, `net-zero` | 12-expiry set | `/api/heatmap/thermal?dte=45` | DEFECT (name): the most negative strike is called "floor". Open |
| Regime, exposure map | call wall, put wall, flip | same as the GEX heatmap | 12-expiry set (60 days asked) | `/api/heatmap/thermal` | DEFECT (name): a second name. Open |
| Edge Lab, key levels | ceiling above, floor below, turning point | `call-side-above`, `put-side-below`, `net-zero` | SPY, 45 days | Edge Lab brief | DEFECT (name). Open |
| Outlook, nearest levels | resistance, pivot, support, prior-day high and low | Past daily bars, not options | none | `shared/outlook.ts` | DIFFERENT kind of level. Keeps its own names; never floor or ceiling |

### The reported pairs

- **Close magnet 7,000 on Signals, 6,975 on Models (R-S2).** One calculation (`pin-near-price`), read at two times:
  Signals after the close shows the row saved 30 minutes before the close; Models shows the map as read when the page
  was opened, possibly for the next session's expiry. Not a formula defect. What was missing is the set and the time
  beside each number, and one name. The Today card now carries the chip; the two "Magnet" cards are open rows.
- **Level bands pin 6,974 against the Models levels (R-W13).** A band is called PIN only while the price is within
  0.05% of its centre, so the name follows the price. It is not the map's pin level. The card now says so, with
  the read time and how often the bands are worked out.
- **Game plan up and down levels against the bands (R-W15, R-M8).** Three sources on one card. The 0DTE panel now
  lists every set under its own chip; the card's own wording is an open row.
- **NVDA floor 120, turning point 124, ceiling 130, max pain 140 (R-C3).** The 45-day set, call-side and put-side
  counts. The same numbers as the pivot magnets' "45-day" levels and the Signals scan's walls. The banner now carries
  the 45-day chip; the rename is an open row.
- **Outlook's nearest levels (R-O1).** Chart levels from past bars: a different kind of level, named differently.

## The one source: the level book

- `shared/levelBook.ts`: the shared type (`LevelBook`, `LevelBookSet`, `BookLevel`: value, name, basis, set, the time
  the set was taken), the chip's words (`levelSetChip`), the near-price list (`levelsNearPrice`) and the agreement
  check (`levelConflicts`). Pure; it computes no level.
- `server/levelBook.ts`, `GET /api/level-book?symbol=`: gathers each set through the tab's own function or route
  handler, so the book and a tab cannot hold two numbers for one level. A set that cannot be read is "not read"
  with the reason.
- `client/src/components/levels/LevelSetChip.tsx`: the one chip.

No formula was changed. No confirmed formula defect was found: every reported pair is a different set, a different
read time or a different calculation under a shared word.

## Proof

- `tests/quant/level-book.test.ts`: the naming table (one name per calculation; only the calming kind is a floor or
  ceiling), the chip in every state, the book's shape, the agreement check on each kind of disagreement including the
  owner's 7,000 and 6,975, every row of `shared/levelFaces.ts` against the code, R-W13 and R-W15.
- `tests/ux/level-agreement.mjs`, run on the sample edition in CI: reads `/api/level-book` and each tab's own reply
  (the option map, the Models views, the opening re-read, the Game plan, Heatseeker, the SPY banner). One set, one
  read time and two numbers is a FAIL. Two reads of one calculation are printed with both times. It reads replies,
  not pixels, and it does not cover the tabs that are not in the book yet.

## Open rows, each with the exact change

Listed in `shared/levelFaces.ts` (`status: "open"`), twenty-one rows. They are open because another branch is editing the
file, or the Models board files are off limits while pull request #382 is open, or the name is the owner's decision.

Not in the book yet: the 12-expiry set (the GEX heatmap asks 45 days and Regime 60, so one served number needs
that choice made first), the Models Month and 3M views, and Edge Lab's read.

## Owner decisions this leaves

- **R-D7**: may a call-side or put-side count be called "ceiling" or "floor"? Default built: no.
- **R-D8**: new names for the bands. Default built: PIN, EXHAUST, ACCEL, FLIP stay, each with its tap definition.
- **"Magnet"**: keep the owner's word on Into the close beside "pin level", or one word everywhere. Default built:
  the table's name is "Pin level"; the "Magnet" cards are open rows.
- **"Pin" on the Greek map** (R-W12): the owner asked for it; it now sits beside the PIN band and the Pin level.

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
   SPY chain is used only by the pivot chart on Models.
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
| Models, Pivot projection; Chart, pivot magnets | The SPY chain, expiries within 45 days | the desk's main gamma snapshot (`shared/levelScope.ts`, "pivotProjection") | 45-day floor, 45-day ceiling, 45-day turning point |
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
  and the label says 45-day without saying why.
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
   Lab (SPY to 45 days), the pivot projection (SPY to 45 days).
6. **Chart levels from past bars** (pivots, prior-day high and low) keep their own names and are never called
   floor or ceiling.

Steps 2 and 3 are wording and layout and can be proven by tests without the live site. Steps 4 and 5 change which
numbers show and need a live look before and after.
