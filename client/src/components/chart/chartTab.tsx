// client/src/components/chart/chartTab.tsx
//
// What the Chart tab's cards share (HMDI-3 part 2: the tab split into registered cards, docs/HMDI_FRAMEWORK.md
// section 4), kept light so a card on a Workspace board does not pull the chart in with it:
//   - the One ticker rule (moved from TickerDesk.tsx as it was): the cards under the chart always show the chart's
//     ticker, or the last ticker that has listed options when the chart's has none (shared/tickerFlow.ts deskSymbol);
//   - the insider window (the card's 12 or 24 months, which the chart's markers read through the same query), the
//     marker labels the chart had no room for, and the chart's engine (the insider card names dropped labels only
//     under the lightweight chart).
// On the Chart tab <ChartTabProvider> holds them once for every card. A card on another tab's stack or on a Workspace
// board has no provider: it keeps its own (the insider window starts at 12 months, no chart reports labels to it).
import { createContext, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useTickers } from "@/components/TickerContext";
import { tickerSpelling, deskSymbol } from "@shared/tickerFlow";

export type Engine = "svg" | "lightweight" | "tv";

const KEY = "batcave:ticker-desk";
// One spelling for all three cards (index names get "$", class shares the slash): shared/tickerFlow.ts.
export const clean = tickerSpelling;

function saved(): string {
  try { const s = clean(window.localStorage.getItem(KEY) ?? ""); if (s) return s; } catch { /* storage blocked: the default below */ }
  return "SPY";
}

/** The One ticker for the cards under the chart (moved from TickerDesk.tsx): the symbol, whether it follows the chart, and the pick. */
function useDeskCompute() {
  // One ticker for the whole tab (owner, 2026-12-01: the chart showed SPY while the cards under it showed
  // SNDK): the cards always show the chart's ticker, and picking one here changes the chart too. Rule and
  // the one exception (a chart symbol with no listed options): deskSymbol in shared/tickerFlow.ts.
  const { activeChart, focusChart } = useTickers();
  const [last, setLast] = useState(saved);
  const { symbol, follows } = deskSymbol(activeChart, last);
  // Remember the last ticker that has options for a chart symbol that has none.
  useEffect(() => {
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
  return { symbol, follows, activeChart, pick };
}
export type Desk = ReturnType<typeof useDeskCompute> & { /** On a Workspace board: the board's ticker, and no picker (the board never moves the Chart tab). */ onBoard: boolean };

interface ChartTabState {
  desk: ReturnType<typeof useDeskCompute>;
  insiderMonths: 12 | 24;
  setInsiderMonths: Dispatch<SetStateAction<12 | 24>>;
  /** The notable-trade labels the chart had no room for; null while no chart is drawn on the tab. */
  insiderDropped: string[] | null;
  setInsiderDropped: Dispatch<SetStateAction<string[] | null>>;
  engine: Engine;
  setEngine: Dispatch<SetStateAction<Engine>>;
}

const Ctx = createContext<ChartTabState | null>(null);

/** The Chart tab's shared state, once for every card under it. */
export function ChartTabProvider({ children }: { children: ReactNode }) {
  const desk = useDeskCompute();
  const [insiderMonths, setInsiderMonths] = useState<12 | 24>(12);
  const [insiderDropped, setInsiderDropped] = useState<string[] | null>(null);
  const [engine, setEngine] = useState<Engine>("lightweight");
  const v = useMemo(() => ({ desk, insiderMonths, setInsiderMonths, insiderDropped, setInsiderDropped, engine, setEngine }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [desk.symbol, desk.follows, desk.activeChart, insiderMonths, insiderDropped, engine]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

/** The Chart tab's shared state, or null for a card drawn off the tab (another tab's stack, a Workspace board). */
export function useChartTab(): ChartTabState | null {
  return useContext(Ctx);
}

/** The tab's value when the card is on the Chart tab, else the card's own. */
function useShared<T>(tabValue: T | undefined, tabSet: Dispatch<SetStateAction<T>> | undefined, init: T): [T, Dispatch<SetStateAction<T>>] {
  const [own, setOwn] = useState<T>(init);
  return tabSet ? [tabValue as T, tabSet] : [own, setOwn];
}
export function useInsiderWindow(): [12 | 24, Dispatch<SetStateAction<12 | 24>>] {
  const t = useChartTab();
  return useShared<12 | 24>(t?.insiderMonths, t?.setInsiderMonths, 12);
}
export function useChartEngine(): [Engine, Dispatch<SetStateAction<Engine>>] {
  const t = useChartTab();
  return useShared<Engine>(t?.engine, t?.setEngine, "lightweight");
}
export function useInsiderDropped(): [string[] | null, Dispatch<SetStateAction<string[] | null>>] {
  const t = useChartTab();
  return useShared<string[] | null>(t?.insiderDropped, t?.setInsiderDropped, null);
}

/**
 * The ticker a card under the chart shows. On a Workspace board (`ticker` given): the board's, with no picker. On the
 * Chart tab: the tab's One ticker. Elsewhere (another tab's stack): the same rule, computed by the card itself.
 */
export function useDesk(ticker: string | null): Desk {
  const t = useChartTab();
  const own = useDeskCompute();
  if (ticker) return { symbol: clean(ticker) || ticker, follows: true, activeChart: own.activeChart, pick: own.pick, onBoard: true };
  return { ...(t?.desk ?? own), onBoard: false };
}

/** The chart's ticker for a chart card: the board's on a Workspace board, else the Chart tab's (activeChart). */
export function useChartSymbol(ticker: string | null): { activeChart: string; onBoard: boolean } {
  const { activeChart } = useTickers();
  return ticker ? { activeChart: ticker, onBoard: true } : { activeChart, onBoard: false };
}
