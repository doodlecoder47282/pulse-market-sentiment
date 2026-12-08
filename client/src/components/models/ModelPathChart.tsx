// ModelPathChart: the three projection paths and the level lines on the Models tab.
//
// Rebuilt 2026-12-07 after the owner's iPhone screenshot: level names printed over each other and under
// the path lines, an axis tick that read "CLOSE 7,486", uneven axis numbers, and nothing on the chart
// saying which line was which. What is where is decided by shared/modelChartLayout.ts (tested); the
// words come from shared/modelChartWords.ts (tested). This file only draws.
//
//   - Level names sit in a right-hand gutter, never closer than a set gap, each joined to its line by a
//     short leader. On a phone the nearest five are named (turning point, floor and ceiling always); the
//     rest are in the list under the chart, with a count.
//   - Each path carries its name and end value at its right end. Since 2026-12-07 the paths end at the
//     priced move (bull: the price plus one move; base: the price; bear: the price minus one move), the
//     prices their odds are for (shared/modelPathEnds.ts). Levels are marked lines, never path ends; one
//     that sits past the move says by how many points.
//   - The three paths differ by line style and end marker as well as colour.
//   - A level's name is a button: tap it for what the level is (DefineLevel).
//   - The level nearest the price glows and carries a NEAREST tag; the others are dimmed (owner,
//     2026-12-07). Which level that is comes from shared/modelLead.ts, the same answer as the lead banner.
//   - On a phone the plot keeps at least 55% of the width (chartGutterPx) and a name too long for the
//     gutter wraps to a second line. Levels that print the same price share one label ("FAST-MOVE ZONE /
//     FASTER ABOVE 7,212"); a shared label that holds the nearest level carries the tag.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import DefineLevel from "@/components/DefineLevel";
import { modelLevelTag } from "@shared/modelLevelWords";
import {
  KEY_LEVEL_KINDS, axisTickLabel, chartGutterPx, groupLevelsAtSamePrice, layoutLabels, levelLabelCapacity, niceScale,
  pickChartLevels, pointsOutsideMove, wrapWords, xTickIndexes, type LabelIn,
} from "@shared/modelChartLayout";
import {
  PATH_STYLE_WORDS, chartPoints, chartPrice, expiryGapShort, levelPastMove, livePriceNote, moreLevelsNote, moveBandCaption, moveName, pathEndLabel,
  pathLegendLine, pathsCaption, type MoveHorizon, type MoveSource, type OddsSource, type PathKind,
} from "@shared/modelChartWords";
import { dimLabelColor, modelLead } from "@shared/modelLead";

export interface ChartLevel { kind: string; price: number }
export interface ChartPath { kind: PathKind; target: number; waypoints: { t: number; label: string; price: number }[] }
export interface ModelPathChartProps {
  horizon: MoveHorizon;
  spot: number;
  levels: ChartLevel[];
  paths: ChartPath[];
  /** "y-": the price is on the bigger-swing side of the turning point; "y+": the calmer side. */
  gammaZone?: string | null;
  /** One move to the end of this view, in points, and where that size comes from. */
  move?: number | null;
  moveSource?: MoveSource | null;
  /** The expiry the move is priced to and the last date on the time axis (ISO). Said under the chart when they differ. */
  moveExpiry?: string | null;
  viewEnd?: string | null;
  /** The odds printed for each path, in whole percent, and where they come from: said in the legend against each path's own end. */
  odds?: { bull: number; base: number; bear: number } | null;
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
}

const PATH_COLOR: Record<PathKind, string> = { bull: "#22c55e", base: "#22d3ee", bear: "#f87171" };
const PATH_DASH: Record<PathKind, string | undefined> = { bull: undefined, base: "10 5", bear: "1 6" };
const PRICE_COLOR = "#f59e0b";
/** Stretch levels are arithmetic on the floor and ceiling, not lines of their own: list only. */
const LIST_ONLY = new Set(["t1Up", "t2Up", "t1Down", "t2Down"]);
const KEY_KINDS = new Set(["zeroGamma", "putWall", "callWall"]);

// Sizes are set in pixels on the labels themselves, not with text-[10px] classes: the site's legibility floor
// (index.css) lifts those classes to 11 or 13 px with a taller line, and the rows here must be exactly as tall as
// the layout assumed (seen in CI's demo screenshot, 2026-12-07: 28 px rows holding 39 px of text, names overlapping).
const TYPE_PHONE = { name: 11, nameLine: 13, price: 12, priceLine: 14 };
const TYPE_WIDE = { name: 12, nameLine: 15, price: 13, priceLine: 16 };
const LABEL_GAP = 3;
const CHART_BG = "#030712";
/** The NEAREST tag is its own row on the label: 10 px capitals on a 12 px line, plus 1 px under it. */
const NEAR_TAG_H = 13;
const PHONE_LEVELS = 5; // owner, 2026-12-07
/** A name that is its own tap target (the first name of two levels at one price) is at least this tall. */
const TAP_MIN = 24;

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
      <line x1={2} y1={7} x2={30} y2={7} stroke={PATH_COLOR[kind]} strokeWidth={2.6} strokeDasharray={PATH_DASH[kind]} strokeLinecap="round" />
      <EndMarker kind={kind} x={36} y={7} />
    </svg>
  );
}

export default function ModelPathChart({ horizon, spot, levels, paths, gammaZone, move, moveSource, moveExpiry, viewEnd, odds, oddsSource, nearestKind, livePrice, livePriceAtMs, modelAtMs, levelColor }: ModelPathChartProps) {
  // The price as drawn: the page's freshest when the tab passes one, else the model's own.
  const px = typeof livePrice === "number" && Number.isFinite(livePrice) && livePrice > 0 ? livePrice : spot;
  const priceNote = livePriceNote(px, spot, livePriceAtMs, modelAtMs);
  const [ref, box] = useBox();
  const glowId = `bc-near-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const usablePaths = useMemo(() => paths.filter((p) => p.waypoints.length >= 2 && Number.isFinite(p.target)), [paths]);
  const hasMove = typeof move === "number" && Number.isFinite(move) && move > 0;
  const bandLo = hasMove ? spot - (move as number) : null;
  const bandHi = hasMove ? spot + (move as number) : null;

  const endOf = (k: PathKind) => usablePaths.find((p) => p.kind === k)?.target ?? null;

  // What each path's end is: the edge of the move (or the price), and the odds of that same price.
  const ends = useMemo(() => usablePaths.map((p) => {
    const info = { kind: p.kind, target: p.target, bullEnd: endOf("bull"), bearEnd: endOf("bear"), move: hasMove ? move : null, moveSource, horizon, pct: odds ? odds[p.kind] : null, oddsSource };
    return { path: p, info, label: pathEndLabel(info), legend: pathLegendLine(info) };
  }), [usablePaths, hasMove, move, moveSource, horizon, odds, oddsSource]);

  const empty = !Number.isFinite(spot) || usablePaths.length === 0;
  const phone = box.w > 0 && box.w < 560;
  const axisW = 42, top = 12, bottom = 30;
  // Phone: the plot keeps at least 55% of the width; the gutter takes the rest and long names wrap to a second line.
  const gutter = chartGutterPx(box.w, phone, axisW);
  const plotL = axisW, plotR = Math.max(axisW + 40, box.w - gutter), plotT = top, plotB = Math.max(top + 40, box.h - bottom);
  const plotW = plotR - plotL, plotH = plotB - plotT;
  const labelX = plotR + (phone ? 12 : 16);
  const labelW = Math.max(40, box.w - labelX - 2);

  // Levels named on the chart. No path ends on a level, so every level is a line of its own.
  const candidates = levels.filter((l) => !LIST_ONLY.has(l.kind) && Number.isFinite(l.price));
  // The one level that glows: the banner's answer when the tab passes it, else the nearest to the model's price.
  const nearest = nearestKind !== undefined ? nearestKind : modelLead(px, candidates).nearest?.kind ?? null;
  const type = phone ? TYPE_PHONE : TYPE_WIDE;
  const LEVEL_ROW = type.nameLine + type.priceLine + 1;
  const pastOf = (l: ChartLevel) => levelPastMove(pointsOutsideMove(l.price, spot, hasMove ? move : null));
  const nameStyle = { fontSize: type.name, lineHeight: `${type.nameLine}px` };
  const priceStyle = { fontSize: type.price, lineHeight: `${type.priceLine}px` };
  const family = (typeof window !== "undefined" && ref.current ? getComputedStyle(ref.current).fontFamily : "") || "sans-serif";
  // On a phone a name wider than the gutter is broken into lines; on wider screens every name is one line, as before.
  const fit = (text: string, weight: number, trackingEm = 0): string[] => (phone ? wrapWords(text, labelW - 4, (t) => textWidth(t, type.name, weight, family, trackingEm)) : [text]);
  const endLabels = ends.map((e) => {
    const head = fit(e.label.head, 600), aim = fit(e.label.aim, 400), aim2 = e.label.aim2 ? fit(e.label.aim2, 400) : [];
    return { e, head, aim, aim2, h: type.nameLine * (head.length + aim.length + aim2.length) + 2 };
  });
  // The path ends and the PRICE label; the NEAREST tag's row is reserved on top of that when counting how many levels fit.
  const baseH = endLabels.reduce((s, l) => s + l.h + LABEL_GAP, 0) + LEVEL_ROW + LABEL_GAP;
  const fixedH = baseH + NEAR_TAG_H;
  // A wide chart names as many as fit, counting each as if it carried the "past the move" line.
  const maxLevels = phone ? PHONE_LEVELS : levelLabelCapacity(plotH, fixedH, LEVEL_ROW + type.nameLine, LABEL_GAP, 12);
  // Levels that print the same price share one label; then as many labels as fit the gutter's height (wrapped
  // names are taller, so on a phone that can be fewer than five). What does not fit is in the list under the chart.
  const pickFor = (capacity: number) => {
    // The nearest level is always among the named ones, so exactly one label carries the tag.
    const picked = pickChartLevels(candidates, px, capacity, nearest ? [...KEY_LEVEL_KINDS, nearest] : KEY_LEVEL_KINDS);
    const groups = groupLevelsAtSamePrice(picked.shown, (x, y) => chartPrice(x) === chartPrice(y)).map((g) => {
      const near = nearest != null && g.levels.some((l) => l.kind === nearest);
      // One price, so one "past the move" line, under the price.
      const past = pastOf(g.levels[0]);
      const pastLines = past ? fit(past, 400) : [];
      const names = g.levels.map((l, i) => fit(`${modelLevelTag(l.kind)}${i < g.levels.length - 1 ? " /" : ""}`, 600, 0.025));
      // Every name but the last is its own tap target (at least 24 px tall); the last one's target also holds the price.
      const heights = names.map((n, i) => (i < names.length - 1 ? Math.max(TAP_MIN, n.length * type.nameLine) : (n.length + pastLines.length) * type.nameLine + type.priceLine + 1));
      const tagH = near ? NEAR_TAG_H : 0;
      return { ...g, id: g.levels.map((l) => l.kind).join("+"), near, past: pastLines, names, heights, tagH, h: tagH + heights.reduce((s, x) => s + x, 0) };
    });
    const total = baseH + groups.reduce((s, g) => s + g.h + LABEL_GAP, 0) - LABEL_GAP;
    return { ...picked, groups, total };
  };
  let pick = pickFor(maxLevels);
  for (let cap = maxLevels - 1; cap >= 0 && pick.total > plotH + 8; cap--) pick = pickFor(cap);
  const { shown, hidden, groups } = pick;
  const hiddenCount = hidden.length + levels.filter((l) => LIST_ONLY.has(l.kind)).length;

  // The price axis covers the paths, the named levels and the move band, on even round numbers.
  const values = [spot, px, ...usablePaths.flatMap((p) => p.waypoints.map((w) => w.price)), ...shown.map((l) => l.price), ...(hasMove ? [bandLo as number, bandHi as number] : [])].filter((v) => Number.isFinite(v));
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo || Math.abs(spot) * 0.01 || 1) * 0.05;
  const scale = niceScale(lo - pad, hi + pad, plotH >= 480 ? 8 : 6);
  const yOf = (price: number) => plotB - ((price - scale.min) / (scale.max - scale.min)) * plotH;
  const xOf = (t: number) => plotL + 10 + Math.max(0, Math.min(1, t)) * (plotW - 26);

  // Time axis: the longest path's waypoints, each tick without a price in it.
  const longest = usablePaths.reduce<ChartPath | null>((a, b) => (a && a.waypoints.length >= b.waypoints.length ? a : b), null);
  const ticks = longest ? longest.waypoints.map((w) => ({ t: w.t, text: axisTickLabel(w.label) })) : [];
  const tickPx = Math.max(0, ...ticks.map((t) => t.text.length)) * 6.4 + 10;
  const tickIdx = new Set(xTickIndexes(ticks.length, plotW - 26, tickPx));

  // Gutter labels: path ends, the price, and the named levels, spaced so none touches another.
  const labelIn: LabelIn[] = [
    ...endLabels.map((l) => ({ id: `path:${l.e.path.kind}`, y: yOf(l.e.path.target), h: l.h })),
    { id: "price", y: yOf(px), h: LEVEL_ROW },
    ...groups.map((g) => ({ id: `level:${g.id}`, y: yOf(g.price), h: g.h })),
  ];
  const placed = new Map(layoutLabels(labelIn, plotT - 4, plotB + 4, LABEL_GAP).map((p) => [p.id, p]));
  const xEnd = xOf(1);

  const zeroGamma = levels.find((l) => l.kind === "zeroGamma")?.price;
  const bandGap = hasMove && moveSource === "implied-atm" ? expiryGapShort(moveExpiry, viewEnd) : null;
  const bandText = [moveBandCaption(hasMove ? move : null, moveSource, horizon), bandGap].filter(Boolean).join(" ") || null;
  const more = moreLevelsNote(hiddenCount);

  return (
    <div className="min-w-0" data-testid="batcave-chart-block">
      <div ref={ref} className="relative h-[460px] w-full sm:h-[580px] xl:h-[640px]" data-testid="batcave-chart">
        {empty ? (
          <div className="flex h-full items-center justify-center rounded border border-border/30 px-4 text-center text-[13px] text-muted-foreground" data-testid="batcave-chart-empty">
            No paths to draw. The model sent no price or no path for this view.
          </div>
        ) : box.w > 0 && (
          <>
            <svg width={box.w} height={box.h} className="absolute inset-0" role="img"
              aria-label={`Three projection paths from ${chartPrice(spot)}: ${ends.map((e) => e.label.head.toLowerCase()).join(", ")}. Each ends at the ${moveName(moveSource)} or at the price. Not a forecast.`}>
              {/* Which side of the turning point: a faint tint, named in the legend. */}
              {gammaZone === "y-" && zeroGamma != null && yOf(zeroGamma) < plotB && (
                <rect x={plotL} y={Math.max(plotT, yOf(zeroGamma))} width={plotW} height={plotB - Math.max(plotT, yOf(zeroGamma))} fill="#ef4444" fillOpacity={0.05} />
              )}
              {gammaZone === "y+" && zeroGamma != null && yOf(zeroGamma) > plotT && (
                <rect x={plotL} y={plotT} width={plotW} height={Math.min(plotB, yOf(zeroGamma)) - plotT} fill="#22c55e" fillOpacity={0.04} />
              )}

              {/* Even, round price ticks. */}
              {scale.ticks.map((t) => (
                <g key={`tick-${t}`}>
                  <line x1={plotL} x2={plotR} y1={yOf(t)} y2={yOf(t)} stroke="#1e293b" strokeWidth={1} />
                  <text x={plotL - 6} y={yOf(t) + 4} textAnchor="end" fontSize={11} fill="#94a3b8" style={{ fontVariantNumeric: "tabular-nums" }}>{chartPrice(t)}</text>
                </g>
              ))}
              {/* The plot's own box, drawn empty: CI measures it against the chart's width (at least 55% on a phone). */}
              <rect data-testid="batcave-chart-plot" x={plotL} y={plotT} width={plotW} height={plotH} fill="none" pointerEvents="none" />
              <line x1={plotL} x2={plotL} y1={plotT} y2={plotB} stroke="#334155" />
              <line x1={plotL} x2={plotR} y1={plotB} y2={plotB} stroke="#334155" />

              {/* The move band around the price. */}
              {hasMove && (
                <g data-testid="batcave-chart-move-band">
                  <rect x={plotL} y={yOf(bandHi as number)} width={plotW} height={yOf(bandLo as number) - yOf(bandHi as number)} fill="#e2e8f0" fillOpacity={0.055} />
                  <line x1={plotL} x2={plotR} y1={yOf(bandHi as number)} y2={yOf(bandHi as number)} stroke="#94a3b8" strokeOpacity={0.55} strokeDasharray="2 3" />
                  <line x1={plotL} x2={plotR} y1={yOf(bandLo as number)} y2={yOf(bandLo as number)} stroke="#94a3b8" strokeOpacity={0.55} strokeDasharray="2 3" />
                  {/* Low in the band, where a rising path does not run through it; the dark outline keeps it readable under any line. */}
                  <text x={plotL + 5} y={yOf(bandLo as number) - 5} fontSize={10} fill="#cbd5e1" stroke="#030712" strokeWidth={3} paintOrder="stroke">{moveName(moveSource)} ±{chartPoints(move as number)}</text>
                </g>
              )}

              {/* Level lines, each joined to its name in the gutter. The nearest to the price glows at full
                  brightness; the others are drawn at about 60%. The glow is a wide soft copy of the line under
                  it whose opacity pulses slowly (index.css .bc-near-glow; still under prefers-reduced-motion).
                  Two levels at one price are one line in the nearest's (else the key level's) colour. */}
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
                    <line x1={plotL} x2={plotR} y1={y} y2={y} stroke={c} strokeOpacity={near ? 1 : (key ? 0.95 : 0.7) * dim} strokeWidth={near ? 2.2 : key ? 1.6 : 1.1} strokeDasharray={near ? undefined : key ? "7 4" : "3 4"} />
                    {p && <line x1={plotR} y1={y} x2={labelX - 3} y2={p.labelY} stroke={c} strokeOpacity={near ? 1 : 0.8 * dim} strokeWidth={near ? 1.6 : 1} />}
                  </g>
                );
              })}

              {/* The current price: the page's freshest. The dot where the paths start is the model's own read. */}
              <line x1={plotL} x2={plotR} y1={yOf(px)} y2={yOf(px)} stroke={PRICE_COLOR} strokeOpacity={0.75} strokeWidth={1} />
              {placed.get("price") && <line x1={plotR} y1={yOf(px)} x2={labelX - 3} y2={(placed.get("price") as { labelY: number }).labelY} stroke={PRICE_COLOR} strokeOpacity={0.8} strokeWidth={1} />}

              {/* Paths: each one whole, from the price to its end at the edge of the move (the base path is drawn flat at the price). */}
              {ends.map((e) => {
                const k = e.path.kind, c = PATH_COLOR[k];
                const d = e.path.waypoints.map((w, i) => `${i ? "L" : "M"} ${xOf(w.t).toFixed(1)} ${yOf(w.price).toFixed(1)}`).join(" ");
                const p = placed.get(`path:${k}`);
                const yEnd = yOf(e.path.target);
                return (
                  <g key={`path-${k}`} data-testid={`batcave-chart-path-${k}`}>
                    <path d={d} fill="none" stroke={c} strokeWidth={2.8} strokeDasharray={PATH_DASH[k]} strokeLinecap="round" strokeLinejoin="round" />
                    {p && <line x1={xEnd + 7} y1={yEnd} x2={labelX - 3} y2={p.labelY} stroke={c} strokeOpacity={0.8} strokeWidth={1} />}
                    <EndMarker kind={k} x={xEnd} y={yEnd} />
                  </g>
                );
              })}
              <circle cx={xOf(0)} cy={yOf(spot)} r={5} fill={PRICE_COLOR} stroke="#030712" strokeWidth={2} />

              {/* Time ticks. */}
              {ticks.map((t, i) => tickIdx.has(i) ? (
                <text key={`x-${i}`} x={xOf(t.t)} y={plotB + 18} fontSize={11} fill="#94a3b8"
                  textAnchor={i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"} style={{ fontVariantNumeric: "tabular-nums" }}>{t.text}</text>
              ) : null)}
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
                  {l.aim2.map((t, i) => <span key={`b${i}`} className="block whitespace-nowrap text-slate-300" style={nameStyle}>{t}</span>)}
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
              return (
                <div key={`ll-${g.id}`} className={`absolute tabular-nums${near ? " bc-near-label" : ""}`} style={{ left: labelX, top: p.labelY - p.h / 2, width: labelW, height: p.h }} data-testid={`batcave-chart-level-${g.id}`} data-nearest={near ? "true" : undefined}>
                  {/* A div, not a span: the CI check measures every span in a label as its text. */}
                  {near && <div className="bc-near-halo" style={{ backgroundColor: levelColor(nearLevel.kind) }} aria-hidden />}
                  {near && <span className="block whitespace-nowrap" style={{ height: NEAR_TAG_H, lineHeight: "12px" }}><span className="bc-near-tag" data-testid="batcave-chart-nearest-tag">NEAREST</span></span>}
                  {g.levels.map((l, i) => {
                    const tag = modelLevelTag(l.kind), d = l.price - px, last = i === g.levels.length - 1;
                    // Dimmed names are solid colours mixed toward the background, never under 4.5 to 1 against it (shared/modelLead.ts).
                    const c = dimmed ? dimLabelColor(levelColor(l.kind), CHART_BG) : levelColor(l.kind);
                    return (
                      <DefineLevel label={tag} key={l.kind} value={chartPrice(l.price)} sub={`${d >= 0 ? "+" : "-"}${chartPoints(d)} points`} color={levelColor(l.kind)} wrap>
                        {/* Two levels at one price: one label, both names, each still its own tap target, one price under the last. */}
                        <span className="flex flex-col justify-center" style={{ height: g.heights[i] }}>
                          {g.names[i].map((t, k) => <span key={k} className="block whitespace-nowrap font-semibold tracking-wide underline decoration-dotted decoration-slate-500 underline-offset-2" style={{ ...nameStyle, color: c }}>{t}</span>)}
                          {last && <span className="block whitespace-nowrap font-semibold" style={{ ...priceStyle, color: priceColor }}>{chartPrice(g.price)} <span className="font-normal" style={{ fontSize: type.name, color: subColor }}>{d >= 0 ? "+" : "-"}{chartPoints(d)}</span></span>}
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

      {!empty && (
        <div className="mt-2 space-y-1.5 text-[12px] leading-snug text-muted-foreground" data-testid="batcave-chart-legend">
          {ends.map((e) => (
            <div key={`lg-${e.path.kind}`} className="flex gap-2">
              <Swatch kind={e.path.kind} />
              <span><span className="text-foreground">{e.legend}</span> <span className="text-muted-foreground">({PATH_STYLE_WORDS[e.path.kind]})</span></span>
            </div>
          ))}
          <p>{pathsCaption(moveSource)}{bandText ? ` ${bandText}` : ""}</p>
          {priceNote && <p data-testid="batcave-chart-price-note">{priceNote}</p>}
          <p>
            {gammaZone === "y-" ? "Red tint: under the turning point, where swings tend to be bigger. " : gammaZone === "y+" ? "Green tint: over the turning point, where swings tend to be smaller. " : ""}
            {nearest && shown.some((l) => l.kind === nearest) ? "The level nearest the price glows and is tagged NEAREST; the others are dimmed. " : ""}
            Tap a level's name for what it is.{more ? ` ${more}` : ""}
          </p>
        </div>
      )}
    </div>
  );
}
