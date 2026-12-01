// client/src/components/TickerDesk.tsx
//
// One ticker, three views (owner, 2026-12-01: "for visual effect and ease of navigation"): pick a ticker once
// and the gamma map, the unusual option activity and the off-exchange levels all show it. The choice is kept
// on this device. Each card says what it rests on; none of them is a forecast.
import { useState } from "react";
import { Input } from "@/components/ui/input";
import TickerHeatmapCard from "@/components/TickerHeatmapCard";
import TickerFlowCard from "@/components/TickerFlowCard";
import OffExchangeCard from "@/components/OffExchangeCard";
import { tickerSpelling } from "@shared/tickerFlow";

const PRESETS = ["SPY", "QQQ", "NVDA", "TSLA", "AAPL", "IWM"];
const KEY = "batcave:ticker-desk";
// One spelling for all three cards (index names get "$", class shares the slash): shared/tickerFlow.ts.
const clean = tickerSpelling;

function saved(): string {
  try { const s = clean(window.localStorage.getItem(KEY) ?? ""); if (s) return s; } catch { /* storage blocked: the default below */ }
  return "SPY";
}

export default function TickerDesk() {
  const [symbol, setSymbol] = useState(saved);
  const [typed, setTyped] = useState(symbol);
  const pick = (raw: string) => {
    const s = clean(raw);
    if (!s) return;
    setTyped(s); setSymbol(s);
    try { window.localStorage.setItem(KEY, s); } catch { /* per-device convenience only */ }
  };
  return (
    <section className="space-y-4" data-testid="ticker-desk" aria-label={`One ticker: ${symbol}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border/60 bg-card/40 px-3 py-2">
        <h2 className="text-sm font-semibold">One ticker <span className="font-mono text-base">{symbol}</span></h2>
        <span className="text-[11px] text-muted-foreground">gamma map · unusual option activity · off-exchange levels</span>
        <form className="ml-auto flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); pick(typed); }}>
          {PRESETS.map((s) => (
            <button key={s} type="button" onClick={() => pick(s)} aria-pressed={symbol === s} data-testid={`ticker-desk-preset-${s}`}
              className={`min-h-[44px] rounded border px-2 font-mono text-[11px] lg:min-h-0 lg:py-1 ${symbol === s ? "border-foreground/60 text-foreground" : "border-border/50 text-muted-foreground hover:text-foreground"}`}>{s}</button>
          ))}
          <Input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} className="h-9 w-24 font-mono text-xs" aria-label="Ticker" data-testid="ticker-desk-symbol" maxLength={10} />
          <button type="submit" className="min-h-[44px] rounded border border-border/60 px-3 text-xs text-muted-foreground hover:text-foreground lg:min-h-0 lg:py-1.5" data-testid="ticker-desk-go">show</button>
        </form>
      </div>
      <TickerHeatmapCard symbol={symbol} />
      <TickerFlowCard symbol={symbol} />
      <OffExchangeCard symbol={symbol} />
    </section>
  );
}
