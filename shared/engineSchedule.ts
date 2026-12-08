// shared/engineSchedule.ts
//
// When the price physics engine may ask Schwab for history and run its history test (review of PR #343,
// must-fix 2). Pure, no I/O, no clock: the time is an argument. Hand-set and stated:
//   - Quiet window: nothing is asked and no history test runs from 9:15 to 10:00 AM Eastern on a trading
//     day, so the engine never competes with the open for Schwab requests or processor time.
//   - Every ask waits at least 20 minutes after the previous one; after failures the wait doubles each time
//     (40, 80, 160, 320 minutes), whether or not a full history has ever been stored.
//   - Full history: asked once, and again once a week, the first tick after Saturday 10:00 AM Eastern. A short
//     answer (fewer bars than hoped) still counts as a completed full ask: it is not re-asked every tick.
//   - Otherwise one year is asked only when the stored bars are behind the last settled session.

import { addDays, dayOfWeek, etClock, etDate, etWallToEpochMs, isTradingDay } from "./exchangeCalendar";

export const QUIET_START_MIN = 9 * 60 + 15;
export const QUIET_END_MIN = 10 * 60;
export const BASE_RETRY_MS = 20 * 60_000;
export const MAX_RETRY_MS = 320 * 60_000;
/** Saturday 10:00 AM Eastern: the weekly full re-ask. */
export const WEEKLY_REFILL_DOW = 6;
export const WEEKLY_REFILL_MIN = 10 * 60;

/** True from 9:15 to 10:00 AM Eastern on a trading day. */
export function inQuietWindow(nowMs: number): boolean {
  const day = etDate(nowMs);
  if (!isTradingDay(day)) return false;
  const m = etClock(nowMs).minutes;
  return m >= QUIET_START_MIN && m < QUIET_END_MIN;
}

/** The wait after an ask: 20 minutes, doubled for each failure in a row, at most 320 minutes. */
export function retryWaitMs(fails: number): number {
  return Math.min(MAX_RETRY_MS, BASE_RETRY_MS * 2 ** Math.max(0, Math.min(fails, 8)));
}

/** The most recent Saturday 10:00 AM Eastern at or before now (epoch ms). */
export function lastWeeklyRefillMs(nowMs: number): number {
  let d = etDate(nowMs);
  for (let i = 0; i < 8; i++) {
    if (dayOfWeek(d) === WEEKLY_REFILL_DOW) {
      const at = etWallToEpochMs(d, WEEKLY_REFILL_MIN);
      if (at <= nowMs) return at;
    }
    d = addDays(d, -1);
  }
  return etWallToEpochMs(d, WEEKLY_REFILL_MIN);
}

export interface HistoryMarkIn {
  /** Newest settled session stored. */
  through: string | null;
  /** Last ask of any kind, and the failures in a row since the last answer with bars. */
  checkedMs: number | null;
  fails: number;
  /** Last full-history ask that returned bars (however many). */
  fullMs: number | null;
}

export type HistoryAction = { action: "none" | "top_up" | "full"; why: string };

/** What to ask Schwab for now, if anything. */
export function historyPlan(mark: HistoryMarkIn | null, nowMs: number, expected: string): HistoryAction {
  if (inQuietWindow(nowMs)) return { action: "none", why: "quiet window, 9:15 to 10:00 AM Eastern" };
  if (mark?.checkedMs != null && nowMs - mark.checkedMs < retryWaitMs(mark.fails)) return { action: "none", why: "waiting after the last ask" };
  if (mark?.fullMs == null) return { action: "full", why: "no full history stored yet" };
  if (mark.fullMs < lastWeeklyRefillMs(nowMs)) return { action: "full", why: "weekly full re-ask (Saturday 10:00 AM Eastern)" };
  if (!mark.through || mark.through < expected) return { action: "top_up", why: `stored bars end ${mark.through ?? "nowhere"}; ${expected} has settled` };
  return { action: "none", why: "current" };
}
