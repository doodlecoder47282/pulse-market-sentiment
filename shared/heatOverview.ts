// shared/heatOverview.ts
//
// The Greek heatmap drawn small, every strike at once (master list H7: "full map visible"). Pure: where each strike's
// line sits and how long it is, where the price's line is, and which part of the map a tap asks for. The figures are the
// map's own rows (server/heatseeker.ts net GEX per strike); nothing is worked out again.
export interface OverviewRow { strike: number; netGex: number }
export interface OverviewBar { y: number; h: number; len: number; up: boolean }

/**
 * One line per row, top to bottom in the rows' own order. Length by the square root of the size, so the many small
 * strikes stay visible beside the few large ones; a strike with nothing has no line.
 */
export function overviewBars(rows: readonly OverviewRow[], max: number, width: number, height: number): OverviewBar[] {
  if (!rows.length || !(max > 0) || !(width > 0) || !(height > 0)) return [];
  const step = height / rows.length, out: OverviewBar[] = [];
  rows.forEach((r, i) => {
    if (!Number.isFinite(r.netGex) || r.netGex === 0) return;
    const len = Math.max(1, Math.sqrt(Math.min(1, Math.abs(r.netGex) / max)) * width);
    // With few strikes a line stays a line (12 px at most), in the middle of its row's share.
    const h = Math.max(1, Math.min(12, step - (step >= 3 ? 1 : 0)));
    out.push({ y: i * step + (h === 12 ? (step - h) / 2 : 0), h, len, up: r.netGex > 0 });
  });
  return out;
}

/** Where the price's line sits among the rows (highest strike first), in px; null with no rows or no price. */
export function overviewPriceY(rows: readonly OverviewRow[], price: number, height: number): number | null {
  if (!rows.length || !Number.isFinite(price)) return null;
  const step = height / rows.length, mid = (i: number) => (i + 0.5) * step;
  if (price >= rows[0].strike) return mid(0);
  for (let i = 1; i < rows.length; i++) {
    const hi = rows[i - 1].strike, lo = rows[i].strike;
    if (price >= lo) return mid(i - 1) + (hi > lo ? (hi - price) / (hi - lo) : 0) * step;
  }
  return mid(rows.length - 1);
}

/** The frame over the part of the map the box shows, as shares of the height (0 to 1). */
export function overviewWindow(scrollTop: number, clientHeight: number, scrollHeight: number): { top: number; size: number } {
  if (!(scrollHeight > 0) || clientHeight >= scrollHeight) return { top: 0, size: 1 };
  const size = clientHeight / scrollHeight;
  return { size, top: Math.min(1 - size, Math.max(0, scrollTop / scrollHeight)) };
}

/** The scroll position that puts the tapped share of the map in the middle of the box. */
export function overviewScrollTo(share: number, clientHeight: number, scrollHeight: number): number {
  return Math.max(0, Math.min(scrollHeight - clientHeight, Math.min(1, Math.max(0, share)) * scrollHeight - clientHeight / 2));
}
