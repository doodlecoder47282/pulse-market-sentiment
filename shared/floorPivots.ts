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
// The prior DAY is the last completed session before today. The prior WEEK is the Monday-to-Friday week
// before this one, the prior MONTH the calendar month before this one. A week or month is used only when
// every trading day in it has a bar (exchange calendar): a period with a missing session could be missing its
// high or low, so it forms no pivot and says why. (server/pivots.ts already computes the daily classic,
// Fibonacci and Camarilla sets for the Playbook; this adds the weekly and monthly sets and the completeness
// check, with the same classic formulas.)

import { isTradingDay } from "./exchangeCalendar";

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

/** The prior period's dates: [first calendar day, last calendar day]. */
export function priorPeriodSpan(period: PivotPeriod, todayEt: string, bars: readonly PivotDayBar[]): [string, string] | null {
  if (period === "day") {
    const done = bars.filter((b) => b.date < todayEt).map((b) => b.date).sort();
    const d = done[done.length - 1];
    return d ? [d, d] : null;
  }
  if (period === "week") {
    const mon = mondayOf(todayEt);
    return [iso(parse(mon) - 7 * DAY), iso(parse(mon) - 3 * DAY)];
  }
  const y = +todayEt.slice(0, 4), m = +todayEt.slice(5, 7);
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  const first = `${py}-${String(pm).padStart(2, "0")}-01`;
  const last = iso(Date.UTC(py, pm, 0));
  return [first, last];
}

const NAMES: Record<PivotPeriod, string> = { day: "prior session", week: "prior week", month: "prior month" };

/** The floor pivots of the prior day, week or month, or why there are none. */
export function periodPivots(period: PivotPeriod, bars: readonly PivotDayBar[], todayEt: string): PivotRead {
  const clean = bars.filter((b) => ok(b.high) && ok(b.low) && ok(b.close) && b.high >= b.low).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const span = priorPeriodSpan(period, todayEt, clean);
  if (!span) return { period, pivots: null, reason: `no completed daily bar before ${todayEt}` };
  const [from, to] = span;
  const inside = clean.filter((b) => b.date >= from && b.date <= to && b.date < todayEt);
  const want = tradingDaysBetween(from, to);
  const have = new Set(inside.map((b) => b.date));
  const missing = want.filter((d) => !have.has(d));
  if (!inside.length) return { period, pivots: null, reason: `no daily bars for the ${NAMES[period]} (${from} to ${to})` };
  if (missing.length) return { period, pivots: null, reason: `the ${NAMES[period]} is missing ${missing.length} session${missing.length === 1 ? "" : "s"} (${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ", ..." : ""}), so its high or low may be short` };
  const high = Math.max(...inside.map((b) => b.high)), low = Math.min(...inside.map((b) => b.low)), close = inside[inside.length - 1].close;
  return { period, reason: null, pivots: { period, from: inside[0].date, to: inside[inside.length - 1].date, sessions: inside.length, high, low, close, ...floorPivots(high, low, close) } };
}

/** All three periods. */
export function allPeriodPivots(bars: readonly PivotDayBar[], todayEt: string): PivotRead[] {
  return (["day", "week", "month"] as const).map((p) => periodPivots(p, bars, todayEt));
}
