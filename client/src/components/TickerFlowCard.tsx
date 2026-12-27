// client/src/components/TickerFlowCard.tsx
//
// One ticker's unusual option activity as rows to scan (shared/tickerFlow.ts): the contracts whose volume
// in the latest session is at least twice their open interest, largest dollars first. Facts from the Schwab chain only.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import UnavailablePanel from "@/components/UnavailablePanel";
import { etDayTimeLabel } from "@shared/etTime";
import { emptyReason, gateShort, type FlowGates } from "@shared/flowGates";
import { ContractChip, QuietTag, SizeBar, useWatched } from "@/components/flow/FlowBits";
import { largestKeys } from "@shared/flowRead";
import { flowGroups, flowMoney, flowTier, strikeDistance, tierRulesShort, tierRulesText, tierSummary, TIER_NOT_A_PICK, ACTIVE_FLOW_DAYS, FLOW_MAX_ROWS, FLOW_NOT_A_PICK, FLOW_SCAN_LIMIT, FLOW_SCAN_DAYS, type FlowContractIn } from "@shared/tickerFlow";

/** What the list holds, said on the Chart tab's face and behind the toggle on a board. */
const SCAN_WORDS = `contracts expiring within ${FLOW_SCAN_DAYS} days that traded at least twice their open interest in the latest session, largest dollars first`;

interface Resp { symbol: string; spot: number | null; contracts: FlowContractIn[]; asOf: number; dataState?: string; note?: string | null; skippedOiNotPosted?: number; gates?: FlowGates }

/**
 * `rowsFirst` (a Workspace board; review of #380: "about 7 rows of explanation before the contracts"): the face is the
 * title, the price line, the count and the rows; what the list is, the caveat and the marking rules sit behind
 * "How rows are marked", word for word. The Chart tab's card is unchanged.
 */
export default function TickerFlowCard({ symbol, rowsFirst = false }: { symbol: string; rowsFirst?: boolean }) {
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
  // Two groups, later expirations first: late in a session same-day contracts near the price always top the rule (shared/tickerFlow.ts flowGroups).
  const v = d ? flowGroups(d.contracts) : null;
  const hasSpot = typeof d?.spot === "number" && Number.isFinite(d.spot) && d.spot > 0;
  const unavailable = d && (d.dataState === "unavailable" || d.dataState === "delayed");
  const watched = useWatched();
  // Size: the three largest rows by dollars across both groups, and each row's bar against the largest.
  const allRows = v ? v.groups.flatMap((g) => g.rows) : [];
  const largest = largestKeys(allRows, (r) => r.key, (r) => r.dollars, 3);
  const maxDollars = Math.max(0, ...allRows.map((r) => r.dollars));
  return (
    <Card data-testid="ticker-flow-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm font-semibold">
          <span>Unusual option activity · {symbol}</span>
          {rowsFirst
            ? <span className="text-[11px] font-normal text-muted-foreground" data-testid="ticker-flow-short">{gateShort(d?.gates)} What traded, largest dollars first; not a pick.</span>
            : <span className="text-[11px] font-normal text-muted-foreground 3xl:max-w-[58ch]">contracts expiring within {FLOW_SCAN_DAYS} days that traded at least twice their open interest in the latest session, largest dollars first</span>}
        </CardTitle>
        {!rowsFirst && <p className="text-xs text-muted-foreground" data-testid="ticker-flow-not-a-pick">{FLOW_NOT_A_PICK} {TIER_NOT_A_PICK}</p>}
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading ? (
          <p className="text-sm text-muted-foreground">Reading the option chain…</p>
        ) : q.isError || !d || !v ? (
          <UnavailablePanel title={`Unusual option activity · ${symbol}`} error={q.error} testId="ticker-flow-unavailable" />
        ) : unavailable ? (
          <p className="text-sm text-amber-300" data-testid="ticker-flow-reason">Not shown: {d.note ?? "the option chain could not be read"}</p>
        ) : v.groups.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="ticker-flow-empty">{emptyReason(symbol, d.gates) ?? `No contract in ${symbol} expiring within ${FLOW_SCAN_DAYS} days has traded twice its open interest (and at least 100 contracts) in the latest session.`}{d.note ? ` ${d.note}` : ""}</p>
        ) : (
          <>
            {/* The strikes are this ticker's own, not index levels: its price and when it was read, above the rows and on every row. */}
            <p className="font-mono text-xs text-foreground" data-testid="ticker-flow-price">
              {hasSpot
                ? <>{symbol} {(d.spot as number).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="font-sans text-muted-foreground">· read {etDayTimeLabel(d.asOf * 1000)}{d.dataState === "stale" ? " (an earlier read, re-served: the price may have moved)" : ""} · strikes below are {symbol} strikes</span></>
                : <span className="font-sans text-amber-300">{symbol} price not in this read ({etDayTimeLabel(d.asOf * 1000)}): strike distances are not shown. Strikes below are {symbol} strikes.</span>}
            </p>
            <p className="text-sm text-foreground" data-testid="ticker-flow-tier-summary">{tierSummary(v.groups.flatMap((g) => g.rows.map((r) => flowTier(r, d.spot, d.asOf * 1000).tier)))}</p>
            {/* The rules in one line where the rows are read; the full wording is behind "How rows are marked". */}
            {!rowsFirst && <p className="text-xs text-muted-foreground" data-testid="ticker-flow-tier-rules">{tierRulesShort()}</p>}
            {v.groups.map((g) => (
              <section key={g.id} data-testid={`ticker-flow-group-${g.id}`} aria-label={g.title}>
                <h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{g.title} <span className="font-normal normal-case tracking-normal">· {g.rows.length} shown{g.leftOut > 0 ? `, ${g.leftOut} smaller not shown` : ""}, largest dollars first</span></h4>
                <ul className="divide-y divide-border/40 rounded-md border border-border/60" data-testid="ticker-flow-rows">
                  {g.rows.map((r) => {
                    const dist = hasSpot ? strikeDistance(symbol, r.strike, d.spot) : null;
                    // The tier is a filter from stated rules (shared/tickerFlow.ts flowTier), printed as a word, never colour alone.
                    const t = flowTier(r, d.spot, d.asOf * 1000);
                    const routine = t.tier === "routine", out = t.tier === "stands-out";
                    return (
                    // Phone (owner's iPhone, 2026-12-07: the detail was squeezed into a one-word-wide middle column under the
                    // dollar badge, 800 px a row): three stacked lines. Strike and type with the dollars on the right, then the
                    // expiry and where the strike sits, then the detail as a full-width sentence, then the tier. The same at every
                    // width: with the ticker's price on the expiry line, one line no longer holds a row even at 768 px (CI, 2026-12-07).
                    <li key={r.key} data-testid="ticker-flow-row" data-tier={t.tier} className={`grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 border-l-2 px-3 py-1.5 ${out ? "border-l-foreground/40" : "border-l-transparent"}`}>
                      <span data-testid="ticker-flow-row-head" className={`order-1 min-w-0 font-semibold tabular-nums text-[15px] ${routine ? "text-muted-foreground" : r.type === "C" ? "text-[rgb(var(--bc-call))]" : "text-[rgb(var(--bc-put))]"}`}>
                        {symbol} {r.strike.toLocaleString("en-US", { maximumFractionDigits: 2 })} {r.type === "C" ? "call" : "put"}
                      </span>
                      <span data-testid="ticker-flow-row-dollars" className={`order-2 justify-self-end font-mono text-[15px] font-semibold tabular-nums ${routine ? "text-muted-foreground" : "text-foreground"}`}>{flowMoney(r.dollars)}</span>
                      <span data-testid="ticker-flow-row-expiry" className="order-3 col-span-2 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
                        <ContractChip symbol={symbol} type={r.type} strike={r.strike} expiry={r.expiryIso} spot={hasSpot ? d.spot : null} watched={watched} />
                        {largest.has(r.key) && <QuietTag testId="ticker-flow-largest">largest</QuietTag>}
                        {dist ? <span>{dist}</span> : null}
                      </span>
                      <SizeBar value={r.dollars} max={maxDollars} type={r.type} className="order-6 col-span-2 mt-0.5 w-full" />
                      <span data-testid="ticker-flow-row-detail" className="order-4 col-span-2 min-w-0 text-[12px] leading-4 text-muted-foreground">
                        {/* A stands-out row gives its multiple and last trade on its tier line: said once. */}
                        {r.volume.toLocaleString("en-US")} traded{r.each != null ? ` at about $${r.each.toFixed(2)} each` : ""}{out ? "" : ` · ${r.against}${r.lastTrade ? ` · ${r.lastTrade}` : ""}`}
                      </span>
                      {t.word ? (
                        <span data-testid="ticker-flow-row-tier" className={`order-5 col-span-2 min-w-0 text-[12px] leading-4 ${out ? "text-foreground/90" : "text-muted-foreground"}`}>
                          <span className="font-mono text-[11px] font-semibold tracking-wider">{t.word}</span> · {t.reason}
                        </span>
                      ) : t.reason ? (
                        // No tier, a note: a strike more than 50% from the price (shared/tickerFlow.ts FAR_STRIKE_NOTE).
                        <span data-testid="ticker-flow-row-note" className="order-5 col-span-2 min-w-0 text-[12px] leading-4 text-amber-300">{t.reason}</span>
                      ) : null}
                    </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            <p className="text-xs text-muted-foreground" data-testid="ticker-flow-basis">
              {v.calls + v.puts >= FLOW_SCAN_LIMIT ? `The ${FLOW_SCAN_LIMIT} largest flagged contracts, plus flagged ones expiring within ${ACTIVE_FLOW_DAYS} days (up to 400 more): ` : ""}{v.calls} call{v.calls === 1 ? "" : "s"} and {v.puts} put{v.puts === 1 ? "" : "s"} flagged{v.leftOut > 0 ? `; ${v.leftOut} smaller not shown (at most ${FLOW_MAX_ROWS} a group)` : ""}. Read {etDayTimeLabel(d.asOf * 1000)}. Dollars are contracts traded × 100 shares × the option's mark. A contract far in the money costs a lot each, so it can rank first on dollars with few contracts traded.
            </p>
          </>
        )}
        {/* A scan re-served after a failed read says so, whether or not it has rows. */}
        {d?.skippedOiNotPosted && !unavailable ? (
          <p className="text-xs text-amber-300" data-testid="ticker-flow-oi-not-posted">
            {d.skippedOiNotPosted.toLocaleString("en-US")} contract{d.skippedOiNotPosted === 1 ? "" : "s"} with no open interest posted yet {d.skippedOiNotPosted === 1 ? "was" : "were"} not scanned: until the day's figures are in, a zero cannot be told from a strike nobody held, so a truly new strike is missed until then.
          </p>
        ) : null}
        {d?.note && !unavailable && v && v.groups.length > 0 && <p className="text-xs text-amber-300" data-testid="ticker-flow-note">{d.note}</p>}
        <details className="text-xs text-muted-foreground" data-testid="ticker-flow-method">
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[28px]">How rows are marked</summary>
          {rowsFirst && <p className="mt-1" data-testid="ticker-flow-scan-words">Listed: {SCAN_WORDS}.</p>}
          {rowsFirst && <p className="mt-1" data-testid="ticker-flow-not-a-pick">{FLOW_NOT_A_PICK} {TIER_NOT_A_PICK}</p>}
          <p className="mt-1">{tierRulesText()}</p>
          <p className="mt-1">Blue is a call, amber is a put; a routine row is drawn grey. A dot on the contract: the strike is within 0.5% of the price; a ring: it expires this session; a dashed outline: it is followed in Tracked signals. A row is here because more contracts changed hands in the latest session than existed at the close before it. It does not say which side opened the contracts, whether it was one large order or many small ones, or who traded. "Last trade at the ask" compares the last trade's price with the bid and ask at the time of this read; the quote may have moved since that trade. A count of activity, not a forecast.</p>
        </details>
      </CardContent>
    </Card>
  );
}
