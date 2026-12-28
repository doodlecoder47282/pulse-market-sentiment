// Mag 7 flow (owner review, Dec 20, 2026, R-W10: "the put/call flow shown is SPX's, not the Mag 7's"): net call and
// net put premium of NVDA, AAPL, MSFT, GOOGL, AMZN, META and TSLA, summed, with each name's own bars. The Flow Tide
// reader on the seven alone (/api/flow-tide?set=mag7), from the terminal's own chain record: no Schwab request.
// Under them the seven names' inferred spreads (Mag7Spreads.tsx, the structures reader on the same record).
// A `market` panel: it ignores any ticker it is given.
import PremiumCard from "./PremiumCard";
import type { PanelProps } from "./panelKit";

export default function Mag7FlowPanel({ instanceId, size, aiTab = "Workspace" }: PanelProps & { aiTab?: string }) {
  return <PremiumCard kind="tide" set="mag7" ticker={null} instanceId={instanceId} size={size} aiTab={aiTab} />;
}
