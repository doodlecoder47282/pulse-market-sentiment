// ChartPanel.tsx
// The Chart tab: watchlist rail + multi-engine candlestick chart + gamma overlay + intraday granularity, Active Flow,
// insider filings, the wider market, and the One ticker cards under it.
//
// Customize (HMDI-3 part 2, docs/HMDI_FRAMEWORK.md section 4): every section is a registered card in the one registry
// (client/src/workspace/registry.tsx) drawn by the tab's WidgetStack, in the order the tab always drew them, so the tab
// can move, hide, collapse and reset them and put any of them on a Workspace board:
//   watchlist            the watchlist rail (panels/WatchlistPanel.tsx, through chart/ChartDeskPanels.tsx)
//   chart-price          the price chart with its overlays (chart/ChartPriceCard.tsx; reads in chart/chartData.tsx)
//   chart-active-flow    Active Flow: latest alerts, whales still open, spreads still open, top 3 dark pool levels
//   chart-insiders       insider filings (SEC Form 4)
//   chart-market         the wider market, in a closed section (chart/ChartCards.tsx)
//   chart-ticker         One ticker: the bar, the read, the volume areas, the five full workups (TickerDesk.tsx)
//   net-premium          Net premium on the One ticker
//   contract-chart       the Contract chart on the One ticker
// Two frames keep the tab's shape while the cards sit together: the rail beside the chart column (from 1024 px), with
// the chart, Active Flow and the insider card in the column's one box; and the One ticker reading column (1,120 px),
// with Net premium and the Contract chart side by side from 1280 px. A collapsed card draws only its header and is not
// mounted, so it does not poll. "Copy for AI" holds every card drawn and says which are hidden or collapsed.
import { useEffect, useMemo, type ReactNode } from "react";
import { X } from "lucide-react";
import { AiContextButton, AiContextProvider } from "./AiContext";
import WidgetStack, { type StackFrameView } from "./WidgetStack";
import { useWidgetLayout } from "./widgetLayoutStore";
import { ChartTabProvider, useChartTab } from "./chart/chartTab";
import { setCollapsed, type StackPair } from "@shared/widgetStack";
import { panelMeta } from "@shared/workspacePanels";
import { NOTICE_MS, hiddenNotice, revealAction, setStackNotice, takeReveal, useRevealAsk, useStackNotice } from "@/lib/stackReveal";
import { scrollWhenReady } from "@/lib/contractIntent";

/** The card ids, which are also the registry keys: the default order is the order the tab always drew them in. */
export const CHART_CARDS = ["watchlist", "chart-price", "chart-active-flow", "chart-insiders", "chart-market", "chart-ticker", "net-premium", "contract-chart"] as const;
const DEFAULTS: string[] = [...CHART_CARDS];
// Net premium and the Contract chart side by side from 1280 px, as under the flow cards before.
const PAIRS: ReadonlyArray<StackPair> = [["net-premium", "contract-chart", "grid grid-cols-1 gap-4 xl:grid-cols-2"]];

// What each card holds, for the copied text when it is hidden or collapsed (its own cards are then not read).
const CHART_AI_CARDS: Record<string, string> = {
  watchlist: "Watchlist rail",
  "chart-price": "Price chart with its overlays",
  "chart-active-flow": "Active flow (latest whale alerts, whales still open, spreads still open, top 3 dark pool levels)",
  "chart-insiders": "Insider filings (SEC Form 4)",
  "chart-market": "The wider market (the seven largest stocks, put/call flow, signed tick volume)",
  "chart-ticker": "One ticker (the read, volume areas and the five full workups)",
  "net-premium": "Net premium",
  "contract-chart": "Contract chart",
};

const box = "min-w-0 space-y-3 rounded-xl border border-border/60 bg-card/40 p-3 sm:p-4";
// The chart first (seen live 2026-12-01: three market-wide panels, 600 px, sat above it on a tab that is about one
// ticker). The column's box holds the chart, then Active Flow and the insider filings (owner, 2026-12-12 and -13).
function chartColumn(rows: Array<{ ids: string[]; node: ReactNode }>): ReactNode {
  const lead = rows[0]?.ids[0] === "chart-price" ? rows[0] : null;
  const rest = lead ? rows.slice(1) : rows;
  return (
    <>
      {lead?.node}
      {rest.length > 0 && <div className="space-y-2">{rest.map((r) => r.node)}</div>}
    </>
  );
}
const FRAMES: ReadonlyArray<StackFrameView> = [
  {
    id: "chart-column", rail: "watchlist", ids: ["chart-price", "chart-active-flow", "chart-insiders"],
    render: ({ rail, rows }) => (rail ? (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[220px_1fr]" data-testid="chart-panel">
        {/* Watchlist rail: saved on the server, with last price, change and quote state (HMDI-2 panel). */}
        <aside className="min-w-0" data-testid="chart-watchlist-rail">{rail}</aside>
        {/* Main chart area */}
        <section className={box}>{chartColumn(rows)}</section>
      </div>
    ) : (
      <section className={box} data-testid="chart-panel">{chartColumn(rows)}</section>
    )),
  },
  {
    id: "chart-desk", ids: ["chart-ticker", "net-premium", "contract-chart"],
    render: ({ rows }) => <DeskColumn split={rows.some((r) => r.ids.length === 2)}>{rows.map((r) => r.node)}</DeskColumn>,
  },
];

/** One ticker for the cards under the chart, in a reading column (owner, 2026-12-06), as far from the chart as before. */
function DeskColumn({ children, split }: { children: ReactNode; /** Net premium and the Contract chart sit together: from 1920 px they go beside the column. */ split: boolean }) {
  const symbol = useChartTab()?.desk.symbol ?? "";
  // From 1920 px (screens.css "bc-wide-split"): the reading column with Net premium and the Contract chart beside it.
  return <section className={`${split ? "bc-wide-split " : ""}mx-auto w-full max-w-[1120px] space-y-4 !mt-6`} data-testid="ticker-desk" aria-label={`One ticker: ${symbol}`}>{children}</section>;
}

export default function ChartPanel({ onCustomizingChange, top }: {
  /** The page turns the tab swipe off while customizing. */
  onCustomizingChange?: (on: boolean) => void;
  /** Drawn above the stack, inside the tab's Copy for AI (the ticker lookup; owner review, December 20, 2026, R-S4). */
  top?: ReactNode;
}) {
  const { layout, ready, set } = useWidgetLayout("chart", DEFAULTS);
  // A flow row's action asked for a card here (FlowRowMenu.tsx): once the saved layout is read, a collapsed card is
  // expanded (saved like any change) and scrolled to; a hidden one stays hidden and a line says how to turn it on.
  const ask = useRevealAsk("chart");
  useEffect(() => {
    if (!ask || !ready) return;
    takeReveal("chart", ask.at);
    const act = revealAction(layout, ask.id);
    if (act === "hidden") { setStackNotice("chart", hiddenNotice(panelMeta(ask.id)?.title ?? "That card", "Chart")); return; }
    if (act === "expand") set(setCollapsed(layout, ask.id, false));
    scrollWhenReady(ask.targets);
  }, [ask, ready, layout, set]);
  const notice = useStackNotice("chart");
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setStackNotice("chart", null), Math.max(0, notice.at + NOTICE_MS - Date.now()));
    return () => clearTimeout(t);
  }, [notice]);
  // A card hidden or collapsed in Customize is said so in the copied text; every card drawn adds its own live read.
  const expected = useMemo(() => Object.entries(CHART_AI_CARDS).flatMap(([id, title]) => (
    !layout.order.includes(id) ? (DEFAULTS.includes(id) ? [{ id: `stack:${id}`, title, why: "hidden in Customize on this tab" }] : [])
      : layout.collapsed.includes(id) ? [{ id: `stack:${id}`, title, why: "collapsed to its header in Customize on this tab" }] : []
  )), [layout]);
  // "Copy for AI" sits above Active Flow; with that card hidden or collapsed it moves to the stack's toolbar.
  const flowShown = layout.order.includes("chart-active-flow") && !layout.collapsed.includes("chart-active-flow");
  return (
    <AiContextProvider tab="Chart" expected={expected}>
      <ChartTabProvider>
        <div data-testid="chart-panel-wrapper">
          {top ? <div className="mb-4" data-testid="chart-lookup">{top}</div> : null}
          {notice && (
            <p role="status" className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-1 text-[13px] text-amber-200" data-testid="chart-stack-notice">
              <span className="min-w-0 flex-1">{notice.text}</span>
              <button type="button" aria-label="Close this note" onClick={() => setStackNotice("chart", null)} data-testid="chart-stack-notice-close"
                className="inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition hover:text-foreground lg:h-8 lg:w-8">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </p>
          )}
          <WidgetStack tab="chart" defaults={DEFAULTS} pairs={PAIRS} frames={FRAMES} bare spacing="space-y-4"
            lead={flowShown ? undefined : <AiContextButton testId="ai-context-copy-chart" className="!min-h-[44px] lg:!min-h-[36px]" />}
            onEditingChange={onCustomizingChange} />
        </div>
      </ChartTabProvider>
    </AiContextProvider>
  );
}
