// shared/levelFaces.ts
//
// Every place a tab shows a named option level (owner review, December 20, 2026, R-X1): the tab and card, the file that
// prints the name, the piece of that file's own text that takes it from the one naming table (shared/levelPlainName.ts),
// the calculation, the set, and where the card's set-and-time chip is drawn. There is no list of exceptions: phase 1
// left 21 open rows here, phase 2 closed them, and tests/quant/level-book.test.ts fails when a row stops being true or
// when any file writes a level's name out itself.
// Chart levels from past bars (Outlook's pivots, prior-day high and low, support and resistance) are not option levels
// and are not listed: they keep their own names and are never called floor or ceiling.
import { levelCalcName, type LevelCalcId, type LevelSetId } from "./levelPlainName";

export interface LevelFace {
  tab: string;
  card: string;
  /** The file that prints the name (or the one pure module its card prints from), and the text in it that names the level. */
  file: string;
  marker: string;
  calc: LevelCalcId;
  set: LevelSetId;
  /** Whose options, when they are not the ticker on screen's own. */
  from?: string;
  /** Where the card draws its set chip: the file, and the chip's test id there. Null only with `noChip`. */
  chip: { file: string; testId: string } | null;
  /** Why a place has no chip: it prints no number. */
  noChip?: string;
}

const C = "client/src/components/";
const chip = (file: string, testId: string) => ({ file: `${C}${file}`, testId });
const row = (tab: string, card: string, set: LevelSetId, at: LevelFace["chip"], file: string, names: Array<[LevelCalcId, string?]>, from?: string): LevelFace[] =>
  names.map(([calc, marker]) => ({ tab, card, file, marker: marker ?? `"${calc}"`, calc, set, chip: at, ...(from ? { from } : {}) }));

export const LEVEL_FACES: readonly LevelFace[] = [
  // Signals: the nearest-expiry map (shared/odteMap.ts), served by /api/odte/map.
  ...row("Signals", "Today", "session", chip("TodayCard.tsx", "today-set-chip"), "shared/todayPlan.ts", [["net-calming-above"], ["net-zero"], ["net-calming-below"]]),
  ...row("Signals", "Today", "session", chip("TodayCard.tsx", "today-set-chip"), "shared/snipr.ts", [["pin-near-price"]]),
  ...row("Signals", "Into the close", "session", chip("IntoCloseCard.tsx", "`${testId}-set-chip`"), "shared/intoClose.ts", [["pin-near-price"]]),
  ...row("Signals", "Look up a ticker", "month45", chip("TickerScanCard.tsx", "ticker-scan-set-chip"), `${C}TickerScanCard.tsx`, [["call-side-above"], ["net-zero"], ["put-side-below"]]),
  ...row("Signals", "Dealer gamma structure", "month45", { file: "client/src/pages/dashboard.tsx", testId: "dealer-gamma-set-chip" }, "client/src/pages/dashboard.tsx", [["call-side-above"], ["net-zero"], ["put-side-below"], ["max-pain-expiry"]], "SPY"),
  // Models. The 0DTE and Week views read the Signals map; Month and 3 Months are the model's own count (shared/modelLevelWords.ts).
  ...row("Models", "0DTE view, S&P 500", "session", chip("ModelsPanel.tsx", "models-view-set-chip"), "shared/modelLevelWords.ts", [["net-calming-above"], ["net-calming-below"], ["net-zero"]]),
  ...row("Models", "Week view, S&P 500", "week", chip("ModelsPanel.tsx", "models-view-set-chip"), "shared/modelLevelWords.ts", [["net-calming-above"], ["net-calming-below"], ["net-zero"]]),
  ...row("Models", "Month view", "viewMonth", chip("ModelsPanel.tsx", "models-view-set-chip"), "shared/modelLevelWords.ts", [["call-side-above"], ["put-side-below"], ["net-zero"], ["model-strongest-pin"], ["max-pain"]]),
  ...row("Models", "3 Months view", "viewQuarter", chip("ModelsPanel.tsx", "models-view-set-chip"), "shared/modelLevelWords.ts", [["call-side-above"], ["put-side-below"], ["net-zero"], ["model-strongest-pin"], ["max-pain"]]),
  ...row("Models", "0DTE and Week views when the map names none", "viewOwn", chip("levels/LevelSetChips.tsx", "i === 0 ? testId : `${testId}-${i + 1}`"), "shared/modelLevelWords.ts", [["call-side-above"], ["put-side-below"], ["net-zero"], ["model-strongest-pin"]]),
  ...row("Models", "Nearest level", "session", chip("models/ModelLeadBanner.tsx", "models-lead-set-chip"), "shared/modelLead.ts", [["net-calming-above", "modelLevelTag(l.kind, opts?.source)"], ["net-calming-below", "modelLevelTag(l.kind, opts?.source)"]]),
  ...row("Models", "Opening re-read", "session", chip("models/OpeningReadCard.tsx", "opening-read-set-chip"), "shared/openingRead.ts", [["net-calming-above"], ["net-calming-below"], ["net-zero"], ["pin-near-price"]]),
  ...row("Models", "Game plan tiles and ladder", "session", chip("models/GamePlanCard.tsx", "game-plan-set-chip"), "shared/gamePlan.ts", [["net-calming-above", "planWallNames(p)"], ["net-calming-below", "planWallNames(p)"]]),
  ...row("Models", "Game plan expiry line", "expiryMap", chip("models/GamePlanCard.tsx", "game-plan-expiry-set-chip"), "shared/gamePlan.ts", [["map-calming-above"], ["map-swing-below"], ["max-pain-expiry"]]),
  ...row("Models", "Board, levels and odds", "session", chip("models/WeekBoardCards.tsx", "week-face-set-chip"), "shared/horizonBoard.ts", [["net-calming-above", "planWallNames(p).up"], ["net-calming-below", "planWallNames(p).down"]]),
  ...row("Models", "Board, expiries", "expiryMap", chip("models/WeekBoardCards.tsx", "week-face-set-chip"), "shared/weekBoard.ts", [["map-calming-above", "EXPIRY_NAMES.above"], ["map-swing-below", "EXPIRY_NAMES.below"], ["max-pain-expiry", "EXPIRY_NAMES.pain"]]),
  ...row("Models", "13-week trajectory", "month45", chip("ModelsPanel.tsx", "weekly-trajectory-set-chip"), "server/quarterlyTrajectory.ts", [["call-side-above"], ["put-side-below"], ["net-zero"], ["max-pain-expiry"]], "SPY"),
  ...row("Models", "Pivot projection", "month45", chip("models/PivotProjection.tsx", "pivot-projection-set-chip"), "shared/pivotNames.ts", [["call-side-above"], ["put-side-below"], ["net-zero"]]),
  ...row("Models", "Pivot projection, stacked tier", "month45", chip("models/PivotProjection.tsx", "pivot-projection-set-chip"), `${C}models/PivotProjection.tsx`, [["stacked-readings"], ["paired-readings"]]),
  ...row("Models", "Chain audit, by days to expiry", "columns", chip("ChainAudit.tsx", "gex-decay-set-chip"), `${C}ChainAudit.tsx`, [["call-side-above"], ["put-side-below"], ["net-zero"]]),
  // Chart: the ticker's own chain, every expiry within 45 days (server/gammaProfile.ts), served by /api/gamma-levels.
  ...row("Chart", "Level banner", "month45", chip("GammaContextBanner.tsx", "gamma-banner-set-chip"), "shared/chartBannerWords.ts", [["call-side-above"], ["put-side-below"], ["net-zero"], ["max-pain"], ["max-pain-expiry"]]),
  ...row("Chart", "Lines on the chart", "month45", chip("GammaContextBanner.tsx", "gamma-banner-set-chip"), `${C}LightweightCandlestick.tsx`, [["call-side-above", "CHART_LEVEL_WORDS.callWall.label"], ["put-side-below", "CHART_LEVEL_WORDS.putWall.label"], ["net-zero", "CHART_LEVEL_WORDS.zeroGamma.label"]]),
  // On the S&P 500 the banner and the lines are the Session set, from the level book (shared/bookLines.ts).
  ...row("Chart", "Level banner and lines, S&P 500", "session", chip("GammaContextBanner.tsx", "session-banner-set-chip"), "shared/bookLines.ts", [["net-calming-above"], ["net-calming-below"], ["net-zero"], ["pin-near-price"]]),
  ...row("Chart", "Option levels by horizon", "horizon", chip("LevelHorizons.tsx", "level-horizons-set-chip"), `${C}LevelHorizons.tsx`, [["call-side-above"], ["net-zero"], ["put-side-below"]]),
  ...row("Chart", "Option levels for a picked expiry", "pickedExpiry", chip("LevelHorizons.tsx", "level-horizons-set-chip"), `${C}LevelHorizons.tsx`, [["call-side-above"], ["net-zero"], ["put-side-below"]]),
  ...row("Chart", "Pivots and stacked levels", "month45", chip("TickerOutlookCard.tsx", "pivot-set-chip"), "shared/pivotNames.ts", [["call-side-above"], ["put-side-below"], ["net-zero"]]),
  ...row("Chart", "Pivots and stacked levels, tier", "month45", chip("TickerOutlookCard.tsx", "pivot-set-chip"), `${C}TickerOutlookCard.tsx`, [["stacked-readings"], ["paired-readings"]]),
  ...row("Chart", "Gamma map", "exposureMap", chip("TickerHeatmapCard.tsx", "ticker-heatmap-set-chip"), "shared/tickerHeatmap.ts", [["map-calming-above"], ["map-swing-below"], ["net-zero"]]),
  ...row("Chart", "The read for one ticker", "exposureMap", chip("TickerReadCard.tsx", "ticker-read-set-chip"), `${C}TickerReadCard.tsx`, [["map-calming-above", "MAP_LEVEL_WORDS.up"], ["map-swing-below", "MAP_LEVEL_WORDS.down"], ["net-zero", "MAP_LEVEL_WORDS.turn"]]),
  ...row("Chart", "Priced range", "exposureMap", chip("TickerRangeCard.tsx", "ticker-range-set-chip"), `${C}TickerRangeCard.tsx`, [["map-calming-above", "MAP_LEVEL_WORDS.up"], ["map-swing-below", "MAP_LEVEL_WORDS.down"], ["net-zero", "MAP_LEVEL_WORDS.turn"]]),
  // Heatseeker: one expiry (server/heatseeker.ts), served by /api/heatseeker.
  ...row("Heatseeker", "Map header", "expiryMap", chip("Heatseeker.tsx", "heatseeker-set-chip"), `${C}Heatseeker.tsx`, [["map-calming-above"], ["net-zero"], ["map-swing-below"]]),
  ...row("Heatseeker", "Greek heatmap, strike rows", "expiryMap", chip("Heatseeker.tsx", "heat-grid-set-chip"), `${C}Heatseeker.tsx`, [["map-calming-above"], ["net-zero"], ["map-swing-below"]]),
  ...row("Heatseeker", "Killbox", "days30", chip("Killbox.tsx", "killbox-set-chip"), `${C}Killbox.tsx`, [["map-calming-above"], ["map-swing-below"], ["net-zero"]]),
  ...row("Heatseeker", "Level odds", "session", chip("heatseeker/LevelOddsCard.tsx", "level-odds-set-chip"), "shared/levelOdds.ts", [["strongest-calming"], ["strongest-swing"], ["net-zero"], ["pin-near-price"]]),
  ...row("Heatseeker", "0DTE Wiener map, level odds", "session", chip("OdteForward.tsx", "odte-level-set-chip"), "shared/levelOdds.ts", [["strongest-calming"], ["strongest-swing"], ["net-zero"], ["pin-near-price"]]),
  ...row("Trade Desk", "0DTE map", "session", chip("OdteMapCard.tsx", "odte-map-set-chip"), "shared/plainLevelName.ts", [["net-calming-above"], ["net-calming-below"], ["net-zero"], ["pin-near-price"]]),
  ...row("Trade Desk", "Gamma fields", "week", chip("TradeDesk.tsx", "eod-levels-set-chip"), "shared/modelLevelWords.ts", [["net-calming-above"], ["net-calming-below"], ["net-zero"]]),
  ...row("Trade Desk", "Gamma fields, the model's own count", "viewOwn", chip("levels/LevelSetChips.tsx", "i === 0 ? testId : `${testId}-${i + 1}`"), "shared/modelLevelWords.ts", [["call-side-above"], ["put-side-below"], ["net-zero"], ["model-strongest-pin"]]),
  ...row("Trade Desk", "Gamma fields when the week view was not read", "month45", chip("levels/LevelSetChips.tsx", "i === 0 ? testId : `${testId}-${i + 1}`"), "shared/modelLevelWords.ts", [["call-side-above"], ["put-side-below"], ["net-zero"]], "SPY"),
  ...row("Trade Desk", "Weekly levels", "viewOwn", chip("TradeDesk.tsx", "eod-weekly-set-chip"), "shared/modelLevelWords.ts", [["model-above-ceiling"], ["model-below-floor"], ["max-pain"]]),
  ...row("Trade Desk", "Gamma map", "month45", chip("TradeDesk.tsx", "gamma-map-set-chip"), "client/src/lib/deskStack.ts", [["call-side-above"], ["put-side-below"], ["net-zero"]], "SPY"),
  // Workspace.
  ...row("Workspace", "Level bands", "expiryMap", chip("Heatseeker.tsx", "pivot-bands-set-chip"), `${C}Heatseeker.tsx`, [["band-pin"], ["band-exhaust"], ["band-accel"], ["band-flip"]]),
  ...row("Workspace", "0DTE plan board", "session", chip("levels/LevelsNearPrice.tsx", "level-set-chip"), "shared/levelBook.ts", [["net-calming-above"], ["net-calming-below"], ["net-zero"], ["pin-near-price"]]),
  ...row("Workspace", "0DTE plan board, the week", "week", chip("levels/LevelsNearPrice.tsx", "level-set-chip"), "shared/levelBook.ts", [["net-calming-above"], ["net-calming-below"], ["net-zero"]]),
  ...row("Workspace", "0DTE plan board, one expiry and its bands", "expiryMap", chip("levels/LevelsNearPrice.tsx", "level-set-chip"), "shared/levelBook.ts", [["map-calming-above"], ["map-swing-below"], ["net-zero"], ["band-pin"], ["band-exhaust"], ["band-accel"], ["band-flip"]]),
  ...row("Workspace", "0DTE plan board, off-exchange", "offExchange", chip("levels/LevelsNearPrice.tsx", "level-set-chip"), "shared/levelBook.ts", [["off-exchange"]]),
  ...row("Workspace", "Price chart, S&P 500 lines", "session", { file: "client/src/workspace/panels/PriceChartPanel.tsx", testId: "`ws-chart-book-${s!.set}-${instanceId}`" }, "shared/bookLines.ts", [["net-calming-above"], ["net-calming-below"], ["net-zero"], ["pin-near-price"]]),
  ...row("Workspace", "Price chart, level bands", "expiryMap", { file: "client/src/workspace/panels/PriceChartPanel.tsx", testId: "`ws-chart-book-${s!.set}-${instanceId}`" }, "shared/bookLines.ts", [["band-pin", "g.nearest.name"], ["band-exhaust", "g.nearest.name"], ["band-accel", "g.nearest.name"], ["band-flip", "g.nearest.name"]]),
  ...row("Workspace", "GEX heatmap", "exposureMap", chip("TickerHeatmapCard.tsx", "ticker-heatmap-set-chip"), "shared/tickerHeatmap.ts", [["map-calming-above"], ["map-swing-below"], ["net-zero"]]),
  ...row("Workspace", "Price chart lines", "month45", { file: "client/src/workspace/panels/PriceChartPanel.tsx", testId: "`ws-chart-set-${instanceId}`" }, "client/src/workspace/panels/PriceChartPanel.tsx", [["call-side-above", "CHART_LEVEL_WORDS.callWall.label"], ["put-side-below", "CHART_LEVEL_WORDS.putWall.label"], ["net-zero", "CHART_LEVEL_WORDS.zeroGamma.label"]]),
  { tab: "Workspace", card: "0DTE Greek map, saved levels", file: "shared/levelPlainName.ts", marker: `levelCalcName("saved-pin")`, calc: "saved-pin", set: "expiryMap", chip: null, noChip: "Kept prices, not read from a chain: the name says \"Saved\", and the card gives when they were saved." },
  // Regime, Edge Lab, Outlook, alerts.
  ...row("Regime", "Exposure map", "exposureMap", chip("ThermalHeatmap.tsx", "thermal-set-chip"), `${C}ThermalHeatmap.tsx`, [["map-calming-above", "up: MAP_UP"], ["map-swing-below", "down: MAP_DOWN"], ["net-zero", "turn: MAP_TURN"]]),
  ...row("Edge Lab", "Key levels", "month45", chip("edgelab/EdgeBriefing.tsx", "briefing-levels-set-chip"), `${C}edgelab/EdgeBriefing.tsx`, [["call-side-above"], ["put-side-below"], ["net-zero"]]),
  ...row("Edge Lab", "S&P 500 levels, today", "session", chip("edgelab/IndexLevelSets.tsx", "edge-levels-today-set-chip"), "shared/alphaMarket.ts", [["net-calming-above"], ["net-zero"], ["net-calming-below"], ["pin-near-price"]]),
  ...row("Edge Lab", "S&P 500 levels, this week", "week", chip("edgelab/IndexLevelSets.tsx", "edge-levels-week-set-chip"), "shared/alphaMarket.ts", [["net-calming-above"], ["net-zero"], ["net-calming-below"], ["pin-near-price"]]),
  ...row("Edge Lab", "Gamma curve", "month45", chip("edgelab/GammaCurvePanel.tsx", "gamma-curve-set-chip"), `${C}edgelab/GammaCurvePanel.tsx`, [["net-zero"]]),
  ...row("Outlook", "Option levels by horizon", "horizon", chip("LevelHorizons.tsx", "level-horizons-set-chip"), `${C}LevelHorizons.tsx`, [["call-side-above"], ["net-zero"], ["put-side-below"]]),
  ...row("Outlook", "Option levels for a picked expiry", "pickedExpiry", chip("LevelHorizons.tsx", "level-horizons-set-chip"), `${C}LevelHorizons.tsx`, [["call-side-above"], ["net-zero"], ["put-side-below"]]),
  ...row("Outlook", "Expiries", "expiryMap", chip("outlook/OutlookCards.tsx", "outlook-expiries-set-chip"), `${C}outlook/OutlookCards.tsx`, [["max-pain-expiry"]]),
  ...(["net-calming-above", "net-calming-below", "net-zero", "pin-near-price", "strongest-calming", "strongest-swing"] as const).map((calc): LevelFace => ({
    tab: "Alerts", card: "Level alerts", file: "shared/levelAlertWords.ts", marker: `"${calc}"`, calc, set: "session", chip: null, noChip: "The picker names the levels and prints no number; a sent alert carries its own time.",
  })),
];

/** The name a row prints: the table's, and nothing else. */
export const faceName = (f: Pick<LevelFace, "calc">): string => levelCalcName(f.calc);
