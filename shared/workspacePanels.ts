// shared/workspacePanels.ts
//
// The panel contract's data half (docs/HMDI_FRAMEWORK.md section 5.3), shared by the client registry
// (client/src/workspace/registry.tsx adds the lazy component to each entry), the server's body checks
// (server/workspaceBoards.ts, the /api/layout PUT) and the tests. One list: a key missing here cannot be saved.
//
//   key       stable id; the WidgetStack keys are kept so saved stacks still load
//   title     the Anton header text
//   ticker    "board" follows the board ticker and can be pinned; "fixed" keeps its own list; "market" has none
//   chain     reads an option chain for its ticker (counted against MAX_CHAIN_TICKERS per board)
//   min/def   width and height in grid units per screen class (shared/workspaceLayout.ts)
//   priority  auto-arrange order, high first
//   tabs      the fixed tabs whose Customize stack may hold it (empty: Workspace only)
//   home      where the panel lives outside the Workspace (the Customize list says "from <home>")
//   slot      true: the panel's component has not merged yet (HMDI-2); the board draws a labelled slot
import { levelCalcWord } from "./levelPlainName";
import { CLASS_COLS, layoutFor, type ClassSizes, type Item, type Rect, type ScreenClass, type Size, SCREEN_CLASSES, MAX_H, MAX_Y } from "./workspaceLayout";

/** One expiry's three levels, by the one naming table. */
const EXPIRY_LEVELS = `${levelCalcWord("map-calming-above")}, ${levelCalcWord("map-swing-below")} and ${levelCalcWord("max-pain-expiry")}`;

/** The dashboard's tabs, in the desktop strip's order. TickerContext's TabKey is this list. */
export const TAB_KEYS = ["signals", "workspace", "outlook", "chart", "models", "heatseeker", "tradedesk", "regime", "cosmos", "news", "takefive", "edgelab", "crypto"] as const;
export type TabKey = (typeof TAB_KEYS)[number];
export function isTabKey(v: unknown): v is TabKey {
  return typeof v === "string" && (TAB_KEYS as readonly string[]).includes(v);
}

export type TickerMode = "board" | "fixed" | "market";

export interface PanelMeta {
  key: string;
  title: string;
  ticker: TickerMode;
  chain: boolean;
  min: ClassSizes;
  def: ClassSizes;
  priority: number;
  tabs: readonly TabKey[];
  home: string;
  /** One line for the Add panel list (a few words). */
  blurb: string;
  /** The smallest height in px (header included) at which the panel still reads; Fit to screen height never goes
   *  under it, and every default and minimum size is at least this tall at the normal row height. */
  minPx: number;
  slot?: boolean;
}

/** Sizes for every class from the desktop (12-column) sizes and the phone height: tablet halves the width (a panel
 *  7 or more columns wide on desktop takes the tablet's full 6, so a wide table is not squeezed), wide doubles it,
 *  the phone is one column. */
function sizes(minDesk: [number, number], defDesk: [number, number], phoneH: number): { min: ClassSizes; def: ClassSizes } {
  const tab = (w: number) => (w >= 7 ? CLASS_COLS.tablet : Math.min(CLASS_COLS.tablet, Math.max(2, Math.ceil(w / 2))));
  const mk = (d: [number, number], ph: number): ClassSizes => ({
    phone: { w: 1, h: ph },
    tablet: { w: tab(d[0]), h: d[1] },
    desktop: { w: d[0], h: d[1] },
    wide: { w: Math.min(CLASS_COLS.wide, d[0] * 2), h: d[1] },
  });
  return { min: mk(minDesk, Math.max(4, Math.min(phoneH, minDesk[1]))), def: mk(defDesk, phoneH) };
}

const P = (key: string, title: string, ticker: TickerMode, chain: boolean, minD: [number, number], defD: [number, number], phoneH: number, priority: number, tabs: TabKey[], home: string, blurb: string, slot?: boolean): PanelMeta =>
  ({ key, title, ticker, chain, ...sizes(minD, defD, phoneH), priority, tabs, home, blurb, minPx: MIN_PX[key] ?? 200, ...(slot ? { slot: true } : {}) });

/** Readable minimum heights in px, header included (review of #368: at Fit height the charts were empty strips). */
const MIN_PX: Record<string, number> = {
  "price-chart": 300, "gex-heatmap": 440, "greek-map": 320, "options-flow": 280, "ticker-flow": 280, "whale-flow": 280,
  "pc-flow": 280, "flow-alerts": 240, "off-exchange": 220, "game-plan": 280, "levels-near-price": 300, mag7: 200, "thermal-heatmap": 300,
  "regime-panel": 320, "order-flow": 240, "depth-skew-flow": 240, "odte-tracker": 240, "tracked-signals": 240,
  "ml-accuracy": 220, canary: 140,
  // The Outlook cards: the header's two chip rows; the picture (300 px) with its sentence and title; a list card's
  // chips and its Details line.
  "outlook-header": 150, "outlook-chart": 440, "outlook-stretch": 200, "outlook-levels": 200, "outlook-expiries": 200, "outlook-windows": 160,
  // The Chart tab's cards: the chart's header and switches over a chart; Active Flow's first two cards; the insider
  // card's headline and rows; the wider market's closed row; the One ticker bar and read.
  "chart-price": 440, "chart-active-flow": 420, "chart-insiders": 300, "chart-market": 120, "chart-ticker": 420, "ticker-scan": 120,
  // The Models tab's cards: the lead banner's headline and read line; the opening re-read's tiles; the Game plan's
  // tiles, lines and ladders; the model view's header, reads and chart (with its own control bar off the tab); the
  // scorecard's rows; the engine's ranges; a closed section's toggle and its first panel.
  "models-lead": 180, "models-opening": 240, "models-game-plan": 280, "models-view": 480, "models-scorecard": 240, "models-weekly-record": 200,
  "models-engine": 200, "models-record": 140, "models-longer": 140, "models-chain-audit": 120, "models-cone": 200, "models-ml-lab": 200,
  // The Models week board: a title, a few rows of figures and the Details toggle; the day cards stack five high on a phone.
  "models-week-vix": 160, "models-week-trend": 200, "models-week-levels": 220, "models-week-range": 200, "models-week-expiries": 240,
  "models-week-dayodds": 200, "models-week-days": 260,
  // The Models horizon boards: as the week board's cards; the periods card stacks its steps on a phone.
  "models-today-trend": 200, "models-today-levels": 220, "models-today-range": 200, "models-today-expiries": 240, "models-today-events": 200, "models-today-strip": 160, "models-today-periods": 260,
  "models-month-trend": 200, "models-month-levels": 220, "models-month-range": 200, "models-month-expiries": 240, "models-month-events": 200, "models-month-strip": 160, "models-month-periods": 260,
  "models-quarter-trend": 200, "models-quarter-levels": 220, "models-quarter-range": 200, "models-quarter-expiries": 240, "models-quarter-events": 200, "models-quarter-strip": 160, "models-quarter-periods": 260,
  // HMDI-2 panels: the panel header, the chips, the two net figures, a 150 px chart, the legend, the summary line and
  // Details; the Contract chart holds a picker, its controls, a 140 px price pane and the 140 px volume pane.
  // The Heatseeker tab's cards: the header's price, level tiles and totals; the heatmap's header row and eight strikes;
  // a ladder's first bands; the profile's 300 px chart with its title and Details; the zones' first row; the path's read
  // and chart.
  "heat-header": 300, "heat-grid": 360, "heat-odds": 280, "heat-bands": 200, "heat-profile": 440, "heat-sticky": 300, "odte-forward": 360,
  // The Trade Desk tab's cards: the close card's headline, number and band; the board's two cases and first rows; the
  // playbook's headline, levels and scenarios; two 240 px charts with their headers (one for the VIX); the gamma map's
  // tiles and curve; a rule book's or a log's first rows; the level record's sentence; the 0DTE map's strikes; the
  // chart-levels form and first rows; the release tiles; the regime read's three rows; the edge tables; the sizer's form.
  "desk-close": 180, "desk-board": 320, "desk-playbook": 360, "desk-intraday": 440, "desk-vix": 360, "desk-gamma": 400,
  "desk-protocols": 280, "desk-level-record": 140, "desk-setups": 280, "desk-odte-map": 360, "desk-chart-levels": 240,
  "desk-events": 280, "desk-regime-ahead": 240, "desk-edge": 300, "desk-sizer": 320,
  "net-premium": 400, "flow-tide": 400, "mag7-flow": 400, "contract-chart": 620, watchlist: 260,
  // Structures: the title, the chips and one structure card (header, two legs, net, delta, open interest).
  "flow-structures": 320,
  // Big orders: the coverage line, the DTE filter and two rows.
  "flow-big-orders": 340,
  // Long-dated positions: the note, the filter and three rows.
  "flow-long-dated": 340,
  // Flow summary (R-W9): six tiles in a row (two rows on a tablet), the closing line and Details.
  "flow-summary": 230,
};

export const PANELS: readonly PanelMeta[] = [
  // The WidgetStack panels (Signals and Regime Customize): keys and labels unchanged, so saved stacks still load.
  P("whale-flow", "Whale Flow", "market", false, [4, 6], [8, 12], 14, 60, ["signals"], "Signals", "largest option trades, tracked"),
  P("tracked-signals", "Tracked Signals", "market", false, [4, 6], [6, 10], 12, 40, ["signals"], "Signals", "signals followed to their close"),
  P("pc-flow", "Put/Call Flow", "market", false, [7, 6], [8, 12], 14, 50, ["signals"], "Signals", "SPY, QQQ and IWM call and put volume"),
  P("mag7", "Mag 7 Basket", "market", false, [12, 5], [12, 5], 10, 55, ["chart"], "Chart", "the seven largest names, one line each"),
  P("canary", "Canary Strip", "market", false, [4, 3], [12, 4], 6, 30, ["regime"], "Regime", "early-warning groups"),
  P("thermal-heatmap", "Thermal Gamma Map", "market", false, [6, 8], [6, 12], 14, 30, ["regime"], "Regime", "calls and puts per strike and expiry"),
  P("order-flow", "Order Flow", "market", false, [4, 6], [6, 8], 10, 25, ["regime", "tradedesk"], "Regime", "signed volume through the day"),
  P("regime-panel", "Regime Engine", "market", false, [6, 8], [12, 14], 16, 35, ["regime"], "Regime", "what kind of market this is"),
  P("depth-skew-flow", "Depth \u00b7 Skew \u00b7 Flow", "market", false, [4, 6], [6, 10], 12, 25, ["heatseeker"], "Heatseeker", "book depth, skew and flow"),
  P("odte-tracker", "Live 0DTE tracker", "market", false, [4, 6], [6, 10], 12, 45, ["heatseeker"], "Heatseeker", "same-day contracts as they trade"),
  P("ml-accuracy", "ML Scorecard", "market", false, [4, 5], [6, 8], 10, 20, ["models"], "Models", "the model's graded record"),
  // The Outlook tab's cards (HMDI-3): split from the one Outlook component, ids unchanged (the card ids on the tab).
  // They read the S&P 500 index ($SPX) on its own, not the board ticker ("market"), through the shared queries.
  P("outlook-header", "Outlook header", "market", false, [4, 4], [12, 4], 5, 45, ["outlook"], "Outlook", "the S&P 500 price and the chain's state"),
  P("outlook-chart", "Price and time", "market", false, [6, 10], [12, 11], 18, 50, ["outlook"], "Outlook", "implied range to each expiry, nearest levels"),
  P("outlook-stretch", "Stretch check", "market", false, [4, 5], [12, 5], 9, 30, ["outlook"], "Outlook", "washout, VIX curve and expiry week, with past cases"),
  P("outlook-levels", "Every mapped level", "market", false, [4, 5], [6, 8], 8, 35, ["outlook"], "Outlook", "every mapped level, highest first"),
  P("outlook-expiries", "Option expiries ahead", "market", false, [4, 5], [6, 8], 8, 35, ["outlook"], "Outlook", "each expiry's open interest and max pain"),
  P("outlook-windows", "Windows ahead", "market", false, [4, 4], [12, 6], 8, 30, ["outlook"], "Outlook", "dated windows with events and ranges"),
  // The Chart tab's cards (HMDI-3 part 2): split from the one ChartPanel and TickerDesk, ids unchanged on the tab. On
  // the Chart tab they show the chart's ticker; on a Workspace board, the board's ("board"). The watchlist rail, Net
  // premium and the Contract chart are the HMDI-2 panels below, now offered on the Chart tab too.
  P("chart-price", "Chart with overlays", "board", true, [6, 10], [8, 14], 16, 88, ["chart"], "Chart", "candles, levels, flow and off-exchange marks"),
  P("chart-active-flow", "Active flow", "board", false, [6, 10], [8, 16], 18, 72, ["chart"], "Chart", "latest whale alerts, whales and spreads open, dark pool levels"),
  P("chart-insiders", "Insider filings", "board", false, [4, 8], [6, 12], 14, 40, ["chart"], "Chart", "SEC Form 4 trades for one ticker"),
  P("chart-market", "The wider market", "market", false, [6, 4], [12, 6], 6, 30, ["chart"], "Chart", "the seven largest names, put/call flow, signed volume"),
  // The ticker box (owner review, December 20, 2026, R-S4): it shows a ticker on the chart, so it is a Chart card, first
  // in the tab's stack. It reads the symbol typed into it, not the board's ticker.
  P("ticker-scan", "Look up a ticker", "market", false, [4, 3], [6, 5], 6, 86, ["chart"], "Chart", "show a ticker on the chart, or scan it"),
  P("chart-ticker", "One ticker", "board", true, [6, 10], [8, 16], 18, 55, ["chart"], "Chart", "the read, volume areas and five full workups"),
  // The Models tab's cards (HMDI-3 part 3): split from the one ModelsPanel, in the tab's order. The model covers the
  // S&P 500 only (SPX, and SPY on the model view), so none follows a board ticker ("market"), and none reads an option
  // chain of its own for a ticker: the server builds the model, the plan and the re-read (chain: false). On a board
  // each says so in a line. The Game plan here follows the tab's view; the Workspace's "game-plan" stays the Today one.
  P("models-lead", "Nearest level", "market", false, [4, 4], [6, 5], 6, 60, ["models"], "Models", "the level nearest the price, and the next one"),
  P("models-opening", "Opening re-read", "market", false, [4, 5], [6, 8], 9, 50, ["models"], "Models", "the 0DTE levels read again after the open"),
  P("models-game-plan", "Game plan", "market", false, [4, 6], [6, 9], 12, 65, ["models"], "Models", "Hold line, ceiling, floor, odds and ladders"),
  P("models-view", "Batcave model", "market", false, [6, 10], [12, 16], 18, 70, ["models"], "Models", "the model's chart, levels, paths and odds"),
  P("models-scorecard", "Plans vs outcome", "market", false, [4, 5], [6, 9], 11, 40, ["models"], "Models", "past plans graded against the session"),
  P("models-weekly-record", "Weekly record", "market", false, [4, 5], [6, 8], 9, 35, ["models"], "Models", "every tab's saved levels and ranges, week by week"),
  P("models-engine", "Physics engine", "market", false, [4, 5], [6, 8], 10, 25, ["models"], "Models", "the physics engine, in testing"),
  P("models-record", "Model record", "market", false, [4, 4], [6, 10], 10, 20, ["models"], "Models", "the backtest and the accuracy history"),
  P("models-longer", "Longer range", "market", false, [4, 4], [6, 10], 10, 20, ["models"], "Models", "the monthly and quarterly pivot levels"),
  // Off the Models tab's default layout (owner review, Sunday, December 20, 2026, R-M4 and R-M6), under Customize, Add.
  P("models-cone", "Multi-day forward cone", "market", false, [4, 6], [6, 10], 12, 10, ["models"], "Models", "a 10-session range from volatility"),
  P("models-ml-lab", "ML lab", "market", false, [4, 6], [6, 10], 12, 5, ["models"], "Models", "the ML lab, when its service runs"),
  P("models-chain-audit", "Full chain audit", "market", false, [6, 4], [12, 10], 8, 15, ["models"], "Models", "exposure by strike, skew and term tables"),
  // The Models week board (shared/weekBoard.ts): the cards beside and under the model on the Week view, assembled by
  // the server from what the desk already computes (/api/models/week-board; chain: false, no chain of their own). On
  // the Models tab they draw on the Week view only; on a board each shows the week and says it covers SPX.
  P("models-week-vix", "VIX strip", "market", false, [3, 4], [4, 5], 7, 30, ["models"], "Models", "the VIX's last 30 daily closes"),
  P("models-week-trend", "Trend by timeframe", "market", false, [3, 5], [4, 6], 7, 45, ["models"], "Models", "week, day, 60 and 15 minutes: up or down, with its line"),
  P("models-week-levels", "Week levels and odds", "market", false, [3, 5], [4, 6], 8, 50, ["models"], "Models", "the week's levels with option-priced odds of the close"),
  P("models-week-range", "Week range", "market", false, [3, 5], [4, 5], 7, 45, ["models"], "Models", "where 50%, 75% and 90% of closes are priced"),
  P("models-week-expiries", "This week's expiries", "market", false, [4, 6], [5, 7], 9, 45, ["models"], "Models", `${EXPIRY_LEVELS} for each day`),
  P("models-week-dayodds", "Low and high day odds", "market", false, [3, 5], [4, 6], 8, 35, ["models"], "Models", "which weekday held past weeks' low and high, with n"),
  P("models-week-days", "Day by day", "market", false, [6, 6], [12, 7], 24, 40, ["models"], "Models", "one card per weekday: events, priced range, levels"),
  // The Models horizon boards (shared/horizonBoard.ts): the 0DTE, Month and 3 Months views' cards, assembled by the server
  // from what the desk already computes (/api/models/horizon-board; chain: false). On the tab each draws on its own view.
  P("models-today-trend", "0DTE intraday trend", "market", false, [3, 5], [4, 6], 7, 45, ["models"], "Models", "the price against 60, 15 and 5-minute lines and the day pivot"),
  P("models-today-levels", "0DTE levels and odds", "market", false, [3, 5], [4, 6], 8, 50, ["models"], "Models", "today's levels with option-priced odds of today's close"),
  P("models-today-range", "0DTE priced range", "market", false, [3, 5], [4, 5], 7, 45, ["models"], "Models", "where 50%, 75% and 90% of today's close is priced"),
  P("models-today-expiries", "0DTE expiry levels", "market", false, [4, 6], [5, 7], 9, 45, ["models"], "Models", `today's expiry: ${EXPIRY_LEVELS}`),
  P("models-today-events", "0DTE events", "market", false, [3, 5], [4, 6], 8, 45, ["models"], "Models", "today's scheduled releases, Eastern times"),
  P("models-today-strip", "0DTE VIX and VIX1D", "market", false, [3, 4], [4, 5], 7, 30, ["models"], "Models", "VIX daily closes and today's VIX1D"),
  P("models-today-periods", "0DTE path to the close", "market", false, [6, 6], [12, 7], 24, 40, ["models"], "Models", "the session hour by hour: above, chop zone, below"),
  P("models-month-trend", "Month trend", "market", false, [3, 5], [4, 6], 7, 45, ["models"], "Models", "the price against month, week, day pivots and 60-minute line"),
  P("models-month-levels", "Month levels and odds", "market", false, [3, 5], [4, 6], 8, 50, ["models"], "Models", "the month's levels with odds of its expiry's close"),
  P("models-month-range", "Month range", "market", false, [3, 5], [4, 5], 7, 45, ["models"], "Models", "where 50%, 75% and 90% of the month's close is priced"),
  P("models-month-expiries", "Month expiries", "market", false, [4, 6], [5, 7], 9, 45, ["models"], "Models", "each week's last expiry: its levels and max pain"),
  P("models-month-events", "Month events", "market", false, [3, 5], [4, 6], 8, 45, ["models"], "Models", "the month's releases, expiries and earnings"),
  P("models-month-strip", "Month VIX strip", "market", false, [3, 4], [4, 5], 7, 30, ["models"], "Models", "VIX daily closes over the last 30 sessions"),
  P("models-month-periods", "Month week by week", "market", false, [6, 6], [12, 7], 24, 40, ["models"], "Models", "each week to its expiry: above, chop zone, below"),
  P("models-quarter-trend", "3-month trend", "market", false, [3, 5], [4, 6], 7, 45, ["models"], "Models", "the price against the month, week and day pivots"),
  P("models-quarter-levels", "3-month levels and odds", "market", false, [3, 5], [4, 6], 8, 50, ["models"], "Models", "the 3 months' levels with odds of their last close"),
  P("models-quarter-range", "3-month range", "market", false, [3, 5], [4, 5], 7, 45, ["models"], "Models", "where 50%, 75% and 90% of the 3-month close is priced"),
  P("models-quarter-expiries", "3-month expiries", "market", false, [4, 6], [5, 7], 9, 45, ["models"], "Models", "each monthly expiry: its levels and max pain"),
  P("models-quarter-events", "3-month events", "market", false, [3, 5], [4, 6], 8, 45, ["models"], "Models", "the major releases and expiries: Fed, CPI, jobs, quad witching"),
  P("models-quarter-strip", "Years context strip", "market", false, [3, 4], [4, 5], 7, 30, ["models"], "Models", "years of closes: sideways stretches and legs"),
  P("models-quarter-periods", "3-month month by month", "market", false, [6, 6], [12, 7], 24, 40, ["models"], "Models", "each month to its expiry: above, chop zone, below"),
  // The Heatseeker tab's cards (HMDI-3 part 4): split from the one Heatseeker view, with Depth · Skew · Flow and the
  // tracker above (keys unchanged). On the tab they follow its ticker and expiry picks; on a board the map cards show
  // the board ticker's nearest expiry ("board") and each reads that ticker's option chain (chain: true), two on one
  // ticker through one request. The path to the close is built by the server for the S&P 500 index only ("market").
  P("heat-header", "Map header", "board", true, [4, 6], [6, 8], 9, 68, ["heatseeker"], "Heatseeker", "the price, three levels and four net totals"),
  P("heat-grid", "Greek heatmap", "board", true, [6, 8], [12, 12], 14, 66, ["heatseeker"], "Heatseeker", "GEX, DEX, Vanna and Charm for every strike"),
  P("heat-odds", "Level odds", "market", false, [4, 6], [6, 10], 11, 40, ["heatseeker"], "Heatseeker", "each level's distance, touch odds and record, S&P 500"),
  P("heat-bands", "Level bands", "board", true, [4, 5], [6, 8], 9, 35, ["heatseeker"], "Heatseeker", "weighted centres of gamma, volume and open interest"),
  P("heat-profile", "Greek profile", "board", true, [6, 9], [12, 10], 11, 30, ["heatseeker"], "Heatseeker", "exposure curves across strikes"),
  P("heat-sticky", "Sticky zones", "board", true, [4, 6], [12, 8], 10, 30, ["heatseeker"], "Heatseeker", "the five strikes with the highest scores"),
  P("odte-forward", "Path to the close", "market", false, [6, 8], [12, 12], 14, 45, ["heatseeker"], "Heatseeker", "the 0DTE range to the close, S&P 500"),
  // The Trade Desk tab's cards (HMDI-3 part 5): split from the one TradeDesk view, in the tab's order, with Order
  // Flow above (key unchanged). None follows a board ticker ("market"), because none takes one on the tab: the level
  // board has its own list (SPX, SPY, QQQ, the VIX, index futures); the intraday feed is SPX, SPY and the VIX; the
  // rule book, the records, the setup log, the regime read and the 0DTE cards are built by the server for the S&P 500
  // index; the edge record and the sizer read no ticker at all. So none reads an option chain of its own for a board
  // ticker (chain: false): what the server reads for the index does not grow with the tickers on a board, which is
  // what the 8-chain budget counts. On a board each says what it covers in a line.
  P("desk-close", "Into the close", "market", false, [4, 4], [6, 6], 6, 58, ["tradedesk"], "Trade Desk", `the ${levelCalcWord("pin-near-price")} and the priced band, S&P 500`),
  P("desk-board", "Level board", "market", false, [4, 7], [12, 10], 12, 62, ["tradedesk"], "Trade Desk", "two cases and the nearest levels by ticker"),
  P("desk-playbook", "Playbook and squeeze", "market", false, [6, 8], [12, 12], 16, 40, ["tradedesk"], "Trade Desk", "the model's scenarios and the squeeze tally"),
  P("desk-intraday", "Intraday charts", "market", false, [6, 9], [12, 14], 18, 42, ["tradedesk"], "Trade Desk", "S&P 500 and SPY through the day, with pivots"),
  P("desk-vix", "VIX chart", "market", false, [6, 8], [12, 10], 12, 28, ["tradedesk"], "Trade Desk", "the VIX through the day, with pivots"),
  P("desk-gamma", "Gamma map", "market", false, [6, 8], [12, 14], 16, 36, ["tradedesk"], "Trade Desk", "dealer hedge zones on the SPY chain"),
  P("desk-protocols", "Protocols", "market", false, [4, 6], [6, 10], 12, 30, ["tradedesk"], "Trade Desk", "the if-then rule book and its record"),
  P("desk-level-record", "Level record", "market", false, [4, 4], [6, 6], 6, 22, ["tradedesk"], "Trade Desk", "what the index did at each kind of level"),
  P("desk-setups", "Setup log", "market", false, [4, 6], [6, 10], 12, 22, ["tradedesk"], "Trade Desk", "the rule book, the log and its graded summary"),
  P("desk-odte-map", "0DTE map", "market", false, [6, 8], [12, 12], 14, 48, ["tradedesk"], "Trade Desk", "the day's option map by strike, S&P 500"),
  P("desk-chart-levels", "Your chart levels", "market", false, [4, 6], [6, 8], 10, 26, ["tradedesk"], "Trade Desk", "your own levels against the option map"),
  P("desk-events", "Release replay", "market", false, [6, 6], [12, 10], 12, 18, ["tradedesk"], "Trade Desk", "past scheduled releases against the record"),
  P("desk-regime-ahead", "Regime now", "market", false, [4, 6], [6, 8], 10, 24, ["tradedesk"], "Trade Desk", "the regime read and what drives it"),
  P("desk-edge", "Edge loop", "market", false, [6, 7], [12, 12], 14, 16, ["tradedesk"], "Trade Desk", "the graded record of alerts and regime calls"),
  P("desk-sizer", "Position sizer", "market", false, [4, 7], [6, 10], 14, 14, ["tradedesk"], "Trade Desk", "risk math on your own inputs"),
  // Workspace panels built from components already on main.
  P("price-chart", "Price chart", "board", true, [4, 6], [7, 9], 11, 90, [], "Chart", "candles with the option levels and level bands"),
  P("gex-heatmap", "GEX heat map", "board", true, [3, 9], [5, 9], 12, 85, [], "Chart", "dealer gamma by strike and expiry"),
  P("greek-map", "0DTE Greek map", "board", true, [6, 8], [12, 18], 16, 70, [], "Heatseeker", "strikes by Greeks for one expiry"),
  P("game-plan", "Game plan, 0DTE", "market", false, [4, 6], [5, 9], 12, 95, [], "Models", "the S&P 500 plan for today"),
  // The level book's list (R-W15): it reads no chain of its own, only the reads the other tabs' routes already make.
  P("levels-near-price", "0DTE plan board", "market", false, [4, 7], [12, 13], 13, 90, [], "Models", "S&P 500 levels, bands, off-exchange and VIX on one ladder"),
  P("options-flow", "Options flow", "board", true, [8, 6], [8, 12], 14, 80, [], "Chart", "unusual contracts, sortable"),
  P("ticker-flow", "Unusual activity rows", "board", true, [4, 6], [6, 12], 14, 60, [], "Chart", "volume past open interest, largest first"),
  P("flow-alerts", "Flow alerts", "board", true, [7, 5], [7, 9], 10, 65, [], "Signals", "alerts from the chain reads"),
  P("off-exchange", "Off-exchange levels", "board", false, [3, 5], [4, 8], 9, 50, [], "Chart", "sampled dark pool prices"),
  // HMDI-2 panels (client/src/components/panels/). Net premium and the Contract chart read the stored contract
  // record, not a chain of their own, so they do not count against the board's chain budget (chain: false).
  // Rows are 40 px with 12 px gaps: 8 rows are 404 px, 13 rows 664 px; phone heights hold the whole face.
  P("net-premium", "Net premium", "board", false, [3, 8], [6, 10], 11, 75, ["chart"], "Chart", "net call and put premium through the day"),
  P("flow-tide", "Flow Tide", "market", false, [3, 8], [6, 10], 11, 70, [], "Signals", "market-wide net call and put premium"),
  // The Mag 7's own flow (owner review, Dec 20, 2026, R-W10): the Mag 7 board showed the index set's put/call flow.
  P("mag7-flow", "Mag 7 flow", "market", false, [3, 8], [6, 10], 11, 66, [], "Signals", "net call and put premium of the seven largest stocks, summed and by name"),
  P("contract-chart", "Contract chart", "board", false, [4, 13], [6, 15], 15, 60, ["chart"], "Chart", "one contract at ask, at bid and between"),
  P("watchlist", "Watchlist", "fixed", false, [2, 6], [3, 9], 10, 40, ["chart"], "Chart", "symbols with last price and change"),
  // Structures (shared/structures.ts): two-leg structures inferred from the stored chain reads and five-minute steps,
  // the same reader as Active Flow. It reads the stored record and the posted open interest, never an option chain of
  // its own (chain: false), so it does not count against the board's chain budget.
  P("flow-structures", "Structures", "board", false, [4, 8], [6, 12], 16, 58, [], "Chart", "spreads, straddles and rolls, inferred, with a tier"),
  // Big orders (shared/bigOrders.ts): unusual option activity on every expiry of every ticker the server's scanner
  // reads, ranked by premium. A market panel (it lists every ticker; a ticker typed in is read now). The scanner reads
  // the chains on its own request budget, so the panel reads no chain of its own (chain: false).
  P("flow-big-orders", "Big orders", "market", false, [4, 8], [6, 12], 16, 64, [], "Signals", "large option orders on every expiry, every ticker scanned"),
  // Long-dated positions (shared/longFlow.ts; owner review, Dec 20, 2026, R-S6): what Big orders finds 60 days or more
  // out, kept until it expires. It reads the stored record (chain: false). Also a card on the Signals tab.
  P("flow-long-dated", "Long-dated positions", "market", false, [4, 8], [6, 12], 16, 63, ["signals"], "Signals", "big orders months to years out, followed day to day"),
  // Flow summary (shared/flowSummary.ts; owner review, Dec 20, 2026, R-W9): a map of the flow kinds the terminal reads
  // for the board ticker, each with its count and a jump to its panel. It reads the stored records the other flow
  // panels read (the same requests, shared), never an option chain of its own (chain: false).
  P("flow-summary", "Flow summary", "board", false, [5, 5], [12, 5], 10, 78, [], "Chart", "every kind of flow for the ticker, with where to find each"),
];

/**
 * Keys retired from the registry. "mag7-net-premium" was the Mag 7 premium preset's one slot until Net premium
 * merged (HMDI-2): a saved Mag 7 premium board that still holds it takes the preset's full form (the seven Net
 * premium panels and Flow Tide, same board id, name and ticker); on any other board it is dropped.
 */
export const RETIRED_KEYS: readonly string[] = ["mag7-net-premium"];
/** The Flow preset before R-W6 (owner review 2026-12-20), by panel id: key, desktop x, y, w, h, and the phone stack's
 *  y and h (options flow, net premium, off-exchange, contract chart, flow alerts, at their phone heights then). */
const FLOW_BEFORE_RW6: Readonly<Record<string, [string, number, number, number, number, number, number]>> = {
  "f-1": ["options-flow", 0, 0, 8, 12, 0, 14], "f-2": ["off-exchange", 8, 0, 4, 12, 25, 9], "f-3": ["flow-alerts", 0, 12, 7, 10, 49, 10],
  "f-4": ["net-premium", 7, 12, 5, 10, 14, 11], "f-5": ["contract-chart", 0, 22, 12, 15, 34, 15],
};
/** The Flow preset after R-W6 and before the Flow summary (R-W9): the seven panels as that preset set them out. */
const FLOW_BEFORE_RW9: readonly PresetPanel[] = [
  { key: "options-flow", desktop: [0, 23, 12, 8], tablet: [0, 48, 6, 8], phone: 5 },
  { key: "off-exchange", desktop: [8, 0, 4, 5], tablet: [0, 16, 3, 10], phone: 2 },
  { key: "flow-alerts", desktop: [0, 16, 7, 7], tablet: [0, 26, 6, 7], phone: 3 },
  { key: "net-premium", desktop: [8, 5, 4, 11], tablet: [3, 16, 3, 10], phone: 1 },
  { key: "contract-chart", desktop: [0, 31, 12, 15], tablet: [3, 33, 3, 15], phone: 6 },
  { key: "chart-active-flow", desktop: [0, 0, 8, 16], tablet: [0, 0, 6, 16], phone: 0 },
  { key: "ticker-flow", desktop: [7, 16, 5, 7], tablet: [0, 33, 3, 15], phone: 4 },
];
const sameRect = (r: Rect | undefined, x: number, y: number, w: number, h: number) => !!r && r.x === x && r.y === y && r.w === w && r.h === h;
/** True when a saved Flow board is the preset as it was before R-W6, never edited: the same five panels, unpinned, at
 *  the same desktop places and the same phone stack, with nothing arranged on tablet or wide, and (when given) the
 *  preset's own name and ticker (a board saved once when the server was new). */
function isUntouchedOldFlow(list: readonly BoardPanel[], board?: { name?: string; ticker?: string }): boolean {
  if (list.length !== 5 || new Set(list.map((p) => p.id)).size !== 5) return false;
  if (board && ((board.name != null && board.name !== "Flow") || (board.ticker != null && board.ticker !== "SPY"))) return false;
  return list.every((p) => {
    const want = FLOW_BEFORE_RW6[p.id];
    if (!want || p.key !== want[0] || p.pin || !p.pos) return false;
    if (p.pos.tablet || p.pos.wide) return false;
    return sameRect(p.pos.desktop, want[1], want[2], want[3], want[4]) && sameRect(p.pos.phone, 0, want[5], 1, want[6]);
  });
}
const rectEq = (a: Rect | undefined, b: Rect | undefined) => !!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
/** True when a saved board is `want` exactly as a preset set it out: the same panels in the same places on desktop and
 *  phone, unpinned beyond the preset's own pins, no view chosen, nothing arranged on wide, and on tablet either
 *  nothing saved (a board from before presets had a tablet form) or the preset's own places. */
function isUntouched(list: readonly BoardPanel[], want: readonly BoardPanel[]): boolean {
  if (list.length !== want.length) return false;
  return want.every((w) => {
    const p = list.find((x) => x.id === w.id);
    if (!p || p.key !== w.key || (p.pin ?? null) !== (w.pin ?? null) || p.view || !p.pos || p.pos.wide) return false;
    if (p.pos.tablet && !rectEq(p.pos.tablet, w.pos.tablet)) return false;
    return rectEq(p.pos.desktop, w.pos.desktop) && rectEq(p.pos.phone, w.pos.phone);
  });
}
/**
 * A preset board saved before presets had a tablet form (review of #380: "boards already saved get no tablet layout"):
 * it takes the preset's tablet places only when it is still the preset untouched: no panel has a tablet place, the
 * panels are the preset's (same ids, keys and pins), every desktop place equals the preset's, and (when given) the
 * board's name and ticker are the preset's. A board the reader arranged, renamed or re-tickered is returned as it is:
 * its tablet layout is built from its own desktop arrangement, as before (review of #392). Never overwrites a place.
 */
function withPresetTablet(preset: string | null, list: BoardPanel[], board?: { name?: string; ticker?: string }): BoardPanel[] {
  if (!preset || !list.length || list.some((p) => p.pos?.tablet)) return list;
  const b = presetBoard(preset);
  const want = b?.panels;
  if (!b || !want || want.length !== list.length || !want.every((w) => w.pos.tablet)) return list;
  if (board && ((board.name != null && board.name !== b.name) || (board.ticker != null && board.ticker !== b.ticker))) return list;
  const byId = new Map(want.map((w) => [w.id, w]));
  if (!list.every((p) => { const w = byId.get(p.id); return !!w && w.key === p.key && (w.pin ?? null) === (p.pin ?? null) && rectEq(p.pos?.desktop, w.pos.desktop); })) return list;
  return list.map((p) => ({ ...p, pos: { ...p.pos, tablet: { ...byId.get(p.id)!.pos.tablet! } } }));
}
/** A saved board's panels brought up to date. `board` (its name and ticker) lets the Flow upgrade see a renamed or
 *  re-tickered board as changed. */
export function upgradeSavedPanels(preset: string | null, panels: readonly BoardPanel[], board?: { name?: string; ticker?: string }): BoardPanel[] {
  return withPresetTablet(preset, upgradeSavedKeys(preset, panels, board), board);
}
function upgradeSavedKeys(preset: string | null, panels: readonly BoardPanel[], board?: { name?: string; ticker?: string }): BoardPanel[] {
  let list = Array.isArray(panels) ? panels.filter((p) => p && typeof p === "object") : [];
  // A saved Mag 7 premium board: its put/call panel (SPY, QQQ, IWM) becomes the Mag 7's own flow, in the same place
  // (owner review, Dec 20, 2026, R-W10). Any other board keeps what it has.
  if (preset === "mag7-premium" && list.some((p) => p.key === "pc-flow")) list = list.map((p) => (p.key === "pc-flow" ? { ...p, key: "mag7-flow" } : p));
  // A Flow board still as first saved takes the filled layout (R-W6); one the reader has changed is left as it is.
  if (preset === "flow" && isUntouchedOldFlow(list, board)) return presetBoard("flow")!.panels;
  // The same for a Flow board still exactly as the preset set it out after R-W6: it takes the Flow summary (R-W9).
  if (preset === "flow" && (!board || ((board.name == null || board.name === "Flow") && (board.ticker == null || board.ticker === "SPY"))) && isUntouched(list, boardPanelsOf("flow", FLOW_BEFORE_RW9))) return presetBoard("flow")!.panels;
  if (!list.some((p) => RETIRED_KEYS.includes(p.key))) return list.slice();
  if (preset === "mag7-premium") return presetBoard("mag7-premium")!.panels;
  return list.filter((p) => !RETIRED_KEYS.includes(p.key));
}

const BY_KEY = new Map(PANELS.map((p) => [p.key, p]));
/** Sizes a new panel is never shrunk under when it is fitted into a hole (Add panel, placeNew), where two thirds of
 *  its default would still squeeze it: by key and class. */
const USABLE_OVERRIDES: Readonly<Record<string, Partial<Record<ScreenClass, Partial<Size>>>>> = {
  "whale-flow": { tablet: { w: 4 } },
  "options-flow": { tablet: { w: 5 }, desktop: { w: 7 } },
  "greek-map": { tablet: { w: 6 }, desktop: { w: 9 } },
  "chart-active-flow": { tablet: { w: 6 }, desktop: { w: 7 } },
};
/** The smallest size a new panel is fitted into a hole at: two thirds of its default size (rounded up), never under
 *  its minimum, at least half a tablet's grid, raised where a panel needs more (USABLE_OVERRIDES). */
export function usableSize(key: string, cls: ScreenClass): Size {
  const m = BY_KEY.get(key);
  if (!m) return { w: 1, h: 1 };
  const o = USABLE_OVERRIDES[key]?.[cls] ?? {};
  // On a tablet (6 columns, 600 to 1023 px) a panel narrower than half the grid (about 230 px at 768 px) is a sliver.
  const w = Math.max(m.min[cls].w, Math.ceil((m.def[cls].w * 2) / 3), o.w ?? 0, cls === "tablet" ? 3 : 0);
  const h = Math.max(m.min[cls].h, Math.ceil((m.def[cls].h * 2) / 3), o.h ?? 0);
  return { w: Math.min(w, m.def[cls].w), h: Math.min(h, m.def[cls].h) };
}

export const PANEL_KEYS: readonly string[] = PANELS.map((p) => p.key);
export function panelMeta(key: string): PanelMeta | undefined {
  return BY_KEY.get(key);
}
export function isPanelKey(v: unknown): v is string {
  return typeof v === "string" && BY_KEY.has(v);
}

// \u2500\u2500 Boards \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

export const MAX_BOARDS = 30;
export const MAX_PANELS = 40;
export const MAX_NAME = 40;
export const MAX_CHAIN_TICKERS = 8;
export const DEFAULT_TICKER = "SPY";

/** A price chart panel's window and candle size (R-W11): kept on the panel, so each chart on a board has its own. */
export interface PanelView { tf: string; interval: string }
/** The windows a price chart panel offers and the candle sizes of each (Schwab price history; the Chart tab's own
 *  table has more). One month is drawn in daily candles: Schwab's intraday bars reach back days, not a month. */
export const PRICE_VIEWS: Readonly<Record<string, readonly string[]>> = { "1D": ["5m", "15m", "30m", "60m"], "5D": ["5m", "15m", "30m", "60m"], "1M": ["1d"] };
export const DEFAULT_PRICE_VIEW: PanelView = { tf: "1D", interval: "5m" };
/** Panels that keep a view, and the views each may hold. */
const VIEW_KEYS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = { "price-chart": PRICE_VIEWS };
/** A view as saved, or null when the panel keeps none or the value is not one it offers. */
export function checkPanelView(key: string, v: unknown): PanelView | null {
  const table = VIEW_KEYS[key];
  if (!table || !v || typeof v !== "object") return null;
  const { tf, interval } = v as Record<string, unknown>;
  if (typeof tf !== "string" || typeof interval !== "string" || !Object.prototype.hasOwnProperty.call(table, tf) || !table[tf].includes(interval)) return null;
  return { tf, interval };
}
export interface BoardPanel { id: string; key: string; pin: string | null; pos: Partial<Record<ScreenClass, Rect>>; view?: PanelView }
export interface Board { id: string; name: string; preset: string | null; ticker: string; panels: BoardPanel[]; version: number; updatedAt: number }

const TICKER_RE = /^[$^]?[A-Z][A-Z0-9.\-]{0,9}$/;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** A ticker as typed: trimmed and upper-cased; null when it is not a ticker. */
export function normalizeTicker(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toUpperCase();
  return TICKER_RE.test(s) ? s : null;
}

/** A board name: control characters removed, spaces collapsed, trimmed. Null when empty or over MAX_NAME. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
  return s.length > 0 && s.length <= MAX_NAME ? s : null;
}

export function isBoardId(v: unknown): v is string {
  return typeof v === "string" && ID_RE.test(v);
}

/** The ticker a panel shows: its pin, else the board's. Market panels have none; fixed panels keep their own. */
export function panelTicker(board: Pick<Board, "ticker">, p: Pick<BoardPanel, "key" | "pin">): string | null {
  const m = panelMeta(p.key);
  if (!m || m.ticker === "market") return null;
  if (m.ticker === "fixed") return p.pin;
  return p.pin ?? board.ticker;
}

/** The distinct tickers the board's chain-reading panels read (the Schwab budget: at most MAX_CHAIN_TICKERS). */
export function chainTickers(board: Pick<Board, "ticker" | "panels">): string[] {
  const out = new Set<string>();
  for (const p of board.panels) {
    const m = panelMeta(p.key);
    if (!m?.chain) continue;
    const t = panelTicker(board, p);
    if (t) out.add(t);
  }
  return [...out].sort();
}

/** Why a change would break the Schwab budget, or null when it fits. */
export function chainBudgetProblem(next: Pick<Board, "ticker" | "panels">): string | null {
  const t = chainTickers(next);
  if (t.length <= MAX_CHAIN_TICKERS) return null;
  return `A board reads at most ${MAX_CHAIN_TICKERS} option chains; this change would make ${t.length} (${t.join(", ")}). Remove a panel or unpin a ticker first.`;
}

export type CheckResult = { ok: true; board: Board } | { ok: false; error: string };

function checkRect(v: unknown, cls: ScreenClass): Rect | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const n = (k: string) => (typeof r[k] === "number" && Number.isInteger(r[k]) ? (r[k] as number) : NaN);
  const x = n("x"), y = n("y"), w = n("w"), h = n("h");
  const cols = CLASS_COLS[cls];
  if (![x, y, w, h].every(Number.isFinite)) return null;
  if (x < 0 || y < 0 || y > MAX_Y || w < 1 || w > cols || x + w > cols || h < 1 || h > MAX_H) return null;
  return { x, y, w, h };
}

/**
 * Checks a board body from the network: every field typed and bounded, unknown fields dropped. Known panel keys
 * only, at most MAX_PANELS panels with unique ids, a name of at most MAX_NAME characters (control characters
 * removed first), tickers that look like tickers, rectangles on the grid, and the chain budget.
 */
export function checkBoard(body: unknown, id: string): CheckResult {
  if (!isBoardId(id)) return { ok: false, error: "board id must be 1 to 40 lower-case letters, digits or dashes" };
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "body must be an object" };
  const b = body as Record<string, unknown>;
  const name = cleanName(b.name);
  if (!name) return { ok: false, error: `name must be 1 to ${MAX_NAME} characters` };
  const ticker = normalizeTicker(b.ticker);
  if (!ticker) return { ok: false, error: "ticker is not a ticker" };
  const preset = b.preset == null ? null : typeof b.preset === "string" && PRESET_KEYS.includes(b.preset) ? b.preset : undefined;
  if (preset === undefined) return { ok: false, error: "unknown preset" };
  if (!Array.isArray(b.panels)) return { ok: false, error: "panels must be a list" };
  if (b.panels.length > MAX_PANELS) return { ok: false, error: `a board holds at most ${MAX_PANELS} panels` };
  const seen = new Set<string>();
  const panels: BoardPanel[] = [];
  for (const raw of b.panels) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "each panel must be an object" };
    const p = raw as Record<string, unknown>;
    if (!isBoardId(p.id) || seen.has(p.id)) return { ok: false, error: "each panel needs its own id" };
    if (!isPanelKey(p.key)) return { ok: false, error: `unknown panel ${JSON.stringify(String(p.key)).slice(0, 50)}` };
    const pin = p.pin == null ? null : normalizeTicker(p.pin);
    if (p.pin != null && !pin) return { ok: false, error: "a pinned ticker is not a ticker" };
    const pos: Partial<Record<ScreenClass, Rect>> = {};
    const rawPos = p.pos && typeof p.pos === "object" && !Array.isArray(p.pos) ? (p.pos as Record<string, unknown>) : {};
    for (const cls of SCREEN_CLASSES) {
      if (rawPos[cls] == null) continue;
      const r = checkRect(rawPos[cls], cls);
      if (!r) return { ok: false, error: `panel ${p.id}: the ${cls} position is off the grid` };
      pos[cls] = r;
    }
    seen.add(p.id);
    // A view the panel does not offer (an older client, a hand-edited body) is dropped: the panel shows its default.
    const view = checkPanelView(p.key, p.view);
    panels.push({ id: p.id, key: p.key, pin, pos, ...(view ? { view } : {}) });
  }
  const version = typeof b.version === "number" && Number.isInteger(b.version) && b.version >= 0 ? b.version : 0;
  const board: Board = { id, name, preset, ticker, panels, version, updatedAt: 0 };
  const budget = chainBudgetProblem(board);
  if (budget) return { ok: false, error: budget };
  return { ok: true, board };
}

/** The layout sizing callback for a board's panels. */
export function boardSizing(board: Pick<Board, "panels">) {
  const byId = new Map(board.panels.map((p) => [p.id, p.key]));
  return (id: string) => {
    const m = panelMeta(byId.get(id) ?? "");
    const one: Size = { w: 1, h: 4 };
    const flat = { phone: one, tablet: one, desktop: one, wide: one };
    return m ? { min: m.min, def: m.def } : { min: flat, def: flat };
  };
}

/** The board's rectangles for a class (shared/workspaceLayout.ts layoutFor). */
export function boardLayout(board: Pick<Board, "panels">, cls: ScreenClass): Item[] {
  return layoutFor(board.panels, cls, boardSizing(board));
}

// \u2500\u2500 Presets (section 8) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

/** A preset panel: its desktop place (12 columns), its tablet place (6 columns; review of #380: built from desktop,
 *  the halved widths left a 2-column hole beside the first price chart at 768 px), and its place in the phone stack. */
export interface PresetPanel { key: string; pin?: string; desktop: [number, number, number, number]; tablet?: [number, number, number, number]; phone: number }
export interface Preset {
  key: string; name: string; ticker: string; panels: PresetPanel[];
  /** Shown instead of `panels` while the panel `until` is still a slot (its component not merged yet). */
  compact?: { until: string; panels: PresetPanel[] };
}
/** The panels a preset shows now: its compact form while the panel it waits for is still a slot. */
export function presetPanels(p: Preset): PresetPanel[] {
  return p.compact && panelMeta(p.compact.until)?.slot ? p.compact.panels : p.panels;
}

/** The seven, largest market value first as last ranked when this was written (Mag7Panel lists the same seven). */
export const MAG7_BY_CAP = ["NVDA", "AAPL", "MSFT", "GOOGL", "AMZN", "META", "TSLA"] as const;

export const PRESETS: readonly Preset[] = [
  {
    key: "gex-sniper", name: "GEX Sniper", ticker: "$SPX",
    panels: [
      // Tablet: each chart across the grid, the two heat maps side by side between them, the Greek map under.
      // Review of #392: a chart on a tablet is ten rows, so about 260 px of candles stand under its switches.
      { key: "price-chart", desktop: [0, 0, 7, 9], tablet: [0, 0, 6, 10], phone: 0 },
      { key: "price-chart", pin: "SPY", desktop: [0, 9, 7, 9], tablet: [0, 19, 6, 10], phone: 2 },
      { key: "gex-heatmap", desktop: [7, 0, 5, 9], tablet: [0, 10, 3, 9], phone: 1 },
      { key: "gex-heatmap", pin: "SPY", desktop: [7, 9, 5, 9], tablet: [3, 10, 3, 9], phone: 3 },
      // R-W12: taller, so the stacked map (levels left, strikes right) shows more strikes at once.
      { key: "greek-map", desktop: [0, 18, 12, 18], tablet: [0, 29, 6, 18], phone: 4 },
    ],
  },
  {
    // Options flow takes the full width and Flow alerts 7 columns: narrower, their hosted cards' tiles and badges
    // collide (review of #368 at 1024 px).
    key: "confluence", name: "Confluence", ticker: "SPY",
    panels: [
      // Tablet: Game plan beside the heat map, then the chart and each table across the grid.
      { key: "game-plan", desktop: [0, 0, 5, 9], tablet: [0, 0, 3, 9], phone: 0 },
      { key: "price-chart", desktop: [5, 0, 7, 9], tablet: [0, 9, 6, 10], phone: 1 },
      { key: "options-flow", desktop: [0, 9, 12, 10], tablet: [0, 19, 6, 10], phone: 3 },
      { key: "gex-heatmap", desktop: [0, 19, 5, 10], tablet: [3, 0, 3, 9], phone: 2 },
      { key: "flow-alerts", desktop: [5, 19, 7, 10], tablet: [0, 29, 6, 10], phone: 4 },
      { key: "flow-tide", desktop: [0, 29, 12, 10], tablet: [0, 39, 6, 10], phone: 5 },
      { key: "levels-near-price", desktop: [0, 39, 12, 13], tablet: [0, 49, 6, 14], phone: 6 },
    ],
  },
  {
    // Owner review 2026-12-20 (R-W6): "switching to Flow shows only off-exchange levels, with nothing on the left" (the
    // unusual-flow table was empty for SPY and stood top left, off-exchange beside it). Active flow (whale alerts,
    // whales and spreads still open, dark pool levels) now leads at the top left, with off-exchange and Net premium
    // stacked beside it; then Flow alerts beside the unusual-activity rows, the unusual-flow table, and the Contract
    // chart. The first five keep their ids (f-1 is still the unusual-flow table); the two new ones come after.
    key: "flow", name: "Flow", ticker: "SPY",
    panels: [
      // Review of #380 at 1920 px: Off-exchange (a short list) 5 rows, Flow alerts and the unusual-activity rows 7
      // (since #384 both open on a short face: "Abnormal only" and "None flagged"), the unusual-flow table 8, so no card
      // leaves a band of empty board under it; with more data a card scrolls inside its place.
      // Tablet: Active flow across the grid; Off-exchange beside Net premium; Flow alerts; the unusual-activity rows
      // beside the Contract chart; the unusual-flow table.
      // R-W9: the Flow summary across the top (a map of the kinds below, each row a jump to its panel); the rest five
      // rows lower. The Contract chart is two rows taller (review of #380: its volume pane was cut at the card's foot).
      { key: "options-flow", desktop: [0, 28, 12, 8], tablet: [0, 57, 6, 8], phone: 6 },
      { key: "off-exchange", desktop: [8, 5, 4, 5], tablet: [0, 24, 3, 10], phone: 3 },
      { key: "flow-alerts", desktop: [0, 21, 7, 7], tablet: [0, 34, 6, 7], phone: 4 },
      { key: "net-premium", desktop: [8, 10, 4, 11], tablet: [3, 24, 3, 10], phone: 2 },
      { key: "contract-chart", desktop: [0, 36, 12, 17], tablet: [3, 41, 3, 16], phone: 7 },
      { key: "chart-active-flow", desktop: [0, 5, 8, 16], tablet: [0, 8, 6, 16], phone: 1 },
      { key: "ticker-flow", desktop: [7, 21, 5, 7], tablet: [0, 41, 3, 16], phone: 5 },
      // Six tiles in a row on desktop (five rows hold them, the closing line and Details); three by two on a tablet (eight).
      { key: "flow-summary", desktop: [0, 0, 12, 5], tablet: [0, 0, 6, 8], phone: 0 },
    ],
  },
  {
    // The seven, largest market value first, in a 4 by 2 grid with Flow Tide in the eighth place.
    key: "mag7-premium", name: "Mag 7 premium", ticker: "SPY",
    panels: [
      // Tablet: the eight two across, half the grid each.
      { key: "mag7", desktop: [0, 0, 12, 5], tablet: [0, 0, 6, 5], phone: 0 },
      { key: "mag7-flow", desktop: [0, 5, 12, 10], tablet: [0, 5, 6, 10], phone: 1 },
      ...MAG7_BY_CAP.map((t, i): PresetPanel => ({ key: "net-premium", pin: t, desktop: [(i % 4) * 3, 15 + Math.floor(i / 4) * 10, 3, 10], tablet: [(i % 2) * 3, 15 + Math.floor(i / 2) * 10, 3, 10], phone: 2 + i })),
      { key: "flow-tide", desktop: [9, 25, 3, 10], tablet: [3, 45, 3, 10], phone: 9 },
    ],
  },
];
export const PRESET_KEYS: readonly string[] = PRESETS.map((p) => p.key);

/** A preset as a board: desktop, tablet and phone positions as set out; wide is built from desktop. */
export function presetBoard(key: string, id = `preset-${key}`, name?: string, form: "now" | "full" = "now"): Board | null {
  const p = PRESETS.find((x) => x.key === key);
  if (!p) return null;
  const list = form === "full" ? p.panels : presetPanels(p);
  return { id, name: name ?? p.name, preset: key, ticker: p.ticker, panels: boardPanelsOf(key, list), version: 0, updatedAt: 0 };
}
/** A preset's panel list as board panels: ids from the preset key's initials, the phone stack in `phone` order. */
function boardPanelsOf(key: string, list: readonly PresetPanel[]): BoardPanel[] {
  const order = [...list.keys()].sort((a, b) => list[a].phone - list[b].phone);
  const phoneY = new Map<number, number>();
  let y = 0;
  for (const i of order) {
    phoneY.set(i, y);
    y += panelMeta(list[i].key)!.def.phone.h;
  }
  const short = key.split("-").map((s) => s[0]).join("");
  // A tablet arrangement is used only when every panel has one (a compact form may not).
  const withTablet = list.every((pp) => !!pp.tablet);
  const panels: BoardPanel[] = list.map((pp, i) => {
    const [x, yy, w, h] = pp.desktop;
    const m = panelMeta(pp.key)!;
    const t = withTablet ? pp.tablet! : null;
    return {
      id: `${short}-${i + 1}`, key: pp.key, pin: pp.pin ?? null,
      pos: { desktop: { x, y: yy, w, h }, ...(t ? { tablet: { x: t[0], y: t[1], w: t[2], h: t[3] } } : {}), phone: { x: 0, y: phoneY.get(i)!, w: 1, h: m.def.phone.h } },
    };
  });
  return panels;
}

/** A new instance id on the board: the key's initials and the next free number. */
export function newPanelId(board: Pick<Board, "panels">, key: string): string {
  const base = key.split("-").map((s) => s[0]).join("") || "p";
  const used = new Set(board.panels.map((p) => p.id));
  for (let n = 1; n <= MAX_PANELS * 4; n++) if (!used.has(`${base}${n}`)) return `${base}${n}`;
  return `${base}-${Date.now().toString(36)}`.slice(0, 40);
}

// ── The fixed tabs' Customize stacks (/api/layout/:tab) ─────────────────────

/** Keys a fixed tab's Customize stack may hold: the registry panels offered on a fixed tab. */
export const STACK_KEYS: readonly string[] = PANELS.filter((p) => p.tabs.length > 0).map((p) => p.key);

export type LayoutCheck = { ok: true; layout: { order: string[]; hidden: string[]; collapsed: string[] } } | { ok: false; error: string };

/**
 * The PUT /api/layout/:tab body: a known tab, and order, hidden and collapsed lists of stack keys (each at most once).
 * `collapsed` (cards drawn as their header only) is optional, for a client from before it existed; a collapsed key
 * must also be in the order (a hidden card is not drawn at all), and any other is left out.
 */
export function checkWidgetLayout(tab: unknown, body: unknown): LayoutCheck {
  if (!isTabKey(tab)) return { ok: false, error: "unknown tab" };
  const b = (body && typeof body === "object" ? body : {}) as { order?: unknown; hidden?: unknown; collapsed?: unknown };
  if (!Array.isArray(b.order)) return { ok: false, error: "order must be a list of widget keys" };
  if (b.hidden != null && !Array.isArray(b.hidden)) return { ok: false, error: "hidden must be a list of widget keys" };
  if (b.collapsed != null && !Array.isArray(b.collapsed)) return { ok: false, error: "collapsed must be a list of widget keys" };
  const hidden = (b.hidden ?? []) as unknown[];
  const collapsed = (b.collapsed ?? []) as unknown[];
  if (b.order.length > MAX_PANELS || hidden.length > MAX_PANELS || collapsed.length > MAX_PANELS) return { ok: false, error: `at most ${MAX_PANELS} widgets` };
  const all = [...b.order, ...hidden, ...collapsed];
  const bad = all.find((k) => typeof k !== "string" || !STACK_KEYS.includes(k));
  if (bad !== undefined) return { ok: false, error: `unknown widget ${JSON.stringify(String(bad)).slice(0, 50)}` };
  const uniq = (xs: unknown[]) => [...new Set(xs as string[])];
  const order = uniq(b.order);
  return { ok: true, layout: { order, hidden: uniq(hidden).filter((k) => !order.includes(k)), collapsed: uniq(collapsed).filter((k) => order.includes(k)) } };
}
