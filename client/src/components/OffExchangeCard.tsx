// client/src/components/OffExchangeCard.tsx
//
// Off-exchange price levels for one ticker (server/offExchangeStore.ts, shared/offExchange.ts): the prices
// where the off-exchange trades the desk sampled added up to the most dollars. A sample of the tape, with the
// counts it rests on always beside it. No forecast, no claim about who traded or why.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import UnavailablePanel from "@/components/UnavailablePanel";
import { etDayTimeLabel } from "@shared/etTime";
import { OFF_EXCHANGE_MIN_PRINTS, type OffExchangeLevels } from "@shared/offExchange";

interface View extends OffExchangeLevels { state: "ok" | "unavailable"; reason: string | null; symbol: string; asOfMs: number; windowDays: number; basis: string; facilities: Record<string, string>; watching: boolean }

const money = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3).toLocaleString("en-US")}K` : `$${Math.round(n)}`);
const px = (n: number, step: number | null) => `$${n.toLocaleString("en-US", { minimumFractionDigits: step != null && step < 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** `symbol`: when given, the card shows that ticker and has no picker of its own (client/src/components/TickerDesk.tsx owns it). */
export default function OffExchangeCard({ defaultSymbol = "SPY", symbol: controlled }: { defaultSymbol?: string; symbol?: string }) {
  const [typed, setTyped] = useState(defaultSymbol);
  const [own, setSymbol] = useState(defaultSymbol);
  const symbol = controlled ?? own;
  const q = useQuery<View>({
    queryKey: ["/api/offexchange/levels", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/offexchange/levels?symbol=${encodeURIComponent(symbol)}&days=30`)).json(),
    refetchInterval: 30_000,
    staleTime: 15_000,
    retry: false,
  });
  const v = q.data;
  const few = !!v && v.sample.offExchangePrints > 0 && v.sample.offExchangePrints < OFF_EXCHANGE_MIN_PRINTS;
  return (
    <Card data-testid="off-exchange-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-semibold">
          <span>Off-exchange levels · {symbol}</span>
          <span className="text-[11px] font-normal text-muted-foreground">where sampled off-exchange trading added up to the most dollars, last 30 days</span>
          {controlled == null && <form className="ml-auto flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const s = typed.trim().toUpperCase(); if (s) setSymbol(s); }}>
            <Input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} className="h-9 w-24 font-mono text-xs" aria-label="Ticker" data-testid="off-exchange-symbol" maxLength={10} />
            <button type="submit" className="min-h-[44px] rounded border border-border/60 px-3 text-xs text-muted-foreground hover:text-foreground lg:min-h-0 lg:py-1.5" data-testid="off-exchange-go">show</button>
          </form>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {q.isLoading ? (
          <p className="text-sm text-muted-foreground">Reading the sample…</p>
        ) : q.isError || !v ? (
          <UnavailablePanel title="Off-exchange levels" error={q.error} testId="off-exchange-unavailable" />
        ) : v.state !== "ok" ? (
          <p className="text-sm text-amber-300" data-testid="off-exchange-reason">Not shown: {v.reason}.</p>
        ) : (
          <>
            {v.levels.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-3" data-testid="off-exchange-levels">
                {v.levels.map((l, i) => (
                  <div key={l.price} className="rounded-md border border-border/60 bg-background/40 p-3">
                    <div className="text-[11px] font-semibold text-muted-foreground">#{i + 1}</div>
                    <div className="font-mono text-xl font-semibold tabular-nums text-foreground">{px(l.price, v.step)}</div>
                    <div className="font-mono text-sm tabular-nums text-sky-300">{money(l.notional)}</div>
                    <div className="text-[11px] text-muted-foreground">{l.trades.toLocaleString("en-US")} trade{l.trades === 1 ? "" : "s"} · {l.shares.toLocaleString("en-US")} shares</div>
                  </div>
                ))}
              </div>
            )}
            <p className={`text-xs ${few ? "text-amber-300" : "text-muted-foreground"}`} data-testid="off-exchange-basis">{v.basis}</p>
            <details className="text-xs text-muted-foreground" data-testid="off-exchange-method">
              <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[28px]">How this is worked out, and what it cannot say</summary>
              <div className="mt-1 space-y-1.5">
                <p>Each time the desk reads this ticker's quote, Schwab names the last trade: its price, size, time and venue code. A trade whose venue is one of FINRA's reporting facilities ({Object.keys(v.facilities).join(", ")}) was done off an exchange. Those trades are added up by price{v.step != null ? ` in steps of $${v.step}` : ""}; the three prices with the most dollars are shown.</p>
                <p>It is a sample: one trade per read, so most trades are never seen, and a ticker read more often is sampled more. Only trades during the regular session are kept; before the open and after the close nearly every trade reports through these facilities. {v.watching ? "This ticker is now on the watch list and is read about twice a minute while the market is open, for 7 days after it was last opened here." : ""} The venue code says a trade was off exchange, not which dark pool it was in, and late or corrected reports cannot be told apart. It does not say who traded or why, and it is not a forecast.</p>
                {v.venues.length > 0 && <p data-testid="off-exchange-venues">Venue codes in the sample: {v.venues.map((x) => `${x.mic} ${x.prints.toLocaleString("en-US")}${x.offExchange ? " (off exchange)" : ""}`).join(" · ")}.</p>}
                {v.sample.firstMs != null && v.sample.lastMs != null && <p>Sample runs from {etDayTimeLabel(v.sample.firstMs)} to {etDayTimeLabel(v.sample.lastMs)}.</p>}
              </div>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
