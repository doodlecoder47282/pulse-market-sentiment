// The one pricing clock: the instant an option chain's contracts are priced at, on every tab. Its own small module, so
// the gamma, exposure and audit counts can use it without importing the 0DTE map.
import { inSettlingWindow, lastSettledCloseMs } from "./schwabDataPolicy";
import { etDate, REGULAR_OPEN_MIN, sessionCloseMinutes, sessionCloseMs, sessionOpenMs } from "./exchangeCalendar";

/** First minute (ET) of a trading day from which pre-open option quotes are treated as fresh reads. */
export const PREOPEN_LIVE_FROM_MIN = 8 * 60;

/**
 * The instant the options are priced at: now during the session and from 8:00 AM ET before the open;
 * otherwise the settle of the last finished session (its close plus 15 minutes), so the same option data
 * gives the same levels however late it is and across restarts. In the 15 minutes after a close, before
 * that session has settled, it is now.
 */
export function pricingClockMs(sessionState: "preopen" | "intraday" | "closed", nowMinEt: number, nowMs: number): number {
  if (sessionState === "intraday") return nowMs;
  if (sessionState === "preopen" && nowMinEt >= PREOPEN_LIVE_FROM_MIN) return nowMs;
  if (inSettlingWindow(nowMs)) return nowMs;
  const settled = lastSettledCloseMs(nowMs);
  return settled != null && settled <= nowMs ? settled : nowMs;
}

/** The pricing clock for an instant, working out the session state from the exchange calendar itself. For
 *  every map that prices options (Heatseeker's too), so two maps of one expiry never disagree by the clock. */
export function pricingClockAt(nowMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(nowMs));
  const hh = parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10) % 24;
  const mm = parseInt(parts.find((p) => p.type === "minute")?.value ?? "0", 10);
  const nowMin = hh * 60 + mm;
  const close = sessionCloseMinutes(etDate(nowMs));
  const state = close != null && nowMin < REGULAR_OPEN_MIN ? "preopen" : close != null && nowMin < close ? "intraday" : "closed";
  return pricingClockMs(state, nowMin, nowMs);
}

/** The latest open or close of today's session that has passed at `nowMs`; null before the open and on a closed day. */
function lastBellMs(nowMs: number): number | null {
  const d = etDate(nowMs), open = sessionOpenMs(d), close = sessionCloseMs(d);
  return close != null && nowMs >= close ? close : open != null && nowMs >= open ? open : null;
}

/**
 * The pricing clock of one chain, and the clock of every level worked out from a chain: while option quotes are live,
 * the time the chain itself was received, so every reply built from one chain gives one number; outside the session,
 * the last settle. A chain received before the last bell is priced at that bell, and never earlier than the last
 * session's settle (yesterday's 3:55 PM chain asked for at 8:05 AM), so a contract that has settled is never counted. A chain with no receive time, or one from the future, is priced now.
 */
export function chainPricingClock(receivedAtMs: number | null | undefined, nowMs: number = Date.now()): number {
  const clock = pricingClockAt(nowMs);
  if (clock !== nowMs) return clock;
  if (!(receivedAtMs != null && Number.isFinite(receivedAtMs) && receivedAtMs > 0 && receivedAtMs < nowMs)) return nowMs;
  return Math.max(pricingClockAt(receivedAtMs), lastBellMs(nowMs) ?? 0, lastSettledCloseMs(nowMs) ?? 0);
}
