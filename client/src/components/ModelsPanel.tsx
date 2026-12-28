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
//   │  • Inline callout text on each path          │  • BELOW FLOOR               │
//   │  • Spot + open circles                       │  • BEAR / ZOMMA / FLOOR      │
//   ├──────────────────────────────────────────────┴──────────────────────────────┤
//   │ SCENARIO LEGEND + BOTTOM STATUS STRIP                                        │
//   └─────────────────────────────────────────────────────────────────────────────┘
//
// Data source: GET /api/models?symbol=^GSPC|SPY

import DefineLevel from "@/components/DefineLevel";
import { etClock, etDate } from "@shared/exchangeCalendar";
import { MODEL_OWN_MARK, MODEL_OWN_TAG, modelLevelIsOwn, modelLevelMeans, modelLevelTag, modelLevelTagFor, modelOwnWindowWords, modelSetGroups, modelWallWord } from "@shared/modelLevelWords";
import { levelCalcName, levelCalcTag, levelCalcWord } from "@shared/levelPlainName";
import LevelSetChip from "@/components/levels/LevelSetChip";
import LevelSetChips from "@/components/levels/LevelSetChips";
import { EXPIRY_PAIN_NOTE } from "@shared/chartBannerWords";
import { useWeeksRecord } from "@/components/useMorningRecord";
import { shortDate } from "@shared/barDates";
import { etDayTimeLabel, etTime as sharedEtTime, etTimeLabel } from "@shared/etTime";
import PlainRead from "@/components/PlainRead";
import { READ_MM_MATRIX, readModel, readVixTerm } from "@shared/plainReads";
import { ONE_ODDS_NOTE, closeOdds } from "@shared/scenarioRegions";
import { labelNudges } from "@shared/chartLabels";
import { createContext, useCallback, useContext, useState, useMemo, type ReactNode } from "react";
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
import { RefreshCw, AlertTriangle, Activity, ChevronDown, ChevronsUpDown, MoreHorizontal } from "lucide-react";
import { BatmanLogo } from "./BatmanLogo";
import { apiRequest } from "@/lib/queryClient";
import ErrorBoundary from "@/components/ErrorBoundary";
import DataAgeChip from "@/components/DataAgeChip";
import GammaBasisStamp from "@/components/GammaBasisStamp";
import { BacktestBadge, type BacktestHorizon } from "@/components/BacktestOverlay";
import ModelPathChart from "@/components/models/ModelPathChart";
import PhoneFold from "@/components/PhoneFold";
import { usePhone } from "@/hooks/use-phone";
import { PageStateProvider, useBoardFault, usePageState } from "@/components/models/pageState";
import { PHONE_RECORDS, modelsPhoneOrder } from "@shared/modelsPhone";
import { oddsTriple, viewOdds } from "@shared/viewOdds";
import { oddsPlainNote, scenarioLine, touchOddsWords } from "@shared/modelChartWords";
import { showFlipRow } from "@shared/modelChartLayout";
import { LEAD_SKIP_KINDS } from "@shared/modelLead";
import { LeadRoom, Unseen, useShapeIn } from "@/components/models/CardGhost";
import ModelYearsChart from "@/components/models/ModelYearsChart";
import ModelsConnectNotice from "@/components/models/ModelsConnectNotice";
import LevelDerivationPanel from "@/components/models/LevelDerivationPanel";
import { AiContextButton, AiContextProvider } from "@/components/AiContext";
import WidgetStack, { type StackFrameView } from "@/components/WidgetStack";
import WeekImageButton from "@/components/models/WeekImageButton";
import { WEEK_CARDS, type WeekCard } from "@shared/weekBoard";
import { ALL_HORIZON_CARDS, CARD_TITLE, HORIZON_CARDS, SIDE_KINDS, VIEW_WORD, cardOf, horizonTag, tagDay, type BoardHorizon } from "@shared/horizonBoard";
import { daySession, tradingOnOrBefore } from "@shared/modelFractal";
import { useWidgetLayout } from "@/components/widgetLayoutStore";
import { MODELS_CARDS, ModelsCardShell, ModelsDataProvider, tapeShown, useIntradayTape, useModels, viewLabelOf, viewWordOf, type ModelsCard } from "@/components/models/modelsData";
import type { PanelProps } from "@/workspace/registry";
import type { FractalChartData, TurnMark } from "@/components/models/ModelPathChart";
import { futureSegments, optionEnvelopes, pastCandles, periodRanges, fullDay, mergedHorizons, type HorizonLike } from "@shared/modelFractal";
import { fractalLevels, fractalMeans } from "@shared/fractalLevels";
import { MATRIX_ACTION, MATRIX_ROW, WALK_MAP_LINE, WALK_MAP_NAME, WEEKS_LINES, betweenWords, decayChangeLine, decaySlopeWords, dollarBasis, hedgingHere, hedgingSizeLine, matrixHere, matrixSummary, modelRulePath, ownCountBasis, positionSlopeWords, sideSetWords, type SideSet, signedDollars, signedSize, sinceLastSessionWords, vixTermWords, wallSizesLine, weeksDetails, weeksMeans, weeksSource } from "@shared/modelPlainWords";
import { fullDate } from "@shared/fullDate";
import { flipNear } from "@shared/flipNear";

import { livePoll } from "@/lib/pollInterval";
import { FLIP_DISTANCE_STRONG_EM, dexSlopeSignFromAudit, flipDistanceText } from "@shared/gammaRegime";
// ─── Types mirror server/models.ts ──────────────────────────────────────────

export type Horizon = "daily" | "weekly" | "monthly" | "quarterly";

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
  probability: number | null;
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
  "Whether the position the model gives dealers grows or shrinks as the price rises, at the current price. A sign only: it has no magnitude and it is not a flow measure.";

/** Small secondary fact: the sign of the DEX slope, in words. Never a number, never bullish / bearish. */
function DexSlopeFact({ a }: { a: ModelAudit }) {
  return (
    <span className="text-muted-foreground" title={DEX_SLOPE_TIP} data-testid="text-dex-slope-sign">
      As the price rises, dealers' modelled position: {positionSlopeWords(dexSlopeSignFromAudit(a))}
    </span>
  );
}

/** Where spot sits against the gamma flip, in 1-day expected moves: what picks STRONG or WEAK in the regime bucket. */
function FlipDistanceFact({ a }: { a: ModelAudit }) {
  const d = a.flipDistanceEM;
  const known = d != null && Number.isFinite(d);
  return (
    <span
      title={`The regime reads strong at ${FLIP_DISTANCE_STRONG_EM} or more 1-day expected moves from the turning point and weak when closer or when the distance is not available. The ${FLIP_DISTANCE_STRONG_EM} line is hand-set, not fit to outcomes.`}
      data-testid="text-flip-distance"
    >
      Distance: <span className={known ? "text-amber-400" : "text-muted-foreground"}>{flipDistanceText(d)}</span>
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
  scenarioProb: { bull: number; base: number; bear: number } | null;
  scenarioProbSource?: "risk-neutral-implied" | "hand-set-heuristic" | null;
  /** Why there are no odds, and why there is no expected move; null when there are. */
  oddsNotRead?: string | null;
  moveNotRead?: string | null;
  scenarioProbNote?: string | null;
  /** The option expiry the odds' distribution is for (server/models.ts audit.impliedDistribution). */
  impliedDistribution?: { expiry: string } | null;
  /** P(close <= k) from the distribution the odds above were read from (server/models.ts); null when they are not option-priced. */
  impliedCdfGrid?: { expiry: string | null; points: Array<{ k: number; p: number }> } | null;
  /** Price thresholds the audit odds refer to: bull = close >= bull, bear = close <= bear, base = neither. */
  scenarioTargets?: { bull: number; base: number; bear: number; oneDayEM: number | null; horizonEM?: number; horizonDays?: number } | null;
  expectedMove?: {
    oneSigma: number;
    source: "0dte-straddle" | "implied-atm" | "vix-scaled";
    horizon?: "daily" | "weekly" | "monthly" | "quarterly";
    days?: number;
    expiry?: string | null;
    straddleMid: number | null;
    strike: number | null;
    note: string;
  } | null;
  closeTargets?: {
    bull: { price: number; prob: number | null } | null;
    base: { price: number; prob: number | null } | null;
    bear: { price: number; prob: number | null } | null;
  } | null;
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

export interface ModelHorizon {
  levelSource?: LevelSourceView | null;
  sideSet?: SideSet | null;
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
  /** The view's time steps (server/models.ts): the event band's days when no path is drawn. */
  waypointLabels?: string[];
  /** Levels left out because a figure they need was not read, and why (server/models.ts). */
  levelsNotRead?: string | null;
  paths: ModelPath[];
  audit: ModelAudit;
  vol: { vix: number | null; vixChangePct: number | null; termRatio: number | null; termLabel: string };
  vomma: "elevated" | "normal" | "unavailable";
  hedging?: { net: number; gross: number; chain: string };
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
  /** When the SPY chain behind the walls, the turning point and max pain was read (epoch ms). */
  levelsReadAtMs?: number | null;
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

export interface ModelsResponse {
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
  return low != null && high != null ? `${levelCalcTag("net-zero")} TO ${levelCalcTag("model-time-decay-flip")}` : `${levelCalcTag("net-zero")} (no time-decay flip found)`;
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
      // In the 224 px rail (from 1280 px) a long name and a long value do not share a line: the value goes under the
      // name, at the right, where the name used to be squeezed to four lines of one word (Part W4).
      className={`flex items-baseline justify-between gap-2 border-b border-border/20 py-1 text-[11px] font-mono [break-inside:avoid] xl:flex-wrap xl:gap-y-0 xl:py-0.5 ${
        highlight ? "bg-yellow-400/10" : ""
      }`}
    >
      <span className="uppercase tracking-wider text-muted-foreground">
        <DefineLevel label={label} value={value} sub={sub} color={color} />
        {backtestKind && backtestHorizon && <BacktestBadge horizon={backtestHorizon} kind={backtestKind} />}
      </span>
      <div className="text-right xl:ml-auto">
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

  const odds = viewOdds(a), probs = odds.probs;
  // The sizes that used to sit beside each wall. A level from the shared map comes without one, and none is made up.
  const sizes = wallSizesLine([[callWall, modelLevelTagFor("callWall", horizon.levelSource)], [putWall, modelLevelTagFor("putWall", horizon.levelSource)], [domMag, modelLevelTag("dominantMag")]].flatMap(([l, name]) => (l && typeof l === "object" ? [{ name: String(name), gex: l.gex }] : [])));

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
      <div className="mb-1"><LevelSetChips groups={viewSetGroups(horizon)} replyAtMs={horizon.audit.asOf != null ? horizon.audit.asOf * 1000 : null} expiry={horizon.levelSource?.expiry ?? null} nameOnly testId="models-rail-set-chip" /></div>

      {/* Upside */}
      <RailDivider label="above the price" />
      <RailRow label={modelLevelTagFor("callWall", horizon.levelSource)} value={pFmt(callWall?.price)} sub={distPct(callWall?.price)} color={COLORS.bear} backtestKind="callWall" backtestHorizon={horizon.horizon as BacktestHorizon} />
      {upVomma && <RailRow label={modelLevelTag("upperVomma")} value={pFmt(upVomma?.price)} sub={distPct(upVomma?.price)} color={COLORS.bear} />}
      {/* The first row is this level; a second row at the same price was a duplicate. */}
      {upPivot  && <RailRow label={modelLevelTag("upsidePivot")} value={pFmt(upPivot.price)} sub={distPct(upPivot.price)} color={COLORS.bull} backtestKind="upsidePivot" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {negGamma && <RailRow label={modelLevelTag("negGammaEntry")} value={pFmt(negGamma.price)} sub={distPct(negGamma.price)} color={COLORS.bear} />}
      {vannaFlip && <RailRow label={modelLevelTag("vannaFlip")} value={pFmt(vannaFlip.price)} sub={distPct(vannaFlip.price)} color={COLORS.vanna} />}

      {/* Double Zero Zone */}
      <RailDivider label="where hedging flips" />
      {a.charmZero && <RailRow label={levelCalcTag("model-time-decay-flip")} value={fmtK(a.charmZero)} sub={distPct(a.charmZero)} color={COLORS.charm} />}
      <RailRow label={zoneLabel(dzLow, dzHigh)} value={dzStr} color={COLORS.dz} highlight />
      {zeroGamma && <RailRow label={modelLevelTag("zeroGamma")} value={pFmt(zeroGamma.price)} sub={distPct(zeroGamma.price)} color={COLORS.zeroGamma} backtestKind="zeroGamma" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {charmPocketLow && <RailRow label={levelCalcTag("model-decay-pull")} value={charmPocketStr} color={COLORS.charm} />}
      {domMag && <RailRow label={modelLevelTag("dominantMag")} value={pFmt(domMag.price)} sub={distPct(domMag.price)} color={COLORS.base} backtestKind="dominantMag" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {a.mainPivot && <RailRow label="MAIN PIVOT" value={fmtK(a.mainPivot)} sub={distPct(a.mainPivot)} color={COLORS.amber} />}

      {/* Scenario projections */}
      <RailDivider label={odds.why ? "path ends (odds not read)" : odds.source === "risk-neutral-implied" ? "odds of the close (priced by options)" : "odds of the close (hand-set, not priced)"} />
      {/* One set of odds: each is for the price its path ends at (bull: that price or higher; bear: that price or
          lower; base: between the two). Under bull and bear, the odds of touching that price before the view ends. */}
      <RailRow label={ro.bull.label} value={ro.bull.rangeText} sub={touchOddsText(horizon, "bull")} color={COLORS.bull} />
      <RailRow label={ro.base.label} value={ro.base.rangeText} sub="the base path is drawn flat at the price now" color={COLORS.base} />
      <RailRow label={ro.bear.label} value={ro.bear.rangeText} sub={touchOddsText(horizon, "bear")} color={COLORS.bear} />

      {/* Downside */}
      <RailDivider label="below the price" />
      {dnPivot  && <RailRow label={modelLevelTag("downsidePivot")} value={pFmt(dnPivot.price)} sub={distPct(dnPivot.price)} color={COLORS.pivot} backtestKind="downsidePivot" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {putWall  && <RailRow label={modelLevelTagFor("putWall", horizon.levelSource)} value={pFmt(putWall.price)} sub={distPct(putWall.price)} color={COLORS.callWall} backtestKind="putWall" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {loVomma  && <RailRow label={modelLevelTag("lowerVomma")} value={pFmt(loVomma.price)} sub={distPct(loVomma.price)} color={COLORS.negGamma} />}
      {extVac   && <RailRow label={modelLevelTag("extremeVac")} value={pFmt(extVac.price)} sub={distPct(extVac.price)} color={COLORS.bear} backtestKind="extremeVac" backtestHorizon={horizon.horizon as BacktestHorizon} />}
      {zomma    && <RailRow label={modelLevelTag("zommaBridge")} value={pFmt(zomma.price)} sub={distPct(zomma.price)} color={COLORS.dz} />}
      {byKind("mopexMaxPain") && <RailRow label={modelLevelTag("mopexMaxPain")} value={pFmt(byKind("mopexMaxPain")?.price)} color={COLORS.amber} backtestKind="mopexMaxPain" backtestHorizon={horizon.horizon as BacktestHorizon} />}

      <div className="mt-2 text-[11px] text-muted-foreground leading-tight [column-span:all]">
        Each row's percent says how far it is from the price: plus is above, minus is below.<br />
        {sizes && <span data-testid="models-wall-sizes">{sizes}<br /></span>}
        Above the turning point hedging calms moves; below it hedging adds to them.
      </div>
    </div>
  );
}

// ─── Audit box ────────────────────────────────────────────────────────────────

function AuditBox({ horizon }: { horizon: ModelHorizon }) {
  const a = horizon.audit;
  const spot = horizon.spot, basis = dollarBasis((horizon as any).chainSymbol);
  const odds = viewOdds(a), probs = odds.probs;

  const timeStr = etTime(a.asOf);
  const spotStr = fmtK(spot);

  // Distance to gamma zero in points
  const zg = horizon.levels.find(l => l.kind === "zeroGamma")?.price;
  const zgDist = zg != null ? (zg - spot).toFixed(1) : null;
  const zgDistStr = zgDist != null
    ? `${Math.abs(parseFloat(zgDist))} pt ${parseFloat(zgDist) >= 0 ? "above" : "below"} the price`
    : null;

  // Double zero zone text
  const dzLow  = a.doubleZeroLow;
  const dzHigh = a.doubleZeroHigh;
  const dzStr  = dzLow != null && dzHigh != null
    ? `${fmtK(dzLow)}-${fmtK(dzHigh)}`
    : (zg != null ? `${fmtK(zg)}` : "—");
  // Both bounds are needed to place spot against the zone; with no charm zero there is no zone, and the line
  // used to read as a knife edge whatever the distance to the flip. The gamma sign comes from the audit's zone.
  const zoneSign = hedgingHere(a.gammaZone, spot, zg, horizon.sideSet);
  const aboveDz = dzLow == null || dzHigh == null ? `NO TIME-DECAY FLIP FOUND, so there is no zone to be inside or outside · ${zoneSign}`
    : spot > dzHigh ? `the price is above it · ${zoneSign}`
    : spot < dzLow ? `the price is below it · ${zoneSign}`
    : `the price is inside it · ${zoneSign}`;

  return (
    <div
      className="rounded border border-border/60 bg-black/60 p-2.5 font-mono text-[11px] leading-[1.55] text-muted-foreground"
      data-testid="batcave-audit-box"
    >
      {/* Line 1: live stats */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-bold text-foreground">Price {spotStr}</span>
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
            <span>{modelLevelTag("upsidePivot")}: <span className="text-green-400">{fmtK(horizon.levels.find(l => l.kind === "upsidePivot")!.price)}</span></span>
            <span>|</span>
          </>
        )}
        {horizon.levels.find(l => l.kind === "downsidePivot") && (
          <span>{modelLevelTag("downsidePivot")}: <span className="text-red-400">{fmtK(horizon.levels.find(l => l.kind === "downsidePivot")!.price)}</span></span>
        )}
      </div>

      {/* Line 3: gamma zero + charm zero */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {zg && (
          <>
            <span>
              {modelLevelTag("zeroGamma")}: <span className="text-amber-400">{fmtK(zg)}</span>
              {zgDistStr && <span className="text-muted-foreground"> ({zgDistStr})</span>}
            </span>
            <span>|</span>
          </>
        )}
        {a.charmZero && (
          <span>
            {levelCalcTag("model-time-decay-flip")}: <span className="text-purple-400">{fmtK(a.charmZero)}</span>
          </span>
        )}
      </div>

      {/* Line 4: flip distance + DEX slope sign + Vanna */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <FlipDistanceFact a={a} />
        <span>|</span>
        <span>
          <DexSlopeFact a={a} />
          {a.dfiFlipped && <span className="ml-1 text-yellow-400" title="the price is within 0.3% of the level where the model's time-decay pull changes side">near the time-decay flip</span>}
        </span>
        <span>|</span>
        <span>
          <span title="A model figure from open interest, not a flow measure: how much stock dealers would need to trade.">If implied volatility rises one point, dealers' modelled position changes by</span>{" "}
          <span className={a.vannaM >= 0 ? "text-cyan-400" : "text-red-400"}>
            {signedSize(a.vannaM * 1e6)}
          </span>{basis && ` (${basis})`}
        </span>
      </div>

      {/* Line 5: Gamma at spot */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span>
          {/* One figure, once (it was printed twice under two names). With shared levels the side of the turning
              point is the map's; this is the model's own sum over its window, so it carries no side colour then. */}
          If the price rises 1%, it changes by{" "}
          <span className={horizon.levelSource ? "text-muted-foreground" : a.gexTotal >= 0 ? "text-green-400" : "text-red-400"}>
            {signedSize(a.gexTotal)}
          </span>{" "}({basis ? `${ownCountBasis((horizon as any).chainSymbol, !!horizon.levelSource)}; ` : ""}every expiry in this view)
        </span>
        <span>|</span>
        <span>
          Dealers' modelled position now: <span className="text-cyan-400">{signedDollars(a.dex, "B")}</span>
        </span>
        <span>|</span>
        <span>
          One day passing changes it by <span className="text-cyan-400">{signedDollars(a.charmPerDay, "B")}</span>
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
              <span title="Prices within 3% of the current price where the model's time-decay pull changes side.">Every {levelCalcWord("model-time-decay-flip")}:</span>{" "}
              <span className="text-purple-400">
                {a.charmZeros.map((x) => fmtK(x)).join(" / ")}
              </span>
            </span>
          )}
          {a.charmZeros && a.charmZeros.length > 0 && a.charmTightening && <span>|</span>}
          {a.charmTightening && (
            <span>
              Time-decay pull: <span className={a.charmTightening.label === "DECEL" ? "text-amber-400" : "text-foreground"}>{decaySlopeWords(a.charmTightening.label, a.charmTightening.rate)}</span>
              {a.charmTightening.chopFlag && <span className="ml-1 text-amber-400">· the model marks this as choppy</span>}
            </span>
          )}
        </div>
      )}

      {/* Line 7: Scenario probabilities */}
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-border/30 pt-0.5">
        {probs ? (
          <>
            <span className="text-green-400">Upper {probs.bull}%{a.scenarioTargets ? <span className="text-muted-foreground"> close at {fmtK(a.scenarioTargets.bull)} or above</span> : null}</span>
            <span>·</span>
            <span className="text-cyan-400">Middle {probs.base}%{a.scenarioTargets ? <span className="text-muted-foreground"> between</span> : null}</span>
            <span>·</span>
            <span className="text-red-400">Lower {probs.bear}%{a.scenarioTargets ? <span className="text-muted-foreground"> close at {fmtK(a.scenarioTargets.bear)} or below</span> : null}</span>
            <span className="text-muted-foreground">({scenarioSourceLabel(a.scenarioProbSource)})</span>
          </>
        ) : <span className="text-muted-foreground">Odds not read: {odds.why}</span>}
        {!a.expectedMove && a.moveNotRead && <><span>|</span><span data-testid="models-move-not-read">Expected move not read: {a.moveNotRead}</span></>}
        {a.expectedMove && (
          <>
            <span>|</span>
            <span>
              Expected move to {a.expectedMove.horizon && a.expectedMove.horizon !== "daily" ? `the ${a.expectedMove.horizon} close` : "the close"}: ±{a.expectedMove.oneSigma.toFixed(1)} ({a.expectedMove.source === "0dte-straddle" ? "today's option prices" : a.expectedMove.source === "implied-atm" ? `option prices${a.expectedMove.expiry ? `, ${fullDate(a.expectedMove.expiry)} expiry` : ""}` : a.expectedMove.source === "vix-scaled" ? "the VIX, option prices not read" : "a fixed figure, option prices not read"})
            </span>
          </>
        )}
        <span>|</span>
        <span>Rule of thumb, hand-set: <span className="text-foreground">{modelRulePath(a.path)}</span></span>
        <span>|</span>
        <span>{hedgingHere(a.gammaZone, spot, zg, horizon.sideSet)} (model)</span>
      </div>
      {/* What the odds are, in plain words; the technical note is one tap away (owner, 2026-12-07). */}
      {(() => {
        const note = oddsPlainNote({
          source: odds.source,
          why: odds.why,
          targets: a.scenarioTargets ? { bull: a.scenarioTargets.bull, bear: a.scenarioTargets.bear } : null,
          move: a.expectedMove ?? null,
          technical: [probs ? a.scenarioProbNote : null, a.expectedMove?.note],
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
  const p = h.paths.find((x) => x.kind === kind), probs = viewOdds(h.audit).probs;
  if (!p || !probs || p.probabilitySource !== "risk-neutral-implied") return undefined;
  // The figure is twice the printed close odds, with "about" and the rule named (shared/modelChartWords.ts touchOddsWords).
  return p.pTouch != null ? touchOddsWords(probs[kind]) ?? undefined : p.touchWithheld ? `touch not stated: ${p.touchWithheld}` : undefined;
}

function scenarioSourceLabel(src: ModelAudit["scenarioProbSource"]): string {
  return src === "risk-neutral-implied" ? "priced by options" : "hand-set, not priced";
}

function ScenarioLegend({ horizon }: { horizon: ModelHorizon }) {
  const a = horizon.audit;
  const odds = viewOdds(a), probs = odds.probs;
  const spot = horizon.spot;
  const t = a.scenarioTargets;
  const move = t?.horizonEM ?? a.expectedMove?.oneSigma ?? null;
  // The marked levels past a path's end, nearest first: where the bull and bear paths used to end before 2026-12-07.
  const pastOf = (kind: "bull" | "bear", end: number) => horizon.levels
    .filter((l) => !LEAD_SKIP_KINDS.includes(l.kind) && (kind === "bull" ? l.price > end + 0.5 : l.price < end - 0.5))
    .sort((x, y) => Math.abs(x.price - end) - Math.abs(y.price - end))
    .map((l) => ({ name: modelLevelTag(l.kind, horizon.levelSource), price: l.price }));
  const line = (kind: "bull" | "base" | "bear") => {
    const p = horizon.paths.find((x) => x.kind === kind);
    if (!p) return null;
    return scenarioLine({
      kind, spot, target: p.target, bullEnd: t?.bull ?? null, bearEnd: t?.bear ?? null, move, moveSource: a.expectedMove?.source ?? null,
      horizon: horizon.horizon, pct: probs ? probs[kind] : null, oddsSource: odds.source,
      pTouch: p.pTouch ?? null, touchWithheld: p.touchWithheld ?? null, past: kind === "base" ? [] : pastOf(kind, p.target),
    });
  };
  const bull = line("bull"), base = line("base"), bear = line("bear");

  return (
    <div className="space-y-0.5 border-t border-border/40 pt-2 font-mono text-[11px]">
      <div className="text-[11px] uppercase tracking-widest text-muted-foreground" title={(probs && a.scenarioProbNote) || undefined}>
        Where the three paths end · {probs ? scenarioSourceLabel(a.scenarioProbSource) : "odds not read"}
      </div>
      {/* Each line: where the path ends, the odds of that same price, and the marked levels past it (shared/modelChartWords.ts scenarioLine). */}
      {/* From 1920 px the three paths sit side by side, one column each (they ran as one thin column at the card's left). */}
      <div className="space-y-0.5 wide:grid wide:grid-cols-3 wide:items-start wide:gap-x-6 wide:space-y-0" data-testid="models-scenarios">
        {bull && <div className="text-green-400 3xl:max-w-[66ch]" data-testid="models-scenario-bull">{bull}</div>}
        {base && <div className="text-cyan-400 3xl:max-w-[66ch]" data-testid="models-scenario-base">{base}</div>}
        {bear && <div className="text-red-400 3xl:max-w-[66ch]" data-testid="models-scenario-bear">{bear}</div>}
      </div>
      <details className="pt-1 font-sans text-[11px] normal-case leading-snug tracking-normal text-muted-foreground">
        <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[28px]">What each of the three odds is for</summary>
        <div data-testid="models-one-odds-note">{ONE_ODDS_NOTE}</div>
      </details>
    </div>
  );
}

// ─── MM Probability Matrix — 5×5 regime × zone heatmap ─────────────────────

/** The five price zones, in the view's own level names (a call wall is not called a ceiling: shared/levelPlainName.ts). */
const zoneLabels = (source: ModelHorizon["levelSource"]): Record<MMZone, string> => {
  const up = modelWallWord("callWall", source), down = modelWallWord("putWall", source), turn = levelCalcWord("net-zero");
  return { ABOVE_CALL: `above ${up}`, CW_TO_0G: `${up} to ${turn}`, AT_0G: `at ${turn}`, "0G_TO_PW": `${turn} to ${down}`, BELOW_PW: `below ${down}` };
};
const ACTION_COLOR: Record<DealerAction, string> = {
  defend:     "#22c55e",
  accelerate: "#f59e0b",
  fade:       "#ef4444",
  pin:        "#06b6d4",
  capitulate: "#7f1d1d",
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
  const zoneWords = zoneLabels(horizon.levelSource);

  const byKey = new Map<string, MMCell>();
  for (const c of mm.cells) byKey.set(`${c.regime}:${c.zone}`, c);
  const here = byKey.get(`${mm.currentRegime}:${mm.currentZone}`) ?? null;

  return (
    <div className="mt-3 border-t border-border/40 pt-2">
      <PlainRead read={READ_MM_MATRIX} testId="mm-matrix-plain" className="mb-2" />
      <div className="flex items-baseline justify-between mb-1.5">
        <div className="text-[11px] uppercase tracking-widest text-muted-foreground font-mono">
          Rule-of-thumb table, set by hand
          <div className="mt-0.5 normal-case tracking-normal text-[10px] text-muted-foreground/80" data-testid="mm-matrix-note">
            Not fitted to, or tested against, what happened.
          </div>
        </div>
        <div className="font-mono text-[11px] text-muted-foreground">
          <span className="text-amber-400">Now:</span> {matrixHere(mm.currentRegime, zoneWords[mm.currentZone])}{(mm.currentRegime === "LONG_GAMMA" || mm.currentRegime === "SHORT_GAMMA") && `${horizon.sideSet ? ` (${sideSetWords(horizon.sideSet)})` : ""}; ${flipNear(horizon.spot, horizon.levels.find((l) => l.kind === "zeroGamma")?.price)}`}
        </div>
      </div>

      {/* The read, where the model places the price and the summary line stay in view; the table itself (721 px,
          a hand-set rule-of-thumb grid) opens on request. */}
      <details data-testid="mm-matrix-details">
      <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-mono text-[11px] text-muted-foreground underline underline-offset-2 lg:min-h-[28px]">Show the whole table</summary>
      <div className="hscroll-contain">
        <table className="font-mono text-[11px] border-separate" style={{ borderSpacing: 2 }} data-testid="mm-matrix">
          <thead>
            <tr>
              <th className="p-1 text-left text-muted-foreground font-normal w-20"></th>
              {mm.zones.map((z) => (
                <th key={z} className="p-1 text-center text-muted-foreground font-semibold uppercase tracking-wider">
                  {zoneWords[z]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {mm.regimes.map((r) => (
              <tr key={r}>
                <td className="p-1 text-right text-muted-foreground/80 font-semibold uppercase tracking-wider">
                  {MATRIX_ROW[r].name}
                </td>
                {mm.zones.map((z) => {
                  const c = byKey.get(`${r}:${z}`);
                  if (!c) return <td key={z} />;
                  const isCurrent = r === mm.currentRegime && z === mm.currentZone;
                  return (
                    <td key={z} className="p-0" style={{ width: 132 }}>
                      <UITooltip>
                        <TooltipTrigger asChild>
                          <div
                            className={`relative rounded px-1.5 py-1 cursor-help border ${isCurrent ? "ring-2 ring-amber-400 border-amber-400/80" : "border-border/30"}`}
                            style={{ background: cellBg(c) }}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold" style={{ color: ACTION_COLOR[c.action] }}>
                                {MATRIX_ACTION[c.action]}
                              </span>
                              <span className="text-foreground/80 text-[11px]">{c.magnitude != null ? `±${c.magnitude}` : "—"}</span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1 text-[11px]">
                              <span className="text-green-300">up {c.pUp}</span>
                              <span className="text-cyan-300">near {c.pPin}</span>
                              <span className="text-red-300">down {c.pDown}</span>
                            </div>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="font-mono text-[11px] max-w-xs">
                          <div className="font-semibold mb-1">{MATRIX_ROW[r].name}, price {zoneWords[z]}</div>
                          <div>Hedging: <span style={{ color: ACTION_COLOR[c.action] }}>{MATRIX_ACTION[c.action]}</span></div>
                          <div>{MATRIX_ROW[r].means}</div>
                          <div>Hand-set weights, out of 100: up {c.pUp}, near this price {c.pPin}, down {c.pDown}</div>
                          <div>Typical move by the model: {c.magnitude != null ? `±${c.magnitude} points` : "not worked out, VIX not read"}</div>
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
        {here && <div className="text-foreground/90" data-testid="mm-matrix-summary">{matrixSummary(here)}</div>}
      </div>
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
  const cdf = viewOdds(a).source === "risk-neutral-implied" ? a.impliedCdfGrid?.points ?? null : null;
  return { view, nowMs, todayIso: etDate(nowMs), segments, ranges, envelopes, past, turns, cdf, notes, merged };
}

function ModelChart({ horizon, lead, all, fractal, touches }: { horizon: ModelHorizon; lead?: LeadForChart | null; all?: Partial<Record<Horizon, ModelHorizon | null>>; fractal?: FractalReply | null; touches?: RecentTouch[] | null }) {
  const a = horizon.audit;
  const odds = viewOdds(a);
  // The move band is one expected move of THIS view either side of the price: the same figure the
  // BULL / BASE / BEAR targets are built from (server/models.ts scenarioTargets).
  const move = a.scenarioTargets?.horizonEM ?? a.expectedMove?.oneSigma ?? null;
  // One clock per render of the chart; the chart re-renders when the model or the fractal reply changes.
  const nowMs = useMemo(() => Date.now(), [horizon, fractal, all]);
  const extra = useMemo(() => extraLevelsFor(horizon.horizon, fractal, nowMs), [horizon.horizon, fractal, nowMs]);
  const fr = useMemo(() => buildFractal(horizon.horizon, horizon, all ?? { [horizon.horizon]: horizon }, fractal, touches ?? null, nowMs, horizon.levelsNotRead ? [...extra.notes, horizon.levelsNotRead] : extra.notes), [horizon, all, fractal, touches, nowMs, extra.notes]);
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
        oddsExpiry={odds.source === "risk-neutral-implied" ? a.impliedCdfGrid?.expiry ?? a.impliedDistribution?.expiry ?? null : null}
        viewEnd={horizon.targetIso ?? null}
        odds={odds.probs}
        oddsWhy={odds.why}
        moveWhy={a.moveNotRead ?? null}
        oddsSource={odds.source ?? "hand-set-heuristic"}
        nearestKind={lead ? lead.nearestKind : undefined}
        livePrice={lead?.price ?? null}
        livePriceAtMs={lead?.atMs ?? null}
        modelAtMs={a.asOf * 1000}
        levelColor={levelColor}
        levelSource={horizon.levelSource ?? null}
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
    // With no path drawn (the expected move was not read) the days come from the view's own time steps.
    const longest = horizon.paths.length ? horizon.paths.reduce((a, b) => a.waypoints.length >= b.waypoints.length ? a : b) : { waypoints: (horizon.waypointLabels ?? []).map((label) => ({ label })) };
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
      <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-border/30 px-2 py-1">
        <div className="flex flex-wrap items-center gap-x-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
          <span className="inline-block h-1 w-1 rounded-full bg-amber-400" />
          <span>Catalysts · Week</span>
          {data && <span className="whitespace-nowrap text-muted-foreground">{data.weekLabel}</span>}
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
  const chipOdds = (kind: "bull" | "base" | "bear") => closeOdds(kind, viewOdds(horizon.audit).probs, horizon.audit.scenarioTargets).chip;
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
  const push = (kind: string, name: string, color: string) => {
    const lv = byKind(kind);
    if (!lv) return;
    rows.push({ kind, name, price: lv.price, color });
  };

  // Include all key reference levels — directional pivots, walls, vol-structure anchors.
  // Zero gamma & call/put walls are added so traders see the full picture without
  // having to cross-reference the chart.
  push("t2Up", modelLevelTag("t2Up"), "#ef4444");
  push("t1Up", modelLevelTag("t1Up"), "#f87171");
  push("callWall", modelLevelTagFor("callWall", horizon.levelSource), "#dc2626");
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
  push("putWall", modelLevelTagFor("putWall", horizon.levelSource), "#16a34a");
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
    ? { text: `Calmer side · model: ${hedgingHere("y+", horizon.spot, zgPrice, horizon.sideSet)}`, color: "text-emerald-400", dot: "bg-emerald-400" }
    : a.gammaZone === "y-"
    ? { text: `Bigger-swing side · model: ${hedgingHere("y-", horizon.spot, zgPrice, horizon.sideSet)}`, color: "text-rose-400", dot: "bg-rose-400" }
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
        <summary className="cursor-pointer text-[11px] uppercase tracking-widest text-muted-foreground font-mono max-lg:-my-[14px] max-lg:py-[14px]">What the lines mean</summary>
        <dl className="mt-1.5 grid gap-x-4 gap-y-1 text-[12px] sm:grid-cols-2">
          {rows.slice().sort((a, b) => b.price - a.price).map((r) => (
            <div key={`${r.kind}-${r.price}`} className="flex gap-1.5 leading-snug">
              <span className="mt-1 inline-block h-1.5 w-1.5 flex-none rounded-full" style={{ background: r.color }} />
              <span><dt className="inline font-semibold text-foreground">{r.name} {fmtK(r.price)}.</dt>{" "}<dd className="inline text-muted-foreground">{modelLevelMeans(r.kind, horizon.levelSource) ?? fractalMeans(r.kind) ?? ""}</dd></span>
            </div>
          ))}
        </dl>
      </details>

      {/* Vol structure quick-read — 3 bands */}
      <div className="flex flex-wrap items-center gap-1.5 rounded border border-border/30 bg-muted/10 px-2 py-1 font-mono text-[11px]">
        <span className="uppercase tracking-widest text-muted-foreground">Three zones</span>
        <span className="text-border/60">|</span>
        <span className="text-rose-400">
          Above the {modelWallWord("callWall", horizon.levelSource)} {callWallPrice ? `≥ ${fmtK(callWallPrice)}` : "—"}
        </span>
        <span className="text-border/60">·</span>
        <span className="text-amber-400">
          {betweenWords(modelWallWord("putWall", horizon.levelSource), modelWallWord("callWall", horizon.levelSource))} {zgPrice && callWallPrice && putWallPrice
            ? `${fmtK(putWallPrice)}–${fmtK(callWallPrice)} (turning point ${fmtK(zgPrice)})`
            : "—"}
        </span>
        <span className="text-border/60">·</span>
        <span className="text-emerald-400">
          Below the {modelWallWord("putWall", horizon.levelSource)} {putWallPrice ? `≤ ${fmtK(putWallPrice)}` : "—"}
        </span>
      </div>
      {above.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="font-mono text-[11px] uppercase tracking-wider text-red-400/70 w-16">Above ↑</span>
          {above.map((r) => <Chip key={`a-${r.name}-${r.price}`} r={r} />)}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <span className="font-mono text-[11px] uppercase tracking-wider text-amber-400/80 w-16">Now</span>
        <div className="inline-flex items-center gap-1.5 rounded border border-amber-500/60 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[11px]">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
          <span className="font-bold text-amber-300">Price {fmtK(spot)}</span>
        </div>
        {a.charmZero != null && (
          <div className="inline-flex items-center gap-1.5 rounded border border-purple-500/40 bg-purple-500/5 px-1.5 py-0.5 font-mono text-[11px]">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-purple-400" />
            <span className="text-purple-300/80 tracking-wide">{levelCalcName("model-time-decay-flip")}</span>
            <span className="font-semibold text-purple-200">{fmtK(a.charmZero)}</span>
            <span className="text-purple-400/60">{distPct(a.charmZero)}</span>
          </div>
        )}
        {/* Any other price where the time-decay pull changes side; the first one is the chip above. */}
        {(a.charmZeros ?? []).filter((cz) => a.charmZero == null || Math.abs(cz - a.charmZero) > 0.5).map((cz, i) => (
          <div key={`cz-${i}`} className="inline-flex items-center gap-1.5 rounded border border-purple-500/30 bg-purple-500/5 px-1.5 py-0.5 font-mono text-[11px]">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-purple-400/70" />
            <span className="text-purple-300/70 tracking-wide">Another {levelCalcWord("model-time-decay-flip")}</span>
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
              <span className="uppercase tracking-wide" style={{ color: COLORS.bull }}>Upper</span>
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
              <span className="uppercase tracking-wide" style={{ color: COLORS.bear }}>Lower</span>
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

// The tape's read, the views that draw it and the freshest price moved to models/modelsData.tsx (HMDI-3 part 3), so the
// lead banner card and this chart share the one query key.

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
                <Label value={`${modelLevelTag("callWall", horizon.levelSource)} ${fmtK(cw)}${cwOwn ? ` · ${MODEL_OWN_MARK}` : ""}`} position="right" offset={4} dy={tapeNudge.cw * 11} fill={COLORS.callWall} fontSize={10} fontWeight={600} style={{ fontFamily: "var(--font-mono)" }} />
              </ReferenceLine>
            )}
            {zg != null && (
              <ReferenceLine y={zg} stroke={COLORS.zeroGamma} strokeDasharray="4 3" strokeOpacity={0.55} strokeWidth={1}>
                <Label value={`${modelLevelTag("zeroGamma")} ${fmtK(zg)}`} position="right" offset={4} dy={tapeNudge.zg * 11} fill={COLORS.zeroGamma} fontSize={10} fontWeight={600} style={{ fontFamily: "var(--font-mono)" }} />
              </ReferenceLine>
            )}
            {dm != null && dm !== cw && dm !== pw && (
              <ReferenceLine y={dm} stroke="#14b8a6" strokeDasharray="4 3" strokeOpacity={0.45} strokeWidth={1}>
                <Label value={`${modelLevelTag("dominantMag")} ${fmtK(dm)}`} position="right" offset={4} dy={tapeNudge.dm * 11} fill="#14b8a6" fontSize={10} fontWeight={600} style={{ fontFamily: "var(--font-mono)" }} />
              </ReferenceLine>
            )}
            {pw != null && (
              <ReferenceLine y={pw} stroke={COLORS.putWall} strokeDasharray="4 3" strokeOpacity={0.55} strokeWidth={1}>
                <Label value={`${modelLevelTag("putWall", horizon.levelSource)} ${fmtK(pw)}${pwOwn ? ` · ${MODEL_OWN_MARK}` : ""}`} position="right" offset={4} dy={tapeNudge.pw * 11} fill={COLORS.putWall} fontSize={10} fontWeight={600} style={{ fontFamily: "var(--font-mono)" }} />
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
  const record = useWeeksRecord(symbol);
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

  const TooltipFmt = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const row = payload[0]?.payload;
    if (!row) return null;
    return (
      <div className="rounded border border-amber-500/40 bg-black/95 px-3 py-2 font-mono text-[11px] shadow-lg">
        <div className="font-bold text-amber-400 mb-1">{row.sigma > 0 ? `Week ${String(label).replace(/\D/g, "")}` : "Now"} · <span className="text-muted-foreground">{/^\d{4}-/.test(row.date) ? fullDate(row.date) : row.date}</span></div>
        <div className="text-yellow-400">{WEEKS_LINES.upper} {fmtPrice(row.bull)}</div>
        <div className="text-foreground">{WEEKS_LINES.middle} {fmtPrice(row.base)}</div>
        <div className="text-red-400">{WEEKS_LINES.lower} {fmtPrice(row.bear)}</div>
        {row.sigma > 0 && (
          <div className="mt-1 text-[11px] text-muted-foreground">
            One typical move by then: ±{fmtPrice(row.sigma)}
          </div>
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
      <h3 className="text-[14px] font-semibold text-foreground">Thirteen weeks ahead, week by week</h3>
      <p className="mb-2 mt-1 max-w-[66ch] text-[13px] leading-snug text-muted-foreground" data-testid="weekly-trajectory-means">{weeksMeans(traj.sigmaSource)}</p>

      <div className="h-[280px] w-full" data-testid="weekly-trajectory-chart">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 16, bottom: 10, left: 10 }}>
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
              />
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
              name={WEEKS_LINES.upper}
              stroke="#facc15"
              strokeWidth={2}
              dot={{ r: 2.5, fill: "#facc15" }}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="base"
              name={WEEKS_LINES.middle}
              stroke="#f1f5f9"
              strokeWidth={2.5}
              dot={{ r: 3, fill: "#f1f5f9" }}
              activeDot={{ r: 4.5 }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="scenario"
              name={WEEKS_LINES.tilt}
              stroke="#22d3ee"
              strokeWidth={1}
              strokeDasharray="4 3"
              dot={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="bear"
              name={WEEKS_LINES.lower}
              stroke="#ef4444"
              strokeWidth={2}
              dot={{ r: 2.5, fill: "#ef4444" }}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />

            <Legend
              wrapperStyle={{ fontSize: 11 }}
              iconSize={8}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* The dashed lines by name, colour and price: at the chart's edge the names were cut and ran into each other. */}
      {visibleAnchors.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px]" data-testid="weekly-trajectory-levels">
          {visibleAnchors.map((x) => (
            <span key={x.kind} className="inline-flex items-center gap-1.5"><span aria-hidden="true" style={{ color: anchorColor(x.kind) }}>- -</span><span style={{ color: anchorColor(x.kind) }}>{x.label}</span> <span className="tabular-nums text-foreground">{fmtPrice(x.level)}</span></span>
          ))}
          <LevelSetChip set="month45" from="SPY" takenAtMs={traj.levelsReadAtMs ?? null} replyAtMs={traj.asOf < 1e12 ? traj.asOf * 1000 : traj.asOf} note={EXPIRY_PAIN_NOTE} className="font-sans" testId="weekly-trajectory-set-chip" />
        </div>
      )}

      {/* The last week's three prices on the face; how the band and the tilt are made, one tap away (R-M7). */}
      <div className="mt-3 rounded-lg border border-border/40 bg-black/40 p-3" data-testid="weekly-trajectory-end">
        <div className="text-[12px] text-muted-foreground">By {traj.weeks[12]?.weekEndDate ? fullDate(traj.weeks[12].weekEndDate) : "the last week"}</div>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {([[WEEKS_LINES.lower, traj.endpoint.bear, "text-red-400"], ["Today's price", traj.endpoint.base, "text-foreground"], [WEEKS_LINES.upper, traj.endpoint.bull, "text-yellow-400"]] as const).map(([name, v, ink]) => (
            <div key={name} className="min-w-0"><div className="text-[11px] text-muted-foreground">{name}</div><div className={`font-mono text-[15px] font-semibold tabular-nums ${ink}`}>{fmtPrice(v)}</div></div>
          ))}
        </div>
      </div>
      <details className="mt-2 text-[12px] text-muted-foreground" data-testid="weekly-trajectory-details">
        <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline-offset-2 hover:underline lg:min-h-[28px]">Details · {weeksSource(traj.sigmaSource)}</summary>
        <ul className="max-w-[72ch] space-y-1 pb-1">
          {weeksDetails({
            sigmaSource: traj.sigmaSource, oneMove: (traj.weeks[12]?.sigmaCum ?? traj.weeks[12]?.sigmaWeek) != null ? fmtPrice(traj.weeks[12]?.sigmaCum ?? traj.weeks[12]?.sigmaWeek) : null,
            inner: traj.weeks[12]?.q10 != null && traj.weeks[12]?.q90 != null ? [fmtPrice(traj.weeks[12].q10), fmtPrice(traj.weeks[12].q90)] : null,
            tiltYear: traj.drivers.annualizedDrift, eventWeeks: traj.drivers.eventWeeks ?? null, realized: traj.inputs.realizedVol20d ?? null,
            vix: traj.inputs.vix ?? null, vix9d: traj.inputs.vix9d ?? null, vix3m: traj.inputs.vix3m ?? null, skew: traj.inputs.skew ?? null,
            tilts: { score: traj.drivers.compositeTilt, hedging: traj.drivers.gexTilt, vixTerm: traj.drivers.vixTermTilt, skew: traj.drivers.skewTilt ?? null, total: traj.drivers.totalDriftPerWeek },
          }).map((l) => <li key={l}>{l}</li>)}
          {record.map((l) => <li key={l} data-testid="weekly-trajectory-record">{l}</li>)}
        </ul>
        {/* The server's own method statement (server/quarterlyTrajectory.ts), for a specialist. */}
        <details data-testid="quarterly-methodology"><summary className="inline-flex min-h-[44px] cursor-pointer items-center underline-offset-2 hover:underline lg:min-h-[24px]">The method in a specialist's words</summary><p className="font-mono text-[11px]">{traj.methodology ?? "Method not stated by the server."}</p></details>
      </details>
    </div>
  );
}

const listWords = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The view's levels by the set each was read from: the Signals map's (or the re-read's) time for its levels, the view's own chain time for its own count. */
export const viewSetGroups = (h: ModelHorizon) => modelSetGroups(h.horizon, ["callWall", "putWall", "zeroGamma"].filter((k) => h.levels.some((l) => l.kind === k)), h.levelSource, { sharedAtMs: h.levelSource?.readAtMs ?? null, ownAtMs: ((h as any).chainAsOfMs as number | null | undefined) ?? null }, true);

/** One sentence on where ceiling, floor and turning point come from (server/sharedLevels.ts). */
/** The level source in a few words with its read time ("Levels: the Signals map of today's expiry, read 3:10 PM ET"). */
export function levelSourceSummary(ls: LevelSourceView): string {
  if (ls.openingLine) return "Levels: the 0DTE opening re-read";
  const at = ls.readAtMs != null ? `, read ${etDayTimeLabel(ls.readAtMs)}` : "";
  if (!ls.shared.length) return `Levels: this model's own count${at}`;
  return `Levels: the Signals map of ${ls.view === "today" ? "today's" : "this week's"} expiry${at}`;
}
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
  // In its place the row carries the count's own name, "call wall" or "put wall" (shared/modelLevelWords.ts).
  const tagged = tags.length ? ` The ${listWords(tags.map((x) => modelWallWord(x === "ceiling" ? "callWall" : "putWall", ls)))} ${tags.length > 1 ? "are" : "is"} tagged "${MODEL_OWN_TAG}" where ${tags.length > 1 ? "they are" : "it is"} listed.` : "";
  if (!ls.shared.length) return `The Signals card reads no ceiling, floor or turning point for ${ls.view === "today" ? (forToday ? "today" : "the next session") : "this week"}${exp} right now, so the ones here are this model's own, from ${modelOwnWindowWords(ls.view)}.${tagged}`;
  const own = ls.own.length ? ` The Signals card reads no ${listWords(ls.own).replace(" and ", " or ")} right now; ${ls.own.length > 1 ? "those" : "the one"} shown here ${ls.own.length > 1 ? "are" : "is"} this model's own, from ${modelOwnWindowWords(ls.view)}.${tagged}` : "";
  return `The ${listWords(ls.shared)} here ${ls.shared.length > 1 ? "are" : "is"} the ${view} level${ls.shared.length > 1 ? "s" : ""} the Signals card shows${exp}.${own}${read} Every other level on this tab is this model's own.`;
}

/**
 * The board's cards handed to the model view (WeekFrame): the strip under the chart, the column beside it. `board` is
 * the view they belong to: the Week view keeps its own element names (models-week-*); the 0DTE, Month and 3 Months
 * boards use models-board-* (shared/horizonBoard.ts).
 */
const WeekSlots = createContext<{ below: ReactNode; aside: ReactNode; board?: Horizon } | null>(null);

/** The chart card's title: which horizon is drawn, with its real end date ("Model chart: Week to Fri Dec 18, 2026"). */
export function chartTitleOf(view: Horizon, targetIso: string | null | undefined, years: boolean, nowMs: number): string {
  if (years) return "Model chart: Years, daily closes on a log scale";
  if (!targetIso) return `Model chart: ${view === "daily" ? "0DTE" : view === "weekly" ? "Week" : view === "monthly" ? "Month" : "3 Months"}`;
  const seg = view === "daily" ? "day" : view === "weekly" ? "week" : view === "monthly" ? "month" : "quarter";
  const end = seg === "day" ? daySession(targetIso, nowMs) : tradingOnOrBefore(targetIso);
  const tag = horizonTag(seg, end, etDate(nowMs));
  // "Today" carries its date and year in the title (the envelope tag on the chart says "Today").
  return `Model chart: ${tag === "Today" ? `Today, ${tagDay(end)}` : tag}${view === "daily" ? " (0DTE)" : ""}`;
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
  const odds = viewOdds(a), probs = odds.probs;
  const decayChange = decayChangeLine(a.termStructureDoD?.charmNow, a.termStructureDoD?.charmPrev, (horizon as any).chainSymbol);

  // The week board's slots (WeekFrame): on the Week view the side cards sit beside the chart block from 1024 px and the
  // VIX strip under it; the header and the audit above, and the level strips and the rail below, keep the full width.
  // With no slots (every other view, and any card drawn off the Models tab) the model is laid out as it always was.
  const slots = useContext(WeekSlots);
  // A phone draws the chart first and the build's own lines under it (owner, December 28, 2026).
  const phone = usePhone(), customizing = useContext(PhoneEditing), boardFault = useBoardFault();
  const notRead = horizon.levelsNotRead && (
          <details className="px-1 text-[13px] text-amber-300 max-sm:relative max-sm:z-10 max-sm:-mb-3 max-sm:-mt-2 max-sm:px-0" data-testid="models-levels-not-read">
            <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline-offset-2 hover:underline lg:min-h-[24px]">Some levels not read</summary>
            <p className="text-muted-foreground">{horizon.levelsNotRead}</p>
          </details>
  );
  const plain = (
        <PlainRead testId="models-model-plain" read={readModel({
          spot: horizon.spot, gammaZone: a.gammaZone, set: sideSetWords(horizon.sideSet),
          zeroGamma: horizon.levels.find((l) => l.kind === "zeroGamma")?.price,
          callWall: horizon.levels.find((l) => l.kind === "callWall")?.price,
          putWall: horizon.levels.find((l) => l.kind === "putWall")?.price,
          net: horizon.hedging ? `The ${hedgingSizeLine(horizon.hedging, !!horizon.levelSource)}` : null,
        })} />
  );
  const readLines = (
    <>
      {/* ── Top header strip ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-black/70 px-3 py-2 font-mono text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <BatmanLogo className="h-5 w-10 text-amber-500 max-sm:hidden" />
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
          <span className="text-foreground font-bold">Price {fmtK(horizon.spot)}</span>
          <span className="text-border">|</span>
          <DataAgeChip asOfMs={(horizon as any).chainAsOfMs ?? null} stale={(horizon as any).chainStale ?? null} lastSession={(horizon as any).chainLastSession ?? null} maxAgeMs={session === "live" ? ((horizon as any).chainMaxAgeMs ?? null) : null} label={`${(horizon as any).chainSymbol ?? "chain"} chain`} />
        </div>
      </div>

      {/* the model box and the VIX strip, answer first (shared/plainReads.ts) */}
      <div className="space-y-1 border-b border-border/30 px-2 py-1.5">
        {!phone && plain}
        {!phone && notRead}
        {/* Which set the levels above and below the price belong to, and when it was read (R-X1). */}
        <div className="px-1" data-testid="models-view-set"><LevelSetChips groups={viewSetGroups(horizon)} replyAtMs={horizon.audit.asOf != null ? horizon.audit.asOf * 1000 : null} state={(horizon as any).chainLastSession ? "last_session" : (horizon as any).chainStale ? "stale" : "ok"} expiry={horizon.levelSource?.expiry ?? null} testId="models-view-set-chip" /></div>
        {horizon.levelSource && (
            // Owner review, Sunday, December 20, 2026 (R-X3, R-S2): the method note behind one tap, its set and read time
            // on the line itself.
            <details className="px-1 text-[11px] text-muted-foreground" data-testid="models-level-source-details">
              <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline-offset-2 hover:underline lg:min-h-[24px]" data-testid="models-level-source-summary">{levelSourceSummary(horizon.levelSource)}</summary>
              <p data-testid="models-level-source">{levelSourceLine(horizon.levelSource)}</p>
            </details>
        )}
      </div>

    </>
  );
  // On a phone the plain read, then one line for where the levels came from and when: it opens the build's strip, the set
  // chips and the method. A chain that is stale or of the last session is said on the line itself.
  const chain = (horizon as any).chainSymbol ?? "chain", chainStale = (horizon as any).chainStale === true, chainLast = (horizon as any).chainLastSession === true;
  const head = !phone ? readLines : (
    <>
      <div className="px-3 pb-2">{plain}</div>
      <details className="group/read border-t border-border/30" data-phone-fold="read" data-testid="models-read-line">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-3 text-[12px] text-muted-foreground [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">{stale ? "Stored build" : "Model read"} {timeStr} ET <span className={chainStale || chainLast ? "text-amber-300" : ""}>· {chain} chain{chainStale ? " stale" : chainLast ? " of the last session" : ""}</span> · level sets</span>
          <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open/read:rotate-180" aria-hidden="true" />
        </summary>
        {readLines}
      </details>
    </>
  );
  // Copy image leaves the audit's written-out working out of the view's picture (data-bc-image-skip): its levels are
  // the chart's labelled lines, and the picture then reaches the chart within its height.
  const audit = (
          <div className="border-b border-border/30 p-3" data-bc-image-skip="">
            <AuditBox horizon={horizon} />
          </div>
  );
  // The figures behind the view that repeat a level, an odds figure or a chart already on the tab (R-M2, R-M7): folded.
  const strips = (
    <>
      <div className="px-2 py-1.5"><PlainRead testId="models-vix-plain" read={readVixTerm(horizon.vol.vix, horizon.vol.termRatio)} /></div>
      {/* ── VIX + confidence strip ── */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border/30 bg-black/40 px-3 py-1 font-mono text-[11px] text-muted-foreground">
        <span>VIX {horizon.vol.vix?.toFixed(2) ?? "—"} {fmtPct(horizon.vol.vixChangePct)}</span>
        <span>·</span>
        <span>{vixTermWords(horizon.vol.termRatio)}</span>
        {horizon.vomma === "elevated" && (
          <><span>·</span><span className="text-amber-400">volatility is high (VIX above 20)</span></>
        )}
        {horizon.vomma === "unavailable" && (
          <><span>·</span><span>VIX not read, so no word on volatility</span></>
        )}
        <span>·</span>
        <span data-testid="models-hedging-size">{hedgingSizeLine(horizon.hedging, !!horizon.levelSource)}</span>
        <span>·</span>
        <span title={ONE_ODDS_NOTE} data-testid="models-headline-odds">{oddsTriple(odds)}{probs && a.scenarioTargets ? " · one expected move either way" : ""}</span>
      </div>

      {/* When the build was worked out, its open interest and weighting, and what moved since the last session. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/30 bg-black/50 px-3 py-1 text-[11px]" data-testid="recal-dod-strip">
        {a.lastRecal && <span className="text-muted-foreground">Worked out at <span className="text-foreground">{etTime(a.lastRecal.at)} ET</span></span>}
          <span className="text-border">|</span>
          <GammaBasisStamp oiBasis={(horizon as any).oiBasis ?? null} weighting={(horizon as any).weighting ?? null} testId="models-gamma-basis" />
          <span className="text-border">|</span>
          {(horizon as any).chainReach && <span className="text-amber-300" data-testid="models-chain-reach">Every expiry's strikes were read to {((horizon as any).chainReach.belowPct * 100).toFixed(0)}% below and {((horizon as any).chainReach.abovePct * 100).toFixed(0)}% above the price; a level further out is not seen.</span>}
        {a.termStructureDoD && (
          <span className="text-muted-foreground">
            <span title="The VIX turned into a one-day move, in percent; not read from an option chain">One-day move from the VIX:</span> <span className="text-foreground">{a.termStructureDoD.iv1d != null ? `${a.termStructureDoD.iv1d.toFixed(2)}%` : "not read"}</span>
            {sinceLastSessionWords(a.termStructureDoD.label) && <> · since the last session: <span className="text-foreground">{sinceLastSessionWords(a.termStructureDoD.label)}</span></>}
            {decayChange && <> · since the last session: <span className="text-foreground" data-testid="models-decay-change">{decayChange}</span></>}
          </span>
        )}
      </div>

      {/* ── Schwab intraday tape (SPX only, daily/weekly views) ── */}
      {/* One chart per view (owner review, Sunday, December 20, 2026, R-M2): the 5-minute tape repeated the model chart
          with other levels, so it is one tap away. */}
      {tapeShown(horizon.horizon, symbol) && (
        <details className="border-t border-border/30 px-3 py-1 text-[11px] text-muted-foreground" data-testid="models-intraday-details">
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center lg:min-h-[24px]">SPX 5-minute tape (the model chart below is this view's chart)</summary>
          <SpxIntradayChart symbol={symbol} horizon={horizon} />
        </details>
      )}

    </>
  );
  const chartTitle = chartTitleOf(horizon.horizon, horizon.targetIso ?? null, years, a.asOf * 1000);
  const chartTop = (
    <>
              <h3 className="mb-2 text-[14px] font-semibold leading-snug text-foreground max-sm:mb-0" data-testid="models-chart-title" data-view={years ? "years" : horizon.horizon}>{chartTitle}</h3>
              {phone && notRead}
              {!phone && horizon.horizon === "weekly" && !years && <EventBand horizon={horizon} />}
              {years
                ? <ErrorBoundary label="Years chart"><ModelYearsChart symbol={symbol} label={symbol === "^GSPC" ? "SPX" : "SPY"} /><p className="mt-2 text-[12px] text-muted-foreground" data-testid="models-years-below">Below: the 3-month model, its levels and odds.</p></ErrorBoundary>
                : <ModelChart horizon={horizon} lead={lead} all={all} fractal={fractal} touches={touches} />}
              {phone && horizon.horizon === "weekly" && !years && <PhoneFold id="events" className="mt-2" forceOpen={customizing} title="The week's events" hint="Each day's releases, with their source">{<EventBand horizon={horizon} />}</PhoneFold>}
    </>
  );
  /**
   * Everything below the chart that says a level, an odds figure or a method again (owner review of December 20, 2026,
   * R-M2 and R-M7): the VIX strip, the audit, the level ladder, the scenario lines, the rule-of-thumb table and the rail.
   * One tap, closed at first; it stays in the page, so the tab's checks and Copy for AI read it as before.
   */
  const working = (
    <details data-testid="models-working" data-bc-image-skip="">
      <summary className="flex min-h-[44px] cursor-pointer items-center px-3 text-[13px] text-foreground/90 underline-offset-2 hover:underline" data-testid="models-working-toggle">Every level, the odds and how they are worked out</summary>
      {strips}
      {audit}
      <div className="flex flex-col gap-0 xl:flex-row">
        <div className="min-w-0 flex-1 overflow-hidden p-3">{chartRest()}</div>
        <RightRail horizon={horizon} />
      </div>
    </details>
  );
  function chartRest() { return (
    <>
              <LevelDerivationPanel
                readTimes={{ chain: (horizon as any).chainAsOfMs ?? a.asOf * 1000, daily: fractal?.daily.asOfMs ?? null, areas: fractal?.areas.asOfMs ?? null, terms: fractal?.terms.asOfMs ?? null }}
                areaRecord={fractal?.areas.record ?? null}
                areaFrom={fractal?.areas.state === "ok" && fractal.areas.conversion ? `On the SPX view: ${fractal.areas.conversion}` : null}
              />
              <LevelsStrip horizon={horizon} extra={extraNow} />
              <ScenarioLegend horizon={horizon} />
              <MMMatrixHeatmap horizon={horizon} />
    </>
  ); }
  return (
    <div
      className="overflow-hidden rounded-lg border border-border bg-[#030712] text-foreground"
      data-testid="batcave-model-view"
    >
      {slots ? (
        <>
          {!phone && head}
          {/* The Week view keeps its own element names; the 0DTE, Month and 3 Months boards use models-board-*. */}
          {/* The week board around the model's chart: the side cards beside the chart block from 1024 px, under it on
              a phone. The two columns end where the taller of them ends (the chart block and the side cards are about
              as tall), so nothing below is narrowed beside empty space. */}
          {(slots.board ?? "weekly") === "weekly" ? (
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px]" data-testid="models-week-top">
            <div className="min-w-0 p-3" data-week-col="main">{chartTop}</div>
            {phone && head}
            <div className="min-w-0 space-y-3 border-t border-border/30 p-3 lg:border-l lg:border-t-0" data-week-col="side"><PhoneFold id="board" warn={boardFault} forceOpen={customizing} title="The week in figures" hint="Trend, levels and odds, range, expiries, day odds and the VIX">{slots.aside}{phone && <div className="space-y-3" data-testid="models-week-below">{slots.below}</div>}</PhoneFold></div>
          </div>
          ) : (
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_1fr]" data-testid="models-board-top" data-board={slots.board}>
            {/* The strip (VIX1D, the VIX or the years context) sits under the chart in its own column from 1024 px, and the side
                cards run past both: with the chart's notes folded the chart alone ended 200 to 430 px above them. On a phone it
                follows the side cards. */}
            <div className="min-w-0 p-3" data-board-col="main">{chartTop}</div>
            {phone && head}
            <div className="min-w-0 space-y-3 border-t border-border/30 p-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-l lg:border-t-0" data-board-col="side"><PhoneFold id="board" warn={boardFault} forceOpen={customizing} title={slots.board === "daily" ? "Today in figures" : slots.board === "monthly" ? "The month in figures" : "The 3 months in figures"} hint="Trend, levels and odds, range, expiries, events and the VIX">{slots.aside}{phone && <div className="space-y-3" data-testid="models-board-below">{slots.below}</div>}</PhoneFold></div>
            {!phone && <div className="min-w-0 space-y-3 border-t border-border/30 p-3 lg:col-start-1 lg:row-start-2" data-testid="models-board-below">{slots.below}</div>}
          </div>
          )}
          {/* The week's strip under the chart (the VIX), full width. */}
          {!phone && (slots.board ?? "weekly") === "weekly" && <div className="space-y-3 border-t border-border/30 p-3" data-testid="models-week-below">{slots.below}</div>}
          {/* The model's lower sections, full width again. */}
          <div className="border-t border-border/30" data-testid={(slots.board ?? "weekly") === "weekly" ? "models-week-rest" : "models-board-rest"}>{working}</div>
        </>
      ) : (
        <>
      {!phone && head}
      <div className="min-w-0 p-3">{chartTop}</div>
      {phone && head}
      <div className="border-t border-border/30">{working}</div>
        </>
      )}

      {/* ── 13-Week Trajectory (quarterly horizon only) ── */}
      {horizon.horizon === "quarterly" && horizon.weeklyTrajectory && (
        <ErrorBoundary label="Weekly Trajectory">
          <WeeklyTrajectoryPanel traj={horizon.weeklyTrajectory} symbol={symbol} />
        </ErrorBoundary>
      )}
    </div>
  );
}

// ─── The tab: its control bar, the build's state, the model view card and the Customize stack ────────────────

/**
 * The control bar: the view (0DTE, Week, Month, 3 Months, Years) and the symbol (SPX, SPY), the build's state and Refresh.
 * On the tab it drives every card; off the tab it is the model view card's own.
 */
export function ModelsControlBar() {
  const phone = usePhone(), { onTab } = useModels();
  return phone && onTab ? <PhoneControlBar /> : <WideControlBar />;
}

/** Whether the phone's tools row (images, One card, Customize, Copy for AI) is open, and the button that opens it. */
const PhoneTools = createContext<{ open: boolean; toggle: () => void } | null>(null);

/**
 * The phone's one control: the view and the symbol in a single row, then one quiet line that says the page's state once
 * (how current the build is, "closed", "sample data"), with Refresh and the tools behind one button.
 */
function PhoneControlBar() {
  const { symbol, setSymbol, horizon, setHorizon, years, setYears, experimental, data, refetch, isFetching, updatedAgo, active } = useModels();
  const tools = useContext(PhoneTools), state = usePageState();
  const now = symbol === "^GSPC" ? "SPX" : "SPY", other = now === "SPX" ? "SPY" : "SPX";
  const stale = !!(data as any)?.stale, live = data?.session === "live" && !stale;
  const word = !(data && active) ? (data ? "Not built" : isFetching ? "Reading" : "Not read") : stale ? "Stale, stored build" : live ? "Live" : "Market closed";
  const seg = (on: boolean) => `min-h-[44px] min-w-0 flex-auto whitespace-nowrap rounded-lg px-1 text-[13px] font-semibold max-[359px]:px-0 max-[359px]:text-[11px] max-[359px]:tracking-tight transition-colors ${on ? "bg-amber-400 text-black" : "text-muted-foreground"}`;
  const icon = "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground disabled:opacity-50";
  return (
    <div className="rounded-xl border border-border/60 bg-card/40 p-1" data-testid="models-phone-bar">
      <div className="flex items-center gap-1">
        <div className="flex min-w-0 flex-1" role="group" aria-label="View">
          {(["daily", "weekly", "monthly", "quarterly"] as Horizon[]).map((h) => (
            <button key={h} type="button" aria-pressed={horizon === h && !years} className={seg(horizon === h && !years)} onClick={() => { setHorizon(h); setYears(false); }} data-testid={`btn-horizon-${h}`}>{viewWordOf(h)}</button>
          ))}
          <button type="button" aria-pressed={years} className={seg(years)} onClick={() => { setHorizon("quarterly"); setYears(true); }} data-testid="btn-horizon-years">Years</button>
        </div>
        <button type="button" onClick={() => setSymbol(now === "SPX" ? "SPY" : "^GSPC")} aria-label={`Showing ${now}. Switch to ${other}`} data-testid={`btn-symbol-${other}`}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-border/60 px-2 text-[13px] font-semibold text-foreground max-[359px]:px-1.5">{now}<ChevronsUpDown className="h-3 w-3 text-muted-foreground max-[359px]:hidden" aria-hidden="true" /></button>
      </div>
      <div className="-mt-1 -mb-1 flex items-center pl-2">
        <p className="min-w-0 flex-1 text-[12px] leading-snug text-muted-foreground" data-testid="models-page-state" role="status">
          <span className={live && active ? "text-green-400" : "text-amber-300"} data-testid="badge-models-session"><span aria-hidden="true">● </span>{word}</span>
          {state.map((s) => <span key={s} data-testid="models-page-state-word"> · {s}</span>)}
          {updatedAgo && active && <span data-testid="badge-models-updated" title="The upper, middle and lower paths are worked out again every 30 minutes, and sooner when the option data behind them is too old"> · updated {updatedAgo}</span>}
          {experimental && <span className="text-violet-300" data-testid="badge-experimental"> · Experimental</span>}
        </p>
        <button type="button" onClick={() => refetch()} disabled={isFetching} aria-label="Refresh the model" data-testid="btn-models-refresh" className={icon}><RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" /></button>
        {tools && <button type="button" onClick={tools.toggle} aria-expanded={tools.open} aria-label="Images, Customize and Copy for AI" data-testid="models-tools-toggle" className={icon}><MoreHorizontal className="h-5 w-5" aria-hidden="true" /></button>}
      </div>
    </div>
  );
}

function WideControlBar() {
  const { symbol, setSymbol, horizon, setHorizon, years, setYears, experimental, data, refetch, isFetching, updatedAgo, active } = useModels();
  return (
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
              {viewWordOf(h)}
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

        {/* The two badges keep their room before the read lands and when nothing is built, so Refresh stays on its row. */}
        {!(data && active) && (
          <Badge variant="outline" className="min-w-[126px] justify-center border-border/60 font-mono text-[11px] text-muted-foreground" data-testid="badge-models-session">
            {data ? "NOT BUILT" : isFetching ? "READING" : "NOT READ"}
          </Badge>
        )}
        {data && active && (
          <Badge
            variant="outline"
            className={
              data.session === "live" && !(data as any).stale
                ? "min-w-[126px] justify-center border-green-500/40 font-mono text-[11px] text-green-400"
                : "min-w-[126px] justify-center border-amber-500/40 font-mono text-[11px] text-amber-300"
            }
            data-testid="badge-models-session"
          >
            {(data as any).stale ? "◌ STALE (stored build)" : data.session === "live" ? "● LIVE" : "◌ LAST SESSION"}
          </Badge>
        )}

        {!(updatedAgo && active) && <Badge variant="outline" aria-hidden="true" className="invisible font-mono text-[11px]"><span className="mr-1 inline-block h-1.5 w-1.5" />UPDATED 0m ago · NEXT 30M</Badge>}
        {updatedAgo && active && (
          <Badge
            variant="outline"
            className="border-cyan-500/30 font-mono text-[11px] text-cyan-300/90"
            data-testid="badge-models-updated"
            title="The upper, middle and lower paths are worked out again every 30 minutes, and sooner when the option data behind them is too old"
          >
            <span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full bg-cyan-400 ${isFetching ? "animate-pulse" : ""}`} />
            UPDATED {updatedAgo} · NEXT 30M
          </Badge>
        )}

        {experimental && (
          <Badge variant="outline" className="border-violet-500/50 font-mono text-[11px] text-violet-300" data-testid="badge-experimental">
            Experimental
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
  );
}

/** The build's state under the control bar: reading, failed, or not built for this view (with why, in one sentence). */
/**
 * The build's state, above the cards. While it reads it takes the room of what replaces it: the nearest-level banner, or,
 * where Schwab is known not to be connected, the "not built" box. (On a Workspace board the banner is another panel, so
 * only the view's own block says it reads.) (It was a block as tall as the chart, from when the
 * chart sat here: every card under it jumped up the screen when the read landed.)
 */
export function ModelsStatus() {
  const { symbol, horizon, data, isLoading, isError, active, onTab } = useModels();
  const { connected, nowMs } = useShapeIn();
  const name = symbol === "^GSPC" ? "SPX" : symbol;
  return (
    <>
      {isLoading && (connected === false ? (
        <div className="relative" data-testid="models-reading">
          <Unseen><NotBuiltBox title={`${viewWordOf(horizon)} model not built`} why="Waiting for Schwab: connect Schwab in Settings and the models build from the live option chain." /></Unseen>
          <div className="absolute inset-0 flex items-center justify-center rounded-lg border border-border bg-card/40 text-sm text-muted-foreground">Reading the model…</div>
        </div>
      ) : onTab && (
        <div className="relative" data-testid="models-reading">
          <LeadRoom symbolLabel={name} viewLabel={viewLabelOf(horizon)} nowMs={nowMs} />
          <div className="absolute inset-0 flex items-center justify-center rounded-lg border border-border bg-card/40 text-sm text-muted-foreground">Reading the model…</div>
        </div>
      ))}
      {isError && !isLoading && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-6 text-center font-mono text-[11px] text-red-400">
          <AlertTriangle className="mx-auto mb-2 h-5 w-5" />
          Couldn't build model. Options chain may be rate-limited — try again in a minute.
        </div>
      )}
      {data && !active && !isLoading && <NotBuiltBox testId="models-not-built" title={`${viewWordOf(horizon)} model not built`} why={summarizeModelWarnings(data.warnings, name)} />}
    </>
  );
}
function NotBuiltBox({ title, why, testId }: { title: string; why: string; testId?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground" data-testid={testId}>
      <div className="font-medium text-foreground">{title}</div>
      <div className="mt-1">{why}</div>
    </div>
  );
}

function ModelViewBody() {
  const { active, served, data, symbol, horizon, years, livePrice, lead, isLoading } = useModels();
  const { connected } = useShapeIn();
  const slots = useContext(WeekSlots);
  // While it reads the chart keeps its place here, so the cards under it do not start on screen and drop off it.
  if (!active && isLoading && connected !== false) {
    return <div className="rounded-lg border border-border bg-[#030712] p-6" data-testid="models-view-reading"><Skeleton className="h-[540px] w-full bg-muted/20" /></div>;
  }
  // The view not built: the week cards still have their say, each with its own "not read".
  if (!active) return slots ? <div className="space-y-3" data-testid="models-week-outside">{slots.aside}{slots.below}</div> : null;
  return (
        <ErrorBoundary label="BATCAVE Model View">
          <ModelView horizon={active} session={(data as any).stale ? "last-close" : data!.session} stale={(data as any).stale === true} symbol={symbol} lead={livePrice ? { nearestKind: lead.nearest?.kind ?? null, price: livePrice.price, atMs: livePrice.atMs } : null} all={active !== served && horizon === "daily" ? { ...data!.horizons, daily: active } : data!.horizons} years={years} />
        </ErrorBoundary>
  );
}
/**
 * The model view (a registered card): header strip, plain reads, the chart with its levels, paths and odds, the rail.
 * Off the tab it brings its own control bar and the build's state, since nothing else on that screen picks its view.
 */
export function ModelsViewCard({ size = null }: Partial<PanelProps>) {
  return (
    <ModelsCardShell card="models-view" onBoard={size != null} scope="switches" head={<><ModelsControlBar /><ModelsStatus /></>}>
      <ModelViewBody />
    </ModelsCardShell>
  );
}

/** What each card holds, for the copied text when it is hidden or collapsed (its own reads are then not taken). */
const MODELS_AI_CARDS: Record<ModelsCard, string> = {
  "models-lead": "Nearest level (the level nearest the price, and the next one on the other side)",
  "models-opening": "Opening re-read (the 0DTE levels read again after the open)",
  "models-game-plan": "Game plan (Hold line, ceiling, floor, the priced move, the odds, the ladders and the Week's timing line)",
  "models-view": "Batcave model (the chart, levels, paths and odds for the view)",
  "models-scorecard": "Plans vs outcome (past plans graded against the session)",
  "models-weekly-record": "Weekly record (what every tab's saved levels and ranges did, and whether a trained forecast may show)",
  "models-engine": "Physics engine (in testing)",
  "models-record": "Model record (the backtest and the accuracy history)",
  "models-longer": "Longer range (the monthly and quarterly pivot levels)",
  "models-chain-audit": "Full chain audit (exposure by strike, skew, term structure and volatility premium)",
};
/** The week board's cards for the copied text when hidden or collapsed (shared/weekBoard.ts; drawn on the Week view). */
const WEEK_AI_CARDS: Record<WeekCard, string> = {
  "models-week-vix": "VIX strip (the VIX's last 30 daily closes; Week view)",
  "models-week-trend": "Trend by timeframe (week, day, 60 and 15 minutes; Week view)",
  "models-week-levels": "Week levels and odds (the week's levels with option-priced odds of the close; Week view)",
  "models-week-range": "Week range (where 50%, 75% and 90% of closes are priced; Week view)",
  "models-week-expiries": `This week's expiries (${levelCalcWord("map-calming-above")}, ${levelCalcWord("map-swing-below")} and ${levelCalcWord("max-pain-expiry")} for each day; Week view)`,
  "models-week-dayodds": "Week low and high day odds (which weekday held past weeks' low and high, with n; Week view)",
  "models-week-days": "Day by day (one card per weekday; Week view)",
};
/** The horizon boards' cards for the copied text when hidden or collapsed (shared/horizonBoard.ts; each on its own view). */
const HORIZON_AI_CARDS: Record<string, string> = Object.fromEntries(ALL_HORIZON_CARDS.map((id) => {
  const o = cardOf(id)!;
  return [id, `${CARD_TITLE[o.horizon][o.kind]} (${VIEW_WORD[o.horizon]} board; ${VIEW_WORD[o.horizon]} view)`];
}));
const AI_CARDS: Record<string, string> = { ...MODELS_AI_CARDS, ...WEEK_AI_CARDS, ...HORIZON_AI_CARDS };
// The tab's order: the nine cards as always, with the week board after the model view (the side cards beside its chart
// from 1024 px, the VIX strip under the chart, the day cards beneath). On every view but the Week view the week cards draw
// nothing, so the tab is as it was.
/** The cards a horizon board hands to the model view: its side cards and its strip (its periods card sits beneath). */
const HORIZON_FRAMED: readonly string[] = ALL_HORIZON_CARDS.filter((id) => cardOf(id)!.kind !== "periods");
const HORIZON_BENEATH: readonly string[] = ALL_HORIZON_CARDS.filter((id) => cardOf(id)!.kind === "periods");
// The frame takes the run of its cards that sit together in the order (shared/widgetStack.ts stackBlocks), so every
// framed card comes straight after the model view; the bottom cards (Day by day and the three periods cards) follow.
const DEFAULTS: string[] = MODELS_CARDS.flatMap((id) => (id === "models-view" ? [id, ...WEEK_CARDS.filter((w) => w !== "models-week-days"), ...HORIZON_FRAMED, "models-week-days", ...HORIZON_BENEATH] : [id]));

/**
 * The model view with the week board around it (a WidgetStack frame). On the Week view the VIX strip and the side
 * cards are handed to the model view through WeekSlots, and it draws them inside its own frame: the side cards in a
 * 320 px column beside its chart block from 1024 px (under it on a phone), the strip under the chart. The two columns
 * end where the taller of them ends; the model's header and audit above and its lower sections below keep the full width. On any other
 * view, or with the model view collapsed, the week cards sit in place under it (off the Week view they draw nothing,
 * so nothing moves). The model view keeps one place in every mode, so Customize never draws it again.
 */
function WeekFrame({ rows }: { rows: Array<{ ids: string[]; node: ReactNode }> }) {
  const { horizon, symbol, years } = useModels();
  const { layout } = useWidgetLayout("models", DEFAULTS);
  const spx = symbol === "^GSPC" && !years;
  const week = horizon === "weekly" && spx;
  const view = rows.find((r) => r.ids.includes("models-view")) ?? null;
  const viewDrawn = !!view && !layout.collapsed.includes("models-view");
  // The board on screen: the Week view's, or the 0DTE, Month or 3 Months board (shared/horizonBoard.ts).
  const hb = spx && horizon !== "weekly" ? (horizon as BoardHorizon) : null;
  const own = (r: { ids: string[] }) => (week ? r.ids.some((id) => (WEEK_CARDS as readonly string[]).includes(id)) : hb ? r.ids.some((id) => HORIZON_CARDS[hb].includes(id)) : false);
  const isStrip = (r: { ids: string[] }) => r.ids.includes("models-week-vix") || r.ids.some((id) => cardOf(id)?.kind === "strip");
  const below = rows.filter((r) => r !== view && own(r) && isStrip(r));
  const side = rows.filter((r) => r !== view && own(r) && !isStrip(r) && (week || r.ids.some((id) => (SIDE_KINDS as readonly string[]).includes(cardOf(id)?.kind ?? ""))));
  const rest = rows.filter((r) => r !== view && !below.includes(r) && !side.includes(r));
  // Inside the model view only while it is drawn there: a collapsed model view is a header, with no room for them.
  const inside = week && viewDrawn;
  const boardInside = !!hb && viewDrawn;
  const slots = inside ? { below: below.map((r) => r.node), aside: side.map((r) => r.node), board: "weekly" as Horizon } : boardInside ? { below: below.map((r) => r.node), aside: side.map((r) => r.node), board: hb as Horizon } : null;
  return (
    <div data-testid="models-week-frame" data-week={week ? "1" : "0"} data-inside={inside ? "1" : "0"} data-board={hb ?? (week ? "weekly" : "")} data-board-inside={boardInside ? "1" : "0"} className="space-y-3">
      <WeekSlots.Provider value={slots}>
        {view ? view.node : null}
        {slots ? <>{rest.map((r) => r.node)}</> : <>{[...side, ...below, ...rest].map((r) => r.node)}</>}
      </WeekSlots.Provider>
    </div>
  );
}
// From 1920 px (WidgetStack `wide`, twelve columns): the model record beside the longer views, two sections of one
// height. A card with no neighbour drawn takes its whole row. The pre-market map and the game plan keep a row each
// (one is half the other's height); the game plan lays its own face and routes side by side (GamePlanCard.tsx).
const WIDE = { "models-record": 6, "models-longer": 6 } as const;
const FRAMES: StackFrameView[] = [
  { id: "models-week", ids: ["models-view", ...WEEK_CARDS.filter((id) => id !== "models-week-days"), ...HORIZON_FRAMED], render: ({ rows }) => <WeekFrame rows={rows} /> },
];

/** On a phone the tab's records and deeper tables sit behind one tap, every card still mounted; open while customizing. */
const PhoneEditing = createContext(false);
function RecordsFold({ rows }: { rows: Array<{ ids: string[]; node: ReactNode }> }) {
  const editing = useContext(PhoneEditing);
  return <PhoneFold id="records" forceOpen={editing} title="Track record and deeper tables" hint="Plans vs outcome, weekly record, physics engine, backtest, longer range, chain audit">{rows.map((r) => r.node)}</PhoneFold>;
}
const phoneOrder = (order: readonly string[]) => modelsPhoneOrder(order, DEFAULTS, [...WEEK_CARDS.filter((id) => id !== "models-week-days"), ...HORIZON_FRAMED]);
const PHONE_FRAMES: StackFrameView[] = [...FRAMES, { id: "models-records", ids: [...PHONE_RECORDS], render: ({ rows }) => <RecordsFold rows={rows} /> }];

/** The tab's head: the rotation chip and Copy for AI, the control bar and the build's state, above the cards. */
/**
 * The way to the 0DTE random-walk map (owner review, December 20, 2026, R-M12: "the wiener map, I'm not sure exactly where
 * that went"). It is a card on Heatseeker; the button opens that tab with the card open and scrolled to.
 */
function WalkMapLink({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} data-testid="models-open-walk-map"
      className="flex min-h-[44px] w-full items-center gap-3 rounded-lg border border-sky-400/25 bg-sky-400/[0.06] px-3 py-2 text-left transition-colors hover:bg-sky-400/[0.12]">
      <span className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground"><span className="font-semibold text-foreground">{WALK_MAP_NAME}</span> {WALK_MAP_LINE}</span>
      <span className="shrink-0 text-[13px] font-semibold text-sky-200">Open <span aria-hidden="true">›</span></span>
    </button>
  );
}

function ModelsHead({ onOpenWalkMap, onConnect }: { onOpenWalkMap?: () => void; onConnect?: () => void }) {
  // On a phone the rest of the head is in the tools (ModelsPanel below), so the level and the chart come first.
  if (usePhone()) return <>{onConnect && <ModelsConnectNotice onConnect={onConnect} />}<ModelsControlBar /><ModelsStatus /></>;
  return (
    <>
      {onConnect && <ModelsConnectNotice onConnect={onConnect} />}
      {/* Cross-tab regime conditioning chip */}
      <div className="flex flex-wrap items-center gap-2">
        <RegimeChip origin="models" />
        <AiContextButton testId="ai-context-copy-models" className="ml-auto" />
      </div>
      {/* Control bar */}
      <ModelsControlBar />
      {onOpenWalkMap && <WalkMapLink onOpen={onOpenWalkMap} />}
      <ModelsStatus />
    </>
  );
}

/**
 * The Models tab. Customize (HMDI-3 part 3, docs/HMDI_FRAMEWORK.md section 4): every section under the control bar is
 * a registered card in the one registry (client/src/workspace/registry.tsx), drawn by the tab's WidgetStack in the
 * order the tab always drew them (models/modelsData.tsx MODELS_CARDS), so the tab can move, hide, collapse and reset
 * them and put any of them on a Workspace board. The cards draw no box of their own while not customizing ("bare"),
 * so the tab keeps the elements, and with them the look, it had. A collapsed or hidden card is not mounted and reads
 * nothing. "Copy for AI" holds every card drawn and names each hidden or collapsed card.
 */
export default function ModelsPanel({ onCustomizingChange, onOpenWalkMap, onConnect }: { /** Opens the Schwab sign-in in Settings. */ onConnect?: () => void; /** The page turns the tab swipe off while customizing. */ onCustomizingChange?: (on: boolean) => void; /** Opens the 0DTE random-walk map on Heatseeker. */ onOpenWalkMap?: () => void }) {
  const { layout } = useWidgetLayout("models", DEFAULTS);
  const phone = usePhone();
  const [toolsOpen, setToolsOpen] = useState(false), [editing, setEditing] = useState(false);
  const tools = useMemo(() => ({ open: toolsOpen, toggle: () => setToolsOpen((v) => !v) }), [toolsOpen]);
  const customizing = useCallback((on: boolean) => { setEditing(on); onCustomizingChange?.(on); }, [onCustomizingChange]);
  // The phone's own stack: the bar on top, the image buttons, Customize, Copy for AI and the walk map behind its one
  // button, the chart after the nearest level, the records behind a tap. From 640 px the stack is as it always was.
  const onPhone = phone ? {
    frames: PHONE_FRAMES, headFirst: true, toolsHidden: !toolsOpen && !editing, drawOrder: phoneOrder,
    lead: (
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full [&>span]:flex [&>span>button]:flex-1 [&>span>button]:justify-center"><WeekImageButton /></div>
        <AiContextButton testId="ai-context-copy-models" />
        <RegimeChip origin="models" />
        {onOpenWalkMap && <WalkMapLink onOpen={onOpenWalkMap} />}
      </div>
    ),
  } : null;
  // The cards drawn now: the reads only a hidden or collapsed card needs are not asked.
  const drawn = useMemo(() => layout.order.filter((id) => !layout.collapsed.includes(id)), [layout]);
  // A card hidden or collapsed in Customize is said so in the copied text; every card drawn adds its own live read.
  const expected = useMemo(() => Object.entries(AI_CARDS).flatMap(([id, title]) => (
    !layout.order.includes(id) ? (DEFAULTS.includes(id) ? [{ id: `stack:${id}`, title, why: "hidden in Customize on this tab" }] : [])
      : layout.collapsed.includes(id) ? [{ id: `stack:${id}`, title, why: "collapsed to its header in Customize on this tab" }] : []
  )), [layout]);
  return (
    <AiContextProvider tab="Models" expected={expected}>
      <ModelsDataProvider drawn={drawn} onTab>
        <div data-testid="models-panel">
          <PageStateProvider><PhoneTools.Provider value={tools}><PhoneEditing.Provider value={editing}>
          <WidgetStack tab="models" defaults={DEFAULTS} frames={FRAMES} bare wide={WIDE} spacing="space-y-3" lead={<WeekImageButton />} head={<ModelsHead onOpenWalkMap={onOpenWalkMap} onConnect={onConnect} />} imageLabel="One card" onEditingChange={customizing} {...onPhone} />
          </PhoneEditing.Provider></PhoneTools.Provider></PageStateProvider>
        </div>
      </ModelsDataProvider>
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
