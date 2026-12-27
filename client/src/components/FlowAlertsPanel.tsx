/**
 * FlowAlertsPanel.tsx
 * Live flow alert subsystem — ONLY shown inside the Flow tab, nowhere else.
 * Polls Schwab option chain data every 30s, computes alerts client-side.
 * If Schwab is disconnected, shows a prompt to connect.
 */

import PlainRead from "@/components/PlainRead";
import { readFlowAlerts } from "@shared/plainReads";
import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Bell, X, ChevronDown, ChevronUp, AlertTriangle, Wifi, WifiOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import TrackButton from "@/components/signals/TrackButton";

// ─── Types ────────────────────────────────────────────────────────────────────

export type { FlowAlert, FlowAlertType, AlertSeverity } from "@shared/flowAlerts";
import type { FlowAlert, FlowAlertType, AlertSeverity } from "@shared/flowAlerts";

interface SchwabStatus {
  connected: boolean;
  expiresIn: number;
  refreshExpiresIn: number;
  needsReauth: boolean;
}

interface OptionContract {
  bid: number;
  ask: number;
  last: number;
  mark: number;
  totalVolume: number;
  openInterest: number;
  delta?: number;
  gamma?: number;
  theta?: number;
  vega?: number;
  volatility?: number;
  strikePrice?: number;
}

// ─── Alert computation ────────────────────────────────────────────────────────
// Pure helpers (deterministic ids, merge-on-poll) live in shared/flowAlerts.ts so they are unit-tested.
import { alertKey, mergeAlerts, afterDismissal, heavyStrikes, abnormalHits, HEAVY_STRIKE_HIGH, ABNORMAL_RULE, type AbnormalHit, type ContractSteps } from "@shared/flowAlerts";
import { ContractChip, QuietTag, SizeBar } from "@/components/flow/FlowBits";
import { strikeText } from "@shared/flowRead";
import { fullDate } from "@shared/fullDate";
import { etTime } from "@shared/etTime";
import ContractBuildList from "@/components/ContractBuildList";

function computeAlerts(
  prevChainRef: Record<string, Record<string, OptionContract[]>> | null,
  callMap: Record<string, Record<string, OptionContract[]>>,
  putMap: Record<string, Record<string, OptionContract[]>>,
  symbol: string,
  prevPcr: number | null,
  currentPcr: number | null,
  /** The chain's own data time: an alert is dated by the data it was read from, not by the poll. */
  chainAsOfMs: number = Date.now(),
): FlowAlert[] {
  const alerts: FlowAlert[] = [];
  const now = chainAsOfMs;

  // Helper: get total vol / OI for a strike across an expiry map
  function getStrikeStats(map: Record<string, Record<string, OptionContract[]>>) {
    const strikeVol: Record<string, number> = {};
    const strikeOI: Record<string, number> = {};
    for (const expKey of Object.keys(map)) {
      for (const strike of Object.keys(map[expKey])) {
        const contracts = map[expKey][strike];
        const vol = contracts.reduce((s, c) => s + (c.totalVolume ?? 0), 0);
        const oi = contracts.reduce((s, c) => s + (c.openInterest ?? 0), 0);
        strikeVol[strike] = (strikeVol[strike] ?? 0) + vol;
        strikeOI[strike] = (strikeOI[strike] ?? 0) + oi;
      }
    }
    return { strikeVol, strikeOI };
  }

  const callStats = getStrikeStats(callMap);
  const putStats = getStrikeStats(putMap);

  // 1. Unusual volume is no longer built here. These per-strike sums add every expiry together, so a
  //    row could be several contracts. It is read per contract, with its five-minute build, from
  //    /api/flow/contract-alerts (ContractBuildList).

  // 2. HEAVY STRIKE (type key "BLOCK" kept internally, for the deterministic ids and
  //    saved dismissals) — cumulative day volume on one strike >= 2000 contracts,
  //    every expiry added. The chain snapshot has no trade sizes, so this is many
  //    trades summed, never one print: the screen never calls it a block (HMDI-4).
  for (const h of heavyStrikes(callMap as any, putMap as any)) {
    const dominant: "C" | "P" = h.split.call >= h.split.put ? "C" : "P";
    alerts.push({
      id: alertKey("BLOCK", symbol, h.strike, dominant),
      ts: now,
      type: "BLOCK",
      symbol,
      strike: h.strike,
      side: dominant,
      message: `${h.total.toLocaleString("en-US")} contracts today on the ${strikeText(h.strike)} strike, every expiry and trade added (not one print): ${h.split.call.toLocaleString("en-US")} calls, ${h.split.put.toLocaleString("en-US")} puts`,
      severity: h.total >= HEAVY_STRIKE_HIGH ? "high" : "med",
      split: h.split,
    });
  }

  // 3. P/C SKEW SHIFT — ratio moved > 0.2 since last poll
  if (prevPcr !== null && currentPcr !== null) {
    const shift = Math.abs(currentPcr - prevPcr);
    if (shift > 0.2) {
      const direction = currentPcr > prevPcr ? "up: more put volume against call volume" : "down: less put volume against call volume";
      alerts.push({
        id: alertKey("PC_SHIFT", symbol, undefined, undefined),
        ts: now,
        type: "PC_SHIFT",
        symbol,
        message: `Put/call volume ratio moved ${shift.toFixed(2)} since the last poll, now ${currentPcr.toFixed(2)}: ${direction}`,
        severity: shift > 0.4 ? "high" : "med",
      });
    }
  }

  // 4. WALL_BUILD — check for large gamma concentration at any single strike
  // (proxied via large OI at strikes not previously dominant)
  for (const [strikeStr, oi] of Object.entries(callStats.strikeOI)) {
    if (oi >= 10000) {
      alerts.push({
        id: alertKey("WALL", symbol, parseFloat(strikeStr), "C"),
        ts: now,
        type: "WALL",
        symbol,
        strike: parseFloat(strikeStr),
        side: "C",
        message: `Call open interest of ${oi.toLocaleString("en-US")} contracts at ${strikeText(parseFloat(strikeStr))}, every expiry added (the prior close's figure; it does not change during the day)`,
        severity: oi >= 50000 ? "high" : oi >= 25000 ? "med" : "low",
      });
    }
  }
  for (const [strikeStr, oi] of Object.entries(putStats.strikeOI)) {
    if (oi >= 10000) {
      alerts.push({
        id: alertKey("WALL", symbol, parseFloat(strikeStr), "P"),
        ts: now,
        type: "WALL",
        symbol,
        strike: parseFloat(strikeStr),
        side: "P",
        message: `Put open interest of ${oi.toLocaleString("en-US")} contracts at ${strikeText(parseFloat(strikeStr))}, every expiry added (the prior close's figure; it does not change during the day)`,
        severity: oi >= 50000 ? "high" : oi >= 25000 ? "med" : "low",
      });
    }
  }

  // Deduplicate: keep only the highest-severity per (type+strike+side)
  const seen = new Set<string>();
  const deduped: FlowAlert[] = [];
  for (const a of alerts) {
    const key = `${a.type}-${a.strike ?? "x"}-${a.side ?? "x"}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(a);
    }
  }
  return deduped.slice(0, 15); // cap at 15 per poll
}

// ─── Alert row component ──────────────────────────────────────────────────────

// Severity is weight and an icon, never a call or put colour (amber reads as a put): high is bold with a warning mark,
// medium semibold, low regular. The row itself is neutral glass.
const SEVERITY_CLASSES: Record<AlertSeverity, { label: string; text: string; word: string }> = {
  low: { label: "font-medium", text: "text-muted-foreground", word: "low" },
  med: { label: "font-semibold", text: "text-foreground/90", word: "medium" },
  high: { label: "font-bold", text: "text-foreground", word: "high" },
};

const TYPE_LABELS: Record<FlowAlertType, string> = {
  UNUSUAL_VOL: "Unusual volume",
  BLOCK: "Heavy strike, all expiries",
  MAGNET: "Strike magnet",
  PC_SHIFT: "Put/call shift",
  WALL: "Open interest wall",
};

/** Calls against puts on a heavy strike (blue and amber), and the two expiries that carry the most. */
function HeavySplitBar({ split }: { split: NonNullable<FlowAlert["split"]> }) {
  const total = split.call + split.put;
  const callPct = total > 0 ? (split.call / total) * 100 : 0;
  return (
    <div className="space-y-1" data-testid="flow-alert-split">
      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-foreground/10" aria-label={`${Math.round(callPct)}% calls, ${Math.round(100 - callPct)}% puts`}>
        <span className="h-full bg-[rgb(var(--bc-call)/0.75)]" style={{ width: `${callPct.toFixed(1)}%` }} />
        <span className="h-full bg-[rgb(var(--bc-put)/0.75)]" style={{ width: `${(100 - callPct).toFixed(1)}%` }} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-muted-foreground">
        <span className="text-[rgb(var(--bc-call))]">calls {split.call.toLocaleString("en-US")}</span>
        <span className="text-[rgb(var(--bc-put))]">puts {split.put.toLocaleString("en-US")}</span>
        {split.expiries.length > 0 && <span data-testid="flow-alert-expiries">top: {split.expiries.map((e) => `${fullDate(e.expiry)} ${e.volume.toLocaleString("en-US")}`).join(" · ")}</span>}
      </div>
    </div>
  );
}

function AlertRow({ alert, onDismiss, trackedIds }: { alert: FlowAlert; onDismiss: (id: string) => void; trackedIds: Set<string> }) {
  const s = SEVERITY_CLASSES[alert.severity];
  const time = etTime(alert.ts);

  // Build deterministic tracking id matching server signalTracker.makeId format:
  // ${source}:${symbol}:${type?}:${strike?}:${expiration?}
  const parts = ["flow-alert", alert.symbol];
  if (alert.side) parts.push(alert.side);
  if (alert.strike != null) parts.push(String(alert.strike));
  if (alert.expiry) parts.push(alert.expiry);
  const trackId = parts.join(":");
  const isTracked = trackedIds.has(trackId);

  return (
    <div
      className="flex items-start gap-2 rounded-lg border border-border/40 bg-card/40 px-3 py-2"
      data-testid={`flow-alert-${alert.id}`}
      data-severity={alert.severity}
    >
      <div className="min-w-0 flex-1 space-y-1">
        {/* Header row */}
        <div className="flex items-center gap-2 flex-wrap">
          {alert.severity === "high" && <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-foreground" aria-label="high severity" />}
          <span className={`text-[12px] ${s.label} ${s.text}`} data-testid="flow-alert-type">
            {TYPE_LABELS[alert.type]}
          </span>
          <span className="font-mono text-[12px] text-muted-foreground">{alert.symbol}</span>
          {alert.strike != null && (
            <span className={`font-mono text-[12px] tabular-nums font-semibold ${alert.type === "WALL" ? (alert.side === "C" ? "text-[rgb(var(--bc-call))]" : "text-[rgb(var(--bc-put))]") : "text-foreground"}`} data-testid="flow-alert-strike">
              {strikeText(alert.strike)}{alert.type === "WALL" && alert.side ? alert.side : ""}
            </span>
          )}
          {/* A standing condition read from the chain: dated by the read, not an event time (R-W3). */}
          <span className="font-mono text-[11px] text-muted-foreground ml-auto" data-testid="flow-alert-asof">as of {time} ET · {s.word}</span>
        </div>
        {alert.split ? <HeavySplitBar split={alert.split} /> : null}
        {/* Message */}
        <div className="text-[12px] leading-snug text-muted-foreground 3xl:max-w-[66ch]">{alert.message}</div>
      </div>
      {/* Track + Dismiss */}
      <div className="flex flex-shrink-0 items-center gap-1">
        <TrackButton
          source="flow-alert"
          symbol={alert.symbol}
          type={alert.side}
          strike={alert.strike}
          expiration={alert.expiry}
          label={alert.message}
          isTracked={isTracked}
          trackedId={trackId}
          size="xs"
        />
        <button
          onClick={() => onDismiss(alert.id)}
          className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded p-0.5 text-muted-foreground hover:text-muted-foreground transition"
          aria-label="Dismiss alert"
          data-testid={`dismiss-alert-${alert.id}`}
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

// ─── Abnormal only (R-S7, R-W3) ─────────────────────────────────────────────────

const money = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : `$${Math.round(v)}`);

/** One contract hit again and again with the price short of its strike: its own first and last hit times. */
function AbnormalRow({ h, max, spot }: { h: AbnormalHit; max: number; spot: number }) {
  return (
    <li className="rounded-lg border border-border/40 bg-card/40 px-3 py-2" data-testid="flow-abnormal-row" data-hits={h.hits} data-last={h.lastMs}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <ContractChip type={h.side} strike={h.strike} expiry={h.expiry} spot={spot} short />
          <QuietTag testId="flow-abnormal-hits">×{h.hits} today</QuietTag>
        </span>
        <span className="font-mono text-[13px] font-semibold tabular-nums text-foreground">{money(h.premium)}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 text-[12px] tabular-nums text-muted-foreground">
        <span>{h.hitVolume.toLocaleString("en-US")} in {h.hits} hits · {(h.awayPct * 100).toFixed(1)}% to the strike</span>
        {/* The last hit's five-minute step, by its start: the chain reads give the step, not the trade's minute. */}
        <span className="whitespace-nowrap font-mono" data-testid="flow-abnormal-time" title="The last hit's five-minute step, by its start time">step starting {etTime(h.lastMs)} ET</span>
      </div>
      <SizeBar value={h.premium} max={max} type={h.side} className="mt-1 w-full opacity-80" />
    </li>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface FlowAlertsPanelProps {
  symbol: string;
  onOpenSettings?: () => void;
}

export function FlowAlertsPanel({ symbol, onOpenSettings }: FlowAlertsPanelProps) {
  const [alerts, setAlerts] = useState<FlowAlert[]>([]);
  const [isOpen, setIsOpen] = useState(true);
  // The default view is abnormal only (R-S7, R-W3): the rest is behind "All alerts".
  const [view, setView] = useState<"abnormal" | "all">("abnormal");
  const prevPcrRef = useRef<number | null>(null);
  const prevChainRef = useRef<any>(null);
  /** Alerts the user dismissed this page load: id (carries the symbol) -> severity when dismissed. */
  const dismissedRef = useRef<Map<string, AlertSeverity>>(new Map());
  // A new symbol has no baseline: the previous symbol's chain and put/call ratio are not one
  // (a P/C "shift" and volume jumps were being read between two different tickers).
  useEffect(() => { prevPcrRef.current = null; prevChainRef.current = null; }, [symbol]);

  // Tracked signals — get set of tracked ids so AlertRow can highlight already-tracked
  const trackedQ = useQuery<any>({
    queryKey: ["/api/signals/tracked"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/signals/tracked");
      return r.json();
    },
    refetchInterval: 30_000,
    staleTime: 25_000,
  });
  const trackedIds = new Set<string>();
  ((trackedQ.data?.groups ?? []) as any[]).forEach((g: any) => {
    (g.items ?? []).forEach((i: any) => {
      if (i?.id && i?.status === "OPEN") trackedIds.add(i.id);
    });
  });

  // Check Schwab connection
  const { data: statusData } = useQuery<SchwabStatus>({
    queryKey: ["/api/schwab/status"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/schwab/status");
      return r.json();
    },
    refetchInterval: 30_000,
    staleTime: 25_000,
  });

  const isConnected = statusData?.connected === true;
  // Market closed: the chain is the settled last-session copy and cannot change, so
  // polling it every 30 s is 120 requests an hour for the same bytes.
  const [chainClosed, setChainClosed] = useState(false);

  // Poll option chain every 30s when connected and the session is open
  const { data: chainData } = useQuery<any>({
    queryKey: ["/api/market/option-chain", symbol],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/market/option-chain/${symbol}?dte=7`);
      return r.json();
    },
    refetchInterval: chainClosed ? 10 * 60_000 : 30_000,
    staleTime: 25_000,
    enabled: isConnected,
  });
  useEffect(() => { setChainClosed(chainData?.lastSession === true); }, [chainData?.lastSession]);
  // What the header may claim: live only on a current chain; a settled chain is "closed"; a stale one says so.
  const chainLabel: "live" | "closed" | "stale" | null = !chainData || chainData.error ? null
    : chainData.stale ? "stale" : chainData.lastSession ? "closed" : "live";

  // Compute P/C ratio from chain data
  const computePcr = useCallback((chain: any): number | null => {
    if (!chain || chain.error) return null;
    let totalCallVol = 0;
    let totalPutVol = 0;
    if (chain.callExpDateMap) {
      for (const expKey of Object.keys(chain.callExpDateMap)) {
        for (const strikes of Object.values(chain.callExpDateMap[expKey] as any)) {
          for (const c of strikes as any[]) totalCallVol += c.totalVolume ?? 0;
        }
      }
    }
    if (chain.putExpDateMap) {
      for (const expKey of Object.keys(chain.putExpDateMap)) {
        for (const strikes of Object.values(chain.putExpDateMap[expKey] as any)) {
          for (const c of strikes as any[]) totalPutVol += c.totalVolume ?? 0;
        }
      }
    }
    return totalCallVol > 0 ? totalPutVol / totalCallVol : null;
  }, []);

  // Run alert engine whenever chain data updates
  useEffect(() => {
    if (!chainData || chainData.error || !isConnected) return;
    const currentPcr = computePcr(chainData);
    const newAlerts = computeAlerts(
      prevChainRef.current,
      chainData.callExpDateMap ?? {},
      chainData.putExpDateMap ?? {},
      symbol,
      prevPcrRef.current,
      currentPcr,
      Number.isFinite(chainData.asOfMs) ? chainData.asOfMs : Date.now(),
    );
    // A dismissed standing condition stays dismissed (ids are deterministic, so the next poll would re-add
    // it as new); a later P/C shift or a rise in severity still shows (shared/flowAlerts.ts).
    const kept = afterDismissal(newAlerts, dismissedRef.current);
    if (kept.length > 0) {
      // Same condition -> same row, updated in place; only a new condition is a new row.
      setAlerts((prev) => mergeAlerts(prev, kept));
    }
    prevPcrRef.current = currentPcr;
    prevChainRef.current = chainData;
  }, [chainData, symbol, isConnected, computePcr]);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => { const a = prev.find((x) => x.id === id); if (a) dismissedRef.current.set(id, a.severity); return prev.filter((x) => x.id !== id); });
  }, []);

  const dismissAll = useCallback(() => setAlerts((prev) => { for (const a of prev) dismissedRef.current.set(a.id, a.severity); return []; }), []);

  // Contracts hit again and again today with the price short of the strike (/api/flow/contract-alerts, the same query as
  // the contract list below; one fetch).
  const buildQ = useQuery<{ alerts?: ContractSteps[]; todayMostActive?: ContractSteps[] }>({
    queryKey: ["/api/flow/contract-alerts", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/flow/contract-alerts?symbol=${encodeURIComponent(symbol)}`)).json(),
    refetchInterval: isOpen ? 60_000 : false,
    staleTime: 30_000,
    enabled: isConnected,
  });
  const spot: number | null = (() => { const u = chainData?.underlying?.last ?? chainData?.underlyingPrice; return typeof u === "number" && u > 0 ? u : null; })();
  const abnormal = abnormalHits([buildQ.data?.alerts ?? [], buildQ.data?.todayMostActive ?? []], spot);
  const abnormalMax = Math.max(0, ...abnormal.map((h) => h.premium));

  const highCount = alerts.filter((a) => a.severity === "high").length;
  const totalCount = alerts.length;

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <div className="flow-alerts-host rounded-lg border border-border/50 bg-card/30">
        {/* Header */}
        <div className="batcave-flow-alerts-header flex items-center gap-2 px-4 py-3"
          data-testid="flow-alerts-header">
          <CollapsibleTrigger asChild>
            <button type="button"
              className="flex min-h-[44px] min-w-[44px] flex-1 basis-48 items-center justify-between gap-2 text-left"
              data-testid="flow-alerts-toggle" data-ws-fold=""
              aria-label={`${isOpen ? "Collapse" : "Expand"} flow alerts; ${totalCount} alerts, ${highCount} high severity; ${!isConnected ? "offline" : chainLabel === "closed" ? "market closed, last-session chain" : chainLabel === "stale" ? "Schwab chain stale" : "Schwab live"}`}
            >
              <span className="batcave-flow-alerts-summary flex items-center gap-2">
                <Bell aria-hidden="true" className={`h-3.5 w-3.5 ${totalCount > 0 ? "text-foreground" : "text-muted-foreground"}`} />
                <span className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Flow Alerts
                </span>
                {totalCount > 0 && (
                  <span className="batcave-flow-alerts-counts flex items-center gap-1">
                    {/* Pills grow with their text (the 9 px label is drawn at 13 px from 1024 px) and never wrap: "10 HIGH" broke over its pill in a narrower panel. */}
                    <span className="flex min-h-[16px] min-w-[1rem] items-center justify-center whitespace-nowrap rounded-full bg-foreground/15 px-1 font-mono text-[9px] font-bold leading-none text-foreground">
                      {totalCount}
                    </span>
                    {highCount > 0 && (
                      <span className="flex min-h-[16px] min-w-[1rem] items-center justify-center whitespace-nowrap rounded-full border border-foreground/40 px-1 font-mono text-[9px] font-bold leading-none text-foreground">
                        {highCount} HIGH
                      </span>
                    )}
                  </span>
                )}
                {/* Connection status indicator */}
                <span className="flex items-center gap-1 ml-2">
                  {isConnected && chainLabel === "closed" ? (
                    <span className="flex items-center gap-1 text-[9px] text-sky-300" title="Market closed: alerts are read from the settled last-session chain and dated by it." data-testid="flow-alerts-closed">
                      <Wifi aria-hidden="true" className="h-2.5 w-2.5" /> CLOSED · LAST SESSION
                    </span>
                  ) : isConnected && chainLabel === "stale" ? (
                    <span className="flex items-center gap-1 text-[9px] text-amber-400" title={chainData?.staleReason ?? "chain stale"}>
                      <Wifi aria-hidden="true" className="h-2.5 w-2.5" /> CHAIN STALE
                    </span>
                  ) : isConnected ? (
                    <span className="flex items-center gap-1 text-[9px] text-emerald-400">
                      <Wifi aria-hidden="true" className="h-2.5 w-2.5" /> SCHWAB LIVE
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[9px] text-muted-foreground/60">
                      <WifiOff aria-hidden="true" className="h-2.5 w-2.5" /> OFFLINE
                    </span>
                  )}
                </span>
              </span>
              {isOpen ? (
                <ChevronUp aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground" />
              )}
            </button>
          </CollapsibleTrigger>
          {totalCount > 0 && (
            <button type="button" onClick={dismissAll}
              className="shrink-0 rounded px-2 py-0.5 text-[9px] text-muted-foreground hover:text-foreground transition border border-border/40 hover:border-border"
              data-testid="dismiss-all-alerts" aria-label="Clear all flow alerts">
              clear all
            </button>
          )}
        </div>

        <CollapsibleContent>
          <div className="border-t border-border/30 px-4 pb-4 pt-3 space-y-2">
            <PlainRead read={readFlowAlerts({ total: totalCount, high: highCount, connected: statusData == null ? null : isConnected, chainRead: chainLabel != null, lastSession: chainLabel === "closed", stale: chainLabel === "stale" })} testId="flow-alerts-plain" />
            {isConnected && (
              <div className="flex items-center gap-1" role="group" aria-label="Which alerts" data-testid="flow-alerts-view">
                {([["abnormal", `Abnormal only · ${abnormal.length}`], ["all", `All alerts · ${totalCount}`]] as const).map(([k, label]) => (
                  <button key={k} type="button" onClick={() => setView(k)} aria-pressed={view === k}
                    className={`min-h-[44px] rounded-md border px-3 text-[12px] tabular-nums transition-colors lg:min-h-[30px] ${view === k ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-border/40 text-muted-foreground hover:text-foreground"}`}
                    data-testid={`flow-alerts-view-${k}`}>{label}</button>
                ))}
              </div>
            )}
            {isConnected && view === "abnormal" && <p className="text-[11px] leading-snug text-muted-foreground" data-testid="flow-abnormal-rule">Listed: {ABNORMAL_RULE}.</p>}
            {!isConnected ? (
              /* Disconnected state */
              <div className="flex flex-col items-center gap-3 py-4 text-center">
                <WifiOff className="h-8 w-8 text-muted-foreground" />
                <div>
                  <div className="text-sm font-medium text-muted-foreground">Schwab offline — connect to watch flow alerts</div>
                  <div className="text-xs text-muted-foreground mt-1">
                    Real-time option chain data required to detect unusual volume, heavy strikes, and wall formation.
                  </div>
                </div>
                {onOpenSettings && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-[44px] border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                    onClick={onOpenSettings}
                    data-testid="connect-schwab-flow-btn"
                  >
                    Connect Schwab
                  </Button>
                )}
              </div>
            ) : view === "abnormal" ? (
              /* Abnormal only: the default */
              abnormal.length ? (
                <ul className="space-y-1.5" data-testid="flow-abnormal-list">
                  {abnormal.slice(0, 8).map((h) => <AbnormalRow key={h.occ} h={h} max={abnormalMax} spot={spot as number} />)}
                </ul>
              ) : (
                <p className="py-2 text-[13px] leading-snug text-muted-foreground" data-testid="flow-abnormal-none">
                  {spot == null ? `None read: ${symbol}'s price is not in the chain read.` : buildQ.isError ? "Not read: the contract record request failed." : `None abnormal on ${symbol} so far today: no contract was ${ABNORMAL_RULE}.`}
                </p>
              )
            ) : alerts.length === 0 ? (
              /* Connected, no alerts yet */
              <div className="flex flex-col items-center gap-2 py-4 text-center">
                <Bell className="h-6 w-6 text-muted-foreground" />
                <div className="text-xs text-muted-foreground">
                  {symbol} flow is quiet — no alerts yet
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Polling every 30s · alerts fire on unusual volume, heavy strikes, P/C shifts, wall formation
                </div>
              </div>
            ) : (
              /* Alert rows: two across when the panel is at least 1,100 px wide, three from 1,700 px (screens.css,
                 a container query on the panel's own width, so a narrow board panel keeps one column), so a row's
                 time and its message stay close (review of #380: at 2560 px each message sat in the left 40%). */
              <div className="flow-alerts-rows flex max-h-60 flex-col gap-1.5 overflow-y-auto" data-testid="flow-alerts-rows">
                {alerts.map((alert) => (
                  <AlertRow key={alert.id} alert={alert} onDismiss={dismissAlert} trackedIds={trackedIds} />
                ))}
              </div>
            )}

            {/* Alert type legend */}
            {isConnected && view === "all" && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-border/20">
                {(["BLOCK", "PC_SHIFT", "WALL"] as FlowAlertType[]).map((type) => (
                  <span key={type} className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {TYPE_LABELS[type]}
                  </span>
                ))}
              </div>
            )}
            {isConnected && view === "all" && <ContractBuildList symbol={symbol} enabled={isOpen} />}
            {isConnected && view === "all" && (
              <div className="text-[10px] leading-snug text-muted-foreground/80 3xl:max-w-[66ch]" data-testid="flow-alerts-thresholds">
                fixed thresholds (hand-set, not fit to outcomes): heavy strike = 2,000+ contracts on one strike with every expiry added (5,000+ is high); put/call shift = ratio moved more than 0.2 since the last poll; wall = 10,000+ open interest on one strike. Severity is shown by weight and a warning mark on high.
              </div>
            )}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
