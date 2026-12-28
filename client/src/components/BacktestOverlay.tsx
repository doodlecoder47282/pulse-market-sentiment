/**
 * Backtest Accuracy Overlay
 *
 * Renders historical hit-rates of the volatility-band stand-ins for the key
 * dealer levels (ATR/VIX bands, EMA). No options data unless a historical
 * chain provider is plugged in server-side (dealerLevelsFromChains).
 * Two render modes:
 *   - <BacktestBadge horizon="daily" kind="putWall" />   → inline chip (used in rail rows)
 *   - <BacktestPanel defaultHorizon="daily" />           → full collapsible panel
 */

import { levelCalcName, levelCalcWord } from "@shared/levelPlainName";
import PlainRead from "@/components/PlainRead";
import { READ_VOL_BAND_BACKTEST } from "@shared/plainReads";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { apiRequest } from "@/lib/queryClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ChevronDown, ChevronRight, RefreshCw, History, Info } from "lucide-react";

export type BacktestHorizon = "daily" | "weekly" | "monthly" | "quarterly";
export type BacktestLevelKind =
  | "callWall" | "putWall" | "zeroGamma" | "dominantMag"
  | "upsidePivot" | "downsidePivot" | "mopexMaxPain"
  | "extremeVac" | "vommaPocket";

interface NonOverlap {
  n: number;
  touchRate: number | null; touchWilsonLo: number | null; touchWilsonHi: number | null;
  holdRate: number | null; holdWilsonLo: number | null; holdWilsonHi: number | null;
  medianAbsDistBps: number | null;
}

interface BacktestRow {
  horizon: BacktestHorizon;
  levelKind: BacktestLevelKind;
  /** Pooled count: every trading day, overlapping windows (overstates evidence). */
  sampleSize: number;
  /** Non-overlapping windows: the counts and rates shown. */
  nonOverlapping?: NonOverlap;
  touchRate: number;
  holdRate: number;
  avgAbsDistBps: number;
  medianAbsDistBps: number;
  breachBeyondPct: number;
}

interface BacktestSummary {
  methodology: string;
  label?: string;
  levelSource?: "volatility_band_proxy" | "historical_chain";
  dealerLevelsFromChains?: boolean;
  dataState?: string;
  dealerLevelsTested?: boolean;
  blockedOn?: string | null;
  touchRule?: string;
  legacyTolerance?: boolean;
  computedAt: number | null;
  byLevel: Record<string, BacktestRow>;
}

/** Non-overlapping touch/hold when the server has them; pooled otherwise (labelled). */
function shown(r: BacktestRow): { n: number; touch: number; hold: number; lo: number | null; hi: number | null; nonOverlap: boolean } {
  const no = r.nonOverlapping;
  if (no && no.n > 0 && no.touchRate != null && no.holdRate != null) {
    return { n: no.n, touch: no.touchRate, hold: no.holdRate, lo: no.touchWilsonLo, hi: no.touchWilsonHi, nonOverlap: true };
  }
  return { n: r.sampleSize, touch: r.touchRate, hold: r.holdRate, lo: null, hi: null, nonOverlap: false };
}

// Map Models panel level kinds → backtest kinds
// (not all live levels have backtest equivalents; unmapped returns null)
const KIND_MAP: Record<string, BacktestLevelKind | null> = {
  callWall: "callWall",
  putWall: "putWall",
  zeroGamma: "zeroGamma",
  dominantMag: "dominantMag",
  upsidePivot: "upsidePivot",
  downsidePivot: "downsidePivot",
  mopexMaxPain: "mopexMaxPain",
  extremeVac: "extremeVac",
  // others (charmTarget, vannaFlip, zommaBridge, upperVomma, lowerVomma, negGammaEntry) not backtested in v1
};

const LABELS: Record<BacktestLevelKind, string> = {
  callWall: levelCalcName("call-side-above"),
  putWall: levelCalcName("put-side-below"),
  zeroGamma: levelCalcName("net-zero"),
  dominantMag: levelCalcName("model-strongest-pin"),
  upsidePivot: levelCalcName("model-above-ceiling"),
  downsidePivot: levelCalcName("model-below-floor"),
  mopexMaxPain: levelCalcName("max-pain"),
  extremeVac: levelCalcName("model-fast-move"),
  vommaPocket: "Far level",
};

/** The two comparison rows the server adds beside the stand-in levels. */
const BASELINE_LABELS: Record<string, string> = { baselineSpot: "Baseline: current price", baselineRandom: "Baseline: random level" };

function useBacktest() {
  return useQuery<BacktestSummary>({
    queryKey: ["/api/backtest/levels"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/backtest/levels");
      return r.json();
    },
    refetchInterval: 30 * 60_000,   // refresh every 30min (engine is snapshot-based)
    staleTime: 15 * 60_000,
  });
}

function rateColor(rate: number, kind: "touch" | "hold"): string {
  // Touch rates of 40%+ are strong; hold rates are rarer, 20%+ is meaningful
  const t = kind === "touch" ? rate : rate * 2;
  if (t >= 0.6) return "text-emerald-400";
  if (t >= 0.4) return "text-green-400";
  if (t >= 0.25) return "text-amber-400";
  return "text-rose-400";
}

function pct(x: number): string {
  return `${(x * 100).toFixed(0)}%`;
}

// ─── Inline badge (for rail rows) ────────────────────────────────────────────

export function BacktestBadge({
  horizon,
  kind,
}: {
  horizon: BacktestHorizon;
  kind: string;
}) {
  const { data } = useBacktest();
  const mapped = KIND_MAP[kind];
  if (!mapped || !data) return null;
  const row = data.byLevel[`${horizon}|${mapped}`];
  if (!row) return null;
  const v = shown(row);
  if (v.n < 20) return null;

  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className={`ml-1 cursor-help font-mono text-[11px] font-bold ${rateColor(v.touch, "touch")}`}
            data-testid={`backtest-badge-${horizon}-${kind}`}
          >
            {pct(v.touch)}
          </span>
        </TooltipTrigger>
        <TooltipContent side="left" className="max-w-xs bg-black/95 font-mono text-[11px]">
          <div className="mb-1 text-[11px] uppercase tracking-wider text-amber-400">
            {LABELS[mapped]} · {horizon.toUpperCase()}
          </div>
          {!data.dealerLevelsFromChains && (
            <div className="mb-1 text-[11px] text-amber-300/80">
              volatility-band stand-in, not this dealer level's own history
            </div>
          )}
          <div className="space-y-0.5 text-muted-foreground">
            <div>Touched: <span className={rateColor(v.touch, "touch")}>{pct(v.touch)}</span>{v.lo != null && v.hi != null ? ` (95% CI ${pct(v.lo)}-${pct(v.hi)})` : ""} of <span className="text-white">{v.n}</span> {v.nonOverlap ? "non-overlapping windows" : "overlapping obs"}</div>
            <div>Held (reversed ≥50%): <span className={rateColor(v.hold, "hold")}>{pct(v.hold)}</span></div>
            <div>Avg miss at close: <span className="text-white">{row.avgAbsDistBps.toFixed(0)}bps</span></div>
            <div>Breached &gt;1%: <span className="text-rose-400">{pct(row.breachBeyondPct)}</span></div>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// ─── Full collapsible panel ──────────────────────────────────────────────────

export function BacktestPanel({ defaultHorizon = "daily" as BacktestHorizon }: { defaultHorizon?: BacktestHorizon }) {
  const { data, isLoading, refetch, isFetching } = useBacktest();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(true);
  const [horizon, setHorizon] = useState<BacktestHorizon>(defaultHorizon);

  const rebuild = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/backtest/rebuild?years=5");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/backtest/levels"] });
    },
  });

  const rows = useMemo(() => {
    if (!data) return [];
    const out: BacktestRow[] = [];
    for (const k of Object.keys(data.byLevel)) {
      const r = data.byLevel[k];
      if (r.horizon === horizon) out.push(r);
    }
    // sort by (non-overlapping) touch rate descending, so strongest levels float up
    return out.sort((a, b) => shown(b).touch - shown(a).touch);
  }, [data, horizon]);

  const computedStr = data?.computedAt
    ? new Date(data.computedAt * 1000).toLocaleDateString(undefined, {
        month: "short", day: "numeric", year: "numeric",
      })
    : "—";

  const empty = !isLoading && (!data || rows.length === 0);

  return (
    <div
      className="rounded-lg border border-violet-500/20 bg-black/30"
      data-testid="backtest-section"
    >
      {data && !data.dealerLevelsFromChains && <PlainRead read={READ_VOL_BAND_BACKTEST} testId="backtest-plain" className="m-2" />}
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 border-b border-violet-500/20 px-3 py-2 text-left font-mono text-[11px] uppercase tracking-widest text-violet-300/80 hover:bg-violet-500/5"
        data-testid="btn-backtest-toggle"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <History className="h-3 w-3" />
        {data?.dealerLevelsFromChains ? "Dealer-Level Backtest · 5Y" : "Volatility-Band Backtest · 5Y"}
        {!data?.dealerLevelsFromChains && (
          <Badge variant="outline" className="ml-2 border-amber-500/40 font-mono text-[11px] text-amber-300/90" data-testid="badge-backtest-not-dealer">
            NOT DEALER LEVELS
          </Badge>
        )}
        <TooltipProvider delayDuration={100}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Info className="h-3 w-3 text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-sm bg-black/95 font-mono text-[11px] leading-relaxed">
              Volatility-band backtest: this contains no options data. Each row
              tests a stand-in named after a dealer level: ATR × VIX bands for
              the walls, a 20-day EMA for the {levelCalcWord("net-zero")}, σ-bands for pivots and a
              round-number strike for max pain. The rates say how often price
              reaches those bands, not how dealer levels from the live chain
              behave. Real dealer levels need historical option chains (a paid
              feed such as ORATS or Polygon flat files), which are not connected.
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-y-1 text-muted-foreground">
          {data?.computedAt != null && Date.now() - data.computedAt * 1000 > 7 * 24 * 60 * 60 * 1000 && (
            <Badge variant="outline" className="mr-1.5 border-rose-500/40 font-mono text-[11px] text-rose-300" data-testid="badge-backtest-stale">
              STALE · REBUILDING
            </Badge>
          )}
          computed {computedStr}
        </span>
      </button>

      {open && (
        <div className="p-3 space-y-2">
          {/* Horizon selector + rebuild */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded border border-border/60 bg-black/30 p-0.5">
              {(["daily", "weekly", "monthly", "quarterly"] as BacktestHorizon[]).map(h => (
                <Button
                  key={h}
                  variant={horizon === h ? "default" : "ghost"}
                  size="sm"
                  className="h-6 px-2.5 text-[11px] uppercase tracking-wider"
                  onClick={() => setHorizon(h)}
                  data-testid={`btn-bt-horizon-${h}`}
                >
                  {h === "quarterly" ? "3M" : h}
                </Button>
              ))}
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => rebuild.mutate()}
              disabled={rebuild.isPending || isFetching}
              className="h-6 gap-1 font-mono text-[11px]"
              data-testid="btn-backtest-rebuild"
            >
              <RefreshCw className={`h-3 w-3 ${rebuild.isPending || isFetching ? "animate-spin" : ""}`} />
              {rebuild.isPending ? "Rebuilding…" : "Rebuild"}
            </Button>

            <span className="font-mono text-[11px] text-muted-foreground 3xl:max-w-[66ch]" data-testid="text-backtest-datastate">
              {data?.dealerLevelsTested
                ? "Dealer levels from historical chains."
                : `Volatility bands, not option chains: no dealer level is tested. Blocked on ${data?.blockedOn ?? "historical option chains"}.`}
            </span>
          </div>

          {isLoading && (
            <div className="h-32 animate-pulse rounded bg-muted/10" />
          )}

          {empty && !rebuild.isPending && (
            <div className="rounded border border-amber-500/30 bg-amber-500/5 p-3 text-center font-mono text-[11px] text-amber-300">
              No volatility-band backtest data yet. The initial 5-year backfill runs ~8s after server boot;
              click Rebuild if it hasn't populated.
            </div>
          )}

          {!empty && !isLoading && (
            <>
              <div className="hscroll-contain rounded border border-border/40">
                <table className="w-full border-collapse font-mono text-[11px] lg:w-auto lg:[&_td]:pr-6 lg:[&_th]:pr-6">
                  <thead className="bg-black/50 text-muted-foreground">
                    <tr className="border-b border-border/40">
                      <th className="px-2 py-1.5 text-left text-[11px] uppercase tracking-wider">Level</th>
                      <th className="px-2 py-1.5 text-right text-[11px] uppercase tracking-wider">Touch %</th>
                      <th className="px-2 py-1.5 text-right text-[11px] uppercase tracking-wider">Hold %</th>
                      <th className="px-2 py-1.5 text-right text-[11px] uppercase tracking-wider">Avg Miss</th>
                      <th className="px-2 py-1.5 text-right text-[11px] uppercase tracking-wider">Median Miss</th>
                      <th className="px-2 py-1.5 text-right text-[11px] uppercase tracking-wider">Breach &gt;1%</th>
                      <th className="px-2 py-1.5 text-right text-[11px] uppercase tracking-wider" title="non-overlapping windows / pooled overlapping observations">n (pooled)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => { const v = shown(r); return (
                      <tr key={r.levelKind} className="border-b border-border/20 hover:bg-violet-500/5" data-testid={`bt-row-${r.levelKind}`}>
                        <td className="px-2 py-1.5 text-white">{LABELS[r.levelKind] ?? BASELINE_LABELS[r.levelKind as string] ?? r.levelKind}</td>
                        <td className={`px-2 py-1.5 text-right font-semibold ${rateColor(v.touch, "touch")}`} title={v.lo != null && v.hi != null ? `95% CI ${pct(v.lo)}-${pct(v.hi)}` : undefined}>
                          {pct(v.touch)}{v.lo != null && v.hi != null && <span className="ml-1 font-normal text-muted-foreground">[{pct(v.lo)}-{pct(v.hi)}]</span>}
                        </td>
                        <td className={`px-2 py-1.5 text-right ${rateColor(v.hold, "hold")}`}>{pct(v.hold)}</td>
                        <td className="px-2 py-1.5 text-right text-muted-foreground">{r.avgAbsDistBps.toFixed(0)} bps</td>
                        <td className="px-2 py-1.5 text-right text-muted-foreground">{r.medianAbsDistBps.toFixed(0)} bps</td>
                        <td className="px-2 py-1.5 text-right text-rose-400/80">{pct(r.breachBeyondPct)}</td>
                        <td className="px-2 py-1.5 text-right text-muted-foreground">{v.nonOverlap ? `${v.n} (${r.sampleSize})` : `${r.sampleSize} pooled`}</td>
                      </tr>
                    ); })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-0.5 pt-1 font-mono text-[11px] leading-tight text-muted-foreground 3xl:[&>div]:max-w-[66ch]">
                <div>
                  <span className="text-amber-400">Touch %:</span> {data?.touchRule ?? "price came within tolerance of level during horizon window."} Rates and n use non-overlapping windows (every Nth day, N = horizon); [ ] = Wilson 95% interval; the pooled count overlaps and overstates the evidence.
                </div>
                <div>
                  <span className="text-amber-400">Hold %:</span> touched AND reversed ≥50% back toward spot (stickiness).
                </div>
                <div>
                  <span className="text-amber-400">Avg/Median Miss:</span> distance between predicted level and realized close at horizon end.
                </div>
                <div>
                  <span className="text-amber-400">Breach &gt;1%:</span> price went more than 1% past the level (level failed).
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
