// client/src/workspace/registry.tsx
//
// The one panel registry (docs/HMDI_FRAMEWORK.md section 5.3). Each entry is the shared contract
// (shared/workspacePanels.ts: key, title, ticker mode, sizes per screen class, priority, tabs) plus a lazy component
// taking { ticker, instanceId, size }. The Signals, Regime, Outlook, Chart, Models, Heatseeker and Trade Desk "Customize" stacks (WidgetStack) and the
// Workspace boards both draw from here; there is no second registry.
//
// Components are the ones already on main, taking the ticker as a prop where they read one, and the HMDI-2 panels
// (Net premium, Flow Tide, Contract chart, Watchlist), which take the panel props as they are.
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { PANELS, type PanelMeta, type PanelView } from "@shared/workspacePanels";
import type { ScreenClass } from "@shared/workspaceLayout";

export interface PanelSize { w: number; h: number; cls: ScreenClass; /** The panel body's height in px. */ heightPx: number }
export interface PanelProps {
  /** The ticker the panel shows: its pin, else the board's (null for market panels and on the fixed tabs). */
  ticker: string | null;
  /** The panel's id on its board; card ids are filed under it for Copy for AI (AiCardScope). */
  instanceId: string;
  /** Grid size on a board; null in a fixed tab's stack. */
  size: PanelSize | null;
  /** On a board: the panel's saved view (the price chart's window and candle size) and how to save a new one. */
  view?: PanelView | null;
  onView?: (view: PanelView) => void;
}
export type PanelComponent = LazyExoticComponent<ComponentType<PanelProps>>;
export interface PanelEntry extends PanelMeta { component: PanelComponent }

/** A lazy panel from a module's default (or named) export, with the panel props mapped to the component's own. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function panel(load: () => Promise<any>, map: (p: PanelProps) => Record<string, unknown> = () => ({}), name = "default"): PanelComponent {
  return lazy<ComponentType<PanelProps>>(async () => {
    const m = (await load()) as Record<string, ComponentType<any>>;
    const C = m[name];
    const P = (p: PanelProps) => <C {...map(p)} />;
    return { default: P };
  });
}
const sym = (p: PanelProps) => ({ symbol: p.ticker ?? "SPY" });

const COMPONENTS: Record<string, PanelComponent> = {
  "whale-flow": panel(() => import("@/components/WhaleFlowPanel")),
  "tracked-signals": panel(() => import("@/components/signals/TrackedSignalsPanel")),
  "pc-flow": panel(() => import("@/components/FlowPanel")),
  mag7: panel(() => import("@/components/Mag7Panel")),
  canary: panel(() => import("@/components/CanaryStrip")),
  "thermal-heatmap": panel(() => import("@/components/regime/HedgingMap")), // ThermalHeatmap with its words explained
  // Also a card of the Trade Desk tab (HMDI-3 part 5): there the plain panel in its charts section, a card of its own
  // (glass) everywhere else, as before (tradedesk/DeskOrderFlow.tsx).
  "order-flow": panel(() => import("@/components/tradedesk/DeskOrderFlow"), () => ({}), "DeskOrderFlowCard"),
  "regime-panel": panel(() => import("@/components/RegimePanel")),
  "ml-accuracy": panel(() => import("@/components/models/MLAccuracyCard")),
  // The Outlook tab's cards (HMDI-3): each brings the tab's shared reads when drawn off the tab.
  "outlook-header": panel(() => import("@/components/outlook/OutlookCards"), () => ({}), "OutlookHeaderCard"),
  "outlook-chart": panel(() => import("@/components/outlook/OutlookCards"), () => ({}), "OutlookChartCard"),
  "outlook-stretch": panel(() => import("@/components/outlook/StretchCard"), () => ({}), "StretchCard"),
  "outlook-levels": panel(() => import("@/components/outlook/OutlookCards"), () => ({}), "OutlookLevelsCard"),
  "outlook-expiries": panel(() => import("@/components/outlook/OutlookCards"), () => ({}), "OutlookExpiriesCard"),
  "outlook-windows": panel(() => import("@/components/outlook/OutlookCards"), () => ({}), "OutlookWindowsCard"),
  // The Chart tab's cards (HMDI-3 part 2): on the tab they show the chart's ticker, on a board the board's.
  "chart-price": panel(() => import("@/components/chart/ChartPriceCard"), (p) => ({ ...p })),
  "chart-active-flow": panel(() => import("@/components/chart/ChartCards"), (p) => ({ ...p }), "ChartActiveFlowCard"),
  "chart-insiders": panel(() => import("@/components/chart/ChartCards"), (p) => ({ ...p }), "ChartInsidersCard"),
  "chart-market": panel(() => import("@/components/chart/ChartCards"), () => ({}), "ChartMarketCard"),
  "chart-ticker": panel(() => import("@/components/TickerDesk"), (p) => ({ ...p })),
  // The ticker box: the Chart tab's first card (it shows a typed ticker on the chart, or scans it).
  "ticker-scan": panel(() => import("@/components/TickerScanCard"), () => ({})),
  // The Models tab's cards (HMDI-3 part 3): on the tab they follow its view; elsewhere each brings its own reads and
  // says it covers the S&P 500 only (models/modelsData.tsx ModelsCardShell). The model view is the tab's own module.
  "models-lead": panel(() => import("@/components/models/ModelsCards"), (p) => ({ ...p }), "ModelsLeadCard"),
  "models-opening": panel(() => import("@/components/models/ModelsCards"), (p) => ({ ...p }), "ModelsOpeningCard"),
  "models-game-plan": panel(() => import("@/components/models/ModelsCards"), (p) => ({ ...p }), "ModelsGamePlanCard"),
  "models-view": panel(() => import("@/components/ModelsPanel"), (p) => ({ ...p }), "ModelsViewCard"),
  "models-scorecard": panel(() => import("@/components/models/ModelsCards"), (p) => ({ ...p }), "ModelsScorecardCard"),
  "models-weekly-record": panel(() => import("@/components/models/WeeklyRecordCard"), (p) => ({ ...p }), "ModelsWeeklyRecordCard"),
  "models-engine": panel(() => import("@/components/models/ModelsCards"), (p) => ({ ...p }), "ModelsEngineCard"),
  "models-record": panel(() => import("@/components/models/ModelsCards"), (p) => ({ ...p }), "ModelsRecordCard"),
  "models-longer": panel(() => import("@/components/models/ModelsCards"), (p) => ({ ...p }), "ModelsLongerCard"),
  "models-cone": panel(() => import("@/components/models/ModelsCards"), (p) => ({ ...p }), "ModelsConeCard"),
  "models-ml-lab": panel(() => import("@/components/models/ModelsCards"), (p) => ({ ...p }), "ModelsMlLabCard"),
  "models-chain-audit": panel(() => import("@/components/models/ModelsCards"), (p) => ({ ...p }), "ModelsChainAuditCard"),
  // The Models week board (shared/weekBoard.ts): on the tab they draw on the Week view; elsewhere each shows the week.
  "models-week-vix": panel(() => import("@/components/models/WeekBoardCards"), (p) => ({ ...p }), "WeekVixCard"),
  "models-week-trend": panel(() => import("@/components/models/WeekBoardCards"), (p) => ({ ...p }), "WeekTrendCard"),
  "models-week-levels": panel(() => import("@/components/models/WeekBoardCards"), (p) => ({ ...p }), "WeekLevelsCard"),
  "models-week-range": panel(() => import("@/components/models/WeekBoardCards"), (p) => ({ ...p }), "WeekRangeCard"),
  "models-week-expiries": panel(() => import("@/components/models/WeekBoardCards"), (p) => ({ ...p }), "WeekExpiriesCard"),
  "models-week-dayodds": panel(() => import("@/components/models/WeekBoardCards"), (p) => ({ ...p }), "WeekDayOddsCard"),
  "models-week-days": panel(() => import("@/components/models/WeekBoardCards"), (p) => ({ ...p }), "WeekDaysCard"),
  // The Models horizon boards (shared/horizonBoard.ts): on the tab each draws on its own view (0DTE, Month, 3 Months);
  // elsewhere each shows its view and says it covers SPX.
  "models-today-trend": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "TodayTrendCard"),
  "models-today-levels": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "TodayLevelsCard"),
  "models-today-range": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "TodayRangeCard"),
  "models-today-expiries": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "TodayExpiriesCard"),
  "models-today-events": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "TodayEventsCard"),
  "models-today-strip": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "TodayStripCard"),
  "models-today-periods": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "TodayPeriodsCard"),
  "models-month-trend": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "MonthTrendCard"),
  "models-month-levels": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "MonthLevelsCard"),
  "models-month-range": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "MonthRangeCard"),
  "models-month-expiries": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "MonthExpiriesCard"),
  "models-month-events": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "MonthEventsCard"),
  "models-month-strip": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "MonthStripCard"),
  "models-month-periods": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "MonthPeriodsCard"),
  "models-quarter-trend": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "QuarterTrendCard"),
  "models-quarter-levels": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "QuarterLevelsCard"),
  "models-quarter-range": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "QuarterRangeCard"),
  "models-quarter-expiries": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "QuarterExpiriesCard"),
  "models-quarter-events": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "QuarterEventsCard"),
  "models-quarter-strip": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "QuarterStripCard"),
  "models-quarter-periods": panel(() => import("@/components/models/HorizonBoardCards"), (p) => ({ ...p }), "QuarterPeriodsCard"),
  // The Heatseeker tab's cards (HMDI-3 part 4): on the tab they follow its ticker and expiry picks; on a board each map
  // card reads the board ticker's nearest expiry under the tab's own query key, so two on one ticker share one poll
  // (heatseeker/heatData.tsx). Depth · Skew · Flow, the tracker and the path are the panels they always were off the tab.
  "heat-header": panel(() => import("@/components/Heatseeker"), (p) => ({ ...p }), "HeatHeaderCard"),
  "heat-grid": panel(() => import("@/components/Heatseeker"), (p) => ({ ...p }), "HeatGridCard"),
  // The level odds read the S&P 500's own 0DTE replies, not the board ticker (heatseeker/LevelOddsCard.tsx).
  "heat-odds": panel(() => import("@/components/heatseeker/LevelOddsCard")),
  "heat-bands": panel(() => import("@/components/Heatseeker"), (p) => ({ ...p }), "HeatBandsCard"),
  "depth-skew-flow": panel(() => import("@/components/heatseeker/HeatLiveCards"), () => ({}), "HeatDsfCard"),
  "odte-tracker": panel(() => import("@/components/heatseeker/HeatLiveCards"), () => ({}), "HeatTrackerCard"),
  "heat-profile": panel(() => import("@/components/Heatseeker"), (p) => ({ ...p }), "HeatProfileCard"),
  "heat-sticky": panel(() => import("@/components/Heatseeker"), (p) => ({ ...p }), "HeatStickyCard"),
  "odte-forward": panel(() => import("@/components/heatseeker/HeatLiveCards"), () => ({}), "HeatForwardCard"),
  // The Trade Desk tab's cards (HMDI-3 part 5): on the tab each is drawn as the tab drew it, inside its section; off the
  // tab each says what it covers in a line (none follows a board ticker) and the feed cards bring the Window and Pivots
  // picks. Cards on one request share one read and one poll (tradedesk/deskData.tsx).
  "desk-close": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskCloseCard"),
  "desk-board": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskBoardCard"),
  "desk-playbook": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskPlaybookCard"),
  "desk-intraday": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskIntradayCard"),
  "desk-vix": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskVixCard"),
  "desk-gamma": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskGammaCard"),
  "desk-protocols": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskProtocolsCard"),
  "desk-level-record": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskLevelRecordCard"),
  "desk-setups": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskSetupsCard"),
  "desk-odte-map": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskOdteMapCard"),
  "desk-chart-levels": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskChartLevelsCard"),
  "desk-events": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskEventsCard"),
  "desk-regime-ahead": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskRegimeAheadCard"),
  "desk-edge": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskEdgeCard"),
  "desk-sizer": panel(() => import("@/components/TradeDesk"), (p) => ({ ...p }), "DeskSizerCard"),
  "price-chart": panel(() => import("./panels/PriceChartPanel"), (p) => ({ ...p })),
  "gex-heatmap": panel(() => import("@/components/TickerHeatmapCard"), sym),
  "greek-map": panel(() => import("@/components/Heatseeker"), (p) => ({ symbol: p.ticker ?? "$SPX", embedded: true })),
  "game-plan": panel(() => import("./panels/GamePlanPanel")),
  // Every set of levels near the price, from the level book (GET /api/level-book); S&P 500 only, like the Game plan.
  "levels-near-price": panel(() => import("@/components/levels/LevelsNearPrice")),
  "options-flow": panel(() => import("@/components/UnusualFlowPanel"), sym),
  // On a board the rows lead: the card's explanation sits behind "How rows are marked" (review of #380).
  "ticker-flow": panel(() => import("@/components/TickerFlowCard"), (p) => ({ ...sym(p), rowsFirst: true })),
  "flow-alerts": panel(() => import("@/components/FlowAlertsPanel"), sym, "FlowAlertsPanel"),
  "off-exchange": panel(() => import("@/components/OffExchangeCard"), sym),
  // HMDI-2 panels (client/src/components/panels/): they take the panel props as they are. Net premium, the Contract
  // chart and the Watchlist are also the Chart tab's cards: on a board (a size given) each is the board panel it was
  // (aiTab "Workspace"); in the Chart tab's stack, the tab's own (chart/ChartDeskPanels.tsx).
  "net-premium": panel(() => import("@/components/chart/ChartDeskPanels"), (p) => ({ ...p }), "ChartNetPremiumPanel"),
  "flow-tide": panel(() => import("@/components/panels/FlowTidePanel"), (p) => ({ ...p, aiTab: "Workspace" })),
  // The Mag 7's own net call and put premium (the Flow Tide reader on the seven alone, /api/flow-tide?set=mag7).
  "mag7-flow": panel(() => import("@/components/panels/Mag7FlowPanel"), (p) => ({ ...p, aiTab: "Workspace" })),
  "contract-chart": panel(() => import("@/components/chart/ChartDeskPanels"), (p) => ({ ...p }), "ChartContractPanel"),
  watchlist: panel(() => import("@/components/chart/ChartDeskPanels"), (p) => ({ ...p }), "ChartWatchlistPanel"),
  // Structures: the board ticker's inferred two-leg structures (the Active Flow reader, /api/flow/structures).
  "flow-structures": panel(() => import("@/components/panels/StructuresPanel"), (p) => ({ ...p })),
  // Big orders: every expiry, every scanned ticker, a ticker search (/api/flow/big-orders).
  "flow-big-orders": panel(() => import("@/components/panels/BigOrdersPanel"), (p) => ({ ...p })),
  // Long-dated positions: the biggest orders 60 days or more out, followed from day to day (/api/flow/long-dated).
  "flow-long-dated": panel(() => import("@/components/panels/LongDatedPanel"), (p) => ({ ...p })),
  // Flow summary (R-W9): a map of the flow kinds read for the board ticker, each a jump to its panel.
  "flow-summary": panel(() => import("@/components/panels/FlowSummaryPanel"), (p) => ({ ...p })),
};

export const REGISTRY: Readonly<Record<string, PanelEntry>> = Object.fromEntries(
  PANELS.map((m) => {
    const component = COMPONENTS[m.key];
    if (!component) throw new Error(`workspace registry: no component for panel ${m.key}`);
    return [m.key, { ...m, component }];
  }),
);
