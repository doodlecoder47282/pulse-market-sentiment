// shared/levelPlainName.ts
//
// Plain names for the saved levels drawn on the 0DTE Greek map (owner review 2026-12-20, R-W12: labels such as
// "MOPEX" and "T2 DOWN" or "LOWER VOMMA" were unexplained; wanted: plain names, with the technical name on tap).
//
//   - A pin level (kind "pin": the max-pain strike, the charm, vanna, zomma and negative-gamma strikes) is a "Pin".
//   - Every other level is named by where it sits now: above the price an "Upside pivot", at or below it a
//     "Downside pivot". So a level saved as "T2 UP" that the price has since passed reads as a downside pivot.
//   - Where a name is shared, a number follows, 1 the nearest the price: "Upside pivot 2" is the second above.
//   - The technical name (the saved label) is kept beside it for the tap and for the Details.

export type PlainLevelKind = "upside" | "downside" | "pin" | "vomma";
export interface PlainLevelInput { value: number; label: string; kind: PlainLevelKind }
export type PlainSide = "up" | "down" | "pin";
export interface PlainLevel extends PlainLevelInput { plain: string; side: PlainSide }

const BASE: Record<PlainSide, string> = { up: "Upside pivot", down: "Downside pivot", pin: "Pin" };

/** The plain name of each level, in the input's order. A spot that is not a number names every non-pin level by its kind. */
export function plainLevelNames<T extends PlainLevelInput>(levels: readonly T[], spot: number): (T & { plain: string; side: PlainSide })[] {
  const known = Number.isFinite(spot);
  const side = (l: PlainLevelInput): PlainSide => {
    if (l.kind === "pin") return "pin";
    if (known) return l.value > spot ? "up" : "down";
    return l.kind === "downside" ? "down" : "up";
  };
  const sides = levels.map(side);
  const rank = new Map<number, number>();
  for (const s of ["up", "down", "pin"] as const) {
    const idx = levels.map((_, i) => i).filter((i) => sides[i] === s);
    idx.sort((a, b) => (known ? Math.abs(levels[a].value - spot) - Math.abs(levels[b].value - spot) : 0) || levels[a].value - levels[b].value);
    idx.forEach((i, k) => rank.set(i, idx.length > 1 ? k + 1 : 0));
  }
  return levels.map((l, i) => {
    const n = rank.get(i) ?? 0;
    return { ...l, side: sides[i], plain: n > 0 ? `${BASE[sides[i]]} ${n}` : BASE[sides[i]] };
  });
}
