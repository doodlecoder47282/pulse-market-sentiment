// client/src/workspace/registry.tsx
//
// The one panel registry (docs/HMDI_FRAMEWORK.md section 5.3). Each entry is the shared contract
// (shared/workspacePanels.ts: key, title, ticker mode, sizes per screen class, priority, tabs) plus a lazy component
// taking { ticker, instanceId, size }. The Signals and Regime "Customize" stacks (WidgetStack) and the Workspace
// boards both draw from here; there is no second registry.
//
// Components are the ones already on main, taking the ticker as a prop where they read one. A slot entry
// (slot: true) draws a labelled "arrives in the next update" face until its HMDI-2 component is dropped in here.
import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { PANELS, type PanelMeta } from "@shared/workspacePanels";
import type { ScreenClass } from "@shared/workspaceLayout";

export interface PanelSize { w: number; h: number; cls: ScreenClass; /** The panel body's height in px. */ heightPx: number }
export interface PanelProps {
  /** The ticker the panel shows: its pin, else the board's (null for market panels and on the fixed tabs). */
  ticker: string | null;
  /** The panel's id on its board; card ids are filed under it for Copy for AI (AiCardScope). */
  instanceId: string;
  /** Grid size on a board; null in a fixed tab's stack. */
  size: PanelSize | null;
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
  "thermal-heatmap": panel(() => import("@/components/ThermalHeatmap")),
  "order-flow": panel(() => import("@/components/OfiHistogram"), () => ({ glass: true })),
  "regime-panel": panel(() => import("@/components/RegimePanel")),
  "depth-skew-flow": panel(() => import("@/components/DepthSkewFlow")),
  "odte-tracker": panel(() => import("@/components/LiveOdteTracker")),
  "ml-accuracy": panel(() => import("@/components/models/MLAccuracyCard")),
  "price-chart": panel(() => import("./panels/PriceChartPanel"), (p) => ({ ...p })),
  "gex-heatmap": panel(() => import("@/components/TickerHeatmapCard"), sym),
  "greek-map": panel(() => import("@/components/Heatseeker"), (p) => ({ symbol: p.ticker ?? "$SPX", embedded: true })),
  "game-plan": panel(() => import("./panels/GamePlanPanel")),
  "options-flow": panel(() => import("@/components/UnusualFlowPanel"), sym),
  "ticker-flow": panel(() => import("@/components/TickerFlowCard"), sym),
  "flow-alerts": panel(() => import("@/components/FlowAlertsPanel"), sym, "FlowAlertsPanel"),
  "off-exchange": panel(() => import("@/components/OffExchangeCard"), sym),
  // Slots until HMDI-2: replace the line with the panel's own component when it merges.
  "net-premium": panel(() => import("./panels/PanelSlot"), (p) => ({ ...p, slotKey: "net-premium" })),
  "flow-tide": panel(() => import("./panels/PanelSlot"), (p) => ({ ...p, slotKey: "flow-tide" })),
  "contract-chart": panel(() => import("./panels/PanelSlot"), (p) => ({ ...p, slotKey: "contract-chart" })),
  watchlist: panel(() => import("./panels/PanelSlot"), (p) => ({ ...p, slotKey: "watchlist" })),
  // The Mag 7 premium preset's single slot until Net premium merges (shared/workspacePanels.ts presetPanels).
  "mag7-net-premium": panel(() => import("./panels/PanelSlot"), (p) => ({ ...p, slotKey: "mag7-net-premium" })),
};

export const REGISTRY: Readonly<Record<string, PanelEntry>> = Object.fromEntries(
  PANELS.map((m) => {
    const component = COMPONENTS[m.key];
    if (!component) throw new Error(`workspace registry: no component for panel ${m.key}`);
    return [m.key, { ...m, component }];
  }),
);
