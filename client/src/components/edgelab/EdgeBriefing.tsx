/**
 * EdgeBriefing.tsx
 *
 * Daily-to-weekly fused brief for the active symbol — combines regime, cross-asset,
 * playbook, week-ahead econ, news, model targets, and levels into one read.
 *
 * Hits /api/edgelab/briefing?symbol=SPY (server-side aggregator).
 */
import IndexLevelSets from "@/components/edgelab/IndexLevelSets";
import LevelSetChips from "@/components/levels/LevelSetChips";
import { briefingSetGroups } from "@shared/modelLevelWords";
import { levelCalcWord } from "@shared/levelPlainName";
import { defineLevel } from "@shared/levelGlossary";
import MarketStateLabel from "@/components/MarketStateLabel";
import DefineLevel from "@/components/DefineLevel";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { closesThroughLine, shortDate } from "@shared/barDates";
import { ChevronDown, ChevronUp, RefreshCw, ExternalLink, AlertCircle } from "lucide-react";

type VerdictColor = "emerald" | "rose" | "amber" | "neutral";

interface Briefing {
  asOf: number;
  symbol: string;
  spot: number | null;
  verdict: string;
  verdictColor: VerdictColor;
  confidence: number | null;
  oneLiner: string;
  regime: {
    headline: string;
    narrative: string;
    riskAxisLabel: string | null;
    riskAxisDirection: string | null;
    notes: string[];
  } | null;
  crossAsset: {
    rows: { symbol: string; last: number | null; d1Pct: number | null; w1Pct: number | null; m1Pct: number | null; corr20d: number | null; corrRegime: string; barDate?: string | null; stale?: boolean }[];
    expectedBarDate?: string | null;
    vix: number | null;
    vixChangePct: number | null;
  } | null;
  playbook: {
    marketSession: string;
    paths: {
      bull: { label: string; probability: number; trigger: string; targetLow: number; targetHigh: number; oneLiner: string; drivers: string[]; outOfReach?: boolean };
      base: { label: string; probability: number; trigger: string; targetLow: number; targetHigh: number; oneLiner: string; drivers: string[]; outOfReach?: boolean };
      bear: { label: string; probability: number; trigger: string; targetLow: number; targetHigh: number; oneLiner: string; drivers: string[]; outOfReach?: boolean };
    };
    levels: { support: number | null; resistance: number | null };
  } | null;
  weekAhead: { iso: string; label: string; events: { title: string; importance: string; timeLabel: string; note?: string }[] }[];
  news: { title: string; url: string; source: string; publishedAt: number }[];
  models: {
    daily: { label: string; symbol: string; spot: number; targetDate: string; priceLow: number | null; priceHigh: number | null; bias: string | null; confidence: number | null } | null;
    weekly: { label: string; symbol: string; spot: number; targetDate: string; priceLow: number | null; priceHigh: number | null; bias: string | null; confidence: number | null } | null;
  };
  levels: {
    callWall: number | null;
    putWall: number | null;
    zeroGamma: number | null;
    vomma: { up: number | null; down: number | null };
    charm: number | null;
    upside: number | null;
    downside: number | null;
    spot: number | null;
    readAtMs?: number | null;
    zeroGammaFrom?: { symbol: string; readAtMs: number | null } | null;
    targets?: { source: string; symbolScale: string; updatedAt: number | null; shown: boolean; note: string };
  };
  panelHealth: { name: string; ok: boolean }[];
}

/** The server's verdict word as what it is: the direction of a five-rule tally. */
export function tallyLabel(verdict: string): string {
  const v = String(verdict || "").toLowerCase();
  if (v.includes("bull")) return "Rule tally leans up";
  if (v.includes("bear")) return "Rule tally leans down";
  if (v.includes("insufficient")) return "Not enough inputs read";
  return "Rule tally is mixed";
}

const verdictPill = (c: VerdictColor) => {
  switch (c) {
    case "emerald": return "bg-emerald-500/15 text-emerald-400 border-emerald-500/40";
    case "rose": return "bg-rose-500/15 text-rose-400 border-rose-500/40";
    case "amber": return "bg-amber-500/15 text-amber-400 border-amber-500/40";
    default: return "bg-muted text-muted-foreground border-border";
  }
};

const fmtPct = (n: number, signed = true) =>
  `${signed && n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

function PctCell({ v }: { v: number | null }) {
  if (v == null || !Number.isFinite(v)) return <>—</>;
  const cls = v > 0 ? "text-emerald-400" : v < 0 ? "text-rose-400" : "text-muted-foreground";
  return <span className={cls}>{fmtPct(v)}</span>;
}

const fmtMoney = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "—" : `$${n.toFixed(2)}`;

// Playbook path weights are heuristic (they sum to 100%), not calibrated probabilities.
const fmtProb = (p: number) => `${Math.round(p * 100)}% wt`;

const importanceColor = (imp: string) => {
  if (imp === "HIGH") return "border-rose-500/40 bg-rose-500/10 text-rose-400";
  if (imp === "MED") return "border-amber-500/40 bg-amber-500/10 text-amber-400";
  return "border-muted-foreground/30 bg-muted/30 text-muted-foreground";
};

function LevelChip({ label, value, hint }: { label: string; value: number | null; hint?: string }) {
  // A dash is not information: an option level that was not read is named once below, and a hand-set weekly
  // target that was never set is simply not drawn.
  if (value == null) return null;
  return (
    <div className="rounded-md border border-border/40 bg-card/40 px-2 py-1.5 min-w-[90px]" title={hint}>
      {/* The whole chip is the tap target for the definition: a padded name alone overlapped the number under it (UX audit). */}
      <DefineLevel wrap label={label} value={value.toFixed(2)}>
        <span className={`block text-[11px] uppercase tracking-wider text-muted-foreground ${defineLevel(label) ? "underline decoration-dotted decoration-muted-foreground/60 underline-offset-[3px]" : ""}`}>{label}</span>
        <span className="block font-mono text-sm font-semibold">{value.toFixed(2)}</span>
      </DefineLevel>
    </div>
  );
}

function PathCard({ kind, p }: { kind: "bull" | "base" | "bear"; p: { label: string; probability: number; trigger: string; targetLow: number; targetHigh: number; oneLiner: string; drivers: string[]; outOfReach?: boolean } }) {
  const color = kind === "bull" ? "border-emerald-500/30 bg-emerald-500/5" : kind === "bear" ? "border-rose-500/30 bg-rose-500/5" : "border-amber-500/30 bg-amber-500/5";
  const accent = kind === "bull" ? "text-emerald-400" : kind === "bear" ? "text-rose-400" : "text-amber-400";
  return (
    <div className={`rounded-md border ${color} p-3 space-y-2`}>
      <div className="flex items-center justify-between">
        <span className={`text-[11px] uppercase tracking-wider font-bold ${accent}`}>{kind} · {p.label}</span>
        <span className="font-mono font-bold">{p.outOfReach ? "not a one-day path" : fmtProb(p.probability)}</span>
      </div>
      <div className="text-[11px] text-muted-foreground leading-snug">{p.oneLiner}</div>
      {!p.outOfReach && (
        <>
          <div className="text-[11px]">
            <span className="text-muted-foreground">trigger:</span> <span className="font-mono">{p.trigger}</span>
          </div>
          <div className="text-[11px]">
            <span className="text-muted-foreground">range:</span> <span className="font-mono">{p.targetLow.toFixed(2)} – {p.targetHigh.toFixed(2)}</span>
          </div>
        </>
      )}
      {p.drivers.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {p.drivers.map((d, i) => (
            <span key={i} className="rounded border border-border/40 bg-muted/30 px-1.5 py-0.5 text-[11px] text-muted-foreground">{d}</span>
          ))}
        </div>
      )}
    </div>
  );
}

interface Props {
  defaultSymbol?: string;
  /** The tab's Copy image list, at the right end of the header's controls (no row of its own). */
  imageButton?: ReactNode;
}

export default function EdgeBriefing({ defaultSymbol = "SPY", imageButton }: Props) {
  const [symbolInput, setSymbolInput] = useState(defaultSymbol);
  const [active, setActive] = useState(defaultSymbol);
  const [showHealth, setShowHealth] = useState(false);

  const q = useQuery<Briefing>({
    queryKey: ["/api/edgelab/briefing", active],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/edgelab/briefing?symbol=${encodeURIComponent(active)}`);
      return r.json();
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const d = q.data;

  return (
    <Card data-testid="edge-briefing-panel" data-bc-image-group="">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <CardTitle className="text-sm font-semibold tracking-tight">Daily / Weekly Briefing</CardTitle>
            {d && (
              <>
                {/* The tally's direction only. "STRONG BEAR, score 75/100" read as a graded call; it is five
                    hand-set yes/no rules (it said strong bear on a day SPY rose 4.7%). The line below says
                    how many inputs lean each way. */}
                <Badge variant="outline" className={`text-[11px] font-semibold ${verdictPill(d.verdictColor)}`} title="Five fixed yes/no rules counted. Not a forecast and not graded.">
                  {tallyLabel(d.verdict)}
                </Badge>
              </>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Input
              value={symbolInput}
              onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === "Enter") setActive(symbolInput); }}
              aria-label="Ticker symbol for the briefing"
              className="min-h-11 w-24 text-base font-mono"
              data-testid="briefing-symbol-input"
            />
            <Button size="sm" variant="outline" onClick={() => setActive(symbolInput)} className="min-h-11 px-3 text-sm" data-testid="briefing-go">
              Search
            </Button>
            <Button size="sm" variant="ghost" onClick={() => q.refetch()} aria-label="Refresh ticker briefing" className="min-h-11 min-w-11 p-0" data-testid="briefing-refresh">
              <RefreshCw className={`h-3 w-3 ${q.isFetching ? "animate-spin" : ""}`} />
            </Button>
            {imageButton}
          </div>
        </div>
        {/* The one market-state label, the strip's own, whether or not the briefing has arrived. */}
        <p className="pt-1 text-sm text-muted-foreground"><MarketStateLabel place="edgelab" /></p>
        {/* One line reserved while loading so the body does not move down when the read arrives. */}
        <p className="text-xs text-muted-foreground leading-snug pt-1 min-h-[1.25rem]">{d ? d.oneLiner : q.isLoading ? "\u00a0" : ""}</p>
      </CardHeader>

      {/* While loading, the skeleton has the loaded body's sections and grids
          (levels strip, regime + cross-asset, three playbook paths, two model
          cards, week ahead, headlines, footer), so it is about the loaded
          height at every breakpoint and the panels below barely move when the
          briefing arrives (CI UX audit: the old four-bar skeleton was ~600 px
          short on tablets, a 0.3+ layout shift). The minimum height keeps a
          short or failed briefing from collapsing the card (tablet and up). */}
      <CardContent className="space-y-4 sm:min-h-[740px]">
        {/* The index's Today and Week sets with their steps, whatever ticker is typed above (master list E2). */}
        <IndexLevelSets />
        {q.isLoading && (
          <div className="space-y-4" data-testid="briefing-skeleton" aria-busy="true">
            <div className="space-y-1">
              <Skeleton className="h-3.5 w-40" />
              <div className="flex flex-wrap gap-1.5">
                {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-12 w-[88px]" />)}
              </div>
              <Skeleton className="h-3.5 w-72 max-w-full" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Skeleton className="h-[248px] w-full" />
              <Skeleton className="h-[248px] w-full" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-48" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <Skeleton className="h-[236px] w-full" />
                <Skeleton className="h-[236px] w-full" />
                <Skeleton className="h-[236px] w-full" />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-24" />
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5">
                {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-20 w-full" />)}
              </div>
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-24" />
              <div className="space-y-1">
                {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-7 w-full" />)}
              </div>
            </div>
            <div className="border-t border-border/30 pt-2">
              <Skeleton className="h-3.5 w-36" />
            </div>
          </div>
        )}

        {q.isError && (
          <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-400 flex items-center gap-2">
            <AlertCircle className="h-4 w-4" /> briefing failed — check server logs
          </div>
        )}

        {d && (
          <>
            {d.spot == null && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] text-amber-400 flex items-center gap-2" data-testid="briefing-offline-banner">
                <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
                No live {d.symbol} price from Schwab. Levels and reads that need a price are blank until Schwab answers.
              </div>
            )}

            {/* Levels strip */}
            <div className="space-y-1">
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">key levels · {d.symbol}{d.spot != null ? ` · price ${d.spot.toFixed(2)}` : ""}</div>
              <LevelSetChips groups={briefingSetGroups(d.symbol, d.levels)} testId="briefing-levels-set-chip" />
              <div className="flex flex-wrap gap-1.5">
                <LevelChip label={levelCalcWord("call-side-above")} value={d.levels.callWall} hint="the strike with the most call positioning above the price" />
                <LevelChip label={levelCalcWord("put-side-below")} value={d.levels.putWall} hint="the strike with the most put positioning below the price" />
                <LevelChip label={levelCalcWord("net-zero")} value={d.levels.zeroGamma} hint="above it hedging calms moves, below it hedging adds to them" />
                <LevelChip label="your upside level" value={d.levels.upside} hint="typed in by you on Heatseeker (weekly levels)" />
                <LevelChip label="your downside level" value={d.levels.downside} hint="typed in by you on Heatseeker (weekly levels)" />
                <LevelChip label="your upper level" value={d.levels.vomma.up} hint="typed in by you on Heatseeker (weekly levels); entered there as upper vomma" />
                <LevelChip label="your lower level" value={d.levels.vomma.down} hint="typed in by you on Heatseeker (weekly levels); entered there as lower vomma" />
                <LevelChip label="your pin level" value={d.levels.charm} hint="typed in by you on Heatseeker (weekly levels); entered there as charm" />
              </div>
              {String(d.symbol).toUpperCase() === "SPY" && (
                <div className="text-[11px] text-muted-foreground" data-testid="briefing-levels-scope">
                  These three are read from SPY options across every expiry out to 45 days, in SPY prices. They are a different measure from the SPX levels on the Signals card, which use one expiry, so the two sets are not meant to line up.
                </div>
              )}
              {["SPX", "$SPX", "$SPX.X", "^GSPC", "SPXW"].includes(String(d.symbol).toUpperCase()) && (
                <div className="text-[11px] text-muted-foreground" data-testid="briefing-levels-scope-spx">
                  The {levelCalcWord("call-side-above")} and {levelCalcWord("put-side-below")} here are SPY levels (every expiry out to 45 days) converted to SPX points at the current SPX-to-SPY price ratio.{d.levels.zeroGamma != null ? " The turning point is read from SPX options out to 45 days." : ""} None of these is the Signals card's level, which uses one SPX expiry.
                </div>
              )}
              {(() => {
                const missing = ([[levelCalcWord("call-side-above"), d.levels.callWall], [levelCalcWord("put-side-below"), d.levels.putWall], [levelCalcWord("net-zero"), d.levels.zeroGamma]] as Array<[string, number | null]>).filter(([, v]) => v == null).map(([n]) => n);
                return missing.length ? <div className="text-[11px] text-amber-300" data-testid="briefing-levels-missing">Not read in this run: {missing.join(", ")}.</div> : null;
              })()}
              {d.levels.targets && (
                <div className="text-[11px] text-muted-foreground" data-testid="briefing-targets-note">
                  Your own levels: {d.levels.targets.note}
                </div>
              )}
            </div>

            {/* Regime + Cross-asset side by side */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* The rotation read, named as the separate measure it is; the market state is in the header (one label, X3). */}
              {d.regime && (
                <div className="rounded-md border border-border/40 bg-card/40 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase tracking-wider text-muted-foreground">sector rotation, last 4 weeks</span>
                    {d.regime.riskAxisDirection && (
                      <Badge variant="outline" className="text-[11px]">{d.regime.riskAxisDirection}</Badge>
                    )}
                  </div>
                  <div className="text-sm font-semibold">{d.regime.headline}</div>
                  <div className="text-[11px] text-muted-foreground leading-snug">{d.regime.narrative}</div>
                </div>
              )}

              {/* Cross-asset */}
              {d.crossAsset && (
                <div className="rounded-md border border-border/40 bg-card/40 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase tracking-wider text-muted-foreground">cross-asset</span>
                    {d.crossAsset.vix != null && (
                      <span className="text-[11px] font-mono">vix {d.crossAsset.vix.toFixed(2)}</span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground leading-snug" data-testid="text-briefing-cross-asof">{closesThroughLine(d.crossAsset.expectedBarDate, d.crossAsset.rows)}</div>
                  <div className="hscroll-contain">
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border/30">
                          <th className="pb-1 pr-2">sym</th>
                          <th className="pb-1 pr-2 text-right">close</th>
                          <th className="pb-1 pr-2 text-right">1d</th>
                          <th className="pb-1 pr-2 text-right">1w</th>
                          <th className="pb-1 text-right">1m</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono tabular-nums">
                        {d.crossAsset.rows.map((r) => {
                          const lastUsable = r.last != null && Number.isFinite(r.last) && r.last > 0;
                          return (
                            <tr key={r.symbol} className="border-b border-border/10 last:border-b-0">
                              <td className="py-1 pr-2 font-semibold">
                                {r.symbol}
                                {r.stale && r.barDate && <span className="ml-1 font-normal text-amber-500" title="These bars stop before the last completed session.">{shortDate(r.barDate)}</span>}
                              </td>
                              <td className="py-1 pr-2 text-right">{lastUsable ? (r.last as number).toFixed(2) : "—"}</td>
                              <td className="py-1 pr-2 text-right">{lastUsable ? <PctCell v={r.d1Pct} /> : "—"}</td>
                              <td className="py-1 pr-2 text-right">{lastUsable ? <PctCell v={r.w1Pct} /> : "—"}</td>
                              <td className="py-1 text-right">{lastUsable ? <PctCell v={r.m1Pct} /> : "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Playbook paths */}
            {d.playbook && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">playbook · one day · {d.playbook.marketSession} · weights are rule tilts, not measured odds</div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <PathCard kind="bull" p={d.playbook.paths.bull} />
                  <PathCard kind="base" p={d.playbook.paths.base} />
                  <PathCard kind="bear" p={d.playbook.paths.bear} />
                </div>
                {(() => {
                  const off = [d.playbook.paths.bull, d.playbook.paths.bear].filter((p) => p.outOfReach).reduce((n, p) => n + p.probability, 0);
                  return off > 0 ? (
                    <div className="text-[11px] text-muted-foreground" data-testid="playbook-unassigned">
                      {Math.round(off * 100)}% of the rule weight sits on a path that is not drawn (its wall is out of one day's range), so the weights shown do not add to 100%.
                    </div>
                  ) : null;
                })()}
              </div>
            )}

            {/* Models */}
            {(d.models.daily || d.models.weekly) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {d.models.daily && (
                  <div className="rounded-md border border-border/40 bg-card/40 p-2.5 space-y-1">
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{d.models.daily.label}</div>
                    <div className="text-sm font-semibold font-mono">
                      {d.models.daily.priceLow != null && d.models.daily.priceHigh != null
                        ? `${d.models.daily.priceLow.toFixed(2)} – ${d.models.daily.priceHigh.toFixed(2)}`
                        : "—"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">for {d.models.daily.targetDate}</div>
                  </div>
                )}
                {d.models.weekly && (
                  <div className="rounded-md border border-border/40 bg-card/40 p-2.5 space-y-1">
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{d.models.weekly.label}</div>
                    <div className="text-sm font-semibold font-mono">
                      {d.models.weekly.priceLow != null && d.models.weekly.priceHigh != null
                        ? `${d.models.weekly.priceLow.toFixed(2)} – ${d.models.weekly.priceHigh.toFixed(2)}`
                        : "—"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">for {d.models.weekly.targetDate}</div>
                  </div>
                )}
              </div>
            )}

            {/* Week ahead */}
            {d.weekAhead.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] uppercase tracking-wider text-muted-foreground">week ahead</div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5">
                  {d.weekAhead.map((day) => (
                    <div key={day.iso} className="rounded-md border border-border/30 bg-card/30 p-2 space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider">{day.label}</div>
                      {day.events.length === 0 ? (
                        <div className="text-[11px] text-muted-foreground italic">no scheduled events</div>
                      ) : (
                        day.events.map((ev, i) => (
                          <div key={i} className="space-y-0.5">
                            <Badge variant="outline" className={`text-[11px] py-0 px-1 h-3.5 ${importanceColor(ev.importance)}`}>{ev.importance}</Badge>
                            <div className="text-[11px] leading-tight font-medium">{ev.title}</div>
                            <div className="text-[11px] text-muted-foreground">{ev.timeLabel}</div>
                          </div>
                        ))
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* News */}
            {d.news.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">Market headlines</div>
                <p className="text-xs text-muted-foreground">Broad-market context, not verified ticker-specific news.</p>
                <div className="space-y-1">
                  {d.news.slice(0, 6).map((n, i) => (
                    <a
                      key={i}
                      href={n.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start gap-2 rounded-md border border-border/30 bg-card/30 px-2 py-1.5 text-[11px] hover:bg-card/50"
                      data-testid={`briefing-news-${i}`}
                    >
                      <ExternalLink className="h-3 w-3 mt-0.5 flex-shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="leading-snug">{n.title}</div>
                        <div className="text-[11px] text-muted-foreground">{n.source}</div>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Health footer */}
            <div className="border-t border-border/30 pt-2">
              <button
                type="button"
                onClick={() => setShowHealth(!showHealth)}
                className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-muted-foreground hover:text-foreground"
              >
                {showHealth ? <ChevronUp className="h-2.5 w-2.5" /> : <ChevronDown className="h-2.5 w-2.5" />}
                data sources · {d.panelHealth.filter((p) => p.ok).length}/{d.panelHealth.length} live
              </button>
              {showHealth && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {d.panelHealth.map((p) => (
                    <span
                      key={p.name}
                      className={`text-[11px] rounded border px-1.5 py-0.5 ${p.ok ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-400" : "border-rose-500/30 bg-rose-500/5 text-rose-400"}`}
                    >
                      {p.name} {p.ok ? "✓" : "✗"}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
