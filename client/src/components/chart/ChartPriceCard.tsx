// client/src/components/chart/ChartPriceCard.tsx
//
// The Chart tab's price chart, one registered card (HMDI-3 part 2, docs/HMDI_FRAMEWORK.md section 4): the recents strip,
// the header with the price, the view and engine switches, the timeframe and granularity, the overlay switches and
// their Details (HMDI-4, chartOverlays.tsx; unchanged), the ceiling and floor banner, the chart (or the Greeks or Flow
// view), the footer and the older outlook. Moved from ChartPanel.tsx as it was drawn; every read and number comes from
// chartData.tsx. Multi-engine: "svg" (our custom), "lightweight" (TV open-source), "tv" (full TV widget).
//
// On the Chart tab it shows the chart's ticker; on a Workspace board, the board's (it never changes the Chart tab's
// ticker there, so the recents strip is not drawn), sized to the panel.
import { etTimeLabel } from "@shared/etTime";
import { chartEmptyLines } from "@shared/retrySoon";
import { CandlestickChart } from "@/components/CandlestickChart";
import LightweightCandlestick from "@/components/LightweightCandlestick";
import TradingViewWidget from "@/components/TradingViewWidget";
import ExposurePanel from "@/components/ExposurePanel";
import UnusualFlowPanel from "@/components/UnusualFlowPanel";
import { useTickers } from "@/components/TickerContext";
import { Zap, CandlestickChart as CsIcon, Activity, Layers, Sigma, Flame } from "lucide-react";
import GammaContextBanner, { SessionLevelsBanner } from "@/components/GammaContextBanner";
import type { BookLine } from "@shared/bookLines";
import UnavailablePanel from "@/components/UnavailablePanel";
import { AlphaNewsPanel, AlphaNewsToggle } from "@/components/AlphaNewsOverlay";
import TickerOutlookCard from "@/components/TickerOutlookCard";
import QuickDetails from "@/components/QuickDetails";
import DataStateChip from "@/components/DataStateChip";
import { OverlayToggles } from "@/components/chartOverlays";
import CardDetails from "@/components/CardDetails";
import type { PanelProps } from "@/components/panels/panelKit";
import { TIMEFRAMES, INTERVAL_OPTIONS, useChartView } from "./chartData";
import { useChartSymbol, useChartTab } from "./chartTab";

const NO_LINES: BookLine[] = [];

export default function ChartPriceCard({ ticker = null, size = null }: Partial<PanelProps>) {
  const { recents, focusChart } = useTickers();
  const { activeChart, onBoard } = useChartSymbol(ticker);
  // On the Chart tab the card's parts sit straight in the chart column's box, as they always did (the page's glass plates
  // follow the elements); elsewhere (a board, another tab's stack) they sit in a column of their own.
  const onTab = !!useChartTab() && !onBoard;
  const {
    tf, interval, setIntervalState, onTfChange, engine, setEngine, showGamma, setShowGamma, viewMode, pickView,
    showAlphaNews, setShowAlphaNews, selectedAlphaId, setSelectedAlphaId, alphaNews, insiderMarks, setInsiderDropped,
    ohlcQuery, gammaQuery, gammaSupported, isIndex, sessionQ, sessionLines, hasLevels, unusualCount, ohlc, gamma, overlayOn, ov, ovReport, setOvReport, priceDisplay,
  } = useChartView(activeChart);
  // On a board the chart takes the panel's height less the header and switches above it, in 20 px steps; on the tab, 460 px.
  const chartH = size ? Math.max(220, Math.floor((size.heightPx - 240) / 20) * 20) : 460;

  const parts = (
    <>
          {/* Recents strip — quick-flip between tickers you clicked from elsewhere */}
          {!onBoard && recents.length > 0 && (
            <div className="flex items-center gap-1.5 hscroll-contain pb-1" data-bc-image-controls="">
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
          <div className="flex flex-wrap items-center justify-between gap-3" data-chart-card="price">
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

            {/* View mode + Engine selector (in a picture: one line of what is chosen) */}
            <div className="flex flex-wrap items-center gap-2" data-bc-image-controls="">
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
              {viewMode === "price" && hasLevels && engine !== "tv" && (
                <button
                  aria-pressed={showGamma}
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
                    aria-pressed={tf === t}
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
            <div className="flex flex-wrap items-center gap-1 text-[11px]" data-bc-image-controls="">
              <span className="pr-1 uppercase tracking-wider text-muted-foreground">Granularity</span>
              {INTERVAL_OPTIONS[tf].map((iv) => (
                <button
                  key={iv}
                  aria-pressed={interval === iv}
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

          {overlayOn && <OverlayToggles ov={ov} testId="chart-overlay-toggles" />}

          {/* Engine-agnostic GEX banner — renders above every engine including
              TV, so the user always has ceiling / floor / turning point / max pain
              context with distance-from-spot. */}
          {/* 503 (Schwab chain unavailable) or failed request: state + reason,
              not the "chain wired for SPX/SPY only" note meant for other tickers. */}
          {/* In a picture the chart comes first and this banner after it (GammaContextBanner's data-bc-image-after-chart). */}
          {/* The S&P 500: the Session set from the level book, as Signals shows it. Every other ticker: its own 45-day set. */}
          {viewMode === "price" && showGamma && isIndex && (sessionQ.data || sessionQ.isError) && (
            <SessionLevelsBanner book={sessionQ.data ?? null} symbol={activeChart} spot={engine === "tv" ? null : ohlc?.price ?? null} timeframe={tf} engine={engine} />
          )}
          {viewMode === "price" && showGamma && !isIndex && gammaQuery.isError && (
            <UnavailablePanel compact title={`Option levels (${activeChart})`} error={gammaQuery.error} testId="gamma-banner-unavailable" />
          )}
          {/* Wait for this symbol's levels reply: while it is in flight there is no
              answer yet, so nothing is said (the CI acceptance test caught a
              "no levels were returned" note flashing before the reply). */}
          {viewMode === "price" && showGamma && !isIndex && !gammaQuery.isError && gamma != null && (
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
            <TradingViewWidget symbol={activeChart} interval={interval} height={size ? chartH : 640} />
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
            <div className="relative" data-bc-image-chart="">
              <LightweightCandlestick
                key={size ? chartH : undefined}
                candles={ohlc?.candles ?? []}
                gamma={gammaSupported && showGamma ? gamma!.levels : null}
                symbol={activeChart}
                height={chartH}
                showVolume
                showGamma={showGamma}
                newsMarkers={showAlphaNews ? alphaNews.markers : []}
                onMarkerClick={(id) => setSelectedAlphaId(id)}
                insiderMarkers={insiderMarks}
                onInsiderLabels={setInsiderDropped}
                flowMarkers={ov.markers}
                levelLines={ov.lines}
                bookLines={showGamma ? sessionLines : NO_LINES}
                onOverlayReport={setOvReport}
              />
              {showAlphaNews && selectedAlphaId && (
                <AlphaNewsPanel
                  ticker={activeChart}
                  selectedEventId={selectedAlphaId}
                  events={alphaNews.events}
                  onClose={() => setSelectedAlphaId(null)}
                />
              )}
              <CardDetails
                id="chart-overlays"
                label="Overlay details"
                className="mt-1 [&>button]:min-h-[44px] lg:[&>button]:min-h-[32px]"
                lines={ov.details(activeChart, ovReport)}
                ai={{ title: `Chart overlays · ${activeChart}`, order: 5, read: ov.summary, states: [ov.sample ? "sample data" : null, "whale alert markers are a day's traded premium on a contract, many trades, not one print", "off-exchange levels: FINRA inferred, Schwab sampled; neither is a print"].filter((x): x is string => !!x) }}
              />
            </div>
          ) : (
            <CandlestickChart
              candles={ohlc?.candles ?? []}
              gamma={gammaSupported && showGamma ? gamma!.levels : null}
              symbol={activeChart}
              height={chartH}
              showVolume
              showGamma={showGamma}
              bookLines={showGamma ? sessionLines : NO_LINES}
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

          {/* The ticker's outlook in the approved layout (V3, V17): the one direction call, three levels, the priced range.
              On the Chart tab it stands open under the chart; on a Workspace board, whose panels are smaller, it starts
              closed. Its news and option detail is asked for only when its own Details is open. */}
          {activeChart && (onTab ? <TickerOutlookCard ticker={activeChart} /> : (
            <QuickDetails id="chart-older-outlook" startClosed label={`${activeChart} outlook: the direction call, three levels and the priced range`}>
              <TickerOutlookCard ticker={activeChart} />
            </QuickDetails>
          ))}
          </>
          )}
    </>
  );
  return onTab ? parts : <div className="space-y-3">{parts}</div>;
}

function EngineButton({
  active, onClick, icon, label, badge,
}: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; badge?: number }) {
  return (
    <button
      aria-pressed={active}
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
