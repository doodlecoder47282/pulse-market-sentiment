// Net premium for one ticker (HMDI-2, docs/HMDI_FRAMEWORK.md section 9). Panel contract: { ticker, instanceId, size }.
// A `board` panel: it follows the ticker it is given (SPY when none). The card itself is PremiumCard.
import PremiumCard from "./PremiumCard";
import type { PanelProps } from "./panelKit";

export default function NetPremiumPanel({ ticker, instanceId, size, aiTab = "Chart" }: PanelProps & { aiTab?: string }) {
  return <PremiumCard kind="ticker" ticker={ticker} instanceId={instanceId} size={size} aiTab={aiTab} />;
}
