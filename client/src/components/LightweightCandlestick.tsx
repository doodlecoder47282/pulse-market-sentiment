// LightweightCandlestick.tsx
// Wraps TradingView's open-source `lightweight-charts` library. Preserves gamma
// walls as persistent price lines. Designed to drop into the Chart tab as an
// alternative engine to the custom SVG renderer.

import { CHART_LEVEL_WORDS, maxPainName, maxPainShort, type MaxPainScope } from "@shared/chartBannerWords";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { etWallToEpochMs } from "@shared/exchangeCalendar";
import { CODE_LABELS, markerSize, markerTooltipCompact, type InsiderMarker } from "@shared/insiders";
import { layoutLabels, type LabelBox, type LabelledMarker } from "@shared/insiderNotable";
import { OVERLAY_NAMES, levelKey, levelTagRoom, placeLevelLabels, stackMarkers, type Box, type KeyLevel, type KeyRow, type LevelSource } from "@shared/chartOverlays";
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  CrosshairMode,
  ColorType,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type IPriceLine,
  type UTCTimestamp,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
  type ISeriesPrimitive,
  type SeriesAttachedParameter,
  type IPrimitivePaneView,
  LineStyle,
} from "lightweight-charts";

export type NewsMarker = {
  id: string;
  time: number; // epoch seconds
  direction: "BULL" | "BEAR" | "NEUTRAL";
  tier: "TIER_1" | "TIER_2" | "SENTIMENT_SHIFT";
  category: string;
  title: string;
};

type Candle = { t: number; o: number; h: number; l: number; c: number; v: number | null };

// ── Insider markers (SEC Form 4, codes P and S) ─────────────────────────────
// Drawn by a small series primitive rather than the markers plugin, which has no outline: blue circles for P below
// the bar, sand rounded squares for S above it, each with a thin dark edge so it reads over candles, its letter
// inside in the same dark, at least 14 px across and larger with dollar value (markerSize 1 to 3). Contrast on the
// chart's dark grounds (card hsl 220 55% 13% to 0 0% 9%, and the lighter glass at about #243049): blue 6.4:1 to
// 7.1:1 (5.2:1 on the lightest), sand 8.6:1 to 9.4:1 (6.9:1); the dark letter on each fill 7.4:1 and 9.8:1.
const INSIDER_FILL = { P: "#60a5fa", S: "#e3b55f" } as const;
const INSIDER_EDGE = "#0b1220";
type InsiderLabel = { wide: string; short: string; key: string };
type InsiderDot = { t: number; code: "P" | "S"; size: number; label?: InsiderLabel };
/** A marker where it is drawn now: `extent` is how far it reaches past its bar's high (S) or low (P), in px. */
type InsiderPoint = { t: number; x: number; y: number; r: number; code: "P" | "S"; label?: InsiderLabel; extent: number };

// Notable-trade labels (owner, 2026-12-12: "label person time and date of each noteable trade"): a small label beside
// each notable marker, "Rivera D. · CEO · Dec 5 · S" on a wide chart and "DR · Dec 5" on a phone (shared/insiderNotable.ts).
// Laid out by layoutLabels: never over another label or a marker, never past the plot into the price scale or the time
// axis; one with no room is dropped and listed in the insider card's Details. Plain markers get no label.
const LABEL_SHORT_BELOW = 560;
const LABEL_FONT = "500 11px ui-sans-serif, system-ui, -apple-system, sans-serif";
const LABEL_H = 17;
const LABEL_PAD = 5;
export type InsiderLabelReport = { placed: Array<LabelBox & { text: string }>; dropped: string[]; mode: "wide" | "short"; pane: { width: number; height: number }; markers: Array<{ x: number; y: number; r: number; code: "P" | "S" }> };
const insiderRadius = (size: number) => 7 + (Math.max(1, Math.min(3, size)) - 1) * 1.75;

class InsiderLayer implements ISeriesPrimitive<Time> {
  private dots: InsiderDot[] = [];
  private bars = new Map<number, { h: number; l: number }>();
  private param: SeriesAttachedParameter<Time> | null = null;
  /** Where each marker sits now (px in the pane), for the tooltip; kept by updateAllViews. */
  points: InsiderPoint[] = [];
  /** The notable labels placed now (px in the pane), and who hears about each new layout. */
  labels: Array<LabelBox & { text: string; code: "P" | "S"; mx: number; my: number; mr: number }> = [];
  onLabels: ((r: InsiderLabelReport) => void) | null = null;
  private measure: CanvasRenderingContext2D | null = null;
  /** The level lines whose name tags sit at the plot's right edge ("Call wall 7200"): labels keep clear of them. */
  private levels: Array<{ price: number; title: string }> = [];

  setLevels(levels: Array<{ price: number; title: string }>) {
    this.levels = levels;
    this.updateAllViews();
    this.param?.requestUpdate();
  }

  /** The px the markers on a candle reach beyond its high (S) or low (P), as updateAllViews last placed them. */
  private stackPx(t: number, code: "P" | "S"): number {
    let ext = 0;
    for (const pt of this.points) if (pt.t === t && pt.code === code) ext = Math.max(ext, pt.extent);
    return ext;
  }

  /**
   * Room on the price scale for the markers and the notable labels: over the visible bars that carry a marker, their
   * high and low, with px margins for the tallest stack above (S) and below (P) plus one label height, so a marker on
   * the highest or lowest candle is never clipped.
   */
  autoscaleInfo(start: number, end: number) {
    const p = this.param;
    if (!p || !this.dots.length) return null;
    const times = new Set(this.dots.map((d) => d.t));
    const series = p.series as any;
    let lo = Infinity, hi = -Infinity, above = 0, below = 0;
    for (let i = Math.max(0, Math.ceil(start)); i <= Math.floor(end); i++) {
      const b = series.dataByIndex?.(i);
      if (!b || !times.has(b.time as number)) continue;
      if (Number.isFinite(b.low)) lo = Math.min(lo, b.low);
      if (Number.isFinite(b.high)) hi = Math.max(hi, b.high);
      above = Math.max(above, this.stackPx(b.time as number, "S"));
      below = Math.max(below, this.stackPx(b.time as number, "P"));
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
    const lab = this.dots.some((d) => d.label) ? LABEL_H + 4 : 0;
    return { priceRange: { minValue: lo, maxValue: hi }, margins: { above: above + (above ? lab : 0), below: below + (below ? lab : 0) } };
  }
  private readonly view: IPrimitivePaneView = {
    zOrder: () => "top",
    renderer: () => ({ draw: (target: any) => this.draw(target) }),
  };

  attached(param: SeriesAttachedParameter<Time>) { this.param = param; }
  detached() { this.param = null; this.points = []; this.labels = []; }
  paneViews() { return [this.view]; }

  set(dots: InsiderDot[], bars: Map<number, { h: number; l: number }>) {
    this.dots = dots;
    this.bars = bars;
    this.updateAllViews();
    this.param?.requestUpdate();
  }

  updateAllViews() {
    const p = this.param;
    if (!p) { this.points = []; this.labels = []; return; }
    const ts = p.chart.timeScale();
    // Stacked by collision, not by candle: in order across the chart, each marker starts 6 px past its bar and is
    // pushed further away from the bar past any marker of the same code already placed that it would touch
    // (|dx| and |dy| both under r1 + r2 + 1), so markers on neighbouring candles never overlap either.
    const cand: Array<{ d: InsiderDot; x: number; edge: number; r: number }> = [];
    for (const d of this.dots) {
      const bar = this.bars.get(d.t);
      const x = ts.timeToCoordinate(d.t as UTCTimestamp);
      if (!bar || x == null) continue;
      const edge = p.series.priceToCoordinate(d.code === "S" ? bar.h : bar.l);
      if (edge == null) continue;
      cand.push({ d, x, edge, r: insiderRadius(d.size) });
    }
    cand.sort((a, b) => a.x - b.x || a.d.t - b.d.t);
    const out: InsiderPoint[] = [];
    for (const c of cand) {
      const up = c.d.code === "S";
      let y = up ? c.edge - 6 - c.r : c.edge + 6 + c.r;
      for (let guard = 0; guard < 64; guard++) {
        const hit = out.find((o) => o.code === c.d.code && Math.abs(o.x - c.x) < o.r + c.r + 1 && Math.abs(o.y - y) < o.r + c.r + 1);
        if (!hit) break;
        y = up ? Math.min(y, hit.y - (hit.r + c.r + 1)) : Math.max(y, hit.y + hit.r + c.r + 1);
      }
      out.push({ t: c.d.t, x: c.x, y, r: c.r, code: c.d.code, label: c.d.label, extent: up ? c.edge - (y - c.r) : y + c.r - c.edge });
    }
    this.points = out;
    this.placeLabels();
  }

  /** Lay the notable labels out for the view as it is now (pane size, zoom, scroll) and report them. */
  private placeLabels() {
    const p = this.param;
    if (!p) return;
    const ts = p.chart.timeScale();
    const width = ts.width();
    const el = (p.chart as any).chartElement?.() as HTMLElement | undefined;
    const height = Math.max(0, (el?.clientHeight ?? 0) - ts.height());
    const mode: "wide" | "short" = width < LABEL_SHORT_BELOW ? "short" : "wide";
    if (!this.measure && typeof document !== "undefined") this.measure = document.createElement("canvas").getContext("2d");
    const m = this.measure;
    if (m) m.font = LABEL_FONT;
    const items = this.points.filter((pt) => pt.label && pt.x >= 0 && pt.x <= width).map((pt) => {
      const text = pt.label![mode];
      return { key: pt.label!.key, x: pt.x, y: pt.y, r: pt.r, w: (m ? m.measureText(text).width : text.length * 6) + 2 * LABEL_PAD, h: LABEL_H, up: pt.code === "S", text, code: pt.code };
    });
    const byKey = new Map(items.map((it) => [it.key, it]));
    // The level-name tags: drawn inside the plot at its right edge, on the line, about 18 px tall.
    if (m) m.font = "11px ui-monospace, monospace";
    const blocks = this.levels.map((lv) => {
      const y = p.series.priceToCoordinate(lv.price);
      if (y == null) return null;
      const w = (m ? m.measureText(lv.title).width : lv.title.length * 7) + 16;
      return { x: width - w, y: y - 10, w, h: 20 };
    }).filter((b): b is { x: number; y: number; w: number; h: number } => !!b);
    const { placed, dropped } = layoutLabels(items, { width, height: height || 10_000 }, { obstacles: this.points.filter((pt) => !pt.label), blocks });
    this.labels = placed.map((b) => { const it = byKey.get(b.key)!; return { ...b, text: it.text, code: it.code, mx: it.x, my: it.y, mr: it.r }; });
    this.onLabels?.({
      placed: this.labels.map((b) => ({ key: b.key, x: b.x, y: b.y, w: b.w, h: b.h, text: b.text })), dropped, mode, pane: { width, height },
      markers: this.points.filter((pt) => pt.x >= 0 && pt.x <= width).map((pt) => ({ x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10, r: pt.r, code: pt.code })),
    });
  }

  private draw(target: any) {
    const pts = this.points;
    if (!pts.length) return;
    target.useMediaCoordinateSpace(({ context: ctx }: { context: CanvasRenderingContext2D }) => {
      ctx.save();
      for (const pt of pts) {
        const { x, y, r } = pt;
        ctx.beginPath();
        if (pt.code === "P") ctx.arc(x, y, r, 0, Math.PI * 2);
        else {
          const k = r * 0.9, c = Math.min(3, k * 0.4);
          ctx.moveTo(x - k + c, y - k);
          ctx.lineTo(x + k - c, y - k); ctx.quadraticCurveTo(x + k, y - k, x + k, y - k + c);
          ctx.lineTo(x + k, y + k - c); ctx.quadraticCurveTo(x + k, y + k, x + k - c, y + k);
          ctx.lineTo(x - k + c, y + k); ctx.quadraticCurveTo(x - k, y + k, x - k, y + k - c);
          ctx.lineTo(x - k, y - k + c); ctx.quadraticCurveTo(x - k, y - k, x - k + c, y - k);
          ctx.closePath();
        }
        ctx.fillStyle = INSIDER_FILL[pt.code];
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = INSIDER_EDGE;
        ctx.stroke();
        ctx.fillStyle = INSIDER_EDGE;
        ctx.font = `700 ${Math.round(Math.max(9, r * 1.15))}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(pt.code, x, y + 0.5);
      }
      // A thin leader from a marker to its label whenever the label sits away from it (stepped off its row or across).
      for (const b of this.labels) {
        const besideRight = b.x - (b.mx + b.mr) >= 0 && b.x - (b.mx + b.mr) <= 6;
        const besideLeft = b.mx - b.mr - (b.x + b.w) >= 0 && b.mx - b.mr - (b.x + b.w) <= 6;
        const level = Math.abs(b.y + b.h / 2 - b.my) <= b.mr;
        if ((besideRight || besideLeft) && level) continue;
        const tx = Math.max(b.x, Math.min(b.mx, b.x + b.w)), ty = Math.max(b.y, Math.min(b.my, b.y + b.h));
        const dx = tx - b.mx, dy = ty - b.my, dist = Math.hypot(dx, dy);
        if (dist <= b.mr + 1) continue;
        ctx.beginPath();
        ctx.moveTo(b.mx + (dx / dist) * (b.mr + 1), b.my + (dy / dist) * (b.mr + 1));
        ctx.lineTo(tx, ty);
        ctx.lineWidth = 1;
        ctx.strokeStyle = INSIDER_FILL[b.code];
        ctx.globalAlpha = 0.8;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // The notable labels: dark plate, a thin edge in the marker's colour, light text.
      ctx.font = LABEL_FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      for (const b of this.labels) {
        const rr = 4;
        ctx.beginPath();
        ctx.moveTo(b.x + rr, b.y);
        ctx.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + b.h, rr);
        ctx.arcTo(b.x + b.w, b.y + b.h, b.x, b.y + b.h, rr);
        ctx.arcTo(b.x, b.y + b.h, b.x, b.y, rr);
        ctx.arcTo(b.x, b.y, b.x + b.w, b.y, rr);
        ctx.closePath();
        ctx.fillStyle = "rgba(11, 18, 32, 0.9)";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = INSIDER_FILL[b.code];
        ctx.stroke();
        ctx.fillStyle = "#e5e7eb";
        ctx.fillText(b.text, b.x + LABEL_PAD, b.y + b.h / 2 + 0.5);
      }
      ctx.restore();
    });
  }
}
// ── Overlays (HMDI-4, shared/chartOverlays.ts): whale alert markers and off-exchange levels ──────────────────
// Whale alerts are diamonds above their candle, in the call token (blue) or the put token (amber), stacked by
// collision past each other and past the insider markers, each with its label ("$5.5M call flow, whale alert";
// "$5.5M call flow" on a phone) placed by the insider labels' rules (never over another label, a marker, a level tag or the price
// scale; one with no room is dropped and listed in Details). Off-exchange levels are dashed lines across the plot,
// under the candles, each labelled by its source at the plot's left edge, stacked so no two labels touch.
export type OverlayMarker = { key: string; t: number; type: "C" | "P"; label: { wide: string; short: string; key: string } };
export type OverlayLine = { key: string; source: LevelSource; price: number; label: string };
export type OverlayReport = { droppedMarkerLabels: string[]; droppedLevelLabels: string[]; offChart: string[] };
const OVERLAY_FONT = "500 12px ui-sans-serif, system-ui, -apple-system, sans-serif";
const OVERLAY_LABEL_H = 18;
const FLOW_R = 7;
/** The chart library's attribution mark (lightweight-charts: 35 by 19 px, about 10 px in from the pane's bottom left), with a margin. */
const LOGO_BOX = { w: 56, h: 38 };
const LEVEL_STYLE: Record<LevelSource, { color: string; dash: number[] }> = {
  finra: { color: "#cbd5e1", dash: [7, 4] },
  schwab: { color: "#f0abfc", dash: [2, 3] },
};
/** The off-exchange levels' names in the key, as their labels on a plot say them. */
const LEVEL_KEY_NAME: Record<LevelSource, string> = { finra: OVERLAY_NAMES.finra, schwab: OVERLAY_NAMES.schwab };
/** The candles' share of the plot: 8% clear above, the volume bars below. */
const SCALE_MARGINS = { top: 0.08, bottom: 0.25 } as const;
/** The call and put tokens (client/src/index.css --bc-call, --bc-put) as canvas colours, with the dark theme's as fallback. */
function tokenRgb(name: string, fallback: string): string {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return /^\d+\s+\d+\s+\d+$/.test(v) ? `rgb(${v.split(/\s+/).join(",")})` : fallback;
  } catch { return fallback; }
}

class OverlayLayer implements ISeriesPrimitive<Time> {
  private markers: OverlayMarker[] = [];
  private lines: OverlayLine[] = [];
  private bars = new Map<number, { h: number; l: number }>();
  private param: SeriesAttachedParameter<Time> | null = null;
  private measure: CanvasRenderingContext2D | null = null;
  private gammaLevels: Array<{ price: number; title: string }> = [];
  /** The insider layer, whose markers and labels these keep clear of. */
  constructor(private readonly insider: InsiderLayer) {}
  points: Array<{ key: string; t: number; x: number; y: number; r: number; type: "C" | "P"; extent: number; label: OverlayMarker["label"] }> = [];
  flowLabels: Array<Box & { text: string; type: "C" | "P"; mx: number; my: number; mr: number }> = [];
  lineDraw: Array<{ key: string; source: LevelSource; y: number }> = [];
  lineLabels: Array<Box & { text: string; source: LevelSource }> = [];
  onReport: ((r: OverlayReport & { pane: { width: number; height: number }; markers: Array<{ x: number; y: number; r: number; type: string }>; flowLabels: Array<Box & { text: string }>; levelLabels: Array<Box & { text: string; source: string }>; lines: Array<{ key: string; source: string; y: number | null }> }) => void) | null = null;

  setLevels(levels: Array<{ price: number; title: string }>) { this.gammaLevels = levels; this.updateAllViews(); this.param?.requestUpdate(); }
  /** With a key under the chart (a phone's board): the named levels, whose names are written there and not on the plot. */
  private keyLevels: KeyLevel[] | null = null;
  onKey: ((rows: KeyRow[]) => void) | null = null;
  setKeyLevels(levels: KeyLevel[] | null) { this.keyLevels = levels; this.updateAllViews(); this.param?.requestUpdate(); }
  set(markers: OverlayMarker[], lines: OverlayLine[], bars: Map<number, { h: number; l: number }>) {
    this.markers = markers; this.lines = lines; this.bars = bars;
    this.updateAllViews();
    this.param?.requestUpdate();
  }
  attached(param: SeriesAttachedParameter<Time>) { this.param = param; }
  detached() { this.param = null; this.points = []; this.flowLabels = []; this.lineDraw = []; this.lineLabels = []; }

  /** Room above the candles that carry a marker for the tallest stack and a label, so no marker is clipped. */
  autoscaleInfo(start: number, end: number) {
    const p = this.param;
    if (!p) return null;
    const room = this.tagRoom(start, end);
    if (!this.markers.length) return room;
    const times = new Set(this.markers.map((m) => m.t));
    const series = p.series as any;
    let lo = Infinity, hi = -Infinity, above = 0;
    for (let i = Math.max(0, Math.ceil(start)); i <= Math.floor(end); i++) {
      const b = series.dataByIndex?.(i);
      if (!b || !times.has(b.time as number)) continue;
      if (Number.isFinite(b.low)) lo = Math.min(lo, b.low);
      if (Number.isFinite(b.high)) hi = Math.max(hi, b.high);
      for (const pt of this.points) if (pt.t === b.time) above = Math.max(above, pt.extent);
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return room;
    const top = Math.max(above, 6 + 2 * FLOW_R) + OVERLAY_LABEL_H + 4;
    if (room) return { priceRange: { minValue: Math.min(lo, room.priceRange.minValue), maxValue: Math.max(hi, room.priceRange.maxValue) }, margins: { above: Math.max(top, room.margins.above), below: 0 } };
    return { priceRange: { minValue: lo, maxValue: hi }, margins: { above: top, below: 0 } };
  }

  /** With a key: the price range that keeps every level's price tag whole (shared/chartOverlays.ts levelTagRoom). */
  private tagRoom(start: number, end: number) {
    const p = this.param, levels = this.keyLevels?.filter((l) => l.dash === "price").map((l) => l.price) ?? [];
    if (!p || !levels.length) return null;
    const series = p.series as any;
    let lo = Infinity, hi = -Infinity, last = NaN;
    for (let i = Math.max(0, Math.ceil(start)); i <= Math.floor(end); i++) {
      const b = series.dataByIndex?.(i);
      if (!b || !Number.isFinite(b.low) || !Number.isFinite(b.high)) continue;
      lo = Math.min(lo, b.low); hi = Math.max(hi, b.high); last = b.close;
    }
    const h = ((p.chart as any).chartElement?.()?.clientHeight ?? 0) - p.chart.timeScale().height();
    if (!(hi > lo) || !(h > 0)) return null;
    const r = levelTagRoom(levels, Number.isFinite(last) ? [last] : [], lo, hi, h, SCALE_MARGINS);
    return { priceRange: { minValue: r.min, maxValue: r.max }, margins: { above: r.above, below: 0 } };
  }

  private readonly lineView: IPrimitivePaneView = { zOrder: () => "bottom", renderer: () => ({ draw: (target: any) => this.drawLines(target) }) };
  private readonly topView: IPrimitivePaneView = { zOrder: () => "top", renderer: () => ({ draw: (target: any) => this.drawTop(target) }) };
  paneViews() { return [this.lineView, this.topView]; }

  updateAllViews() {
    const p = this.param;
    if (!p) { this.points = []; this.flowLabels = []; this.lineDraw = []; this.lineLabels = []; return; }
    const ts = p.chart.timeScale();
    const width = ts.width();
    const el = (p.chart as any).chartElement?.() as HTMLElement | undefined;
    const height = Math.max(0, (el?.clientHeight ?? 0) - ts.height());
    const mode: "wide" | "short" = width < LABEL_SHORT_BELOW ? "short" : "wide";
    if (!this.measure && typeof document !== "undefined") this.measure = document.createElement("canvas").getContext("2d");
    const m = this.measure;
    const textW = (t: string, font: string) => { if (m) { m.font = font; return m.measureText(t).width; } return t.length * 7; };
    // Whale alerts: candidates above their bars, stacked past each other and the insider markers.
    const byKey = new Map(this.markers.map((mk) => [mk.key, mk]));
    const cands: Array<{ key: string; x: number; edge: number; r: number }> = [];
    for (const mk of this.markers) {
      const bar = this.bars.get(mk.t);
      const x = ts.timeToCoordinate(mk.t as UTCTimestamp);
      if (!bar || x == null) continue;
      const edge = p.series.priceToCoordinate(bar.h);
      if (edge == null) continue;
      cands.push({ key: mk.key, x, edge, r: FLOW_R });
    }
    const insiderDots = this.insider.points.map((pt) => ({ x: pt.x, y: pt.y, r: pt.r }));
    this.points = stackMarkers(cands, insiderDots).map((s) => { const mk = byKey.get(s.key)!; return { ...s, t: mk.t, type: mk.type, label: mk.label }; });
    // Reserved boxes: the gamma level tags at the plot's right edge, the insider labels and markers.
    const gammaBlocks = this.gammaLevels.map((lv) => {
      const y = p.series.priceToCoordinate(lv.price);
      if (y == null) return null;
      const w = textW(lv.title, "11px ui-monospace, monospace") + 16;
      return { x: width - w, y: y - 10, w, h: 20 };
    }).filter((b): b is { x: number; y: number; w: number; h: number } => !!b);
    const insiderBlocks = [
      ...this.insider.labels.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })),
      ...this.insider.points.map((pt) => ({ x: pt.x - pt.r, y: pt.y - pt.r, w: 2 * pt.r, h: 2 * pt.r })),
    ];
    // Off-exchange lines and their labels at the left edge.
    this.lineDraw = [];
    const lineItems: Array<{ key: string; y: number; w: number; h: number }> = [];
    const lineByKey = new Map(this.lines.map((l) => [l.key, l]));
    const reportLines: Array<{ key: string; source: string; y: number | null }> = [];
    for (const l of this.lines) {
      const y = p.series.priceToCoordinate(l.price);
      reportLines.push({ key: l.key, source: l.source, y: y == null ? null : Math.round(y * 10) / 10 });
      if (y == null) { lineItems.push({ key: l.key, y: -1, w: 0, h: OVERLAY_LABEL_H }); continue; }
      if (y >= 0 && y <= height) this.lineDraw.push({ key: l.key, source: l.source, y });
      lineItems.push({ key: l.key, y, w: textW(l.label, OVERLAY_FONT) + 2 * LABEL_PAD, h: OVERLAY_LABEL_H });
    }
    if (this.keyLevels) {
      // The names are in the key under the chart: here only the lines, and the key lists those on the plot now.
      const on = (price: number) => { const y = p.series.priceToCoordinate(price); return y != null && y >= 0 && y <= height; };
      this.onKey?.(levelKey([...this.keyLevels, ...this.lines.map((l): KeyLevel => ({ price: l.price, name: LEVEL_KEY_NAME[l.source], color: LEVEL_STYLE[l.source].color, dash: l.source }))].filter((l) => on(l.price))));
    }
    const markerBlocks = this.points.map((pt) => ({ x: pt.x - pt.r, y: pt.y - pt.r, w: 2 * pt.r, h: 2 * pt.r }));
    // The chart library's own mark sits at the pane's bottom left, where level labels are placed (review of #380: an
    // off-exchange label was drawn over it): its box is reserved, so a label there steps away from its line instead.
    const logoBlock = height > LOGO_BOX.h ? [{ x: 0, y: height - LOGO_BOX.h, w: LOGO_BOX.w, h: LOGO_BOX.h }] : [];
    const lv = placeLevelLabels(lineItems, { width, height }, [...gammaBlocks, ...insiderBlocks, ...markerBlocks, ...logoBlock]);
    this.lineLabels = (this.keyLevels ? [] : lv.placed).map((b) => { const l = lineByKey.get(b.key)!; return { ...b, text: l.label, source: l.source }; });
    // Large-print labels beside their markers, clear of everything above.
    const items = this.points.filter((pt) => pt.x >= 0 && pt.x <= width).map((pt) => {
      const text = pt.label[mode];
      return { key: pt.key, x: pt.x, y: pt.y, r: pt.r, w: textW(text, OVERLAY_FONT) + 2 * LABEL_PAD, h: OVERLAY_LABEL_H, up: true, text, type: pt.type };
    });
    const itemByKey = new Map(items.map((it) => [it.key, it]));
    const fl = layoutLabels(items, { width, height: height || 10_000 }, { obstacles: insiderDots, blocks: [...gammaBlocks, ...insiderBlocks, ...this.lineLabels] });
    this.flowLabels = fl.placed.map((b) => { const it = itemByKey.get(b.key)!; return { ...b, text: it.text, type: it.type, mx: it.x, my: it.y, mr: it.r }; });
    this.onReport?.({
      droppedMarkerLabels: fl.dropped, droppedLevelLabels: this.keyLevels ? [] : lv.dropped, offChart: lv.offChart, pane: { width, height },
      markers: this.points.filter((pt) => pt.x >= 0 && pt.x <= width).map((pt) => ({ x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10, r: pt.r, type: pt.type })),
      flowLabels: this.flowLabels.map((b) => ({ key: b.key, x: b.x, y: b.y, w: b.w, h: b.h, text: b.text })),
      levelLabels: this.lineLabels.map((b) => ({ key: b.key, x: b.x, y: b.y, w: b.w, h: b.h, text: b.text, source: b.source })),
      lines: reportLines,
    });
  }

  private drawLines(target: any) {
    if (!this.lineDraw.length) return;
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }: { context: CanvasRenderingContext2D; mediaSize: { width: number } }) => {
      ctx.save();
      for (const l of this.lineDraw) {
        const st = LEVEL_STYLE[l.source];
        ctx.beginPath();
        ctx.setLineDash(st.dash);
        ctx.moveTo(0, Math.round(l.y) + 0.5);
        ctx.lineTo(mediaSize.width, Math.round(l.y) + 0.5);
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = st.color;
        ctx.globalAlpha = 0.85;
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  private drawTop(target: any) {
    if (!this.points.length && !this.lineLabels.length) return;
    const fill = { C: tokenRgb("--bc-call", "#60a5fa"), P: tokenRgb("--bc-put", "#fcd34d") };
    target.useMediaCoordinateSpace(({ context: ctx }: { context: CanvasRenderingContext2D }) => {
      ctx.save();
      const plate = (b: Box, edge: string) => {
        const rr = 4;
        ctx.beginPath();
        ctx.moveTo(b.x + rr, b.y);
        ctx.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + b.h, rr);
        ctx.arcTo(b.x + b.w, b.y + b.h, b.x, b.y + b.h, rr);
        ctx.arcTo(b.x, b.y + b.h, b.x, b.y, rr);
        ctx.arcTo(b.x, b.y, b.x + b.w, b.y, rr);
        ctx.closePath();
        ctx.fillStyle = "rgba(11, 18, 32, 0.9)";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = edge;
        ctx.stroke();
      };
      // Diamonds with a thin dark edge so they read over candles.
      for (const pt of this.points) {
        const k = pt.r + 1;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - k); ctx.lineTo(pt.x + k, pt.y); ctx.lineTo(pt.x, pt.y + k); ctx.lineTo(pt.x - k, pt.y); ctx.closePath();
        ctx.fillStyle = fill[pt.type];
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = INSIDER_EDGE;
        ctx.stroke();
      }
      // A thin leader from a marker to its label when the label sits away from it.
      for (const b of this.flowLabels) {
        const tx = Math.max(b.x, Math.min(b.mx, b.x + b.w)), ty = Math.max(b.y, Math.min(b.my, b.y + b.h));
        const dx = tx - b.mx, dy = ty - b.my, dist = Math.hypot(dx, dy);
        if (dist <= b.mr + 6) continue;
        ctx.beginPath();
        ctx.moveTo(b.mx + (dx / dist) * (b.mr + 1), b.my + (dy / dist) * (b.mr + 1));
        ctx.lineTo(tx, ty);
        ctx.lineWidth = 1;
        ctx.strokeStyle = fill[b.type];
        ctx.globalAlpha = 0.8;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.font = OVERLAY_FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      for (const b of this.lineLabels) { plate(b, LEVEL_STYLE[b.source].color); ctx.fillStyle = "#e5e7eb"; ctx.fillText(b.text, b.x + LABEL_PAD, b.y + b.h / 2 + 0.5); }
      // The whale label in its contract's colour (blue call, amber put), on the same dark plate.
      for (const b of this.flowLabels) { plate(b, fill[b.type]); ctx.fillStyle = fill[b.type]; ctx.fillText(b.text, b.x + LABEL_PAD, b.y + b.h / 2 + 0.5); }
      ctx.restore();
    });
  }
}

type GammaLevels = {
  callWall: number | null;
  putWall: number | null;
  zeroGamma: number | null;
  maxPain: number | null;
  maxPainScope?: MaxPainScope;
  regime: "positive" | "negative" | "neutral" | "unknown";
};

export default function LightweightCandlestick({
  candles,
  gamma,
  symbol,
  height = 460,
  showVolume = true,
  showGamma = true,
  newsMarkers,
  onMarkerClick,
  insiderMarkers,
  onInsiderLabels,
  flowMarkers,
  levelLines,
  bookLines,
  levelNames = "plot",
  onOverlayReport,
}: {
  candles: Candle[];
  gamma: GammaLevels | null;
  symbol: string;
  height?: number;
  showVolume?: boolean;
  showGamma?: boolean;
  newsMarkers?: NewsMarker[];
  onMarkerClick?: (markerId: string) => void;
  /** Insider filings (SEC Form 4) codes P and S, one marker per owner, day and code (shared/insiders.ts); a notable one carries its label. */
  insiderMarkers?: LabelledMarker[];
  /** The notable labels the chart had no room for (their keys), each time that list changes. */
  onInsiderLabels?: (dropped: string[]) => void;
  /** Whale alert markers (shared/chartOverlays.ts selectFlowMarkers): each on the candle its alert fired in. */
  flowMarkers?: OverlayMarker[];
  /** Off-exchange levels, each labelled by its source (shared/chartOverlays.ts finraLines, schwabLines). */
  levelLines?: OverlayLine[];
  /** Named levels from the level book, in this chart's own prices (shared/bookLines.ts; the Workspace's price chart). */
  bookLines?: ReadonlyArray<{ price: number; title: string; color: string; width: 1 | 2; levels?: ReadonlyArray<{ name: string }> }>;
  /** Where the levels' names go: on the plot at their lines, or in a key under the chart (a phone's board, where a name on the plot covers candles). */
  levelNames?: "plot" | "key";
  /** The overlay labels the chart had no room for and the levels outside its price range, each time they change. */
  onOverlayReport?: (r: OverlayReport) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const gammaLinesRef = useRef<IPriceLine[]>([]);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const markerIdByTimeRef = useRef<Map<number, string>>(new Map());
  const onMarkerClickRef = useRef(onMarkerClick);
  onMarkerClickRef.current = onMarkerClick;
  // Insider markers by the candle time they sit on, for the hover/tap tooltip.
  const insiderByTimeRef = useRef<Map<number, InsiderMarker[]>>(new Map());
  const insiderLayerRef = useRef<InsiderLayer | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [insiderTip, setInsiderTip] = useState<{ t: number; x: number; items: InsiderMarker[] } | null>(null);
  const [insiderPlaced, setInsiderPlaced] = useState(0);
  const [keyRows, setKeyRows] = useState<KeyRow[]>([]);
  // The newest insider marker's candle time, and a function that writes where it sits across the chart now.
  const lastInsiderTimeRef = useRef<number | null>(null);
  // The outer box carries the label layout for the CI scan (data-insider-label-*); the dropped list goes up once per change.
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const onInsiderLabelsRef = useRef(onInsiderLabels);
  onInsiderLabelsRef.current = onInsiderLabels;
  const droppedKeyRef = useRef<string | null>(null);
  // Range changes the page makes itself (new data, fit to content) do not close the tooltip; a pan, zoom or resize does.
  const ignoreRangeUntilRef = useRef(0);
  const updateInsiderXRef = useRef<() => void>(() => {});
  const overlayLayerRef = useRef<OverlayLayer | null>(null);
  const onOverlayReportRef = useRef(onOverlayReport);
  onOverlayReportRef.current = onOverlayReport;
  const overlayKeyRef = useRef<string | null>(null);

  // Init + cleanup
  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: "rgba(0,0,0,0)" },
        textColor: "rgba(228, 228, 231, 0.8)",
        fontFamily: "var(--font-mono)",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.04)" },
        horzLines: { color: "rgba(255,255,255,0.06)" },
      },
      rightPriceScale: {
        borderColor: "rgba(255,255,255,0.15)",
        scaleMargins: { top: SCALE_MARGINS.top, bottom: showVolume ? SCALE_MARGINS.bottom : SCALE_MARGINS.top },
      },
      timeScale: {
        borderColor: "rgba(255,255,255,0.15)",
        timeVisible: true,
        secondsVisible: false,
        // ET axis labels — lightweight-charts renders epoch time as UTC by
        // default, which put SPX afternoon bars at "17:00-19:00". Format all
        // tick marks in America/New_York so the axis matches the tape.
        tickMarkFormatter: (time: number, tickMarkType: number) => {
          const d = new Date(time * 1000);
          // 0=year 1=month 2=day-of-month — date-level marks get dates, not clock times
          if (tickMarkType <= 2) {
            return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
          }
          return d.toLocaleTimeString("en-US", {
            hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/New_York",
          });
        },
      },
      localization: {
        timeFormatter: (time: number) =>
          new Date(time * 1000).toLocaleString("en-US", {
            month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
            hour12: true, timeZone: "America/New_York",
          }) + " ET",
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(34,211,238,0.4)", width: 1, style: LineStyle.Dashed, labelBackgroundColor: "#0891b2" },
        horzLine: { color: "rgba(34,211,238,0.4)", width: 1, style: LineStyle.Dashed, labelBackgroundColor: "#0891b2" },
      },
      // Buttery gestures — pinch to zoom, momentum glide after a flick,
      // drag anywhere (chart or axes) to pan/scale.
      handleScale: {
        pinch: true,
        mouseWheel: true,
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
      },
      handleScroll: {
        mouseWheel: false, // wheel = zoom, not scroll (matches trading platforms)
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false, // leave vertical swipes to the page
      },
      kineticScroll: { touch: true, mouse: true },
    });
    const candle = chart.addSeries(CandlestickSeries, {
      upColor: "#10b981",
      downColor: "#f43f5e",
      wickUpColor: "#10b981",
      wickDownColor: "#f43f5e",
      borderVisible: false,
    });
    chartRef.current = chart;
    candleRef.current = candle;
    const insiderLayer = new InsiderLayer();
    insiderLayer.onLabels = (rep) => {
      const w = wrapRef.current;
      if (w) {
        w.setAttribute("data-insider-labels", String(rep.placed.length));
        w.setAttribute("data-insider-labels-dropped", String(rep.dropped.length));
        w.setAttribute("data-insider-label-mode", rep.mode);
        w.setAttribute("data-insider-pane-width", String(Math.round(rep.pane.width)));
        w.setAttribute("data-insider-pane-height", String(Math.round(rep.pane.height)));
        w.setAttribute("data-insider-label-boxes", JSON.stringify(rep.placed));
        w.setAttribute("data-insider-marker-boxes", JSON.stringify(rep.markers));
      }
      const key = rep.dropped.join("|");
      if (key !== droppedKeyRef.current) { droppedKeyRef.current = key; onInsiderLabelsRef.current?.(rep.dropped); }
    };
    candle.attachPrimitive(insiderLayer);
    insiderLayerRef.current = insiderLayer;
    // Attached after the insider layer, so its views are laid out after the insider markers and labels they keep clear of.
    const overlayLayer = new OverlayLayer(insiderLayer);
    overlayLayer.onReport = (rep) => {
      const w = wrapRef.current;
      if (w) {
        w.setAttribute("data-flow-markers", String(rep.markers.length));
        w.setAttribute("data-flow-marker-boxes", JSON.stringify(rep.markers));
        w.setAttribute("data-flow-label-boxes", JSON.stringify(rep.flowLabels));
        w.setAttribute("data-flow-labels-dropped", String(rep.droppedMarkerLabels.length));
        w.setAttribute("data-level-lines", JSON.stringify(rep.lines));
        w.setAttribute("data-level-label-boxes", JSON.stringify(rep.levelLabels));
        w.setAttribute("data-level-labels-dropped", String(rep.droppedLevelLabels.length));
        w.setAttribute("data-overlay-pane-width", String(Math.round(rep.pane.width)));
        w.setAttribute("data-overlay-pane-height", String(Math.round(rep.pane.height)));
      }
      const key = `${rep.droppedMarkerLabels.join("|")}#${rep.droppedLevelLabels.join("|")}#${rep.offChart.join("|")}`;
      if (key !== overlayKeyRef.current) { overlayKeyRef.current = key; onOverlayReportRef.current?.({ droppedMarkerLabels: rep.droppedMarkerLabels, droppedLevelLabels: rep.droppedLevelLabels, offChart: rep.offChart }); }
    };
    overlayLayer.onKey = (rows) => setKeyRows((cur) => (JSON.stringify(cur) === JSON.stringify(rows) ? cur : rows));
    candle.attachPrimitive(overlayLayer);
    overlayLayerRef.current = overlayLayer;

    if (showVolume) {
      const vol = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "vol",
        color: "rgba(148,163,184,0.5)",
        // With a key the scale holds prices only: the last bar's volume had a tag of its own there ("0" on an index).
        ...(levelNames === "key" ? { lastValueVisible: false, priceLineVisible: false } : {}),
      });
      chart.priceScale("vol").applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      });
      volRef.current = vol;
    }

    // Click handler for news markers — detect which marker (if any) was clicked.
    chart.subscribeClick((param) => {
      const t = (param.time as number | undefined);
      if (t == null) return;
      const id = markerIdByTimeRef.current.get(t);
      if (id && onMarkerClickRef.current) onMarkerClickRef.current(id);
      // A tap on an insider marker's candle opens its tooltip (phones have no hover).
      const ins = insiderByTimeRef.current.get(t);
      setInsiderTip(ins && param.point ? { t, x: param.point.x, items: ins } : null);
    });
    chart.subscribeCrosshairMove((param) => {
      const t = (param.time as number | undefined);
      const ins = t != null ? insiderByTimeRef.current.get(t) : undefined;
      if (ins && param.point && t != null) setInsiderTip((cur) => (cur && cur.t === t && cur.items === ins ? cur : { t, x: param.point!.x, items: ins }));
      else if (!param.point) setInsiderTip(null);
      else setInsiderTip((cur) => (cur && t != null && insiderByTimeRef.current.get(t) === cur.items ? cur : null));
    });

    // Where the newest insider marker sits (px from the chart's left), kept current as the view zooms, scrolls or
    // resizes: the CI phone scan hovers it for the tooltip.
    const updateInsiderX = () => {
      const t = lastInsiderTimeRef.current;
      const x = t != null ? chart.timeScale().timeToCoordinate(t as UTCTimestamp) : null;
      containerRef.current?.setAttribute("data-insider-last-x", x != null ? String(Math.round(x)) : "");
    };
    updateInsiderXRef.current = updateInsiderX;
    chart.timeScale().subscribeVisibleLogicalRangeChange(updateInsiderX);
    chart.timeScale().subscribeSizeChange(updateInsiderX);
    // A pan, a zoom or a resize moves the marker away from its tooltip: close it (a hover or tap opens it again).
    const closeTip = () => { if (performance.now() >= ignoreRangeUntilRef.current) setInsiderTip(null); };
    chart.timeScale().subscribeVisibleLogicalRangeChange(closeTip);
    chart.timeScale().subscribeSizeChange(closeTip);

    // Double-click/double-tap on the chart body resets the view.
    const el = containerRef.current;
    const onDblClick = () => chart.timeScale().fitContent();
    el.addEventListener("dblclick", onDblClick);

    // ResizeObserver — follows container size (rotation, layout shifts,
    // sidebar toggles) without waiting for a window resize event.
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (w && chartRef.current) { chartRef.current.applyOptions({ width: Math.floor(w) }); setInsiderTip(null); }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      el.removeEventListener("dblclick", onDblClick);
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
      volRef.current = null;
      gammaLinesRef.current = [];
      markersPluginRef.current = null;
      insiderLayerRef.current = null;
      overlayLayerRef.current = null;
      overlayKeyRef.current = null;
      markerIdByTimeRef.current.clear();
      insiderByTimeRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height, showVolume, levelNames]);

  // Push candle data whenever it changes
  useEffect(() => {
    if (!candleRef.current || candles.length === 0) return;
    // Dedupe by timestamp AND ensure strictly ascending — lightweight-charts requires this
    const seen = new Set<number>();
    const deduped = candles.filter((c) => {
      if (seen.has(c.t)) return false;
      seen.add(c.t);
      return true;
    });
    deduped.sort((a, b) => a.t - b.t);
    const data = deduped.map((c) => ({
      time: c.t as UTCTimestamp,
      open: c.o,
      high: c.h,
      low: c.l,
      close: c.c,
    }));
    ignoreRangeUntilRef.current = performance.now() + 500;
    candleRef.current.setData(data);
    if (volRef.current) {
      const vData = deduped.map((c) => ({
        time: c.t as UTCTimestamp,
        value: c.v ?? 0,
        color: c.c >= c.o ? "rgba(16,185,129,0.4)" : "rgba(244,63,94,0.4)",
      }));
      volRef.current.setData(vData);
    }
    // Fit on first load, leave user zoom afterward. Heuristic: fit if current
    // visible range is empty or covers all data.
    if (chartRef.current) {
      chartRef.current.timeScale().fitContent();
    }
  }, [candles]);

  // New data or another symbol: the open insider tooltip no longer describes what is drawn.
  useEffect(() => { setInsiderTip(null); }, [symbol]);
  // Another ticker: the overlay report goes up again on the next layout, even when its lists read the same, so the
  // page's Details never keep the last ticker's "no room" and "off chart" lines (the page holds no reset of its own).
  useEffect(() => { overlayKeyRef.current = null; overlayLayerRef.current?.updateAllViews(); }, [symbol]);

  // Push gamma lines
  useEffect(() => {
    if (!candleRef.current) return;
    // Remove existing lines
    for (const line of gammaLinesRef.current) {
      candleRef.current.removePriceLine(line);
    }
    gammaLinesRef.current = [];
    const levels: Array<{ price: number; title: string }> = [];
    insiderLayerRef.current?.setLevels(levels);
    overlayLayerRef.current?.setLevels(levels);
    const named: KeyLevel[] = [];
    const inKey = levelNames === "key";
    const add = (price: number, color: string, title: string, width = 2, name = title.replace(/ [\d,.]+$/, "")) => {
      // Two levels at one price share one line and one tag; the key names both.
      const drawn = inKey && named.some((l) => l.price === price);
      if (inKey) named.push({ price, name, color, dash: "price" });
      if (drawn) return;
      const line = candleRef.current!.createPriceLine({
        price,
        color,
        lineWidth: width as any,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: inKey ? "" : title,
      });
      gammaLinesRef.current.push(line);
      if (!inKey) levels.push({ price, title });
    };
    // A wall can be missing (no positive/negative strike): skip it, never call .toFixed on null.
    if (showGamma && gamma) {
      if (gamma.callWall != null && Number.isFinite(gamma.callWall)) add(gamma.callWall, "#f43f5e", `${CHART_LEVEL_WORDS.callWall.label} ${gamma.callWall.toFixed(0)}`);
      if (gamma.putWall != null && Number.isFinite(gamma.putWall)) add(gamma.putWall, "#10b981", `${CHART_LEVEL_WORDS.putWall.label} ${gamma.putWall.toFixed(0)}`);
      if (gamma.zeroGamma != null) add(gamma.zeroGamma, "#f59e0b", `${CHART_LEVEL_WORDS.zeroGamma.label} ${gamma.zeroGamma.toFixed(0)}`);
      if (gamma.maxPain != null) add(gamma.maxPain, "#8b5cf6", `${maxPainName(gamma.maxPainScope)} ${gamma.maxPain.toFixed(0)}${maxPainShort(gamma.maxPainScope) ? ` (${maxPainShort(gamma.maxPainScope)})` : ""}`, 1, `${maxPainName(gamma.maxPainScope)}${maxPainShort(gamma.maxPainScope) ? ` (${maxPainShort(gamma.maxPainScope)})` : ""}`);
    }
    for (const l of bookLines ?? []) add(l.price, l.color, l.title, l.width, l.levels?.map((x) => x.name).join(" · "));
    insiderLayerRef.current?.setLevels(levels);
    overlayLayerRef.current?.setLevels(levels);
    overlayLayerRef.current?.setKeyLevels(inKey ? named : null);
  }, [gamma, showGamma, bookLines, levelNames]);

  // Whale alert markers and off-exchange levels (OverlayLayer, above). A marker whose candle is not in the data is not drawn.
  useEffect(() => {
    const layer = overlayLayerRef.current;
    if (!layer) return;
    const bars = new Map<number, { h: number; l: number }>();
    for (const c of candles) if (!bars.has(c.t)) bars.set(c.t, { h: c.h, l: c.l });
    layer.set(candles.length ? (flowMarkers ?? []).filter((m) => bars.has(m.t)) : [], candles.length ? levelLines ?? [] : [], bars);
  }, [flowMarkers, levelLines, candles]);

  // Push news markers — maps each event to a chart marker color-coded by direction,
  // shaped by tier. Multiple events at the same minute would collide so we snap
  // each marker's `time` to the nearest candle bucket and track id<->time.
  useEffect(() => {
    if (!candleRef.current || !chartRef.current) return;

    // Lazily attach the markers plugin once. Plugin is destroyed with the chart.
    if (!markersPluginRef.current) {
      try {
        markersPluginRef.current = createSeriesMarkers(candleRef.current, []);
      } catch (e) {
        // older lightweight-charts: fall back to deprecated setMarkers if available
        // (we keep going — markers just won't render)
        // eslint-disable-next-line no-console
        console.warn("[lightweightChart] markers plugin unavailable:", (e as any)?.message);
      }
    }
    if (!markersPluginRef.current) return;

    markerIdByTimeRef.current.clear();
    insiderByTimeRef.current.clear();
    const items: NewsMarker[] = newsMarkers ?? [];
    const insiders: InsiderMarker[] = insiderMarkers ?? [];
    if ((!items.length && !insiders.length) || candles.length === 0) {
      markersPluginRef.current.setMarkers([]);
      insiderLayerRef.current?.set([], new Map());
      setInsiderPlaced(0);
      setInsiderTip(null);
      lastInsiderTimeRef.current = null;
      updateInsiderXRef.current();
      return;
    }

    // Build sorted candle times for snapping
    const candleTimes = candles.map((c) => c.t).sort((a, b) => a - b);
    const minT = candleTimes[0];
    const maxT = candleTimes[candleTimes.length - 1];

    function snap(t: number): number {
      if (t <= minT) return minT;
      if (t >= maxT) return maxT;
      // binary search for nearest
      let lo = 0, hi = candleTimes.length - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (candleTimes[mid] <= t) lo = mid; else hi = mid;
      }
      return Math.abs(candleTimes[lo] - t) <= Math.abs(candleTimes[hi] - t) ? candleTimes[lo] : candleTimes[hi];
    }

    const colorFor = (d: NewsMarker["direction"]) =>
      d === "BULL" ? "#10b981" : d === "BEAR" ? "#f43f5e" : "#f59e0b";
    const shapeFor = (tier: NewsMarker["tier"]): SeriesMarker<Time>["shape"] =>
      tier === "TIER_1" ? "circle" : tier === "TIER_2" ? "square" : "arrowDown";
    const sizeFor = (tier: NewsMarker["tier"]) =>
      tier === "TIER_1" ? 2 : tier === "TIER_2" ? 1.5 : 1;
    const textFor = (m: NewsMarker) => {
      const label = m.category === "SENTIMENT_CLUSTER" ? "∇" :
                    m.category === "EARNINGS" ? "E" :
                    m.category === "GUIDANCE" ? "G" :
                    m.category === "M&A" ? "M" :
                    m.category === "FDA" ? "R" :
                    m.category === "FED" ? "F" :
                    m.category === "RATING" ? "↑↓" :
                    m.category === "FLOW" ? "♦" :
                    "●";
      return label;
    };

    // Snap, dedupe by snapped time keeping highest priority (TIER_1 > TIER_2 > SENTIMENT_SHIFT)
    const tierWeight: Record<NewsMarker["tier"], number> = { TIER_1: 3, TIER_2: 2, SENTIMENT_SHIFT: 1 };
    const byTime = new Map<number, NewsMarker>();
    for (const m of items) {
      const snapped = snap(m.time);
      const existing = byTime.get(snapped);
      if (!existing || tierWeight[m.tier] > tierWeight[existing.tier]) {
        byTime.set(snapped, m);
      }
    }

    const markers: SeriesMarker<Time>[] = [];
    for (const [snapped, m] of byTime.entries()) {
      markerIdByTimeRef.current.set(snapped, m.id);
      markers.push({
        time: snapped as UTCTimestamp,
        position: m.direction === "BEAR" ? "aboveBar" : "belowBar",
        color: colorFor(m.direction),
        shape: shapeFor(m.tier),
        text: textFor(m),
        size: sizeFor(m.tier),
      });
    }
    // Insider filings: each trade date on the candle that holds that day (the last candle starting before the day
    // ends), only when the chart covers the day; never pulled onto an edge candle. Drawn by InsiderLayer (above):
    // told apart by colour, shape and letter (blue circle P below the bar, sand square S above it), sized by value.
    const dots: InsiderDot[] = [];
    const span = candleTimes.length > 1 ? candleTimes[candleTimes.length - 1] - candleTimes[candleTimes.length - 2] : 86_400;
    let placed = 0;
    for (const m of insiders) {
      const dayStart = Math.floor(etWallToEpochMs(m.date, 0) / 1000);
      const dayEnd = dayStart + 86_400;
      if (dayEnd <= minT || dayStart > maxT + Math.max(span, 86_400) - 1) continue;
      let lo = 0, hi = candleTimes.length - 1, idx = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (candleTimes[mid] < dayEnd) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
      if (idx < 0) continue;
      const t = candleTimes[idx];
      const list = insiderByTimeRef.current.get(t) ?? [];
      list.push(m);
      insiderByTimeRef.current.set(t, list);
      placed++;
      dots.push({ t, code: m.code, size: markerSize(m.value), label: (m as LabelledMarker).label });
    }
    // Each candle's high and low as the series draws it: the first of any duplicate time (the data effect keeps the first).
    const bars = new Map<number, { h: number; l: number }>();
    for (const c of candles) if (!bars.has(c.t)) bars.set(c.t, { h: c.h, l: c.l });
    insiderLayerRef.current?.set(dots, bars);
    // An open tooltip stays while its candle still has markers (with the new rows), and closes when they are gone.
    setInsiderTip((cur) => { if (!cur) return cur; const items = insiderByTimeRef.current.get(cur.t); return items ? { ...cur, items } : null; });
    setInsiderPlaced(placed);
    markers.sort((a, b) => (a.time as number) - (b.time as number));
    markersPluginRef.current.setMarkers(markers);
    lastInsiderTimeRef.current = [...insiderByTimeRef.current.keys()].sort((a, b) => b - a)[0] ?? null;
    updateInsiderXRef.current();
    requestAnimationFrame(() => updateInsiderXRef.current());
  }, [newsMarkers, insiderMarkers, candles]);

  // The insider tooltip beside its marker: to the right, or to the left near the right edge, kept inside the plot
  // (never over the price scale or the time axis); above or below the marker when neither side has room (phones).
  useLayoutEffect(() => {
    const el = tipRef.current, chart = chartRef.current, box = containerRef.current;
    if (!insiderTip || !el || !chart || !box) return;
    const plotW = chart.timeScale().width();
    const plotH = Math.max(0, box.clientHeight - chart.timeScale().height());
    const pad = 6;
    el.style.maxWidth = `${Math.max(160, Math.min(480, plotW - 2 * pad))}px`;
    const w = el.offsetWidth, h = el.offsetHeight;
    const pts = insiderLayerRef.current?.points.filter((p) => p.t === insiderTip.t) ?? [];
    const x = pts.length ? pts[0].x : insiderTip.x;
    const y = pts.length ? pts.reduce((a, p) => a + p.y, 0) / pts.length : plotH * 0.4;
    const r = pts.length ? Math.max(...pts.map((p) => p.r)) : 8;
    const gap = r + 8;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    let left: number, top: number;
    if (x + gap + w <= plotW - pad) { left = x + gap; top = y - h / 2; }
    else if (x - gap - w >= pad) { left = x - gap - w; top = y - h / 2; }
    else {
      left = x - w / 2;
      const ys = pts.map((p) => p.y);
      const lowY = ys.length ? Math.max(...ys) + r + 8 : y + gap;
      const highY = ys.length ? Math.min(...ys) - r - 8 : y - gap;
      top = lowY + h <= plotH - pad ? lowY : highY - h;
    }
    left = clamp(left, pad, Math.max(pad, plotW - w - pad));
    top = clamp(top, pad, Math.max(pad, plotH - h - pad));
    el.style.left = `${Math.round(box.offsetLeft + left)}px`;
    el.style.top = `${Math.round(box.offsetTop + top)}px`;
    el.style.visibility = "visible";
  }, [insiderTip]);

  return (
    <div
      ref={wrapRef}
      className="relative rounded-lg border border-border/40 bg-black/20 p-2"
      data-testid={`lightweight-${symbol}`}
      data-chart-engine="lightweight"
      data-gamma-callwall={showGamma && gamma && gamma.callWall != null ? String(gamma.callWall) : ""}
      data-book-levels={(bookLines ?? []).map((l) => l.price).join(",")}
      data-last-close={candles.length ? String(candles[candles.length - 1].c) : ""}
      data-insider-markers={insiderPlaced}
    >
      <div ref={containerRef} className="bc-chart" style={{ height, width: "100%" }} />
      {insiderTip && (
        <div
          ref={tipRef}
          role="tooltip"
          data-testid="insider-marker-tooltip"
          className="pointer-events-none absolute left-0 top-0 z-10 w-max space-y-1 rounded-md border border-border/60 bg-background/95 px-2 py-1.5 text-[11px] leading-snug shadow-lg"
          style={{ visibility: "hidden" }}
        >
          {insiderTip.items.slice(0, 3).map((m, i) => {
            const tip = markerTooltipCompact(m);
            return (
              <div key={i} className={i ? "border-t border-border/40 pt-1" : ""}>
                <div className="font-medium text-foreground">{tip.head}</div>
                {/* Each part kept whole: a line breaks only after a separator, never inside a date. */}
                <div className="text-muted-foreground tabular-nums">
                  {tip.parts.map((part, j) => (
                    <Fragment key={j}>{j > 0 && "\u00a0· "}<span className="whitespace-nowrap">{part}</span></Fragment>
                  ))}
                </div>
              </div>
            );
          })}
          {insiderTip.items.length > 3 && <div className="text-muted-foreground">and {insiderTip.items.length - 3} more on this candle</div>}
        </div>
      )}
      {levelNames === "key" && keyRows.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-5 text-foreground" aria-label="Levels on the chart, highest first" data-testid="chart-level-key" data-word-budget="data">
          {keyRows.map((r) => (
            <li key={r.price} className="flex min-w-0 items-center gap-1.5">
              {r.marks.map((k) => <span key={`${k.color}${k.dash}`} aria-hidden="true" className={`w-3.5 shrink-0 border-t-2 ${k.dash === "schwab" ? "border-dotted" : "border-dashed"}`} style={{ borderColor: k.color }} />)}
              <span className="min-w-0">{r.names}</span>
              <span className="font-mono tabular-nums text-muted-foreground">{r.price}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-[11px] text-muted-foreground">
        <span>Lightweight Charts · TradingView open-source</span>
        {insiderPlaced > 0 && <span data-testid="insider-marker-legend">Form 4: circle P {CODE_LABELS.P}, square S {CODE_LABELS.S}, sized by value</span>}
        {candles.length > 0 && <span>{candles.length} candles</span>}
      </div>
    </div>
  );
}
