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

import type { CardTone, RailBlock, ShareCardSpec, ShareChart, ShareLevel } from "@shared/shareChart";
import { edgeTag, levelLabel } from "@shared/shareChart";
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

/** A cluster of level lines close together on the scale: one pill ("7,500–7,525") with their names. */
interface Cluster { lo: number; hi: number; y: number; names: string[]; ranks: number[]; color: string; rank: number }

function drawChart(p: Pen, c: ShareChart, X: number, Y: number, W: number, H: number, full: boolean): ChartCheck {
  const { ctx } = p;
  panel(ctx, X, Y, W, H);
  // The gutter on the right holds the price scale: grid prices, the level pills and their names.
  const AX = full ? 248 : 232;
  // The legend across the top: what the candles, bands and paths are (the horizon itself labels the projection).
  const legendOf = (short: boolean) => [
    c.candleKind === "15-minute" ? "15-minute candles" : c.candleKind === "daily" ? "Daily candles" : "Weekly candles",
    c.bands.length ? `bands ${c.legend.find((l) => l.startsWith("Option-priced"))?.replace(/^Option-priced /, "").replace(" of the close", short ? ", option-priced" : " of the close, option-priced") ?? ""}` : c.stepBand ? (short ? "band: each expiry's priced move" : "band: each expiry's priced move, one standard deviation") : "",
    c.routes.length ? "paths through model levels, not forecasts" : "",
  ].filter(Boolean).join("  ·  ");
  const room = W - 32;
  const legend = measure(p, legendOf(false), T.small) <= room ? legendOf(false) : legendOf(true);
  text(p, fit(p, legend, T.small, room), X + 16, Y + 22, T.small, { color: C.muted });
  // Why the option-priced bands are not drawn: one muted line under the legend, never on the plot.
  const why = !c.bands.length && c.notes[0] ? c.notes[0] : null;
  if (why) text(p, fit(p, why, T.small, room), X + 16, Y + 39, T.small, { color: C.put });
  const L = X + 14, R = X + W - AX, top = Y + (why ? 50 : 34), B = Y + H - 26;
  const yOf = (v: number) => B - ((v - c.yMin) / (c.yMax - c.yMin)) * (B - top);
  // The data stop short of the plot's right edge so the last box and the path ends are whole; level lines run to it.
  const Rp = R - 34;
  const xOf = (f: number) => L + f * (Rp - L);
  const nx = xOf(c.nowX);

  // Grid: thin horizontal lines at the ticks (their prices go on the scale, below).
  ctx.lineWidth = 1;
  for (const t of c.ticks) { const y = Math.round(yOf(t)) + 0.5; if (y < top - 1 || y > B + 1) continue; ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke(); }
  // The projection area: a faint ground right of now.
  const g = ctx.createLinearGradient(nx, 0, R, 0); g.addColorStop(0, "rgba(96,165,250,0.05)"); g.addColorStop(1, "rgba(96,165,250,0.015)");
  ctx.fillStyle = g; ctx.fillRect(nx, top, R - nx, B - top);

  // Bands, widest first, one hue in rising opacity, widening with the square root of trading time.
  const alpha: Record<string, number> = { "0.9": 0.07, "0.75": 0.09, "0.5": 0.13 };
  for (const b of c.bands) {
    ctx.fillStyle = `rgba(${C.band},${alpha[String(b.coverage)] ?? 0.1})`;
    ctx.beginPath();
    b.pts.forEach((q, k) => (k ? ctx.lineTo(xOf(q.x), yOf(q.hi)) : ctx.moveTo(xOf(q.x), yOf(q.hi))));
    for (const q of b.pts.slice().reverse()) ctx.lineTo(xOf(q.x), yOf(q.lo));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(${C.band},${b.coverage === 0.9 ? 0.45 : 0.22})`; ctx.lineWidth = 1;
    for (const edge of ["hi", "lo"] as const) { ctx.beginPath(); b.pts.forEach((q, k) => (k ? ctx.lineTo(xOf(q.x), yOf(q[edge])) : ctx.moveTo(xOf(q.x), yOf(q[edge])))); ctx.stroke(); }
  }
  // Without option-priced bands: the steps' own priced moves joined from the price, one quiet band.
  if (c.stepBand && c.stepBand.length > 1) {
    ctx.fillStyle = `rgba(${C.band},0.1)`; ctx.beginPath();
    c.stepBand.forEach((q, k) => (k ? ctx.lineTo(xOf(q.x), yOf(q.hi)) : ctx.moveTo(xOf(q.x), yOf(q.hi))));
    for (const q of c.stepBand.slice().reverse()) ctx.lineTo(xOf(q.x), yOf(q.lo));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(${C.band},0.4)`; ctx.lineWidth = 1;
    for (const edge of ["hi", "lo"] as const) { ctx.beginPath(); c.stepBand.forEach((q, k) => (k ? ctx.lineTo(xOf(q.x), yOf(q[edge])) : ctx.moveTo(xOf(q.x), yOf(q[edge])))); ctx.stroke(); }
  }
  // Each step's priced range as a range tick (review of #382: thin, never a block): a hairline over one standard
  // deviation with caps, and a short heavier stroke over its middle half.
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
  const dash = (s: ShareLevel["style"]) => (s === "dashed" ? [6, 4] : s === "dotted" ? [1.5, 3.5] : []);
  for (const l of c.levels) {
    const y = Math.round(yOf(l.price)) + 0.5;
    ctx.strokeStyle = levelColor(l); ctx.globalAlpha = l.style === "solid" ? 0.8 : 0.6; ctx.lineWidth = l.style === "solid" ? 1.2 : 1; ctx.setLineDash(dash(l.style));
    ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    levelLines.push({ name: l.name, x2: R });
  }

  // Real candles: up in a calm green with a light fill, down in red filled, each wick in its own colour.
  const slotPx = c.slot * (Rp - L);
  for (const k of c.candles) {
    const x = xOf(k.x), bw = Math.max(1.5, Math.min(11, slotPx * 0.64)), up = k.c >= k.o;
    const col = up ? C.candleUp : C.candleDown;
    ctx.strokeStyle = col; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, yOf(k.h)); ctx.lineTo(x, yOf(k.l)); ctx.stroke();
    const yT = yOf(Math.max(k.o, k.c)), h = Math.max(1.2, Math.abs(yOf(k.o) - yOf(k.c)));
    if (up) { ctx.fillStyle = "rgba(52,211,153,0.22)"; ctx.fillRect(x - bw / 2, yT, bw, h); ctx.strokeRect(x - bw / 2, yT, bw, h); }
    else { ctx.fillStyle = col; ctx.fillRect(x - bw / 2, yT, bw, h); }
  }

  // The paths through the model's levels: three dash styles, an arrowhead and a short end tag inside the plot (so they
  // never meet the level pills on the scale).
  const ROUTE: Record<string, { dash: number[]; w: number; color: string; word: string }> = {
    bull: { dash: [], w: 1.8, color: "rgba(242,244,248,0.92)", word: "Upper" },
    base: { dash: [7, 5], w: 1.5, color: "rgba(242,244,248,0.75)", word: "Base" },
    bear: { dash: [1.5, 4], w: 2, color: "rgba(242,244,248,0.92)", word: "Lower" },
  };
  const tags: Array<{ x: number; y: number; t: string; color: string; want: number }> = [];
  for (const r of c.routes) {
    const st = ROUTE[r.kind] ?? ROUTE.base;
    ctx.strokeStyle = st.color; ctx.lineWidth = st.w; ctx.setLineDash(st.dash); ctx.lineCap = "round";
    ctx.beginPath(); r.pts.forEach((q, k) => (k ? ctx.lineTo(xOf(q.x), yOf(q.price)) : ctx.moveTo(xOf(q.x), yOf(q.price)))); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = "butt";
    const a = r.pts[r.pts.length - 2], z = r.pts[r.pts.length - 1];
    const ang = Math.atan2(yOf(z.price) - yOf(a.price), xOf(z.x) - xOf(a.x));
    ctx.fillStyle = st.color; ctx.beginPath();
    ctx.moveTo(xOf(z.x), yOf(z.price)); ctx.lineTo(xOf(z.x) - 8 * Math.cos(ang - 0.4), yOf(z.price) - 8 * Math.sin(ang - 0.4)); ctx.lineTo(xOf(z.x) - 8 * Math.cos(ang + 0.4), yOf(z.price) - 8 * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fill();
    if (r.kind !== "base") tags.push({ x: xOf(z.x) - 10, y: yOf(z.price) + (r.kind === "bull" ? -8 : 16), t: `${st.word} ${px(r.end)}`, color: C.text, want: yOf(z.price) + (r.kind === "bull" ? -8 : 16) });
  }
  // Each band named once at its end, on its upper edge (the prices are in the rail's range block).
  for (const b of c.bands) { const q = b.pts[b.pts.length - 1]; tags.push({ x: xOf(q.x) - 10, y: yOf(q.hi) + 13, t: `${Math.round(b.coverage * 100)}%`, color: "#aab3c2", want: yOf(q.hi) + 13 }); }
  // Tags kept apart, the paths' first; one that cannot fit is left out.
  const keptTags: typeof tags = [];
  for (const t of tags) {
    let y = Math.max(top + 14, Math.min(B - 4, t.y));
    for (let n = 0; n < 6 && keptTags.some((q) => Math.abs(q.y - y) < 14 && Math.abs(q.x - t.x) < 90); n++) y += t.want < (top + B) / 2 ? -14 : 14;
    if (y < top + 12 || y > B - 2 || keptTags.some((q) => Math.abs(q.y - y) < 14 && Math.abs(q.x - t.x) < 90)) continue;
    keptTags.push({ ...t, y });
  }
  for (const t of keptTags) { const w = measure(p, t.t, T.small, 600) + 8; ctx.fillStyle = "rgba(13,17,23,0.78)"; ctx.fillRect(t.x - w + 4, t.y - 11, w, 15); text(p, t.t, t.x, t.y, T.small, { color: t.color, align: "right", weight: 600 }); }

  // The price now: dotted across, and the "now" line between history and projection, the horizon named at its top.
  const ys = yOf(c.spot);
  ctx.strokeStyle = C.now; ctx.globalAlpha = 0.85; ctx.lineWidth = 1; ctx.setLineDash([1.5, 3]);
  ctx.beginPath(); ctx.moveTo(L, ys); ctx.lineTo(R, ys); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(nx, top); ctx.lineTo(nx, B); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = C.now; ctx.beginPath(); ctx.arc(nx, ys, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(nx, ys, 6, 0, Math.PI * 2); ctx.stroke();
  // The projection's name at the top of its area (review of #382: "3 months to ...", the view's own horizon).
  { const t = fit(p, c.title, T.small, R - nx - 16, 600); const w = measure(p, t, T.small, 600) + 10; ctx.fillStyle = "rgba(13,17,23,0.85)"; ctx.fillRect(nx + 6, top + 2, w, 17); text(p, t, nx + 11, top + 15, T.small, { color: "#c7d2fe", weight: 600 }); }

  // Levels too far out to draw: a tag at the plot's top or bottom edge with an arrow (review of #382).
  const ups = c.offScale.filter((l) => l.price > c.yMax).sort((a, b) => a.price - b.price);
  const dns = c.offScale.filter((l) => l.price < c.yMin).sort((a, b) => b.price - a.price);
  // At the plot's left, clear of the bands and their tags on the right.
  const edgeAt = (ls: ShareLevel[], y0: number, step: number, arrow: string) => ls.slice(0, 2).forEach((l, k) => {
    const t = `${arrow} ${edgeTag(l)}`, w = measure(p, t, T.small, 600) + 12, y = y0 + k * step;
    ctx.fillStyle = "rgba(13,17,23,0.92)"; rr(ctx, L + 4, y - 12, w, 17, 8); ctx.fill(); ctx.strokeStyle = levelColor(l); ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
    text(p, t, L + 10, y, T.small, { color: levelColor(l), weight: 600 });
  });
  edgeAt(ups, top + 16, 20, "↑"); edgeAt(dns, B - 8, -20, "↓");

  // The scale: level lines close together share one pill ("7,500–7,525" with both names), the price now in white,
  // and the grid's prices in muted text where no pill sits.
  // The hold line, ceiling and floor first, then the levels the step cards name (their chop edges), the walls, max pain.
  const rankOf = (l: ShareLevel) => (l.tone === "hold" ? 0 : l.style === "solid" && /^(Ceiling|Floor)$/.test(l.name) ? 1 : l.card ? 1.5 : l.tone === "call" || l.tone === "put" ? 2 : l.tone === "pain" ? 3 : l.style === "solid" ? 4 : 5);
  const RH = 18, GAP = 3;
  const sorted = c.levels.map((l) => ({ l, y: yOf(l.price) })).sort((a, b) => a.y - b.y);
  const clusters: Cluster[] = [];
  for (const q of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && q.y - last.y < RH + GAP && last.names.length < 5) {
      last.names.push(q.l.name); last.ranks.push(rankOf(q.l)); last.lo = Math.min(last.lo, q.l.price); last.hi = Math.max(last.hi, q.l.price);
      const r = rankOf(q.l); if (r < last.rank) { last.rank = r; last.color = levelColor(q.l); }
      last.y = (yOf(last.lo) + yOf(last.hi)) / 2;
    } else clusters.push({ lo: q.l.price, hi: q.l.price, y: q.y, names: [q.l.name], ranks: [rankOf(q.l)], color: levelColor(q.l), rank: rankOf(q.l) });
  }
  // At most as many pills as fit the plot's height; the least telling are left as lines only.
  const maxRows = Math.max(3, Math.floor((B - top) / (RH + GAP)) - 1);
  const keep = clusters.slice().sort((a, b) => a.rank - b.rank).slice(0, maxRows);
  type Row = { id: string; y: number; price: string; name: string; name2: string; kind: "now" | "level"; color: string };
  // A cluster's names, most telling first (the expiry's date left to the rail's walls block when there are several):
  // as many as fit on the line beside the pill, the rest on a second line under it, then "+n more" (review of #382:
  // nearby levels share one tag, "7,500–7,525: max pain, floor").
  const namesOf = (cl: Cluster, room: number): [string, string] => {
    const order = cl.names.map((n, k) => ({ n, r: cl.ranks[k], k })).sort((a, b) => a.r - b.r || a.k - b.k).map((x) => x.n);
    // Two expiries' walls at nearby prices read as one name once their dates are left out.
    const ns = [...new Set(order.length > 1 ? order.map((n) => n.replace(/ [A-Z][a-z]{2} \d{1,2}, \d{4}$/, "")) : order)].map((n, j) => (j && !/^(Day|Week|Month) /.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n));
    const take = (from: number, w: number, last: boolean): [string, number] => {
      let k = from, line = "";
      while (k < ns.length) {
        const next = line ? `${line}, ${ns[k]}` : ns[k];
        const tail = last && k + 1 < ns.length ? ` +${ns.length - k - 1} more` : "";
        if (measure(p, next + tail, T.small) > w && line) break;
        line = next; k++;
      }
      if (last && k < ns.length) line += ` +${ns.length - k} more`;
      return [line, k];
    };
    const [l1, k1] = take(0, room, false);
    if (k1 >= ns.length) return [l1, ""];
    const [l2] = take(k1, room + 60, true);
    return [`${l1},`, l2];
  };
  const rows: Row[] = [
    { id: "now", y: ys, price: px(c.spot), name: "Now", name2: "", kind: "now" as const, color: C.now },
    ...keep.map((cl, k) => {
      const price = Math.round(cl.hi) - Math.round(cl.lo) >= 1 ? `${px(cl.lo)}–${px(cl.hi)}` : px(cl.lo);
      const [name, name2] = namesOf(cl, X + W - 10 - (R + 7 + measure(p, price, T.small, 600) + 18));
      return { id: `c${k}`, y: cl.y, price, name, name2, kind: "level" as const, color: cl.color };
    }),
  ].filter((r) => r.y >= top - 2 && r.y <= B + 2);
  const hOf = (r: Row) => (r.name2 ? RH + 14 : RH);
  const placed = new Map(layoutLabels(rows.map((r) => ({ id: r.id, y: r.y, h: hOf(r) })), top, B, GAP).map((q) => [q.id, q]));
  const labels: ChartCheck["labels"] = [];
  const pillYs: number[] = [];
  for (const r of rows) {
    const q = placed.get(r.id); if (!q) continue;
    // The pill sits at the top of its block; a second line of names under it.
    const ly = q.labelY - (hOf(r) - RH) / 2;
    pillYs.push(ly); if (r.name2) pillYs.push(ly + 14);
    if (Math.abs(ly - r.y) > 1) { ctx.strokeStyle = r.color; ctx.globalAlpha = 0.5; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(R, r.y); ctx.lineTo(R + 6, ly); ctx.stroke(); ctx.globalAlpha = 1; }
    const pw = measure(p, r.price, T.small, 600) + 12, x0 = R + 7;
    ctx.fillStyle = r.color; ctx.globalAlpha = r.kind === "now" ? 1 : 0.94; rr(ctx, x0, ly - RH / 2, pw, RH, 5); ctx.fill(); ctx.globalAlpha = 1;
    text(p, r.price, x0 + 6, ly + 4, T.small, { weight: 600, color: "#0b0e13" });
    const nameW = X + W - 10 - (x0 + pw + 6);
    const nm = fit(p, measure(p, r.name, T.small) <= nameW ? r.name : r.name.replace(/ [A-Z][a-z]{2} \d{1,2}, \d{4}$/, ""), T.small, nameW);
    text(p, nm, x0 + pw + 6, ly + 4, T.small, { color: r.kind === "now" ? C.text : "#aeb6c4", weight: r.kind === "now" ? 600 : 400 });
    let w = pw + 6 + measure(p, nm, T.small);
    if (r.name2) { const n2 = fit(p, r.name2, T.small, X + W - 10 - (x0 + 6)); text(p, n2, x0 + 6, ly + 18, T.small, { color: "#8f98a8" }); w = Math.max(w, 6 + measure(p, n2, T.small)); }
    labels.push({ x: x0, y: ly - RH / 2, w, h: hOf(r), text: `${r.price} ${nm}${r.name2 ? ` ${r.name2}` : ""}` });
  }
  for (const t of c.ticks) {
    const y = yOf(t);
    if (y < top + 6 || y > B - 2 || pillYs.some((v) => Math.abs(v - y) < RH)) continue;
    text(p, px(t), R + 10, y + 4, T.small, { color: C.faint });
  }

  // The time axis: Eastern dates (and, for 15-minute candles, the date where each session starts and every second
  // hour), spaced left to right; the projection's own dates in white.
  const nowW = measure(p, "Now", T.small, 600) + 16;
  const used: Array<{ l: number; r: number }> = [{ l: nx - nowW / 2, r: nx + nowW / 2 }];
  const put = (t: { x: number; text: string; future: boolean }) => {
    const w = measure(p, t.text, T.small) + 16, x = Math.max(xOf(t.x), L + w / 2 - 8);
    const box = { l: x - w / 2, r: x + w / 2 };
    if (box.r > R + 40 || used.some((q) => box.l < q.r && box.r > q.l)) return;
    used.push(box);
    text(p, t.text, x, B + 18, T.small, { color: t.future ? C.text : C.muted, align: "center", weight: t.future ? 600 : 400 });
  };
  const fut = c.times.filter((t) => t.future);
  for (const t of [...fut.slice(-1), ...fut.slice(0, -1)]) put(t);
  const past = c.times.filter((t) => !t.future);
  // Session starts first, then the rest left to right.
  const isDate = (t: { text: string }) => /^[A-Z][a-z]{2} \d{1,2}$/.test(t.text);
  if (c.candleKind === "15-minute") { for (const t of past.filter(isDate)) put(t); for (const t of past.filter((t) => !isDate(t))) put(t); }
  else for (const t of past) put(t);
  text(p, "Now", nx, B + 18, T.small, { color: C.now, weight: 600, align: "center" });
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
  const W = s.width, H = s.height, P = 28;
  const full = s.format === "full";
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  // A faint glow behind the headline.
  const glow = ctx.createRadialGradient(W * 0.2, 0, 10, W * 0.2, 0, W * 0.55); glow.addColorStop(0, "rgba(96,165,250,0.07)"); glow.addColorStop(1, "rgba(96,165,250,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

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
  if (s.chart) check = drawChart(p, s.chart, P, bodyTop, chartW, bodyBot - bodyTop, full);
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
        if (l.kind === "chop") { ctx.fillStyle = "rgba(252,211,77,0.08)"; rr(ctx, x0 + 6, yy + 3, cw - 12, ROW, 6); ctx.fill(); }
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
