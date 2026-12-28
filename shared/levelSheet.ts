// The level sheet on the Signals Today card: for SPX same-day options, what sits above the price and what
// sits below it, in order, in plain words.
//
// Owner, 2026-12-01: offer the 0DTE levels in the shape of a trader's sheet ("above 7,400 -> 7,425 -> 7,435",
// "below 7,360 -> 7,350 -> 7,340"). This is that shape, descriptive: the ceiling or floor on each side, any
// mapped level on the way to it, and the mapped levels beyond it in order. The order is distance, not a
// forecast, and nothing here says what to do. "Broken" and "held" mean what the record measures
// (shared/levelRecord.ts), so the record on the card is about the same event the sheet names.

import { levelCalcName, levelCalcWord } from "./levelPlainName";
import { LEVEL_RECORD_RULES } from "./levelRecord";

export interface SheetRungIn { level: number; what: string }
export interface SheetInput {
  spot: number;
  /** The level shown on the card's ceiling tile (the wall above, or the pin when it stands in), and the floor tile. */
  above: number | null;
  below: number | null;
  aboveIsPin?: boolean;
  belowIsPin?: boolean;
  /** Top and bottom of the move options are priced for. */
  high: number | null;
  low: number | null;
  ladders: { above: readonly SheetRungIn[]; below: readonly SheetRungIn[] };
}

export interface SheetRung { level: number; name: string }
export interface SheetSide {
  side: "above" | "below";
  /** "ceiling" / "floor": a level the record grades. "pin": the pin standing in. "priced-move": no level; the edge of the priced move. */
  kind: "ceiling" | "floor" | "pin" | "priced-move" | "none";
  level: number | null;
  /** Mapped levels between the price and this level, nearest the price first. */
  onTheWay: SheetRung[];
  /** Mapped levels past this level, nearest first. */
  beyond: SheetRung[];
  lines: string[];
}
export interface LevelSheet { above: SheetSide; below: SheetSide; rule: string; order: string }

export const SHEET_ON_THE_WAY_MAX = 2;
export const SHEET_BEYOND_MAX = 3;
/** The map keeps at most this many levels a side, nearest first (shared/odteMap.ts). A full side may have been cut. */
export const MAP_LADDER_CAP = 8;
/** Two levels this close are the same price on the sheet (the map merges within half a point too). */
const SAME = 0.5;

const n0 = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });

/** One ladder label in the reader's words. The side is known here, so a "shelf" can be named for it. */
export function rungName(what: string, side: "above" | "below"): string {
  const one = (w: string): string => {
    const t = w.trim().toLowerCase();
    if (t === "wall above") return levelCalcWord("net-calming-above");
    if (t === "magnet below") return levelCalcWord("net-calming-below");
    if (t === "pin") return levelCalcWord("pin-near-price");
    if (t === "shelf") return side === "above" ? "smaller ceiling" : "smaller floor";
    if (t === "pocket" || t === "pocket above" || t === "pocket below") return "thin spot";
    if (t === "straddle range top") return "top of the priced move";
    if (t === "straddle range bottom") return "bottom of the priced move";
    if (t === "+1 sigma to the close") return "one typical move up";
    if (t === "-1 sigma to the close") return "one typical move down";
    if (t === "gamma flip") return levelCalcWord("net-zero");
    if (t === "long-gamma band top" || t === "long-gamma band bottom") return "edge of the calmer zone (model)";
    if (t === "gamma turns positive") return "where the calmer zone starts (model)";
    if (t === "session high") return "today's high";
    if (t === "session low") return "today's low";
    if (t === "prior close") return "yesterday's close";
    return w.trim();
  };
  const seen: string[] = [];
  for (const part of what.split(" / ")) { const nm = one(part); if (nm && !seen.includes(nm)) seen.push(nm); }
  return seen.join(" and ");
}

function buildSide(side: "above" | "below", m: SheetInput): SheetSide {
  const up = side === "above";
  const spot = m.spot;
  const main = up ? m.above : m.below;
  const isPin = up ? m.aboveIsPin === true : m.belowIsPin === true;
  const edge = up ? m.high : m.low;
  const raw = up ? m.ladders.above : m.ladders.below;
  // A side with the full 8 may have had further levels cut, so "none beyond" cannot be said of it.
  const cut = raw.length >= MAP_LADDER_CAP;
  const rungs = raw
    .filter((r) => Number.isFinite(r.level) && (up ? r.level > spot : r.level < spot))
    .map((r) => ({ level: r.level, name: rungName(r.what, side) }))
    .sort((a, b) => Math.abs(a.level - spot) - Math.abs(b.level - spot));
  const word = levelCalcName(up ? "net-calming-above" : "net-calming-below");
  const dir = up ? "up" : "down";
  const list = (xs: SheetRung[]) => xs.map((r) => `${n0(r.level)} (${r.name})`).join(", ");

  if (main != null && Number.isFinite(main) && (up ? main > spot : main < spot)) {
    const onTheWay = rungs.filter((r) => Math.abs(r.level - spot) < Math.abs(main - spot) - SAME).slice(0, SHEET_ON_THE_WAY_MAX);
    const beyond = rungs.filter((r) => Math.abs(r.level - spot) > Math.abs(main - spot) + SAME).slice(0, SHEET_BEYOND_MAX);
    const lines = [isPin
      ? `No ${word.toLowerCase()} stands out within 2%; the ${levelCalcWord("pin-near-price")} ${n0(main)} is ${n0(Math.abs(main - spot))} points ${dir}. The record does not grade the ${levelCalcWord("pin-near-price")}.`
      : `${word} ${n0(main)}, ${n0(Math.abs(main - spot))} points ${dir}.`];
    if (onTheWay.length) lines.push(`On the way to it: ${list(onTheWay)}.`);
    lines.push(beyond.length ? `Other levels beyond it, in order: ${list(beyond)}.`
      : cut ? `None beyond it among the ${MAP_LADDER_CAP} nearest levels the map keeps on this side; further ones are not listed here.`
      : "No other level beyond it on this side of the map.");
    return { side, kind: isPin ? "pin" : up ? "ceiling" : "floor", level: main, onTheWay, beyond, lines };
  }
  if (edge != null && Number.isFinite(edge) && (up ? edge > spot : edge < spot)) {
    const beyond = rungs.filter((r) => Math.abs(r.level - edge) > SAME).slice(0, SHEET_BEYOND_MAX);
    const lines = [`No ${word.toLowerCase()} stands out within 2%. The ${up ? "top" : "bottom"} of the move options are priced for is ${n0(edge)}, ${n0(Math.abs(edge - spot))} points ${dir}. The record does not grade that kind of level.`];
    if (beyond.length) lines.push(`Other levels on this side, nearest first: ${list(beyond)}.`);
    return { side, kind: "priced-move", level: edge, onTheWay: [], beyond, lines };
  }
  return { side, kind: "none", level: null, onTheWay: [], beyond: [], lines: [`No ${word.toLowerCase()} and no priced move could be read on this side.`] };
}

export function levelSheet(m: SheetInput): LevelSheet {
  const r = LEVEL_RECORD_RULES;
  return {
    above: buildSide("above", m),
    below: buildSide("below", m),
    rule: `How the record counts it: a level is broken when a 1-minute bar closes ${r.throughPts} points past it within ${r.horizonMin} minutes of first reaching it, and held when one closes ${r.awayPts} points back first. A level that starts the count within ${r.awayPts} points of the price is not scored, and counting starts the minute after the morning's first map. The record above is for each morning's first ceiling, floor and turning point; a level that has moved since the morning has no record of its own.`,
    order: "Levels are listed by distance from the price. The order is not a forecast.",
  };
}
