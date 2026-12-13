// Draws the Models week board as one share image and puts it on the clipboard, into the share sheet, or into a file
// (owner, Sunday, December 13, 2026: "a thing where we can copy image to paste into other chats").
//
// The image is drawn on a canvas from the board's data (shared/weekBoard.ts weekImageSpec: the same faces the cards
// draw), never captured from the page, and with no library: a fixed 2000 by 1300 layout at twice that in device px,
// dark like the terminal in both themes, no text under 22 layout px, calls in the terminal's call blue and puts in its
// put amber. Nothing about the person using it is drawn: the spec holds market data, the read time and the notice only.
//
// Every string drawn is recorded with its size (WeekImage.texts), and the last image made is left on
// window.__bcWeekImage for the layout scan (tests/ux/phone-layout-scan.mjs Part W6) to read back.

import type { Cell, Face, Tone, WeekImageSpec } from "@shared/weekBoard";
import { isNativeApp } from "@/lib/queryClient";

// The terminal's dark palette (client/src/index.css: --bc-call 96 165 250, --bc-put 252 211 77 in the dark theme).
const C = {
  bg: "#060a12", panel: "#0d1422", line: "#1e293b", grid: "#141c2b", text: "#e8ebf1", muted: "#9aa4b6", faint: "#6b7588",
  call: "#60a5fa", put: "#fcd34d", up: "#34d399", down: "#fb7185", warn: "#fbbf24", cone: "148,163,184",
};
const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const POSTER = `Anton, "Bebas Neue", Impact, "Arial Narrow", ${SANS}`;
const toneColor = (t: Tone | undefined, fallback: string) => (t === "call" ? C.call : t === "put" ? C.put : t === "up" ? C.up : t === "down" ? C.down : t === "warn" ? C.warn : t === "muted" ? C.muted : fallback);

export interface WeekImage { canvas: HTMLCanvasElement; texts: Array<{ text: string; px: number }>; width: number; height: number; file: string }

interface Pen { ctx: CanvasRenderingContext2D; min: number; log: Array<{ text: string; px: number }> }
interface TextOpts { font?: string; weight?: number | string; color?: string; align?: CanvasTextAlign; maxW?: number }

/** One line of text, never under the minimum size, recorded for the scan. */
function text(p: Pen, s: string, x: number, y: number, size: number, o: TextOpts = {}): number {
  if (!s) return 0;
  const px = Math.max(p.min, size);
  p.ctx.font = `${o.weight ?? 400} ${px}px ${o.font ?? SANS}`;
  p.ctx.fillStyle = o.color ?? C.text;
  p.ctx.textAlign = o.align ?? "left";
  p.ctx.fillText(s, x, y, o.maxW);
  p.log.push({ text: s, px });
  return Math.min(p.ctx.measureText(s).width, o.maxW ?? Infinity);
}

function wrap(p: Pen, s: string, size: number, maxW: number, font = SANS, weight: number | string = 400): string[] {
  p.ctx.font = `${weight} ${Math.max(p.min, size)}px ${font}`;
  const out: string[] = [];
  let line = "";
  for (const word of s.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && p.ctx.measureText(next).width > maxW) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = C.panel; roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.stroke();
}

/** One face: its title, sub line, rows and notes, inside a box of width w. Returns the y under it; stops at maxY. */
function drawFace(p: Pen, f: Face, x: number, y: number, w: number, maxY: number, o: { title?: number; row?: number } = {}): number {
  const T = o.title ?? 28, R = o.row ?? 23, LH = R + 4, PL = 26;
  const fits = (h: number) => y + h <= maxY;
  if (!fits(T + 6)) return y;
  text(p, f.title.toUpperCase(), x, y + T * 0.8, T, { font: POSTER, color: C.text, maxW: w });
  let tx = x + Math.min(w, measure(p, f.title.toUpperCase(), T, POSTER)) + 12;
  for (const c of f.chips) {
    const cw = measure(p, c, 22, SANS) + 16;
    if (tx + cw > x + w) break;
    p.ctx.strokeStyle = C.faint; p.ctx.lineWidth = 1.5; roundRect(p.ctx, tx, y + 1, cw, 28, 6); p.ctx.stroke();
    text(p, c, tx + 8, y + 22, 22, { color: C.muted });
    tx += cw + 8;
  }
  y += T + 10;
  const para = (s: string, color: string) => { for (const l of wrap(p, s, 22, w)) { if (!fits(PL)) return; text(p, l, x, y + 20, 22, { color, maxW: w }); y += PL; } };
  if (f.sub) para(f.sub, C.muted);
  if (f.notRead) para(f.notRead, C.warn);
  const n = Math.max(1, f.head?.length ?? 0, ...f.rows.map((r) => r.length));
  // Two or three columns: a name at the left and figures at the right. More: a table, the first column a little wider.
  const first = n <= 3 ? 0 : w * (1.5 / (n + 0.5));
  const right = (i: number) => (n <= 3 ? x + w - (n - 1 - i) * (w * 0.3) : x + first + ((w - first) * i) / (n - 1));
  if (f.head && fits(LH)) {
    f.head.forEach((h, i) => { if (h) text(p, h, i === 0 ? x : right(i), y + 20, 22, { color: C.faint, align: i === 0 ? "left" : "right", maxW: i === 0 ? first || w * 0.4 : (w - first) / (n - 1) - 6 }); });
    y += LH;
  }
  for (const r of f.rows) {
    if (r.length === 1) { para(r[0].t, toneColor(r[0].tone, C.text)); continue; }
    if (!fits(LH)) break;
    r.forEach((c: Cell, i) => {
      const last = i === r.length - 1 && r.length < n;
      if (i === 0) text(p, c.t, x, y + 21, R, { color: toneColor(c.tone, C.muted), maxW: n <= 3 ? w * (r.length === 2 ? 0.52 : 0.34) : first - 6 });
      else text(p, c.t, last ? x + w : right(i), y + 21, R, { font: MONO, weight: 600, color: toneColor(c.tone, C.text), align: "right", maxW: n <= 3 ? w * (r.length === 2 ? 0.46 : 0.3) - 6 : (w - first) / (n - 1) - 6 });
    });
    y += LH;
  }
  for (const t of f.notes) para(t, C.muted);
  return y;
}
function measure(p: Pen, s: string, size: number, font: string, weight: number | string = 400): number {
  p.ctx.font = `${weight} ${Math.max(p.min, size)}px ${font}`;
  return p.ctx.measureText(s).width;
}

function drawChart(p: Pen, s: WeekImageSpec, X: number, Y: number, W: number, H: number): void {
  const { ctx } = p;
  panel(ctx, X, Y, W, H);
  const c = s.chart;
  if (!c) { text(p, s.chartNotRead ?? "Chart not read", X + 24, Y + 60, 26, { color: C.warn, maxW: W - 48 }); return; }
  const L = X + 96, R = X + W - 338, T = Y + 56, B = Y + H - 48;
  const yOf = (v: number) => B - ((v - c.yMin) / (c.yMax - c.yMin)) * (B - T);
  // Legend.
  let lx = X + 20;
  s.chartText.legend.forEach((l, i) => {
    const sw = i === 0 ? C.up : i === 1 ? `rgba(${C.cone},0.35)` : i === 2 ? `rgba(${C.cone},0.75)` : C.text;
    if (i === 3) { ctx.strokeStyle = sw; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(lx, Y + 30); ctx.lineTo(lx + 22, Y + 30); ctx.stroke(); ctx.setLineDash([]); }
    else { ctx.fillStyle = sw; ctx.fillRect(lx, Y + 22, 22, 16); }
    lx += 30 + text(p, l, lx + 30, Y + 38, 22, { color: C.muted }) + 22;
  });
  // Price axis.
  for (const t of s.chartText.prices) {
    const v = Number(t.replace(/,/g, ""));
    const y = yOf(v);
    if (y < T - 2 || y > B + 2) continue;
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke();
    text(p, t, L - 10, y + 8, 22, { font: MONO, color: C.faint, align: "right" });
  }
  const cols = c.candles.length + c.ahead.length;
  const cw = (R - L) / Math.max(1, cols);
  const cx = (i: number) => L + cw * (i + 0.5);
  const nowX = L + cw * c.candles.length;
  // The days ahead: a faint band behind them, each day's priced range as a whisker and its middle half as a body.
  if (c.ahead.length) { ctx.fillStyle = "rgba(255,255,255,0.03)"; ctx.fillRect(nowX, T, R - nowX, B - T); }
  const priced = c.ahead.map((a, k) => ({ ...a, x: cx(c.candles.length + k) })).filter((a) => a.lo != null && a.hi != null) as Array<{ x: number; lo: number; hi: number; midLo: number; midHi: number }>;
  if (priced.length) {
    ctx.fillStyle = `rgba(${C.cone},0.10)`;
    ctx.beginPath(); ctx.moveTo(nowX, yOf(c.spot));
    for (const a of priced) ctx.lineTo(a.x, yOf(a.hi));
    for (const a of priced.slice().reverse()) ctx.lineTo(a.x, yOf(a.lo));
    ctx.closePath(); ctx.fill();
    for (const a of priced) {
      ctx.strokeStyle = `rgba(${C.cone},0.75)`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a.x, yOf(a.hi)); ctx.lineTo(a.x, yOf(a.lo)); ctx.stroke();
      const bw = Math.max(8, cw * 0.5);
      ctx.fillStyle = `rgba(${C.cone},0.35)`; ctx.fillRect(a.x - bw / 2, yOf(a.midHi), bw, yOf(a.midLo) - yOf(a.midHi));
      ctx.strokeRect(a.x - bw / 2, yOf(a.midHi), bw, yOf(a.midLo) - yOf(a.midHi));
    }
  }
  // Real candles.
  c.candles.forEach((k, i) => {
    const up = k.c >= k.o, col = up ? C.up : C.down, x = cx(i), bw = Math.max(6, cw * 0.56);
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, yOf(k.h)); ctx.lineTo(x, yOf(k.l)); ctx.stroke();
    ctx.fillStyle = col; ctx.fillRect(x - bw / 2, Math.min(yOf(k.o), yOf(k.c)), bw, Math.max(2, Math.abs(yOf(k.o) - yOf(k.c))));
  });
  // Levels: a line across, its tag stacked at the right edge so no two overlap.
  const tags = [...c.levels.map((l, i) => ({ text: s.chartText.levels[i], y: yOf(l.price), color: l.tone === "call" ? C.call : l.tone === "put" ? C.put : l.tone === "hold" ? C.text : C.muted, bold: l.tone === "hold" })),
    { text: s.price ?? "", y: yOf(c.spot), color: C.text, bold: true, spot: true }].filter((t) => t.text).sort((a, b) => a.y - b.y) as Array<{ text: string; y: number; color: string; bold: boolean; spot?: boolean; ty?: number }>;
  for (const t of tags) {
    ctx.strokeStyle = t.color; ctx.globalAlpha = t.spot ? 0.9 : 0.6; ctx.lineWidth = t.bold ? 2 : 1.5; ctx.setLineDash(t.spot ? [6, 5] : []);
    ctx.beginPath(); ctx.moveTo(t.spot ? nowX : L, t.y); ctx.lineTo(R, t.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  const GAP = 27;
  tags.forEach((t, i) => { t.ty = Math.max(i ? (tags[i - 1].ty as number) + GAP : T + 8, t.y + 8); });
  for (let i = tags.length - 1; i >= 0; i--) { const cap = i === tags.length - 1 ? B + 6 : (tags[i + 1].ty as number) - GAP; if ((tags[i].ty as number) > cap) tags[i].ty = cap; }
  for (const t of tags) {
    ctx.strokeStyle = t.color; ctx.globalAlpha = 0.5; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(R, t.y); ctx.lineTo(R + 10, (t.ty as number) - 8); ctx.stroke(); ctx.globalAlpha = 1;
    text(p, t.text, R + 14, t.ty as number, 22, { color: t.color, weight: t.bold ? 700 : 500, maxW: X + W - R - 24 });
  }
  // Day labels: as many as fit, the days ahead first.
  const labels = s.chartText.days.map((d, i) => ({ d, x: cx(i), ahead: i >= c.candles.length }));
  const order = [...labels.filter((l) => l.ahead), ...labels.filter((l) => !l.ahead).reverse()];
  const placed: Array<{ l: number; r: number }> = [];
  for (const l of order) {
    const w = measure(p, l.d, 22, SANS) + 14;
    const box = { l: l.x - w / 2, r: l.x + w / 2 };
    if (box.l < L - 20 || placed.some((q) => box.l < q.r && box.r > q.l)) continue;
    placed.push(box);
    text(p, l.d, l.x, B + 32, 22, { color: l.ahead ? C.text : C.faint, align: "center" });
  }
  ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(nowX, T); ctx.lineTo(nowX, B); ctx.stroke();
}

function drawVix(p: Pen, f: Face, X: number, Y: number, W: number, H: number): void {
  panel(p.ctx, X, Y, W, H);
  text(p, f.title.toUpperCase(), X + 20, Y + 40, 28, { font: POSTER });
  if (f.notRead) { text(p, f.notRead, X + 110, Y + 38, 22, { color: C.warn, maxW: W - 130 }); return; }
  if (f.sub) text(p, f.sub, X + 20, Y + 72, 22, { color: C.muted, maxW: 340 });
  // The rows as pairs across the strip.
  let rx = X + 20;
  const ry = Y + H - 18;
  for (const r of f.rows) {
    const w1 = text(p, r[0].t, rx, ry, 22, { color: C.muted });
    const w2 = text(p, r[1]?.t ?? "", rx + w1 + 10, ry, 23, { font: MONO, weight: 600, color: toneColor(r[1]?.tone, C.text) });
    rx += w1 + w2 + 34;
  }
  const v = f.spark ?? [];
  if (v.length > 1) {
    const L = X + 380, R = X + W - 24, T = Y + 16, B = Y + H - 56;
    const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1;
    p.ctx.strokeStyle = C.put; p.ctx.lineWidth = 3; p.ctx.lineJoin = "round"; p.ctx.beginPath();
    v.forEach((x, i) => { const px = L + ((R - L) * i) / (v.length - 1), py = B - ((x - lo) / sp) * (B - T); if (i) p.ctx.lineTo(px, py); else p.ctx.moveTo(px, py); });
    p.ctx.stroke();
  }
}

/** The picture. `doc` is the page's document (a test passes its own); `scale` overrides the spec's (the 1x retry). */
export function drawWeekBoard(s: WeekImageSpec, doc: Document = document, scale: number = s.scale): WeekImage {
  const canvas = doc.createElement("canvas");
  canvas.width = s.width * scale; canvas.height = s.height * scale;
  const ctx = canvas.getContext("2d");
  // A browser short of memory hands back no context for a canvas this size: the caller tries again at 1x.
  if (!ctx) throw new Error("no canvas context");
  ctx.scale(scale, scale);
  ctx.textBaseline = "alphabetic";
  const p: Pen = { ctx, min: s.minTextPx, log: [] };
  const W = s.width, H = s.height, PAD = 30;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const bar = ctx.createLinearGradient(0, 0, W, 0);
  bar.addColorStop(0, C.call); bar.addColorStop(1, C.put);
  ctx.fillStyle = bar; ctx.fillRect(0, 0, W, 6);

  // Header: the week, the as-of time in Eastern, the price.
  text(p, s.title.toUpperCase(), PAD, 62, 44, { font: POSTER, maxW: W - PAD * 2 - 420 });
  let hx = PAD + text(p, s.asOf, PAD, 100, 24, { color: C.muted }) + 16;
  for (const c of s.chips) {
    const cw = measure(p, c, 22, SANS, 600) + 20;
    ctx.strokeStyle = C.warn; ctx.lineWidth = 1.5; roundRect(ctx, hx, 78, cw, 30, 7); ctx.stroke();
    text(p, c, hx + 10, 100, 22, { color: C.warn, weight: 600 });
    hx += cw + 10;
  }
  if (s.price) text(p, s.price, W - PAD, 70, 46, { font: MONO, weight: 700, align: "right" });

  // The chart with the VIX strip under it; two columns of facts beside them.
  const top = 122, mid = 856, CW = 968;
  drawChart(p, s, PAD, top, CW, 578);
  drawVix(p, s.vix, PAD, top + 590, CW, mid - top - 590);
  const sx = PAD + CW + 14, sw = W - PAD - sx, colW = (sw - 14) / 2;
  const column = (faces: Face[], x: number) => {
    panel(ctx, x, top, colW, mid - top);
    let y = top + 16;
    faces.forEach((f, i) => {
      if (i) { ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 16, y); ctx.lineTo(x + colW - 16, y); ctx.stroke(); y += 12; }
      y = drawFace(p, f, x + 18, y, colW - 36, mid - 6) + 8;
    });
  };
  const [trend, levels, range, expiries, dayodds] = s.side;
  column([trend, levels, expiries].filter(Boolean), sx);
  column([range, dayodds, s.plan].filter(Boolean), sx + colW + 14);

  // One card per weekday.
  const dy = mid + 10, dh = 316, n = Math.max(1, s.days.length), dw = (W - PAD * 2 - 12 * (n - 1)) / n;
  s.days.forEach((f, i) => {
    const x = PAD + i * (dw + 12);
    panel(ctx, x, dy, dw, dh);
    drawFace(p, f, x + 16, dy + 12, dw - 32, dy + dh - 4, { title: 26, row: 22 });
  });
  if (!s.days.length) { panel(ctx, PAD, dy, W - PAD * 2, dh); text(p, s.plan.notRead ?? s.chartNotRead ?? "Not read", PAD + 24, dy + 56, 26, { color: C.warn, maxW: W - PAD * 2 - 48 }); }

  // The ladders, the source line, the mark and the notice.
  let y = dy + dh + 30;
  s.ladders.forEach((l, i) => { text(p, l, PAD, y, 22, { font: MONO, color: i === 0 ? C.up : C.down, maxW: W - PAD * 2 }); y += 28; });
  ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(PAD, H - 46); ctx.lineTo(W - PAD, H - 46); ctx.stroke();
  const mw = text(p, s.mark.toUpperCase(), PAD, H - 16, 26, { font: POSTER, color: C.put });
  const dwid = measure(p, s.disclaimer, 22, SANS, 600);
  text(p, s.disclaimer, W - PAD, H - 16, 22, { color: C.text, weight: 600, align: "right" });
  text(p, s.source, PAD + mw + 18, H - 16, 22, { color: C.muted, maxW: W - PAD * 2 - mw - dwid - 44 });
  return { canvas, texts: p.log, width: canvas.width, height: canvas.height, file: `${s.file}.png` };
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
export interface WeekImageHook { last: { texts: WeekImage["texts"]; width: number; height: number; file: string; canvas: HTMLCanvasElement | null } | null; outcome: ShareOutcome | null; minTextPx: number; scale: number }
declare global { interface Window { __bcWeekImage?: WeekImageHook } }

/** How long the picture waits for the poster face before it is drawn with the fallback. */
export const FONT_WAIT_MS = 1500;

/** The poster face (Anton) for the title and headings: asked for and waited on for a bounded time; never fatal. */
export async function posterFontReady(doc: Document = document, waitMs: number = FONT_WAIT_MS): Promise<boolean> {
  try {
    const fonts = (doc as Document & { fonts?: { load?: (font: string) => Promise<unknown[]> } }).fonts;
    if (!fonts || typeof fonts.load !== "function") return false;
    const loaded = fonts.load('44px "Anton"').then((f) => Array.isArray(f) && f.length > 0, () => false);
    return await Promise.race([loaded, new Promise<boolean>((res) => setTimeout(() => res(false), waitMs))]);
  } catch { return false; }
}

/** Draw and encode, at the spec's scale and, when the context or the PNG comes back empty, once more at 1x. */
export async function renderWeekBoard(s: WeekImageSpec, doc: Document = document): Promise<{ img: WeekImage; blob: Blob; scale: number }> {
  let lastErr: unknown = null;
  for (const scale of s.scale > 1 ? [s.scale, 1] : [1]) {
    let img: WeekImage | null = null;
    try {
      img = drawWeekBoard(s, doc, scale);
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
 * The poster face is waited on for at most FONT_WAIT_MS. The canvas is emptied once the PNG is made, and only its text
 * list and sizes are left on window.__bcWeekImage; `keepCanvas` (the demo edition, for the layout scan) keeps it.
 */
export async function shareWeekBoard(spec: Promise<WeekImageSpec>, show?: (url: string) => void, opts: { keepCanvas?: boolean } = {}): Promise<ShareOutcome> {
  const hook: WeekImageHook = { last: null, outcome: null, minTextPx: 0, scale: 0 };
  window.__bcWeekImage = hook;
  const rendered = spec.then(async (s) => {
    await posterFontReady();
    const r = await renderWeekBoard(s);
    hook.minTextPx = s.minTextPx; hook.scale = r.scale;
    hook.last = { texts: r.img.texts, width: r.img.width, height: r.img.height, file: r.img.file, canvas: opts.keepCanvas ? r.img.canvas : null };
    // The PNG is made: the canvas is not needed again.
    if (!opts.keepCanvas) releaseCanvas(r.img.canvas);
    return r;
  });
  const blob = rendered.then((r) => r.blob);
  // Whichever path runs, a failed render is answered below; it must never surface as an unhandled rejection.
  blob.catch(() => {});
  const done = (o: ShareOutcome): ShareOutcome => { hook.outcome = o; return o; };
  const native = isNativeApp();
  if (!native) {
    try {
      const Item = (window as unknown as { ClipboardItem?: new (items: Record<string, Promise<Blob> | Blob>) => ClipboardItem }).ClipboardItem;
      if (Item && navigator.clipboard && typeof navigator.clipboard.write === "function") {
        await navigator.clipboard.write([new Item({ "image/png": blob })]);
        return done("copied");
      }
    } catch { /* the share sheet next */ }
  }
  let file: string, png: Blob;
  try { const r = await rendered; file = r.img.file; png = r.blob; } catch { return done("failed"); }
  try {
    const f = new File([png], file, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    if (typeof nav.share === "function" && (!nav.canShare || nav.canShare({ files: [f] }))) {
      await nav.share({ files: [f] });
      return done("shared");
    }
  } catch (e) {
    // The person closed the share sheet: the image was ready and nothing else is wanted.
    if ((e as { name?: string } | null)?.name === "AbortError") return done("shared");
  }
  try {
    if (native && show) { show(URL.createObjectURL(png)); return done("shown"); }
    download(png, file);
    return done("saved");
  } catch { return done("failed"); }
}
