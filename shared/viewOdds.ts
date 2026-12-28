// shared/viewOdds.ts
//
// One rule for a view's Lower / Base / Upper odds, read by every place that prints them: the model view (its strip, audit,
// chart, path chips and rail), the Discord card and the daily header. The boards and the share picture set aside an option
// grid that cannot place the middle half of closes (shared/weekBoard.ts gridChecked); the model printed the same grid's
// odds beside "odds not read" (seen on the sample's 3 Months). Now both ask here. Pure.
import { centralBand, type CdfPoint } from "./gamePlan";

/** Why a grid that cannot place the middle half of closes gives no odds (its first six words fit a face). */
export const GRID_NARROW_WHY = "the option grid is too narrow to hold the middle half of closes";
/** Why a view with no option-implied odds gives none: a hand-set split used to be printed in their place. */
export const HAND_SET_WHY = "option prices gave no usable odds for this view";
/** Whether a grid places the middle half of closes. */
export const gridHoldsMiddle = (points: ReadonlyArray<CdfPoint>): boolean => centralBand(points, 0.5) != null;

export interface Odds3 { bull: number; base: number; bear: number }
export type ViewOddsSource = "risk-neutral-implied" | "hand-set-heuristic";
export interface ViewOdds { /** Null: not read, for `why`. */ probs: Odds3 | null; source: ViewOddsSource | null; why: string | null }
export interface OddsAuditIn { scenarioProb?: Partial<Odds3> | null; scenarioProbSource?: string | null; oddsNotRead?: string | null; impliedCdfGrid?: { points: ReadonlyArray<CdfPoint> } | null }

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export function viewOdds(a: OddsAuditIn | null | undefined): ViewOdds {
  const p = a?.scenarioProb;
  if (!p || !fin(p.bull) || !fin(p.base) || !fin(p.bear)) return { probs: null, source: null, why: a?.oddsNotRead ?? "the model gave no odds for this view" };
  if (a?.scenarioProbSource !== "risk-neutral-implied") return { probs: null, source: null, why: a?.oddsNotRead ?? HAND_SET_WHY };
  const source: ViewOddsSource = "risk-neutral-implied";
  const pts = a?.impliedCdfGrid?.points;
  if (pts?.length && !gridHoldsMiddle(pts)) return { probs: null, source: null, why: GRID_NARROW_WHY };
  return { probs: { bull: p.bull, base: p.base, bear: p.bear }, source, why: null };
}
/** "LOWER 16% / BASE 68% / UPPER 16% (priced by options)", or why not. */
export function oddsTriple(o: ViewOdds): string {
  return o.probs ? `LOWER ${o.probs.bear}% / BASE ${o.probs.base}% / UPPER ${o.probs.bull}% ${o.source === "risk-neutral-implied" ? "(priced by options)" : "(hand-set)"}` : `Odds not read: ${o.why}`;
}
