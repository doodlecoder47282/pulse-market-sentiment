// ModelsPanel.tsx — BATCAVE Daily Model
//
// Rebuilt to match the @OptionsDepth / Green Room "SPX DAILY MODEL" layout:
//
//   ┌─────────────────────────────────────────────────────────────────────────────┐
//   │ HEADER STRIP: SPX DAILY MODEL | DATE | TIME ET | SPOT | DEX slope sign      │
//   ├──────────────────────────────────────────────┬──────────────────────────────┤
//   │ AUDIT BOX (top-left)                         │ RIGHT-RAIL LEVEL STACK       │
//   │  • live pivot / gamma-zero / charm-zero       │  • CEILING / ACCEL ZONE      │
//   │  • Vanna / Gamma / Double-Zero zone          │  • CALL WALL / PUT WALL      │
//   ├──────────────────────────────────────────────┤  • CHARM POCKET / VANNA SQ.  │
//   │ MAIN CHART (path projections)                │  • DOUBLE ZERO ZONE          │
//   │  • BULL / BASE / BEAR lines                  │  • BULL / BASE / BEAR proj.  │
//   │  • Inline callout text on each path          │  • DOWNSIDE TARGET           │
//   │  • Spot + open circles                       │  • BEAR / ZOMMA / FLOOR      │
//   ├──────────────────────────────────────────────┴──────────────────────────────┤
//   │ SCENARIO LEGEND + BOTTOM STATUS STRIP                                        │
//   └─────────────────────────────────────────────────────────────────────────────┘
//
// Data source: GET /api/models?symbol=^GSPC|SPY

import DefineLevel from "@/components/DefineLevel";
import { etClock, etDate } from "@shared/exchangeCalendar";
import { MODEL_LEVEL_WORDS, MODEL_OWN_MARK, MODEL_OWN_TAG, modelLevelIsOwn, modelLevelTag, modelLevelTagFor, modelOwnWindowWords } from "@shared/modelLevelWords";
import { shortDate } from "@shared/barDates";
import { etDayTimeLabel, etTime as sharedEtTime, etTimeLabel } from "@shared/etTime";
import PlainRead from "@/components/PlainRead";
import LevelScopeNote from "@/components/LevelScopeNote";
import { READ_MM_MATRIX, readModel, readVixTerm } from "@shared/plainReads";
import { ONE_ODDS_NOTE, closeOdds } from "@shared/scenarioRegions";
import { labelNudges } from "@shared/chartLabels";
import { refetchUntilReady } from "@/lib/retryUntilReady";
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { RegimeChip } from "@/components/RegimeChip";
import {
  LineChart, Line, ReferenceLine, ReferenceDot, ReferenceArea,
  ResponsiveContainer, XAxis, YAxis, Tooltip, Label, LabelList,
  ComposedChart, Area, Legend,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip as UITooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { RefreshCw, AlertTriangle, Activity } from "lucide-react";
import { BatmanLogo } from "./BatmanLogo";
import { apiRequest } from "@/lib/queryClient";
import ErrorBoundary from "@/components/ErrorBoundary";
import QuickDetails from "@/components/QuickDetails";
import ChainAudit from "@/components/ChainAudit";
import DataAgeChip from "@/components/DataAgeChip";
import GammaBasisStamp from "@/components/GammaBasisStamp";
import { BacktestBadge, BacktestPanel, type BacktestHorizon } from "@/components/BacktestOverlay";
import PivotProjection from "@/components/models/PivotProjection";
import ModelPathChart from "@/components/models/ModelPathChart";
import { oddsPlainNote, scenarioLine, touchOddsWords } from "@shared/modelChartWords";
import { showFlipRow } from "@shared/modelChartLayout";
import { LEAD_SKIP_KINDS, modelLead } from "@shared/modelLead";
import ModelLeadBanner from "@/components/models/ModelLeadBanner";
import EngineBlock from "@/components/models/EngineBlock";
import MLAccuracyCard from "@/components/models/MLAccuracyCard";
import MultiDayCone from "@/components/models/MultiDayCone";
import ModelYearsChart from "@/components/models/ModelYearsChart";
import LevelDerivationPanel from "@/components/models/LevelDerivationPanel";
import OpeningReadCard from "@/components/models/OpeningReadCard";
import GamePlanCard from "@/components/models/GamePlanCard";
import PlanScorecardCard from "@/components/models/PlanScorecardCard";
import type { GamePlan } from "@shared/gamePlan";
import type { ScorecardView } from "@shared/planScorecard";
import { AiContextButton, AiContextProvider } from "@/components/AiContext";
import { applyOpeningRead, openingLevelSource, type OpeningView } from "@shared/openingRead";
import type { FractalChartData, TurnMark } from "@/components/models/ModelPathChart";
import { futureSegments, optionEnvelopes, pastCandles, periodRanges, fullDay, mergedHorizons, type HorizonLike } from "@shared/modelFractal";
import { fractalLevels, fractalMeans } from "@shared/fractalLevels";

import { livePoll } from "@/lib/pollInterval";
import { FLIP_DISTANCE_STRONG_EM, dexSlopeSignFromAudit, flipDistanceText } from "@shared/gammaRegime";
// ─── Types mirror server/models.ts ──────────────────────────────────────────

type Horizon = "daily" | "weekly" | "monthly" | "quarterly";

interface ModelLevel {
  label: string;
  name: string;
  price: number;
  kind: string;
  gex?: number;
  tag?: string;
  note?: string;
}

interface ModelPathWaypoint {
  label: string;
  t: number;
  price: number;
}

interface ModelPath {
  kind: "base" | "bull" | "bear";
  name: string;
  probability: number;
  probabilitySource?: "risk-neutral-implied" | "hand-set-heuristic";
  probabilityEvent?: string;
  /** Risk-neutral P(close at or beyond the target) (bull/bear, implied only). */
  pCloseBeyond?: number | null;
  /** ~ 2 x pCloseBeyond (reflection); 1 if already crossed; null when the rule does not apply. */
  pTouch?: number | null;
  touchWithheld?: string | null;
  /** The price region the probability refers to (null bound = open-ended), when odds are implied. */
  region?: { lo: number | null; hi: number | null } | null;
  target: number;
  waypoints: ModelPathWaypoint[];
  color: "base" | "bull" | "bear";
}

const DEX_SLOPE_TIP =
  "Whether the model's dealer delta rises or falls as the price rises, at the current price. A sign only: it has no magnitude and it is not a flow measure.";

/** Small secondary fact: the sign of the DEX slope, in words. Never a number, never bullish / bearish. */
function DexSlopeFact({ a }: { a: ModelAudit }) {
  return (
    <span className="text-muted-foreground" title={DEX_SLOPE_TIP} data-testid="text-dex-slope-sign">
      slope of dealer delta at the price: {dexSlopeSignFromAudit(a)}
    </span>
  );
}

/** Where spot sits against the gamma flip, in 1-day expected moves: what picks STRONG or WEAK in the regime bucket. */
function FlipDistanceFact({ a }: { a: ModelAudit }) {
  const d = a.flipDistanceEM;
  const known = d != null && Number.isFinite(d);
  return (
    <span
      title={`The regime reads strong at ${FLIP_DISTANCE_STRONG_EM} or more 1-day expected moves from the gamma flip and weak when closer or when the distance is not available. The ${FLIP_DISTANCE_STRONG_EM} line is hand-set, not fit to outcomes.`}
      data-testid="text-flip-distance"
    >
      FLIP DIST: <span className={known ? "text-amber-400" : "text-muted-foreground"}>{flipDistanceText(d)}</span>
      {known && <span className="text-muted-foreground"> ({Math.abs(d as number) >= FLIP_DISTANCE_STRONG_EM ? "strong" : "weak"} side of the {FLIP_DISTANCE_STRONG_EM} line)</span>}
    </span>
  );
}

interface ModelAudit {
  asOf: number;
  spot: number;
  spotChange: string;
  slope: string;
  path: string;
  opexGravity: string;
  gexTotal: number;
  dex: number;
  charmPerDay: number;
  vexPerVolPct: number;
  vannaBias: "positive" | "negative";
  vannaM: number;
  gammaZone: "y+" | "y-" | "y?";
  gammaZoneLabel: string;
  gammaAtSpot: number;
  /** Sign of the dealer delta-exposure slope at spot. A sign only. Absent on stored builds from before 2026-11-17. */
  dexSlopeSign?: "positive" | "negative" | "flat" | "unavailable";
  /** @deprecated A sign only (+1 / -1 / 0; older stored builds hold +5 / -5). Read through dexSlopeSignFromAudit. */
  dfi: number;
  dfiState?: "ok" | "unavailable";
  /** @deprecated */
  dfiLabel: string;
  dfiFlipped: boolean;
  /** Zero-gamma spot (the gamma flip); null or absent when not available. */
  gammaFlip?: number | null;
  /** Signed distance of spot from the gamma flip in 1-day expected moves; null or absent when not available. */
  flipDistanceEM?: number | null;
  contractCount: number;
  mainPivot: number | null;
  charmZero: number | null;
  charmZeros?: number[];
  charmTightening?: {
    rate: number;
    label: "DECEL" | "STEADY" | "EXPANDING";
    chopFlag: boolean;
    note: string;
  };
  doubleZeroLow: number | null;
  doubleZeroHigh: number | null;
  scenarioProb: { bull: number; base: number; bear: number };
  scenarioProbSource?: "risk-neutral-implied" | "hand-set-heuristic";
  scenarioProbNote?: string;
  /** The option expiry the odds' distribution is for (server/models.ts audit.impliedDistribution). */
  impliedDistribution?: { expiry: string } | null;
  /** P(close <= k) from the distribution the odds above were read from (server/models.ts); null when they are not option-priced. */
  impliedCdfGrid?: { expiry: string | null; points: Array<{ k: number; p: number }> } | null;
  /** Price thresholds the audit odds refer to: bull = close >= bull, bear = close <= bear, base = neither. */
  scenarioTargets?: { bull: number; base: number; bear: number; oneDayEM: number; horizonEM?: number; horizonDays?: number };
  expectedMove?: {
    oneSigma: number;
    source: "0dte-straddle" | "implied-atm" | "vix-scaled" | "fixed-fallback";
    horizon?: "daily" | "weekly" | "monthly" | "quarterly";
    days?: number;
    expiry?: string | null;
    straddleMid: number | null;
    strike: number | null;
    note: string;
  };
  closeTargets?: {
    bull: { price: number; prob: number } | null;
    base: { price: number; prob: number } | null;
    bear: { price: number; prob: number } | null;
  };
  lastRecal?: {
    at: number;
    dfi: number;
    dfiDeltaSinceOpen: number | null;
  } | null;
  termStructureDoD?: {
    iv1d: number | null;
    iv1dPrev: number | null;
    iv1dDelta: number | null;
    vixDeltaPts?: number | null;
    charmNow: number;
    charmPrev: number | null;
    label: string;
  };
  nearby: { price: number; note: string; dir: "up" | "down" }[];
}

type MMRegime = "LONG_GAMMA" | "NEUTRAL" | "SHORT_GAMMA" | "VANNA_DRIVEN" | "CHARM_DRIVEN";
type MMZone = "ABOVE_CALL" | "CW_TO_0G" | "AT_0G" | "0G_TO_PW" | "BELOW_PW";
type DealerAction = "defend" | "accelerate" | "fade" | "pin" | "capitulate";

interface MMCell {
  regime: MMRegime;
  zone: MMZone;
  pUp: number;
  pDown: number;
  pPin: number;
  magnitude: number | null;
  action: DealerAction;
  bias: number;
  intensity: number;
}

interface MMMatrix {
  asOf: number;
  currentRegime: MMRegime;
  currentZone: MMZone;
  regimes: MMRegime[];
  zones: MMZone[];
  cells: MMCell[];
  notes: { regime: string; zone: string; summary: string };
  probabilityBasis?: "hand-set-priors";
  probabilityNote?: string;
}

export interface LevelSourceView {
  view: "today" | "week"; expiry: string | null; shared: string[]; own: string[]; readAtMs?: number | null;
  /** Set while the 0DTE opening re-read supplies the Today levels (shared/openingRead.ts openingLevelSource): the header says so instead. */
  openingLine?: string;
}

interface ModelHorizon {
  levelSource?: LevelSourceView | null;
  horizon: Horizon;
  label: string;
  symbol: string;
  displaySymbol: string;
  spot: number;
  spotAnchorDate: string;
  targetDate: string;
  targetDateLong?: string;
  /** The last date on the view's time axis, YYYY-MM-DD. */
  targetIso?: string;
  priceRange: [number, number];
  levels: ModelLevel[];
  paths: ModelPath[];
  audit: ModelAudit;
  vol: { vix: number | null; vixChangePct: number | null; termRatio: number | null; termLabel: string };
  vomma: "elevated" | "normal" | "unavailable";
  confidence: "HIGH" | "MODERATE" | "LOW";
  mmMatrix?: MMMatrix;
  weeklyTrajectory?: WeeklyTrajectory;
}

// ─── 13-week trajectory (quarterly horizon only) ─────────────────────────────
interface TrajectoryWeek {
  weekIndex: number;
  weekLabel: string;
  weekEndDate: string;
  bull: number;
  base: number;
  bear: number;
  sigmaWeek: number;          // INCREMENTAL one-week σ: sqrt of this week's added implied variance x spot
  sigmaCum?: number;          // 1 sd of log price thru week k, x spot (bands are t(4) quantiles)
  q10?: number;
  q90?: number;
  cumDriftPct?: number;       // cumulative drift % of the median vs spot (0: zero drift)
  /** Heuristic scenario line (hand-set tilts + anchor pulls), not the median. */
  scenarioBase?: number;
  /** @deprecated renamed to cumDriftPct — kept for one release for old payloads */
  driftPct?: number;
  events?: string[];
  vixSegment?: "VIX9D" | "VIX" | "VIX3M" | "BLEND";
}
interface TrajectoryAnchor {
  level: number;
  label: string;
  kind: string;
  strength: "primary" | "secondary";
}
interface WeeklyTrajectory {
  spot: number;
  asOf: number;
  weeks: TrajectoryWeek[];
  endpoint: { bull: number; base: number; bear: number };
  anchors: TrajectoryAnchor[];
  drivers: {
    compositeTilt: number;
    gexTilt: number;
    vixTermTilt: number;
    skewTilt?: number;
    totalDriftPerWeek: number;
    annualizedDrift: number;
    magnetCount: number;
    vrpRatio?: number | null;
    vrpScale?: number;
    eventWeeks?: number;
  };
  inputs: {
    vix: number | null;
    vix9d: number | null;
    vix3m: number | null;
    callWall: number | null;
    putWall: number | null;
    gammaFlip: number | null;
    maxPain: number | null;
    totalGex: number | null;
    composite: number;
    skew?: number | null;
    realizedVol20d?: number | null;
  };
  methodology?: string;
  sigmaSource?: "spx_atm_iv_term" | "realized_20d";
}

interface ModelsResponse {
  asOf: number;
  session: "live" | "last-close";
  horizons: Record<Horizon, ModelHorizon | null>;
  warnings: string[];
  experimental?: boolean;
}

// ─── Formatting ──────────────────────────────────────────────────────────────

function fmtNum(n: number, d = 0): string {
  if (!isFinite(n)) return "—";
  return n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
}

function fmtK(n: number): string {
  if (n >= 1000) return Math.round(n).toLocaleString();
  return n.toFixed(2);
}

function fmtPct(n: number | null, d = 2): string {
  if (n == null || !isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(d)}%`;
}

/** What the yellow band is: the stretch between the turning point and the time-decay flip, or the turning point alone when no time-decay flip was found. */
function zoneLabel(low: number | null | undefined, high: number | null | undefined): string {
  return low != null && high != null ? "TURNING POINT TO TIME-DECAY FLIP" : "TURNING POINT (no time-decay flip found)";
}

function fmtSignedM(n: number): string {
  if (!isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${(n / 1e6).toFixed(1)}M`;
}

function fmtSignedB(n: number): string {
  if (!isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}B`;
}

function etTime(ts: number): string {
  return sharedEtTime(ts * 1000);
}

// ─── Color palette ────────────────────────────────────────────────────────────

const COLORS = {
  bull:      "#22c55e",  // green-500
  base:      "#06b6d4",  // cyan-500
  bear:      "#ef4444",  // red-500
  amber:     "#f59e0b",  // amber-500
  callWall:  "#22c55e",
  putWall:   "#ef4444",
  zeroGamma: "#f59e0b",
  charm:     "#c084fc",  // purple-400
  vanna:     "#06b6d4",  // cyan-500
  pivot:     "#94a3b8",  // slate-400
  dz:        "#fde047",  // yellow-300
  negGamma:  "#64748b",  // slate-500
};

function levelColor(kind: string): string {
  switch (kind) {
    case "callWall":      return COLORS.callWall;
    case "putWall":       return COLORS.putWall;
    case "zeroGamma":     return COLORS.zeroGamma;
    case "dominantMag":   return "#14b8a6";
    case "strongMag":     return "#0ea5e9";
    case "extremeVac":    return "#ef4444";
    case "mopexMaxPain":  return "#f59e0b";
    case "upsidePivot":   return "#a855f7";
    case "downsidePivot": return "#a855f7";
    case "t1Up": case "t2Up": return "#065f46";
    case "t1Down": case "t2Down": return "#7f1d1d";
    case "vannaFlip":     return "#06b6d4";
    case "zommaBridge":   return "#fde047";
    case "charmTarget":   return "#c084fc";
    case "negGammaEntry": return "#fb7185";
    case "upperVomma":    return "#84cc16";
    case "lowerVomma":    return "#f97316";
    default:
      // The nested-horizon chart's own kinds (shared/fractalLevels.ts): pivots, recent highs and lows, areas.
      if (kind.startsWith("pivot:")) return "#e879f9";
      if (kind.startsWith("recent:")) return "#93c5fd";
      if (kind.startsWith("area:")) return "#fb923c";
      return "#64748b";
  }
}

/** The tag drawn on a level line, written out in full (shared/modelLevelWords.ts). */
function levelShortName(kind: string): string {
  return modelLevelTag(kind);
}

// ─── Right-rail level row ─────────────────────────────────────────────────────

function RailRow({
  label,
  value,
  sub,
  color,
  highlight = false,
  backtestKind,
  backtestHorizon,
}: {
  label: string;
  value: string;
  sub?: string;
  color: string;
  highlight?: boolean;
  backtestKind?: string;
  backtestHorizon?: BacktestHorizon;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-2 border-b border-border/20 py-1 text-[11px] font-mono [break-inside:avoid] xl:py-0.5 ${
        highlight ? "bg-yellow-400/10" : ""
      }`}
    >
      <span className="uppercase tracking-wider text-muted-foreground">
        <DefineLevel label={label} value={value} sub={sub} color={color} />
        {backtestKind && backtestHorizon && <BacktestBadge horizon={backtestHorizon} kind={backtestKind} />}
      </span>
      <div className="text-right">
        <span className="font-semibold" style={{ color }}>{value}</span>
        {sub && <span className="ml-1 text-[11px] text-muted-foreground">({sub})</span>}
      </div>
    </div>
  );
}

function RailDivider({ label }: { label?: string }) {
  return (
    <div className="my-0.5 border-t border-border/40 py-0.5 text-[11px] uppercase tracking-widest text-muted-foreground [break-after:avoid]">
      {label}
    </div>
  );
}

// ─── Right-rail level stack ───────────────────────────────────────────────────

function RightRail({ horizon }: { horizon: ModelHorizon }) {
  const a = horizon.audit;
  const spot = horizon.spot;
  const byKind = (k: string) => horizon.levels.find((l) => l.kind === k);

  const callWall  = byKind("callWall");
  const putWall   = byKind("putWall");
  const zeroGamma = byKind("zeroGamma");
  const domMag    = byKind("dominantMag");
  const extVac    = byKind("extremeVac");
  const upPivot   = byKind("upsidePivot");
  const dnPivot   = byKind("downsidePivot");
  const charmTgt  = byKind("charmTarget");
  const vannaFlip = byKind("vannaFlip");
  const zomma     = byKind("zommaBridge");
  const negGamma  = byKind("negGammaEntry");
  const upVomma   = byKind("upperVomma");
  const loVomma   = byKind("lowerVomma");

  const pFmt = (p: number | undefined) => p != null ? fmtK(p) : "—";
  const distPct = (p: number | undefined) => {
    if (p == null) return "";
    const d = ((p - spot) / spot * 100);
    return `${d >= 0 ? "+" : ""}${d.toFixed(2)}%`;
  };

  const probs = a.scenarioProb;

  // Double zero zone
  const dzLow  = a.doubleZeroLow;
  const dzHigh = a.doubleZeroHigh;
  const dzStr  = dzLow != null && dzHigh != null
    ? `${fmtK(dzLow)}-${fmtK(dzHigh)}`
    : zeroGamma?.price != null ? fmtK(zeroGamma.price) : "—";

  // The three odds, each named for the close it is the odds of: the price its path ends at (shared/scenarioRegions.ts).
  const ro = {
    bull: closeOdds("bull", probs, a.scenarioTargets),
    base: closeOdds("base", probs, a.scenarioTargets),
    bear: closeOdds("bear", probs, a.scenarioTargets),
  };

  // Charm pocket (between zero-charm and charm target)
  const charmPocketLow  = a.charmZero != null ? Math.min(a.charmZero, charmTgt?.price ?? a.charmZero) : null;
  const charmPocketHigh = a.charmZero != null ? Math.max(a.charmZero, charmTgt?.price ?? a.charmZero) : null;
  const charmPocketStr  = charmPocketLow != null && charmPocketHigh != null
    ? `${fmtK(charmPocketLow)}-${fmtK(charmPocketHigh)}`
    : a.charmZero != null ? fmtK(a.charmZero) : "—";

  return (
    <div className="w-full border-t border-border/40 bg-black/30 px-3 py-2 font-mono text-[11px] sm:columns-2 sm:gap-6 xl:w-56 xl:flex-shrink-0 xl:columns-1 xl:overflow-y-auto xl:border-l xl:border-t-0 xl:px-2.5" data-testid="models-levels-rail">
      <div className="mb-1 text-[11px] uppercase tracking-widest text-muted-foreground">Levels</div>

      {/* Upside */}
      <RailDivider label="resistance" />
      <RailRow label={modelLevelTagFor("callWall", horizon.levelSource)} value={pFmt(callWall?.price)} sub={distPct(callWall?.price)} color={COLORS.bear} backtestKind="callWall" backtestHorizon={horizon.horizon as BacktestHorizon} />
      {upVomma && <RailRow label="FAR LEVEL ABOVE" value={pFmt(upVomma?.price)} sub={distPct(upVomma?.price)} color={COLORS.bear} />}
      {/* The ceiling row above is this level; a second "CALL WALL" row at the same price was a duplicate. */}
      {upPivot  && <RailRow label="UPSIDE TARGET" value={pFmt(upPivot.price)} sub={distPct(upPivot.price)} color={COLORS.bull} backtestKind="upsidePivot" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {negGamma && <RailRow label="FASTER ABOVE" value={pFmt(negGamma.price)} sub={distPct(negGamma.price)} color={COLORS.bear} />}
      {vannaFlip && <RailRow label="VOLATILITY FLIP" value={pFmt(vannaFlip.price)} sub={distPct(vannaFlip.price)} color={COLORS.vanna} />}

      {/* Double Zero Zone */}
      <RailDivider label="where hedging flips" />
      {a.charmZero && <RailRow label="TIME-DECAY FLIP" value={fmtK(a.charmZero)} sub={distPct(a.charmZero)} color={COLORS.charm} />}
      <RailRow label={zoneLabel(dzLow, dzHigh)} value={dzStr} color={COLORS.dz} highlight />
      {zeroGamma && <RailRow label="TURNING POINT" value={pFmt(zeroGamma.price)} sub={distPct(zeroGamma.price)} color={COLORS.zeroGamma} backtestKind="zeroGamma" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {charmPocketLow && <RailRow label="DECAY PULL ZONE" value={charmPocketStr} color={COLORS.charm} />}
      {domMag && <RailRow label="STRONGEST PIN" value={pFmt(domMag.price)} sub={domMag.gex != null ? `${(domMag.gex/1e6).toFixed(1)}M` : undefined} color={COLORS.base} backtestKind="dominantMag" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {a.mainPivot && <RailRow label="MAIN PIVOT" value={fmtK(a.mainPivot)} sub={distPct(a.mainPivot)} color={COLORS.amber} />}

      {/* Scenario projections */}
      <RailDivider label={a.scenarioProbSource === "risk-neutral-implied" ? "odds of the close (priced by options)" : "odds of the close (hand-set, not priced)"} />
      {/* One set of odds: each is for the price its path ends at (bull: that price or higher; bear: that price or
          lower; base: between the two). Under bull and bear, the odds of touching that price before the view ends. */}
      <RailRow label={ro.bull.label} value={ro.bull.rangeText} sub={touchOddsText(horizon, "bull")} color={COLORS.bull} />
      <RailRow label={ro.base.label} value={ro.base.rangeText} sub="the base path is drawn flat at the price now" color={COLORS.base} />
      <RailRow label={ro.bear.label} value={ro.bear.rangeText} sub={touchOddsText(horizon, "bear")} color={COLORS.bear} />

      {/* Downside */}
      <RailDivider label="support" />
      {dnPivot  && <RailRow label="DOWNSIDE TARGET" value={pFmt(dnPivot.price)} sub={distPct(dnPivot.price)} color={COLORS.pivot} backtestKind="downsidePivot" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {putWall  && <RailRow label={modelLevelTagFor("putWall", horizon.levelSource)} value={pFmt(putWall.price)} sub={putWall.gex != null ? `${(Math.abs(putWall.gex)/1e6).toFixed(1)}M GEX` : undefined} color={COLORS.callWall} backtestKind="putWall" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {loVomma  && <RailRow label="FAR LEVEL BELOW" value={pFmt(loVomma.price)} sub={distPct(loVomma.price)} color={COLORS.negGamma} />}
      {extVac   && <RailRow label="FAST-MOVE ZONE" value={pFmt(extVac.price)} sub={distPct(extVac.price)} color={COLORS.bear} backtestKind="extremeVac" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {zomma    && <RailRow label="SHELF BELOW" value={pFmt(zomma.price)} sub={distPct(zomma.price)} color={COLORS.dz} />}
      {byKind("mopexMaxPain") && <RailRow label="MAX PAIN" value={pFmt(byKind("mopexMaxPain")?.price)} color={COLORS.amber} backtestKind="mopexMaxPain" backtestHorizon={horizon.horizon as BacktestHorizon} />}

      <div className="mt-2 text-[11px] text-muted-foreground leading-tight [column-span:all]">
        Red = resistance · Green = support<br />
        Cyan = pivot/data · Yellow = turning point to time-decay flip<br />
        Above the turning point hedging calms moves · below it hedging adds to them
      </div>
    </div>
  );
}

// ─── Audit box ────────────────────────────────────────────────────────────────

function AuditBox({ horizon }: { horizon: ModelHorizon }) {
  const a = horizon.audit;
  const spot = horizon.spot;
  const probs = a.scenarioProb;

  const timeStr = etTime(a.asOf);
  const spotStr = fmtK(spot);

  // Distance to gamma zero in points
  const zg = horizon.levels.find(l => l.kind === "zeroGamma")?.price;
  const zgDist = zg != null ? (zg - spot).toFixed(1) : null;
  const zgDistStr = zgDist != null
    ? `${Math.abs(parseFloat(zgDist))} pt ${parseFloat(zgDist) >= 0 ? "above" : "below"} spot`
    : null;

  // Double zero zone text
  const dzLow  = a.doubleZeroLow;
  const dzHigh = a.doubleZeroHigh;
  const dzStr  = dzLow != null && dzHigh != null
    ? `${fmtK(dzLow)}-${fmtK(dzHigh)}`
    : (zg != null ? `${fmtK(zg)}` : "—");
  // Both bounds are needed to place spot against the zone; with no charm zero there is no zone, and the line
  // used to read as a knife edge whatever the distance to the flip. The gamma sign comes from the audit's zone.
  const zoneSign = a.gammaZone === "y+" ? "model gamma positive" : a.gammaZone === "y-" ? "model gamma negative" : "gamma sign unknown";
  const aboveDz = dzLow == null || dzHigh == null ? `NO TIME-DECAY FLIP FOUND, so there is no zone to be inside or outside · ${zoneSign}`
    : spot > dzHigh ? `SPOT ABOVE THE ZONE · ${zoneSign}`
    : spot < dzLow ? `SPOT BELOW THE ZONE · ${zoneSign}`
    : `SPOT INSIDE THE ZONE · ${zoneSign}`;

  return (
    <div
      className="rounded border border-border/60 bg-black/60 p-2.5 font-mono text-[11px] leading-[1.55] text-muted-foreground"
      data-testid="batcave-audit-box"
    >
      {/* Line 1: live stats */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-bold text-foreground">SPOT {spotStr}</span>
        <span>|</span>
        <span>{horizon.spotAnchorDate}</span>
        <span>|</span>
        <span>{timeStr} ET</span>
      </div>

      {/* Line 2: pivot levels */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {a.mainPivot && (
          <>
            <span>MAIN PIVOT: <span className="text-amber-400">{fmtK(a.mainPivot)}</span></span>
            <span>|</span>
          </>
        )}
        {horizon.levels.find(l => l.kind === "upsidePivot") && (
          <>
            <span>UPSIDE TARGET: <span className="text-green-400">{fmtK(horizon.levels.find(l => l.kind === "upsidePivot")!.price)}</span></span>
            <span>|</span>
          </>
        )}
        {horizon.levels.find(l => l.kind === "downsidePivot") && (
          <span>DOWNSIDE TARGET: <span className="text-red-400">{fmtK(horizon.levels.find(l => l.kind === "downsidePivot")!.price)}</span></span>
        )}
      </div>

      {/* Line 3: gamma zero + charm zero */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {zg && (
          <>
            <span>
              TURNING POINT: <span className="text-amber-400">{fmtK(zg)}</span>
              {zgDistStr && <span className="text-muted-foreground"> ({zgDistStr})</span>}
            </span>
            <span>|</span>
          </>
        )}
        {a.charmZero && (
          <span>
            TIME-DECAY FLIP: <span className="text-purple-400">{fmtK(a.charmZero)}</span>
          </span>
        )}
      </div>

      {/* Line 4: flip distance + DEX slope sign + Vanna */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <FlipDistanceFact a={a} />
        <span>|</span>
        <span>
          <DexSlopeFact a={a} />
          {a.dfiFlipped && <span className="ml-1 text-yellow-400" title="spot is within 0.3% of the charm zero">(NEAR TIME-DECAY FLIP)</span>}
        </span>
        <span>|</span>
        <span>
          <span title="The model's sum of vanna x open interest x 100 x price x 0.01 over its window, dealer-signed (calls +, puts -). A model figure, not a flow measure.">Change in dealer delta per 1 point of implied volatility (model):</span>{" "}
          <span className={a.vannaM >= 0 ? "text-cyan-400" : "text-red-400"}>
            {a.vannaM >= 0 ? "+" : "-"}${Math.abs(a.vannaM).toFixed(1)}M
          </span>
        </span>
      </div>

      {/* Line 5: Gamma at spot */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span>
          {/* One figure, once (it was printed twice under two names). With shared levels the side of the turning
              point is the map's; this is the model's own sum over its window, so it carries no side colour then. */}
          Dealer net gamma (model, all expiries in its window):{" "}
          <span className={horizon.levelSource ? "text-muted-foreground" : a.gexTotal >= 0 ? "text-green-400" : "text-red-400"}>
            {a.gexTotal >= 0 ? "+" : "-"}${(Math.abs(a.gexTotal) / 1e6).toFixed(1)}M change in dealer delta per 1% move
          </span>
        </span>
        <span>|</span>
        <span>
          Dealer net delta in dollars (model): <span className="text-cyan-400">{Number.isFinite(a.dex) ? `${a.dex >= 0 ? "+" : "-"}$${Math.abs(a.dex).toFixed(2)}B` : "—"}</span>
        </span>
        <span>|</span>
        <span>
          Change in dealer delta from one day passing: <span className="text-cyan-400">
            {a.charmPerDay >= 0 ? "+" : "-"}${Math.abs(a.charmPerDay).toFixed(2)}B
          </span>
        </span>
      </div>

      {/* Line 6: Double zero zone */}
      {(dzLow != null || zg != null) && (
        <div className="mt-0.5">
          <span className="text-yellow-400 font-semibold">{zoneLabel(dzLow, dzHigh)} {dzStr}</span>
          <span className="ml-2 text-muted-foreground">| {aboveDz}</span>
        </div>
      )}

      {/* Charm-zero CLUSTER (Batcave #1) + tightening (Batcave #2) */}
      {showFlipRow(a.charmZeros, !!a.charmTightening) && (
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-border/20 pt-0.5">
          {a.charmZeros && a.charmZeros.length > 0 && (
            <span>
              <span title="Prices within 3% of the current price where the model's change in dealer delta from time passing crosses zero.">TIME-DECAY FLIP LEVELS:</span>{" "}
              <span className="text-purple-400">
                {a.charmZeros.map((x) => fmtK(x)).join(" / ")}
              </span>
            </span>
          )}
          {a.charmZeros && a.charmZeros.length > 0 && a.charmTightening && <span>|</span>}
          {a.charmTightening && (
            <span>
              SLOPE:{" "}
              <span className={
                a.charmTightening.label === "DECEL" ? "text-amber-400 font-semibold" :
                a.charmTightening.label === "EXPANDING" ? "text-cyan-400" :
                "text-muted-foreground"
              }>
                {a.charmTightening.label} {a.charmTightening.rate.toFixed(2)}
              </span>
              {a.charmTightening.chopFlag && (
                <span className="ml-1 text-amber-400 font-semibold">• CHOP RISK</span>
              )}
            </span>
          )}
        </div>
      )}

      {/* Line 7: Scenario probabilities */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-border/30 pt-0.5">
        <span className="text-green-400">BULL {probs.bull}%{a.scenarioTargets ? <span className="text-muted-foreground"> close ≥ {fmtK(a.scenarioTargets.bull)}</span> : null}</span>
        <span>·</span>
        <span className="text-cyan-400">BASE {probs.base}%{a.scenarioTargets ? <span className="text-muted-foreground"> between</span> : null}</span>
        <span>·</span>
        <span className="text-red-400">BEAR {probs.bear}%{a.scenarioTargets ? <span className="text-muted-foreground"> close ≤ {fmtK(a.scenarioTargets.bear)}</span> : null}</span>
        <span className="text-muted-foreground">
          ({scenarioSourceLabel(a.scenarioProbSource)})
        </span>
        {a.expectedMove && (
          <>
            <span>|</span>
            <span>
              EM (expected move to {a.expectedMove.horizon && a.expectedMove.horizon !== "daily" ? `the ${a.expectedMove.horizon} close` : "the close"}) ±{a.expectedMove.oneSigma.toFixed(1)} ({a.expectedMove.source === "0dte-straddle" ? "0DTE straddle" : a.expectedMove.source === "implied-atm" ? `options-implied${a.expectedMove.expiry ? `, ${a.expectedMove.expiry} expiry` : ""}` : a.expectedMove.source === "vix-scaled" ? "VIX fallback" : "fixed fallback"})
            </span>
          </>
        )}
        <span>|</span>
        <span>PATH: <span className="text-foreground">{a.path}</span></span>
        <span>|</span>
        <span>γ {a.gammaZone} {a.gammaZoneLabel}</span>
      </div>
      {/* What the odds are, in plain words; the technical note is one tap away (owner, 2026-12-07). */}
      {(() => {
        const note = oddsPlainNote({
          source: a.scenarioProbSource ?? null,
          targets: a.scenarioTargets ? { bull: a.scenarioTargets.bull, bear: a.scenarioTargets.bear } : null,
          move: a.expectedMove ?? null,
          technical: [a.scenarioProbNote, a.expectedMove?.note],
          viewEnd: horizon.targetIso ?? null,
        });
        return (
          <div className="mt-1 font-sans text-[12px] leading-snug text-muted-foreground" data-testid="models-scenario-footnote">
            {note.lines.map((line) => <p key={line}>{line}</p>)}
            {note.technical && (
              <details className="mt-0.5">
                <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[28px]">How this is worked out</summary>
                <p className="break-words font-mono text-[11px]" data-testid="models-scenario-technical">{note.technical}</p>
              </details>
            )}
          </div>
        );
      })()}
    </div>
  );
}

// ─── Scenario legend bottom strip ─────────────────────────────────────────────

// Beside the odds of a close at or beyond a path's end: the odds of touching that price at some point before
// the view ends. Risk-neutral, and only where the server states them (it withholds them with the reason when
// its rule of thumb does not apply).
function touchOddsText(h: ModelHorizon, kind: "bull" | "bear"): string | undefined {
  const p = h.paths.find((x) => x.kind === kind);
  if (!p || p.probabilitySource !== "risk-neutral-implied") return undefined;
  // The figure is twice the printed close odds, with "about" and the rule named (shared/modelChartWords.ts touchOddsWords).
  return p.pTouch != null ? touchOddsWords(h.audit.scenarioProb[kind]) ?? undefined : p.touchWithheld ? `touch not stated: ${p.touchWithheld}` : undefined;
}

function scenarioSourceLabel(src: ModelAudit["scenarioProbSource"]): string {
  return src === "risk-neutral-implied" ? "risk-neutral, options-implied" : "heuristic, hand-set";
}

/** Short tag after BEAR/BASE/BULL odds: "(priced by options)" when options-implied, "(hand-set)" otherwise. */
function probSourceTag(src: ModelAudit["scenarioProbSource"]): string {
  return src === "risk-neutral-implied" ? "(priced by options)" : "(hand-set)";
}

function ScenarioLegend({ horizon }: { horizon: ModelHorizon }) {
  const a = horizon.audit;
  const probs = a.scenarioProb;
  const spot = horizon.spot;
  const t = a.scenarioTargets;
  const move = t?.horizonEM ?? a.expectedMove?.oneSigma ?? null;
  // The marked levels past a path's end, nearest first: where the bull and bear paths used to end before 2026-12-07.
  const pastOf = (kind: "bull" | "bear", end: number) => horizon.levels
    .filter((l) => !LEAD_SKIP_KINDS.includes(l.kind) && (kind === "bull" ? l.price > end + 0.5 : l.price < end - 0.5))
    .sort((x, y) => Math.abs(x.price - end) - Math.abs(y.price - end))
    .map((l) => ({ name: modelLevelTag(l.kind), price: l.price }));
  const line = (kind: "bull" | "base" | "bear") => {
    const p = horizon.paths.find((x) => x.kind === kind);
    if (!p) return null;
    return scenarioLine({
      kind, spot, target: p.target, bullEnd: t?.bull ?? null, bearEnd: t?.bear ?? null, move, moveSource: a.expectedMove?.source ?? null,
      horizon: horizon.horizon, pct: probs[kind], oddsSource: a.scenarioProbSource ?? "hand-set-heuristic",
      pTouch: p.pTouch ?? null, touchWithheld: p.touchWithheld ?? null, past: kind === "base" ? [] : pastOf(kind, p.target),
    });
  };
  const bull = line("bull"), base = line("base"), bear = line("bear");

  return (
    <div className="space-y-0.5 border-t border-border/40 pt-2 font-mono text-[11px]">
      <div className="text-[11px] uppercase tracking-widest text-muted-foreground" title={a.scenarioProbNote}>
        Scenario projections · {scenarioSourceLabel(a.scenarioProbSource)}
      </div>
      {/* Each line: where the path ends, the odds of that same price, and the marked levels past it (shared/modelChartWords.ts scenarioLine). */}
      {bull && <div className="text-green-400" data-testid="models-scenario-bull">{bull}</div>}
      {base && <div className="text-cyan-400" data-testid="models-scenario-base">{base}</div>}
      {bear && <div className="text-red-400" data-testid="models-scenario-bear">{bear}</div>}
      <details className="pt-1 font-sans text-[11px] normal-case leading-snug tracking-normal text-muted-foreground">
        <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[28px]">What each of the three odds is for</summary>
        <div data-testid="models-one-odds-note">{ONE_ODDS_NOTE}</div>
      </details>
    </div>
  );
}

// ─── MM Probability Matrix — 5×5 regime × zone heatmap ─────────────────────

const REGIME_LABEL: Record<MMRegime, string> = {
  LONG_GAMMA:   "dealers hedge against moves · long gamma",
  NEUTRAL:      "NEUTRAL",
  SHORT_GAMMA:  "dealers hedge with moves · short gamma",
  // server/mmMatrix.ts: VANNA_DRIVEN = VIX moved more than a point on the day and vanna exposure is material;
  // CHARM_DRIVEN = Thursday or Friday (days to Friday <= 1) and the time-decay tightening flag set. Hand-set rules.
  VANNA_DRIVEN: "volatility-led · VIX moved a point or more since the last session, and the model's volatility sensitivity is over $100M",
  CHARM_DRIVEN: "time-decay-led · Thursday or Friday, with time-decay tightening near the price",
};
const ZONE_LABEL: Record<MMZone, string> = {
  ABOVE_CALL: "above ceiling",
  CW_TO_0G:   "ceiling to turning point",
  AT_0G:      "at turning point",
  "0G_TO_PW": "turning point to floor",
  BELOW_PW:   "below floor",
};
const ACTION_COLOR: Record<DealerAction, string> = {
  defend:     "#22c55e",
  accelerate: "#f59e0b",
  fade:       "#ef4444",
  pin:        "#06b6d4",
  capitulate: "#7f1d1d",
};
const ACTION_LABEL: Record<DealerAction, string> = {
  defend:     "DEFEND",
  accelerate: "CHASE",
  fade:       "FADE",
  pin:        "PIN",
  capitulate: "STEP OUT",
};

function cellBg(c: MMCell): string {
  // Color by bias direction + intensity. Green/red for directional, cyan for pin-heavy.
  const pinDominant = c.pPin >= Math.max(c.pUp, c.pDown);
  const alpha = Math.round(c.intensity * 70) + 10; // 10..80
  const a = (alpha / 255).toFixed(2);
  if (pinDominant) return `rgba(6,182,212,${a})`;       // cyan
  if (c.bias > 0.05) return `rgba(34,197,94,${a})`;      // green
  if (c.bias < -0.05) return `rgba(239,68,68,${a})`;     // red
  return `rgba(148,163,184,${a})`;                        // slate
}

function MMMatrixHeatmap({ horizon }: { horizon: ModelHorizon }) {
  const mm = horizon.mmMatrix;
  if (!mm) return null;

  const byKey = new Map<string, MMCell>();
  for (const c of mm.cells) byKey.set(`${c.regime}:${c.zone}`, c);

  return (
    <div className="mt-3 border-t border-border/40 pt-2">
      <PlainRead read={READ_MM_MATRIX} testId="mm-matrix-plain" className="mb-2" />
      <div className="flex items-baseline justify-between mb-1.5">
        <div className="text-[11px] uppercase tracking-widest text-muted-foreground font-mono">
          Market-maker matrix · hand-set priors (not fit to outcomes)
          <div className="mt-0.5 normal-case tracking-normal text-[10px] text-muted-foreground/80" data-testid="mm-matrix-note">
            {mm.probabilityNote ?? "Hand-set priors tilted by live context; not fit to logged outcomes."}
          </div>
        </div>
        <div className="font-mono text-[11px] text-muted-foreground">
          <span className="text-amber-400">YOU ARE HERE:</span> {REGIME_LABEL[mm.currentRegime]} · {ZONE_LABEL[mm.currentZone]}
        </div>
      </div>

      {/* The read, where the model places the price and the summary line stay in view; the table itself (721 px,
          a hand-set rule-of-thumb grid) opens on request. */}
      <details data-testid="mm-matrix-details">
      <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-mono text-[11px] text-muted-foreground underline underline-offset-2 lg:min-h-[28px]">Show the full hand-set table</summary>
      <div className="hscroll-contain">
        <table className="font-mono text-[11px] border-separate" style={{ borderSpacing: 2 }} data-testid="mm-matrix">
          <thead>
            <tr>
              <th className="p-1 text-left text-muted-foreground font-normal w-20"></th>
              {mm.zones.map((z) => (
                <th key={z} className="p-1 text-center text-muted-foreground font-semibold uppercase tracking-wider">
                  {ZONE_LABEL[z]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {mm.regimes.map((r) => (
              <tr key={r}>
                <td className="p-1 text-right text-muted-foreground/80 font-semibold uppercase tracking-wider">
                  {REGIME_LABEL[r]}
                </td>
                {mm.zones.map((z) => {
                  const c = byKey.get(`${r}:${z}`);
                  if (!c) return <td key={z} />;
                  const isCurrent = r === mm.currentRegime && z === mm.currentZone;
                  return (
                    <td key={z} className="p-0" style={{ width: 80 }}>
                      <UITooltip>
                        <TooltipTrigger asChild>
                          <div
                            className={`relative rounded px-1.5 py-1 cursor-help border ${isCurrent ? "ring-2 ring-amber-400 border-amber-400/80" : "border-border/30"}`}
                            style={{ background: cellBg(c) }}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold" style={{ color: ACTION_COLOR[c.action] }}>
                                {ACTION_LABEL[c.action]}
                              </span>
                              <span className="text-foreground/80 text-[11px]">{c.magnitude != null ? `±${c.magnitude}` : "—"}</span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1 text-[11px]">
                              <span className="text-green-300">↑{c.pUp}</span>
                              <span className="text-cyan-300">·{c.pPin}</span>
                              <span className="text-red-300">↓{c.pDown}</span>
                            </div>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="font-mono text-[11px] max-w-xs">
                          <div className="font-semibold mb-1">{REGIME_LABEL[r]} · {ZONE_LABEL[z]}</div>
                          <div>Action: <span style={{ color: ACTION_COLOR[c.action] }}>{ACTION_LABEL[c.action]}</span></div>
                          <div>P(up): {c.pUp}% · P(pin): {c.pPin}% · P(down): {c.pDown}%</div>
                          <div>Expected move (model): {c.magnitude != null ? `±${c.magnitude}pt` : "not computed (VIX missing)"}</div>
                        </TooltipContent>
                      </UITooltip>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </details>

      <div className="mt-1.5 space-y-0.5 font-mono text-[11px] leading-tight">
        <div className="text-muted-foreground"><span className="text-amber-400">Regime:</span> {mm.notes.regime}</div>
        <div className="text-muted-foreground"><span className="text-amber-400">Zone:</span> {mm.notes.zone}</div>
        <div className="text-foreground/90 font-semibold">→ {mm.notes.summary}</div>
      </div>
    </div>
  );
}

// ─── Bottom status strip ──────────────────────────────────────────────────────

function StatusStrip({ horizon }: { horizon: ModelHorizon }) {
  const a = horizon.audit;
  const spot = horizon.spot;
  const probs = a.scenarioProb;
  const zg = horizon.levels.find(l => l.kind === "zeroGamma")?.price;
  const timeStr = etTime(a.asOf);
  const dateStr = horizon.targetDateLong ?? horizon.spotAnchorDate;

  const dzStr = a.doubleZeroLow != null && a.doubleZeroHigh != null
    ? `${fmtK(a.doubleZeroLow)}/${fmtK(a.doubleZeroHigh)}`
    : zg != null ? fmtK(zg) : "—";

  const zgDist = zg != null ? (zg - spot) : null;

  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-border/40 bg-black/40 px-3 py-1.5 font-mono text-[11px] text-muted-foreground"
      data-testid="batcave-status-strip"
    >
      <span className="text-foreground font-semibold">SPOT {fmtK(spot)}</span>
      <span>|</span>
      <span>{timeStr} ET</span>
      <span>|</span>
      <span>
        <DexSlopeFact a={a} />
        {a.dfiFlipped ? " · near the time-decay flip" : ""}
      </span>
      <span>|</span>
      <span>
        dealer net gamma {a.gammaAtSpot >= 0 ? "+" : "-"}${Math.abs(a.gammaAtSpot).toLocaleString()}M per 1% move
      </span>
      <span>|</span>
      {zg && (
        <>
          <span>turning point {fmtK(zg)}{zgDist != null ? ` (${Math.abs(zgDist).toFixed(0)} points away)` : ""}</span>
          <span>|</span>
        </>
      )}
      <span>{zoneLabel(a.doubleZeroLow, a.doubleZeroHigh)} {dzStr}</span>
      <span>|</span>
      <span className="text-red-400">BEAR {probs.bear}%</span>
      <span>/</span>
      <span className="text-cyan-400">BASE {probs.base}%</span>
      <span>/</span>
      <span className="text-green-400">BULL {probs.bull}%</span>
      <span className="text-muted-foreground">{probSourceTag(a.scenarioProbSource)}{a.scenarioTargets ? " · one expected move either way" : ""}</span>
      <span>|</span>
      <span>{dateStr}</span>
    </div>
  );
}

// ─── Main chart with projection paths ────────────────────────────────────────

/** The lead banner's answer, handed down so the chart draws the same price and glows the same level. */
interface LeadForChart { nearestKind: string | null; price: number; atMs: number }

/** What /api/models/fractal returns (server/modelFractal.ts). */
interface FractalPart<T> { state: "ok" | "unavailable"; reason: string | null; asOfMs: number | null; value: T }
export interface FractalReply {
  symbol: string; display: string; asOfMs: number;
  daily: FractalPart<Array<{ date: string; open: number; high: number; low: number; close: number }>>;
  intraday: FractalPart<Array<{ t: number; o: number; h: number; l: number; c: number }>>;
  terms: FractalPart<Array<{ expiry: string; oneSigma: number; strike: number; straddleMid: number }>> & { chain: string };
  areas: FractalPart<Array<{ low: number; high: number; dollars: number; days: number; dayList: string[] }>> & { from: string; conversion: string | null; record: string | null; line: string | null };
}
interface RecentTouch { date: string; price: number; label: string; touchedAt: number; outcome: string }

function useModelFractal(symbol: string) {
  return useQuery<FractalReply>({
    queryKey: ["/api/models/fractal", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/models/fractal?symbol=${encodeURIComponent(symbol)}`)).json(),
    // The server holds the reply 60 seconds: re-asked at that pace in the session, every 5 minutes outside it.
    refetchInterval: livePoll(60_000),
    staleTime: 60_000,
  });
}

/**
 * The pivots, recent highs and lows, and unusual-volume areas this view adds to the option levels. "Prior" is
 * relative to the session the chart projects (after the close, the next one), never to the calendar date.
 */
function extraLevelsFor(view: Horizon, fr: FractalReply | null | undefined, nowMs: number) {
  if (!fr) return { levels: [] as Array<{ kind: string; price: number; band?: { low: number; high: number } }>, notes: [] as string[] };
  return fractalLevels(view, { daily: fr.daily.value ?? [], intraday: fr.intraday.value ?? [], nowMs, areas: fr.areas.state === "ok" ? fr.areas.value : [] });
}

/** The nested-horizon drawing for one view (shared/modelFractal.ts), from all four built horizons and the fractal reply. */
function buildFractal(view: Horizon, horizon: ModelHorizon, all: Partial<Record<Horizon, ModelHorizon | null>>, fr: FractalReply | null | undefined, touches: RecentTouch[] | null, nowMs: number, extraNotes: string[]): FractalChartData {
  const ends = { day: all.daily?.targetIso ?? (view === "daily" ? horizon.targetIso : null), week: all.weekly?.targetIso ?? null, month: all.monthly?.targetIso ?? null, quarter: all.quarterly?.targetIso ?? null };
  const own = { daily: "day", weekly: "week", monthly: "month", quarterly: "quarter" } as const;
  (ends as Record<string, string | null | undefined>)[own[view]] = horizon.targetIso ?? null;
  const segments = futureSegments(view, nowMs, ends);
  const { merged, notes: mergedLines } = mergedHorizons(view, segments, ends, nowMs);
  const ranges = fr?.terms.state === "ok" ? periodRanges(segments, fr.terms.value, horizon.spot, nowMs) : [];
  const envelopes = [optionEnvelopes(all as Partial<Record<Horizon, HorizonLike | null>>, nowMs)];
  const past = pastCandles(view, fr?.daily.value ?? [], fr?.intraday.value ?? [], nowMs);
  const notes: string[] = [...extraNotes];
  notes.push(...mergedLines);
  if (fr) {
    if (fr.terms.state !== "ok") notes.push(`Range boxes not drawn: the per-expiry moves could not be read (${fr.terms.reason}).`);
    if (fr.daily.state !== "ok") notes.push(`Real candles, pivots and recent highs and lows not drawn: the daily bars could not be read (${fr.daily.reason}).`);
    if (fr.areas.state !== "ok") notes.push(`Unusual-volume areas not drawn: ${fr.areas.reason}.`);
    else if (fr.areas.conversion) notes.push(fr.areas.conversion);
  } else notes.push("The candles, pivots, areas and range boxes are still loading.");
  // Where real price met a level in the visible candles (the level record's recent touches).
  const keyOf = (t: RecentTouch): string | null => {
    const at = t.touchedAt < 1e12 ? t.touchedAt * 1000 : t.touchedAt;
    if (view === "daily") return `${t.date}-${Math.floor((etClock(at).minutes - 570) / 30)}`;
    if (view === "weekly") return t.date;
    return null;
  };
  const turns: TurnMark[] = (touches ?? []).filter((t) => t.outcome === "held" || t.outcome === "broke").map((t) => {
    const k = keyOf(t);
    return k ? { candleKey: k, price: t.price, outcome: t.outcome as "held" | "broke", label: `${t.label} ${Math.round(t.price).toLocaleString("en-US")}: ${t.outcome === "held" ? "closed back" : "closed through"}, ${fullDay(t.date)}` } : null;
  }).filter((x): x is TurnMark => !!x && past.some((c) => c.key === x.candleKey));
  // The middle range's chance comes from this view's own odds distribution (/api/models), or is not read.
  const a = horizon.audit;
  const cdf = a.scenarioProbSource === "risk-neutral-implied" ? a.impliedCdfGrid?.points ?? null : null;
  return { view, nowMs, todayIso: etDate(nowMs), segments, ranges, envelopes, past, turns, cdf, notes, merged };
}

function ModelChart({ horizon, lead, all, fractal, touches }: { horizon: ModelHorizon; lead?: LeadForChart | null; all?: Partial<Record<Horizon, ModelHorizon | null>>; fractal?: FractalReply | null; touches?: RecentTouch[] | null }) {
  const a = horizon.audit;
  // The move band is one expected move of THIS view either side of the price: the same figure the
  // BULL / BASE / BEAR targets are built from (server/models.ts scenarioTargets).
  const move = a.scenarioTargets?.horizonEM ?? a.expectedMove?.oneSigma ?? null;
  // One clock per render of the chart; the chart re-renders when the model or the fractal reply changes.
  const nowMs = useMemo(() => Date.now(), [horizon, fractal, all]);
  const extra = useMemo(() => extraLevelsFor(horizon.horizon, fractal, nowMs), [horizon.horizon, fractal, nowMs]);
  const fr = useMemo(() => buildFractal(horizon.horizon, horizon, all ?? { [horizon.horizon]: horizon }, fractal, touches ?? null, nowMs, extra.notes), [horizon, all, fractal, touches, nowMs, extra.notes]);
  // One array per model or reply, not per price tick: the chart keeps its routes and envelopes while the tape moves.
  const levels = useMemo(() => [...horizon.levels, ...extra.levels], [horizon.levels, extra.levels]);
  return (
    <div className="min-w-0 flex-1">
      <ModelPathChart
        fractal={fr}
        horizon={horizon.horizon}
        spot={horizon.spot}
        levels={levels}
        paths={horizon.paths}
        gammaZone={a.gammaZone}
        move={move}
        moveSource={a.expectedMove?.source ?? null}
        moveExpiry={a.expectedMove?.expiry ?? null}
        oddsExpiry={a.scenarioProbSource === "risk-neutral-implied" ? a.impliedCdfGrid?.expiry ?? a.impliedDistribution?.expiry ?? null : null}
        viewEnd={horizon.targetIso ?? null}
        odds={a.scenarioProb}
        oddsSource={a.scenarioProbSource ?? "hand-set-heuristic"}
        nearestKind={lead ? lead.nearestKind : undefined}
        livePrice={lead?.price ?? null}
        livePriceAtMs={lead?.atMs ?? null}
        modelAtMs={a.asOf * 1000}
        levelColor={levelColor}
      />
    </div>
  );
}

// ─── Event Band — top strip showing FOMC / econ / earnings per weekday ─────────
//
// Renders a 5-column grid (MON–FRI) above the weekly chart. Each column lists
// the day's events as small colored chips, color-coded by importance:
//   HIGH = amber  (FOMC, NFP, CPI, PCE, GDP)
//   MED  = cyan   (jobless, ISM, retail sales, FOMC day-1, MAG7 earnings)
//   LOW  = muted  (lower-tier prints)
//
// Pulls from /api/econ-week which fans out across Nasdaq + synthetic macro +
// FOMC schedule + earnings — so the band stays populated even when one
// upstream source rate-limits.

interface EconChip {
  id: string;
  kind: string;
  title: string;
  longTitle?: string;
  importance: "HIGH" | "MED" | "LOW";
  when: number;
  timeLabel: string;
  ticker?: string;
  note?: string;
}
interface EconDay { label: string; iso: string; events: EconChip[]; }
interface EconWeek {
  weekOfMon: string;
  weekLabel: string;
  asOf: number;
  days: EconDay[];
  source: string;
}

function chipTone(imp: "HIGH" | "MED" | "LOW"): { fg: string; bg: string; border: string } {
  switch (imp) {
    case "HIGH": return { fg: "text-amber-300",        bg: "bg-amber-500/10",  border: "border-amber-500/50" };
    case "MED":  return { fg: "text-cyan-300",         bg: "bg-cyan-500/10",   border: "border-cyan-500/40" };
    default:     return { fg: "text-muted-foreground", bg: "bg-muted/20",      border: "border-border/40" };
  }
}

function EventBand({ horizon }: { horizon: ModelHorizon }) {
  // Match each waypoint label ("MON 4/27") to a day in /api/econ-week. We use
  // the chart's own labels as the source of truth for which 5 columns to render —
  // that way the band never drifts out of sync with the path lines below.
  // The chart's last weekly waypoint label has the target price baked in
  // (e.g. "FRI 5/1 7,176"). Strip everything after the date so it matches
  // the day labels returned by /api/econ-week ("FRI 5/1").
  const dayLabels = useMemo(() => {
    const longest = horizon.paths.reduce((a, b) => a.waypoints.length >= b.waypoints.length ? a : b);
    return longest.waypoints.map(w => {
      const m = w.label.match(/^([A-Z]{3}\s+\d{1,2}\/\d{1,2})/);
      return m ? m[1] : w.label;
    });
  }, [horizon]);

  const { data, isLoading, isError } = useQuery<EconWeek>({
    queryKey: ["/api/econ-week", dayLabels[0]],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/econ-week");
      return r.json();
    },
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
  });

  const dayMap = useMemo(() => {
    const m = new Map<string, EconChip[]>();
    if (!data) return m;
    for (const d of data.days) m.set(d.label, d.events);
    return m;
  }, [data]);
  // Days whose full list is open. "+N more" used to be plain text: the rest of the day's events could not be seen.
  const [openDays, setOpenDays] = useState<Set<string>>(new Set());
  const toggleDay = (label: string) => setOpenDays((prev) => { const n = new Set(prev); if (n.has(label)) n.delete(label); else n.add(label); return n; });

  return (
    <div className="mb-2 rounded border border-border/40 bg-black/30">
      <div className="flex items-center justify-between border-b border-border/30 px-2 py-1">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
          <span className="inline-block h-1 w-1 rounded-full bg-amber-400" />
          <span>Catalysts · Week</span>
          {data && <span className="text-muted-foreground">{data.weekLabel}</span>}
        </div>
        <div className="font-mono text-[11px] text-muted-foreground">
          {isLoading ? "loading…" : isError ? "feed error" : data ? data.source : ""}
        </div>
      </div>
      <div className="grid grid-cols-1 divide-y divide-border/30 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
        {dayLabels.map((label) => {
          const events = dayMap.get(label) ?? [];
          return (
            <div key={label} className="flex flex-col gap-1 p-2 min-h-[64px]">
              <div className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                {label}
              </div>
              <div className="flex flex-col gap-1">
                {events.length === 0 && (
                  <span className="font-mono text-[11px] text-muted-foreground">—</span>
                )}
                {(openDays.has(label) ? events : events.slice(0, 4)).map((e) => {
                  const tone = chipTone(e.importance);
                  return (
                    <div
                      key={e.id}
                      title={[e.timeLabel, e.importance, e.note].filter(Boolean).join(" · ")}
                      className={`inline-flex items-center gap-1 rounded border ${tone.border} ${tone.bg} px-1.5 py-0.5 font-mono text-[11px] leading-tight ${tone.fg}`}
                    >
                      <span className="whitespace-normal break-words">{openDays.has(label) && e.timeLabel ? `${e.timeLabel} · ` : ""}{e.longTitle ?? e.title}</span>
                    </div>
                  );
                })}
                {events.length > 4 && (
                  <button
                    type="button"
                    onClick={() => toggleDay(label)}
                    aria-expanded={openDays.has(label)}
                    data-testid={`button-catalysts-more-${label.replace(/[^A-Za-z0-9]+/g, "-")}`}
                    className="min-h-[28px] self-start rounded border border-border/50 px-2 font-mono text-[11px] text-foreground/80 underline decoration-dotted underline-offset-2 hover:text-foreground"
                  >
                    {openDays.has(label) ? "show fewer" : `+${events.length - 4} more`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Levels in play — inline grouped strip (replaces right-edge chart labels) ───

function LevelsStrip({ horizon, extra = [] }: { horizon: ModelHorizon; extra?: Array<{ kind: string; price: number; band?: { low: number; high: number } }> }) {
  const spot = horizon.spot;
  // The percentage beside a path end is the odds of a close at or beyond that same price (in between, for the base path).
  const chipOdds = (kind: "bull" | "base" | "bear") => closeOdds(kind, horizon.audit.scenarioProb, horizon.audit.scenarioTargets).chip;
  const a = horizon.audit;
  const levels = horizon.levels;

  const distPct = (p: number) => {
    const d = ((p - spot) / spot) * 100;
    const sign = d >= 0 ? "+" : "";
    return `${sign}${d.toFixed(2)}%`;
  };

  type Row = { kind: string; name: string; price: number; color: string; sub?: string };

  const byKind = (k: string) => levels.find(l => l.kind === k);

  const rows: Row[] = [];
  const push = (kind: string, name: string, color: string, subKey?: "gex") => {
    const lv = byKind(kind);
    if (!lv) return;
    const sub = subKey === "gex" && lv.gex != null ? `${(Math.abs(lv.gex)/1e6).toFixed(1)}M GEX` : undefined;
    rows.push({ kind, name, price: lv.price, color, sub });
  };

  // Include all key reference levels — directional pivots, walls, vol-structure anchors.
  // Zero gamma & call/put walls are added so traders see the full picture without
  // having to cross-reference the chart.
  push("t2Up", modelLevelTag("t2Up"), "#ef4444");
  push("t1Up", modelLevelTag("t1Up"), "#f87171");
  push("callWall", modelLevelTagFor("callWall", horizon.levelSource), "#dc2626", "gex");
  push("upsidePivot", modelLevelTag("upsidePivot"), "#a855f7");
  push("strongMag", modelLevelTag("strongMag"), "#0ea5e9");
  push("vannaFlip", modelLevelTag("vannaFlip"), "#06b6d4");
  push("charmTarget", modelLevelTag("charmTarget"), "#c084fc");
  push("zommaBridge", modelLevelTag("zommaBridge"), "#fde047");
  push("upperVomma", modelLevelTag("upperVomma"), "#84cc16");
  push("zeroGamma", modelLevelTag("zeroGamma"), "#fbbf24");
  push("dominantMag", modelLevelTag("dominantMag"), "#eab308");
  push("lowerVomma", modelLevelTag("lowerVomma"), "#f97316");
  push("negGammaEntry", modelLevelTag("negGammaEntry"), "#fb7185");
  push("putWall", modelLevelTagFor("putWall", horizon.levelSource), "#16a34a", "gex");
  push("downsidePivot", modelLevelTag("downsidePivot"), "#a855f7");
  push("t1Down", modelLevelTag("t1Down"), "#4ade80");
  push("t2Down", modelLevelTag("t2Down"), "#22c55e");
  // Pivots, recent highs and lows, and unusual-volume areas drawn on the nested-horizon chart.
  for (const l of extra) rows.push({ kind: l.kind, name: modelLevelTag(l.kind), price: l.price, color: levelColor(l.kind), sub: l.band ? `${fmtK(l.band.low)} to ${fmtK(l.band.high)}` : undefined });

  const above = rows.filter(r => r.price > spot).sort((a, b) => b.price - a.price);
  const below = rows.filter(r => r.price <= spot).sort((a, b) => b.price - a.price);

  const Chip = ({ r }: { r: Row }) => (
    <div className="inline-flex items-center gap-1.5 rounded border border-border/40 bg-black/30 px-1.5 py-0.5 font-mono text-[11px]">
      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: r.color }} />
      <span className="text-muted-foreground/80 uppercase tracking-wide"><DefineLevel label={r.name} value={fmtK(r.price)} sub={distPct(r.price)} color={r.color} dense>{r.name}</DefineLevel></span>
      <span className="font-semibold text-foreground">{fmtK(r.price)}</span>
      <span className="text-muted-foreground">{distPct(r.price)}</span>
      {r.sub && <span className="text-muted-foreground">· {r.sub}</span>}
    </div>
  );

  // Vol structure quick read — 3 bands that traders can scan in one glance.
  const callWallPrice = byKind("callWall")?.price;
  const putWallPrice  = byKind("putWall")?.price;
  const zgPrice       = byKind("zeroGamma")?.price;
  // From the audit's gamma zone, not the raw sign: "y?" (missing or immaterial gamma) used to read "POS Γ".
  const regimeLabel   = a.gammaZone === "y+"
    ? { text: "Calmer side · model: hedging damps moves", color: "text-emerald-400", dot: "bg-emerald-400" }
    : a.gammaZone === "y-"
    ? { text: "Bigger-swing side · model: hedging amplifies moves", color: "text-rose-400", dot: "bg-rose-400" }
    : { text: "side of the turning point not read", color: "text-muted-foreground", dot: "bg-muted-foreground" };

  return (
    <div className="mt-2 space-y-1 border-t border-border/40 pt-2">
      {/* Stacked on a phone: side by side the heading ran into the note on the right (owner, 2026-12-07). */}
      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
        <div className="text-[11px] uppercase tracking-widest text-muted-foreground font-mono">
          Level ladder: every level, top to bottom. Tap a name for what it is.
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          <span className={`h-1.5 w-1.5 rounded-full ${regimeLabel.dot}`} />
          <span className={regimeLabel.color}>{regimeLabel.text}</span>
        </div>
      </div>

      {/* What each line means, for the lines this chart actually draws (owner: "TURN PT?"). */}
      {/* Starts closed (seen live 2026-12-01: 268 of the model view's 1,534 words). */}
      <details className="rounded border border-border/30 bg-muted/10 px-2 py-1.5" data-testid="models-level-legend">
        <summary className="cursor-pointer text-[11px] uppercase tracking-widest text-muted-foreground font-mono">What the lines mean</summary>
        <dl className="mt-1.5 grid gap-x-4 gap-y-1 text-[12px] sm:grid-cols-2">
          {rows.slice().sort((a, b) => b.price - a.price).map((r) => (
            <div key={`${r.kind}-${r.price}`} className="flex gap-1.5 leading-snug">
              <span className="mt-1 inline-block h-1.5 w-1.5 flex-none rounded-full" style={{ background: r.color }} />
              <span><dt className="inline font-semibold text-foreground">{r.name} {fmtK(r.price)}.</dt>{" "}<dd className="inline text-muted-foreground">{MODEL_LEVEL_WORDS[r.kind]?.means ?? fractalMeans(r.kind) ?? ""}</dd></span>
            </div>
          ))}
        </dl>
      </details>

      {/* Vol structure quick-read — 3 bands */}
      <div className="flex flex-wrap items-center gap-1.5 rounded border border-border/30 bg-muted/10 px-2 py-1 font-mono text-[11px]">
        <span className="uppercase tracking-widest text-muted-foreground">Three zones</span>
        <span className="text-border/60">|</span>
        <span className="text-rose-400">
          Above the ceiling {callWallPrice ? `≥ ${fmtK(callWallPrice)}` : "—"}
        </span>
        <span className="text-border/60">·</span>
        <span className="text-amber-400">
          Between floor and ceiling {zgPrice && callWallPrice && putWallPrice
            ? `${fmtK(putWallPrice)}–${fmtK(callWallPrice)} (turning point ${fmtK(zgPrice)})`
            : "—"}
        </span>
        <span className="text-border/60">·</span>
        <span className="text-emerald-400">
          Below the floor {putWallPrice ? `≤ ${fmtK(putWallPrice)}` : "—"}
        </span>
      </div>
      {above.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="font-mono text-[11px] uppercase tracking-wider text-red-400/70 w-16">Above ↑</span>
          {above.map((r) => <Chip key={`a-${r.name}-${r.price}`} r={r} />)}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <span className="font-mono text-[11px] uppercase tracking-wider text-amber-400/80 w-16">Spot</span>
        <div className="inline-flex items-center gap-1.5 rounded border border-amber-500/60 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[11px]">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
          <span className="font-bold text-amber-300">SPOT {fmtK(spot)}</span>
        </div>
        {a.charmZero != null && (
          <div className="inline-flex items-center gap-1.5 rounded border border-purple-500/40 bg-purple-500/5 px-1.5 py-0.5 font-mono text-[11px]">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-purple-400" />
            <span className="text-purple-300/80 uppercase tracking-wide">Charm 0</span>
            <span className="font-semibold text-purple-200">{fmtK(a.charmZero)}</span>
            <span className="text-purple-400/60">{distPct(a.charmZero)}</span>
          </div>
        )}
        {a.charmZeros && a.charmZeros.length > 0 && a.charmZeros.map((cz, i) => (
          <div key={`cz-${i}`} className="inline-flex items-center gap-1.5 rounded border border-purple-500/30 bg-purple-500/5 px-1.5 py-0.5 font-mono text-[11px]">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-purple-400/70" />
            <span className="text-purple-300/70 uppercase tracking-wide">Charm·0</span>
            <span className="font-semibold text-purple-200/90">{fmtK(cz)}</span>
          </div>
        ))}
      </div>
      {below.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="font-mono text-[11px] uppercase tracking-wider text-green-400/70 w-16">Below ↓</span>
          {below.map((r) => <Chip key={`b-${r.name}-${r.price}`} r={r} />)}
        </div>
      )}

      {a.closeTargets && (
        <div className="mt-1 flex flex-wrap items-center gap-1 border-t border-border/20 pt-1" title={ONE_ODDS_NOTE}>
          {/* Where the three paths end: one expected move above the price, the price, one below. Not a forecast of the close. */}
          <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground w-24 whitespace-nowrap">Path ends</span>
          {a.closeTargets.bull && (
            <div className="inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono text-[11px]" style={{ borderColor: `${COLORS.bull}55`, background: `${COLORS.bull}10` }}>
              <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: COLORS.bull }} />
              <span className="uppercase tracking-wide" style={{ color: COLORS.bull }}>Bull</span>
              <span className="font-semibold text-foreground">{fmtK(a.closeTargets.bull.price)}</span>
              <span className="text-muted-foreground" data-testid="close-chip-odds-bull">{chipOdds("bull")}</span>
            </div>
          )}
          {a.closeTargets.base && (
            <div className="inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono text-[11px]" style={{ borderColor: `${COLORS.base}55`, background: `${COLORS.base}10` }}>
              <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: COLORS.base }} />
              <span className="uppercase tracking-wide" style={{ color: COLORS.base }} title="The base path is drawn flat at the price now">Base (flat)</span>
              <span className="font-semibold text-foreground">{fmtK(a.closeTargets.base.price)}</span>
              <span className="text-muted-foreground" data-testid="close-chip-odds-base">{chipOdds("base")}</span>
            </div>
          )}
          {a.closeTargets.bear && (
            <div className="inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono text-[11px]" style={{ borderColor: `${COLORS.bear}55`, background: `${COLORS.bear}10` }}>
              <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: COLORS.bear }} />
              <span className="uppercase tracking-wide" style={{ color: COLORS.bear }}>Bear</span>
              <span className="font-semibold text-foreground">{fmtK(a.closeTargets.bear.price)}</span>
              <span className="text-muted-foreground" data-testid="close-chip-odds-bear">{chipOdds("bear")}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Schwab intraday SPX chart ───────────────────────────────────────────────

interface IntradayTape {
  symbol: string; candles: Array<{ t: number; o: number; h: number; l: number; c: number; v: number }>;
  price?: number | null; prevClose?: number; change?: number; changePct?: number;
  /** When the source produced the bars (epoch ms), and whether they are a stored or last-session copy. */
  dataAsOfMs?: number | null; stale?: boolean; lastSession?: boolean;
}

/**
 * The intraday tape under the header (5-minute bars, re-read every 15 seconds in the session). One query key,
 * so the tape chart and the lead banner share one request and one poll: the banner adds no loop of its own.
 */
function useIntradayTape(symbol: string, enabled = true) {
  return useQuery<IntradayTape>({
    queryKey: ["/api/ohlc", symbol, "1D", "5m"],
    queryFn: async () => {
      const r = await apiRequest(
        "GET",
        `/api/ohlc?symbol=${encodeURIComponent(symbol)}&tf=1D&interval=5m`
      );
      return r.json();
    },
    refetchInterval: livePoll(15_000),
    staleTime: 10_000,
    enabled,
  });
}

/** The views that draw the intraday tape: the banner reads its price there and nowhere else. */
function tapeShown(horizon: Horizon, symbol: string): boolean {
  return (horizon === "daily" || horizon === "weekly") && symbol === "^GSPC";
}

/**
 * The freshest price already on the page for the lead banner: the tape's last price when the tape is on this
 * view and its read is newer than the model's, else the model's own price at the model's read time. It keeps
 * the last tape read if the tape stops answering; the banner judges the price's age itself (leadStatus, nowMs)
 * and stops saying LIVE once it is more than two minutes old.
 */
export function freshestPrice(modelSpot: number, modelAtMs: number, tape: IntradayTape | null | undefined): { price: number; atMs: number; from: "tape" | "model" } {
  const last = tape?.candles?.length ? tape.candles[tape.candles.length - 1] : null;
  const tapePrice = tape?.price, tapeAt = tape?.dataAsOfMs;
  const price = typeof tapePrice === "number" && Number.isFinite(tapePrice) ? tapePrice : last?.c;
  const atMs = typeof tapeAt === "number" && Number.isFinite(tapeAt) ? tapeAt : last ? last.t * 1000 : null;
  if (typeof price === "number" && Number.isFinite(price) && price > 0 && atMs != null && atMs > modelAtMs) return { price, atMs, from: "tape" };
  return { price: modelSpot, atMs: modelAtMs, from: "model" };
}

function SpxIntradayChart({ symbol, horizon }: { symbol: string; horizon: ModelHorizon }) {
  const { data, isLoading } = useIntradayTape(symbol);

  const candles = data?.candles ?? [];
  const spot = horizon.spot;
  const prevClose = data?.prevClose;

  const lineData = useMemo(() =>
    candles.map(c => ({
      t: c.t,
      label: sharedEtTime(c.t * 1000),
      price: c.c,
    })),
  [candles]);

  const cw = horizon.levels.find(l => l.kind === "callWall")?.price;
  const pw = horizon.levels.find(l => l.kind === "putWall")?.price;
  const zg = horizon.levels.find(l => l.kind === "zeroGamma")?.price;
  // A ceiling or floor that is the model's own fallback, not the Signals level, is marked on its label.
  const cwOwn = modelLevelIsOwn("callWall", horizon.levelSource), pwOwn = modelLevelIsOwn("putWall", horizon.levelSource);
  const dm = horizon.levels.find(l => l.kind === "dominantMag")?.price;

  const sessionHigh = candles.length ? Math.max(...candles.map(c => c.h)) : spot;
  const sessionLow = candles.length ? Math.min(...candles.map(c => c.l)) : spot;
  const yMin = Math.min(sessionLow, prevClose ?? sessionLow, pw ?? sessionLow, zg ?? sessionLow) - 5;
  const yMax = Math.max(sessionHigh, prevClose ?? sessionHigh, cw ?? sessionHigh, zg ?? sessionHigh) + 5;

  if (isLoading) {
    return (
      <div className="flex h-[180px] items-center justify-center border-b border-border/30 bg-black/40 font-mono text-[11px] text-muted-foreground">
        loading intraday tape...
      </div>
    );
  }

  if (!candles.length) {
    return (
      <div className="flex h-[180px] items-center justify-center border-b border-border/30 bg-black/40 font-mono text-[11px] text-muted-foreground">
        tape offline — market closed or Schwab throttled
      </div>
    );
  }

  // Missing change is "change unavailable", never +0.00 (0.00%).
  const change = data?.change != null && Number.isFinite(data.change) ? data.change : null;
  const changePct = data?.changePct != null && Number.isFinite(data.changePct) ? data.changePct : null;

  // Right-edge labels beside lines that are a point or two apart ("PREV 7,237" and "CW 7,238") are fanned
  // out vertically so each can be read.
  const tapeNudge = (() => {
    // The DM label is not drawn when it is the call wall or the put wall, so it takes no place then.
    const n = labelNudges([prevClose, cw, zg, dm !== cw && dm !== pw ? dm : null, pw], (yMax - yMin) * 0.07);
    return { prevClose: n[0], cw: n[1], zg: n[2], dm: n[3], pw: n[4] };
  })();

  return (
    <div className="border-b border-border/30 bg-black/60 p-2">
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 px-1 font-mono text-[11px] text-muted-foreground">
        <span className="text-amber-400 font-semibold uppercase tracking-widest">SPX Intraday · 5m</span>
        <span>SCHWAB TAPE</span>
        {prevClose != null && <span>· PREV {fmtK(prevClose)}</span>}
        <span>· HI {fmtK(sessionHigh)}</span>
        <span>· LO {fmtK(sessionLow)}</span>
        {change != null ? (
          <span className={change >= 0 ? "text-green-400" : "text-red-400"} data-testid="tape-change">
            · {change >= 0 ? "+" : ""}{change.toFixed(2)}{changePct != null ? ` (${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}%)` : ""}
          </span>
        ) : (
          <span data-testid="tape-change">· change unavailable</span>
        )}
        <span className="text-muted-foreground">· dashed lines = dealer levels from model</span>
        {(cwOwn || pwOwn) && <span className="text-muted-foreground" data-testid="tape-own-note">· {MODEL_OWN_MARK} = {MODEL_OWN_TAG}, not the Signals level</span>}
      </div>
      <div className="h-[180px] w-full">
        {/* The right margin holds the whole-word tags ("TURNING POINT 7,201"), clear of the newest prices. */}
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={lineData} margin={{ top: 10, right: 122, left: 4, bottom: 8 }}>
            <XAxis
              dataKey="label"
              stroke="#64748b"
              tick={{ fontSize: 10, fill: "#64748b" }}
              tickLine={false}
              axisLine={{ stroke: "#1e293b" }}
              interval={"preserveStartEnd"}
              minTickGap={40}
            />
            <YAxis
              domain={[yMin, yMax]}
              stroke="#64748b"
              tick={{ fontSize: 10, fill: "#64748b" }}
              tickFormatter={(v) => fmtK(v)}
              width={52}
              tickLine={false}
              axisLine={{ stroke: "#1e293b" }}
            />
            <Tooltip
              contentStyle={{
                background: "rgba(2,6,23,0.97)",
                border: "1px solid #334155",
                borderRadius: 4,
                fontSize: 10,
                color: "#f1f5f9",
                fontFamily: "var(--font-mono)",
              }}
              formatter={(v: number) => [fmtK(v), "SPX"]}
            />
            {prevClose != null && (
              <ReferenceLine y={prevClose} stroke="#64748b" strokeDasharray="2 4" strokeOpacity={0.6}>
                <Label value={`PRIOR CLOSE ${fmtK(prevClose)}`} position="right" offset={4} dy={tapeNudge.prevClose * 11} fill="#64748b" fontSize={10} style={{ fontFamily: "var(--font-mono)" }} />
              </ReferenceLine>
            )}
            {cw != null && (
              <ReferenceLine y={cw} stroke={COLORS.callWall} strokeDasharray="4 3" strokeOpacity={0.55} strokeWidth={1}>
                <Label value={`CEILING ${fmtK(cw)}${cwOwn ? ` · ${MODEL_OWN_MARK}` : ""}`} position="right" offset={4} dy={tapeNudge.cw * 11} fill={COLORS.callWall} fontSize={10} fontWeight={600} style={{ fontFamily: "var(--font-mono)" }} />
              </ReferenceLine>
            )}
            {zg != null && (
              <ReferenceLine y={zg} stroke={COLORS.zeroGamma} strokeDasharray="4 3" strokeOpacity={0.55} strokeWidth={1}>
                <Label value={`TURNING POINT ${fmtK(zg)}`} position="right" offset={4} dy={tapeNudge.zg * 11} fill={COLORS.zeroGamma} fontSize={10} fontWeight={600} style={{ fontFamily: "var(--font-mono)" }} />
              </ReferenceLine>
            )}
            {dm != null && dm !== cw && dm !== pw && (
              <ReferenceLine y={dm} stroke="#14b8a6" strokeDasharray="4 3" strokeOpacity={0.45} strokeWidth={1}>
                <Label value={`STRONGEST PIN ${fmtK(dm)}`} position="right" offset={4} dy={tapeNudge.dm * 11} fill="#14b8a6" fontSize={10} fontWeight={600} style={{ fontFamily: "var(--font-mono)" }} />
              </ReferenceLine>
            )}
            {pw != null && (
              <ReferenceLine y={pw} stroke={COLORS.putWall} strokeDasharray="4 3" strokeOpacity={0.55} strokeWidth={1}>
                <Label value={`FLOOR ${fmtK(pw)}${pwOwn ? ` · ${MODEL_OWN_MARK}` : ""}`} position="right" offset={4} dy={tapeNudge.pw * 11} fill={COLORS.putWall} fontSize={10} fontWeight={600} style={{ fontFamily: "var(--font-mono)" }} />
              </ReferenceLine>
            )}
            <Line
              type="monotone"
              dataKey="price"
              stroke="#fcd34d"
              strokeWidth={1.6}
              dot={false}
              activeDot={{ r: 4, fill: "#fcd34d", stroke: "#000", strokeWidth: 1 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ─── Full model view ──────────────────────────────────────────────────────────

// ─── 13-Week Trajectory Panel (quarterly only) ──────────────────────────────
function WeeklyTrajectoryPanel({ traj, symbol }: { traj: WeeklyTrajectory; symbol: string }) {
  const isSpx = symbol === "^GSPC";
  const fmtPrice = (n: number | null | undefined): string => {
    if (n == null || !isFinite(n)) return "\u2014";
    return isSpx ? Math.round(n).toLocaleString() : n.toFixed(2);
  };

  // Build chart data ─ prepend WK0 (today, all three lines = spot)
  const chartData = useMemo(() => {
    const rows: Array<{
      wk: string; date: string; bull: number; base: number; bear: number;
      sigma: number; sigmaIncr?: number; drift: number; events: string; segment: string; scenario?: number;
    }> = [
      { wk: "NOW", date: "today", bull: traj.spot, base: traj.spot, bear: traj.spot, sigma: 0, sigmaIncr: 0, drift: 0, events: "", segment: "", scenario: traj.spot },
    ];
    for (const w of traj.weeks) {
      // Prefer cumulative σ (drives the cone). Fall back to incremental for old payloads.
      const sigmaForCone = w.sigmaCum ?? w.sigmaWeek;
      const cumDrift = w.cumDriftPct ?? w.driftPct ?? 0;
      rows.push({
        wk: w.weekLabel,
        date: w.weekEndDate,
        bull: w.bull,
        base: w.base,
        bear: w.bear,
        sigma: sigmaForCone,
        sigmaIncr: w.sigmaWeek,  // exposed in tooltip so user sees this week's piece
        drift: cumDrift,
        events: (w.events ?? []).join(","),
        segment: w.vixSegment ?? "",
        scenario: w.scenarioBase,
      });
    }
    return rows;
  }, [traj]);

  // y-domain: pad 1.5% above highest bull / below lowest bear
  const [yMin, yMax] = useMemo(() => {
    let lo = Infinity, hi = -Infinity;
    for (const w of traj.weeks) {
      if (w.bear < lo) lo = w.bear;
      if (w.bull > hi) hi = w.bull;
    }
    if (traj.spot < lo) lo = traj.spot;
    if (traj.spot > hi) hi = traj.spot;
    // Include only anchors that fall within (or near) the cone ─ within 1.5x cone width of spot
    const coneRange = Math.max(hi - lo, traj.spot * 0.05);
    for (const a of traj.anchors) {
      if (Math.abs(a.level - traj.spot) <= coneRange * 1.2) {
        if (a.level < lo) lo = a.level;
        if (a.level > hi) hi = a.level;
      }
    }
    const pad = (hi - lo) * 0.05;
    return [lo - pad, hi + pad];
  }, [traj]);

  // Anchors that are visible in the y-domain
  const visibleAnchors = useMemo(
    () => traj.anchors.filter(a => a.level >= yMin && a.level <= yMax),
    [traj.anchors, yMin, yMax],
  );

  const anchorColor = (kind: string): string => {
    if (kind === "callWall") return "#ef4444"; // red ceiling
    if (kind === "putWall") return "#10b981"; // green floor
    if (kind === "gammaFlip") return "#a855f7"; // purple
    if (kind === "maxPain") return "#f59e0b"; // amber
    if (kind.startsWith("jpm")) return "#06b6d4"; // cyan
    return "#64748b";
  };

  const driftDirLabel = traj.drivers.totalDriftPerWeek > 0.0005
    ? "BULLISH TILT"
    : traj.drivers.totalDriftPerWeek < -0.0005
      ? "BEARISH TILT"
      : "NEUTRAL";
  const driftDirColor = traj.drivers.totalDriftPerWeek > 0.0005
    ? "text-green-400"
    : traj.drivers.totalDriftPerWeek < -0.0005
      ? "text-red-400"
      : "text-muted-foreground";

  const TooltipFmt = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const row = payload[0]?.payload;
    if (!row) return null;
    return (
      <div className="rounded border border-amber-500/40 bg-black/95 px-3 py-2 font-mono text-[11px] shadow-lg">
        <div className="font-bold text-amber-400 mb-1">{label} · <span className="text-muted-foreground">{row.date}</span></div>
        <div className="text-yellow-400">BULL {fmtPrice(row.bull)}</div>
        <div className="text-foreground">BASE {fmtPrice(row.base)}</div>
        <div className="text-red-400">BEAR {fmtPrice(row.bear)}</div>
        {row.sigma > 0 && (
          <div className="mt-1 text-[11px] text-muted-foreground">
            ±1σ ±{fmtPrice(row.sigma)} · cum drift {(row.drift * 100).toFixed(2)}%
          </div>
        )}
        {row.segment && (
          <div className="text-[11px] text-cyan-400/70">σ source: {row.segment}</div>
        )}
        {row.events && (
          <div className="mt-1 inline-block rounded border border-amber-500/50 bg-amber-500/10 px-1 text-[11px] font-bold text-amber-400">
            {row.events.replace(/,/g, " + ")}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="border-t border-amber-500/30 bg-black/40 p-3"
      data-testid="weekly-trajectory-panel"
    >
      <div className="mb-2 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-widest">
        <span className="text-amber-400 font-bold">13-WEEK TRAJECTORY</span>
        <span className="text-border">|</span>
        <span className="text-muted-foreground">BULL / BASE / BEAR · WEEK BY WEEK</span>
        <span className="text-border">|</span>
        <span className={driftDirColor + " font-bold"}>{driftDirLabel}</span>
        <span className="text-border">|</span>
        <span className="text-cyan-400/80">
          BASE = SPOT (ZERO DRIFT) · SCENARIO TILT {(traj.drivers.annualizedDrift * 100).toFixed(1)}%/yr (HEURISTIC)
        </span>
        <span className="text-border">|</span>
        <span className="text-muted-foreground">{traj.drivers.magnetCount} ANCHORS PULLING</span>
      </div>

      <div className="h-[280px] w-full" data-testid="weekly-trajectory-chart">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 60, bottom: 10, left: 10 }}>
            <XAxis
              dataKey="wk"
              tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "monospace" }}
              axisLine={{ stroke: "#334155" }}
              tickLine={{ stroke: "#334155" }}
            />
            <YAxis
              domain={[yMin, yMax]}
              tickFormatter={(v) => fmtPrice(v)}
              tick={{ fill: "#94a3b8", fontSize: 10, fontFamily: "monospace" }}
              axisLine={{ stroke: "#334155" }}
              tickLine={{ stroke: "#334155" }}
              width={60}
            />
            <Tooltip content={<TooltipFmt />} />

            {/* Anchor reference lines */}
            {visibleAnchors.map((a) => (
              <ReferenceLine
                key={a.kind}
                y={a.level}
                stroke={anchorColor(a.kind)}
                strokeDasharray={a.strength === "primary" ? "4 2" : "2 4"}
                strokeWidth={a.strength === "primary" ? 1.5 : 1}
                strokeOpacity={a.strength === "primary" ? 0.7 : 0.45}
              >
                <Label
                  value={`${a.label} ${fmtPrice(a.level)}`}
                  position="right"
                  fill={anchorColor(a.kind)}
                  fontSize={10}
                  fontFamily="monospace"
                  offset={5}
                />
              </ReferenceLine>
            ))}

            {/* Spot reference */}
            <ReferenceLine
              y={traj.spot}
              stroke="#fbbf24"
              strokeDasharray="1 3"
              strokeOpacity={0.6}
            />

            {/* Event-week vertical markers (OPEX / FOMC) */}
            {traj.weeks.filter(w => w.events && w.events.length > 0).map(w => {
              const isFomc = w.events!.includes("FOMC");
              return (
                <ReferenceLine
                  key={`evt-${w.weekIndex}`}
                  x={w.weekLabel}
                  stroke={isFomc ? "#f97316" : "#a855f7"}
                  strokeDasharray="3 2"
                  strokeOpacity={0.4}
                />
              );
            })}

            {/* Bull / Base / Bear lines */}
            <Line
              type="monotone"
              dataKey="bull"
              name="BULL"
              stroke="#facc15"
              strokeWidth={2}
              dot={{ r: 2.5, fill: "#facc15" }}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="base"
              name="BASE"
              stroke="#f1f5f9"
              strokeWidth={2.5}
              dot={{ r: 3, fill: "#f1f5f9" }}
              activeDot={{ r: 4.5 }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="scenario"
              name="SCENARIO (heuristic tilt, not median)"
              stroke="#22d3ee"
              strokeWidth={1}
              strokeDasharray="4 3"
              dot={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="bear"
              name="BEAR"
              stroke="#ef4444"
              strokeWidth={2}
              dot={{ r: 2.5, fill: "#ef4444" }}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />

            <Legend
              wrapperStyle={{ fontFamily: "monospace", fontSize: 10 }}
              iconSize={8}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Endpoint summary + drivers footer */}
      <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
        {/* Endpoint */}
        <div className="rounded border border-amber-500/20 bg-black/50 p-2 font-mono text-[11px]">
          <div className="mb-1 text-[11px] uppercase tracking-widest text-amber-400/80">3-MONTH ENDPOINT (WK13 · {traj.weeks[12]?.weekEndDate})</div>
          <div className="flex items-center gap-3">
            <span className="text-yellow-400">BULL <span className="font-bold">{fmtPrice(traj.endpoint.bull)}</span></span>
            <span className="text-foreground">BASE <span className="font-bold">{fmtPrice(traj.endpoint.base)}</span></span>
            <span className="text-red-400">BEAR <span className="font-bold">{fmtPrice(traj.endpoint.bear)}</span></span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            1 sd (log) ±{(traj.weeks[12]?.sigmaCum ?? traj.weeks[12]?.sigmaWeek) != null ? fmtPrice((traj.weeks[12]?.sigmaCum ?? traj.weeks[12]?.sigmaWeek) as number) : "n/a"} · BULL/BEAR = t(4) 84%/16% quantiles{traj.weeks[12]?.q10 != null && traj.weeks[12]?.q90 != null ? ` · q10–q90 ${fmtPrice(traj.weeks[12].q10)}–${fmtPrice(traj.weeks[12].q90)}` : ""} (thru WK13, coverage untested)
          </div>
        </div>

        {/* Drivers — v2 with 4 components */}
        <div className="rounded border border-cyan-500/20 bg-black/50 p-2 font-mono text-[11px]">
          <div className="mb-1 text-[11px] uppercase tracking-widest text-cyan-400/80">SCENARIO TILT DRIVERS (PER WEEK, HEURISTIC, NOT IN BASE)</div>
          <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
            <div>
              <div className="text-[11px] text-muted-foreground">COMPOSITE</div>
              <div className={traj.drivers.compositeTilt >= 0 ? "text-green-400" : "text-red-400"}>
                {(traj.drivers.compositeTilt * 100).toFixed(3)}%
              </div>
              <div className="text-[11px] text-muted-foreground">{traj.inputs.composite}</div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">GEX</div>
              <div className={traj.drivers.gexTilt >= 0 ? "text-green-400" : "text-red-400"}>
                {(traj.drivers.gexTilt * 100).toFixed(3)}%
              </div>
              <div className="text-[11px] text-muted-foreground">
                {traj.inputs.totalGex != null ? `${(traj.inputs.totalGex / 1e9).toFixed(1)}B` : "\u2014"}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">VIX TERM</div>
              <div className={traj.drivers.vixTermTilt >= 0 ? "text-green-400" : "text-red-400"}>
                {(traj.drivers.vixTermTilt * 100).toFixed(3)}%
              </div>
              <div className="text-[11px] text-muted-foreground">
                v {traj.inputs.vix?.toFixed(1) ?? "\u2014"}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">SKEW</div>
              <div className={(traj.drivers.skewTilt ?? 0) >= 0 ? "text-green-400" : "text-red-400"}>
                {((traj.drivers.skewTilt ?? 0) * 100).toFixed(3)}%
              </div>
              <div className="text-[11px] text-muted-foreground">
                {traj.inputs.skew?.toFixed(1) ?? "\u2014"}
              </div>
            </div>
          </div>
          <div className="mt-1 border-t border-cyan-500/15 pt-1 text-[11px]">
            <span className="text-muted-foreground">TOTAL </span>
            <span className={traj.drivers.totalDriftPerWeek >= 0 ? "text-green-400 font-bold" : "text-red-400 font-bold"}>
              {(traj.drivers.totalDriftPerWeek * 100).toFixed(3)}%/wk
            </span>
            <span className="text-muted-foreground"> · {(traj.drivers.annualizedDrift * 100).toFixed(1)}%/yr</span>
          </div>
        </div>
      </div>

      {/* v2: σ scaling row — VRP + event weeks + segments */}
      <div className="mt-2 rounded border border-purple-500/20 bg-black/50 p-2 font-mono text-[11px]">
        <div className="mb-1 text-[11px] uppercase tracking-widest text-purple-400/80">CONE WIDTH ({traj.sigmaSource === "spx_atm_iv_term" ? "Schwab SPX ATM IV term, t(4) bands" : traj.sigmaSource === "realized_20d" ? "FALLBACK: 20d realized vol, unscaled" : "source unlabelled"})</div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 text-[11px]">
          <div>
            <div className="text-[11px] text-muted-foreground">VRP RATIO</div>
            <div className={
              (traj.drivers.vrpRatio ?? 1) < 0.85 ? "text-cyan-400" :
              (traj.drivers.vrpRatio ?? 1) > 1.05 ? "text-amber-400" :
              "text-foreground"
            }>
              {traj.drivers.vrpRatio != null ? traj.drivers.vrpRatio.toFixed(2) : "\u2014"}
              <span className="text-[11px] text-muted-foreground"> RV/IV</span>
            </div>
            <div className="text-[11px] text-muted-foreground">
              rv {traj.inputs.realizedVol20d != null ? (traj.inputs.realizedVol20d * 100).toFixed(1) + "%" : "\u2014"} / iv {traj.inputs.vix?.toFixed(1) ?? "\u2014"}%
            </div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">CONE SOURCE</div>
            <div className={traj.sigmaSource === "spx_atm_iv_term" ? "text-foreground" : "text-amber-400"}>
              {traj.sigmaSource === "spx_atm_iv_term" ? "SPX ATM IV" : traj.sigmaSource === "realized_20d" ? "RV20 fallback" : "\u2014"}
            </div>
            <div className="text-[11px] text-muted-foreground">no VRP / damping multiplier</div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">EVENT WEEKS</div>
            <div className={(traj.drivers.eventWeeks ?? 0) > 0 ? "text-amber-400" : "text-foreground"}>
              {traj.drivers.eventWeeks ?? 0}
              <span className="text-[11px] text-muted-foreground"> /13</span>
            </div>
            <div className="text-[11px] text-muted-foreground">tagged; priced in option IV, no bump</div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">VIX TERM (context)</div>
            <div className="text-cyan-400 text-[11px]">VIX9D → VIX → VIX3M</div>
            <div className="text-[11px] text-muted-foreground">
              {traj.inputs.vix9d?.toFixed(1) ?? "\u2014"} → {traj.inputs.vix?.toFixed(1) ?? "\u2014"} → {traj.inputs.vix3m?.toFixed(1) ?? "\u2014"}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-2 text-[11px] text-muted-foreground font-mono" data-testid="quarterly-methodology">
        {/* The server states its own method (quarterlyTrajectory.ts); the old hand-written text described a VRP scale and an event bump the server no longer applies. */}
        {traj.methodology ?? "Method statement unavailable from the server."} NOT a forecast — a probability cone.
      </div>
    </div>
  );
}

const listWords = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** One sentence on where ceiling, floor and turning point come from (server/sharedLevels.ts). */
export function levelSourceLine(ls: LevelSourceView): string {
  if (ls.openingLine) return ls.openingLine;
  // From the expiry the levels were read for, not the viewer's clock (a build can be half an hour old):
  // an expiry dated today is "Today", before the open as well, the way the Signals card says it; a later
  // one is the next session's.
  const forToday = !ls.expiry || ls.expiry <= etDate(Date.now());
  const view = ls.view === "today" ? (forToday ? "Today" : "next-session") : "This week";
  const exp = ls.expiry ? ` (options expiring ${shortDate(ls.expiry)})` : "";
  const read = ls.readAtMs != null ? ` Read ${etDayTimeLabel(ls.readAtMs)}; the Signals card re-reads every minute while the market is open and this tab every half hour, so the two can differ by the latest move.` : "";
  // Only a ceiling or a floor carries the tag on its row (shared/modelLevelWords.ts); the turning point does not.
  const tags = ls.own.filter((x) => x === "ceiling" || x === "floor");
  const tagged = tags.length ? ` The ${listWords(tags)} ${tags.length > 1 ? "are" : "is"} tagged "${MODEL_OWN_TAG}" where ${tags.length > 1 ? "they are" : "it is"} listed.` : "";
  if (!ls.shared.length) return `The Signals card reads no ceiling, floor or turning point for ${ls.view === "today" ? (forToday ? "today" : "the next session") : "this week"}${exp} right now, so the ones here are this model's own, from ${modelOwnWindowWords(ls.view)}.${tagged}`;
  const own = ls.own.length ? ` The Signals card reads no ${listWords(ls.own).replace(" and ", " or ")} right now; ${ls.own.length > 1 ? "those" : "the one"} shown here ${ls.own.length > 1 ? "are" : "is"} this model's own, from ${modelOwnWindowWords(ls.view)}.${tagged}` : "";
  return `The ${listWords(ls.shared)} here ${ls.shared.length > 1 ? "are" : "is"} the ${view} level${ls.shared.length > 1 ? "s" : ""} the Signals card shows${exp}.${own}${read} Every other level on this tab is this model's own.`;
}

function ModelView({ horizon, session, stale = false, symbol, lead, all, years = false }: { horizon: ModelHorizon; session: "live" | "last-close"; stale?: boolean; symbol: string; lead?: LeadForChart | null; all?: Partial<Record<Horizon, ModelHorizon | null>>; years?: boolean }) {
  const a = horizon.audit;
  const fractalQ = useModelFractal(symbol);
  const fractal = fractalQ.data ?? null;
  // Where real price met a level in the visible candles: the level record's recent touches (Today and Week only).
  const touchQ = useQuery<{ state: string; recent?: RecentTouch[] }>({
    queryKey: ["/api/desk/level-record"],
    queryFn: async () => (await apiRequest("GET", "/api/desk/level-record")).json(),
    enabled: !years && symbol === "^GSPC" && (horizon.horizon === "daily" || horizon.horizon === "weekly"),
    staleTime: 15 * 60_000,
  });
  const extraNow = useMemo(() => extraLevelsFor(horizon.horizon, fractal, Date.now()).levels, [horizon.horizon, fractal]);
  // Stable between price ticks, so the chart's drawing is not worked out again on every tick.
  const touches = useMemo(() => (touchQ.data?.state === "ok" ? touchQ.data.recent ?? [] : null), [touchQ.data]);
  const timeStr = etTime(a.asOf);
  const probs = a.scenarioProb;

  return (
    <div
      className="overflow-hidden rounded-lg border border-border bg-[#030712] text-foreground"
      data-testid="batcave-model-view"
    >
      {/* ── Top header strip ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-black/70 px-3 py-2 font-mono text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <BatmanLogo className="h-5 w-10 text-amber-500" />
          <span className="font-bold text-amber-400 tracking-widest text-[11px]">BATCAVE</span>
          <span className="text-border">|</span>
          <span className="font-bold text-foreground tracking-wider" data-testid="text-model-label">
            {horizon.label}
          </span>
          <span className="text-border">|</span>
          <span className="text-muted-foreground">{horizon.targetDateLong ?? horizon.spotAnchorDate}</span>
          <span className="text-border">|</span>
          <span className={session === "live" ? "text-green-400" : "text-amber-400"}>
            {stale ? "STORED BUILD" : session === "live" ? "LIVE" : "LAST SESSION"} {timeStr} ET
          </span>
          <span className="text-border">|</span>
          <span className="text-foreground font-bold">SPOT {fmtK(horizon.spot)}</span>
          <span className="text-border">|</span>
          <GammaBasisStamp oiBasis={(horizon as any).oiBasis ?? null} weighting={(horizon as any).weighting ?? null} testId="models-gamma-basis" />
          <span className="text-border">|</span>
          <DataAgeChip asOfMs={(horizon as any).chainAsOfMs ?? null} stale={(horizon as any).chainStale ?? null} lastSession={(horizon as any).chainLastSession ?? null} maxAgeMs={session === "live" ? ((horizon as any).chainMaxAgeMs ?? null) : null} label={`${(horizon as any).chainSymbol ?? "chain"} chain`} />
          <span className="text-border">|</span>
          <span>
            <DexSlopeFact a={a} />
            {a.dfiFlipped && <span className="ml-1 text-yellow-400 text-[11px]" title="the price is within 0.3% of the level where the model's change in dealer delta from time passing crosses zero">near the time-decay flip</span>}
          </span>
        </div>
        <div className="flex items-center gap-2 text-muted-foreground text-[11px]">
          <BatmanLogo className="h-3 w-5 text-muted-foreground" />
          <span>DATA: PULSE / BATCAVE MODEL</span>
        </div>
      </div>

      {/* the model box and the VIX strip, answer first (shared/plainReads.ts) */}
      <div className="space-y-1 border-b border-border/30 px-2 py-1.5">
        <PlainRead testId="models-model-plain" read={readModel({
          spot: horizon.spot, gammaZone: a.gammaZone,
          zeroGamma: horizon.levels.find((l) => l.kind === "zeroGamma")?.price,
          callWall: horizon.levels.find((l) => l.kind === "callWall")?.price,
          putWall: horizon.levels.find((l) => l.kind === "putWall")?.price,
        })} />
        <PlainRead testId="models-vix-plain" read={readVixTerm(horizon.vol.vix, horizon.vol.termRatio)} />
        {/* With shared levels the scope note ("these differ from other tabs") would be untrue for the three it names. */}
        {horizon.levelSource
          ? <p className="px-1 text-[11px] text-muted-foreground" data-testid="models-level-source">{levelSourceLine(horizon.levelSource)}</p>
          : <LevelScopeNote panel="models" horizon={horizon.horizon} className="px-1" />}
      </div>

      {/* ── VIX + confidence strip ── */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border/30 bg-black/40 px-3 py-1 font-mono text-[11px] text-muted-foreground">
        <span>VIX {horizon.vol.vix?.toFixed(2) ?? "—"} {fmtPct(horizon.vol.vixChangePct)}</span>
        <span>·</span>
        <span>TERM VIX3M/VIX {horizon.vol.termRatio?.toFixed(3) ?? "—"} ({horizon.vol.termLabel})</span>
        {horizon.vomma === "elevated" && (
          <><span>·</span><span className="text-amber-400">VOL ELEVATED (VIX above 20)</span></>
        )}
        {horizon.vomma === "unavailable" && (
          <><span>·</span><span>VIX unavailable: vol level not read</span></>
        )}
        <span>·</span>
        <span>dealer gamma at this price: <span className={
          horizon.confidence === "HIGH" ? "text-green-400" :
          horizon.confidence === "MODERATE" ? "text-amber-400" : "text-red-400"
        }>{horizon.confidence === "HIGH" ? "large" : horizon.confidence === "MODERATE" ? "medium" : "small"}</span></span>
        <span>·</span>
        <span title={ONE_ODDS_NOTE} data-testid="models-headline-odds">BEAR {probs.bear}% / BASE {probs.base}% / BULL {probs.bull}% {probSourceTag(a.scenarioProbSource)}{a.scenarioTargets ? " · one expected move either way" : ""}</span>
      </div>

      {/* Batcave #3 + #4 — recal tracking + DoD term structure strip */}
      {(a.lastRecal || a.termStructureDoD) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/30 bg-black/50 px-3 py-1 font-mono text-[11px]" data-testid="recal-dod-strip">
          {a.lastRecal && (
            <>
              <span className="text-muted-foreground">LAST RECAL</span>
              <span className="text-foreground">{etTime(a.lastRecal.at)} ET</span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground" title={DEX_SLOPE_TIP}>
                slope of dealer delta at the price: {a.lastRecal.dfi > 0 ? "positive" : a.lastRecal.dfi < 0 ? "negative" : "flat or unavailable"}
                {a.lastRecal.dfiDeltaSinceOpen != null && (
                  <span className="ml-1">
                    ({a.lastRecal.dfiDeltaSinceOpen !== 0 ? "sign changed since open" : "same sign as the open"})
                  </span>
                )}
              </span>
            </>
          )}
          {a.lastRecal && a.termStructureDoD && <span className="text-border/60">|</span>}
          {a.termStructureDoD && (
            <>
              <span className="text-muted-foreground" title="VIX converted to a one-day sigma in percent (not a chain IV)">1D σ (from VIX)</span>
              <span className="text-foreground">
                {a.termStructureDoD.iv1d != null ? `${a.termStructureDoD.iv1d.toFixed(2)}%` : "—"}
              </span>
              {a.termStructureDoD.iv1dDelta != null && (
                <span className={a.termStructureDoD.iv1dDelta >= 0 ? "text-amber-400" : "text-cyan-400"}>
                  ({a.termStructureDoD.iv1dDelta >= 0 ? "+" : ""}{a.termStructureDoD.iv1dDelta.toFixed(2)}%)
                </span>
              )}
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground" title="The model's change in dealer delta from one day passing, in $ billions.">dealer delta change from a day passing</span>
              <span className={a.termStructureDoD.charmNow >= 0 ? "text-green-400" : "text-red-400"}>
                {a.termStructureDoD.charmNow >= 0 ? "+" : ""}{a.termStructureDoD.charmNow.toFixed(2)}B
              </span>
              {a.termStructureDoD.charmPrev != null && (
                <span className="text-muted-foreground">
                  (was {a.termStructureDoD.charmPrev >= 0 ? "+" : ""}{a.termStructureDoD.charmPrev.toFixed(2)}B)
                </span>
              )}
              <span className="text-muted-foreground">·</span>
              <span className={
                a.termStructureDoD.label === "Vol Bid Up" ? "text-amber-400 font-semibold" :
                a.termStructureDoD.label === "Vol Offered" ? "text-cyan-400 font-semibold" :
                a.termStructureDoD.label === "Charm Lifting" ? "text-green-400 font-semibold" :
                a.termStructureDoD.label === "Charm Pressing" ? "text-red-400 font-semibold" :
                "text-muted-foreground"
              }>
                {a.termStructureDoD.label}
              </span>
            </>
          )}
        </div>
      )}

      {/* ── Schwab intraday tape (SPX only, daily/weekly views) ── */}
      {tapeShown(horizon.horizon, symbol) && (
        <SpxIntradayChart symbol={symbol} horizon={horizon} />
      )}

      {/* ── Audit + chart + rail ── */}
      <div className="flex flex-col gap-0 xl:flex-row">
        {/* Left column: audit + chart + legend */}
        <div className="flex flex-1 flex-col gap-0 overflow-hidden">
          {/* Audit box */}
          <div className="border-b border-border/30 p-3">
            <AuditBox horizon={horizon} />
          </div>

          {/* Chart */}
          <div className="flex gap-0 overflow-hidden">
            <div className="flex-1 min-w-0 p-3">
              {horizon.horizon === "weekly" && !years && <EventBand horizon={horizon} />}
              {years
                ? <ErrorBoundary label="Years chart"><ModelYearsChart symbol={symbol} label={symbol === "^GSPC" ? "SPX" : "SPY"} /><p className="mt-2 text-[12px] text-muted-foreground" data-testid="models-years-below">Below: the 3-month model, its levels and odds.</p></ErrorBoundary>
                : <ModelChart horizon={horizon} lead={lead} all={all} fractal={fractal} touches={touches} />}
              <LevelDerivationPanel
                readTimes={{ chain: (horizon as any).chainAsOfMs ?? a.asOf * 1000, daily: fractal?.daily.asOfMs ?? null, areas: fractal?.areas.asOfMs ?? null, terms: fractal?.terms.asOfMs ?? null }}
                areaRecord={fractal?.areas.record ?? null}
                areaFrom={fractal?.areas.state === "ok" && fractal.areas.conversion ? `On the SPX view: ${fractal.areas.conversion}` : null}
              />
              <LevelsStrip horizon={horizon} extra={extraNow} />
              <ScenarioLegend horizon={horizon} />
              <MMMatrixHeatmap horizon={horizon} />
            </div>
          </div>
        </div>

        {/* Right rail */}
        <RightRail horizon={horizon} />
      </div>

      {/* ── 13-Week Trajectory (quarterly horizon only) ── */}
      {horizon.horizon === "quarterly" && horizon.weeklyTrajectory && (
        <ErrorBoundary label="Weekly Trajectory">
          <WeeklyTrajectoryPanel traj={horizon.weeklyTrajectory} symbol={symbol} />
        </ErrorBoundary>
      )}

      {/* ── Bottom status strip ── */}
      <StatusStrip horizon={horizon} />
    </div>
  );
}

// ─── Main export ──────────────────────────────────────────────────────────────

export default function ModelsPanel() {
  const [symbol, setSymbol] = useState<"^GSPC" | "SPY">("^GSPC");
  const [horizon, setHorizon] = useState<Horizon>("daily");
  // The outermost zoom (owner, 2026-12-07): years and decades of daily closes, one scale above 3 months.
  const [years, setYears] = useState(false);

  const experimental = useMemo(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("experimental") === "1";
  }, []);

  const { data, isLoading, isError, refetch, isFetching } = useQuery<ModelsResponse>({
    queryKey: ["/api/models", symbol, experimental],
    queryFn: async () => {
      const qs = new URLSearchParams({ symbol });
      if (experimental) qs.set("experimental", "1");
      const r = await apiRequest("GET", `/api/models?${qs.toString()}`);
      return r.json();
    },
    // 30-min refresh — BULL / BASE / BEAR scenarios re-roll every half hour so the
    // user sees current price, current dealer levels, and live scenario targets.
    // Not built for any horizon (e.g. Schwab refused the chain): retry every 30 s.
    refetchInterval: refetchUntilReady<ModelsResponse>(30 * 60_000, (d) => !d?.horizons || Object.values(d.horizons).every((h) => !h)),
    staleTime: 25 * 60_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
  });

  // Live "updated Xm ago" ticker — re-renders every 30s so the badge counts up.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const updatedAgo = useMemo(() => {
    if (!data?.asOf) return null;
    const ageSec = Math.max(0, Math.floor((now - data.asOf * 1000) / 1000));
    if (ageSec < 60) return `${ageSec}s ago`;
    const m = Math.floor(ageSec / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m ago`;
  }, [data?.asOf, now]);

  const served = data?.horizons[horizon];

  // The 0DTE opening re-read (server/openingRead.ts): from 9:35 AM ET the Today view's ceiling, floor and turning
  // point are the re-read's (every 5 minutes to 10:00, then the locked map). SPX only; Today view only.
  const openingShown = symbol === "^GSPC" && horizon === "daily" && !years;
  const openingQ = useQuery<OpeningView>({
    queryKey: ["/api/models/opening-read"],
    queryFn: async () => (await apiRequest("GET", "/api/models/opening-read")).json(),
    enabled: symbol === "^GSPC",
    refetchInterval: livePoll(60_000),
    staleTime: 20_000,
    retry: false,
  });
  // The Game plan and the plan scorecard (server/gamePlan.ts): one per view, SPX only, not on the years zoom.
  const planShown = symbol === "^GSPC" && !years;
  const planQ = useQuery<GamePlan>({
    queryKey: ["/api/models/game-plan", horizon],
    queryFn: async () => (await apiRequest("GET", `/api/models/game-plan?view=${horizon}`)).json(),
    enabled: planShown,
    refetchInterval: livePoll(5 * 60_000),
    staleTime: 60_000,
    retry: false,
  });
  const scoreQ = useQuery<ScorecardView>({
    queryKey: ["/api/models/plan-scorecard", horizon],
    queryFn: async () => (await apiRequest("GET", `/api/models/plan-scorecard?view=${horizon}`)).json(),
    enabled: planShown,
    refetchInterval: livePoll(10 * 60_000),
    staleTime: 60_000,
    retry: false,
  });
  const active = useMemo(() => {
    if (!served || !openingShown || !openingQ.data?.inCharge) return served;
    // The header line, the "model's own count" tags and the read time follow the levels shown, not the served build.
    const levelSource = openingLevelSource(served.levelSource ?? null, openingQ.data) ?? served.levelSource;
    return { ...served, levels: applyOpeningRead(served.levels, openingQ.data, served.spot), levelSource };
  }, [served, openingShown, openingQ.data]);
  const openingReadAtMs = active !== served ? openingQ.data?.shown?.readAtMs ?? null : null;
  const premarketLevels = useMemo(() => {
    if (!served || !openingShown) return null;
    const p = (k: string) => served.levels.find((l) => l.kind === k)?.price ?? null;
    return { ceiling: p("callWall"), floor: p("putWall"), turningPoint: p("zeroGamma"), magnet: null };
  }, [served, openingShown]);

  // The lead banner: the level nearest the freshest price on the page, and the next one on the other side.
  // The same answer picks the level that glows on the chart.
  const tape = useIntradayTape(symbol, !!active && tapeShown(horizon, symbol));
  const livePrice = active ? freshestPrice(active.spot, active.audit.asOf * 1000, tapeShown(horizon, symbol) ? tape.data : null) : null;
  const lead = useMemo(() => modelLead(livePrice?.price ?? null, active?.levels ?? []), [livePrice?.price, active?.levels]);

  return (
    <AiContextProvider tab="Models">
    <div className="space-y-3" data-testid="models-panel">
      {/* Cross-tab regime conditioning chip */}
      <div className="flex flex-wrap items-center gap-2">
        <RegimeChip origin="models" />
        <AiContextButton testId="ai-context-copy-models" className="ml-auto" />
      </div>

      {/* ── Live Chain Audit — at the top, before existing controls ── */}
      {/* Inserted as a collapsible section heading + ChainAudit */}
      {/* Control bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/40 px-3 py-2">
        <Activity className="h-4 w-4 text-amber-400" />
        <BatmanLogo className="h-4 w-8 text-amber-400" />
        <span className="font-mono text-[11px] uppercase tracking-widest text-amber-400">Batcave Model</span>
        <span className="text-border/60 mx-1">·</span>

        {/* Horizon pills */}
        <div className="flex gap-1 rounded border border-border/60 bg-black/30 p-0.5">
          {(["daily", "weekly", "monthly", "quarterly"] as Horizon[]).map((h) => (
            <Button
              key={h}
              variant={horizon === h && !years ? "default" : "ghost"}
              size="sm"
              className="h-11 px-3 text-[11px] uppercase tracking-wider sm:h-6 sm:px-2.5"
              onClick={() => { setHorizon(h); setYears(false); }}
              data-testid={`btn-horizon-${h}`}
            >
              {h === "quarterly" ? "3M" : h === "daily" ? "Today" : h === "weekly" ? "Week" : "Month"}
            </Button>
          ))}
          <Button
            variant={years ? "default" : "ghost"}
            size="sm"
            className="h-11 px-3 text-[11px] uppercase tracking-wider sm:h-6 sm:px-2.5"
            onClick={() => { setHorizon("quarterly"); setYears(true); }}
            data-testid="btn-horizon-years"
          >
            Years
          </Button>
        </div>

        {/* Symbol toggle */}
        <div className="flex gap-1 rounded border border-border/60 bg-black/30 p-0.5">
          {([
            { k: "^GSPC" as const, label: "SPX" },
            { k: "SPY" as const, label: "SPY" },
          ]).map(({ k, label }) => (
            <Button
              key={k}
              variant={symbol === k ? "default" : "ghost"}
              size="sm"
              className="h-11 px-3 text-[11px] sm:h-6 sm:px-2.5"
              onClick={() => setSymbol(k)}
              data-testid={`btn-symbol-${label}`}
            >
              {label}
            </Button>
          ))}
        </div>

        {data && !active && (
          <Badge variant="outline" className="border-border/60 font-mono text-[11px] text-muted-foreground" data-testid="badge-models-session">
            NOT BUILT
          </Badge>
        )}
        {data && active && (
          <Badge
            variant="outline"
            className={
              data.session === "live" && !(data as any).stale
                ? "border-green-500/40 font-mono text-[11px] text-green-400"
                : "border-amber-500/40 font-mono text-[11px] text-amber-300"
            }
            data-testid="badge-models-session"
          >
            {(data as any).stale ? "◌ STALE (stored build)" : data.session === "live" ? "● LIVE" : "◌ LAST SESSION"}
          </Badge>
        )}

        {updatedAgo && active && (
          <Badge
            variant="outline"
            className="border-cyan-500/30 font-mono text-[11px] text-cyan-300/90"
            data-testid="badge-models-updated"
            title="Bull / Base / Bear scenarios refresh every 30 minutes, and sooner whenever the Schwab chain behind them is older than its max age"
          >
            <span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full bg-cyan-400 ${isFetching ? "animate-pulse" : ""}`} />
            UPDATED {updatedAgo} · NEXT 30M
          </Badge>
        )}

        {experimental && (
          <Badge variant="outline" className="border-violet-500/50 font-mono text-[11px] text-violet-300" data-testid="badge-experimental">
            EXP · DEALER MAP
          </Badge>
        )}

        <Button
          variant="ghost"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          className="ml-auto h-11 gap-1 font-mono text-[11px] sm:h-6"
          data-testid="btn-models-refresh"
        >
          <RefreshCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {isLoading && (
        <div className="rounded-lg border border-border bg-[#030712] p-6">
          <Skeleton className="h-[540px] w-full bg-muted/20" />
        </div>
      )}
      {isError && !isLoading && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-6 text-center font-mono text-[11px] text-red-400">
          <AlertTriangle className="mx-auto mb-2 h-5 w-5" />
          Couldn't build model. Options chain may be rate-limited — try again in a minute.
        </div>
      )}
      {data && !active && !isLoading && (
        <div className="rounded-lg border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground" data-testid="models-not-built">
          <div className="font-medium text-foreground">{horizon === "quarterly" ? "3M" : horizon.charAt(0).toUpperCase() + horizon.slice(1)} model not built</div>
          <div className="mt-1">{summarizeModelWarnings(data.warnings, symbol === "^GSPC" ? "SPX" : symbol)}</div>
        </div>
      )}
      {active && livePrice && (
        <ErrorBoundary label="Models lead">
          <ModelLeadBanner
            symbolLabel={symbol === "^GSPC" ? "SPX" : "SPY"}
            viewLabel={horizon === "daily" ? "day" : horizon === "weekly" ? "week" : horizon === "monthly" ? "month" : "3 months"}
            lead={lead}
            levelSource={active.levelSource ?? null}
            status={{
              session: data!.session, stale: (data as any).stale === true, chainStale: (active as any).chainStale ?? null,
              levelsAtMs: openingReadAtMs ?? (active as any).chainAsOfMs ?? active.audit.asOf * 1000, priceAtMs: livePrice.atMs, priceFrom: livePrice.from,
              // The 30-second clock that already drives "UPDATED Xm ago": the pill stops saying LIVE when the price goes old.
              nowMs: now,
            }}
          />
        </ErrorBoundary>
      )}
      {openingShown && (
        <ErrorBoundary label="Opening re-read">
          <OpeningReadCard view={openingQ.data} failed={openingQ.isError ? String((openingQ.error as any)?.message ?? "the route failed").slice(0, 80) : null} loading={openingQ.isLoading} premarketLevels={premarketLevels} />
        </ErrorBoundary>
      )}
      {planShown && (
        <ErrorBoundary label="Game plan">
          <GamePlanCard plan={planQ.data} failed={planQ.isError ? String((planQ.error as any)?.message ?? "the route failed").slice(0, 80) : null} loading={planQ.isLoading} viewWord={horizon === "daily" ? "Today" : horizon === "weekly" ? "Week" : horizon === "monthly" ? "Month" : "3M"} />
        </ErrorBoundary>
      )}
      {active && (
        <ErrorBoundary label="BATCAVE Model View">
          <ModelView horizon={active} session={(data as any).stale ? "last-close" : data!.session} stale={(data as any).stale === true} symbol={symbol} lead={livePrice ? { nearestKind: lead.nearest?.kind ?? null, price: livePrice.price, atMs: livePrice.atMs } : null} all={active !== served && horizon === "daily" ? { ...data!.horizons, daily: active } : data!.horizons} years={years} />
        </ErrorBoundary>
      )}

      {planShown && (
        <ErrorBoundary label="Plans vs outcome">
          <PlanScorecardCard view={horizon} sc={scoreQ.data} failed={scoreQ.isError ? String((scoreQ.error as any)?.message ?? "the route failed").slice(0, 80) : null} loading={scoreQ.isLoading} />
        </ErrorBoundary>
      )}

      {/* Physics engine, in testing: after the model view so it reads as secondary (SPX only in this first version). */}
      {symbol === "^GSPC" && (
        <ErrorBoundary label="Physics engine">
          <EngineBlock horizon={horizon} />
        </ErrorBoundary>
      )}

      {/* Answer first (master list V7): the model view above is the tab's main view. Measured 2026-11-30: 3,113
          words over 11.6 screens. The record and the longer-range tools are one tap away and start closed. */}
      <QuickDetails id="models-record" startClosed label="how the model has done: the backtest and the accuracy history">
        {/* Backtest accuracy overlay */}
        <BacktestPanel defaultHorizon={horizon as BacktestHorizon} />
        {/* ML Agent Scorecard: honest accuracy history */}
        <ErrorBoundary label="ML Accuracy">
          <MLAccuracyCard defaultSymbol={symbol} />
        </ErrorBoundary>
      </QuickDetails>

      <QuickDetails id="models-longer" startClosed label="longer range: the 10-session range and the monthly and quarterly levels">
        {/* Multi-Day Forward Cone: vol-based, 10 sessions */}
        <ErrorBoundary label="Multi-Day Cone">
          <MultiDayCone defaultSymbol={symbol} />
        </ErrorBoundary>
        {/* Pivot Point Projection: 1-2 month levels */}
        <ErrorBoundary label="Pivot Projection">
          <PivotProjection defaultSymbol={symbol} />
        </ErrorBoundary>
      </QuickDetails>

      {/* ── Live Chain Audit section ── */}
      <div
        className="rounded-lg border border-cyan-500/20 bg-black/30"
        data-testid="chain-audit-section"
      >
        <div className="flex items-center gap-2 border-b border-cyan-500/20 px-3 py-2 font-mono text-[11px] uppercase tracking-widest text-cyan-400/80">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
          For options specialists: the full chain audit
        </div>
        {/* Closed by default: delta, vanna, charm, skew and volatility-premium tables are for a reader who knows the Greeks. */}
        <details className="p-3" data-testid="chain-audit-details">
          <summary className="cursor-pointer text-xs text-muted-foreground">Open the detailed option tables (exposure by strike, skew, term structure, volatility premium). Nothing above depends on reading these.</summary>
          <div className="pt-3">
            <ErrorBoundary label="Chain Audit">
              <ChainAudit />
            </ErrorBoundary>
          </div>
        </details>
      </div>
    </div>
    </AiContextProvider>
  );
}

/** One plain sentence from the per-horizon failure list: strips the
 *  "<horizon> model failed:" prefixes and repeats, never a wall of errors. */
export function summarizeModelWarnings(warnings: string[], symbol: string): string {
  const reasons = Array.from(new Set(
    (warnings ?? []).map((w) => String(w).replace(/^\s*\w+ model failed:\s*/i, "").trim()).filter(Boolean),
  ));
  if (!reasons.length) return `The model couldn't be built for ${symbol}.`;
  if (reasons.every((r) => /not connected|not authenticated|needs? (re)?auth/i.test(r))) {
    return "Waiting for Schwab: connect Schwab in Settings and the models build from the live option chain.";
  }
  const first = reasons[0].replace(/:\s*/g, " — ");
  return reasons.length === 1 ? `${first}.` : `${first} (and ${reasons.length - 1} more).`;
}
