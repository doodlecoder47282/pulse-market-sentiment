// TickerContext.tsx
// Global user-managed ticker watchlist + cross-tab navigation bridge.
// In-memory only (sandbox blocks localStorage) but seeded with sensible defaults.
//
// Exposes `focusChart(symbol)` which ANY component (sector web, heatmap, WEF
// theme basket, news panel, etc) can call to:
//   1. Switch the top-level Dashboard tab to "chart"
//   2. Set it as the active chart ticker
//   3. Push to the recents list (most-recent-first, deduped, capped at 10)
// It does not add the ticker to the watchlist (HMDI-2): the watchlist is saved on the server (useSavedWatchlist),
// and every ticker clicked anywhere would fill it to its cap; the recents list holds it.

import { createContext, useContext, useState, useCallback, type ReactNode } from "react";
import { useSavedWatchlist, type WatchSaveState } from "./useSavedWatchlist";
export type { WatchSaveState } from "./useSavedWatchlist";

export type WatchlistEntry = {
  symbol: string;
  label: string;
};

// Top-level dashboard tabs — keep in sync with Dashboard.tsx <Tabs> and with shared/workspacePanels.ts TAB_KEYS, the
// list the server's layout check reads (tests/quant/workspace-layout.test.ts holds the two equal).
export type TabKey =
  | "signals"
  | "workspace"
  | "outlook"
  | "chart"
  | "models"
  | "heatseeker"
  | "tradedesk"
  | "regime"
  | "cosmos"
  | "news"
  | "takefive"
  | "edgelab"
  | "crypto";

type TickerContextValue = {
  watchlist: WatchlistEntry[];
  activeChart: string;
  recents: string[];
  activeTab: TabKey;
  setActiveTab: (t: TabKey) => void;
  setActiveChart: (sym: string) => void;
  addTicker: (sym: string, label?: string) => void;
  removeTicker: (sym: string) => void;
  /** The watchlist's save state against the server (HMDI-2). */
  watchSave: WatchSaveState;
  /** Try the watchlist's read or save again now. */
  retryWatchSave: () => void;
  /**
   * One-call bridge: route any ticker click on any tab → Chart tab with that
   * symbol loaded + remembered in recents. This is the primary API callers
   * should use for "click a ticker, jump to chart".
   */
  focusChart: (sym: string, label?: string) => void;
};


const MAX_RECENTS = 10;

const Ctx = createContext<TickerContextValue | null>(null);

export function TickerProvider({ children }: { children: ReactNode }) {
  const saved = useSavedWatchlist();
  const watchlist: WatchlistEntry[] = saved.list;
  const [activeChart, setActiveChart] = useState("SPY");
  const [recents, setRecents] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>("signals");

  const addTicker = useCallback((sym: string, label?: string) => {
    const s = saved.add(sym, label);
    if (s) setActiveChart(s);
  }, [saved.add]);

  const removeTicker = useCallback((sym: string) => {
    saved.remove(sym);
    setActiveChart((cur) => (cur === sym ? "SPY" : cur));
  }, [saved.remove]);

  const focusChart = useCallback((sym: string, _label?: string) => {
    const s = sym.trim().toUpperCase();
    if (!s) return;
    // 1. (No longer added to the saved watchlist: see the note at the top.)
    // 2. Set active chart
    setActiveChart(s);
    // 3. Push to recents (most-recent-first, deduped, capped)
    setRecents((cur) => [s, ...cur.filter((r) => r !== s)].slice(0, MAX_RECENTS));
    // 4. Switch to chart tab
    setActiveTab("chart");
  }, []);

  return (
    <Ctx.Provider
      value={{
        watchlist,
        activeChart,
        recents,
        activeTab,
        setActiveTab,
        setActiveChart,
        addTicker,
        removeTicker,
        watchSave: saved.save,
        retryWatchSave: saved.retry,
        focusChart,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useTickers() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTickers must be used within TickerProvider");
  return v;
}
