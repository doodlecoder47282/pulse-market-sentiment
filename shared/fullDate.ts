// Dates written out in full (owner, 2026-12-06: "make sure full dates are listed"). "01/08" was read as
// December 8 against a broker's chain the same night, and month/day alone cannot tell two years apart.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const parse = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m && MONTHS[Number(m[2]) - 1] ? { y: m[1], md: `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` } : null; };

/** "2027-01-08" as "Jan 8, 2027". Anything that is not a calendar date passes through unchanged. */
export function fullDate(iso: string): string {
  const p = parse(iso);
  return p ? `${p.md}, ${p.y}` : iso;
}

/** A list of days, each with its month, the year once per year: "Nov 23, Nov 24, 2026" or "Dec 30, 2026; Jan 4, 2027". */
export function fullDates(days: readonly string[]): string {
  const groups: Array<{ y: string | null; items: string[] }> = [];
  for (const d of days) {
    const p = parse(d), y = p ? p.y : null, text = p ? p.md : d, last = groups[groups.length - 1];
    if (last && last.y === y) last.items.push(text); else groups.push({ y, items: [text] });
  }
  return groups.map((g) => (g.y ? `${g.items.join(", ")}, ${g.y}` : g.items.join(", "))).join("; ");
}
