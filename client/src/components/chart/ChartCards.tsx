// client/src/components/chart/ChartCards.tsx
//
// Three of the Chart tab's registered cards (HMDI-3 part 2, docs/HMDI_FRAMEWORK.md section 4), as ChartPanel.tsx drew
// them before the split, word for word: Active Flow (latest whale alerts, whales still open, spreads still open, the top
// three dark pool levels; ActiveFlowSection.tsx, with its row menus), the insider filings card (SEC Form 4), and the
// wider market (the seven largest stocks, put/call flow and signed tick volume, in a closed section that makes no
// request while closed). Each reads through its own component's react-query keys, so a copy placed on another tab or a
// Workspace board shares the fetch. The price chart card is ChartPriceCard.tsx; the cards under it TickerDesk.tsx and
// ChartDeskPanels.tsx.
import ActiveFlowSection from "@/components/ActiveFlowSection";
import InsiderFilingsCard from "@/components/InsiderFilingsCard";
import Mag7Panel from "@/components/Mag7Panel";
import { FlowStrip } from "@/components/FlowPanel";
import OfiHistogram from "@/components/OfiHistogram";
import QuickDetails from "@/components/QuickDetails";
import { AiContextButton } from "@/components/AiContext";
import type { PanelProps } from "@/components/panels/panelKit";
import { useChartSymbol, useChartTab, useInsiderWindow } from "./chartTab";

/**
 * Active Flow for this ticker (owner, 2026-12-13): latest whale alerts, whales still open, inferred spreads and
 * inferred dark pool levels. On the Chart tab it carries the tab's one "Copy for AI" above it, where the tab always drew
 * it (with this card hidden or collapsed it moves to the stack's toolbar).
 */
export function ChartActiveFlowCard({ ticker = null }: Partial<PanelProps>) {
  const { activeChart } = useChartSymbol(ticker);
  const tab = useChartTab();
  if (!activeChart) return null;
  // On the Chart tab its parts sit straight in the chart column, as they always did (the glass plates follow the elements).
  if (tab && !ticker) {
    return (
      <>
        <div className="ml-auto w-fit"><AiContextButton testId="ai-context-copy-chart" className="!min-h-[44px]" /></div>
        <ActiveFlowSection symbol={activeChart} />
      </>
    );
  }
  return <div className="space-y-2"><ActiveFlowSection symbol={activeChart} /></div>;
}

/**
 * Insider filings (SEC Form 4), in every view (owner, 2026-12-12). Its 12 or 24 months are the chart's too (one read,
 * the same query key); on the Chart tab it lists the notable-trade labels the lightweight chart had no room for.
 */
export function ChartInsidersCard({ ticker = null }: Partial<PanelProps>) {
  const { activeChart } = useChartSymbol(ticker);
  const tab = useChartTab();
  const [insiderMonths, setInsiderMonths] = useInsiderWindow();
  if (!activeChart) return null;
  const droppedLabels = tab && tab.engine === "lightweight" && tab.insiderDropped ? tab.insiderDropped : undefined;
  return <InsiderFilingsCard symbol={activeChart} months={insiderMonths} onMonths={setInsiderMonths} droppedLabels={droppedLabels} />;
}

/** The wider market: the seven largest stocks, put/call flow and signed tick volume; closed, it makes no requests. */
export function ChartMarketCard() {
  return (
      <QuickDetails id="chart-context" startClosed label="the wider market: the seven largest stocks, put/call flow and signed tick volume">
        <Mag7Panel />

        {/* Flow strip for a quick P/C read */}
        <FlowStrip />

        {/* Signed tick volume — 1-min SPY bars, tick rule (not Lee-Ready, not book OFI) */}
        <OfiHistogram />
      </QuickDetails>
  );
}
