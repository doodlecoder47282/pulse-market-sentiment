// shared/levelFaces.ts
//
// Every place a tab shows a named option level, as read from the code on December 21, 2026 (owner review R-X1). One
// row per place and name: the file that prints the name, a piece of that file's own text (so the row is checked against
// the code, not trusted), the set, the calculation, and whether the name agrees with the one naming table
// (shared/levelPlainName.ts LEVEL_CALCS).
//
// "open" rows are known disagreements this change does not close, each with the exact change that closes it. The
// quant test (tests/quant/level-book.test.ts) holds the file to the code: an "agrees" row must carry the table's name,
// and an "open" row must still be true, so a tab that is fixed has to move to "agrees" here in the same change.
// Chart levels from past bars (Outlook's pivots, prior-day high and low, support and resistance) are not option levels
// and are not listed: they keep their own names and are never called floor or ceiling.
import type { LevelCalcId, LevelSetId } from "./levelPlainName";

export interface LevelFace {
  tab: string;
  card: string;
  /** The file that prints the name, and text that file contains for it. */
  file: string;
  marker: string;
  set: LevelSetId;
  /** A different expiry window from the set's own, where one applies. */
  window?: string;
  calc: LevelCalcId;
  /** The name on the face. */
  shown: string;
  status: "agrees" | "open";
  /** What to know when comparing this place with another that shares its calculation (a different read time). */
  note?: string;
  /** For an open row: why it stays, and the exact change that closes it. */
  open?: { why: string; change: string };
}

const SIGNALS_BLOCKED = "IntoCloseCard.tsx and shared/intoClose.ts are being edited on feat/signals-review-items (R-S1).";
const MODELS_BLOCKED = "The Models board files are off limits while pull request #382 is open.";
const CHART_BLOCKED = "The Chart cards are being edited on feat/chart-review-items, and the name is owner decision R-D7.";

export const LEVEL_FACES: readonly LevelFace[] = [
  // Signals: the nearest-expiry map (shared/odteMap.ts), served by /api/odte/map.
  { tab: "Signals", card: "Today", file: "client/src/components/TodayCard.tsx", marker: `: "Ceiling", value: above`, set: "session", calc: "net-calming-above", shown: "Ceiling", status: "agrees" },
  { tab: "Signals", card: "Today", file: "client/src/components/TodayCard.tsx", marker: `: "Floor", value: below`, set: "session", calc: "net-calming-below", shown: "Floor", status: "agrees" },
  { tab: "Signals", card: "Today", file: "client/src/components/TodayCard.tsx", marker: `label: "Turning point", value: flip`, set: "session", calc: "net-zero", shown: "Turning point", status: "agrees" },
  { tab: "Signals", card: "Today", file: "shared/plainLevelName.ts", marker: `"pin level"`, set: "session", calc: "pin-near-price", shown: "Pin level", status: "agrees" },
  { tab: "Signals", card: "Into the close", file: "shared/intoClose.ts", marker: `CLOSE_MAGNET_NAME = "CLOSE MAGNET"`, set: "session", calc: "pin-near-price", shown: "Magnet", status: "open",
    open: { why: `"Magnet" is the owner's own word for this card. ${SIGNALS_BLOCKED}`, change: `Add <LevelSetChip set="session"> beside the number and print "Magnet (pin level)" once on the face, so the two names are tied on screen.` } },
  // Models.
  { tab: "Models", card: "Today and Week view, S&P 500", file: "server/models.ts", marker: `horizon === "daily" ? "today" : horizon === "weekly" ? "week" : null`, set: "session", calc: "net-calming-above", shown: "Ceiling", status: "agrees",
    note: "The same calculation as Signals, not always the same read: from 9:35 AM ET the view draws the opening re-read's levels, locked at 10:00 AM ET, while Signals keeps reading the map every minute." },
  { tab: "Models", card: "Opening re-read", file: "server/openingRead.ts", marker: `magnet: num(lm.pin)`, set: "session", calc: "pin-near-price", shown: "Magnet", status: "open",
    open: { why: MODELS_BLOCKED, change: `In the opening re-read card print the row as "Pin level" and add <LevelSetChip set="session" takenAtMs={the map's read time}>.` } },
  { tab: "Models", card: "View levels when the map names none", file: "shared/levelGlossary.ts", marker: `CEILING · MODEL'S OWN COUNT`, set: "session", window: "expiries within 2 days (daily) or 7 days (weekly)", calc: "call-side-above", shown: "Ceiling · model's own count", status: "open",
    open: { why: `A call-side count carries the word "ceiling". ${MODELS_BLOCKED}`, change: `In shared/modelLevelWords.ts name the fallback pair "Heaviest call strike" and "Heaviest put strike" (shared/levelPlainName.ts), keeping the "model's own count" tag.` } },
  { tab: "Models", card: "Game plan", file: "shared/gamePlan.ts", marker: `put wall \${e.putWall != null`, set: "expiryMap", calc: "map-swing-below", shown: "Put wall", status: "open",
    open: { why: `The one-expiry map's pair is "calming above" and "swing below" on Heatseeker and "call wall" and "put wall" here. ${MODELS_BLOCKED}`, change: `In shared/gamePlan.ts (the expiry line and its Details) use levelCalcName("map-calming-above") and levelCalcName("map-swing-below"), and give each of the card's three sources its own <LevelSetChip>.` } },
  { tab: "Models", card: "Game plan tiles and ladder", file: "shared/gamePlan.ts", marker: `if (kind === "putWall") return "Floor";`, set: "session", window: "the view's own count when the map names none: expiries within 2 days (daily) or 7 (weekly)", calc: "put-side-below", shown: "Floor", status: "open",
    open: { why: `The tiles print the model's fallback count as plain "Ceiling" and "Floor" with no tag, so the plan can show FLOOR 7,421 while Signals says none within 2%. ${MODELS_BLOCKED}`, change: `In shared/gamePlan.ts rungName, name the pair by its source: the table's Ceiling and Floor only when the view took them from the shared map (levelSource.shared), else levelCalcName("call-side-above") and levelCalcName("put-side-below"); each tile carries its set chip and read time.` } },
  { tab: "Models", card: "Game plan expiry line", file: "shared/gamePlan.ts", marker: "`max pain ${px(e.maxPain)}`", set: "expiryMap", calc: "max-pain-expiry", shown: "Max pain", status: "open",
    open: { why: `One expiry's max pain carries the Chart banner's name, which pools every expiry within 45 days (server/tickerAlpha.ts). ${MODELS_BLOCKED}`, change: `Print levelCalcName("max-pain-expiry") with the expiry's date in shared/gamePlan.ts.` } },
  { tab: "Models", card: "Pivot projection", file: "shared/pivotNames.ts", marker: `return "45-day ceiling"`, set: "month45", window: "SPY's 45-day levels, multiplied to S&P 500 points by the paired price ratio read at that moment (server/routes.ts)", calc: "call-side-above", shown: "45-day ceiling", status: "open",
    open: { why: `SPY's call-side count, converted, carries the word "ceiling". ${MODELS_BLOCKED}`, change: `As the Chart pivot magnets row, and say "from SPY" beside the chip.` } },
  { tab: "Outlook", card: "Expiries", file: "client/src/components/outlook/OutlookCards.tsx", marker: `e.maxPain != null && e.oi > 0 ? px(e.maxPain)`, set: "expiryMap", calc: "max-pain-expiry", shown: "Max pain", status: "open",
    open: { why: `A per-expiry max pain under the name the Chart banner uses for a 45-day pooled one. The Outlook cards are being edited on feat/outlook-redo.`, change: `Head the column levelCalcName("max-pain-expiry"); the Chart banner keeps "Max pain" with its 45-day chip.` } },
  { tab: "Trade Desk", card: "Gamma fields", file: "client/src/components/TradeDesk.tsx", marker: `<FieldRow label="Put Wall">`, set: "month45", window: "SPY, the desk snapshot", calc: "put-side-below", shown: "Put wall", status: "open",
    open: { why: `The Chart banner's SPY number under another name, and its tooltip tags it FLOOR. The Trade Desk is being edited on feat/signals-review-items.`, change: `Label the two rows levelCalcName("call-side-above") and levelCalcName("put-side-below"), drop "FLOOR" from the tooltip and add <LevelSetChip set="month45">.` } },
  { tab: "Heatseeker", card: "Killbox", file: "client/src/components/Killbox.tsx", marker: "`Call wall ${levels?.callWall", set: "expiryMap", calc: "map-calming-above", shown: "Call wall", status: "open",
    open: { why: `The largest positive strike at or above the price and the most negative at or below (server/routes.ts, /api/killbox/forward): the map header's pair under the trade's names.`, change: `Use levelCalcName("map-calming-above") and levelCalcName("map-swing-below") in the header and the AI read, with <LevelSetChip set="expiryMap">.` } },
  { tab: "Chart", card: "Pivot magnets, stacked tier", file: "client/src/components/TickerOutlookCard.tsx", marker: `l.tier === "magnet" ? "magnet" : "key level"`, set: "month45", calc: "stacked-readings", shown: "Magnet", status: "open",
    open: { why: `"Magnet" here is three or more readings landing together, not the close magnet (the pin level). ${CHART_BLOCKED}`, change: `Tag the tier levelCalcName("stacked-readings") and rename the glossary's MAGNET entry to match.` } },
  { tab: "Alerts", card: "Level alerts", file: "shared/levelAlertWords.ts", marker: `key: "ceiling", name: "Ceiling"`, set: "session", calc: "net-calming-above", shown: "Ceiling", status: "agrees" },
  { tab: "Alerts", card: "Level alerts", file: "shared/levelAlertWords.ts", marker: `key: "magnet", name: "Magnet"`, set: "session", calc: "pin-near-price", shown: "Magnet", status: "open",
    open: { why: `The pin level under "Magnet", as on Into the close.`, change: `Name it levelCalcName("pin-near-price") with "(the close magnet)" in its source line.` } },
  { tab: "Alerts", card: "Level alerts", file: "shared/levelAlertWords.ts", marker: `key: "putWall", name: "Put wall"`, set: "session", calc: "strongest-swing", shown: "Put wall", status: "open",
    open: { why: `The strongest strike on either side of the price, a different pick from every other "put wall" on the desk.`, change: `Name the pair levelCalcName("strongest-calming") and levelCalcName("strongest-swing").` } },
  { tab: "Workspace", card: "0DTE Greek map, saved levels", file: "shared/levelPlainName.ts", marker: `pin: "Pin" }`, set: "expiryMap", calc: "saved-pin", shown: "Pin", status: "open",
    open: { why: `"Pin 1" to "Pin 3" are saved levels, drawn beside the "PIN band" and two tabs from the "Pin level": three different things on one word. The owner asked for "pin" here (R-W12), so the name is his decision.`, change: `Set BASE.pin to levelCalcName("saved-pin") in plainLevelNames.` } },
  // Chart: the ticker's own chain, every expiry within 45 days (server/gammaProfile.ts), served by /api/gamma-levels.
  { tab: "Chart", card: "Level banner", file: "shared/chartBannerWords.ts", marker: `callWall: { label: "Ceiling"`, set: "month45", calc: "call-side-above", shown: "Ceiling", status: "open",
    open: { why: `A call-side count carries the word "ceiling". The banner now carries the 45-day set chip, so the basis is named beside it. ${CHART_BLOCKED}`, change: `Set CHART_LEVEL_WORDS.callWall.label to levelCalcName("call-side-above") and putWall.label to levelCalcName("put-side-below"), with the chart's line labels and the horizons card in the same change.` } },
  { tab: "Chart", card: "Level banner", file: "shared/chartBannerWords.ts", marker: `putWall: { label: "Floor"`, set: "month45", calc: "put-side-below", shown: "Floor", status: "open",
    open: { why: `A put-side count carries the word "floor". ${CHART_BLOCKED}`, change: `Set CHART_LEVEL_WORDS.putWall.label to levelCalcName("put-side-below"), in the same change as the call-side row above.` } },
  { tab: "Chart", card: "Level banner", file: "shared/chartBannerWords.ts", marker: `zeroGamma: { label: "Turning point"`, set: "month45", calc: "net-zero", shown: "Turning point", status: "agrees" },
  { tab: "Chart", card: "Level banner", file: "shared/chartBannerWords.ts", marker: `maxPain: { label: "Max pain"`, set: "month45", calc: "max-pain", shown: "Max pain", status: "agrees" },
  { tab: "Chart", card: "Pivot magnets", file: "shared/pivotNames.ts", marker: `return "45-day floor"`, set: "month45", calc: "put-side-below", shown: "45-day floor", status: "open",
    open: { why: `The banner's number under a second name. ${CHART_BLOCKED}`, change: `In shared/pivotNames.ts return levelCalcName("put-side-below") and levelCalcName("call-side-above") for putWall and callWall and drop the "45-day" prefix; the card takes <LevelSetChip set="month45">.` } },
  { tab: "Signals", card: "Scan (look up a ticker)", file: "client/src/components/TickerScanCard.tsx", marker: `label="put wall"`, set: "month45", calc: "put-side-below", shown: "Put wall", status: "open",
    open: { why: `The banner's number under a third name. TickerScanCard.tsx is being edited on feat/signals-review-items (R-S4).`, change: `Use the banner's words (CHART_LEVEL_WORDS) for the three labels and add <LevelSetChip set="month45">, or remove the block with R-S4.` } },
  // Workspace and Heatseeker: one expiry (server/heatseeker.ts), served by /api/heatseeker.
  { tab: "Heatseeker", card: "Map header", file: "client/src/components/Heatseeker.tsx", marker: `>Calming above</DefineLevel>`, set: "expiryMap", calc: "map-calming-above", shown: "Calming above", status: "agrees" },
  { tab: "Heatseeker", card: "Map header", file: "client/src/components/Heatseeker.tsx", marker: `>Swing below</DefineLevel>`, set: "expiryMap", calc: "map-swing-below", shown: "Swing below", status: "agrees" },
  { tab: "Workspace", card: "Level bands", file: "client/src/components/Heatseeker.tsx", marker: `label: "PIN",`, set: "expiryMap", calc: "band-pin", shown: "PIN band", status: "agrees" },
  { tab: "Workspace", card: "Level bands", file: "client/src/components/Heatseeker.tsx", marker: `label: "EXHAUST",`, set: "expiryMap", calc: "band-exhaust", shown: "EXHAUST band", status: "agrees" },
  { tab: "Workspace", card: "Level bands", file: "client/src/components/Heatseeker.tsx", marker: `label: "ACCEL",`, set: "expiryMap", calc: "band-accel", shown: "ACCEL band", status: "agrees" },
  { tab: "Workspace", card: "Level bands", file: "client/src/components/Heatseeker.tsx", marker: `label: "FLIP",`, set: "expiryMap", calc: "band-flip", shown: "FLIP band", status: "agrees" },
  { tab: "Workspace", card: "All levels near price", file: "client/src/components/levels/LevelsNearPrice.tsx", marker: `levelsNearPrice(book)`, set: "session", calc: "net-calming-below", shown: "Floor", status: "agrees" },
  // The exposure maps: up to 12 expiries (server/thermalHeatmap.ts), served by /api/heatmap/thermal.
  { tab: "Workspace", card: "GEX heatmap", file: "shared/tickerHeatmap.ts", marker: `wall(h.levels.putWall, "floor")`, set: "exposureMap", calc: "map-swing-below", shown: "Floor", status: "open",
    open: { why: `The strike with the most negative total is called "floor": the opposite kind of level. The card and shared/tickerHeatmap.ts are being edited on feat/chart-review-items (R-C17), and the name is owner decision R-D7.`, change: `In shared/tickerHeatmap.ts mark the two strikes levelCalcName("map-calming-above") and levelCalcName("map-swing-below") (short forms "calming above", "swing below", as Heatseeker), and add <LevelSetChip set="exposureMap">.` } },
  { tab: "Regime", card: "Exposure map", file: "client/src/components/ThermalHeatmap.tsx", marker: `label: "put wall"`, set: "exposureMap", calc: "map-swing-below", shown: "Put wall", status: "open",
    open: { why: `The GEX heatmap's number under a second name. Pull request #366 restyles this card and is held on R-D7.`, change: `Use the same two names as the row above and add <LevelSetChip set="exposureMap">; #366 must not tag this strike "Floor".` } },
  { tab: "Edge Lab", card: "Key levels", file: "client/src/components/edgelab/EdgeBriefing.tsx", marker: `label="floor below"`, set: "month45", calc: "put-side-below", shown: "Floor below", status: "open",
    open: { why: `A put-side count ("the most put positioning below the price") carries the word "floor". Not on this change's list of tabs.`, change: `Use levelCalcName("put-side-below") and levelCalcName("call-side-above") for the two chips and add <LevelSetChip set="month45">.` } },
];
