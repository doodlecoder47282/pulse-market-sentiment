// The Models share card (owner, Monday, December 14, 2026, 12:04 and 12:08 AM ET: "image should display these levels on a
// real chart with real line bands outward to projected areas" and "make this look like the million dollar app it is"),
// for the 0DTE, Week, Month and 3 Months views alike. Drawn on a canvas from the board's data (shared/shareChart.ts
// ShareCardSpec: the same numbers the cards show), never captured from the page, with no library.
//
// Design (one hierarchy, reads in five seconds in a chat):
//   - a headline row: the ticker and price large (Anton, the only place it is used), the day's change, the horizon with
//     its full dates and the as-of time in Eastern
//   - the hero chart: Schwab's candles, level lines from the first candle to the plot's right edge, the option-priced
//     50%, 75% and 90% bands widening right of "now" with the square root of trading time, each step's priced box, the
//     routes through real levels, the price now dotted; price pills on a right-hand scale, names muted beside them
//   - a slim rail of at most four stat blocks (big number, small label), one bottom strip of steps, the ladders as two
//     short lines, a small wordmark and the notice in muted text
// Type: 32 / 20 / 14 / 11 layout px (64 / 40 / 28 / 22 at 2x), two weights; no text under 22 device px. Colour: a deep
// near-black ground, panels one step lighter with 1 px hairlines; calls in the terminal's call blue, puts in its put
// amber, green and red only for the change; one neutral hue for the bands; white for "now".
//
// Two formats from one drawing (shared/shareChart.ts SHARE_FORMATS): the 16:9 card (1200 by 675 at 2x), the default
// copy, and the full picture (2000 by 1300). Every string drawn is recorded with its device size, and the chart's own
// checks (candles, bands, level line ends, label boxes) are left on window.__bcWeekImage for the layout scan.

import type { CardTone, ShareCardSpec, ShareChart, ShareLevel } from "@shared/shareChart";
import { CHART_LABELS_MAX, bandLabels, levelLabel } from "@shared/shareChart";
import { layoutLabels } from "@shared/modelChartLayout";
import { isNativeApp } from "@/lib/queryClient";

// The terminal's dark palette (client/src/index.css: --bc-call 96 165 250, --bc-put 252 211 77 in the dark theme).
const C = {
  bg: "#07090d", panel: "#0d1117", hair: "#1c2330", grid: "#121822", text: "#f2f4f8", muted: "#8b95a7", faint: "#4b5565",
  call: "#60a5fa", put: "#fcd34d", up: "#34d399", down: "#f87171", now: "#ffffff", band: "148,163,184", candleUp: "#34d399", candleDown: "#f87171",
};
const SANS = 'Inter, -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, system-ui, sans-serif';
const POSTER = `Anton, "Bebas Neue", Impact, "Arial Narrow", ${SANS}`;
const T = { head: 32, big: 20, mid: 14, small: 11 } as const;
const toneColor = (t: CardTone | undefined, fallback = C.text) => (t === "call" ? C.call : t === "put" ? C.put : t === "up" ? C.up : t === "down" ? C.down : t === "warn" ? C.put : t === "muted" ? C.muted : t === "accent" ? C.now : fallback);
const levelColor = (l: ShareLevel) => (l.tone === "call" ? C.call : l.tone === "put" ? C.put : l.tone === "hold" ? "#e5e7eb" : l.tone === "pain" ? "#c4b5fd" : l.tone === "pivot" ? "#9aa3b2" : "#cbd5e1");
const px = (x: number) => Math.round(x).toLocaleString("en-US");

export interface ChartCheck { candles: number; bands: number[]; plotRight: number; levelLines: Array<{ name: string; x2: number }>; labels: Array<{ x: number; y: number; w: number; h: number; text: string }> }
/** A line of text drawn inside a rail or strip panel: where its box ends and where the panel ends (layout px). */
export interface PanelFit { panel: string; text: string; bottom: number; panelBottom: number }
export interface ShareImage { canvas: HTMLCanvasElement; texts: Array<{ text: string; px: number }>; width: number; height: number; file: string; chart: ChartCheck | null; fits: PanelFit[] }

interface Pen { ctx: CanvasRenderingContext2D; scale: number; log: Array<{ text: string; px: number }> }
interface TextOpts { font?: string; weight?: number; color?: string; align?: CanvasTextAlign; maxW?: number; track?: number }

/** One line of text at a layout size (never under 11 layout px), recorded with its device size for the scan. */
function text(p: Pen, s: string, x: number, y: number, size: number, o: TextOpts = {}): number {
  if (!s) return 0;
  const sz = Math.max(T.small, size);
  const ctx = p.ctx;
  ctx.font = `${o.weight ?? 400} ${sz}px ${o.font ?? SANS}`;
  ctx.fillStyle = o.color ?? C.text;
  ctx.textAlign = o.align ?? "left";
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (o.track) c.letterSpacing = `${o.track}px`;
  ctx.fillText(s, x, y, o.maxW);
  const w = Math.min(ctx.measureText(s).width, o.maxW ?? Infinity);
  if (o.track) c.letterSpacing = "0px";
  p.log.push({ text: s, px: Math.round(sz * p.scale * 10) / 10 });
  return w;
}
function measure(p: Pen, s: string, size: number, weight = 400, font = SANS): number {
  p.ctx.font = `${weight} ${Math.max(T.small, size)}px ${font}`;
  return p.ctx.measureText(s).width;
}
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 14): void {
  ctx.fillStyle = C.panel; rr(ctx, x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = C.hair; ctx.lineWidth = 1; ctx.stroke();
}
/**
 * Shorten a line to fit `maxW` with an ellipsis rather than squeezing the letters. A step card's line first loses its
 * least telling words: the "+2" count of more events, then "inside" after a chance, "(est.)" becoming "est.".
 */
function fit(p: Pen, s: string, size: number, maxW: number, weight = 400): string {
  if (measure(p, s, size, weight) <= maxW) return s;
  const lighter = [s.replace(/ \+\d+$/, ""), s.replace(/ \+\d+$/, "").replace(/ inside$/, "").replace(/ \(est\.\)/, " est.")];
  for (const t of lighter) if (t !== s && measure(p, t, size, weight) <= maxW) return t;
  let t = s;
  while (t.length > 1 && measure(p, `${t}…`, size, weight) > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

// ── The chart ───────────────────────────────────────────────────────────────

function drawChart(p: Pen, c: ShareChart, X: number, Y: number, W: number, H: number): ChartCheck {
  const { ctx } = p;
  panel(ctx, X, Y, W, H);
  // Title and legend.
  text(p, c.title, X + 16, Y + 24, T.mid, { weight: 600 });
  const legendOf = (short: boolean) => [c.bands.length ? `Bands: ${c.legend.find((l) => l.startsWith("Option-priced"))?.replace(/^Option-priced /, "").replace(" of the close", short ? ", option-priced" : " of the close, option-priced") ?? ""}` : c.stepBand ? (short ? "Band: each expiry's priced move" : "Band: each expiry's priced move, one standard deviation") : "", c.routes.length ? "Paths through model levels, not forecasts" : ""].filter(Boolean).join("  ·  ");
  // The legend whole where it fits beside the title, else its short form (never cut mid-word).
  const room = W - 32 - measure(p, c.title, T.mid, 600) - 24;
  const legend = measure(p, legendOf(false), T.small) <= room ? legendOf(false) : legendOf(true);
  text(p, fit(p, legend, T.small, room), X + W - 16, Y + 23, T.small, { color: C.muted, align: "right" });
  const AX = 200;
  // Why the option-priced bands are not drawn: one muted line under the legend, never on the plot.
  const why = !c.bands.length && c.notes[0] ? c.notes[0] : null;
  if (why) text(p, fit(p, why, T.small, W - 32), X + W - 16, Y + 41, T.small, { color: C.muted, align: "right" });
  const L = X + 16, R = X + W - AX, top = Y + (why ? 54 : 40), B = Y + H - 30;
  const yOf = (v: number) => B - ((v - c.yMin) / (c.yMax - c.yMin)) * (B - top);
  // The data stop short of the plot's right edge (review of #382: the last step's box was clipped there); level lines
  // still run to the edge.
  const Rp = R - 18;
  const xOf = (f: number) => L + f * (Rp - L);
  // Grid: thin horizontal lines at the ticks.
  ctx.lineWidth = 1;
  for (const t of c.ticks) { const y = Math.round(yOf(t)) + 0.5; if (y < top - 1 || y > B + 1) continue; ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke(); }
  // The projection area: a faint ground right of now.
  const nx = xOf(c.nowX);
  ctx.fillStyle = "rgba(255,255,255,0.018)"; ctx.fillRect(nx, top, R - nx, B - top);

  // Bands, widest first, one hue in decreasing opacity, widening with the square root of trading time.
  const alpha: Record<string, number> = { "0.9": 0.08, "0.75": 0.1, "0.5": 0.15 };
  for (const b of c.bands) {
    ctx.fillStyle = `rgba(${C.band},${alpha[String(b.coverage)] ?? 0.1})`;
    ctx.beginPath();
    b.pts.forEach((q, k) => (k ? ctx.lineTo(xOf(q.x), yOf(q.hi)) : ctx.moveTo(xOf(q.x), yOf(q.hi))));
    for (const q of b.pts.slice().reverse()) ctx.lineTo(xOf(q.x), yOf(q.lo));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(${C.band},0.35)`; ctx.lineWidth = 1;
    for (const edge of ["hi", "lo"] as const) { ctx.beginPath(); b.pts.forEach((q, k) => (k ? ctx.lineTo(xOf(q.x), yOf(q[edge])) : ctx.moveTo(xOf(q.x), yOf(q[edge])))); ctx.stroke(); }
  }
  // Without option-priced bands: the steps' own priced moves joined from the price, one quiet band.
  if (c.stepBand && c.stepBand.length > 1) {
    ctx.fillStyle = `rgba(${C.band},0.11)`; ctx.beginPath();
    c.stepBand.forEach((q, k) => (k ? ctx.lineTo(xOf(q.x), yOf(q.hi)) : ctx.moveTo(xOf(q.x), yOf(q.hi))));
    for (const q of c.stepBand.slice().reverse()) ctx.lineTo(xOf(q.x), yOf(q.lo));
    ctx.closePath(); ctx.fill();
  }
  // Each step's priced box: the whiskers one standard deviation, the box its middle half.
  const stepW = c.boxes.length > 1 ? Math.min(...c.boxes.slice(1).map((b, k) => xOf(b.x) - xOf(c.boxes[k].x))) : (Rp - nx) / 4;
  for (const b of c.boxes) {
    const x = xOf(b.x), bw = Math.max(5, Math.min(16, stepW * 0.4));
    ctx.strokeStyle = `rgba(${C.band},0.75)`; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x, yOf(b.hi)); ctx.lineTo(x, yOf(b.lo)); ctx.moveTo(x - bw / 3, yOf(b.hi)); ctx.lineTo(x + bw / 3, yOf(b.hi)); ctx.moveTo(x - bw / 3, yOf(b.lo)); ctx.lineTo(x + bw / 3, yOf(b.lo)); ctx.stroke();
    ctx.fillStyle = `rgba(${C.band},0.28)`; ctx.fillRect(x - bw / 2, yOf(b.midHi), bw, yOf(b.midLo) - yOf(b.midHi));
    ctx.strokeRect(x - bw / 2, yOf(b.midHi), bw, yOf(b.midLo) - yOf(b.midHi));
  }
  // Nested horizons' ends: a bracket at the date, named at the top where it fits.
  const tops: Array<{ l: number; r: number }> = [];
  for (const n of c.nested) {
    const x = xOf(n.x);
    const w = measure(p, n.label, T.small) + 8;
    const l = Math.min(Math.max(x - w / 2, nx + 2), R - w);
    // A nested end is drawn only with its name: an unnamed dotted line says nothing.
    if (tops.some((q) => l < q.r && l + w > q.l)) continue;
    tops.push({ l, r: l + w });
    ctx.strokeStyle = `rgba(${C.band},0.6)`; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, B); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = C.panel; ctx.fillRect(l, top + 2, w, 16);
    text(p, n.label, l + 4, top + 14, T.small, { color: C.muted });
  }

  // Levels: the first CHART_LABELS_MAX named, the rest faint; every line runs from the first candle to the plot's right edge.
  const named = c.levels.slice(0, CHART_LABELS_MAX - 1);
  const faint = c.levels.slice(CHART_LABELS_MAX - 1);
  const levelLines: ChartCheck["levelLines"] = [];
  const dash = (s: ShareLevel["style"]) => (s === "dashed" ? [6, 4] : s === "dotted" ? [1.5, 3.5] : []);
  for (const l of faint) { const y = yOf(l.price); ctx.strokeStyle = levelColor(l); ctx.globalAlpha = 0.22; ctx.lineWidth = 1; ctx.setLineDash(dash(l.style)); ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; levelLines.push({ name: l.name, x2: R }); }
  for (const l of named) { const y = yOf(l.price); ctx.strokeStyle = levelColor(l); ctx.globalAlpha = l.style === "solid" ? 0.85 : 0.7; ctx.lineWidth = l.style === "solid" ? 1.3 : 1.1; ctx.setLineDash(dash(l.style)); ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; levelLines.push({ name: l.name, x2: R }); }

  // Real candles (review of #382): up in a calm green with a light fill, down in red filled, each wick in its own colour.
  const slotPx = c.slot * (Rp - L);
  for (const k of c.candles) {
    const x = xOf(k.x), bw = Math.max(1.5, Math.min(12, slotPx * 0.62)), up = k.c >= k.o;
    const col = up ? C.candleUp : C.candleDown;
    ctx.strokeStyle = col; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, yOf(k.h)); ctx.lineTo(x, yOf(k.l)); ctx.stroke();
    const yT = yOf(Math.max(k.o, k.c)), h = Math.max(1.2, Math.abs(yOf(k.o) - yOf(k.c)));
    if (up) { ctx.fillStyle = "rgba(52,211,153,0.22)"; ctx.fillRect(x - bw / 2, yT, bw, h); ctx.strokeRect(x - bw / 2, yT, bw, h); }
    else { ctx.fillStyle = col; ctx.fillRect(x - bw / 2, yT, bw, h); }
  }
  // Routes through real levels: from the price at now to the end, three line styles.
  for (const r of c.routes) {
    ctx.strokeStyle = "rgba(242,244,248,0.8)"; ctx.lineWidth = 1.6; ctx.setLineDash(r.kind === "bull" ? [] : r.kind === "base" ? [6, 4] : [2, 4]);
    ctx.beginPath(); r.pts.forEach((q, k) => (k ? ctx.lineTo(xOf(q.x), yOf(q.price)) : ctx.moveTo(xOf(q.x), yOf(q.price)))); ctx.stroke(); ctx.setLineDash([]);
    const a = r.pts[r.pts.length - 2], z = r.pts[r.pts.length - 1];
    const ang = Math.atan2(yOf(z.price) - yOf(a.price), xOf(z.x) - xOf(a.x));
    ctx.fillStyle = "rgba(242,244,248,0.9)"; ctx.beginPath();
    ctx.moveTo(xOf(z.x), yOf(z.price)); ctx.lineTo(xOf(z.x) - 8 * Math.cos(ang - 0.4), yOf(z.price) - 8 * Math.sin(ang - 0.4)); ctx.lineTo(xOf(z.x) - 8 * Math.cos(ang + 0.4), yOf(z.price) - 8 * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fill();
  }
  // The price now: dotted across, and the "now" marker between history and projection.
  const ys = yOf(c.spot);
  ctx.strokeStyle = C.now; ctx.globalAlpha = 0.85; ctx.lineWidth = 1; ctx.setLineDash([1.5, 3]);
  ctx.beginPath(); ctx.moveTo(L, ys); ctx.lineTo(R, ys); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(nx, top); ctx.lineTo(nx, B); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = C.now; ctx.beginPath(); ctx.arc(nx, ys, 3.2, 0, Math.PI * 2); ctx.fill();
  text(p, "Now", nx + 5, B - 6, T.small, { color: C.now, weight: 600 });

  // The right-hand scale: pills with the price, names muted beside them; band edges and route ends as quieter rows.
  type Row = { id: string; y: number; price: number; name: string; kind: "now" | "level" | "route" | "band"; color: string };
  const rows: Row[] = [
    { id: "now", y: ys, price: c.spot, name: "Now", kind: "now" as const, color: C.now },
    ...named.map((l, k) => ({ id: `l${k}`, y: yOf(l.price), price: l.price, name: l.name, kind: "level" as const, color: levelColor(l) })),
    // The base route ends back at the price, which the "Now" pill already names.
    ...c.routes.filter((r) => r.kind !== "base").map((r) => ({ id: `r${r.kind}`, y: yOf(r.end), price: r.end, name: r.label.replace(/ [\d,]+$/, ""), kind: "route" as const, color: "#e5e7eb" })),
  ].filter((r) => r.y >= top - 2 && r.y <= B + 2);
  // Each band's edges priced at its end, inside the projection, quiet text kept apart (the rail lists them too).
  {
    const tags = c.bands.flatMap((b) => bandLabels(b).map((t, k) => ({ t, y: yOf(k ? b.lo : b.hi) + (k ? 13 : -4) }))).sort((a, b) => a.y - b.y);
    const kept: typeof tags = [];
    for (const t of tags) if (t.y > top + 14 && t.y < B - 4 && !kept.some((q) => Math.abs(q.y - t.y) < 14)) kept.push(t);
    for (const t of kept) { const w = measure(p, t.t, T.small) + 8; ctx.fillStyle = "rgba(13,17,23,0.72)"; ctx.fillRect(R - 6 - w + 4, t.y - 11, w, 15); text(p, t.t, R - 6, t.y, T.small, { color: "#aab3c2", align: "right" }); }
  }
  const RH = 18;
  const placed = new Map(layoutLabels(rows.map((r) => ({ id: r.id, y: r.y, h: RH })), top, B, 3).map((q) => [q.id, q]));
  const labels: ChartCheck["labels"] = [];
  // No free-standing tick numbers on the scale (review of #382: a lone "7,450" at the top right read as a level): every
  // line drawn carries its own price pill, and the grid lines stay as quiet guides.
  for (const r of rows) {
    const q = placed.get(r.id); if (!q) continue;
    const ly = q.labelY;
    ctx.strokeStyle = r.color; ctx.globalAlpha = r.kind === "band" ? 0.35 : 0.6; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(R, r.y); ctx.lineTo(R + 6, ly); ctx.stroke(); ctx.globalAlpha = 1;
    const label = px(r.price);
    const pw = measure(p, label, T.small, 600) + 12, x0 = R + 8;
    if (r.kind === "band") { ctx.strokeStyle = C.hair; ctx.lineWidth = 1; rr(ctx, x0, ly - RH / 2, pw, RH, RH / 2); ctx.stroke(); }
    else if (r.kind === "route") { ctx.strokeStyle = "rgba(229,231,235,0.7)"; ctx.lineWidth = 1; rr(ctx, x0, ly - RH / 2, pw, RH, RH / 2); ctx.stroke(); }
    else { ctx.fillStyle = r.color; ctx.globalAlpha = r.kind === "now" ? 1 : 0.92; rr(ctx, x0, ly - RH / 2, pw, RH, RH / 2); ctx.fill(); ctx.globalAlpha = 1; }
    text(p, label, x0 + 6, ly + 4, T.small, { weight: 600, color: r.kind === "now" || r.kind === "level" ? "#0b0e13" : r.kind === "route" ? C.text : C.muted });
    const nameW = AX - 8 - pw - 8 - 4;
    const nm = fit(p, r.name, T.small, nameW);
    text(p, nm, x0 + pw + 6, ly + 4, T.small, { color: r.kind === "now" ? C.text : C.muted });
    labels.push({ x: x0, y: ly - RH / 2, w: pw + 6 + measure(p, nm, T.small), h: RH, text: `${label} ${nm}` });
  }

  // The time axis: Eastern dates (and times for 15-minute candles), as many as fit, the projection's first.
  const fut = c.times.filter((t) => t.future);
  // A new day's date first (the 15-minute candles), then the times, newest first.
  const past = c.times.filter((t) => !t.future).reverse();
  const isClock = (t: { text: string }) => /\d:\d{2} (AM|PM)$/.test(t.text);
  const order = [...fut.slice(-1), ...fut.slice(0, -1), ...past.filter((t) => !isClock(t)), ...past.filter(isClock)];
  const used: Array<{ l: number; r: number }> = [{ l: nx - 16, r: nx + 34 }];
  for (const t of order) {
    // A label at the first candle is moved right to fit inside the plot rather than dropped (the first session's date).
    const w = measure(p, t.text, T.small) + 14, x = Math.max(xOf(t.x), L + w / 2 - 7);
    const box = { l: x - w / 2, r: x + w / 2 };
    if (box.r > R + 60 || used.some((q) => box.l < q.r && box.r > q.l)) continue;
    used.push(box);
    text(p, t.text, x, B + 18, T.small, { color: t.future ? C.text : C.muted, align: "center" });
  }
  ctx.strokeStyle = C.hair; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, B + 0.5); ctx.lineTo(R, B + 0.5); ctx.stroke();
  return { candles: c.candles.length, bands: c.bands.map((b) => b.coverage), plotRight: R, levelLines, labels };
}

// ── The card ────────────────────────────────────────────────────────────────

/** The picture. `doc` is the page's document (a test passes its own); `scale` overrides the spec's (the 1x retry). */
export function drawShareCard(s: ShareCardSpec, doc: Document = document, scale: number = s.scale): ShareImage {
  const canvas = doc.createElement("canvas");
  canvas.width = Math.round(s.width * scale); canvas.height = Math.round(s.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas context");
  ctx.scale(scale, scale);
  ctx.textBaseline = "alphabetic";
  const p: Pen = { ctx, scale, log: [] };
  const W = s.width, H = s.height, P = 32;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);

  // The sample ribbon.
  if (s.sample) {
    ctx.fillStyle = "rgba(252,211,77,0.16)"; ctx.fillRect(0, 0, W, 20);
    text(p, "SAMPLE DATA · simulated market, not real prices", W / 2, 14.5, T.small, { color: C.put, weight: 600, align: "center", track: 0.6 });
  }
  // Headline row.
  const hy = 66;
  let x = P + text(p, s.ticker, P, hy, T.head, { font: POSTER, color: C.muted, track: 0.5 }) + 12;
  if (s.price) x += text(p, s.price, x, hy, T.head, { font: POSTER, color: C.text, track: 0.5 }) + 16;
  if (s.change) text(p, s.change.text, x, hy - 2, T.mid, { weight: 600, color: toneColor(s.change.tone, C.muted) });
  text(p, s.horizon, W - P, hy - 20, T.mid, { weight: 600, align: "right" });
  const chipW = s.chips.reduce((w, c) => w + measure(p, c, T.small, 600) + 24, 0);
  text(p, s.asOf, W - P - chipW, hy - 2, T.small, { color: C.muted, align: "right" });
  let cx = W - P - chipW + 8;
  for (const c of s.chips) { const w = measure(p, c, T.small, 600) + 14; ctx.strokeStyle = C.put; ctx.lineWidth = 1; rr(ctx, cx, hy - 15, w, 18, 9); ctx.stroke(); text(p, c, cx + 7, hy - 2, T.small, { color: C.put, weight: 600 }); cx += w + 10; }

  // Body: the hero chart and the rail.
  const full = s.format === "full";
  const stripH = full ? 130 : 96, ladH = 34, footH = 30;
  const bodyTop = 88, bodyBot = H - footH - ladH - stripH - 30;
  const railW = 316, gap = 16;
  const chartW = W - 2 * P - railW - gap;
  let check: ChartCheck | null = null;
  if (s.chart) check = drawChart(p, s.chart, P, bodyTop, chartW, bodyBot - bodyTop);
  else { panel(ctx, P, bodyTop, chartW, bodyBot - bodyTop); text(p, s.chartNotRead ?? "Chart not read", P + 24, bodyTop + 48, T.mid, { color: C.put, maxW: chartW - 48 }); }

  // The rail (review of #382: the last row ran into the panel's bottom): every block's rows share one slot height, each
  // row centred in its slot, one value size for every block, and at least 12 px under the last row. A block shows the
  // rows that fit whole, most telling first.
  const fits: PanelFit[] = [];
  const rgap = full ? 12 : gap;
  const rx = P + chartW + gap, n = Math.max(1, s.rail.length), bh = (bodyBot - bodyTop - rgap * (n - 1)) / n;
  const HEAD = 32, PAD = 12, VALUE = T.mid, NAME = T.small + 1, SLOT_MIN = VALUE + 6;
  const note = (panelName: string, t: string, baseline: number, size: number, panelBottom: number) => fits.push({ panel: panelName, text: t, bottom: Math.round((baseline + size * 0.25) * 10) / 10, panelBottom: Math.round(panelBottom * 10) / 10 });
  s.rail.forEach((b, k) => {
    const y = bodyTop + k * (bh + rgap), yb = y + bh;
    panel(ctx, rx, y, railW, bh, 12);
    const lw = text(p, fit(p, b.label.toUpperCase(), T.small, railW - 28, 600), rx + 14, y + 22, T.small, { color: C.muted, weight: 600, track: 0.6 });
    note(b.label, b.label, y + 22, T.small, yb);
    if (b.sub) { const sub = fit(p, b.sub, T.small, railW - 28 - lw - 12); text(p, sub, rx + railW - 14, y + 22, T.small, { color: C.faint, align: "right" }); note(b.label, sub, y + 22, T.small, yb); }
    if (b.notRead) {
      const words = b.notRead.split(/\s+/); let line = "", yy = y + 46;
      const last = yb - PAD - 4;
      for (const w of words) { const nx = line ? `${line} ${w}` : w; if (measure(p, nx, T.small) > railW - 28 && line) { if (yy + 16 > last) break; text(p, line, rx + 14, yy, T.small, { color: C.put }); note(b.label, line, yy, T.small, yb); yy += 16; line = w; } else line = nx; }
      if (line && yy <= last) { text(p, line, rx + 14, yy, T.small, { color: C.put }); note(b.label, line, yy, T.small, yb); }
      return;
    }
    const room = bh - HEAD - PAD;
    const rows = b.rows.slice(0, Math.max(1, Math.min(4, Math.floor(room / SLOT_MIN))));
    const slot = room / Math.max(1, rows.length);
    rows.forEach((r, i) => {
      // The baseline that centres a line of the value's size in its slot.
      const yy = y + HEAD + slot * i + slot / 2 + VALUE * 0.36;
      text(p, r.name, rx + 14, yy, NAME, { color: C.muted });
      const vw = text(p, r.value, rx + railW - 14, yy, VALUE, { weight: 600, color: toneColor(r.tone), align: "right" });
      note(b.label, `${r.name} ${r.value}`, yy, VALUE, yb);
      if (r.note) text(p, fit(p, r.note, T.small, railW - 28 - vw - measure(p, r.name, NAME) - 20), rx + railW - 14 - vw - 10, yy, T.small, { color: C.muted, align: "right" });
    });
  });

  // The bottom strip: a title, then one card per step, each with the same lines (above, chop zone, below, the event).
  const sy = bodyBot + 22;
  text(p, fit(p, s.strip.title, T.small, W - 2 * P), P, sy, T.small, { color: C.muted });
  const cards = s.strip.cards, cy = sy + 8, cyb = cy + stripH;
  if (!cards.length) { panel(ctx, P, cy, W - 2 * P, stripH, 12); text(p, s.strip.notRead ?? "Not read", P + 16, cy + stripH / 2 + 5, T.mid, { color: C.put, maxW: W - 2 * P - 32 }); note("strip", s.strip.notRead ?? "Not read", cy + stripH / 2 + 5, T.mid, cyb); }
  const cw = Math.min(300, (W - 2 * P - 12 * (cards.length - 1)) / Math.max(1, cards.length));
  const LS = full ? T.mid - 1 : T.small, LH = full ? 21 : 15;
  cards.forEach((c, k) => {
    const x0 = P + k * (cw + 12);
    panel(ctx, x0, cy, cw, stripH, 12);
    text(p, fit(p, c.label.toUpperCase(), T.small, cw - 24, 600), x0 + 12, cy + 20, T.small, { color: c.muted ? C.muted : C.text, weight: 600, track: 0.5 });
    note("strip", c.label, cy + 20, T.small, cyb);
    c.lines.slice(0, 4).forEach((l, i) => {
      const yy = cy + 20 + LH * (i + 1) + (full ? 4 : 2);
      const t = fit(p, l.t, LS, cw - 24);
      text(p, t, x0 + 12, yy, LS, { color: l.tone ? toneColor(l.tone) : c.muted ? C.muted : "#d7dbe3" });
      note("strip", t, yy, LS, cyb);
    });
  });
  // The ladders, two short lines.
  const ly = cy + stripH + 20;
  s.ladders.slice(0, 2).forEach((l, k) => { text(p, l, P + k * ((W - 2 * P) / 2), ly, T.small + 1, { color: k ? "#d7dbe3" : "#d7dbe3", maxW: (W - 2 * P) / 2 - 16 }); });

  // The wordmark and the notice.
  ctx.strokeStyle = C.hair; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(P, H - footH + 0.5); ctx.lineTo(W - P, H - footH + 0.5); ctx.stroke();
  text(p, s.mark.toUpperCase(), P, H - 10, T.small + 1, { weight: 600, color: C.put, track: 2 });
  text(p, s.notice, W - P, H - 10, T.small, { color: C.muted, align: "right" });
  return { canvas, texts: p.log, width: canvas.width, height: canvas.height, file: `${s.file}.png`, chart: check, fits };
}

const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((res, rej) => {
  try { canvas.toBlob((b) => (b ? res(b) : rej(new Error("no image"))), "image/png"); } catch (e) { rej(e); }
});

export type ShareOutcome = "copied" | "shared" | "saved" | "shown" | "failed";
/** The short line said after each outcome. */
export const SHARE_SAID: Record<ShareOutcome, string> = {
  copied: "Image copied",
  shared: "Image ready to share",
  saved: "Image saved",
  shown: "Image ready: press and hold it to copy",
  failed: "Image not made",
};

/** What is left for the layout scan to read: the text drawn and the sizes always; the canvas only where `keepCanvas` is set (the demo). */
export interface ShareImageHook { last: { texts: ShareImage["texts"]; width: number; height: number; file: string; canvas: HTMLCanvasElement | null; chart: ChartCheck | null; fits: PanelFit[]; format: string } | null; outcome: ShareOutcome | null; minTextPx: number; scale: number }
declare global { interface Window { __bcWeekImage?: ShareImageHook } }

/** How long the picture waits for the headline face before it is drawn with the fallback. */
export const FONT_WAIT_MS = 1500;

/** The headline face (Anton) and Inter: asked for and waited on for a bounded time; never fatal. */
export async function posterFontReady(doc: Document = document, waitMs: number = FONT_WAIT_MS): Promise<boolean> {
  try {
    const fonts = (doc as Document & { fonts?: { load?: (font: string) => Promise<unknown[]> } }).fonts;
    if (!fonts || typeof fonts.load !== "function") return false;
    const loaded = Promise.all([fonts.load('32px "Anton"'), fonts.load('14px "Inter"').catch(() => [])]).then(([f]) => Array.isArray(f) && f.length > 0, () => false);
    return await Promise.race([loaded, new Promise<boolean>((res) => setTimeout(() => res(false), waitMs))]);
  } catch { return false; }
}

/** Draw and encode at the spec's scale and, when the context or the PNG comes back empty, once more at 1x. */
export async function renderShareCard(s: ShareCardSpec, doc: Document = document): Promise<{ img: ShareImage; blob: Blob; scale: number }> {
  let lastErr: unknown = null;
  for (const scale of s.scale > 1 ? [s.scale, 1] : [1]) {
    let img: ShareImage | null = null;
    try {
      img = drawShareCard(s, doc, scale);
      return { img, blob: await toBlob(img.canvas), scale };
    } catch (e) { lastErr = e; if (img) releaseCanvas(img.canvas); }
  }
  throw lastErr ?? new Error("no image");
}

/** Give the canvas's memory back (a 4000 by 2600 canvas holds about 40 MB). */
export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  try { if (canvas) { canvas.width = 0; canvas.height = 0; } } catch { /* nothing to free */ }
}

function download(blob: Blob, file: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = file;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Makes the image from `spec` (a promise, so the click itself starts the clipboard write as Safari requires) and hands
 * it over by the first way that works:
 *   1. the image clipboard (navigator.clipboard.write with a ClipboardItem), on a desktop or mobile browser that has it;
 *   2. the share sheet with the PNG as a file (navigator.share), first in the iPhone app shell, and where 1 failed;
 *   3. a download; in the app shell, where a download goes nowhere, the image is shown to press and hold (`show`).
 * The faces are waited on for at most FONT_WAIT_MS. The canvas is emptied once the PNG is made, and only its text list,
 * sizes and chart checks are left on window.__bcWeekImage; `keepCanvas` (the demo edition, for the layout scan) keeps it.
 */
export async function shareCard(spec: Promise<ShareCardSpec>, show?: (url: string) => void, opts: { keepCanvas?: boolean } = {}): Promise<ShareOutcome> {
  const hook: ShareImageHook = { last: null, outcome: null, minTextPx: 0, scale: 0 };
  window.__bcWeekImage = hook;
  const rendered = spec.then(async (s) => {
    await posterFontReady();
    const r = await renderShareCard(s);
    hook.minTextPx = s.minTextPx; hook.scale = r.scale;
    hook.last = { texts: r.img.texts, width: r.img.width, height: r.img.height, file: r.img.file, canvas: opts.keepCanvas ? r.img.canvas : null, chart: r.img.chart, fits: r.img.fits, format: s.format };
    if (!opts.keepCanvas) releaseCanvas(r.img.canvas);
    return r;
  });
  const outcome = await handOffShareImage(rendered.then((r) => ({ blob: r.blob, file: r.img.file })), show);
  hook.outcome = outcome;
  return outcome;
}

/**
 * The image hand-off, in one place (PR #383 routes it through client/src/lib/imageHandOff.ts): gives a PNG that is still
 * being made to the person by the first way that works, the image clipboard, the share sheet, then a download (or, in
 * the app shell, `show` to press and hold). `image` is a promise so the clipboard write starts inside the click, as
 * Safari requires. Never throws: a failed render answers "failed".
 */
export async function handOffShareImage(image: Promise<{ blob: Blob; file: string }>, show?: (url: string) => void): Promise<ShareOutcome> {
  const blob = image.then((r) => r.blob);
  // Whichever path runs, a failed render is answered below; it must never surface as an unhandled rejection.
  blob.catch(() => {});
  const native = isNativeApp();
  if (!native) {
    try {
      const Item = (window as unknown as { ClipboardItem?: new (items: Record<string, Promise<Blob> | Blob>) => ClipboardItem }).ClipboardItem;
      if (Item && navigator.clipboard && typeof navigator.clipboard.write === "function") {
        await navigator.clipboard.write([new Item({ "image/png": blob })]);
        return "copied";
      }
    } catch { /* the share sheet next */ }
  }
  let file: string, png: Blob;
  try { const r = await image; file = r.file; png = r.blob; } catch { return "failed"; }
  try {
    const f = new File([png], file, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    if (typeof nav.share === "function" && (!nav.canShare || nav.canShare({ files: [f] }))) {
      await nav.share({ files: [f] });
      return "shared";
    }
  } catch (e) {
    // The person closed the share sheet: the image was ready and nothing else is wanted.
    if ((e as { name?: string } | null)?.name === "AbortError") return "shared";
  }
  try {
    if (native && show) { show(URL.createObjectURL(png)); return "shown"; }
    download(png, file);
    return "saved";
  } catch { return "failed"; }
}

export { levelLabel };
