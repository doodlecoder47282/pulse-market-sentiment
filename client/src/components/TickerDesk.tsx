// client/src/components/TickerDesk.tsx
//
// One ticker for the whole Chart tab (owner, 2026-12-01): the chart's ticker is the ticker of every card
// here: the read, the priced range, past moves, the gamma map, unusual option activity and off-exchange
// levels. Picking one in this bar changes the chart. Each card says what it rests on.
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import TickerReadCard from "@/components/TickerReadCard";
import TickerRangeCard from "@/components/TickerRangeCard";
import TickerMovesCard from "@/components/TickerMovesCard";
import TickerHeatmapCard from "@/components/TickerHeatmapCard";
import VolumeAreasCard from "@/components/VolumeAreasCard";
import TickerFlowCard from "@/components/TickerFlowCard";
import OffExchangeCard from "@/components/OffExchangeCard";
import QuickDetails from "@/components/QuickDetails";
import NetPremiumPanel from "@/components/panels/NetPremiumPanel";
import ContractChartPanel from "@/components/panels/ContractChartPanel";
import { tickerSpelling, deskSymbol } from "@shared/tickerFlow";
import { useTickers } from "@/components/TickerContext";

const PRESETS = ["SPY", "QQQ", "NVDA", "TSLA", "AAPL", "IWM"];
const KEY = "batcave:ticker-desk";
// One spelling for all three cards (index names get "$", class shares the slash): shared/tickerFlow.ts.
const clean = tickerSpelling;

function saved(): string {
  try { const s = clean(window.localStorage.getItem(KEY) ?? ""); if (s) return s; } catch { /* storage blocked: the default below */ }
  return "SPY";
}

export default function TickerDesk() {
  // One ticker for the whole tab (owner, 2026-12-01: the chart showed SPY while the cards under it showed
  // SNDK): the cards always show the chart's ticker, and picking one here changes the chart too. Rule and
  // the one exception (a chart symbol with no listed options): deskSymbol in shared/tickerFlow.ts.
  const { activeChart, focusChart } = useTickers();
  const [last, setLast] = useState(saved);
  const { symbol, follows } = deskSymbol(activeChart, last);
  const [typed, setTyped] = useState(symbol);
  // Keep the box in step, and remember the last ticker that has options for a chart symbol that has none.
  useEffect(() => {
    setTyped(symbol);
    if (!follows || symbol === last) return;
    setLast(symbol);
    try { window.localStorage.setItem(KEY, symbol); } catch { /* per-device convenience only */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, follows]);
  // Picking here sets the chart's ticker; the cards follow it like any other change.
  const pick = (raw: string) => {
    // The cleaned spelling goes to the chart too: "SPX" typed here must reach it as "$SPX", which it can chart.
    const s = clean(raw);
    if (s) focusChart(s);
  };
  // A reading column, not the full width of the screen (owner, 2026-12-06: "stretches edge to edge").
  return (
    <section className="mx-auto w-full max-w-[1120px] space-y-4" data-testid="ticker-desk" aria-label={`One ticker: ${symbol}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border/60 bg-card/40 px-3 py-2">
        <h2 className="text-sm font-semibold">One ticker <span className="font-mono text-base">{symbol}</span></h2>
        <span className="text-[11px] text-muted-foreground">the summary first; each full workup opens below it · always the chart's ticker</span>
        {!follows && activeChart ? <span className="basis-full text-[11px] text-amber-200/90" data-testid="ticker-desk-fallback">The chart is on {activeChart}, which has no listed options: the cards below show {symbol}, the last ticker that has.</span> : null}
        <form className="ml-auto flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); pick(typed); }}>
          {PRESETS.map((s) => (
            <button key={s} type="button" onClick={() => pick(s)} aria-pressed={symbol === s} data-testid={`ticker-desk-preset-${s}`}
              className={`min-h-[44px] rounded border px-2 font-mono text-[11px] lg:min-h-0 lg:py-1 ${symbol === s ? "border-foreground/60 text-foreground" : "border-border/50 text-muted-foreground hover:text-foreground"}`}>{s}</button>
          ))}
          <Input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} className="h-9 w-24 font-mono text-xs" aria-label="Ticker" data-testid="ticker-desk-symbol" maxLength={10} />
          <button type="submit" className="min-h-[44px] rounded border border-border/60 px-3 text-xs text-muted-foreground hover:text-foreground lg:min-h-0 lg:py-1.5" data-testid="ticker-desk-go">show</button>
        </form>
      </div>
      <TickerReadCard symbol={symbol} />
      {/* Where unusual volume traded, straight under the read (owner, 2026-12-06). Needs a stock or ETF: an index has no volume. */}
      <VolumeAreasCard symbol={symbol} />
      {/* The read above is the summary. Each full workup below starts closed and loads only when opened: seen
          live 2026-12-05 the section ran 5,600 px of paragraphs under the summary. */}
      <div className="space-y-2" data-testid="ticker-desk-detail">
        <QuickDetails id="ticker-range" startClosed label={`where options price ${symbol} to finish this week, in full`}>
          <TickerRangeCard symbol={symbol} />
        </QuickDetails>
        <QuickDetails id="ticker-moves" startClosed label={`what followed past moves like today's in ${symbol} (counts)`}>
          <TickerMovesCard symbol={symbol} />
        </QuickDetails>
        <QuickDetails id="ticker-map" startClosed label={`the gamma map for ${symbol}, strike by strike`}>
          <TickerHeatmapCard symbol={symbol} />
        </QuickDetails>
        <QuickDetails id="ticker-flow" startClosed label={`every unusual option contract in ${symbol}`}>
          <TickerFlowCard symbol={symbol} />
        </QuickDetails>
        <QuickDetails id="ticker-offexchange" startClosed label={`off-exchange price levels for ${symbol}`}>
          <OffExchangeCard symbol={symbol} />
        </QuickDetails>
      </div>
      {/* Under the flow cards (HMDI-2): net call and net put premium through the session, and a chart of any
          contract in the five-minute record. Estimates from the stored record; each panel pauses off screen. */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2" data-testid="ticker-desk-premium">
        <NetPremiumPanel ticker={symbol} instanceId="desk-premium" aiTab="Chart" />
        <ContractChartPanel ticker={symbol} instanceId="desk-contract" aiTab="Chart" />
      </div>
    </section>
  );
}
