// What last session's busy contracts did to open interest by the next morning (shared/oiFollowThrough.ts).
// One sentence up front; the contract-by-contract lines behind a tap.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import QuickDetails from "@/components/QuickDetails";
import type { FollowThrough } from "@shared/oiFollowThrough";

// No green or red: opening and closing say nothing about direction, and those colours would read as bullish and bearish.
const TONE: Record<string, string> = { opened: "text-foreground", closed: "text-foreground", turned_over: "text-muted-foreground", unknown: "text-amber-300" };

export default function OiFollowBlock({ symbol, enabled }: { symbol: string; enabled: boolean }) {
  const q = useQuery<FollowThrough>({
    queryKey: ["/api/flow/oi-follow", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/flow/oi-follow?symbol=${encodeURIComponent(symbol)}`)).json(),
    refetchInterval: enabled ? 5 * 60_000 : false,
    staleTime: 60_000,
    enabled,
  });
  const d = q.data;
  return (
    <div className="mt-4 border-t border-border/50 pt-3" data-testid="oi-follow">
      <div className="text-sm font-semibold">Did last session's heavy volume open positions or close them?</div>
      {q.isLoading && <div className="mt-1 text-sm text-muted-foreground">Reading…</div>}
      {q.isError && <div className="mt-1 text-sm text-rose-400">Not read: the request failed.</div>}
      {d && <div className="mt-1 text-sm text-foreground 3xl:max-w-[66ch]" data-testid="oi-follow-summary">{d.summary}</div>}
      {d && d.lines.length > 0 && (
        <QuickDetails id="oi-follow-lines" startClosed label={`the ${d.lines.length} busiest, contract by contract`}>
          <ul className="space-y-1.5 text-[13px] leading-snug wide:[&>li]:max-w-[66ch]">
            {d.lines.map((l) => (
              <li key={`${l.expiry}-${l.strike}-${l.side}`} className={TONE[l.kind] ?? "text-muted-foreground"} data-testid={`oi-follow-line-${l.kind}`}>{l.text}</li>
            ))}
          </ul>
          {d.n > d.lines.length && <div className="mt-1 text-xs text-muted-foreground 3xl:max-w-[66ch]">{d.n - d.lines.length} more contracts are counted in the sentence above and not listed.</div>}
        </QuickDetails>
      )}
      {d && <div className="mt-1 text-xs text-muted-foreground 3xl:max-w-[66ch]">{d.note}</div>}
    </div>
  );
}
