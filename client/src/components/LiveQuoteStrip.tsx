// LiveQuoteStrip.tsx — polls /api/quotes every 5 seconds for SPY + VIX live quotes.
// Shows: SPY last price, SPY change %, VIX last. Rendered in the header area.

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { FlashNumber } from "./FlashNumber";
import { Skeleton } from "@/components/ui/skeleton";

import { livePoll } from "@/lib/pollInterval";
import { offHoursNote } from "@shared/offHoursQuote";
type QuoteCell = {
  price: number | null;
  changePct: number | null;
  /** true = not refreshing during the session; null = age unknown (absent on old servers). */
  stale?: boolean | null;
  ageSec?: number | null;
  /** The last regular-session trade, when the server sent it (SPY only). */
  regularLast?: number | null;
};
type QuotesResponse = {
  spy: QuoteCell;
  vix: QuoteCell;
  /** The regular session is trading now (absent on an older server or a fallback answer). */
  sessionOpen?: boolean;
  timestamp: number;
};

/** Small chip when a quote must not be read as live. */
function StaleChip({ q }: { q: QuoteCell }) {
  if (q.stale === true) {
    const age = q.ageSec != null ? (q.ageSec >= 120 ? `${Math.round(q.ageSec / 60)}m` : `${q.ageSec}s`) : "";
    return (
      <span className="rounded border border-amber-500/50 px-1 font-mono text-[11px] uppercase text-amber-400" title="Quote is not refreshing during the regular session">
        stale{age ? ` ${age}` : ""}
      </span>
    );
  }
  if (q.stale === null) {
    return (
      <span className="rounded border border-border px-1 font-mono text-[11px] uppercase text-muted-foreground" title="Quote carried no timestamp; age unknown">
        age ?
      </span>
    );
  }
  return null;
}

function fmt2(v: number | null, decimals = 2): string {
  if (v == null) return "—";
  return v.toFixed(decimals);
}

function fmtPct(v: number | null): string {
  if (v == null) return "";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export default function LiveQuoteStrip() {
  const { data, isLoading, isError } = useQuery<QuotesResponse>({
    queryKey: ["/api/quotes"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/quotes");
      return r.json();
    },
    refetchInterval: livePoll(5_000),
    staleTime: 4_000,
    refetchOnWindowFocus: true,
  });

  if (isLoading) {
    return (
      <div className="hidden items-center gap-4 sm:flex">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-20" />
      </div>
    );
  }

  if (!data) {
    // A failed first request says so; it is not an empty header.
    return isError ? (
      <span className="hidden rounded border border-amber-500/40 px-1 text-[11px] uppercase tracking-wider text-amber-400 sm:inline" data-testid="live-quote-strip-failed">quotes failed</span>
    ) : null;
  }

  const offHours = data.sessionOpen === false ? offHoursNote(data.spy.price, data.spy.regularLast, false) : null;
  const spyUp = (data.spy.changePct ?? 0) >= 0;
  // No change received is not "VIX up": the level is neutral, never red.
  const vixKnown = data.vix.changePct != null;
  const vixUp = vixKnown && (data.vix.changePct as number) >= 0;
  const spyChangeClass = spyUp ? "text-emerald-400" : "text-red-400";
  const vixChangeClass = vixUp ? "text-red-400" : "text-emerald-400"; // VIX up = bearish

  return (
    <div className="hidden items-center gap-3 sm:flex" data-testid="live-quote-strip">
      {/* SPY */}
      <div className="flex items-baseline gap-1.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">SPY</span>
        <FlashNumber
          value={data.spy.price}
          format={(v) => `$${fmt2(v)}`}
          className="font-mono text-sm font-semibold"
          neutralClassName="text-foreground"
        />
        {data.spy.changePct != null && (
          <span className={`font-mono text-[11px] tabular-nums ${spyChangeClass}`}>
            {fmtPct(data.spy.changePct)}
          </span>
        )}
        <StaleChip q={data.spy} />
        {offHours && (
          <>
            {/* The full label needs about 160 px: on a laptop it squeezed the right side of the header onto two rows (88 px against 69, seen live 2026-12-06). Below 1536 px a short chip carries the same title. */}
            <span className="hidden whitespace-nowrap font-mono text-[11px] text-amber-300/90 2xl:inline" title={offHours.title} data-testid="live-quote-offhours">{offHours.label}</span>
            <span className="hidden whitespace-nowrap rounded border border-amber-400/40 px-1 font-mono text-[11px] text-amber-300/90 lg:inline 2xl:hidden" title={`${offHours.label}. ${offHours.title}`} data-testid="live-quote-offhours-short">off hrs</span>
          </>
        )}
      </div>

      <span className="text-border">|</span>

      {/* VIX */}
      <div className="flex items-baseline gap-1.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">VIX</span>
        <FlashNumber
          value={data.vix.price}
          format={(v) => fmt2(v)}
          className="font-mono text-sm font-semibold"
          neutralClassName={!vixKnown ? "text-foreground" : vixUp ? "text-red-400" : "text-emerald-400"}
        />
        {data.vix.changePct != null && (
          <span className={`font-mono text-[11px] tabular-nums ${vixChangeClass}`}>
            {fmtPct(data.vix.changePct)}
          </span>
        )}
        <StaleChip q={data.vix} />
      </div>
      {isError && (
        <span className="rounded border border-amber-500/40 px-1 text-[11px] uppercase tracking-wider text-amber-400" data-testid="live-quote-strip-failed" title="The latest quote request failed; these are the last prices received">
          refresh failed
        </span>
      )}
    </div>
  );
}
