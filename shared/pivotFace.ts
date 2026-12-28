// The Models pivot card's face and its Details, in words (40 words or fewer on the face in every state; the owner's rule).
// The face: the option levels' set chip, the nearest level three or more methods share, what was not read, and where the
// oversold read is. The rest (patterns, scope, names, the line key) is in Details. Pure.
import { pivotName, pivotWords, PIVOT_FAMILIES, PIVOT_WASHOUT_POINTER } from "./pivotNames";
import { levelCalcWord } from "./levelPlainName";
import { READ_PIVOT_PROJECTION } from "./plainReads";

type Side = "above" | "below" | "at";
export interface PivotFaceInput {
  levels: ReadonlyArray<{ label: string; price: number; distPct: number; side: Side; tier: "magnet" | "key" | "minor"; confluence: number; stackedWith: readonly string[] }>;
  patterns: ReadonlyArray<{ message: string }>;
  /** Which level families were left out, and why (server/pivotProjection.ts). */
  notRead?: ReadonlyArray<{ family: "monthly" | "quarterly"; reason: string }>;
  gammaWallsReason?: string | null;
}
const px = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export const PIVOT_TITLE = "Pivot levels";
/** Which options the drawn option levels count, in Details. */
export const PIVOT_SCOPE = `The ${levelCalcWord("call-side-above")}, ${levelCalcWord("put-side-below")} and turning point drawn here count this chart's own options (S&P 500 options on SPX, SPY's on SPY), every expiry within 45 days, not the nearest-expiry map, so they differ from other tabs. The Today card on Signals uses the nearest expiry only.`;
export function pivotFace(d: PivotFaceInput): { read: string; notRead: string | null; pointer: string } {
  const near = d.levels.filter((l) => l.tier === "magnet").sort((a, b) => Math.abs(a.distPct) - Math.abs(b.distPct))[0];
  const out = [...(d.notRead ?? []).map((x) => x.family as string), ...(d.gammaWallsReason ? ["option"] : [])];
  return {
    read: near ? `Nearest stacked level: ${pivotName(near.label, near.side)} ${px(near.price)}, ${near.side === "at" ? "at the price" : `${Math.abs(near.distPct).toFixed(2)}% ${near.side}`}` : "No price has three kinds of level on it",
    notRead: out.length ? `${cap(list(out))} levels not read` : null,
    pointer: PIVOT_WASHOUT_POINTER,
  };
}

export function pivotDetails(d: PivotFaceInput): string[] {
  const side = (code: string) => d.levels.find((l) => l.label === code)?.side;
  return [
    READ_PIVOT_PROJECTION.answer, READ_PIVOT_PROJECTION.detail!,
    ...d.patterns.map((p) => `${pivotWords(p.message, side)}.`),
    ...(d.notRead ?? []).map((x) => `${cap(x.family)} pivot, resistance and support: not read, so not drawn. ${cap(x.reason)}.`),
    ...(d.gammaWallsReason ? [`No 45-day option levels on this chart: ${d.gammaWallsReason}.`] : []),
    // Only over a chart that has the option levels the line is about.
    ...(d.gammaWallsReason ? [] : [PIVOT_SCOPE]),
    "From prices, ordinary volume, averages and option walls. Off-exchange and unusual-volume levels are not included. The morning record, below, is saved before the fact; the reaction counts are not: they lay today's levels over the last 90 closes, so they are not a test.",
    ...PIVOT_FAMILIES.map((f) => `${f.name}: ${f.means}`),
    "×2, ×3: that many different kinds of level land on about the same price. A thicker line only means more kinds agree there. Thick orange: three or more kinds; dashed yellow: two; dashed blue: one; cyan: the price. Tap a line for what sits on it.",
  ];
}
