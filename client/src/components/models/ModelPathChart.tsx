// ModelPathChart: the Models chart, drawn as nested horizons (owner, Monday, December 7, 2026, 9:12 PM ET:
// "make models tab more into a fractal of each price projection using defined areas and pivots").
//
// One drawing that repeats at each scale. Left of NOW: real candles (30-minute today, then sessions, weeks or
// months). Right of NOW: one band per horizon (today, rest of the week, rest of the month, rest of 3 months),
// each holding that horizon's priced range as an envelope that opens from the price and ends at the horizon's
// date, tagged "Week to Fri 12/11: 7,140 to 7,260". The view taps zoom: Today draws one band, 3 months all
// four. The time axis is labelled steps (every step one width), and the chart says so.
//
// What is where is decided by shared/modelFractal.ts and shared/modelChartLayout.ts (tested); the words come
// from shared/modelChartWords.ts. This file only draws.
//
//   - Bull, base and bear are drawn as bold arrows that bounce from level to level: only real levels (option
//     levels, pivots, recent highs and lows, unusual-volume areas), ending at the priced move (bull: the price
//     plus one move; bear: minus one; base: back at the price) with the option-implied odds already used
//     (shared/modelPathEnds.ts). They are projections, drawn faded with arrowheads, and labelled "route
//     through the model's levels, not a forecast". The middle range is a shaded box between the nearest level
//     above and below, with its width and the priced chance of a close inside it.
//   - Range boxes (hollow, hatched, dashed) show each step's own priced swing from option prices, in the
//     zoomed band only; labelled once: "Projected ranges from option prices, not prices."
//   - Level names sit in a right-hand gutter, never closer than a set gap, each joined to its line by a short
//     leader. On a phone the nearest five are named (turning point, floor and ceiling always); the rest are in
//     the list under the chart, with a count. Levels that print the same price share one label.
//   - A level's name is a button: tap it for what the level is (DefineLevel).
//   - The level nearest the price glows and carries a NEAREST tag; the others are dimmed (owner,
//     2026-12-07). Which level that is comes from shared/modelLead.ts, the same answer as the lead banner.
//   - Colour plus pattern everywhere: option levels dashed, pivots dash-dot, recent highs and lows dotted,
//     areas hatched bands; the three routes differ by line style and end marker.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import DefineLevel from "@/components/DefineLevel";
import { modelLevelTag, type LevelSourceLike } from "@shared/modelLevelWords";
import {
  KEY_LEVEL_KINDS, axisTickLabel, chartGutterPx, groupLevelsAtSamePrice, layoutLabels, levelLabelCapacity, niceScale,
  pickTiered, pointsOutsideMove, wrapWords, xTickIndexes, type LabelIn,
} from "@shared/modelChartLayout";
import {
  PATH_STYLE_WORDS, chartPoints, chartPrice, expiryGapShort, levelPastMove, livePriceGap, livePriceNote, moreLevelsNote, moveBandCaption, moveName, pathEndLabel,
  pathLegendLine, pathsCaption, type MoveHorizon, type MoveSource, type OddsSource, type PathKind,
} from "@shared/modelChartWords";
import { dimLabelColor, modelLead } from "@shared/modelLead";
import {
  SEG_OF_VIEW, axisNote, chopBox, coverageWords, envelopeDomain, envelopePoints, envelopeTag, flowTags, middleRangeOdds, phoneEnvelopeSegs, pickTicks, pivotRoutes,
  placeLabels, routeLevels, routeObstacles, separateTurns, sessionEndMs, fullDay, shortDay, stackTags, stepXs, xOfTime,
  type Candle, type ChopBox, type EnvelopeSet, type FractalView, type PeriodRange, type Route, type RouteLevel, type Segment, type SegKey,
} from "@shared/modelFractal";
import { centralBand } from "@shared/gamePlan";

export interface ChartLevel { kind: string; price: number; band?: { low: number; high: number } }
export interface ChartPath { kind: PathKind; target: number; waypoints: { t: number; label: string; price: number }[] }
/** A touch of a level in the visible history (the level record): where real price turned, or went through. */
export interface TurnMark { candleKey: string; price: number; outcome: "held" | "broke"; label: string }
/** The nested-horizon drawing (shared/modelFractal.ts). Without it the chart draws the paths alone. */
export interface FractalChartData {
  view: FractalView;
  nowMs: number;
  todayIso: string;
  segments: Segment[];
  /** Every step's priced swing; only the zoomed band's are drawn. */
  ranges: PeriodRange[];
  /** The option-priced envelopes first; a secondary set (for example an engine "in testing") after it. */
  envelopes: EnvelopeSet[];
  past: Candle[];
  turns?: TurnMark[];
  /**
   * P(close <= k) from the distribution this view's odds were read from (/api/models audit.impliedCdfGrid), for
   * the chance of a close inside the middle range; null when the view's odds are not option-priced.
   */
  cdf?: Array<{ k: number; p: number }> | null;
  /** Data notes for the legend (where a part could not be read, the SPX/SPY ratio, ...). */
  notes?: string[];
  /** Horizons of this view drawn as one band with the one inside them (their end is not after it). */
  merged?: SegKey[];
}
export interface ModelPathChartProps {
  horizon: MoveHorizon;
  spot: number;
  levels: ChartLevel[];
  /** Where the view's ceiling and floor come from; without it the two are named as the model's own count (call wall, put wall). */
  levelSource?: LevelSourceLike | null;
  paths: ChartPath[];
  /** "y-": the price is on the bigger-swing side of the turning point; "y+": the calmer side. */
  gammaZone?: string | null;
  /** One move to the end of this view, in points, and where that size comes from. */
  move?: number | null;
  moveSource?: MoveSource | null;
  /** The expiry the move is priced to and the last date on the time axis (ISO). Said under the chart when they differ. */
  moveExpiry?: string | null;
  /** The expiry whose close the option-implied odds are for (audit.impliedCdfGrid / impliedDistribution); dated with the odds. */
  oddsExpiry?: string | null;
  viewEnd?: string | null;
  /** The odds printed for each path, in whole percent, and where they come from: said in the legend against each path's own end. */
  odds?: { bull: number; base: number; bear: number } | null;
  /** Why there are none (shared/viewOdds.ts), said once in the legend. */
  oddsWhy?: string | null;
  /** Why the view has no expected move, so no path to draw. */
  moveWhy?: string | null;
  oddsSource?: OddsSource | null;
  /** The level nearest the price, as the lead banner names it. Left out, the chart works it out from the price it draws. */
  nearestKind?: string | null;
  /**
   * The freshest price on the page (the lead banner's) and when it and the model were read. The price line, the
   * PRICE label and each level's distance use it, so the chart and the banner say the same thing. The paths and
   * the move band still start from `spot`, the price the model and its odds were built at; when the two differ
   * the legend says so. Left out, the price line is `spot`.
   */
  livePrice?: number | null;
  livePriceAtMs?: number | null;
  modelAtMs?: number | null;
  levelColor: (kind: string) => string;
  fractal?: FractalChartData | null;
}

const PATH_COLOR: Record<PathKind, string> = { bull: "#22c55e", base: "#22d3ee", bear: "#f87171" };
const PATH_DASH: Record<PathKind, string | undefined> = { bull: undefined, base: "10 5", bear: "2 6" };
const PRICE_COLOR = "#f59e0b";
/** Stretch levels are arithmetic on the floor and ceiling, not lines of their own: list only. */
const LIST_ONLY = new Set(["t1Up", "t2Up", "t1Down", "t2Down"]);
const KEY_KINDS = new Set(["zeroGamma", "putWall", "callWall"]);
/** Line patterns by kind of level, so colour is never the only difference. */
const dashOf = (kind: string, key: boolean): string => (kind.startsWith("pivot:") ? "8 3 2 3" : kind.startsWith("recent:") ? "1 3" : key ? "7 4" : "3 4");
const ENV_COLOR = "#cbd5e1";
const BOX_COLOR = "#a5b4fc";

// Sizes are set in pixels on the labels themselves, not with text-[10px] classes: the site's legibility floor
// (index.css) lifts those classes to 11 or 13 px with a taller line, and the rows here must be exactly as tall as
// the layout assumed (seen in CI's demo screenshot, 2026-12-07: 28 px rows holding 39 px of text, names overlapping).
const TYPE_PHONE = { name: 11, nameLine: 13, price: 12, priceLine: 14 };
const TYPE_WIDE = { name: 12, nameLine: 15, price: 13, priceLine: 16 };
const LABEL_GAP = 3;
const CHART_BG = "#030712";
/** The NEAREST tag is its own row on the label: 10 px capitals on a 12 px line, plus 1 px under it. */
const NEAR_TAG_H = 13;
const PHONE_LEVELS = 4; // owner, December 28, 2026 (five from December 7): the rest are in the list under the chart
/** A name that is its own tap target (the first name of two levels at one price) is at least this tall. */
const TAP_MIN = 24;
/** Arrow and box labels: at least 12 px (owner, 2026-12-07, 9:20 PM: "make it readable"). */
const ROUTE_LABEL_PX = 12;
const HEAD_PX = 11;
/** Route arrowheads are drawn this many px long; two are kept at least ARROW_GAP apart (shared separateTurns). */
const ARROW_PX = 12;
const ARROW_GAP = 16;
/** Share of the plot left of NOW (real candles). A phone keeps at least 60% of the plot for the projected side. */
const PAST_SHARE_WIDE = 0.26, PAST_SHARE_PHONE = 0.24;

// Width of a label's text, so a name too long for a phone's gutter is broken into lines here and the layout
// knows each label's real height. A canvas measures with the chart's own font; without one (no DOM) a wide
// estimate stands in, which can only make a label taller than it needs to be.
let measureCtx: CanvasRenderingContext2D | null | undefined;
function textWidth(text: string, px: number, weight: number, family: string, trackingEm = 0): number {
  if (measureCtx === undefined) {
    try { measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null; } catch { measureCtx = null; }
  }
  const spacing = trackingEm * px * text.length;
  if (!measureCtx) return text.length * px * 0.72 + spacing;
  measureCtx.font = `${weight} ${px}px ${family}`;
  // 4% over the measured width: the labels use tabular figures, which a canvas does not, and a line that is
  // broken one word early costs nothing while one that is too long would run off the screen.
  return measureCtx.measureText(text).width * 1.04 + spacing;
}

function useBox() {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const w = Math.round(el.clientWidth), h = Math.round(el.clientHeight);
      setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
}

/** The end marker of a path: a different shape for each. */
function EndMarker({ kind, x, y }: { kind: PathKind; x: number; y: number }) {
  const c = PATH_COLOR[kind];
  const common = { fill: c, stroke: c, strokeWidth: 1.6 };
  if (kind === "bull") return <path d={`M ${x} ${y - 6} L ${x + 6} ${y + 5} L ${x - 6} ${y + 5} Z`} {...common} />;
  if (kind === "bear") return <path d={`M ${x} ${y + 6} L ${x + 6} ${y - 5} L ${x - 6} ${y - 5} Z`} {...common} />;
  return <path d={`M ${x} ${y - 6} L ${x + 6} ${y} L ${x} ${y + 6} L ${x - 6} ${y} Z`} {...common} />;
}

/** A small sample of a path's line for the legend. */
function Swatch({ kind }: { kind: PathKind }) {
  return (
    <svg width={44} height={14} className="mt-[3px] flex-none" aria-hidden>
      <line x1={2} y1={7} x2={30} y2={7} stroke={PATH_COLOR[kind]} strokeWidth={3.4} strokeOpacity={0.7} strokeDasharray={PATH_DASH[kind]} strokeLinecap="round" />
      <EndMarker kind={kind} x={36} y={7} />
    </svg>
  );
}

/** Opens the list of every level under the chart (ModelsPanel.tsx models-working) and brings it into view. */
function openLevelList(e: { currentTarget: HTMLElement }) {
  const list = e.currentTarget.closest('[data-testid="batcave-model-view"]')?.querySelector<HTMLDetailsElement>('[data-testid="models-working"]');
  if (!list) return;
  list.open = true;
  (list.querySelector('[data-testid="models-levels-list"]') ?? list).scrollIntoView({ block: "start" });
}

const pctText = (p: number) => `${p >= 0 ? "+" : "-"}${Math.abs(p) >= 10 ? Math.abs(p).toFixed(0) : Math.abs(p).toFixed(1)}%`;

export default function ModelPathChart({ horizon, spot, levels, paths, gammaZone, move, moveSource, moveExpiry, oddsExpiry, viewEnd, odds, oddsWhy, moveWhy, oddsSource, nearestKind, livePrice, livePriceAtMs, modelAtMs, levelColor, fractal, levelSource = null }: ModelPathChartProps) {
  // The price as drawn: the page's freshest when the tab passes one, else the model's own.
  const px = typeof livePrice === "number" && Number.isFinite(livePrice) && livePrice > 0 ? livePrice : spot;
  const priceNote = livePriceNote(px, spot, livePriceAtMs, modelAtMs);
  const [ref, box] = useBox();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const glowId = `bc-near-${uid}`;
  const usablePaths = useMemo(() => paths.filter((p) => p.waypoints.length >= 2 && Number.isFinite(p.target)), [paths]);
  const hasMove = typeof move === "number" && Number.isFinite(move) && move > 0;
  const bandLo = hasMove ? spot - (move as number) : null;
  const bandHi = hasMove ? spot + (move as number) : null;

  // The date the view's routes run to: the zoomed band's last session (the daily view's own date can still be
  // today after the close, when the session drawn is the next one).
  const zoomEndIso = fractal ? fractal.segments.find((sg) => sg.key === SEG_OF_VIEW[fractal.view])?.endIso ?? null : null;
  const viewEndIso = zoomEndIso ?? viewEnd ?? null;
  const byWords = viewEndIso ? `by ${shortDay(viewEndIso)}` : "";
  // The odds are for a close on their own expiry, which can be days before the chart's end (3M: the expiry nearest
  // the third Friday); they are dated to it whenever it differs from the chart's last date.
  const oddsDate = oddsSource === "risk-neutral-implied" && oddsExpiry && oddsExpiry !== viewEndIso ? oddsExpiry : null;
  const oddsBy = oddsDate ? `on ${shortDay(oddsDate)}` : byWords;
  // The same date in the note under the chart, written in full (it has the room the chart does not).
  const oddsByFull = oddsDate ? `on ${fullDay(oddsDate)}` : viewEndIso ? `by ${fullDay(viewEndIso)}` : "";

  const endOf = (k: PathKind) => usablePaths.find((p) => p.kind === k)?.target ?? null;

  // What each path's end is: the edge of the move (or the price), and the odds of that same price.
  const ends = useMemo(() => usablePaths.map((p) => {
    // The odds' own expiry goes with them into the legend line ("on Wed 12/9 (the expiry those prices are for)").
    const info = { kind: p.kind, target: p.target, bullEnd: endOf("bull"), bearEnd: endOf("bear"), move: hasMove ? move : null, moveSource, horizon, pct: odds ? odds[p.kind] : null, oddsSource, oddsDate };
    return { path: p, info, label: pathEndLabel(info), legend: pathLegendLine(info) };
  }), [usablePaths, hasMove, move, moveSource, horizon, odds, oddsSource, oddsDate]);

  const empty = !Number.isFinite(spot) || usablePaths.length === 0;
  const phone = box.w > 0 && box.w < 560;
  const family = (typeof window !== "undefined" && ref.current ? getComputedStyle(ref.current).fontFamily : "") || "sans-serif";
  const axisW = 42, bottom = 30;
  // Phone: the plot keeps at least 55% of the width; the gutter takes the rest and long names wrap to a second line.
  const gutter = chartGutterPx(box.w, phone, axisW);
  const plotL = axisW, plotR = Math.max(axisW + 40, box.w - gutter);

  // ── Header band: what the two sides are, the axis, then the envelope tags and the middle-range tag ──
  // (The view's end date and the odds' own date are worked out above, with the path ends.)
  const headLine = fractal
    ? `Left of now: real ${fractal.view === "daily" ? "30-minute" : fractal.view === "weekly" ? "daily" : fractal.view === "monthly" ? "weekly" : "monthly"} candles. Right: projected ranges from option prices, not prices. Time: labelled steps, not to scale.`
    : "";
  // A phone says it under "How to read this chart": over the chart it took three lines (owner, December 28, 2026).
  const headLines = fractal && box.w > 0 && !phone ? wrapWords(headLine, box.w - plotL - 4, (t) => textWidth(t, HEAD_PX, 500, family)) : [];
  const headH = headLines.length * 14;

  // The x axis (worked out before the tags, which point at the envelope ends).
  const xNowOf = (l: number, r: number, hasPast: boolean) => l + (hasPast ? (r - l) * (phone ? PAST_SHARE_PHONE : PAST_SHARE_WIDE) : 10);
  const past = fractal?.past ?? [];
  const xNow = fractal ? xNowOf(plotL, plotR, past.length > 0) : plotL + 10;
  const futureR = plotR - 10;
  const axis: ReturnType<typeof stepXs> = fractal ? stepXs(fractal.segments, xNow + 4, futureR) : { steps: [], bands: [] };
  const zoomSeg = fractal ? SEG_OF_VIEW[fractal.view] : null;
  const zoomBand = axis.bands.find((b) => b.key === zoomSeg) ?? axis.bands[axis.bands.length - 1] ?? null;
  // The band the zoom draws in detail: the view's own, or, when it is merged into the one inside it, that one.
  const zoomKey = zoomBand?.key ?? zoomSeg;
  const xEnd = fractal && zoomBand ? zoomBand.x1 : plotL + 10 + (plotR - plotL - 26);
  const primaryEnv = fractal?.envelopes.find((s) => !s.secondary) ?? null;
  // A phone draws the zoomed horizon's envelope and the one just inside it; the others are listed under the chart.
  // When a horizon is merged into the one inside it (its end is not later), the two bands the axis does draw are kept.
  const drawnSegs = fractal ? new Set(phone ? (fractal.merged?.length ? axis.bands.map((b) => b.key).slice(-2) : phoneEnvelopeSegs(fractal.view)) : axis.bands.map((b) => b.key)) : new Set<string>();
  const envRanges = (fractal?.envelopes ?? []).flatMap((s) => s.ranges.filter((r) => axis.bands.some((b) => b.key === r.seg) && drawnSegs.has(r.seg)).map((r) => {
    const xe = xOfTime(axis.steps, sessionEndMs(r.endIso)) ?? axis.bands.find((b) => b.key === r.seg)!.x1;
    return { set: s, r, band: axis.bands.find((b) => b.key === r.seg)!, xe };
  }));
  const listedOnly = primaryEnv && fractal ? primaryEnv.ranges.filter((r) => axis.bands.some((b) => b.key === r.seg) && !drawnSegs.has(r.seg)) : [];
  // Each envelope's outline in price and time, worked out once per reply: a price tick or a resize only redraws it.
  const envOutline: Map<string, Array<{ ms: number; lo: number; hi: number }>> = useMemo(() => {
    const m = new Map<string, Array<{ ms: number; lo: number; hi: number }>>();
    if (!fractal) return m;
    const instants = fractal.segments.flatMap((sg) => sg.steps.map((st) => st.endMs));
    for (const set of fractal.envelopes) for (const r of set.ranges) m.set(`${set.id}:${r.seg}`, envelopePoints(r, instants, fractal.nowMs));
    return m;
  }, [fractal]);

  // Envelope tags: two lines each, in rows so none touches another (stackTags).
  const tagIn = envRanges.filter((e) => !e.set.secondary).map((e) => {
    const t = envelopeTag(e.r, fractal!.todayIso);
    // A phone writes each on one line, with no box and no leader.
    const w = phone ? textWidth(`${t.head} ${t.range}`, 12, 600, family) + 10 : Math.max(textWidth(t.head, 11, 600, family), textWidth(t.range, 12, 600, family)) + 6;
    return { id: `${e.set.id}:${e.r.seg}`, xRight: e.xe + 4, w, t, e };
  });
  // Wide: each tag over its envelope's end, in rows so none touches another. Phone: in reading order, wrapped.
  const tagRows = phone ? flowTags(tagIn.map(({ id, w }) => ({ id, w })), 2, box.w - 2) : stackTags(tagIn.map(({ id, xRight, w }) => ({ id, xRight, w })), 2, box.w - 2);
  const TAG_H = phone ? 16 : 30;
  const nTagRows = tagRows.length ? Math.max(...tagRows.map((r) => r.row)) + 1 : 0;
  const tagsTop = 6 + headH;
  const top = 8 + headH + nTagRows * (TAG_H + 4) + (fractal ? 6 : 4);
  const plotT = top, plotB = Math.max(top + 60, box.h - bottom);
  const plotW = plotR - plotL, plotH = plotB - plotT;
  const labelX = plotR + (phone ? 12 : 16);
  const labelW = Math.max(40, box.w - labelX - 2);

  // Levels named on the chart. No path ends on a level, so every level is a line of its own.
  const candidates = levels.filter((l) => !LIST_ONLY.has(l.kind) && Number.isFinite(l.price));
  // The one level that glows: the banner's answer when the tab passes it, else the nearest to the model's price.
  const nearest = nearestKind !== undefined ? nearestKind : modelLead(px, candidates.filter((l) => !l.kind.includes(":"))).nearest?.kind ?? null;
  const type = phone ? TYPE_PHONE : TYPE_WIDE;
  const LEVEL_ROW = type.nameLine + type.priceLine + 1;
  const pastOf = (l: ChartLevel) => levelPastMove(pointsOutsideMove(l.price, spot, hasMove ? move : null));
  const nameStyle = { fontSize: type.name, lineHeight: `${type.nameLine}px` };
  const priceStyle = { fontSize: type.price, lineHeight: `${type.priceLine}px` };
  // On a phone a name wider than the gutter is broken into lines; on wider screens every name is one line, as before.
  const fit = (text: string, weight: number, trackingEm = 0): string[] => (phone ? wrapWords(text, labelW - 4, (t) => textWidth(t, type.name, weight, family, trackingEm)) : [text]);
  // The path-end lines are wrapped at every width (re-review of PR #344: at 1232 and 768 px the fixed wide gutter
  // cut "39% implied f..." off), so no line is ever wider than the gutter.
  const fitAlways = (text: string, weight: number): string[] => wrapWords(text, labelW - 4, (t) => textWidth(t, type.name, weight, family));
  // The routes and the middle range: from every level drawn on the chart (a volume area at its edge nearest the
  // price), the same on every screen; the gutter then names those levels first where it has room.
  const bullEnd = endOf("bull"), bearEnd = endOf("bear"), baseEnd = endOf("base");
  const routeSet: RouteLevel[] = useMemo(() => routeLevels(levels.filter((l) => !LIST_ONLY.has(l.kind) && Number.isFinite(l.price)), spot), [levels, spot]);
  const { routeList, box3 }: { routeList: Route[] | null; box3: ChopBox | null } = useMemo(() => {
    if (!fractal || bullEnd == null || bearEnd == null) return { routeList: null, box3: null };
    const e3 = { bull: bullEnd, base: baseEnd ?? spot, bear: bearEnd };
    return { routeList: pivotRoutes(spot, routeSet, e3), box3: chopBox(spot, routeSet, e3) };
  }, [fractal != null, routeSet, spot, bullEnd, bearEnd, baseEnd]);
  const routeKinds = new Set<string>([...(routeList ?? []).flatMap((r) => r.stops.map((st) => st.kind).filter((k): k is string => !!k)), ...(box3 ? [box3.loKind, box3.hiKind] : [])]);
  const endLabels = ends.map((e) => {
    const lbl = e.label;
    const aim = fractal && e.path.kind === "base" ? "back at the price now" : lbl.aim;
    const tot = ((e.path.target - spot) / spot) * 100;
    const odd = odds ? `${Math.round(odds[e.path.kind])}% ${oddsSource === "risk-neutral-implied" ? `implied${oddsDate ? ` for ${shortDay(oddsDate)}` : ""}` : "hand-set"}` : null;
    // The change and the odds are two lines ("+0.3% by Tue 12/8", then "39% implied for Wed 12/9"), each wrapped to
    // the gutter. On a phone the chart's date is left to the envelope tag and the axis; the odds keep their own date.
    const move1 = fractal ? `${e.path.kind === "base" ? "0.0%" : pctText(tot)}${phone ? "" : ` ${byWords}`}`.trim() : null;
    // On a phone the path's aim ("top of the move") is left to the note under the chart: the gutter's height goes to the
    // levels (the longer "UPPER PATH" and "LOWER PATH" names can wrap there, and the ceiling must keep its label).
    const head = fitAlways(lbl.head, 600), aimL = phone && fractal ? [] : fitAlways(aim, 400);
    const aim2 = fractal ? [...(move1 ? fitAlways(move1, 600) : []), ...(odd ? fitAlways(odd, 600) : [])] : lbl.aim2 ? fitAlways(lbl.aim2, 400) : [];
    return { e, head, aim: aimL, aim2, move1, odd, routed: !!fractal, h: type.nameLine * (head.length + aimL.length + aim2.length) + 2 };
  });
  // The path ends and the PRICE label; the NEAREST tag's row is reserved on top of that when counting how many levels fit.
  // A phone names the ends in the row under the chart and the price on the price axis, so its gutter is the levels' alone.
  const baseH = phone ? 0 : endLabels.reduce((s, l) => s + l.h + LABEL_GAP, 0) + LEVEL_ROW + LABEL_GAP;
  const fixedH = baseH + NEAR_TAG_H;
  // A wide chart names as many as fit, counting each as if it carried the "past the move" line.
  const maxLevels = phone ? PHONE_LEVELS : levelLabelCapacity(plotH, fixedH, LEVEL_ROW + type.nameLine, LABEL_GAP, 12);
  // Levels that print the same price share one label; then as many labels as fit the gutter's height (wrapped
  // names are taller, so on a phone that can be fewer than five). What does not fit is in the list under the chart.
  const pickFor = (capacity: number, bare = false) => {
    // The nearest level is always among the named ones, so exactly one label carries the tag. Then the levels the
    // routes and the middle range turn at, so a turn is named where the gutter has room; then the nearest others.
    const keyFirst = nearest ? [...KEY_LEVEL_KINDS, nearest] : KEY_LEVEL_KINDS;
    // A level printing the same price as one of those shares its label, so it is named with it (one label, both names).
    const keyPrices = new Set(candidates.filter((l) => keyFirst.includes(l.kind)).map((l) => chartPrice(l.price)));
    const first = [...keyFirst, ...candidates.filter((l) => keyPrices.has(chartPrice(l.price))).map((l) => l.kind)];
    const picked = pickTiered(candidates, px, capacity, first, routeKinds);
    const groups = groupLevelsAtSamePrice(picked.shown, (x, y) => chartPrice(x) === chartPrice(y)).map((g) => {
      const near = nearest != null && g.levels.some((l) => l.kind === nearest);
      // One price, so one "past the move" line, under the price.
      const past = bare ? null : pastOf(g.levels[0]);
      const pastLines = past ? fit(past, 400) : [];
      const names = g.levels.map((l, i) => fit(`${modelLevelTag(l.kind, levelSource)}${i < g.levels.length - 1 ? " /" : ""}`, 600, 0.025));
      // Every name but the last is its own tap target (at least 24 px tall); the last one's target also holds the price.
      const heights = names.map((n, i) => (i < names.length - 1 ? Math.max(TAP_MIN, n.length * type.nameLine) : (n.length + pastLines.length) * type.nameLine + type.priceLine + 1));
      const tagH = near ? NEAR_TAG_H : 0;
      return { ...g, id: g.levels.map((l) => l.kind).join("+"), near, past: pastLines, names, heights, tagH, h: tagH + heights.reduce((s, x) => s + x, 0) };
    });
    const total = baseH + groups.reduce((s, g) => s + g.h + LABEL_GAP, 0) - LABEL_GAP;
    return { ...picked, groups, total };
  };
  let pick = pickFor(maxLevels);
  // On a phone the cap is on labels, not names: a level printing a named one's price shares its label and is named too.
  if (phone) for (let cap = maxLevels + 1; cap <= candidates.length; cap++) {
    const wider = pickFor(cap);
    if (wider.groups.length > PHONE_LEVELS || wider.total > plotH + 8) break;
    pick = wider;
  }
  for (let cap = maxLevels - 1; cap >= 0 && pick.total > plotH + 8; cap--) pick = pickFor(cap);
  // A key level (ceiling, floor, turning point) is named before any other. When a phone's gutter is too short for all of them, the
  // "past the move" lines go first (at the open on December 28, 2026 a phone's chart left out a ceiling the card named).
  const keysNamed = (x: typeof pick) => x.shown.filter((l) => KEY_LEVEL_KINDS.includes(l.kind)).length;
  if (phone && pick.hidden.some((l) => KEY_LEVEL_KINDS.includes(l.kind))) {
    let bare = pickFor(maxLevels, true);
    for (let cap = maxLevels - 1; cap >= 0 && bare.total > plotH + 8; cap--) bare = pickFor(cap, true);
    if (keysNamed(bare) > keysNamed(pick)) pick = bare;
  }
  const { shown, hidden, groups } = pick;
  const hiddenCount = hidden.length + levels.filter((l) => LIST_ONLY.has(l.kind)).length;

  const boxRead = middleRangeOdds(fractal?.cdf, box3, odds?.base, bullEnd != null && bearEnd != null ? { bull: bullEnd, bear: bearEnd } : null);
  const boxOdds = boxRead.pct;
  // Flagged when the box reads above the base from the same grid, or prints 2 or more points above the base odds shown.
  const oddsFlag = boxRead.excess != null || boxRead.overShown != null;
  useEffect(() => {
    // A box holding more than the range around it is a fault in the grid or the reading of it: said, not hidden.
    if (boxRead.excess != null) console.warn(`[models] middle-range odds ${boxRead.raw} exceed the base odds ${boxRead.rawBase} read from the same grid by ${boxRead.excess}`);
    if (boxRead.overShown != null) console.warn(`[models] middle-range odds ${boxRead.pct}% are ${boxRead.overShown} points above the base odds shown (${odds?.base}%)`);
  }, [boxRead.excess, boxRead.raw, boxRead.rawBase, boxRead.overShown, boxRead.pct, odds?.base]);

  // The price axis covers the paths, the named levels, the envelopes drawn, the real candles and the move band, on even round numbers.
  const zoomRanges = (fractal?.ranges ?? []).filter((r) => r.seg === zoomKey);
  // The view's own option-priced bands (owner, 2026-12-14: "real line bands outward to projected areas"): the central
  // 50%, 75% and 90% of the distribution its odds come from, opened from the price with the square root of trading
  // time (envelopePoints), as the share image draws them. None when the view's odds are not option-priced.
  const pricedBands = useMemo(() => {
    if (!fractal?.cdf?.length || !zoomKey) return [] as Array<{ coverage: number; lo: number; hi: number; pts: Array<{ ms: number; lo: number; hi: number }> }>;
    const end = fractal.segments.find((sg) => sg.key === zoomKey)?.endIso;
    if (!end) return [];
    const instants = fractal.segments.flatMap((sg) => sg.steps.map((st) => st.endMs));
    return [0.9, 0.75, 0.5].map((c) => centralBand(fractal.cdf!, c)).filter((b): b is NonNullable<typeof b> => !!b)
      .map((b) => ({ coverage: b.coverage, lo: b.lo, hi: b.hi, pts: envelopePoints({ seg: zoomKey as SegKey, endIso: end, anchor: spot, lo: b.lo, hi: b.hi, sizeFrom: "option prices" }, instants, fractal.nowMs) }));
  }, [fractal, zoomKey, spot]);
  const values = [spot, px, ...usablePaths.flatMap((p) => [p.waypoints[0].price, p.target]), ...shown.map((l) => l.price), ...(hasMove ? [bandLo as number, bandHi as number] : []),
    // A secondary set (an engine "in testing") is clipped to the plot, never fitted into the price axis.
    ...envelopeDomain((fractal?.envelopes ?? []).map((s) => ({ ...s, ranges: s.ranges.filter((r) => envRanges.some((e) => e.set === s && e.r === r)) }))),
    ...past.flatMap((c) => [c.h, c.l]), ...zoomRanges.flatMap((r) => [r.lo, r.hi]), ...pricedBands.flatMap((b) => [b.lo, b.hi])].filter((v) => Number.isFinite(v));
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo || Math.abs(spot) * 0.01 || 1) * 0.04;
  const scale = niceScale(lo - pad, hi + pad, plotH >= 480 ? 8 : 6);
  const yOf = (price: number) => plotB - ((price - scale.min) / (scale.max - scale.min)) * plotH;
  const xOf = (t: number) => xNow + Math.max(0, Math.min(1, t)) * (xEnd - xNow);

  // Time axis: past candles, NOW, each step; labels kept where they do not touch.
  const pastW = xNow - plotL;
  const slotW = past.length ? (pastW - 6) / past.length : 0;
  const candleX = (i: number) => plotL + 3 + (i + 0.5) * slotW;
  const pastTicks = past.map((c, i) => ({ t: i, text: axisTickLabel(c.label) }));
  const pastIdx = new Set(xTickIndexes(pastTicks.length, pastW, Math.max(0, ...pastTicks.map((t) => t.text.length)) * 6.4 + 8));
  const tickW = (s: string) => s.length * 6.2 + 4;
  type Tick = { x: number; w: number; text: string; priority: number };
  const tickItems: Tick[] = fractal
    ? [
      { x: xNow, w: tickW("NOW"), text: "NOW", priority: 0 },
      ...axis.bands.map((b, i) => {
        const text = shortDay(b.endIso);
        return { x: b.x1, w: tickW(text), text, priority: 1 + (axis.bands.length - i) };
      }),
      ...axis.steps.map((s, i) => ({ x: s.x1, w: tickW(s.label), text: s.label, priority: 10 + i })),
      ...past.map((c, i) => (pastIdx.has(i) ? { x: candleX(i), w: tickW(pastTicks[i].text), text: pastTicks[i].text, priority: 30 + (past.length - i) } : null)).filter(Boolean) as Array<{ x: number; w: number; text: string; priority: number }>,
    ]
    : usablePaths.length ? (() => {
      const longest = usablePaths.reduce((a, b) => (a.waypoints.length >= b.waypoints.length ? a : b));
      const ts = longest.waypoints.map((w) => ({ t: w.t, text: axisTickLabel(w.label) }));
      const idx = new Set(xTickIndexes(ts.length, plotW - 26, Math.max(0, ...ts.map((t) => t.text.length)) * 6.4 + 10));
      return ts.map((t, i) => (idx.has(i) ? { x: xOf(t.t), w: tickW(t.text), text: t.text, priority: i } : null)).filter(Boolean) as Array<{ x: number; w: number; text: string; priority: number }>;
    })() : [];
  const ticks = pickTicks(tickItems.map((t) => ({ ...t, x: Math.max(plotL + t.w / 2, Math.min(box.w - t.w / 2 - 1, t.x)) })), plotL - 2, box.w);

  // Gutter labels: path ends, the price, and the named levels, spaced so none touches another.
  const labelIn: LabelIn[] = [
    ...(phone ? [] : [...endLabels.map((l) => ({ id: `path:${l.e.path.kind}`, y: yOf(l.e.path.target), h: l.h })), { id: "price", y: yOf(px), h: LEVEL_ROW }]),
    ...groups.map((g) => ({ id: `level:${g.id}`, y: yOf(g.price), h: g.h })),
  ];
  const placed = new Map(layoutLabels(labelIn, plotT - 4, plotB + 4, LABEL_GAP).map((p) => [p.id, p]));

  // Route geometry: stops spread evenly from NOW to the view's end. Even spacing says nothing about when.
  // Where two routes turn at one level at one spot, the later arrowhead slides along the level (separateTurns).
  const routeGeo = (() => {
    const raw = (routeList ?? []).map((r) => {
      const n = r.stops.length - 1;
      return r.stops.map((s, i) => ({ x: xNow + ((xEnd - xNow) * i) / Math.max(1, n), y: yOf(s.price), price: s.price }));
    });
    const sep = separateTurns(raw, ARROW_GAP, xNow + ARROW_GAP, xEnd - ARROW_GAP);
    return (routeList ?? []).map((r, i) => ({ r, pts: sep[i] }));
  })();
  // Labels at the turns, so every level a route turns at is named where it turns (re-review of PR #344). Wide: the
  // level, its price and the leg's change ("WEEK R1 7,480 · +1.5%"), the last leg the total by the chart's date.
  // Phone: no label on the routes (the gutter names the key levels, the "Turns:" list every turn). Kept off each other; a label
  // with no free spot is left out and the turn is named in the legend instead.
  // An area's edge is named with the area's own tag, the same words as the gutter ("UNUSUAL-VOLUME AREA LOW EDGE").
  const turnName = (st: { kind: string | null; edge?: "low" | "high" }) => (st.kind ? (st.edge ? `${modelLevelTag(st.kind, levelSource)} ${st.edge === "low" ? "LOW" : "HIGH"} EDGE` : modelLevelTag(st.kind, levelSource)) : "");
  // Spots around a point for a w x h label, nearest first: above, below, right, left, then the four corners.
  const spotsNear = (px0: number, py0: number, w: number, h: number, gaps: number[]) => gaps.flatMap((g) => [
    { x: px0 - w / 2, y: py0 - h - g }, { x: px0 - w / 2, y: py0 + g }, { x: px0 + g, y: py0 - h / 2 }, { x: px0 - w - g, y: py0 - h / 2 },
    { x: px0 + g, y: py0 - h - g }, { x: px0 + g, y: py0 + g }, { x: px0 - w - g, y: py0 - h - g }, { x: px0 - w - g, y: py0 + g },
  ]);
  const turnItems: Array<{ id: string; w: number; h: number; text: string; kind: PathKind; namesTurn: boolean; spots: Array<{ x: number; y: number }> }> = [];
  if (fractal && !phone) {
    const named = new Set<string>();
    for (const { r, pts } of routeGeo) r.legs.forEach((lg, i) => {
      const a = pts[i], b = pts[i + 1], stop = r.stops[i + 1];
      const last = i === r.legs.length - 1;
      const key = stop.kind ? `${stop.kind}@${stop.price}` : null;
      const first = key != null && !named.has(key);
      if (key) named.add(key);
      let text: string;
      // A label that names the level turned at (a level's first turn).
      let namesTurn = false;
      if (last && r.kind !== "base") text = `${pctText(r.totalPct)} ${byWords}`.trim();
      else { text = first ? `${turnName(stop)} ${chartPrice(stop.price)} · ${pctText(lg.pct)}` : pctText(lg.pct); namesTurn = first; }
      const w = textWidth(text, ROUTE_LABEL_PX, 700, family) + 8, h = 17;
      const atTurn = spotsNear(b.x, b.y, w, h, [9, 16, 26]);
      const atMid = [0.5, 0.35, 0.65].flatMap((f) => spotsNear(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, w, h, [7, 14, 24]));
      turnItems.push({ id: `${r.kind}:${i}`, w, h, text, kind: r.kind, namesTurn, spots: stop.kind ? [...atTurn, ...atMid] : atMid });
    });
    // The labels that name a turn are placed first, so they get the spots nearest their turn; a leg's change or a
    // route's total goes where room is left (review of #344: at 768 px a bear total took the spot by a named turn's
    // arrowhead). The sort is stable: within each group, the order is the routes' own.
    turnItems.sort((a, b) => Number(b.namesTurn) - Number(a.namesTurn));
  }
  // Nothing on the routes is covered: every arrowhead and route point after the first, and each leg along its length
  // (shared routeObstacles). A label with no clear spot is left out and named in the "Turns:" list under the chart.
  const routeBlocks = routeGeo.length ? routeObstacles(routeGeo.map((g) => g.pts)) : [];
  const legLabels: ReturnType<typeof placeLabels> = turnItems.length ? placeLabels(turnItems, routeBlocks, { x: xNow, y: plotT, w: plotR - xNow, h: plotH }) : [];
  const legText = new Map<string, { text: string; kind: PathKind }>(turnItems.map((t) => [t.id, { text: t.text, kind: t.kind }] as const));
  const droppedTurns = legLabels.filter((l) => "dropped" in l).length;
  const turnWords = (routeList ?? []).map((r) => {
    const t = r.stops.slice(1, -1).map((st) => `${turnName(st)} ${chartPrice(st.price)}`);
    const name = r.kind === "bull" ? "Upper path" : r.kind === "base" ? "Base path" : "Lower path";
    return `${name}${t.length ? ` turns at ${t.join(", then ")}` : " goes straight to its end"}`;
  });

  const zeroGamma = levels.find((l) => l.kind === "zeroGamma")?.price;
  const bandGap = hasMove && moveSource === "implied-atm" ? expiryGapShort(moveExpiry, viewEnd) : null;
  const more = moreLevelsNote(hiddenCount);
  const scaledAny = zoomRanges.some((r) => r.scaled);
  const areas = levels.filter((l) => l.band);
  const boxTag = box3 ? `Middle range ${chartPrice(box3.lo)} to ${chartPrice(box3.hi)}: ${box3.widthPct.toFixed(1)}% wide${boxOdds != null ? ` · option prices imply ${boxOdds}% odds of a close inside ${oddsBy}` : " · close odds not read"}` : null;
  // On a phone the middle range is said under "How to read this chart", not on the routes.
  const boxTagLines = boxTag && box.w > 0 && !phone ? wrapWords(boxTag, Math.max(120, Math.min(plotW - 8, 420)), (t) => textWidth(t, ROUTE_LABEL_PX, 600, family)) : [];
  // The middle-range box's label sits inside the box when it fits there, else just above or below it.
  const boxLabelPos = (() => {
    if (!box3 || !boxTagLines.length) return null;
    const h = boxTagLines.length * 15 + 4, w = Math.max(...boxTagLines.map((t) => textWidth(t, ROUTE_LABEL_PX, 600, family))) + 8;
    const yTop = yOf(box3.hi), yBot = yOf(box3.lo);
    // Inside the box (left, then right) when it is tall enough, else just above or below it, left then right; never
    // on a turn label, an arrowhead or a route leg (the same obstacles as the turn labels).
    const xR = Math.max(xNow + 4, xEnd - w - 4);
    const inside = yBot - yTop >= h + 4;
    const spots = [
      ...(inside ? [{ x: xNow + 4, y: yTop + 2 }, { x: xR, y: yTop + 2 }, { x: xNow + 4, y: yBot - h - 2 }, { x: xR, y: yBot - h - 2 }] : []),
      { x: xNow + 4, y: yTop - h - 2 }, { x: xR, y: yTop - h - 2 }, { x: xNow + 4, y: yBot + 2 }, { x: xR, y: yBot + 2 },
    ];
    const obstacles = [...routeBlocks, ...legLabels.filter((l): l is { id: string; x: number; y: number } => !("dropped" in l)).map((l) => ({ x: l.x, y: l.y, w: textWidth(legText.get(l.id)?.text ?? "", ROUTE_LABEL_PX, 700, family) + 8, h: 17 }))];
    const fitIn = spots.find((s) => s.y >= plotT && s.y + h <= plotB && s.x + w <= plotR && !obstacles.some((o) => s.x < o.x + o.w && o.x < s.x + w && s.y < o.y + o.h && o.y < s.y + h));
    return fitIn ? { ...fitIn, w, h } : null;
  })();

  return (
    <div className="min-w-0" data-testid="batcave-chart-block">
      <div ref={ref} data-bc-chart-host="" className={`relative w-full ${fractal ? "h-[440px] sm:h-[680px] lg:h-[820px] xl:h-[880px]" : "h-[460px] sm:h-[580px] xl:h-[640px]"}`} data-testid="batcave-chart" data-no-swipe data-view={fractal?.view ?? horizon} data-merged={fractal?.merged?.join(",") || undefined}>
        {empty ? (
          <div className="flex h-full items-center justify-center rounded border border-border/30 px-4 text-center text-[13px] text-muted-foreground" data-testid="batcave-chart-empty">
            {moveWhy ? `No paths drawn: the expected move was not read (${moveWhy}).` : "No paths to draw. The model sent no price or no path for this view."}
          </div>
        ) : box.w > 0 && (
          <>
            <svg width={box.w} height={box.h} className="absolute inset-0" role="img"
              aria-label={`${fractal ? "Nested priced ranges and routes" : "Three projection paths"} from ${chartPrice(spot)}: ${ends.map((e) => e.label.head.toLowerCase()).join(", ")}. Each ends at the ${moveName(moveSource)} or at the price. Not a forecast.`}>
              <defs>
                <pattern id={`hatch-${uid}`} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1={0} y1={0} x2={0} y2={6} stroke={BOX_COLOR} strokeWidth={1.4} strokeOpacity={0.55} />
                </pattern>
                <clipPath id={`plot-${uid}`}><rect x={plotL} y={plotT} width={plotW} height={plotH} /></clipPath>
                <pattern id={`area-${uid}`} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
                  <line x1={0} y1={0} x2={0} y2={7} stroke="#fb923c" strokeWidth={1.2} strokeOpacity={0.45} />
                </pattern>
                {(["bull", "base", "bear"] as PathKind[]).map((k) => (
                  <marker key={k} id={`arrow-${k}-${uid}`} viewBox="0 0 10 10" refX={8} refY={5} markerUnits="userSpaceOnUse" markerWidth={ARROW_PX} markerHeight={ARROW_PX} orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" fill={PATH_COLOR[k]} fillOpacity={0.85} />
                  </marker>
                ))}
              </defs>

              {/* The header: what each side is and which time axis this is, then one tag per envelope end. */}
              {headLines.map((t, i) => (
                <text key={`hd-${i}`} x={plotL} y={14 + i * 14} fontSize={HEAD_PX} fill="#cbd5e1" data-testid={i === 0 ? "batcave-chart-head" : undefined}>{t}</text>
              ))}
              {tagIn.map((t) => {
                const r = tagRows.find((x) => x.id === t.id);
                if (!r) return null;
                const y0 = tagsTop + r.row * (TAG_H + 4);
                const ax = t.e.xe, ay = yOf(t.e.r.hi);
                if (phone) return (
                  <text key={`tag-${t.id}`} data-testid={`batcave-chart-envelope-tag-${t.e.r.seg}`} x={r.x + 3} y={y0 + 12} fontSize={12} fontWeight={600} fill="#cbd5e1" style={{ fontVariantNumeric: "tabular-nums" }}>{t.t.head} <tspan fill="#f8fafc">{t.t.range}</tspan><title>{t.t.full}</title></text>
                );
                return (
                  <g key={`tag-${t.id}`} data-testid={`batcave-chart-envelope-tag-${t.e.r.seg}`}>
                    <line x1={Math.min(Math.max(ax, r.x + 4), r.x + t.w - 4)} y1={y0 + TAG_H} x2={ax} y2={ay} stroke={ENV_COLOR} strokeOpacity={0.35} strokeDasharray="2 3" />
                    <rect x={r.x} y={y0} width={t.w} height={TAG_H} rx={4} fill={CHART_BG} stroke={ENV_COLOR} strokeOpacity={t.e.r.seg === zoomKey ? 0.9 : 0.35} strokeWidth={t.e.r.seg === zoomKey ? 1.5 : 1} />
                    <text x={r.x + 3} y={y0 + 12} fontSize={11} fontWeight={600} fill="#e2e8f0">{t.t.head}</text>
                    <text x={r.x + 3} y={y0 + 26} fontSize={12} fontWeight={600} fill="#f8fafc" style={{ fontVariantNumeric: "tabular-nums" }}>{t.t.range}</text>
                    <title>{t.t.full}</title>
                  </g>
                );
              })}

              {/* Which side of the turning point: a faint tint, named in the legend. */}
              {gammaZone === "y-" && zeroGamma != null && yOf(zeroGamma) < plotB && (
                <rect x={plotL} y={Math.max(plotT, yOf(zeroGamma))} width={plotW} height={plotB - Math.max(plotT, yOf(zeroGamma))} fill="#ef4444" fillOpacity={0.04} />
              )}
              {gammaZone === "y+" && zeroGamma != null && yOf(zeroGamma) > plotT && (
                <rect x={plotL} y={plotT} width={plotW} height={Math.min(plotB, yOf(zeroGamma)) - plotT} fill="#22c55e" fillOpacity={0.035} />
              )}

              {/* Even, round price ticks. */}
              {scale.ticks.map((t) => (
                <g key={`tick-${t}`}>
                  <line x1={plotL} x2={plotR} y1={yOf(t)} y2={yOf(t)} stroke="#1e293b" strokeWidth={1} />
                  <text x={plotL - 6} y={yOf(t) + 4} opacity={phone && Math.abs(yOf(t) - yOf(px)) < 16 ? 0 : undefined} textAnchor="end" fontSize={11} fill="#94a3b8" style={{ fontVariantNumeric: "tabular-nums" }}>{chartPrice(t)}</text>
                </g>
              ))}
              {/* The plot's own box, drawn empty: CI measures it against the chart's width (at least 55% on a phone). */}
              <rect data-testid="batcave-chart-plot" x={plotL} y={plotT} width={plotW} height={plotH} fill="none" pointerEvents="none" />
              <line x1={plotL} x2={plotL} y1={plotT} y2={plotB} stroke="#334155" />
              <line x1={plotL} x2={plotR} y1={plotB} y2={plotB} stroke="#334155" />

              {/* Band dividers: where each horizon ends on the step axis. */}
              {axis.bands.map((b) => (
                <line key={`bd-${b.key}`} x1={b.x1} x2={b.x1} y1={plotT} y2={plotB} stroke="#475569" strokeOpacity={0.5} strokeDasharray="1 4" />
              ))}

              {/* Unusual-volume areas: hatched bands across the chart (orange + hatch: colour and pattern). */}
              {areas.map((a) => {
                const yA = yOf(a.band!.high), yB = yOf(a.band!.low);
                if (yB < plotT || yA > plotB) return null;
                const top2 = Math.max(plotT, yA), h2 = Math.max(2, Math.min(plotB, yB) - top2);
                return (
                  <g key={`area-${a.kind}`} data-testid="batcave-chart-area">
                    <rect x={plotL} y={top2} width={plotW} height={h2} fill="#fb923c" fillOpacity={0.07} />
                    <rect x={plotL} y={top2} width={plotW} height={h2} fill={`url(#area-${uid})`} />
                  </g>
                );
              })}

              {/* The view's option-priced bands: one hue, the widest faintest; each band's edges are priced in the note under the chart. */}
              {pricedBands.map((b) => {
                const pts = b.pts.map((q) => ({ x: xOfTime(axis.steps, q.ms) ?? xNow, lo: q.lo, hi: q.hi }));
                const up = pts.map((q) => `${q.x.toFixed(1)},${yOf(q.hi).toFixed(1)}`), dn = pts.map((q) => `${q.x.toFixed(1)},${yOf(q.lo).toFixed(1)}`).reverse();
                return <polygon key={`pb-${b.coverage}`} data-testid={`batcave-chart-band-${Math.round(b.coverage * 100)}`} points={[...up, ...dn].join(" ")} fill="#94a3b8" fillOpacity={b.coverage === 0.5 ? 0.12 : b.coverage === 0.75 ? 0.08 : 0.055} stroke="#94a3b8" strokeOpacity={0.3} strokeWidth={0.8} />;
              })}
              {/* The envelopes: each horizon's priced range opening from the price to its date (nested), widest first. */}
              {envRanges.slice().sort((a, b) => (b.r.hi - b.r.lo) - (a.r.hi - a.r.lo)).map(({ set, r, xe }) => {
                // Price-and-time outline from the memo; x of each instant on the step axis, the end bar at the range's own date.
                const pts = (envOutline.get(`${set.id}:${r.seg}`) ?? []).map((p) => ({ x: xOfTime(axis.steps, p.ms) ?? xNow, lo: p.lo, hi: p.hi }));
                const up = pts.map((p) => `${p.x.toFixed(1)},${yOf(p.hi).toFixed(1)}`);
                const dn = pts.map((p) => `${p.x.toFixed(1)},${yOf(p.lo).toFixed(1)}`).reverse();
                const zoomed = r.seg === zoomKey;
                const col = set.secondary ? "#facc15" : ENV_COLOR;
                return (
                  <g key={`env-${set.id}-${r.seg}`} data-testid={set.secondary ? `batcave-chart-envelope-secondary-${r.seg}` : `batcave-chart-envelope-${r.seg}`} clipPath={set.secondary ? `url(#plot-${uid})` : undefined}>
                    {/* The view's own horizon drawn strongest (solid, brighter); the shorter ones nested inside, dashed and lighter. */}
                    <polygon points={[...up, ...dn].join(" ")} fill={set.secondary ? "none" : ENV_COLOR} fillOpacity={set.secondary ? 0 : zoomed ? 0.07 : 0.03}
                      stroke={col} strokeOpacity={set.secondary ? 0.6 : zoomed ? 0.9 : 0.45} strokeWidth={set.secondary ? 1 : zoomed ? 2 : 1.1} strokeDasharray={set.secondary ? "1 3" : zoomed ? undefined : "5 3"} data-current={zoomed && !set.secondary ? "true" : undefined} />
                    {/* The range on its date: an end bar from low to high. */}
                    <line x1={xe} x2={xe} y1={yOf(r.hi)} y2={yOf(r.lo)} stroke={col} strokeOpacity={0.7} strokeWidth={set.secondary ? 1 : 2} />
                    <line x1={xe - 4} x2={xe + 4} y1={yOf(r.hi)} y2={yOf(r.hi)} stroke={col} strokeOpacity={0.7} strokeWidth={2} />
                    <line x1={xe - 4} x2={xe + 4} y1={yOf(r.lo)} y2={yOf(r.lo)} stroke={col} strokeOpacity={0.7} strokeWidth={2} />
                  </g>
                );
              })}
              {/* The move band of this view, kept for the readers that look for it; drawn as the zoomed envelope above. */}
              {hasMove && <g data-testid="batcave-chart-move-band" data-lo={bandLo ?? undefined} data-hi={bandHi ?? undefined} />}

              {/* Level lines, each joined to its name in the gutter. The nearest to the price glows at full
                  brightness; the others are drawn at about 60%. The glow is a wide soft copy of the line under
                  it whose opacity pulses slowly (index.css .bc-near-glow; still under prefers-reduced-motion).
                  Two levels at one price are one line in the nearest's (else the key level's) colour. Levels not
                  named are faint lines, named in the list under the chart. */}
              {hidden.filter((l) => !LIST_ONLY.has(l.kind) && !l.band).map((l) => {
                const y = yOf(l.price);
                if (y < plotT || y > plotB) return null;
                return <line key={`hl-${l.kind}`} x1={plotL} x2={plotR} y1={y} y2={y} stroke={levelColor(l.kind)} strokeOpacity={0.22} strokeWidth={1} strokeDasharray={dashOf(l.kind, false)} />;
              })}
              {groups.map((g) => {
                const p = placed.get(`level:${g.id}`);
                const lead = g.levels.find((l) => l.kind === nearest) ?? g.levels.find((l) => KEY_KINDS.has(l.kind)) ?? g.levels[0];
                const c = levelColor(lead.kind), y = yOf(g.price), key = KEY_KINDS.has(lead.kind);
                const near = g.near, dim = nearest != null && !near ? 0.6 : 1;
                return (
                  <g key={`lv-${g.id}`} data-nearest={near ? "true" : undefined}>
                    {/* A band that fades out above and below the line. A rect, not a blurred line: a filter on a flat line has no box to draw in. */}
                    {near && (
                      <>
                        <defs>
                          <linearGradient id={glowId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stopColor={c} stopOpacity={0} />
                            <stop offset="0.5" stopColor={c} stopOpacity={0.9} />
                            <stop offset="1" stopColor={c} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <rect className="bc-near-glow" x={plotL} y={y - 9} width={plotW} height={18} fill={`url(#${glowId})`} data-testid="batcave-chart-nearest-glow" />
                      </>
                    )}
                    <line x1={plotL} x2={plotR} y1={y} y2={y} stroke={c} strokeOpacity={near ? 1 : (key ? 0.95 : 0.7) * dim} strokeWidth={near ? 2.2 : key ? 1.6 : 1.1} strokeDasharray={near ? undefined : dashOf(lead.kind, key)} />
                    {p && <line x1={plotR} y1={y} x2={labelX - 3} y2={p.labelY} stroke={c} strokeOpacity={near ? 1 : 0.8 * dim} strokeWidth={near ? 1.6 : 1} />}
                  </g>
                );
              })}

              {/* Real candles left of NOW: filled, the normal way (green up, red down). */}
              {past.map((c, i) => {
                const x = candleX(i), w = Math.max(2, Math.min(14, slotW * 0.62));
                const up = c.c >= c.o, col = up ? "#22c55e" : "#ef4444";
                const yT = yOf(Math.max(c.o, c.c)), yB2 = yOf(Math.min(c.o, c.c));
                return (
                  <g key={`pc-${c.key}`} data-testid="batcave-chart-real-candle" opacity={c.partial ? 0.7 : 1}>
                    <line x1={x} x2={x} y1={yOf(c.h)} y2={yOf(c.l)} stroke={col} strokeWidth={1.2} />
                    <rect x={x - w / 2} y={yT} width={w} height={Math.max(1.5, yB2 - yT)} fill={col} />
                  </g>
                );
              })}
              {/* Where real price met a level before (the level record): a ring where it turned, a cross where it went through. */}
              {(fractal?.turns ?? []).map((m, i) => {
                const idx = past.findIndex((c) => c.key === m.candleKey);
                if (idx < 0) return null;
                const x = candleX(idx), y = yOf(m.price);
                return m.outcome === "held"
                  ? <circle key={`tm-${i}`} cx={x} cy={y} r={5} fill="none" stroke="#fde047" strokeWidth={2} data-testid="batcave-chart-turn-held"><title>{m.label}</title></circle>
                  : <path key={`tm-${i}`} d={`M ${x - 4} ${y - 4} L ${x + 4} ${y + 4} M ${x - 4} ${y + 4} L ${x + 4} ${y - 4}`} stroke="#fde047" strokeWidth={2} data-testid="batcave-chart-turn-broke"><title>{m.label}</title></path>;
              })}

              {/* NOW. */}
              {fractal && <line x1={xNow} x2={xNow} y1={plotT} y2={plotB} stroke={PRICE_COLOR} strokeOpacity={0.6} strokeDasharray="4 3" data-testid="batcave-chart-now" />}

              {/* Range boxes in the zoomed band: hollow, hatched, dashed. Projected, not prices. */}
              {zoomRanges.map((r, i) => {
                const st = axis.steps.find((s) => s.startMs === r.startMs && s.endMs === r.endMs);
                if (!st) return null;
                const x = (st.x0 + st.x1) / 2, w = Math.max(6, Math.min(22, (st.x1 - st.x0) * 0.6));
                const yT = yOf(r.bodyHi), yB2 = yOf(r.bodyLo);
                return (
                  <g key={`rc-${i}`} data-testid="batcave-chart-range-candle" data-scaled={r.scaled ? "true" : "false"}>
                    <line x1={x} x2={x} y1={yOf(r.hi)} y2={yT} stroke={BOX_COLOR} strokeOpacity={0.8} strokeDasharray="2 2" />
                    <line x1={x} x2={x} y1={yB2} y2={yOf(r.lo)} stroke={BOX_COLOR} strokeOpacity={0.8} strokeDasharray="2 2" />
                    <line x1={x - w / 3} x2={x + w / 3} y1={yOf(r.hi)} y2={yOf(r.hi)} stroke={BOX_COLOR} strokeOpacity={0.8} />
                    <line x1={x - w / 3} x2={x + w / 3} y1={yOf(r.lo)} y2={yOf(r.lo)} stroke={BOX_COLOR} strokeOpacity={0.8} />
                    <rect x={x - w / 2} y={yT} width={w} height={Math.max(2, yB2 - yT)} fill={`url(#hatch-${uid})`} stroke={BOX_COLOR} strokeWidth={1.5} strokeOpacity={0.95} strokeDasharray={r.scaled ? "2 2" : "4 2"} />
                  </g>
                );
              })}

              {/* The middle range: a shaded box between the nearest level above and below, inside the move. */}
              {box3 && (
                <g data-testid="batcave-chart-chop-box" data-odds-flagged={oddsFlag ? "true" : undefined} data-odds-excess={boxRead.excess != null ? boxRead.excess.toFixed(8) : boxRead.overShown != null ? `shown+${boxRead.overShown}` : undefined}>
                  <rect x={xNow} y={yOf(box3.hi)} width={Math.max(4, xEnd - xNow)} height={Math.max(2, yOf(box3.lo) - yOf(box3.hi))} fill={PATH_COLOR.base} fillOpacity={0.09} stroke={PATH_COLOR.base} strokeOpacity={0.55} strokeDasharray="6 4" />
                  {boxLabelPos && (
                    <g data-testid="batcave-chart-chop-label">
                      <rect x={boxLabelPos.x} y={boxLabelPos.y} width={boxLabelPos.w} height={boxLabelPos.h} rx={3} fill={CHART_BG} fillOpacity={0.82} />
                      {boxTagLines.map((t, i) => <text key={i} x={boxLabelPos.x + 4} y={boxLabelPos.y + 13 + i * 15} fontSize={ROUTE_LABEL_PX} fontWeight={600} fill="#a5f3fc">{t}</text>)}
                    </g>
                  )}
                </g>
              )}

              {/* The current price: the page's freshest. The dot where the routes start is the model's own read. */}
              <line x1={plotL} x2={plotR} y1={yOf(px)} y2={yOf(px)} stroke={PRICE_COLOR} strokeOpacity={0.75} strokeWidth={1} />
              {placed.get("price") && <line x1={plotR} y1={yOf(px)} x2={labelX - 3} y2={(placed.get("price") as { labelY: number }).labelY} stroke={PRICE_COLOR} strokeOpacity={0.8} strokeWidth={1} />}

              {/* Routes: bold faded arrows from level to level, ending at the edge of the move (or back at the price).
                  Without the nested drawing the three paths are straight lines, as before. */}
              {ends.map((e) => {
                const k = e.path.kind, c = PATH_COLOR[k];
                const geo = routeGeo.find((g) => g.r.kind === k);
                const p = placed.get(`path:${k}`);
                const yEnd = yOf(e.path.target);
                return (
                  <g key={`path-${k}`} data-testid={`batcave-chart-path-${k}`}>
                    {geo
                      ? geo.pts.slice(1).map((b, i) => {
                        const a = geo.pts[i];
                        return <line key={i} data-testid="batcave-chart-route-leg" data-route={k} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={c} strokeOpacity={0.6} strokeWidth={4.2} strokeDasharray={PATH_DASH[k]} strokeLinecap="round" markerEnd={`url(#arrow-${k}-${uid})`} />;
                      })
                      : <path data-testid="batcave-chart-route-path" d={e.path.waypoints.map((w, i) => `${i ? "L" : "M"} ${xOf(w.t).toFixed(1)} ${yOf(w.price).toFixed(1)}`).join(" ")} fill="none" stroke={c} strokeWidth={2.8} strokeDasharray={PATH_DASH[k]} strokeLinecap="round" strokeLinejoin="round" />}
                    {p && <line x1={xEnd + 7} y1={yEnd} x2={labelX - 3} y2={p.labelY} stroke={c} strokeOpacity={0.8} strokeWidth={1} />}
                    <EndMarker kind={k} x={xEnd} y={yEnd} />
                  </g>
                );
              })}
              {legLabels.map((l) => {
                if ("dropped" in l) return null;
                const t = legText.get(l.id);
                if (!t) return null;
                const w = textWidth(t.text, ROUTE_LABEL_PX, 700, family) + 8;
                return (
                  <g key={`ll-${l.id}`} data-testid="batcave-chart-leg-label">
                    <rect x={l.x} y={l.y} width={w} height={17} rx={3} fill={CHART_BG} fillOpacity={0.85} />
                    <text x={l.x + 4} y={l.y + 13} fontSize={ROUTE_LABEL_PX} fontWeight={700} fill={PATH_COLOR[t.kind]}>{t.text}</text>
                  </g>
                );
              })}
              <circle cx={xNow} cy={yOf(spot)} r={5} fill={PRICE_COLOR} stroke="#030712" strokeWidth={2} />

              {/* Time ticks. */}
              {ticks.map((t, i) => (
                <text key={`x-${i}`} x={t.x} y={plotB + 18} fontSize={11} fill={t.text === "NOW" ? PRICE_COLOR : "#94a3b8"} fontWeight={t.text === "NOW" ? 700 : 400}
                  textAnchor="middle" style={{ fontVariantNumeric: "tabular-nums" }}>{t.text}</text>
              ))}
            </svg>

            {/* Names in the gutter. Level names are buttons: tap for what the level is. */}
            {endLabels.map((l) => {
              const e = l.e;
              const p = placed.get(`path:${e.path.kind}`);
              if (!p) return null;
              // The glossary defines the top and bottom of the priced move for a session read from same-day
              // option prices. An estimated or assumed move, or a longer view, is not that, so it is plain text.
              const defined = e.path.kind !== "base" && moveSource === "0dte-straddle" && horizon === "daily";
              const body = (
                <>
                  {l.head.map((t, i) => <span key={`h${i}`} className="block whitespace-nowrap font-semibold" style={{ ...nameStyle, color: PATH_COLOR[e.path.kind] }}>{t}</span>)}
                  {l.aim.map((t, i) => <span key={`a${i}`} className={`block whitespace-nowrap text-slate-300 ${defined ? "underline decoration-dotted decoration-slate-500 underline-offset-2" : ""}`} style={nameStyle}>{t}</span>)}
                  {l.aim2.map((t, i) => <span key={`b${i}`} className={`block whitespace-nowrap ${l.routed ? "font-semibold" : "text-slate-300"}`} style={{ ...nameStyle, color: l.routed ? PATH_COLOR[e.path.kind] : undefined }}>{t}</span>)}
                </>
              );
              return (
                <div key={`pl-${e.path.kind}`} className="absolute tabular-nums" style={{ left: labelX, top: p.labelY - p.h / 2, width: labelW, height: p.h }} data-testid={`batcave-chart-end-${e.path.kind}`}>
                  {defined
                    ? <DefineLevel label={e.path.kind === "bull" ? "TOP OF THE PRICED MOVE" : "BOTTOM OF THE PRICED MOVE"} value={chartPrice(e.path.target)} sub={`${e.path.target >= spot ? "+" : "-"}${chartPoints(e.path.target - spot)} points`} color={PATH_COLOR[e.path.kind]} wrap>{body}</DefineLevel>
                    : body}
                </div>
              );
            })}
            {(() => {
              const p = placed.get("price");
              // A phone carries the price on the price axis, as a trading app does, so it takes no label's room.
              if (phone) return (
                <div className="absolute rounded bg-amber-400 text-center font-bold tabular-nums text-black" style={{ left: 0, top: yOf(px) - 9, width: plotL - 3, height: 18, fontSize: 11, lineHeight: "18px" }} data-testid="batcave-chart-price" aria-label={`Price ${chartPrice(px)}`}><span className="block">{chartPrice(px)}</span></div>
              );
              return p ? (
                <div className="absolute tabular-nums" style={{ left: labelX, top: p.labelY - p.h / 2, width: labelW, height: p.h }} data-testid="batcave-chart-price">
                  <span className="block whitespace-nowrap font-bold tracking-wide text-amber-400" style={nameStyle}>PRICE</span>
                  <span className="block whitespace-nowrap font-semibold text-amber-300" style={priceStyle}>{chartPrice(px)}</span>
                </div>
              ) : null;
            })()}
            {groups.map((g) => {
              const p = placed.get(`level:${g.id}`);
              if (!p) return null;
              const near = g.near, dimmed = nearest != null && !near;
              const tint = (col: string) => (dimmed ? dimLabelColor(col, CHART_BG) : col);
              const priceColor = tint("#f1f5f9"), subColor = tint("#94a3b8"), pastColor = tint("#fcd34d");
              const nearLevel = g.levels.find((l) => l.kind === nearest) ?? g.levels[0];
              const bandOf = g.levels.find((l) => l.band)?.band ?? null;
              return (
                <div key={`ll-${g.id}`} className={`absolute tabular-nums${near ? " bc-near-label" : ""}`} style={{ left: labelX, top: p.labelY - p.h / 2, width: labelW, height: p.h }} data-testid={`batcave-chart-level-${g.id}`} data-nearest={near ? "true" : undefined}>
                  {/* A div, not a span: the CI check measures every span in a label as its text. */}
                  {near && <div className="bc-near-halo" style={{ backgroundColor: levelColor(nearLevel.kind) }} aria-hidden />}
                  {near && <span className="block whitespace-nowrap" style={{ height: NEAR_TAG_H, lineHeight: "12px" }}><span className="bc-near-tag" data-testid="batcave-chart-nearest-tag">NEAREST</span></span>}
                  {g.levels.map((l, i) => {
                    const tag = modelLevelTag(l.kind, levelSource), d = l.price - px, last = i === g.levels.length - 1;
                    // Dimmed names are solid colours mixed toward the background, never under 4.5 to 1 against it (shared/modelLead.ts).
                    const c = dimmed ? dimLabelColor(levelColor(l.kind), CHART_BG) : levelColor(l.kind);
                    return (
                      <DefineLevel label={tag} key={l.kind} value={bandOf ? `${chartPrice(bandOf.low)} to ${chartPrice(bandOf.high)}` : chartPrice(l.price)} sub={`${d >= 0 ? "+" : "-"}${chartPoints(d)} points`} color={levelColor(l.kind)} wrap>
                        {/* Two levels at one price: one label, both names, each still its own tap target, one price under the last. */}
                        <span className="flex flex-col justify-center" style={{ height: g.heights[i] }}>
                          {g.names[i].map((t, k) => <span key={k} className="block whitespace-nowrap font-semibold tracking-wide underline decoration-dotted decoration-slate-500 underline-offset-2" style={{ ...nameStyle, color: c }}>{t}</span>)}
                          {last && <span className="block whitespace-nowrap font-semibold" style={{ ...priceStyle, color: priceColor }}>{bandOf && !phone ? `${chartPrice(bandOf.low)}-${chartPrice(bandOf.high)}` : chartPrice(g.price)} <span className="font-normal" style={{ fontSize: type.name, color: subColor }}>{d >= 0 ? "+" : "-"}{chartPoints(d)}</span></span>}
                          {last && g.past.map((t, k) => <span key={`past${k}`} className="block whitespace-nowrap" style={{ ...nameStyle, color: pastColor }}>{t}</span>)}
                        </span>
                      </DefineLevel>
                    );
                  })}
                </div>
              );
            })}
          </>
        )}
      </div>

      {phone && !empty && (
        // Where each path ends, its change and its odds: three tiles under the chart, each line's own dash and shape.
        <div className="mt-2 grid grid-cols-3 gap-1.5" data-testid="batcave-chart-ends">
          {[...endLabels].sort((x, y) => y.e.path.target - x.e.path.target).map((l) => {
            const k = l.e.path.kind;
            const tile = (
              <span className="block min-w-0 text-left tabular-nums">
                <Swatch kind={k} />
                <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">{k === "bull" ? "Upper path" : k === "bear" ? "Lower path" : "Base path"}</span>
                <span className="block text-[15px] font-semibold leading-snug text-foreground">{chartPrice(l.e.path.target)}</span>
                {l.move1 && <span className="block text-[11px] leading-snug" style={{ color: PATH_COLOR[k] }}>{l.move1}</span>}
                {l.odd && <span className="block text-[11px] leading-snug text-muted-foreground">{l.odd}</span>}
              </span>
            );
            const defined = k !== "base" && moveSource === "0dte-straddle" && horizon === "daily";
            return (
              <div key={k} className="min-w-0 rounded-lg border border-border/50 bg-white/[0.02] px-2.5 py-2" data-testid={`batcave-chart-end-${k}`}>
                {defined ? <DefineLevel label={k === "bull" ? "TOP OF THE PRICED MOVE" : "BOTTOM OF THE PRICED MOVE"} value={chartPrice(l.e.path.target)} sub={`${l.e.path.target >= spot ? "+" : "-"}${chartPoints(l.e.path.target - spot)} points`} color={PATH_COLOR[k]} wrap>{tile}</DefineLevel> : tile}
              </div>
            );
          })}
        </div>
      )}
      {/* Copy image: a long card's picture ends after the chart (its legend and notes stay in the app); hidden, no layout.
          The caveats that qualify the chart (data-bc-image-caveat below) are drawn under the picture instead. */}
      <div hidden data-bc-image-key-end="" />
      {!empty && (
        // From 1920 px the notes go in two columns (three from 2560 px), each line short, where one thin column left the
        // rest of the card empty.
        <div className="mt-2 space-y-1.5 text-[12px] leading-snug text-muted-foreground wide:columns-2 wide:gap-x-8 ultra:columns-3 wide:[&>*]:break-inside-avoid" data-testid="batcave-chart-legend">
          {!phone && ends.map((e) => (
            <div key={`lg-${e.path.kind}`} className="flex gap-2">
              <Swatch kind={e.path.kind} />
              <span className="3xl:max-w-[66ch]"><span className="text-foreground">{e.legend}</span> <span className="text-muted-foreground">({PATH_STYLE_WORDS[e.path.kind]}{fractal ? ", faded with arrowheads" : ""})</span></span>
            </div>
          ))}
          {!odds && oddsWhy && <p data-testid="batcave-chart-odds-why">Odds not read: {oddsWhy}.</p>}
          {bandGap && <p>{bandGap}</p>}
          {phone && priceNote && <p className="text-foreground" data-testid="batcave-chart-price-gap">{livePriceGap(px, spot, modelAtMs)}</p>}
          {!phone && priceNote && <p data-testid="batcave-chart-price-note">{priceNote}</p>}
          {fractal && <p><span className="text-foreground" data-bc-image-caveat="">Projected ranges from option prices, not prices.</span> <span className="text-foreground" data-bc-image-caveat="">Routes through the model's levels, not a forecast.</span></p>}
          {phone && more && (
            <button type="button" onClick={openLevelList} className="-mb-1.5 flex min-h-[44px] w-full items-center text-left text-[13px] font-semibold text-sky-200" data-testid="batcave-chart-more-levels">{more}</button>
          )}
          {/* How the chart is drawn is one tap away (R-M7); each path's line, its odds and the two caveats stay on the face. */}
          <details data-testid="batcave-chart-how">
          <summary className="flex min-h-[44px] cursor-pointer items-center underline-offset-2 hover:underline lg:min-h-[28px]">How to read this chart</summary>
          <div className="space-y-1.5">
          {phone && fractal && <p>{headLine}</p>}
          {phone && priceNote && <p data-testid="batcave-chart-price-note">{priceNote}</p>}
          {phone && ends.map((e) => <p key={`lp-${e.path.kind}`}><span className="text-foreground">{e.legend}</span> ({PATH_STYLE_WORDS[e.path.kind]}{fractal ? ", faded with arrowheads" : ""})</p>)}
          {fractal ? (
            <>
              <p data-testid="batcave-chart-route-note"><span className="text-foreground">Routes through the model's levels, not a forecast.</span> Each arrow runs from the price to the nearest level drawn on the chart (an unusual-volume area at its edge nearest the price), on through levels at least a quarter of the move apart, to the end the odds are for. The base route visits the nearest level above and below and comes back to the price; the shaded box between those two levels is the middle range.{boxTag ? ` Middle range ${chartPrice(box3!.lo)} to ${chartPrice(box3!.hi)} · ${box3!.widthPct.toFixed(1)}% wide · ${boxOdds != null ? `${boxOdds}% implied for a close inside it${oddsByFull ? ` ${oddsByFull}` : ""}${oddsDate && viewEndIso ? ` (the expiry those prices are for; the chart runs to ${fullDay(viewEndIso)})` : ""}, read from the same option-implied distribution as the base odds and checked against them${boxRead.excess != null ? `; it reads above them, a fault in the distribution that is flagged, not hidden` : boxRead.overShown != null ? `; it prints ${boxRead.overShown} points above the base odds shown, though a range inside the move cannot hold more, so the two figures do not agree: flagged, not hidden` : ""}` : `close odds not read: ${oddsSource === "risk-neutral-implied" ? "the option-implied distribution behind this view's odds was not sent with this build, or does not reach the box" : "this view's odds are not priced by options"}`}.` : ""} Routes and the middle range use every level drawn, so they are the same on every screen; {phone ? "each turn is named in this list" : `${droppedTurns ? "turns are labelled where they fit, each" : "each turn is labelled"} with its level, its price and the leg's change`}. Turns: {turnWords.join("; ")}.{droppedTurns ? ` ${droppedTurns} turn label${droppedTurns === 1 ? "" : "s"} did not fit on the chart at this width; ${droppedTurns === 1 ? "it is" : "they are"} named in this list.` : ""} Arrows are spread evenly in time; the spacing says nothing about when.</p>
              <p data-testid="batcave-chart-envelope-note"><span className="text-foreground">Envelopes:</span> each horizon's priced range{primaryEnv ? ` (${primaryEnv.label.replace(/^Priced range \(|\)$/g, "")}, ${coverageWords(primaryEnv.coverage)} if moves are normal; the same move the bull and bear routes end on)` : ""}, opening from the price to its date, tagged at its end. {primaryEnv ? primaryEnv.ranges.filter((r) => axis.bands.some((b) => b.key === r.seg)).map((r) => `${envelopeTag(r, fractal.todayIso).full} (${r.sizeFrom}${listedOnly.includes(r) ? "; listed here, not drawn at this width" : ""}).`).join(" ") : ""}{fractal.envelopes.filter((s) => s.secondary).map((s) => ` Thin dotted yellow, clipped to the chart and not used to scale it: ${s.label} from ${s.source}, ${coverageWords(s.coverage)}${s.inTesting ? ", in testing" : ""}.`).join("")}</p>
              {pricedBands.length > 0 && <p data-testid="batcave-chart-band-note"><span className="text-foreground">Shaded bands:</span> the central {pricedBands.map((b) => `${Math.round(b.coverage * 100)}%`).reverse().join(", ")} of the option-priced distribution of the close{oddsExpiry ? ` on ${fullDay(oddsExpiry)}` : ""} (risk-neutral, not a forecast), opened from the price with the square root of trading time: {pricedBands.slice().reverse().map((b) => `${Math.round(b.coverage * 100)}% ${chartPrice(b.lo)} to ${chartPrice(b.hi)}`).join(", ")} at the end.</p>}
              <p data-testid="batcave-chart-candle-note"><span className="text-foreground">Projected ranges from option prices, not prices.</span> Each hollow hatched box is one {fractal.view === "daily" ? "hour" : fractal.view === "weekly" ? "session" : fractal.view === "monthly" ? "week" : "month"}'s own priced swing: the dashed whiskers are one expected move either way, the box its middle half, centred on the price (no direction assumed).{zoomRanges.length ? (scaledAny ? ` ${zoomRanges.filter((r) => r.scaled).length} of ${zoomRanges.length} are scaled from the nearest expiry by the square root of trading time (finer dashes); the rest come from the expiry on that date.` : " Each comes from the expiry on that date.") : " The per-expiry moves were not read, so no boxes are drawn."} Trading time counts sessions: a half day (1:00 PM close) counts as one whole session. Filled candles left of NOW are real prices.</p>
              <p>{axisNote(fractal.view)} Bands, left to right: {axis.bands.map((b) => (b.key === "day" ? `the session of ${shortDay(b.endIso)} by hour` : `to ${shortDay(b.endIso)} by ${b.key === "week" ? "session" : b.key === "month" ? "week" : "month"}`)).join(", ")}.</p>
              {(fractal.turns ?? []).length > 0 && <p>Yellow ring: real price reached a level there and closed back; yellow cross: it closed through (the level record's rule).</p>}
              {(fractal.notes ?? []).map((n, i) => <p key={`fn-${i}`}>{n}</p>)}
            </>
          ) : <p>{pathsCaption(moveSource)}{moveBandCaption(hasMove ? move : null, moveSource, horizon) ? ` ${moveBandCaption(hasMove ? move : null, moveSource, horizon)}` : ""}</p>}
          <p>
            {gammaZone === "y-" ? "Red tint: under the turning point, where swings tend to be bigger. " : gammaZone === "y+" ? "Green tint: over the turning point, where swings tend to be smaller. " : ""}
            {nearest && shown.some((l) => l.kind === nearest) ? "The level nearest the price glows and is tagged NEAREST; the others are dimmed. " : ""}
            {fractal ? "Line patterns: option levels dashed, pivots dash-dot, recent highs and lows dotted, unusual-volume areas hatched orange bands. " : ""}
            Tap a level's name for what it is.{more && !phone ? ` ${more}` : ""}
          </p>
          </div>
          </details>
        </div>
      )}
    </div>
  );
}
