// The Models tab's "Connect Schwab" notice (M12): drawn only when no model below it has built. It watches the tab's own
// reads (the same keys, never a request of its own) and hands what it finds to the one notice every tab uses.
import { useQuery } from "@tanstack/react-query";
import SchwabRequiredNotice from "@/components/SchwabRequiredNotice";
import { modelsBuilt, type BuiltRead } from "@shared/modelsBuilt";

function useWatched(symbol: string): BuiltRead {
  const experimental = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("experimental") === "1";
  const q = useQuery<BuiltRead["data"]>({ queryKey: ["/api/models", symbol, experimental], enabled: false });
  return { data: q.data ?? null, failed: q.isError };
}

export default function ModelsConnectNotice({ onConnect }: { onConnect: () => void }) {
  const spx = useWatched("^GSPC"), spy = useWatched("SPY");
  return <SchwabRequiredNotice onConnect={onConnect} what="option-chain data" built={modelsBuilt([spx, spy])} />;
}
