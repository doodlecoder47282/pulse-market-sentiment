// client/src/components/TickerDesk.tsx
//
// One ticker, three views (owner, 2026-12-01: "for visual effect and ease of navigation"): pick a ticker once
// and the gamma map, the unusual option activity and the off-exchange levels all show it. The choice is kept
// on this device. Each card says what it rests on; none of them is a forecast.
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import TickerReadCard from "@/components/TickerReadCard";
import TickerRangeCard from "@/components/TickerRangeCard";
import TickerMovesCard from "@/components/TickerMovesCard";
import TickerHeatmapCard from "@/components/TickerHeatmapCard";
import TickerFlowCard from "@/components/TickerFlowCard";
import OffExchangeCard from "@/components/OffExchangeCard";
import { tickerSpelling, hasListedOptions } from "@shared/tickerFlow";
import { useTickers } from "@/components/TickerContext";

const PRESETS = ["SPY", "QQQ", "NVDA", "TSLA", "AAPL", "IWM"];
const KEY = "batcave:ticker-desk";
// One spelling for all three cards (index names get "$", class shares the slash): shared/tickerFlow.ts.
const clean = tickerSpelling;

function saved(): string {
  try { const s = clean(window.localStorage.getItem(KEY) ?? ""); if (s) return s; } catch { /* storage blocked: the default below */ }
  return "SPY";
}

// The chart's ticker as this desk last saw it. Kept outside the component: the Chart tab unmounts when another
// tab is open, and a ticker clicked elsewhere (the sector web, a theme basket) changes the chart's ticker and
// opens this tab in one step. A value kept inside the component would call that the "first load" and miss it.
let lastChartSeen: string | null = null;

export default function TickerDesk() {
  const [symbol, setSymbol] = useState(saved);
  const [typed, setTyped] = useState(symbol);
  const pick = (raw: string) => {
    const s = clean(raw);
    if (!s) return;
    setTyped(s); setSymbol(s);
    try { window.localStorage.setItem(KEY, s); } catch { /* per-device convenience only */ }
  };
  // Follow the chart: a ticker chosen for the chart, here or from another tab, shows in the desk too. Only
  // when the chart's ticker CHANGES (not on the page's first load, so the remembered choice stands), and not
  // for a pair or a suffixed symbol, which has no listed options to map.
  const { activeChart } = useTickers();
  useEffect(() => {
    if (!activeChart) return;
    const first = lastChartSeen === null;
    const changed = lastChartSeen !== activeChart;
    lastChartSeen = activeChart;
    if (first || !changed || !hasListedOptions(activeChart)) return;
    pick(activeChart);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChart]);
  return (
    <section className="space-y-4" data-testid="ticker-desk" aria-label={`One ticker: ${symbol}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border/60 bg-card/40 px-3 py-2">
        <h2 className="text-sm font-semibold">One ticker <span className="font-mono text-base">{symbol}</span></h2>
        <span className="text-[11px] text-muted-foreground">the read · priced range · past moves · gamma map · unusual option activity · off-exchange levels · follows the chart's ticker</span>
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
      <TickerRangeCard symbol={symbol} />
      <TickerMovesCard symbol={symbol} />
      <TickerHeatmapCard symbol={symbol} />
      <TickerFlowCard symbol={symbol} />
      <OffExchangeCard symbol={symbol} />
    </section>
  );
}
