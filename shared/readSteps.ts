// "The read" as three steps an average person can follow (owner review, Dec 20, 2026, R-C12). Pure: the face is built
// here from the same numbers the card already shows, so its word count is tested over every state (at most 40 with
// the heading), and the longer walk through the tab sits in Details.

export interface ReadStepsInput {
  name: string;
  /** The direction call (shared/tickerLean.ts): its side and its 0 to 100 score; null when there is none. */
  lean: { direction: "up" | "down" | "none"; score: number; /** False when too few inputs were read for a call: that is missing, not "no lean". */ made?: boolean } | null;
  leanPending?: boolean;
  /** The nearest labelled level each way, already formatted ("124.00"); null when none is mapped. */
  up: string | null;
  down: string | null;
  /** The 8-in-10 priced range, formatted, and when it is for ("by the close on Dec 18, 2026"). */
  band: { lo: string; hi: string; when: string } | null;
  bandPending?: boolean;
}

export interface ReadSteps { heading: string; steps: [string, string, string]; how: string[] }

export function readSteps(i: ReadStepsInput): ReadSteps {
  const dir = i.lean
    ? i.lean.made === false ? "Direction: no call, too few inputs read." : i.lean.direction === "none" ? `Direction: no lean, ${i.lean.score} of 100.` : `Direction: leans ${i.lean.direction}, ${i.lean.score} of 100.`
    : i.leanPending ? "Direction: reading." : "Direction: not read.";
  const lv = i.up && i.down ? `Levels: next up ${i.up}, next down ${i.down}.`
    : i.up ? `Levels: next up ${i.up}; none mapped below.`
    : i.down ? `Levels: next down ${i.down}; none mapped above.`
    : "Levels: none mapped.";
  const rg = i.band ? `Range: ${i.band.lo} to ${i.band.hi} ${i.band.when}.` : i.bandPending ? "Range: reading." : "Range: not read.";
  return {
    heading: `Read ${i.name} in three steps`,
    steps: [dir, lv, rg],
    how: [
      `Step 1, direction. The direction call scores what was read about ${i.name} from 0 to 100: above 50 leans up, below 50 leans down, and near 50 is no lean. It is a score from stated rules, not a probability. Open it to see what is behind it and what is against it.`,
      "Step 2, levels. The next level up and the next level down are the nearest prices where something sits: an option level from the gamma map, a price the chart turned at, or a heavy off-exchange price. Each says where it comes from.",
      "Step 3, range. The range is what option prices imply for the finish by that date: inside it 8 times in 10. Options gave a finish outside it about 2 chances in 10.",
      `Then check the flow. Active flow on this tab shows large option orders in ${i.name} that are still open, and Net premium shows whether call or put premium led. Flow that agrees with the direction supports it; flow against it is a caution.`,
      "Then check what could change it: earnings or a market-wide release before the range's date, listed on the card.",
      "Nothing here is advice or an order. The record of each call, range and level is in the card's Details.",
    ],
  };
}
