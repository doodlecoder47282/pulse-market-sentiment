// TickerContext.tsx
// Global user-managed ticker watchlist + cross-tab navigation bridge.
// The watchlist is saved on the server (/api/watchlist, server/watchlistStore.ts; HMDI-2), so the iPhone app and
// the Mac show the same list. Until the server answers, the default list is shown; a change made before it answers
// is saved over it. A failed save says "not saved" (watchSave) and is tried again; nothing is dropped silently.
//
// Exposes `focusChart(symbol)` which ANY component (sector web, heatmap, WEF
// theme basket, news panel, etc) can call to:
//   1. Switch the top-level Dashboard tab to "chart"
//   2. Set it as the active chart ticker
//   3. Push to the recents list (most-recent-first, deduped, capped at 10)
// It no longer adds the ticker to the saved watchlist (every ticker clicked anywhere would fill the saved list
// to its cap of 50); the recents strip holds it. "Add ticker" on the Chart tab adds to the watchlist.

import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from "react";
import { apiRequest } from "@/lib/queryClient";
import { DEFAULT_WATCHLIST, WATCHLIST_MAX, normalizeWatchSymbol, cleanLabel } from "@shared/watchlist";

export type WatchlistEntry = {
  symbol: string;
  label: string;
};

/** Where the watchlist stands against the server: loading (not answered yet), saved, saving, not_saved (with the
 *  reason; tried again), demo (the read-only sample edition saves nothing), full (at the cap, the add was refused). */
export type WatchSaveState = { state: "loading" | "saved" | "saving" | "not_saved" | "demo" | "default"; reason: string | null; updatedAtMs: number | null; full: boolean };

// Top-level dashboard tabs — keep in sync with Dashboard.tsx <Tabs>.
export type TabKey =
  | "signals"
  | "outlook"
  | "chart"
  | "models"
  | "heatseeker"
  | "tradedesk"
  | "regime"
  | "cosmos"
  | "news"
  | "cosmos"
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
  /** The watchlist's save state against the server. */
  watchSave: WatchSaveState;
  /** Try the last failed save again now. */
  retryWatchSave: () => void;
  /**
   * One-call bridge: route any ticker click on any tab → Chart tab with that
   * symbol loaded + remembered in recents. This is the primary API callers
   * should use for "click a ticker, jump to chart".
   */
  focusChart: (sym: string, label?: string) => void;
};

const DEFAULTS: WatchlistEntry[] = DEFAULT_WATCHLIST.map((e) => ({ ...e }));
const RETRY_MS = 15_000;

const MAX_RECENTS = 10;

const Ctx = createContext<TickerContextValue | null>(null);

export function TickerProvider({ children }: { children: ReactNode }) {
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(DEFAULTS);
  const [activeChart, setActiveChart] = useState("SPY");
  const [recents, setRecents] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>("signals");
  const [watchSave, setWatchSave] = useState<WatchSaveState>({ state: "loading", reason: null, updatedAtMs: null, full: false });
  // A change made on this page before the server's list arrived: the page's list wins and is saved.
  const touched = useRef(false);
  const loaded = useRef(false);
  const demo = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSeq = useRef(0);
  // The list as last set, for changes and saves made outside a render (no side effects inside state updaters).
  const listRef = useRef<WatchlistEntry[]>(DEFAULTS);

  const save = useCallback(async (list: WatchlistEntry[]) => {
    if (demo.current) { setWatchSave((w) => ({ ...w, state: "demo", reason: "the sample edition saves nothing" })); return; }
    const seq = ++saveSeq.current;
    if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
    setWatchSave((w) => ({ ...w, state: "saving", reason: null }));
    try {
      const r = await apiRequest("PUT", "/api/watchlist", { symbols: list });
      const body = await r.json();
      if (seq !== saveSeq.current) return;
      setWatchSave({ state: "saved", reason: null, updatedAtMs: body?.updatedAtMs ?? Date.now(), full: false });
    } catch (e) {
      if (seq !== saveSeq.current) return;
      const msg = String((e as Error)?.message ?? e);
      // The demo edition refuses every write (403 demo_read_only): say so, do not retry.
      if (/demo_read_only/.test(msg)) { demo.current = true; setWatchSave((w) => ({ ...w, state: "demo", reason: "the sample edition saves nothing" })); return; }
      setWatchSave((w) => ({ ...w, state: "not_saved", reason: msg.replace(/\s+/g, " ").slice(0, 140) }));
      retryTimer.current = setTimeout(() => { void save(list); }, RETRY_MS);
    }
  }, []);

  // The saved list, once per page.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await apiRequest("GET", "/api/watchlist");
        const body = await r.json() as { symbols?: WatchlistEntry[]; saved?: boolean; updatedAtMs?: number | null; storedIn?: string };
        if (!alive) return;
        loaded.current = true;
        demo.current = body?.storedIn === "demo";
        if (touched.current) { void save(listRef.current); return; }
        if (Array.isArray(body?.symbols)) { listRef.current = body.symbols; setWatchlist(body.symbols); }
        setWatchSave({ state: demo.current ? "demo" : body?.saved ? "saved" : "default", reason: demo.current ? "the sample edition saves nothing" : null, updatedAtMs: body?.updatedAtMs ?? null, full: false });
      } catch (e) {
        if (!alive) return;
        loaded.current = true;
        setWatchSave({ state: "not_saved", reason: `the saved list was not read (${String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 100)})`, updatedAtMs: null, full: false });
      }
    })();
    return () => { alive = false; if (retryTimer.current) clearTimeout(retryTimer.current); };
  }, [save]);

  const change = useCallback((next: WatchlistEntry[]) => {
    touched.current = true;
    listRef.current = next;
    setWatchlist(next);
    if (loaded.current) void save(next);
  }, [save]);

  const addTicker = useCallback((sym: string, label?: string) => {
    const s = normalizeWatchSymbol(sym);
    if (!s) return;
    const cur = listRef.current;
    const full = !cur.find((e) => e.symbol === s) && cur.length >= WATCHLIST_MAX;
    if (!full && !cur.find((e) => e.symbol === s)) change([...cur, { symbol: s, label: cleanLabel(label, s) }]);
    setWatchSave((w) => ({ ...w, full }));
    if (!full) setActiveChart(s);
  }, [change]);

  const removeTicker = useCallback((sym: string) => {
    change(listRef.current.filter((e) => e.symbol !== sym));
    setWatchSave((w) => ({ ...w, full: false }));
    setActiveChart((cur) => (cur === sym ? "SPY" : cur));
  }, [change]);

  const retryWatchSave = useCallback(() => { void save(listRef.current); }, [save]);

  const focusChart = useCallback((sym: string, _label?: string) => {
    const s = sym.trim().toUpperCase();
    if (!s) return;
    // 1. Set active chart
    setActiveChart(s);
    // 2. Push to recents (most-recent-first, deduped, capped)
    setRecents((cur) => [s, ...cur.filter((r) => r !== s)].slice(0, MAX_RECENTS));
    // 3. Switch to chart tab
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
        watchSave,
        retryWatchSave,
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
