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
//   - Each path carries its name and end value at its right end, and the level it ends on. A path is
//     solid while it is inside the priced move and faint past it, with the distance past it in points.
//   - The three paths differ by line style and end marker as well as colour.
//   - A level's name is a button: tap it for what the level is (DefineLevel).
import { useEffect, useMemo, useRef, useState } from "react";
import DefineLevel from "@/components/DefineLevel";
import { modelLevelTag } from "@shared/modelLevelWords";
import {
  axisTickLabel, baseOutsideEnds, chartGutterPx, groupLevelsAtSamePrice, layoutLabels, levelLabelCapacity, niceScale, pathAim,
  pickChartLevels, pointsOutsideMove, splitPathAtBand, wrapWords, xTickIndexes, type LabelIn,
} from "@shared/modelChartLayout";
import {
  PATH_STYLE_WORDS, chartPoints, chartPrice, expiryGapShort, moreLevelsNote, moveBandCaption, moveName, pathEndLabel,
  pathLegendLine, pathsCaption, type MoveHorizon, type MoveSource, type PathKind,
} from "@shared/modelChartWords";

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

/** The end marker of a path: a different shape for each, hollow when the end is past the priced move. */
function EndMarker({ kind, x, y, hollow }: { kind: PathKind; x: number; y: number; hollow: boolean }) {
  const c = PATH_COLOR[kind];
  const common = { fill: hollow ? "#030712" : c, stroke: c, strokeWidth: 1.6 };
  if (kind === "bull") return <path d={`M ${x} ${y - 6} L ${x + 6} ${y + 5} L ${x - 6} ${y + 5} Z`} {...common} />;
  if (kind === "bear") return <path d={`M ${x} ${y + 6} L ${x + 6} ${y - 5} L ${x - 6} ${y - 5} Z`} {...common} />;
  return <path d={`M ${x} ${y - 6} L ${x + 6} ${y} L ${x} ${y + 6} L ${x - 6} ${y} Z`} {...common} />;
}

/** A small sample of a path's line for the legend. */
function Swatch({ kind }: { kind: PathKind }) {
  return (
    <svg width={44} height={14} className="mt-[3px] flex-none" aria-hidden>
      <line x1={2} y1={7} x2={30} y2={7} stroke={PATH_COLOR[kind]} strokeWidth={2.6} strokeDasharray={PATH_DASH[kind]} strokeLinecap="round" />
      <EndMarker kind={kind} x={36} y={7} hollow={false} />
    </svg>
  );
}

export default function ModelPathChart({ horizon, spot, levels, paths, gammaZone, move, moveSource, moveExpiry, viewEnd, levelColor }: ModelPathChartProps) {
  const [ref, box] = useBox();
  const usablePaths = useMemo(() => paths.filter((p) => p.waypoints.length >= 2 && Number.isFinite(p.target)), [paths]);
  const hasMove = typeof move === "number" && Number.isFinite(move) && move > 0;
  const bandLo = hasMove ? spot - (move as number) : null;
  const bandHi = hasMove ? spot + (move as number) : null;

  const endOf = (k: PathKind) => usablePaths.find((p) => p.kind === k)?.target ?? null;
  const baseOutside = baseOutsideEnds(endOf("base"), endOf("bull"), endOf("bear"));

  // What each path's end is, and how it sits against the move.
  const ends = useMemo(() => usablePaths.map((p) => {
    const aim = pathAim(p.kind, p.target, levels);
    const outsideBy = pointsOutsideMove(p.target, spot, hasMove ? move : null);
    const info = { kind: p.kind, target: p.target, aimKind: aim.kind, baseOutside: p.kind === "base" && baseOutside, outsideBy, move: hasMove ? move : null, moveSource, horizon };
    return { path: p, info, label: pathEndLabel(info), legend: pathLegendLine(info) };
  }), [usablePaths, levels, spot, hasMove, move, moveSource, horizon, baseOutside]);
  const anyOutside = ends.some((e) => (e.info.outsideBy ?? 0) > 0.5);

  const empty = !Number.isFinite(spot) || usablePaths.length === 0;
  const phone = box.w > 0 && box.w < 560;
  const axisW = 42, top = 12, bottom = 30;
  // Phone: the plot keeps at least 55% of the width; the gutter takes the rest and long names wrap to a second line.
  const gutter = chartGutterPx(box.w, phone, axisW);
  const plotL = axisW, plotR = Math.max(axisW + 40, box.w - gutter), plotT = top, plotB = Math.max(top + 40, box.h - bottom);
  const plotW = plotR - plotL, plotH = plotB - plotT;
  const labelX = plotR + (phone ? 12 : 16);
  const labelW = Math.max(40, box.w - labelX - 2);

  // Levels named on the chart. A level a path ends on is named in that path's label, not twice.
  const aimed = new Set(ends.map((e) => e.info.aimKind).filter((k): k is string => !!k));
  const candidates = levels.filter((l) => !LIST_ONLY.has(l.kind) && !aimed.has(l.kind) && Number.isFinite(l.price));
  const type = phone ? TYPE_PHONE : TYPE_WIDE;
  const LEVEL_ROW = type.nameLine + type.priceLine + 1;
  const nameStyle = { fontSize: type.name, lineHeight: `${type.nameLine}px` };
  const priceStyle = { fontSize: type.price, lineHeight: `${type.priceLine}px` };
  const family = (typeof window !== "undefined" && ref.current ? getComputedStyle(ref.current).fontFamily : "") || "sans-serif";
  // On a phone a name wider than the gutter is broken into lines; on wider screens every name is one line, as before.
  const fit = (text: string, weight: number, trackingEm = 0): string[] => (phone ? wrapWords(text, labelW - 4, (t) => textWidth(t, type.name, weight, family, trackingEm)) : [text]);
  const endLabels = ends.map((e) => {
    const head = fit(e.label.head, 600), aim = fit(e.label.aim, 400), outside = e.label.outside ? fit(e.label.outside, 400) : [];
    return { e, head, aim, outside, h: type.nameLine * (head.length + aim.length + outside.length) + 2 };
  });
  const fixedH = endLabels.reduce((s, l) => s + l.h + LABEL_GAP, 0) + LEVEL_ROW + LABEL_GAP;
  const capacity = phone ? PHONE_LEVELS : levelLabelCapacity(plotH, fixedH, LEVEL_ROW, LABEL_GAP, 12);
  // Levels that print the same price share one label; then as many labels as fit the gutter's height (wrapped
  // names are taller, so on a phone that can be fewer than five). What does not fit is in the list under the chart.
  const pickFor = (cap: number) => {
    const picked = pickChartLevels(candidates, spot, cap);
    const groups = groupLevelsAtSamePrice(picked.shown, (x, y) => chartPrice(x) === chartPrice(y)).map((g) => {
      const names = g.levels.map((l, i) => fit(`${modelLevelTag(l.kind)}${i < g.levels.length - 1 ? " /" : ""}`, 600, 0.025));
      // Every name but the last is its own tap target (at least 24 px tall); the last one's target also holds the price.
      const heights = names.map((n, i) => (i < names.length - 1 ? Math.max(TAP_MIN, n.length * type.nameLine) : n.length * type.nameLine + type.priceLine + 1));
      return { ...g, id: g.levels.map((l) => l.kind).join("+"), names, heights, h: heights.reduce((s, x) => s + x, 0) };
    });
    const total = fixedH + groups.reduce((s, g) => s + g.h + LABEL_GAP, 0) - LABEL_GAP;
    return { ...picked, groups, total };
  };
  let pick = pickFor(capacity);
  for (let cap = capacity - 1; cap >= 0 && pick.total > plotH + 8; cap--) pick = pickFor(cap);
  const { shown, hidden, groups } = pick;
  const hiddenCount = hidden.length + levels.filter((l) => LIST_ONLY.has(l.kind)).length;

  // The price axis covers the paths, the named levels and the move band, on even round numbers.
  const values = [spot, ...usablePaths.flatMap((p) => p.waypoints.map((w) => w.price)), ...shown.map((l) => l.price), ...(hasMove ? [bandLo as number, bandHi as number] : [])].filter((v) => Number.isFinite(v));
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
    { id: "price", y: yOf(spot), h: LEVEL_ROW },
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
              aria-label={`Three projection paths from ${chartPrice(spot)}: ${ends.map((e) => e.label.head.toLowerCase()).join(", ")}. Each ends on a level. Not a forecast.`}>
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

              {/* Level lines, each joined to its name in the gutter. */}
              {groups.map((g) => {
                const p = placed.get(`level:${g.id}`);
                const lead = g.levels.find((l) => KEY_KINDS.has(l.kind)) ?? g.levels[0];
                const c = levelColor(lead.kind), y = yOf(g.price), key = KEY_KINDS.has(lead.kind);
                return (
                  <g key={`lv-${g.id}`}>
                    <line x1={plotL} x2={plotR} y1={y} y2={y} stroke={c} strokeOpacity={key ? 0.95 : 0.7} strokeWidth={key ? 1.6 : 1.1} strokeDasharray={key ? "7 4" : "3 4"} />
                    {p && <line x1={plotR} y1={y} x2={labelX - 3} y2={p.labelY} stroke={c} strokeOpacity={0.8} strokeWidth={1} />}
                  </g>
                );
              })}

              {/* The current price. */}
              <line x1={plotL} x2={plotR} y1={yOf(spot)} y2={yOf(spot)} stroke={PRICE_COLOR} strokeOpacity={0.75} strokeWidth={1} />
              {placed.get("price") && <line x1={plotR} y1={yOf(spot)} x2={labelX - 3} y2={(placed.get("price") as { labelY: number }).labelY} stroke={PRICE_COLOR} strokeOpacity={0.8} strokeWidth={1} />}

              {/* Paths: solid inside the move, faint past it. */}
              {ends.map((e) => {
                const k = e.path.kind, c = PATH_COLOR[k];
                const pts = e.path.waypoints.map((w) => ({ x: xOf(w.t), price: w.price }));
                const { inside, outside } = splitPathAtBand(pts, bandLo, bandHi);
                const d = (a: { x: number; price: number }[]) => a.map((p, i) => `${i ? "L" : "M"} ${p.x.toFixed(1)} ${yOf(p.price).toFixed(1)}`).join(" ");
                const p = placed.get(`path:${k}`);
                const yEnd = yOf(e.path.target);
                return (
                  <g key={`path-${k}`} data-testid={`batcave-chart-path-${k}`}>
                    {outside.length > 1 && <path d={d(outside)} fill="none" stroke={c} strokeOpacity={0.5} strokeWidth={1.3} strokeDasharray={PATH_DASH[k]} strokeLinecap="round" />}
                    {inside.length > 1 && <path d={d(inside)} fill="none" stroke={c} strokeWidth={2.8} strokeDasharray={PATH_DASH[k]} strokeLinecap="round" strokeLinejoin="round" />}
                    {p && <line x1={xEnd + 7} y1={yEnd} x2={labelX - 3} y2={p.labelY} stroke={c} strokeOpacity={0.8} strokeWidth={1} />}
                    <EndMarker kind={k} x={xEnd} y={yEnd} hollow={outside.length > 1} />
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
              const body = (
                <>
                  {l.head.map((t, i) => <span key={`h${i}`} className="block whitespace-nowrap font-semibold" style={{ ...nameStyle, color: PATH_COLOR[e.path.kind] }}>{t}</span>)}
                  {l.aim.map((t, i) => <span key={`a${i}`} className={`block whitespace-nowrap text-slate-300 ${e.info.aimKind ? "underline decoration-dotted decoration-slate-500 underline-offset-2" : ""}`} style={nameStyle}>{t}</span>)}
                  {l.outside.map((t, i) => <span key={`o${i}`} className="block whitespace-nowrap text-amber-300" style={nameStyle}>{t}</span>)}
                </>
              );
              return (
                <div key={`pl-${e.path.kind}`} className="absolute tabular-nums" style={{ left: labelX, top: p.labelY - p.h / 2, width: labelW, height: p.h }} data-testid={`batcave-chart-end-${e.path.kind}`}>
                  {e.info.aimKind
                    ? <DefineLevel label={modelLevelTag(e.info.aimKind)} value={chartPrice(e.path.target)} sub={`${e.path.target >= spot ? "+" : "-"}${chartPoints(e.path.target - spot)} points`} color={PATH_COLOR[e.path.kind]} wrap>{body}</DefineLevel>
                    : body}
                </div>
              );
            })}
            {(() => {
              const p = placed.get("price");
              return p ? (
                <div className="absolute tabular-nums" style={{ left: labelX, top: p.labelY - p.h / 2, width: labelW, height: p.h }} data-testid="batcave-chart-price">
                  <span className="block whitespace-nowrap font-bold tracking-wide text-amber-400" style={nameStyle}>PRICE</span>
                  <span className="block whitespace-nowrap font-semibold text-amber-300" style={priceStyle}>{chartPrice(spot)}</span>
                </div>
              ) : null;
            })()}
            {groups.map((g) => {
              const p = placed.get(`level:${g.id}`);
              if (!p) return null;
              const d = g.price - spot;
              return (
                <div key={`ll-${g.id}`} className="absolute tabular-nums" style={{ left: labelX, top: p.labelY - p.h / 2, width: labelW, height: p.h }} data-testid={`batcave-chart-level-${g.id}`}>
                  {g.levels.map((l, i) => {
                    const c = levelColor(l.kind), tag = modelLevelTag(l.kind), last = i === g.levels.length - 1;
                    return (
                      <DefineLevel label={tag} key={l.kind} value={chartPrice(l.price)} sub={`${d >= 0 ? "+" : "-"}${chartPoints(d)} points`} color={c} wrap>
                        {/* Two levels at one price: one label, both names, each still its own tap target, one price under the last. */}
                        <span className="flex flex-col justify-center" style={{ height: g.heights[i] }}>
                          {g.names[i].map((t, k) => <span key={k} className="block whitespace-nowrap font-semibold tracking-wide underline decoration-dotted decoration-slate-500 underline-offset-2" style={{ ...nameStyle, color: c }}>{t}</span>)}
                          {last && <span className="block whitespace-nowrap font-semibold text-slate-100" style={priceStyle}>{chartPrice(g.price)} <span className="font-normal text-slate-400" style={{ fontSize: type.name }}>{d >= 0 ? "+" : "-"}{chartPoints(d)}</span></span>}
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
          <p>{pathsCaption(anyOutside, moveSource)}{bandText ? ` ${bandText}` : ""}</p>
          <p>
            {gammaZone === "y-" ? "Red tint: under the turning point, where swings tend to be bigger. " : gammaZone === "y+" ? "Green tint: over the turning point, where swings tend to be smaller. " : ""}
            Tap a level's name for what it is.{more ? ` ${more}` : ""}
          </p>
        </div>
      )}
    </div>
  );
}
