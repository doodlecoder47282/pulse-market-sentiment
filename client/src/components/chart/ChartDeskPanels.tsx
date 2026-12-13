// client/src/components/chart/ChartDeskPanels.tsx
//
// The HMDI-2 panels the Chart tab draws (the watchlist rail, Net premium and the Contract chart), as the one registry's
// components (client/src/workspace/registry.tsx; HMDI-3 part 2). On a Workspace board (`size` given) each is the board
// panel it always was. In a fixed tab's stack (no `size`) each is the Chart tab's own card, as ChartPanel.tsx and
// TickerDesk.tsx drew it before the split: the rail with its own list and unprefixed test ids, and Net premium and the
// Contract chart on the One ticker (the chart's ticker), under the ids "desk-premium" and "desk-contract" that the flow
// row menus open (FlowRowMenu.tsx CHART_TARGETS) and Copy for AI files them under.
// Kept apart from the chart's modules so a board panel loads only its own panel.
import WatchlistPanel from "@/components/panels/WatchlistPanel";
import NetPremiumPanel from "@/components/panels/NetPremiumPanel";
import ContractChartPanel from "@/components/panels/ContractChartPanel";
import type { PanelProps } from "@/components/panels/panelKit";
import { useDesk } from "./chartTab";

/** The watchlist rail: saved on the server, with last price, change and quote state (HMDI-2 panel). */
export function ChartWatchlistPanel(p: PanelProps) {
  if (p.size) return <WatchlistPanel {...p} aiTab="Workspace" />;
  return <WatchlistPanel ticker={null} instanceId="chart-rail" aiTab="Chart" legacyTestIds />;
}

function DeskNetPremium() {
  const { symbol } = useDesk(null);
  return <NetPremiumPanel ticker={symbol} instanceId="desk-premium" aiTab="Chart" />;
}
/** Net call and net put premium through the session (HMDI-2), on the One ticker under the flow cards. */
export function ChartNetPremiumPanel(p: PanelProps) {
  return p.size ? <NetPremiumPanel {...p} aiTab="Workspace" /> : <DeskNetPremium />;
}

function DeskContract() {
  const { symbol } = useDesk(null);
  return <ContractChartPanel ticker={symbol} instanceId="desk-contract" aiTab="Chart" />;
}
/** A chart of any contract in the five-minute record (HMDI-2), on the One ticker. */
export function ChartContractPanel(p: PanelProps) {
  return p.size ? <ContractChartPanel {...p} aiTab="Workspace" /> : <DeskContract />;
}
