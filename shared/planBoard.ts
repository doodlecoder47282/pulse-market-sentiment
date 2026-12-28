// shared/planBoard.ts
//
// The 0DTE plan in one view (owner review, December 20, 2026, R-W15: "bring the bands, the Models levels, dark pool
// levels and VIX conditions into one plan, drawn well"). One ladder of the level book's sets (shared/levelBook.ts): the
// Session set the Models 0DTE view and Signals read, the Week set, and the Single-expiry set with its level bands. Pure,
// and read-only: no level is worked out, averaged, moved or converted here.
//   - One price line: the price of the set read last. Each distance is from it.
//   - Levels at one same number share a rung, each with its own name and set; levels a point apart stay two rungs.
//   - Bands of one kind in a row are one rung, by the Level bands card's own rule (shared/bandGroups.ts), under the book's
//     name for the one nearest the price ("ACCEL band 1") with how many there are and where they start and end.
//   - A set in another ticker's prices (the S&P 500's off-exchange sample is SPY's) never goes on the ladder: it is
//     listed apart, in its own prices.
import { bandRangeText, groupBands } from "./bandGroups";
import { etTimeLabel } from "./etTime";
import { etDate } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { NEAR_PRICE_PCT, NEAR_SETS, NEAR_TITLE, levelSetChip, vixFace, type BookLevel, type LevelBook, type LevelBookSet } from "./levelBook";
import type { LevelSetId } from "./levelPlainName";

export interface RungLevel { set: LevelSetId; name: string; basis: string; /** "4 bands, 7,250.1 to 7,281.4". */ range: string | null }
export interface Rung { value: number; side: "above" | "below"; points: number; levels: RungLevel[] }

export interface PlanBoard {
  /** The price line, and the set it was read with. */
  price: number | null;
  priceSet: LevelBookSet | null;
  /** The sets on the ladder, read or not, in the book's order. */
  lanes: LevelBookSet[];
  above: Rung[];
  below: Rung[];
  /** Sets in another ticker's prices, or with no price to measure from. */
  apart: LevelBookSet[];
  /** Levels of the lanes further than NEAR_PRICE_PCT from the price: on their own cards, and counted in Details. */
  far: number;
}

const sameTicker = (a: string, b: string) => a.replace(/^\$/, "") === b.replace(/^\$/, "");
const isBand = (l: BookLevel) => l.calc.startsWith("band-");

export function planBoard(b: LevelBook, maxPct: number = NEAR_PRICE_PCT): PlanBoard {
  const shown = b.sets.filter((s) => s.applies && NEAR_SETS.includes(s.set));
  const lanes = shown.filter((s) => sameTicker(s.symbol, b.symbol)), apart = shown.filter((s) => !sameTicker(s.symbol, b.symbol));
  const priced = lanes.filter((s) => s.spot != null && s.state !== "not_read").sort((x, y) => (y.takenAtMs ?? 0) - (x.takenAtMs ?? 0));
  const priceSet = priced[0] ?? null, price = priceSet?.spot ?? null;
  if (price == null || !(price > 0)) return { price: null, priceSet: null, lanes, above: [], below: [], apart, far: 0 };

  let far = 0;
  const found: Array<{ value: number; level: RungLevel }> = [];
  for (const s of lanes) {
    const near = s.levels.filter((l) => { const ok = Math.abs(l.value / price - 1) * 100 <= maxPct; if (!ok) far++; return ok; });
    for (const l of near) if (!isBand(l)) found.push({ value: l.value, level: { set: s.set, name: l.name, basis: l.basis, range: null } });
    for (const g of groupBands(near.filter(isBand), price, { center: (l) => l.value, kind: (l) => l.calc })) {
      found.push({ value: g.nearest.value, level: { set: s.set, name: g.nearest.name, basis: g.nearest.basis, range: bandRangeText(g) } });
    }
  }
  found.sort((x, y) => y.value - x.value);
  const rungs: Rung[] = [];
  for (const f of found) {
    const last = rungs[rungs.length - 1];
    if (last && Math.abs(last.value - f.value) < 0.005) { last.levels.push(f.level); continue; }
    rungs.push({ value: f.value, side: f.value >= price ? "above" : "below", points: f.value - price, levels: [f.level] });
  }
  return { price, priceSet, lanes, above: rungs.filter((r) => r.side === "above"), below: rungs.filter((r) => r.side === "below"), apart, far };
}

/** "+28.4"; under a tenth of a point it is at the price. */
export function pointsText(points: number): string {
  const v = Math.round(points * 10) / 10;
  return v === 0 ? "at price" : `${v > 0 ? "+" : "−"}${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
}

/** Whose prices a set apart is in, for its face: "SPY prices". */
export const apartWords = (s: Pick<LevelBookSet, "symbol">): string => `${s.symbol.replace(/^\$/, "")} prices`;

/** When the ladder's sets were read, once, for a face with no room to say it beside each: the oldest of them. */
export function planReadTime(p: Pick<PlanBoard, "lanes">): string {
  const at = p.lanes.filter((s) => s.state !== "not_read" && s.takenAtMs != null).map((s) => s.takenAtMs!);
  if (!at.length) return "not read";
  const text = (ms: number) => `${etTimeLabel(ms)}, ${fullDate(etDate(ms))}`, first = text(Math.min(...at));
  return `${text(Math.max(...at)) === first ? "read" : "oldest read"} ${first}`;
}

/** Every word on the board's face outside its number rows, for the 40-word budget (tested over every state). */
export function planFaceText(b: LevelBook): string {
  const p = planBoard(b);
  return [NEAR_TITLE, b.symbol === "$SPX" ? "S&P 500" : b.symbol, "read-only", ...[...p.lanes, ...p.apart].map((s) => levelSetChip(s.set, s.takenAtMs, s.state)), ...p.apart.map(apartWords), vixFace(b.vix)].join(" ");
}

/** What the board is and how to read it, for Details and Copy for AI. */
export function planHow(p: PlanBoard): string[] {
  return [
    p.price != null && p.priceSet ? `One price line, ${p.price.toLocaleString("en-US")}: the price read with the ${p.priceSet.label.toLowerCase()}, the newest of the sets here. Each distance is from it.` : "No price line: none of the sets carries a price right now.",
    "Read-only. Each level is its own card's number, under its own set; nothing is averaged, moved or converted. Levels at the same number share a line; levels close together stay two lines.",
    ...(p.far > 0 ? [`${p.far} level${p.far === 1 ? "" : "s"} further than ${NEAR_PRICE_PCT}% from the price ${p.far === 1 ? "is" : "are"} left to ${p.far === 1 ? "its" : "their"} own card, and listed below.`] : []),
    ...p.apart.map((s) => `${s.label}: ${s.reason ?? `in ${apartWords(s)}`} They are not drawn on the ladder.`),
  ];
}
