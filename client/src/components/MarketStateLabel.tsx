/**
 * MarketStateLabel.tsx: the one market-state label (shared/marketState.ts, shared/stripRead.ts), as every place below
 * the strip prints it: a tab's summary line, the Regime tab, the Trade Desk's regime card and Edge Lab.
 *
 * It reads the strip's own reply (the same react-query key and timings as RegimeHeadline.tsx, so no second request), so
 * a tab and the strip above it always show the same words, and the same "Being read" or "Not read" when there is none.
 */
import { useQuery } from "@tanstack/react-query";
import { marketStateFace, type MarketStateFace, type MarketStateReply } from "@shared/stripRead";
import { etTimeLabel } from "@shared/etTime";

export const MARKET_STATE_KEY = ["/api/regime/headline"] as const;

export function useMarketState(enabled = true): { face: MarketStateFace; readAt: string | null } {
  const q = useQuery<MarketStateReply>({ queryKey: MARKET_STATE_KEY, refetchInterval: 60_000, staleTime: 30_000, enabled });
  return { face: marketStateFace(q), readAt: q.data?.asOf && !q.isError ? etTimeLabel(q.data.asOf) || null : null };
}

/** "Market state: Stress rising", with the rule behind it as its title. */
export function MarketStateText({ face, place, className = "" }: { face: MarketStateFace; place: string; className?: string }) {
  return (
    <span className={className} title={[face.sentence, face.rule].filter(Boolean).join(" ")} data-testid={`market-state-${place}`} data-state={face.state}>
      Market state: <span className="font-semibold text-foreground" data-testid={`market-state-label-${place}`}>{face.label}</span>
    </span>
  );
}

export default function MarketStateLabel({ place, className }: { place: string; className?: string }) {
  const { face } = useMarketState();
  return <MarketStateText face={face} place={place} className={className} />;
}
