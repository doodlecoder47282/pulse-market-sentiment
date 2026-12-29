// A price chart panel: one ticker's candles (today in 5-minute candles unless the reader picks another window or candle
// size: 5 minutes to one month, owner review Dec 20, 2026, R-W11; the pick is kept on the panel) with the 45-day walls and
// turning point drawn when they were computed for this ticker. On the S&P 500 index the levels are the level book's Session set, in index
// points (R-W18), and any ticker can add its level bands (R-W19): shared/bookLines.ts. Candles and levels come from useChartData, the hook the Chart tab reads
// through, so a chart here and on the Chart tab share one fetch. The Chart tab's own ticker is never changed.
import LevelSetChip from "@/components/levels/LevelSetChip";
import { useLevelBook } from "@/components/levels/useLevelBook";
import { bandsState, bookLines, bookLinesDetails, isIndexChart } from "@shared/bookLines";
import { CHART_LEVEL_WORDS } from "@shared/chartBannerWords";
import { asOfToMs } from "@shared/asOfTime";
import { bookSet, levelSetChip } from "@shared/levelBook";
import { useEffect, useMemo, useRef, useState } from "react";
import LightweightCandlestick, { type OverlayReport } from "@/components/LightweightCandlestick";
import { OverlayToggles, useChartOverlays } from "@/components/chartOverlays";
import DataStateChip from "@/components/DataStateChip";
import CardDetails from "@/components/CardDetails";
import { useChartData, type Interval, type Timeframe } from "@/components/useChartData";
import { DEFAULT_PRICE_VIEW, PRICE_VIEWS, checkPanelView, type PanelView } from "@shared/workspacePanels";
import { chartPriceNote } from "@shared/chartPriceNote";
import { WHALE_MARKER_DELAY } from "@shared/chartOverlays";
import { fullStamp } from "../stamp";
import type { PanelProps } from "../registry";

const px = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NO_CANDLES: Array<{ t: number }> = [];
/** The windows and candle sizes in plain words, for labels, Details and Copy for AI. */
const WINDOW_WORDS: Record<string, string> = { "1D": "today", "5D": "the last 5 sessions", "1M": "the last month" };
const CANDLE_WORDS: Record<string, string> = { "5m": "5-minute", "15m": "15-minute", "30m": "30-minute", "60m": "60-minute", "1d": "daily" };
/** Around the chart inside the card: the card's border (2 px), 16 px of padding, two 4 px gaps, the chart's own frame and
 *  one line of its key (17 px and 3 px over it), 69 px in all, with 1 px to spare. */
const CHROME_PX = 70;
/** A line of the level key with its gap. */
const KEY_LINE_PX = 20;
/** The Details row closed: 44 px under 1024 px, about 32 px above, with its rule and padding. */
const DETAILS_ROW_MAX = 52;
const SEG = "min-h-[44px] min-w-[44px] px-2 font-mono text-[13px] font-semibold tabular-nums lg:min-h-[28px] lg:min-w-[34px]";

/** The window and candle-size switches: one group each, the candle sizes those the window offers. */
function ViewPicker({ id, view, onPick, menu }: { id: string; view: PanelView; onPick: (v: PanelView) => void; /** Under 1024 px: one menu, so the chart keeps its height. */ menu: boolean }) {
  const sizes = PRICE_VIEWS[view.tf] ?? [];
  if (menu) {
    return (
      <select aria-label="Chart window and candle size" value={`${view.tf}|${view.interval}`} data-word-budget="data" data-testid={`ws-chart-view-${id}`} data-tf={view.tf} data-interval={view.interval} data-bc-image-controls=""
        onChange={(e) => { const [tf, interval] = e.target.value.split("|"); onPick({ tf, interval }); }}
        className="ml-auto h-11 min-w-[104px] rounded-md border border-border/50 bg-background px-2 font-mono text-[16px] tabular-nums text-foreground">
        {Object.entries(PRICE_VIEWS).flatMap(([tf, ivs]) => ivs.map((iv) => <option key={`${tf}|${iv}`} value={`${tf}|${iv}`}>{tf} · {iv}</option>))}
      </select>
    );
  }
  return (
    <div className="ml-auto flex flex-wrap items-center gap-1.5" data-word-budget="data" data-testid={`ws-chart-view-${id}`} data-tf={view.tf} data-interval={view.interval} data-bc-image-controls="">
      <div className="flex overflow-hidden rounded-md border border-border/50" role="group" aria-label="Chart window">
        {Object.keys(PRICE_VIEWS).map((tf) => (
          <button key={tf} type="button" aria-pressed={view.tf === tf} title={`Show ${WINDOW_WORDS[tf]}`} data-testid={`ws-chart-tf-${id}-${tf}`}
            onClick={() => onPick({ tf, interval: PRICE_VIEWS[tf].includes(view.interval) ? view.interval : PRICE_VIEWS[tf][0] })}
            className={`${SEG} ${view.tf === tf ? "bg-foreground/15 text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{tf}</button>
        ))}
      </div>
      {sizes.length > 1 && (
        <div className="flex overflow-hidden rounded-md border border-border/50" role="group" aria-label="Candle size">
          {sizes.map((iv) => (
            <button key={iv} type="button" aria-pressed={view.interval === iv} title={`${CANDLE_WORDS[iv]} candles`} data-testid={`ws-chart-iv-${id}-${iv}`}
              onClick={() => onPick({ tf: view.tf, interval: iv })}
              className={`${SEG} ${view.interval === iv ? "bg-foreground/15 text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{iv}</button>
          ))}
        </div>
      )}
      {sizes.length === 1 && <span className="font-mono text-[13px] text-muted-foreground" data-word-budget="data">{CANDLE_WORDS[sizes[0]]}</span>}
    </div>
  );
}

/** The level bands' switch, kept in this browser. Unset: on for the index, whose book the chart already reads; off elsewhere. */
const BANDS_KEY = "batcave:chart-bands";
function savedBands(): boolean | null {
  try { const v = window.localStorage.getItem(BANDS_KEY); return v === "1" ? true : v === "0" ? false : null; } catch { return null; }
}

export default function PriceChartPanel({ ticker, instanceId, size, view: saved, onView }: PanelProps) {
  const symbol = ticker ?? "SPY";
  // The saved view when the board holds one; a pick is shown at once and saved on the panel (a read-only or demo
  // board keeps it for this visit).
  const [picked, setPicked] = useState<PanelView | null>(null);
  const view = picked ?? checkPanelView("price-chart", saved) ?? DEFAULT_PRICE_VIEW;
  const pickView = (v: PanelView) => { setPicked(v); onView?.(v); };
  const { ohlcQuery, gammaQuery, ohlc, gamma, gammaSupported } = useChartData(symbol, view.tf as Timeframe, view.interval as Interval);
  const index = isIndexChart(symbol);
  const [bandsPick, setBandsPick] = useState<boolean | null>(savedBands);
  const bands = bandsPick ?? index;
  const pickBands = () => { const next = !bands; setBandsPick(next); try { window.localStorage.setItem(BANDS_KEY, next ? "1" : "0"); } catch { /* kept for this visit */ } };
  const bookQ = useLevelBook(index ? "$SPX" : symbol, index || bands);
  const book = index || bands ? bookQ.data ?? null : null;
  const ownLines = useMemo(() => bookLines(book, symbol, { bands }), [book, symbol, bands]);
  const bandSt = bandsState(book, symbol, bookQ.isError);
  const bookSets = (["session", "expiryMap"] as const).map((id) => bookSet(book, id)).filter((s) => !!s && s.levels.length > 0 && (s.set === "session" ? index : ownLines.some((l) => l.levels.some((x) => x.set === "expiryMap"))));
  // The chart takes the panel's height less the price line above it, the overlay switches (measured: they wrap on a
  // narrow panel), the Details row below it (measured too: 44 px under 1024 px, less above; review of #392: at 1440 px
  // the row was cut in half under a fixed allowance), the card's padding and gaps and the chart's own footer
  // (CHROME_PX); in 10 px steps so a resize does not rebuild it each pixel. An open Details is counted as its closed
  // row, so opening it scrolls the card rather than rebuilding the chart.
  const togglesRef = useRef<HTMLDivElement | null>(null);
  const detailsRef = useRef<HTMLDivElement | null>(null);
  const [toggleH, setToggleH] = useState(72);
  const [toggleW, setToggleW] = useState(0);
  // The key under the chart: the tallest it has been for this ticker, so a level leaving the plot does not rebuild the chart.
  const [key, setKey] = useState<{ symbol: string; px: number }>({ symbol: "", px: 0 });
  const [detailsH, setDetailsH] = useState(DETAILS_ROW_MAX);
  useEffect(() => {
    const top = togglesRef.current, det = detailsRef.current;
    if (!top || !det || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const h = Math.ceil(top.getBoundingClientRect().height);
      setToggleW(Math.round(top.getBoundingClientRect().width));
      setToggleH((cur) => (Math.abs(cur - h) > 2 ? h : cur));
      const d = Math.min(DETAILS_ROW_MAX, Math.ceil(det.getBoundingClientRect().height));
      setDetailsH((cur) => (Math.abs(cur - d) > 2 ? d : cur));
    });
    ro.observe(top); ro.observe(det);
    return () => ro.disconnect();
  }, []);
  // Under 1024 px the window and candle switches are one menu and the overlay switches carry short names on one row
  // (review of #392: three or four rows of switches left a chart 140 to 170 px tall).
  const narrow = !!size && (size.cls === "phone" || size.cls === "tablet");
  // Above 1024 px too the switches carry short names while the panel is under 960 px wide: the line that saves is the key's,
  // and the plot is as tall as it was.
  const shortNames = !narrow && toggleW < 960;
  const moreKey = narrow || key.symbol !== symbol ? 0 : Math.max(0, key.px + 3 - KEY_LINE_PX);
  const chartH = Math.max(140, Math.floor(((size?.heightPx ?? 360) - CHROME_PX - toggleH - detailsH - moreKey) / 10) * 10);
  const candles = ohlc?.candles ?? [];
  // Whale alert markers and off-exchange levels for this panel's ticker (HMDI-4), on the same switches as the Chart tab's.
  const ov = useChartOverlays(symbol, ohlc?.candles ?? NO_CANDLES, true);
  // The chart reports again for each new ticker (LightweightCandlestick resets its report key on a symbol change).
  const [ovReport, setOvReport] = useState<OverlayReport | null>(null);
  const lastBar = candles[candles.length - 1]?.t ?? null;
  const readMs = ohlc?.dataAsOfMs ?? (ohlc?.asOf ? ohlc.asOf * (ohlc.asOf < 1e12 ? 1000 : 1) : null);
  const state = ohlcQuery.isError ? "unavailable" : !ohlc ? "loading" : ohlc.dataState === "unavailable" ? "unavailable" : candles.length === 0 ? "no_data" : ohlc.stale ? "stale" : "ok";
  const levelsNote = gamma && !gammaSupported ? (gamma.reason ?? `levels were computed for ${gamma.symbol}, not ${symbol}`) : null;
  const lines = useMemo(() => [
    `${CANDLE_WORDS[view.interval][0].toUpperCase()}${CANDLE_WORDS[view.interval].slice(1)} candles for ${symbol}, ${WINDOW_WORDS[view.tf]}, from Schwab price history${readMs ? `, read ${fullStamp(readMs)}` : ""}.`,
    "Window and candle size: 1D or 5D in 5, 15, 30 or 60-minute candles, or 1M in daily candles (Schwab's intraday bars do not reach back a month). The pick is kept on this panel.",
    WHALE_MARKER_DELAY,
    gammaSupported ? `${CHART_LEVEL_WORDS.callWall.label}, ${CHART_LEVEL_WORDS.putWall.label.toLowerCase()} and ${CHART_LEVEL_WORDS.zeroGamma.label.toLowerCase()} are the Chart tab's own read: ${levelSetChip("month45", asOfToMs(gamma?.asOf ?? null))}.` : index ? null : levelsNote ? `Levels not drawn: ${levelsNote}` : gammaQuery.isError ? "Levels not read: the dealer-levels request failed." : null,
    ...bookLinesDetails(book, symbol, { bands }, bookQ.isError),
    `${candles.length} candles, drawn with Lightweight Charts (TradingView, open source).`,
    chartPriceNote(lastBar, ohlc?.interval ?? view.interval, Date.now()),
    "This panel follows the board ticker unless it is pinned; it never changes the Chart tab's ticker.",
    ...ov.details(symbol, ovReport),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [symbol, view.tf, view.interval, candles.length, readMs, gammaSupported, levelsNote, gammaQuery.isError, book, bands, bookQ.isError, lastBar, ohlc?.interval, ov.markers, ov.lines, ov.states, ov.prefs, ovReport]);
  const up = (ohlc?.changePct ?? 0) > 0, down = (ohlc?.changePct ?? 0) < 0;
  return (
    <div className="flex flex-col gap-1 p-2" data-card={`${instanceId}-chart`} data-state={state}>
      <div ref={togglesRef} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1" data-testid="ws-chart-head">
        <span className="font-mono text-[15px] font-semibold tabular-nums text-foreground">{symbol}{ohlc?.price != null ? ` ${px(ohlc.price)}` : ""}</span>
        {ohlc?.changePct != null && <span className={`font-mono text-[13px] tabular-nums ${up ? "text-emerald-400" : down ? "text-rose-400" : "text-muted-foreground"}`}>{ohlc.changePct >= 0 ? "+" : ""}{ohlc.changePct.toFixed(2)}%</span>}
        {state !== "loading" && <DataStateChip state={state} reason={ohlc?.dataReason ?? null} asOf={readMs} stale={ohlc?.stale ?? null} lastSession={ohlc?.lastSession ?? null} source="Schwab" testId={`ws-chart-state-${instanceId}`} />}
        {gammaSupported && gamma && <LevelSetChip set="month45" takenAtMs={asOfToMs(gamma.asOf ?? null)} nameOnly testId={`ws-chart-set-${instanceId}`} />}
        {bookSets.map((s) => <LevelSetChip key={s!.set} set={s!.set} takenAtMs={s!.takenAtMs} state={s!.state} expiry={s!.expiry} nameOnly testId={`ws-chart-book-${s!.set}-${instanceId}`} />)}
        <ViewPicker id={instanceId} view={view} onPick={pickView} menu={narrow} />
      </div>
      <div><OverlayToggles ov={ov} testId={`ws-chart-overlays-${instanceId}`} compact={narrow ? (size!.cls === "phone" ? "phone" : "tablet") : shortNames ? "tablet" : null} extra={
        <button type="button" aria-pressed={bands} onClick={pickBands} data-testid="overlay-toggle-bands" data-on={bands ? "1" : "0"} data-state={bands ? bandSt.kind : "off"} aria-label={`Level bands${!bands ? ", off" : bandSt.chip ? `, ${bandSt.chip}` : ""}`}
          title={bands ? bandSt.text : "Level bands: switched off"}
          className={`inline-flex min-h-[44px] max-w-full items-center gap-1.5 rounded-md border text-left text-[13px] transition lg:min-h-[32px] ${narrow && size!.cls === "phone" ? "px-2" : "px-2.5"} ${bands ? "border-border/70 bg-background/40 text-foreground" : "border-border/40 text-muted-foreground"}`}>
          <span className={`inline-block w-4 border-t-2 border-dashed border-[#a78bfa] ${bands ? "" : "opacity-40 grayscale"}`} aria-hidden="true" />
          <span className="min-w-0" data-testid="overlay-label-bands">{`${narrow || shortNames ? "Bands" : "Level bands"}${!bands ? " · off" : bandSt.chip && (size?.cls !== "phone" || bandSt.kind === "not_read") ? ` · ${bandSt.chip}` : ""}`}</span>
        </button>} /></div>
      </div>
      {/* Stacked, never squeezed: on a short panel the body scrolls rather than drawing Details over the chart. */}
      <div className="shrink-0">
        {state === "loading" ? (
          <p className="p-2 text-[13px] text-muted-foreground">Reading candles…</p>
        ) : state === "unavailable" ? (
          <p className="p-2 text-[13px] text-amber-300">Candles not read{ohlc?.dataReason ? `: ${ohlc.dataReason}` : ""}.</p>
        ) : state === "no_data" ? (
          <p className="p-2 text-[13px] text-muted-foreground">No candles for {symbol} in this window.</p>
        ) : (
          // Keyed by its height: the chart library builds a new chart when the height changes, and the new one must be
          // given the candles again (Fit height drew empty charts before this).
          <LightweightCandlestick key={`${chartH}-${view.tf}-${view.interval}`} candles={candles} gamma={gammaSupported ? gamma!.levels : null} symbol={symbol} height={chartH} showVolume
            flowMarkers={ov.markers} levelLines={ov.lines} bookLines={ownLines} footer={false} onKeyPx={(px) => setKey((k) => (k.symbol !== symbol ? { symbol, px } : px > k.px ? { symbol, px } : k))} onOverlayReport={setOvReport} />
        )}
      </div>
      <div ref={detailsRef} data-testid={`ws-chart-details-${instanceId}`}>
      <CardDetails
        id={`${instanceId}-chart`}
        lines={lines}
        ai={{ title: `Price chart, ${symbol}, ${view.tf} in ${CANDLE_WORDS[view.interval]} candles`, read: ohlc?.price != null ? `${symbol} ${px(ohlc.price)}${ohlc.changePct != null ? ` (${ohlc.changePct >= 0 ? "+" : ""}${ohlc.changePct.toFixed(2)}%)` : ""}` : `${symbol}: ${state}`, readAt: readMs ? fullStamp(readMs) : null, states: [state, ov.sample ? "sample data" : null, "whale alert markers are a day's traded premium on a contract, many trades, not one print; off-exchange levels: FINRA inferred, Schwab sampled"].filter((x): x is string => !!x) }}
      />
      </div>
    </div>
  );
}
