# Independent grade of the four plan files (owner review of 2026-12-20)

Graded 2026-12-20 against `/home/claude/pulse-market-sentiment`, branch `docs/owner-review-2026-12-20`. Read-only:
nothing in the repository was changed. Paths are relative to the repository root. "#384 branch" and similar mean
`origin/feat/flow-contracts-structures` (#384), `origin/feat/models-horizon-boards` (#382),
`origin/feat/copy-image-cards` (#383), `origin/feat/hmdi-wide-screens` (#380) and local `feat/thermal-map-restyle`
(#366), read with `git show` and `git diff origin/main...`. Nothing was seen live.

Counts: the four files cover the 59 original items and add 18 new ones (R-S8 to R-S11, R-C18 to R-C21, R-W16 to
R-W21, R-O6, R-O7, R-M12, R-M13): 77 in all.

The three findings that matter most, before the detail:

1. The four plans do not agree on what "floor" is. The Signals/shared plan bans the name on a most-negative strike;
   the Chart plan (R-C19) proposes to make exactly that strike the Chart tab's one floor. Filed as written, the plan
   set rebuilds the owner's main complaint.
2. The investigators could not read #384. It already builds an every-expiry scan, long-dated buckets and
   calendar, diagonal and roll pairing. Three plans each design that work again, three different ways.
3. One headline claim in the Workspace plan is contradicted by the deploy guide: the saved-levels file is very
   likely on the Railway volume, not wiped on deploy.

---

## 1. Code claims

Verdicts: TRUE, PARTLY (what is off), FALSE. Every line below was opened.

### plan-signals-shared.md

| # | Claim | Verdict |
| --- | --- | --- |
| (b) | "Floor and ceiling are three different calculations" (`shared/odteMap.ts:221-222`, `server/gammaProfile.ts:801-802`, `server/thermalHeatmap.ts:293-294`, `shared/levelGlossary.ts:60`) | PARTLY. The substance is TRUE: largest positive net strike each side (`shared/odteMap.ts:221-222`); most call gamma at or above and most put gamma below, not netted (`server/gammaProfile.ts:795-796`); largest positive total at or above and most negative total at or below (`server/thermalHeatmap.ts:293-294`); the glossary sentence is at `shared/levelGlossary.ts:60`. The gammaProfile line numbers are wrong: 801-802 is the expiry-key filter; the walls are 795-796 and the turning point 798, not 804. The Chart plan cites 795-796 correctly. The claim also undercounts: the put-side "model's own count" floor on Models is a named fourth use (`shared/levelGlossary.ts:57-58`). |
| (c) | "`server/sharedLevels.ts` already feeds Models' SPX Today and Week levels from the Signals map" (`server/models.ts:1188-1195`) | TRUE. `server/sharedLevels.ts:1-7,34-46`; `server/models.ts:1188-1195` reads `sharedLevels("$SPX", "today" or "week")` for the `^GSPC` view only. This corrects two rows of `docs/LEVEL_SOURCES.md`. |
| (e) | "The level bands' PIN is whichever band centre is within 0.05% of the price" (cited `server/heatseeker.ts:559-565`) | TRUE. Side "at" when the centre is within 0.05% (`server/heatseeker.ts:560`); role "pin" only if the strike is not at the turning point and net gamma is not negative (`:564-566`). Lines are 560-566, close to the cite. |
| (h) | "Flow alerts are built in the browser with fixed thresholds and stamped at the first poll" | PARTLY. Built in the browser from a `?dte=7` chain: TRUE (`client/src/components/FlowAlertsPanel.tsx:304-306`). Fixed thresholds 2,000, 0.2 and 10,000: TRUE (`:97`, `:115`, `:131`, stated on the face at `:497-499`). "Stamped with the first poll's time" is loose: the stamp is the chain's own data time, not the poll's (`:59-63`), and a standing alert keeps its first stamp unless severity rises (`shared/flowAlerts.ts:40`). The effect the owner saw (one time on every row) follows either way. The Workspace plan words this correctly. |
| S-5 | Finding 4: the closed state prints "magnet X · N points away" against the magnet saved before the close (`shared/intoClose.ts:245`); Models then shows the map as read now, held 60 s (`server/openingRead.ts:216-223`), titled "Pre-market map" (`shared/openingRead.ts:502-506`) | TRUE. `shared/intoClose.ts:245`; `server/openingRead.ts:198,216-223`; `shared/openingRead.ts:500-504`. This overturns the fix list's first read of R-S2 and is the best single piece of tracing in the file. |
| S-6 | Finding 6: "long-dated flow is not looked at at all"; the whale scan pulls only the gate's window and the any-DTE scanner rides the same pull (`server/flowAlertEngine.ts:388-393`, `:405`, `:783`) | TRUE on `main` (`server/flowAlertEngine.ts:393,405,770,783`; `server/uoaScanner.ts:93-94`). Out of date the day #384 merges: see section 4. |
| S-7 | "`shared/levelSheet.ts` is taken" | TRUE (`shared/levelSheet.ts:1-8`). |
| S-8 | The scope note is mounted on five panels only | TRUE (`OdteMapCard.tsx:140`, `ChainAudit.tsx:511`, `ModelsPanel.tsx:2065`, `TodayCard.tsx:488`, `models/PivotProjection.tsx:206`). |
| S-9 | Whale table: "W / L", "win%", "burn" header; unscored when the entry ask or exit bid is missing; burn = peak at least +50% and ended at or below zero | TRUE (`client/src/components/WhaleFlowPanel.tsx:875-878`; `server/whaleScoreboard.ts:52-54,107`; pinned by `tests/quant/whale-words.test.ts:37,45,49-50`). |
| S-10 | The Signals scan prints "call wall / gamma flip / put wall" under "gamma (45 DTE)" | TRUE (`client/src/components/TickerScanCard.tsx:147-151`; mounted at `client/src/pages/dashboard.tsx:913`). |

### plan-chart.md

| # | Claim | Verdict |
| --- | --- | --- |
| (a) | "Latest alerts keeps every whale alert from the last 7 days with no expiry check" | TRUE. `shared/activeFlowAssemble.ts:84-86` filters on `detectedAt >= cutoff` only; the whale rows do test expiry (`:62`, `:104`); `WINDOW_DAYS = 7` (`shared/activeFlow.ts:26`). I ran the investigator's scratch test (`/tmp/review-plan/scratch/c7.test.ts`): it prints `alerts: ['2026-12-14'] rows: ['2026-12-16']` with the clock at Dec 16, which is what the owner described. Still true on the #384 branch (same filter at line 91 there). |
| (i) | "The SEC contact counts as not set unless it contains an @" | TRUE. `server/secEdgar.ts:55-59`; the reason text says "neither ... is set" in every case (`:274`), so a value without an email is reported wrongly. |
| C-3 | The banner prints the chart's time frame ("NVDA · 1D") while the server ignores `tf` | TRUE. `client/src/components/GammaContextBanner.tsx:153-155`; the query sends `tf` (`client/src/components/useChartData.ts:76-78`) and `server/routes.ts:1307-1367` never reads it. |
| C-4 | No scored headline returns exactly 0; a lean needs 25, "hand-set, with no record behind it"; the divisor counts every headline | TRUE. `server/outlookVerdictMath.ts:82-83,91-92`; `server/tickerAlpha.ts:535-543` (weight added for every event, direction 0 for unscored); chatter halved under 20 posts (`:549`). |
| C-5 | The cone's middle line is today's price (`q50: spot`) | TRUE (`server/tickerConeMath.ts:281`). |
| C-18 | Two separate leans on one tab; the older card still prints its direction in the largest type | TRUE (`client/src/components/TickerOutlookCard.tsx:413-419`; `shared/tickerLean.ts:25-29`; the demotion note at `client/src/components/chart/ChartPriceCard.tsx:308-311`). |
| C-19 | The read, the lean's gamma vote and the priced-range card take ceiling and floor from the thermal map, the banner from `gexByStrikeFromChain` | TRUE (`server/tickerLean.ts:224-225`; `client/src/components/TickerRangeCard.tsx:93`; `server/gammaProfile.ts:795-796`). The finding is right. The fix built on it is the problem: see section 3. |
| C-15 | Stored contracts pass `spot: NaN` to the chart | TRUE, at `client/src/components/panels/ContractChartPanel.tsx:113` (the plan omits the `panels/` folder). |
| C-6 | "45-day" was put in the name on purpose | TRUE (`shared/pivotNames.ts:22-27`). |

### plan-workspace.md

| # | Claim | Verdict |
| --- | --- | --- |
| (d) | "The Greek map's labels are eleven hard-coded prices" (`server/heatseekerLevels.ts:28-56`) | TRUE for the code: eleven defaults with fixed prices (`server/heatseekerLevels.ts:28-40`), returned whenever the file is missing or unreadable (`:46-56`, and the sync reader `:60-69`). The label set matches what the owner read out. |
| W-d2 | "The file lives at `data/` under the app folder, not on the Railway volume, so a deploy removes it and the defaults come back" | FALSE as stated, or at best unproven. The file is `<cwd>/data/heatseeker-levels.json` (`server/heatseekerLevels.ts:10`). The deploy guide mounts the volume at `/app/data` (`RAILWAY-DEPLOY.md:35`), and `server/dbPath.ts:39-41` confirms the app runs from `/app` with the volume at `/app/data`. So the file is on the volume and survives a deploy. The defaults would show only if the owner never saved a level set, or the file was lost. The fix (no file, no levels) is still right; the stated mechanism is not. |
| (e) | PIN band rule (cited `server/heatseeker.ts:563-567`) | TRUE (`:560,564-566`). |
| W-2 | The card states a $25K rule the code does not apply; LEAPS and QTLY pills cannot fill past 90 days | TRUE. `client/src/components/UnusualFlowPanel.tsx:1044,1052,1256` and a fourth place the plan missed, `:482`; no such gate in `server/schwabFlow.ts:84-147`; `maxDte` default 90 (`:87`); pills at `UnusualFlowPanel.tsx:112-113`. |
| W-11 | The Workspace price chart is fixed at 1D and 5-minute bars | TRUE (`client/src/workspace/panels/PriceChartPanel.tsx:20`). |
| W-7 | Panels are only pushed down, nothing is pulled up; a new panel takes the first free spot or the bottom; tests pin it | TRUE (`shared/workspaceLayout.ts:11-13,79-85,128-138`; `tests/quant/workspace-layout.test.ts:59,80,201`). |
| W-1 | There is no minimise on a Workspace panel | TRUE (no such control in `client/src/workspace/Workspace.tsx`; boards are one shared table, `server/workspaceBoards.ts:24-35`). |
| W-10 | The breadth bar is two percentage divs in emerald and rose | TRUE (`client/src/components/Mag7Panel.tsx:98-101`). The plan is honest that this does not explain "yellow and red". |
| W-13b | "The Models Today view adds up every expiry within 2 days" (used in R-W13 and R-W15 to explain the difference from the bands) | PARTLY. It repeats the error in `docs/LEVEL_SOURCES.md` that the Signals/shared plan corrects: on the SPX view the ceiling, floor and turning point of Today and Week come from the Signals map (`server/models.ts:1194-1195`). The 2-day sum applies only to the model's other levels and to the fallback. |
| W-11b | Whale timings: 30 s scan, 2 minutes per watch-list name, 20 s server hold, 60 s browser poll | TRUE (`server/flowAlertEngine.ts:87,627-634`; `server/activeFlow.ts:29`; `client/src/components/ActiveFlowSection.tsx:32`). The latency figures are arithmetic on these, as the plan says. |

### plan-outlook-models.md

| # | Claim | Verdict |
| --- | --- | --- |
| (f) | "The week image always draws five weekdays, finished ones as done, and tests pin it" | TRUE. `shared/weekBoard.ts:257-258` (five weekdays), `:322-329` (a closed session is "done" with its bar), `:665` (all five passed to the image); `tests/quant/week-board.test.ts:134,139,258`. Unchanged on the #382 branch (`shared/weekBoard.ts:262,334` there; its test still expects `["done","done","ahead","ahead","ahead"]` at line 135). |
| (g) | "`BANNED_WORDS_RE` would reject buy and sell labels" | TRUE (`shared/gamePlanRules.ts:142`; every Game plan string is gathered for that check at `shared/gamePlan.ts:504-508`). Also TRUE that the no-advice pattern does not match "buy zone" (`tests/quant/no-advice-language.test.ts:15`). The plan under-reports how many other guards exist: see section 3. |
| M-9b | The button always copies the Week board, from any view | TRUE on `main` (`client/src/components/models/WeekImageButton.tsx:1-4,32`). Mounted at `client/src/components/ModelsPanel.tsx:2492`, not 2491. Already changed on #382. |
| M-1 | The Python model is not installed on Railway; the morning model has only seen simulated bars | TRUE (`nixpacks.toml:1-2`; `server/mlServedBand.ts:6-13`). |
| M-4 | ML Lab and the Daily Playbook sit in one closed fold on Models | TRUE (`client/src/pages/dashboard.tsx:783-803`; the fold is asserted at `tests/quant/quick-view.test.ts:36-38`). |
| O-1 | Outlook keeps the nearest two groups each way, groups within 0.1%, and drops option-map levels when the board's option map is not current | TRUE (`shared/outlook.ts:218,220,353-355`). |
| O-5 | The implied-range note is only inside Details | TRUE (`shared/outlook.ts:187`; `client/src/components/outlook/OutlookCards.tsx:318`). |
| M-10b | Personal-edition zones already exist on the 0DTE map | TRUE (`shared/odteMap.ts:289-293`). |
| M-5 | "Historical reactions (90d)" tests today's level against past closes, and saves nothing | TRUE (`server/pivotProjection.ts:222-242`). |
| M-8b | "The view's own turning point, ceiling and floor (from `/api/models`, expiries within 2, 7, 45 or 100 days by view)" | PARTLY. Same slip as the Workspace plan: wrong for SPX Today and Week (`server/models.ts:1194-1195`). The plan even cites the scope text that says so. |

**Summary of section 1.** 40 claims opened. One is FALSE as stated (the volume claim), six are PARTLY, the rest
TRUE. Line numbers are within a line or two except the gammaProfile cite. No fabricated file or function was found.
Every existing test file the plans name exists; I checked all 45.

---

## 2. Coverage

Transcript read paragraph by paragraph against the 59 items and the 18 added ones.

### Requests or complaints no item covers

| # | Owner's words | What is missing |
| --- | --- | --- |
| U1 | "this entire terminal is obviously quality enhanced. This needs to be something different, never done before ... something that's gonna give the user a chemistry, flame in their brain ... that counts on for every tab" | No cross-tab item for the look. "Visually appealing" is said about two dozen times; the plans answer it card by card (R-C17, R-M11, R-O2) with no one design standard, no reference board and no acceptance test for "looks like a finished product". Needs its own id (for example R-X5) tied to the approved glass look and #366. |
| U2 | On the Chart cone: "not ML, and I'm very confused on why we don't have that LLM or ML installed already to make a more defined outlook" | The fix list files this under R-D3 "(R-C4, R-M1)". The Chart plan dismisses it in one clause of R-C4 ("a model forecast is allowed on Models only") and no item's "Owner's point" carries it. The owner asked for it on a ticker's outlook. It needs a stated answer: either the owner widens the 2026-12-20 rule to Chart, or the ticker forecast lives on Models (the stock projection) and the Chart card links to it. |
| U3 | "If someone's going on here for a ticker, they should be able to see levels for the date that they want" | R-C6 gives four fixed horizons. Nobody proposes levels for a chosen expiry on a ticker, though Heatseeker already works one chosen expiry at a time. |
| U4 | "that's something we could even be tracking for months at a time and then conducting that within our models analysis" | R-S6 says feeding long-dated flow into Models is "a later step". No Models item receives it. |
| U5 | "this one actually is updated. Is this updated to December 13th?" (the level card with put wall, floor, expect, ceiling, call wall) | A card dated Dec 13 on Dec 16. No item asks whether that card was stale. R-M11 could not even find the card (see U6). |
| U6 | "Has the put wall 600, the floor 6951, expect 6974, the ceiling 7000, the call wall 79" | The Models investigator did not find this card on `main` and guessed it was in #382. I searched the #382 branch for a level named "expect" or "expected" in `shared/horizonBoard.ts`, `shared/weekBoard.ts`, `shared/shareChart.ts`, `shared/gamePlan.ts` and `shared/periodRead.ts` and did not find it either. The card the owner liked is still unidentified. It may be a Discord card or a pasted image. Ask him. |
| U7 | "How often should they be updated or even calculated out? ... that's what you're gonna have to figure out for us" (level bands) | R-W13 reports the present cadence (every 5 s). It gives no recommendation on what the cadence or the hold rule should be, which is what he asked for. The Signals map already has a hold rule (`server/sharedLevels.ts:43`); nobody says whether the bands should use one. |
| U8 | "if it's getting hit like 3, 5, 10, 20 times at the same volume and the price is still not there" | Both flow plans count bursts. "At the same volume" (the same size printed again and again) is a different signal and cannot be read from chain totals. Neither plan says so. |

### Items whose "Owner's point" misstates what he said

| Item | Problem |
| --- | --- |
| R-M9 | Leaves out the end of his sentence: "we can't be showing Monday or Tuesday. It is Wednesday, so that's fine." He accepts Wednesday's card on Wednesday night. The proposed test ("a Wednesday-night fixture yields two ahead cards and a three-entry week-so-far strip") drops Wednesday as a card and keeps Monday and Tuesday on the picture in a strip, which is the thing he said cannot be shown. The rule needs his one-line confirmation before a test pins it. |
| R-W14 | "Confirm whale alerts are real, since the biggest positions often do not stay open the next day." The transcript is "there's some for SPX, but I think we talked about this self like 1217. I feel like the most biggest positions don't even like open like, you know, the next day". "1217" reads as the Dec 17 expiry. The likelier meaning is that the biggest positions are not next-day contracts, which is his long-dated complaint again. The plan states one reading of a garbled line as fact and builds a "held the next day" check on it. Mark it uncertain. |
| R-W16 | "said we may have an opinion" about adding boards. "You are allowed to have an opinion on it" follows the remark about user accounts and logins, not boards. |
| R-O5 | Filed as a complaint. He only observed "I believe this is all just calculated out through options". Low value; fine as a one-line wording change, not a finding. |
| R-C1 (fix list) | "List every time frame." He withdrew it in the same breath ("Actually, we do have the thing, so never mind"). The Chart plan caught this; the fix list still carries it as NEW. |
| R-S1, R-S2 (fix list) | The Signals/shared plan shows the fix list's cause for R-S2 is wrong (not a kept morning read) and that "30 points away" was the after-close state. The fix list text must be corrected, not only the plan. |
| R-W1, R-W12, R-W13, R-C13 (fix list) | Each is corrected in its plan (no panel minimise exists; the labels are saved or seeded levels, not Greeks; "XL" is ACCEL and the band PIN is not the map's pin; the dates are sessions, not expiries). The fix list still states the old reading. |

---

## 3. Conflicts

### 3.1 The one level sheet: who gets the names "floor" and "ceiling"

| Plan | Ceiling | Floor | Source of truth it proposes |
| --- | --- | --- | --- |
| Signals/shared (level book) | Largest positive net strike above the price (`shared/odteMap.ts:221`). A call-side level may keep the name with the tag "model's own count". | Largest positive net strike below (`shared/odteMap.ts:222`). A put-side level may keep the name with the tag. A most-negative level is "never drawn as floor". | `shared/levelBook.ts` over `server/sharedLevels.ts`, one route `/api/level-book`. Today and Week for SPX only in version 1. |
| Chart (R-C19, R-C17, R-C12) | Largest positive net total at or above, 12 nearest expiries (`server/thermalHeatmap.ts:293`). | The most negative net total at or below (`server/thermalHeatmap.ts:294`): "Pick one rule (net total is the one more cards use)". | One function shared by `/api/gamma-levels` and the thermal endpoint; plus a new per-ticker horizons endpoint (R-C6) with its own test file. |
| Workspace (R-W12, R-W13, R-W18) | Not defined. The Greek map is to mark "ceiling, floor" with no rule named; the heat map "keeps its 45-day basis under its own name". | Same: not defined. The heat map's floor stays the most negative total. | The Today set on the SPX chart "computed on the SPX chain (Heatseeker already reads it)", which is not `sharedLevels`. |
| Outlook/Models (R-M8, R-M10, R-M11, R-O1) | The Game plan's ceiling: the Signals map on SPX Today and Week, the model's own call-side count on Month and 3M. | The Game plan's floor: the Signals map on Today and Week, the put-side count on Month and 3M. R-M10 puts "rule: buy zone" on it in every view. | Reads the level sheet; adds chips. |

What this means:

- **R-C19 contradicts the level book head on.** It would make the Chart tab's single "floor" the strike the
  terminal's own glossary calls "the opposite kind" (`shared/levelGlossary.ts:60`). `main` already does this on the
  gamma map and the priced-range card (`client/src/components/TickerHeatmapCard.tsx:32,167`;
  `client/src/components/TickerRangeCard.tsx:93`), pinned by `tests/quant/ticker-heatmap.test.ts:36`. R-C17 would
  then put an amber "nearest level: floor" marker on it, and R-C12 would print "floor 120 below" in step 2 of the read.
- **The level book is itself inconsistent on the put-side floor.** A strike chosen for the most put gamma
  (`server/gammaProfile.ts:796`) is put-dominated, the same kind as the most-negative strike, yet the book lets it
  keep the name "floor" with a tag while banning the name on the thermal one. Either both keep it or neither does.
- **R-M10's "floor = rule: buy zone" lands on two different kinds of level.** On Today and Week it is the calming
  level. On Month and 3M it is the put-side count. The rule ("dealers long gamma, floor holds") is argued for the
  first kind only. The plan does not separate them.
- **Two owners for per-ticker horizon levels.** The level book says Today and Week for single tickers are "not
  offered in v1". R-C6 builds a four-row Today, Week, Month, Quarter table for any ticker from a new endpoint and a
  new test (`level-horizons.test.ts`). R-O7 then uses the same four words for bar-level groups (day, week and month
  pivots, prior-year high), which the sheet's own step 6 says must never share names with option levels.
- **The level bands get two sets of new names.** Signals/shared: PIN becomes "band at the price". Workspace: "at
  price", EXHAUST becomes "upside pivot" and "downside pivot", ACCEL "fast zone", FLIP "turning point". The book
  allows four names on a face. "Pivot" already means floor-trader pivots on Outlook and Chart, and Models already
  has `upsidePivot` and `downsidePivot` levels (`shared/modelLevelWords.ts`, changed again in #382). "Turning point"
  on a FLIP band would put a band centre beside the map's turning point under one word, which `sameLevel` forbids.

This is an owner decision the plans do not ask for: R-D1 covers plain against trade terms; it does not ask "which
calculation is the floor". Until that is answered, steps 4, 5 and 7 of the level book, R-C19, R-C17, R-C12 step 2
and R-M10 cannot be built without one of them being wrong.

### 3.2 The same fix specified two or three ways

- **R-S7 and R-W3 (one change, two specs).** R-S7: rank by bursts and premium, show at most five, walls leave for
  the level book. R-W3: list every contract with 3 or more bursts (a burst is 5 times the usual step and at least
  1,000), show the share at the ask, walls go to Details. Different thresholds, caps and homes for the walls. One
  is marked PARTLY provable, the other YES.
- **R-S6, R-C8 and R-W5 (one build, three designs).** R-S6: a daily after-close list, over 30 days, $5M floor, a
  short symbol list. R-C8: horizons 1 to 3 months, 3 to 12 months, over a year, one wide read per ticker per day,
  and the same new test file name (`long-dated-positions.test.ts`) with different assertions. R-W5: a far-dated
  read every 15 to 30 minutes for SPY and $SPX into the five-minute record. #384 is a fourth design, already built.
- **R-C15 and R-W8.** One says a plain line for untimed volume, the other a grey baseline bar plus a per-minute
  watch list. Compatible, but one spec is needed, and #384 changes the same two components.
- **R-M6.** The Chart plan lists it as one of three users of a shared range chart (with R-C5 and R-O2). The Models
  plan removes it. R-M2 sends the Daily Playbook's levels "to the level sheet's Today set there (R-W15)"; R-W15
  never mentions the Daily Playbook.
- **R-S4.** It moves the lookup box into the Chart header and "depends on the Chart plan (header layout)". The
  Chart plan has no item that receives it.
- **Records.** R-X4 defines one row shape for every tab. R-O4, R-M5, R-M1 stage A, R-C16 and R-W15 step 3 each
  define their own table or reuse a different one, with different gates before a rate is shown (20 graded in
  `shared/outlookRecord.ts:31`, 30 sessions in `shared/intoClose.ts:30`). Five grading patterns is what R-X4 was
  meant to prevent.

### 3.3 Conflicts with AGENTS.md

- **"One small, reviewable objective at a time" (AGENTS.md, "Work within bounds") against "get all the jobs done
  in one go".** The plans rightly split into small pull requests. The coordinator must tell the owner plainly that
  77 items cannot be one change under his own rule, and that five pull requests are already open.
- **Buy and sell labels.** AGENTS.md allows them in the personal edition "with the rule and its record one tap
  away, never without the level's graded record once it has one". R-C12 and R-W15 step 5 add the labels with one
  sentence each and no rule file, no record source and no test. Only R-M10 does the work. Note also that the
  edition defaults to personal when the variable is unset (`shared/edition.ts:11-14`), so every unlabelled
  deployment shows them.
- **FINRA scope.** The exception is "for the Chart tab's dark pool section only". R-W10, R-W15 step 4 and R-M5
  all correctly say the owner must widen it. Keep those three behind that decision.
- **R-W15 step 4, SPY levels converted to the index scale.** The chart code exists to stop exactly that
  (`shared/chartLevels.ts:20-30`: SPY-scale levels are not drawn on S&P 500 candles). A converted, sampled level
  shown as an SPX dark pool level is weak ground and should be cut or put to the owner as such.
- **Schwab request budget.** The desk already hit its 100 a minute (`server/flowAlertEngine.ts:627-631`). R-S6,
  R-C8, R-W5, R-W8 (a per-minute watch list), R-M3 (five symbols' chains per refresh) and R-C6 (wider chains per
  lookup) each add load, each planned alone. #384 adds a scanner at up to 30 a minute. Nobody sums them.
- **R-M1 stage B (Python on Railway)** raises Railway usage, which is what has the site down. The plan says so.
  It needs the owner's yes under "ask before incurring a new paid service".
- **Rule text that is already untrue.** AGENTS.md says the 2026-12-20 line "replaces 'the desk calls no LLM' for
  the Models tab only", but the insider card and Edge Lab already call a language model when a key is set
  (`server/insiderSummaryAi.ts:3-7`). The Chart plan spotted this. Also the "Preserve tabs" list (AGENTS.md line 27)
  names neither Outlook nor Workspace, two of the five tabs under review.
- **R-W2 step 4** applies a new $25K floor to the flow list because the card "has said so all along". That
  changes what is flagged on the strength of a wrong sentence. The safe fix is to remove the sentence; a new gate
  is a separate decision with before and after counts.
- **#382 renames the paths UPPER, BASE and LOWER** (`tests/quant/one-set-of-levels.test.ts` on that branch) while
  the owner on 2026-12-20 and AGENTS.md lines 57-58 say "bear, base and bull paths", and R-M1 and R-M3 use those
  words. Settle the wording once.

### 3.4 Standing tests a fix would break that the plan did not name

- **R-C12** (buy and sell labels on the play card): `tests/quant/ticker-play.test.ts:53` bans "buy" and "sell" in
  the card's notes. Not named.
- **R-W15 step 5** (labels on Game plan rungs): every Game plan string passes `BANNED_WORDS_RE`
  (`shared/gamePlan.ts:504-508`, `tests/quant/game-plan.test.ts:212-215`). The Workspace plan names that test for
  the word budget only. The scan's `WS_BANNED` (`tests/ux/phone-layout-scan.mjs:3176`) and the registry check
  (`tests/quant/workspace-layout.test.ts:277`) also apply.
- **R-C19** (one function behind `/api/gamma-levels` and the thermal map): `gexByStrikeFromChain` is exercised by
  `tests/quant/schwab-semantics.test.ts`, `thermal-heatmap.test.ts`, `demo-market.test.ts`, `r3-1.test.ts`,
  `data-r2.test.ts`, `r4.test.ts`, `chart-banner-words.test.ts`, `money.test.ts` and `gamma-oi-stamp.test.ts`, and
  the thermal floor is pinned at `tests/quant/ticker-heatmap.test.ts:36`. The plan's Risk line names none of them.
- **R-M10** names the Game plan, week board and Trade Desk guards. It misses that the same word list is guarded in
  `tests/quant/heat-stack.test.ts:13`, `opening-read.test.ts:267`, `chart-overlays.test.ts:19` and, on #384,
  `shared/flowRead.ts` `FLOW_BANNED`. Any label that leaks into those cards' strings fails.
- **R-W12 step 1** is safe: no test reads `server/heatseekerLevels.ts` (I searched `tests/`).

---

## 4. Overlap with the open pull requests

### #384, `feat/flow-contracts-structures` (67 files, +4,606 / -1,102)

The largest blind spot in the plans. What it already holds:

- **Every expiry, every ticker on a list.** `shared/bigOrders.ts` and `server/bigOrders.ts` on that branch: a
  scanner over about 230 tickers, each chain read out to 1,100 days (`server/bigOrders.ts:194-195` there), with
  buckets 0DTE, 1 to 7, 8 to 30, 31 to 90 and 90+ days, five flag rules, a count of hits per contract, and a
  coverage line. A Workspace panel "Big orders" and the same card in Active Flow.
- **Structures.** `shared/structures.ts` there: verticals, calendars, diagonals, straddles, strangles, risk
  reversals and rolls (line 95), paired per chain read, tiered A to C, always "inferred", a roll confirmed by
  next-day open interest (lines 314-317). No butterflies (two legs only). A Workspace panel "Structures".

| Item | Status against #384 |
| --- | --- |
| R-S6 (long-dated flow) | Mostly done there. The plan's "not looked at at all" and its new daily job would duplicate it. What #384 lacks: keeping a position for months (flags are kept 10 days, `KEEP_DAYS = 10`), and any feed into Models. Rewrite R-S6 as that gap. |
| R-C8, R-W5 (long-dated spreads, grouped) | Partly done: calendars, diagonals and rolls exist; all expiries are read. Missing: butterflies, grouping "biggest per horizon", the Models range beside each group. The plans' statement "pairs only verticals" is true of `main` only. |
| R-W4 (every expiry) | Not done: the seven pills are still there on the branch (`UnusualFlowPanel.tsx:104,116-123`). Collides: the file is rewritten (519 changed lines). |
| R-W2 (empty SPY list, the $25K sentence) | Not done: the three $25K phrases survive, reworded (`UnusualFlowPanel.tsx:445,1029,1043,1239` there). Collides on the same lines. Big orders may be the real answer to "no unusual options for SPY"; nobody has compared the two cards. |
| R-S5 (unscored, burn, W / L) | Not done: still "W / L", "win%", "burn", "+N unscored" with a hover title (`WhaleFlowPanel.tsx:577,884-887,898` there). Collides: the panel (137 lines), `shared/whaleWords.ts` and `server/whaleScoreboard.ts` are reworded, and `whale-words.test.ts` changes. |
| R-S7, R-W3 (flow alerts) | Not done in substance: the standing alerts and the 2,000 threshold remain (`shared/flowAlerts.ts` `HEAVY_STRIKE_MIN = 2000` there). The panel is restyled (119 lines) and a call and put split bar is added. The "hit N times" idea exists in Big orders as a per-contract hit count and the "burst" and "size" rules, so the repeat-hit list should be built from that, not from a third rule. |
| R-C7 (expired contracts) | Step 1 not done: the alert filter is unchanged (line 91 there). Collides: the assembler's `spreads` input becomes `structures`, `shared/activeFlow.ts` loses 234 lines, `tests/quant/active-flow.test.ts` changes by 157 lines and `ActiveFlowSection.tsx` by 171. The plan's fixture and header assertions must be written on top of #384. Step 2 (the roll hint) is already done there by the structures reader. |
| R-C15, R-W8 | Collide: `panels/ContractChartPanel.tsx` (53 lines) and `OdteContractChart.tsx` (46 lines) change. |
| R-C17 | Collides lightly: #384 already moves the gamma map's negative cells from red to amber (`TickerHeatmapCard.tsx` `cellStyle` there). |
| R-W9 (flow summary), R-W10 (Mag 7 flow) | Should read Big orders and Structures once merged; both were designed without them. |

### #382, `feat/models-horizon-boards` (45 files, +3,596 / -722)

| Item | Status |
| --- | --- |
| R-M9 | Part 2 (the button copies the view on screen) is done: `WeekImageButton.tsx` there picks `weekImageSpec` or `horizonImageSpec` by view, names the view, shows no button on the years zoom and a disabled "SPX only" on SPY. Part 3 (look) is largely done: one share card built round a real chart with candles, bands and routes (`shared/shareChart.ts`, `client/src/lib/shareCardImage.ts`). Part 1 (finished days) is not done: still five weekday cards with finished ones "done" (`shared/weekBoard.ts:262,334` there; test line 135). So the owner's stale-days complaint survives #382, and the day rule is the only part of R-M9 left to write. |
| R-M11 | Partly done: levels carry tones (call, put, hold, pivot, pain) on the share chart, and the expiry table colours put wall and call wall (`shared/horizonBoard.ts:462-476` there). The on-tab Game plan tiles are not toned there. The five-name card the owner read is not in this branch either, as far as I searched (section 2, U6). |
| R-M3 | Partly done for SPX: up, base and down routes with option-priced bands on real candles for 0DTE, Week, Month and 3 Months. Not the other symbols, not live. R-M3 should start from `shared/shareChart.ts` and `shared/horizonBoard.ts`, not from a new `shared/forwardPaths.ts`. |
| R-M8, R-W15 | Collide: `shared/gamePlan.ts` changes by 61 lines (a stale-week rule), and the branch's Details already say the ceiling and floor, the walls and max pain are "three measures". |
| R-M7, R-X1 | Collide: `shared/modelLevelWords.ts` and `shared/modelChartWords.ts` are reworded ("UPSIDE TARGET" becomes "ABOVE CEILING"; BULL and BEAR become UPPER and LOWER), and `tests/quant/one-set-of-levels.test.ts` and `model-chart-words.test.ts` change. The level book's pinned-string list was made from `main`. |
| R-M2, R-M4 | No direct overlap; `ModelsPanel.tsx` changes by 124 lines. |

### #383, `feat/copy-image-cards` (22 files, +1,762 / -87; last commit is marked WIP, "stopped for the Models work")

- **R-M9, "the output should look exactly like the models tab".** This branch is the literal answer: "the card as
  drawn, captured from the page" for every card on every tab (`client/src/lib/cardImage.ts`,
  `client/src/components/CardImageButton.tsx`). The Models plan proposes instead to redraw the image "in the tab's
  order", a third version.
- **It conflicts with #382.** #383 edits `client/src/lib/weekBoardImage.ts` (64 lines); #382 deletes that file.
  Both change `tests/quant/week-board.test.ts` and the scan. One must be rebased on the other before either merges.
- It also touches `panels/ContractChartPanel.tsx`, `WidgetStack.tsx`, `Workspace.tsx` and `dashboard.tsx`, so it
  brushes R-C15, R-W1, R-W7 and R-S4.

### #366, local `feat/thermal-map-restyle` (one commit; `ThermalHeatmap.tsx`, `EdgeInfo.tsx`)

- **The "Floor" tag.** `addLevel(levels?.putWall, "Floor", "edge", 1)` at `client/src/components/ThermalHeatmap.tsx:350`
  on that branch (ceiling at 348, turning point at 349). `levels.putWall` is the strike at or below the price with
  the most negative total (`server/thermalHeatmap.ts:294`). **Yes: it is the opposite kind of level from the
  Signals floor**, which is the largest positive strike below (`shared/odteMap.ts:222`), and the glossary says so
  in words for the same rule on one expiry (`shared/levelGlossary.ts:60`). On `main` the Regime map still says
  "put wall" (`client/src/components/ThermalHeatmap.tsx:412,483`), which is the honest name. `docs/LEVEL_SOURCES.md`
  itself endorses the rename in its table ("ceiling, floor, turning point in pull request #366") and must be fixed
  with it. The Signals/shared plan is right to hold #366 until the tag changes; the Chart plan's R-C17 ("merge it
  first" and copy its style) says the opposite without mentioning the tag.
- I could not diff this branch against `origin/main` ("no merge base" in this clone); it was read file by file.

### #380, `feat/hmdi-wide-screens` (69 files, +1,370 / -174)

No item is done by it. It touches `dashboard.tsx` (49 lines), `OutlookCards.tsx`, `GamePlanCard.tsx`,
`MultiDayCone.tsx`, `PivotProjection.tsx`, `UnusualFlowPanel.tsx`, `WhaleFlowPanel.tsx`, `TickerHeatmapCard.tsx`
and `tests/quant/workspace-layout.test.ts`, so it collides mechanically with R-S4, R-M2, R-M4, R-M6, R-O1 to R-O3,
R-W1 and R-W7. Merge it before those, or they will each be rebased.

**Bottom line for section 4.** The five branches together change about 200 files that the plans also change.
No Wave 1 flow or Models item should start until #384 and #382 are merged or closed.

---

## 5. Order and dependencies

One sequence for all 77 items. Within a wave, earlier lines unblock later ones.

### Wave 0: documents and rules (no code, no site)

1. **R-D6, pull request triage.** Decide the merge order and do it: #384 first (flow), then #382, then #383
   rebased on #382, then #380, then #366 with the "Floor" tag corrected. Every later wave is written on top.
2. **R-X1 step 0:** correct `docs/LEVEL_SOURCES.md` (the SPX Today and Week rows; the "SPY chain" row; fill the
   three "not traced" rows from the Signals/shared table; remove the endorsement of "floor" on the exposure map).
3. **Fix list corrections:** R-S1, R-S2, R-W1, R-W12, R-W13, R-C1, R-C13, R-W14; add the 18 new ids and U1 to U8.
4. **AGENTS.md corrections for the owner to approve:** the tab list (Outlook, Workspace); the language-model
   calls that already exist on the insider card and Edge Lab; a line that a level name is tied to one calculation.
5. **R-X2 register** (`docs/CALCULATION_CHECKS.md`) as an empty table with the rows named.
6. **One written spec each** for the three duplicated designs (R-S7 with R-W3; R-S6 with R-C8 and R-W5; R-C15
   with R-W8) and for the record row shape (R-X4 with R-O4, R-M5, R-M1 stage A, R-C16).

### Wave 1: provable by tests now

Independent of the pull requests and of the floor decision:

1. R-W12 step 1 with R-W20 (no file, no levels; date on each saved level).
2. R-C10 (the SEC message tells "set without an email" from "not set").
3. R-C18 with R-C4 part (b) (one direction call; "no headline scored" is not "neutral").
4. R-S1, R-S2 words, R-S8 (magnet line, saved time on the face, the closed-state title on Models).
5. R-C14, R-C2, R-C9 dates, R-C13 step 1, R-C5 step 1, R-O5, R-O3 (words and Details; this is R-X3 for those cards).
6. R-W1 part 1, then R-W7 engine and list (same file, in that order).
7. R-W11 time frame picker and the `since` route; R-C1 only if the owner still wants it.
8. R-X1 step 1: `shared/levelBook.ts`, the chip, tests, drawn nowhere. It can carry definition ids before the
   floor decision; it must not yet rename anything.
9. R-X2 worked fixtures (per-ticker levels, level bands); R-C20's day-mapping test.
10. R-X4 version 1 pure module; R-O4 rules and store; R-M5 record rules; R-M1 stage A record; R-C16 roll-up rule.

After #384 merges:

11. R-C7 step 1 with R-C21; R-S5 part (a) with R-X3 for the Signals flow cards; R-W2 tally and wording with R-W4.
12. R-S7 with R-W3 (one spec), built on the Big orders hit count; then R-W9; R-C11 strip.

After #382, #383 and #380 merge:

13. R-M4, R-M6, R-M2 removals; R-S4 with R-S9; R-M12 link.
14. R-M9 day rule (after the owner confirms it: Wave 3, item 6); R-M7; R-M8 chips; R-O1 part (b).

After the floor decision (Wave 3, item 1):

15. R-X1 steps 2 to 6 (chips and names per tab), R-C3 chip, R-W13 names, R-W18 chips, R-M11, R-C17 rule, R-C12
    steps 1 to 3, R-W19, then R-M10.

### Wave 2: needs the live site

R-S2 cause (payload); R-X1 step 7 and R-C19 (which number shows; before and after); R-C3 comparison; R-C20;
R-C15 and R-W8 cause; R-W2 cause and R-W6; R-W1 part 2; R-W7 feel; R-W10 bar; R-W11 latency stopwatch; R-W12
width; R-W14 check on stored alerts; R-S10 report; R-S5 part (b) counts; R-C4 part (a) counts; R-M13; R-O1 part
(a); the look of R-O2, R-O6, R-C5 step 2, R-C17, R-M9, R-M11; R-X2 live verify; request-cost measurements for
R-C6, R-C9 year view, R-C13 step 2, R-M3.

### Wave 3: needs the owner (named)

1. **What "floor" and "ceiling" are** (one calculation, or the name follows the definition), with R-D1 (plain or
   trade terms). Blocks Wave 1 step 15.
2. **R-D5:** Railway usage limit (the site), `SEC_USER_AGENT` with a contact email (R-C10), the FINRA key (R-C9).
3. **R-D4:** the trade-feed vendor (real spreads, sweeps, iceberg and phantom prints: R-C8, R-W5, R-W10, R-S6).
4. **FINRA beyond the Chart tab** (R-W10, R-M5, R-W15 step 4).
5. **ML on the Chart tab or not** (U2); Python on Railway and its cost (R-M1 stage B); a language model at all (stage C).
6. **R-M9 day rule** in his words; **buy and sell labels on the share image** (R-M10); **bull and bear or upper
   and lower** (#382).
7. R-S11 (what he meant), R-W14 (which reading), U6 (which card), R-W16, R-W17, R-S10 gate choice, R-W21.

### Wave 4: large new builds, last

R-M3 with R-M1 stages A to B (on #382's chart code); R-W15 with R-W16 (after the level sheet); the long-dated
gap left by #384 (months-long tracking, butterflies, horizon groups, feed into Models: R-S6, R-C8, R-W5, U4);
R-C6 with R-O7 (horizons, Year last) and U3; R-X4 version 2; R-C16 tracker; R-C9 year view; R-O2 with R-O6 and
R-C5 step 2 (one chart); R-W10 Mag 7 flow panel; R-W12 compact map; R-W8 watch list; U1 (the look); R-W21.

### "While site is down" marks I disagree with

Marked YES, not really provable now:

- **R-M11** (YES for tones and the Today line): the card the owner read has not been found on any branch.
- **R-M9** (YES for the day rule): the rule itself is unconfirmed (section 2) and sits on two unmerged branches.
- **R-M10** (YES): depends on the floor decision, on R-M11's tiles and on the share-image decision.
- **R-W3** (YES): the rule is testable, but whether "3 bursts" lists anything useful on SPY is a live question.
  The Signals/shared plan marks the same change PARTLY, which is right.
- **R-W2** (YES for "the $25K mismatch"): removing the sentence is provable now; adding a $25K gate changes results.
- **R-C17** (YES for the rule): it marks a "floor" whose definition is in dispute and copies a style from an
  unmerged branch.
- **R-X3** and **R-S4** (YES): the proof named is the phone scan. There is no `node_modules` here; it runs only
  if CI runs. Say "provable in CI", not "now".
- **R-W9** (YES): its inputs (R-W2, R-W3) are not settled; only the composer is testable.
- **R-S3**, **R-S11**, **R-W16** ("YES once answered"): these are Wave 3.

Marked PARTLY or NO, and I agree: R-S10, R-W14, R-W17, R-M13, R-C10, R-O4, R-M1. I found no item marked NO that is
in fact provable now. One part is understated: R-W11's CHECK is already answered on paper from the intervals
(worst case about 80 s on SPX, QQQ and SPY), and that answer can go to the owner today.

---

## 6. Grades

| File | Accuracy of code claims | Completeness against the transcript | Concreteness of fixes | Honesty about unknowns | Respect for the rules | Overall |
| --- | --- | --- | --- | --- | --- | --- |
| plan-signals-shared.md | A- | B+ | B+ | A | A- | **A-** |
| plan-chart.md | A | B+ | B+ | A- | C+ | **B** |
| plan-workspace.md | B+ | A- | B+ | B+ | B- | **B** |
| plan-outlook-models.md | A- | B | B- | A | A- | **B+** |

**plan-signals-shared.md: A-.** The best tracing of the four: it found the shared source that already exists,
overturned the fix list's cause for the magnet mismatch, and designed the level book as types an engineer can
start from. It loses marks for the wrong gammaProfile lines, for letting a put-side level keep the name "floor"
while banning the same kind elsewhere, and for a version 1 that offers Today and Week for SPX only, which leaves
the owner's NVDA question unanswered. Finding 6 and R-S6 are stale against #384.

**plan-chart.md: B.** Its code reading is the most exact (it reproduced R-C7 with a test and caught the misleading
"1D" chip and the withdrawn R-C1). It drops a full grade for R-C19: having found two definitions, it picks the
one the glossary calls the opposite kind and would make it the tab's floor, with none of the nine affected test
files named. R-C12's buy and sell labels arrive in one sentence with no rule, record or test, against a guard it
did not find.

**plan-workspace.md: B.** It made the most valuable single discovery in the set (the eleven fixed prices, and that
they reach the chart targets and Edge Lab) and the $25K sentence. It then states as fact that the file is wiped on
deploy, which the deploy guide contradicts; repeats the level-source error another plan corrected; reads a garbled
sentence as a firm requirement (R-W14); and invents a second vocabulary for the bands that the level sheet forbids.

**plan-outlook-models.md: B+.** The most honest file: it says outright that R-M9 and R-M11 cannot be planned
until two branches are read and that one card was not found, and R-M10 is the only careful treatment of the buy
and sell rule. That honesty is also its weakness as a plan: its two highest-profile items are not yet specified,
its R-M9 test would pin a day rule the owner did not state, and it never notices that the Month and 3M "floor" it
labels a buy zone is a different kind of level.

### The owner's framework: **B-**

Diagnosis A-, wish list C, "all in one go" D.

**Worth doing, and cheap (high value).** The core complaint is correct and the code proves it: one word carries
three calculations, cards show no set or read time, and at least one card may be drawing fixed numbers as levels.
The best return per hour, in order: the floor decision and the level book (R-X1, R-S1, R-S2, R-C3, R-W13); no
seeded levels (R-W12, R-W20); expired contracts (R-C7); honest empty states (R-W2, R-C11, R-C10); one lean (R-C18,
R-C4); records behind Details and a weekly record (R-X3, R-X4); the copy image (R-M9, mostly already written in
#382 and #383); removing ML Lab, the unused cone and the repeat charts (R-M4, R-M6, R-M2). About twenty items
carry most of the value, and most are small.

**Low value, cut or reshape.** R-C1 (he withdrew it). R-O5 (an observation). R-S11, R-W16, R-W17 (questions, not
work). A Year row of option levels (R-C6, R-O7): open interest a year out is thin and such a "level" would be
weak. R-C16's tracker (premium gap against next-day price): it needs months of data that do not exist yet and
invites reading noise as pattern. R-W10's "iceberg" and "phantom print" lines. "Our own candlesticks". R-W15's
VIX rule table before the plan has a record. R-C17 beyond one marker.

**What the data cannot honestly give.** From Schwab chain totals: sweeps, blocks, who traded, whether it was one
buyer, true fill side, which legs traded together, true rolls, icebergs, repeated equal-size prints. From FINRA's
free files: any price for off-exchange trades, so every "dark pool level" is an inferred price, not a print, and
a one-year view is a volume chart, not levels. For VIX: no same-day path of the kind asked. For the forward
model: no evidence yet that any model here beats the option-priced range; the existing ML has never run on real
data on the live host and needs 60 logged sessions before a first honest test; a language model does not forecast
prices. "Which level to buy" can be a rule label; it cannot be a tested edge today, and the one flow record on
screen reads 27%.

**The single biggest risk.** Breadth outrunning proof. There are 77 items, five unmerged pull requests touching
about 200 files, a site that cannot be looked at, and an owner asking for all of it at once, plus buy and sell
labels and a forward model on top of levels that still disagree with each other. The same pattern is on record:
tabs asked for repeatedly and not finished. If the new builds start before the level definitions are settled and
the open branches are merged, the result will be more cards that disagree, with "buy" written on them. Do the
twenty cheap items, merge what is built, bring the site back, and let the records decide what earns a label.

---

## Must fix before this plan is filed

1. **plan-chart.md, R-C19:** remove "Pick one rule (net total ...)". Replace with: one function, and the name
   "floor" follows the definition under the level book; the choice of calculation goes to the owner (new decision,
   see item 2). Add the nine test files that exercise `gexByStrikeFromChain` and `tests/quant/ticker-heatmap.test.ts:36`
   to its Risk line.
2. **plan-signals-shared.md, R-X1 and R-S3:** add an owner decision beside R-D1: which calculation is "floor" and
   "ceiling" (calming net-positive level, put and call side, or the name follows a tag). Treat "put-side" the same
   way as "net-negative" until it is answered, and say so in the Names paragraph.
3. **plan-signals-shared.md, finding 1 and the R-X1 table:** correct `server/gammaProfile.ts:801-802` to `795-796`
   and `:804` to `:798`.
4. **plan-workspace.md, R-W12 and R-W20:** delete "not on the Railway volume, so a deploy removes it". State
   instead that the file is at `<cwd>/data/`, which is the volume when it is mounted at `/app/data`
   (`RAILWAY-DEPLOY.md:35`), so defaults show when no level set was ever saved; drop "the store moves to the volume
   path" unless the mount is shown to differ.
5. **plan-workspace.md, R-W13 and R-W15; plan-outlook-models.md, R-M8:** correct the statement that the Models
   Today view's ceiling, floor and turning point add up 2 days of expiries; on the SPX view they are the Signals
   map (`server/models.ts:1194-1195`).
6. **plan-workspace.md, R-W13 and R-W12; plan-signals-shared.md, R-X1 step 5:** agree one set of band names that
   fits the four-name rule. Drop "upside pivot", "downside pivot" and "turning point" for bands unless the owner
   approves new names; "pivot" is already taken twice.
7. **plan-signals-shared.md R-S6, plan-chart.md R-C8, plan-workspace.md R-W5:** rewrite all three as one item
   that starts from #384 (Big orders, Structures) and lists only the gap: tracking beyond 10 days, butterflies,
   biggest per horizon, the Models range beside each group, the feed into Models. Delete the three separate job
   designs and the duplicate `long-dated-positions.test.ts`.
8. **plan-signals-shared.md R-S7 and plan-workspace.md R-W3:** one spec, one threshold, one "While site is down"
   mark (PARTLY), built on #384's per-contract hit count.
9. **plan-chart.md, R-C7:** state that step 1 is still needed after #384, that the assembler input is `structures`
   there, and that step 2 (the roll hint) is already done by #384's structures reader.
10. **plan-outlook-models.md, R-M9:** add the owner's "It is Wednesday, so that's fine". Reduce the fix to the
    day rule only (parts 2 and 3 are in #382 and #383), remove the "week so far" strip that keeps Monday and
    Tuesday on the picture unless he asks for it, and mark the rule as awaiting his confirmation. Note that #382
    and #383 conflict on `client/src/lib/weekBoardImage.ts`.
11. **plan-outlook-models.md, R-M11:** change "While site is down: YES" to NO until the card is identified; record
    that it was not found in #382 either.
12. **plan-outlook-models.md, R-M10:** limit the floor and ceiling labels to views whose levels are the calming
    kind (Today, Week on SPX), or state a separate rule for the put-side levels of Month and 3M. Add the other
    banned-word guards (`heat-stack.test.ts:13`, `opening-read.test.ts:267`, `chart-overlays.test.ts:19`, #384's
    `FLOW_BANNED`) to its Risk line.
13. **plan-chart.md R-C12 and plan-workspace.md R-W15 step 5:** either point to R-M10's rule file, record and
    test, or remove the buy and sell labels from these items. Name `tests/quant/ticker-play.test.ts:53` and
    `BANNED_WORDS_RE` as guards.
14. **plan-chart.md, R-C17:** remove "merge #366 first" unless the "Floor" tag on that branch is changed; say which
    definition the marked level uses.
15. **plan-chart.md, R-C6 and plan-outlook-models.md, R-O7:** point both at `/api/level-book` instead of a second
    endpoint, and give the bar-level groups names that are not the option sets' names.
16. **plan-workspace.md, R-W14:** mark the owner's point as an uncertain reading of a garbled line and add the
    other reading (the biggest positions are not next-day contracts).
17. **plan-workspace.md, R-W2:** split step 4. Removing the $25K sentences (four places, including
    `UnusualFlowPanel.tsx:482`) is the fix; adding a $25K gate is a separate decision. Note that #384 keeps the
    sentences.
18. **plan-workspace.md, R-W15 step 4:** cut the SPY-to-index conversion of off-exchange levels, or put it to the
    owner as a weak estimate that the chart's own guard was written to prevent.
19. **plan-workspace.md, R-W16:** correct "said we may have an opinion" (it was said about accounts).
20. **plan-chart.md:** add an item for the owner's request for ML on the ticker outlook (U2) with the rule that
    blocks it and the decision needed. **plan-signals-shared.md:** add a cross-tab item for the look (U1).
21. **plan-signals-shared.md, R-X4; plan-outlook-models.md, R-O4, R-M5, R-M1; plan-chart.md, R-C16:** one row
    shape and one gate before a rate is shown, named once and reused.
22. **plan-signals-shared.md R-S4 and plan-chart.md:** add the receiving half (the ticker box in the Chart header)
    to the Chart plan, or keep it wholly in R-S4.
23. **All four files, the pull request paragraphs:** replace "could not read" with what the branches hold
    (section 4), and add a line to each "Order" section that no flow item starts before #384 and no Models item
    before #382 and #383 are settled.
