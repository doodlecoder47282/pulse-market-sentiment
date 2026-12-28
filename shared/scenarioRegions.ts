// shared/scenarioRegions.ts
//
// One set of odds on the Models tab (2026-12-07). Pure helpers that name each of the three for the close it
// is the odds of, at the price its path ends on.
//
// Until 2026-12-07 the tab carried two sets: the headline odds (a close one expected move above the price,
// in between, one below) and "range odds" beside the paths (three price ranges split halfway between the
// level-based path ends). The paths now end at the headline's own prices (shared/modelPathEnds.ts), so the
// second set is gone and the three words carry one number each:
//
//   BULL  a close at or above the bull path's end  (the price plus one expected move of the view)
//   BASE  a close between the two ends             (the base path is drawn flat at the price)
//   BEAR  a close at or below the bear path's end  (the price minus one expected move)
//
// These are the events the calibration record grades (server/calibration.ts): nothing about it changed.

export type PathKind = "bull" | "base" | "bear";
export interface OddsTargets { bull: number; base: number; bear: number }

export interface CloseOdds {
  kind: PathKind;
  /** Null: the odds are not read (shared/viewOdds.ts). */
  pct: number | null;
  /** "UPPER 16%" */
  label: string;
  /** "7,300 or higher" / "7,198 to 7,300" / "7,198 or lower"; empty when the targets are not known. */
  rangeText: string;
  /** "16% at or above" / "68% in between" / "16% at or below": for a chip beside a path end. */
  chip: string;
}

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const k = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));

/** The odds beside one path: its percent and the close it is the odds of. */
export function closeOdds(kind: PathKind, probs: { bull: number; base: number; bear: number } | null, targets: Partial<OddsTargets> | null | undefined): CloseOdds {
  const pct = probs ? probs[kind] : null;
  const name = kind === "bull" ? "UPPER" : kind === "base" ? "BASE" : "LOWER";
  const bull = targets?.bull, bear = targets?.bear;
  const rangeText = kind === "bull" ? (fin(bull) ? `${k(bull)} or higher` : "")
    : kind === "bear" ? (fin(bear) ? `${k(bear)} or lower` : "")
    : fin(bull) && fin(bear) ? `${k(bear)} to ${k(bull)}` : "";
  return { kind, pct, label: pct == null ? name : `${name} ${pct}%`, rangeText, chip: pct == null ? "odds not read" : `${pct}% ${kind === "bull" ? "at or above" : kind === "bear" ? "at or below" : "in between"}` };
}

/** One line that says what the three odds are; shown wherever they appear. */
export const ONE_ODDS_NOTE =
  "One set of odds, each for the price its path ends at. UPPER: a close at or above the upper path's end, one expected move above the current price. LOWER: a close at or below the lower path's end, one expected move below. BASE: a close between the two, which is where an unchanged close lands. The levels on the chart are marked lines, not path ends.";
