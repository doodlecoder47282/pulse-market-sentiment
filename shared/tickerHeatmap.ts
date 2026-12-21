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
  /** Level name by row strike. A ceiling or floor only on its own strike; the turning point on the nearest row. */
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
  // A ceiling or floor is a strike (the server picks it from strike totals over every expiry it read, up to
  // twelve): it is marked only on its own row, never moved to a neighbour when that strike is not shown. The
  // turning point is a price between strikes, so it marks the nearest row, when it falls inside the rows shown.
  const add = (strike: number, name: string) => { (marks[String(strike)] ??= []).push(name); };
  const wall = (level: number | null, name: string) => {
    if (level == null || !Number.isFinite(level)) return;
    const row = rows.find((r) => r.strike === level);
    if (row) add(row.strike, name);
  };
  wall(h.levels.callWall, "ceiling");
  const flip = h.levels.gammaFlip;
  if (flip != null && Number.isFinite(flip) && rows.length && flip <= rows[0].strike && flip >= rows[rows.length - 1].strike) {
    add(rows.slice().sort((x, y) => Math.abs(x.strike - flip) - Math.abs(y.strike - flip))[0].strike, "turning point");
  }
  wall(h.levels.putWall, "floor");
  return {
    expiries, rows, priceAfterRow,
    largest: largestRow ? { strike: largestRow.strike, total: largestRow.total } : null,
    leftOut: { strikes: all.length - rows.length, expiries: h.expiries.length - nExp },
    marks,
  };
}

/** "$1.2M", "-$309K", "$92": whole dollars, sign kept, never a bare 0 for a missing cell. */
/**
 * The mark as drawn on a narrow screen. "turning point" is two words and wrapped onto a second line in the
 * Level column at phone width, which made that row taller than the rest. The short form is drawn on one
 * line (the chip does not wrap) and is no wider than "turning", the word that set the column's narrowest
 * width before, so it does not widen the table. The full name stays in the button's spoken label and at
 * the top of its definition sheet.
 */
const MARK_SHORT: Record<string, string> = { "turning point": "turn pt" };
export function heatMarkShort(mark: string): string {
  return MARK_SHORT[mark] ?? mark;
}

export function heatMoney(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "";
  const a = Math.abs(v), s = v < 0 ? "-" : "+";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${Math.round(a / 1e3)}K`;
  return `${s}$${Math.round(a)}`;
}

// ── The one level that matters most now (owner review, Dec 20, 2026, R-C17) ───────────────────────────────────────
//
// A stated rule, not a judgement: of the ceiling, the floor and the turning point, the one nearest the price. When two
// are within KEY_TIE_PCT of the price of each other, the one sitting on the strike with the largest total wins; if
// neither does, the turning point (the price where the model's hedging switches sides) wins, then the nearer one.
// The names are this card's own (the floor here is the strike below the price with the most negative total; see the
// card's Details): the mark says which level is nearest, and nothing about what price does there.

export const KEY_TIE_PCT = 0.5;
export type KeyLevelName = "ceiling" | "floor" | "turning point";
export interface KeyLevel { name: KeyLevelName; price: number; awayPct: number; side: "above" | "below" | "at"; why: string; chip: string }

export function keyLevel(i: { spot: number; levels: { callWall: number | null; putWall: number | null; gammaFlip: number | null }; largestStrike?: number | null }): KeyLevel | null {
  if (!(i.spot > 0)) return null;
  const cands = ([["ceiling", i.levels.callWall], ["floor", i.levels.putWall], ["turning point", i.levels.gammaFlip]] as Array<[KeyLevelName, number | null]>)
    .filter((c): c is [KeyLevelName, number] => c[1] != null && Number.isFinite(c[1]) && c[1] > 0)
    .map(([name, price]) => ({ name, price, away: Math.abs(price / i.spot - 1) * 100 }))
    .sort((a, b) => a.away - b.away);
  if (!cands.length) return null;
  const near = cands.filter((c) => c.away - cands[0].away <= KEY_TIE_PCT);
  let pick = cands[0], tie = "";
  if (near.length > 1) {
    const big = near.find((c) => i.largestStrike != null && c.price === i.largestStrike);
    const flip = near.find((c) => c.name === "turning point");
    if (big) { pick = big; tie = `; ${near.length} levels sit within ${KEY_TIE_PCT}% of each other, and this one is on the strike with the largest total`; }
    else if (flip) { pick = flip; tie = `; ${near.length} levels sit within ${KEY_TIE_PCT}% of each other, and the turning point is where the model's hedging switches sides`; }
  }
  const side = pick.away < 0.05 ? "at" : pick.price > i.spot ? "above" : "below";
  const f = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const where = side === "at" ? "at the price" : `${pick.away.toFixed(1)}% ${side}`;
  return { name: pick.name, price: pick.price, awayPct: pick.away, side, chip: `Nearest level: ${pick.name} ${f(pick.price)}, ${where}`,
    why: `The level that matters most now is the ${pick.name}, ${f(pick.price)}: it is the nearest of the ceiling, floor and turning point to the price (${where})${tie}. That is the whole rule; it says which level price meets first, not what price does there.` };
}
