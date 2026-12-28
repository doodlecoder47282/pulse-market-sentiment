// The Models tab's Schwab notice (M12), for the symbol on screen: the full "Connect Schwab" notice when that symbol has no
// model, one thin "feed is off" line when it has (an expired sign-in is never hidden by a model that is still drawn), and
// nothing while the read is out. It reads the tab's own state (useModels) and asks for nothing itself.
import SchwabRequiredNotice from "@/components/SchwabRequiredNotice";
import { modelsBuilt } from "@shared/modelsBuilt";
import { etTimeLabel } from "@shared/etTime";
import { etDate } from "@shared/exchangeCalendar";
import { fullDate } from "@shared/fullDate";
import { useModels } from "@/components/models/modelsData";

export default function ModelsConnectNotice({ onConnect }: { onConnect: () => void }) {
  const { symbol, data, isError } = useModels();
  const at = data?.asOf ? data.asOf * 1000 : null, name = symbol === "SPY" ? "SPY" : "SPX";
  return <SchwabRequiredNotice onConnect={onConnect} what="option-chain data" built={modelsBuilt([{ data: data ?? null, failed: isError }])}
    builtLine={at ? `This ${name} model was built ${etTimeLabel(at)}, ${fullDate(etDate(at))}.` : `This ${name} model is from an earlier build.`} />;
}
