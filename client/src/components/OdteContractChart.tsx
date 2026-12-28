/**
 * OdteContractChart.tsx
 *
 * ToS-style intraday chart of one option contract, from either source:
 *   · "odte" (default): the live SPX 0DTE tracker, GET /api/odte-tracker/chart?key=<contractKey>&bucketMs=<ms>
 *   · "stored": any contract in the five-minute contract record (contract_vol_5m), GET /api/net-premium/contract
 *     (HMDI-2; the Contract chart panel, components/panels/ContractChartPanel.tsx)
 *   · Top pane: price (close line + high/low envelope shaded, bid/ask band)
 *   · Bottom pane: volume per step by the side of the read's last trade against its quote: at the ask, at the bid,
 *                  between (not trade-by-trade). The tracker's side is the last print against the middle of the
 *                  quote; the stored record's is the one rule of shared/printSide.ts.
 *
 * Polls every 5 s (tracker) or every minute (record) in the regular session (slower when the market is closed:
 * lib/pollInterval), and not at all while the chart is off screen.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ComposedChart,
  Line,
  Area,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";
import { TrendingUp, X, CandlestickChart, ChevronLeft, ChevronRight } from "lucide-react";

import { livePoll } from "@/lib/pollInterval";
import "@/components/flow/flow.css";
import { ContractChip } from "@/components/flow/FlowBits";
import { strikeText } from "@shared/flowRead";

/** At ask teal-400 and at bid violet-400 (flow/flow.css --bc-ask, --bc-bid, dark theme): recharts draws fills as SVG attributes. */
const ASK_HEX = "#2dd4bf";
const BID_HEX = "#a78bfa";
import { fullDate } from "@shared/fullDate";
import { etTimeLabel } from "@shared/etTime";
import { volumeAccount, type VolumePartKey } from "@shared/volumeAccount";
/** The volume account strip's inks: the side pair, muted grey between, slate for the untimed part. */
const PART_INK: Record<VolumePartKey, string> = { before: "#64748b", ask: ASK_HEX, bid: BID_HEX, between: "hsl(var(--muted-foreground) / 0.45)", noQuote: "hsl(var(--muted-foreground) / 0.22)" };
interface ChartBar {
  ts: number;
  timeLabel: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  /** Contracts at the ask (field name from the tracker). */
  buyVol: number;
  /** Contracts at the bid. */
  sellVol: number;
  totalVol: number;
  bidLow: number | null;
  askHigh: number | null;
  /** Stored record only: between the bid and ask, and with no quote or no last price. */
  betweenVol?: number;
  noQuoteVol?: number;
}

interface ChartResponse {
  key: string;
  bucketMs: number;
  bars: ChartBar[];
  firstTs: number | null;
  lastTs: number | null;
  /** Stored record only: the day's sums (shared/netPremium.ts StoredChartResponse). */
  baseline?: number; atAsk?: number; atBid?: number; between?: number; noQuote?: number; dayVolume?: number | null;
}

/** Where the bars come from: the live SPX 0DTE tracker, or the stored five-minute record of any contract. */
export type ContractChartSource = { kind: "odte" } | { kind: "stored"; occ: string; day?: string | null };

interface SelectedMeta {
  key: string;
  label: string;       // "7100C · SPX"
  strike: number;
  side: "call" | "put";
  expiry: string | null;
  last: number | null;
  spot: number;
  bid?: number | null;
  ask?: number | null;
  mid?: number | null;
  volume?: number;
  openInterest?: number;
  deltaVol?: number;
  notional?: number;
  /** Side of the tracker's last print: "buy" = at or above the middle of the quote (shown as "at ask"). */
  classification?: "buy" | "sell" | "neutral";
  distance?: number;
  lastTradeTime?: number | null;
}

function fmtTradeTime(ms: number): string {
  return new Date(ms).toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit",
    hour12: true, timeZone: "America/New_York",
  }) + " ET";
}

const BUCKETS: Array<{ label: string; ms: number }> = [
  { label: "1m", ms: 60_000 },
  { label: "5m", ms: 5 * 60_000 },
  { label: "15m", ms: 15 * 60_000 },
];
// The stored record's steps are five minutes: nothing finer exists.
const STORED_BUCKETS: Array<{ label: string; ms: number }> = [
  { label: "5m", ms: 5 * 60_000 },
  { label: "15m", ms: 15 * 60_000 },
  { label: "30m", ms: 30 * 60_000 },
];
const SIDE_WORD = { buy: "at ask", sell: "at bid", neutral: "between" } as const;

/** True while the element is on screen (200 px margin) and the page is shown: polling pauses otherwise. */
function useOnScreen<T extends Element>(): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(true);
  const [shown, setShown] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => { for (const e of es) setOn(e.isIntersecting); }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const f = () => setShown(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  return [ref, on && shown];
}

export default function OdteContractChart({
  meta,
  onClose,
  source = { kind: "odte" },
  idPrefix = "",
  embedded = false,
  priceH,
}: {
  meta: SelectedMeta;
  onClose?: () => void;
  source?: ContractChartSource;
  /** Prefixes every test id (a panel's instanceId), so two charts on one page stay apart. */
  idPrefix?: string;
  /** Inside a panel that has its own title: no "Contract" title, no close button. */
  embedded?: boolean;
  /** The price pane's height in px (a Workspace panel sizes it to its box). */
  priceH?: number;
}) {
  const stored = source.kind === "stored";
  // One gradient id per chart: two charts on one page must not share an SVG id (the second would draw the first's fill).
  const fillId = `${idPrefix ? `${idPrefix}-` : ""}priceFill-${String(meta.key).replace(/[^A-Za-z0-9_-]/g, "")}`;
  const tid = (x: string) => (idPrefix ? `${idPrefix}-${x}` : x);
  const buckets = stored ? STORED_BUCKETS : BUCKETS;
  const [bucketMs, setBucketMs] = useState<number>(5 * 60_000);
  const [pane, setPane] = useState<"chart" | "details">("chart");
  const [boxRef, visible] = useOnScreen<HTMLDivElement>();
  // Simple swipe detector using a window-scoped scratch var
  const onTouchStart = (e: React.TouchEvent) => {
    (window as any).__odteSwipeX = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = (window as any).__odteSwipeX as number | null;
    const end = e.changedTouches[0]?.clientX ?? null;
    if (start == null || end == null) return;
    const dx = end - start;
    if (Math.abs(dx) < 40) return;
    if (dx < 0) setPane("details"); else setPane("chart");
  };

  const url = source.kind === "stored"
    ? `/api/net-premium/contract?occ=${encodeURIComponent(source.occ)}&bucketMs=${bucketMs}${source.day ? `&day=${source.day}` : ""}`
    : `/api/odte-tracker/chart?key=${encodeURIComponent(meta.key)}&bucketMs=${bucketMs}`;
  const { data, isLoading } = useQuery<ChartResponse>({
    queryKey: source.kind === "stored" ? ["/api/net-premium/contract", source.occ, source.day ?? null, bucketMs] : ["/api/odte-tracker/chart", meta.key, bucketMs],
    queryFn: async () => {
      const r = await apiRequest("GET", url);
      return r.json();
    },
    refetchInterval: visible ? livePoll(stored ? 60_000 : 5_000) : false,
    staleTime: stored ? 30_000 : 4_500,
  });

  // Recharts rows: keep only fully-formed bars, pre-compute envelope + signed vol
  const rows = useMemo(() => {
    const bars = data?.bars ?? [];
    return bars
      .filter(b => b.close != null)
      .map(b => ({
        ts: b.ts,
        time: b.timeLabel,
        close: b.close,
        high: b.high,
        low: b.low,
        hl: b.high != null && b.low != null ? [b.low, b.high] : undefined,
        bidLow: b.bidLow,
        askHigh: b.askHigh,
        ask: b.bidLow != null && b.askHigh != null ? [b.bidLow, b.askHigh] : undefined,
        buyVol: b.buyVol,
        sellVol: b.sellVol,
        // Between the bid and ask (the stored record keeps no-quote steps apart; the tracker has one "other").
        otherVol: b.betweenVol ?? Math.max(0, b.totalVol - b.buyVol - b.sellVol),
        // Stored record: timed contracts whose step had no quote (drawn faint above the rest, so a bar is the step's whole volume).
        noQuoteVol: b.noQuoteVol ?? 0,
        // signed sell (plotted as a negative bar in volume pane — classic ToS)
        sellVolNeg: -b.sellVol,
        // Open interest at the step's read (the stored record): a flat line through the day unless Schwab posts anew.
        oi: (b as { oi?: number | null }).oi ?? null,
      }));
  }, [data]);

  const stats = useMemo(() => {
    if (rows.length === 0) return null;
    const closes = rows.map(r => r.close!).filter(x => x != null) as number[];
    if (closes.length === 0) return null;
    const first = closes[0];
    const last = closes[closes.length - 1];
    const high = Math.max(...closes);
    const low = Math.min(...closes);
    const change = last - first;
    const changePct = first !== 0 ? (change / first) * 100 : 0;
    const totalBuy = rows.reduce((s, r) => s + r.buyVol, 0);
    const totalSell = rows.reduce((s, r) => s + r.sellVol, 0);
    const totalOther = rows.reduce((s, r) => s + r.otherVol, 0);
    // Contracts at the ask minus at the bid, as a share of the two (n = steps with a side).
    const sidedSteps = rows.filter((r) => r.buyVol + r.sellVol > 0).length;
    const dominance = totalBuy + totalSell > 0
      ? ((totalBuy - totalSell) / (totalBuy + totalSell)) * 100
      : null;
    return { first, last, high, low, change, changePct, totalBuy, totalSell, totalOther, dominance, sidedSteps };
  }, [rows]);

  const hasOi = rows.some((r) => r.oi != null);
  // The whole day's volume on one strip (stored record): the bars cover only what was watched trade (R-W8).
  const account = useMemo(() => (stored && data && data.baseline != null
    ? volumeAccount({ baseline: data.baseline, atAsk: data.atAsk ?? 0, atBid: data.atBid ?? 0, between: data.between ?? 0, noQuote: data.noQuote ?? 0, dayVolume: data.dayVolume ?? null }, data.firstTs != null ? etTimeLabel(data.firstTs) : null)
    : null), [stored, data]);
  // The terminal's call and put tokens (client/src/index.css): blue calls, amber puts.
  const badgeTone = meta.side === "call" ? "border-[rgb(var(--bc-call)/0.4)] text-[rgb(var(--bc-call))] bg-[rgb(var(--bc-call)/0.1)]"
                                          : "border-[rgb(var(--bc-put)/0.4)] text-[rgb(var(--bc-put))] bg-[rgb(var(--bc-put)/0.1)]";

  return (
    <Card className={embedded ? "border-border/40 bg-transparent shadow-none" : "border-sky-500/30 bg-gradient-to-br from-background to-sky-500/5"}>
      <CardHeader className={embedded ? "px-0 pb-2 pt-0" : "pb-2"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-sm" data-word-budget={embedded ? "data" : undefined}>
            {!embedded && <CandlestickChart className="h-3.5 w-3.5 text-sky-400" />}
            {!embedded && <span className="text-foreground/80">Contract</span>}
            {meta.expiry ? (
              <span data-word-budget="data"><ContractChip type={meta.side === "call" ? "C" : "P"} strike={meta.strike} expiry={meta.expiry} spot={Number.isFinite(meta.spot) ? meta.spot : null} testId="contract-chart-chip" /></span>
            ) : (
              <Badge variant="outline" className={`h-5 font-mono text-[11px] ${badgeTone}`}>
                {strikeText(meta.strike)}{meta.side === "call" ? "C" : "P"}
              </Badge>
            )}
            {meta.last != null && (
              <span className="font-mono text-sm font-bold tabular-nums">
                ${meta.last.toFixed(2)}
              </span>
            )}
            {stats && (
              <span className={`font-mono text-xs tabular-nums ${stats.change >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                {stats.change >= 0 ? "+" : ""}{stats.change.toFixed(2)} ({stats.changePct >= 0 ? "+" : ""}{stats.changePct.toFixed(1)}%)
              </span>
            )}
            {/* Cumulative session volume (from Schwab snapshot, not live delta bars).
                Shown even after hours when deltaVol is 0 and signed-volume pane is empty. */}
            {meta.volume != null && meta.volume > 0 && (
              <Badge variant="outline" className="h-5 font-mono text-[11px] text-muted-foreground">
                vol {meta.volume.toLocaleString()}
              </Badge>
            )}
            {meta.openInterest != null && meta.openInterest > 0 && (
              <Badge variant="outline" className="h-5 font-mono text-[11px] text-muted-foreground">
                OI {meta.openInterest.toLocaleString()}
              </Badge>
            )}
          </CardTitle>

          <div className="flex flex-wrap items-center gap-1">
            {/* Pane toggle (44 px under 1024 px) */}
            <div className="flex overflow-hidden rounded-md border">
              <Button
                size="sm"
                variant={pane === "chart" ? "default" : "ghost"}
                className="h-11 min-w-[44px] rounded-none px-2 text-[12px] lg:h-6 lg:min-w-[28px] lg:text-[11px]"
                onClick={() => setPane("chart")}
                data-testid={tid("button-pane-chart")}
              >
                chart
              </Button>
              <Button
                size="sm"
                variant={pane === "details" ? "default" : "ghost"}
                className="h-11 min-w-[44px] rounded-none px-2 text-[12px] lg:h-6 lg:min-w-[28px] lg:text-[11px]"
                onClick={() => setPane("details")}
                data-testid={tid("button-pane-details")}
              >
                details
              </Button>
            </div>
            {/* Bucket toggle */}
            <div className="flex overflow-hidden rounded-md border">
              {buckets.map(b => (
                <Button
                  key={b.ms}
                  size="sm"
                  variant={bucketMs === b.ms ? "default" : "ghost"}
                  className="h-11 min-w-[44px] rounded-none px-1.5 text-[12px] lg:h-6 lg:min-w-[28px] lg:text-[11px]"
                  onClick={() => setBucketMs(b.ms)}
                  data-testid={tid(`button-bucket-${b.label}`)}
                >
                  {b.label}
                </Button>
              ))}
            </div>
            {!embedded && onClose && (
            <Button
              size="sm"
              variant="ghost"
              className="h-11 w-11 p-0 lg:h-6 lg:w-6"
              onClick={onClose}
              aria-label="Close the contract chart"
              data-testid={tid("button-close-chart")}
            >
              <X className="h-3 w-3" />
            </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0">
        {/* Swipeable viewport: chart pane | details pane */}
        <div
          ref={boxRef}
          className="relative overflow-hidden"
          data-no-swipe
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <div
            className="flex w-full transition-transform duration-300 ease-out"
            style={{ transform: pane === "chart" ? "translateX(0%)" : "translateX(-100%)" }}
          >
          {/* ▶ Pane A: compact chart (hidden from reading while the details pane is shown) */}
          <div className="w-full shrink-0" style={{ visibility: pane === "chart" ? "visible" : "hidden" }} aria-hidden={pane !== "chart"}>
        {isLoading && rows.length === 0 ? (
          <Skeleton className="h-[220px] w-full" />
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
            <TrendingUp className="h-5 w-5 opacity-60" />
            {stored ? "No steps recorded for this contract yet" : <>Waiting for tick history on {strikeText(meta.strike)}{meta.side === "call" ? "C" : "P"}…</>}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {/* Session mini-stats row above chart */}
            {stats && (
              <div className="grid grid-cols-2 gap-2 rounded-md border border-border/40 bg-muted/20 px-3 py-2 text-[11px] sm:grid-cols-4">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">High</div>
                  <div className="font-mono text-[12px] font-semibold text-foreground tabular-nums" data-word-budget="data">${stats.high.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Low</div>
                  <div className="font-mono text-[12px] font-semibold text-foreground tabular-nums" data-word-budget="data">${stats.low.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">At ask</div>
                  <div className="font-mono text-[12px] font-semibold tabular-nums bc-ask-ink" data-word-budget="data">{stats.totalBuy.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">At bid</div>
                  <div className="font-mono text-[12px] font-semibold tabular-nums bc-bid-ink" data-word-budget="data">{stats.totalSell.toLocaleString()}</div>
                </div>
              </div>
            )}

            {/* Flat-tape banner — marks-only history (no prints, no range) is not a session read */}
            {!stored && stats && stats.high === stats.low && stats.totalBuy + stats.totalSell === 0 && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-1.5 text-[11px] text-amber-400" data-testid="text-flat-tape">
                flat tape — these bars are quote marks only, no trades printed while tracking
                {meta.lastTradeTime ? ` · last actual trade ${fmtTradeTime(meta.lastTradeTime)}` : ""}
              </div>
            )}

            {/* Price pane — bigger */}
            <div className={`${priceH ? "" : embedded ? "h-[200px]" : "h-[280px]"} w-full rounded-md border border-border/30 bg-background/40 p-1`} style={priceH ? { height: priceH } : undefined} data-word-budget="data">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={rows} margin={{ top: 10, right: meta.last != null ? 52 : 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.25} />
                  <XAxis
                    dataKey="time"
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    domain={["auto", "auto"]}
                    tickFormatter={(v) => `$${Number(v).toFixed(2)}`}
                    width={60}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--background))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 6,
                      fontSize: 11,
                    }}
                    formatter={(v: any, name: string) => {
                      if (name === "close") return [`$${Number(v).toFixed(2)}`, "close"];
                      if (name === "hl") {
                        const [lo, hi] = v as [number, number];
                        return [`$${lo.toFixed(2)} - $${hi.toFixed(2)}`, "range"];
                      }
                      if (name === "ask") {
                        const [lo, hi] = v as [number, number];
                        return [`$${lo.toFixed(2)} - $${hi.toFixed(2)}`, "bid/ask"];
                      }
                      return [v, name];
                    }}
                  />
                  {/* Bid/ask envelope */}
                  <Area
                    type="linear"
                    dataKey="ask"
                    stroke="none"
                    fill="#38bdf8"
                    fillOpacity={0.08}
                    isAnimationActive={false}
                    name="ask"
                  />
                  {/* High-low envelope */}
                  <Area
                    type="monotone"
                    dataKey="hl"
                    stroke="none"
                    fill="#38bdf8"
                    fillOpacity={0.18}
                    isAnimationActive={false}
                    name="hl"
                  />
                  {/* Close fill — adds depth */}
                  <Area
                    type="monotone"
                    dataKey="close"
                    stroke="none"
                    fill={`url(#${fillId})`}
                    isAnimationActive={false}
                    name="closeFill"
                  />
                  {/* Close line */}
                  <Line
                    type="monotone"
                    dataKey="close"
                    stroke="#38bdf8"
                    strokeWidth={2.25}
                    dot={false}
                    isAnimationActive={false}
                    name="close"
                  />
                  {/* Horizontal last-price reference */}
                  {meta.last != null && (
                    <ReferenceLine
                      y={meta.last}
                      stroke="#38bdf8"
                      strokeDasharray="3 3"
                      opacity={0.6}
                      label={{
                        value: `$${meta.last.toFixed(2)}`,
                        position: "right",
                        fill: "#38bdf8",
                        fontSize: 10,
                      }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* Volume pane (split buy/sell, ToS style) — bigger.
                When every bar's totalVol is 0 (after-hours or no new prints yet)
                we swap in an empty-state hint so it doesn't look broken. */}
            <div className="h-[140px] w-full rounded-md border border-border/30 bg-background/40 p-1">
              <div className="flex items-center justify-between px-2 pt-1 text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                <span>Volume by side</span>
                {stats && stats.totalBuy + stats.totalSell === 0 && meta.volume != null && meta.volume > 0 && (
                  <span className="text-[11px] text-amber-400/80 normal-case tracking-normal" data-testid="text-no-new-prints">
                    no new prints since tracking began · session total {meta.volume.toLocaleString()}
                    {meta.lastTradeTime ? ` · last trade ${fmtTradeTime(meta.lastTradeTime)}` : ""}
                  </span>
                )}
              </div>
              <ResponsiveContainer width="100%" height="92%">
                <ComposedChart data={rows} margin={{ top: 4, right: meta.last != null ? 52 : 16, left: 0, bottom: 0 }} stackOffset="sign">
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.2} />
                  <XAxis
                    dataKey="time"
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    width={60}
                    tickFormatter={(v) => Math.abs(Number(v)).toLocaleString()}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(var(--background))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 6,
                      fontSize: 11,
                    }}
                    cursor={{ fill: "hsl(var(--muted))", opacity: 0.15 }}
                    formatter={(v: any, name: string) => {
                      const n = Math.abs(Number(v)).toLocaleString();
                      if (name === "buyVol") return [n, "at ask"];
                      if (name === "sellVolNeg") return [n, "at bid"];
                      if (name === "otherVol") return [n, "between"];
                      if (name === "noQuoteVol") return [n, "no quote"];
                      if (name === "oi") return [n, "open interest"];
                      return [v, name];
                    }}
                  />
                  <ReferenceLine y={0} stroke="hsl(var(--border))" strokeWidth={1} />
                  {/* At ask teal and at bid violet (flow/flow.css --bc-ask, --bc-bid): the terminal's side pair, never green and red. */}
                  <Bar dataKey="buyVol" fill={ASK_HEX} stackId="up" isAnimationActive={false} name="buyVol" maxBarSize={24} />
                  <Bar dataKey="otherVol" fill="hsl(var(--muted-foreground))" fillOpacity={0.4} stackId="up" isAnimationActive={false} name="otherVol" maxBarSize={24} />
                  {stored && <Bar dataKey="noQuoteVol" fill="hsl(var(--muted-foreground))" fillOpacity={0.2} stackId="up" isAnimationActive={false} name="noQuoteVol" maxBarSize={24} />}
                  <Bar dataKey="sellVolNeg" fill={BID_HEX} stackId="down" isAnimationActive={false} name="sellVolNeg" maxBarSize={24} />
                  {hasOi && <YAxis yAxisId="oi" orientation="right" hide domain={["auto", "auto"]} />}
                  {hasOi && <Line yAxisId="oi" type="stepAfter" dataKey="oi" stroke="hsl(var(--foreground))" strokeOpacity={0.55} strokeDasharray="4 3" strokeWidth={1.25} dot={false} isAnimationActive={false} name="oi" connectNulls />}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* The day's whole volume (R-W8): what the bars cover, and what traded before recording began. Under 1024 px it
                leads, so it shows without scrolling the card (a phone card stops at 80% of the screen). */}
            {account && account.total > 0 && (
              <div className="order-first space-y-1 px-1 lg:order-none" data-word-budget="data" data-testid={tid("volume-account")} data-total={account.total} data-timed={account.timed} data-baseline={account.baseline}>
                <div className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="text-muted-foreground">Day volume</span>
                  <span className="font-mono tabular-nums text-foreground" data-word-budget="data">{account.total.toLocaleString("en-US")} contracts</span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted/20" role="img" data-word-budget="data"
                  aria-label={account.parts.map((p) => `${p.contracts.toLocaleString("en-US")} ${p.label}`).join(", ")}>
                  {account.parts.map((p) => <span key={p.key} data-part={p.key} title={`${p.contracts.toLocaleString("en-US")} ${p.label}`} style={{ width: `${p.pct}%`, minWidth: 2, background: PART_INK[p.key] }} />)}
                </div>
                <p className="text-[13px] leading-snug text-muted-foreground" data-word-budget="data" data-testid={tid("volume-account-line")}>{account.line}</p>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-muted-foreground px-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {!embedded && <LegendDot color="#38bdf8" label="close price" />}
                <LegendDot color={ASK_HEX} label="at ask" />
                <LegendDot color={BID_HEX} label="at bid" />
                <LegendDot color="hsl(var(--muted-foreground))" label="between" />
                {account && account.baseline > 0 && <span data-word-budget="data"><LegendDot color={PART_INK.before} label="before recording" /></span>}
                {hasOi && <LegendDot color="hsl(var(--foreground))" label="open interest (dashed)" />}
              </div>
              <button
                type="button"
                onClick={() => setPane("details")}
                className="flex min-h-[44px] items-center gap-0.5 font-mono hover:text-foreground lg:min-h-0"
                data-testid={tid("button-swipe-to-details")}
              >
                swipe for details <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
          </div>

          {/* ▶ Pane B: full details (hidden from reading while the chart pane is shown) */}
          <div className="w-full shrink-0 pl-1" style={{ visibility: pane === "details" ? "visible" : "hidden" }} aria-hidden={pane !== "details"}>
            <DetailsPane meta={meta} stats={stats} barsCount={rows.length} bucketMs={bucketMs} onBack={() => setPane("chart")} tid={tid} stored={stored} />
          </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function DetailsPane({
  meta,
  stats,
  barsCount,
  bucketMs,
  onBack,
  tid,
  stored,
}: {
  meta: SelectedMeta;
  stats: { first: number; last: number; high: number; low: number; change: number; changePct: number; totalBuy: number; totalSell: number; totalOther: number; dominance: number | null; sidedSteps: number } | null;
  barsCount: number;
  bucketMs: number;
  onBack: () => void;
  tid: (x: string) => string;
  stored: boolean;
}) {
  const spread = meta.bid != null && meta.ask != null ? meta.ask - meta.bid : null;
  const spreadPct = spread != null && meta.mid ? (spread / meta.mid) * 100 : null;
  const moneyness = meta.side === "call"
    ? (meta.spot - meta.strike)
    : (meta.strike - meta.spot);
  const itm = moneyness > 0;

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={onBack}
        className="flex min-h-[44px] items-center gap-0.5 text-[11px] font-mono text-muted-foreground hover:text-foreground lg:min-h-0"
        data-testid={tid("button-swipe-to-chart")}
      >
        <ChevronLeft className="h-3 w-3" /> back to chart
      </button>

      <div className="grid grid-cols-2 gap-1.5 md:grid-cols-3">
        <DetailRow label="Strike" value={meta.strike.toFixed(0)} />
        <DetailRow label="Side" value={meta.side.toUpperCase()} tone={meta.side === "call" ? "up" : "down"} />
        <DetailRow label="Expiry" value={meta.expiry ? fullDate(meta.expiry) : "—"} />
        {/* A stored contract carries no underlying price and no single trade: rows with nothing to show are left out
            (owner review, Dec 20, 2026, R-C15: the pane was a wall of dashes). */}
        {(!stored || Number.isFinite(meta.spot)) && <DetailRow label="Price" value={Number.isFinite(meta.spot) ? `$${meta.spot.toFixed(2)}` : "—"} />}
        {(!stored || Number.isFinite(moneyness)) && <DetailRow
          label="Moneyness"
          value={Number.isFinite(moneyness) ? `${itm ? "ITM" : "OTM"} ${Math.abs(moneyness).toFixed(1)}` : "—"}
          tone={Number.isFinite(moneyness) ? (itm ? "up" : "down") : undefined}
        />}
        {(!stored || meta.distance != null) && <DetailRow label="Dist ATM" value={meta.distance != null ? meta.distance.toFixed(1) : "—"} />}

        <DetailRow label="Bid" value={meta.bid != null ? `$${meta.bid.toFixed(2)}` : "—"} />
        <DetailRow label="Ask" value={meta.ask != null ? `$${meta.ask.toFixed(2)}` : "—"} />
        <DetailRow label="Mid" value={meta.mid != null ? `$${meta.mid.toFixed(2)}` : "—"} />
        <DetailRow label="Last" value={meta.last != null ? `$${meta.last.toFixed(2)}` : "—"} />
        <DetailRow
          label="Spread"
          value={spread != null ? `$${spread.toFixed(2)}${spreadPct != null ? ` (${spreadPct.toFixed(1)}%)` : ""}` : "—"}
        />
        {(!stored || meta.classification) && <DetailRow
          label="Last trade side"
          value={meta.classification ? SIDE_WORD[meta.classification] : "—"}
          tone={meta.classification === "buy" ? "up" : meta.classification === "sell" ? "down" : undefined}
        />}

        {(!stored || meta.lastTradeTime) && <DetailRow
          label="Last trade"
          value={meta.lastTradeTime ? fmtTradeTime(meta.lastTradeTime) : "—"}
        />}
        <DetailRow label="Volume" value={meta.volume != null ? meta.volume.toLocaleString() : "—"} />
        {(!stored || (meta.deltaVol != null && meta.deltaVol > 0)) && <DetailRow
          label="Δ Volume"
          value={meta.deltaVol != null && meta.deltaVol > 0 ? `+${meta.deltaVol}` : "—"}
          tone={meta.deltaVol && meta.deltaVol > 0 ? "up" : undefined}
        />}
        <DetailRow label="OI" value={meta.openInterest != null ? meta.openInterest.toLocaleString() : "—"} />
        <DetailRow
          label="Notional"
          value={meta.notional != null ? fmtMoney(meta.notional) : "—"}
        />

        {stats && (
          <>
            <DetailRow label="Session High" value={`$${stats.high.toFixed(2)}`} tone="up" />
            <DetailRow label="Session Low" value={`$${stats.low.toFixed(2)}`} tone="down" />
            <DetailRow
              label="Session Δ"
              value={`${stats.change >= 0 ? "+" : ""}${stats.change.toFixed(2)} (${stats.changePct >= 0 ? "+" : ""}${stats.changePct.toFixed(1)}%)`}
              tone={stats.change >= 0 ? "up" : "down"}
            />
            <DetailRow label="At ask" value={stats.totalBuy.toLocaleString()} tone="up" />
            <DetailRow label="At bid" value={stats.totalSell.toLocaleString()} tone="down" />
            <DetailRow label="Between" value={stats.totalOther.toLocaleString()} />
            <DetailRow
              label="Ask minus bid"
              value={stats.dominance == null ? "n/a" : `${stats.dominance >= 0 ? "+" : ""}${stats.dominance.toFixed(0)}% of sided (n=${stats.sidedSteps})`}
              tone={stats.dominance == null ? undefined : stats.dominance >= 0 ? "up" : "down"}
            />
          </>
        )}
      </div>

      <div className="pt-1 text-[11px] font-mono text-muted-foreground">
        {barsCount} bars · {(bucketMs / 60_000).toFixed(0)}m buckets · {stored ? "stored five-minute record" : "live tracker"} · key {meta.key}
      </div>
    </div>
  );
}

function DetailRow({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" }) {
  const color = tone === "up" ? "text-emerald-400" : tone === "down" ? "text-rose-400" : "text-foreground";
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-border/40 bg-background/40 px-2.5 py-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className={`font-mono text-[12px] tabular-nums ${color}`}>{value}</span>
    </div>
  );
}

function fmtMoney(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function _DeprecatedStat({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" }) {
  const color = tone === "up" ? "text-emerald-400" : tone === "down" ? "text-rose-400" : "text-foreground";
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`font-mono text-sm font-semibold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="h-2 w-2 rounded-sm" style={{ background: color }} />
      <span>{label}</span>
    </span>
  );
}
