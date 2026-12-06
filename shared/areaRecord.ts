// The record of the unusual-volume areas: what price did the next time it came to one. Pure.
//
// An area is only worth showing if price behaves differently there than at any other price. So every saved
// area is graded, and so is a CONTROL: a plain band of the same width at the same distance on the other side
// of the price it was saved at, where no unusual volume traded. The record prints both. Until the areas
// beat their controls on a sample worth the name, they are a map of where volume traded and nothing more.
//
// The test, per band, on the five-minute bars of the sessions AFTER the save day (at most GRADE_SESSIONS):
//   reached      the first bar whose low-to-high range overlaps the band;
//   then, within the next REACT_BARS bars (the touching bar included), whichever comes first:
//     "through"      a close beyond the far edge (the side away from where price came from);
//     "turned back"  a close back out the near edge by at least half the band's width;
//   neither in that time: "stayed";  never reached in the window: "not reached".
// A band the price was already inside when saved has no side to come from and is not graded.

export const AREA_RECORD_RULES = 1;
export const GRADE_SESSIONS = 5;
export const REACT_BARS = 12;
/** A sentence about rates needs at least this many reached areas; below it the counts are given alone. */
export const RECORD_MIN_REACHED = 20;

export type AreaOutcome = "through" | "turned back" | "stayed" | "not reached";
export interface Band { low: number; high: number }
export interface GradeBar { t: number; day: string; high: number; low: number; close: number }
export interface AreaGrade { outcome: AreaOutcome; touchMs: number | null; final: boolean }

/** The control for a band saved at `price`: the same width, the same distance, on the other side. Null when it would not be a positive price. */
export function mirrorBand(band: Band, price: number): Band | null {
  const low = 2 * price - band.high, high = 2 * price - band.low;
  return low > 0 && high > low ? { low, high } : null;
}

/**
 * Grade one band. `side` is where the band sat against the price when it was saved. `bars` are the
 * regular-session five-minute bars AFTER the save day, oldest first; `sessionsSeen` is how many distinct
 * sessions they cover. `final` is false while the answer can still change (the window is still open).
 */
export function gradeBand(band: Band, side: "above" | "below", bars: readonly GradeBar[]): AreaGrade {
  const days: string[] = [];
  const width = band.high - band.low;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (!days.includes(b.day)) { if (days.length >= GRADE_SESSIONS) break; days.push(b.day); }
    if (!(b.low <= band.high && b.high >= band.low)) continue;
    // Reached. Watch this bar and the ones after it.
    const end = Math.min(bars.length, i + REACT_BARS);
    for (let j = i; j < end; j++) {
      const c = bars[j].close;
      if (side === "above" ? c > band.high : c < band.low) return { outcome: "through", touchMs: b.t, final: true };
      if (side === "above" ? c <= band.low - width / 2 : c >= band.high + width / 2) return { outcome: "turned back", touchMs: b.t, final: true };
    }
    // Neither yet: final only once the full watch has passed.
    return { outcome: "stayed", touchMs: b.t, final: end - i >= REACT_BARS };
  }
  return { outcome: "not reached", touchMs: null, final: days.length >= GRADE_SESSIONS };
}

export interface RecordCounts { reached: number; turnedBack: number; through: number; stayed: number; notReached: number }
export const emptyCounts = (): RecordCounts => ({ reached: 0, turnedBack: 0, through: 0, stayed: 0, notReached: 0 });
export function addOutcome(c: RecordCounts, o: AreaOutcome | null | undefined): void {
  if (o === "not reached") c.notReached++;
  else if (o === "turned back") { c.reached++; c.turnedBack++; }
  else if (o === "through") { c.reached++; c.through++; }
  else if (o === "stayed") { c.reached++; c.stayed++; }
}

/** The record in plain words: counts always, and a comparison with the controls only on a sample worth one. */
export function areaRecordLine(areas: RecordCounts, controls: RecordCounts, who: string): string {
  const graded = areas.reached + areas.notReached;
  if (graded === 0) return `Record for ${who}: no saved area has been graded yet. Each one is saved after the close and graded on what price does the next time it comes to it, over the following ${GRADE_SESSIONS} sessions.`;
  const part = (c: RecordCounts) => `price came to ${c.reached}: it turned back at ${c.turnedBack}, went through ${c.through} and stayed in ${c.stayed}`;
  const head = `Record for ${who}: of ${graded} saved area${graded === 1 ? "" : "s"}, ${part(areas)}; ${areas.notReached} not reached.`;
  const ctl = `Plain bands the same distance away with no unusual volume, same test: ${part(controls)}.`;
  if (areas.reached < RECORD_MIN_REACHED || controls.reached < RECORD_MIN_REACHED) {
    return `${head} ${ctl} Too few to say whether an area behaves differently from any other price (${RECORD_MIN_REACHED} reached of each are needed).`;
  }
  const a = Math.round((areas.turnedBack / areas.reached) * 100), k = Math.round((controls.turnedBack / controls.reached) * 100);
  return `${head} ${ctl} Turned back: ${a}% at areas (${areas.turnedBack} of ${areas.reached}) against ${k}% at plain bands (${controls.turnedBack} of ${controls.reached}). ${a > k ? "Higher at areas so far" : a < k ? "Lower at areas so far" : "The same so far"}; a count of what happened, not a forecast.`;
}
