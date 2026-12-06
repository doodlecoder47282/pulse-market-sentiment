// The coverage record of the stock projections (Models build list P9). Pure.
//
// A projection's bands claim something that can be checked: the 10th-to-90th band should hold the close
// about 80% of the time, the 25th-to-75th about 50%. Each session's projection is saved once, and each of
// three horizons (1, 5 and 10 sessions) is graded against the settled close on its target date. The record
// prints the counts; it only calls a band too narrow or too wide when the count is outside what chance
// alone would give at that sample (two standard errors), and never from fewer than MIN_GRADED.
//
// Limits said in the line: saves on neighbouring days share most of a 5- or 10-session window, so those
// rows are not independent; and a band sized from options prices is the market's own estimate, which need
// not match what happened.

export const PROJECTION_RECORD_RULES = 1;
export const RECORD_HORIZONS = [1, 5, 10] as const;
export const MIN_GRADED = 20;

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
export function verdict(hits: number, n: number, expected: number): "too few to say" | "about what it should" | "too narrow" | "too wide" {
  if (n < MIN_GRADED) return "too few to say";
  const se = Math.sqrt((expected * (1 - expected)) / n), share = hits / n;
  if (share < expected - 2 * se) return "too narrow";
  if (share > expected + 2 * se) return "too wide";
  return "about what it should";
}

const sessions = (h: number) => (h === 1 ? "1 session" : `${h} sessions`);

/** The record in plain words, one clause per horizon that has any graded row. */
export function coverageLine(c: CoverageByHorizon, who: string): string {
  const parts: string[] = [];
  let any = 0;
  for (const h of RECORD_HORIZONS) {
    const x = c[h];
    if (!x || x.graded === 0) continue;
    any += x.graded;
    const v80 = verdict(x.in80, x.graded, 0.8), v50 = verdict(x.in50, x.graded, 0.5);
    const say = (v: string, band: string) => (v === "too few to say" ? "" : v === "about what it should" ? `; the ${band} band holds about what it should` : `; the ${band} band is ${v}`);
    parts.push(`at ${sessions(h)}, the close finished inside the wide band (10th to 90th) ${x.in80} of ${x.graded} times and inside the middle band (25th to 75th) ${x.in50} of ${x.graded}${say(v80, "wide")}${say(v50, "middle")}`);
  }
  if (!any) return `Coverage record for ${who}: nothing graded yet. Each session's bands are saved once and checked against the close 1, 5 and 10 sessions later.`;
  const thin = RECORD_HORIZONS.every((h) => (c[h]?.graded ?? 0) < MIN_GRADED);
  return `Coverage record for ${who}: ${parts.join("; ")}. A right-sized wide band holds 8 in 10 and a right-sized middle band 5 in 10.${thin ? ` Too few to judge the sizing yet (${MIN_GRADED} graded at one horizon are needed).` : ""} Saves on neighbouring days share most of a 5- or 10-session window, so these are not independent tries.`;
}
