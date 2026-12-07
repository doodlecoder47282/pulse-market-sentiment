// client/src/components/TickerFlowCard.tsx
//
// One ticker's unusual option activity as rows to scan (shared/tickerFlow.ts): the contracts whose volume
// in the latest session is at least twice their open interest, largest dollars first. Facts from the Schwab chain only.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import UnavailablePanel from "@/components/UnavailablePanel";
import { etDayTimeLabel } from "@shared/etTime";
import { tickerFlowRows, flowMoney, ACTIVE_FLOW_DAYS, FLOW_SCAN_LIMIT, FLOW_SCAN_DAYS, type FlowContractIn } from "@shared/tickerFlow";

interface Resp { symbol: string; spot: number | null; contracts: FlowContractIn[]; asOf: number; dataState?: string; note?: string | null; skippedOiNotPosted?: number }

export default function TickerFlowCard({ symbol }: { symbol: string }) {
  const q = useQuery<Resp>({
    queryKey: ["/api/flow/unusual", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/flow/unusual?symbol=${encodeURIComponent(symbol)}`)).json(),
    // Every five minutes (was every minute): this scan asks the feed for a whole 90-day chain, the largest
    // single request a ticker view makes, and what it counts (a session's volume against open interest) moves slowly.
    refetchInterval: 5 * 60_000,
    staleTime: 2 * 60_000,
    retry: false,
  });
  const d = q.data;
  const v = d ? tickerFlowRows(d.contracts) : null;
  const unavailable = d && (d.dataState === "unavailable" || d.dataState === "delayed");
  return (
    <Card data-testid="ticker-flow-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm font-semibold">
          <span>Unusual option activity · {symbol}</span>
          <span className="text-[11px] font-normal text-muted-foreground">contracts expiring within {FLOW_SCAN_DAYS} days that traded at least twice their open interest in the latest session, largest dollars first</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading ? (
          <p className="text-sm text-muted-foreground">Reading the option chain…</p>
        ) : q.isError || !d || !v ? (
          <UnavailablePanel title={`Unusual option activity · ${symbol}`} error={q.error} testId="ticker-flow-unavailable" />
        ) : unavailable ? (
          <p className="text-sm text-amber-300" data-testid="ticker-flow-reason">Not shown: {d.note ?? "the option chain could not be read"}</p>
        ) : v.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="ticker-flow-empty">No contract in {symbol} expiring within {FLOW_SCAN_DAYS} days has traded twice its open interest (and at least 100 contracts) in the latest session.{d.note ? ` ${d.note}` : ""}</p>
        ) : (
          <>
            <ul className="divide-y divide-border/40 rounded-md border border-border/60" data-testid="ticker-flow-rows">
              {v.rows.map((r) => (
                // Phone (owner's iPhone, 2026-12-07: the detail was squeezed into a one-word-wide middle column under the
                // dollar badge, 800 px a row): three stacked lines. Strike and type with the dollars on the right, then the
                // expiry, then the detail as a full-width sentence. From 768 px the four parts sit on one line again.
                <li key={r.key} data-testid="ticker-flow-row" className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 px-3 py-2 md:grid-cols-[auto_auto_minmax(0,1fr)_auto] md:items-center">
                  <span data-testid="ticker-flow-row-head" className={`order-1 min-w-0 font-mono text-lg font-semibold tabular-nums ${r.type === "C" ? "text-sky-300" : "text-rose-300"}`}>
                    {r.strike.toLocaleString("en-US", { maximumFractionDigits: 2 })} {r.type === "C" ? "call" : "put"}
                  </span>
                  <span data-testid="ticker-flow-row-dollars" className={`order-2 justify-self-end rounded px-2 py-0.5 font-mono text-sm font-semibold tabular-nums md:order-4 ${r.type === "C" ? "bg-sky-500/20 text-sky-200" : "bg-rose-500/20 text-rose-200"}`}>{flowMoney(r.dollars)}</span>
                  <span data-testid="ticker-flow-row-expiry" className="order-3 col-span-2 min-w-0 text-sm text-muted-foreground md:order-2 md:col-span-1">expires {r.expiry}{Number.isFinite(r.dte) ? ` · ${r.dte} day${r.dte === 1 ? "" : "s"} out` : ""}</span>
                  <span data-testid="ticker-flow-row-detail" className="order-4 col-span-2 min-w-0 text-[12px] text-muted-foreground md:order-3 md:col-span-1">
                    {r.volume.toLocaleString("en-US")} traded{r.each != null ? ` at about $${r.each.toFixed(2)} each` : ""} · {r.against}{r.lastTrade ? ` · ${r.lastTrade}` : ""}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground" data-testid="ticker-flow-basis">
              {v.calls + v.puts >= FLOW_SCAN_LIMIT ? `The ${FLOW_SCAN_LIMIT} largest flagged contracts, plus flagged ones expiring within ${ACTIVE_FLOW_DAYS} days (up to 400 more): ` : ""}{v.calls} call{v.calls === 1 ? "" : "s"} and {v.puts} put{v.puts === 1 ? "" : "s"} flagged{v.leftOut > 0 ? `; ${v.leftOut} smaller not shown` : ""}. Read {etDayTimeLabel(d.asOf * 1000)}. Dollars are contracts traded × 100 shares × the option's mark. A contract far in the money costs a lot each, so it can rank first on dollars with few contracts traded.
            </p>
          </>
        )}
        {/* A scan re-served after a failed read says so, whether or not it has rows. */}
        {d?.skippedOiNotPosted && !unavailable ? (
          <p className="text-xs text-amber-300" data-testid="ticker-flow-oi-not-posted">
            {d.skippedOiNotPosted.toLocaleString("en-US")} contract{d.skippedOiNotPosted === 1 ? "" : "s"} with no open interest posted yet {d.skippedOiNotPosted === 1 ? "was" : "were"} not scanned: until the day's figures are in, a zero cannot be told from a strike nobody held, so a truly new strike is missed until then.
          </p>
        ) : null}
        {d?.note && !unavailable && v && v.rows.length > 0 && <p className="text-xs text-amber-300" data-testid="ticker-flow-note">{d.note}</p>}
        <details className="text-xs text-muted-foreground" data-testid="ticker-flow-method">
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[28px]">What this can and cannot say</summary>
          <p className="mt-1">Blue is a call, red is a put. A row is here because more contracts changed hands in the latest session than existed at the close before it. It does not say whether the contracts were bought or sold, whether it was one large order or many small ones, or who traded. "Last trade at the ask" compares the last trade's price with the bid and ask at the time of this read; the quote may have moved since that trade. A count of activity, not a forecast.</p>
        </details>
      </CardContent>
    </Card>
  );
}
