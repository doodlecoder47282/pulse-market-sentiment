/**
 * tickerHeatmap.ts: one ticker's dealer-gamma map on one screen (master list V15, owner 2026-12-01).
 *
 * In: the strike-by-expiry grid the thermal endpoint already serves (server/thermalHeatmap.ts: strikes within
 * 15% of the price, the 12 nearest expiries, dollars of dealer delta change per 1% move, open interest only).
 * Out: the same numbers trimmed to what fits a screen: the nearest expiries, and the strikes nearest the
 * price that carry anything. Nothing is recomputed and no sign is changed; this only chooses rows and
 * columns and says how many were left out.
 */
export interface HeatCellIn { strikeIdx: number; expIdx: number; exposure: number }
export interface HeatIn {
  spot: number;
  strikes: number[];
  expiries: Array<{ label: string; dte: number }>;
  cells: HeatCellIn[];
  levels: { callWall: number | null; putWall: number | null; gammaFlip: number | null };
}

export interface HeatRow { strike: number; cells: Array<number | null>; total: number }
export interface HeatView {
  expiries: Array<{ label: string; dte: number; net: number; maxAbs: number; peakStrike: number | null }>;
  /** Highest strike first, as a ladder reads. */
  rows: HeatRow[];
  /** The price sits between rows[priceAfterRow] and the next row; -1 = above every row shown. */
  priceAfterRow: number;
  /** The strike with the largest total across the expiries shown (by size, either sign). */
  largest: { strike: number; total: number } | null;
  leftOut: { strikes: number; expiries: number };
  /** Level name by row strike, for the rows that hold one. A level between two strikes marks the nearer. */
  marks: Record<string, string[]>;
}

export const HEAT_MAX_ROWS = 36;
export const HEAT_MAX_COLS = 6;

export function tickerHeatView(h: HeatIn, maxRows: number = HEAT_MAX_ROWS, maxCols: number = HEAT_MAX_COLS): HeatView {
  const nExp = Math.min(maxCols, h.expiries.length);
  // Expiries arrive nearest first; keep that order.
  const colIdx = Array.from({ length: nExp }, (_, i) => i);
  const byStrike = new Map<number, Array<number | null>>();
  for (const c of h.cells) {
    if (c.expIdx >= nExp || !Number.isFinite(c.exposure)) continue;
    let row = byStrike.get(c.strikeIdx);
    if (!row) { row = new Array<number | null>(nExp).fill(null); byStrike.set(c.strikeIdx, row); }
    row[c.expIdx] = (row[c.expIdx] ?? 0) + c.exposure;
  }
  const all: HeatRow[] = [];
  for (const [si, cells] of byStrike.entries()) {
    const strike = h.strikes[si];
    if (!Number.isFinite(strike)) continue;
    const total = cells.reduce<number>((s, v) => s + (v ?? 0), 0);
    if (cells.every((v) => v == null || v === 0)) continue; // a strike with nothing in these expiries is not a row
    all.push({ strike, cells, total });
  }
  // The rows nearest the price, then back in ladder order.
  const nearest = all.slice().sort((a, b) => Math.abs(a.strike - h.spot) - Math.abs(b.strike - h.spot) || a.strike - b.strike).slice(0, Math.max(1, maxRows));
  const rows = nearest.sort((a, b) => b.strike - a.strike);
  let priceAfterRow = -1;
  rows.forEach((r, i) => { if (r.strike > h.spot) priceAfterRow = i; });
  const expiries = colIdx.map((ci) => {
    let net = 0, maxAbs = 0, peakStrike: number | null = null;
    for (const r of rows) { const v = r.cells[ci]; if (v == null) continue; net += v; if (Math.abs(v) > maxAbs) { maxAbs = Math.abs(v); peakStrike = r.strike; } }
    return { label: h.expiries[ci].label, dte: h.expiries[ci].dte, net, maxAbs, peakStrike };
  });
  const largestRow = rows.slice().sort((a, b) => Math.abs(b.total) - Math.abs(a.total) || a.strike - b.strike)[0];
  const marks: Record<string, string[]> = {};
  const mark = (level: number | null, name: string) => {
    if (level == null || !Number.isFinite(level) || !rows.length) return;
    const near = rows.slice().sort((a, b) => Math.abs(a.strike - level) - Math.abs(b.strike - level))[0];
    // Only when the level is inside the rows shown (within half the local spacing would be stricter; a level
    // beyond the last row is not pinned to it).
    const hi = rows[0].strike, lo = rows[rows.length - 1].strike;
    if (level > hi || level < lo) return;
    (marks[String(near.strike)] ??= []).push(name);
  };
  mark(h.levels.callWall, "ceiling");
  mark(h.levels.gammaFlip, "turning point");
  mark(h.levels.putWall, "floor");
  return {
    expiries, rows, priceAfterRow,
    largest: largestRow ? { strike: largestRow.strike, total: largestRow.total } : null,
    leftOut: { strikes: all.length - rows.length, expiries: h.expiries.length - nExp },
    marks,
  };
}

/** "$1.2M", "-$309K", "$92": whole dollars, sign kept, never a bare 0 for a missing cell. */
export function heatMoney(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "";
  const a = Math.abs(v), s = v < 0 ? "-" : "+";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${Math.round(a / 1e3)}K`;
  return `${s}$${Math.round(a)}`;
}
