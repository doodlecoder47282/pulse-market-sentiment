# Chart tab: plan for R-C1 to R-C17, plus seven items the list missed (R-C18 to R-C24)

Read-only investigation of `/home/claude/pulse-market-sentiment` (branch `docs/owner-review-2026-12-20`) on
2026-12-20. Nothing was seen live. Every "Now" line cites code that was opened. Corrected 2026-12-20 after the
independent grade (`/tmp/review-plan/grade.md`); the corrections applied are listed at the end of this file.

Pull requests (what each open branch holds for this tab, from the grade's section 4, which read every branch):
- **#384, `origin/feat/flow-contracts-structures`** (67 files). Big orders: every expiry out to 1,100 days for
  about 230 tickers, with a hit count per contract. Structures (`shared/structures.ts` there): verticals,
  calendars, diagonals, straddles, strangles, risk reversals and rolls, always "inferred", a roll confirmed by
  next-day open interest; no butterflies. For this tab: the Active Flow assembler's `spreads` input becomes
  `structures`, `shared/activeFlow.ts` loses 234 lines, `tests/quant/active-flow.test.ts` changes by 157 lines and
  `ActiveFlowSection.tsx` by 171; the alert filter that causes R-C7 is unchanged (line 91 there);
  `panels/ContractChartPanel.tsx` (53 lines) and `OdteContractChart.tsx` (46 lines) change; the gamma map's
  negative cells already move from red to amber (`TickerHeatmapCard.tsx` `cellStyle` there).
- **#383, `origin/feat/copy-image-cards`** (22 files; last commit WIP). A copy-image button on every card; it
  touches `panels/ContractChartPanel.tsx`, `panels/WatchlistPanel.tsx` and `dashboard.tsx`.
- **#380, `origin/feat/hmdi-wide-screens`** (69 files). No item here is done by it; it touches `dashboard.tsx` and
  `TickerHeatmapCard.tsx`.
- **#382, `origin/feat/models-horizon-boards`** (45 files). Models work; no Chart tab file named in the grade.
- **#366, local `feat/thermal-map-restyle`** (one commit; `ThermalHeatmap.tsx`, `EdgeInfo.tsx`). It touches no Chart
  tab file, but it tags the thermal `putWall` (the most negative total at or below the price,
  `server/thermalHeatmap.ts:294`) as "Floor" (`ThermalHeatmap.tsx:350` on that branch), which is the opposite kind
  of level from the Signals floor. See R-C17 and R-C19.

How the Chart tab is put together (needed to read the items): the price chart card is
`client/src/components/chart/ChartPriceCard.tsx`; under the chart it holds a closed section "news and social tone,
pivot magnets and the projection cone" (`TickerOutlookCard.tsx`, lines 312-316 of the price card). Active Flow is
`ActiveFlowSection.tsx`. "One ticker" is `TickerDesk.tsx` (the read, unusual volume areas, then five closed
workups: priced range, past moves, gamma map, unusual options, off-exchange levels). Net premium and the Contract
chart are `chart/ChartDeskPanels.tsx`.

---

### R-C1 · NEW · Every time frame on the chart
- **Owner's point:** he wants every time frame listed on the chart; in the same breath he found the buttons and said "never mind, that might not be a fix".
- **Now:** six buttons, `TIMEFRAMES = ["1D","5D","1M","3M","1Y","5Y"]` (`client/src/components/chart/chartData.tsx:28`), with bar sizes per frame at lines 34-41. The server accepts the same six (`server/routes.ts:616`, `server/ohlc.ts:21`, mapping at `server/ohlc.ts:109-114`). The TV engine (`TradingViewWidget.tsx:76-111`) passes only a bar size and shows TradingView's own range bar (`withdateranges: true`).
- **Cause:** BY DESIGN. The list overstates this one: the owner withdrew it in the same breath ("Actually, we do have the thing, so never mind"). The fix list still carries it as NEW; its text must be corrected. Built only if the owner still wants it.
- **Fix:** low priority. Add the three frames that are missing against a normal chart: 6M (daily), YTD (daily), Max (monthly, Schwab allows up to 20 years). Files: `chartData.tsx` (lists), `useChartData.ts:12` (type), `server/ohlc.ts` (mapping), `server/routes.ts:616` (allowed list). No wording change.
- **Proof:** a new pure test `tests/quant/chart-timeframes.test.ts` on the mapping (each frame gives a valid Schwab period and bar size). A live look to confirm Schwab answers the Max request.
- **Depends on:** the live site for the Max frame only.
- **Size:** S to M (4 files, small).
- **While site is down:** PARTLY (mapping and buttons; not the Schwab answer).
- **Risk:** `tests/ux/phone-layout-scan.mjs` taps `tf-1Y`; nine buttons may wrap at 390 px and trip the phone scan.

### R-C2 · WORDS · "Schwab sampled off-exchange", "FINRA off-exchange (inferred)"
- **Owner's point:** the two overlay names read as if the levels are not calculated properly.
- **Now:** the names are constants, `OVERLAY_NAMES` in `shared/chartOverlays.ts:30-34`; every line label is `name + price` (`levelLabel`, line 184). The basis sentences are `LEVEL_HOW` (lines 225-229). FINRA levels come from `darkPoolLevels` (`shared/activeFlow.ts:408`); Schwab's from `/api/offexchange/levels` (`client/src/components/chartOverlays.tsx:71-78`).
- **Cause:** BY DESIGN. The words "inferred" and "sampled" were chosen to stop the levels being read as trade prints (AGENTS.md, exception of 2026-12-13).
- **Fix:** say what was measured, with the days, and move the caveat to the chip and Details. Names become "Off-exchange level · FINRA daily volume" and "Off-exchange level · Schwab trades seen"; the line label adds the measure: "Off-exchange 512.30 · $1.2B on 4 days to Dec 15". Chip stays ("inferred" / "sample") so the honest state is still on screen. Files: `shared/chartOverlays.ts` only (names, `levelLabel`, `finraLines`, `schwabLines`); `OffExchangeCard.tsx:39` heading the same way.
- **Proof:** extend `tests/quant/chart-overlays.test.ts` (new names; still no banned word; still never "print").
- **Depends on:** nothing. Same change as the dark pool card's date line in R-C9; do them together.
- **Size:** S.
- **While site is down:** YES.
- **Risk:** pinned text: `tests/quant/chart-overlays.test.ts:101-107,123,151,180` and `tests/ux/phone-layout-scan.mjs:4249,4349` (a regex on the two names). All must change in the same commit. Longer labels may not fit beside the chart at 390 px.

### R-C3 · SAME · NVDA floor, turning point, ceiling, max pain against other tabs
- **Owner's point:** are 120, 124, 130 and 140 the same calculation as the NVDA levels elsewhere?
- **Now:** this fills the "not traced" row of `docs/LEVEL_SOURCES.md`. The banner over the chart (`GammaContextBanner.tsx`) reads `/api/gamma-levels` (`client/src/components/useChartData.ts:76-83`). For a ticker other than SPY that is `gatherPositioningForTicker` (`server/routes.ts:1341`, `server/tickerAlpha.ts:464-521`): one Schwab chain of 45 days, walls and turning point from `gexByStrikeFromChain` (`server/gammaProfile.ts:746-805`, every expiry within 45 days, open-interest weight), max pain over the same 45 days (`server/tickerAlpha.ts:397-410`). SPY takes the desk's main 45-day snapshot instead (`routes.ts:1316-1338`).
- **Cause:** CONFIRMED that it is the "Month" set (45 days), not the nearest-expiry set Signals uses. So against Signals, Heatseeker (one expiry) and the Models Today and Week views the numbers will differ by design. Nothing on the banner says "45 days": it prints "NVDA · 1D", the chart's time frame (`GammaContextBanner.tsx:153-155`), while the server ignores `tf` (`routes.ts:1307-1361` never reads it). That chip is misleading.
- **Fix:** replace the time-frame chip with the set and read time: "Month set (expiries within 45 days) · chain read 3:10 PM ET". Level sheet steps 2 and 3. Then see R-C19: the same tab carries a second definition under the same words.
- **Proof:** extend `tests/quant/chart-banner-words.test.ts` with the scope chip text; a live payload to compare NVDA on Chart, Models and Heatseeker.
- **Depends on:** R-X1, R-C19, R-D1 (names), R-D7 (which calculation the banner's "floor" and "ceiling" are; the chip can ship before it, the names cannot change before it).
- **Size:** S for the chip.
- **While site is down:** PARTLY (chip yes; the comparison needs a payload).
- **Risk:** `tests/quant/chart-banner-words.test.ts` pins the pill ids and labels.

### R-C4 · CHECK · The lean is "neutral, 0" on most tickers
- **Owner's point:** ticker after ticker shows "neutral, lean 0, no lean either way", so the tab never commits.
- **Now:** that headline is the older outlook card (`TickerOutlookCard.tsx:413-426`, "NEUTRAL" and "lean 0"). The score is `leanScore` (`server/outlookVerdictMath.ts:82-89`) and the line is `LEAN_LINE = 25` (line 92), applied in `server/tickerOutlook.ts:126-129`. Inputs are headline tone and chatter tone only; option positioning was taken out on 2026-11-30 (lines 61-75).
- **Cause:** CONFIRMED from the code. Three things give neutral: (1) no headline scored up or down returns exactly 0 (`outlookVerdictMath.ts:83`), which is the "lean 0" he saw; (2) headline tone is diluted, because the divisor counts every headline including the ones with no direction (`server/tickerAlpha.ts:535-543`), so with a typical score of 50 at least half of all headlines must point the same way to reach 25; (3) with chatter, the score is the plain average of the two (`outlookVerdictMath.ts:87`), and chatter is halved under 20 posts (`tickerAlpha.ts:549`). Neutral is any score from -24 to +24. The line is "hand-set, with no record behind it" (comment at line 91).
- **Stored record:** yes, two. `outlook_leans` (ticker, day, direction, score; `server/outlookRecordStore.ts:17-27`) holds this card's first read per session, neutral reads included. `lean_calls` (`server/tickerLean.ts:27-39`) holds the other lean (R-C18), "none" included. Both live in the SQLite file on the Railway volume, so the share cannot be counted while the site is down.
- **Fix:** (a) a read-only count: `GET /api/lean-share` returning, per table, how many reads were up, down and none, by ticker and overall, with n; (b) on the card, tell "no headline scored" (missing) apart from "scored and netted to 0" (neutral): the headline should read "No read: no headline scored" and not "NEUTRAL lean 0"; (c) do not move the 25 line until (a) has numbers. The better fix is R-C18: lead with one lean.
- **Proof:** new `tests/quant/lean-share.test.ts` on a pure counter; extend `tests/quant/outlook-verdict-audit.test.ts` for the missing-against-neutral wording. The real share needs the live database.
- **Depends on:** the live site (database), R-C18. The owner's ask for ML or a language model on this tab's outlook is not dismissed here: it is R-C22, which waits on R-D9 (today's rule allows a model forecast on Models only).
- **Size:** M.
- **While site is down:** PARTLY (counter and wording; not the count).
- **Risk:** `tests/quant/outlook-verdict-audit.test.ts` and `outlook-sentence.test.ts` pin `leanScore`, `LEAN_LINE` and the thesis sentences.

### R-C5 · LOOK · The 60-session cone, "Q50", "Q25"
- **Owner's point:** the labels are unexplained, the cone is not good to look at, and the calculation should be checked first.
- **Now:** drawn in `TickerOutlookCard.tsx:539-631` from `/api/ticker-projection?days=60` (lines 305-313). Calculation in `server/tickerProjection.ts:104-189` and `server/tickerConeMath.ts`: the stock's own at-the-money implied volatility per expiry, interpolated to each session's close; no drift; fat-tailed daily shocks. `coneBandsFromVariance` (`tickerConeMath.ts:275-285`) gives five prices per day: q10, q25, q50, q75, q90. Meaning: q10 to q90 is the range that holds the price 8 times in 10 by that day; q25 to q75 holds it half the time; q50 is the middle line, and it is set to today's price (`q50: spot`, line 281). The face says "50% band (q25-q75)", "80% band (q10-q90)", "zero drift · Student-t(4) tails · coverage untested", "not ML".
- **Cause:** CONFIRMED for the words. The cone has no direction by construction, so its middle line carries no information. The math has a unit test (`tests/quant/r3-1.test.ts`) but the bands have never been graded: the card says "coverage untested". The Models tab's stock projection is a second cone with its own code and a graded record (`shared/projectionRecord.ts:1-20`, `server/stockProjection.ts`); the Chart cone is not in that record.
- **Fix:** two steps. (1) Words only: "Range by date (from option prices)"; legend "half the time inside", "8 times in 10 inside", "centre = today's price (no direction)"; drop "q" codes and the "Student-t" line to Details. (2) Redraw: last 60 sessions of closes, then the range ahead as two shaded steps with end marks at 1 week, 1 month and 60 sessions ("by Jan 15: 112 to 138"), and horizontal lines to the named levels (ceiling, floor, turning point). One shared chart component with R-O2, which asks for the same thing. (The first draft also listed R-M6 as a user; the Models plan removes the multi-day cone, so it is not one.) Before step 2, save and grade the cone in the existing projection record so "verified" has a number.
- **Proof:** `tests/quant/r3-1.test.ts` (existing math); new `tests/quant/cone-words.test.ts` for the labels; the projection record for coverage (needs live sessions).
- **Depends on:** R-O2 (one component), R-X4 (record), the level sheet step 2 for names, R-D7 for the level lines' names, R-X5 for the look of step 2. The owner's "not ML" remark on this card is R-C22.
- **Size:** S for step 1, L for step 2.
- **While site is down:** YES for step 1 and the chart on fixture data; coverage needs live.
- **Risk:** no test pins the cone text; `tests/quant/phone-layout.test.ts` pins layout around "pivot magnets" in the same card.

### R-C6 · NEW · Pivot magnets, "45-day floor", levels by horizon
- **Owner's point:** why 45 days, and he wants levels for same day, a week, a month and a year.
- **Now:** the list is `sortedPivots` (`TickerOutlookCard.tsx:329-334`, top six by how many sources agree) drawn at lines 820-866. Level codes come from `server/pivotProjection.ts:303-342` (monthly and quarterly pivots, three gamma levels, moving averages, busy prices). The words are built in `shared/pivotNames.ts`: `callWall` becomes "45-day ceiling", `putWall` "45-day floor", `gammaFlip` "45-day turning point" (lines 27-30). The gamma levels are passed in from the ticker's own 45-day chain (`server/tickerOutlook.ts:253-265`).
- **Cause:** BY DESIGN. "45-day" was added on purpose so the same word would not sit on two prices (`pivotNames.ts:24-26`). 45 days is simply the chain length every ticker read asks for (`tickerAlpha.ts:486`). The reason is not on the card's face.
- **Fix (the one full spec for levels by horizon; R-O7 points here):** first version: a four-row "Levels by horizon" table on the Chart tab: Today (nearest expiry), Week (within 7 days), Month (within 45), Quarter (within 100), each with ceiling, floor, turning point and read time. No second endpoint: the rows are read from `GET /api/level-book?symbol=&set=` (R-X1, plan-signals-shared.md). This item is the work that extends `levelBook(symbol, set)` in `server/sharedLevels.ts` to single tickers for Today, Week and Quarter from one chain read (the server already builds these sets for Models: `server/models.ts` `DTE_MAX`, `shared/levelScope.ts`); the level book's first step offers them for SPX only. The separate endpoint and the separate test file of the first draft are withdrawn. The names "floor" and "ceiling" in the table follow R-D7. Bar levels (pivots, prior highs and lows) are not in this table and never use the four set names; their groups are named in R-O7. A Year row is new work and comes last: Schwab lists long-dated expiries but the chain request must be widened and the cost in requests measured, and open interest a year out is thin, so such a "level" would be weak and must say so. Levels for one chosen expiry are R-C23. Level sheet steps 1 to 4.
- **Proof:** extend `tests/quant/level-book.test.ts` (R-X1's test file: one fixture chain for a single ticker, four sets, each set only counts its expiries, each level carries its definition id); extend `tests/quant/pivot-names.test.ts` if names change. Live look for request cost.
- **Depends on:** R-X1 step 1 (the level book and its route, which this extends), R-D1, R-D7, R-C3, R-C19, R-O7 (pointer to this block), the Schwab request budget (summed in R-S6).
- **Size:** L.
- **While site is down:** PARTLY (pure set builder and table on fixtures).
- **Risk:** `tests/quant/pivot-names.test.ts` pins "45-day floor"; a wider chain request adds Schwab calls per lookup.

### R-C7 · BUG · Expired contracts in Active Flow
- **Owner's point:** on Dec 16 the list showed contracts that expired Dec 14; a whale "still open" that expires tomorrow should say so; rolled should be told apart from closed.
- **Now:** one assembler, `shared/activeFlowAssemble.ts`. "Whales still open" drops a row when `status === "EXPIRED" || expiry < today` (line 62, used at 103-104), with `today = etDate(nowMs)`, the Eastern date as a `YYYY-MM-DD` string (line 65; `shared/exchangeCalendar.ts:300`). Spreads keep `expiry >= today` (line 133). "Latest alerts" has no expiry test at all: it keeps every alert fired in the last 7 days (`a.detectedAt >= cutoff`, lines 84-86; `WINDOW_DAYS = 7`, `shared/activeFlow.ts:26`). `AlertRow` has no expired field and the row is greyed only when open interest shows it closed (`ActiveFlowSection.tsx:112-114`).
- **Cause:** CONFIRMED and reproduced. The whale gate only flags contracts 1 to 3 days from expiry (`server/flowConfig.ts:76-77`) and the alert list looks back 7 days, so most of the "Latest alerts" table is expired contracts by construction. A call flagged Fri Dec 11 for Mon Dec 14 stays listed until Dec 18. A scratch test outside the repo (`/tmp/review-plan/scratch/c7.test.ts`, now Dec 16 11:00 ET) returned `alerts: ['2026-12-14']` while the whale rows held only the Dec 16 contract. `tests/quant/active-flow.test.ts:329-331` covers the expired whale row but nothing covers alerts.
- **Fix:** in `shared/activeFlow.ts` add `expiryState(expiry, nowMs)`: "expired" (date passed, or today after the session close), "today", "tomorrow" (next trading day), or null. Add it to `AlertRow` and `WhaleRow` in the assembler. Screen: expired alerts leave the face table and sit in Details under "Expired" in grey with "expired Dec 14"; the header reads "2 live alerts · 3 expired"; whale rows get a chip "expires today" or "expires tomorrow"; a whale is dropped at the close on expiry day by the same rule (today it waits for the tracker's status flip at 4:30 PM ET, `server/whaleFollowThrough.ts:334-341`). Chart markers keep every alert (they mark a past event). This first step is still needed after #384: the alert filter is unchanged on that branch (`a.detectedAt >= cutoff` at `shared/activeFlowAssemble.ts:91` there). It must be written on top of #384, where the assembler's `spreads` input is `structures`, `shared/activeFlow.ts` loses 234 lines and `ActiveFlowSection.tsx` changes by 171. Rolled against closed (the second step of the first draft) is withdrawn: it is already done by #384's structures reader, which pairs rolls and confirms one by next-day open interest (`shared/structures.ts:95,314-317` there), always labelled "inferred". A true roll needs trade-by-trade data (R-D4).
- **Proof:** extend `tests/quant/active-flow.test.ts`: Dec 14 expiry on Dec 16 is expired and off the face; expiry day before and after the close; "tomorrow" across a weekend; the header count. The fixture and the header assertions are written on #384's version of the test file (it changes by 157 lines there); no roll-hint fixture is added, since #384's `tests/quant/flow-structures.test.ts` covers rolls. No live look needed.
- **Depends on:** #384 merged or closed first (same files; see Fix). R-D4 for true rolls.
- **Size:** M (shared module, assembler, section, sample, test).
- **While site is down:** YES, once #384 is merged or closed.
- **Risk:** `tests/quant/active-flow.test.ts:301-302` pins the header line's ending (" · 0 alerts", " · alerts not read"); `tests/ux/phone-layout-scan.mjs:4385,5039` counts `flow-alert-row` in the sample; the sample (`server/activeFlowSample.ts`) has no expired contract and needs one.

### R-C8 · NEW · Large long-dated spreads
- **Owner's point:** he wants big spreads months to two years out (verticals, calendars, butterflies), grouped, the largest per horizon.
- **Now:** on `main`, `pairSpreads` (`shared/activeFlow.ts:316-349`) pairs only verticals, from the five-minute record `contract_vol_5m` (`server/contractVolume.ts:26-42`), and a ticker's chain is asked for 45 days out (`server/tickerAlpha.ts:486`), so long-dated contracts never enter the record. That is true of `main` only. #384 already reads every expiry and pairs calendars, diagonals and rolls (`shared/structures.ts` there); it has no butterflies, no "biggest per horizon" grouping and keeps flags 10 days.
- **Cause:** BY DESIGN and a data limit on `main`; partly done by #384. A pair is a match of timing and size in chain snapshots, "never a confirmed order" (`shared/activeFlow.ts:705`).
- **Fix:** see R-S6 in plan-signals-shared.md: one item for the gap #384 leaves (tracking beyond 10 days, butterflies, biggest per horizon, the Models range beside each group, the feed into Models). This block's own job design and its `tests/quant/long-dated-positions.test.ts` are withdrawn.
- **Proof:** as R-S6.
- **Depends on:** R-S6 (the one block), #384 merged first, R-D4 for real spreads.
- **Size:** L (counted once, in R-S6).
- **While site is down:** as R-S6: NO until #384 is merged, then PARTLY.
- **Risk:** as R-S6.

### R-C9 · CHECK · Dark pool levels: when taken, and a one-year view
- **Owner's point:** the three levels carry no date, and he wants a year with the volume spikes marked.
- **Now:** `darkPoolLevels` (`shared/activeFlow.ts:408-421`): each day's FINRA off-exchange shares times that day's typical price from Schwab's daily bar; days within 0.5% of each other form a level; top three by dollars over 30 days (`DARK_WINDOW_DAYS`, line 48). The face shows price and dollars only (`ActiveFlowSection.tsx:349-354`) and a chip "daily, through <date>" (`darkStateChip`, line 655); each level's days are already computed (`DarkLevel.days`) but shown only in Details (`shared/activeFlow.ts:721`). The store keeps 45 days (`server/finraOffExchange.ts:27`). Weekly chip: "FINRA weekly: not connected" unless both `FINRA_API_CLIENT_ID` and `FINRA_API_CLIENT_SECRET` are set (`server/finraParse.ts:49-52`); nothing else switches it.
- **Cause:** CONFIRMED for the missing date. A level can be up to 30 days old and far from today's price with nothing on its face to say so.
- **Fix:** (1) under each level, its days: "Dec 3, Dec 4 · 2 days"; one line "measured from FINRA's daily files, Nov 16 to Dec 15". (2) One-year view: a bar per day of off-exchange volume with the days that stand at least three times the 20-day median marked, and the price that day. It needs a one-off backfill of about 250 daily files (same keyless source, already approved) and `KEEP_DAYS` raised; every file holds every symbol, so keep only tickers on the watchlist and scan list for days older than 45 to limit the database. (3) The weekly figure is the owner's key (R-D5).
- **Proof:** extend `tests/quant/active-flow.test.ts` (face line with days; spike rule on a fixture year). Live: confirm FINRA still serves files a year back, and check the level prices (R-C20).
- **Depends on:** R-D5 (key), R-C2 (same wording pass), the live site for the backfill.
- **Size:** S for dates, L for the year view.
- **While site is down:** YES for dates; PARTLY for the year view.
- **Risk:** `tests/quant/active-flow.test.ts` pins `DARK_FACE_NOTE` and the dark Details lines; the 40-word card budget in `phone-layout-scan.mjs`.

### R-C10 · OWNER · Insider filings "not connected"
- **Owner's point:** insider filings say not connected on every ticker; connect them and keep them current.
- **Now:** `secContact` (`server/secEdgar.ts:55-59`) takes `SEC_USER_AGENT`, or when that is empty `BATCAVE_SEC_USER_AGENT`. It returns nothing, and the reader answers `not_connected` with no request made (`secEdgar.ts:274`), when neither is set, or when the value has no "@", is longer than 200 characters, or contains a line break. The chip is "not connected" (`shared/insiders.ts:332`) and the face line "SEC contact not set; insider filings not read" (line 25).
- **Cause:** CONFIRMED as a setting, with one trap: a value without an email address (for example "Batcave/1.0") is treated as not set, and the reason still says "neither SEC_USER_AGENT nor BATCAVE_SEC_USER_AGENT is set" (`secEdgar.ts:274`). If the owner did set one, that message is wrong.
- **Fix:** owner: in Railway set `SEC_USER_AGENT` to a name and a real contact email, for example `Batcave name@domain`. Code (small): make the reason tell the two cases apart ("set, but it has no contact email" against "not set"), and show the variable name in Details only. No answer is cached for this state (`server/insiderRoute.ts:27`), so it clears on the next read.
- **Proof:** extend `tests/quant/insider-filings.test.ts` (set-without-email gives its own reason). Live look after the variable is set.
- **Depends on:** R-D5 (Railway variable), the live site.
- **Size:** S.
- **While site is down:** PARTLY (the message; not the connection).
- **Risk:** `tests/quant/insider-filings.test.ts` pins `INSIDER_NOT_CONNECTED` and the `secContact` cases.

### R-C11 · WORDS · Some tickers show no active flow or other sections
- **Owner's point:** on some tickers whole sections are empty and nothing says why.
- **Now:** whales: a ticker off the scan list gets state `not_scanned` (`server/activeFlow.ts:43-50`); the list is SPX, QQQ, SPY and twelve large names unless `FLOW_PRIORITY` or `FLOW_WATCHLIST` say otherwise (`server/flowConfig.ts:38-42,72-73`). The face says "Not read: X is not on the whale scan list." (`shared/activeFlow.ts:629`). Spreads: "no chain read for X in the last 7 days" (`activeFlowAssemble.ts:129`). Dark pool: an index has no share volume (line 149). Gamma banner: "not available for X: no option-chain levels were returned" (`GammaContextBanner.tsx:114-118`). A chart symbol with no options makes the cards below show the last ticker that has them (`TickerDesk.tsx:41`).
- **Cause:** CONFIRMED. Each card states its own reason in its own words, the scan list itself is only in Details, and there is no one line for the ticker.
- **Fix:** one strip under the ticker name, built from the states already in the replies: "NVDA: whales scanned · spreads read · dark pool read · insiders not connected", each chip opening its reason. For "not scanned" say what to do: "Whale scan covers 15 tickers; X is not one of them." No new data. Files: a small pure composer in `shared/` and one strip in `TickerDesk.tsx`.
- **Proof:** new `tests/quant/chart-coverage-strip.test.ts` (each state gives one chip and one plain reason; a failed read never reads as "none").
- **Depends on:** R-C10 (its chip), R-C21, #384 merged first (the strip reads Active Flow's states, and that card and its assembler are rewritten there).
- **Size:** M.
- **While site is down:** YES.
- **Risk:** adds words to the face; the phone scan's word budget if the Chart cards are under it.

### R-C12 · WORDS · "The read" as step by step
- **Owner's point:** the read should tell an average person how to use the tab, in steps.
- **Now:** `TickerReadCard.tsx`: the direction call (`LeanBlock`, drawn at line 318; sentence from `leanPlain`, `shared/tickerLean.ts:256-282`: "NVDA leans down right now: a slight lean (40 of 100, where 50 is the middle)"), five tiles, a "How to play NVDA" block with both sides by rule (`shared/tickerPlay.ts`), then record lines on the face ("Saved for the record today...", lines 178-181 and 382-385 of the card). Sentences come from `shared/tickerRead.ts:117-148`.
- **Cause:** BY DESIGN: the parts exist but are not ordered as steps, and three record blocks sit on the face.
- **Fix:** a three-step face, same numbers: "1. Direction: leans down, slight (40 of 100). 2. Levels: floor 120 below, ceiling 130 above. 3. By Fri Dec 18 options price 115 to 133." Then "How to play" as it is. Record lines, "what would change it" and "how this was counted" go into one Details (R-X3). Step 2's words "floor" and "ceiling" follow R-D7 (on this card they come from the thermal read, where the floor is the most negative total; see R-C19). No buy or sell label is added by this item. The first draft added "rule: buy zone" and "rule: sell zone" to the two play sides in one sentence, with no rule file, no record source and no test, which AGENTS.md does not allow ("with the rule and its record one tap away"). If labels are wanted on the play card they come from R-M10's rule file (`shared/levelActionRules.ts`), with a rule written there for this card, its record, and `tests/quant/level-actions.test.ts`, in the personal edition only; until that exists the card keeps today's words in every edition.
- **Proof:** extend `tests/quant/ticker-read.test.ts` and `tests/quant/lean-display.test.ts` (step lines built from the same inputs; no number changes); `tests/quant/no-advice-language.test.ts` and `tests/quant/ticker-play.test.ts` must still pass unchanged, since no label is added here.
- **Depends on:** R-X3, R-C18 (one lean), R-C14 (step 3's sentence), R-D7 (step 2's names); R-M10 and R-D2 only if labels are later added through R-M10.
- **Size:** M.
- **While site is down:** YES.
- **Risk:** `tests/quant/ticker-read.test.ts:51` pins the range sentence; `tests/quant/ticker-flow.test.ts` reads test ids in this card. Guards against buy and sell words that any later label must not trip: `tests/quant/ticker-play.test.ts:53` bans "buy" and "sell" in the play card's notes, and `BANNED_WORDS_RE` (`shared/gamePlanRules.ts:142`) guards every Game plan string.

### R-C13 · LOOK · Unusual volume areas
- **Owner's point:** he likes it; the "10 sessions" and record lines should go behind Details; short-term only, and longer-term levels matter too.
- **Now:** `VolumeAreasCard.tsx`. Correction to the list: the dates on this card are not option expiries. An area is a price band where the stock's five-minute bars traded at least 3 times their usual volume (`shared/volumeAreas.ts:22`), and "Dates it traded" are the sessions that did it, out of the last ten (`server/volumeAreas.ts:15,49`). The basis line ("10 sessions, 3,900 five-minute bars read...") and two record lines are on the face (card lines 92-100).
- **Cause:** BY DESIGN for the ten sessions (Schwab's minute bars reach back about that far; not verified here). CONFIRMED for the face text.
- **Fix:** (1) move the basis and record lines into one `CardDetails`, keep one chip "last 10 sessions" (R-X3). (2) Long-term areas: a second view "1 year" from daily bars: price bands holding the most volume on days at least 3 times the 20-day median. The pivot card already computes "busy prices" from six months of daily bars (`server/pivotProjection.ts:340-342`); reuse that with a one-year read and show at most three, so the card is not cluttered. One toggle: "10 sessions | 1 year".
- **Proof:** extend `tests/quant/volume-areas.test.ts` (daily-bar areas on a fixture; the line wording). A live look for the one-year read.
- **Depends on:** R-X3; R-M5 asks whether the pivot projection includes these levels (same data).
- **Size:** S for step 1, M for step 2.
- **While site is down:** YES for step 1; PARTLY for step 2.
- **Risk:** `tests/quant/volume-areas.test.ts` pins `areasLine`; the gamma map's copied picture reads the same endpoint (`TickerHeatmapCard.tsx:61-66`).

### R-C14 · WORDS · "Options price NVDA by the close on..."
- **Owner's point:** "the middle half", "the middle 80%" and "the middle of it" do not read, and it does not say how to use it; "Nothing saved for the record yet" should not be on the face.
- **Now:** `rangeRead` in `shared/impliedRange.ts:96-135`: heading "Where options price NVDA to finish by the close on <date>"; lines "The middle half of the pricing: A to B.", "The middle 80% of the pricing: C to D.", "The middle of it is X, ... below the price now." The save line is `notSavedLine` (lines 409-415) and it is drawn on the face (`TickerRangeCard.tsx:132-136`) with two record lines. The read card's tile repeats "the middle 80% of the pricing" (`TickerReadCard.tsx:327`), and `shared/tickerRead.ts:121` has the sentence form.
- **Cause:** CONFIRMED: the owner's "middle of the middle" is these three lines read one after another.
- **Fix:** one line and one use line. "By the close on Fri Dec 18, options price NVDA between 115 and 133 (8 times in 10), most likely 120 to 128 (half the time). Centre 124." Use: "Inside 120 to 128 is the expected week; outside 115 to 133 is a move options did not price." Save and record lines go to Details with a small chip ("saved 10:02 AM" or "not saved: closed"). The numbers do not change.
- **Proof:** update `tests/quant/implied-range.test.ts` (lines 41-43, 102, 206-207 pin today's sentences) and `tests/quant/ticker-read.test.ts:51`.
- **Depends on:** R-X3, R-C12 (step 3 uses this line).
- **Size:** S to M (`shared/impliedRange.ts`, `shared/tickerRead.ts`, two cards, two tests).
- **While site is down:** YES.
- **Risk:** `shared/stockProjection.ts:70` and its test use the same "middle 80%" words on Models (R-M7): change both or the tabs will speak differently.

### R-C15 · CHECK · Contract chart: exact? stops at the 18th, no volume on Chart
- **Owner's point:** is the contract chart exact; it only lists out to the 18th; Chart shows no volume while Workspace shows some; the details pane looks poor.
- **Now:** one component in both places. `ChartContractPanel` (`chart/ChartDeskPanels.tsx:50-57`) draws `ContractChartPanel` on the Chart tab and on a board; the only differences are the panel height (`size`), the instance id and the Copy for AI name. It lists the ticker's 40 contracts with the most premium in the latest session of the five-minute record (`server/netPremium.ts:139-162`) and draws `OdteContractChart` from `/api/net-premium/contract` (`ContractChartPanel.tsx:55-62,110-114`). Volume bars are contracts added between two reads of the chain (`contract_vol_5m.vol`); volume traded before the first read that day is kept as `baseline` with no time and is not drawn (`shared/netPremium.ts:11-13`). The price line is one last price per five minutes (`ContractChartPanel.tsx:80`).
- **Cause:** LIKELY, needs a payload. Not exact: it is an estimate (the card's own chip says "estimate"), one price and one side per five-minute step. No volume on Chart: a ticker looked up for the first time has its whole day in the baseline and nothing added since, and after the close nothing more is added (`server/contractVolume.ts:178-181`); the server's own reason is "recorded, but no volume added after its first read" (`netPremium.ts:188`). Workspace showed volume because its ticker (SPY, or the 0DTE tracker's live chart, `LiveOdteTracker.tsx:655`) is read all session. Stops at the 18th: the list is top 40 by premium, which near-dated contracts fill, and the record holds nothing past the 45-day chain. Details pane: built for the 0DTE tracker; with the stored source the spot is `NaN` (`client/src/components/panels/ContractChartPanel.tsx:113`), so Spot, Moneyness, Dist ATM, Last trade side, Last trade and Δ Volume all print a dash (`OdteContractChart.tsx:604-640`).
- **Fix:** (1) when no step added volume, say so in the volume pane in plain words with the day total: "No volume timed yet: 41,200 traded before this ticker was first read today." (2) an expiry picker above the contract list so every expiry in the record is reachable, not only the top 40. (3) the details pane shows only rows that have a value for a stored contract, and passes the underlying's price so moneyness prints. (4) keep "estimate" on the face. Same change answers R-W8: the two were specified separately (a plain line here; a grey baseline bar plus a per-minute watch list there). They are compatible, and one written spec covering both is needed before either is built.
- **Proof:** extend `tests/quant/net-premium.test.ts` (a contract with baseline only gives the "not timed" state and line; contracts by expiry). A live payload to confirm the cause on NVDA.
- **Depends on:** R-W8 (same panel, one spec), #384 (it changes `panels/ContractChartPanel.tsx` by 53 lines and `OdteContractChart.tsx` by 46) and #383 (it also touches `panels/ContractChartPanel.tsx`): write this after both merge. The live site to confirm.
- **Size:** M.
- **While site is down:** PARTLY (states, picker and pane on fixtures; the cause needs live).
- **Risk:** `tests/ux/phone-layout-scan.mjs` and `tests/quant/widget-stack.test.ts` reference `desk-contract`; `OdteContractChart` is shared with Heatseeker and the live tracker.

### R-C16 · NEW · Net premium: longer frames, the calculation, a record of what price did
- **Owner's point:** he wants more than a few days, a check that the full net premium is right, and a record of how price behaved when call and put premium closed in or spread apart.
- **Now:** ranges are 1D and 5D only (`shared/netPremium.ts:23-24`; `server/netPremium.ts:192`). Net premium is premium at the ask minus premium at the bid, calls and puts apart (`shared/netPremium.ts:129-131`); each five-minute step takes one side from its last trade against the quote (`shared/printSide.ts:21-31`); premium between bid and ask or with no quote is kept apart; volume before the first read has no premium. The record keeps about ten sessions (`shared/netPremium.ts:15,22`).
- **Cause:** BY DESIGN. It is not the full net premium and cannot be from chain totals: one trade stands for a whole step, only expiries the server reads are in it, and the day's volume before the first read is left out. Tests exist (`tests/quant/net-premium.test.ts`).
- **Fix:** (1) keep history: a small daily table of the session sums per ticker (net call, net put, share classified, close price), written after each close, so 1M, 3M and 1Y views can be drawn from then on. There is no backfill: history starts the day it ships. (2) The tracker: each day labelled "closing in" or "spreading" by a stated rule (the gap between net call and net put premium against its 10-day average), with the next session's price change beside it. Its record is not a pattern of its own: it is a source of R-X4 (plan-signals-shared.md), using R-X4's one row shape and its one gate before a rate is shown (the gate's value is R-D18); counts with n until then. (3) Calculation check for R-X2: an independent reviewer recomputes one stored session from raw rows.
- **Proof:** extend `tests/quant/net-premium.test.ts` (daily roll-up equals the sum of steps); new `tests/quant/premium-gap-record.test.ts` (labels on a fixture; rows in R-X4's shape; the gate read from R-X4's constant, not typed here). The record itself needs live sessions to fill.
- **Depends on:** R-X2, R-X4 (row shape and gate), R-D18, the live site to accumulate; R-D4 would make sides exact.
- **Size:** L.
- **While site is down:** PARTLY (table, roll-up and rule on fixtures; no data accrues).
- **Risk:** `tests/quant/net-premium.test.ts` and the phone scan pin "1D" and "5D"; months of thin history may be misread as a finding.

### R-C17 · LOOK · Gamma map: mark the level that matters most; glass colours
- **Owner's point:** it is nice; pack more in, make the colours glass-like, and say which level is the most important one.
- **Now:** `TickerHeatmapCard.tsx`. Cells are flat blue and red fills (`cellStyle`, lines 40-45); ceiling, floor and turning point are small tags at the row's right edge (line 150); the largest strike is only bold (line 145) and explained in a sentence under the grid (line 160). Levels are from `server/thermalHeatmap.ts:288-300`.
- **Cause:** BY DESIGN: all three tags have the same weight and nothing ranks them.
- **Fix:** one rule, stated in Details, picks "the level that matters most now": the nearest of ceiling, floor and turning point to the price, with the largest strike as the tie-break when two are within half a percent. That row gets one amber marker and a chip naming it. Which definition the marked level uses: on this card the ceiling is the strike at or above the price with the largest positive net total (`server/thermalHeatmap.ts:293`) and the row tagged "floor" is the strike at or below with the most negative net total (`:294`). That is the net-negative definition, which the glossary calls "the opposite kind" from the Signals floor (`shared/levelGlossary.ts:60`). So the chip cannot read "nearest level: floor 120, 3.2% below" until R-D7 says whether that strike may carry the name; the marker is specified here and waits on that decision. Colours: the glass tokens already in the app (`shared/glass.ts`, call and put tokens in `client/src/index.css`) in place of the raw rgba fills, to the standard in R-X5. The first draft said to merge #366 first and copy its style; that is withdrawn: #366 tags the same most-negative strike "Floor" on the exposure map (`ThermalHeatmap.tsx:350` on that branch) and is not merged ahead of this unless that tag is changed or R-D7 allows it. #384 already moves this card's negative cells from red to amber, so the colour change is written on top of #384.
- **Proof:** extend `tests/quant/ticker-heatmap.test.ts` (the pick rule on fixtures, including ties and a missing level). A live look for the colours on a phone.
- **Depends on:** R-D7 (whether the marked strike may be called floor), R-C19 (one function behind the levels), #366 (only with its "Floor" tag settled), #384 (same `cellStyle`), #380 (it touches `TickerHeatmapCard.tsx`), R-X5, R-D1.
- **Size:** M.
- **While site is down:** NO for now: the rule marks a "floor" whose definition is in dispute (R-D7) and the style was to be copied from an unmerged branch. Once R-D7 is answered the pick rule is provable by tests; the look needs eyes.
- **Risk:** "most important" must be a stated rule, not a judgement; contrast of text on glass tiles (the phone scan checks contrast).

---

## Items the list missed

### R-C18 · SAME · Two leans on one tab that can disagree
- **Owner's point:** near the top he read "neutral, lean 0, no lean either way"; further down, on the same ticker, "The read: NVDA leans down, 40 of 100".
- **Now:** two separate scores. The older outlook: headline and chatter tone, -100 to 100, a lean needs 25 (`server/outlookVerdictMath.ts:82-92`). The read: fourteen inputs (trend, momentum, RSI, volume, gamma room, flow, strength, market, sector, volatility, charm, vanna), 0 to 100, a lean needs 8 points from 50 (`shared/tickerLean.ts:25-29,196-214`). They share no input.
- **Cause:** CONFIRMED. The older card was demoted on 2026-12-01 ("One outlook per ticker... its verdict is tone only and is no longer shown beside the read", `ChartPriceCard.tsx:309-311`) but once opened it still prints "NEUTRAL" in the largest type on the tab (`TickerOutlookCard.tsx:413-419`).
- **Fix:** the read is the one direction call. In the older card rename the headline to "News and chatter tone: none scored" (or "up", "down"), drop the words NEUTRAL, BULL and BEAR, and shrink it to a row. This removes the R-C4 complaint at its source.
- **Proof:** extend `tests/quant/outlook-sentence.test.ts` (no direction word in the card's headline); a source check that only `TickerReadCard` prints "leans".
- **Depends on:** R-C4.
- **Size:** S.
- **While site is down:** YES.
- **Risk:** `tests/quant/outlook-lean-record.test.ts` and `outlook-verdict-audit.test.ts` pin the verdict's direction values (keep the field, change the face).

### R-C19 · SAME · Two definitions of ceiling and floor inside the Chart tab
- **Owner's point:** his main complaint, here inside one tab: the same word should be one number.
- **Now:** the banner over the chart uses `gexByStrikeFromChain`: ceiling is the strike at or above the price with the most call gamma alone, floor the strike below with the most put gamma alone, all expiries within 45 days, every strike (`server/gammaProfile.ts:795-796`). The gamma map, the read's levels, the lean's "gamma room" vote and the priced-range card use `buildThermalHeatmap`: ceiling is the strike at or above the price with the largest net total (calls less puts), floor the most negative net total, the 12 nearest expiries, strikes within 15% (`server/thermalHeatmap.ts:137-138,288-294`; used at `server/tickerLean.ts:226-227`, `TickerRangeCard.tsx:81-94`).
- **Cause:** CONFIRMED in code (two rules); LIKELY to show as two numbers on a name with more than 12 expiries inside 45 days, which NVDA has. Needs a payload to see the size of the gap.
- **Fix:** one function for a ticker's ceiling, floor and turning point, used by `/api/gamma-levels` and the thermal endpoint, and one expiry set per named horizon. Which rule that function uses is not chosen in this plan: the name "floor" follows the definition under the level book (R-X1, plan-signals-shared.md), and the choice of calculation goes to the owner as R-D7. The first draft's "pick one rule (net total is the one more cards use)" is withdrawn: it would have made the Chart tab's one floor the most negative strike, the level the terminal's own glossary calls "the opposite kind" from the Signals floor (`shared/levelGlossary.ts:60`), and so rebuilt the owner's main complaint. `main` already draws that strike as "floor" on the gamma map and the priced-range card (`client/src/components/TickerHeatmapCard.tsx:32,167`; `client/src/components/TickerRangeCard.tsx:93`), pinned by `tests/quant/ticker-heatmap.test.ts:36`; that is part of what R-D7 settles. This is the Chart tab's share of the level sheet, steps 1 and 2, and it changes numbers, so it needs before-and-after figures on a saved chain shown to the owner.
- **Proof:** new `tests/quant/chart-levels-one-source.test.ts`: one fixture chain, both endpoints' builders, equal ceiling, floor and turning point. Live look before and after.
- **Depends on:** R-D7 (waiting on it), R-X1, R-C3, R-C6, R-D1, the live site for the before-and-after.
- **Size:** M.
- **While site is down:** PARTLY (the shared function and its test can be written with the rule as a parameter; choosing the rule waits on R-D7 and the live comparison waits on the site).
- **Risk:** changes numbers the owner said he trusts; the lean's gamma-room vote moves with it, which changes saved calls (bump `LEAN_RULES_VERSION`). Standing tests: `gexByStrikeFromChain` is exercised by `tests/quant/schwab-semantics.test.ts`, `thermal-heatmap.test.ts`, `demo-market.test.ts`, `r3-1.test.ts`, `data-r2.test.ts`, `r4.test.ts`, `chart-banner-words.test.ts`, `money.test.ts` and `gamma-oi-stamp.test.ts`, and the thermal floor is pinned at `tests/quant/ticker-heatmap.test.ts:36` (`"80": ["floor"]`). Any of them may fail when the two builders are joined.

### R-C20 · CHECK · Dark pool levels far from every other level
- **Owner's point:** he read dark pool levels of 149, 154 and 164 on a ticker whose floor, turning point and ceiling were 120, 124 and 130 (the transcript may have garbled the figures).
- **Now:** a level's price is the dollar-weighted typical price of its heaviest days in the last 30 (`shared/activeFlow.ts:408-421`), from Schwab daily bars matched by date (`server/activeFlow.ts:100-101`, the bar's day is taken as its timestamp plus 12 hours).
- **Cause:** UNKNOWN. Either the stock fell about 20% inside 30 days (then the levels are right but old, and the face should say so), or the bars and the FINRA days are mismatched. Cannot tell without a payload.
- **Fix:** with the live site: pull one NVDA reply and check each level's days against the daily bars. Whatever the result, show on each level how far it is from the price and its days (R-C9), and grey a level more than 10% from the price as "old level".
- **Proof:** a unit test on the bar-day mapping around a daylight-saving change and a half day (`tests/quant/active-flow.test.ts`); the live comparison.
- **Depends on:** the live site, R-C9.
- **Size:** S.
- **While site is down:** PARTLY (the day-mapping test).
- **Risk:** none to current behaviour.

### R-C21 · WORDS · Active Flow does not say what it lists or how to use it
- **Owner's point:** "it's not showing a lot... how are people supposed to understand what they're looking at and how they can take advantage of this flow".
- **Now:** the gate is in Details only (`shared/activeFlow.ts:687`, from `gateSentence`, `shared/whaleWords.ts:21-32`): about $2.5M or more traded in the contract that day, volume at least a set multiple of open interest, 1 to 3 days to expiry (`server/flowConfig.ts:74-77`). The face shows tables and a colour legend.
- **Cause:** BY DESIGN: the straight-alpha pass moved the gate off the face, so the reader cannot tell that every row is a near-dated contract by rule.
- **Fix:** one line under the title: "Contracts with $2.5M or more traded in a day, 1 to 3 days from expiry, on the 15 scanned tickers." And one use line per table in Details. Long-dated flow is R-C8 (see R-S6).
- **Proof:** extend `tests/quant/active-flow.test.ts` (the line is built from the live gate values, not typed by hand).
- **Depends on:** R-C7 (same card), R-C8, R-C11, #384 merged first (`ActiveFlowSection.tsx` changes by 171 lines there).
- **Size:** S.
- **While site is down:** YES.
- **Risk:** the 40-word face budget for the alerts card (`ActiveFlowSection.tsx:3`).

### R-C22 · OWNER · Machine learning or a language model for a ticker's outlook on Chart
- **Owner's point:** on the Chart cone: "not ML, and I'm very confused on why we don't have that LLM or ML installed already to make a more defined outlook". Not carried by any item's "Owner's point" before (grade section 2, U2).
- **Now:** the cone's face says "not ML" (R-C5). The rule that blocks more: AGENTS.md's 2026-12-20 line allows a model call on the Models tab only. The fix list files his remark under R-D3 "(R-C4, R-M1)", and the first draft of this plan dismissed it in one clause of R-C4. What exists: the Models tab's stock projection for a ticker (`server/stockProjection.ts`, `client/src/components/StockProjectionCard.tsx`), rule-based (beta to the market) with a graded record (`shared/projectionRecord.ts:1-20`); the only real machine-learning code is SPX-only and not installed on Railway (R-M1). The rule text is also already untrue in one respect: the insider card and Edge Lab call a language model when a key is set (`server/insiderSummaryAi.ts:3-7`).
- **Cause:** BY DESIGN (the rule blocks it on this tab), and no model for a single ticker exists.
- **Fix:** not chosen here; waiting on R-D9. Either the owner widens the 2026-12-20 rule to the Chart tab, or the rule stays and the ticker forecast lives on Models (the stock projection) with a link from the Chart card. Under either answer nothing is drawn as a model output unless it is labelled, saved and graded (AGENTS.md lines 57-62). Until he answers, the Chart cone keeps its "not ML" label in R-C5's plain words.
- **Proof:** none until decided. If the forecast stays on Models: a source test for the link.
- **Depends on:** R-D9; R-D3; R-M1 (the only path to a real model); R-D17 (its cost).
- **Size:** S for the link; L if the rule is widened.
- **While site is down:** NO: it waits on the owner.
- **Risk:** a model label on a card with no graded record behind it; the AGENTS.md line must be corrected either way so it matches the code.

### R-C23 · NEW · Levels for a chosen expiry on a ticker
- **Owner's point:** "If someone's going on here for a ticker, they should be able to see levels for the date that they want." Not covered before (grade section 2, U3).
- **Now:** R-C6 gives four fixed horizons. Nothing on the Chart tab shows a ticker's levels for one chosen expiry. Heatseeker already works one chosen expiry at a time (`server/heatseeker.ts:197-251`: the nearest unsettled, or the one picked).
- **Cause:** CONFIRMED (not built; no plan proposed it).
- **Fix:** after R-C6: an expiry picker on the "Levels by horizon" table that shows ceiling, floor and turning point for the one expiry picked, read through the same level book route as R-C6 (no endpoint of its own), with the chip naming the expiry and the read time. The names follow R-D7. A far expiry with thin open interest says so; it is not drawn as a strong level.
- **Proof:** extend `tests/quant/level-book.test.ts` (a picked expiry counts only its own contracts). Live look for request cost.
- **Depends on:** R-C6, R-X1, R-D7, the Schwab request budget (summed in R-S6).
- **Size:** M.
- **While site is down:** PARTLY (the pure builder on a fixture chain; the request cost needs the site).
- **Risk:** a wider chain request per lookup; levels on thin open interest read as firm.

### R-C24 · LOOK · The ticker box in the Chart header (the receiving half of R-S4)
- **Owner's point:** the lookup "goes right to the chart", so it belongs on the Chart tab, not on Signals.
- **Now:** the Chart tab has no typing box of its own: it has "Recent" chips (`client/src/components/chart/ChartPriceCard.tsx:48-67`) and the watchlist panel's add box (`client/src/components/panels/WatchlistPanel.tsx:61`). R-S4 moves the lookup box into the Chart header and "depends on the Chart plan (header layout)", and no Chart item received it (grade section 3.2).
- **Cause:** CONFIRMED.
- **Fix:** see R-S4 in plan-signals-shared.md for the full spec; this item is its Chart side only: the input beside the symbol in the header (`ChartPriceCard.tsx:71-73`), Enter opens that ticker, with R-S9's two messages for an empty or bad entry. One pull request with R-S4.
- **Proof:** R-S4's test that the Chart header holds the input and Signals does not; the phone scan in CI for the header at 390 px.
- **Depends on:** R-S4, R-S9; #380 and #383 (both change `dashboard.tsx`; #383 touches `panels/WatchlistPanel.tsx`).
- **Size:** S.
- **While site is down:** PARTLY: provable in CI, not here (the phone scan needs CI).
- **Risk:** the header already holds six time-frame buttons and may wrap at 390 px, more so if R-C1 adds three.

---

## Order within this tab

1. **R-C7** (expired contracts), after #384 is merged or closed. A confirmed bug, reproduced, fixed and proven by tests alone; only its first step remains (the roll hint is done by #384). Do R-C21 in the same pull request: same card, one line.
2. **R-C18, then R-C4's wording.** Small, removes a contradiction on the face, needs no live data.
3. **R-C14, R-C2, R-C9 (dates only), R-C13 (step 1), R-C12.** The words-and-Details pass (R-X3) for the tab, one card per commit; each has a pinned test to update.
4. **R-C10's message and R-C11's strip.** Small honest-state work; the owner sets the variable when Railway is back. R-C11's strip after #384. R-C24 goes with R-S4 after #380 and #383.
5. **R-C3's chip, R-C19, R-C6, R-C23.** The level work, in that order, behind R-X1 and the level book: say the set, make it one function, then show the horizons through `/api/level-book`, then a chosen expiry. R-C19's rule and every name change wait on R-D7; R-C19 and R-C6 change numbers and wait for a live look.
6. **R-C17 and R-C5.** The look, to R-X5's standard. R-C17 waits on R-D7 and is not tied to merging #366 first; R-C5 with R-O2 as one chart component.
7. **R-C15, R-C16, R-C8, R-C9's year view.** New data work; each needs live sessions. R-C8 is the gap #384 leaves (R-S6); real spreads wait for R-D4. R-C16's record is a source of R-X4.
8. **R-C22** when the owner answers R-D9.
9. **R-C1** last: the owner withdrew it.

No flow item on this tab (R-C7, R-C8, R-C11, R-C15, R-C21) starts before #384 is merged or closed. No Models item starts before #382 and #383 are settled; on this tab that touches R-C24 (#383) and R-C22 (it leans on Models).

One change each for these pairs: R-C2 with R-C9's date line; R-C4 with R-C18; R-C3, R-C6, R-C19 and R-C23 as the Chart share of the level book; R-C15 with R-W8; R-C8 with R-W5 and R-S6 (one block, in R-S6); R-C5 with R-O2; R-C24 with R-S4; R-C16's record with R-X4.

## Things I could not determine

- The share of neutral reads: the two record tables are on the Railway volume; no copy is in the repository.
- (Settled by the grade.) #384 does not fix the expired-alert list and does the roll pairing; what #380, #382 and #383 change is in the pull request paragraph at the top.
- Why the transcript says "by the close on December 15" on the 16th. The priced-range code drops settled expiries (`server/tickerRange.ts:154`); likely a mishearing of the 18th, not confirmed.
- Whether the dark pool figures 149, 154 and 164 were real (R-C20).
- The actual cause of the empty volume pane on NVDA (R-C15): the code path fits, a payload would settle it.
- Whether the Chart cone and the Models stock projection give the same bands for the same ticker; they are separate code.
- How far back Schwab's five-minute bars reach, and whether FINRA still serves daily files a year back.
- The request cost of a wide (one to two year) chain read per ticker.
- One thing outside my items, noted for the coordinator: the insider card calls a language model for its summary when a key is set (`server/insiderSummaryAi.ts:1-7`, owner-approved 2026-12-12), which sits oddly beside the 2026-12-20 rule that only the Models tab gains a model call. The rules should name it as a standing exception or it should be reviewed.

## Corrections applied

Numbers are those in the grade's section "Must fix before this plan is filed".

- 1: R-C19: "Pick one rule (net total ...)" removed; one function, the name follows the level book, the calculation is the owner's (R-D7); the nine `gexByStrikeFromChain` test files and `ticker-heatmap.test.ts:36` added to Risk.
- 7: R-C8's Fix replaced by a pointer to R-S6; its job design and `long-dated-positions.test.ts` withdrawn.
- 9: R-C7: step 1 still needed after #384, the assembler input is `structures` there, step 2 (the roll hint) is done by #384's structures reader.
- 13: R-C12: buy and sell labels removed from this item; they come only through R-M10's rule file, record and test; `ticker-play.test.ts:53` and `BANNED_WORDS_RE` named as guards.
- 14: R-C17: "merge #366 first" removed; the marked level's definition stated (net-negative for the row tagged floor); waits on R-D7.
- 15: R-C6 points at `/api/level-book` and extends it, with no second endpoint and no `level-horizons.test.ts`; bar levels keep other names (R-O7).
- 20: R-C22 added for the owner's request for ML on the ticker outlook (U2), with the rule that blocks it and decision R-D9.
- 21: R-C16's record is a source of R-X4: one row shape, one gate (R-D18).
- 22: R-C24 added: the receiving half of R-S4.
- 23: the pull request paragraph states what each branch holds; the Order section says no flow item starts before #384 and no Models item before #382 and #383.
- Section 1 of the grade: the stored-contract cite corrected to `client/src/components/panels/ContractChartPanel.tsx:113` (R-C15).
- Section 2 of the grade: R-C22 (U2) and R-C23 (U3) added; R-C1 notes that the fix list still carries a withdrawn request.
- Section 3 of the grade: R-C5 no longer lists R-M6 as a user of the shared chart; R-C15 and R-W8 marked as needing one spec.
- Section 5 of the grade: "While site is down" for R-C17 changed from YES to NO until R-D7 is answered.
