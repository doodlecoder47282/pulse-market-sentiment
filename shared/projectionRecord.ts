// The coverage record of the stock projections (Models build list P9). Pure.
//
// A projection's bands claim something that can be checked: the 10th-to-90th band should hold the close
// about 80% of the time, the 25th-to-75th about 50%. Each session's projection is saved once, and three of
// its bands are graded against the settled close on their target dates. The projection counts the session
// it is made in as the first, so the bands kept are: that day's own close (1), the 5th close counting that
// day, and the 10th.
//
// Rows saved on neighbouring days share most of a 5- or 10-close window, so they are not independent. The
// sizing verdict therefore counts a horizon's rows as n / horizon tries, both for the minimum sample and
// for the noise it must clear. The record
// prints the counts; it only calls a band too narrow or too wide when the count is outside what chance
// alone would give at that sample (two standard errors), and never from fewer than MIN_GRADED.
//
// Limits said in the line: saves on neighbouring days share most of a 5- or 10-session window, so those
// rows are not independent; and a band sized from options prices is the market's own estimate, which need
// not match what happened.

export const PROJECTION_RECORD_RULES = 1;
export const RECORD_HORIZONS = [1, 5, 10] as const;
/** Independent tries (rows / horizon) needed before the sizing is judged. */
export const MIN_GRADED = 20;
/** A target close this far from the saved price is a split or a bad bar, not a move: the row is not graded. */
export const SPLIT_LOW = 0.6, SPLIT_HIGH = 1.6;

export interface BandIn { day: number; date: string; q10: number; q25: number; q75: number; q90: number }
export interface HorizonSave { horizon: number; targetDate: string; q10: number; q25: number; q75: number; q90: number }

/** The horizons to save from a projection's bands: only those present, with a usable band. */
export function horizonsToSave(bands: readonly BandIn[]): HorizonSave[] {
  const out: HorizonSave[] = [];
  for (const h of RECORD_HORIZONS) {
    const b = bands.find((x) => x.day === h);
    if (!b || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) continue;
    if (![b.q10, b.q25, b.q75, b.q90].every((v) => Number.isFinite(v) && v > 0) || !(b.q10 <= b.q25 && b.q25 <= b.q75 && b.q75 <= b.q90)) continue;
    out.push({ horizon: h, targetDate: b.date, q10: b.q10, q25: b.q25, q75: b.q75, q90: b.q90 });
  }
  return out;
}

/** Whether the settled close finished inside each band (edges count as inside). */
export function gradeHorizon(s: Pick<HorizonSave, "q10" | "q25" | "q75" | "q90">, close: number): { in80: boolean; in50: boolean } | null {
  if (!Number.isFinite(close) || !(close > 0)) return null;
  return { in80: close >= s.q10 && close <= s.q90, in50: close >= s.q25 && close <= s.q75 };
}

export interface Coverage { graded: number; in80: number; in50: number }
export type CoverageByHorizon = Record<number, Coverage>;
export const emptyCoverage = (): CoverageByHorizon => Object.fromEntries(RECORD_HORIZONS.map((h) => [h, { graded: 0, in80: 0, in50: 0 }]));

/** "about what it should", "too narrow" or "too wide", only beyond two standard errors of the expected share. */
export function verdict(hits: number, n: number, expected: number, horizon: number = 1): "too few to say" | "about what it should" | "too narrow" | "too wide" {
  const tries = n / Math.max(1, horizon);
  if (tries < MIN_GRADED) return "too few to say";
  const se = Math.sqrt((expected * (1 - expected)) / tries), share = hits / n;
  if (share < expected - 2 * se) return "too narrow";
  if (share > expected + 2 * se) return "too wide";
  return "about what it should";
}

/** The close a horizon is graded on, in words. The session the projection was made in is the first. */
export const horizonName = (h: number) => (h === 1 ? "the same day's close" : `the ${h}th close (counting the day it was made)`);

/** True when the target close is so far from the saved price that it is a split or a bad bar. */
export function looksLikeSplit(spot: number, close: number): boolean {
  return !(spot > 0) || !(close > 0) || close / spot < SPLIT_LOW || close / spot > SPLIT_HIGH;
}

/** The record in plain words, one clause per horizon that has any graded row. */
export function coverageLine(c: CoverageByHorizon, who: string): string {
  const parts: string[] = [];
  let any = 0;
  for (const h of RECORD_HORIZONS) {
    const x = c[h];
    if (!x || x.graded === 0) continue;
    any += x.graded;
    const v80 = verdict(x.in80, x.graded, 0.8, h), v50 = verdict(x.in50, x.graded, 0.5, h);
    const say = (v: string, band: string) => (v === "too few to say" ? "" : v === "about what it should" ? `; the ${band} band holds about what it should` : `; the ${band} band is ${v}`);
    parts.push(`at ${horizonName(h)}, the close finished inside the wide band (10th to 90th) ${x.in80} of ${x.graded} times and inside the middle band (25th to 75th) ${x.in50} of ${x.graded}${say(v80, "wide")}${say(v50, "middle")}`);
  }
  if (!any) return `Coverage record for ${who}: nothing graded yet. Each session's bands are saved once and checked against that day's close, the 5th close and the 10th.`;
  const thin = RECORD_HORIZONS.every((h) => (c[h]?.graded ?? 0) / h < MIN_GRADED);
  return `Coverage record for ${who}: ${parts.join("; ")}. A right-sized wide band holds 8 in 10 and a right-sized middle band 5 in 10.${thin ? ` Too few to judge the sizing yet.` : ""} Saves on neighbouring days share most of a 5- or 10-close window, so the sizing is judged on rows divided by the horizon (${MIN_GRADED} such tries are needed).`;
}
