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
import { useEffect, useId, useMemo, useRef, useState } from "react";
import DefineLevel from "@/components/DefineLevel";
import { modelLevelTag } from "@shared/modelLevelWords";
import {
  KEY_LEVEL_KINDS, axisTickLabel, layoutLabels, levelLabelCapacity, niceScale, pickChartLevels,
  pointsOutsideMove, xTickIndexes, type LabelIn,
} from "@shared/modelChartLayout";
import {
  PATH_STYLE_WORDS, chartPoints, chartPrice, levelPastMove, livePriceNote, moreLevelsNote, moveBandCaption, moveName, pathEndLabel,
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

export default function ModelPathChart({ horizon, spot, levels, paths, gammaZone, move, moveSource, odds, oddsSource, nearestKind, livePrice, livePriceAtMs, modelAtMs, levelColor }: ModelPathChartProps) {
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
  const gutter = phone ? 140 : 204;
  const plotL = axisW, plotR = Math.max(axisW + 40, box.w - gutter), plotT = top, plotB = Math.max(top + 40, box.h - bottom);
  const plotW = plotR - plotL, plotH = plotB - plotT;

  // Levels named on the chart. No path ends on a level, so every level is a line of its own.
  const candidates = levels.filter((l) => !LIST_ONLY.has(l.kind) && Number.isFinite(l.price));
  // The one level that glows: the banner's answer when the tab passes it, else the nearest to the model's price.
  const nearest = nearestKind !== undefined ? nearestKind : modelLead(px, candidates).nearest?.kind ?? null;
  const type = phone ? TYPE_PHONE : TYPE_WIDE;
  const LEVEL_ROW = type.nameLine + type.priceLine + 1;
  const endLabelH = (e: (typeof ends)[number]) => type.nameLine * (e.label.aim2 ? 3 : 2) + 2;
  const pastOf = (l: ChartLevel) => levelPastMove(pointsOutsideMove(l.price, spot, hasMove ? move : null));
  /** A level's label: name and price, one more line when it sits past the move, and the NEAREST tag's row. */
  const levelH = (l: ChartLevel) => LEVEL_ROW + (pastOf(l) ? type.nameLine : 0) + (l.kind === nearest ? NEAR_TAG_H : 0);
  const nameStyle = { fontSize: type.name, lineHeight: `${type.nameLine}px` };
  const priceStyle = { fontSize: type.price, lineHeight: `${type.priceLine}px` };
  const fixedH = ends.reduce((sum, e) => sum + endLabelH(e) + LABEL_GAP, 0) + LEVEL_ROW + LABEL_GAP + NEAR_TAG_H;
  // A wide chart names as many as fit, counting each as if it carried the "past the move" line.
  const capacity = phone ? PHONE_LEVELS : levelLabelCapacity(plotH, fixedH, LEVEL_ROW + type.nameLine, LABEL_GAP, 12);
  // The nearest level is always among the named ones, so exactly one name carries the tag.
  const { shown, hidden } = pickChartLevels(candidates, px, capacity, nearest ? [...KEY_LEVEL_KINDS, nearest] : KEY_LEVEL_KINDS);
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
    ...ends.map((e) => ({ id: `path:${e.path.kind}`, y: yOf(e.path.target), h: endLabelH(e) })),
    { id: "price", y: yOf(px), h: LEVEL_ROW },
    ...shown.map((l) => ({ id: `level:${l.kind}`, y: yOf(l.price), h: levelH(l) })),
  ];
  const placed = new Map(layoutLabels(labelIn, plotT - 4, plotB + 4, LABEL_GAP).map((p) => [p.id, p]));
  const labelX = plotR + 16;
  const labelW = Math.max(40, box.w - labelX - 2);
  const xEnd = xOf(1);

  const zeroGamma = levels.find((l) => l.kind === "zeroGamma")?.price;
  const bandText = moveBandCaption(hasMove ? move : null, moveSource, horizon);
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
                  it whose opacity pulses slowly (index.css .bc-near-glow; still under prefers-reduced-motion). */}
              {shown.map((l) => {
                const p = placed.get(`level:${l.kind}`);
                const c = levelColor(l.kind), y = yOf(l.price), key = KEY_KINDS.has(l.kind);
                const near = l.kind === nearest, dim = nearest != null && !near ? 0.6 : 1;
                return (
                  <g key={`lv-${l.kind}`} data-nearest={near ? "true" : undefined}>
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
            {ends.map((e) => {
              const p = placed.get(`path:${e.path.kind}`);
              if (!p) return null;
              // The glossary defines the top and bottom of the priced move for a session read from same-day
              // option prices. An estimated or assumed move, or a longer view, is not that, so it is plain text.
              const defined = e.path.kind !== "base" && moveSource === "0dte-straddle" && horizon === "daily";
              const body = (
                <>
                  <span className="block whitespace-nowrap font-semibold" style={{ ...nameStyle, color: PATH_COLOR[e.path.kind] }}>{e.label.head}</span>
                  <span className={`block whitespace-nowrap text-slate-300 ${defined ? "underline decoration-dotted decoration-slate-500 underline-offset-2" : ""}`} style={nameStyle}>{e.label.aim}</span>
                  {e.label.aim2 && <span className="block whitespace-nowrap text-slate-300" style={nameStyle}>{e.label.aim2}</span>}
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
            {shown.map((l) => {
              const p = placed.get(`level:${l.kind}`);
              if (!p) return null;
              const tag = modelLevelTag(l.kind), d = l.price - px, past = pastOf(l);
              const near = l.kind === nearest, dimmed = nearest != null && !near;
              // Dimmed names are solid colours mixed toward the background, never under 4.5 to 1 against it (shared/modelLead.ts).
              const c = dimmed ? dimLabelColor(levelColor(l.kind), CHART_BG) : levelColor(l.kind);
              const priceColor = dimmed ? dimLabelColor("#f1f5f9", CHART_BG) : "#f1f5f9";
              const subColor = dimmed ? dimLabelColor("#94a3b8", CHART_BG) : "#94a3b8";
              return (
                <div key={`ll-${l.kind}`} className={`absolute tabular-nums${near ? " bc-near-label" : ""}`} style={{ left: labelX, top: p.labelY - p.h / 2, width: labelW, height: p.h }} data-testid={`batcave-chart-level-${l.kind}`} data-nearest={near ? "true" : undefined}>
                  {/* A div, not a span: the CI check measures every span in a label as its text. */}
                  {near && <div className="bc-near-halo" style={{ backgroundColor: levelColor(l.kind) }} aria-hidden />}
                  <DefineLevel label={tag} value={chartPrice(l.price)} sub={`${d >= 0 ? "+" : "-"}${chartPoints(d)} points`} color={levelColor(l.kind)} wrap>
                    {near && <span className="block whitespace-nowrap" style={{ height: NEAR_TAG_H, lineHeight: "12px" }}><span className="bc-near-tag" data-testid="batcave-chart-nearest-tag">NEAREST</span></span>}
                    <span className="block whitespace-nowrap font-semibold tracking-wide underline decoration-dotted decoration-slate-500 underline-offset-2" style={{ ...nameStyle, color: c }}>{tag}</span>
                    <span className="block whitespace-nowrap font-semibold" style={{ ...priceStyle, color: priceColor }}>{chartPrice(l.price)} <span className="font-normal" style={{ fontSize: type.name, color: subColor }}>{d >= 0 ? "+" : "-"}{chartPoints(d)}</span></span>
                    {past && <span className="block whitespace-nowrap" style={{ ...nameStyle, color: dimmed ? dimLabelColor("#fcd34d", CHART_BG) : "#fcd34d" }}>{past}</span>}
                  </DefineLevel>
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
