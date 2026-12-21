# Plan: Outlook (R-O1 to R-O7) and Models (R-M1 to R-M16)

Read from the code on branch `docs/owner-review-2026-12-20` with the live site down. Nothing was run against a live
payload. Corrected 2026-12-20 after the independent grade (`/tmp/review-plan/grade.md`); the corrections applied are
listed at the end of this file. Statements under "Now" describe `main` unless they name a branch.

Pull requests (what each open branch holds for these tabs, from the grade's section 4, which read every branch):
- **#382, `origin/feat/models-horizon-boards`** (45 files). The Copy image button copies the view on screen
  (`WeekImageButton.tsx` there picks `weekImageSpec` or `horizonImageSpec` by view, names the view, shows no button
  on the years zoom and a disabled "SPX only" on SPY). One share card built round a real chart with candles, bands
  and routes (`shared/shareChart.ts`, `client/src/lib/shareCardImage.ts`), with up, base and down routes and
  option-priced bands for 0DTE, Week, Month and 3 Months on SPX. Levels carry tones on the share chart, and the
  expiry table colours put wall and call wall (`shared/horizonBoard.ts:462-476` there). Not done there: the day
  rule (still five weekday cards with finished ones "done", `shared/weekBoard.ts:262,334` there; its test line 135
  still expects `["done","done","ahead","ahead","ahead"]`); tones on the on-tab Game plan tiles. It changes
  `shared/gamePlan.ts` by 61 lines (a stale-week rule), rewords `shared/modelLevelWords.ts` and
  `shared/modelChartWords.ts` ("UPSIDE TARGET" becomes "ABOVE CEILING"; BULL and BEAR become UPPER and LOWER) and
  changes `ModelsPanel.tsx` by 124 lines.
- **#383, `origin/feat/copy-image-cards`** (22 files; last commit marked WIP, "stopped for the Models work"). "The
  card as drawn, captured from the page" for every card on every tab (`client/src/lib/cardImage.ts`,
  `client/src/components/CardImageButton.tsx`). It conflicts with #382: #383 edits
  `client/src/lib/weekBoardImage.ts` (64 lines) and #382 deletes that file; both change
  `tests/quant/week-board.test.ts` and the phone scan. One must be rebased on the other before either merges.
- **#380, `origin/feat/hmdi-wide-screens`** (69 files). No item here is done by it; it touches `dashboard.tsx`,
  `OutlookCards.tsx`, `GamePlanCard.tsx`, `MultiDayCone.tsx` and `PivotProjection.tsx`, so it collides
  mechanically with R-M2, R-M4, R-M6 and R-O1 to R-O3. Merge it before those, or each is rebased.
- **#384, `origin/feat/flow-contracts-structures`** (67 files). Flow work (Big orders, Structures). It bears on
  these tabs only through R-M14 and through its banned-word guard `FLOW_BANNED` (`shared/flowRead.ts` there).

All paths are under `/home/claude/pulse-market-sentiment/`.

---

## Outlook

### R-O1 · SAME · Nearest levels are a different kind of level, with no record shown
- **Owner's point:** Outlook's nearest levels are "yesterday's pivot" and "prior-day high", not the levels the other tabs show; are they ever reached, and why are they here.
- **Now:** The list is drawn by `ChartCard` in `client/src/components/outlook/OutlookCards.tsx:110-118` under the title `NEAREST_TITLE = "Nearest levels"` (`shared/outlookCompact.ts:127`). Its rows are `chart.levels`, built in `shared/outlook.ts:259-289` (`outlookChart`): every level on the page is sorted by distance, levels within 0.1% of the price of each other are joined (`OUTLOOK_GROUP_PCT`, line 220), and the nearest two groups each way are kept (`OUTLOOK_LINES_PER_SIDE = 2`, line 218). The levels come from three places, merged in `client/src/components/outlook/outlookData.tsx:85-94`: (1) the Trade Desk level board, `/api/desk/board` (`shared/levelBoard.ts`: prior day, prior week, prior month, opening range, classic pivots, plus the 0DTE option landmarks pin, wall above, magnet below, flip, straddle high and low, `shared/outlook.ts:336`); (2) max pain of the next three expiries from `/api/chain-audit` (`outlookData.tsx:91`); (3) the JPM collar strikes. Bar levels far outnumber option levels and sit closer together, so the nearest two each way are usually bar levels. Option-map levels are dropped entirely when the board says its option map is not current (`shared/outlook.ts:353-355`).
- **Record:** A record of what price did at these bar levels already exists and Outlook does not show it. `shared/levelRecord.ts` counts, by level kind (`pdh, pdl, pdc, pp, r1, s1, orh, orl, pwh, pwl, pwc, pmh, pml, pmc`, line 160), the first touch each session: closed back 10 points, closed through 10 points, or neither. It is served at `/api/desk/level-record` (`server/routes.ts:4187-4188`) and is read today only by the Models chart (`client/src/components/ModelsPanel.tsx:2001-2006`) and the Trade Desk. The morning option levels have their own record (`shared/optionLevelRecord.ts`, `/api/odte/level-record`). `shared/outlookRecord.ts` is NOT a record of this tab: it grades the Chart tab's ticker lean.
- **Cause:** BY DESIGN. `shared/outlook.ts:1-7` says the page "computes nothing new" and lines up every level the terminal has; `docs/LEVEL_SOURCES.md` (last table row) says the same.
- **Fix:** (a) Lead the list with the level sheet's Today set (ceiling, floor, turning point, pin) when the option map is current, each with the chip "Today · read h:mm PM ET"; bar levels follow under their own heading "Chart levels from past bars" and are never called floor or ceiling (level sheet steps 3, 4 and 6). Change `outlookChart` so option-map groups are picked first, then the nearest bar group each way. (b) Put each row's record on tap: one line from `/api/desk/level-record` for a bar level ("prior-day high: reached in 14 of 20 sessions; closed back 6, through 5") and from `/api/odte/level-record` for an option level. A level kind with no record says "no record kept". (c) Do not drop the bar levels: with the record beside them the owner can judge them; removing them is a later decision once the counts are on screen.
- **Proof:** extend `tests/quant/outlook.test.ts` (option-map group picked before a nearer bar group; heading split) and `tests/quant/outlook-straight-alpha.test.ts` (face word budget still met with the record behind the tap). New pure helper `shared/outlookLevelRecord.ts` with its own test. Live look needed for (a), because it changes which numbers show.
- **Depends on:** R-X1 and the level sheet (steps 3, 4, 6); R-D1 for the names; R-D7 before any row is called floor or ceiling; #380 merged first (it changes `OutlookCards.tsx`).
- **Size:** M.
- **While site is down:** PARTLY. The record lines and headings can be built and tested now; the change of which levels lead needs a live look before and after.
- **Risk:** `tests/quant/outlook.test.ts`, `outlook-sentence.test.ts`, `outlook-straight-alpha.test.ts`, `widget-stack.test.ts` and `tests/ux/phone-layout-scan.mjs` pin the card's titles, sentence and word count; the card's one-line sentence (`outlookSentence`) names the nearest level each way and would change.

### R-O2 · LOOK · Replace the cone with a price chart and lines to the levels
- **Owner's point:** The blue cone means nothing to him; he wants a real price chart with lines running to the price levels.
- **Now:** `ChartCard` draws a hand-made SVG (`OutlookCards.tsx:82-107`): a blue polygon from the price now, widening to each expiry (`86-91`), dashed horizontal lines for the picked levels, a white price line, violet event lines and yellow open-interest bars. There are no candles and no past price at all. The cone is `price ± sigmaPts` per expiry (`shared/outlook.ts:283`), where `sigmaPts = spot x at-the-money implied volatility x sqrt(years to expiry)` (`shared/outlook.ts:68`): one standard deviation of the move option prices imply.
- **Cause:** BY DESIGN (`shared/outlook.ts:5-7`: "the range the option prices imply to each expiry"; Details legend at `OutlookCards.tsx:123`).
- **Fix:** Redraw the card as a price chart: the last 20 to 30 daily $SPX candles on the left (Schwab daily bars; the Models tab already reads them through `server/modelFractal.ts` `/api/models/fractal`), "now" in the middle, and to the right the implied range drawn as two thin edge lines, not a filled wedge, with each level as a labelled line that starts at "now" and runs right to the expiry it belongs to (max pain to its expiry date, option levels to today's close, bar levels across). The repo has a candle component already (`client/src/components/LightweightCandlestick.tsx`). Keep the geometry pure in `shared/outlook.ts` (add `candles` to `OutlookChart`), so it stays testable. Do this as one change with R-O6 (hover and tap) and reuse the same drawing for R-C5 (the Chart tab's 60-session cone has the same complaint).
- **Proof:** extend `tests/quant/outlook.test.ts` (candles left of now, level lines end at the right date; the cone assertions at lines 120-122 become edge-line assertions). Live look needed for the look itself.
- **Depends on:** R-O1 (which levels are drawn), R-C5 (same redraw, one component), R-X5 (the standard for the look), #380 merged first (it changes `OutlookCards.tsx`).
- **Size:** M.
- **While site is down:** PARTLY. Geometry and tests yes; whether it reads well needs the live page.
- **Risk:** `tests/quant/outlook.test.ts:120-122` pins `chart.cone`; the phone layout scan measures this card's height and words.

### R-O3 · WORDS · "Every mapped level, highest first" does not say what it is for
- **Owner's point:** He cannot see how this list relates to the outlook or how to use it.
- **Now:** `LevelsCard` (`OutlookCards.tsx:159-199`). The card's face is only the title and state chips; the whole list is inside Details (`174-196`), closed by default. The list is `rankLevels` (`shared/outlook.ts:92-108`): every level from the board, the three max-pain strikes and the collar, sorted by price, each with its source and its distance from the price. The footer says "A level is a mapped price, not a target" (`outlookData.tsx:153`).
- **Cause:** CONFIRMED. A closed card titled only "Every mapped level, highest first" with no sentence on its face is what the owner saw.
- **Fix:** Give the face one line that says what the list is: "All N levels the terminal maps for SPX, from every tool, with how far each is from the price. The nearest ones are in the picture above." Retitle to "All levels (N)". Group the open list by kind with a heading each (Option levels today; Max pain by expiry; Chart levels from past bars; Collar), highest first inside each group, so it stops reading as one unsorted pile. Each row takes the same set chip and record tap as R-O1.
- **Proof:** extend `tests/quant/outlook-straight-alpha.test.ts` (new face line within the word budget) and `tests/quant/outlook.test.ts` (grouping). No live look needed for the words.
- **Depends on:** R-O1 (shared row), R-D1, #380 merged first (it changes `OutlookCards.tsx`).
- **Size:** S.
- **While site is down:** YES.
- **Risk:** the title string is pinned in `tests/quant/outlook-straight-alpha.test.ts`, `tests/quant/widget-stack.test.ts` and the phone layout scan; the Copy for AI title (`OutlookCards.tsx:175`) changes with it.

### R-O4 · NEW · Keep a week-by-week record of how close each window came
- **Owner's point:** The page shows where price may be by a date; save that and grade it each week so accuracy can be seen.
- **Now:** Nothing on the Outlook tab is saved. No table, no store and no route for it exists (searched `server/*Record*.ts`, `server/outlook*.ts`, `shared/outlook*.ts`; `server/outlookRecordStore.ts` holds only the Chart tab's lean, table `outlook_leans`). The windows and their ranges are computed in the browser on each load (`outlookData.tsx:95`).
- **Cause:** CONFIRMED (no record exists).
- **Fix:** see R-X4 in plan-signals-shared.md: this record is one source of the one weekly record, in R-X4's row shape and behind R-X4's one gate before a rate is shown (its value is R-D18); it defines no row shape, grading pattern or gate of its own. This item supplies only what is saved and when: once per session (first read after 9:35 AM ET), for each of the next expiries up to 60 days, the price, the implied range low and high (one standard deviation) and max pain; graded when the expiry's close has settled (same rule as `shared/outlookRecord.ts` `closeToGradeAgainst`: bars fetched 20 minutes after the close): did the close land inside the range, how many points from max pain, the high and low reached before it. How a saved range maps into R-X4's rows is settled in the one written spec for the record. The line behind Details ("Ranges saved for 12 expiries: the close landed inside 9") says a one-standard-deviation range should hold about 68% of closes, and that rows a week apart overlap and are not independent.
- **Proof:** new `tests/quant/outlook-window-record.test.ts` (save once per session, grade only on a settled bar, rows in R-X4's shape, the gate read from R-X4's constant and not typed here). Data only accrues once the site is back.
- **Depends on:** R-X4 (the one row shape and gate; this block points there); R-D18; the live site for the first rows; the Railway volume must hold the database.
- **Size:** L (new server work).
- **While site is down:** PARTLY. Rules, store and tests yes; no rows until the site runs.
- **Risk:** adds one chain-audit read per session to the Schwab budget; nothing pinned by tests.

### R-O5 · WORDS · "Windows ahead" is implied volatility only and does not say so
- **Owner's point:** An observation, not a complaint: "windows ahead. It gives us just implied vol. I believe this is all just calculated out through options." He asked for nothing here. Low value; kept only as a one-line wording change so the card says it itself.
- **Now:** `WindowsCard` (`OutlookCards.tsx:271-322`). `outlookWindows` (`shared/outlook.ts:135-163`) cuts today-to-last-expiry into the rest of this week, the next two weeks, then calendar months. Each row's range is `price ± sigmaPts` of the window's last expiry that has one (line 155), the same implied-volatility figure as the cone. The note that says so, `WINDOW_RANGE_NOTE` ("Implied range: one standard deviation from option prices. Priced in, not a forecast.", line 187), is only inside Details (`OutlookCards.tsx:318`) and in a hover title (`285`).
- **Cause:** CONFIRMED.
- **Fix:** Put one line on the card's face under the title: "What option prices imply for each stretch: about two closes in three land inside the range. It is not a forecast of direction." Rename the card "Priced ranges ahead". When R-O4's record has passed R-X4's one gate (value: R-D18), the same line carries the measured share in place of "about two in three".
- **Proof:** extend `tests/quant/outlook-straight-alpha.test.ts` (face line present, word budget met).
- **Depends on:** nothing (R-O4 improves it later).
- **Size:** S.
- **While site is down:** YES.
- **Risk:** "Windows ahead" is pinned in `tests/quant/outlook-straight-alpha.test.ts`, `widget-stack.test.ts` and the phone layout scan; the workspace registry title for `outlook-windows` must change with it.

### R-O6 · LOOK · (new) The Outlook picture cannot be explored
- **Owner's point:** "I can't play around with it and actually see what's going on" (his reason for scoring the look 3 of 10). Not in the 59.
- **Now:** The picture is a static SVG with `preserveAspectRatio="none"` (`OutlookCards.tsx:84`): no hover, no tap on a line, no zoom, no time-frame choice. Level names are in a list beside it, not on the lines (`108-118`).
- **Cause:** CONFIRMED.
- **Fix:** Part of the R-O2 redraw: tapping or hovering a level line shows its name, set, read time and record; a row in the list highlights its line; a three-way switch for the time span (this week, 30 days, to the last expiry).
- **Proof:** a component-free test of the pure hit-test helper in `shared/outlook.ts`; live look for feel.
- **Depends on:** R-O2.
- **Size:** S on top of R-O2.
- **While site is down:** PARTLY.
- **Risk:** phone layout scan touch-target checks (44 px).

### R-O7 · NEW · (new) Levels by horizon on Outlook: days, weeks, months, a year, projected forward
- **Owner's point:** He expected a "full fractal" model that takes past levels from days to weeks to months to years and projects them forward; Outlook shows only yesterday's levels. Not in the 59 for this tab (R-C6 asks the same on Chart).
- **Now:** Outlook's bar levels are the board's: prior day, week and month only (`shared/levelBoard.ts`). The Models chart already has day, week and month floor pivots, 20-session highs and lows and unusual-volume areas (`shared/fractalLevels.ts`, `shared/floorPivots.ts`) and a quarterly set in `server/pivotProjection.ts`. No yearly set exists anywhere.
- **Cause:** CONFIRMED (not built on this tab).
- **Fix:** see R-C6 in plan-chart.md: option levels by horizon (Today, Week, Month, Quarter) are read from `/api/level-book`, with no second endpoint; Outlook shows those four sets from that route. What is left to this item is Outlook's bar levels, and they never take the option sets' names (the level sheet's step 6): they sit under R-O1's heading "Chart levels from past bars", in groups named by the bars they come from: prior day, prior week, prior month, prior quarter, and last prior year (prior-year high, low, close and yearly pivot from Schwab daily bars; new work). The first draft's four groups named Today, Week, Month and Quarter for bar levels are withdrawn.
- **Proof:** tests for the yearly pivot in `tests/quant/` beside the existing floor-pivot tests; extend `tests/quant/outlook.test.ts`.
- **Depends on:** R-C6 (the one block for levels by horizon), R-X1 level sheet step 1 and its `/api/level-book` route, R-O1 (the heading).
- **Size:** M.
- **While site is down:** PARTLY (pure maths yes; a live look for the numbers).
- **Risk:** more levels on a page whose main complaint is too much reading; they must stay behind headings.

---

## Models

### R-M1 · OWNER · A machine-learning or language-model forward model
- **Owner's point:** Models is where the forward-looking learned model should be: the "Wiener map" grown into a full model with projected paths.
- **Now, what is real machine learning in the repo:** `ml_service/` is a Python service (FastAPI, `ml_service/app.py`) with LightGBM models (`ml_service/requirements.txt`; `ml_service/trainer.py:275`): quantile regressors for SPX returns 5, 15, 30 and 60 minutes ahead (`quantile_overlay`), a morning model for 30 to 240 minutes (`quantile_overlay_morning`), and two classifiers (score calibrator, whale follow). A model is drawn only if it was trained on real data and beat a baseline cone out of sample (`server/mlServedBand.ts:6-13`, gate in `ml_service/forecast_eval.py`). The Node side already logs the training data and scores the drawn band every session (`server/mlDataLog.ts:1-24`: tables `spx_minute_bars`, `ml_feature_log`, `ml_forecast_log`, `ml_coverage_daily`). On Railway none of it runs: the build is Node only (`nixpacks.toml`, `RAILWAY-DEPLOY.md:162-204`), so "no band has ever been drawn there" (`docs/BATCAVE_STATE.md:103`). The morning model "has only ever been trained on simulated bars" (`server/mlServedBand.ts:11-13`). A retrain needs 60 real logged sessions (`RAILWAY-DEPLOY.md:210`). So: real ML code exists, no real ML output has ever reached the owner's screen.
- **Now, what is not ML (rule-based or closed-form):** the 0DTE Wiener map (`shared/odteWiener.ts:1-22`: a zero-drift random walk sized from 0DTE implied volatility, with exact touch odds per level); the Models bull, base and bear paths (`shared/modelPathEnds.ts`: they end at the price plus one expected move, the price, and minus one; odds from the option-implied distribution); the routes through levels (`shared/modelFractal.ts` `pivotRoutes`); the physics engine "in testing" (`server/physicsEngine.ts`, closed-form bell curve, `shared/pathDensity.ts`); the multi-day cone (`server/multiDayProjection.ts:5`: "NOT a trained ML model"); the daily playbook (`server/dailyPlaybook.ts`: hand-set tilt weights); the stock projection (beta to the market, `shared/stockProjection.ts`); the baseline cone. Language-model calls exist only off this tab (`server/edgeLabBrief.ts:116,135`, `server/insiderSummaryAi.ts:40-41`: `ANTHROPIC_API_KEY`, else `OPENAI_API_KEY`).
- **Cause:** CONFIRMED (the ML service is not installed on the live host; everything he sees on Models is rule-based).
- **Fix, the smallest honest first version under AGENTS.md lines 57-62 (labelled, saved, graded, Models tab only):**
  1. Stage A, no model yet, provable now: one card "Forward paths to the close" on the Models Today view (see R-M3). Its three paths are labelled "not ML: random walk sized from option prices". Build the saving and grading first. For the record see R-X4 in plan-signals-shared.md: it is one source of the one weekly record, in R-X4's row shape and behind R-X4's one gate (value: R-D18), not a pattern of its own. This item supplies only what is saved: at fixed times (10:00 AM, 12:00 PM, 2:00 PM ET) the three path ends and the 10th to 90th percentile band; graded after the close (was the close inside the band; which path end was nearest; which levels were touched). The table `ml_forecast_log` already holds band columns (`server/mlDataLog.ts:64`, columns `model, version, horizon_min, q10..q90, label`); whether a band is kept there and mapped into R-X4's rows is settled in the one written spec for the record.
  2. Stage B, the ML: install the existing Python service on Railway (the recipe is written at `RAILWAY-DEPLOY.md:187-204`), set `PULSE_ML_RETRAIN_ENABLED=1`, and let the quantile model replace the random-walk band only after it passes the existing gate. Until then the card keeps saying "not ML". When it passes, the label becomes "ML: LightGBM quantile model, version N, trained on N sessions", with its live coverage record beside it (already computed, `/api/ml/coverage`). Cost: no per-call fee; more Railway memory and build time for Python, which matters because Railway usage is what has the site down. Stage B is not started without the owner's yes to that cost (R-D17), under AGENTS.md's "ask before incurring a new paid service".
  3. Stage C, a language model, only if the owner still wants one after B: a language model does not produce better price paths than a fitted quantile model. Its honest use is a short written read of the three paths, made on a button press on Models, saved with its inputs and graded on its stated direction. Key in Railway (`ANTHROPIC_API_KEY`, the pattern already used), cost per press stated; it also waits on R-D17. I would not build C first.
- **Proof:** new `tests/quant/forward-paths-record.test.ts` (save times, grading on a settled close, labels by source: a band is never labelled ML unless `promoted` and `training_data === "real"`); existing `tests/quant/ml-r2.test.ts` keeps guarding the gate. Stage B needs the live site.
- **Depends on:** R-D3 (decided); R-D17 (the owner's yes to stage B's Railway cost and to stage C); R-X4 and R-D18 (the record); R-D12 (the paths are "bull, base, bear" here and in AGENTS.md lines 57-58, "UPPER, BASE, LOWER" on #382: settle the words once); R-M3 (the card); R-M4 (the ML Lab folds into it); R-D5 (Railway usage); #382 and #383 settled first; the Railway volume keeping `data.db`.
- **Size:** L.
- **While site is down:** PARTLY. Stage A yes. Stage B no: it needs a deploy, and I cannot tell how many real sessions are logged.
- **Risk:** adding Python raises Railway usage, the thing that took the site down; `tests/quant/ml-lab-not-running.test.ts` and `tests/quant/r4.test.ts` pin the ML Lab's current words.

### R-M2 · LOOK · Repeated charts with different levels
- **Owner's point:** Several blocks on Models (and other tabs) draw near-identical charts with different levels, which confuses.
- **Now:** The Models tab draws up to nine charts, six of them some form of bull, base and bear from "now":
  1. The model view chart (`client/src/components/models/ModelPathChart.tsx`; SPX or SPY; the view's own levels, `server/models.ts`).
  2. The 13-week trajectory, bull, base, bear week by week (`ModelsPanel.tsx:1729-1747`, 3M view).
  3. The physics engine block (`client/src/components/models/EngineBlock.tsx`, SPX, "in testing").
  4. The ticker projection (`client/src/components/StockProjectionCard.tsx`, mounted at `client/src/pages/dashboard.tsx:779-781`): bands plus strong, middle, weak paths.
  5. ML Lab (`client/src/components/MLProjectionPanel.tsx`, `dashboard.tsx:783-792`): SPY 5-minute candles with bull, base, bear; levels from the $SPX chain scaled to SPY.
  6. Daily Playbook (`client/src/components/DailyPlaybookChart.tsx`, `dashboard.tsx:794-801`, fixed to SPY): a bull, base, bear fan to the call wall, put wall, gamma flip and max pain of the desk's main gamma snapshot (`server/dailyPlaybook.ts:171-175`), sized from VIX (`:180`), with hand-set weights (`:217`). It is also on the Trade Desk as "Daily Playbook (model)" (`client/src/components/TradeDesk.tsx:510`).
  7. The multi-day cone (`client/src/components/models/MultiDayCone.tsx`).
  8. The pivot projection (`client/src/components/models/PivotProjection.tsx`).
  9. The week image's own chart (`shared/weekBoard.ts:336-354`).
  Charts 1, 5 and 6 answer the same question (where does the index go today) from three level sets: the view's own (on the SPX Today view its ceiling, floor and turning point are the Signals map, `server/models.ts:1194-1195`; its other levels add up expiries within 2 days), the $SPX chain scaled to SPY, and the main SPY snapshot. That is why the same picture carries different numbers.
- **Cause:** CONFIRMED.
- **Fix:** One forward chart for today (R-M3) replaces charts 5 and 6 on Models: remove the "ML lab and the daily playbook" fold from `dashboard.tsx:783-803`. The Daily Playbook stays on the Trade Desk only (its home), and its levels move to the level sheet's Today set there. (The first draft cited R-W15 for that move; R-W15 never covered the Daily Playbook, so this hand-off needs one line of spec before it is built.) The engine block (3) becomes a second band on the main chart; `shared/modelFractal.ts` already takes a second `EnvelopeSet` for exactly this (its header, lines 17-20). Keep 1, 2 (3M only), 4, 8. Chart 7: see R-M6.
- **Proof:** update `tests/quant/quick-view.test.ts:36-38` (it asserts the `models-detail` fold exists) and add a source test that `dashboard.tsx` mounts no second today-chart on Models. Live look after.
- **Depends on:** R-M3, R-M4, R-M6, R-W15 (the open hand-off above); #382, #383 and #380 merged first (no direct overlap on #382, but it changes `ModelsPanel.tsx` by 124 lines, and #380 and #383 change `dashboard.tsx`).
- **Size:** M.
- **While site is down:** YES for the removal and tests; a live look when the site is back.
- **Risk:** `tests/quant/quick-view.test.ts`, `ml-lab-not-running.test.ts`, `r4.test.ts:367-368`, `ml-r2.test.ts:344-346`, `playbook-day-levels.test.ts`, `playbook-reach.test.ts` read these files' text.

### R-M3 · NEW · Bear, base and bull paths for SPX, SPY, QQQ, IWM, NDX and VIX with live candles
- **Owner's point:** A projection should be the forward-moving Wiener map: three paths per index, built from gamma levels, bands and VIX, redrawn through the session while live candles follow it.
- **Now:** The pieces exist apart. The Wiener map (`client/src/components/OdteForward.tsx`, data `/api/odte/forward`, `server/odteForward.ts:135-146`) takes any symbol with a same-day expiry and already returns percentile bands by minute, touch odds per level and a close distribution; it is mounted only on Heatseeker as its last card (`client/src/components/heatseeker/HeatLiveCards.tsx:8,19,46-48`). The Models chart draws past candles and routes through levels for SPX and SPY only (`server/routes.ts:762`). The ticker projection has presets NVDA, TSLA, AAPL, SNDK, QQQ, IWM (`StockProjectionCard.tsx:29`) and draws daily bands, not an intraday path. Nothing draws NDX or VIX paths. Candles are polled, not streamed; `shared/streamFeed.ts` only words the stream's state.
- **Cause:** CONFIRMED (not built as one thing).
- **Fix, first version:** a card "Forward paths to the close" on Models, Today view, with a symbol row SPX, SPY, QQQ, IWM, NDX. For each: 1-minute or 5-minute candles of today from Schwab on the left; to the right the Wiener bands (10th to 90th and the middle half) from that symbol's own same-day chain; three lines: base = the walk's median (the price; zero drift is the model's stated choice), bull and bear = the routes through that symbol's real levels to the 90th and 10th percentile (`pivotRoutes` already does this for the Models chart); each level labelled with its touch odds. Redrawn on each poll. Saved and graded as in R-M1 stage A. Label on the card: "not ML: random walk sized from this symbol's option prices".
  - VIX: say plainly that the same method does not apply. VIX options settle on VIX futures and expire weekly, not daily, so there is no same-day chain to size a path from. Nearest honest version: a VIX card with today's VIX candles and a one-day range sized from VVIX, labelled as such, and the VIX, VIX9D and VIX3M term ratio the desk already reads. No bull, base, bear path for VIX in version one.
  - "Applying physics": the physics engine (`server/physicsEngine.ts`) is SPX only, daily horizons, and by the owner's own decision stays "in testing" until it beats its baseline (`physicsEngine.ts:3-5`). It is drawn as a second band, never blended.
  - Live candles: version one polls. Candles built from Schwab's stream ("our own candlesticks") are a second step and depend on the streaming sign-in working; I could not verify that with the site down.
- **Proof:** new `tests/quant/forward-paths.test.ts` (bands from sigma, routes end on the percentile, unavailable symbol says why, VIX refused with its reason); reuse `tests/quant/models-fractal.test.ts` fixtures. The composer is not a new `shared/forwardPaths.ts` written beside #382: this card starts from #382's chart code (`shared/shareChart.ts`, `shared/horizonBoard.ts`), which already draws up, base and down routes with option-priced bands on real candles for SPX on 0DTE, Week, Month and 3 Months. What #382 does not have, and this item adds: the other symbols, and live redraw. Live look for each symbol's chain.
- **Depends on:** #382 merged first (built on its chart code); R-D12 (bull and bear, or upper and lower); R-M1 (same card, same record), R-M12 (the Wiener map's home), R-D3, the Schwab request budget (one chain read per symbol per refresh; summed with the other new reads in R-S6), the live site.
- **Size:** L.
- **While site is down:** PARTLY. The composer, the record and tests yes; per-symbol chains and candle look need the site.
- **Risk:** five symbols multiply chain reads; `tests/quant/odte-freshness.test.ts` and `heat-stack.test.ts` pin the Wiener card's place on Heatseeker.

### R-M4 · LOOK · ML Lab is empty
- **Owner's point:** There is nothing in ML Lab; fill it or remove it.
- **Now:** `MLProjectionPanel` under the closed fold "ML lab and the daily playbook" (`dashboard.tsx:783-792`). When the Python service does not answer, the panel shows "The ML lab is not running. Nothing here is a model output." with the reason and a button to show the empty frame (`MLProjectionPanel.tsx:947-961`). On Railway the service is never installed (see R-M1), so this is what he always sees.
- **Cause:** CONFIRMED. BY DESIGN in the sense that the empty state is deliberate and honest (`RAILWAY-DEPLOY.md:165-168`: "That is a supported state").
- **Fix:** Remove the ML Lab section from the Models tab now (one change with R-M2). Its content returns as the label and record on the forward-paths card when a model is installed and passes its gate (R-M1 stage B). The data logging keeps running (it does not need the panel). Keep `MLProjectionPanel.tsx` in the repo until stage B decides what is reused.
- **Proof:** update `tests/quant/quick-view.test.ts:36-38`; `tests/quant/ml-lab-not-running.test.ts` keeps testing the component file itself.
- **Depends on:** R-M2; R-M1 for its return; #380 and #383 merged first (both change `dashboard.tsx`).
- **Size:** S.
- **While site is down:** YES.
- **Risk:** `quick-view.test.ts` asserts the fold; the phone layout scan may open `models-detail`.

### R-M5 · CHECK · Pivot projection: were past levels useful, and do they include dark pool and unusual-volume levels?
- **Owner's point:** He likes it but has not used it; were the levels it gave before any good, and does it hold dark pool and big-volume areas.
- **Now:** `client/src/components/models/PivotProjection.tsx` (inside the closed "longer range" fold, `ModelsCards.tsx:150-163`), data `/api/pivot-projection` (`server/routes.ts:1742`), built in `server/pivotProjection.ts`. Its levels: prior-month classic pivots, prior-quarter Fibonacci pivots, gamma walls and flip from the desk's main snapshot (SPY, 45 days; `docs/LEVEL_SOURCES.md`), 20, 50 and 200-day averages, the top three "volume nodes" and RSI extremes (`pivotProjection.ts:1-13`). Two answers to his questions:
  1. Past usefulness: the only measure is "historical reactions (90d)" (`pivotProjection.ts:222-242`): how many of the last 90 daily closes came within 0.3% of TODAY's level and then moved 0.5% away within five sessions. It tests today's levels against the past, not the levels that were shown on past days, and nothing is saved. So there is no record of whether levels it gave earlier were reached.
  2. Dark pool and unusual volume: no. The "volume nodes" are bins of daily closing prices weighted by exchange volume from Schwab daily bars (`pivotProjection.ts:133-139`). FINRA off-exchange levels (`server/finraOffExchange.ts`) and the unusual-volume areas the Models chart uses (`shared/fractalLevels.ts` `AREA_TAG`) are not inputs.
- **Cause:** CONFIRMED.
- **Fix:** (a) The record: see R-X4 in plan-signals-shared.md. It is one source of the one weekly record, in R-X4's row shape and behind R-X4's one gate before a rate is shown (value: R-D18), not a pattern of its own. This item supplies only what is saved: the top levels once per session (the three nearest "magnet" and "key" levels each way), each graded when it is first reached or after 30 sessions: reached or not, closed back or through, by the yardstick in `shared/levelRecord.ts`. Show "of N levels given, M were reached within 30 sessions" in place of the in-sample count, which is relabelled "how often price turned near this price in the last 90 sessions (not a record of past levels)". (b) Add the unusual-volume areas as a source (they are computed already). Off-exchange levels are approved for the Chart tab's dark pool section only (AGENTS.md, 2026-12-13); showing them here waits on the owner's decision R-D13, and they are inferred, never prints.
- **Proof:** new `tests/quant/pivot-projection-record.test.ts`; extend `tests/quant/pivot-names.test.ts` if a source name is added. Record needs the live site to fill.
- **Depends on:** R-X4 (row shape and gate) and R-D18; R-D13 for off-exchange levels outside Chart; R-C6 (why 45-day); #380 merged first (it changes `PivotProjection.tsx`).
- **Size:** M.
- **While site is down:** PARTLY (rules and tests; no rows).
- **Risk:** `tests/quant/pivot-names.test.ts` pins label words; the confluence count changes when a source is added.

### R-M6 · LOOK · Multi-day forward cone is unused
- **Owner's point:** He has never had a use for it; is it worth keeping.
- **Now:** `MultiDayCone.tsx`, first block inside the closed "longer range" fold (`ModelsCards.tsx:153-157`). It draws 10 sessions of bands around the price from 30-session realized volatility scaled by VIX, Student-t tails, zero drift (`server/multiDayProjection.ts:5-37`). Its own header says coverage "has NOT been tested on held-out data" (`:23-24`) and it is "NOT a trained ML model". It duplicates what the main chart's Week view already shows from option prices (the priced range per session) and what the engine block shows; it adds no level.
- **Cause:** CONFIRMED (a second range for the same two weeks, from a weaker source, ungraded).
- **Fix:** Remove it from the Models tab. Nothing else reads the component (`grep` finds one mount). If the owner wants a 10-session range, the Week view's option-priced range is the one to keep, because it is the one with a record (`shared/projectionRecord.ts` grades bands at 1, 5 and 10 closes for the stock projection; the same rules can grade the index).
- **Proof:** source test that `ModelsCards.tsx` no longer mounts it; update the "longer range" label text and any test reading it.
- **Depends on:** #380 merged first (it changes `MultiDayCone.tsx`). The Chart plan's first draft listed this cone as a user of the shared range chart (R-C5); it is removed here, and R-C5 no longer lists it.
- **Size:** S.
- **While site is down:** YES.
- **Risk:** the fold's label "longer range: the 10-session range and the monthly and quarterly levels" (`ModelsCards.tsx:153`, `ModelsPanel.tsx:2407`) is read by `tests/quant/week-board.test.ts:366` and the phone layout scan.

### R-M7 · WORDS · Too much text and run-on sentences
- **Owner's point:** He does not want to sit and read strips like "vol elevated, bear, base, bull, last recal"; say it once, plainly.
- **Now:** The model view's face carries a header strip, a headline odds line (`ModelsPanel.tsx:2085`), a recalculation strip (`:2090`), a status strip (`:1002`), the audit box (`:611`), the levels rail (`:530-560`, about 15 rows with names such as "DECAY PULL ZONE" and "VOLATILITY FLIP"), a level legend (`:1364`), scenario footnotes (`:769-774`) and the chart's own notes. A comment in the code records an earlier count of 3,113 words over 11.6 screens (`ModelsCards.tsx:132-133`). I did not re-measure.
- **Cause:** CONFIRMED by the code layout; the current word count is UNKNOWN without the page.
- **Fix:** A straight-alpha pass on the model view only: the face keeps the chart, three level tiles (ceiling, turning point, floor) and one line of odds; the recalculation strip, status strip, audit box, the rail's Greek-named rows and every method note go behind one Details. Rail rows that survive use the four level-sheet names. Do it after R-M2 and R-M4 remove whole blocks, so words are not polished and then deleted.
- **Proof:** a face word-budget test for the model view beside the existing ones (`tests/quant/models-more-clarity.test.ts`, `model-chart-words.test.ts`); phone layout scan when the site is back.
- **Depends on:** R-X3, R-M2, R-D1, R-D7 (the three tiles' names); #382 merged first: it rewords `shared/modelLevelWords.ts` and `shared/modelChartWords.ts` and changes `tests/quant/one-set-of-levels.test.ts` and `model-chart-words.test.ts`, so the strings named here must be re-read on top of it.
- **Size:** M.
- **While site is down:** YES for the move and the tests.
- **Risk:** `tests/quant/models-more-clarity.test.ts`, `model-level-words.test.ts`, `model-chart-words.test.ts`, `audit-models.test.ts` and `models-fold.test.ts` pin many of these strings and test ids.

### R-M8 · SAME · Models levels differ from the Game plan's
- **Owner's point:** Tell him why the Models levels and the Game plan levels are not the same.
- **Now:** The Game plan card on Models (`client/src/components/models/GamePlanCard.tsx`, `shared/gamePlan.ts:1-14`, `server/gamePlan.ts:6-13`) mixes three sources on one card: the view's own turning point, ceiling and floor (on the SPX view these are the Signals map on Today and Week: the nearest expiry and the week's last expiry, `server/sharedLevels.ts:34-46` read at `server/models.ts:1194-1195`; they add up expiries within 45 or 100 days on Month and 3M, and within 2 or 7 days only for the fallback tagged "model's own count" and for views off SPX, `shared/levelScope.ts:12`); the call wall, put wall and dealer sign from Heatseeker for ONE expiry; and max pain from Outlook's chain audit. On the Today view the opening re-read takes over the ceiling, floor and turning point while it is "in charge" (`server/gamePlan.ts:8`). The model view's rail beside it shows the view's own set only, under other names. So "floor" and "put wall" are two numbers from two sets side by side. The Workspace "Game plan 0DTE" panel is a different component that I did not trace (it is another investigator's item, R-W15).
- **Cause:** BY DESIGN (`shared/levelScope.ts:1-6`; `docs/LEVEL_SOURCES.md`), and the card does not say so on its face.
- **Fix:** Level sheet steps 2 and 3 applied to this card: each tile carries its set chip and read time ("Week · read 3:10 PM ET"); the Heatseeker walls line is renamed by its expiry ("Dec 18 expiry: call wall, put wall") so it cannot be read as the view's ceiling and floor; when the opening re-read is in charge the card says "Morning read · 9:40 AM ET". No number changes.
- **Proof:** extend `tests/quant/game-plan.test.ts` (chips present, 40-word face budget still met at `FACE_WORD_BUDGET`).
- **Depends on:** R-X1 level sheet steps 2 and 3; R-D7; R-W15; R-D1; #382 merged first (it changes `shared/gamePlan.ts` by 61 lines, and its Details already say the ceiling and floor, the walls and max pain are "three measures"; build the chips on top of that).
- **Size:** S to M.
- **While site is down:** YES (words and chips), once #382 is merged or closed.
- **Risk:** the Game plan face is held to 40 words by `tests/quant/game-plan.test.ts` and the phone layout scan; chips count as words unless marked as data.

### R-M9 · BUG · Copy image shows past days and does not look like the tab
- **Owner's point:** Copied on a Wednesday night the image still showed Monday and Tuesday, the levels did not look current, and the picture does not look like what is on the Models tab. His words on the days: "we can't be showing Monday or Tuesday. It is Wednesday, so that's fine." So he accepts Wednesday's card on Wednesday night.
- **Now, the code path:** the button is `client/src/components/models/WeekImageButton.tsx`, mounted in the tab's head for every view (`ModelsPanel.tsx:2492`, `lead={<WeekImageButton />}`). On click it calls `fetchWeekBoard(qc).then(weekImageSpec)` (`WeekImageButton.tsx:32`). `fetchWeekBoard` (`client/src/components/models/weekBoardData.ts:24-26`) returns the copy already on the page if it is under five minutes old, else reads `/api/models/week-board`. The server (`server/weekBoard.ts:199-214`) builds the board with the server's clock (`Date.now()`), held 60 seconds. `buildWeekBoard` (`shared/weekBoard.ts:254-361`) lays it out and `weekImageSpec` (`:631-669`) turns it into the picture drawn on a canvas by `client/src/lib/weekBoardImage.ts`.
- **Why past days are listed, precisely:** the day list is always the five weekdays of the plan's week. `shared/weekBoard.ts:257-258`: `mondayIso` comes from the Week plan's window key and `cal = [0,1,2,3,4].map((d) => addDays(mondayIso, d))`. `:322-333` maps every one of the five to a card: a non-trading day is "closed", a day whose session has ended (`closedAt`, `:262`, against the server clock) is "done" and shows "Closed at" and "Day range" from its daily bar, a day still to come is "ahead" with its priced range. `weekImageSpec` passes all five on (`days: f.days.cards`, `:665`). No clock is stale and no cached payload is at fault: on a Wednesday night the code deliberately draws Monday, Tuesday and Wednesday as finished cards. The tests pin it: `tests/quant/week-board.test.ts:134` expects statuses `["done","done","ahead","ahead","ahead"]`, `:139` and `:258` expect five day cards. The image's chart also draws the last 10 finished daily candles (`IMAGE_PAST_SESSIONS = 10`, `:49`, `:339`).
- **Why it does not look like the tab:** the image is always the WEEK board, whatever view is on screen (`WeekImageButton.tsx:1-4`: "the button works from any Models view"). On the Today, Month or 3M view it copies a different screen from the one he is looking at. It is also drawn from data on a fixed 2000 by 1300 canvas in its own layout, "never captured from the page" (`weekBoardImage.ts:4-7`), so even on the Week view it is a poster, not the tab.
- **Levels "not updated":** the levels are the live Week plan (`server/gamePlan.ts:153-159`, short cache) and the image prints "As of" the plan's read time (`shared/weekBoard.ts:653`). After Friday's close, and on a holiday Friday, the plan's week has moved on while the model still prices the old week; the board then blanks the levels and says so (`server/weekBoard.ts:17-19`, `staleWeek`). On a Wednesday night the levels would be built on the last session's chain. I cannot confirm staleness beyond that without a payload.
- **Cause:** past days: BY DESIGN (code and tests say five cards, finished days marked done). Not looking like the tab: CONFIRMED. Stale levels: LIKELY a reading of finished-day cards as stale levels; UNKNOWN beyond that.
- **Fix:** Only the day rule is left to write here, and the rule itself is waiting on the owner's confirmation (R-D10); it is not chosen in this plan. What he said: Monday and Tuesday cannot be shown on Wednesday night; Wednesday is fine. The first draft's "Week so far: Mon 6,948 · Tue 6,961 · Wed 6,972" strip is removed: it dropped Wednesday as a card and kept Monday and Tuesday on the picture, which is the thing he said cannot be shown; it returns only if he asks for it. Whatever rule he confirms applies to the tab's "Day by day" card too, so the two match, and says what the image shows on Friday after the close. The other two parts of the first draft are not rebuilt: part 2 (the button copies the view on screen) is done on #382 (`WeekImageButton.tsx` there picks `weekImageSpec` or `horizonImageSpec` by view and names it); part 3 (the look) is largely done on #382 (one share card round a real chart, `shared/shareChart.ts`, `client/src/lib/shareCardImage.ts`), and #383 is the literal answer to "look exactly like the models tab" (the card as drawn, captured from the page: `client/src/lib/cardImage.ts`, `CardImageButton.tsx`). No third version of the image is drawn. Neither branch does the day rule: #382 still draws five weekday cards with finished ones "done" (`shared/weekBoard.ts:262,334` there). The two branches conflict on `client/src/lib/weekBoardImage.ts` (#383 edits it by 64 lines; #382 deletes it) and both change `tests/quant/week-board.test.ts` and the phone scan; one must be rebased on the other before either merges.
- **Proof:** after R-D10 is answered and on top of #382: change `tests/quant/week-board.test.ts` (lines 134-142 and 258 on `main`; line 135 on #382) to the confirmed rule, with a fixture for each weekday at 8 PM ET and one for Friday after the close. No test pins a day rule before he confirms it. A live look at one copied image on each view.
- **Depends on:** R-D10 (the day rule, waiting on the owner); #382 and #383 merged or closed first, with their conflict on `weekBoardImage.ts` resolved (R-D6); R-M10 and R-D11 (what may appear in a shared image); R-X5 for the look.
- **Size:** S to M (the day rule only, after #382 and #383 are settled).
- **While site is down:** NO for now: the rule is unconfirmed (R-D10) and it sits on two unmerged branches. Once he confirms it and the branches are settled, the rule and its tests are provable; the look needs the site.
- **Risk:** `tests/quant/week-board.test.ts` (five cards, statuses, "Closed at"), `tests/ux/phone-layout-scan.mjs` Part W6 (counts cards and reads the canvas texts); merge conflicts with #382 and #383, which touch the same files.

### R-M10 · OWNER · Which level to buy, which to sell, which to watch
- **Owner's point:** A range is not enough; mark the level to buy at, the level to sell at and the level to watch out for.
- **Now:** No Models card uses those words. The Game plan and the week board ban them outright: `BANNED_WORDS_RE` (`shared/gamePlanRules.ts:142`) lists buy, sell, take, will, target, bias and respect, and is checked on every string of the Game plan (`tests/quant/game-plan.test.ts:191-215`), the week board and its image (`tests/quant/week-board.test.ts:218-245`), the Trade Desk copy (`tests/quant/desk-stack.test.ts:343-392`) and by the phone layout scan. A rule-based version of the idea already exists for the personal edition only, on the 0DTE map: `shared/odteMap.ts:289-335` builds three zones, "dip" (the largest positive-gamma strike below the price, with the level under which the premise fails), "fade" (the wall above together with the top of the straddle range) and "no-trade" (a short-gamma pocket within 1% of the price); they are returned only when `opts.edition === "personal"` (`:292-293`), shown on `client/src/components/OdteMapCard.tsx:183-195`, and tallied against the settle (`shared/odteSettle.ts:30`).
- **Cause:** BY DESIGN until 2026-12-20 (the house rule); now allowed in the personal edition by AGENTS.md lines 51-56.
- **Fix, how the labels are derived (rules only, no judgement, versioned in one new pure file `shared/levelActionRules.ts`):**
  - Today view: reuse the 0DTE map's zones. "rule: buy zone" = the dip zone, shown with its fail level. "rule: sell zone" = the fade zone. "rule: watch" = the no-trade pocket and the turning point (a close through it changes which way hedging pushes). Record one tap away: the zone's settle tally and the option-level record's held and broke counts (`shared/optionLevelRecord.ts`).
  - Week view on SPX only, from the Game plan's own fields. The floor and ceiling labels are limited to views whose floor and ceiling are the calming kind: Today and Week on SPX, where they are the Signals map (`server/models.ts:1194-1195`). There: when the dealer sign at the price is long gamma (`plan.dealer.sign === 1`) and the price is above the hold line: floor = "rule: buy zone", ceiling = "rule: sell zone", hold line = "rule: watch".
  - Month and 3M views, any view off SPX, and Today or Week when the level shown is the fallback tagged "model's own count": no buy or sell label on the floor or ceiling. Those levels are the model's put-side and call-side count, a different kind of level, and the rule "dealers long gamma, floor holds" is argued for the calming kind only. A label there needs a separate rule for put-side levels, written, shown to the owner and carrying its own record; none is proposed here.
  - All of the above also waits on R-D7 (which calculation is the floor and ceiling).
  - On the Week view the rest of the rule is unchanged: When the dealer sign is short gamma (`-1`): no buy or sell label at all; ceiling, floor and hold line are all "rule: watch", because in that state the model says hedging adds to moves and levels are less likely to hold (the card's dealer line already says this, `GamePlanCard.tsx:77`). When the sign is not read: no labels, and the card says why. Record one tap away: the plan scorecard's hold-line grade (`shared/gamePlanRules.ts:156`, "grade_hold") and, once kept, each label's own count of reached and held.
  - Every label reads "rule: buy zone" with the rule's one-line text and its record on tap; never "buy here". Until a label has passed R-X4's one gate (value: R-D18) it shows counts only.
  - Edition: the server attaches `actions` to the plan only when `editionFromEnv() === "personal"` (`shared/edition.ts:11-14`), the same way the 0DTE map does; investor and demo get `null` and the client draws nothing. The words live only in the new file and its small renderer.
- **Which tests change:** (1) `tests/quant/no-advice-language.test.ts`: add `shared/levelActionRules.ts` (and the renderer file) to `EXEMPT` (lines 18-28) with the reason "personal-edition rule labels on levels (owner decision 2026-12-20)". Note that its `INSTRUCTION` pattern (line 15) does not match "buy zone" or "sell zone" as written, so the test would pass without the entry; AGENTS.md still requires the entry, and it protects against later wording. (2) The real blocker is `BANNED_WORDS_RE`: the labels must not pass through `gamePlanStrings` (`shared/gamePlan.ts:505-508`) or `weekBoardStrings`, or those tests fail. Keep `actions` a separate field with its own strings and add `tests/quant/level-actions.test.ts`: investor and demo editions yield null and no banned word in any plan string; personal yields labels, each with a rule id and a record or "no record yet"; short gamma yields watch only. `tests/quant/game-plan.test.ts` and `week-board.test.ts` stay untouched and keep guarding the descriptive strings.
  - One thing the owner must decide (R-D11): the "Copy image" picture is made to be pasted into other chats. AGENTS.md says showing buy and sell levels to other users is not approved. So the labels stay off the share image unless the owner says otherwise.
- **Proof:** the new test file above; a run of `tests/quant/no-advice-language.test.ts`, `game-plan.test.ts` and `week-board.test.ts` unchanged and passing.
- **Depends on:** R-D2 (decided); R-D7 (the floor and ceiling decision); R-M11 (same tiles, and the card he read is not yet identified); R-X1 (labels sit on level-sheet levels); R-D11 (the share image); #382 merged first. R-C12 (play card) and R-W15 step 5 (Game plan rungs) add no label of their own: any label there comes through this item's rule file, record and test.
- **Size:** M.
- **While site is down:** NO for now: it depends on the floor decision (R-D7), on R-M11's tiles and on the share-image decision (R-D11). Once those are settled the rule file and `tests/quant/level-actions.test.ts` are provable by tests.
- **Risk:** the phone layout scan checks the Models tab's on-screen text and Copy for AI for the banned words in the demo edition (`W6_BANNED`, `WS_BANNED`); the demo never gets labels, but a personal-edition scan would need an allowance. A label on a level with a poor record must show that record, or it reads as advice. The same banned-word list is guarded in more places than the three named above: `tests/quant/heat-stack.test.ts:13`, `tests/quant/opening-read.test.ts:267`, `tests/quant/chart-overlays.test.ts:19` and, on #384, `FLOW_BANNED` in `shared/flowRead.ts`; any label that leaks into those cards' strings fails. The edition defaults to personal when `BATCAVE_EDITION` is unset (`shared/edition.ts:11-14`), so every deployment without the variable shows the labels.

### R-M11 · LOOK · The level card needs colour and a tie to the 0DTE levels
- **Owner's point:** The row of put wall, floor, expected, ceiling and call wall is liked but is white and grey; colour it and show how it pairs with the 0DTE levels.
- **Now:** I could not find a card on `main` with exactly those five names in a row (searched `client/src` and `shared` for "expected" as a level name, and for "put wall" with "floor"; the nearest are the week image's chart labels "Ceiling, Hold line, Floor, Call wall, Put wall, Max pain", `shared/weekBoard.ts:347-351`, and the Game plan tiles). It was not found in pull request #382 either: the grader searched that branch for a level named "expect" or "expected" in `shared/horizonBoard.ts`, `shared/weekBoard.ts`, `shared/shareChart.ts`, `shared/gamePlan.ts` and `shared/periodRead.ts`. The card he liked is still unidentified; it may be a Discord card or a pasted image (R-M16, R-D16). Partly done on #382: levels carry tones (call, put, hold, pivot, pain) on the share chart, and the expiry table colours put wall and call wall (`shared/horizonBoard.ts:462-476` there); the on-tab Game plan tiles are not toned there. On `main`, the Game plan's three tiles are uncoloured: every value is `text-foreground` and every name `text-muted-foreground` (`GamePlanCard.tsx:64-71`); the week image's side cards are drawn grey on dark with colour only for calls and puts (`weekBoardImage.ts:16-19`).
- **Cause:** CONFIRMED for the Game plan tiles and the image (no tone); the exact card he read is not found.
- **Fix:** Give each level tile a tone by its role and side of the price: levels above in the terminal's call colour, levels below in its put colour, the expected or hold level neutral with a marker for the price now; the same tones on the image. Add a second line on each tile, "Today: 6,990" with its chip, so the Week (or Month) level and the Today-set level for the same role are read together; when they differ by more than a few points the tile says so in one word ("apart"). In the personal edition the R-M10 label sits on the same tile. Until the card he read is identified this can only be applied to the on-tab Game plan tiles, on top of #382, and that may not be the card he meant. The tiles' names "floor" and "ceiling" follow R-D7.
- **Proof:** extend `tests/quant/game-plan.test.ts` (tile tone and the Today line as data, word budget kept); `tests/quant/week-board.test.ts` for the image's tones.
- **Depends on:** R-M16 and R-D16 (which card), #382 merged first, #380 (it changes `GamePlanCard.tsx`), R-M8, R-M10, R-X1 level sheet steps 2 to 4, R-D1, R-D7, R-X5.
- **Size:** S to M.
- **While site is down:** NO until the card is identified: it was not found on `main` or on #382. After that, tones and the Today line are provable by tests; the colours need a live look.
- **Risk:** 40-word face budget; colour must not be the only signal (the scan checks contrast and text size).

### R-M12 · LOOK · (new) The Wiener map is not on Models and he could not find it
- **Owner's point:** "The wiener map, I'm not sure exactly where that went", said while on Models and naming it as the thing he wants. Not in the 59.
- **Now:** It is the last card of the Heatseeker tab, under "More detail" (`client/src/components/heatseeker/HeatLiveCards.tsx:8,46-48`, title "Path to the close · 0DTE Wiener map", `OdteForward.tsx:149`). The Models tab has no link to it. The ML Lab's empty state points to "the Today block at the top of the Signals tab" (`MLProjectionPanel.tsx:1018`), a third place.
- **Cause:** CONFIRMED.
- **Fix:** Make it the heart of the R-M3 card on Models. Until then, one line on Models' Today view: "Path to the close (0DTE Wiener map): open on Heatseeker", as a link. Correct the ML Lab pointer or remove it with R-M4.
- **Proof:** source test for the link; later covered by R-M3's tests.
- **Depends on:** R-M3; #382, #383 and #380 merged first for the link (Models files).
- **Size:** S.
- **While site is down:** YES.
- **Risk:** `tests/quant/heat-stack.test.ts` pins the card on Heatseeker; keep it there too until R-M3 ships.

### R-M13 · LOOK · (new) The main projected-path chart is liked but needs finishing
- **Owner's point:** "I like the visual, it is appealing, but we already determined we needed to correct it", and of the projected path "it doesn't look that good". Not listed on its own in the 59.
- **Now:** `client/src/components/models/ModelPathChart.tsx` (837 lines): past candles, hatched projected-range boxes per step, routes, level labels. Which correction was "already determined" is not stated in the transcript; the last recorded chart fixes are in `docs/MASTER_FIX_LIST.md` before this review.
- **Cause:** UNKNOWN (needs the owner to point at what is wrong on the live page, or the earlier note it refers to).
- **Fix:** Fold into R-M3: the forward-paths card is the "better" version of this chart for today. For the other views, list the specific faults from a live look before changing anything.
- **Proof:** live look first; `tests/quant/model-chart-layout.test.ts` and `phone-models-chart.test.ts` after.
- **Depends on:** the live site; R-M3.
- **Size:** unknown until looked at.
- **While site is down:** NO.
- **Risk:** the chart's layout tests pin label positions and spacing.

### R-M14 · NEW · (new) Long-dated flow tracked for months and used in the Models analysis
- **Owner's point:** "that's something we could even be tracking for months at a time and then conducting that within our models analysis". Not received by any Models item before (grade section 2, U4).
- **Now:** nothing on the Models tab reads flow. R-S6's first draft called feeding long-dated flow into Models "a later step" and no item took it. On #384 Big orders flags long-dated contracts on every expiry but keeps a flag 10 days (`KEEP_DAYS = 10`, `server/bigOrders.ts:21` there) and has no feed into Models.
- **Cause:** CONFIRMED (not built).
- **Fix:** the receiving half of R-S6 step 5 (plan-signals-shared.md). After R-S6's tracking exists and has a record: the tracked long-dated positions are shown on Models beside the horizon they fall in (the Month and 3M views), as described facts, each marked "inferred", next to that view's range (R-S6 step 4). They do not move a level or a path until a graded record says they should.
- **Proof:** with R-S6's tests; the record through R-X4.
- **Depends on:** R-S6, #384 and #382 merged first, R-X4, R-D4 for sides and real spreads.
- **Size:** M.
- **While site is down:** NO: it needs R-S6 (after #384) and months of tracked rows.
- **Risk:** inferred positions read as a forecast input; volume-times-price read as one buyer.

### R-M15 · CHECK · (new) Was the level card dated December 13 stale on December 16?
- **Owner's point:** "this one actually is updated. Is this updated to December 13th?", said on December 16 of the card with put wall, floor, expect, ceiling and call wall. No item asked whether that card was stale (grade section 2, U5).
- **Now:** the card is not identified (R-M16), so where its date comes from (a read time, a plan window, an expiry) cannot be traced in code.
- **Cause:** UNKNOWN.
- **Fix:** once the card is identified: trace what the date on it is and whether the levels under it were read on that date. Whatever the answer, the card carries the level book's chip with its set and read time, and the amber "last session" state when the read is old (R-X1's chip), so a three-day-old read cannot look current.
- **Proof:** a live look or a saved payload; the chip's states are tested in `tests/quant/level-book.test.ts` (R-X1).
- **Depends on:** R-M16 and R-D16; the live site; R-X1 step 1.
- **Size:** S.
- **While site is down:** NO.
- **Risk:** none to current behaviour.

### R-M16 · OWNER · (new) Which card showed put wall, floor, expect, ceiling and call wall
- **Owner's point:** "Has the put wall 600, the floor 6951, expect 6974, the ceiling 7000, the call wall 79", a row he liked (grade section 2, U6).
- **Now:** not found on `main` (see R-M11's search) and not found on #382 (the grader searched `shared/horizonBoard.ts`, `shared/weekBoard.ts`, `shared/shareChart.ts`, `shared/gamePlan.ts` and `shared/periodRead.ts` there for a level named "expect" or "expected"). It may be a Discord card or a pasted image.
- **Cause:** UNKNOWN.
- **Fix:** ask the owner (R-D16): he points at it on the live site or says where it came from. No code until then. R-M11 and R-M15 wait on the answer.
- **Proof:** none.
- **Depends on:** R-D16.
- **Size:** S.
- **While site is down:** NO: it waits on the owner.
- **Risk:** colouring and labelling a card he did not mean.

---

## Order within this tab

Outlook:
1. R-O5 and R-O3 (words only, tests prove them, no number changes). #380 changes `OutlookCards.tsx`; merge it first or these are rebased.
2. R-O1 record lines and headings (uses records that already exist).
3. R-O4 store and rules (so rows start the day the site returns).
4. R-O2 with R-O6 (the redraw), together with R-C5.
5. R-O7 after the level book's horizon sets exist (R-C6, through `/api/level-book`). R-O4's record is a source of R-X4.

Models:
1. Settle pull requests #382 and #383 (merge or close; they conflict on `client/src/lib/weekBoardImage.ts`, so one is rebased on the other), then #380. No Models item starts before #382 and #383 are settled, and no flow item (R-M14 here) before #384 is merged or closed.
2. R-M4, R-M6, R-M2: remove ML Lab, the multi-day cone and the second today-charts. Removal first, so later work does not polish blocks that leave.
3. R-M9: the day rule only, after the owner confirms it (R-D10), on top of #382 and #383; the other two parts are already on those branches.
4. R-M8 and R-M11: set chips, read times and tones on the level tiles (level sheet steps 2 and 3). R-M11 waits on R-M16 (which card he read) and R-D7; R-M15 with it.
5. R-M10: rule labels in the personal edition, on those tiles, with the new test; after R-D7 and R-D11, and on Today and Week on SPX only.
6. R-M7: the straight-alpha pass on what remains.
7. R-M12 then R-M3 with R-M1 stage A: the forward-paths card, built on #382's chart code, with its record as a source of R-X4.
8. R-M5: the pivot projection's record (a source of R-X4).
9. R-M1 stage B (install the Python model) only when the site is back, the owner has said yes to its Railway cost (R-D17) and enough sessions are logged. Stage C (a language model) last, if still wanted.
10. R-M13 after a live look.
11. R-M14 last: it needs R-S6's tracking and months of rows.

Why this order: removals and words can be proven by tests with the site down and make every later screen smaller; the record must exist before any model or buy and sell label is shown, because AGENTS.md requires both to carry their graded record.

## Things I could not determine

- (Settled by the grade.) What #382 and #383 contain is in the pull request paragraph at the top: R-M9's parts 2 and 3 are done there, its day rule is not; R-M11 is partly done there.
- Which card showed "put wall, floor, expected, ceiling, call wall". No card on `main` has that row, and it is not on #382 either (R-M16, R-D16).
- Whether that card, dated December 13 when read on December 16, was stale (R-M15).
- Whether the copied image's levels were truly stale on the Wednesday night, or whether finished-day cards were read as stale. Needs a saved `/api/models/week-board` payload.
- How many real sessions are in `spx_minute_bars` and `ml_feature_log` on the Railway volume, so how far the ML model is from its 60-session training gate.
- Whether Schwab streaming is entitled and working, which decides if candles can be built from the stream (R-M3).
- Whether QQQ, IWM and $NDX same-day chains read cleanly through `/api/odte/forward`; the route accepts any symbol but only $SPX is exercised in the code I read.
- The current word count of the Models face (R-M7), and which chart correction was "already determined" (R-M13).
- The Workspace "Game plan 0DTE" panel's level source (R-M8 touches it; it belongs to R-W15 and I did not trace it).
- Whether the owner wants buy and sell labels on the share image (it is pasted into other chats; AGENTS.md does not approve showing them to others): R-D11.
- The day rule for the copied image in the owner's words (R-D10), and "bull, base, bear" against #382's "upper, base, lower" (R-D12).

## Corrections applied

Numbers are those in the grade's section "Must fix before this plan is filed".

- 5: R-M8 (and the same sentence in R-M2): on the SPX view the Today and Week ceiling, floor and turning point are the Signals map (`server/models.ts:1194-1195`), not a sum of expiries within 2 or 7 days.
- 10: R-M9: the owner's "It is Wednesday, so that's fine" added; the fix reduced to the day rule only; the "week so far" strip removed; the rule marked as waiting on his confirmation (R-D10); the #382 and #383 conflict on `client/src/lib/weekBoardImage.ts` noted.
- 11: R-M11: "While site is down" changed from YES to NO until the card is identified; recorded that it was not found in #382 either.
- 12: R-M10: floor and ceiling labels limited to Today and Week on SPX (the calming kind); no label on the put-side levels of Month and 3M without a separate rule; the other banned-word guards added to Risk.
- 15: R-O7's Fix replaced by a pointer to R-C6 and `/api/level-book`; bar-level groups named by their bars (prior day, week, month, quarter, year), not by the option sets' names.
- 21: R-O4, R-M5 and R-M1 stage A point to R-X4 for the one row shape and the one gate (R-D18); each keeps only what it saves.
- 23: the pull request paragraph states what each branch holds; the Order section says no Models item starts before #382 and #383 are settled and no flow item before #384.
- Section 1 of the grade: the Copy image button's mount corrected to `ModelsPanel.tsx:2492` (R-M9).
- Section 2 of the grade: R-M14 (U4), R-M15 (U5) and R-M16 (U6) added; R-O5's owner's point corrected to an observation; R-M9's owner's point completed.
- Section 3 of the grade: R-M1 stage B waits on the owner's yes to its Railway cost (R-D17); the path words wait on R-D12; R-M3 starts from #382's chart code, not a new `shared/forwardPaths.ts`; R-M5's off-exchange levels wait on R-D13; R-M2's Daily Playbook hand-off to R-W15 marked as unspecified; R-M6 no longer counted as a user of the shared chart.
- Section 5 of the grade: "While site is down" changed for R-M9, R-M10 and R-M11 (each NO for now).
