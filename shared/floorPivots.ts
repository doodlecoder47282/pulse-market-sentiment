// shared/floorPivots.ts
//
// Classic floor-trader pivots for the day, the week and the month (owner, 2026-12-07: "use defined areas and
// pivots to calculate a more precise visual for our path"). Pure; the server hands in completed daily bars
// from Schwab and nothing here reads a clock.
//
//   P  = (H + L + C) / 3            the prior period's high, low and close
//   R1 = 2P - L      S1 = 2P - H
//   R2 = P + (H - L) S2 = P - (H - L)
//
// "Prior" is taken from the session being projected (`sessionIso`: the session the chart's day band draws,
// shared/modelFractal.ts daySession), not from the calendar date (review of PR #344: after 4 PM the chart drew
// Tuesday's session with Friday's day pivot; on a weekend the week pivots were two weeks old). The prior DAY is
// the trading day just before that session, and it must have its own bar: an older bar is never used in its
// place. The prior WEEK is the Monday-to-Friday week before the session's week, the prior MONTH the calendar
// month before the session's month. A week or month is used only when every trading day in it has a bar
// (exchange calendar): a period with a missing session could be missing its high or low, so it forms no pivot
// and says why. (server/pivots.ts already computes the daily classic,
// Fibonacci and Camarilla sets for the Playbook; this adds the weekly and monthly sets and the completeness
// check, with the same classic formulas.)

import { isTradingDay, prevTradingDay } from "./exchangeCalendar";

export interface PivotDayBar { date: string; open: number; high: number; low: number; close: number }
export type PivotPeriod = "day" | "week" | "month";
export interface FloorPivots { p: number; r1: number; s1: number; r2: number; s2: number }
export interface PeriodPivots extends FloorPivots {
  period: PivotPeriod;
  /** First and last session of the prior period the pivots are built from (YYYY-MM-DD, New York). */
  from: string; to: string;
  sessions: number;
  high: number; low: number; close: number;
}
export interface PivotRead { period: PivotPeriod; pivots: PeriodPivots | null; reason: string | null }

const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const parse = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY = 86_400_000;

export function floorPivots(high: number, low: number, close: number): FloorPivots {
  const p = (high + low + close) / 3;
  return { p, r1: 2 * p - low, s1: 2 * p - high, r2: p + (high - low), s2: p - (high - low) };
}

/** Monday of the week that holds an ISO date. */
export function mondayOf(date: string): string {
  const ms = parse(date);
  return iso(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY);
}

/** Every trading day from `from` to `to`, both included. */
export function tradingDaysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let ms = parse(from); ms <= parse(to); ms += DAY) { const d = iso(ms); if (isTradingDay(d)) out.push(d); }
  return out;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "Monday, December 7, 2026". */
export const pivotDateWords = (d: string) => `${DAYS[new Date(parse(d)).getUTCDay()]}, ${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}, ${d.slice(0, 4)}`;

/** The prior period's dates, [first calendar day, last calendar day], for the session being projected. */
export function priorPeriodSpan(period: PivotPeriod, sessionIso: string): [string, string] {
  if (period === "day") { const d = prevTradingDay(sessionIso); return [d, d]; }
  if (period === "week") {
    const mon = mondayOf(sessionIso);
    return [iso(parse(mon) - 7 * DAY), iso(parse(mon) - 3 * DAY)];
  }
  const y = +sessionIso.slice(0, 4), m = +sessionIso.slice(5, 7);
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  return [`${py}-${String(pm).padStart(2, "0")}-01`, iso(Date.UTC(py, pm, 0))];
}

const NAMES: Record<PivotPeriod, string> = { day: "prior session", week: "prior week", month: "prior month" };

export interface PeriodRange { period: PivotPeriod; from: string; to: string; sessions: number; high: number; low: number; close: number }
/** The prior period's high, low and close from complete bars, or why there are none. */
export function priorPeriodRange(period: PivotPeriod, bars: readonly PivotDayBar[], sessionIso: string): { range: PeriodRange | null; reason: string | null } {
  const clean = bars.filter((b) => ok(b.high) && ok(b.low) && ok(b.close) && b.high >= b.low).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const [from, to] = priorPeriodSpan(period, sessionIso);
  const inside = clean.filter((b) => b.date >= from && b.date <= to && b.date < sessionIso);
  const want = tradingDaysBetween(from, to);
  const have = new Set(inside.map((b) => b.date));
  const missing = want.filter((d) => !have.has(d));
  const latest = clean.filter((b) => b.date < sessionIso).pop()?.date ?? null;
  if (period === "day" && missing.length) {
    return { range: null, reason: `Schwab's daily bars hold no bar for the prior session, ${pivotDateWords(from)}${latest ? ` (they end ${pivotDateWords(latest)})` : ""}, so no older session is used in its place` };
  }
  if (!inside.length) return { range: null, reason: `no daily bars for the ${NAMES[period]} (${pivotDateWords(from)} to ${pivotDateWords(to)})` };
  if (missing.length) return { range: null, reason: `the ${NAMES[period]} is missing ${missing.length} session${missing.length === 1 ? "" : "s"} (${missing.slice(0, 3).map(pivotDateWords).join("; ")}${missing.length > 3 ? "; ..." : ""}), so its high or low may be short` };
  return { reason: null, range: { period, from: inside[0].date, to: inside[inside.length - 1].date, sessions: inside.length, high: Math.max(...inside.map((b) => b.high)), low: Math.min(...inside.map((b) => b.low)), close: inside[inside.length - 1].close } };
}

/** The floor pivots of the prior day, week or month before the session being projected, or why there are none. */
export function periodPivots(period: PivotPeriod, bars: readonly PivotDayBar[], sessionIso: string): PivotRead {
  const { range, reason } = priorPeriodRange(period, bars, sessionIso);
  if (!range) return { period, pivots: null, reason };
  return { period, reason: null, pivots: { ...range, ...floorPivots(range.high, range.low, range.close) } };
}

/** All three periods. */
export function allPeriodPivots(bars: readonly PivotDayBar[], sessionIso: string): PivotRead[] {
  return (["day", "week", "month"] as const).map((p) => periodPivots(p, bars, sessionIso));
}
