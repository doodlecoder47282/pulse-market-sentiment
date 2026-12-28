# Plan: cross-tab items (R-X1 to R-X5) and Signals (R-S1 to R-S11)

Read-only investigation of /home/claude/pulse-market-sentiment (branch docs/owner-review-2026-12-20), 2026-12-20.
Nothing was run live; the site is down. Every citation is a file and line that was opened. Paths are relative to
the repository root.

Corrected 2026-12-20 after the independent grade (`/tmp/review-plan/grade.md`); the corrections applied are listed
at the end of this file.

Pull requests (what each open branch holds, from the grade's section 4, which read every branch):
- **#384, `origin/feat/flow-contracts-structures`** (67 files). Big orders (`shared/bigOrders.ts`,
  `server/bigOrders.ts` there): a scanner over about 230 tickers, every expiry out to 1,100 days, buckets 0DTE, 1 to
  7, 8 to 30, 31 to 90 and 90+ days, five flag rules (premium, volume against open interest, new strike, size,
  burst), a count of hits per contract, a coverage line, flags kept 10 days (`KEEP_DAYS = 10`), at most 30 Schwab
  requests a minute (`SCAN_BUDGET_PER_MIN`). Structures (`shared/structures.ts` there): verticals, calendars,
  diagonals, straddles, strangles, risk reversals and rolls, paired per chain read, always "inferred"; no
  butterflies. Workspace panels "Big orders" and "Structures". It rewords `WhaleFlowPanel.tsx`,
  `shared/whaleWords.ts`, `server/whaleScoreboard.ts` and `whale-words.test.ts` but still shows "W / L", "win%",
  "burn" and "+N unscored"; it restyles `FlowAlertsPanel.tsx` but keeps the standing alerts and the 2,000 threshold.
- **#382, `origin/feat/models-horizon-boards`** (45 files). One share card built round a real chart
  (`shared/shareChart.ts`, `shared/horizonBoard.ts`); the Copy image button copies the view on screen. It rewords
  `shared/modelLevelWords.ts` and `shared/modelChartWords.ts` ("UPSIDE TARGET" becomes "ABOVE CEILING"; BULL and
  BEAR become UPPER and LOWER) and changes `tests/quant/one-set-of-levels.test.ts` and `model-chart-words.test.ts`.
  The pinned-string list under R-X1 below was made from `main` and must be redone on top of #382.
- **#383, `origin/feat/copy-image-cards`** (22 files; last commit marked WIP). "The card as drawn, captured from the
  page" for every card. It edits `client/src/lib/weekBoardImage.ts`, which #382 deletes, so one must be rebased on
  the other. It touches `dashboard.tsx`, `WidgetStack.tsx` and `Workspace.tsx`, so it brushes R-S4.
- **#380, `origin/feat/hmdi-wide-screens`** (69 files). No item here is done by it. It touches `dashboard.tsx`,
  `UnusualFlowPanel.tsx`, `WhaleFlowPanel.tsx` and `TickerHeatmapCard.tsx`, so it collides mechanically with R-S4.
- **#366, local `feat/thermal-map-restyle`** (one commit; `ThermalHeatmap.tsx`, `EdgeInfo.tsx`). It tags the thermal
  `putWall` as "Floor" (`client/src/components/ThermalHeatmap.tsx:350` on that branch). That strike is the most
  negative total at or below the price (`server/thermalHeatmap.ts:294`): the opposite kind of level from the Signals
  floor. On `main` the Regime map still says "put wall". #366 is held until the tag changes (see R-D7).

## Findings that change the picture (read these first)

1. **"Floor" and "ceiling" are three different calculations under one name (four counting the Models "model's own
   count" pair), and one pair is opposite in kind.**
   - Signals (and Models Today/Week for SPX): ceiling = the strike above the price with the largest POSITIVE net
     figure; floor = the strike below with the largest POSITIVE net figure (`shared/odteMap.ts:221-222`, label rule
     at `:183`). Both are calming levels.
   - Chart banner, Chart pivot magnets, Signals "Scan": ceiling = the strike at or above with the most CALL gamma,
     floor = the strike below with the most PUT gamma, puts and calls not set against each other
     (`server/gammaProfile.ts:795-796`; words at `shared/chartBannerWords.ts:38-39`). The Models tab's fallback
     ceiling and floor, tagged "model's own count", are a named fourth use of the same call-side and put-side rule
     (`shared/levelGlossary.ts:57-58`).
   - Workspace GEX heatmap and the Regime exposure map: ceiling = largest positive total at or above; floor = the
     MOST NEGATIVE total at or below (`server/thermalHeatmap.ts:293-294`; card text
     `client/src/components/TickerHeatmapCard.tsx:167`).
   The glossary already says a most-negative strike below is "not the floor on the Signals card: the floor is a
   calming level, and this is the opposite kind" (`shared/levelGlossary.ts:60`). So LEVEL_SOURCES.md step 2
   ("call wall, put wall ... become one of the four") cannot be done by renaming alone. The local
   `feat/thermal-map-restyle` branch does exactly that rename: it tags the thermal `putWall` as "Floor"
   (`addLevel(levels?.putWall, "Floor", "edge", 1)` at `client/src/components/ThermalHeatmap.tsx:350` on that
   branch). Which calculation may carry the names "floor" and "ceiling" is not settled by this plan: it is the
   owner's decision R-D7 (see "New owner decisions" at the end). The put-side floor is put-dominated, the same kind
   as the most-negative strike, so until R-D7 is answered the two are treated the same way.
2. **A shared source already exists for Today and Week.** `server/sharedLevels.ts:1-46` is "the one source for
   ceiling, floor and turning point"; Models' SPX daily view reads the Today map and the weekly view the This-week
   map (`server/models.ts:1188-1195`). LEVEL_SOURCES.md's rows "Models, Today view: every expiry within 2 days" and
   "Week view: within 7 days" are wrong for those three levels on the SPX view; the day limits only apply to the
   model's other levels, to the fallback, and to non-SPX views.
3. **`shared/levelSheet.ts` is taken.** It is the Signals Today card's above/below sheet (`shared/levelSheet.ts:1-8`,
   pinned by `tests/quant/level-sheet.test.ts`). The "one level sheet" needs another file name (below: `levelBook`).
4. **The "magnet 30 points away" the owner liked is the after-close state**, not a live distance: it is the close
   against the magnet saved 30 minutes before the close (`shared/intoClose.ts:245`). The Models figure he compared it
   with is the map read at the moment he looked (`server/openingRead.ts:216-223`). Two read times, and after the
   close possibly two expiries.
5. **"XL band" in the transcript is the ACCEL band** and "pen" is the PIN band (`client/src/components/Heatseeker.tsx:531-536`).
   That PIN is not the map's pin: it is whichever band's weighted centre sits within 0.05% of the price
   (`server/heatseeker.ts:560`; the role is "pin" only when the band is not at the turning point and net gamma is
   not negative, `:564-566`), so it follows the price by construction.
6. **On `main`, long-dated flow is not looked at at all.** The whale scan only pulls the chain out to the gate's
   last day (`server/flowAlertEngine.ts:388-393`, gate `:68-69`), and the "any-DTE" unusual-activity scanner rides
   on that same pull (`:405`, `:783`), so it never sees anything past 3 days either. This is out of date the day
   #384 merges: that branch already reads every expiry out to 1,100 days for about 230 tickers (Big orders) and
   pairs calendars, diagonals and rolls (Structures). R-S6 below is rewritten as the gap #384 leaves.

---

### R-X1 · SAME · One level, one name, one number on every tab
- **Owner's point:** the same level word shows different numbers on different tabs and nothing on screen says why.
- **Now:** eleven sources feed level words (table "LEVEL_SOURCES.md, completed" below). The only shared path is
  `server/sharedLevels.ts` (Today and Week, SPX, three levels, no pin). The scope sentence
  (`shared/levelScope.ts:16-31`, drawn by `client/src/components/LevelScopeNote.tsx`) is mounted on five panels only
  (OdteMapCard:140, ChainAudit:511, ModelsPanel:2065, TodayCard:488, PivotProjection:206) and sits in Details. The
  Chart banner (`client/src/components/GammaContextBanner.tsx`), the Signals scan (`TickerScanCard.tsx:147-151`), the
  GEX heatmap and the level bands carry no set chip on their face. The same per-ticker numbers are called
  "Floor / Turning point / Ceiling" on the Chart banner, "45-day floor / turning point / ceiling" in the pivot
  magnets (`shared/pivotNames.ts:25-27`) and "put wall / gamma flip / call wall" on the Signals scan.
- **Cause:** CONFIRMED for the naming and the missing set label (code read). LIKELY for each reported pair of
  numbers (needs a payload): different expiry sets, different definitions (finding 1), different read times
  (finding 4).
- **Fix:** the level book, defined in "The one level sheet, as a design" below. Five steps; steps 1 to 3 are
  wording, a chip and a pure module with tests; steps 4 and 5 change which number shows. Waiting on the owner:
  which calculation is "floor" and "ceiling" (R-D7). Until it is answered only step 1 of the panel order below is
  built: the module may carry definition ids, and it must not rename anything on any face.
- **Proof:** new `tests/quant/level-book.test.ts` (definition ids, names per definition, chip text per state);
  extend `tests/quant/one-set-of-levels.test.ts` (every level card names a set); a source test that no client file
  prints "floor"/"ceiling" for a level whose definition id is not one R-D7 allows the name on (the rule this test
  pins waits on R-D7). Live look for steps 4 and 5,
  before and after, on SPX and one stock.
- **Depends on:** R-D1 (names); R-D7 (which calculation is floor and ceiling: blocks every step after step 1);
  R-D8 (band names, step 5); #366 (must not merge with "Floor" on the thermal put wall as is); #382 (it rewords
  `shared/modelLevelWords.ts` and `shared/modelChartWords.ts` and changes `one-set-of-levels.test.ts`, so the
  pinned-string list below must be redone after it merges); the live site for steps 4 and 5.
- **Size:** L in total; step 1 is S, step 2 is M, step 3 is M per tab.
- **While site is down:** PARTLY. Step 1 of the panel order (module, chip, tests, drawn nowhere) yes. Every step
  that puts a name on a face waits on R-D7. Steps that change which number shows also need the live site.
- **Risk:** the widest set of pinned strings in the repo (list below); the graded records are keyed on stored
  labels ("wall above", "magnet below": `shared/plainLevelName.ts:1-4`), so stored labels must not change, only
  what is drawn.

#### LEVEL_SOURCES.md, completed ("not traced" rows) and corrected

| Where it shows | Expiries added up | Source (file:line) | Names used | Definition |
| --- | --- | --- | --- | --- |
| Chart, a ticker's ceiling, turning point, floor, max pain (banner above the chart) | The ticker's own chain, every expiry 0 to 45 days (`server/tickerAlpha.ts:485`, `:353`; `server/gammaProfile.ts:728`). SPY: the desk's SPY snapshot, same 45 days (`server/routes.ts:1316-1337`). SPX: none, "not wired" (`shared/chartLevels.ts:22-30`) | `/api/gamma-levels` (`server/routes.ts:1307-1367`) -> `gatherPositioningForTicker` (`server/tickerAlpha.ts:464`) -> `buildPerTickerGamma` (`:330`) -> `gexByStrikeFromChain` (`server/gammaProfile.ts:746`). Client: `client/src/components/useChartData.ts:76-78`, `GammaContextBanner.tsx` | Ceiling, Turning point, Floor, Max pain (`shared/chartBannerWords.ts:37-42`) | Ceiling: most call gamma at or above the price. Floor: most put gamma below (`gammaProfile.ts:795-796`). Turning point: re-priced zero crossing (`gammaProfile.ts:798`). Max pain: strike minimising open interest times distance, same 0 to 45 days (`tickerAlpha.ts:398-411`). Cached 5 minutes (`:462`). The 45 days is not said on the face |
| Chart, pivot magnets' "45-day" levels | Same read as the row above: the ticker's own chain (`server/tickerOutlook.ts:253-265` passes `alpha.positioning`). Correction: LEVEL_SOURCES.md says "the SPY chain"; that is true only on the Models pivot chart (`server/routes.ts:1799-1833`) | `server/pivotProjection.ts` | 45-day ceiling, 45-day floor, 45-day turning point (`shared/pivotNames.ts:25-27`) | Same numbers as the banner, under a second name |
| Signals, "Scan" inside Look up a ticker | Same read again (`server/tickerScan.ts:128`) | `/api/scan` | call wall, gamma flip, put wall (`client/src/components/TickerScanCard.tsx:149-151`), headed "gamma (45 DTE)" | Same numbers, a third name |
| Workspace, level bands (PIN, EXHAUST, ACCEL, FLIP) | One expiry: the nearest unsettled, or the one picked (`server/heatseeker.ts:197-251`) | `/api/heatseeker` -> `pivotBands` (`server/heatseeker.ts:514-602`); card `client/src/components/Heatseeker.tsx:549-608`; panel key `heat-bands` (`client/src/workspace/registry.tsx:86`) | PIN, EXHAUST, ACCEL, FLIP | Local peaks of a blended score (gamma 45%, today's volume 25%, open interest 15%, charm 15%); the band centre is a weighted average of the peak strike and its two neighbours, pulled toward today's volume (`:520-549`). Role "pin" = the band within 0.05% of the price with non-negative net gamma (`:560,564-566`). Recomputed on every poll: 5 seconds in session (`client/src/components/heatseeker/heatData.tsx:254`). The card face shows no read time |
| Workspace, GEX Sniper board | Board = two price charts ($SPX, SPY), two GEX heatmaps ($SPX, SPY), the 0DTE Greek map (`shared/workspacePanels.ts:371-380`) | Price chart: `/api/gamma-levels`, fixed at 1D and 5-minute bars (`client/src/workspace/panels/PriceChartPanel.tsx:20`); no levels on $SPX candles (index not wired), SPY levels are the 45-day snapshot. Its Details say "open interest of the nearest expiries" (`:45`), which is not what the source does. GEX heatmap: `/api/heatmap/thermal?dte=45` (`client/src/components/TickerHeatmapCard.tsx:53-54`), up to 12 expiries, strikes within 15% (`server/thermalHeatmap.ts:137-138`). Greek map: Heatseeker, one expiry | Price chart: ceiling, floor, turning point. Heatmap: ceiling, floor, turning point. Greek map: its own strike-table words | Heatmap floor = most negative total at or below (finding 1) |
| Models, Today and Week views, SPX (correction) | Ceiling, floor, turning point: the Signals map (nearest expiry; the week's last expiry) | `server/sharedLevels.ts:34-46` via `server/models.ts:1194-1195`; fallback to the model's own count is tagged "model's own count" (`shared/modelLevelWords.ts:39-46`) | CEILING, FLOOR, turning point; other model levels on the 2-day or 7-day set | Same as Signals unless the fallback tag shows |
| Models, opening re-read card "Magnet" | Nearest expiry | `server/openingRead.ts:79` (`magnet: num(lm.pin)`) | Magnet | The map's pin: one definition with the Signals close magnet |

#### The one level sheet, as a design ("level book")

**Module (pure, new): `shared/levelBook.ts`.** It wraps; it computes nothing.

```ts
export type LevelSet = "today" | "week" | "month" | "quarter";            // Year is new work (R-C6), not in v1
export type LevelName = "ceiling" | "floor" | "turningPoint" | "pin";
/** Which calculation produced the number. A name is only shared between panels with the same definition id. */
export type LevelDefinitionId =
  | "net-positive"      // largest positive net strike on that side (shared/odteMap.ts:221-222)
  | "call-side"         // most call gamma at or above (server/gammaProfile.ts:795)
  | "put-side"          // most put gamma below (server/gammaProfile.ts:796)
  | "net-negative"      // most negative total at or below (server/thermalHeatmap.ts:294)
  | "repriced-zero"     // turning point (server/gammaProfile.ts:798)
  | "pin-1.5pct";       // largest positive within 1.5% of the price (shared/odteMap.ts:183)
export interface BookLevel { name: LevelName; value: number | null; definition: LevelDefinitionId; own?: boolean }
export interface LevelBookEntry {
  symbol: string; set: LevelSet;
  expiries: { from: string | null; to: string | null; count: number | null; rule: string }; // "nearest expiry", "within 45 days"
  levels: BookLevel[];
  readAtMs: number | null;            // when the chain behind it was read
  kept: null | { label: "Morning read" | "Saved 30 minutes before the close" | "Locked 10:00 AM"; atMs: number };
  state: "live" | "kept" | "stale" | "last_session" | "not_read"; reason: string | null;
  source: string;                     // module name, for Details and Copy for AI
}
export function setLabel(set: LevelSet): "Today" | "Week" | "Month" | "Quarter";
export function levelLabel(l: BookLevel, style: "plain" | "trade"): string;   // R-D1 switch lives here only
export function chipText(e: Pick<LevelBookEntry, "set" | "readAtMs" | "kept" | "state">, nowMs: number): string;
export function sameLevel(a: BookLevel, b: BookLevel): boolean;               // same name AND same definition
```

**Server (extend, not new): `server/sharedLevels.ts`.** Add `pin` to `SharedLevels` (the held map already has
`landmarks.pin`, `:44-45`) and add `levelBook(symbol, set)` that calls what exists:

| Set | SPX | SPY and single tickers |
| --- | --- | --- |
| Today | `sharedLevels("$SPX","today")`: `buildOdteForward` "nearest" + `composeOdteMap` + `holdWhileUnchanged` (`server/sharedLevels.ts:34-46`) | not in step 1 (the map is built for index symbols); added by R-C6 (plan-chart.md) through this same function and route, not a second endpoint. Until then say "Today set: SPX only" |
| Week | `sharedLevels("$SPX","week")` | not in step 1; added by R-C6 through this same function and route |
| Month (within 45 days) | the Models monthly view's own levels (`server/models.ts` `DTE_MAX.monthly`, `:349-352`) | `gatherPositioningForTicker` (`server/tickerAlpha.ts:464`); SPY: the snapshot (`server/routes.ts:1316`) |
| Quarter (within 100 days) | the Models quarterly view (`shared/levelScope.ts:12`) | not in step 1; added by R-C6 through this same function and route |

One route, `GET /api/level-book?symbol=&set=`, returns `LevelBookEntry`. Existing routes keep working; panels move
one at a time. This route is the only owner of per-ticker levels by horizon: R-C6 and R-O7 read it and add no
endpoint of their own. Bar levels (pivots, prior highs and lows) are not in the book and never share the option
sets' names (LEVEL_SOURCES step 6); their group names are given in R-O7.

**Chip component (new): `client/src/components/LevelSetChip.tsx`.** Props: `{ entry, style? }`. One line, 13 px,
on the face (honest states stay on screen as a chip: straight-alpha rule 4). Text from `chipText`, reusing
`readAtChip` (`shared/signalsCompact.ts:22`) for the time:
- live: `Today · read 3:10 PM ET`
- kept: `Morning read · 9:20 AM ET`, `Saved 3:30 PM ET`, `Locked 10:00 AM ET`
- stale or last session: `Month · last session · read 4:00 PM ET Fri` (amber border)
- not read: `Week · not read` (the reason goes to Details)
Tap opens the existing define sheet (`client/src/components/DefineLevel.tsx`) with the set's expiry rule and the
definition sentence. `data-testid="level-set-chip"`, `data-set`, `data-state` for the phone scan.

**Names.** Four names on faces. Which calculation may be called "floor" and "ceiling" is the owner's decision
R-D7 and is not made here. The options are: (a) one calculation only, the calming net-positive level
(`shared/odteMap.ts:221-222`); (b) the put-side and call-side rule (`server/gammaProfile.ts:795-796`); (c) the
name follows the definition, shown with a tag such as the existing "model's own count"
(`shared/modelLevelWords.ts:47-49`). Until R-D7 is answered a "put-side" level is treated the same way as a
"net-negative" level, because both are put-dominated strikes and neither is the calming kind: neither is newly
drawn as "floor" by this plan, no panel is renamed in either direction, and the earlier wording of this paragraph
(put-side keeps the name with a tag, net-negative never does) is withdrawn as inconsistent. The glossary's
existing name for the net-negative level is "largest bigger-swing level below" (`shared/levelGlossary.ts:60`).
"Magnet" is drawn as "pin" everywhere except the
Into the close card, where "magnet" is the owner's own word and the chip says "pin level of today's expiry".
The Outlook MAGNET (three readings landing together, `shared/levelGlossary.ts:69`) is a different thing and is
renamed "stacked level" or left to the Outlook plan.

**Order panels move in** (each is its own small pull request):
1. `shared/levelBook.ts` + tests + `LevelSetChip`, drawn nowhere yet. Fix LEVEL_SOURCES.md rows (doc).
2. Signals: TodayCard and IntoCloseCard get the chip (R-S1, R-S2). No number changes.
3. Models: OpeningReadCard and the level card get the chip; "Magnet" row reads "Pin"; Game plan rows carry a set
   chip per source (three sources on one card today).
4. Chart: banner gets `Month · read …`; pivot magnets drop the "45-day" prefix for the chip; the Signals scan uses
   the banner's names (or leaves with R-S4).
5. Workspace: level bands get a read-time chip. Band names, one set agreed with R-W13 and R-W12 (plan-workspace.md):
   the PIN band is named "band at the price", because "pin" is one of the book's four names and means a different
   level; EXHAUST, ACCEL and FLIP keep their present chip words, each with its tap definition. "Upside pivot",
   "downside pivot" and "turning point" are not used for bands unless the owner approves new names (R-D8): "pivot"
   already means floor-trader pivots on Outlook and Chart and the Models `upsidePivot` and `downsidePivot` levels
   (`shared/modelLevelWords.ts`), and "turning point" on a FLIP band would put a band centre beside the map's
   turning point under one word, which `sameLevel` forbids. The GEX heatmap's "floor" follows R-D7;
   PriceChartPanel's Details sentence is corrected.
6. Regime exposure map (#366) and Edge Lab: chip plus the R-D7 outcome for "floor". #366 does not merge with the
   "Floor" tag on the thermal put wall unless R-D7 allows it.
7. Only then, with the site up: lead every tab with the Today set where it exists (LEVEL_SOURCES step 4). Whether
   Chart's ceiling and floor move to another definition is part of R-D7 (a calculation change; the owner sees
   before and after figures first).

**Tests that pin current level wording** (grep of `tests/` on 2026-12-20; all under `tests/quant/` unless a path
is given):
- "turning point" (39 files): ai-context, audit-models, board-scope-line, both-weightings, chart-banner-words,
  edge-alerts, game-plan, implied-range, level-alerts-push, level-alerts, level-glossary, level-sheet,
  map-priced-at-settle, model-chart-layout, model-chart-words, model-lead, model-level-words, morning-sheet,
  odte-level-check-forward, odte-level-check, one-set-of-levels, opening-read, option-level-record,
  outlook-straight-alpha, phone-models-chart, pivot-names, plain-level-name, quick-view, shared-levels,
  signal-headline, signals-straight-alpha, signals-trim, snipr, ticker-flow, ticker-heatmap, ticker-read,
  today-calm, today-plan, and `tests/ux/phone-layout-scan.mjs`.
- "ceiling", level meaning (adds to the list above): desk-stack, outlook-sentence, share-card, ticker-lean,
  ticker-play, week-board, plus `tests/ux/budget.json` and `tests/ux/ux-audit.mjs`. Also matched but not checked
  line by line: models-fractal, outlook, phone-layout, validation. Matched for an unrelated meaning (no level
  wording seen in the lines sampled): crypto-autopsy, crypto-expectancy, crypto-flow, crypto-replay,
  crypto-rules-version, crypto-verify, insider-notable, meme-structure-review.
- "magnet" (32 files): auto-defaults, both-weightings, game-plan, into-close, labels-security, level-alerts-push,
  level-confluence, level-glossary, level-sheet, live-verify, model-chart-layout, model-chart-words,
  model-path-ends, odte-level-check-forward, odte-map-review, odte-map, opening-read, option-level-record,
  outlook-straight-alpha, outlook, phone-layout, phone-models-chart, plain-level-name, protocols, quick-view,
  regime-crypto-r2, scenario-semantics, signals-pro-heat, signals-straight-alpha, today-plan,
  `tests/typescript-repair.test.ts`, `tests/ux/phone-layout-scan.mjs`.
- "call wall" (28 files): alpha-brief, audit-pass-2, chart-banner-words, chart-level-scale, demo-market,
  desk-stack, game-plan, intraday-variance, level-alerts-push, ml-r2, moc-brief, moc-play, odte-map, odte-wiener,
  opening-read, plain-level-name, playbook-day-levels, playbook-reach, r3-1, r4, regime-straight-alpha,
  setup-detect, thermal-heatmap, validation-r2, week-board, `tests/typescript-repair.test.ts`,
  `tests/ux/chart-levels-acceptance.mjs`, `tests/ux/phone-layout-scan.mjs`.
- "shelf" (5 files): level-confluence, level-sheet, odte-map-review, odte-map, odte-wiener.
The ones that pin exact sentences the book would touch first: `one-set-of-levels.test.ts:40-46` (scope text),
`level-sheet.test.ts`, `chart-banner-words.test.ts`, `plain-level-name.test.ts`, `opening-read.test.ts:294,427`,
`into-close.test.ts:33,74,86`, `pivot-names.test.ts`, `ticker-heatmap.test.ts`.

### R-X2 · CHECK · Every calculation checked independently, with a written result
- **Owner's point:** he wants proof, from someone other than the builder, that the numbers are worked out right.
- **Now:** three checks exist. `shared/odteLevelCheck.ts:1-22` redoes the 0DTE ceiling, floor, pin and turning
  point with its own code and reports any difference on the card (`shared/odteMap.ts:366`); it states what it
  cannot show (shared inputs, the choice of rules). `shared/liveVerify.ts:1-13` with `server/liveVerify.ts:71`
  recomputes served numbers on the live run (wall above, level below, pockets). `tests/calculation-review.test.ts`
  holds option-maths checks. Nothing like these exists for the per-ticker 45-day levels, the level bands, the
  thermal map levels, max pain or the whale scoring.
- **Cause:** BY DESIGN for what exists; a gap for the rest (CONFIRMED by search for a second calculation of
  `gexByStrikeFromChain`, `pivotBands` and the thermal levels: none found outside their own tests).
- **Fix:** one written register, `docs/CALCULATION_CHECKS.md`: a row per calculation named in the review (owner's
  list: the magnet, the level list, NVDA's four levels, the lean, the cone, pivot magnets, dark pool levels,
  contract chart, net premium, level bands, whale detection, pivot projection) with: formula in one line, the
  module, the independent check that covers it (test name or "none"), the result and date, who checked. Then fill
  the "none" rows in this order: (1) per-ticker levels: a fixture chain with a hand-worked answer for ceiling,
  floor, turning point and max pain; (2) level bands: fixture and the pin-role rule; (3) thermal levels;
  (4) whale scoring arithmetic (ask in, bid out, fees) on a worked example. Each check is done by a read-only
  agent other than the builder, as framework section 3 already requires.
- **Proof:** new `tests/quant/ticker-levels-worked.test.ts`, `tests/quant/level-bands-worked.test.ts`; extend
  `tests/quant/thermal-heatmap.test.ts` and `tests/quant/scoreboard.test.ts`. Live: run `/api/verify/live` once
  the site is up and paste the result into the register.
- **Depends on:** the Chart, Workspace, Outlook and Models plans for their own CHECK items; the live site for the
  live pass.
- **Size:** M for the register and the first two worked tests; L overall.
- **While site is down:** PARTLY. Fixture checks and the register yes; the live recomputation no.
- **Risk:** a worked fixture can disagree with the code for a reason that is a rule choice, not a mistake; the
  register must say which. No standing test pins change.

### R-X3 · LOOK · Record lines and method notes behind Details on every tab
- **Owner's point:** "10 sessions record" and "nothing saved for the record yet" should not be on the face; keep
  them one tap away.
- **Now:** the mechanism exists (`client/src/components/CardDetails.tsx`, rule in MASTER_FIX_LIST 2516-2545) and a
  word budget of 40 a card is gated on Heatseeker, Signals, Outlook, Regime and parts of Chart, Models and Trade
  Desk (`tests/ux/phone-layout-scan.mjs:26-96`). Record or method text still on a face, found by reading:
  Chart: `TickerRangeCard.tsx:135-136` (record sentences; source of "Nothing saved for the record yet",
  `shared/impliedRange.ts:410-414`), `VolumeAreasCard.tsx:96` (area record block), `TickerOutlookCard.tsx:446-447`
  (lean record), no `CardDetails` in either TickerRangeCard or TickerOutlookCard. Signals: `WhaleFlowPanel.tsx`
  and `FlowAlertsPanel.tsx` have no `CardDetails` at all; the performance table, the day spread
  (`WhaleFlowPanel.tsx:844-855`), the basis note (`:935`), the thresholds note (`FlowAlertsPanel.tsx:497-498`) are
  on the face. Trade Desk: `DeskProtocols.tsx:107` and `:142` ("Record: …" under each protocol). Models:
  `models/EngineBlock.tsx:134`.
- **Cause:** CONFIRMED. These cards were not in a straight-alpha pass (the fix list's own line 513 lists Chart
  "the rest of the tab", Trade Desk and others as still to do).
- **Fix:** per card: keep on the face only the read, the number, the read time and, where a rate exists, "62% ·
  n=140"; a record with no rate yet becomes one chip ("record: 10 sessions", "not graded yet") and the sentence
  moves into that card's one `CardDetails`, word for word. No calculation or wording change inside the sentences.
  Order: Signals flow section (with R-S5), Chart (with R-C13, R-C14), Models (R-M7), Trade Desk. Add each card to
  the phone scan's word-budget part as it is done.
- **Proof:** extend `tests/quant/signals-straight-alpha.test.ts` (whale and flow alert cards have `data-card` and
  one `CardDetails`); the phone scan's budget part for each tab (`tests/ux/phone-layout-scan.mjs`); the Chart
  investigator's tests for its cards.
- **Depends on:** R-S5, R-C13, R-C14, R-M7 (same edits; do them together per tab); #384, which rewrites the flow
  cards (`WhaleFlowPanel.tsx` 137 lines, `FlowAlertsPanel.tsx` 119 lines) without adding their Details, so the
  Signals flow part is written after #384 merges.
- **Size:** M per tab.
- **While site is down:** PARTLY: provable in CI, not here. The proof named is the phone scan, and there is no
  `node_modules` in this checkout; it runs only if CI runs. The pure tests named above can be run now.
- **Risk:** tests that pin where a sentence is drawn: `tests/quant/whale-words.test.ts`, `plain-reads.test.ts`,
  `signals-straight-alpha.test.ts:118,196`; "never add QuickDetails ids" (several tests pin those lists).

### R-X4 · NEW · A weekly record for every tab that gives levels or a path
- **Owner's point:** each predictive tab should be graded and kept: which levels were reached, on which day, week
  by week.
- **Now:** grading exists per feature, not per tab, and nothing rolls up by week. What is already kept:

| Store (server) | Rules (shared) | What it grades | Granularity |
| --- | --- | --- | --- |
| `odteMapLedger.ts` (table `odte_map_days`: first and latest map of each day, settle evaluation) | `odteSettle.ts`, `levelSheet.ts` | the morning 0DTE map against the settle | one row a session |
| `optionLevelRecord.ts` | `optionLevelRecord.ts` (first touch: 10 points back or through within 30 minutes) | morning ceiling, floor, turning point | per touch |
| `levelRecord.ts` | `levelRecord.ts` | prior-day high and low, pivots, prior week and month, opening range | per touch, by level kind |
| `intoCloseRecord.ts` | `intoClose.ts:110-147` | close against the magnet saved 30 minutes before | one row a session |
| `openingReadStore.ts` | `openingRead.ts` | every opening re-read and its levels | per mark |
| `gamePlanStore.ts` | `planGrading.ts`, `planScorecard.ts` | the Game plan per view and window, ours and pasted, graded each Friday (0DTE each session) | per window: already weekly for the weekly view |
| `projectionRecordStore.ts` | `projectionRecord.ts` | stock projection bands at 1, 5, 10 closes | per session |
| `outlookRecordStore.ts` | `outlookRecord.ts` | the Chart lean against the next close | per ticker per day |
| `tickerPlayRecord.ts` | `playRecord.ts` | play card trigger, stop, targets | per session |
| `volumeAreaRecord.ts` | `areaRecord.ts` | unusual-volume areas against a control band | per area |
| `mocPlayRecord.ts` | `mocPlay.ts` | Trade Desk picker plays | per session |
| engine record | `engineRecord.ts` | physics engine ranges per horizon | per session per horizon |
| `whaleFollowThrough.ts`, `whaleScoreboard.ts` | n/a | whale positions, ask in and bid out after fees | per position |
| `signalTracker.ts`, `odteGrader.ts`, `signalRecord.ts` | `signalRecord.ts` | tracked signals; 0DTE alerts; one read-only record across sources | per alert |
| regime grader | `regimeGrade.ts` | TREND / CHOP call over its horizon | per call |
| `scoreboard.ts` | `scoreboard.ts:1-10` | reads the above into one row each (whale, regime, setups, protocols, replay, settle); mounted on Signals (`client/src/pages/dashboard.tsx:723`) | counts over a window, not by week |

  Not graded today: Outlook "windows ahead" and nearest levels (R-O1, R-O4), the Models week and month levels as
  levels reached (only the plan is graded), the pivot magnets, the Chart banner's per-ticker levels, the level
  bands, dark pool levels.
- **Cause:** BY DESIGN: each record was added with its feature; a per-tab weekly view was never built.
- **Fix (smallest first version; the one full spec for every record in the four plans):** one row shape and one
  gate before a rate is shown, named here once and reused. R-O4 (Outlook windows), R-M5 (pivot projection levels),
  R-M1 stage A (forward paths) and R-C16 (premium gap) are sources that map into this row shape; none of them
  defines its own row shape, its own grading pattern or its own gate. The gate is one constant in
  `shared/weeklyRecord.ts` (counts only, with n, until that many are graded; never a rate under it). The code has
  two values today, 20 graded (`LEAN_RECORD_MIN_GRADED`, `shared/outlookRecord.ts:31`) and 30 sessions
  (`INTO_CLOSE_MIN_SESSIONS`, `shared/intoClose.ts:30`); which single value it takes is R-D18. Where a source saves
  a range or a band and not a single level (R-O4, R-M1 stage A), how that maps into the row shape is settled in
  the one written spec for the record before any store is built. One pure module `shared/weeklyRecord.ts`: input rows
  `{ tab, set, levelName, value, savedMs, reachedMs | null, outcome: "held" | "broke" | "reached" | "not reached" | "not graded" }`,
  output per ISO week per tab: levels named, reached (with the day), held, broke, not graded, with n. One server
  reader `server/weeklyRecord.ts` that maps the existing tables into that row shape; it reuses `gradeFirstTouch`
  (`shared/levelRecord.ts`, already shared by the option-level record) and the stored 1-minute index bars those
  records read. Version 1 covers the three tabs that already store what they said: Signals (odte_map_days +
  optionLevelRecord + intoClose), Models (gamePlanStore weekly and daily windows + openingReadStore), Chart
  (tickerPlayRecord + projectionRecordStore + volumeAreaRecord). Version 2 adds saving for what is not stored
  (Outlook windows and nearest levels, per-ticker banner levels, level bands): a save-once-a-session row from the
  level book entry, which is why this follows R-X1 step 1. One card per tab, "This week: 7 levels named, 4
  reached (Mon, Tue, Tue, Thu), 3 held", rows in Details; the Scoreboard gains a by-week toggle.
- **Proof:** new `tests/quant/weekly-record.test.ts` (week boundaries on the exchange calendar, a holiday week, a
  level reached on a later day, never a rate without n, missing bars are "not graded", not a miss); in-memory
  database tests in the style of the plan store. Live look once rows exist.
- **Depends on:** R-X1 step 1 (the row shape uses set and name); R-O4, R-M5, R-M1 stage A, R-C16 (sources of this
  one record; each points here); R-D18 (the gate's value); the live site for real rows (the stores only fill while
  Schwab answers).
- **Size:** L (M for version 1's pure module and reader).
- **While site is down:** PARTLY: the module, the reader and tests yes; no new rows are being written while the
  site is down, so the first weeks will be empty or rebuilt from stored maps where `rebuildPastDaily`
  (`server/gamePlan.ts:339-375`) already can.
- **Risk:** mixing two definitions in one tally (the option-level record already keeps two measures apart:
  `server/optionLevelRecord.ts:7-9`); the weekly record must carry the definition id too. No pinned text changes.

### R-X5 · LOOK · One standard for the look, on every tab
- **Owner's point:** "this entire terminal is obviously quality enhanced. This needs to be something different, never
  done before ... something that's gonna give the user a chemistry, flame in their brain ... that counts on for every
  tab"; he says "visually appealing" about two dozen times in the review. Not in the 59 (grade section 2, U1).
- **Now:** the four plans answer the look card by card (R-C17 the gamma map, R-M11 the level tiles, R-O2 the Outlook
  picture, R-C5 the cone, R-W7 the add list) with no one design standard, no reference board and no acceptance test
  for "looks like a finished product". What exists to tie it to: the approved glass look (`shared/glass.ts`, tokens
  in `client/src/index.css`) and the exposure-map restyle in #366 (`feat/thermal-map-restyle`).
- **Cause:** CONFIRMED that no cross-tab item or standard exists. What "finished" looks like to the owner: UNKNOWN
  until he has seen a reference.
- **Fix:** one written design standard and one reference board, tied to the approved glass look and #366, plus a
  stated acceptance check for "looks like a finished product". Every per-card look item (R-C17, R-M11, R-O2 with
  R-O6, R-C5 step 2, R-M9's image, R-W7's add list, R-W12's compact map) is checked against it and is not called
  done on its own. The standard is shown to the owner and waits on his yes; its content is not decided in this plan.
- **Proof:** the owner's look at the reference board; a live look on a phone and a desktop per tab; the phone scan's
  existing contrast and text-size checks in CI. No pure test proves "appealing".
- **Depends on:** #366 (with the "Floor" tag settled by R-D7), #380 (it touches most of the same cards), the live
  site, the owner's yes on the reference board.
- **Size:** L.
- **While site is down:** PARTLY: the written standard can be drafted; nothing about the look can be signed off.
- **Risk:** a standard written after the per-card items start means each is restyled twice; `tests/ux/budget.json`
  and the phone scan pin sizes and word counts on the cards it would touch.

---

### R-S1 · WORDS · Say what the magnet is on the Into the close card
- **Owner's point:** he likes the card but it does not tell him what the magnet is or whether it is worked out
  properly.
- **Now:** `client/src/components/IntoCloseCard.tsx`, words from `shared/intoClose.ts`. The definition
  (`MAGNET_IS`, `:36`) is appended to the read only in the live, in-range state (`:271-283`) and that read is
  drawn only when there is no sub-line (`IntoCloseCard.tsx:137`), so in practice it sits in Details. The tap
  target for the definition exists only when the big number is the magnet (`:110-116`). In the closed state, which
  is what he saw ("magnet 7,000 · 30 points away", `shared/intoClose.ts:245`), the big number is the close,
  `numberIsMagnet` is false and there is no tap and no definition on the face. The saved time ("the one saved at
  3:30 PM ET") is in `bandNote`, also Details.
- **Cause:** CONFIRMED.
- **Fix:** in `shared/intoClose.ts` add a short face line `what` to `IntoCloseRead`, at most 12 words, the same in
  every state that names a magnet: "Magnet: the strike where modelled dealer hedging calms moves most today."
  Closed state sub becomes "magnet 7,000 at 3:30 PM · close 30 points away" (so "30 points" is tied to the close,
  and the time is on the face). In `IntoCloseCard.tsx` make the word "magnet" a `DefineLevel` tap in every state
  (label `CLOSE_MAGNET_NAME`), not only when it is the big number. Add the level-book chip (R-X1 step 2): live
  "Today · read 3:12 PM ET", closed "Saved 3:30 PM ET". The full `MAGNET_IS` sentence stays in Details.
- **Proof:** extend `tests/quant/into-close.test.ts` (every state with a magnet has `what`; closed sub carries the
  saved time; face stays within 40 words via `wordCount`); phone scan Part C2 covers the card.
- **Depends on:** R-X1 step 1 for the chip (the words can ship first without it); R-D1 if "magnet" is renamed.
- **Size:** S.
- **While site is down:** YES.
- **Risk:** `into-close.test.ts:33,74,86` pin current sub and read strings; `signals-straight-alpha.test.ts` and
  the 40-word budget; `shared/signalsCompact.ts:153-158` reads `r.read` by regex for the state chip.

### R-S2 · SAME · Magnet 7,000 on Signals, 6,975 on Models
- **Owner's point:** two tabs gave two magnets for the same day.
- **Now:** both are the 0DTE map's pin (`shared/odteMap.ts:183`, `:349`): Signals via `landmarks.pin`
  (`IntoCloseCard.tsx:74`), Models via `magnet: num(lm.pin)` (`server/openingRead.ts:79`). After the close Signals
  shows the pin saved 30 minutes before the close (`shared/intoClose.ts:234-245`, row written by
  `server/intoCloseRecord.ts`). Models, when closed, shows the map as read when the page was opened, cached 60
  seconds (`server/openingRead.ts:216-223`; `shared/openingRead.ts:502-506`, card title "Pre-market map"). After
  today's expiry settles the "nearest" map is the next session's expiry (`server/odteForward.ts:85`, `:169`), so
  the Models pin can also be tomorrow's. The fix list's first read ("the morning's kept read") is not what the
  closed state shows: the kept pre-market levels are only the third fallback (`shared/openingRead.ts:506`), and
  the client's own fallback has `magnet: null` (`client/src/components/models/modelsData.tsx:178`).
- **Cause:** LIKELY (one definition, two read times, possibly two expiries); a saved payload would confirm which.
  Separately CONFIRMED: `odteMap.ts` also uses "magnet below" for a different level (the floor, `:222`, `:229`).
- **Fix:** with R-S1 and R-X1 steps 2 and 3. Signals closed state says "magnet … at 3:30 PM". Models' card, when
  closed, titles the block by what it is: "Map now · exp Dec 21 · read 7:40 PM ET" (not "Pre-market map" at 7 PM),
  and when the expiry is not the session's it shows the chip "next session's expiry". The Models row is renamed
  "Pin" with "magnet" in the define sheet. No calculation change.
- **Proof:** extend `tests/quant/opening-read.test.ts` (closed-state title and chip when `mapNow.levels.expiry`
  is after the day; row name); `into-close.test.ts` as in R-S1. Live: one after-close look at both cards.
- **Depends on:** R-S1, R-X1 steps 2 and 3, #382 (it rewords `shared/modelLevelWords.ts` and
  `shared/modelChartWords.ts`; its changed-file list holds no opening-read file, so this card should rebase
  cleanly, but the Models row names must be written on top of it).
- **Size:** S to M (two shared files, two cards).
- **While site is down:** YES for words and chips; the confirmation of the cause needs a live after-close payload.
- **Risk:** `opening-read.test.ts:294` (40-word faces per state), `:427`; `shared/openingReadRules.ts:79` rule
  text names "magnet".

### R-S3 · OWNER · "More professional terminology" for the level list
- **Owner's point:** the level names on the Signals card read as amateur to him; he also said he does not like
  "how we list things".
- **Now:** names are made plain on purpose in one place, `shared/plainLevelName.ts:6-25` and
  `shared/levelSheet.ts:50-73` ("ceiling", "floor", "turning point", "pin level", "thin spot", "smaller
  ceiling"); the framework's reader "does not know the Greeks" (OPERATING_FRAMEWORK section 1). The product is
  already inconsistent: the Signals scan prints "call wall / gamma flip / put wall"
  (`TickerScanCard.tsx:149-151`), Heatseeker "calming above / swing below", Models chart "CALL WALL … tag CEILING"
  (`server/models.ts:461-466`).
- **Cause:** BY DESIGN (plain names), plus CONFIRMED inconsistency between panels.
- **Fix:** owner decision R-D1, and beside it R-D7: which calculation is "floor" and "ceiling" (the calming
  net-positive level, the put and call side, or the name follows a tag). R-D1 only asks plain against trade terms;
  it does not settle which number a name sits on, and the trade terms below cannot be fixed until R-D7 is. For
  R-D1, recommended: both, with one switch. `levelLabel(level, style)` in
  `shared/levelBook.ts` returns "Ceiling" (plain) or "Call wall" (trade); the face shows the chosen style with the
  other as a small second word ("Ceiling · call wall"); a per-device setting `batcave:levelNames` (default plain,
  since the stated reader is a beginner). Trade terms must follow the definition: only a "call-side" or
  "net-positive above" level is "call wall"; the Signals floor (largest positive below) is not a "put wall", so
  its trade term is "positive-gamma support"; turning point = "gamma flip"; pin = "pin strike". The second half of
  his sentence (the list's layout) is not answered by names: ask him whether he means the wording or the list.
- **Proof:** `tests/quant/level-book.test.ts` (both styles for all four names per definition);
  `plain-level-name.test.ts` unchanged (stored labels do not move).
- **Depends on:** R-D1; R-D7; R-X1 step 1.
- **Size:** S for the function; M to draw it on each tab.
- **While site is down:** NO: it waits on the owner (R-D1 and R-D7). Once both are answered it is provable by
  tests.
- **Risk:** the plain names are pinned across about 40 test files (list under R-X1); making the trade term the
  default would touch most of them. Keeping plain as default touches none.

### R-S4 · LOOK · "Look up a ticker" does not need to live on Signals
- **Owner's point:** the lookup jumps to Chart, so it belongs with Chart.
- **Now:** `client/src/components/TickerScanCard.tsx`, mounted only at `client/src/pages/dashboard.tsx:912-914`.
  One box, two actions: "Chart" (`focusChart`, `:81`, `:110`) and "Scan" (`/api/scan`, `:69-70`), which prints five
  reads here, including the same 45-day levels the Chart banner shows under other names. The Chart tab has no
  typing box of its own: it has "Recent" chips (`client/src/components/chart/ChartPriceCard.tsx:48-67`) and the
  watchlist panel's add box (`client/src/components/panels/WatchlistPanel.tsx:61`).
- **Cause:** CONFIRMED.
- **Fix:** move, do not delete. Put the ticker box in the Chart header beside the symbol
  (`ChartPriceCard.tsx:71-73`), Enter opens that ticker. Keep one small "Ticker" field in the app shell header so a
  lookup works from any tab and lands on Chart. Remove `<TickerScanCard />` from the Signals tab. The "Scan" reads
  are a second copy of what Chart shows (quote, levels, active contracts): fold them into Chart's Details or
  retire the route's card; keep `/api/scan` until nothing reads it.
- **Proof:** update `tests/quant/quick-view.test.ts:33` and `today-block.test.ts:88` (both use
  `data-testid="stock-research-workspace"` as an order anchor), `signals-straight-alpha.test.ts:118,196`
  (TickerScanCard in the card list and the read-at list), phone scan lines 1023-1024 and 1133 ("ticker-scan" in the
  Signals core list); add a test that the Chart header holds the input and that Signals does not.
- **Depends on:** R-C24 (plan-chart.md: the receiving half, the ticker box in the Chart header; build both in one
  pull request); #380 and #383, which both change `dashboard.tsx` (merge them first or this is rebased).
- **Size:** M (dashboard, ChartPriceCard, shell header, four tests).
- **While site is down:** PARTLY: provable in CI, not here. The pure tests can be updated now; the phone scan part
  of the proof needs CI (no `node_modules` in this checkout).
- **Risk:** the five tests above; `localStorage` key `batcave.scan.symbol` becomes unused; the AI context list for
  Signals expects a "Look up a ticker" card (`TickerScanCard.tsx:190`).

### R-S5 · WORDS · Whale flow: "unscored", "burn", "W / L"
- **Owner's point:** a position shown as unscored should be scored, and "burn" and "W / L" mean nothing to him.
- **Now:** `client/src/components/WhaleFlowPanel.tsx`. Header row "source, n, W / L, win%, avg net %, burn"
  (`:872-879`); "+N unscored" beside the source with the reason only in a hover title (`:889`; a phone has no
  hover); "N unscored" on closed groups (`:565-566`). Definitions exist in `shared/whaleWords.ts:60-61` but are
  drawn in a legend far down the panel (`:1110`). A position is unscored when the entry ask or the exit bid was
  not logged (`server/whaleScoreboard.ts:52-54`); for an expired contract the exit bid must be a quote taken
  within 20 minutes of the expiry close (`server/whaleFollowThrough.ts:602-611`), so a contract nobody polled at
  the bell is left out. Index options are left out until a fee is set (`:660`, shown as "no index fee").
  Burn = best bid while tracked would have returned at least 50%, and it still ended at or below zero
  (`server/whaleScoreboard.ts:107`).
- **Cause:** CONFIRMED.
- **Fix:** (a) words: header "made money / lost" for "W / L", "made money %" for "win%", "gave back a 50% gain"
  for "burn"; each header a tap that opens its `whaleWords` sentence (no hover-only text). "+N unscored" becomes a
  chip "N not scored: no exit quote" or "no entry quote", split by reason, tappable. (b) scoring, a calculation
  change the owner should see first: score an expired contract at its settlement value (intrinsic value from the
  underlying's close: a call max(0, close - strike), a put the reverse) when no bid was logged, marked "settled
  value" beside the count. That is what the holder was actually paid, it needs only the stored close, and it
  removes most "unscored" rows. Entry ask missing stays not scored. Do (a) now, (b) as its own pull request with
  the count before and after.
- **Proof:** extend `tests/quant/whale-words.test.ts` (new header words map to entries; no bare "burn" or "W / L"
  on the face), `tests/quant/scoreboard.test.ts` and `flow-decision-r2.test.ts:157-164` (settlement scoring on a
  worked example; burns unchanged). Live look at the reason split.
- **Depends on:** R-X3 (same panel gets its Details); #384: not done there (the branch still shows "W / L",
  "win%", "burn" and "+N unscored" with a hover title, `WhaleFlowPanel.tsx:577,884-887,898` on that branch) and it
  collides (the panel changes by 137 lines; `shared/whaleWords.ts`, `server/whaleScoreboard.ts` and
  `whale-words.test.ts` are reworded), so (a) is written after #384 merges; R-D5 only for the index fee
  (`INDEX_OPTION_FEE_PER_CONTRACT`, an owner-set variable).
- **Size:** S for (a), M for (b).
- **While site is down:** YES for (a) and for (b)'s tests, once #384 is merged or closed; the before-and-after
  count needs the live database.
- **Risk:** `whale-words.test.ts:37,45,49` pin the terms "W / L" and "burn" in the glossary list;
  `signal-record.test.ts:451` pins excluded counts; settlement scoring changes the win rate, so the row must say
  which basis each count used.

### R-S6 · NEW · Long-dated flow and spreads: the gap #384 leaves (one item with R-C8 and R-W5)
- **Owner's point:** if someone puts on $300M a year out, does the terminal catch it and follow it for months; and
  (R-C8, R-W5) he wants the biggest long-dated spreads (verticals, calendars, butterflies) out to 2028, grouped,
  the largest per horizon, beside the model's range.
- **Now:** on `main`, no. The whale gate is $2.5M, 15 times open interest, 1 to 3 days to expiry, ask side
  (`server/flowAlertEngine.ts:66-74`). The scan asks Schwab only for expiries inside the gate's window
  (`:388-393`), over SPX, QQQ, SPY and 12 names (`:76-80`). The unusual-activity scanner allows up to 60 days
  (`server/uoaScanner.ts:93-94`) but is fed only from that same 3-day pull (`flowAlertEngine.ts:405`, `:783`).
  `pairSpreads` pairs verticals only (`shared/activeFlow.ts:316-349`). On #384 (unmerged,
  `origin/feat/flow-contracts-structures`) most of this is already built: Big orders reads every expiry out to
  1,100 days for about 230 tickers (`server/bigOrders.ts:194-195` there), with buckets 0DTE, 1 to 7, 8 to 30, 31
  to 90 and 90+ days, five flag rules, a hit count per contract and a coverage line; Structures
  (`shared/structures.ts` there) pairs verticals, calendars, diagonals, straddles, strangles, risk reversals and
  rolls per chain read, tiered A to C, always "inferred", a roll confirmed by next-day open interest. What #384
  does not hold: flags are kept 10 days only (`KEEP_DAYS = 10`, `server/bigOrders.ts:21` there); no butterflies
  (two legs only); no "biggest per horizon" grouping; no Models range beside a group; no feed into Models.
- **Cause:** CONFIRMED on `main` (by design: "1-3DTE only — urgency money"). Mostly answered by #384 once it
  merges; the statements "not looked at at all" and "pairs only verticals" are true of `main` only.
- **Fix:** no new scan job. The three separate job designs in the first draft of these plans are withdrawn (R-S6's
  daily after-close list with a $5M floor; R-C8's 1 to 3 month, 3 to 12 month and over-a-year wide read; R-W5's
  far-dated read every 15 to 30 minutes for SPY and $SPX), and so is the duplicate
  `tests/quant/long-dated-positions.test.ts`. After #384 merges, build only the gap, on its Big orders and
  Structures code:
  1. Tracking beyond 10 days: a flagged long-dated contract is kept as a row until it expires (open interest by
     day, price, premium at entry), using the next-morning open-interest rule that already exists
     (`shared/oiFollowThrough.ts:1-14`), so a position can be followed for months.
  2. Butterflies: three-leg pairing in the structures reader, labelled "inferred" like the rest.
  3. Biggest per horizon: the largest flagged orders and structures grouped by #384's own buckets, top few each.
     Whether the 90+ bucket is split further (the owner spoke of a year and of 2028) is settled in the one written
     spec, not here.
  4. The Models range for that horizon beside each group ("inside the Week range 6,900 to 7,060").
  5. The feed into Models: see R-M14 (plan-outlook-models.md); nothing is fed before a record exists.
  What chain totals cannot say, on the card in plain words: one buyer or many, bought or sold, which legs traded
  together, a sweep. Those need the trade-by-trade feed (R-D4).
- **Proof:** extend #384's own tests, `tests/quant/big-orders.test.ts` and `tests/quant/flow-structures.test.ts`
  (a row kept past 10 days until expiry; opened, closed or turned over from two days of fixture rows; a three-leg
  fixture; grouping per bucket; never the word spread without "inferred"). Live: one session's list checked
  against the chain by hand, and the request count.
- **Depends on:** #384 merged first (R-D6); R-D4 for sides, sweeps and real spreads; R-M14; the Schwab request
  budget, summed once across this item, R-W8's watch list, R-M3's per-symbol chains, R-C6's wider chains and
  #384's scanner (up to 30 a minute), because the desk has already hit its 100 a minute
  (`server/flowAlertEngine.ts:627-631`) and each was planned alone; the live site.
- **Size:** L.
- **While site is down:** NO until #384 is merged; after that PARTLY (pure rules and tests on fixtures; the
  tracking cannot be exercised without Schwab).
- **Risk:** database growth on the Railway volume from rows kept for months; a volume-times-price estimate read as
  "a $300M buyer"; #384's tests pin its bucket and rule words.

### R-S7 · LOOK · Flow alerts are not worth looking at (one spec with R-W3)
- **Owner's point:** the alert list is mostly same-day noise, all at one time, and nothing draws the eye; he wants
  only abnormal flow: one contract hit again and again while the price has not got there.
- **Now:** `client/src/components/FlowAlertsPanel.tsx` builds the alerts in the browser from one chain read of the
  next 7 days (`:304-306`) with fixed, hand-set thresholds that do not scale with the ticker: heavy strike at
  2,000 contracts on a strike with every expiry added (`:89-107`), wall at 10,000 open interest (`:131-154`),
  put/call shift over 0.2 between polls (`:119-123`); the note is on the face (`:497-499`). On SPX or SPY nearly
  every near-the-money strike passes. Each alert is stamped with the chain's own data time, not the poll's
  (`:59-63`), and a standing alert keeps its first stamp unless its severity rises (`shared/flowAlerts.ts:40`), so
  the alerts made on the first read all carry one time. They are standing facts about the chain, not events. The
  per-contract five-minute build exists separately (`ContractBuildList.tsx:86-87`, `/api/flow/contract-alerts`,
  rule in `shared/contractBuild.ts`). On #384 (unmerged) the standing alerts and the 2,000 threshold remain
  (`HEAVY_STRIKE_MIN = 2000` in `shared/flowAlerts.ts` there) and the panel is restyled (119 lines, a call and
  put split bar); Big orders on that branch already keeps a hit count per contract (`hits`,
  `shared/bigOrders.ts:105,180-181` there, printed as "×N today" when above 1) and "burst" and "size" flag rules.
- **Cause:** CONFIRMED.
- **Fix (the one spec; R-W3 points here):** built after #384 merges, on its per-contract hit count, not on a third
  rule. The list answers one question, "which contract is being hit again and again today": contracts whose Big
  orders hit count is above 1, most hits first, then premium; at most five on the face, the rest in Details. Row:
  contract, hits ("hit 6 times since 10:05 AM"), estimated premium, where the last trade sat in the quote (a
  hint, said as one), and how far the strike is from the price ("strike is N points from the price"). One
  threshold: #384's own flag rules (`shared/bigOrders.ts` there); the two earlier proposals (ranking from the
  five-minute build; "3 or more bursts of 5 times the usual step and at least 1,000") are withdrawn. The standing
  "wall" and "heavy strike" rows leave this list: walls are levels and belong to the level book. Time shown is the
  contract's first and latest hit, not the read time. Honest limit, said on the card: chain totals give volume
  per read and the last trade's side, not each trade; "at the same volume" (equal-size prints repeated, R-W23)
  cannot be read from them; true sweeps and repeat buying by one party need the paid feed (R-D4).
- **Proof:** extend `tests/quant/big-orders.test.ts` (on #384: ranking by hits then premium, the cap of five, first
  and latest hit times) and `tests/quant/plain-reads.test.ts` (`readFlowAlerts` wording); the phone scan budget
  for the card in CI. Live look in session.
- **Depends on:** #384 merged first; R-W3 (same change, pointer); R-D4 for true repeat buying by one party.
- **Size:** M.
- **While site is down:** PARTLY (one mark for R-S7 and R-W3): the ranking rule and the card on demo data yes,
  after #384; whether the list shows anything useful on SPY is a live question.
- **Risk:** `shared/flowAlerts.ts` helpers and their tests (dismissal, merge); `tests/accessibility-shell.test.ts:114`
  pins the Flow alerts header layout; the Workspace "flow-alerts" panel hosts the same card
  (`shared/workspacePanels.ts:188`), so its 7-column layout must be rechecked; "bought" and "buying" stay out of
  the card (`FLOW_BANNED` in `shared/flowRead.ts` on #384; `tests/quant/no-advice-language.test.ts`).

---

## Items the 59 missed or got partly wrong (Signals section of the transcript)

### R-S8 · CHECK · Is the magnet worked out by the same calculation as the levels?
- **Owner's point:** "do we define it with the correct calculations that we use to get our levels, or is it just
  off sloppy stuff".
- **Now:** R-S1 was filed as words only. The magnet is the map's pin: the largest positive strike within 1.5% of
  the price, from the same per-strike figures as the ceiling and floor (`shared/odteMap.ts:183`, `:221-229`), and
  it is one of the four levels the independent recheck covers (`shared/odteLevelCheck.ts:1-9`,
  `shared/odteMap.ts:366`). Its record exists but prints no rate under 30 sessions
  (`shared/intoClose.ts:30`, `:143-145`).
- **Cause:** BY DESIGN; the answer to his question is "yes, the same calculation", and nothing on the card says so.
- **Fix:** no code beyond R-S1: add one Details line, "Same calculation as the ceiling and floor above; checked
  by a second calculation on every read", and enter the magnet as a row in the R-X2 register with the recheck's
  test names.
- **Proof:** `tests/quant/odte-level-check.test.ts`, `odte-level-check-forward.test.ts` (existing) cited in the
  register; `into-close.test.ts` for the new line.
- **Depends on:** R-S1, R-X2. **Size:** S. **While site is down:** YES. **Risk:** none beyond R-S1's.

### R-S9 · BUG (unconfirmed) · The lookup did not respond at first
- **Owner's point:** "it's not let me look up something right now", then it worked for NVDA.
- **Now:** the "Chart" button is disabled whenever the box is empty and nothing was scanned before
  (`TickerScanCard.tsx:80`, `:110`), with no message; a symbol that fails the spelling rule does nothing silently
  (`:78`, `:81`).
- **Cause:** UNKNOWN (the transcript is garbled here; this is the only silent path found).
- **Fix:** when the box moves (R-S4), show "type a ticker" on an empty submit and "not a ticker symbol" on a bad
  one, instead of a dead button.
- **Proof:** a component-source test with R-S4's. **Depends on:** R-S4. **Size:** S. **While site is down:** YES.
  **Risk:** none.

### R-S10 · CHECK · The whale record reads 27% and stays on screen as if it were a signal
- **Owner's point:** he read out "win 27%" before asking what the columns mean.
- **Now:** the plain read says "Buying each flagged whale contract … N of M closed positions made money after
  costs" (`shared/plainReads.ts:278-287`). The framework says a read with a poor record is fixed or removed, not
  dressed up (OPERATING_FRAMEWORK section 2). The gate has not been revisited against its own record.
- **Cause:** UNKNOWN whether 27% is the stable figure (needs the live database); the missing step is CONFIRMED.
- **Fix:** report, from the stored positions, the result by gate input (days to expiry, premium size, call or
  put, index or stock) with n, to a doc; then the owner chooses: tighten the gate, relabel the list as "large
  activity, not a signal", or drop the follow-through figure from the face. No threshold is changed without that
  report.
- **Proof:** a script over the stored table and a written result; `tests/quant/scoreboard.test.ts` if the gate
  changes. **Depends on:** the live database, R-S5(b) (scoring basis first). **Size:** M.
  **While site is down:** NO (needs the stored positions). **Risk:** a small n read as a verdict.

### R-S11 · LOOK (unclear) · Flow Tide shows the same thing on Signals as on Chart
- **Owner's point:** "flow tide shows the same thing on the signals".
- **Now:** Signals mounts `FlowTidePanel ticker={null}` for the index and mega-cap set
  (`client/src/pages/dashboard.tsx:936`); the Chart's Active Flow and the Workspace mount their own flow cards.
  Whether he meant a duplicate or just named what he saw cannot be told from the transcript.
- **Cause:** UNKNOWN. **Fix:** ask the owner; if it is a repeat, keep Flow Tide in one place and link to it.
  **Proof:** none yet. **Depends on:** the owner. **Size:** S. **While site is down:** NO: it waits on the owner's
  answer.
  **Risk:** none.

**Also partly wrong in the filed list:** R-S1's quoted line is the after-close state (finding 4); R-S2's first
read names the wrong Models source for the closed state (see R-S2); R-W13's "level bands pin" is not the map's
pin (finding 5), so it is not a case of the same level with two numbers but of one word for two things.
The fix list itself (`docs/MASTER_FIX_LIST.md`) still states the old reading for R-S1 and R-S2 (and for R-W1,
R-W12, R-W13, R-C1, R-C13 and R-W14, see the other plans); its text must be corrected, not only these plans, and
the 18 new ids, the new items added by the grade (R-X5, R-C22 to R-C24, R-W22, R-W23, R-M14 to R-M16) and
decisions R-D7 onward added to it.

## Order within this tab

1. **R-X1 step 1** (the `levelBook` module, the chip, tests, and the LEVEL_SOURCES.md corrections). Everything
   else that shows a level leans on it, and it changes no number.
2. **R-S1 + R-S2 + R-S8 together** (one pull request on `shared/intoClose.ts`, `IntoCloseCard.tsx`,
   `shared/openingRead.ts`): the owner's headline complaint, provable by tests now.
3. **R-S5(a) + R-X3 for the Signals flow section**: same panel, words and Details in one pass.
4. **R-S4 + R-S9**: move the lookup to Chart; five tests move with it.
5. **R-S3** as soon as R-D1 is answered (the function is already in step 1; this only turns on the second label).
6. **R-X2 register and the first two worked tests** (per-ticker levels, level bands): they also settle whether
   Chart's ceiling and floor should change definition in R-X1 step 7.
7. **R-S7 (with R-W3)** after #384 merges, built on its Big orders hit count, so the flow list is not built twice.
8. **R-X4 version 1** (pure module and reader), then its cards once the site is writing rows again.
9. **Site back up:** confirm R-S2's cause on a payload, R-S5(b) with before-and-after counts, R-S10's report,
   R-X1 steps 6 and 7.
10. **R-S6** last: only the gap #384 leaves (tracking past 10 days, butterflies, biggest per horizon, the Models
    range, the feed into Models), limited by chain totals until R-D4's vendor is chosen.
11. **R-X5** (the look) runs beside the per-card look items once the site is up; its standard is written first.

No flow item (R-S5, R-S6, R-S7, R-X3 for the flow cards) starts before #384 is merged or closed, and no Models
item (the Models half of R-S2, R-X1 step 3) before #382 and #383 are settled. Every step of R-X1 after step 1,
and R-S3, wait on R-D7.

## Things I could not determine

- Which read produced 6,975 on Models (the map at the time he looked, the locked 10:00 AM read, or the next
  session's expiry). Needs an after-close payload of `/api/models/opening-read` and `/api/odte/into-close`.
- (Settled by the grade.) #384 does change the whale panel and the flow alert panel, without doing R-S5 or R-S7;
  #382's changed-file list holds no opening-read file; `feat/thermal-map-restyle` is #366. It could not be diffed
  against `origin/main` ("no merge base" in this clone) and was read file by file.
- The owner's NVDA figures as spoken (floor 120, turning point 124, ceiling 130, max pain 140, with dark pool
  levels at 149 to 164) do not sit together: a ceiling is by definition at or above the price and the dark pool
  levels are from the last 30 days. Either the speech-to-text numbers are off or one card was stale. Needs a live
  look at one ticker with all four cards on screen.
- How many whale positions are unscored for each reason (no entry ask, no exit quote in the last 20 minutes, no
  index fee) and whether 27% holds over 30 days: needs the live database.
- How often the level bands' PIN changes within a session, and whether the card ever shows an old read: the
  recompute is per poll, but the chain cache behind `/api/heatseeker` was not traced.
- Whether "I don't like how we list things" (R-S3) is about names or the list's layout, and what R-S11 means.
- The "ceiling" hits in models-fractal, outlook, phone-layout and validation tests were matched by grep but not
  read line by line.

## New owner decisions

Numbered on from R-D6. Each is a choice the plans must not make. Items that name one of these are marked as
waiting on it.

- **R-D7 · Which calculation is "floor" and "ceiling".** R-D1 asks plain against trade terms; it does not ask this.
  Blocks R-X1 after step 1, R-S3, R-C19, R-C17, R-C12 step 2, R-C3's names, R-W12 step 2, R-W13, R-W18, R-M10,
  R-M11 and the merge of #366. Options:
  (a) One calculation only: the calming net-positive level (`shared/odteMap.ts:221-222`). Cost: the Chart banner,
  pivot magnets and Signals scan (put and call side, `server/gammaProfile.ts:795-796`), the Models "model's own
  count" pair and the gamma map and priced-range card (most negative total, `server/thermalHeatmap.ts:294`) lose
  the names or change their numbers; the lean's gamma vote moves; about 40 test files pin the words; the owner
  said he trusts the NVDA numbers that would change.
  (b) The put and call side rule. Cost: the Signals card and the Models Today and Week views change, which are
  the levels with a graded record; the glossary sentence at `shared/levelGlossary.ts:60` no longer holds.
  (c) The name follows the definition, with a tag on every level that is not the calming kind. Cost: no number
  changes, but two or three different "floors" stay on screen, told apart only by a tag, which is close to the
  owner's main complaint; and it must say whether a most-negative strike may carry the name at all (today the
  glossary says it is "the opposite kind", while `main` and #366 draw it as floor).
- **R-D8 · Names for the level bands.** Agreed for now: PIN becomes "band at the price"; EXHAUST, ACCEL and FLIP
  keep their chip words. Options: (a) keep that; cost: three trade words stay on a face the owner said he cannot
  read, explained only by a tap. (b) approve plain names; the proposals dropped from the plans were "upside
  pivot" and "downside pivot" (EXHAUST), "fast zone" (ACCEL) and "turning point" (FLIP); cost: "pivot" is already
  used twice elsewhere and "turning point" would name two different levels, so other words would be needed. The
  owner himself said "the downside pivot, this is the upside pivot" of these bands.
- **R-D9 · Machine learning on the Chart tab's ticker outlook (R-C22).** Options: (a) widen the 2026-12-20 rule to
  Chart; cost: a second place a model output must be labelled, saved and graded, and no model exists yet that
  beats the option-priced range. (b) keep the rule; the ticker forecast lives on Models (the stock projection) and
  the Chart card links to it; cost: the Chart cone stays "not ML".
- **R-D10 · The Copy image day rule (R-M9).** He said Monday and Tuesday cannot be shown on Wednesday night, and
  "It is Wednesday, so that's fine". Options: (a) drop sessions before today, keep today's card even after its
  close; cost: one finished day stays on the picture each evening. (b) drop every finished session; cost:
  contradicts his "that's fine" for Wednesday. (c) keep finished days in a small "week so far" strip; cost: keeps
  Monday and Tuesday on the picture, which he said cannot be shown. No test pins a rule until he confirms one.
- **R-D11 · Buy and sell labels on the share image (R-M10).** Options: (a) off the image; cost: the image differs
  from his own screen. (b) on the image; cost: the image is made to be pasted into other chats, and showing these
  labels to other people is not approved in AGENTS.md.
- **R-D12 · "Bull, base, bear" or "upper, base, lower".** #382 renames the paths UPPER, BASE and LOWER; the owner
  on 2026-12-20 and AGENTS.md lines 57-58 say bear, base and bull, and R-M1 and R-M3 use those words. Options:
  (a) keep bull and bear; cost: #382's words and tests change back before it merges. (b) upper and lower; cost:
  AGENTS.md and R-M1 and R-M3 are reworded.
- **R-D13 · FINRA off-exchange levels outside the Chart tab** (R-W10, R-M5, R-W15 step 4). Options: (a) keep the
  2026-12-13 exception as it is; cost: no dark pool level on the Mag 7 panel, the pivot projection or the Game
  plan. (b) widen it; cost: inferred prices, never prints, appear beside option levels on more cards. Separate
  and weaker: SPY's sampled levels converted to the index scale for an SPX plan. It was cut from R-W15 because the
  chart's own guard exists to stop SPY-scale levels being drawn on index candles (`shared/chartLevels.ts:20-30`);
  it is built only if the owner asks for it knowing it is a weak estimate.
- **R-D14 · A $25K floor on the Options flow list (R-W2).** The card says there is one; the code applies none.
  Options: (a) remove the sentence only (in the plan); cost: none to results. (b) also add the gate; cost: it
  changes what is flagged, so it needs before and after counts first.
- **R-D15 · What he meant about whale flow (R-W14).** "I think we talked about this self like 1217. I feel like the
  most biggest positions don't even like open like, you know, the next day." Reading (a): the biggest positions
  are not next-day contracts (his long-dated complaint; answered by R-S6). Reading (b): the biggest positions are
  not still open the next day (answered by a "held the next day" check). Cost of guessing wrong: a check built
  for a question he did not ask.
- **R-D16 · Which card he read out (R-M11, R-M15, R-M16):** "put wall 600, the floor 6951, expect 6974, the ceiling
  7000, the call wall 79", "updated to December 13th". It was not found on `main` or on #382. Options: he points
  at it on the live site, or says it was a Discord card or a pasted image. Cost of not asking: R-M11 colours the
  wrong card.
- **R-D17 · Python on Railway, and a language model (R-M1 stages B and C).** Stage B raises Railway memory and
  build time, and Railway usage is what has the site down; it needs his yes under "ask before incurring a new
  paid service". Stage C adds a cost per press and a key. Options for each: yes with the stated cost, or not yet.
- **R-D18 · The one gate before a rate is shown (R-X4).** Options: (a) 20 graded cases, the figure the Chart lean
  record uses (`shared/outlookRecord.ts:31`); cost: the Into the close record would print a rate 10 sessions
  sooner than it does now. (b) 30, the figure the Into the close record uses (`shared/intoClose.ts:30`); cost:
  every other record shows counts only for longer.

Already waiting on the owner under their own ids: R-D1 to R-D6, R-S11 (what he meant), R-S10 (the gate choice
after its report), R-W16, R-W17, R-W21, the reference board in R-X5.

## Corrections applied

Numbers are those in the grade's section "Must fix before this plan is filed".

- 2: R-X1 and R-S3 name the new owner decision R-D7; put-side is treated the same way as net-negative until it is answered (Names paragraph, finding 1).
- 3: `server/gammaProfile.ts:801-802` corrected to `795-796` and `:804` to `:798` (finding 1, the R-X1 table, the type comments).
- 6: one set of band names in R-X1 step 5, agreed with R-W13 and R-W12; new names wait on R-D8.
- 7: R-S6 rewritten as the one item for the gap #384 leaves; R-C8 and R-W5 point here.
- 8: R-S7 rewritten as the one spec, one threshold, one mark (PARTLY), on #384's hit count; R-W3 points here.
- 15 (this file's part): `/api/level-book` named as the only owner of per-ticker levels by horizon; R-C6 extends it.
- 20: R-X5 added for the look (U1).
- 21: R-X4 names the one row shape and the one gate; the gate's value waits on R-D18.
- 22: R-S4 now depends on R-C24, the receiving half in plan-chart.md.
- 23: the pull request paragraph states what each branch holds; the Order section says no flow item starts before #384 and no Models item before #382 and #383.
- Section 1 of the grade: claim (h) corrected in R-S7 (the stamp is the chain's data time); finding 6 marked true of `main` only; the heatseeker pin cite corrected to `:560,564-566`; the fourth "floor" use added.
- Section 2 of the grade: R-X5 added; the note that the fix list text for R-S1 and R-S2 must itself be corrected.
- Section 5 of the grade: "While site is down" changed for R-X3 and R-S4 (provable in CI), R-S3 and R-S11 (NO, waiting on the owner), R-S7 (PARTLY).
- Section "New owner decisions" added: R-D7 to R-D18.
