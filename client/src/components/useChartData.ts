// useChartData.ts
// One place that reads a chart's candles (/api/ohlc) and its dealer levels (/api/gamma-levels) for a symbol, used by
// the Chart tab (ChartPanel) and the Workspace's price chart panels (docs/HMDI_FRAMEWORK.md section 5.3). Same query
// keys everywhere, so two views of one symbol and timeframe share one fetch and nothing is computed twice.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { nextAskMs } from "@shared/retrySoon";
import { levelsMatchChart } from "@shared/chartLevels";
import { livePoll } from "@/lib/pollInterval";
import type { Candle, GammaLevels } from "./CandlestickChart";

export type Timeframe = "1D" | "5D" | "1M" | "3M" | "1Y" | "5Y";
export type Interval = "1m" | "5m" | "15m" | "30m" | "60m" | "1d" | "1wk";

export type OHLCResponse = {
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

export type GammaResponse = {
  symbol: string;
  supported: boolean;
  spot?: number;
  levels: (GammaLevels & { totalGex: number; callWallGex: number; putWallGex: number }) | null;
  /** The chain's data time in epoch seconds; null when unknown (the banner shows no time). */
  asOf?: number | null;
  /** Why levels are not supplied for this symbol (e.g. the S&P 500 index). */
  reason?: string | null;
};

/**
 * Candles and levels for `symbol`. `enabled: false` stops the candle read (the TradingView engine fetches its own);
 * the levels are read either way (the banner shows them over every engine).
 */
export function useChartData(symbol: string, tf: Timeframe, interval: Interval, opts: { enabled?: boolean } = {}) {
  const enabled = opts.enabled ?? true;
  const ohlcQuery = useQuery<OHLCResponse>({
    queryKey: ["/api/ohlc", symbol, tf, interval],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/ohlc?symbol=${encodeURIComponent(symbol)}&tf=${tf}&interval=${interval}`);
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
    enabled,
  });
  // Keyed on (symbol, timeframe) so a backend can return timeframe-specific expiry buckets without client churn.
  const gammaQuery = useQuery<GammaResponse>({
    queryKey: ["/api/gamma-levels", symbol, tf],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/gamma-levels?symbol=${encodeURIComponent(symbol)}&tf=${tf}`);
      return r.json();
    },
    refetchInterval: 60_000,
    staleTime: 50_000,
  });
  const gamma = gammaQuery.data;
  // Draw levels only when they were computed for this chart's own underlying (shared/chartLevels.ts): never SPY
  // strikes on S&P 500 index candles.
  const gammaSupported = !!(gamma?.supported && gamma.levels && levelsMatchChart(gamma.symbol, symbol));
  return { ohlcQuery, gammaQuery, ohlc: ohlcQuery.data, gamma, gammaSupported };
}
