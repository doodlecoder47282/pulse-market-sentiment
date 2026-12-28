# Where each tab's levels come from (R-X1)

## Corrections, 2026-12-20 (after an independent trace and a grader's check)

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

## The short answer

The tabs do not disagree by accident. Each panel adds up a different set of expiries, on purpose
(`shared/levelScope.ts` says so in its first lines), and one block on Models shows a read kept from the morning.
The reader is not told this on the face of any card: the one-line scope note sits in Details. So the same word
carries different numbers with nothing on screen to say why. That is the owner's complaint, and it is fair.

## The sets in use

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

## What this explains in the owner's review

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

## Proposal: one level sheet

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
