/**
 * ChainAudit.tsx
 * Live 10-computation SPX option chain audit panel.
 * Renders all 10 institutional metrics from /api/chain-audit.
 */

import LevelSetChip from "@/components/levels/LevelSetChip";
import { levelCalcName } from "@shared/levelPlainName";
import { etTime } from "@shared/etTime";
import { SlowNote } from "@/components/ui/panel-skeleton";
import { useState } from "react";
import DataAgeChip from "./DataAgeChip";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip,
  ResponsiveContainer, ReferenceLine, Cell,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { RefreshCw, AlertTriangle, WifiOff, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

// ─── Types (mirror server/chainAudit.ts) ─────────────────────────────────────

import PlainRead from "@/components/PlainRead";
import LevelScopeNote from "@/components/LevelScopeNote";
import { readDex, readGexLadder, readKeyLevels, readPinning, readUnusualVolume, readVolSurface, readVrp, type PlainRead as PlainReadT } from "@shared/plainReads";

interface DEXResult {
  profile: { strike: number; callDex: number; putDex: number; netDex: number }[];
  maxPositive: { strike: number; value: number } | null;
  maxNegative: { strike: number; value: number } | null;
  flipStrike: number | null;
  flipMethod?: "sign_change" | "peak_fallback" | "none";
  totalCallDex: number;
  totalPutDex: number;
  totalNetDex: number;
  dexState?: "ok" | "partial" | "unavailable";
  dexCoverage?: { contractsWithDelta: number; contractsMissingDelta: number; oiMissingShare: number | null };
}

interface VannaResult {
  profile: { strike: number; vannaExposure: number }[];
  peakVannaStrike: number | null;
  totalVannaDollarPerVolPct: number;
  convention?: string;
  totalVannaDealerNaive?: number;
}

interface CharmResult {
  profile: { strike: number; charmExposure: number }[];
  peakCharmStrike: number | null;
  totalCharmPerDay: number;
  totalCharmToSettlement?: number;
  totalCharmOneDay?: number;
  totalCharmToSettlementDealerNaive?: number;
  totalCharmOneDayDealerNaive?: number;
}

interface SkewEntry {
  expiry: string;
  dte: number;
  put25IV: number | null;
  call25IV: number | null;
  atmIV: number | null;
  skew: number | null;
  elevatedFear: boolean;
}

interface TermStructureEntry { expiry: string; dte: number; atmIV: number | null }
interface TermStructureResult {
  term: TermStructureEntry[];
  contango: boolean | null;
  steepness: number | null;
}

interface UnusualContract {
  symbol: string;
  strike: number;
  side: "call" | "put";
  expiry: string;
  dte: number;
  volume: number;
  oi: number;
  volOiRatio: number;
  lastPrice: number;
  dollarVolume: number;
  deltaNotional: number | null;
}

interface DealerScoreResult {
  score: number;
  rawLong: number;
  rawShort: number;
  regime: "call_dominant" | "put_dominant" | "neutral";
}

interface GEXBucket {
  callWall: number | null;
  putWall: number | null;
  zeroGamma: number | null;
  totalGex: number;
  contractCount: number;
}

interface GEXDecayResult {
  zerodte: GEXBucket;
  short: GEXBucket;
  weekly: GEXBucket;
  monthly: GEXBucket;
  combined: GEXBucket;
}

interface PinStrike { strike: number; prob: number; distance: number; lower?: number; upper?: number; probPerPoint?: number }

interface PinningMeta {
  method: string;
  measure: string;
  state: "ok" | "unavailable";
  reason: string | null;
  expiry: string | null;
  settlementStyle?: "AM" | "PM" | null;
  quotesUsed: number;
  coverage: number | null;
  fitRmse: number | null;
  note: string;
}

interface VRPEntry {
  expiry: string;
  dte: number;
  marketIV: number | null;
  theoreticalIV: number | null;
  vrp: number | null;
  signal: "iv_rich" | "iv_cheap" | "fair" | "no_model" | "n/a";
}

interface ChainAuditResult {
  dex: DEXResult;
  vanna: VannaResult;
  charm: CharmResult;
  skew: SkewEntry[];
  termStructure: TermStructureResult;
  unusualVolume: UnusualContract[];
  dealerScore: DealerScoreResult;
  gexDecay: GEXDecayResult;
  pinning: PinStrike[];
  pinningMeta?: PinningMeta;
  vrp: VRPEntry[];
  contractsProcessed: number;
  expiriesFound: number;
  dataQuality: "full" | "partial" | "minimal";
  /** Where the open interest in this read came from: live, held from an earlier session, or none. */
  oiState?: { source?: string; sessionDate?: string | null; note?: string | null } | null;
}

interface ChainAuditResponse {
  symbol: string;
  requestedSymbol: string;
  spot: number;
  asOf: number;
  audit: ChainAuditResult;
}

// ─── Formatters ───────────────────────────────────────────────────────────────

const fmtStrike = (n: number | null) => n != null ? n.toLocaleString(undefined, { maximumFractionDigits: 0 }) : "N/A";
const fmtIV = (n: number | null) => n != null && isFinite(n) ? `${(n * 100).toFixed(1)}%` : "N/A";
const fmtDollar = (n: number) => {
  if (!isFinite(n)) return "N/A";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return `${sign}$${abs.toFixed(0)}`;
};
const fmtGex = (n: number) => {
  if (!isFinite(n)) return "N/A";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "+";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  return `${sign}$${abs.toFixed(0)}`;
};
const fmtVolume = (n: number) => {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}K`;
  return n.toLocaleString();
};
const fmtDelta = (n: number) => n.toFixed(2);
const fmtRatio = (n: number) => n.toFixed(1) + "x";

function timeAgo(ts: number): string {
  const secs = Math.floor((Date.now() - ts) / 1000);
  if (secs < 10) return "just now";
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  return `${mins}m ago`;
}

// HH:MM:SS ET (24h) from unix ms
function fmtClockET(ts: number | undefined | null): string {
  if (!ts || !isFinite(ts)) return "";
  try {
    return etTime(ts, { seconds: true });
  } catch {
    return "";
  }
}

// ─── Color helpers ────────────────────────────────────────────────────────────

const CALL_COLOR = "#22c55e";
const PUT_COLOR  = "#ef4444";
const NET_COLOR  = "#06b6d4";
const VANNA_COLOR = "#a78bfa";
const CHARM_COLOR = "#f97316";

// ─── Row KPI card ─────────────────────────────────────────────────────────────

function KPICard({
  label, value, sub, color, testId,
}: {
  label: string; value: string; sub?: string; color?: string; testId?: string;
}) {
  return (
    <Card className="bg-card/60 border-border/40" data-testid={testId}>
      <CardContent className="py-3 px-4">
        <div className="text-[11px] uppercase tracking-widest text-muted-foreground font-mono mb-1">{label}</div>
        <div className="font-mono font-bold text-sm" style={{ color: color ?? "var(--foreground)" }}>{value}</div>
        {sub && <div className="font-mono text-[11px] text-muted-foreground mt-0.5">{sub}</div>}
      </CardContent>
    </Card>
  );
}

// ─── GEX Bucket cell ──────────────────────────────────────────────────────────

function GEXBucketCard({ label, bucket, testId }: { label: string; bucket: GEXBucket; testId?: string }) {
  return (
    <Card className="bg-card/60 border-border/40" data-testid={testId}>
      <CardHeader className="py-2 px-3">
        <CardTitle className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent className="px-3 py-1 space-y-0.5">
        <div className="flex justify-between font-mono text-[11px]">
          <span className="text-muted-foreground">{levelCalcName("call-side-above")}</span>
          <span className="text-green-400">{fmtStrike(bucket.callWall)}</span>
        </div>
        <div className="flex justify-between font-mono text-[11px]">
          <span className="text-muted-foreground">{levelCalcName("put-side-below")}</span>
          <span className="text-red-400">{fmtStrike(bucket.putWall)}</span>
        </div>
        <div className="flex justify-between font-mono text-[11px]">
          <span className="text-muted-foreground">{levelCalcName("net-zero")}</span>
          <span className="text-amber-400">{fmtStrike(bucket.zeroGamma)}</span>
        </div>
        <div className="flex justify-between font-mono text-[11px] border-t border-border/30 pt-1 mt-1">
          <span className="text-muted-foreground">Net GEX</span>
          <span className={bucket.totalGex >= 0 ? "text-green-400" : "text-red-400"}>
            {fmtGex(bucket.totalGex)}
          </span>
        </div>
        <div className="font-mono text-[11px] text-muted-foreground">
          {bucket.contractCount} contracts
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Dealer Score Gauge ───────────────────────────────────────────────────────

function DealerGauge({ score, regime }: { score: number; regime: string }) {
  const pct = ((score + 100) / 200) * 100; // map -100..+100 to 0..100%
  const color = score > 10 ? "#22c55e" : score < -10 ? "#ef4444" : "#f59e0b";
  const regimeLabel = regime === "call_dominant" ? "Call Delta Dominant" : regime === "put_dominant" ? "Put Delta Dominant" : "Neutral";
  return (
    <div className="flex flex-col gap-1" data-testid="dealer-gauge">
      <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
        <span>Short (-100)</span>
        <span style={{ color }} className="font-bold text-sm">{score > 0 ? "+" : ""}{score.toFixed(1)}</span>
        <span>Long (+100)</span>
      </div>
      <div className="h-2 w-full rounded-full bg-muted/30 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${Math.max(2, Math.min(98, pct))}%`, background: color }}
        />
      </div>
      <div className="text-center font-mono text-[11px]" style={{ color }}>
        {regimeLabel}
      </div>
    </div>
  );
}

// ─── VRP signal badge ────────────────────────────────────────────────────────

function VRPSignalBadge({ signal }: { signal: VRPEntry["signal"] }) {
  if (signal === "iv_rich") return <Badge className="bg-red-500/20 text-red-400 border-red-500/40 font-mono text-[11px]">IV rich</Badge>;
  if (signal === "iv_cheap") return <Badge className="bg-green-500/20 text-green-400 border-green-500/40 font-mono text-[11px]">IV cheap</Badge>;
  if (signal === "fair") return <Badge className="bg-muted/30 text-muted-foreground border-border/40 font-mono text-[11px]">Fair</Badge>;
  if (signal === "no_model") return <Badge variant="outline" className="font-mono text-[11px] text-amber-400/80 border-amber-500/30" title="Schwab's theoretical vol equals the market IV on this expiry: not an independent model, so no premium can be read.">No model vol</Badge>;
  return <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">N/A</Badge>;
}

// ─── Section wrapper ──────────────────────────────────────────────────────────

function Section({ title, children, testId, plain }: { title: string; children: React.ReactNode; testId?: string; plain?: PlainReadT }) {
  return (
    <div className="space-y-2" data-testid={testId}>
      <div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground border-b border-border/30 pb-1">
        {title}
      </div>
      {plain && <PlainRead read={plain} testId={testId ? `${testId}-plain` : undefined} />}
      {children}
    </div>
  );
}

// ─── Error / Auth state ───────────────────────────────────────────────────────

function AuditError({ message, isSchwabRequired }: { message: string; isSchwabRequired?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-border/40 bg-card/40 py-10 text-center">
      {isSchwabRequired
        ? <WifiOff className="h-8 w-8 text-amber-400" />
        : <AlertTriangle className="h-8 w-8 text-red-400" />}
      <div className="font-mono text-[11px] text-muted-foreground max-w-sm leading-relaxed">{message}</div>
    </div>
  );
}

// ─── Loading skeleton ─────────────────────────────────────────────────────────

function AuditSkeleton() {
  return (
    <div className="space-y-4" data-testid="chain-audit-skeleton">
      <SlowNote waitingOn="the Schwab option chain" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-16 bg-muted/20" />)}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-24 bg-muted/20" />)}
      </div>
      <Skeleton className="h-48 bg-muted/20" />
      <Skeleton className="h-40 bg-muted/20" />
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ChainAudit() {
  const [symbol, setSymbol] = useState("$SPX");

  const { data, isLoading, isError, error, refetch, isFetching, dataUpdatedAt } = useQuery<ChainAuditResponse>({
    queryKey: ["/api/chain-audit", symbol],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/chain-audit?symbol=${encodeURIComponent(symbol)}&dte=60`);
      return r.json();
    },
    refetchInterval: 30_000,
    staleTime: 25_000,
    retry: 1,
  });

  const audit = data?.audit;
  // Not connected is a different state from connected-but-refused (throttle, 502).
  const isSchwabNotConnected = (data as any)?.error === "schwab_required"
    || /schwab_required|not connected/i.test(String((error as any)?.message ?? ""));
  const isSchwabError = (error as any)?.status === 503
    || (data as any)?.error === "schwab_required"
    || (data as any)?.error === "schwab_unavailable"
    || (isError && String((error as any)?.message ?? "").includes("schwab"));

  return (
    <div className="space-y-4" data-testid="chain-audit-panel">
      {/* Header bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/40 bg-card/40 px-3 py-2">
        <span className="font-mono text-[11px] uppercase tracking-widest text-cyan-400">Live Chain Audit</span>
        <span className="text-border/60">·</span>

        {/* Symbol toggle */}
        <div className="flex gap-1 rounded border border-border/60 bg-black/30 p-0.5">
          {(["$SPX", "SPY"] as const).map(s => (
            <Button
              key={s}
              variant={symbol === s ? "default" : "ghost"}
              size="sm"
              className="h-6 px-2.5 text-[11px] font-mono"
              onClick={() => setSymbol(s)}
              data-testid={`btn-chain-symbol-${s}`}
            >
              {s}
            </Button>
          ))}
        </div>

        {data && (
          <Badge variant="outline" className="max-w-full flex-wrap gap-1 whitespace-normal break-words border-cyan-500/40 font-mono text-[11px] text-cyan-400">
            {data.symbol} · {data.audit.contractsProcessed.toLocaleString()} contracts · {data.audit.expiriesFound} expiries
            {" "}<DataAgeChip asOfMs={(data as any).chainAsOfMs ?? null} stale={(data as any).chainStale ?? null} lastSession={(data as any).chainLastSession ?? null} maxAgeMs={(data as any).chainMaxAgeMs ?? null} label="chain" />
          </Badge>
        )}
        {(data as any)?.audit?.oiState && (data as any).audit.oiState.source !== "live" && (
          <Badge variant="outline" className="border-amber-500/40 font-mono text-[11px] text-amber-300" data-testid="chain-audit-oi-state" title={(data as any).audit.oiState.note ?? undefined}>
            {(data as any).audit.oiState.source === "held" ? `OI held from ${(data as any).audit.oiState.sessionDate}` : "No OI from Schwab (weekend): OI-weighted rows read 0"}
          </Badge>
        )}
        {(data as any)?.stale && (
          <Badge variant="outline" className="border-amber-500/40 font-mono text-[11px] text-amber-300" data-testid="chain-audit-stale">
            Last good audit · {(data as any).staleAgeSec != null ? `${Math.round((data as any).staleAgeSec / 60)} min old` : "age unknown"}
          </Badge>
        )}
        {data?.audit?.dataQuality === "partial" && (
          <Badge variant="outline" className="border-amber-500/40 font-mono text-[11px] text-amber-400">
            Partial Data
          </Badge>
        )}

        <div className="ml-auto flex items-center gap-2">
          {dataUpdatedAt > 0 && (
            <span className="font-mono text-[11px] text-muted-foreground" data-testid="chain-audit-timestamp">
              Updated {timeAgo(dataUpdatedAt)}
            </span>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-6 gap-1 font-mono text-[11px]"
            data-testid="btn-chain-audit-refresh"
          >
            <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* States */}
      {isLoading && <AuditSkeleton />}

      {isError && !isLoading && (
        <AuditError
          isSchwabRequired={isSchwabNotConnected}
          message={
            isSchwabNotConnected
              ? "Schwab connection required for chain audit. Connect Schwab in Settings to enable live option chain data."
              : isSchwabError
                ? `Schwab chain unavailable (connected; the read was refused or timed out): ${String((error as any)?.message ?? "no reason given").slice(0, 160)}. Retrying every 30 s.`
                : `Chain audit unavailable: ${(error as any)?.message ?? "unknown error"}`
          }
        />
      )}

      {!isLoading && !isError && !audit && (
        <AuditError message="chain empty — market may be closed or symbol unsupported" />
      )}

      {/* ── Main content ── */}
      {audit && data && (
        <div className="space-y-6">
          {/* Row 1: 4 KPI cards */}
          <Section title="Key Levels" testId="section-kpi" plain={readKeyLevels({ spot: data.spot, flipStrike: audit.dex.flipStrike, flipMethod: audit.dex.flipMethod, score: audit.dealerScore?.score, dexState: audit.dex.dexState, oi: audit.oiState })}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <KPICard
                label={audit.dex.flipMethod === "peak_fallback" ? "DEX Peak Strike (no flip)" : "DEX Flip Strike"}
                value={fmtStrike(audit.dex.flipStrike)}
                sub={audit.dex.flipStrike
                  ? `${(audit.dex.flipStrike - data.spot).toFixed(0)} pts from spot${audit.dex.flipMethod === "peak_fallback" ? " · cumulative DEX does not change sign in the quoted strikes; largest |DEX| above spot shown" : ""}`
                  : undefined}
                color="#06b6d4"
                testId="kpi-dex-flip"
              />
              <KPICard
                label="Peak Vanna Strike (long-holder OI)"
                value={fmtStrike(audit.vanna.peakVannaStrike)}
                sub={`${fmtDollar(audit.vanna.totalVannaDollarPerVolPct)} / 1 vol pt, all OI as held${audit.vanna.totalVannaDealerNaive != null ? ` · dealer sign (calls - puts) ${fmtDollar(audit.vanna.totalVannaDealerNaive)}, all expiries (Heatseeker: one expiry)` : ""}`}
                color="#a78bfa"
                testId="kpi-vanna-peak"
              />
              <KPICard
                label="Peak Charm Strike (long-holder OI)"
                value={fmtStrike(audit.charm.peakCharmStrike)}
                sub={audit.charm.totalCharmToSettlement != null && audit.charm.totalCharmOneDay != null
                  ? `settling within 24h, to settlement ${fmtDollar(audit.charm.totalCharmToSettlement)} · later expiries, next 1 day ${fmtDollar(audit.charm.totalCharmOneDay)}`
                  : `${fmtDollar(audit.charm.totalCharmPerDay)} / day (or to settlement)`}
                color="#f97316"
                testId="kpi-charm-peak"
              />
              <Card className="bg-card/60 border-border/40" data-testid="kpi-dealer-score">
                <CardContent className="py-3 px-4">
                  <div className="text-[11px] uppercase tracking-widest text-muted-foreground font-mono mb-2">
                    Dealer Score
                  </div>
                  <DealerGauge score={audit.dealerScore.score} regime={audit.dealerScore.regime} />
                </CardContent>
              </Card>
            </div>
          </Section>

          {/* Row 2: GEX Decay Ladder */}
          <Section title="GEX Decay Ladder — by DTE Bucket" testId="section-gex-decay" plain={readGexLadder(audit.gexDecay, data.spot, audit.oiState)}>
            <div className="mb-2" data-testid="gex-decay-set"><LevelSetChip set="columns" takenAtMs={(data as any).chainAsOfMs ?? null} replyAtMs={data.asOf ?? null} state={(data as any).chainLastSession ? "last_session" : (data as any).chainStale ? "stale" : "ok"} testId="gex-decay-set-chip" /></div>
            <LevelScopeNote panel="chainAudit" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <GEXBucketCard label="0DTE" bucket={audit.gexDecay.zerodte} testId="gex-bucket-0dte" />
              <GEXBucketCard label="1–2 DTE" bucket={audit.gexDecay.short} testId="gex-bucket-short" />
              <GEXBucketCard label="Weekly (3–7)" bucket={audit.gexDecay.weekly} testId="gex-bucket-weekly" />
              <GEXBucketCard label="Monthly (8+)" bucket={audit.gexDecay.monthly} testId="gex-bucket-monthly" />
            </div>
          </Section>

          {/* Row 3: Term Structure + IV Skew */}
          <Section title="Vol Surface" testId="section-vol-surface" plain={readVolSurface(audit.termStructure, audit.skew)}>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* Term Structure Chart */}
              <Card className="bg-card/60 border-border/40">
                <CardHeader className="py-2 px-3">
                  <CardTitle className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                    Term Structure
                    {audit.termStructure.contango != null && (
                      <Badge variant="outline" className={`text-[11px] font-mono ${audit.termStructure.contango ? "border-green-500/40 text-green-400" : "border-red-500/40 text-red-400"}`}>
                        {audit.termStructure.contango ? "Contango" : "Backwardation"}
                        {audit.termStructure.steepness != null && ` ${(audit.termStructure.steepness * 100).toFixed(1)}pp`}
                      </Badge>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-2 pb-3">
                  {audit.termStructure.term.filter(e => e.atmIV != null).length < 2 ? (
                    <div className="font-mono text-[11px] text-muted-foreground text-center py-8">Insufficient term structure data</div>
                  ) : (
                    <div className="h-40" data-testid="chart-term-structure">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={audit.termStructure.term.filter(e => e.atmIV != null).map(e => ({
                            dte: e.dte,
                            label: `${e.dte}d`,
                            iv: +(e.atmIV! * 100).toFixed(2),
                          }))}
                          margin={{ top: 4, right: 12, left: 0, bottom: 4 }}
                        >
                          <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} />
                          <YAxis
                            tick={{ fontSize: 10, fill: "#64748b" }}
                            tickFormatter={v => `${v}%`}
                            width={36}
                            tickLine={false}
                            axisLine={false}
                          />
                          <Tooltip
                            contentStyle={{ background: "#0a0a0f", border: "1px solid #1e293b", fontSize: 10, fontFamily: "var(--font-mono)" }}
                            formatter={(v: number) => [`${v.toFixed(2)}%`, "ATM IV"]}
                          />
                          <Line
                            type="monotone"
                            dataKey="iv"
                            stroke={NET_COLOR}
                            strokeWidth={2}
                            dot={{ r: 3, fill: NET_COLOR }}
                            isAnimationActive={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* IV Skew table */}
              <Card className="bg-card/60 border-border/40">
                <CardHeader className="py-2 px-3">
                  <CardTitle className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                    IV Skew (25-Delta)
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-0 pb-2">
                  <div className="max-h-44 overflow-y-auto" data-testid="table-iv-skew">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-border/30">
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-1 px-3">Expiry</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-1 text-right">DTE</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-1 text-right">ATM IV</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-1 text-right">25P IV</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-1 text-right">25C IV</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-1 text-right">Skew</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {audit.skew.slice(0, 12).map((row, i) => (
                          <TableRow
                            key={row.expiry}
                            className={`border-border/20 ${row.elevatedFear ? "[&>*]:bg-red-500/5" : ""}`}
                            data-testid={`row-skew-${i}`}
                          >
                            <TableCell className="font-mono text-[11px] py-1 px-3 text-muted-foreground">{row.expiry}</TableCell>
                            <TableCell className="font-mono text-[11px] py-1 text-right">{row.dte}</TableCell>
                            <TableCell className="font-mono text-[11px] py-1 text-right">{fmtIV(row.atmIV)}</TableCell>
                            <TableCell className="font-mono text-[11px] py-1 text-right text-red-400">{fmtIV(row.put25IV)}</TableCell>
                            <TableCell className="font-mono text-[11px] py-1 text-right text-green-400">{fmtIV(row.call25IV)}</TableCell>
                            <TableCell className="font-mono text-[11px] py-1 text-right">
                              {row.skew != null ? (
                                <span className={row.elevatedFear ? "text-red-400 font-semibold" : ""}>
                                  {(row.skew * 100).toFixed(1)}pp
                                  {row.elevatedFear && " !"}
                                </span>
                              ) : "N/A"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </Section>

          {/* Row 4: DEX Profile chart */}
          <Section title="DEX — Delta Exposure Profile" testId="section-dex" plain={readDex(audit.dex, audit.oiState)}>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <Card className="bg-card/60 border-border/40">
                  <CardContent className="px-2 pt-3 pb-2">
                    {audit.dex.profile.length === 0 ? (
                      <div className="font-mono text-[11px] text-muted-foreground text-center py-8">no DEX data for this expiry</div>
                    ) : (
                      <div className="h-44" data-testid="chart-dex">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={audit.dex.profile.slice(
                              Math.max(0, audit.dex.profile.findIndex(p => p.strike >= data.spot) - 15),
                              audit.dex.profile.findIndex(p => p.strike >= data.spot) + 15
                            ).map(p => ({
                              strike: p.strike,
                              callDex: p.callDex,
                              putDex: p.putDex,
                              netDex: p.netDex,
                            }))}
                            margin={{ top: 4, right: 4, left: 0, bottom: 4 }}
                            barSize={6}
                          >
                            <XAxis
                              dataKey="strike"
                              tick={{ fontSize: 10, fill: "#64748b" }}
                              tickLine={false}
                              axisLine={false}
                              tickFormatter={v => v.toLocaleString()}
                            />
                            <YAxis
                              tick={{ fontSize: 10, fill: "#64748b" }}
                              tickFormatter={v => {
                                const abs = Math.abs(v);
                                if (abs >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
                                if (abs >= 1e6) return `${(v / 1e6).toFixed(0)}M`;
                                return v.toFixed(0);
                              }}
                              width={44}
                              tickLine={false}
                              axisLine={false}
                            />
                            <Tooltip
                              contentStyle={{ background: "#0a0a0f", border: "1px solid #1e293b", fontSize: 10, fontFamily: "var(--font-mono)" }}
                              formatter={(v: number, name: string) => [fmtDollar(v), name.toUpperCase()]}
                            />
                            <ReferenceLine y={0} stroke="#475569" strokeDasharray="2 2" />
                            <ReferenceLine x={data.spot} stroke="#f59e0b" strokeDasharray="3 3" />
                            <Bar dataKey="callDex" fill={CALL_COLOR} opacity={0.7} />
                            <Bar dataKey="putDex" fill={PUT_COLOR} opacity={0.7} />
                            <Bar dataKey="netDex" fill={NET_COLOR} opacity={0.9} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
              <div className="space-y-2">
                <KPICard
                  label={audit.dex.dexState === "partial" ? "Net DEX (partial)" : "Net DEX"}
                  value={audit.dex.dexState === "unavailable" ? "unavailable" : fmtDollar(audit.dex.totalNetDex)}
                  sub={audit.dex.dexState === "unavailable"
                    ? "no contract with a usable delta"
                    : audit.dex.dexState === "partial" && audit.dex.dexCoverage
                      ? `${audit.dex.dexCoverage.contractsMissingDelta} contracts without delta${audit.dex.dexCoverage.oiMissingShare != null ? ` (${(audit.dex.dexCoverage.oiMissingShare * 100).toFixed(0)}% of OI)` : ""} excluded · Calls: ${fmtDollar(audit.dex.totalCallDex)}`
                      : `Calls: ${fmtDollar(audit.dex.totalCallDex)}`}
                  color={audit.dex.dexState === "unavailable" ? undefined : audit.dex.totalNetDex >= 0 ? CALL_COLOR : PUT_COLOR}
                  testId="kpi-net-dex"
                />
                {audit.dex.maxPositive && (
                  <KPICard
                    label="Max Positive DEX"
                    value={fmtStrike(audit.dex.maxPositive.strike)}
                    sub={fmtDollar(audit.dex.maxPositive.value)}
                    color={CALL_COLOR}
                    testId="kpi-max-pos-dex"
                  />
                )}
                {audit.dex.maxNegative && (
                  <KPICard
                    label="Max Negative DEX"
                    value={fmtStrike(audit.dex.maxNegative.strike)}
                    sub={fmtDollar(audit.dex.maxNegative.value)}
                    color={PUT_COLOR}
                    testId="kpi-max-neg-dex"
                  />
                )}
              </div>
            </div>
          </Section>

          {/* Row 5: Pinning Probability */}
          <Section title="Settlement Probability per Strike — Nearest Expiry (risk-neutral)" testId="section-pinning" plain={readPinning(audit.pinning, audit.pinningMeta)}>
            {audit.pinning.length === 0 ? (
              <div className="font-mono text-[11px] text-muted-foreground text-center py-4">
                unavailable{audit.pinningMeta?.reason ? `: ${audit.pinningMeta.reason}` : " (chain may be thin)"}
              </div>
            ) : (
              <Card className="bg-card/60 border-border/40">
                <CardContent className="px-2 pt-3 pb-2">
                  <div className="h-32" data-testid="chart-pinning">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={audit.pinning.map(p => ({
                          label: fmtStrike(p.strike),
                          prob: +p.prob.toFixed(2),
                          fill: Math.abs(p.distance) < 5 ? "#f59e0b" : "#06b6d4",
                        }))}
                        margin={{ top: 4, right: 8, left: 0, bottom: 4 }}
                        barSize={32}
                      >
                        <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} />
                        <YAxis
                          tick={{ fontSize: 10, fill: "#64748b" }}
                          tickFormatter={v => `${v.toFixed(0)}%`}
                          width={32}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          contentStyle={{ background: "#0a0a0f", border: "1px solid #1e293b", fontSize: 10, fontFamily: "var(--font-mono)" }}
                          formatter={(v: number) => [`${v.toFixed(2)}%`, "P(settle within half a strike spacing)"]}
                        />
                        <Bar dataKey="prob" isAnimationActive={false}>
                          {audit.pinning.map((p, i) => (
                            <Cell key={i} fill={Math.abs(p.distance) < 10 ? "#f59e0b" : "#06b6d4"} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex flex-wrap gap-3 mt-2 justify-center">
                    {audit.pinning.map((p, i) => (
                      <div key={i} className="font-mono text-[11px] text-center" data-testid={`pin-strike-${i}`}>
                        <div className="font-semibold" style={{ color: Math.abs(p.distance) < 10 ? "#f59e0b" : "#06b6d4" }}>
                          {fmtStrike(p.strike)}
                        </div>
                        <div className="text-muted-foreground">{p.prob.toFixed(1)}%</div>
                        <div className="text-muted-foreground">{p.distance > 0 ? "+" : ""}{p.distance.toFixed(0)}pt</div>
                        {p.lower != null && p.upper != null && (
                          <div className="text-muted-foreground">bin {(p.upper - p.lower).toFixed(0)}pt</div>
                        )}
                      </div>
                    ))}
                  </div>
                  {audit.pinningMeta && (
                    <div className="mt-2 px-2 font-mono text-[11px] text-muted-foreground" data-testid="pinning-note">
                      {audit.pinningMeta.note}; ranked by probability per point. exp {audit.pinningMeta.expiry ?? "?"}{audit.pinningMeta.settlementStyle ? ` (${audit.pinningMeta.settlementStyle}-settled)` : ""}, {audit.pinningMeta.quotesUsed} quotes
                      {audit.pinningMeta.coverage != null ? `, ${(audit.pinningMeta.coverage * 100).toFixed(0)}% of mass inside quoted strikes` : ""}.
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </Section>

          {/* Row 6: Unusual Volume Table */}
          <Section title="Unusual Volume — Vol/OI Ratio > 2x" testId="section-unusual-vol" plain={readUnusualVolume(audit.unusualVolume, audit.oiState)}>
            {audit.unusualVolume.length === 0 ? (
              <div className="font-mono text-[11px] text-muted-foreground text-center py-4">no unusual volume — flow is quiet at current thresholds</div>
            ) : (
              <Card className="bg-card/60 border-border/40">
                <CardContent className="px-0 pb-2 pt-0">
                  <div className="hscroll-contain" data-testid="table-unusual-volume">
                    <Table className="lg:w-auto lg:[&_td]:pr-6 lg:[&_th]:pr-6">
                      <TableHeader>
                        <TableRow className="border-border/30">
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 px-3">Strike</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2">Side</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2">Expiry</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">DTE</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">Vol</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">OI</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">Ratio</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">$ Vol</TableHead>
                          <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">Price</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {audit.unusualVolume.map((row, i) => (
                          <TableRow
                            key={i}
                            className={`border-border/20 ${row.volOiRatio > 5 ? "[&>*]:bg-amber-500/5" : ""}`}
                            data-testid={`row-unusual-vol-${i}`}
                          >
                            <TableCell className="font-mono text-[11px] py-1.5 px-3 font-semibold">
                              {fmtStrike(row.strike)}
                            </TableCell>
                            <TableCell className="font-mono text-[11px] py-1.5">
                              <Badge
                                className={`text-[11px] font-mono ${row.side === "call"
                                  ? "bg-green-500/20 text-green-400 border-green-500/40"
                                  : "bg-red-500/20 text-red-400 border-red-500/40"}`}
                              >
                                {row.side.toUpperCase()}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-mono text-[11px] py-1.5 text-muted-foreground">
                              <div className="flex flex-col leading-tight">
                                <span>{row.expiry}</span>
                                {data?.asOf ? (
                                  <span className="whitespace-nowrap text-[11px] text-muted-foreground">loaded {fmtClockET(data.asOf)} ET</span>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="font-mono text-[11px] py-1.5 text-right">{row.dte}</TableCell>
                            <TableCell className="font-mono text-[11px] py-1.5 text-right">{fmtVolume(row.volume)}</TableCell>
                            <TableCell className="font-mono text-[11px] py-1.5 text-right text-muted-foreground">{fmtVolume(row.oi)}</TableCell>
                            <TableCell className="font-mono text-[11px] py-1.5 text-right">
                              <span className={row.volOiRatio > 5 ? "text-amber-400 font-semibold" : "text-foreground"}>
                                {fmtRatio(row.volOiRatio)}
                              </span>
                            </TableCell>
                            <TableCell className="font-mono text-[11px] py-1.5 text-right">{fmtDollar(row.dollarVolume)}</TableCell>
                            <TableCell className="font-mono text-[11px] py-1.5 text-right">${row.lastPrice.toFixed(2)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}
          </Section>

          {/* Row 7: VRP Table */}
          <Section title="Vol Risk Premium (VRP) — Theoretical vs Market IV" testId="section-vrp" plain={readVrp(audit.vrp)}>
            <Card className="bg-card/60 border-border/40">
              <CardContent className="px-0 pb-2 pt-0">
                {/* VRP reading guide — how to trade the signal */}
                <div className="mx-3 my-2 rounded border border-border/40 bg-muted/20 px-3 py-2">
                  <div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground mb-1.5">
                    How to read the volatility risk premium
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 md:grid-cols-3 font-mono text-[11px] leading-snug">
                    <div className="rounded border border-red-500/30 bg-red-500/5 px-2 py-1.5">
                      <div className="text-red-400 font-semibold">VRP &gt; +2pp · IV rich</div>
                      <div className="text-muted-foreground/80 text-[11px] mt-0.5">
                        Implied volatility is above the model's fair value: options are priced richly relative to expected movement.
                      </div>
                    </div>
                    <div className="rounded border border-border/40 px-2 py-1.5">
                      <div className="text-muted-foreground font-semibold">|VRP| ≤ 2pp · Fair</div>
                      <div className="text-muted-foreground/80 text-[11px] mt-0.5">
                        Implied volatility is close to fair value: no meaningful premium either way.
                      </div>
                    </div>
                    <div className="rounded border border-green-500/30 bg-green-500/5 px-2 py-1.5">
                      <div className="text-green-400 font-semibold">VRP &lt; −2pp · IV cheap</div>
                      <div className="text-muted-foreground/80 text-[11px] mt-0.5">
                        Implied volatility is below the model's fair value: options are priced cheaply relative to expected movement.
                      </div>
                    </div>
                  </div>
                  <div className="mt-1.5 font-mono text-[11px] text-muted-foreground leading-snug">
                    VRP = Market IV − Theoretical IV, where Theoretical IV is Schwab's own model-vol field for the ATM contracts (not a realized-vol estimate). Positive = implied above the model vol, negative = below. When Schwab's field simply repeats the market IV, no premium can be read and the row says so.
                  </div>
                </div>
                <div className="hscroll-contain" data-testid="table-vrp">
                  <Table className="lg:w-auto lg:[&_td]:pr-6 lg:[&_th]:pr-6">
                    <TableHeader>
                      <TableRow className="border-border/30">
                        <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 px-3">Expiry</TableHead>
                        <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">DTE</TableHead>
                        <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">Market IV</TableHead>
                        <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">Theoretical IV</TableHead>
                        <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">VRP</TableHead>
                        <TableHead className="font-mono text-[11px] uppercase text-muted-foreground py-2 text-right">Signal</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {audit.vrp.map((row, i) => (
                        <TableRow key={row.expiry} className="border-border/20" data-testid={`row-vrp-${i}`}>
                          <TableCell className="font-mono text-[11px] py-1.5 px-3 text-muted-foreground">
                            <div className="flex flex-col leading-tight">
                              <span>{row.expiry}</span>
                              {data?.asOf && i === 0 ? (
                                <span className="whitespace-nowrap text-[11px] text-muted-foreground">loaded {fmtClockET(data.asOf)} ET</span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-[11px] py-1.5 text-right">{row.dte}</TableCell>
                          <TableCell className="font-mono text-[11px] py-1.5 text-right">{fmtIV(row.marketIV)}</TableCell>
                          <TableCell className="font-mono text-[11px] py-1.5 text-right text-muted-foreground">
                            {row.theoreticalIV != null ? fmtIV(row.theoreticalIV) : <span className="text-muted-foreground">N/A</span>}
                          </TableCell>
                          <TableCell className="font-mono text-[11px] py-1.5 text-right">
                            {row.vrp != null ? (
                              <span className={row.vrp > 0.02 ? "text-red-400" : row.vrp < -0.02 ? "text-green-400" : "text-muted-foreground"}>
                                {row.vrp >= 0 ? "+" : ""}{(row.vrp * 100).toFixed(1)}pp
                              </span>
                            ) : <span className="text-muted-foreground">N/A</span>}
                          </TableCell>
                          <TableCell className="py-1.5 text-right">
                            <VRPSignalBadge signal={row.signal} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {audit.vrp.length > 0 && audit.vrp.every(r => r.signal === "no_model") && (
                  <div className="font-mono text-[11px] text-amber-400/80 text-center py-3" data-testid="vrp-no-model">
                    Schwab's theoretical vol equals the market IV on every expiry: it is not an independent model, so no volatility risk premium can be read from this chain. The table shows the IVs only.
                  </div>
                )}
                {audit.vrp.length > 0 && audit.vrp.every(r => r.theoreticalIV == null) && (
                  <div className="font-mono text-[11px] text-muted-foreground text-center py-3">
                    Theoretical IV not available in chain data — Schwab may not provide theoreticalVolatility for this symbol.
                  </div>
                )}
              </CardContent>
            </Card>
          </Section>

          {/* Row 8: Vanna + Charm exposure charts */}
          <Section title="Second-Order Greek Exposures" testId="section-greeks2" plain={{ answer: "Reference detail: how dealer hedging would shift if volatility or the calendar moves.", detail: "These are second-order figures, with price held still. Nothing here changes the reads above." }}>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* Vanna */}
              <Card className="bg-card/60 border-border/40">
                <CardHeader className="py-2 px-3">
                  <CardTitle className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                    Vanna Exposure — $ per 1% Vol Move
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-2 pb-3">
                  {audit.vanna.profile.length === 0 ? (
                    <div className="font-mono text-[11px] text-muted-foreground text-center py-8">no vanna data for this expiry</div>
                  ) : (
                    <div className="h-36" data-testid="chart-vanna">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={audit.vanna.profile
                            .slice(
                              Math.max(0, audit.vanna.profile.findIndex(p => p.strike >= data.spot) - 12),
                              audit.vanna.profile.findIndex(p => p.strike >= data.spot) + 12
                            )
                            .map(p => ({ strike: p.strike, vanna: p.vannaExposure }))}
                          margin={{ top: 4, right: 4, left: 0, bottom: 4 }}
                          barSize={6}
                        >
                          <XAxis dataKey="strike" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} tickFormatter={v => v.toLocaleString()} />
                          <YAxis
                            tick={{ fontSize: 10, fill: "#64748b" }}
                            tickFormatter={v => {
                              const abs = Math.abs(v);
                              if (abs >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
                              if (abs >= 1e6) return `${(v / 1e6).toFixed(0)}M`;
                              return v.toFixed(0);
                            }}
                            width={40}
                            tickLine={false}
                            axisLine={false}
                          />
                          <Tooltip
                            contentStyle={{ background: "#0a0a0f", border: "1px solid #1e293b", fontSize: 10, fontFamily: "var(--font-mono)" }}
                            formatter={(v: number) => [fmtDollar(v), "Vanna Exp"]}
                          />
                          <ReferenceLine y={0} stroke="#475569" strokeDasharray="2 2" />
                          <ReferenceLine x={data.spot} stroke="#f59e0b" strokeDasharray="3 3" />
                          <Bar dataKey="vanna" isAnimationActive={false}>
                            {audit.vanna.profile.slice(
                              Math.max(0, audit.vanna.profile.findIndex(p => p.strike >= data.spot) - 12),
                              audit.vanna.profile.findIndex(p => p.strike >= data.spot) + 12
                            ).map((p, i) => (
                              <Cell key={i} fill={p.vannaExposure >= 0 ? VANNA_COLOR : "#64748b"} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Charm */}
              <Card className="bg-card/60 border-border/40">
                <CardHeader className="py-2 px-3">
                  <CardTitle className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                    Charm Exposure — $ per Day
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-2 pb-3">
                  {audit.charm.profile.length === 0 ? (
                    <div className="font-mono text-[11px] text-muted-foreground text-center py-8">no charm data for this expiry</div>
                  ) : (
                    <div className="h-36" data-testid="chart-charm">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={audit.charm.profile
                            .slice(
                              Math.max(0, audit.charm.profile.findIndex(p => p.strike >= data.spot) - 12),
                              audit.charm.profile.findIndex(p => p.strike >= data.spot) + 12
                            )
                            .map(p => ({ strike: p.strike, charm: p.charmExposure }))}
                          margin={{ top: 4, right: 4, left: 0, bottom: 4 }}
                          barSize={6}
                        >
                          <XAxis dataKey="strike" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} tickFormatter={v => v.toLocaleString()} />
                          <YAxis
                            tick={{ fontSize: 10, fill: "#64748b" }}
                            tickFormatter={v => {
                              const abs = Math.abs(v);
                              if (abs >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
                              if (abs >= 1e6) return `${(v / 1e6).toFixed(0)}M`;
                              return v.toFixed(0);
                            }}
                            width={40}
                            tickLine={false}
                            axisLine={false}
                          />
                          <Tooltip
                            contentStyle={{ background: "#0a0a0f", border: "1px solid #1e293b", fontSize: 10, fontFamily: "var(--font-mono)" }}
                            formatter={(v: number) => [fmtDollar(v), "Charm Exp"]}
                          />
                          <ReferenceLine y={0} stroke="#475569" strokeDasharray="2 2" />
                          <ReferenceLine x={data.spot} stroke="#f59e0b" strokeDasharray="3 3" />
                          <Bar dataKey="charm" isAnimationActive={false}>
                            {audit.charm.profile.slice(
                              Math.max(0, audit.charm.profile.findIndex(p => p.strike >= data.spot) - 12),
                              audit.charm.profile.findIndex(p => p.strike >= data.spot) + 12
                            ).map((p, i) => (
                              <Cell key={i} fill={p.charmExposure >= 0 ? CHARM_COLOR : "#64748b"} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </Section>

          {/* Footer: data quality + spot */}
          <div className="flex flex-wrap items-center gap-3 border-t border-border/30 pt-3 font-mono text-[11px] text-muted-foreground">
            <span>Spot: <span className="text-foreground/80">{data.spot.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></span>
            <span>·</span>
            <span>Data quality: <span className={
              audit.dataQuality === "full" ? "text-green-400" :
              audit.dataQuality === "partial" ? "text-amber-400" : "text-red-400"
            }>{audit.dataQuality}</span></span>
            <span>·</span>
            <span>Contracts: {audit.contractsProcessed.toLocaleString()}</span>
            <span>·</span>
            <span>Expiries: {audit.expiriesFound}</span>
            <span>·</span>
            <span>Source: Schwab · {data.symbol}</span>
            {data.requestedSymbol !== data.symbol && (
              <><span>·</span><span className="text-amber-400">Fallback from {data.requestedSymbol}</span></>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
