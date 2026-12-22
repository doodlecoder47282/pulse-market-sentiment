// shared/liveExpiries.ts
//
// Which expiries a model may read at an instant (review of #382): today's expiry stays live until today's close, 4:00 PM
// ET (1:00 PM on a half day), so before the open its 0DTE view prices today's expiry, not tomorrow's. It used to be kept
// only while the regular session was open, so from midnight to 9:30 AM ET the Today view was headed today while its odds,
// priced range and bands were the next day's. After the close, and on a day with no session, today's expiry is out.
import { etDate, isTradingDay, sessionCloseMs } from "./exchangeCalendar";

/** True while today's expiry has not settled: a session day, before its close. */
export function todayExpiryLive(nowMs: number): boolean {
  const today = etDate(nowMs);
  const close = sessionCloseMs(today);
  return isTradingDay(today) && close != null && nowMs < close;
}

/** The chain keys ("2026-12-14:0") still live at `nowMs`: every later expiry, and today's until its close. */
export function liveExpiryKeys(keys: readonly string[], nowMs: number): string[] {
  const today = etDate(nowMs);
  const live = todayExpiryLive(nowMs);
  return keys.filter((k) => { const iso = k.split(":")[0]; return iso > today || (live && iso === today); });
}
