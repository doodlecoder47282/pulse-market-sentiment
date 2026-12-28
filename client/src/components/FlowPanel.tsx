import EdgeInfo from "@/components/EdgeInfo";
// FlowPanel.tsx — Put/Call flow ratio dashboard panel.
// Renders:
//   1. Aggregate gauge (big read: combined PCR + zone badge)
//   2. Intraday sparkline of combined PCR (last ~20 min)
//   3. Index row: SPY QQQ IWM VIX tiles
//   4. Mag 7 row: AAPL MSFT NVDA GOOGL META AMZN TSLA tiles
//   5. [NEW] Intraday call/put volume chart with P/C ratio over time
//
// Polls /api/flow every 10 s in the regular session (slower when the market is closed: lib/pollInterval).
// Compact variant (FlowStrip) for the Chart tab.

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { LAST_PRINT_SIDE_NOTE } from "@shared/flowLabels";
import { hasPcrBands, pcrBandTone, type PcrBands } from "@shared/pcrBands";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Activity, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { useMemo, useState, useRef, useLayoutEffect } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceLine, Area, ComposedChart, Bar, Cell,
} from "recharts";
import { FlowAlertsPanel } from "./FlowAlertsPanel";
import LivenessBadge from "./LivenessBadge";
import CallPutChart from "./flow/CallPutChart";
import CardDetails from "./CardDetails";
import { GLANCE_NOTES } from "@shared/flowChart";
import { flowFeedState } from "@shared/flowFeed";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { livePoll } from "@/lib/pollInterval";
import { etTimeLabel } from "@shared/etTime";
// Zone vs the symbol's OWN history (server/pcrHistory.ts): z-score of
// ln((puts+0.5)/(calls+0.5)) over its last 60 completed Schwab sessions.
// No fixed cut-offs; without 20 sessions the zone is "insufficient_history".
type PcrZone = "bullish" | "neutral" | "bearish" | "insufficient_history" | "unavailable";
type PcrRead = {
  zone: PcrZone;
  z: number | null;
  n: number;
  percentile: number | null;
  bullishBelow: number | null;
  bearishAbove: number | null;
  method: string;
  reason: string | null;
};

type FlowTicker = {
  symbol: string;
  label: string;
  spot: number | null;
  putVol: number;
  callVol: number;
  putOI: number;
  callOI: number;
  pcrVolume: number | null;
  pcrOI: number | null;
  changeFromOpen: number | null;
  zone: PcrZone;
  pcrRead?: PcrRead;
  asOf: number;
  /** "unavailable" = Schwab returned no chain: volumes are not observed (shown as —). */
  dataState?: "ok" | "unavailable";
  chainError?: string | null;
  chainReason?: string | null;
  chainStale?: boolean;
  chainLastSession?: boolean;
};

type FlowResponse = {
  provider: "schwab";
  /** What the volumes cover (expiry and strike window of the Schwab chains). */
  coverage?: string;
  indexGroup: FlowTicker[];
  mag7Group: FlowTicker[];
  aggregate: {
    indexPcr: number | null;
    mag7Pcr: number | null;
    combinedPcr: number | null;
    zone: PcrZone;
    pcrRead?: PcrRead;
  };
  intradaySeries: { t: number; combined: number; index: number; mag7: number }[];
  warnings: string[];
  asOf: number;
};

interface IntradayVolSample {
  t: number;
  timeLabel: string;
  callVolume: number;
  putVolume: number;
  pcRatio: number | null;
  boughtCallVol: number;
  soldCallVol: number;
  unknownCallVol: number;
  boughtPutVol: number;
  soldPutVol: number;
  unknownPutVol: number;
  boughtCallPrem: number;
  soldCallPrem: number;
  boughtPutPrem: number;
  soldPutPrem: number;
}

interface AggressorBreakdown {
  boughtCallVol: number;
  soldCallVol: number;
  unknownCallVol: number;
  boughtPutVol: number;
  soldPutVol: number;
  unknownPutVol: number;
  boughtCallPrem: number;
  soldCallPrem: number;
  boughtPutPrem: number;
  soldPutPrem: number;
  classifiedPct: number;
}

interface IntradayFlowTicker {
  symbol: string;
  label: string;
  series: IntradayVolSample[];
  /** Optional for older servers. "insufficient_samples" = series empty, nothing synthesized. */
  seriesState?: "ok" | "insufficient_samples";
  seriesReason?: string | null;
  /** null when volumeState is "unavailable". */
  currentCallVol: number | null;
  currentPutVol: number | null;
  currentPcr: number | null;
  volumeState?: "live" | "last_sample" | "unavailable";
  volumeAsOf?: number | null;
  chainState?: "fresh" | "stale" | "unavailable";
  isEstimated: boolean;
  aggressor: AggressorBreakdown;
  totalVol: number | null;
  totalPrem: number;
  netAggressorPrem: number;
  /** Optional for older servers. "unavailable" = no chain data; zeros are placeholders. */
  aggressorState?: "live" | "cached" | "unavailable";
  sideMethod?: string;
  /** Lee-Ready on streamed LEVELONE_OPTIONS trade blocks, streamed contracts only (server/signedVolume.ts). */
  streamSide?: StreamSideSummary | null;
  streamSideState?: "live" | "stream_down" | "none_streamed" | "unavailable";
}

interface StreamSideSummary {
  method: string;
  contracts: number;
  boughtCallVol: number; soldCallVol: number; unsignedCallVol: number;
  boughtPutVol: number; soldPutVol: number; unsignedPutVol: number;
  boughtCallPrem: number; soldCallPrem: number; boughtPutPrem: number; soldPutPrem: number;
  streamedVol: number;
  chainDayVol: number;
  coveragePct: number | null;
  quoteRulePct: number | null;
  tickRulePct: number | null;
  firstMs: number | null;
  lastMs: number | null;
}

interface IntradayFlowResponse {
  tickers: IntradayFlowTicker[];
  asOf: string;
  marketOpen: boolean;
  estimated: boolean;
}

// Calls blue and puts amber (--bc-call, --bc-put), one pair for the terminal; green and red stay for changes ("up", "down").
const CALL_HEX = "#60a5fa", CALL_DIM = "#1d4ed8", PUT_HEX = "#fbbf24", PUT_DIM = "#b45309";
function zoneColor(zone: PcrZone) {
  // Put-heavy amber and call-heavy blue: the terminal's put and call colours (a share of volume, not a lean).
  if (zone === "bearish") return {
    text: "text-[rgb(var(--bc-put))]",
    bg: "bg-[rgb(var(--bc-put)/0.1)]",
    border: "border-[rgb(var(--bc-put)/0.5)]",
    fill: "#fbbf24",
  };
  if (zone === "bullish") return {
    text: "text-[rgb(var(--bc-call))]",
    bg: "bg-[rgb(var(--bc-call)/0.1)]",
    border: "border-[rgb(var(--bc-call)/0.5)]",
    fill: "#60a5fa",
  };
  if (zone === "insufficient_history" || zone === "unavailable") return {
    text: "text-muted-foreground",
    bg: "bg-muted/10",
    border: "border-border/50",
    fill: "#64748b",
  };
  return {
    text: "text-foreground",
    bg: "bg-muted/20",
    border: "border-border/60",
    fill: "#94a3b8",
  };
}

function fmtPcr(pcr: number | null): string {
  return pcr == null ? "—" : pcr.toFixed(2);
}

function zoneLabel(zone: PcrZone): string {
  if (zone === "bearish") return "PUT-HEAVY VS OWN HISTORY";
  if (zone === "bullish") return "CALL-HEAVY VS OWN HISTORY";
  if (zone === "insufficient_history") return "NO BASELINE YET";
  if (zone === "unavailable") return "UNAVAILABLE";
  return "NORMAL FOR SYMBOL";
}

function zDetail(r: PcrRead | undefined): string {
  if (!r) return "";
  if (r.z != null) return `z ${r.z >= 0 ? "+" : ""}${r.z.toFixed(1)} · ${r.n}d`;
  // Said once above the tiles (master list S9), not on every tile.
  if (r.zone === "insufficient_history") return "";
  return "";
}

function fmtVol(v: number): string {
  if (!Number.isFinite(v)) return "n/a";
  // By magnitude, with the sign kept: a negative or fractional value used to print raw (-5107.666666666667).
  const a = Math.abs(v), sign = v < 0 ? "\u2212" : "";
  if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toFixed(1)}M`;
  if (Math.round(a) >= 1_000) return `${sign}${(a / 1_000).toFixed(a >= 10_000 ? 0 : 1)}K`;
  return Math.round(a) === 0 ? "0" : `${sign}${Math.round(a)}`;
}

// Compact dollar formatter for option premium ($). Handles negatives, rounds to 1dp.
function fmtDollar(v: number): string {
  if (!Number.isFinite(v)) return "$0";
  const sign = v < 0 ? "-" : "";
  const a = Math.abs(v);
  if (a >= 1_000_000_000) return `${sign}$${(a / 1_000_000_000).toFixed(2)}B`;
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${sign}$${(a / 1_000).toFixed(0)}K`;
  return `${sign}$${a.toFixed(0)}`;
}

// Mini inline SVG sparkline for intraday combined P/C.
// Zone bands come from the aggregate's own history (pcrRead.bullishBelow /
// bearishAbove = exp(mean -+ 1 sd) at the current clock time), not fixed
// cut-offs. Without that history no bands are drawn and the line is grey.
const BAND_COLOR = { bullish: "#60a5fa", neutral: "#94a3b8", bearish: "#fbbf24", no_bands: "#6b7280" } as const;
function PcrSparkline({
  series,
  height = 40,
  width = 240,
  showAxis = false,
  bands,
}: {
  series: { t: number; combined: number }[];
  height?: number;
  width?: number;
  showAxis?: boolean;
  bands?: PcrBands | null;
}) {
  // Measure the container so the sparkline fills it without overflowing on
  // narrow (mobile) viewports. The `width` prop is the desktop fallback/cap.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [measuredW, setMeasuredW] = useState(width);
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setMeasuredW(Math.min(width, w));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  width = measuredW;
  const banded = hasPcrBands(bands) ? bands : null;
  const ys = series.map((s) => s.combined).filter((v) => Number.isFinite(v));
  const refs = banded ? [banded.bullishBelow, banded.bearishAbove, 1] : [1];
  const lo = Math.min(...refs, ...ys);
  const hi = Math.max(...refs, ...ys);
  const padY = Math.max(0.05, (hi - lo) * 0.1);
  const yMin = Math.max(0, lo - padY);
  const yMax = hi + padY;
  const pad = 4;
  const innerW = width - pad * 2 - (showAxis ? 24 : 0);
  const leftPad = pad;
  const scaleY = (v: number) => {
    const t = (v - yMin) / Math.max(0.001, yMax - yMin);
    return height - pad - t * (height - pad * 2);
  };
  const xStep = ys.length > 1 ? innerW / (ys.length - 1) : 0;
  const xOf = (i: number) => leftPad + i * xStep;

  const yTop = pad;
  const yBot = height - pad;
  // SVG y grows downward: low P/C (call-heavy, bullish) sits at the bottom.
  const yBull = banded ? Math.min(Math.max(scaleY(banded.bullishBelow), yTop), yBot) : null;
  const yBear = banded ? Math.min(Math.max(scaleY(banded.bearishAbove), yTop), yBot) : null;
  const neutralY = scaleY(1.0);
  const hasData = ys.length > 0;
  const last = hasData ? series[series.length - 1] : null;
  const lastColor = BAND_COLOR[pcrBandTone(last?.combined, banded)];

  const path = hasData
    ? series.map((s, i) => `${i === 0 ? "M" : "L"} ${xOf(i).toFixed(2)} ${scaleY(s.combined).toFixed(2)}`).join(" ")
    : "";
  const areaPath = hasData && ys.length > 1
    ? `${path} L ${xOf(ys.length - 1).toFixed(2)} ${yBot} L ${xOf(0).toFixed(2)} ${yBot} Z`
    : "";

  return (
    <div ref={wrapRef} className="w-full overflow-hidden">
    <svg width={width} height={height} className="max-w-full">
      {yBull != null && yBear != null && (
        <>
          <rect x={leftPad} y={yTop} width={innerW} height={Math.max(0, yBear - yTop)} fill={PUT_HEX} opacity={0.08} />
          <rect x={leftPad} y={yBear} width={innerW} height={Math.max(0, yBull - yBear)} fill="#f59e0b" opacity={0.08} />
          <rect x={leftPad} y={yBull} width={innerW} height={Math.max(0, yBot - yBull)} fill={CALL_HEX} opacity={0.08} />
          <line x1={leftPad} y1={yBull} x2={leftPad + innerW} y2={yBull} stroke={CALL_HEX} strokeOpacity={0.4} strokeDasharray="2 3" strokeWidth={0.75} />
          <line x1={leftPad} y1={yBear} x2={leftPad + innerW} y2={yBear} stroke={PUT_HEX} strokeOpacity={0.4} strokeDasharray="2 3" strokeWidth={0.75} />
        </>
      )}
      <line x1={leftPad} y1={neutralY} x2={leftPad + innerW} y2={neutralY} stroke="hsl(var(--muted-foreground))" strokeOpacity={0.35} strokeDasharray="3 3" strokeWidth={0.75} />
      {hasData && (
        <>
          {areaPath && <path d={areaPath} fill={lastColor} fillOpacity={0.12} />}
          <path d={path} fill="none" stroke={lastColor} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={xOf(ys.length - 1)} cy={scaleY(last!.combined)} r={3} fill={lastColor} stroke="hsl(var(--background))" strokeWidth={1} />
        </>
      )}
      {showAxis && (
        <>
          <text x={leftPad + innerW + 3} y={scaleY(yMax) + 3} fontSize={12} fill="hsl(var(--muted-foreground))" opacity={0.7}>{yMax.toFixed(2)}</text>
          <text x={leftPad + innerW + 3} y={neutralY + 3} fontSize={12} fill="hsl(var(--muted-foreground))" opacity={0.7}>1.00</text>
          <text x={leftPad + innerW + 3} y={scaleY(yMin) + 3} fontSize={12} fill="hsl(var(--muted-foreground))" opacity={0.7}>{yMin.toFixed(2)}</text>
          {hasData && (
            <text x={xOf(ys.length - 1) - 2} y={scaleY(last!.combined) - 6} textAnchor="end" fontSize={12} fill={lastColor} fontWeight={600}>
              {last!.combined.toFixed(2)}
            </text>
          )}
        </>
      )}
    </svg>
    </div>
  );
}

// Individual ticker tile
function FlowTile({ tick }: { tick: FlowTicker }) {
  const c = zoneColor(tick.zone);
  const priceChange = tick.changeFromOpen;
  return (
    <div className={`flex flex-col gap-1 rounded-md border ${c.border} ${c.bg} p-2`} data-testid={`flow-tile-${tick.symbol}`}>
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-semibold tracking-wider">{tick.label}</span>
        {priceChange != null && (
          <span className={`font-mono text-[12px] tabular-nums ${priceChange > 0 ? "text-emerald-400" : priceChange < 0 ? "text-rose-400" : "text-muted-foreground"}`}>
            <span className="text-muted-foreground">day </span>{priceChange > 0 ? "+" : ""}{priceChange.toFixed(2)}%
          </span>
        )}
      </div>
      <div className={`font-mono text-lg font-bold tabular-nums ${c.text}`}>{fmtPcr(tick.pcrVolume)}</div>
      <div className="flex items-center justify-between text-[12px] text-muted-foreground">
        <span>P {tick.dataState === "unavailable" ? "—" : `${(tick.putVol / 1000).toFixed(0)}k`}</span>
        <span>·</span>
        <span>C {tick.dataState === "unavailable" ? "—" : `${(tick.callVol / 1000).toFixed(0)}k`}</span>
        <span>·</span>
        <span>OI {fmtPcr(tick.pcrOI)}</span>
      </div>
      <div className="text-[12px] text-muted-foreground" title={tick.pcrRead?.reason ?? tick.pcrRead?.method ?? ""}>
        {zDetail(tick.pcrRead)}
      </div>
    </div>
  );
}

// ─── Intraday Volume Chart (UW-style mirror bars) ──────────────────────────────
// "flow" view is the new default: mirror-stacked bars separating
// ask-side vs bid-side calls and puts by last-print side (each contract's day
// volume tagged by its latest print vs the quote; not trade-by-trade).
type ViewMode = "flow" | "bars" | "area" | "ratio";

function StatBox({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "up" | "down" | "neutral" | "warn" | "call" | "put" }) {
  const toneCls =
    tone === "call" ? "border-[rgb(var(--bc-call)/0.3)] bg-[rgb(var(--bc-call)/0.05)] text-[rgb(var(--bc-call))]"
    : tone === "put" ? "border-[rgb(var(--bc-put)/0.3)] bg-[rgb(var(--bc-put)/0.05)] text-[rgb(var(--bc-put))]"
    : tone === "up" ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-400"
    : tone === "down" ? "border-rose-500/30 bg-rose-500/5 text-rose-400"
    : tone === "warn" ? "border-amber-500/30 bg-amber-500/5 text-amber-400"
    : "border-border/40 bg-card/40 text-foreground";
  return (
    <div className={`rounded-md border px-2 py-1 ${toneCls}`}>
      <div className="text-[12px] text-muted-foreground uppercase tracking-wider">{label}</div>
      <div className="font-mono text-[14px] font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function IntradayVolChart({ ticker, estimated, pcrRead }: { ticker: IntradayFlowTicker; estimated: boolean; pcrRead?: PcrRead }) {
  const [view, setView] = useState<ViewMode>("flow");
  const series = ticker.series;
  // A failed chain fetch is not a $0 read: show "—" instead of zeros.
  const sideUnavailable = ticker.aggressorState === "unavailable";

  // Compute per-bucket deltas (UW-style flow)
  const deltaSeries = useMemo(() => {
    return series.map((s, i) => {
      const prev = i > 0 ? series[i - 1] : null;
      // First bucket has no prior sample: its "delta" would be the FULL cumulative
      // day volume — a monster bar 100x the real per-bucket flow that blows the
      // Y domain and (on iOS) bled bars across the whole panel. Zero it instead.
      const callDelta = prev ? Math.max(0, s.callVolume - prev.callVolume) : 0;
      const putDelta = prev ? Math.max(0, s.putVolume - prev.putVolume) : 0;
      const netDelta = callDelta - putDelta;
      // Last-print-side deltas (day volume tagged by latest print, not Lee-Ready).
      // The server tags each contract's WHOLE day volume by its latest print, so
      // when a 10k line flips from bid-side to ask-side between samples the raw
      // ask-side delta is +10k of volume that traded hours ago. New flow in a
      // bucket cannot exceed the bucket's total new volume: the side deltas are
      // scaled down to callDelta / putDelta when their sum overshoots, and the
      // bucket is marked re-tagged so the bar can say so.
      const sideSplit = (bought: number, sold: number, total: number) => {
        const b = Math.max(0, bought), so = Math.max(0, sold), sum = b + so;
        if (sum <= total || sum === 0) return { bought: b, sold: so, scale: 1, retagged: false };
        const k = total / sum;
        return { bought: b * k, sold: so * k, scale: k, retagged: true };
      };
      const callSide = sideSplit(prev ? s.boughtCallVol - prev.boughtCallVol : 0, prev ? s.soldCallVol - prev.soldCallVol : 0, callDelta);
      const putSide = sideSplit(prev ? s.boughtPutVol - prev.boughtPutVol : 0, prev ? s.soldPutVol - prev.soldPutVol : 0, putDelta);
      const boughtCallDelta = callSide.bought;
      const soldCallDelta   = callSide.sold;
      const boughtPutDelta  = putSide.bought;
      const soldPutDelta    = putSide.sold;
      const retagged = callSide.retagged || putSide.retagged;
      // Mirror-sign versions for stacked bars (calls above zero, puts below zero)
      const boughtPutDeltaNeg = -boughtPutDelta;
      const soldPutDeltaNeg   = -soldPutDelta;
      // Bullish-bearish premium net per bucket: premium deltas clamped at 0 (a
      // re-tag moves premium between sides without new trading) and scaled by
      // the same factor as the side volumes.
      const d = (a: number, b: number | undefined) => Math.max(0, a - (b ?? 0));
      const bullPrem = d(s.boughtCallPrem, prev?.boughtCallPrem) * callSide.scale
                     + d(s.soldPutPrem, prev?.soldPutPrem) * putSide.scale;
      const bearPrem = d(s.soldCallPrem, prev?.soldCallPrem) * callSide.scale
                     + d(s.boughtPutPrem, prev?.boughtPutPrem) * putSide.scale;
      const netBias = bullPrem - bearPrem;
      const totalVol = s.callVolume + s.putVolume;
      return {
        ...s,
        callDelta,
        putDelta,
        putDeltaNeg: -putDelta,
        netDelta,
        absNet: Math.abs(netDelta),
        retagged,
        boughtCallDelta,
        soldCallDelta,
        boughtPutDelta,
        soldPutDelta,
        boughtPutDeltaNeg,
        soldPutDeltaNeg,
        bullPrem,
        bearPrem,
        netBias,
        totalVol,
      };
    });
  }, [series]);

  // Header stats
  const stats = useMemo(() => {
    if (!deltaSeries.length) return null;
    const totalCall = deltaSeries.reduce((a, s) => a + s.callDelta, 0);
    const totalPut = deltaSeries.reduce((a, s) => a + s.putDelta, 0);
    const netDelta = totalCall - totalPut;
    const total = totalCall + totalPut;
    const dominancePct = total > 0 ? (Math.abs(netDelta) / total) * 100 : 0;
    const spike = deltaSeries.reduce((best, s) => (s.absNet > best.absNet ? s : best), deltaSeries[0]);
    const tail5 = deltaSeries.slice(-5);
    const prev5 = deltaSeries.slice(-10, -5);
    const tailAvg = tail5.length ? tail5.reduce((a, s) => a + s.netDelta, 0) / tail5.length : 0;
    const prevAvg = prev5.length ? prev5.reduce((a, s) => a + s.netDelta, 0) / prev5.length : 0;
    const skewMomentum = tailAvg - prevAvg;
    const sessionRange = `${deltaSeries[0].timeLabel} → ${deltaSeries[deltaSeries.length - 1].timeLabel}`;
    const meanAbs = deltaSeries.reduce((a, s) => a + s.absNet, 0) / deltaSeries.length;
    return { totalCall, totalPut, netDelta, dominancePct, spike, skewMomentum, sessionRange, meanAbs };
  }, [deltaSeries]);

  if (!series.length || !stats) return (
    <div className="flex h-32 flex-col items-center justify-center gap-1 text-xs text-muted-foreground" data-testid="flow-intraday-insufficient">
      <span>Insufficient samples — no intraday series drawn</span>
      <span className="text-[12px] text-muted-foreground">
        {ticker.seriesReason ?? "accumulating fresh Schwab chain reads"}
        {ticker.chainState && ticker.chainState !== "fresh" ? ` · this poll: chain ${ticker.chainState}` : ""}
      </span>
    </div>
  );

  const volNote = ticker.volumeState === "last_sample" && ticker.volumeAsOf
    ? ` · as of ${etTimeLabel(ticker.volumeAsOf * 1000)}`
    : ticker.volumeState === "unavailable" ? " · unavailable" : "";
  const maxDelta = Math.max(...deltaSeries.map((s) => Math.max(s.callDelta, s.putDelta)), 1);
  const maxVol = Math.max(...series.map((s) => Math.max(s.callVolume, s.putVolume)), 1);
  const spikeThreshold = stats.meanAbs * 2;

  // Tooltip for bars view
  const BarsTip = ({ active, payload }: any) => {
    if (!active || !payload?.length) return null;
    const s = payload[0]?.payload;
    if (!s) return null;
    return (
      <div className="rounded-lg border border-border bg-popover p-2 text-xs shadow-lg">
        <div className="mb-1 font-semibold">{s.timeLabel}</div>
        <div className="flex justify-between gap-4">
          <span className="text-[rgb(var(--bc-call))]">Δ Calls</span>
          <span className="font-mono text-[rgb(var(--bc-call))]">+{fmtVol(s.callDelta)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-[rgb(var(--bc-put))]">Δ Puts</span>
          <span className="font-mono text-[rgb(var(--bc-put))]">−{fmtVol(s.putDelta)}</span>
        </div>
        <div className="flex justify-between gap-4 mt-1 pt-1 border-t border-border/50">
          <span className="text-muted-foreground">Net Δ</span>
          <span className={`font-mono ${s.netDelta >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
            {s.netDelta >= 0 ? "+" : ""}{fmtVol(s.netDelta)}
          </span>
        </div>
        {s.retagged && (
          <div className="mt-1 text-[12px] text-amber-300" data-testid="flow-retagged">
            side split scaled: a line changed its last-print side this bucket, so the ask/bid split cannot exceed the new volume
          </div>
        )}
        {s.pcRatio != null && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">P/C</span>
            <span className={`font-mono ${({ bearish: "text-[rgb(var(--bc-put))]", bullish: "text-[rgb(var(--bc-call))]", neutral: "text-muted-foreground", no_bands: "text-foreground" } as const)[pcrBandTone(s.pcRatio, pcrRead)]}`}
              title={hasPcrBands(pcrRead) ? `vs this symbol's ±1 sd band at the current clock time (${pcrRead!.bullishBelow!.toFixed(2)}–${pcrRead!.bearishAbove!.toFixed(2)})` : `no zone: ${pcrRead?.reason ?? "symbol history unavailable"}`}>
              {s.pcRatio.toFixed(2)}
            </span>
          </div>
        )}
      </div>
    );
  };

  const AreaTip = ({ active, payload }: any) => {
    if (!active || !payload?.length) return null;
    const s = payload[0]?.payload;
    if (!s) return null;
    return (
      <div className="rounded-lg border border-border bg-popover p-2 text-xs shadow-lg">
        <div className="mb-1 font-semibold">{s.timeLabel}</div>
        <div className="flex justify-between gap-4">
          <span className="text-[rgb(var(--bc-call))]">Calls</span>
          <span className="font-mono text-[rgb(var(--bc-call))]">{fmtVol(s.callVolume)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-[rgb(var(--bc-put))]">Puts</span>
          <span className="font-mono text-[rgb(var(--bc-put))]">{fmtVol(s.putVolume)}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Header: view toggle + session range */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 rounded-md border border-border/40 bg-card/40 p-0.5">
          {(["flow", "bars", "area", "ratio"] as ViewMode[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              data-testid={`button-flow-view-${v}`}
              className={`px-2 py-0.5 rounded text-[12px] font-mono uppercase tracking-wider transition-colors ${
                view === v ? "bg-foreground/10 text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {v === "flow" ? "Flow" : v === "bars" ? "Bars" : v === "area" ? "Area" : "Ratio"}
            </button>
          ))}
        </div>
        <div className="text-[12px] text-muted-foreground font-mono">
          {stats.sessionRange}{estimated && <span className="ml-2 text-amber-400/70">· est dist</span>}
        </div>
      </div>

      {/* Header stats grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatBox
          label="Net Δ"
          value={`${stats.netDelta >= 0 ? "+" : ""}${fmtVol(stats.netDelta)}`}
          tone={stats.netDelta >= 0 ? "up" : "down"}
        />
        <StatBox
          label="Dominance"
          value={`${stats.dominancePct.toFixed(1)}% ${stats.netDelta >= 0 ? "C" : "P"}`}
          tone={stats.netDelta >= 0 ? "up" : "down"}
        />
        <StatBox
          label="Largest Spike"
          value={`${stats.spike.netDelta >= 0 ? "+" : ""}${fmtVol(stats.spike.netDelta)} @ ${stats.spike.timeLabel}`}
          tone="warn"
        />
        <StatBox
          label="Net-Δ momentum"
          value={`${stats.skewMomentum >= 0 ? "+" : ""}${fmtVol(stats.skewMomentum)}`}
          tone={stats.skewMomentum >= 0 ? "up" : "down"}
        />
      </div>
      <div className="text-[12px] leading-snug text-muted-foreground/80" data-testid="flow-stats-note">
        Dominance = |net Δ| as a share of call + put delta volume this session. Net-Δ momentum = mean net Δ of the last 5 buckets minus the 5 before; volume units, not IV skew.
      </div>
      <div className="grid grid-cols-3 gap-2">
        <StatBox label={`Total Calls${volNote}`} value={ticker.currentCallVol == null ? "—" : fmtVol(ticker.currentCallVol)} tone="call" />
        <StatBox label={`Total Puts${volNote}`} value={ticker.currentPutVol == null ? "—" : fmtVol(ticker.currentPutVol)} tone="put" />
        <StatBox label={`P/C${pcrRead?.z != null ? ` · z ${pcrRead.z >= 0 ? "+" : ""}${pcrRead.z.toFixed(1)}` : ""}`} value={fmtPcr(ticker.currentPcr)} tone={pcrRead?.zone === "bearish" ? "down" : pcrRead?.zone === "bullish" ? "up" : "neutral"} />
      </div>

      {/* ─── LAST-PRINT SIDE: day volume tagged by each contract's latest print vs quote ─── */}
      <div className="rounded-md border border-border/40 bg-card/20 p-2">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground" title={ticker.sideMethod ?? LAST_PRINT_SIDE_NOTE}>Last-print side · ask vs bid</span>
          <span className="text-[12px] font-mono text-muted-foreground" data-testid="aggressor-classified-pct">
            {sideUnavailable
              ? "side unavailable · no chain data"
              : `classified ${ticker.aggressor.classifiedPct.toFixed(0)}% · last print vs quote${ticker.aggressorState === "cached" ? " · cached" : ""}`}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatBox
            label="Calls at ask $"
            value={sideUnavailable ? "—" : fmtDollar(ticker.aggressor.boughtCallPrem)}
            tone="call"
          />
          <StatBox
            label="Calls at bid $"
            value={sideUnavailable ? "—" : fmtDollar(ticker.aggressor.soldCallPrem)}
            tone="call"
          />
          <StatBox
            label="Puts at ask $"
            value={sideUnavailable ? "—" : fmtDollar(ticker.aggressor.boughtPutPrem)}
            tone="put"
          />
          <StatBox
            label="Puts at bid $"
            value={sideUnavailable ? "—" : fmtDollar(ticker.aggressor.soldPutPrem)}
            tone="put"
          />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <StatBox
            label="Last-print net premium"
            value={sideUnavailable ? "—" : `${ticker.netAggressorPrem >= 0 ? "+" : ""}${fmtDollar(ticker.netAggressorPrem)}`}
            tone="neutral"
          />
          <StatBox
            label="Overall Vol"
            value={ticker.totalVol == null ? "—" : fmtVol(ticker.totalVol)}
            tone="neutral"
          />
          {/* $ units: sum over side-tagged contracts of day volume x last x 100
              (per-share last price x 100-share contract multiplier). Excludes
              contracts whose last print sat at mid (untagged), so it is not
              total day premium. */}
          <StatBox
            label="Side-tagged prem"
            value={sideUnavailable ? "—" : fmtDollar(ticker.totalPrem)}
            tone="neutral"
          />
        </div>
        <p className="mt-1.5 text-[12px] leading-snug text-muted-foreground" data-testid="flow-net-premium-note">
          Last-print net premium = (calls ask-side + puts bid-side) − (calls bid-side + puts ask-side), in dollars. Each contract's whole
          day volume is assigned by its latest print, so one print can move a day of premium between sides, and a bid-side put may be a
          closing sale. It is dollar-weighted (higher-priced contracts dominate: in-the-money and longer-dated ones) and is a different measure from the put/call volume ratio
          (contracts, whole day) and from dominance (delta volume since sampling began); they can point different ways.
        </p>
      </div>

      {/* ─── TRADE-LEVEL SIDE: Lee-Ready on streamed option trade blocks (streamed contracts only) ─── */}
      <div className="rounded-md border border-border/40 bg-card/20 p-2" data-testid="flow-stream-side">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
          <span className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground" title={ticker.streamSide?.method ?? "Lee-Ready on Schwab LEVELONE_OPTIONS trade blocks for streamed contracts only."}>Trade-level side · streamed contracts</span>
          <span className="text-[12px] font-mono text-muted-foreground">
            {ticker.streamSide
              ? `${ticker.streamSide.contracts} contract${ticker.streamSide.contracts === 1 ? "" : "s"} · covers ${ticker.streamSide.coveragePct == null ? "—" : ticker.streamSide.coveragePct.toFixed(1)}% of chain day vol · quote rule ${ticker.streamSide.quoteRulePct?.toFixed(0) ?? "—"}%${ticker.streamSideState === "stream_down" ? " · stream down, totals to last block" : ""}`
              : ticker.streamSideState === "none_streamed" ? "no contract of this chain is streamed: not classified"
              : ticker.streamSideState === "stream_down" ? "Not available: Schwab's live trade feed is not connected (Settings says why), so trades cannot be placed at the ask or the bid one by one"
              : "no fresh chain this poll: coverage unknown"}
          </span>
        </div>
        {ticker.streamSide && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatBox label="Calls at ask $" value={fmtDollar(ticker.streamSide.boughtCallPrem)} tone="call" />
            <StatBox label="Calls at bid $" value={fmtDollar(ticker.streamSide.soldCallPrem)} tone="call" />
            <StatBox label="Puts at ask $" value={fmtDollar(ticker.streamSide.boughtPutPrem)} tone="put" />
            <StatBox label="Puts at bid $" value={fmtDollar(ticker.streamSide.soldPutPrem)} tone="put" />
          </div>
        )}
      </div>

      {/* Chart */}
      {view === "flow" && (
        <div className="h-[280px] overflow-hidden sm:h-[320px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={deltaSeries} margin={{ top: 4, right: 44, left: 0, bottom: 4 }} stackOffset="sign">
              <defs>
                <linearGradient id="bought-call-grad" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%"  stopColor={CALL_HEX} stopOpacity={1} />
                  <stop offset="100%" stopColor={CALL_HEX} stopOpacity={0.85} />
                </linearGradient>
                <linearGradient id="sold-call-grad" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%"  stopColor={CALL_DIM} stopOpacity={0.55} />
                  <stop offset="100%" stopColor={CALL_DIM} stopOpacity={0.45} />
                </linearGradient>
                <linearGradient id="bought-put-grad" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%"  stopColor={PUT_HEX} stopOpacity={0.85} />
                  <stop offset="100%" stopColor={PUT_HEX} stopOpacity={1} />
                </linearGradient>
                <linearGradient id="sold-put-grad" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%"  stopColor={PUT_DIM} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={PUT_DIM} stopOpacity={0.55} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.25} />
              <XAxis
                dataKey="timeLabel"
                tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                yAxisId="vol"
                tickFormatter={(v) => fmtVol(Math.abs(v))}
                tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
                width={46}
              />
              <YAxis
                yAxisId="total"
                orientation="right"
                tickFormatter={(v) => fmtVol(v)}
                tick={{ fontSize: 12, fill: "#94a3b8" }}
                axisLine={false}
                tickLine={false}
                width={40}
              />
              <Tooltip
                cursor={{ fill: "hsl(var(--muted))", opacity: 0.08 }}
                content={({ active, payload }: any) => {
                  if (!active || !payload?.length) return null;
                  const s = payload[0]?.payload;
                  if (!s) return null;
                  return (
                    <div className="rounded-lg border border-border bg-popover p-2 text-xs shadow-lg space-y-0.5 min-w-[180px]">
                      <div className="mb-1 font-semibold">{s.timeLabel}</div>
                      <div className="flex justify-between gap-4">
                        <span className="text-[rgb(var(--bc-call))]">Calls at ask</span>
                        <span className="font-mono text-[rgb(var(--bc-call))]">{fmtVol(s.boughtCallDelta)}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-[rgb(var(--bc-call)/0.7)]">Calls at bid</span>
                        <span className="font-mono text-[rgb(var(--bc-call)/0.7)]">{fmtVol(s.soldCallDelta)}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-[rgb(var(--bc-put))]">Puts at ask</span>
                        <span className="font-mono text-[rgb(var(--bc-put))]">{fmtVol(s.boughtPutDelta)}</span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-[rgb(var(--bc-put)/0.7)]">Puts at bid</span>
                        <span className="font-mono text-[rgb(var(--bc-put)/0.7)]">{fmtVol(s.soldPutDelta)}</span>
                      </div>
                      <div className="mt-1 pt-1 border-t border-border/50 flex justify-between gap-4">
                        <span className="text-muted-foreground">Last-print net premium $</span>
                        <span className="font-mono text-foreground">
                          {s.netBias >= 0 ? "+" : ""}{fmtDollar(s.netBias)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Overall vol</span>
                        <span className="font-mono text-slate-300">{fmtVol(s.totalVol)}</span>
                      </div>
                    </div>
                  );
                }}
              />
              <ReferenceLine yAxisId="vol" y={0} stroke="hsl(var(--border))" strokeWidth={1.25} />
              {/* Above zero = call activity, stacked: bought on bottom (bright), sold on top (dim) */}
              <Bar yAxisId="vol" dataKey="boughtCallDelta" stackId="calls" fill="url(#bought-call-grad)" name="Calls at ask" isAnimationActive={false} />
              <Bar yAxisId="vol" dataKey="soldCallDelta"   stackId="calls" fill="url(#sold-call-grad)"   name="Calls at bid"   isAnimationActive={false} />
              {/* Below zero = put activity */}
              <Bar yAxisId="vol" dataKey="boughtPutDeltaNeg" stackId="puts" fill="url(#bought-put-grad)" name="Puts at ask" isAnimationActive={false} />
              <Bar yAxisId="vol" dataKey="soldPutDeltaNeg"   stackId="puts" fill="url(#sold-put-grad)"   name="Puts at bid"   isAnimationActive={false} />
              {/* Overall vol overlay line (grey, right axis) */}
              <Line
                yAxisId="total"
                type="monotone"
                dataKey="totalVol"
                stroke="#94a3b8"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                dot={false}
                name="Overall vol"
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      {view === "bars" && (
        <div className="h-[260px] overflow-hidden sm:h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={deltaSeries} margin={{ top: 4, right: 40, left: 0, bottom: 4 }} stackOffset="sign">
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.3} />
              <XAxis
                dataKey="timeLabel"
                tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                yAxisId="vol"
                tickFormatter={(v) => fmtVol(Math.abs(v))}
                tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
                width={42}
                domain={[-maxDelta * 1.1, maxDelta * 1.1]}
              />
              <YAxis
                yAxisId="pcr"
                orientation="right"
                domain={[0, 2]}
                tickFormatter={(v) => v.toFixed(1)}
                tick={{ fontSize: 12, fill: "hsl(var(--amber-400, 245 158 11))" }}
                axisLine={false}
                tickLine={false}
                width={32}
              />
              <Tooltip content={<BarsTip />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.1 }} />
              <ReferenceLine yAxisId="vol" y={0} stroke="hsl(var(--border))" strokeWidth={1} />
              <Bar yAxisId="vol" dataKey="callDelta" stackId="flow" fill={CALL_HEX} isAnimationActive={false}>
                {deltaSeries.map((s, i) => (
                  <Cell key={`c-${i}`} fill={s.absNet >= spikeThreshold && s.netDelta > 0 ? "#93c5fd" : CALL_HEX} />
                ))}
              </Bar>
              <Bar yAxisId="vol" dataKey="putDeltaNeg" stackId="flow" fill={PUT_HEX} isAnimationActive={false}>
                {deltaSeries.map((s, i) => (
                  <Cell key={`p-${i}`} fill={s.absNet >= spikeThreshold && s.netDelta < 0 ? "#fde68a" : PUT_HEX} />
                ))}
              </Bar>
              <Line
                yAxisId="pcr"
                type="monotone"
                dataKey="pcRatio"
                stroke="#f59e0b"
                strokeWidth={1.5}
                dot={false}
                connectNulls
                name="P/C"
                isAnimationActive={false}
              />
              <ReferenceLine yAxisId="pcr" y={1.0} stroke="#f59e0b" strokeDasharray="2 3" strokeWidth={1} opacity={0.3} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      {view === "area" && (
        <div className="h-[260px] overflow-hidden sm:h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.4} />
              <XAxis dataKey="timeLabel" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <YAxis tickFormatter={(v) => fmtVol(v)} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={42} domain={[0, maxVol * 1.1]} />
              <Tooltip content={<AreaTip />} />
              <Area type="monotone" dataKey="callVolume" stroke={CALL_HEX} strokeWidth={2.5} fill={CALL_HEX} fillOpacity={0.12} dot={false} name="Calls" isAnimationActive={false} />
              <Area type="monotone" dataKey="putVolume" stroke={PUT_HEX} strokeWidth={2.5} fill={PUT_HEX} fillOpacity={0.12} dot={false} name="Puts" isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      {view === "ratio" && (
        <div className="h-[260px] overflow-hidden sm:h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.3} />
              <XAxis dataKey="timeLabel" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <YAxis domain={[0, 2]} tickFormatter={(v) => v.toFixed(1)} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={32} />
              <Tooltip formatter={(v: any) => [typeof v === "number" ? v.toFixed(2) : "—", "P/C"]} />
              {pcrRead?.bullishBelow != null && (
                <ReferenceLine y={pcrRead.bullishBelow} stroke={CALL_HEX} strokeDasharray="3 4" strokeWidth={1} opacity={0.5} label={{ value: `${pcrRead.bullishBelow.toFixed(2)} (-1 sd)`, position: "right", fontSize: 12, fill: CALL_HEX, opacity: 0.6 }} />
              )}
              <ReferenceLine y={1.0} stroke="hsl(var(--muted-foreground))" strokeDasharray="3 3" strokeWidth={1} opacity={0.4} />
              {pcrRead?.bearishAbove != null && (
                <ReferenceLine y={pcrRead.bearishAbove} stroke={PUT_HEX} strokeDasharray="3 4" strokeWidth={1} opacity={0.5} label={{ value: `${pcrRead.bearishAbove.toFixed(2)} (+1 sd)`, position: "right", fontSize: 12, fill: PUT_HEX, opacity: 0.6 }} />
              )}
              <Line type="monotone" dataKey="pcRatio" stroke="#f59e0b" strokeWidth={1.75} dot={false} connectNulls name="P/C" isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Legend */}
      <div className="flex items-center gap-3 text-[12px] text-muted-foreground px-2 flex-wrap">
        {view === "flow" ? (
          <>
            <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm" style={{ background: CALL_HEX }} /> Calls at ask</span>
            <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm" style={{ background: CALL_DIM, opacity: 0.55 }} /> Calls at bid</span>
            <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm" style={{ background: PUT_HEX }} /> Puts at ask</span>
            <span className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm" style={{ background: PUT_DIM, opacity: 0.55 }} /> Puts at bid</span>
            <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-4 bg-slate-400" style={{ backgroundImage: "repeating-linear-gradient(90deg, #94a3b8 0 3px, transparent 3px 6px)" }} /> Overall vol</span>
            <span className="text-muted-foreground" title={LAST_PRINT_SIDE_NOTE}>· side = last print vs quote, not trade-by-trade</span>
          </>
        ) : view === "bars" ? (
          <>
            <span className="flex items-center gap-1"><span className="inline-block h-2 w-3" style={{ background: CALL_HEX }} /> Calls Δ volume (both sides)</span>
            <span className="flex items-center gap-1"><span className="inline-block h-2 w-3" style={{ background: PUT_HEX }} /> Puts Δ volume (both sides)</span>
            <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-4 bg-amber-500" /> P/C overlay</span>
            <span className="text-muted-foreground">· brighter = spike (≥2× avg)</span>
          </>
        ) : view === "area" ? (
          <>
            <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-4" style={{ background: CALL_HEX }} /> Calls (cumulative)</span>
            <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-4" style={{ background: PUT_HEX }} /> Puts (cumulative)</span>
          </>
        ) : (
          <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-4 bg-amber-500" /> P/C ratio{pcrRead?.bullishBelow != null && pcrRead?.bearishAbove != null
            ? ` · lines = this symbol's ±1 sd over ${pcrRead.n} sessions at the same clock time`
            : ` · no zone lines: ${pcrRead?.reason ?? "symbol history unavailable"}`}</span>
        )}
      </div>
    </div>
  );
}

// ─── Intraday flow section wrapper ────────────────────────────────────────────
function IntradayFlowSection({ flow }: { flow?: FlowResponse }) {
  const [selectedTicker, setSelectedTicker] = useState("SPY");

  const { data, isLoading } = useQuery<IntradayFlowResponse>({
    queryKey: ["/api/flow-intraday"],
    queryFn: async () => apiRequest("GET", "/api/flow-intraday").then((r) => r.json()),
    refetchInterval: 60_000,
    staleTime: 55_000,
    refetchOnWindowFocus: true,
  });

  if (isLoading && !data) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-52 w-full" />
      </div>
    );
  }

  if (!data) return null;

  const ticker = data.tickers.find((t) => t.symbol === selectedTicker) ?? data.tickers[0];

  return (
    <div className="space-y-3 pt-1">
      {/* Separator */}
      <div className="border-t border-border/40" />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Call and put volume, by half hour</span>
          {!data.marketOpen && (
            <Badge variant="outline" className="text-[12px] text-muted-foreground border-border/50">After Hours</Badge>
          )}
          {data.estimated && (
            <Badge variant="outline" className="text-[12px] text-amber-400 border-amber-500/40">Estimated Distribution</Badge>
          )}
        </div>
        {/* Ticker pills */}
        <div className="flex flex-wrap gap-1">
          {data.tickers.map((t) => (
            <button
              key={t.symbol}
              onClick={() => setSelectedTicker(t.symbol)}
              data-testid={`flow-intraday-ticker-${t.symbol}`}
              className={[
                "inline-flex min-h-[44px] items-center rounded-full border px-2.5 py-0.5 text-[12px] font-semibold transition lg:min-h-0",
                selectedTicker === t.symbol
                  ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-300"
                  : "border-border/50 text-muted-foreground hover:border-cyan-500/30",
              ].join(" ")}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {ticker && (
        <>
          <CallPutChart key={ticker.symbol} series={ticker.series} label={ticker.label} />
          {/* The minute-by-minute views, the sides and the ratio are one tap away (master list S10). With too few samples the
              reason shows here, not behind the tap. */}
          {ticker.series.length < 2 ? <IntradayVolChart ticker={ticker} estimated={ticker.isEstimated} /> : (
            <CardDetails id="flow-intraday-more" label="Details: sides, ratio, minute by minute" className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[32px]" lines={GLANCE_NOTES}>
              <IntradayVolChart
                ticker={ticker}
                estimated={ticker.isEstimated}
                pcrRead={[...(flow?.indexGroup ?? []), ...(flow?.mag7Group ?? [])].find((t) => t.symbol === ticker.symbol)?.pcrRead}
              />
            </CardDetails>
          )}
        </>
      )}
    </div>
  );
}

export default function FlowPanel({ onOpenSettings }: { onOpenSettings?: () => void } = {}) {
  const [chainSymbol, setChainSymbol] = useState("SPX");
  const { data, isLoading, isError } = useQuery<FlowResponse>({
    queryKey: ["/api/flow"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/flow");
      return r.json();
    },
    refetchInterval: livePoll(10_000),
    staleTime: 8_000,
    refetchOnWindowFocus: true,
  });

  const color = useMemo(() => zoneColor(data?.aggregate.zone ?? "unavailable"), [data?.aggregate.zone]);

  if (isLoading && !data) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Put / Call Flow</CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-28 w-full" />
        </CardContent>
      </Card>
    );
  }
  if (isError || !data) {
    return (
      <Card>
        <CardContent className="p-4 text-sm text-muted-foreground">
          P/C flow offline — Schwab chain unavailable. Reconnect to see ratio.
        </CardContent>
      </Card>
    );
  }

  const agg = data.aggregate;
  const series = data.intradaySeries;

  return (
    <Card data-testid="flow-panel">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Activity className="h-4 w-4 text-cyan-400" />
            Put / Call Flow Ratio
            <LivenessBadge feedName="flow" value={agg.combinedPcr} stale={data.indexGroup.some((t) => t.chainStale === true)} lastSession={data.indexGroup.some((t) => t.chainLastSession === true)} className="ml-1" />
            <EdgeInfo id="pc-flow" />
          </CardTitle>
          <div className="text-[12px] text-muted-foreground">
            <span title={data.coverage}>Schwab chains 0-7 DTE</span> · {etTimeLabel(data.asOf * 1000)}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* ─── FLOW ALERTS — Schwab-driven, Flow tab only ─── */}
      <div className="mb-4">
        <FlowAlertsPanel symbol={chainSymbol} onOpenSettings={onOpenSettings} />
      </div>

      {/* Symbol selector for chain */}
      <div className="mb-3 flex items-center gap-2">
        <span className="text-[12px] uppercase tracking-wider text-muted-foreground font-semibold">Chain Symbol</span>
        <Select value={chainSymbol} onValueChange={setChainSymbol}>
          <SelectTrigger className="h-11 w-24 text-[13px] lg:h-8" data-testid="chain-symbol-select">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="SPX">SPX</SelectItem>
            <SelectItem value="SPY">SPY</SelectItem>
            <SelectItem value="QQQ">QQQ</SelectItem>
            <SelectItem value="IWM">IWM</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Top row: big aggregate read + sparkline */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[auto_1fr_auto]">
          {/* Big combined PCR */}
          <div className={`flex items-center gap-3 rounded-lg border ${color.border} ${color.bg} px-4 py-3`}>
            <div>
              <div className="text-[12px] uppercase tracking-wider text-muted-foreground">Combined PCR</div>
              <div className={`font-mono text-3xl font-bold tabular-nums ${color.text}`}>
                {fmtPcr(agg.combinedPcr)}
              </div>
            </div>
            <div className="h-8 w-px bg-border/50" />
            <div className="flex flex-col gap-1">
              <Badge variant="outline" className={`${color.border} ${color.text} text-[12px]`}>
                {agg.zone === "bearish" ? <TrendingDown className="mr-1 h-2.5 w-2.5" /> : agg.zone === "bullish" ? <TrendingUp className="mr-1 h-2.5 w-2.5" /> : <Minus className="mr-1 h-2.5 w-2.5" />}
                {zoneLabel(agg.zone)}
              </Badge>
              {agg.pcrRead && (agg.pcrRead.zone === "insufficient_history"
                ? <div className="text-[12px] text-muted-foreground" title={agg.pcrRead.reason ?? agg.pcrRead.method}>{agg.pcrRead.n} of 20 sessions recorded</div>
                : zDetail(agg.pcrRead) ? <div className="text-[12px] text-muted-foreground" title={agg.pcrRead.reason ?? agg.pcrRead.method}>{zDetail(agg.pcrRead)}</div> : null)}
              <div className="flex gap-3 text-[12px] text-muted-foreground">
                <span>Idx <span className="font-mono text-foreground">{fmtPcr(agg.indexPcr)}</span></span>
                <span>Mag7 <span className="font-mono text-foreground">{fmtPcr(agg.mag7Pcr)}</span></span>
              </div>
            </div>
          </div>

          {/* Intraday spark */}
          <div className="flex flex-col justify-center rounded-lg border border-border/40 bg-muted/10 px-3 py-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[12px] uppercase tracking-wider text-muted-foreground">Intraday PCR (last {series.length} samples)</span>
              <span className="text-[12px] text-muted-foreground">≈ {Math.round((series.length * 10) / 60)} min</span>
            </div>
            {series.length >= 2
              ? <PcrSparkline series={series} width={360} height={56} showAxis bands={agg.pcrRead} />
              : <div className="flex h-14 items-center text-[12px] text-muted-foreground">insufficient samples: {series.length} fresh Schwab read{series.length === 1 ? "" : "s"} so far</div>}
            <div className="mt-0.5 text-[12px] text-muted-foreground">
              {hasPcrBands(agg.pcrRead)
                ? `bands = combined ±1 sd at this clock time (${agg.pcrRead!.n} sessions)`
                : `no zone bands: ${agg.pcrRead?.reason ?? "combined history unavailable"}`}
            </div>
          </div>

          {/* Interpretation key */}
          <div className="hidden flex-col justify-center gap-1 text-[12px] text-muted-foreground md:flex">
            <div className="flex items-center gap-1"><span className="h-1.5 w-3 rounded-sm" style={{ background: CALL_HEX }} /> z ≤ −1 call-heavy for symbol</div>
            <div className="flex items-center gap-1"><span className="h-1.5 w-3 rounded-sm bg-muted-foreground/60" /> |z| &lt; 1 normal for symbol</div>
            <div className="flex items-center gap-1"><span className="h-1.5 w-3 rounded-sm" style={{ background: PUT_HEX }} /> z ≥ +1 put-heavy for symbol</div>
            <div className="text-muted-foreground">vs own last 60 sessions at this clock time · descriptive, not a forecast</div>
          </div>
        </div>

        {(() => {
          const short = [...data.indexGroup, ...data.mag7Group].filter((t) => t.pcrRead?.zone === "insufficient_history");
          if (!short.length) return null;
          const n = Math.min(...short.map((t) => t.pcrRead?.n ?? 0));
          return <p className="text-[12px] text-amber-300" data-testid="flow-no-baseline">No baseline yet for {short.length === data.indexGroup.length + data.mag7Group.length ? "these symbols" : short.map((t) => t.label).join(", ")}: {n} of the 20 sessions needed are recorded, so a ratio is shown without saying whether it is high or low for that symbol.</p>;
        })()}

        {/* Index row */}
        <div>
          <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">Index</div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {data.indexGroup.map((t) => <FlowTile key={t.symbol} tick={t} />)}
          </div>
        </div>

        {/* Mag 7 row */}
        <div>
          <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">Mag 7</div>
          <div className="grid grid-cols-2 gap-2 xs:grid-cols-3 sm:grid-cols-4 lg:grid-cols-7">
            {data.mag7Group.map((t) => <FlowTile key={t.symbol} tick={t} />)}
          </div>
        </div>

        {data.warnings.length > 0 && (
          <div className="text-[12px] text-amber-400/70">
            {data.warnings.join(" · ")}
          </div>
        )}

        {/* ─── Intraday Call/Put Volume Chart ─── */}
        <IntradayFlowSection flow={data} />
      </CardContent>
    </Card>
  );
}

// Compact strip for Chart tab
export function FlowStrip() {
  const { data, isError, error } = useQuery<FlowResponse>({
    queryKey: ["/api/flow"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/flow");
      return r.json();
    },
    refetchInterval: livePoll(10_000),
    staleTime: 8_000,
  });

  // No ratio: the feed's own reason (shared/flowFeed.ts, master list C6). A flat line with dashes read as a broken signal.
  const down = data ? flowFeedState({ indexPcr: data.aggregate.indexPcr, mag7Pcr: data.aggregate.mag7Pcr, tickers: [...data.indexGroup, ...data.mag7Group] }) : isError ? flowFeedState(null, error) : null;
  if (down) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border/40 bg-card/40 px-3 py-2" data-testid="flow-strip" data-state={down.label}>
        <Activity className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        <span className="text-[13px] font-semibold text-foreground/90">Put/call flow</span>
        <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[12px] text-amber-700 dark:text-amber-300" data-testid="flow-strip-state">{down.label}</span>
        <span className="min-w-0 text-[13px] leading-snug text-muted-foreground" data-testid="flow-strip-reason">{down.reason}</span>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center gap-3 rounded-md border border-border/40 bg-card/40 px-3 py-2">
        <Skeleton className="h-6 w-full" />
      </div>
    );
  }

  const agg = data.aggregate;
  const color = zoneColor(agg.zone);

  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-md border ${color.border} ${color.bg} px-3 py-2 backdrop-blur`} data-testid="flow-strip">
      <div className="flex items-center gap-2">
        <Activity className="h-3.5 w-3.5 text-cyan-400" />
        <span className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">P/C Flow</span>
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className={`font-mono text-lg font-bold tabular-nums ${color.text}`}>{fmtPcr(agg.combinedPcr)}</span>
        <span className={`text-[12px] font-semibold ${color.text}`}>{zoneLabel(agg.zone)}</span>
      </div>
      <div className="h-5 w-px bg-border/40" />
      <div className="flex gap-2 text-[12px]">
        <span className="text-muted-foreground">Idx <span className={`font-mono ${color.text}`}>{fmtPcr(agg.indexPcr)}</span></span>
        <span className="text-muted-foreground">Mag7 <span className={`font-mono ${color.text}`}>{fmtPcr(agg.mag7Pcr)}</span></span>
      </div>
      <div className="ml-auto">
        {data.intradaySeries.length >= 2
          ? <PcrSparkline series={data.intradaySeries} width={140} height={28} bands={agg.pcrRead} />
          : <span className="text-[12px] text-muted-foreground">insufficient samples</span>}
      </div>
    </div>
  );
}
