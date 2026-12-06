// The move options price for an earnings report, read from the step in implied variance across it
// (Models build list P4). Pure.
//
// Option prices give total variance to each expiration: w = (implied vol)^2 x time. Between two
// expirations with nothing scheduled, w grows at an ordinary daily rate. Across an earnings report it
// grows by that ordinary amount PLUS a lump for the report. The lump is what is left after taking the
// ordinary rate (measured on a neighbouring stretch with no report in it) off the stretch that holds the
// report. Its square root is the one-standard-deviation move priced for the report by itself.
//
// The ordinary rate is taken per TRADING session (a Friday-to-Monday stretch is one session, not three
// days), from the quoted figures of the stretches on each side of the report; when both are usable the
// higher one is used, so the report's lump is never overstated by a thin neighbour.
//
// Limits, said in the line: it is what options price, not a forecast; it leans on at-the-money vols at a few
// expirations, so it is rough; and when no neighbouring stretch is clean, no figure is given.

import { isTradingDay } from "./exchangeCalendar";
import { fullDate } from "./fullDate";

export interface TermPoint { expiry: string; T: number; w: number }
export type EarningsTiming = "BMO" | "AMC" | "DMH" | "UNK";

export interface EarningsJump {
  state: "ok" | "none" | "unknown";
  /** One standard deviation of the report's own move, percent; null unless state is "ok". */
  jumpPct: number | null;
  /** The average size of such a move, percent (0.8 of one standard deviation). */
  typicalPct: number | null;
  /** The expiration that first holds the report. */
  expiry: string | null;
  line: string;
}

/** Trading sessions after `from` up to and including `to` (YYYY-MM-DD). */
export function sessionsBetween(from: string, to: string): number {
  let n = 0;
  const end = Date.parse(`${to}T12:00:00Z`);
  for (let t = Date.parse(`${from}T12:00:00Z`) + 86_400_000; t <= end; t += 86_400_000) if (isTradingDay(new Date(t).toISOString().slice(0, 10))) n++;
  return n;
}

/**
 * `term`: expirations oldest first with total variance w (as quoted) and years T. `date`: the report's day
 * (YYYY-MM-DD). `today`: the day the term was read. A report after the close moves the stock the next
 * session, so the first expiration that holds it is one AFTER its date; before the open or during the day,
 * one on or after it. Unknown timing is read as after the close (the later, safer side). `todayLeft`: the share
 * of today's own session still to trade (1 before the open, 0 after the close or on a day with no session):
 * an expiration's variance measured from now includes it, so a stretch that starts now counts it too.
 */
export function earningsJump(term: readonly TermPoint[], date: string, timing: EarningsTiming, name: string, today: string, todayLeft: number = 0): EarningsJump {
  const no = (state: "none" | "unknown", line: string): EarningsJump => ({ state, jumpPct: null, typicalPct: null, expiry: null, line });
  const pts = term.filter((p) => p.T > 0 && Number.isFinite(p.w) && p.w >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(p.expiry));
  const holds = (expiry: string) => (timing === "BMO" || timing === "DMH" ? expiry >= date : expiry > date);
  const i = pts.findIndex((p) => holds(p.expiry));
  if (i < 0) return no("unknown", `Options listed for ${name} do not reach past its report, so the move priced for it cannot be read.`);
  const after = pts[i], before = i > 0 ? pts[i - 1] : { expiry: today, T: 0, w: 0 };
  const left = Number.isFinite(todayLeft) ? Math.max(0, Math.min(1, todayLeft)) : 0;
  const reportSessions = sessionsBetween(before.expiry, after.expiry) + (i === 0 ? left : 0);
  // Quoted with less total variance than the expiration before it: the quotes are too noisy to read a step from.
  if (after.w <= before.w) return no("unknown", `The options around ${name}'s report are quoted too unevenly to read the move priced for it.`);
  if (!(reportSessions > 0)) return no("unknown", `The move priced for ${name}'s report cannot be read from these expirations.`);
  // The ordinary rate per session, from the quoted figures of each neighbouring stretch with no report in it.
  // A stretch quoted flat or falling (common once the report's premium is gone) gives no usable rate.
  const rates: number[] = [];
  const add = (a: { expiry: string; w: number }, b: { expiry: string; w: number }, extra = 0) => { const n = sessionsBetween(a.expiry, b.expiry) + extra, dw = b.w - a.w; if (n > 0 && dw > 0) rates.push(dw / n); };
  if (i + 1 < pts.length) add(after, pts[i + 1]);
  if (i >= 2) add(pts[i - 2], before);
  else if (i === 1) add({ expiry: today, w: 0 }, before, left);
  if (!rates.length) return no("unknown", `There is no stretch of ${name}'s options without the report in it to compare with, so the move priced for the report cannot be separated out.`);
  // The higher of the usable rates: the report's share is then never overstated.
  const rate = Math.max(...rates);
  const lump = after.w - before.w - rate * reportSessions;
  if (!(lump > 0)) return no("none", `No extra move for ${name}'s report can be separated out: the stretch of options that holds it is priced like the ones around it.`);
  const jumpPct = Math.sqrt(lump) * 100, typicalPct = jumpPct * Math.sqrt(2 / Math.PI);
  const A = fullDate(after.expiry);
  const from = before.T > 0 ? `the ${fullDate(before.expiry)} and ${A} expirations` : `now and the ${A} expiration`;
  return {
    state: "ok", jumpPct, typicalPct, expiry: after.expiry,
    line: `For the report by itself, options price a typical move of about ${typicalPct.toFixed(1)}%, up or down (one standard deviation is ${jumpPct.toFixed(1)}%), on top of ordinary trading. That is what is left in the ${A} options after taking off the ordinary rate per session of the options around them. The bands above include it, spread across the sessions between ${from}; they hold all of it from ${A}. A rough reading from a few expirations, and what options price, not a forecast.`,
  };
}
