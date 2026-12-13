// client/src/components/chart/ChartDeskPanels.tsx
//
// The HMDI-2 panels the Chart tab draws (the watchlist rail, Net premium and the Contract chart), as the one registry's
// components (client/src/workspace/registry.tsx; HMDI-3 part 2). Which one is drawn is decided by where the panel is:
//   - on the Chart tab itself (under its ChartTabProvider): the tab's own card, as ChartPanel.tsx and TickerDesk.tsx drew
//     it before the split: the rail with its own list and unprefixed test ids, and Net premium and the Contract chart on
//     the One ticker (the chart's ticker), under the ids "desk-premium" and "desk-contract" that the flow row menus open
//     (FlowRowMenu.tsx CHART_TARGETS) and Copy for AI files them under;
//   - anywhere else (a Workspace board, or another tab's Customize stack): the plain HMDI-2 panel with the instance id it
//     is given and the Copy for AI name of the tab it sits on (Workspace on a board).
// Kept apart from the chart's modules so a board panel loads only its own panel.
import WatchlistPanel from "@/components/panels/WatchlistPanel";
import NetPremiumPanel from "@/components/panels/NetPremiumPanel";
import ContractChartPanel from "@/components/panels/ContractChartPanel";
import { useAiContextTab } from "@/components/AiContext";
import type { PanelProps } from "@/components/panels/panelKit";
import { useChartTab, useDesk } from "./chartTab";

/** True for the Chart tab's own card: inside the tab's provider, and not on a board. */
function useOnChartTab(p: PanelProps): boolean {
  return !!useChartTab() && !p.size && !p.ticker;
}
/** The Copy for AI name for a plain panel: the tab it sits on, Workspace on a board. */
function usePlainAiTab(p: PanelProps): string {
  const host = useAiContextTab();
  return p.size ? "Workspace" : host ?? "Workspace";
}

/** The watchlist rail: saved on the server, with last price, change and quote state (HMDI-2 panel). */
export function ChartWatchlistPanel(p: PanelProps) {
  const onTab = useOnChartTab(p);
  const aiTab = usePlainAiTab(p);
  if (onTab) return <WatchlistPanel ticker={null} instanceId="chart-rail" aiTab="Chart" legacyTestIds />;
  return <WatchlistPanel {...p} aiTab={aiTab} />;
}

function DeskNetPremium() {
  const { symbol } = useDesk(null);
  return <NetPremiumPanel ticker={symbol} instanceId="desk-premium" aiTab="Chart" />;
}
/** Net call and net put premium through the session (HMDI-2), on the One ticker under the flow cards. */
export function ChartNetPremiumPanel(p: PanelProps) {
  const onTab = useOnChartTab(p);
  const aiTab = usePlainAiTab(p);
  return onTab ? <DeskNetPremium /> : <NetPremiumPanel {...p} aiTab={aiTab} />;
}

function DeskContract() {
  const { symbol } = useDesk(null);
  return <ContractChartPanel ticker={symbol} instanceId="desk-contract" aiTab="Chart" />;
}
/** A chart of any contract in the five-minute record (HMDI-2), on the One ticker. */
export function ChartContractPanel(p: PanelProps) {
  const onTab = useOnChartTab(p);
  const aiTab = usePlainAiTab(p);
  return onTab ? <DeskContract /> : <ContractChartPanel {...p} aiTab={aiTab} />;
}
