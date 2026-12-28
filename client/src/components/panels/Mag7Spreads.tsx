// The Mag 7 panel's inferred spreads (R-W10): the three largest across the seven names, from the structures reader on
// the chain reads already stored (/api/flow/structures/mag7). No Schwab request. "Inferred" is the section's title and is
// on every row; the legs, the tier, open interest and what was not read are in the card's Details.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { livePoll } from "@/lib/pollInterval";
import { usdShort } from "@shared/netPremium";
import { SPREADS_FACE_ROWS, SPREADS_TITLE, kindText, spreadsStateLine, structureLine, structureName, type SpreadSet } from "@shared/structures";

export function useMag7Spreads(enabled: boolean) {
  return useQuery<SpreadSet>({
    queryKey: ["/api/flow/structures/mag7"],
    queryFn: async () => (await apiRequest("GET", "/api/flow/structures/mag7")).json(),
    enabled, staleTime: 60_000, refetchInterval: enabled ? livePoll(2 * 60_000) : false, retry: 1,
  });
}

export function Mag7Spreads({ data, failed, id }: { data: SpreadSet | null; failed: boolean; id: string }) {
  const line = spreadsStateLine(data, failed);
  if (line) return <p className="text-[13px] leading-snug text-muted-foreground" data-testid={`${id}-spreads-state`}>{line}</p>;
  return (
    <div className="space-y-1" data-testid={`${id}-spreads`}>
      <div className="text-[12px] text-muted-foreground">{SPREADS_TITLE}</div>
      <ul className="divide-y divide-border/30" data-word-budget="data">
        {data!.rows.slice(0, SPREADS_FACE_ROWS).map((s) => (
          <li key={s.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-baseline gap-x-2 py-1.5 text-[13px] tabular-nums" title={structureLine(s)} data-testid={`${id}-spread-row`}>
            <span className="font-mono text-foreground">{s.symbol}</span>
            <span className="min-w-0 break-words"><span className="font-medium text-foreground">{structureName(s)}</span> <span className="whitespace-nowrap text-[12px] text-muted-foreground">{kindText(s)}</span></span>
            <span className="text-right font-mono text-foreground">{s.dollars != null ? usdShort(s.dollars) : "n/a"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
