// shared/bandGroups.ts
//
// Level bands of one kind that sit in a row, said once (master list H5; owner review, December 20, 2026: seven "ACCEL"
// bands ten points apart read as seven alike). Pure: no band is moved, merged or worked out again, and every band in a
// group is still listed in the card's Details. Two neighbours join when all three hold:
//   - the same kind (the plain name the reader sees), with no band of another kind between them;
//   - the same side of the price, so a group never spans the price;
//   - centres no further apart than BAND_GAP_PCT of the price, so a line never covers a wide empty stretch.
export const BAND_GAP_PCT = 0.5;

export interface BandGroup<T> {
  kind: string;
  side: "above" | "below";
  /** Highest first. */
  members: T[];
  /** The member nearest the price: the group's own number. */
  nearest: T;
  /** Lowest and highest centre in the group (equal for one band). */
  low: number;
  high: number;
}

/** The bands as groups, highest first. `price`: where above and below are told apart. */
export function groupBands<T>(bands: readonly T[], price: number, of: { center: (b: T) => number; kind: (b: T) => string }): BandGroup<T>[] {
  const sorted = bands.filter((b) => Number.isFinite(of.center(b))).sort((a, b) => of.center(b) - of.center(a));
  const out: BandGroup<T>[] = [];
  for (const b of sorted) {
    const c = of.center(b), kind = of.kind(b), side = c >= price ? "above" : "below";
    const g = out[out.length - 1];
    if (g && g.kind === kind && g.side === side && ((g.low - c) / price) * 100 <= BAND_GAP_PCT) {
      g.members.push(b);
      g.low = c;
      // Above the price the lowest is nearest; below it the first one met already is.
      if (side === "above") g.nearest = b;
    } else out.push({ kind, side, members: [b], nearest: b, low: c, high: c });
  }
  return out;
}

/** "4 bands, 7,250.1 to 7,281.4"; null for a band on its own. */
export function bandRangeText(g: Pick<BandGroup<unknown>, "low" | "high" | "members">): string | null {
  const f = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return g.members.length > 1 ? `${g.members.length} bands, ${f(g.low)} to ${f(g.high)}` : null;
}
