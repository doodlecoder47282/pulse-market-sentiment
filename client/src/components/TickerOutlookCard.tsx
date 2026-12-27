// TickerOutlookCard.tsx
//
// HERO single-name outlook card — appears at the bottom of the Chart tab when
// a ticker is selected. Restructured for the overnight build:
//
//   1. HEADLINE (rule-based): huge verdict (BULL/BEAR/NEUTRAL) + confidence + edge type +
//      a single plain-English thesis sentence (15-year-old reading level).
//   2. CATALYSTS ROW: next earnings (date, days-out, EPS est, IV expected move
//      if available), closest macro events (FOMC/CPI/NFP/OPEX). This is the
//      first thing under the headline so users see what's coming.
//   3. KEY LEVELS: target / invalidation / R:R / size. Size shows "none":
//      there is no fitted win probability for single names, so no Kelly size
//      (the old figure was |composite|/100 x 0.25 or an LLM's number).
//   4. 60-DAY FORWARD PROJECTION: realized-vol cone chart (q10/q25/q50/q75/q90)
//      with spot, target, and invalidation overlaid. Honest — not an ML model.
//   5. SCENARIOS: bull/base/bear with heuristic weight bars (not calibrated).
//   6. POSITIONING: gamma walls, GEX, IV skew, max pain.
//   7. NEWS + SOCIAL: stacked side-by-side on desktop, stacked vertically on
//      mobile. Tier badges. Click-through to source.
//   8. PIVOT MAGNETS + TRIGGERS.
//
// Locked rules: no localStorage, no emojis, peer-to-peer voice, no "scrape".
// TanStack v5 object form + array query keys + apiRequest.

import DefineLevel from "@/components/DefineLevel";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid,
} from "recharts";

import AsOfNote from "@/components/AsOfNote";
import { pivotName } from "@shared/pivotNames";
import { leanRead, LEAN_HOW } from "@shared/leanRead";
import LevelHorizons from "@/components/LevelHorizons";
type Direction = "BULL" | "BEAR" | "NEUTRAL";

interface OutlookVerdict {
  direction: Direction;
  confidence: number;
  targetPrice: number | null;
  expectedMovePct: number | null;
  rr: number | null;
  /** Deprecated: always 0 on current servers. Not displayed. */
  kellyFrac: number;
  /** Optional for older servers. available=false: no size is shown. */
  sizing?: { available: boolean; reason: string };
  invalidation: number | null;
  edgeType: "informational" | "analytical" | "behavioral" | "environmental" | "none";
  counterargument: string;
  /** Why option positioning is shown as facts and is not part of the lean. */
  positioningNote?: string;
  thesis: string;
  scenarios: {
    bull: { prob: number; targetPct: number | null; thesis: string };
    base: { prob: number; targetPct: number | null; thesis: string };
    bear: { prob: number; targetPct: number | null; thesis: string };
  };
  triggers: string[];
  provider?: "deterministic";
}

interface PivotLevel {
  label: string;
  source: string;
  price: number;
  confluence: number;
  stackedWith: string[];
  distPct: number;
  side: "above" | "below";
  /** As the server sends it (server/pivotProjection.ts): a magnet or key level is highlighted, a minor one is not. */
  tier: "magnet" | "key" | "minor";
}

interface AlphaEvent {
  id: string;
  ts: number;
  title: string;
  source: string;
  url: string;
  tier: "TIER_1" | "TIER_2" | "SENTIMENT_SHIFT";
  alphaScore: number;
  initialBias: "BULL" | "BEAR" | "NEUTRAL";
}

interface SocialPost {
  source: "stocktwits" | "reddit" | "x" | string;
  text: string;
  url?: string;
  tone: "bullish" | "bearish" | "neutral";
  ts: number;
}

interface TickerOutlookResponse {
  ticker: string;
  asOf: string;
  spot: number | null;
  /** The lean's measured record (shared/outlookRecord.ts); null when it could not be read. */
  leanRecord?: { state: string; sentence: string; basis: string } | null;
  verdict: OutlookVerdict;
  alpha: {
    ticker: string;
    asOf: string;
    news: { events: AlphaEvent[]; warnings: string[] };
    social: {
      score: number | null;
      scoreReason?: string | null;
      messageCount: number;
      volumeZ: number;
      /** null = source not read (failed / not configured / removed), not 0 posts */
      bySource?: { stocktwits: number | null; reddit: number | null; x: number | null };
      topPosts: SocialPost[];
    };
    positioning: {
      spot: number | null;
      totalGex: number | null;
      regime: "positive" | "negative" | "unknown";
      callWall: number | null;
      putWall: number | null;
      gammaFlip: number | null;
      pcrOi: number | null;
      pcrVol: number | null;
      ivSkew25d: number | null;
      atmIv: number | null;
      distToCallWallPct: number | null;
      distToPutWallPct: number | null;
    };
    rollup: {
      newsBias: number;
      socialBias: number | null;
      positioningBias: number;
      composite: number;
      scored?: number;
      headlines?: number;
      edgeType: OutlookVerdict["edgeType"];
    };
  };
  pivots: { spot: number; levels: PivotLevel[] } | null;
  warnings: string[];
}

interface TickerCalendarResponse {
  ticker: string;
  asOf: string;
  nextEarnings: {
    date: string;
    daysOut: number;
    timing: string;
    timingLabel: string;
    fiscalQuarter: string;
    epsForecast: number | null;
    lastYearEps: number | null;
    numEstimates: number | null;
    importance: "HIGH" | "MED" | "LOW";
    isMag7: boolean;
  } | null;
  macro: Array<{
    date: string;
    daysOut: number;
    label: string;
    importance: "HIGH" | "MED" | "LOW";
    category: "macro" | "fed" | "opex" | "earnings_macro";
  }>;
  warnings: string[];
}

interface TickerProjectionResponse {
  symbol: string;
  spot: number;
  sessionsForward: number;
  sigmaDaily: number;
  sigmaAnnualizedPct: number;
  driftDaily: number;
  volBlowupFactor: number;
  /** "atm_iv_term": the stock's own Schwab ATM IV term structure; "realized_30d": fallback, no chain. */
  sigmaSource?: "atm_iv_term" | "realized_30d";
  source?: "implied_vol_cone" | "realized_vol_cone";
  bands: Array<{
    day: number;
    date: string;
    q10: number;
    q25: number;
    q50: number;
    q75: number;
    q90: number;
  }>;
  honestyNote: string;
}

// /api/earnings-iv response (server/routes.ts). The card used to read
// expectedMovePct, a field the server never sends, so the IV move never showed.
interface EarningsIvResponse {
  ticker: string;
  impliedMove: number | null;     // ATM straddle, $ per share
  impliedMovePct: number | null;  // straddle / spot x 100
  expiry: string | null;
  source?: string | null;
}

// ────────────────────── helpers ──────────────────────


/** Post count for one social source; null or missing reads "not available", never 0. */
function srcCount(v: number | null | undefined): string {
  return v == null ? "not available" : String(v);
}

function dirGradient(d: Direction): string {
  if (d === "BULL") return "from-emerald-500/30 via-emerald-500/10 to-transparent";
  if (d === "BEAR") return "from-rose-500/30 via-rose-500/10 to-transparent";
  return "from-amber-500/30 via-amber-500/10 to-transparent";
}

function dirText(d: Direction): string {
  if (d === "BULL") return "text-emerald-300";
  if (d === "BEAR") return "text-rose-300";
  return "text-amber-300";
}

function dirBorder(d: Direction): string {
  if (d === "BULL") return "border-emerald-500/50";
  if (d === "BEAR") return "border-rose-500/50";
  return "border-amber-500/50";
}

function tierBadge(tier: AlphaEvent["tier"]): string {
  if (tier === "TIER_1") return "bg-cyan-500/20 text-cyan-300 border-cyan-500/40";
  if (tier === "TIER_2") return "bg-violet-500/20 text-violet-300 border-violet-500/40";
  return "bg-amber-500/20 text-amber-300 border-amber-500/40";
}

function importanceColor(i: "HIGH" | "MED" | "LOW"): string {
  if (i === "HIGH") return "border-rose-500/50 bg-rose-500/15 text-rose-200";
  if (i === "MED") return "border-amber-500/40 bg-amber-500/10 text-amber-200";
  return "border-border/60 bg-muted/30 text-muted-foreground";
}

function ago(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

function fmtMoney(n: number | null | undefined, decimals = 2): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function fmtGex(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toFixed(0);
}

function plainEnglishThesis(v: OutlookVerdict, ticker: string, calendar: TickerCalendarResponse | undefined): string {
  // One blunt sentence. "No lean" is not "sideways": it says the inputs do not point either way, nothing about
  // what the price will do. The level the read stops holding at is below for an up lean and ABOVE for a down one.
  const ern = calendar?.nextEarnings;
  const ernNote = ern && ern.daysOut <= 7 ? ` Earnings in ${ern.daysOut}d (an event inside the horizon).` : "";
  if (v.direction === "NEUTRAL") return `${ticker}: no lean either way.${ernNote}`;
  const up = v.direction === "BULL";
  const toward = v.targetPrice != null ? `, nearest mapped level that way ${fmtMoney(v.targetPrice)}` : "";
  const other = v.invalidation != null ? `; the lean no longer holds ${up ? "below" : "above"} ${fmtMoney(v.invalidation)}` : "";
  return `${ticker}: the inputs lean ${up ? "up" : "down"}${toward}${other}.${ernNote}`;
}

// ────────────────────── component ──────────────────────

export default function TickerOutlookCard({ ticker }: { ticker: string }) {
  const [expanded, setExpanded] = useState(true);
  const enabled = !!ticker && ticker.trim().length > 0;

  const q = useQuery<TickerOutlookResponse>({
    queryKey: ["/api/ticker-outlook", ticker],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/ticker-outlook?symbol=${encodeURIComponent(ticker)}`);
      return r.json();
    },
    enabled,
    staleTime: 90_000,
    refetchInterval: 120_000,
  });

  const cal = useQuery<TickerCalendarResponse>({
    queryKey: ["/api/ticker-calendar", ticker],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/ticker-calendar?symbol=${encodeURIComponent(ticker)}`);
      return r.json();
    },
    enabled,
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
  });

  const proj = useQuery<TickerProjectionResponse>({
    queryKey: ["/api/ticker-projection", ticker, 60],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/ticker-projection?symbol=${encodeURIComponent(ticker)}&days=60`);
      return r.json();
    },
    enabled,
    staleTime: 5 * 60_000,
    refetchInterval: 15 * 60_000,
  });

  // IV expected move — lazy, only fires if there's an upcoming earnings
  const hasEarnings = !!cal.data?.nextEarnings;
  const ivMove = useQuery<EarningsIvResponse>({
    queryKey: ["/api/earnings-iv", ticker, cal.data?.nextEarnings?.date, cal.data?.nextEarnings?.timing],
    queryFn: async () => {
      const ne = cal.data?.nextEarnings;
      const q = ne ? `&after=${encodeURIComponent(ne.date)}&timing=${encodeURIComponent(ne.timing)}` : "";
      const r = await apiRequest("GET", `/api/earnings-iv?ticker=${encodeURIComponent(ticker)}${q}`);
      return r.json();
    },
    enabled: enabled && hasEarnings,
    staleTime: 10 * 60_000,
  });

  const sortedPivots = useMemo(() => {
    if (!q.data?.pivots) return [];
    return [...q.data.pivots.levels]
      .sort((a, b) => b.confluence - a.confluence || Math.abs(a.distPct) - Math.abs(b.distPct))
      .slice(0, 6);
  }, [q.data]);

  // Build chart data — anchor with current spot at day 0
  const chartData = useMemo(() => {
    if (!proj.data?.bands?.length) return [];
    const spot = proj.data.spot;
    const rows: Array<{
      day: number;
      date: string;
      q10: number;
      q25: number;
      q50: number;
      q75: number;
      q90: number;
      band_lo: number;   // q10 absolute
      band_hi_inner: number; // q25 - q10 stack
      band_mid_inner: number; // q75 - q25 stack (the inner box)
      band_hi_outer: number;  // q90 - q75 stack
    }>[] = [] as any;
    const out: any[] = [];
    out.push({
      day: 0,
      date: "now",
      q10: spot, q25: spot, q50: spot, q75: spot, q90: spot,
      band80: [spot, spot], band50: [spot, spot],
    });
    for (const b of proj.data.bands) {
      out.push({
        day: b.day,
        date: b.date,
        q10: b.q10,
        q25: b.q25,
        q50: b.q50,
        q75: b.q75,
        q90: b.q90,
        band80: [b.q10, b.q90],
        band50: [b.q25, b.q75],
      });
    }
    return out;
  }, [proj.data]);

  if (!enabled) return null;

  const v = q.data?.verdict;
  const dir: Direction = v?.direction ?? "NEUTRAL";
  const roll = q.data?.alpha.rollup;
  const lr = v && roll ? leanRead({ ticker, composite: roll.composite, scored: roll.scored, headlines: roll.headlines ?? q.data?.alpha.news.events.length, newsRead: !(q.data!.alpha.news.events.length === 0 && q.data!.alpha.news.warnings.length > 0) }) : null;

  return (
    <div
      className="mt-3 overflow-hidden rounded-xl border border-border/60 bg-card/60 shadow-lg"
      data-testid="card-ticker-outlook"
    >
      {/* ────── HERO HEADLINE ────── */}
      <button
        onClick={() => setExpanded((x) => !x)}
        className={`relative w-full bg-gradient-to-br ${dirGradient(dir)} p-4 text-left transition-colors hover:bg-opacity-90`}
        data-testid="button-toggle-outlook" data-ws-fold="" aria-expanded={expanded}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                outlook
              </span>
              <span className="font-mono text-base font-bold text-foreground">{ticker}</span>
              <AsOfNote asOf={q.data?.asOf} />
              {q.data?.spot != null && (
                <span className="font-mono text-xs text-muted-foreground">
                  ${fmtMoney(q.data.spot)}
                </span>
              )}
              {v && (
                <span className="rounded border border-border/60 bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground" title="Every figure and sentence on this card comes from stated rules. No language model writes any of it.">
                  stated rules
                </span>
              )}
            </div>

            {v && (
              <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                {/* "No read" is not "neutral" (owner review, Dec 20, 2026, R-C4): with no headline scored the score is
                    exactly 0, which is missing data. The reason sits under the headline on this ticker. */}
                <span
                  className={`font-mono text-3xl font-black tracking-tight sm:text-4xl ${lr?.kind === "no_read" ? "text-muted-foreground" : dirText(dir)}`}
                  data-testid="text-headline-direction" data-lean-kind={lr?.kind}
                >
                  {lr?.headline ?? v.direction}
                </span>
                {lr?.kind !== "no_read" && (
                  <span className="font-mono text-2xl font-bold text-foreground" data-testid="text-headline-lean">
                    lean {(q.data?.alpha.rollup.composite ?? 0) > 0 ? "+" : ""}{q.data?.alpha.rollup.composite ?? 0}
                  </span>
                )}
                <span className="text-xs uppercase tracking-wider text-muted-foreground" title="Headline tone and chatter tone on a scale of -100 to 100. The 25 line is hand-set.">
                  {lr?.kind === "no_read" ? "news and chatter tone" : "needs 25 either way · hand-set"}
                </span>
                {v.edgeType && v.edgeType !== "none" && (
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wider ${dirBorder(dir)} ${dirText(dir)}`}>
                    {v.edgeType === "informational" ? "Tier-1 headline" : v.edgeType === "behavioral" ? "unusual chatter volume" : v.edgeType}
                  </span>
                )}
              </div>
            )}

            {v && (
              <p
                className="mt-2 max-w-3xl text-sm font-medium leading-snug text-foreground/90"
                data-testid="text-plain-thesis"
              >
                {lr && lr.kind !== "up" && lr.kind !== "down" ? lr.why : plainEnglishThesis(v, ticker, cal.data)}
              </p>
            )}
          </div>

          <span className="shrink-0 rounded border border-border/60 px-2 py-1 text-[11px] uppercase tracking-wider text-muted-foreground">
            {expanded ? "hide" : "show"}
          </span>
        </div>

        {/* CATALYSTS — earnings + macro in the hero */}
        {(cal.data?.nextEarnings || (cal.data?.macro?.length ?? 0) > 0) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {cal.data?.nextEarnings && (
              <div
                className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-[11px] ${importanceColor(cal.data.nextEarnings.importance)}`}
                data-testid="catalyst-earnings"
              >
                <span className="font-mono font-bold uppercase tracking-wider">earnings</span>
                <span className="text-foreground">
                  {cal.data.nextEarnings.date} · {cal.data.nextEarnings.timingLabel}
                </span>
                <span className="font-mono">
                  {cal.data.nextEarnings.daysOut}d out
                </span>
                {cal.data.nextEarnings.epsForecast != null && (
                  <span className="font-mono text-foreground/70">
                    EPS est ${cal.data.nextEarnings.epsForecast.toFixed(2)}
                  </span>
                )}
                {ivMove.data?.impliedMovePct != null && (
                  <span className="font-mono text-foreground/70" title={`ATM straddle $${ivMove.data.impliedMove?.toFixed(2) ?? "—"} per share, expiry ${ivMove.data.expiry ?? "—"}`}>
                    · IV ±{ivMove.data.impliedMovePct.toFixed(1)}%
                  </span>
                )}
              </div>
            )}
            {cal.data?.macro?.map((m) => (
              <div
                key={m.date + m.label}
                className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] ${importanceColor(m.importance)}`}
                data-testid={`catalyst-macro-${m.label}`}
              >
                <span className="font-mono uppercase tracking-wider">{m.label}</span>
                <span className="font-mono opacity-80">{m.daysOut}d</span>
              </div>
            ))}
          </div>
        )}
      </button>

      {expanded && (
        <div className="space-y-3 p-3 sm:p-4">
          {v && (
            <details className="max-w-3xl text-xs text-muted-foreground" data-testid="text-lean-how">
              <summary className="bc-sum flex min-h-[44px] cursor-pointer items-center lg:min-h-[24px]">How this lean is scored, its record, and why most tickers sit inside the line</summary>
              {/* The record of this lean sits here too, word for word (R-X3): one tap away, off the face. */}
              <div className="mt-1 space-y-1">{lr && <p>{lr.why}</p>}{LEAN_HOW.map((l) => <p key={l}>{l}</p>)}
                <p data-testid="text-lean-record">{q.data?.leanRecord?.sentence ?? "Lean record: could not be read just now."}</p>
                {q.data?.leanRecord?.basis && <p>{q.data.leanRecord.basis}</p>}
              </div>
            </details>
          )}
          {q.isLoading && !q.data && (
            <div className="flex h-16 items-center justify-center text-xs text-muted-foreground">
              building outlook…
            </div>
          )}
          {q.isError && (
            <div className="rounded border border-rose-500/40 bg-rose-500/5 p-2 text-xs text-rose-300">
              Failed to build outlook for {ticker}. {(q.error as any)?.message ?? ""}
            </div>
          )}

          {q.data && v && (
            <>
              {/* Key levels strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <KV label="spot" value={fmtMoney(q.data.spot)} />
                <KV
                  label="level that way"
                  value={fmtMoney(v.targetPrice)}
                  hint={
                    v.expectedMovePct != null
                      ? `${v.expectedMovePct >= 0 ? "+" : ""}${v.expectedMovePct.toFixed(2)}%`
                      : undefined
                  }
                />
                <KV
                  label="level the other way"
                  value={fmtMoney(v.invalidation)}
                />
                {/* No position size: single names have no fitted win
                    probability, so a Kelly size cannot be computed honestly. */}
                <KV
                  label="size"
                  value="none"
                  hint="no fitted win prob"
                  title={v.sizing?.reason ?? "No size: single-name outlooks have no fitted win probability."}
                />
              </div>

              {/* 60-day forward projection cone */}
              <div className="rounded-lg border border-border/40 bg-muted/10 p-2 sm:p-3">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      60-session forward cone
                    </span>
                    {proj.data && (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        σ {proj.data.sigmaAnnualizedPct.toFixed(1)}% ann · {proj.data.sigmaSource === "realized_30d" ? "30d realized (no chain)" : "own ATM IV term"}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    {proj.data?.sigmaSource === "realized_30d" ? "realized vol" : "implied vol"} · not ML
                  </span>
                </div>
                {proj.isLoading && (
                  <div className="flex h-32 items-center justify-center text-xs text-muted-foreground">
                    building cone…
                  </div>
                )}
                {proj.isError && (
                  <div className="text-[11px] text-amber-300/80">
                    cone unavailable: {(proj.error as any)?.message ?? "unknown"}
                  </div>
                )}
                {proj.data && chartData.length > 0 && (
                  <div className="h-44 sm:h-56" data-testid="chart-projection">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                        <CartesianGrid stroke="rgba(255,255,255,0.04)" strokeDasharray="3 3" />
                        <XAxis
                          dataKey="day"
                          stroke="rgba(255,255,255,0.4)"
                          fontSize={10}
                          tickLine={false}
                          ticks={[0, 10, 20, 30, 40, 50, 60]}
                          tickFormatter={(d: number) => d === 0 ? "now" : `+${d}d`}
                        />
                        <YAxis
                          stroke="rgba(255,255,255,0.4)"
                          fontSize={10}
                          tickLine={false}
                          width={40}
                          domain={[(min: number) => min * 0.96, (max: number) => max * 1.04]}
                          tickFormatter={(n: number) => n.toFixed(0)}
                        />
                        <Tooltip
                          contentStyle={{ background: "rgba(15,15,20,0.95)", border: "1px solid rgba(255,255,255,0.15)", fontSize: 11 }}
                          labelStyle={{ color: "rgba(255,255,255,0.7)" }}
                          formatter={(val: any, name: string) => [Array.isArray(val) ? `$${Number(val[0]).toFixed(2)} to $${Number(val[1]).toFixed(2)}` : `$${Number(val).toFixed(2)}`, name]}
                          labelFormatter={(d: number) => d === 0 ? "today" : `+${d} sessions`}
                        />
                        {/* Bands as ranges [low, high]. The old four areas each filled from the axis floor and the last
                            black fill painted over q10-q25, so the lower half of the 80% band never showed. One neutral
                            colour: the cone has zero drift, so it does not take the lean's green or red. */}
                        <Area dataKey="band80" stroke="none" fill="#38bdf8" fillOpacity={0.14} isAnimationActive={false} name="80% band (q10–q90)" />
                        <Area dataKey="band50" stroke="none" fill="#38bdf8" fillOpacity={0.28} isAnimationActive={false} name="50% band (q25–q75)" />
                        {/* median = spot (zero drift) */}
                        <Line type="monotone" dataKey="q50" stroke="#38bdf8" strokeWidth={2} dot={false} isAnimationActive={false} />
                        {/* target / invalidation */}
                        {v.targetPrice != null && (
                          <ReferenceLine
                            y={v.targetPrice}
                            stroke="#22d3ee"
                            strokeDasharray="3 3"
                            label={{ value: `that way ${fmtMoney(v.targetPrice)}`, position: "right", fill: "#22d3ee", fontSize: 10 }}
                          />
                        )}
                        {v.invalidation != null && (
                          <ReferenceLine
                            y={v.invalidation}
                            stroke="#f59e0b"
                            strokeDasharray="3 3"
                            label={{ value: `other way ${fmtMoney(v.invalidation)}`, position: "right", fill: "#f59e0b", fontSize: 10 }}
                          />
                        )}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                )}
                {proj.data && (
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-3 rounded-sm bg-sky-400/60" />
                      50% band (q25–q75)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-3 rounded-sm bg-sky-400/25" />
                      80% band (q10–q90)
                    </span>
                    <span className="opacity-70" title={proj.data.honestyNote}>zero drift · Student-t(4) tails · coverage untested</span>
                  </div>
                )}
              </div>

              {/* Thesis + counter (detailed) */}
              <div className="rounded border border-border/40 bg-muted/10 p-2 text-xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  detailed thesis
                </div>
                <div className="mt-0.5 text-foreground 3xl:max-w-[66ch]" data-testid="text-thesis">
                  {v.thesis}
                </div>
                <div className="mt-1.5 text-muted-foreground" data-testid="text-counter">
                  <span className="text-[11px] font-semibold uppercase tracking-wider">counter:</span>{" "}
                  {v.counterargument}
                </div>
              </div>

              {/* Scenarios: weights are heuristic (hand-set), not calibrated */}
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                scenario weights · heuristic, not calibrated probabilities
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <ScenarioBar label="bull" color="emerald" s={v.scenarios.bull} />
                <ScenarioBar label="base" color="slate" s={v.scenarios.base} />
                <ScenarioBar label="bear" color="rose" s={v.scenarios.bear} />
              </div>

              {/* Positioning row */}
              <div className="rounded border border-border/40 bg-muted/10 p-2">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  positioning · facts, not part of the lean
                </div>
                {v.positioningNote && (
                  <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground" data-testid="outlook-positioning-note">{v.positioningNote}</p>
                )}
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 md:grid-cols-6">
                  <KV
                    label="regime"
                    value={q.data.alpha.positioning.regime}
                    valueClass={
                      q.data.alpha.positioning.regime === "positive"
                        ? "text-emerald-300"
                        : q.data.alpha.positioning.regime === "negative"
                        ? "text-rose-300"
                        : ""
                    }
                  />
                  <KV label="net gex" value={`$${fmtGex(q.data.alpha.positioning.totalGex)}`} />
                  <KV label="call wall" value={fmtMoney(q.data.alpha.positioning.callWall)} />
                  <KV label="put wall" value={fmtMoney(q.data.alpha.positioning.putWall)} />
                  <KV label="gamma flip" value={fmtMoney(q.data.alpha.positioning.gammaFlip)} />
                  <KV
                    label="put minus call IV, 8% out"
                    title="Implied volatility at the put about 8% under the price minus the call about 8% over it, each from the earliest expiry that lists that strike. Not a 25-delta skew, and the two legs can be different expiries. Shown as a fact; not part of the lean."
                    value={
                      q.data.alpha.positioning.ivSkew25d != null
                        ? `${(q.data.alpha.positioning.ivSkew25d * 100).toFixed(1)}pp`
                        : "—"
                    }
                  />
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <KV
                    label="pcr oi"
                    value={q.data.alpha.positioning.pcrOi != null ? q.data.alpha.positioning.pcrOi.toFixed(2) : "—"}
                  />
                  <KV
                    label="pcr vol"
                    value={q.data.alpha.positioning.pcrVol != null ? q.data.alpha.positioning.pcrVol.toFixed(2) : "—"}
                  />
                  <KV
                    label="IV near the price"
                    title="The mean of the four option quotes nearest the price across every expiry inside 45 days. It mixes expiries, same-day ones included; it is not a 30-day figure."
                    value={
                      q.data.alpha.positioning.atmIv != null
                        ? `${(q.data.alpha.positioning.atmIv * 100).toFixed(1)}%`
                        : "—"
                    }
                  />
                </div>
              </div>

              {/* News + Social */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {/* News */}
                <div className="rounded border border-border/40 bg-muted/10 p-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      alpha news ({q.data.alpha.news.events.length})
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      tone {q.data.alpha.rollup.newsBias > 0 ? "+" : ""}
                      {q.data.alpha.rollup.newsBias}
                    </div>
                  </div>
                  {q.data.alpha.news.events.length === 0 && (
                    <div className="text-xs text-muted-foreground">
                      no tagged events in window
                    </div>
                  )}
                  <ul className="space-y-1.5">
                    {q.data.alpha.news.events.slice(0, 5).map((e) => (
                      <li key={e.id} className="text-xs" data-testid={`news-event-${e.id}`}>
                        <div className="flex items-start gap-1.5">
                          <span
                            className={`mt-0.5 shrink-0 rounded border px-1 py-0 font-mono text-[11px] uppercase tracking-wider ${tierBadge(e.tier)}`}
                          >
                            {e.tier === "SENTIMENT_SHIFT" ? "shift" : e.tier.replace("TIER_", "T")}
                          </span>
                          <a
                            href={e.url}
                            target="_blank"
                            rel="noreferrer"
                            className="line-clamp-2 min-h-[24px] min-w-0 flex-1 py-1 [overflow-wrap:anywhere] text-foreground hover:text-cyan-300"
                          >
                            {e.title}
                          </a>
                        </div>
                        <div className="mt-0.5 ml-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span>{e.source}</span>
                          <span>· {ago(e.ts * 1000)} ago</span>
                          <span>· score {e.alphaScore}</span>
                          <span
                            className={
                              e.initialBias === "BULL"
                                ? "text-emerald-300"
                                : e.initialBias === "BEAR"
                                ? "text-rose-300"
                                : ""
                            }
                          >
                            · {e.initialBias.toLowerCase()}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Social */}
                <div className="rounded border border-border/40 bg-muted/10 p-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      social exposure
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                      <span title={q.data.alpha.social.scoreReason ?? undefined}>
                        tone {q.data.alpha.social.score == null
                          ? "not available"
                          : `${q.data.alpha.social.score > 0 ? "+" : ""}${q.data.alpha.social.score}`}
                      </span>
                      <span>· {q.data.alpha.social.messageCount} msgs</span>
                      {q.data.alpha.social.volumeZ >= 1 && (
                        <span className="text-amber-300">
                          · vol z{q.data.alpha.social.volumeZ.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mb-1.5 grid grid-cols-3 gap-1 text-[11px] text-muted-foreground">
                    <KV label="stocktwits" value={srcCount(q.data.alpha.social.bySource?.stocktwits)} />
                    <KV label="reddit" value={srcCount(q.data.alpha.social.bySource?.reddit)} />
                    <KV label="x" value={srcCount(q.data.alpha.social.bySource?.x)} />
                  </div>
                  <ul className="space-y-1">
                    {q.data.alpha.social.topPosts.slice(0, 3).map((p, i) => (
                      <li key={i} className="text-xs 3xl:max-w-[600px]" data-testid={`social-post-${i}`}>
                        <div className="flex items-start gap-1.5">
                          <span
                            className={`shrink-0 rounded border border-border/40 px-1 py-0 font-mono text-[11px] uppercase tracking-wider ${
                              p.tone === "bullish"
                                ? "text-emerald-300"
                                : p.tone === "bearish"
                                ? "text-rose-300"
                                : "text-muted-foreground"
                            }`}
                          >
                            {p.source}
                          </span>
                          <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere] text-foreground/90 3xl:max-w-[560px]">{p.text}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Option levels by horizon (R-C6), over the pivot magnets whose "45-day" levels are the 1 month set. */}
              <LevelHorizons ticker={ticker} />

              {/* Pivot magnet ladder, and the triggers beside it from 1920 px (review of #380: across the whole card a
                  level's figure stood about 1,000 px from its name; the ladder keeps 640 px). */}
              <div className="space-y-3 3xl:grid 3xl:grid-cols-2 3xl:items-start 3xl:gap-3 3xl:space-y-0">
              {sortedPivots.length > 0 && (
                <div className="rounded border border-border/40 bg-muted/10 p-2">
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    pivot magnets · top {sortedPivots.length}
                  </div>
                  <div className="space-y-1 3xl:max-w-[640px]">
                    {sortedPivots.map((l, i) => (
                      <div
                        key={`${l.label}-${i}`}
                        // Phone: the name and the price on one line, the levels stacked with it under them at full width
                        // (they were a 71 px column between the two, three and four lines deep). From 640 px, one line.
                        className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs"
                        data-testid={`pivot-${l.label}`}
                      >
                        <div className="order-1 flex min-w-0 items-center gap-2">
                          <span
                            className={`rounded border px-1 py-0 font-mono text-[11px] uppercase tracking-wider ${
                              // Magnet (three or more sources agree) is the strong mark; key (two) is a faint one.
                              l.tier === "magnet"
                                ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-300"
                                : l.tier === "key"
                                  ? "border-cyan-500/20 bg-transparent text-cyan-300/80"
                                  : "border-border/60 bg-muted/30 text-muted-foreground"
                            }`}
                          >
                            {pivotName(l.label, l.side)}
                          </span>
                          {l.confluence > 1 && (
                            <span className="font-mono text-[11px] text-amber-300">
                              <DefineLevel label={l.tier === "magnet" ? "magnet" : "key level"}>x{l.confluence}</DefineLevel>
                            </span>
                          )}
                        </div>
                        {l.stackedWith.length > 0 && (
                          <span className="order-3 min-w-0 basis-full text-[11px] text-muted-foreground sm:order-2 sm:flex-1 sm:basis-0" data-testid={`pivot-stacked-${l.label}`}>
                            + {l.stackedWith.map((c) => pivotName(c, q.data?.pivots?.levels.find((x) => x.label === c)?.side)).join(", ")}
                          </span>
                        )}
                        <div className="order-2 ml-auto flex items-center gap-2 font-mono tabular-nums sm:order-3">
                          <span className="text-foreground">{fmtMoney(l.price)}</span>
                          <span
                            className={
                              l.distPct >= 0 ? "text-emerald-300/80" : "text-rose-300/80"
                            }
                          >
                            {l.distPct >= 0 ? "+" : ""}
                            {l.distPct.toFixed(2)}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Triggers */}
              {v.triggers.length > 0 && (
                <div className="rounded border border-border/40 bg-muted/10 p-2">
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    triggers
                  </div>
                  <ul className="space-y-0.5 text-xs text-foreground/90">
                    {v.triggers.map((t, i) => (
                      <li key={i} className="flex items-start gap-1.5" data-testid={`trigger-${i}`}>
                        <span className="mt-0.5 text-muted-foreground">›</span>
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              </div>

              {q.data.warnings.length > 0 && (
                <div className="text-[11px] text-amber-300/80">
                  warnings: {q.data.warnings.join(" · ")}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function KV({
  label,
  value,
  hint,
  valueClass,
  title,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  valueClass?: string;
  title?: string;
}) {
  return (
    <div title={title}>
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`font-mono text-sm tabular-nums ${valueClass ?? ""}`}>{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function ScenarioBar({
  label,
  color,
  s,
}: {
  label: string;
  color: "emerald" | "slate" | "rose";
  s: { prob: number; targetPct: number | null; thesis: string };
}) {
  const colorMap = {
    emerald: "bg-emerald-500/20 border-emerald-500/40 text-emerald-300",
    slate: "bg-muted/40 border-border/60 text-foreground",
    rose: "bg-rose-500/20 border-rose-500/40 text-rose-300",
  };
  const fillMap = {
    emerald: "bg-emerald-500/40",
    slate: "bg-muted/60",
    rose: "bg-rose-500/40",
  };
  return (
    <div className={`rounded border p-2 ${colorMap[color]}`} data-testid={`scenario-${label}`}>
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] uppercase tracking-wider">{label}</span>
        <span className="font-mono text-xs font-bold tabular-nums">{s.prob}% wt</span>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-black/30">
        <div
          className={`h-full ${fillMap[color]}`}
          style={{ width: `${Math.min(100, Math.max(0, s.prob))}%` }}
        />
      </div>
      <div className="mt-1 font-mono text-[11px] tabular-nums">
        {s.targetPct != null && Number.isFinite(s.targetPct) ? `${s.targetPct >= 0 ? "+" : ""}${s.targetPct.toFixed(2)}%` : "n/a"}
      </div>
      <div className="mt-1 line-clamp-2 [overflow-wrap:anywhere] text-[11px] opacity-80">{s.thesis}</div>
    </div>
  );
}
