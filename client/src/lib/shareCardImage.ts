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

import type { CardTone, RailBlock, ShareCardSpec, ShareChart, ShareLevel, StripCard, StripLine } from "@shared/shareChart";
import { clipTag, edgeTag, eventFit, isKeyLevel, levelLabel, levelRank, pillWords, placeClipMark, scaleGroups, shortLevelNames, type ScaleGroup } from "@shared/shareChart";
import { fullDate as fullDateOf } from "@shared/fullDate";
import { layoutLabels } from "@shared/modelChartLayout";
import { handOverImage, releaseCanvas, toBlob, type ShareOutcome } from "@/lib/imageHandOff";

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

export interface ChartCheck { /** The clip marks' boxes and the path and band labels' boxes (layout px): never intersecting. */ clipBoxes: Array<{ x: number; y: number; w: number; h: number; text: string }>; tagBoxes: Array<{ x: number; y: number; w: number; h: number; text: string }>; candles: number; bands: number[]; plotRight: number; /** The chart panel's right edge: no pill's box passes it. */ panelRight: number; /** Each band label drawn and its baseline y (smaller is higher). */ bandTags: Array<{ coverage: number; y: number }>; /** The widest band's (else the priced range's) share of the plot's height. */ bandShare: number | null; levelLines: Array<{ name: string; x2: number }>; labels: Array<{ x: number; y: number; w: number; h: number; text: string }> }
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
 * Shorten a line to fit `maxW` with an ellipsis rather than squeezing the letters. It never drops a word that gives a
 * number its noun (review of #382: "· 30%" had lost "close inside"); the cards are laid out so their lines fit whole.
 */
function fit(p: Pen, s: string, size: number, maxW: number, weight = 400): string {
  if (measure(p, s, size, weight) <= maxW) return s;
  let t = s;
  while (t.length > 1 && measure(p, `${t}…`, size, weight) > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

// ── The chart ───────────────────────────────────────────────────────────────


/**
 * The hero chart. `o.fs` is the smallest text size (11 on the full picture; 24 on the 16:9 card, which must read at
 * Discord's 550 px preview: review of #382), and every gap scales with it. `o.compact` (the 16:9 card) names the horizon
 * in the panel's title row instead of over the projection, and keeps the legend short.
 */
function drawChart(p: Pen, c: ShareChart, X: number, Y: number, W: number, H: number, o: { fs: number; gutter: number; compact: boolean }): ChartCheck {
  const { ctx } = p;
  const fs = o.fs, k = fs / 11;
  panel(ctx, X, Y, W, H);
  // The gutter on the right holds the price scale: grid prices, the level pills and their names.
  const AX = o.gutter;
  const room = W - 32;
  let headY = Y + 8 + fs;
  /** The horizon label's box, wherever this format draws it. */
  let titleBox: ChartCheck["tagBoxes"][number] | null = null;
  if (o.compact) {
    // The horizon on the left, the bands' coverage on the right (the notice says option-priced figures are not forecasts).
    const tt = fit(p, c.title, fs, room * 0.62, 600), tw = text(p, tt, X + 16, headY, fs, { weight: 600, color: "#c7d2fe" });
    titleBox = { x: X + 16, y: headY - fs, w: tw, h: fs + 4, text: tt };
    const leg = c.bands.length ? `bands ${c.bands.slice().reverse().map((b) => Math.round(b.coverage * 100)).join("/")}%` : c.stepBand ? "band: priced move" : "";
    if (leg && measure(p, leg, fs) <= room - tw - 24) text(p, leg, X + W - 16, headY, fs, { color: C.muted, align: "right" });
  } else {
    const legendOf = (short: boolean) => [
      c.candleKind === "15-minute" ? "15-minute candles" : c.candleKind === "daily" ? "Daily candles" : "Weekly candles",
      c.bands.length ? `bands ${c.legend.find((l) => l.startsWith("Option-priced"))?.replace(/^Option-priced /, "").replace(" of the close", short ? ", option-priced" : " of the close, option-priced") ?? ""}` : c.stepBand ? (short ? "band: each expiry's priced move" : "band: each expiry's priced move, one standard deviation") : "",
      c.routes.length ? "paths through model levels, not forecasts" : "",
    ].filter(Boolean).join("  ·  ");
    const legend = measure(p, legendOf(false), fs) <= room ? legendOf(false) : legendOf(true);
    text(p, fit(p, legend, fs, room), X + 16, headY, fs, { color: C.muted });
  }
  // Why the option-priced bands are not drawn: one line under the title, never on the plot.
  const why = !c.bands.length && c.notes[0] ? c.notes[0] : null;
  if (why && o.compact) {
    // One line on the 16:9 card, so the plot keeps its height; the rail says why the odds are not read.
    const t = ["Option-priced bands not drawn: the band is each expiry's priced move.", "Option-priced bands not drawn: priced move shown.", "Option-priced bands not drawn."].find((v) => measure(p, v, fs) <= room) ?? "Option-priced bands not drawn.";
    headY += fs + 6; text(p, t, X + 16, headY, fs, { color: C.put });
  } else if (why) {
    // Wrapped to two lines rather than cut (third review of #382: "not option-pric…").
    const words = why.split(" "), out: string[] = []; let line = "";
    for (const w of words) { const t2 = line ? `${line} ${w}` : w; if (measure(p, t2, fs) > room && line) { out.push(line); line = w; } else line = t2; }
    if (line) out.push(line);
    const two = out.length > 2 ? [out[0], fit(p, out.slice(1).join(" "), fs, room)] : out;
    for (const l of two) { headY += fs + 6; text(p, l, X + 16, headY, fs, { color: C.put }); }
  }
  const L = X + 14, R = X + W - AX, top = headY + (o.compact ? 14 : 12 * k), B = Y + H - fs - 14;
  const yOf = (v: number) => B - ((v - c.yMin) / (c.yMax - c.yMin)) * (B - top);
  // The data stop short of the plot's right edge so the last box and the path ends are whole; level lines run to it.
  const Rp = R - 20 - 12 * k;
  const xOf = (f: number) => L + f * (Rp - L);
  const nx = xOf(c.nowX);

  // Grid: thin horizontal lines at the ticks (their prices go on the scale, below).
  ctx.lineWidth = 1;
  for (const t of c.ticks) { const y = Math.round(yOf(t)) + 0.5; if (y < top - 1 || y > B + 1) continue; ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke(); }
  // The projection area: a faint ground right of now.
  const g = ctx.createLinearGradient(nx, 0, R, 0); g.addColorStop(0, "rgba(96,165,250,0.05)"); g.addColorStop(1, "rgba(96,165,250,0.015)");
  ctx.fillStyle = g; ctx.fillRect(nx, top, R - nx, B - top);
  // Everything priced is clipped to the plot (older candles past the range are marked at its edge, below).
  ctx.save(); ctx.beginPath(); ctx.rect(L - 2, top, R - L + 4, B - top); ctx.clip();

  // Bands, widest first, one hue in rising opacity, widening with the square root of trading time.
  const alpha: Record<string, number> = { "0.9": 0.07, "0.75": 0.09, "0.5": 0.13 };
  for (const b of c.bands) {
    ctx.fillStyle = `rgba(${C.band},${alpha[String(b.coverage)] ?? 0.1})`;
    ctx.beginPath();
    b.pts.forEach((q, j) => (j ? ctx.lineTo(xOf(q.x), yOf(q.hi)) : ctx.moveTo(xOf(q.x), yOf(q.hi))));
    for (const q of b.pts.slice().reverse()) ctx.lineTo(xOf(q.x), yOf(q.lo));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(${C.band},${b.coverage === 0.9 ? 0.45 : 0.22})`; ctx.lineWidth = 1;
    for (const edge of ["hi", "lo"] as const) { ctx.beginPath(); b.pts.forEach((q, j) => (j ? ctx.lineTo(xOf(q.x), yOf(q[edge])) : ctx.moveTo(xOf(q.x), yOf(q[edge])))); ctx.stroke(); }
  }
  // Without option-priced bands: the steps' own priced moves joined from the price, one quiet band.
  if (c.stepBand && c.stepBand.length > 1) {
    ctx.fillStyle = `rgba(${C.band},0.1)`; ctx.beginPath();
    c.stepBand.forEach((q, j) => (j ? ctx.lineTo(xOf(q.x), yOf(q.hi)) : ctx.moveTo(xOf(q.x), yOf(q.hi))));
    for (const q of c.stepBand.slice().reverse()) ctx.lineTo(xOf(q.x), yOf(q.lo));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(${C.band},0.4)`; ctx.lineWidth = 1;
    for (const edge of ["hi", "lo"] as const) { ctx.beginPath(); c.stepBand.forEach((q, j) => (j ? ctx.lineTo(xOf(q.x), yOf(q[edge])) : ctx.moveTo(xOf(q.x), yOf(q[edge])))); ctx.stroke(); }
  }
  // Each step's priced range as a range tick: a hairline over one standard deviation with caps, and a short heavier
  // stroke over its middle half.
  for (const b of c.boxes) {
    const x = Math.round(xOf(b.x)) + 0.5;
    ctx.strokeStyle = "rgba(203,213,225,0.7)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, yOf(b.hi)); ctx.lineTo(x, yOf(b.lo)); ctx.moveTo(x - 4, yOf(b.hi)); ctx.lineTo(x + 4, yOf(b.hi)); ctx.moveTo(x - 4, yOf(b.lo)); ctx.lineTo(x + 4, yOf(b.lo)); ctx.stroke();
    ctx.strokeStyle = "rgba(226,232,240,0.85)"; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(x, yOf(b.midHi)); ctx.lineTo(x, yOf(b.midLo)); ctx.stroke();
  }

  // Levels: every line runs from the first candle to the plot's right edge; solid for the plan's, dashed for an
  // expiry's walls and max pain, dotted for a pivot.
  const levelLines: ChartCheck["levelLines"] = [];
  const dash = (st: ShareLevel["style"]) => (st === "dashed" ? [6, 4] : st === "dotted" ? [1.5, 3.5] : []);
  // The 16:9 card draws the key levels and the cards' levels, lighter, so the fan reads as a fan (fourth review of #382);
  // the full picture draws every level.
  for (const l of c.levels) {
    if (o.compact && !(isKeyLevel(l) || l.card)) continue;
    const y = Math.round(yOf(l.price)) + 0.5;
    ctx.strokeStyle = levelColor(l); ctx.globalAlpha = (l.style === "solid" ? 0.8 : 0.6) * (o.compact ? 0.6 : 1); ctx.lineWidth = l.style === "solid" ? 1.2 : 1; ctx.setLineDash(dash(l.style));
    ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    levelLines.push({ name: l.name, x2: R });
  }

  // Real candles: up in a calm green with a light fill, down in red filled, each wick in its own colour.
  const slotPx = c.slot * (Rp - L);
  for (const q of c.candles) {
    const x = xOf(q.x), bw = Math.max(1.5, Math.min(11 * Math.min(k, 1.4), slotPx * 0.64)), up = q.c >= q.o;
    const col = up ? C.candleUp : C.candleDown;
    ctx.strokeStyle = col; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, yOf(q.h)); ctx.lineTo(x, yOf(q.l)); ctx.stroke();
    const yT = yOf(Math.max(q.o, q.c)), h = Math.max(1.2, Math.abs(yOf(q.o) - yOf(q.c)));
    if (up) { ctx.fillStyle = "rgba(52,211,153,0.22)"; ctx.fillRect(x - bw / 2, yT, bw, h); ctx.strokeRect(x - bw / 2, yT, bw, h); }
    else { ctx.fillStyle = col; ctx.fillRect(x - bw / 2, yT, bw, h); }
  }

  // The paths through the model's levels: three dash styles and an arrowhead.
  const ROUTE: Record<string, { dash: number[]; w: number; color: string; word: string }> = {
    bull: { dash: [], w: 1.8, color: "rgba(242,244,248,0.92)", word: "Upper" },
    base: { dash: [7, 5], w: 1.5, color: "rgba(242,244,248,0.75)", word: "Base" },
    bear: { dash: [1.5, 4], w: 2, color: "rgba(242,244,248,0.92)", word: "Lower" },
  };
  const tags: Array<{ x: number; y: number; t: string; color: string; want: number }> = [];
  for (const r of c.routes) {
    const st = ROUTE[r.kind] ?? ROUTE.base;
    ctx.strokeStyle = st.color; ctx.lineWidth = st.w; ctx.setLineDash(st.dash); ctx.lineCap = "round";
    ctx.beginPath(); r.pts.forEach((q, j) => (j ? ctx.lineTo(xOf(q.x), yOf(q.price)) : ctx.moveTo(xOf(q.x), yOf(q.price)))); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = "butt";
    const a = r.pts[r.pts.length - 2], z = r.pts[r.pts.length - 1];
    const ang = Math.atan2(yOf(z.price) - yOf(a.price), xOf(z.x) - xOf(a.x));
    ctx.fillStyle = st.color; ctx.beginPath();
    ctx.moveTo(xOf(z.x), yOf(z.price)); ctx.lineTo(xOf(z.x) - 8 * Math.cos(ang - 0.4), yOf(z.price) - 8 * Math.sin(ang - 0.4)); ctx.lineTo(xOf(z.x) - 8 * Math.cos(ang + 0.4), yOf(z.price) - 8 * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fill();
    const off = r.kind === "bull" ? -0.7 * fs : 1.45 * fs;
    if (r.kind !== "base") tags.push({ x: xOf(z.x) - 10, y: yOf(z.price) + off, t: `${st.word} ${px(r.end)}`, color: C.text, want: yOf(z.price) + off });
  }
  // Each band named once at its end, on its upper edge (the prices are in the rail's range block).
  for (const b of c.bands) { const q = b.pts[b.pts.length - 1]; tags.push({ x: xOf(q.x) - 10, y: yOf(q.hi) + 1.2 * fs, t: `${Math.round(b.coverage * 100)}%`, color: "#aab3c2", want: yOf(q.hi) + 1.2 * fs }); }
  ctx.restore();
  // Tags kept apart, the paths' first; one that cannot fit is left out.
  const TH = fs + 4, TX = 8 * fs;
  // Band labels first, each at its own edge and never moved, so 90% stays above 75% above 50% (fourth review of #382:
  // a path label pushed "75%" above "90%"); a band label that would overlap another is left out. Path labels then
  // move or drop around them.
  const keptTags: Array<(typeof tags)[number] & { band?: number }> = [];
  const bandTags: Array<{ coverage: number; y: number }> = [];
  c.bands.forEach((b, j) => {
    const t = tags[tags.length - c.bands.length + j];
    const y = t.y;
    if (y < top + fs || y > B - 2 || keptTags.some((q) => Math.abs(q.y - y) < TH && Math.abs(q.x - t.x) < TX)) return;
    keptTags.push({ ...t, y, band: b.coverage }); bandTags.push({ coverage: b.coverage, y });
  });
  for (const t of tags.slice(0, tags.length - c.bands.length)) {
    let y = Math.max(top + fs + 2, Math.min(B - 4, t.y));
    for (let n = 0; n < 6 && keptTags.some((q) => Math.abs(q.y - y) < TH && Math.abs(q.x - t.x) < TX); n++) y += t.want < (top + B) / 2 ? -TH : TH;
    if (y < top + fs || y > B - 2 || keptTags.some((q) => Math.abs(q.y - y) < TH && Math.abs(q.x - t.x) < TX)) continue;
    keptTags.push({ ...t, y });
  }
  for (const t of keptTags) { const w = measure(p, t.t, fs, 600) + 8; ctx.fillStyle = "rgba(13,17,23,0.8)"; ctx.fillRect(t.x - w + 4, t.y - fs, w, fs + 4); text(p, t.t, t.x, t.y, fs, { color: t.color, align: "right", weight: 600 }); }

  // The price now: dotted across, and the "now" line between history and projection.
  const ys = yOf(c.spot);
  ctx.strokeStyle = C.now; ctx.globalAlpha = 0.85; ctx.lineWidth = 1; ctx.setLineDash([1.5, 3]);
  ctx.beginPath(); ctx.moveTo(L, ys); ctx.lineTo(R, ys); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(nx, top); ctx.lineTo(nx, B); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = C.now; ctx.beginPath(); ctx.arc(nx, ys, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(nx, ys, 6, 0, Math.PI * 2); ctx.stroke();
  // The full picture names the projection at the top of its area (the 16:9 card does in its title row).
  // Its box is one of the tags a clip mark keeps clear of (fifth review of #382: "high 7,557" covered "Week to Thu Dec 24, 2026").
  if (!o.compact) { const t = fit(p, c.title, fs, R - nx - 16, 600); const w = measure(p, t, fs, 600) + 10; titleBox = { x: nx + 6, y: top + 2, w, h: fs + 6, text: t }; ctx.fillStyle = "rgba(13,17,23,0.85)"; ctx.fillRect(nx + 6, top + 2, w, fs + 6); text(p, t, nx + 11, top + fs + 4, fs, { color: "#c7d2fe", weight: 600 }); }

  // Older candles past the range (third review of #382: the scale fits the 90% band and the current session): one
  // mark at the plot's top or bottom left with the extreme and its date ("↓ low 7,204 on Dec 7, 2026").
  // A clip mark never covers a path end or a band label (shared/shareChart.ts placeClipMark); the labels stay put.
  const tagBoxes = [...keptTags.map((t) => { const w = measure(p, t.t, fs, 600) + 8; return { x: t.x - w + 4, y: t.y - fs, w, h: fs + 4, text: t.t }; }), ...(titleBox ? [titleBox] : [])];
  const clipBoxes: ChartCheck["clipBoxes"] = [];
  const edge = (whole: string, color: string, fromTop: boolean) => {
    const texts = [whole, whole.replace(" on ", ", "), whole.replace(/ on [A-Z][a-z]{2} \d{1,2}, \d{4}$/, "")].filter((t) => measure(p, t, fs, 600) + 12 <= R - L - 8);
    const at = placeClipMark(texts.map((t) => measure(p, t, fs, 600) + 12), L + 4, fs + 6, 4, { top: top + 4, bottom: B - 1 }, fromTop, [...tagBoxes, ...clipBoxes], o.compact ? 0 : 1.25);
    if (!at) return;
    const { x, y, w, h } = at.box, t = texts[at.text];
    ctx.fillStyle = "rgba(13,17,23,0.92)"; rr(ctx, x, y, w, h, h / 2); ctx.fill(); ctx.strokeStyle = color; ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
    text(p, t, x + 6, y + fs + 1, fs, { color, weight: 600 });
    clipBoxes.push({ x, y, w, h, text: t });
  };
  if (c.clipped.high) edge(`↑ ${clipTag("high", c.clipped.high)}`, C.muted, true);
  if (c.clipped.low) edge(`↓ ${clipTag("low", c.clipped.low)}`, C.muted, false);

  // The scale (third review of #382): each pill names one level by its own price. Nearby levels join it only on the
  // same side of the price, within two rows, and never two key levels (hold line, ceiling, floor, walls, max pain) in
  // one pill; the others count as "+n" ("Floor +2"), never dropped silently. Levels too far out to draw are pinned at
  // the scale's top or bottom with an arrow.
  const rankOf = levelRank;
  const RH = fs + 7, GAP = 3;
  type Group = ScaleGroup;
  const maxRows = Math.max(3, Math.floor((B - top) / (RH + GAP)) - 1 - (c.offScale.length ? 1 : 0));
  // Levels at the price itself are named on the "Now" pill (third review of #382: hold line, floor and price at one
  // price drew three stacked pills).
  const atNow = c.levels.filter((l) => Math.abs(l.price - c.spot) <= 1).sort((a, b) => rankOf(a) - rankOf(b));
  const dateLess = (n: string) => n.replace(/ ([A-Z][a-z]{2} \d{1,2}), \d{4}$/, (_m, d) => (c.wallsIso && n.endsWith(fullDateOf(c.wallsIso)) ? "" : ` ${d}`));
  // The pill's names, always inside the room beside it (shared/shareChart.ts pillWords): whole names first, then the
  // name table's shorter forms, then the count on a line of its own. "Now" is measured in the bold it is drawn in.
  const namesOf = (g: Group, room: number, now = false) => {
    const ns = [g.lead, ...g.members.filter((m) => m !== g.lead).sort((a, b) => rankOf(a) - rankOf(b))].map((m) => dateLess(m.name));
    return pillWords(ns, (t) => measure(p, t, fs, now ? 600 : 400) <= room, now);
  };
  const nameRoom = (price: string) => X + W - 10 - (R + 7 + measure(p, price, fs, 600) + 18);
  // The levels at the price now come first: when their names need two lines, one fewer pill is drawn for the rest (its
  // levels join a neighbour's count), so the picture says which level the price is on.
  const nowName = atNow.length ? namesOf({ members: atNow, lead: atNow[0], y0: 0, y1: 0 }, nameRoom(px(c.spot)), true) : { one: "Now", two: null };
  const groups = scaleGroups(c.levels.filter((l) => !atNow.includes(l)), c.spot, yOf, RH + GAP, Math.max(2, maxRows - (nowName.two ? 1 : 0)));
  type Row = { id: string; y: number; price: string; name: { one: string; two: [string, string] | null }; kind: "now" | "level" | "edge"; color: string };
  // The most telling level leads (the hold line before max pain), then the nearest.
  const ups = c.offScale.filter((l) => l.price > c.yMax).sort((a, b) => rankOf(a) - rankOf(b) || a.price - b.price);
  const dns = c.offScale.filter((l) => l.price < c.yMin).sort((a, b) => rankOf(a) - rankOf(b) || b.price - a.price);
  const edgeRow = (ls: ShareLevel[], dir: 1 | -1): Row[] => (ls.length ? [{ id: dir > 0 ? "up" : "dn", y: dir > 0 ? top : B, price: `${dir > 0 ? "↑" : "↓"} ${px(ls[0].price)}`,
    name: { one: "", two: null }, kind: "edge" as const, color: levelColor(ls[0]) }].map((r) => ({ ...r, name: namesOf({ members: ls, lead: ls[0], y0: 0, y1: 0 }, nameRoom(r.price)) })) : []);
  const rows: Row[] = [
    { id: "now", y: ys, price: px(c.spot), name: nowName, kind: "now" as const, color: C.now },
    ...groups.map((g, j) => { const price = px(g.lead.price); return { id: `g${j}`, y: yOf(g.lead.price), price, name: namesOf(g, nameRoom(price)), kind: "level" as const, color: levelColor(g.lead) }; }),
    ...edgeRow(ups, 1), ...edgeRow(dns, -1),
  ].filter((r) => r.y >= top - 2 && r.y <= B + 2);
  // The pills' names may run beside the time axis on the 16:9 card (nothing else is drawn in that corner of the panel).
  const foot = o.compact ? Y + H - 10 : B;
  // Two lines only while the scale has the height for them; else the row farthest from the price goes back to one.
  const RH2 = RH + fs + 3, hOf = (r: Row) => (r.name.two ? RH2 : RH);
  for (const r of rows.filter((q) => q.name.two).sort((a, b) => Math.abs(b.y - ys) - Math.abs(a.y - ys))) {
    if (rows.reduce((n, q) => n + hOf(q) + GAP, -GAP) <= foot - top) break;
    r.name = { one: r.name.one, two: null };
  }
  const placed = new Map(layoutLabels(rows.map((r) => ({ id: r.id, y: r.y, h: hOf(r) })), top, foot, GAP).map((q) => [q.id, q]));
  const labels: ChartCheck["labels"] = [];
  const pillYs: number[] = [];
  for (const r of rows) {
    const q = placed.get(r.id); if (!q) continue;
    const ly = q.labelY;
    const rh = hOf(r);
    pillYs.push(ly); if (rh > RH) pillYs.push(ly - (rh - RH) / 2, ly + (rh - RH) / 2);
    if (r.kind !== "edge" && Math.abs(ly - r.y) > 1) { ctx.strokeStyle = r.color; ctx.globalAlpha = 0.5; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(R, r.y); ctx.lineTo(R + 6, ly); ctx.stroke(); ctx.globalAlpha = 1; }
    const pw = measure(p, r.price, fs, 600) + 12, x0 = R + 7;
    if (r.kind === "edge") { ctx.strokeStyle = r.color; ctx.lineWidth = 1.2; rr(ctx, x0, ly - RH / 2, pw, RH, 5); ctx.stroke(); }
    else { ctx.fillStyle = r.color; ctx.globalAlpha = r.kind === "now" ? 1 : 0.94; rr(ctx, x0, ly - RH / 2, pw, RH, 5); ctx.fill(); ctx.globalAlpha = 1; }
    text(p, r.price, x0 + 6, ly + fs * 0.36, fs, { weight: 600, color: r.kind === "edge" ? r.color : "#0b0e13" });
    const lines = r.name.two ?? [r.name.one], nameOpts = { color: r.kind === "now" ? C.text : "#aeb6c4", weight: r.kind === "now" ? 600 : 400 };
    lines.forEach((nm, k) => text(p, nm, x0 + pw + 6, ly + fs * 0.36 + (k - (lines.length - 1) / 2) * (fs + 3), fs, nameOpts));
    labels.push({ x: x0, y: ly - rh / 2, w: pw + 6 + Math.max(...lines.map((nm) => measure(p, nm, fs, nameOpts.weight))), h: rh, text: `${r.price} ${lines.join(" ")}` });
  }
  for (const t of c.ticks) {
    const y = yOf(t);
    if (y < top + fs * 0.6 || y > B - 2 || pillYs.some((v) => Math.abs(v - y) < RH)) continue;
    text(p, px(t), R + 10, y + fs * 0.36, fs, { color: C.faint });
  }

  // The time axis: Eastern dates (and, for 15-minute candles, the date where each session starts and every second
  // hour), spaced left to right; the projection's own dates in white (on the 16:9 card the date alone).
  const axY = B + fs + 6;
  const nowW = measure(p, "Now", fs, 600) + 16;
  const used: Array<{ l: number; r: number }> = [{ l: nx - nowW / 2, r: nx + nowW / 2 }];
  const put = (t: { x: number; text: string; future: boolean }) => {
    const label = o.compact && t.future ? t.text.replace(/^[A-Z][a-z]{2} (?=[A-Z])/, "") : t.text;
    const w = measure(p, label, fs) + 16, x = Math.max(xOf(t.x), L + w / 2 - 8);
    const box = { l: x - w / 2, r: x + w / 2 };
    if (box.r > R + 40 || used.some((q) => box.l < q.r && box.r > q.l)) return;
    used.push(box);
    text(p, label, x, axY, fs, { color: t.future ? C.text : C.muted, align: "center", weight: t.future ? 600 : 400 });
  };
  const fut = c.times.filter((t) => t.future);
  for (const t of [...fut.slice(-1), ...fut.slice(0, -1)]) put(t);
  const past = c.times.filter((t) => !t.future);
  // Session starts first, then the rest from the newest back.
  const isDate = (t: { text: string }) => /^[A-Z][a-z]{2} \d{1,2}$/.test(t.text);
  if (c.candleKind === "15-minute") { for (const t of past.filter(isDate)) put(t); for (const t of past.filter((t) => !isDate(t))) put(t); }
  else for (const t of past.slice().reverse()) put(t);
  text(p, "Now", nx, axY, fs, { color: C.now, weight: 600, align: "center" });
  ctx.strokeStyle = C.hair; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, B + 0.5); ctx.lineTo(R, B + 0.5); ctx.stroke();
  const wide = c.bands[0] ? { lo: c.bands[0].lo, hi: c.bands[0].hi } : c.stepBand ? { lo: Math.min(...c.stepBand.map((q) => q.lo)), hi: Math.max(...c.stepBand.map((q) => q.hi)) } : null;
  const bandShare = wide ? Math.round(((yOf(wide.lo) - yOf(wide.hi)) / (B - top)) * 1000) / 1000 : null;
  return { clipBoxes, tagBoxes, candles: c.candles.length, bands: c.bands.map((b) => b.coverage), plotRight: R, panelRight: X + W, bandShare, bandTags, levelLines, labels };
}

// ── The card ────────────────────────────────────────────────────────────────

/** The 16:9 card's smallest text, in layout px (review of #382: about 11 px when the card is shown 550 px wide). */
export const CARD_MIN_TEXT = 24;
const ARROW: Record<string, string> = { Above: "↑", Up: "↑", Below: "↓", Down: "↓", At: "→", Mixed: "→" };

/**
 * The 16:9 card (1200 by 675 layout px): the headline, the chart and a slim rail (trend, close odds), one strip of steps
 * and the notice, every word at least CARD_MIN_TEXT. Each step: its label, ▲ the levels up, ◆ the chop zone (its edges
 * by name under it), ▼ the levels down, its event; a step that repeats an earlier one's levels says so in one line.
 */
function drawCompact(p: Pen, s: ShareCardSpec): { chart: ChartCheck | null; fits: PanelFit[] } {
  const { ctx } = p;
  const W = s.width, H = s.height, P = 28, F = CARD_MIN_TEXT, ROW = F + 7;
  const fits: PanelFit[] = [];
  const note = (panelName: string, t: string, baseline: number, size: number, panelBottom: number) => fits.push({ panel: panelName, text: t, bottom: Math.round((baseline + size * 0.25) * 10) / 10, panelBottom: Math.round(panelBottom * 10) / 10 });

  // Headline: the ticker and price, the sample mark, the horizon; then the day's change, the as-of time and the chips.
  const hy = 58;
  let x = P + text(p, s.ticker, P, hy, 48, { font: POSTER, color: C.muted, track: 0.5 }) + 12;
  if (s.price) x += text(p, s.price, x, hy, 48, { font: POSTER, color: C.text, track: 0.5 }) + 18;
  const hw = measure(p, s.horizon, 30, 600);
  text(p, s.horizon, W - P, hy - 8, 30, { weight: 600, align: "right" });
  if (s.sample) {
    const t = "SAMPLE DATA", w = measure(p, t, F, 700) + 20, sx = Math.min(x + 4, W - P - hw - w - 16);
    ctx.fillStyle = "rgba(252,211,77,0.14)"; rr(ctx, sx, hy - 36, w, F + 12, 8); ctx.fill();
    text(p, t, sx + 10, hy - 13, F, { color: C.put, weight: 700, track: 0.6 });
  }
  const ry = hy + 36;
  if (s.change) text(p, s.change.text, P, ry, F, { weight: 600, color: toneColor(s.change.tone, C.muted) });
  const chipW = s.chips.reduce((w, c) => w + measure(p, c, F, 600) + 30, 0);
  text(p, s.asOf, W - P - chipW, ry, F, { color: C.muted, align: "right" });
  let cx = W - P - chipW + 10;
  for (const c of s.chips) { const w = measure(p, c, F, 600) + 18; ctx.strokeStyle = C.put; ctx.lineWidth = 1; rr(ctx, cx, ry - F + 1, w, F + 6, (F + 6) / 2); ctx.stroke(); text(p, c, cx + 9, ry, F, { color: C.put, weight: 600 }); cx += w + 12; }

  // Vertical budget: the footer, the strip and its key line, then the chart and the rail.
  const footY = H - 34, stripH = 5 * ROW + 50 + (s.strip.cards.some((c) => c.tag) ? ROW : 0);
  const cyb = footY - 10, cy = cyb - stripH, keyY = cy - 10;
  const bodyTop = ry + 16, bodyBot = keyY - F - 10;
  const railW = 320, gap = 12, chartW = W - 2 * P - railW - gap;
  let check: ChartCheck | null = null;
  if (s.chart) check = drawChart(p, s.chart, P, bodyTop, chartW, bodyBot - bodyTop, { fs: F, gutter: 336, compact: true });
  else { panel(ctx, P, bodyTop, chartW, bodyBot - bodyTop); text(p, fit(p, s.chartNotRead ?? "Chart not read", F, chartW - 48), P + 24, bodyTop + 48, F, { color: C.put }); }

  // The rail: the trend (arrows, two to a line) and the close odds of the plan's levels; the priced ranges are the
  // chart's bands (the full picture lists them).
  const rx = P + chartW + gap;
  const blocks = s.rail.filter((b) => b.compact || /^Key levels$/.test(b.label));
  const oddsLine = (b: RailBlock) => !b.compact && !b.notRead && !b.rows.some((r) => r.note);
  // Rows a little tighter in the rail so the trend, a not-read line and three levels fit beside the chart.
  const RR = F + 5;
  const hOf = (b: RailBlock) => (b.notRead ? 32 + 2 * RR : b.compact ? 32 + Math.ceil(b.rows.length / 2) * RR + 10 : 32 + (Math.min(3, b.rows.length) + (oddsLine(b) ? 1 : 0)) * RR + 10);
  let by = bodyTop;
  for (const b of blocks) {
    const bh = Math.min(hOf(b), bodyBot - by);
    if (bh < 32 + RR) break;
    const yb = by + bh;
    panel(ctx, rx, by, railW, bh, 12);
    const oddsRead = b.compact || b.rows.some((r) => r.note);
    const label = b.compact ? "TREND" : oddsRead ? "CLOSE ODDS" : "LEVELS";
    const lw = text(p, label, rx + 14, by + 28, F, { color: C.muted, weight: 600, track: 0.8 });
    note(b.label, label, by + 28, F, yb);
    // The trend's arrows explained; the odds' expiry; or why the close odds are not read (on its own line below).
    const sub = b.compact ? "↑ up  → mixed" : oddsRead ? (b.sub ?? "").replace(/^close odds, /, "") : "";
    if (sub && measure(p, sub, F) <= railW - 28 - lw - 10) { text(p, sub, rx + railW - 14, by + 28, F, { color: C.faint, align: "right" }); note(b.label, sub, by + 28, F, yb); }
    if (!b.compact && !oddsRead && !b.notRead) {
      const why = (b.sub ?? "close odds not read").replace(/^close odds not read: /, "");
      const t = [`Odds not read: ${why}`, /option-priced/.test(why) ? "Odds not option-priced" : "", "Odds not read"].filter(Boolean).find((v) => measure(p, v, F) <= railW - 28) ?? "Odds not read";
      text(p, t, rx + 14, by + 28 + RR, F, { color: C.put }); note(b.label, t, by + 28 + RR, F, yb);
    }
    const off = oddsLine(b) ? RR : 0;
    if (b.notRead) { const t = fit(p, b.notRead, F, railW - 28); text(p, t, rx + 14, by + 28 + RR, F, { color: C.put }); note(b.label, t, by + 28 + RR, F, yb); by = yb + 7; continue; }
    if (b.compact) {
      const colW = (railW - 28) / 2;
      b.rows.forEach((r, i) => {
        const yy = by + 28 + RR * (1 + Math.floor(i / 2)), x0 = rx + 14 + (i % 2) * colW;
        if (yy + F * 0.25 > yb - 6) return;
        text(p, r.name, x0, yy, F, { color: C.muted });
        const v = ARROW[r.value] ?? "–";
        text(p, v, x0 + colW - 14, yy, F, { weight: 700, color: toneColor(r.tone), align: "right" });
        note(b.label, `${r.name} ${r.value}`, yy, F, yb);
      });
    } else {
      b.rows.slice(0, 3).forEach((r, i) => {
        const yy = by + 28 + off + RR * (i + 1);
        if (yy + F * 0.25 > yb - 6) return;
        // "Hold" for the hold line here, so its odds fit beside it (third review of #382: an odds figure never drops).
        const nm = r.name === "Hold line" ? "Hold" : r.name;
        text(p, nm, rx + 14, yy, F, { color: C.muted });
        const vw = text(p, r.value, rx + railW - 14, yy, F, { weight: 600, color: toneColor(r.tone), align: "right" });
        // "close above 5%" as "5% above": the block's label says these are close odds.
        const odds = r.note ? r.note.replace(/^close (above|below) (\S+)$/, "$2 $1") : "";
        if (odds && measure(p, odds, F) <= railW - 28 - vw - measure(p, nm, F) - 20) text(p, odds, rx + railW - 14 - vw - 12, yy, F, { color: C.muted, align: "right" });
        note(b.label, `${r.name} ${r.value}`, yy, F, yb);
      });
    }
    by = yb + 7;
  }

  // The strip's key line: what the marks mean, and (right) which steps read the latest pivots.
  const keyText = "▲ up  ◆ chop  ■ cluster  ▼ down";
  const kw = text(p, keyText, P, keyY, F, { color: C.muted });
  if (s.strip.note) {
    const room = W - 2 * P - kw - 24, n0 = s.strip.note.replace(/^Steps to /, "");
    const nt = [s.strip.note, n0, n0.replace(/ until each prior \w+ trades$/, "")].find((v) => measure(p, v, F) <= room) ?? n0.replace(/ until each prior \w+ trades$/, "");
    text(p, nt, W - P, keyY, F, { color: "#e8c766", align: "right", maxW: room });
  }

  // The strip. Every line is whole (third review of #382: no "…" on the card): each card plans its rows. The main
  // lines (▲ ◆/■ ▼) take one row each; a closed day "Closed" and its holiday; a half day's "1 PM close" a row of its
  // own; the chop line's chance always stays; its edges' names (short where needed) and the event wrap to a second row
  // when there is room, and the names give way first. An event never loses "(est.)".
  const cards = s.strip.cards, SW = W - 2 * P, cg = 10;
  if (!cards.length) { panel(ctx, P, cy, SW, stripH, 12); const t = s.strip.notRead ?? "Not read"; text(p, t, P + 16, cy + stripH / 2 + 8, F, { color: C.put, maxW: SW - 32 }); note("strip", t, cy + stripH / 2 + 8, F, cyb); }
  const closedCard = (c: StripCard) => c.muted && /Market closed/.test(c.lines[0]?.t ?? "");
  // A half day's card is a little wider so its event fits on one row under its "1 PM close" row; a closed day narrower.
  const weight = (c: StripCard) => (closedCard(c) ? 0.9 : c.tag ? 1.35 : 1.15);
  const tw = cards.reduce((a, c) => a + weight(c), 0);
  const unit = (SW - cg * Math.max(0, cards.length - 1)) / Math.max(1, tw);
  const MARK: Record<string, [string, string]> = { Up: ["▲", C.call], Chop: ["◆", "#e8c766"], At: ["■", "#c4b5fd"], Down: ["▼", C.put] };
  const wrap2 = (t: string, room: number): string[] | null => {
    const words = t.split(" "); let a2 = "";
    for (let k = 1; k < words.length; k++) { const l1 = words.slice(0, k).join(" "), l2 = words.slice(k).join(" "); if (measure(p, l1, F) <= room && measure(p, l2, F) <= room) a2 = `${l1}\n${l2}`; }
    // A row never ends on the dot that joined its two parts.
    return a2 ? a2.split("\n").map((r) => r.replace(/ ·$/, "")) : null;
  };
  /** The words on at most `max` rows, each full before the next; null when they do not fit. */
  const wrapN = (t: string, room: number, max: number): string[] | null => {
    const out: string[] = [];
    for (const w of t.split(" ")) {
      const last = out[out.length - 1];
      if (last != null && measure(p, `${last} ${w}`, F) <= room) out[out.length - 1] = `${last} ${w}`;
      else if (measure(p, w, F) <= room) out.push(w); else return null;
    }
    return out.length <= max ? out : null;
  };
  const shortNames = (t: string) => t.split(/( to |, | · )/).map((w) => (/^( to |, | · )$/.test(w) ? w : shortLevelNames(w.replace(/^cluster: /, ""))[1])).join("").replace(/^/, /^cluster: /.test(t) ? "cluster: " : "");
  let x0 = P;
  for (const c of cards) {
    const cw = unit * weight(c), inner = cw - 24;
    panel(ctx, x0, cy, cw, stripH, 12);
    const head = c.label.replace(/^Week to /, "To ").toUpperCase();
    text(p, head, x0 + 12, cy + 30, F, { color: c.muted ? C.muted : C.text, weight: 700, track: 0.4, maxW: inner });
    note("strip", c.label, cy + 30, F, cyb);
    ctx.strokeStyle = C.hair; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0 + 12, cy + 40.5); ctx.lineTo(x0 + cw - 12, cy + 40.5); ctx.stroke();
    const firstBase = cy + 30 + ROW + 4, lastLine = cyb - 8;
    const capacity = Math.max(1, Math.floor((lastLine - F * 0.25 - firstBase) / ROW) + 1);
    type Plan = { l: StripLine | null; rows: string[]; tone?: "tag"; alt?: string[][]; keep?: boolean };
    const plan: Plan[] = [];
    if (c.tag) plan.push({ l: null, rows: [c.tag], tone: "tag" });
    for (const l of c.lines) {
      const mk = l.label ? MARK[l.label] : undefined;
      if (mk) {
        const room = inner - measure(p, "◆", F, 700) - 8, whole = l.value ?? l.t;
        const v = [whole, l.valueShort ?? ""].filter(Boolean).find((x) => measure(p, x, F, 600) <= room) ?? (l.valueShort ?? whole);
        plan.push({ l, rows: [v] }); continue;
      }
      if (closedCard(c)) {
        const v = l === c.lines[0] ? "Closed" : l.t;
        plan.push({ l, rows: [v], alt: [wrap2(v, inner) ?? [v]] }); continue;
      }
      const fits = (v: string) => measure(p, v, F) <= inner;
      if (l.kind === "event") {
        // The event is always on the card: one row where it fits, else two (the names above give way first).
        const one = eventFit(l.t, fits, (v) => v);
        const noTime = l.t.replace(/ \+\d+ more$/, "").replace(/^(?:[A-Z][a-z]{2} \d{1,2} )?\d{1,2}:\d{2} (?:AM|PM) ET, /, "");
        if (fits(one)) plan.push({ l, rows: [one], alt: [] });
        else plan.push({ l, rows: wrap2(noTime, inner) ?? wrap2(l.t.replace(/ \+\d+ more$/, ""), inner) ?? [noTime], alt: [] });
        continue;
      }
      // The chop line: its chance and its edges' names.
      const chance = /(\d+%|<1%|>99%) close inside$/.exec(l.t)?.[0] ?? null;
      const names = l.t.replace(/ · (\d+%|<1%|>99%) close inside$/, "");
      const shortT = chance ? `${shortNames(names)} · ${chance}` : shortNames(names);
      const one = [l.t, shortT].find(fits);
      if (one) { plan.push({ l, rows: [one] }); continue; }
      const two = wrap2(l.t, inner) ?? wrap2(shortT, inner);
      // A finished day's range and the levels it reached are never dropped (fifth review of #382: Monday had three empty
      // rows and no "Reached Ceiling"): in full on up to three rows, else "(levels now)" for whose levels, else the names
      // alone, else a count.
      if (l.kind === "main") { plan.push({ l, rows: [l.value ?? l.t], alt: two ? [two] : [], keep: true }); continue; }
      if (!chance && c.muted) {
        const bareT = l.t.replace(/ \(the plan's current levels\)$/, ""), n = bareT.split(", ").length;
        const least = [bareT, shortNames(bareT), n > 1 ? `Reached ${n} levels` : "", bareT.replace(/^No plan level reached$/, "No level reached")].find((v) => v && fits(v)) ?? wrapN(bareT, inner, 1)?.[0] ?? bareT;
        plan.push({ l, rows: [least], alt: [wrapN(l.t, inner, 3), bareT !== l.t ? wrapN(`${bareT} (levels now)`, inner, 3) : null, wrapN(bareT, inner, 3)].filter((v): v is string[] => !!v), keep: true }); continue;
      }
      plan.push({ l, rows: chance ? [chance] : [], alt: two ? [two] : [] });
    }
    // Fit the rows: first the planned one-row forms; then names give way; then spare rows widen lines to two rows.
    let used = plan.reduce((n, x) => n + x.rows.length, 0);
    for (const x of plan) {
      if (used <= capacity || !x.l || x.l.kind !== "sub" || x.keep) continue;
      // The names give way; a chance stays ("11% close inside").
      const chance = /(\d+%|<1%|>99%) close inside$/.exec(x.l.t)?.[0] ?? null;
      const keep = chance ? [chance] : [];
      used -= x.rows.length - keep.length; x.rows = keep; x.alt = [];
    }
    for (const x of plan.filter((q) => q.l?.kind === "event").concat(plan.filter((q) => q.l?.kind !== "event"))) {
      const a = x.alt?.find((v) => v.length >= x.rows.length && v.join() !== x.rows.join() && used - x.rows.length + v.length <= capacity);
      if (a) { used += a.length - x.rows.length; x.rows = a; }
    }
    let base = firstBase - ROW;
    for (const x of plan) {
      for (const r of x.rows) {
        base += ROW;
        if (base + F * 0.25 > lastLine) break;
        const l = x.l, mk = l?.label ? MARK[l.label] : undefined;
        let tx = x0 + 12;
        if (mk && l) {
          if (l.kind === "chop") { ctx.fillStyle = l.label === "At" ? "rgba(196,181,253,0.09)" : "rgba(252,211,77,0.08)"; rr(ctx, x0 + 6, base - F - 2, cw - 12, F + 10, 6); ctx.fill(); }
          text(p, mk[0], tx, base, F, { color: mk[1], weight: 700 });
          tx += measure(p, "◆", F, 700) + 8;
          text(p, r, tx, base, F, { weight: 600, color: l.tone === "muted" ? C.muted : l.tone === "warn" ? C.put : C.text });
        } else {
          const col = x.tone === "tag" ? C.put : l?.tone === "warn" ? C.put : l?.kind === "event" ? "#9aa4b5" : C.muted;
          text(p, r, tx, base, F, { color: col, weight: x.tone === "tag" || (closedCard(c) && r === "Closed") ? 600 : 400 });
        }
        note("strip", r, base, F, cyb);
      }
    }
    x0 += cw + cg;
  }

  // The wordmark and the notice.
  ctx.strokeStyle = C.hair; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(P, footY + 0.5); ctx.lineTo(W - P, footY + 0.5); ctx.stroke();
  const mw = text(p, s.mark.toUpperCase(), P, H - 8, F, { weight: 700, color: C.put, track: 2.4 });
  text(p, fit(p, s.notice, F, W - 2 * P - mw - 24), W - P, H - 8, F, { color: C.muted, align: "right" });
  return { chart: check, fits };
}

/** The picture. `doc` is the page's document (a test passes its own); `scale` overrides the spec's (the 1x retry). */
export function drawShareCard(s: ShareCardSpec, doc: Document = document, scale: number = s.scale): ShareImage {
  const canvas = doc.createElement("canvas");
  canvas.width = Math.round(s.width * scale); canvas.height = Math.round(s.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas context");
  ctx.scale(scale, scale);
  ctx.textBaseline = "alphabetic";
  const p: Pen = { ctx, scale, log: [] };
  const W = s.width, H = s.height, P = 28;
  const full = s.format === "full";
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  // A faint glow behind the headline.
  const glow = ctx.createRadialGradient(W * 0.2, 0, 10, W * 0.2, 0, W * 0.55); glow.addColorStop(0, "rgba(96,165,250,0.07)"); glow.addColorStop(1, "rgba(96,165,250,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  // The 16:9 card is drawn for Discord's 550 px preview: its own layout with no text under 24 layout px.
  if (!full) { const r = drawCompact(p, s); return { canvas, texts: p.log, width: canvas.width, height: canvas.height, file: `${s.file}.png`, chart: r.chart, fits: r.fits }; }

  // The sample ribbon.
  if (s.sample) {
    ctx.fillStyle = "rgba(252,211,77,0.14)"; ctx.fillRect(0, 0, W, 20);
    text(p, "SAMPLE DATA · simulated market, not real prices", W / 2, 14.5, T.small, { color: C.put, weight: 600, align: "center", track: 0.6 });
  }
  // Headline row.
  const hy = full ? 64 : 60;
  let x = P + text(p, s.ticker, P, hy, T.head, { font: POSTER, color: C.muted, track: 0.5 }) + 12;
  if (s.price) x += text(p, s.price, x, hy, T.head, { font: POSTER, color: C.text, track: 0.5 }) + 16;
  if (s.change) text(p, s.change.text, x, hy - 3, T.mid, { weight: 600, color: toneColor(s.change.tone, C.muted) });
  text(p, s.horizon, W - P, hy - 19, T.big - 2, { weight: 600, align: "right" });
  const chipW = s.chips.reduce((w, c) => w + measure(p, c, T.small, 600) + 24, 0);
  text(p, s.asOf, W - P - chipW, hy, T.small, { color: C.muted, align: "right" });
  let cx = W - P - chipW + 8;
  for (const c of s.chips) { const w = measure(p, c, T.small, 600) + 14; ctx.strokeStyle = C.put; ctx.lineWidth = 1; rr(ctx, cx, hy - 13, w, 18, 9); ctx.stroke(); text(p, c, cx + 7, hy, T.small, { color: C.put, weight: 600 }); cx += w + 10; }

  // Vertical budget: the footer, the ladders, the strip (taller on the full picture), then the chart and the rail.
  const footY = H - 24, ladY = footY - 12, stripH = full ? 200 : 178;
  const cardsBot = ladY - 20, cy = cardsBot - stripH, titleY = cy - 8;
  const bodyTop = hy + 16, bodyBot = titleY - 16;
  const railW = full ? 300 : 282, gap = 14;
  const chartW = W - 2 * P - railW - gap;
  let check: ChartCheck | null = null;
  if (s.chart) check = drawChart(p, s.chart, P, bodyTop, chartW, bodyBot - bodyTop, { fs: T.small, gutter: 248, compact: false });
  else { panel(ctx, P, bodyTop, chartW, bodyBot - bodyTop); text(p, s.chartNotRead ?? "Chart not read", P + 24, bodyTop + 48, T.mid, { color: C.put, maxW: chartW - 48 }); }

  // The rail: a compact block (the trend, two to a line) and stat blocks sharing the rest; every block's rows share
  // one slot height, each row centred in its slot, one value size, and at least 8 px under the last row.
  const fits: PanelFit[] = [];
  const rx = P + chartW + gap;
  const note = (panelName: string, t: string, baseline: number, size: number, panelBottom: number) => fits.push({ panel: panelName, text: t, bottom: Math.round((baseline + size * 0.25) * 10) / 10, panelBottom: Math.round(panelBottom * 10) / 10 });
  const HEAD = 24, PAD = 9, VALUE = full ? T.mid + 1 : T.mid, NAME = T.small + 1, SLOT_MIN = VALUE + 1;
  const compactH = (b: RailBlock) => HEAD + Math.ceil(Math.max(1, b.rows.length) / 2) * 17 + 7;
  const fixed = s.rail.filter((b) => b.compact && !b.notRead).reduce((h, b) => h + compactH(b), 0);
  const flex = s.rail.filter((b) => !(b.compact && !b.notRead)).length;
  const rgap = 8;
  const flexH = flex ? (bodyBot - bodyTop - fixed - rgap * (s.rail.length - 1)) / flex : 0;
  let ry = bodyTop;
  s.rail.forEach((b) => {
    const isCompact = !!b.compact && !b.notRead;
    const bh = isCompact ? compactH(b) : flexH;
    const y = ry, yb = y + bh;
    ry += bh + rgap;
    panel(ctx, rx, y, railW, bh, 12);
    const lw = text(p, fit(p, b.label.toUpperCase(), T.small, railW - 28, 600), rx + 14, y + 20, T.small, { color: C.muted, weight: 600, track: 0.8 });
    note(b.label, b.label, y + 20, T.small, yb);
    if (b.sub) { const sub = fit(p, b.sub, T.small, railW - 28 - lw - 12); text(p, sub, rx + railW - 14, y + 20, T.small, { color: C.faint, align: "right" }); note(b.label, sub, y + 20, T.small, yb); }
    if (b.notRead) {
      const words = b.notRead.split(/\s+/); let line = "", yy = y + 42;
      const last = yb - PAD - 4;
      for (const w of words) { const nx = line ? `${line} ${w}` : w; if (measure(p, nx, T.small) > railW - 28 && line) { if (yy + 16 > last) break; text(p, line, rx + 14, yy, T.small, { color: C.put }); note(b.label, line, yy, T.small, yb); yy += 16; line = w; } else line = nx; }
      if (line && yy <= last) { text(p, line, rx + 14, yy, T.small, { color: C.put }); note(b.label, line, yy, T.small, yb); }
      return;
    }
    if (isCompact) {
      const colW = (railW - 28) / 2;
      b.rows.forEach((r, i) => {
        const yy = y + HEAD + 13 + Math.floor(i / 2) * 17, x0 = rx + 14 + (i % 2) * colW;
        text(p, r.name, x0, yy, NAME, { color: C.muted });
        text(p, r.value, x0 + colW - 12, yy, NAME, { weight: 600, color: toneColor(r.tone), align: "right" });
        note(b.label, `${r.name} ${r.value}`, yy, NAME, yb);
      });
      return;
    }
    const room = bh - HEAD - PAD;
    const rows = b.rows.slice(0, Math.max(1, Math.min(4, Math.floor(room / SLOT_MIN))));
    const slot = room / Math.max(1, rows.length);
    rows.forEach((r, i) => {
      const yy = y + HEAD + slot * i + slot / 2 + VALUE * 0.36;
      text(p, r.name, rx + 14, yy, NAME, { color: C.muted });
      const vw = text(p, r.value, rx + railW - 14, yy, VALUE, { weight: 600, color: toneColor(r.tone), align: "right" });
      note(b.label, `${r.name} ${r.value}`, yy, VALUE, yb);
      if (r.note) text(p, fit(p, r.note, T.small, railW - 28 - vw - measure(p, r.name, NAME) - 20), rx + railW - 14 - vw - 10, yy, T.small, { color: C.muted, align: "right" });
    });
  });

  // The strip: a title (and, on the right, which steps read the latest pivots), then one card per step: a label, the
  // main lines large (a short label and the value: up, the chop zone, down), the chop zone's edges by name, the event.
  const SW = W - 2 * P;
  const noteW = s.strip.note ? Math.min(SW * 0.45, measure(p, s.strip.note, T.small) ) : 0;
  text(p, fit(p, s.strip.title, T.small, SW - noteW - (noteW ? 24 : 0)), P, titleY, T.small, { color: C.muted });
  if (s.strip.note) text(p, fit(p, s.strip.note, T.small, noteW), W - P, titleY, T.small, { color: "#e8c766", align: "right" });
  const cards = s.strip.cards, cyb = cy + stripH;
  if (!cards.length) { panel(ctx, P, cy, SW, stripH, 12); text(p, s.strip.notRead ?? "Not read", P + 16, cy + stripH / 2 + 5, T.mid, { color: C.put, maxW: SW - 32 }); note("strip", s.strip.notRead ?? "Not read", cy + stripH / 2 + 5, T.mid, cyb); }
  const cg = 10;
  const cw = (SW - cg * (cards.length - 1)) / Math.max(1, cards.length);
  const LBW = full ? 54 : 48;
  // One value size for every card: the largest (22 down to 17) at which every main value fits whole.
  const valueW = cw - 24 - LBW;
  // A value fits whole or, without its range edge, as its short form.
  const mains = cards.flatMap((c) => c.lines.filter((l) => l.value != null && (l.kind === "main" || l.kind === "chop") && l.tone !== "muted").map((l) => l.valueShort ?? (l.value as string)));
  const VS = ([full ? 24 : 22, 21, 20, 19, 18, 17].find((v) => mains.every((m) => measure(p, m, v, 600) <= valueW)) ?? 17);
  const ROW = VS + 5, SUB = full ? 13 : 12, SUBH = SUB + 5;
  cards.forEach((c, k) => {
    const x0 = P + k * (cw + cg);
    panel(ctx, x0, cy, cw, stripH, 12);
    const head = text(p, fit(p, c.label.toUpperCase(), T.small + 1, cw - 24, 700), x0 + 12, cy + 21, T.small + 1, { color: c.muted ? C.muted : C.text, weight: 700, track: 0.6 });
    note("strip", c.label, cy + 21, T.small + 1, cyb);
    if (c.tag) { const tw = measure(p, c.tag, T.small, 600) + 12; const tx = x0 + cw - 12 - tw; if (tx > x0 + 12 + head + 6) { ctx.strokeStyle = C.put; ctx.lineWidth = 1; rr(ctx, tx, cy + 8, tw, 17, 8.5); ctx.stroke(); text(p, c.tag, tx + 6, cy + 21, T.small, { color: C.put, weight: 600 }); note("strip", c.tag, cy + 21, T.small, cyb); } }
    ctx.strokeStyle = C.hair; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0 + 12, cy + 30.5); ctx.lineTo(x0 + cw - 12, cy + 30.5); ctx.stroke();
    let yy = cy + 30;
    const lastLine = cyb - 9;
    for (const l of c.lines) {
      if (l.kind === "main" || l.kind === "chop") {
        const base = yy + ROW - 3;
        if (base + VS * 0.25 > lastLine) break;
        if (l.kind === "chop") { ctx.fillStyle = l.label === "At" ? "rgba(196,181,253,0.09)" : "rgba(252,211,77,0.08)"; rr(ctx, x0 + 6, yy + 3, cw - 12, ROW, 6); ctx.fill(); }
        const lab = (l.label ?? "").toUpperCase();
        const labCol = l.label === "Up" ? C.call : l.label === "Down" ? C.put : l.kind === "chop" ? "#e8c766" : C.muted;
        if (lab) text(p, lab, x0 + 12, base - (VS - T.small) * 0.3, T.small, { color: labCol, weight: 700, track: 0.6 });
        const vx = lab ? x0 + 12 + LBW : x0 + 12;
        const vcol = l.tone === "muted" ? C.muted : l.tone === "warn" ? C.put : C.text;
        const vs = l.tone === "muted" ? SUB + 1 : VS;
        const whole = l.value ?? l.t;
        const value = measure(p, whole, vs, 600) <= valueW ? whole : fit(p, l.valueShort ?? whole, vs, valueW, 600);
        text(p, value, vx, base, vs, { weight: 600, color: vcol });
        note("strip", l.t, base, VS, cyb);
        yy += ROW;
      } else {
        // A small line: wraps to a second line rather than cut (review of #382: "Jobless claims (…").
        const size = SUB, col = l.tone === "warn" ? C.put : l.kind === "event" ? "#9aa4b5" : C.muted;
        // "+2 more" and "(est.)" stay with the word before them.
        const words = l.t.replace(/ (\+\d+ more|\(est\.\))/g, "\u0000$1").split(" ").map((w) => w.replace(/\u0000/g, " ")); const out: string[] = []; let line = "";
        for (const w of words) { const t2 = line ? `${line} ${w}` : w; if (measure(p, t2, size) > cw - 24 && line) { out.push(line); line = w; } else line = t2; }
        if (line) out.push(line);
        for (let i = 0; i < out.length; i++) {
          const base = yy + SUBH + (i === 0 && l.kind === "event" ? 2 : 0);
          if (base + size * 0.25 > lastLine) break;
          const lastRoom = i < out.length - 1 && base + SUBH + size * 0.25 > lastLine;
          // On the last line that fits: the rest whole, else without its clock time (in the Details), else cut.
          const rest = out.slice(i).join(" ");
          const t = !lastRoom ? out[i] : measure(p, rest, size) <= cw - 24 ? rest : measure(p, rest.replace(/ ?\d{1,2}:\d{2} (AM|PM) ET,?/, ","), size) <= cw - 24 ? rest.replace(/ ?\d{1,2}:\d{2} (AM|PM) ET,?/, ",").replace(/^,\s*/, "") : fit(p, rest, size, cw - 24);
          text(p, t, x0 + 12, base, size, { color: col });
          note("strip", t, base, size, cyb);
          yy = base - 0;
          if (lastRoom) { yy = lastLine; break; }
        }
      }
    }
  });
  // The ladders, one line: up on the left, down on the right.
  s.ladders.slice(0, 2).forEach((l, k) => { text(p, l, k ? W - P : P, ladY, T.small + 1, { color: "#cfd5df", align: k ? "right" : "left", maxW: SW / 2 - 16 }); });

  // The wordmark and the notice.
  ctx.strokeStyle = C.hair; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(P, footY + 0.5); ctx.lineTo(W - P, footY + 0.5); ctx.stroke();
  text(p, s.mark.toUpperCase(), P, H - 8, T.small + 1, { weight: 700, color: C.put, track: 2.4 });
  text(p, s.notice, W - P, H - 8, T.small, { color: C.muted, align: "right" });
  return { canvas, texts: p.log, width: canvas.width, height: canvas.height, file: `${s.file}.png`, chart: check, fits };
}

// The hand-over (clipboard, share sheet, download or press and hold) is the site's one path for a picture
// (client/src/lib/imageHandOff.ts), shared with every card's Copy image.
export { SHARE_SAID, releaseCanvas, type ShareOutcome } from "@/lib/imageHandOff";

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
  return handOverImage(rendered.then((r) => ({ blob: r.blob, file: r.img.file })), show, (o) => { hook.outcome = o; });
}

export { levelLabel };
