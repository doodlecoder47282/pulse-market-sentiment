// client/src/components/chart/chartData.tsx
//
// The Chart tab's price chart reads and every number it shows, in one place (HMDI-3 part 2: the Chart tab split into
// registered cards, docs/HMDI_FRAMEWORK.md section 4). Moved from ChartPanel.tsx as it was: the same requests under the
// same react-query keys (useChartData, which the Workspace's price chart panels read too; the unusual-flow peek, which
// the options-flow panels share; the insider filings, which the insider card reads; the overlays, which Active Flow
// shares), and the same computations. The price chart card calls it once; a second chart card (on a board, on another
// tab's stack) shares every fetch through the keys, so nothing polls twice.
//
// The state the chart shares with the insider card (the insider window, the labels the chart had no room for, the
// engine) is the tab's (chartTab.tsx); a collapsed or hidden chart card is not mounted, so none of this polls.
import { chartPriceNote } from "@shared/chartPriceNote";
import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useChartData, type Timeframe, type Interval } from "@/components/useChartData";
import { useLevelBook } from "@/components/levels/useLevelBook";
import { bookLines, isIndexChart } from "@shared/bookLines";
import { useAlphaNewsMarkers } from "@/components/AlphaNewsOverlay";
import { useInsiderFilings } from "@/components/InsiderFilingsCard";
import { insiderMarkers } from "@shared/insiders";
import { labelMarkers } from "@shared/insiderNotable";
import { useChartOverlays } from "@/components/chartOverlays";
import type { OverlayReport } from "@/components/LightweightCandlestick";
import { useChartEngine, useInsiderDropped, useInsiderWindow, type Engine } from "./chartTab";

export type { Engine } from "./chartTab";
export type { Timeframe, Interval } from "@/components/useChartData";

export const TIMEFRAMES: Timeframe[] = ["1D", "5D", "1M", "3M", "1Y", "5Y"];
const NO_CANDLES: Array<{ t: number }> = [];

export type ViewMode = "price" | "greeks" | "flow";

// Allowed intraday intervals per timeframe (Schwab price-history constraints)
export const INTERVAL_OPTIONS: Record<Timeframe, Interval[]> = {
  "1D": ["1m", "5m", "15m", "30m", "60m"],
  "5D": ["5m", "15m", "30m", "60m"],
  "1M": ["60m", "1d"],
  "3M": ["1d"],
  "1Y": ["1d"],
  "5Y": ["1wk"],
};

// Default interval per timeframe
export const DEFAULT_INTERVAL: Record<Timeframe, Interval> = {
  "1D": "5m",
  "5D": "30m",
  "1M": "1d",
  "3M": "1d",
  "1Y": "1d",
  "5Y": "1wk",
};

/** The price chart's view state, reads and computations for one ticker (moved from ChartPanel.tsx word for word). */
export function useChartView(activeChart: string) {
  const [tf, setTf] = useState<Timeframe>("1D");
  const [interval, setIntervalState] = useState<Interval>(DEFAULT_INTERVAL["1D"]);
  const [engine, setEngine] = useChartEngine();
  const [showGamma, setShowGamma] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>("price");
  // Alpha News indicator state — toggle, selected event, scoped to active ticker.
  const [showAlphaNews, setShowAlphaNews] = useState(true);
  const [selectedAlphaId, setSelectedAlphaId] = useState<string | null>(null);
  const alphaNews = useAlphaNewsMarkers(activeChart, showAlphaNews && viewMode === "price" && engine !== "tv");
  // Clear selection when ticker changes — events are ticker-scoped.
  useEffect(() => { setSelectedAlphaId(null); }, [activeChart]);
  // Insider filings (SEC Form 4): one read shared by the card and the chart's markers (same query key).
  const [insiderMonths] = useInsiderWindow();
  const insiderQ = useInsiderFilings(activeChart, insiderMonths);
  // Each marker a notable trade sits on carries its label (shared/insiderNotable.ts); the chart reports the labels it
  // had no room for, and the card lists them in its Details.
  const insiderMarks = useMemo(() => labelMarkers(insiderMarkers(insiderQ.data?.trades ?? []), insiderQ.data?.notable), [insiderQ.data]);
  const [, setInsiderDropped] = useInsiderDropped();
  // While this chart is mounted it reports; once it is gone (collapsed, hidden) no chart has labels to report.
  useEffect(() => { setInsiderDropped((cur) => cur ?? []); return () => setInsiderDropped(null); }, [setInsiderDropped]);
  // Track whether the user has manually picked a view this session.
  // If not, we auto-flip to "flow" when gamma is unsupported and the ticker
  // has flagged unusual contracts (B). Manual pick locks the view per ticker.
  const userTouchedViewRef = useRef<Set<string>>(new Set());
  const pickView = (mode: ViewMode) => {
    userTouchedViewRef.current.add(activeChart);
    setViewMode(mode);
  };

  const onTfChange = (newTf: Timeframe) => {
    setTf(newTf);
    // Reset interval to sensible default for new TF
    setIntervalState(DEFAULT_INTERVAL[newTf]);
  };

  // Candles and dealer levels from the one hook the Workspace's chart panels use too (same query keys).
  const { ohlcQuery, gammaQuery, gammaSupported } = useChartData(activeChart, tf, interval, { enabled: engine !== "tv" });

  // The S&P 500 draws the Session set, the numbers Signals, the Trade Desk and the Models Today view show, in index points.
  const isIndex = isIndexChart(activeChart);
  const sessionQ = useLevelBook("$SPX", isIndex, "session");
  const sessionLines = useMemo(() => (isIndex ? bookLines(sessionQ.data, activeChart, { bands: false }) : []), [isIndex, sessionQ.data, activeChart]);
  /** This chart has levels to draw, whichever set they come from. */
  const hasLevels = gammaSupported || sessionLines.length > 0;
  const levelsLoading = isIndex ? sessionQ.isLoading : gammaQuery.isLoading;

  // Lightweight peek at unusual flow contract count — drives the FLOW
  // button badge (C) and the auto-flip decision (B). Keyed by symbol only;
  // staleTime keeps this cheap when user toggles timeframes.
  const unusualPeek = useQuery<{ contracts: Array<unknown>; note?: string }>({
    queryKey: ["/api/flow/unusual", activeChart],
    queryFn: async () => {
      const r = await apiRequest(
        "GET",
        `/api/flow/unusual?symbol=${encodeURIComponent(activeChart)}`
      );
      return r.json();
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const unusualCount = unusualPeek.data?.contracts?.length ?? 0;

  const ohlc = ohlcQuery.data;
  const gamma = gammaQuery.data;

  // Overlays on the lightweight chart (HMDI-4): whale alert markers from the whale alert record and off-exchange levels by
  // source, each switched on its own (client/src/components/chartOverlays.tsx). Nothing is fetched while the price view
  // or the lightweight engine is not shown.
  const overlayOn = viewMode === "price" && engine === "lightweight";
  const ov = useChartOverlays(activeChart, ohlc?.candles ?? NO_CANDLES, overlayOn);
  // The chart reports again for each new ticker (LightweightCandlestick resets its report key on a symbol change).
  const [ovReport, setOvReport] = useState<OverlayReport | null>(null);

  // B: Auto-flip to Flow view when this ticker has no gamma walls but
  // does have flagged unusual contracts — and the user hasn't manually
  // picked a view for this ticker yet. Fires once gamma response lands.
  useEffect(() => {
    if (!activeChart) return;
    if (userTouchedViewRef.current.has(activeChart)) return;
    if (levelsLoading || unusualPeek.isLoading) return;
    if (!hasLevels && unusualCount > 0 && viewMode !== "flow") {
      setViewMode("flow");
    }
    // If gamma IS supported, we want price view by default — reset only if
    // we previously auto-flipped to flow without user intent.
    if (hasLevels && viewMode === "flow") {
      setViewMode("price");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChart, hasLevels, unusualCount, levelsLoading, unusualPeek.isLoading]);

  const priceDisplay = useMemo(() => {
    if (!ohlc || ohlc.price == null) return null;
    const up = (ohlc.changePct ?? 0) > 0;
    const down = (ohlc.changePct ?? 0) < 0;
    const color = up ? "text-emerald-400" : down ? "text-rose-400" : "text-muted-foreground";
    // The price is the last bar's close. When that bar is not current (before the open, after the close),
    // say when it is from: the page header shows the latest quote and the two differ.
    const lastBar = ohlc.candles?.[ohlc.candles.length - 1]?.t ?? null;
    return { price: ohlc.price, changePct: ohlc.changePct, color, note: chartPriceNote(lastBar, ohlc.interval, Date.now()) };
  }, [ohlc]);

  return {
    tf, interval, setIntervalState, onTfChange, engine, setEngine: setEngine as (e: Engine) => void, showGamma, setShowGamma, viewMode, pickView,
    showAlphaNews, setShowAlphaNews, selectedAlphaId, setSelectedAlphaId, alphaNews, insiderMarks, setInsiderDropped,
    ohlcQuery, gammaQuery, gammaSupported, isIndex, sessionQ, sessionLines, hasLevels, unusualCount, ohlc, gamma, overlayOn, ov, ovReport, setOvReport, priceDisplay,
  };
}
export type ChartView = ReturnType<typeof useChartView>;
