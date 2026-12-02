// client/src/components/TickerLookup.tsx
//
// Owner, 2026-12-01: "stock research ... doesn't have anything when I look up SNDK, so I'm not really sure why
// we even have a stock research thing when we have the chart that offers the same thing. We need to make sure
// that none of these tabs are overlapping." The Signals tab's research box is now a lookup: type a ticker and
// it opens on the Chart tab, where its read, levels and play card are. One place per ticker.
import { useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useTickers } from "@/components/TickerContext";
import { tickerSpelling } from "@shared/tickerFlow";

export default function TickerLookup() {
  const { focusChart } = useTickers();
  const [typed, setTyped] = useState("");
  const clean = tickerSpelling(typed);
  return (
    <section className="rounded-lg border border-border/60 bg-card/40 p-4" data-testid="ticker-lookup" aria-label="Look up a ticker">
      <h2 className="text-sm font-semibold">Look up a ticker</h2>
      <p className="mt-0.5 text-[12px] text-muted-foreground">Opens it on the Chart tab: the read, every mapped level, where options price the week, what followed past moves, and how to play it.</p>
      <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (clean) { focusChart(clean); setTyped(""); } }}>
        <Input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} placeholder="SNDK, NVDA, SPX" className="h-11 w-44 font-mono text-sm lg:h-9" aria-label="Ticker" data-testid="ticker-lookup-input" maxLength={10} />
        <button type="submit" disabled={!clean} data-testid="ticker-lookup-go"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded border border-border/60 px-3 text-sm text-foreground hover:bg-card disabled:opacity-50 lg:min-h-0 lg:py-1.5">
          <Search className="h-3.5 w-3.5" aria-hidden /> open on Chart
        </button>
      </form>
    </section>
  );
}
