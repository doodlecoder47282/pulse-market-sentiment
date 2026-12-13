// ChartPanel.tsx
// Full Chart tab: watchlist sidebar + multi-engine candlestick chart + gamma
// overlay + intraday granularity + P/C flow strip.
// Engines: "svg" (our custom), "lightweight" (TV open-source), "tv" (full TV widget).

import { etTimeLabel } from "@shared/etTime";
import { chartEmptyLines, nextAskMs } from "@shared/retrySoon";
import { levelsMatchChart } from "@shared/chartLevels";
import { chartPriceNote } from "@shared/chartPriceNote";
import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { CandlestickChart, type Candle, type GammaLevels } from "./CandlestickChart";
import LightweightCandlestick from "./LightweightCandlestick";
import TradingViewWidget from "./TradingViewWidget";
import Mag7Panel from "./Mag7Panel";
import { FlowStrip } from "./FlowPanel";
import ExposurePanel from "./ExposurePanel";
import UnusualFlowPanel from "./UnusualFlowPanel";
import { useTickers } from "./TickerContext";
import { Plus, X, Zap, CandlestickChart as CsIcon, Activity, Layers, Sigma, Flame } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import GammaContextBanner from "./GammaContextBanner";
import UnavailablePanel from "./UnavailablePanel";
import OfiHistogram from "./OfiHistogram";
import { useAlphaNewsMarkers, AlphaNewsPanel, AlphaNewsToggle } from "./AlphaNewsOverlay";
import TickerOutlookCard from "./TickerOutlookCard";
import QuickDetails from "./QuickDetails";
import DataStateChip from "./DataStateChip";
import InsiderFilingsCard, { useInsiderFilings } from "./InsiderFilingsCard";
import ActiveFlowSection from "./ActiveFlowSection";
import { AiContextButton, AiContextProvider } from "./AiContext";
import { insiderMarkers } from "@shared/insiders";
import { labelMarkers } from "@shared/insiderNotable";

import { livePoll } from "@/lib/pollInterval";
type Timeframe = "1D" | "5D" | "1M" | "3M" | "1Y" | "5Y";
const TIMEFRAMES: Timeframe[] = ["1D", "5D", "1M", "3M", "1Y", "5Y"];

type Interval = "1m" | "5m" | "15m" | "30m" | "60m" | "1d" | "1wk";
type Engine = "svg" | "lightweight" | "tv";
type ViewMode = "price" | "greeks" | "flow";

// Allowed intraday intervals per timeframe (Schwab price-history constraints)
const INTERVAL_OPTIONS: Record<Timeframe, Interval[]> = {
  "1D": ["1m", "5m", "15m", "30m", "60m"],
  "5D": ["5m", "15m", "30m", "60m"],
  "1M": ["60m", "1d"],
  "3M": ["1d"],
  "1Y": ["1d"],
  "5Y": ["1wk"],
};

// Default interval per timeframe
const DEFAULT_INTERVAL: Record<Timeframe, Interval> = {
  "1D": "5m",
  "5D": "30m",
  "1M": "1d",
  "3M": "1d",
  "1Y": "1d",
  "5Y": "1wk",
};

type OHLCResponse = {
  symbol: string;
  displayName: string;
  timeframe: Timeframe;
  interval: string;
  price: number | null;
  prevClose: number | null;
  change: number | null;
  changePct: number | null;
  sessionHigh: number | null;
  sessionLow: number | null;
  candles: Candle[];
  asOf: number;
  /** Schwab price-history provenance (server/ohlc.ts). "empty" = Schwab answered with no bars; "unavailable" = feed/API down. */
  dataAsOfMs?: number | null;
  servedFromCache?: boolean;
  stale?: boolean;
  lastSession?: boolean;
  dataState?: "ok" | "empty" | "unavailable";
  dataReason?: string | null;
};

type GammaResponse = {
  symbol: string;
  supported: boolean;
  spot?: number;
  levels: (GammaLevels & { totalGex: number; callWallGex: number; putWallGex: number }) | null;
  /** The chain's data time in epoch seconds; null when unknown (the banner shows no time). */
  asOf?: number | null;
  /** Why levels are not supplied for this symbol (e.g. the S&P 500 index). */
  reason?: string | null;
};

export default function ChartPanel() {
  const { watchlist, activeChart, setActiveChart, addTicker, removeTicker, recents, focusChart } = useTickers();
  const [tf, setTf] = useState<Timeframe>("1D");
  const [interval, setIntervalState] = useState<Interval>(DEFAULT_INTERVAL["1D"]);
  const [engine, setEngine] = useState<Engine>("lightweight");
  const [showGamma, setShowGamma] = useState(true);
  const [newSymbol, setNewSymbol] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("price");
  // Alpha News indicator state — toggle, selected event, scoped to active ticker.
  const [showAlphaNews, setShowAlphaNews] = useState(true);
  const [selectedAlphaId, setSelectedAlphaId] = useState<string | null>(null);
  const alphaNews = useAlphaNewsMarkers(activeChart, showAlphaNews && viewMode === "price" && engine !== "tv");
  // Clear selection when ticker changes — events are ticker-scoped.
  useEffect(() => { setSelectedAlphaId(null); }, [activeChart]);
  // Insider filings (SEC Form 4): one read shared by the card and the chart's markers (same query key).
  const [insiderMonths, setInsiderMonths] = useState<12 | 24>(12);
  const insiderQ = useInsiderFilings(activeChart, insiderMonths);
  // Each marker a notable trade sits on carries its label (shared/insiderNotable.ts); the chart reports the labels it
  // had no room for, and the card lists them in its Details.
  const insiderMarks = useMemo(() => labelMarkers(insiderMarkers(insiderQ.data?.trades ?? []), insiderQ.data?.notable), [insiderQ.data]);
  const [insiderDropped, setInsiderDropped] = useState<string[]>([]);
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

  const ohlcQuery = useQuery<OHLCResponse>({
    queryKey: ["/api/ohlc", activeChart, tf, interval],
    queryFn: async () => {
      const iv = interval;
      const r = await apiRequest(
        "GET",
        `/api/ohlc?symbol=${encodeURIComponent(activeChart)}&tf=${tf}&interval=${iv}`
      );
      return r.json();
    },
    // An empty answer for a passing reason is asked again soon, whatever the hour (shared/retrySoon.ts).
    refetchInterval: (q) => {
      const d = q.state.data as OHLCResponse | undefined;
      const usual = livePoll(tf === "1D" || tf === "5D" ? 10_000 : 60_000)();
      if (d && (d.candles?.length ?? 0) === 0 && d.dataState !== "empty") {
        const soon = nextAskMs({ read: false, reason: d.dataReason ?? null, asks: q.state.dataUpdateCount + q.state.errorUpdateCount, normalMs: 5 * 60_000, spread: Math.random() });
        return Math.min(usual, soon);
      }
      return usual;
    },
    staleTime: 8_000,
    refetchOnWindowFocus: true,
    enabled: engine !== "tv", // TV widget fetches its own data
  });

  // Gamma query keyed on (symbol, timeframe) so future backend can return
  // timeframe-specific expiry buckets (weekly vs monthly vs quarterly)
  // without client churn. Today backend ignores tf and returns current
  // snapshot; we pass it anyway so QueryClient refetches when user changes tf.
  const gammaQuery = useQuery<GammaResponse>({
    queryKey: ["/api/gamma-levels", activeChart, tf],
    queryFn: async () => {
      const r = await apiRequest(
        "GET",
        `/api/gamma-levels?symbol=${encodeURIComponent(activeChart)}&tf=${tf}`
      );
      return r.json();
    },
    refetchInterval: 60_000,
    staleTime: 50_000,
  });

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
  // Draw levels only when they were computed for this chart's own underlying
  // (shared/chartLevels.ts): never SPY strikes on S&P 500 index candles.
  const gammaSupported = gamma?.supported && gamma.levels && levelsMatchChart(gamma.symbol, activeChart);

  // B: Auto-flip to Flow view when this ticker has no gamma walls but
  // does have flagged unusual contracts — and the user hasn't manually
  // picked a view for this ticker yet. Fires once gamma response lands.
  useEffect(() => {
    if (!activeChart) return;
    if (userTouchedViewRef.current.has(activeChart)) return;
    if (gammaQuery.isLoading || unusualPeek.isLoading) return;
    if (!gammaSupported && unusualCount > 0 && viewMode !== "flow") {
      setViewMode("flow");
    }
    // If gamma IS supported, we want price view by default — reset only if
    // we previously auto-flipped to flow without user intent.
    if (gammaSupported && viewMode === "flow") {
      setViewMode("price");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChart, gammaSupported, unusualCount, gammaQuery.isLoading, unusualPeek.isLoading]);

  const handleAdd = () => {
    if (!newSymbol.trim()) return;
    addTicker(newSymbol);
    setNewSymbol("");
  };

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

  return (
    <AiContextProvider tab="Chart">
    <div className="space-y-4" data-testid="chart-panel-wrapper">
      {/* The chart first (seen live 2026-12-01: three market-wide panels, 600 px, sat above it on a tab that is
          about one ticker). They follow the chart in a closed section; closed, they make no requests. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[220px_1fr]" data-testid="chart-panel">
        {/* Watchlist sidebar */}
        <aside className="min-w-0 space-y-2 rounded-xl border border-border/60 bg-card/40 p-3">
          <div className="mb-1 flex items-center justify-between">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Watchlist</div>
            <Badge variant="outline" className="text-[11px]">{watchlist.length}</Badge>
          </div>

          <div className="flex gap-1">
            <Input
              placeholder="Add ticker"
              value={newSymbol}
              onChange={(e) => setNewSymbol(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); }}
              className="h-7 px-2 text-xs"
              data-testid="input-add-ticker"
            />
            <Button size="sm" variant="outline" onClick={handleAdd} className="h-7 px-2" data-testid="button-add-ticker">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>

          {/* Phone/tablet: a two- or three-up grid keeps the list short above the chart; desktop: the rail. */}
          <div className="grid grid-cols-2 gap-1 pt-1 sm:grid-cols-3 lg:grid-cols-1">
            {watchlist.map((w) => {
              const isActive = w.symbol === activeChart;
              return (
                <div
                  key={w.symbol}
                  className={[
                    "group flex min-w-0 items-center gap-1 rounded-md border px-2 py-1.5 transition cursor-pointer",
                    isActive ? "border-cyan-500/50 bg-cyan-500/10" : "border-border/40 hover:border-border",
                  ].join(" ")}
                  onClick={() => setActiveChart(w.symbol)}
                  data-testid={`watchlist-${w.symbol}`}
                >
                  <span className={`truncate text-xs font-semibold ${isActive ? "text-cyan-300" : ""}`}>{w.label}</span>
                  <div className="ml-auto flex items-center gap-1">
                    {w.symbol === "SPY" && (
                      <Zap className="h-2.5 w-2.5 text-amber-400" aria-label="Gamma available" />
                    )}
                    <button
                      onClick={(e) => { e.stopPropagation(); removeTicker(w.symbol); }}
                      aria-label={`Remove ${w.label}`}
                      className="flex h-11 w-11 items-center justify-center text-muted-foreground opacity-100 hover:text-rose-400 sm:h-auto sm:w-auto sm:opacity-0 sm:group-hover:opacity-100"
                      data-testid={`remove-${w.symbol}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

        </aside>

        {/* Main chart area */}
        <section className="min-w-0 space-y-3 rounded-xl border border-border/60 bg-card/40 p-3 sm:p-4">
          {/* Recents strip — quick-flip between tickers you clicked from elsewhere */}
          {recents.length > 0 && (
            <div className="flex items-center gap-1.5 hscroll-contain pb-1">
              <span className="shrink-0 text-[11px] uppercase tracking-wider text-muted-foreground">Recent</span>
              {recents.map((sym) => (
                <button
                  key={sym}
                  onClick={() => focusChart(sym)}
                  className={[
                    "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold transition",
                    sym === activeChart
                      ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-200"
                      : "border-border/50 text-muted-foreground hover:border-cyan-500/40 hover:text-cyan-200",
                  ].join(" ")}
                  data-testid={`recent-${sym}`}
                >
                  {sym}
                </button>
              ))}
            </div>
          )}

          {/* Chart header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <div className="text-2xl font-bold tracking-tight" data-testid="text-chart-symbol">{activeChart}</div>
              {priceDisplay && engine !== "tv" && (
                <>
                  <div className="font-mono text-xl tabular-nums">
                    {priceDisplay.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </div>
                  <div className={`font-mono text-sm tabular-nums ${priceDisplay.color}`}>
                    {priceDisplay.changePct != null
                      ? `${priceDisplay.changePct >= 0 ? "+" : ""}${priceDisplay.changePct.toFixed(2)}%`
                      : "—"}
                  </div>
                  {priceDisplay.note && (
                    <div className="text-[11px] text-muted-foreground" data-testid="text-chart-price-note">{priceDisplay.note}</div>
                  )}
                </>
              )}
              {ohlc && engine !== "tv" && (
                <div className="text-[11px] text-muted-foreground">{ohlc.displayName}</div>
              )}
            </div>

            {/* View mode + Engine selector */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-md border border-border/40 p-0.5" data-testid="view-selector">
                <EngineButton active={viewMode === "price"} onClick={() => pickView("price")} icon={<CsIcon className="h-3 w-3" />} label="Price" />
                <EngineButton active={viewMode === "greeks"} onClick={() => pickView("greeks")} icon={<Sigma className="h-3 w-3" />} label="Greeks" />
                <EngineButton
                  active={viewMode === "flow"}
                  onClick={() => pickView("flow")}
                  icon={<Flame className="h-3 w-3" />}
                  label="Flow"
                  badge={unusualCount > 0 ? unusualCount : undefined}
                />
              </div>
              {viewMode === "price" && (
              <div className="flex rounded-md border border-border/40 p-0.5" data-testid="engine-selector">
                <EngineButton active={engine === "svg"} onClick={() => setEngine("svg")} icon={<Activity className="h-3 w-3" />} label="SVG" />
                <EngineButton active={engine === "lightweight"} onClick={() => setEngine("lightweight")} icon={<CsIcon className="h-3 w-3" />} label="Light" />
                <EngineButton active={engine === "tv"} onClick={() => setEngine("tv")} icon={<Layers className="h-3 w-3" />} label="TV" />
              </div>
              )}
              {viewMode === "price" && gammaSupported && engine !== "tv" && (
                <button
                  onClick={() => setShowGamma((v) => !v)}
                  className={[
                    "flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold uppercase tracking-wider transition",
                    showGamma ? "border-amber-500/50 bg-amber-500/10 text-amber-300" : "border-border/40 text-muted-foreground hover:text-foreground",
                  ].join(" ")}
                  data-testid="toggle-gamma"
                >
                  <Zap className="h-3 w-3" /> Gamma {showGamma ? "On" : "Off"}
                </button>
              )}
              {viewMode === "price" && engine !== "tv" && (
                <AlphaNewsToggle
                  enabled={showAlphaNews}
                  count={alphaNews.markers.length}
                  onToggle={() => setShowAlphaNews((v) => !v)}
                />
              )}
              {viewMode === "price" && (
              <div className="flex rounded-md border border-border/40 p-0.5">
                {TIMEFRAMES.map((t) => (
                  <button
                    key={t}
                    onClick={() => onTfChange(t)}
                    className={[
                      "rounded px-2 py-0.5 text-[11px] font-semibold tracking-wider transition",
                      tf === t ? "bg-cyan-500/20 text-cyan-300" : "text-muted-foreground hover:text-foreground",
                    ].join(" ")}
                    data-testid={`tf-${t}`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              )}
            </div>
          </div>

          {/* Interval sub-row */}
          {viewMode === "price" && INTERVAL_OPTIONS[tf].length > 1 && (
            <div className="flex flex-wrap items-center gap-1 text-[11px]">
              <span className="pr-1 uppercase tracking-wider text-muted-foreground">Granularity</span>
              {INTERVAL_OPTIONS[tf].map((iv) => (
                <button
                  key={iv}
                  onClick={() => setIntervalState(iv)}
                  className={[
                    "rounded border px-1.5 py-0.5 font-mono uppercase tracking-wider transition",
                    interval === iv
                      ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-300"
                      : "border-border/40 text-muted-foreground hover:text-foreground",
                  ].join(" ")}
                  data-testid={`iv-${iv}`}
                >
                  {iv}
                </button>
              ))}
            </div>
          )}

          {/* Engine-agnostic GEX banner — renders above every engine including
              TV, so the user always has ceiling / floor / turning point / max pain
              context with distance-from-spot. */}
          {/* 503 (Schwab chain unavailable) or failed request: state + reason,
              not the "chain wired for SPX/SPY only" note meant for other tickers. */}
          {viewMode === "price" && showGamma && gammaQuery.isError && (
            <UnavailablePanel compact title={`Ceiling and floor (${activeChart})`} error={gammaQuery.error} testId="gamma-banner-unavailable" />
          )}
          {/* Wait for this symbol's levels reply: while it is in flight there is no
              answer yet, so nothing is said (the CI acceptance test caught a
              "no levels were returned" note flashing before the reply). */}
          {viewMode === "price" && showGamma && !gammaQuery.isError && gamma != null && (
            <GammaContextBanner
              spot={
                engine === "tv"
                  ? gamma?.spot ?? null
                  : ohlc?.price ?? gamma?.spot ?? null
              }
              levels={gamma?.levels ?? null}
              symbol={activeChart}
              supported={!!gammaSupported}
              unsupportedReason={gamma?.reason ?? (gamma?.supported && gamma.levels && !gammaSupported ? `levels were computed for ${gamma.symbol}, not ${activeChart}` : null)}
              asOf={gamma?.asOf}
              timeframe={tf}
              engine={engine}
            />
          )}

          {/* Greeks view: exposure profile panel */}
          {viewMode === "greeks" ? (
            <ExposurePanel symbol={activeChart} />
          ) : viewMode === "flow" ? (
            <UnusualFlowPanel symbol={activeChart} />
          ) : (
          <>
          {/* The chart — engine-specific */}
          {engine === "tv" ? (
            <TradingViewWidget symbol={activeChart} interval={interval} height={640} />
          ) : ohlcQuery.isLoading && !ohlc ? (
            <div className="flex h-[440px] items-center justify-center rounded-lg border border-border/40 bg-muted/10 text-sm text-muted-foreground">
              Loading candles…
            </div>
          ) : ohlcQuery.isError ? (
            <div className="flex h-[440px] items-center justify-center rounded-lg border border-rose-500/40 bg-rose-500/5 text-sm text-rose-400">
              Failed to load candles. Try another ticker.
            </div>
          ) : (ohlc?.candles?.length ?? 0) === 0 ? (
            ohlc?.dataState === "empty" ? (
              // Schwab answered, but with no bars (closed session, new listing, no history for this window).
              <div className="flex h-[440px] flex-col items-center justify-center gap-1 rounded-lg border border-border/40 bg-muted/10 text-center" data-testid="chart-empty">
                <DataStateChip state="no_data" reason={ohlc.dataReason} asOf={ohlc.dataAsOfMs ?? null} source="Schwab" showAge />
                <span className="text-sm font-medium text-muted-foreground">Schwab returned no bars for {activeChart} in this window</span>
                <span className="text-xs text-muted-foreground">the feed is up; try another interval or timeframe</span>
              </div>
            ) : (
              <div className="flex h-[440px] flex-col items-center justify-center gap-1 rounded-lg border border-border/40 bg-muted/10 text-center" data-testid="chart-feed-down">
                <DataStateChip state="unavailable" reason={ohlc?.dataReason} source="Schwab" />
                <span className="text-sm font-medium text-muted-foreground">{chartEmptyLines(ohlc?.dataReason, activeChart).title}</span>
                <span className="max-w-md text-xs text-muted-foreground">{chartEmptyLines(ohlc?.dataReason, activeChart).sub}</span>
              </div>
            )
          ) : engine === "lightweight" ? (
            <div className="relative">
              <LightweightCandlestick
                candles={ohlc?.candles ?? []}
                gamma={gammaSupported && showGamma ? gamma!.levels : null}
                symbol={activeChart}
                height={460}
                showVolume
                showGamma={showGamma}
                newsMarkers={showAlphaNews ? alphaNews.markers : []}
                onMarkerClick={(id) => setSelectedAlphaId(id)}
                insiderMarkers={insiderMarks}
                onInsiderLabels={setInsiderDropped}
              />
              {showAlphaNews && selectedAlphaId && (
                <AlphaNewsPanel
                  ticker={activeChart}
                  selectedEventId={selectedAlphaId}
                  events={alphaNews.events}
                  onClose={() => setSelectedAlphaId(null)}
                />
              )}
            </div>
          ) : (
            <CandlestickChart
              candles={ohlc?.candles ?? []}
              gamma={gammaSupported && showGamma ? gamma!.levels : null}
              symbol={activeChart}
              height={460}
              showVolume
              showGamma={showGamma}
            />
          )}

          {/* Footer stats — operator-relevant only */}
          {ohlc && ohlc.candles.length > 0 && engine !== "tv" && (
            <div className="grid grid-cols-2 gap-2 border-t border-border/40 pt-2 text-[11px] md:grid-cols-3">
              <Stat label="Range" value={`${ohlc.sessionLow?.toFixed(2) ?? "—"} – ${ohlc.sessionHigh?.toFixed(2) ?? "—"}`} />
              <Stat label="Prev close" value={ohlc.prevClose?.toFixed(2) ?? "—"} />
              <Stat label="Updated" value={etTimeLabel(ohlc.asOf * 1000)} />
              <div className="col-span-2 md:col-span-3 flex flex-wrap items-center gap-2" data-testid="chart-data-state">
                <DataStateChip
                  state={ohlc.dataState ?? "unknown"}
                  reason={ohlc.dataReason}
                  asOf={ohlc.dataAsOfMs ?? null}
                  stale={ohlc.stale}
                  lastSession={ohlc.lastSession}
                  source="Schwab bars"
                  showAge
                />
                {ohlc.servedFromCache && (
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-amber-300" title="Last good Schwab response re-served from the server cache, with its real as-of time">
                    cached
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Single-name outlook — news + social + positioning fusion w/ LLM verdict */}
          {/* One outlook per ticker (owner, 2026-12-01): the read and the play card under the chart are it. This
              older card (news and social tone, pivot magnets, the projection cone) stays one tap away; its
              verdict is tone only and is no longer shown beside the read. */}
          {activeChart && (
            <QuickDetails id="chart-older-outlook" startClosed label={`${activeChart}: news and social tone, pivot magnets and the projection cone`}>
              <TickerOutlookCard ticker={activeChart} />
            </QuickDetails>
          )}
          </>
          )}

          {/* Active Flow for this ticker (owner, 2026-12-13): latest whale alerts, whales still open, inferred spreads and
              inferred dark pool levels. Then insider filings (SEC Form 4), in every view (owner, 2026-12-12). Copy for AI holds both. */}
          {activeChart && (
            <div className="space-y-2">
              <div className="ml-auto w-fit"><AiContextButton testId="ai-context-copy-chart" className="!min-h-[44px]" /></div>
              <ActiveFlowSection symbol={activeChart} />
              <InsiderFilingsCard symbol={activeChart} months={insiderMonths} onMonths={setInsiderMonths} droppedLabels={engine === "lightweight" ? insiderDropped : undefined} />
            </div>
          )}
        </section>
      </div>

      <QuickDetails id="chart-context" startClosed label="the wider market: the seven largest stocks, put/call flow and signed tick volume">
        <Mag7Panel />

        {/* Flow strip for a quick P/C read */}
        <FlowStrip />

        {/* Signed tick volume — 1-min SPY bars, tick rule (not Lee-Ready, not book OFI) */}
        <OfiHistogram />
      </QuickDetails>
    </div>
    </AiContextProvider>
  );
}

function EngineButton({
  active, onClick, icon, label, badge,
}: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; badge?: number }) {
  return (
    <button
      onClick={onClick}
      className={[
        "flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider transition",
        active ? "bg-cyan-500/20 text-cyan-300" : "text-muted-foreground hover:text-foreground",
      ].join(" ")}
      data-testid={`engine-${label.toLowerCase()}`}
    >
      {icon} {label}
      {badge != null && badge > 0 && (
        <span
          className={[
            "ml-0.5 rounded-full px-1 py-px font-mono text-[11px] tabular-nums leading-none",
            active
              ? "bg-amber-500/30 text-amber-200"
              : "bg-amber-500/20 text-amber-300",
          ].join(" ")}
          data-testid={`badge-${label.toLowerCase()}`}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="font-mono tabular-nums">{value}</div>
    </div>
  );
}
