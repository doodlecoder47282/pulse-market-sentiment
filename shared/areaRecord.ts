// The record of the unusual-volume areas: what price did the next time it came to one. Pure.
//
// An area is only worth showing if price behaves differently there than at any other price. So every saved
// area is graded, and so is a CONTROL: a plain band of the same width at the same distance on the other side
// of the price it was saved at, where no unusual volume traded. The record prints both. Until the areas
// beat their controls on a sample worth the name, they are a map of where volume traded and nothing more.
//
// The comparison holds the side fixed (see SideRecord): areas above against controls above, below against
// below. A row with no control (its mirror would sit on a listed area) is left out of both counts.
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
 * regular-session five-minute bars AFTER the save day, oldest first, from CLOSED sessions only (a session
 * still trading would let "not reached" be called early). `final` is false while the answer can still change.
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

/**
 * Counts for one side of the price. Areas and controls are only ever compared on the SAME side: an area
 * below the price turns back by closing up, its mirror above turns back by closing down, and in a market
 * that drifts one way those are not the same bet. So areas above are set against controls above (the
 * mirrors of areas below), and areas below against controls below.
 */
export interface SideRecord { areas: RecordCounts; controls: RecordCounts }
export interface AreaRecordCounts { above: SideRecord; below: SideRecord }
export const emptyRecord = (): AreaRecordCounts => ({ above: { areas: emptyCounts(), controls: emptyCounts() }, below: { areas: emptyCounts(), controls: emptyCounts() } });

/** Add one graded row: the area on its own side, its control on the other. Rows without a control are left out of both. */
export function addRow(rec: AreaRecordCounts, side: "above" | "below", area: AreaOutcome | null | undefined, control: AreaOutcome | null | undefined): void {
  if (area == null || control == null) return;
  addOutcome(rec[side].areas, area);
  addOutcome(rec[side === "above" ? "below" : "above"].controls, control);
}

const counts = (c: RecordCounts) => `price came to ${c.reached} (turned back at ${c.turnedBack}, went through ${c.through}, stayed in ${c.stayed}) and did not reach ${c.notReached}`;

function sideLine(name: "above" | "below", s: SideRecord): string {
  const head = `${name === "above" ? "Above" : "Below"} the price: areas, ${counts(s.areas)}; plain bands, ${counts(s.controls)}.`;
  if (s.areas.reached < RECORD_MIN_REACHED || s.controls.reached < RECORD_MIN_REACHED) return head;
  const pa = s.areas.turnedBack / s.areas.reached, pc = s.controls.turnedBack / s.controls.reached;
  const se = Math.sqrt((pa * (1 - pa)) / s.areas.reached + (pc * (1 - pc)) / s.controls.reached);
  const clear = se > 0 && Math.abs(pa - pc) >= 2 * se;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return `${head} Turned back ${pct(pa)} at areas against ${pct(pc)} at plain bands: ${clear ? (pa > pc ? "more often at areas, by more than the counts' own noise" : "less often at areas, by more than the counts' own noise") : "no clear difference at these counts"}.`;
}

/** The record in plain words: counts always, a comparison only on the same side and only on a sample worth one. */
export function areaRecordLine(rec: AreaRecordCounts, who: string): string {
  const n = (c: RecordCounts) => c.reached + c.notReached;
  const graded = n(rec.above.areas) + n(rec.below.areas);
  if (graded === 0) return `Record for ${who}: no saved area has been graded yet. Each one is saved after the close and graded on what price does the next time it comes to it, over the following ${GRADE_SESSIONS} sessions.`;
  const thin = [rec.above, rec.below].every((s) => s.areas.reached < RECORD_MIN_REACHED || s.controls.reached < RECORD_MIN_REACHED);
  return `Record for ${who}, ${graded} saved area${graded === 1 ? "" : "s"} graded, each beside a plain band of the same width the same distance from the price (not on a listed area). ${sideLine("above", rec.above)} ${sideLine("below", rec.below)}${thin ? ` Too few to say whether an area behaves differently from any other price (${RECORD_MIN_REACHED} reached of each, on one side, are needed).` : ""} Counts of what happened, not a forecast; areas saved on nearby days can share one price move.`;
}
