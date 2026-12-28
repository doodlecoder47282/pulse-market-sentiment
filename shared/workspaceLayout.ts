// shared/workspaceLayout.ts
//
// The Workspace layout engine (docs/HMDI_FRAMEWORK.md section 5): pure functions on grid units, so the same
// input always gives the same layout and every edge is pinned by tests (tests/quant/workspace-layout.test.ts).
// No library: the board draws these rectangles on CSS grid and moves them with pointer and key events.
//
//   - Screen classes: phone (under 600 px, 1 column), tablet (600 to 1023, 6), desktop (1024 to 1919, 12),
//     wide (1920 and up, 24).
//   - A rectangle is { x, y, w, h } in columns and rows. Rows are ROW_PX tall (or stretched to fit the screen
//     height on desktop and wide, fitRowPx), with GAP_PX between cells.
//   - Moving or resizing a panel snaps to the grid and never goes under the panel's minimum size or past the last
//     column. A panel it lands on swaps into the place the moved panel left, or goes to the free spot nearest its
//     own place, or is pushed straight down: whichever has the smallest largest single move, and swap and nearest
//     only when no panel moves more rows than its own height plus the moved one's. Panels never overlap. Nothing is pulled up on its own: gaps stay until the user
//     runs Auto-arrange (owner review 2026-12-20, R-W7: "dragging one panel sends another to the bottom").
//   - A new panel goes into the first free spot near the top (within a screen of rows, then two), at its default size
//     or, if only a smaller hole is free there, at the largest size down to a usable size that fits; failing that it
//     goes on top and the board moves down under it, whole (placeNew).
//   - Auto-arrange packs panels by priority, then reading order, then id, first fit from the top left.
//   - A class with no saved arrangement is built from the nearest larger saved class (then the nearest smaller),
//     keeping that class's reading order. Saved positions are never overwritten; a panel missing from a saved
//     class is placed in the first free spot after the others.

export type ScreenClass = "phone" | "tablet" | "desktop" | "wide";
export const SCREEN_CLASSES: readonly ScreenClass[] = ["phone", "tablet", "desktop", "wide"];
export const CLASS_COLS: Readonly<Record<ScreenClass, number>> = { phone: 1, tablet: 6, desktop: 12, wide: 24 };
/** The narrowest width (CSS px) of each class. */
export const CLASS_MIN_PX: Readonly<Record<ScreenClass, number>> = { phone: 0, tablet: 600, desktop: 1024, wide: 1920 };
export const ROW_PX = 40;
export const GAP_PX = 12;
/** Fit to screen height never squeezes a row under this, and uses this narrower gap so more rows fit. */
export const FIT_MIN_ROW_PX = 12;
export const FIT_GAP_PX = 6;
/** The tallest a rectangle may be, and the lowest row it may start on (a sanity bound for saved bodies). */
export const MAX_H = 120;
/** 40 panels (the most a board holds) of MAX_H rows stacked one under another end at 4,800 rows: every arrangement
 *  the engine makes stays inside it (a drop is never lower than the bottom of the others, and a push lands a panel
 *  right under another), so a board the engine made is never refused by the server's body check. */
export const MAX_Y = 40 * MAX_H;

export interface Size { w: number; h: number }
export interface Rect extends Size { x: number; y: number }
export interface Item extends Rect { id: string }
export type ClassSizes = Readonly<Record<ScreenClass, Size>>;

export function classForWidth(px: number): ScreenClass {
  if (!(px >= CLASS_MIN_PX.tablet)) return "phone";
  if (px < CLASS_MIN_PX.desktop) return "tablet";
  if (px < CLASS_MIN_PX.wide) return "desktop";
  return "wide";
}

const int = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));

/** The rectangle kept on the grid: whole units, at least `min`, no wider than the grid, inside its columns. */
export function clampRect(r: Rect, min: Size, cols: number): Rect {
  const minW = int(min.w, 1, cols);
  const w = int(r.w, minW, cols);
  const h = int(r.h, Math.max(1, int(min.h, 1, MAX_H)), MAX_H);
  return { x: int(r.x, 0, cols - w), y: int(r.y, 0, MAX_Y), w, h };
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Reading order: top to bottom, then left to right, then id (so ties never depend on input order). */
export function readingOrder<T extends Item>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function anyOverlap(items: readonly Item[]): boolean {
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (overlaps(items[i], items[j])) return true;
  return false;
}

/** The rows the arrangement takes (the bottom edge of its lowest panel). */
export function totalRows(items: readonly Rect[]): number {
  return items.reduce((m, r) => Math.max(m, r.y + r.h), 0);
}

// Push every item that overlaps `moved` to just under it, then do the same for each item pushed. Items only ever
// move down, so this ends. `fixed` items (the one being placed) are never moved.
function pushFrom(out: Item[], moved: Item, fixed: Set<string>): void {
  for (const o of readingOrder(out)) {
    if (o.id === moved.id || fixed.has(o.id) || !overlaps(o, moved)) continue;
    o.y = moved.y + moved.h;
    pushFrom(out, o, fixed);
  }
}

/** The free spot for `size` nearest `from` (cells moved across plus down), from the top row to one under the bottom
 *  of `occupied`; ties go to the higher spot, then the one further left. The row under the bottom is always free. */
export function nearestFree(occupied: readonly Rect[], size: Size, cols: number, from: { x: number; y: number }): { x: number; y: number } {
  const w = int(size.w, 1, cols), h = Math.max(1, Math.round(size.h));
  const bottom = totalRows(occupied);
  let best: { x: number; y: number } | null = null, bestD = Infinity;
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x + w <= cols; x++) {
      const d = Math.abs(x - from.x) + Math.abs(y - from.y);
      if (d >= bestD) continue;
      const r = { x, y, w, h };
      if (!occupied.some((o) => overlaps(o, r))) { best = { x, y }; bestD = d; }
    }
  }
  return best ?? { x: int(from.x, 0, cols - w), y: bottom };
}

/** How far one panel moved: rows down, plus half the columns across (a step aside keeps the board's length), plus
 *  the columns it was narrowed by. */
const moveOf = (a: Rect, b: Rect) => Math.abs(a.x - b.x) / 2 + Math.abs(a.y - b.y) + Math.abs(a.w - b.w);

/** The largest single move and the sum of moves over the board, leaving out `skip` (the panel the user moved). */
function moveScore(before: readonly Item[], after: readonly Item[], skip: string): { max: number; sum: number } {
  const was = new Map(before.map((i) => [i.id, i]));
  let max = 0, sum = 0;
  for (const a of after) {
    const b = was.get(a.id);
    if (!b || a.id === skip) continue;
    const d = moveOf(a, b);
    max = Math.max(max, d); sum += d;
  }
  return { max, sum };
}

/** True when no panel but `skip` moved more rows than its own height plus `extra` (the moved panel's height). */
export function withinReach(before: readonly Item[], after: readonly Item[], skip: string, extra: number): boolean {
  const was = new Map(before.map((i) => [i.id, i]));
  return after.every((a) => { const b = was.get(a.id); return !b || a.id === skip || Math.abs(a.y - b.y) <= b.h + extra; });
}

const onGrid = (items: readonly Item[], cols: number) => items.every((i) => i.x >= 0 && i.x + i.w <= cols && i.y >= 0 && i.y <= MAX_Y);

// The free spot nearest `h` for any width from its own down to `minW` (fewest cells moved, narrowing counted; then
// the wider), or null.
// Only rows within `reach` of the panel's own row are searched.
function nearestNarrowed(occupied: readonly Rect[], h: Item, minW: number, cols: number, reach: number): Item | null {
  let best: Item | null = null, bestD = Infinity;
  const y0 = Math.max(0, h.y - reach), y1 = h.y + reach;
  // Only what could touch the window is looked at.
  const near = occupied.filter((o) => o.y < y1 + h.h && o.y + o.h > y0);
  for (let w = Math.min(h.w, cols); w >= Math.min(minW, h.w); w--) {
    const narrowed = h.w - w;
    if (narrowed >= bestD) break;
    for (let y = y0; y <= y1; y++) {
      const dy = Math.abs(y - h.y);
      if (dy + narrowed >= bestD) continue;
      for (let x = 0; x + w <= cols; x++) {
        const d = Math.abs(x - h.x) / 2 + dy + narrowed;
        if (d >= bestD) continue;
        const r = { x, y, w, h: h.h };
        if (!near.some((o) => overlaps(o, r))) { best = { ...h, x, y, w }; bestD = d; }
      }
    }
  }
  return best;
}

/**
 * Settle displaced panels. `out` holds the panels in place; those in `fixed` do not move again. Each panel of
 * `pending` (taken in reading order) goes to the free spot nearest it when that is within `reach` and `near` is on,
 * else straight down under what fixed it lands on; a panel never moved that it lands on joins `pending`. Every panel
 * placed is fixed, so each moves at most once and this ends. Changes `out` in place.
 */
function settle(out: Item[], fixed: Set<string>, pending: Item[], cols: number, minW: (o: Item) => number, reachRows: (o: Item) => number, near: boolean): void {
  const queue = [...pending];
  while (queue.length) {
    queue.sort((a, b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : 1));
    const h = queue.shift()!;
    const n = near ? nearestNarrowed(out, h, minW(h), cols, reachRows(h)) : null;
    if (n) { out.push(n); fixed.add(n.id); continue; }
    const u = { ...h };
    for (;;) {
      const f = out.filter((o) => fixed.has(o.id) && overlaps(o, u));
      if (!f.length) break;
      u.y = Math.max(...f.map((o) => o.y + o.h));
    }
    for (let i = out.length - 1; i >= 0; i--) {
      if (!fixed.has(out[i].id) && overlaps(out[i], u)) queue.push(...out.splice(i, 1));
    }
    out.push(u); fixed.add(u.id);
  }
}

/**
 * Put `id` at `target` (clamped). Several ways to settle what it lands on are tried, and the one whose largest single
 * move is smallest wins (then the fewest cells moved in all, then the order below):
 *   - swap: one panel landed on takes the moved panel's old place (narrowed to fit there, never under its minimum
 *     from `minOf`); the rest go as in nearest;
 *   - nearest: each panel landed on goes to the free spot nearest its own place (narrowed if that is nearer); one
 *     with no such spot in reach goes straight under, and what it lands on settles the same way;
 *   - block: everything from the highest panel landed on down moves down by one amount, keeping its order;
 *   - push: what it lands on goes straight down, and so on (always possible; the fallback).
 * Swap, nearest and block count only when no panel moves more rows than its own height plus the moved panel's height, so a
 * drag never sends a panel to the bottom of the board (owner review 2026-12-20, R-W7). Returns new items; the input is
 * not changed.
 */
export function placeItem(items: readonly Item[], id: string, target: Rect, min: Size, cols: number, minOf?: (id: string) => Size): Item[] {
  const out = placeAt(items, id, target, min, cols, minOf);
  // A drop that covers only the foot (half or less) of a panel above it is also tried just under that panel; that is
  // taken when its largest single move is smaller, or when the drop as made moves some panel out of reach (owner review
  // 2026-12-20, R-W7: a drop a row or two too high used to push the panel above, and the board, down).
  const r = clampRect(target, min, cols);
  const edge = items.filter((o) => o.id !== id && overlaps(o, r) && o.y < r.y && o.y + o.h - r.y <= Math.floor(o.h / 2));
  if (!edge.length) return out.items;
  const y = Math.max(...edge.map((o) => o.y + o.h));
  const snapped = placeAt(items, id, { ...target, y }, min, cols, minOf);
  if (!snapped.inReach) return out.items;
  if (!out.inReach) return snapped.items;
  // A panel whose foot was covered never moves more rows than its own height when the place just under it allows that.
  const far = (res: Item[]) => edge.some((o) => { const n = res.find((i) => i.id === o.id)!; return Math.abs(n.y - o.y) > o.h; });
  if (far(out.items) !== far(snapped.items)) return far(out.items) ? snapped.items : out.items;
  const a = moveScore(items, out.items, id), b = moveScore(items, snapped.items, id);
  return b.max < a.max || (b.max === a.max && b.sum < a.sum) ? snapped.items : out.items;
}

function placeAt(items: readonly Item[], id: string, target: Rect, min: Size, cols: number, minOf?: (id: string) => Size): { items: Item[]; inReach: boolean } {
  const base = items.map((i) => ({ ...i }));
  const it0 = base.find((i) => i.id === id);
  if (!it0) return { items: base, inReach: true };
  const others = base.filter((o) => o.id !== id);
  const r = clampRect(target, min, cols);
  // Never dropped below the bottom of everything else: rows under the board's last panel hold nothing.
  const moved: Item = { id, ...r, y: Math.min(r.y, totalRows(others)) };
  const hit = readingOrder(others.filter((o) => overlaps(o, moved)));
  const hitIds = new Set(hit.map((h) => h.id));
  const minW = (o: Item) => int(minOf ? minOf(o.id).w : o.w, 1, cols);
  const reachRows = (o: Item) => o.h + moved.h;
  const rest = () => others.filter((o) => !hitIds.has(o.id)).map((o) => ({ ...o }));
  const candidates: Item[][] = [];
  const ok = (c: Item[]) => c.length === items.length && !anyOverlap(c) && onGrid(c, cols) && withinReach(items, c, id, moved.h);
  if (hit.length > 0) {
    // Swap: one panel landed on into the moved panel's old place.
    const area = (o: Rect) => Math.max(0, Math.min(o.x + o.w, moved.x + moved.w) - Math.max(o.x, moved.x)) * Math.max(0, Math.min(o.y + o.h, moved.y + moved.h) - Math.max(o.y, moved.y));
    for (const h0 of [...hit].sort((a, b) => area(b) - area(a)).slice(0, 4)) {
      const tried = new Set<string>();
      swap: for (let w = Math.min(h0.w, cols); w >= Math.min(minW(h0), h0.w); w--) {
        for (const x0 of [it0.x, it0.x + it0.w - w]) {
          const x = int(x0, 0, cols - w);
          const k = `${x},${w}`;
          if (tried.has(k)) continue;
          tried.add(k);
          const sw: Item = { ...h0, x, y: it0.y, w };
          if (overlaps(sw, moved)) continue;
          const out: Item[] = [moved, ...rest()];
          const fixed = new Set([id]);
          // What the swapped panel lands on in the old place is displaced too.
          const bumped: Item[] = [];
          for (let i = out.length - 1; i >= 0; i--) if (out[i].id !== id && overlaps(out[i], sw)) bumped.push(...out.splice(i, 1));
          out.push(sw); fixed.add(sw.id);
          settle(out, fixed, [...hit.filter((h) => h.id !== h0.id), ...bumped], cols, minW, reachRows, true);
          if (ok(out)) { candidates.push(out); break swap; }
        }
      }
    }
    // Nearest, and nearest with pushing for what has no spot near it.
        const mixed: Item[] = [moved, ...rest()];
    settle(mixed, new Set([id]), hit, cols, minW, reachRows, true);
    if (ok(mixed)) candidates.push(mixed);
    // Block: everything from the highest panel landed on down moves down by one amount, so their order holds.
    const top = Math.min(...hit.map((h) => h.y));
    const d = moved.y + moved.h - top;
    const blk = base.map((i) => (i.id === id ? { ...moved } : i.y >= top || hitIds.has(i.id) ? { ...i, y: i.y + d } : { ...i }));
    if (ok(blk)) candidates.push(blk);
    // The same, leaving in place what ends above the drop (a short panel beside a tall one the drop lands on).
    const blk2 = base.map((i) => (i.id === id ? { ...moved } : hitIds.has(i.id) || (i.y >= top && i.y + i.h > moved.y) ? { ...i, y: i.y + d } : { ...i }));
    if (ok(blk2)) candidates.push(blk2);
  }
  // The push: what it lands on goes straight down, and so on.
  const push = base.map((i) => (i.id === id ? { ...moved } : { ...i }));
  pushFrom(push, push.find((i) => i.id === id)!, new Set([id]));
  candidates.push(push);
  let pick = candidates[0], best = moveScore(items, pick, id);
  for (const c of candidates.slice(1)) {
    const s = moveScore(items, c, id);
    if (s.max < best.max || (s.max === best.max && s.sum < best.sum)) { pick = c; best = s; }
  }
  // In the input's order, so a caller that lists panels by index sees the same list.
  const byId = new Map(pick.map((i) => [i.id, i]));
  return { items: items.map((i) => byId.get(i.id)!), inReach: withinReach(items, pick, id, moved.h) };
}

/**
 * Where a new panel goes (R-W7: "place it at the first free slot near the top"), first that holds:
 *   1. the first free spot within the top `nearRows` rows (a screen) at its default size;
 *   2. there, at the largest size down to `usable` (never under its minimum) that fits;
 *   3. the same two within twice `nearRows` rows (two screens);
 *   4. on top (x 0, y 0) with every other panel moved down by its height, so the board keeps its arrangement.
 * `usable` is the smallest size the panel still reads well at (shared/workspacePanels.ts usableSize); left out, the
 * minimum. Returns the new rectangle and the others (moved only in the last case).
 */
export function placeNew(items: readonly Item[], def: Size, min: Size, cols: number, nearRows: number, usable?: Size): { at: Rect; items: Item[] } {
  const minW = int(Math.max(min.w, usable?.w ?? 0), 1, cols), minH = Math.max(1, Math.round(Math.max(min.h, usable?.h ?? 0)));
  const w0 = int(def.w, minW, cols), h0 = Math.max(minH, Math.round(def.h));
  const sizes: Size[] = [];
  for (let w = w0; w >= minW; w--) for (let h = h0; h >= minH; h--) sizes.push({ w, h });
  // Largest first; of two the same area, the wider (a narrow sliver reads worse than a short panel).
  sizes.sort((a, b) => b.w * b.h - a.w * a.h || b.w - a.w);
  const fit = (s: Size, limit: number): Rect | null => {
    for (let y = 0; y < limit; y++) {
      for (let x = 0; x + s.w <= cols; x++) {
        const r = { x, y, ...s };
        if (!items.some((o) => overlaps(o, r))) return r;
      }
    }
    return null;
  };
  const one = Math.max(1, Math.round(nearRows));
  for (const limit of [one, one * 2]) {
    for (const s of sizes) {
      const r = fit(s, limit);
      if (r) return { at: r, items: items.map((i) => ({ ...i })) };
    }
  }
  if (items.length === 0) return { at: { x: 0, y: 0, w: w0, h: h0 }, items: [] };
  return { at: { x: 0, y: 0, w: w0, h: h0 }, items: items.map((i) => ({ ...i, y: Math.min(MAX_Y, i.y + h0) })) };
}

/** True when every rectangle is inside the server's bounds (shared/workspacePanels.ts checkBoard). */
export function withinBounds(items: readonly Rect[]): boolean {
  return items.every((r) => r.y >= 0 && r.y <= MAX_Y && r.h >= 1 && r.h <= MAX_H);
}

export function moveItem(items: readonly Item[], id: string, x: number, y: number, min: Size, cols: number, minOf?: (id: string) => Size): Item[] {
  const it = items.find((i) => i.id === id);
  if (!it) return items.map((i) => ({ ...i }));
  return placeItem(items, id, { x, y, w: it.w, h: it.h }, min, cols, minOf);
}

export function resizeItem(items: readonly Item[], id: string, w: number, h: number, min: Size, cols: number, minOf?: (id: string) => Size): Item[] {
  const it = items.find((i) => i.id === id);
  if (!it) return items.map((i) => ({ ...i }));
  // A wider panel that would pass the last column keeps its left edge and stops at the grid's edge.
  const minW = int(min.w, 1, cols);
  const cw = int(w, minW, Math.max(minW, cols - it.x));
  return placeItem(items, id, { x: it.x, y: it.y, w: cw, h }, min, cols, minOf);
}

/** Keyboard: arrows move by one cell, Shift with arrows resizes by one cell. */
export function nudge(items: readonly Item[], id: string, dx: number, dy: number, resize: boolean, min: Size, cols: number, minOf?: (id: string) => Size): Item[] {
  const it = items.find((i) => i.id === id);
  if (!it) return items.map((i) => ({ ...i }));
  return resize ? resizeItem(items, id, it.w + dx, it.h + dy, min, cols, minOf) : moveItem(items, id, it.x + dx, it.y + dy, min, cols, minOf);
}

/** The top-left free spot for `size`: the lowest row first, then the leftmost column. */
export function firstFit(occupied: readonly Rect[], size: Size, cols: number): { x: number; y: number } {
  const w = int(size.w, 1, cols), h = Math.max(1, Math.round(size.h));
  const bottom = totalRows(occupied);
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x + w <= cols; x++) {
      const r = { x, y, w, h };
      if (!occupied.some((o) => overlaps(o, r))) return { x, y };
    }
  }
  return { x: 0, y: bottom };
}

export interface ArrangeEntry { id: string; priority: number; size: Size; min: Size; /** Reading-order rank (lower first). */ order: number }

/** Auto-arrange: by priority (high first), then reading order, then id; each panel at its size (never under its
 *  minimum, never wider than the grid) in the first free spot. */
export function autoArrange(entries: readonly ArrangeEntry[], cols: number): Item[] {
  const sorted = [...entries].sort((a, b) => b.priority - a.priority || a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: Item[] = [];
  for (const e of sorted) {
    const minW = int(e.min.w, 1, cols);
    const w = int(e.size.w, minW, cols);
    const h = int(e.size.h, Math.max(1, Math.round(e.min.h)), MAX_H);
    const at = firstFit(out, { w, h }, cols);
    out.push({ id: e.id, x: at.x, y: at.y, w, h });
  }
  return out;
}

/** Cells moved for a pointer moved `px` with cells `step` px apart (cell plus gap): snapped to the nearest. */
export function snapCells(px: number, step: number): number {
  if (!(step > 0) || !Number.isFinite(px)) return 0;
  const n = Math.round(px / step);
  return n === 0 ? 0 : n; // never -0
}

/** One column's width plus a gap, for a grid `containerPx` wide. */
export function columnStep(containerPx: number, cols: number, gap = GAP_PX): number {
  if (!(containerPx > 0) || cols < 1) return 0;
  return (containerPx - gap * (cols - 1)) / cols + gap;
}

/** Fit to screen height: the row height that makes `rows` rows fill `availPx`, never under FIT_MIN_ROW_PX. */
export function fitRowPx(rows: number, availPx: number, gap = FIT_GAP_PX, minRow = FIT_MIN_ROW_PX): number {
  if (!(rows > 0) || !(availPx > 0)) return ROW_PX;
  return Math.max(minRow, Math.floor((availPx - gap * (rows - 1)) / rows));
}

/**
 * Fit to screen height with readable panels: the row height that fills `availPx`, but never so small that a panel
 * drops under its readable minimum (`minPx`, header included). When the minimums need more room than the screen
 * has, the minimums win and `taller` is true (the page scrolls, and the board says so).
 */
export function fitRows(items: readonly (Rect & { minPx: number })[], availPx: number, gap = FIT_GAP_PX): { rowPx: number; taller: boolean } {
  const rows = totalRows(items);
  const fitted = fitRowPx(rows, availPx, gap);
  let need = FIT_MIN_ROW_PX;
  for (const it of items) need = Math.max(need, Math.ceil((it.minPx - (it.h - 1) * gap) / it.h));
  const rowPx = Math.max(fitted, need);
  return { rowPx, taller: rows > 0 && rowPx * rows + gap * (rows - 1) > availPx };
}

/** The grid's measured box: its width and its top in the page, in whole px. */
export interface GridBox { w: number; top: number }
/**
 * The box to keep after a measurement: `cur` itself (the same object) when the measured width and top are within 1 px
 * of it, else a new box of the rounded values. The caller sets state only when the result is not `cur`, so measuring
 * the same box again, however often, asks for nothing (client/src/workspace/Workspace.tsx, the fit-to-height grid).
 */
export function nextGridBox(cur: GridBox, widthPx: number, topPx: number): GridBox {
  const w = Math.round(widthPx), top = Math.round(topPx);
  if (!Number.isFinite(w) || !Number.isFinite(top)) return cur;
  return Math.abs(cur.top - top) > 1 || Math.abs(cur.w - w) > 1 ? { w, top } : cur;
}

/** Height in px of a panel `h` rows tall. */
export function rectPx(h: number, rowPx = ROW_PX, gap = GAP_PX): number {
  return h * rowPx + Math.max(0, h - 1) * gap;
}

// ── Classes from one another ─────────────────────────────────────────────────

export interface PlacedPanel { id: string; pos: Partial<Record<ScreenClass, Rect>> }
export interface PanelSizing { min: ClassSizes; def: ClassSizes }

/** The classes to build `target` from, nearest larger first, then nearest smaller. */
export function sourceOrder(target: ScreenClass): ScreenClass[] {
  const i = SCREEN_CLASSES.indexOf(target);
  return [...SCREEN_CLASSES.slice(i + 1), ...SCREEN_CLASSES.slice(0, i).reverse()];
}

/**
 * The rectangles for `target`. Panels saved for `target` keep their rectangles (clamped to the grid and their
 * minimum). The rest are built from the nearest saved class: in that class's reading order, widths scaled to this
 * grid (phone: one column at the phone default height), each in the first free spot after what is already placed.
 * A panel saved in no class takes its default size, after the rest, in board order. Overlaps left in saved data
 * (an older client, a hand-edited body) are pushed apart in reading order.
 */
export function layoutFor(panels: readonly PlacedPanel[], target: ScreenClass, sizing: (id: string) => PanelSizing): Item[] {
  const out = layoutForRaw(panels, target, sizing);
  if (withinBounds(out)) return out;
  // Saved data that would settle past the bounds (hand-edited, an older client): auto-arranged instead.
  return autoArrange(readingOrder(out).map((it, i) => ({ id: it.id, priority: 0, size: { w: it.w, h: Math.min(it.h, MAX_H) }, min: sizing(it.id).min[target], order: i })), CLASS_COLS[target]);
}

function layoutForRaw(panels: readonly PlacedPanel[], target: ScreenClass, sizing: (id: string) => PanelSizing): Item[] {
  const cols = CLASS_COLS[target];
  const kept: Item[] = [];
  for (const p of panels) {
    const r = p.pos[target];
    if (r) kept.push({ id: p.id, ...clampRect(r, sizing(p.id).min[target], cols) });
  }
  // Saved but overlapping: settle in reading order; a panel that lands on one placed before it moves down under it.
  const out: Item[] = [];
  for (const k of readingOrder(kept)) {
    const r = { ...k };
    for (let hit = out.find((o) => overlaps(o, r)); hit; hit = out.find((o) => overlaps(o, r))) r.y = hit.y + hit.h;
    out.push(r);
  }
  const missing = panels.filter((p) => !p.pos[target]);
  if (!missing.length) return out;
  const src = sourceOrder(target).find((c) => missing.some((p) => p.pos[c]));
  const rank = new Map<string, number>();
  if (src) readingOrder(missing.filter((p) => p.pos[src]).map((p) => ({ id: p.id, ...(p.pos[src] as Rect) }))).forEach((it, i) => rank.set(it.id, i));
  const boardIndex = new Map(panels.map((p, i) => [p.id, i]));
  const ordered = [...missing].sort((a, b) => {
    const ra = rank.get(a.id), rb = rank.get(b.id);
    if (ra != null && rb != null) return ra - rb;
    if (ra != null) return -1;
    if (rb != null) return 1;
    return (boardIndex.get(a.id) ?? 0) - (boardIndex.get(b.id) ?? 0);
  });
  for (const p of ordered) {
    const sz = sizing(p.id);
    const min = sz.min[target], def = sz.def[target];
    const from = src ? p.pos[src] : undefined;
    let size: Size;
    if (!from || !src) size = def;
    else if (target === "phone") size = { w: 1, h: Math.max(min.h, def.h) };
    else size = { w: Math.round((from.w * cols) / CLASS_COLS[src]), h: from.h };
    const w = int(size.w, int(min.w, 1, cols), cols), h = int(size.h, Math.max(1, min.h), MAX_H);
    // After everything already placed: never in a hole above a saved panel, so reading order holds.
    const floor = target === "phone" ? totalRows(out) : 0;
    const at = firstFit([...out, ...(floor > 0 ? [{ x: 0, y: 0, w: cols, h: floor }] : [])], { w, h }, cols);
    out.push({ id: p.id, x: at.x, y: at.y, w, h });
  }
  return out;
}

/**
 * "Close the gap" under a card drawn shorter than its place (a list folded inside it, a short table): the card's place
 * becomes `rows` tall (never under `minH`, never taller than it was) and the panels resting under it move up by the
 * rows freed, each as far as it can without touching another panel. A panel rests under it when it starts at or below
 * the card's old foot and shares a column with it, or with a panel that already moves. Nothing moves down, sideways
 * or past another panel; panels beside the card stay where they are. Unknown id or nothing to free: the same items.
 */
export function closeGap(items: readonly Item[], id: string, rows: number, minH = 1): Item[] {
  const it = items.find((i) => i.id === id);
  if (!it) return items.slice();
  const h = Math.max(1, Math.floor(minH), Math.min(it.h, Math.floor(rows)));
  const freed = it.h - h;
  if (!(freed > 0)) return items.slice();
  const out = items.map((i) => (i.id === id ? { ...i, h } : { ...i }));
  const cols = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w;
  // The columns the freed space spans grow as panels under it join.
  const movers: Item[] = [];
  const span: Rect[] = [{ x: it.x, y: it.y, w: it.w, h: it.h }];
  for (const c of readingOrder(out)) {
    if (c.id === id || c.y < it.y + it.h) continue;
    if (span.some((s) => cols(s, c) && c.y >= s.y + s.h)) { movers.push(c); span.push({ x: c.x, y: c.y, w: c.w, h: c.h }); }
  }
  for (const m of movers) {
    let y = m.y;
    for (let step = 0; step < freed && y > 0; step++) {
      const next = { ...m, y: y - 1 };
      if (out.some((o) => o.id !== m.id && overlaps(o, next))) break;
      y -= 1;
    }
    m.y = y;
  }
  return out;
}

/** Phone: the panels in stack order (reading order of the phone rectangles). */
export function phoneOrder(items: readonly Item[]): string[] {
  return readingOrder(items).map((i) => i.id);
}

/** Phone: the stack rebuilt in `order`, each panel keeping its height, one under another. */
export function phoneStack(items: readonly Item[], order: readonly string[]): Item[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  let y = 0;
  const out: Item[] = [];
  for (const id of order) {
    const it = byId.get(id);
    if (!it) continue;
    out.push({ id, x: 0, y, w: 1, h: it.h });
    y += it.h;
  }
  return out;
}

/** Phone: move one panel up (-1) or down (+1) in the stack. Out of range: unchanged. */
export function phoneMove(items: readonly Item[], id: string, dir: -1 | 1): Item[] {
  const order = phoneOrder(items);
  const i = order.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return phoneStack(items, order);
  [order[i], order[j]] = [order[j], order[i]];
  return phoneStack(items, order);
}
