// shared/monthlyRoll.ts
//
// The Month view's expiry (review of #382, should-fix 6): this month's monthly expiry (the third Friday) while it is a
// week or more away; when it is less than a week away (or has passed), the next month's. The view then always spans at
// least a week of sessions, and the board says it rolled. One rule for the chart's dates (server/horizonDates.ts) and
// the chain pricing (server/impliedScenario.ts horizonTargetIso), so the two never disagree. The day counted from is
// the session the view projects: today until its close, then the next session (so on the Friday evening before an
// expiry week the Month view already rolls, as the 0DTE view already reads Monday).

import { monthlyExpirationDay } from "./opexDay";
import { etDate, isTradingDay, nextTradingDay, sessionCloseMs } from "./exchangeCalendar";

/** A month's monthly expiry: its third Friday, or the trading day before when that Friday is a holiday (June 17, 2027). */
export function monthlyExpiryIso(year: number, month0: number): string {
  return monthlyExpirationDay(new Date(Date.UTC(year, month0, 1, 12)).toISOString().slice(0, 10));
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** The days under which this month's expiry is too close and the view rolls to the next month's. */
export const MONTH_ROLL_DAYS = 7;

/** The Month view's expiry on New York date `todayIso`, and the expiry it rolled past (null when it did not roll). */
export function monthlyTarget(todayIso: string): { iso: string; rolledFrom: string | null } {
  const y = +todayIso.slice(0, 4), m0 = +todayIso.slice(5, 7) - 1;
  const tf = monthlyExpiryIso(y, m0);
  const next = monthlyExpiryIso(m0 === 11 ? y + 1 : y, (m0 + 1) % 12);
  if (todayIso > tf) return { iso: next, rolledFrom: null };
  if (daysBetween(todayIso, tf) < MONTH_ROLL_DAYS) return { iso: next, rolledFrom: tf };
  return { iso: tf, rolledFrom: null };
}

/** The session the Month view projects at `nowMs`: today until its close, else the next session. */
export function monthSession(nowMs: number): string {
  const today = etDate(nowMs);
  if (!isTradingDay(today)) return nextTradingDay(today);
  return nowMs < (sessionCloseMs(today) ?? Number.POSITIVE_INFINITY) ? today : nextTradingDay(today);
}

/** monthlyTarget counted from the session the view projects at `nowMs`. */
export const monthlyTargetAt = (nowMs: number) => monthlyTarget(monthSession(nowMs));
