// Draws a ShareCard (shared/shareCard.ts) as a picture and puts it on the clipboard or saves it.
//
// The picture is drawn from the card's data on a canvas, not captured from the page: a capture stops at the
// edge of a scrolling box, and the point is the whole ladder in one image. No library is involved.
// Dark on purpose in both themes: it is made for a chat window.

import type { ShareCard, ShareCell, ShareTone } from "@shared/shareCard";

const C = {
  bg: "#0b0f17", panel: "#121826", line: "#1f2937", text: "#e8ebf1", muted: "#8a93a5", faint: "#5d6678",
  up: "#34d399", down: "#fb7185", warn: "#fbbf24", accentA: "#2563eb", accentB: "#e11d48",
};
const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const toneColor = (t: ShareTone | undefined) => (t === "up" ? C.up : t === "down" ? C.down : t === "warn" ? C.warn : C.text);

const PAD = 28, COL0 = 86, COL = 104, TAGS_MIN = 60, ROW = 24, HEAD = 44, PRICE_ROW = 22, FACT_H = 60, MIN_W = 780;

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxW) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function cellFill(c: ShareCell): string | null {
  if (!c.fill || c.depth == null) return null;
  const alpha = c.depth === 0 ? 0 : 0.14 + 0.5 * Math.sqrt(Math.min(1, c.depth));
  if (alpha === 0) return null;
  return c.fill === "pos" ? `rgba(37,99,235,${alpha.toFixed(2)})` : `rgba(225,29,72,${alpha.toFixed(2)})`;
}

/** The picture, at twice the layout size so it stays sharp when a chat app scales it. */
export function drawShareCard(card: ShareCard, doc: Document = document): HTMLCanvasElement {
  const nData = Math.max(0, card.head.length - 1);
  const canvas = doc.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  // The tags column is as wide as the longest set of tags on one row, so none runs off the edge.
  ctx.font = `600 10px ${SANS}`;
  let TAGS = TAGS_MIN;
  for (const r of card.rows) {
    if (r.kind !== "row" || !r.tags.length) continue;
    TAGS = Math.max(TAGS, 8 + r.tags.reduce((w, t) => w + ctx.measureText(t.text).width + 12 + 5, 0) + 4);
  }
  if (card.tagsHead) { ctx.font = `600 12px ${SANS}`; TAGS = Math.max(TAGS, 8 + ctx.measureText(card.tagsHead).width + 8); }
  const W = Math.max(MIN_W, Math.ceil(PAD * 2 + COL0 + nData * COL + TAGS));
  const inner = W - PAD * 2;
  // Measure the wrapped notes before the height is known.
  ctx.font = `12px ${SANS}`;
  const noteLines = card.notes.map((n) => wrap(ctx, n, inner - 14));
  const notesH = noteLines.reduce((h, l) => h + l.length * 17 + 7, 0);
  // A card with no columns has no table: its content is the lead sentence and the notes.
  const hasTable = card.head.length > 0;
  const tableH = hasTable ? HEAD + card.rows.reduce((h, r) => h + (r.kind === "price" ? PRICE_ROW : ROW), 0) + 14 + 26 + 10 : 0;
  ctx.font = `600 16px ${SANS}`;
  const leadLines = card.lead ? wrap(ctx, card.lead, inner) : [];
  const leadH = leadLines.length ? leadLines.length * 23 + 12 : 0;
  const headerH = 96 + (card.warning ? 26 : 0);
  const H = PAD + headerH + FACT_H + 18 + leadH + tableH + notesH + 30 + PAD - 8;
  // Twice the size, unless that would be a very large image.
  const scale = W * H * 4 > 24_000_000 ? 1.5 : 2;
  canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
  ctx.scale(scale, scale);
  ctx.textBaseline = "middle";

  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const bar = ctx.createLinearGradient(0, 0, W, 0);
  bar.addColorStop(0, C.accentA); bar.addColorStop(1, C.accentB);
  ctx.fillStyle = bar; ctx.fillRect(0, 0, W, 4);

  // Header.
  let y = PAD + 6;
  ctx.fillStyle = C.faint; ctx.font = `600 10px ${SANS}`; ctx.textAlign = "left";
  ctx.fillText(card.brand.toUpperCase().split("").join(" "), PAD, y);
  y += 34;
  ctx.fillStyle = C.text; ctx.font = `700 32px ${SANS}`;
  ctx.fillText(card.symbol, PAD, y);
  const symW = ctx.measureText(card.symbol).width;
  ctx.fillStyle = C.muted; ctx.font = `500 16px ${SANS}`;
  ctx.fillText(card.title, PAD + symW + 12, y + 4);
  ctx.textAlign = "right";
  ctx.fillStyle = C.text; ctx.font = `700 30px ${MONO}`;
  ctx.fillText(card.headline, W - PAD, y);
  const priceW = ctx.measureText(card.headline).width;
  ctx.fillStyle = C.muted; ctx.font = `500 12px ${SANS}`;
  ctx.fillText("price", W - PAD - priceW - 10, y + 5);
  ctx.textAlign = "left";
  y += 32;
  ctx.fillStyle = C.muted; ctx.font = `13px ${SANS}`;
  ctx.fillText(card.subtitle, PAD, y);
  if (card.warning) {
    y += 26;
    ctx.font = `600 12px ${SANS}`;
    const w = ctx.measureText(card.warning).width + 20;
    ctx.fillStyle = "rgba(251,191,36,0.12)"; roundRect(ctx, PAD, y - 11, w, 22, 6); ctx.fill();
    ctx.strokeStyle = "rgba(251,191,36,0.5)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = C.warn; ctx.fillText(card.warning, PAD + 10, y);
  }
  y = PAD + headerH;

  // Facts.
  const gap = 10, fw = (inner - gap * (card.facts.length - 1)) / Math.max(1, card.facts.length);
  card.facts.forEach((f, i) => {
    const x = PAD + i * (fw + gap);
    ctx.fillStyle = C.panel; roundRect(ctx, x, y, fw, FACT_H, 8); ctx.fill();
    ctx.fillStyle = toneColor(f.tone); ctx.fillRect(x, y + 10, 3, FACT_H - 20);
    ctx.fillStyle = C.muted; ctx.font = `600 10px ${SANS}`;
    ctx.fillText(f.label.toUpperCase(), x + 14, y + 19);
    ctx.fillStyle = f.tone === "plain" ? C.text : toneColor(f.tone); ctx.font = `700 18px ${MONO}`;
    ctx.fillText(f.value, x + 14, y + 41, fw - 22);
  });
  y += FACT_H + 18;

  // Lead sentence.
  if (leadLines.length) {
    ctx.textAlign = "left"; ctx.fillStyle = C.text; ctx.font = `600 16px ${SANS}`;
    for (const l of leadLines) { ctx.fillText(l, PAD, y + 10); y += 23; }
    y += 12;
  }

  if (hasTable) {
  // Table head.
  const colX = (i: number) => PAD + (i === 0 ? 0 : COL0 + (i - 1) * COL);
  const colW = (i: number) => (i === 0 ? COL0 : COL);
  ctx.fillStyle = C.panel; roundRect(ctx, PAD, y, inner, HEAD, 8); ctx.fill();
  card.head.forEach((h, i) => {
    const cx = i === 0 ? colX(i) + 12 : colX(i) + colW(i) / 2;
    ctx.textAlign = i === 0 ? "left" : "center";
    if (h.over) { ctx.fillStyle = toneColor(h.overTone); ctx.font = `11px ${MONO}`; ctx.fillText(h.over, cx, y + 14); }
    ctx.fillStyle = i === 0 ? C.muted : C.text; ctx.font = `600 13px ${i === 0 ? SANS : MONO}`;
    ctx.fillText(h.text, cx, y + (h.over ? 31 : HEAD / 2));
  });
  if (card.tagsHead) { ctx.textAlign = "left"; ctx.fillStyle = C.muted; ctx.font = `600 12px ${SANS}`; ctx.fillText(card.tagsHead, PAD + COL0 + nData * COL + 8, y + HEAD / 2); }
  y += HEAD;

  // Rows.
  for (const r of card.rows) {
    if (r.kind === "price") {
      const mid = y + PRICE_ROW / 2;
      ctx.font = `700 11px ${MONO}`; ctx.textAlign = "left";
      const w = ctx.measureText(r.text).width + 14;
      ctx.strokeStyle = "rgba(232,235,241,0.75)"; ctx.lineWidth = 1; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(PAD + w + 6, mid); ctx.lineTo(W - PAD, mid); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = C.text; roundRect(ctx, PAD, mid - 9, w, 18, 4); ctx.fill();
      ctx.fillStyle = C.bg; ctx.fillText(r.text, PAD + 7, mid + 0.5);
      y += PRICE_ROW;
      continue;
    }
    const mid = y + ROW / 2;
    r.cells.forEach((c, i) => {
      const x = colX(i), w = colW(i), last = i === r.cells.length - 1;
      if (i > 0 && !last) {
        const fill = cellFill(c);
        ctx.fillStyle = fill ?? "rgba(255,255,255,0.025)";
        ctx.fillRect(x + 1, y + 1, w - 2, ROW - 2);
        if (c.outline) { ctx.strokeStyle = "rgba(232,235,241,0.8)"; ctx.lineWidth = 1; ctx.strokeRect(x + 1.5, y + 1.5, w - 3, ROW - 3); }
      }
      ctx.textAlign = i === 0 ? "left" : "center";
      ctx.font = `${c.bold ? "700 " : ""}12px ${MONO}`;
      ctx.fillStyle = last ? (c.fill === "pos" ? "#7fb0ff" : c.fill === "neg" ? C.down : C.muted) : c.muted ? C.muted : C.text;
      ctx.fillText(c.text, i === 0 ? x + 12 : x + w / 2, mid + 0.5);
    });
    let tx = PAD + COL0 + nData * COL + 8;
    ctx.textAlign = "left"; ctx.font = `600 10px ${SANS}`;
    for (const t of r.tags) {
      const w = ctx.measureText(t.text).width + 12;
      ctx.strokeStyle = toneColor(t.tone); ctx.lineWidth = 1; roundRect(ctx, tx, mid - 8, w, 16, 4); ctx.stroke();
      ctx.fillStyle = toneColor(t.tone); ctx.fillText(t.text, tx + 6, mid + 0.5);
      tx += w + 5;
    }
    y += ROW;
  }
  y += 14;

  // Legend.
  let lx = PAD; const ly = y + 13;
  ctx.font = `12px ${SANS}`; ctx.textAlign = "left";
  for (const l of card.legend) {
    if (l.swatch === "pos" || l.swatch === "neg") { ctx.fillStyle = l.swatch === "pos" ? "rgba(37,99,235,0.6)" : "rgba(225,29,72,0.6)"; ctx.fillRect(lx, ly - 5, 16, 10); }
    else if (l.swatch === "outline") { ctx.strokeStyle = "rgba(232,235,241,0.8)"; ctx.lineWidth = 1; ctx.strokeRect(lx + 0.5, ly - 4.5, 15, 9); }
    else { ctx.strokeStyle = "rgba(232,235,241,0.75)"; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 16, ly); ctx.stroke(); ctx.setLineDash([]); }
    ctx.fillStyle = C.muted; ctx.fillText(l.text, lx + 22, ly);
    lx += 22 + ctx.measureText(l.text).width + 20;
  }
  ctx.fillStyle = C.faint; ctx.textAlign = "right"; ctx.fillText(card.legendNote, W - PAD, ly);
  y += 26 + 10;

  }

  // Notes.
  ctx.textAlign = "left"; ctx.font = `12px ${SANS}`;
  for (const lines of noteLines) {
    ctx.fillStyle = C.faint; ctx.fillRect(PAD, y + 3, 2, lines.length * 17 - 6);
    ctx.fillStyle = C.muted;
    for (const l of lines) { ctx.fillText(l, PAD + 12, y + 8); y += 17; }
    y += 7;
  }
  // Footer.
  ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(PAD, y + 4); ctx.lineTo(W - PAD, y + 4); ctx.stroke();
  ctx.fillStyle = C.faint; ctx.font = `600 11px ${SANS}`;
  ctx.fillText(card.brand, PAD, y + 20);
  ctx.textAlign = "right"; ctx.font = `11px ${SANS}`;
  ctx.fillText("Read-only research. Not advice, not an order.", W - PAD, y + 20);
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("no image"))), "image/png"));

export function saveShareCard(card: ShareCard): Promise<void> {
  return toBlob(drawShareCard(card)).then((blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${card.file}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
}

/**
 * Puts the picture on the clipboard. "saved" when the browser has no image clipboard (the file is downloaded
 * instead); "failed" when neither worked. The blob is handed to the clipboard as a promise, which is what
 * Safari requires inside a click.
 */
export async function copyShareCard(card: ShareCard): Promise<"copied" | "saved" | "failed"> {
  try {
    const canvas = drawShareCard(card);
    const Item = (window as unknown as { ClipboardItem?: new (items: Record<string, Promise<Blob> | Blob>) => ClipboardItem }).ClipboardItem;
    if (Item && navigator.clipboard && typeof navigator.clipboard.write === "function") {
      await navigator.clipboard.write([new Item({ "image/png": toBlob(canvas) })]);
      return "copied";
    }
  } catch { /* fall through to the file */ }
  try { await saveShareCard(card); return "saved"; } catch { return "failed"; }
}
