// Flow Tide (HMDI-2, docs/HMDI_FRAMEWORK.md section 9): net call and net put premium summed over the index and
// mega-cap set the put/call recorder reads (server/flow.ts FLOW_TIDE_SYMBOLS), 0 to 7 days to expiry. A `market`
// panel: it ignores any ticker it is given and says which tickers it sums in Details.
import PremiumCard from "./PremiumCard";
import type { PanelProps } from "./panelKit";

export default function FlowTidePanel({ instanceId, size, aiTab = "Signals" }: PanelProps & { aiTab?: string }) {
  return <PremiumCard kind="tide" ticker={null} instanceId={instanceId} size={size} aiTab={aiTab} />;
}
